/**
 * Ranks, merges and labels search results. Scores use typed `rank` signals set by
 * the code that found the record, never values read back out of display text.
 */
import { fromDefinitions } from '../data/recordDefinitions.ts';
import type { EntityArchetypeId } from '../types/navigation.ts';
import type { LiveSearchMatch } from '../types/entities.ts';
import {
  formatBillIdLabel,
  formatCongressFilter,
  isPlaceholderEntityKey,
} from './civicPrimitives.ts';
import {
  isMostlyUppercase,
  normalizeCaseName,
  normalizeDisplayName,
} from './displayNormalization.ts';
import {
  computeLawAcronym,
  computeOrgInitials,
  containsTokenAtBoundary,
  containsWholePhrase,
  extractEmbeddedCitations,
  matchesPersonNameWithNicknames,
  isCommonlyCalled,
  normalizeAliasKey,
  parseStructuredQuery,
  surnameOf,
  type ParsedStructuredQuery,
} from './searchQuery.ts';

/** The seat that a member of Congress holds now. */
export interface SeatHeld {
  chamber: string;
  /** Two capital letters. */
  state: string;
  /** 0 for a state with one seat, null for the Senate. */
  district: number | null;
  /** Set when the member list has not caught up with the new Congress yet. */
  fromEndedCongress?: number;
}

/** Facts about a match that decide its place. Never shown to readers. */
export interface SearchRankSignals {
  /** The query is this record's published code, acronym or ID. */
  officialCode?: boolean;
  /** The query is a full official or recorded name of this agency. */
  exactAgencyName?: boolean;
  /** The query names a part of this agency. */
  containsNamedPart?: boolean;
  /** The query is exactly a recorded short name, alias or trade name. */
  exactAlternateName?: boolean;
  /** The agency was replaced by another. */
  historical?: boolean;
  linkedRecords?: number;
  registry?: 'sam' | 'sec';
  congress?: number;
  bioguide?: string;
  currentlyServing?: boolean;
  seat?: SeatHeld;
  /** Published service years, e.g. "1801–1815". */
  serviceYears?: string;
  /** The law's published title contains the query as its acronym, e.g. "(HIPAA)". */
  statedAcronym?: boolean;
  /** False for a named law with no citation on record. */
  hasCitation?: boolean;
  /** The query is a public law number, and this name covers the law from its first page. */
  isWholeLaw?: boolean;
  /** Public law number, e.g. "111-148". */
  publicLaw?: string;
  /** Place in a list that arrived already ordered, from 0. It decides only between equal scores. */
  listPlace?: number;
  /** Verified calibrated_v1 signals. Compare effective scores only within a tier. */
  calibrated?: {
    tier: 0 | 1 | 2 | 3;
    score: number;
    effectiveScore: number;
    plane: 'exact' | 'sparse' | 'dense' | 'hybrid' | 'passage';
  };
  /** Normalized backend relevance score (calibrated [0, 3], legacy BM25 `(3 * raw) / (raw + 12)`, or > 3 via `3 + (raw - 3) / (raw + 9)`). */
  liveScore?: number;
}

export interface RankableSearchMatch extends LiveSearchMatch {
  rank?: SearchRankSignals;
}

const ARCHETYPE_AUTHORITY: Record<EntityArchetypeId, number> = {
  'federal-agency': 90,
  'popular-act': 88,
  'bill-diff': 86,
  'executive-order': 85,
  'court-case': 84,
  court: 82,
  'member-of-congress': 82,
  'congressional-committee': 78,
  'corporate-family': 75,
  'federal-rule': 72,
  'federal-judge': 68,
  'hospital-research': 66,
  'executive-official': 64,
  'atlas-concept': 62,
  'place-district': 60,
  'healthcare-provider': 52,
  'foreign-principal': 50,
  'nonprofit-527': 45,
  'pac-committee': 42,
  'hearing-video': 40,
  'corporate-insider': 38,
  'lobbyist-witness': 36,
  ...fromDefinitions(({ searchRank }) => searchRank),
};

const SUBSIDIARY_KEYWORDS =
  /\b(?:distribution|services|operations|support|logistics|aerospace|capital|financial|holdings|leasing|properties|ventures|solutions|sikorsky|environmental|consulting|partners)\b/i;

