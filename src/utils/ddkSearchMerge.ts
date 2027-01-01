/**
 * Unified multi-catalog merge, verified mirror deduplication, and repeat-title damping
 * for live DDK search candidates combined with local `siteSearch` matches.
 */
import { CFR_KEY, toCfrKey } from '../data/cfrCitations.ts';
import { RECORD_DEFINITIONS } from '../data/recordDefinitions.ts';
import type { LiveSearchMatch } from '../types/entities.ts';
import { isFiniteNumber, isPlainRecord } from './entities/transport.ts';
import { safeRecordTree } from './entities/publicRecords.ts';
import { normalizeAliasKey, parseStructuredQuery } from './searchQuery.ts';
import {
  cmpNum,
  compareOrdinal,
  normalizeLiveScore,
  scoreMatchRelevance,
  searchRecordKey,
  toPublicSearchMatch,
  type RankableSearchMatch,
  type SearchRankSignals,
} from './searchRanking.ts';

const DEFAULT_LIVE_LIMIT = 48;
const DEFAULT_MAX_PER_CATALOG = 18;
const REPEAT_TITLE_DAMPING = [1, 0.62, 0.42, 0.30] as const;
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

/** Extra public fields on a live card. Local search results can omit all of them. */
export interface DdkSearchMatch extends LiveSearchMatch {
  stage?: string;
  agency?: string;
  excerpt?: string;
  updatedAt?: string;
  asOfDate?: string;
  dateKind?: string;
  sourceUrl?: string;
}

export interface DdkSearchRowCandidate {
  match: RankableSearchMatch & DdkSearchMatch;
  score: number;
  coverageLabel: string;
  recencyPolicy?: 'none';
}

export interface MergeSearchOptions {
  limit?: number;
  maxPerCatalog?: number;
  query?: string;
  /** Disable repeat-title damping for single-dataset facet-filtered views. Defaults to true. */
  dampRepeatedTitles?: boolean;
  nowDate?: string | Date;
  recencyPolicy?: 'thm_ux2' | 'none';
}

function normalizeDatasetKey(dataset: string | undefined): string {
  return dataset ? dataset.trim().toLowerCase().replaceAll('_', '-') : '';
}

type SearchIdentity = Pick<LiveSearchMatch, 'catalog' | 'dataset' | 'key'>;

/** These sources identify one record even within a catalog. Never join on a title. */
function sharedRecordKey(match: SearchIdentity): string | null {
  const dataset = normalizeDatasetKey(match.dataset);
  const key = match.key.trim().toLowerCase();
  if (match.catalog === 'refspec' && (dataset === 'atlas-concepts' || dataset === 'cfr-parts')) {
    // Atlas uses a resource URN. The parts table uses the title and part columns.
    const [title, part, extra] = key.startsWith('urn:ref:cfr-part:')
      ? key.slice('urn:ref:cfr-part:'.length).split(':') : key.split('::');
    const id = part && !extra ? toCfrKey(title, part) : key;
    return CFR_KEY.test(id) ? `cfr-part:${id}` : null;
  }
  if ((match.catalog === 'spicygov' && dataset === 'congress-bills') ||
      (match.catalog === 'congressional-tech' && dataset === 'bills')) {
    const bill = parseStructuredQuery(key.split('::')[0]);
    return bill.kind === 'bill_key' ? `bill-diff:${bill.canonical}` : null;
  }
  if (match.catalog === 'spicygov' && dataset === 'crs-reports') {
    const report = key.split('::')[0];
    return RECORD_DEFINITIONS['crs-report'].keyShape.test(report) ? `crs-report:${report}` : null;
  }
  return null;
}

export function crossCatalogMirrorKey(match: SearchIdentity): string | null {
  // A local ID pin already uses the archetype and stable ID before the live dataset arrives.
  return sharedRecordKey(match) ?? catalogPairKey(match);
}

