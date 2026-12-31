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

interface LiveEntry {
  item: DdkSearchRowCandidate;
  tier?: number;
  baseScore: number;
  listPlace: number;
}

// During rollout, keep legacy results together between verified titles and body hits.
// Their relevance scores have no common scale with calibrated scores.
function compareTiers(a: LiveEntry, b: LiveEntry): number {
  if (a.tier === undefined) return b.tier === undefined ? 0 : b.tier < 2 ? 1 : -1;
  if (b.tier === undefined) return a.tier < 2 ? -1 : 1;
  return a.tier - b.tier;
}

function breakLiveTie(a: LiveEntry, b: LiveEntry): number {
  if (a.tier === undefined) return a.listPlace - b.listPlace;
  const left = a.item.match;
  const right = b.item.match;
  return left.key.localeCompare(right.key) || left.catalog.localeCompare(right.catalog) ||
    (left.dataset ?? '').localeCompare(right.dataset ?? '') || a.listPlace - b.listPlace;
}

function withEditionInfo(match: LiveSearchMatch, source?: LiveSearchMatch): LiveSearchMatch {
  if (source?.duplicateCount === undefined || match === source) return match;
  const { groupId, groupSize, collapsedCount, duplicateCount, collapsedCountIsLowerBound } = source;
  return { ...match, groupId, groupSize, collapsedCount, duplicateCount, collapsedCountIsLowerBound };
}

/** A soft catalog cap can defer a result within its tier, never behind a lower tier. */
function* catalogTurns(entries: readonly LiveEntry[], atCap: (match: LiveSearchMatch) => boolean) {
  const hasLowerCalibrated = entries.some(({ tier }) => tier !== undefined && tier >= 2);
  let tier = entries[0]?.tier;
  let deferred: LiveSearchMatch[] = [];
  for (const entry of entries) {
    if (tier !== entry.tier) {
      yield* deferred;
      deferred = [];
      tier = entry.tier;
    }
    const { match } = entry.item;
    if (!atCap(match)) yield match;
    // Only leave legacy overflow for the final fill pass when no lower tier follows.
    else if (tier !== undefined || hasLowerCalibrated) deferred.push(match);
  }
  yield* deferred;
}