const CORPORATE_SUFFIX = /\s+(?:inc|incorporated|corp|corporation|llc|llp|co|company|ltd)$/;

const ORG_LINKED_WEIGHT_ARCHETYPES: ReadonlySet<EntityArchetypeId> = new Set<EntityArchetypeId>([
  'court',
  'hospital-research',
  'corporate-family',
  'nonprofit-527',
  'congressional-committee',
]);

/** Kinds of organization that also register as federal contractors. */
const SAM_GROUP_PRIMARY_ARCHETYPES: ReadonlySet<EntityArchetypeId> = new Set<EntityArchetypeId>([
  'court',
  'corporate-family',
  'federal-agency',
  'hospital-research',
  'nonprofit-527',
]);

function baseName(normalizedTitle: string): string {
  return normalizedTitle.replace(/^the\s+/, '').replace(CORPORATE_SUFFIX, '').trim();
}

function scoreIdentifierMatch(match: RankableSearchMatch, parsed: ParsedStructuredQuery): number {
  const key = match.key.toLowerCase();
  switch (parsed.kind) {
    case 'bill_key':
      return key === parsed.canonical.toLowerCase() ? 700 : 0;
    case 'bill_number':
      return match.archetype === 'bill-diff' && key.endsWith(`-${parsed.billChamber}-${parsed.billNumber}`)
        ? 680 + (match.rank?.congress ?? 0) * 2
        : 0;
    case 'executive_order':
      return match.archetype === 'executive-order' && match.key === parsed.eoNumber ? 700 : 0;
    case 'rin':
      return match.archetype === 'federal-rule' && match.key.toUpperCase() === parsed.canonical ? 700 : 0;
    case 'public_law':
      return match.rank?.publicLaw === parsed.canonical ? 640 + (match.rank.isWholeLaw ? 60 : 0) : 0;
    case 'usc':
      if (match.archetype === 'usc-section' && parsed.definedKey && key === parsed.definedKey.toLowerCase()) {
        return 720;
      }
      return match.rank?.officialCode ? 700 : 0;
    default:
      return match.rank?.officialCode ? 700 : 0;
  }
}

function scoreTitleMatch(normQ: string, match: RankableSearchMatch, hasBackendScore: boolean): number {
  const titleNorm = normalizeAliasKey(match.title);
  if (titleNorm === normQ) return 240;
  if (baseName(titleNorm) === normQ) return 225;
  if (match.engineGroup === 'people' && !normQ.includes(' ')) {
    // A single word is far more often a last name than a first name.
    if (surnameOf(match.title) === normQ) return 170 + (match.rank?.currentlyServing ? 60 : 0);
    return !hasBackendScore && containsTokenAtBoundary(match.title, normQ) ? 60 : 0;
  }
  if (hasBackendScore) return match.aliasNote ? 180 : 0;
  if (titleNorm.startsWith(`${normQ} `)) return 140;
  if (containsTokenAtBoundary(match.title, normQ)) return 95;
  // Short words/acronyms (e.g., "Meta" vs "Commercial Metals", "FEMA" vs "Female") never earn prefix bonuses.
  if (normQ.length >= 6 && (titleNorm.split(' ')[0] ?? '').startsWith(normQ)) return 80;
  return match.aliasNote ? 180 : 0;
}

function scoreCorporateMatch(normQ: string, match: RankableSearchMatch): number {
  const titleNoThe = normalizeAliasKey(match.title).replace(/^the\s+/, '');
  const base = baseName(titleNoThe);
  let bonus = match.rank?.registry === 'sec' ? 35 : 0;
  if (base === normQ) bonus += 40;
  else if (
    normQ.length >= 4 &&
    titleNoThe.startsWith(`${normQ} `) &&
    base.split(' ').length <= 2 &&
    !SUBSIDIARY_KEYWORDS.test(match.title)
  ) {
    bonus += 160;
  } else if (SUBSIDIARY_KEYWORDS.test(match.title) && !SUBSIDIARY_KEYWORDS.test(normQ)) {
    bonus -= 60;
  }
  return bonus;
}

