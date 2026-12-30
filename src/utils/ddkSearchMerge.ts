/**
 * Unified multi-catalog merge, verified mirror deduplication, and repeat-title damping
 * for live DDK search candidates combined with local `siteSearch` matches.
 */
import type { LiveSearchMatch } from '../types/entities.ts';
import { safeRecordTree } from './entities/publicRecords.ts';
import { normalizeAliasKey, parseStructuredQuery } from './searchQuery.ts';
import {
  normalizeLiveScore,
  scoreMatchRelevance,
  searchRecordKey,
  toPublicSearchMatch,
  type RankableSearchMatch,
} from './searchRanking.ts';

const DEFAULT_LIVE_LIMIT = 48;
const DEFAULT_MAX_PER_CATALOG = 18;
const REPEAT_TITLE_DAMPING = [1, 0.58, 0.38, 0.25] as const;
const MAX_LIVE_PER_LOCAL_ROUND = 4;
const CORPORATE_SUFFIX_RE = /\s+(?:inc|incorporated|corp|corporation|llc|llp|co|company|ltd)$/;
const OVERLAPPING_CATALOG_PAIR: ReadonlySet<string> = new Set(['spicygov', 'spicyregs']);

/**
 * Verified spicygov <-> spicyregs mirror datasets sharing the same primary identifier.
 * Distinct records such as unified-agenda (RIN) vs federal-register (document_number) stay separate.
 */
const VERIFIED_MIRROR_DATASET_CANONICAL: Readonly<Record<string, string>> = {
  'federal-register': 'federal-register',
  'federal-register-documents': 'federal-register',
  'lobbying-filings': 'lobbying-filings',
  'lobbying-activities': 'lobbying-activities',
  'fcc-filings': 'fcc-filings',
  'sam-entities': 'sam-entities',
  'usaspending-recipients': 'usaspending-recipients',
  'cfr-sections': 'cfr-sections',
  documents: 'documents',
};

export interface DdkSearchRowCandidate {
  match: RankableSearchMatch;
  score: number;
  coverageLabel: string;
}

export interface MergeSearchOptions {
  limit?: number;
  maxPerCatalog?: number;
  query?: string;
  /** Disable repeat-title damping for single-dataset facet-filtered views. Defaults to true. */
  dampRepeatedTitles?: boolean;
}

function normalizeDatasetKey(dataset: string | undefined): string {
  return dataset ? dataset.trim().toLowerCase().replaceAll('_', '-') : '';
}

function crossCatalogMirrorKey(match: LiveSearchMatch): string | null {
  if (!OVERLAPPING_CATALOG_PAIR.has(match.catalog)) return null;
  const dataset = normalizeDatasetKey(match.dataset);
  const canonicalDataset = Object.hasOwn(VERIFIED_MIRROR_DATASET_CANONICAL, dataset)
    ? VERIFIED_MIRROR_DATASET_CANONICAL[dataset]
    : '';
  if (!canonicalDataset) return null;
  const rawKey = match.key.trim().toLowerCase();
  if (!rawKey) return null;
  // Versioned Federal Register rows can carry composite keys such as "<document_number>::<pub_date>".
  const primaryId = canonicalDataset === 'federal-register' ? (rawKey.split('::')[0] ?? '').trim() : rawKey;
  return primaryId ? `mirror:${canonicalDataset}:${primaryId}` : null;
}

/** Group key across sibling tables of the same archetype so repeated titles damp together. */
function titleDampKey(match: LiveSearchMatch): string {
  const normTitle = normalizeAliasKey(match.title);
  return normTitle ? `${match.archetype}:${normTitle}` : '';
}

function mergeCreditsList(
  target: LiveSearchMatch['credits'],
  incoming: LiveSearchMatch['credits']
): NonNullable<LiveSearchMatch['credits']> {
  const merged = target ? [...target] : [];
  for (const credit of incoming ?? []) {
    if (!merged.some((item) => item.license === credit.license && item.group === credit.group)) {
      merged.push(credit);
    }
  }
  return merged;
}

function isPinnedFallbackMatch(match: LiveSearchMatch, normQ: string): boolean {
  if (match.identifierMatched || match.aliasNote) return true;
  if (!normQ) return false;
  const titleNorm = normalizeAliasKey(match.title);
  if (titleNorm === normQ) return true;
  const base = titleNorm.replace(/^the\s+/, '').replace(CORPORATE_SUFFIX_RE, '').trim();
  return base === normQ;
}