/**
 * Merges the site's own name matches with live hits. Official IDs, aliases and exact local names
 * stay pinned first. Verified spicygov/spicyregs mirrors deduplicate (preferring native dossiers
 * over external table links), repeated titles are damped after pinned/withheld removal, and live
 * results use calibrated tiers or legacy relevance under a soft per-catalog cap. Unpinned local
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
  const seenLiveById = new Map<string, LiveEntry>();
  const recordCredits = (id: string, credits: LiveSearchMatch['credits']) => {
    if (!credits?.length) return;
    activeCredits.set(id, mergeCreditsList(activeCredits.get(id), credits));
  };

  const pushIfNew = (candidate: LiveSearchMatch): boolean => {
    if (!safeRecordTree(candidate)) return false;
    const recKey = resultKey(candidate);
    if (seen.has(recKey)) return false;
    const native = profiles.get(recKey) ?? candidate;
    const match = toPublicSearchMatch(withEditionInfo(native, seenLiveById.get(recKey)?.item.match));
    const mirrorKey = crossCatalogMirrorKey(match);
    if (mirrorKey && seenMergedMirrors.has(mirrorKey) && seenMergedMirrors.get(mirrorKey) !== match.catalog) {
      return false;
    }
    catalogCounts.set(match.catalog, (catalogCounts.get(match.catalog) ?? 0) + 1);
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

  // Pre-sort public live candidates by normalized backend score, deduplicating exact records
  // and verified spicygov <-> spicyregs mirrors while preserving native dossiers and credits.
  const baseSortedLive: LiveEntry[] = liveCandidates
    .filter(({ match }) => safeRecordTree(match))
    .map((item) => ({
      item,
      tier: item.match.rank?.calibrated?.tier,
      baseScore: item.match.rank?.calibrated?.effectiveScore ?? normalizeLiveScore(item.match.rank?.liveScore ?? item.score),
      listPlace: item.match.rank?.listPlace ?? 0,
    }))
    .sort((a, b) => compareTiers(a, b) || b.baseScore - a.baseScore || breakLiveTie(a, b));

  const dedupedLive: LiveEntry[] = [];
  const seenMirrors = new Map<string, LiveEntry>();

  for (const entry of baseSortedLive) {
    const recKey = resultKey(entry.item.match);
    const existingById = seenLiveById.get(recKey);
    if (existingById) {
      recordCredits(recKey, entry.item.match.credits);
      continue;
    }
    const mirrorKey = crossCatalogMirrorKey(entry.item.match);
    const existingMirror = mirrorKey ? seenMirrors.get(mirrorKey) : undefined;
    if (existingMirror && existingMirror.item.match.catalog !== entry.item.match.catalog) {
      const oldRecKey = resultKey(existingMirror.item.match);
      const preferIncoming = !entry.item.match.externalUrl && Boolean(existingMirror.item.match.externalUrl);
      if (preferIncoming) {
        const priorCredits = activeCredits.get(oldRecKey);
        if (priorCredits?.length) {
          recordCredits(recKey, priorCredits);
          activeCredits.delete(oldRecKey);
        }
        recordCredits(recKey, entry.item.match.credits);
        existingMirror.item = { ...entry.item, match: withEditionInfo(entry.item.match, existingMirror.item.match) };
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

  const restFallback: LiveSearchMatch[] = [];
  for (const m of fallbackMatches) {
    if (merged.length >= limit) break;
    if (isPinnedFallbackMatch(m, normQ)) pushIfNew(m);
    // A partial local copy must not pull a calibrated body hit ahead of a title.
    else if (seenLiveById.get(resultKey(m))?.tier === undefined) restFallback.push(m);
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
        const title = titleDampKey(entry.item.match);
        const dampKey = title && `${entry.tier ?? 'legacy'}:${title}`;
        const occ = dampKey ? (titleCounts.get(dampKey) ?? 0) : 0;
        if (dampKey) titleCounts.set(dampKey, occ + 1);
        factor = REPEAT_TITLE_DAMPING[Math.min(occ, REPEAT_TITLE_DAMPING.length - 1)];
      }
      const dampedLiveScore = entry.baseScore * factor;
      const unifiedScore = entry.tier !== undefined ? dampedLiveScore : scoreMatchRelevance(
        query,
        { ...entry.item.match, rank: { ...entry.item.match.rank, liveScore: dampedLiveScore } },
        parsed
      );
      return { ...entry, dampedLiveScore, unifiedScore };
    })
    .sort((a, b) =>
      compareTiers(a, b) ||
      b.unifiedScore - a.unifiedScore ||
      b.dampedLiveScore - a.dampedLiveScore ||
      b.baseScore - a.baseScore || breakLiveTie(a, b)
    );

  // Match the bounded multi-catalog turn ratio (1 local : min(4, K) live) so partial local
  // matches never take half the Top 10 on multi-catalog queries while 1-catalog lists still interleave.
  const distinctCatalogs = new Set(eligibleLive.map((entry) => entry.item.match.catalog)).size;
  const livePerRound = Math.max(1, Math.min(MAX_LIVE_PER_LOCAL_ROUND, distinctCatalogs));

  const turns = catalogTurns(rankedLive, (match) => {
    const native = profiles.get(resultKey(match)) ?? match;
    return (catalogCounts.get(native.catalog) ?? 0) >= maxPerCatalog;
  });
  for (let round = 0; merged.length < limit; round++) {
    const known = restFallback[round];
    if (known) pushIfNew(known);
    let admitted = 0;
    while (merged.length < limit && admitted < livePerRound) {
      const next = turns.next();
      if (next.done) break;
      if (pushIfNew(next.value)) admitted += 1;
    }
    if (!known && !admitted) break;
  }

  for (const entry of rankedLive) {
    if (merged.length >= limit) break;
    pushIfNew(entry.item.match);
  }
  return merged;
}