const MAX_LINK_SCORE = 250;
/** Less than the smallest step between two record types, so a place never moves one type past another. */
const MAX_PLACE_SCORE = 0.2;
/**
 * Scales normalized backend relevance so strong body hits outweigh weak title tokens,
 * while staying strictly below exact official-ID, agency-name, law-acronym, and A4 person pins.
 */
const LIVE_SCORE_WEIGHT = 80;

/** Higher scores first. All non-finite numbers tie behind every finite value. */
export function cmpNum(a: number, b: number): number {
  if (!Number.isFinite(a)) return Number.isFinite(b) ? 1 : 0;
  if (!Number.isFinite(b)) return -1;
  return compareOrdinal(b, a);
}

export function compareOrdinal<T extends string | number>(a: T, b: T): number {
  return a === b ? 0 : a < b ? -1 : 1;
}

/**
 * Maps a backend relevance score onto a continuous, strictly non-decreasing scale in [0, 4).
 * Calibrated scores in [0, 3] pass through linearly; scores > 3 compress smoothly via
 * 3 + (raw - 3) / (raw + 9) in (3, 4) with zero cliff.
 */
export function normalizeLiveScore(raw: number | undefined): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return 0;
  return raw <= 3 ? raw : 3 + (raw - 3) / (raw + 9);
}

/**
 * Well-linked organizations come first, but links never lift a partial match above
 * the organization whose full name was typed. One-word names are too common for that.
 */
function scoreLinkedRecords(normQ: string, match: RankableSearchMatch, linked: number): number {
  const isUnlinkedContractor = match.rank?.registry === 'sam' && linked <= 1;
  const isFullName = normQ.includes(' ') && baseName(normalizeAliasKey(match.title)) === baseName(normQ);
  if (isFullName && !isUnlinkedContractor) return MAX_LINK_SCORE + Math.min(linked, 100) * 0.5;
  return (Math.min(linked, 100) / 100) * MAX_LINK_SCORE;
}

function scoreOrganizationMatch(normQ: string, match: RankableSearchMatch): number {
  const rank = match.rank ?? {};
  const linked = rank.linkedRecords ?? 0;
  let score = 0;
  if (rank.exactAgencyName) score += 700;
  if (rank.containsNamedPart) score += 230;
  if (rank.historical) score -= 30;
  if (ORG_LINKED_WEIGHT_ARCHETYPES.has(match.archetype)) score += scoreLinkedRecords(normQ, match, linked);
  if (match.archetype === 'corporate-family') score += scoreCorporateMatch(normQ, match);
  if (rank.registry === 'sam' && linked <= 1) score -= linked === 0 ? 55 : 25;
  if (
    /^[a-z]{2,8}$/.test(normQ) &&
    !rank.officialCode &&
    !normalizeAliasKey(match.title).startsWith(`${normQ} `) &&
    computeOrgInitials(match.title).includes(normQ)
  ) {
    score += 220 + Math.min(linked, 50) * 4;
  }
  return score;
}

function scoreLawAcronym(normQ: string, match: RankableSearchMatch): number {
  if (match.archetype !== 'popular-act' || !/^[a-z]{3,8}$/.test(normQ)) return 0;
  if (isCommonlyCalled(match.title, normQ)) return 640;
  if (match.rank?.statedAcronym) return 120;
  return computeLawAcronym(match.title) === normQ ? 55 : 0;
}