/**
 * Merges the site's own name matches with live hits. Official IDs, aliases and exact local names
 * stay pinned first. Verified spicygov/spicyregs mirrors deduplicate (preferring native dossiers
 * over external table links), repeated titles are damped after pinned/withheld removal, and live
 * results are ranked with `scoreMatchRelevance` under a soft per-catalog cap. Unpinned local
 * matches take turns against up to `K` live hits (capped at 4) so partial local hits cannot crowd
 * out high-scoring live results.
 */
export function mergeSearchMatchesSafely(
  fallbackMatches: readonly LiveSearchMatch[],
  liveCandidates: readonly DdkSearchRowCandidate[],
  options: MergeSearchOptions = {}
): LiveSearchMatch[] {
  const limit = Math.max(1, options.limit ?? DEFAULT_LIVE_LIMIT);
  const maxPerCatalog = Math.max(4, options.maxPerCatalog ?? DEFAULT_MAX_PER_CATALOG);
  const dampRepeatedTitles = options.dampRepeatedTitles ?? true;
  const query = options.query ?? '';
  const normQ = query ? normalizeAliasKey(query) : '';
  const parsed = parseStructuredQuery(query);
  const seen = new Set<string>();
  const seenMergedMirrors = new Map<string, string>();
  const merged: LiveSearchMatch[] = [];
  const catalogCounts = new Map<string, number>();

  // Only SpicyEntities people and organizations share their identity with
  // local profiles. Other tables can reuse the same key for different records.
  const profiles = new Map(fallbackMatches.filter((m) =>
    !m.externalUrl && /^(org|person):/i.test(m.key) && safeRecordTree(m)
  ).map((m) => [m.key.toLowerCase(), m]));
  const resultKey = (m: LiveSearchMatch) => {
    const id = m.key.toLowerCase();
    if ((!m.externalUrl || m.catalog === 'spicyentities') && profiles.has(id)) return id;
    return m.externalUrl ? `${m.externalUrl}#${m.key}` : searchRecordKey(m);
  };
  const activeCredits = new Map<string, NonNullable<LiveSearchMatch['credits']>>();
  const recordCredits = (id: string, credits: LiveSearchMatch['credits']) => {
    if (!credits?.length) return;
    activeCredits.set(id, mergeCreditsList(activeCredits.get(id), credits));
  };

  const pushIfNew = (candidate: LiveSearchMatch, enforceCap: boolean): boolean => {
    if (!safeRecordTree(candidate)) return false;
    const recKey = resultKey(candidate);
    const match = toPublicSearchMatch((profiles.get(recKey) ?? candidate) as RankableSearchMatch);
    if (seen.has(recKey)) return false;
    const mirrorKey = crossCatalogMirrorKey(match);
    if (mirrorKey && seenMergedMirrors.has(mirrorKey) && seenMergedMirrors.get(mirrorKey) !== match.catalog) {
      return false;
    }
    if (enforceCap) {
      const count = catalogCounts.get(match.catalog) ?? 0;
      if (count >= maxPerCatalog) return false;
      catalogCounts.set(match.catalog, count + 1);
    } else {
      catalogCounts.set(match.catalog, (catalogCounts.get(match.catalog) ?? 0) + 1);
    }
    seen.add(recKey);
    if (mirrorKey && !seenMergedMirrors.has(mirrorKey)) seenMergedMirrors.set(mirrorKey, match.catalog);
    const credits = activeCredits.get(recKey);
    if (credits) {
      const existing = match.credits?.filter((item) => !credits.some((c) => c.license === item.license && c.group === item.group));
      merged.push({ ...match, credits: [...(existing ?? []), ...credits] });
    } else {
      merged.push(match);
    }
    return true;
  };

  const pinnedFallback = fallbackMatches.filter((m) => isPinnedFallbackMatch(m, normQ));
  const restFallback = fallbackMatches.filter((m) => !isPinnedFallbackMatch(m, normQ));

  // Pre-sort public live candidates by normalized backend score, deduplicating exact records
  // and verified spicygov <-> spicyregs mirrors while preserving native dossiers and credits.
  const baseSortedLive = liveCandidates
    .filter(({ match }) => safeRecordTree(match))
    .map((item) => ({
      item,
      baseScore: normalizeLiveScore(item.match.rank?.liveScore ?? item.score),
      listPlace: item.match.rank?.listPlace ?? 0,
    }))
    .sort((a, b) => b.baseScore - a.baseScore || a.listPlace - b.listPlace);

  const dedupedLive: typeof baseSortedLive = [];
  const seenLiveById = new Map<string, (typeof baseSortedLive)[number]>();
  const seenMirrors = new Map<string, (typeof baseSortedLive)[number]>();

  for (const entry of baseSortedLive) {
    const recKey = resultKey(entry.item.match);
    const existingById = seenLiveById.get(recKey);
    if (existingById) {
      existingById.baseScore = Math.max(existingById.baseScore, entry.baseScore);
      recordCredits(recKey, entry.item.match.credits);
      continue;
    }
    const mirrorKey = crossCatalogMirrorKey(entry.item.match);
    const existingMirror = mirrorKey ? seenMirrors.get(mirrorKey) : undefined;
    if (existingMirror && existingMirror.item.match.catalog !== entry.item.match.catalog) {
      const oldRecKey = resultKey(existingMirror.item.match);
      const preferIncoming = !entry.item.match.externalUrl && Boolean(existingMirror.item.match.externalUrl);
      existingMirror.baseScore = Math.max(existingMirror.baseScore, entry.baseScore);
      if (preferIncoming) {
        const priorCredits = activeCredits.get(oldRecKey);
        if (priorCredits?.length) {
          recordCredits(recKey, priorCredits);
          activeCredits.delete(oldRecKey);
        }
        recordCredits(recKey, entry.item.match.credits);
        existingMirror.item = entry.item;
        existingMirror.listPlace = Math.min(existingMirror.listPlace, entry.listPlace);
        seenLiveById.delete(oldRecKey);
        seenLiveById.set(recKey, existingMirror);
      } else {
        recordCredits(oldRecKey, entry.item.match.credits);
      }
      continue;
    }
    recordCredits(recKey, entry.item.match.credits);
    seenLiveById.set(recKey, entry);
    if (mirrorKey && !seenMirrors.has(mirrorKey)) seenMirrors.set(mirrorKey, entry);
    dedupedLive.push(entry);
  }

  for (const m of pinnedFallback) {
    if (merged.length >= limit) break;
    pushIfNew(m, false);
  }

  // Drop records already satisfied by pinnedFallback before damping so pinned copies never eat slot 0.
  const eligibleLive = dedupedLive.filter((entry) => {
    const recKey = resultKey(entry.item.match);
    if (seen.has(recKey)) return false;
    const mirrorKey = crossCatalogMirrorKey(entry.item.match);
    return !(mirrorKey && seenMergedMirrors.has(mirrorKey) && seenMergedMirrors.get(mirrorKey) !== entry.item.match.catalog);
  });

  const titleCounts = new Map<string, number>();
  const rankedLive = eligibleLive
    .map((entry) => {
      let factor = 1;
      if (dampRepeatedTitles) {
        const dampKey = titleDampKey(entry.item.match);
        const occ = dampKey ? (titleCounts.get(dampKey) ?? 0) : 0;
        if (dampKey) titleCounts.set(dampKey, occ + 1);
        factor = REPEAT_TITLE_DAMPING[Math.min(occ, REPEAT_TITLE_DAMPING.length - 1)];
      }
      const dampedLiveScore = entry.baseScore * factor;
      const passLiveScore = entry.item.match.rank?.liveScore !== undefined || entry.item.match.rank === undefined;
      const unifiedScore = scoreMatchRelevance(
        query,
        passLiveScore
          ? { ...entry.item.match, rank: { ...entry.item.match.rank, liveScore: dampedLiveScore } }
          : entry.item.match,
        parsed
      );
      return { ...entry, dampedLiveScore, unifiedScore };
    })
    .sort((a, b) =>
      b.unifiedScore - a.unifiedScore ||
      b.dampedLiveScore - a.dampedLiveScore ||
      b.baseScore - a.baseScore ||
      a.listPlace - b.listPlace
    );

  // Match the bounded multi-catalog turn ratio (1 local : min(4, K) live) so partial local
  // matches never take half the Top 10 on multi-catalog queries while 1-catalog lists still interleave.
  const distinctCatalogs = new Set(eligibleLive.map((entry) => entry.item.match.catalog)).size;
  const livePerRound = Math.max(1, Math.min(MAX_LIVE_PER_LOCAL_ROUND, distinctCatalogs));

  let liveIdx = 0;
  for (let round = 0; merged.length < limit; round++) {
    let progressed = false;
    const known = restFallback[round];
    if (known) {
      progressed = true;
      pushIfNew(known, false);
    }
    let admitted = 0;
    while (merged.length < limit && liveIdx < rankedLive.length && admitted < livePerRound) {
      const entry = rankedLive[liveIdx++];
      if (pushIfNew(entry.item.match, true)) {
        admitted += 1;
        progressed = true;
      }
    }
    if (!progressed && liveIdx >= rankedLive.length) break;
  }

  for (const entry of rankedLive) {
    if (merged.length >= limit) break;
    pushIfNew(entry.item.match, false);
  }
  return merged;
}