function catalogPairKey(match: SearchIdentity): string | null {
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

function isPinnedNameMatch(match: LiveSearchMatch, normQ: string): boolean {
  if (match.aliasNote) return true;
  if (!normQ) return false;
  const titleNorm = normalizeAliasKey(match.title);
  if (titleNorm === normQ) return true;
  const base = titleNorm.replace(/^the\s+/, '').replace(CORPORATE_SUFFIX_RE, '').trim();
  return base === normQ;
}

export function calibratedRank(raw: unknown): SearchRankSignals['calibrated'] {
  if (!isPlainRecord(raw)) return undefined;
  const { tier, score, effectiveScore, plane } = raw;
  if (tier !== 0 && tier !== 1 && tier !== 2 && tier !== 3) return undefined;
  if (!isFiniteNumber(score) || score < 0 || score > 1) return undefined;
  if (!isFiniteNumber(effectiveScore) || effectiveScore < 0 || effectiveScore > 2) return undefined;
  if (plane !== 'exact' && plane !== 'sparse' && plane !== 'dense' && plane !== 'hybrid' && plane !== 'passage') {
    return undefined;
  }
  return { tier, score, effectiveScore, plane };
}

interface LiveEntry {
  item: DdkSearchRowCandidate;
  tier: number;
  calibrated: boolean;
  positive: boolean;
  primaryId: boolean;
  baseScore: number;
  listPlace: number;
}

const DAY_MS = 86_400_000;

function utcSearchDay(value?: string | Date): number {
  if (value instanceof Date) return Math.floor(value.getTime() / DAY_MS);
  if (!value) return NaN;
  const iso = /^\d{4}$/.test(value) ? value + '-01-01' : value;
  const parts = /^(\d{4}-\d{2}-\d{2})(?:[T ]((?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?)(Z|[+-]\d{2}:?\d{2})?)?$/.exec(iso);
  if (!parts) return NaN;
  const [, date, time, zone] = parts;
  const day = Date.parse(date + 'T00:00:00Z');
  // Validate the calendar day before applying a timestamp's UTC offset.
  if (!Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== date) return NaN;
  return time ? Math.floor(Date.parse(date + 'T' + time + (zone ?? 'Z')) / DAY_MS) : day / DAY_MS;
}

/** Preserve partial dates and use the same UTC day as ranking for timestamps. */
export function searchPublicationDay(value: string): string | undefined {
  if (!value) return undefined;
  if (/^\d{4}(?:-(?:0[1-9]|1[0-2]))?$/.test(value)) return value;
  const day = utcSearchDay(value);
  return Number.isFinite(day) ? new Date(day * DAY_MS).toISOString().slice(0, 10) : undefined;
}

/** thm_ux2 changes only the within-tier comparison. It never rewrites a score from the index. */
function scoreLiveEntry(item: DdkSearchRowCandidate, today: number): LiveEntry {
  const { rank, date } = item.match;
  const calibrated = calibratedRank(rank?.calibrated);
  const tier = calibrated?.tier ?? 3;
  const baseScore = calibrated?.effectiveScore ?? normalizeLiveScore(rank?.liveScore ?? item.score);
  const positive = calibrated ? calibrated.score > 0 : Number.isFinite(baseScore) && baseScore > 0;
  const primaryId = positive && tier === 0 && calibrated?.plane === 'exact';
  const ageDays = Math.max(0, today - utcSearchDay(date));
  const boost = item.recencyPolicy !== 'none' && !primaryId && positive && baseScore > 0 &&
    item.score > 0 && Number.isFinite(ageDays) ? 0.12 / (1 + ageDays / 365) : 0;
  return { item, tier, calibrated: !!calibrated, positive, primaryId, baseScore: baseScore + boost, listPlace: rank?.listPlace ?? 0 };
}

function compareTiers(a: LiveEntry, b: LiveEntry): number {
  return Number(b.positive) - Number(a.positive) || a.tier - b.tier || Number(b.primaryId) - Number(a.primaryId);
}

function compareBaseScore(a: LiveEntry, b: LiveEntry): number {
  const left = a.item.match;
  const right = b.item.match;
  return cmpNum(a.baseScore, b.baseScore) ||
    // Keep legacy list order without changing tie rules based on the other row.
    cmpNum(a.calibrated ? 0 : -a.listPlace, b.calibrated ? 0 : -b.listPlace) ||
    compareOrdinal(left.key, right.key) || compareOrdinal(left.catalog, right.catalog) ||
    compareOrdinal(left.dataset ?? '', right.dataset ?? '') || cmpNum(-a.listPlace, -b.listPlace);
}

function compareBase(a: LiveEntry, b: LiveEntry): number {
  return compareTiers(a, b) || compareBaseScore(a, b);
}

type RankedEntry = LiveEntry & { dampedLiveScore: number; unifiedScore: number };

export function compareLiveEntries(a: RankedEntry, b: RankedEntry): number {
  return compareTiers(a, b) || cmpNum(a.unifiedScore, b.unifiedScore) ||
    cmpNum(a.dampedLiveScore, b.dampedLiveScore) || compareBaseScore(a, b);
}

function hasCardDetails(match: DdkSearchMatch) {
  return Boolean(match.date || match.updatedAt || match.asOfDate || match.stage || match.agency || match.excerpt || match.sourceUrl);
}

function withRecordDetails(match: DdkSearchMatch, source?: DdkSearchMatch): DdkSearchMatch {
  if (!source || match === source) return match;
  // A local ID or an Atlas topic can win the link while only the live copy
  // supplies its evidence. Keep dates and text together from a single edition.
  const localId = match.identifierMatched && !match.dataset;
  const atlasPart = match.dataset === 'atlas-concepts' && source.dataset === 'cfr-parts';
  if ((localId || atlasPart) && !hasCardDetails(match) && hasCardDetails(source)) {
    const { date, dateKind, updatedAt, asOfDate, stage, agency, excerpt, sourceUrl, subtitle } = source;
    match = { ...match, date, dateKind, updatedAt, asOfDate, stage, agency, excerpt, sourceUrl, subtitle };
  }
  if (!source.groupSize && source.duplicateCount === undefined) return match;
  const counts = (source.duplicateCount ?? -1) > (match.duplicateCount ?? -1) ? source : match;
  return {
    ...match,
    groupId: match.groupId ?? source.groupId,
    groupSize: match.groupSize ?? source.groupSize,
    collapsedCount: counts.collapsedCount,
    duplicateCount: counts.duplicateCount,
    collapsedCountIsLowerBound: counts.collapsedCountIsLowerBound,
  };
}

/** Carry evidence across a change of link, including mirrors outside the newest result window. */
export function retainSearchEvidence(match: LiveSearchMatch, previous: LiveSearchMatch): LiveSearchMatch {
  const updated = withRecordDetails(match, previous);
  return previous.credits?.length ? { ...updated, credits: mergeCreditsList(updated.credits, previous.credits) } : updated;
}

function preferNativeMatch(current: LiveSearchMatch, incoming: LiveSearchMatch): boolean {
  if (incoming.externalUrl) return false;
  if (current.externalUrl) return true;
  return incoming.catalog === 'spicygov' && current.catalog === 'spicyregs' &&
    normalizeDatasetKey(incoming.dataset) === 'federal-register';
}

export function searchResultKey(match: LiveSearchMatch): string {
  return match.externalUrl ? `${match.externalUrl}#${match.key}` : searchRecordKey(match);
}

function rankLiveEntries(entries: LiveEntry[], query: string, dampRepeatedTitles: boolean) {
  const parsed = parseStructuredQuery(query);
  const titleCounts = new Map<string, number>();
  return entries
    .map((entry) => {
      let factor = 1;
      if (dampRepeatedTitles && entry.tier !== 0 && !(Number(entry.item.match.groupId) > 0)) {
        const title = titleDampKey(entry.item.match);
        const dampKey = title && `${entry.tier}:${title}`;
        const occ = dampKey ? (titleCounts.get(dampKey) ?? 0) : 0;
        if (dampKey) titleCounts.set(dampKey, occ + 1);
        factor = REPEAT_TITLE_DAMPING[Math.min(occ, REPEAT_TITLE_DAMPING.length - 1)];
      }
      const dampedLiveScore = entry.baseScore * factor;
      const unifiedScore = entry.calibrated ? dampedLiveScore :
        scoreMatchRelevance(query, entry.item.match, parsed, dampedLiveScore);
      return { ...entry, dampedLiveScore, unifiedScore };
    })
    .sort(compareLiveEntries);
}

/** A soft catalog cap can defer a result within its tier, never behind a lower tier. */
function* catalogTurns(entries: readonly LiveEntry[], atCap: (match: LiveSearchMatch) => boolean) {
  const legacyOnly = entries.every((entry) => !entry.calibrated);
  let first = entries[0];
  let deferred: LiveSearchMatch[] = [];
  for (const entry of entries) {
    if (compareTiers(first, entry)) {
      yield* deferred;
      deferred = [];
      first = entry;
    }
    const { match } = entry.item;
    if (!atCap(match)) yield match;
    else deferred.push(match);
  }
  // Preserve local turns before the final fill on legacy-only lists.
  if (!legacyOnly) yield* deferred;
}

/**
 * Places local IDs, live primary and secondary IDs, then local aliases and names first.
 * Verified mirrors deduplicate (preferring native dossiers
 * over external table links), repeated titles are damped after pinned/withheld removal, and live
 * results use calibrated tiers or legacy relevance under a soft per-catalog cap. Unpinned local
 * matches take turns against up to `K` live hits (capped at 4) so partial local hits cannot crowd
 * out high-scoring live results.
 */
export function mergeSearchMatchesSafely(
  fallbackMatches: readonly LiveSearchMatch[],
  liveCandidates: readonly DdkSearchRowCandidate[],
  options: MergeSearchOptions = {}
): DdkSearchMatch[] {
  const limit = Math.max(1, options.limit ?? DEFAULT_LIVE_LIMIT);
  const maxPerCatalog = Math.max(4, options.maxPerCatalog ?? DEFAULT_MAX_PER_CATALOG);
  const dampRepeatedTitles = options.dampRepeatedTitles ?? true;
  const query = options.query ?? '';
  const normQ = query ? normalizeAliasKey(query) : '';
  const seen = new Set<string>();
  const seenMergedMirrors = new Map<string, string>();
  const merged: DdkSearchMatch[] = [];
  const catalogCounts = new Map<string, number>();

  // Only SpicyEntities profiles join local profiles by bare ID.
  // Other records need a verified table or archetype as well.
  const profiles = new Map(fallbackMatches.filter((m) =>
    !m.externalUrl && /^(org|person):/i.test(m.key) && safeRecordTree(m)
  ).map((m) => [m.key.toLowerCase(), m]));
  const resultKey = (m: LiveSearchMatch) => {
    const id = m.key.toLowerCase();
    if ((!m.externalUrl || m.catalog === 'spicyentities') && profiles.has(id)) return id;
    return sharedRecordKey(m) ?? searchResultKey(m);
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
    const live = seenLiveById.get(recKey);
    const source = live?.item.match;
    const match = toPublicSearchMatch(withRecordDetails(native, source));
    if (live?.positive && live.tier === 0) match.liveIdMatch = true;
    if (source?.dataset && !match.dataset && source.catalog === match.catalog) {
      match.dataset = source.dataset;
      match.graphKey = source.graphKey;
    }
    const mirrorKey = catalogPairKey(match);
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
  const today = options.recencyPolicy === 'none' ? NaN : utcSearchDay(options.nowDate ?? new Date());
  const baseSortedLive: LiveEntry[] = liveCandidates
    .filter(({ match }) => safeRecordTree(match))
    .map((item) => scoreLiveEntry(item, today))
    .sort(compareBase);

  const dedupedLive: LiveEntry[] = [];
  const seenMirrors = new Map<string, LiveEntry>();
  let replaced = false;
  // Both maps and the ordered list refer to this entry. Replace all its ranking
  // signals together, then restore base order before counting repeated titles.
  function replaceNative(existing: LiveEntry, incoming: LiveEntry) {
    const match = withRecordDetails(incoming.item.match, existing.item.match);
    Object.assign(existing, incoming, { item: { ...incoming.item, match } });
    replaced = true;
  }

  for (const entry of baseSortedLive) {
    const recKey = resultKey(entry.item.match);
    const existingById = seenLiveById.get(recKey);
    if (existingById) {
      const current = existingById.item.match;
      const incoming = entry.item.match;
      if (preferNativeMatch(current, incoming)) replaceNative(existingById, entry);
      else existingById.item = { ...existingById.item, match: withRecordDetails(current, incoming) };
      recordCredits(recKey, incoming.credits);
      continue;
    }
    const mirrorKey = catalogPairKey(entry.item.match);
    const existingMirror = mirrorKey ? seenMirrors.get(mirrorKey) : undefined;
    if (existingMirror && existingMirror.item.match.catalog !== entry.item.match.catalog) {
      const oldRecKey = resultKey(existingMirror.item.match);
      if (preferNativeMatch(existingMirror.item.match, entry.item.match)) {
        const priorCredits = activeCredits.get(oldRecKey);
        if (priorCredits?.length) {
          recordCredits(recKey, priorCredits);
          activeCredits.delete(oldRecKey);
        }
        recordCredits(recKey, entry.item.match.credits);
        replaceNative(existingMirror, entry);
        seenLiveById.delete(oldRecKey);
        seenLiveById.set(recKey, existingMirror);
      } else {
        existingMirror.item = { ...existingMirror.item, match: withRecordDetails(existingMirror.item.match, entry.item.match) };
        recordCredits(oldRecKey, entry.item.match.credits);
      }
      continue;
    }
    recordCredits(recKey, entry.item.match.credits);
    seenLiveById.set(recKey, entry);
    if (mirrorKey && !seenMirrors.has(mirrorKey)) seenMirrors.set(mirrorKey, entry);
    dedupedLive.push(entry);
  }

  if (replaced) dedupedLive.sort(compareBase);

  const pinnedNameFallback: LiveSearchMatch[] = [];
  const restFallback: LiveSearchMatch[] = [];
  for (const m of fallbackMatches) {
    if (merged.length >= limit) break;
    if (m.identifierMatched) pushIfNew(m);
    else if (isPinnedNameMatch(m, normQ)) pinnedNameFallback.push(m);
    // A partial local copy must not pull a calibrated body hit ahead of a title.
    else if (!seenLiveById.get(resultKey(m))?.calibrated) restFallback.push(m);
  }

  // Emit IDs before applying the soft cap or taking turns with partial local matches.
  const eligible = (entry: LiveEntry) => {
    const recKey = resultKey(entry.item.match);
    if (seen.has(recKey)) return false;
    const mirrorKey = catalogPairKey(entry.item.match);
    return !(mirrorKey && seenMergedMirrors.has(mirrorKey) && seenMergedMirrors.get(mirrorKey) !== entry.item.match.catalog);
  };
  // IDs are already in base order and never receive a title discount.
  for (const entry of dedupedLive) {
    if (!entry.positive || entry.tier !== 0 || !eligible(entry)) continue;
    if (merged.length >= limit) return merged;
    pushIfNew(entry.item.match);
  }
  for (const name of pinnedNameFallback) {
    if (merged.length >= limit) return merged;
    pushIfNew(name);
  }
  // Pinned copies must not consume repeat-title slots.
  const eligibleLive = dedupedLive.filter(eligible);
  const rankedLive = rankLiveEntries(eligibleLive, query, dampRepeatedTitles);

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