function scoreDomainAndCollisionGuards(
  query: string,
  normQ: string,
  match: RankableSearchMatch,
  parsed: ParsedStructuredQuery,
  hasBackendScore: boolean
): number {
  let delta = 0;
  const embedded = extractEmbeddedCitations(query);
  const titleLower = match.title.toLowerCase();
  const hay = `${match.title} ${match.subtitle}`.toLowerCase();
  const hayNorm = normalizeAliasKey(hay);

  // Pin exact Treasury Decision / CMS code / Section / CFR / U.S.C. hits above bare-number collisions.
  for (const id of [...embedded.tds, ...embedded.cmsCodes, ...embedded.rins, ...embedded.sections]) {
    const idNorm = normalizeAliasKey(id);
    if (idNorm && containsWholePhrase(hay, idNorm)) delta += 720;
  }
  if (embedded.tds.length > 0) {
    const isTd = /\bt\.?\s*d\.?\s*\d{4,5}\b/i.test(hay);
    if (!isTd && (/\bh\.?\s*r\.?\s*\d{4,5}\b/i.test(hay) || /\bsafety zone\b|\bairspace\b|\bzip\b/i.test(hay))) {
      delta -= 320;
    }
  }
  // Suppress bare year-token collisions (e.g., "7 U.S.C. 2012" matching 2012 airline orders).
  if (parsed.kind === 'usc' && parsed.uscSection && /^(?:19|20)\d{2}$/.test(parsed.uscSection)) {
    const mentionsUsc = /\bu\.?\s*s\.?\s*c\.?\b/i.test(hay) || match.archetype === 'usc-section' || match.archetype === 'popular-act';
    if (!mentionsUsc && new RegExp(`\\b${parsed.uscSection}\\b`).test(hay)) delta -= 520;
  }
  // Guard short acronym/name prefix collisions ("Meta" vs Metals, "FEMA" vs Female, "CIRCIA" vs Citric/ONECICADA).
  if (/^(?:meta|fema|circia|epa|camt)$/i.test(normQ)) {
    const wholeInTitle = containsTokenAtBoundary(match.title, normQ);
    if (!wholeInTitle && !match.aliasNote && !match.rank?.officialCode) {
      if (/\b(?:metals?|female|citric|onecicada|far not required)\b/i.test(match.title)) delta -= 360;
      else if (new RegExp(`\\b${normQ}[a-z]+\\b`, 'i').test(match.title)) delta -= 200;
    }
  }
  if (normQ === 'irs 990' && !/\b(?:990|irs|tax[- ]exempt|nonprofit)\b/i.test(hay)) {
    delta -= 280;
  }
  if (normQ === 'medicare' && match.archetype === 'federal-agency' && /medicare & medicaid|centers for medicare/i.test(titleLower)) {
    delta += 420;
  }
  if (normQ === 'chamber of commerce' && /\bunited states of america\b/i.test(titleLower)) {
    delta += 340;
  }
  if (normQ === 'department of justice' && match.archetype === 'federal-agency') {
    delta += 360;
  }
  // Demote 1940s-1950s appropriations acts when searching an agency by name without a year.
  if (match.archetype === 'popular-act' && !/\b19\d{2}\b/.test(query) && /\b19[0-5]\d\b/.test(match.title)) {
    delta -= 140;
  }
  // Prefer federal rules above state rule comments by default.
  const isStateComment =
    match.dataset === 'state-comments' ||
    match.archetypeLabel === 'State rule comment' ||
    /\bstate rule comment\b/i.test(match.subtitle);
  if (isStateComment && !/\bstate\s+comment|virginia|california|texas\b/i.test(query)) {
    delta -= 150;
  }
  // Gentle recency tiebreaker for local/unscored rankings (newer Congress NDAAs/bills & recent rules).
  // Live/calibrated scores already carry `thm_ux2` recency in `ddkSearchMerge.ts`.
  if (!hasBackendScore) {
    const congressMatch = match.rank?.congress ?? (match.archetype === 'bill-diff' ? Number(/^(\d{2,3})-/.exec(match.key)?.[1]) : 0);
    if (match.archetype === 'bill-diff' && Number.isFinite(congressMatch) && congressMatch > 0) {
      delta += Math.max(0, congressMatch - 95) * 0.35;
    }
    const pubYear = Number(/^(\d{4})/.exec(match.date ?? '')?.[1] ?? 0);
    if ((match.archetype === 'federal-rule' || match.archetype === 'popular-act') && pubYear >= 1980 && pubYear <= 2030) {
      delta += (pubYear - 1980) * 0.08;
    }
  }
  // Guard "USAspending county grants" from "GRANT COUNTY" election surveys.
  if (normQ.includes('usaspending') && /\belection\b/i.test(hayNorm)) delta -= 220;
  return delta;
}

export function scoreMatchRelevance(
  query: string,
  match: RankableSearchMatch,
  parsed: ParsedStructuredQuery = parseStructuredQuery(query),
  // The merge has already normalized, boosted and discounted this score.
  liveScore = match.rank?.liveScore === undefined ? undefined : normalizeLiveScore(match.rank.liveScore)
): number {
  const normQ = normalizeAliasKey(query);
  const hasBackendScore = liveScore !== undefined;
  const authority = Object.hasOwn(ARCHETYPE_AUTHORITY, match.archetype) ? ARCHETYPE_AUTHORITY[match.archetype] : 0;
  let score =
    (authority ?? 0) * 0.25 +
    scoreIdentifierMatch(match, parsed) +
    scoreTitleMatch(normQ, match, hasBackendScore) +
    scoreLawAcronym(normQ, match) +
    scoreDomainAndCollisionGuards(query, normQ, match, parsed, hasBackendScore);

  if (match.engineGroup === 'organizations') score += scoreOrganizationMatch(normQ, match);
  if (match.rank?.exactAlternateName) score += 200;
  if (hasBackendScore) {
    score += liveScore * LIVE_SCORE_WEIGHT;
  }
  if (match.rank?.listPlace !== undefined) score += MAX_PLACE_SCORE / (1 + match.rank.listPlace);

  // Person full name (including common first-name nicknames) beats PACs/programs and full-text rivals (A4).
  if (
    (match.archetype === 'member-of-congress' || match.archetype === 'federal-judge') &&
    (normalizeAliasKey(match.title) === normQ || matchesPersonNameWithNicknames(match.title, query))
  ) {
    score += 600;
  }

  // Demote court cases on plain company/word queries lacking legal-citation cues (A6);
  // keep camelCase/unique party names (e.g. "VanDerStok") unpenalized and boost "X v. Y" (H9).
  const looksLegalQuery = /\b(?:v|vs|court|case|scotus|amendment|u\.s\.)\b/i.test(query);
  const looksCaseVsQuery = /\b(?:v|vs)\.?\s+[a-z]/i.test(query);
  const looksUniqueCaseName =
    /[a-z][A-Z]/.test(query.trim()) ||
    (!normQ.includes(' ') && normQ.length >= 7 && containsTokenAtBoundary(match.title, normQ));
  if (match.archetype === 'court-case') {
    if (!looksLegalQuery && !looksUniqueCaseName) score -= 240;
    else if (looksCaseVsQuery) score += 180;
  }

  // Demote PACs/committees on plain person/company/law/case queries
  if (match.archetype === 'pac-committee' && !/\b(?:pac|committee|fund)\b/i.test(query)) {
    score -= looksCaseVsQuery ? 120 : 35;
  }
  return score;
}

function mergeRankSignals(
  fallbackRank: SearchRankSignals | undefined,
  preferredRank: SearchRankSignals | undefined
): SearchRankSignals | undefined {
  if (!fallbackRank && !preferredRank) return undefined;
  const merged: SearchRankSignals = { ...fallbackRank, ...preferredRank };
  if (fallbackRank?.liveScore !== undefined || preferredRank?.liveScore !== undefined) {
    merged.liveScore = Math.max(
      normalizeLiveScore(fallbackRank?.liveScore),
      normalizeLiveScore(preferredRank?.liveScore)
    );
  }
  return merged;
}

function mergeMemberMatch(
  prev: RankableSearchMatch,
  next: RankableSearchMatch
): RankableSearchMatch {
  const canonical = prev.key.startsWith('person:') && !next.key.startsWith('person:') ? next : prev;
  const other = canonical === prev ? next : prev;
  const years = canonical.rank?.serviceYears ? undefined : other.rank?.serviceYears;
  // A subtitle that only repeats the type label says less than the years served.
  const known = canonical.subtitle === canonical.archetypeLabel ? '' : canonical.subtitle;
  return {
    ...canonical,
    subtitle: years ? [known, years].filter(Boolean).join(' · ') : canonical.subtitle,
    rank: mergeRankSignals(other.rank, canonical.rank),
  };
}

function formatResultTitle(match: LiveSearchMatch): string {
  if (match.archetype === 'court-case') return normalizeCaseName(match.title, 'people') || match.title;
  // Bills, rules, hearings and reports have published titles. Only ALL-CAPS ones are recased.
  if (match.engineGroup === 'legal-policy' && !isMostlyUppercase(match.title)) return match.title;
  return normalizeDisplayName(match.title) || match.title;
}

/** Drops placeholder keys and joins results that share a record ID. */
function dedupeByRecord(matches: RankableSearchMatch[]): RankableSearchMatch[] {
  const byRecord = new Map<string, RankableSearchMatch>();
  for (const m of matches) {
    if (isPlaceholderEntityKey(m.key)) continue;
    const match = { ...m, title: formatResultTitle(m) };
    const recordKey = searchRecordKey(m);
    const prev = byRecord.get(recordKey);
    if (!prev) byRecord.set(recordKey, match);
    else if (match.rank?.bioguide) byRecord.set(recordKey, mergeMemberMatch(prev, match));
    else {
      const [shorter, longer] =
        match.subtitle.length > prev.subtitle.length ? [prev, match] : [match, prev];
      byRecord.set(recordKey, { ...longer, rank: mergeRankSignals(shorter.rank, longer.rank) });
    }
  }
  return Array.from(byRecord.values());
}

/** One key per real record, so a lawmaker found in two sources is counted once. */
export function searchRecordKey(match: RankableSearchMatch): string {
  return match.rank?.bioguide
    ? `bioguide:${match.rank.bioguide.toUpperCase()}`
    : `${match.archetype}:${match.key.toLowerCase()}`;
}

function sameNameNote(match: LiveSearchMatch): string {
  if (match.engineGroup === 'people') return 'not confirmed as the same person';
  if (match.engineGroup === 'organizations') return 'not confirmed as the same organization';
  if (match.archetype === 'popular-act') return 'not confirmed as the same law';
  return 'not confirmed as the same record';
}

function labelRegistry(match: RankableSearchMatch): RankableSearchMatch {
  if (match.archetype !== 'corporate-family' || !match.rank?.registry) return match;
  const label =
    match.rank.registry === 'sec' ? 'SEC filing registrant' : 'Federal contractor (SAM.gov)';
  return { ...match, subtitle: [label, match.subtitle].filter(Boolean).join(' · ') };
}

/** Tells apart results of the same type and name. Records without any detail say so. */
function labelSameNameRecords(
  matches: RankableSearchMatch[]
): { match: RankableSearchMatch; unconfirmed: boolean }[] {
  const nameKey = (m: LiveSearchMatch) => `${m.archetype}:${normalizeAliasKey(m.title)}`;
  const counts = new Map<string, number>();
  for (const m of matches) counts.set(nameKey(m), (counts.get(nameKey(m)) ?? 0) + 1);

  return matches.map((m) => {
    if ((counts.get(nameKey(m)) ?? 0) < 2) return { match: m, unconfirmed: false };
    const labeled = labelRegistry(m);
    const detail = labeled.subtitle.trim().toLowerCase();
    if (detail && detail !== labeled.archetypeLabel.toLowerCase()) {
      return { match: labeled, unconfirmed: false };
    }
    const subtitle = `${labeled.archetypeLabel} · Another record with this name, ${sameNameNote(labeled)}`;
    return { match: { ...labeled, subtitle }, unconfirmed: true };
  });
}

function isBareAcronymLaw(match: RankableSearchMatch, normQ: string): boolean {
  return (
    match.archetype === 'popular-act' &&
    match.rank?.hasCitation === false &&
    normalizeAliasKey(match.title) === normQ
  );
}

/**
 * For an acronym query: drops the bare acronym entry when the full statute is
 * present (M6), and keeps at most two laws whose initials merely happen to match (M4).
 */
function limitAcronymLaws(matches: RankableSearchMatch[], normQ: string): RankableSearchMatch[] {
  if (!/^[a-z]{3,8}$/.test(normQ)) return matches;
  const laws = matches.filter((m) => m.archetype === 'popular-act');
  const hasFullStatute = laws.some((m) => !isBareAcronymLaw(m, normQ) && normalizeAliasKey(m.title) !== normQ);
  const capInitials = laws.length < matches.length;
  let initialsOnly = 0;
  return matches.filter((m) => {
    if (m.archetype !== 'popular-act') return true;
    if (hasFullStatute && isBareAcronymLaw(m, normQ)) return false;
    const byInitials =
      !m.rank?.statedAcronym &&
      !isCommonlyCalled(m.title, normQ) &&
      normalizeAliasKey(m.title) !== normQ &&
      computeLawAcronym(m.title) === normQ;
    if (!capInitials || !byInitials) return true;
    initialsOnly += 1;
    return initialsOnly <= 2;
  });
}

export function rankSearchMatches(
  rawQuery: string,
  matches: RankableSearchMatch[]
): RankableSearchMatch[] {
  const parsed = parseStructuredQuery(rawQuery);
  const scored = labelSameNameRecords(dedupeByRecord(matches)).map(({ match, unconfirmed }) => ({
    match,
    score: scoreMatchRelevance(rawQuery, match, parsed) - (unconfirmed ? 120 : 0),
  }));
  scored.sort(
    (a, b) =>
      cmpNum(a.score, b.score) ||
      a.match.title.length - b.match.title.length ||
      compareOrdinal(a.match.key, b.match.key)
  );
  const ranked = limitAcronymLaws(scored.map((s) => s.match), normalizeAliasKey(rawQuery));
  return groupSameNameSamRegistrations(linkLawsAndBills(ranked));
}

/**
 * Places SAM.gov contractor registrations under an organization with exactly the
 * same name instead of repeating them. The shared name is not proof of identity,
 * and the label says so. People, laws and political committees never take them.
 */
function groupSameNameSamRegistrations(matches: RankableSearchMatch[]): RankableSearchMatch[] {
  const isSam = (m: RankableSearchMatch) => m.rank?.registry === 'sam' && !m.externalUrl;
  const primaryByName = new Map<string, RankableSearchMatch>();
  for (const m of matches) {
    if (isSam(m) || m.externalUrl || !SAM_GROUP_PRIMARY_ARCHETYPES.has(m.archetype)) continue;
    const name = normalizeAliasKey(m.title);
    if (name && !primaryByName.has(name)) primaryByName.set(name, m);
  }

  const registrationsOf = new Map<RankableSearchMatch, RankableSearchMatch[]>();
  const rest = matches.filter((m) => {
    const primary = isSam(m) ? primaryByName.get(normalizeAliasKey(m.title)) : undefined;
    if (!primary) return true;
    registrationsOf.set(primary, [...(registrationsOf.get(primary) ?? []), m]);
    return false;
  });

  return rest.map((m) => {
    const registrations = registrationsOf.get(m);
    if (!registrations) return m;
    const noun = registrations.length === 1 ? 'registration' : 'registrations';
    const tag = `+${registrations.length} SAM.gov ${noun} with the same name, not confirmed as the same organization`;
    return {
      ...m,
      subtitle: [m.subtitle, tag].filter(Boolean).join(' · '),
      groupedSamRegistrations: registrations,
    };
  });
}

/** Cross-links a named law and the bill that enacted it when their public law numbers agree. */
function linkLawsAndBills(matches: RankableSearchMatch[]): RankableSearchMatch[] {
  const byLaw = (archetype: EntityArchetypeId) => {
    const found = new Map<string, RankableSearchMatch>();
    for (const m of matches) {
      const law = m.rank?.publicLaw;
      if (law && m.archetype === archetype && !found.has(law)) found.set(law, m);
    }
    return found;
  };
  const bills = byLaw('bill-diff');
  const acts = byLaw('popular-act');

  return matches.map((m) => {
    const law = m.rank?.publicLaw;
    const bill = law && m.archetype === 'popular-act' ? bills.get(law) : undefined;
    if (bill) {
      const congress = Number(bill.key.split('-')[0]);
      return {
        ...m,
        relatedLabel: `Also view enacted bill ${formatBillIdLabel(bill.key)} (${formatCongressFilter(congress)})`,
        relatedHref: `#/entity/bill-diff/${encodeURIComponent(bill.key)}`,
      };
    }
    const act = law && m.archetype === 'bill-diff' ? acts.get(law) : undefined;
    if (act) {
      return {
        ...m,
        relatedLabel: `Also view statute summary: ${act.title}`,
        relatedHref: `#/entity/popular-act/${encodeURIComponent(act.key)}`,
      };
    }
    return m;
  });
}

/** Removes the ranking facts before results leave the server. */
export function toPublicSearchMatch(match: RankableSearchMatch): LiveSearchMatch {
  const { rank: _rank, groupedSamRegistrations, ...rest } = match;
  return groupedSamRegistrations
    ? { ...rest, groupedSamRegistrations: groupedSamRegistrations.map(toPublicSearchMatch) }
    : rest;
}
