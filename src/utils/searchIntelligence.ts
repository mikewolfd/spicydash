/**
 * Pure search intelligence module implementing CL-UX-1 rules UX-02 to UX-12
 * and Amendments 1–5 (zero server/DOM imports so it runs fast in `check:search`).
 */
import type { EntityArchetypeId } from '../types/navigation.ts';
import type { LiveSearchMatch } from '../types/entities.ts';
import {
  INTENT_MODIFIERS,
  SEARCH_ALIASES,
  TYPO_VOCABULARY,
  VERIFIED_SEARCH_EXAMPLES,
  type SearchAliasEntry,
  type SearchAliasTarget,
} from '../data/searchAliases.ts';
import { isPlaceholderEntityKey } from './civicPrimitives.ts';
import { normalizeCaseName, normalizeDisplayName } from './displayNormalization.ts';

export { SEARCH_ALIASES, TYPO_VOCABULARY, VERIFIED_SEARCH_EXAMPLES };
export type { SearchAliasEntry, SearchAliasTarget };

export interface IntentModifierMatch {
  modifier: string;
  strippedQuery: string;
  insightId: string;
  actionLabel: string;
}

export interface ParsedStructuredQuery {
  raw: string;
  normalized: string;
  kind:
    | 'empty'
    | 'placeholder'
    | 'zip'
    | 'phone'
    | 'sql_noise'
    | 'bill_key'
    | 'bill_number'
    | 'executive_order'
    | 'rin'
    | 'cfr'
    | 'usc'
    | 'fec_committee'
    | 'fec_candidate'
    | 'bioguide'
    | 'ein'
    | 'npi'
    | 'cik'
    | 'uei'
    | 'docket'
    | 'general';
  canonical: string;
  billChamber?: 'hr' | 's' | 'hjres' | 'sjres' | 'hres' | 'sres';
  billNumber?: string;
  congress?: string;
  eoNumber?: string;
}

const ALIAS_LOOKUP = new Map<string, SearchAliasEntry>(
  SEARCH_ALIASES.map((e) => [e.alias, e])
);

function cleanSpaces(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9\s.-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function normalizeAliasKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\b([a-z])\.([a-z])\.([a-z])\./g, '$1$2$3')
    .replace(/\b(h|s)\.j\.res\./g, '$1jres')
    .replace(/\b(h|s)\.res\./g, '$1res')
    .replace(/\b([a-z])\.([a-z])\./g, '$1$2')
    .replace(/\b([a-z])\.([a-z])\b/g, '$1$2')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const LAW_CONNECTOR_WORDS = new Set([
  'of', 'the', 'and', 'for', 'in', 'on', 'to', 'by', 'at', 'a', 'an', 'with', 'or', 'as', 'from',
]);

export const CURATED_MAJOR_LAW_ACRONYMS = new Set([
  'hipaa', 'ferpa', 'foia', 'nepa', 'erisa', 'fisa', 'rico', 'cobra', 'tarp',
  'aca', 'ira', 'cares', 'chips', 'ada', 'fmla', 'osha', 'fcra', 'fdcpa',
  'fara', 'lda', 'rcra', 'cercla', 'cfaa', 'dmca', 'coppa', 'glba', 'nlra',
  'flsa', 'ecoa', 'tila', 'respa', 'tcpa', 'esa', 'caa', 'cwa', 'sdwa',
  'nfa', 'gca', 'vawa', 'vra', 'ucmj', 'ftca', 'hitech', 'pslra', 'warn',
  'wioa', 'apa', 'idea', 'phsa',
]);

/**
 * Computes the standard initialism of a federal statute title by stripping
 * parenthetical acronyms and trailing "of YYYY", dropping short connectors,
 * and joining remaining leading letters (e.g., HIPAA, FERPA, NEPA, ERISA).
 */
export function computeLawAcronym(title: string): string {
  const cleaned = title
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\bof\s+(?:1[789]|20)\d{2}\b/gi, ' ')
    .replace(/&/g, ' ')
    .replace(/[^a-zA-Z0-9\s-]+/g, ' ')
    .trim();
  if (!cleaned) return '';
  const words = cleaned
    .split(/[\s-]+/)
    .filter((w) => w.length > 0 && !/^\d+$/.test(w) && !LAW_CONNECTOR_WORDS.has(w.toLowerCase()));
  if (words.length < 3) return '';
  return words.map((w) => w[0].toLowerCase()).join('');
}

/**
 * Computes candidate initials for an organization name (e.g.
 * "American Medical Association" -> ["ama"],
 * "National Rifle Association of America" -> ["nraa", "nra"]).
 */
export function computeOrgInitials(name: string): string[] {
  const base = name
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[.,]/g, ' ')
    .replace(/\s+(?:inc|incorporated|corp|corporation|llc|llp|co|company|ltd|lp)$/i, '')
    .trim();
  if (!base) return [];
  const toInitials = (text: string): string => {
    const words = text
      .split(/[\s&-]+/)
      .filter((w) => w.length > 0 && !/^\d+$/.test(w) && !LAW_CONNECTOR_WORDS.has(w.toLowerCase()));
    if (words.length < 2) return '';
    const joined = words.map((w) => w[0].toLowerCase()).join('');
    return joined.length >= 2 && joined.length <= 8 ? joined : '';
  };
  const out = new Set<string>();
  const full = toInitials(base);
  if (full) out.add(full);
  const withoutCountry = base.replace(/\s+of\s+(?:the\s+)?(?:america|united\s+states|u\s+s)$/i, '').trim();
  if (withoutCountry !== base) {
    const shortInit = toInitials(withoutCountry);
    if (shortInit) out.add(shortInit);
  }
  return Array.from(out);
}

export function lookupSearchAlias(rawQuery: string): SearchAliasEntry | undefined {
  return ALIAS_LOOKUP.get(normalizeAliasKey(rawQuery));
}

export function stripIntentModifier(rawQuery: string): IntentModifierMatch | null {
  const norm = normalizeAliasKey(rawQuery);
  if (!norm || ALIAS_LOOKUP.has(norm)) return null;
  const parts = norm.split(' ').filter(Boolean);
  if (parts.length < 2) return null;
  const last = parts[parts.length - 1];
  const mod = INTENT_MODIFIERS.find((m) => m.word === last);
  if (!mod) return null;
  const stripped = parts.slice(0, -1).join(' ').trim();
  if (stripped.length < 2) return null;
  return {
    modifier: mod.word,
    strippedQuery: stripped,
    insightId: mod.insightId,
    actionLabel: mod.actionLabel,
  };
}

export function parseStructuredQuery(rawQuery: string): ParsedStructuredQuery {
  const raw = rawQuery.trim();
  const normalized = cleanSpaces(raw);
  if (!raw) return { raw, normalized: '', kind: 'empty', canonical: '' };
  if (isPlaceholderEntityKey(raw)) return { raw, normalized, kind: 'placeholder', canonical: raw };
  if (/^\d{5}(-\d{4})?$/.test(raw)) return { raw, normalized, kind: 'zip', canonical: raw.slice(0, 5) };
  if (/^(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}$/.test(raw)) {
    return { raw, normalized, kind: 'phone', canonical: raw };
  }
  if (/^[^a-zA-Z0-9]+$/.test(raw) || /\b(?:drop\s+table|select\s+\*|union\s+select)\b/i.test(raw)) {
    return { raw, normalized, kind: 'sql_noise', canonical: raw };
  }

  const billKeyMatch = raw.match(/^(\d{2,3})-(hr|s|hjres|sjres|hres|sres)-(\d+)$/i);
  if (billKeyMatch) {
    const [, congress, chamberRaw, num] = billKeyMatch;
    const billChamber = chamberRaw.toLowerCase() as ParsedStructuredQuery['billChamber'];
    return { raw, normalized, kind: 'bill_key', canonical: `${congress}-${billChamber}-${num}`, congress, billChamber, billNumber: num };
  }

  const billNumMatch = raw.match(/^(h\.?\s*j\.?\s*res\.?|s\.?\s*j\.?\s*res\.?|h\.?\s*res\.?|s\.?\s*res\.?|h\.?\s*r\.?|s\.?)\s*(\d+)$/i);
  if (billNumMatch) {
    const cRaw = billNumMatch[1].toLowerCase().replace(/[^a-z]/g, '');
    const billChamber = (
      cRaw === 'hr' ? 'hr' : cRaw === 's' ? 's' : cRaw === 'hjres' ? 'hjres' : cRaw === 'sjres' ? 'sjres' : cRaw === 'hres' ? 'hres' : 'sres'
    ) as ParsedStructuredQuery['billChamber'];
    const num = billNumMatch[2];
    const displayChamber =
      billChamber === 'hr' ? 'H.R.' : billChamber === 's' ? 'S.' : billChamber === 'hjres' ? 'H.J.Res.' : billChamber === 'sjres' ? 'S.J.Res.' : billChamber === 'hres' ? 'H.Res.' : 'S.Res.';
    return { raw, normalized, kind: 'bill_number', canonical: `${displayChamber} ${num}`, billChamber, billNumber: num };
  }

  const eoMatch = raw.match(/^(?:executive\s+order|e\.?\s*o\.?)\s*(?:no\.?\s*)?(\d{4,5})$/i);
  if (eoMatch) {
    return { raw, normalized, kind: 'executive_order', canonical: `EO ${eoMatch[1]}`, eoNumber: eoMatch[1] };
  }

  const upper = raw.toUpperCase();
  if (/^(?:RIN\s*)?\d{4}-[A-Z]{2}\d{2}$/.test(upper)) {
    return { raw, normalized, kind: 'rin', canonical: upper.replace(/^RIN\s*/, '') };
  }
  if (/^\d{1,2}\s*C\.?F\.?R\.?(?:\s+(?:PART\s+)?[\d.]+)?$/i.test(raw)) {
    return { raw, normalized, kind: 'cfr', canonical: upper.replace(/\s+/g, ' ').replace(/C\.?F\.?R\.?/, 'CFR') };
  }
  if (/^\d{1,2}\s*U\.?\s*S\.?\s*C\.?\s*(?:§\s*)?[\dA-Za-z.-]+$/i.test(raw)) {
    return { raw, normalized, kind: 'usc', canonical: upper.replace(/U\.?\s*S\.?\s*C\.?/, 'U.S.C.') };
  }
  if (/^[A-Z]{2,6}(-[A-Z0-9]{1,8}){0,3}-\d{4}-\d{3,6}$/.test(upper)) {
    return { raw, normalized, kind: 'docket', canonical: upper };
  }
  if (/^C\d{8}$/.test(upper)) return { raw, normalized, kind: 'fec_committee', canonical: upper };
  if (/^[HSP]\d[A-Z]{2}\d{5}$/.test(upper)) return { raw, normalized, kind: 'fec_candidate', canonical: upper };
  if (/^[A-Z]\d{6}$/.test(upper)) return { raw, normalized, kind: 'bioguide', canonical: upper };
  if (/^\d{2}-\d{7}$/.test(raw)) return { raw, normalized, kind: 'ein', canonical: raw };
  if (/^\d{10}$/.test(raw)) return { raw, normalized, kind: 'npi', canonical: raw };
  if (/^CIK\s*\d{4,10}$/i.test(raw)) return { raw, normalized, kind: 'cik', canonical: upper.replace(/\s+/g, ' ') };
  if (/^[A-Z0-9]{12}$/.test(upper) && /[A-Z]/.test(upper) && /\d/.test(upper)) {
    return { raw, normalized, kind: 'uei', canonical: upper };
  }
  return { raw, normalized, kind: 'general', canonical: normalized };
}

export function buildUnsupportedQueryMessage(parsed: ParsedStructuredQuery): string | null {
  if (parsed.kind === 'zip') {
    return "ZIP codes aren't searchable yet. Try a bill number, agency, organization name, or policy topic.";
  }
  if (parsed.kind === 'phone') {
    return "Phone numbers aren't searchable here. Try an agency, organization name, person, or federal ID.";
  }
  if (parsed.kind === 'sql_noise') {
    return 'Enter a plain name, bill number, topic, or federal ID to search public records.';
  }
  if (parsed.kind === 'placeholder') {
    return `“${parsed.raw}” is a placeholder value, not a specific federal record. Try a bill number, agency, or organization name.`;
  }
  return null;
}

export function containsTokenAtBoundary(haystack: string, token: string): boolean {
  const h = ` ${normalizeAliasKey(haystack)} `;
  const t = normalizeAliasKey(token);
  if (!t || h.trim().length === 0) return false;
  if (t.length <= 3 || /^\d+$/.test(t)) return h.includes(` ${t} `);
  return h.includes(` ${t}`);
}

export function matchesAllTokensAtBoundary(haystack: string, tokens: string[]): boolean {
  if (tokens.length === 0) return false;
  return tokens.every((t) => containsTokenAtBoundary(haystack, t));
}

export function damerauLevenshtein(a: string, b: string): number {
  const s = a.toLowerCase();
  const t = b.toLowerCase();
  if (s === t) return 0;
  if (!s.length) return t.length;
  if (!t.length) return s.length;

  const dp: number[][] = Array.from({ length: s.length + 1 }, () =>
    new Array<number>(t.length + 1).fill(0)
  );
  for (let i = 0; i <= s.length; i++) dp[i][0] = i;
  for (let j = 0; j <= t.length; j++) dp[0][j] = j;

  for (let i = 1; i <= s.length; i++) {
    for (let j = 1; j <= t.length; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && s[i - 1] === t[j - 2] && s[i - 2] === t[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
      }
    }
  }
  return dp[s.length][t.length];
}

export function suggestTypoCorrection(
  rawQuery: string,
  hasStrongMatch: boolean,
  extraVocabulary: readonly string[] = []
): { corrected: string; distance: number } | null {
  if (hasStrongMatch) return null;
  const q = normalizeAliasKey(rawQuery);
  if (!q || q.length < 4 || /^\d+$/.test(q)) return null;
  if (parseStructuredQuery(rawQuery).kind !== 'general') return null;

  const maxDist = q.length <= 6 ? 1 : 2;
  let best: { corrected: string; distance: number } | null = null;
  const seen = new Set<string>();
  for (const term of [...TYPO_VOCABULARY, ...extraVocabulary]) {
    const normTerm = normalizeAliasKey(term);
    if (!normTerm || normTerm === q || seen.has(normTerm)) continue;
    seen.add(normTerm);
    if (Math.abs(normTerm.length - q.length) > maxDist) continue;
    const dist = damerauLevenshtein(q, normTerm);
    if (dist > 0 && dist <= maxDist && (!best || dist < best.distance || (dist === best.distance && term.length < best.corrected.length))) {
      best = { corrected: term, distance: dist };
    }
  }
  return best;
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
  'usc-section': 70,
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
};

const FIRST_NAME_NICKNAME_GROUPS: readonly (readonly string[])[] = [
  ['bernie', 'bernard'], ['ted', 'rafael', 'theodore', 'edward'], ['chuck', 'charles', 'charlie'],
  ['mike', 'michael'], ['bob', 'rob', 'bobby', 'robert'], ['bill', 'billy', 'will', 'william'],
  ['dick', 'rick', 'rich', 'richard'], ['jim', 'jimmy', 'james'], ['joe', 'joseph'],
  ['tom', 'tommy', 'thomas'], ['liz', 'beth', 'elizabeth'], ['mitch', 'addison', 'mitchell'],
  ['pat', 'patrick', 'patricia'], ['chris', 'christopher'], ['dan', 'danny', 'daniel'],
  ['sam', 'samuel'], ['ed', 'eddie', 'edward'], ['tim', 'timothy'],
  ['steve', 'steven', 'stephen'], ['matt', 'matthew'], ['ben', 'benjamin'],
  ['al', 'albert', 'alan'], ['ron', 'ronald'], ['don', 'donald'],
  ['pete', 'peter'], ['tony', 'anthony'], ['nick', 'nicholas'],
  ['greg', 'gregory'], ['jeff', 'jeffrey'], ['dave', 'david'],
  ['andy', 'andrew'], ['josh', 'joshua'], ['ken', 'kenneth'],
  ['larry', 'lawrence'], ['jerry', 'gerald'], ['alex', 'alexander', 'alexandria'],
];

const NICKNAME_MAP = new Map<string, Set<string>>();
for (const group of FIRST_NAME_NICKNAME_GROUPS) {
  for (const name of group) {
    let set = NICKNAME_MAP.get(name);
    if (!set) {
      set = new Set<string>();
      NICKNAME_MAP.set(name, set);
    }
    for (const alt of group) set.add(alt);
  }
}

export function getFirstNameVariants(firstName: string): string[] {
  const norm = normalizeAliasKey(firstName);
  if (!norm) return [];
  const set = NICKNAME_MAP.get(norm);
  return set ? Array.from(set) : [norm];
}

export function matchesPersonNameWithNicknames(
  candidateName: string,
  queryName: string
): boolean {
  const cTokens = normalizeAliasKey(candidateName).split(' ').filter(Boolean);
  const qTokens = normalizeAliasKey(queryName).split(' ').filter(Boolean);
  if (qTokens.length < 2 || cTokens.length < 2) return false;
  const qLast = qTokens[qTokens.length - 1];
  const cLast = cTokens[cTokens.length - 1];
  if (qLast !== cLast) return false;
  const qFirstVars = new Set(getFirstNameVariants(qTokens[0]));
  return cTokens.slice(0, -1).some((tok) => qFirstVars.has(tok));
}

function extractBioguideId(match: LiveSearchMatch): string | null {
  if (/^[A-Z]\d{6}$/i.test(match.key)) return match.key.toUpperCase();
  const m = match.subtitle.match(/\bBioguide\s+([A-Z]\d{6})\b/i);
  return m ? m[1].toUpperCase() : null;
}

const SUBSIDIARY_KEYWORDS =
  /\b(?:distribution|services|operations|support|logistics|aerospace|capital|financial|holdings|leasing|properties|ventures|solutions|sikorsky|environmental|consulting|partners)\b/i;

function parseLinkedRecordCount(subtitle: string): number {
  const m = subtitle.match(/(\d[\d,]*)\s+linked\s+records?/i);
  return m ? Number(m[1].replace(/,/g, '')) || 0 : 0;
}

function parseCongressNumber(subtitle: string): number {
  const m = subtitle.match(/\b(\d{2,3})(?:st|nd|rd|th)\s+Congress\b/i);
  return m ? Number(m[1]) || 0 : 0;
}

const ORG_LINKED_WEIGHT_ARCHETYPES: ReadonlySet<EntityArchetypeId> = new Set([
  'court',
  'hospital-research',
  'corporate-family',
  'nonprofit-527',
  'congressional-committee',
]);

function isSamRegistrantMatch(match: LiveSearchMatch): boolean {
  if (/^SAM\.gov registrant$/i.test(match.archetypeLabel)) return true;
  if (/Federal contractor \(SAM\.gov\)/i.test(match.subtitle)) return true;
  return (
    match.archetype === 'corporate-family' &&
    /\bUEI\s+[A-Z0-9]{12}\b/i.test(match.subtitle) &&
    !/\bSEC\s+CIK\b/i.test(match.subtitle)
  );
}

function hasExactQuotedShortNameMatch(subtitle: string, normQ: string): boolean {
  if (!normQ) return false;
  const quoted = subtitle.match(/(?:Short name|Also known as|Doing business as)\s+[“"]([^”"]+)[”"]/i);
  if (!quoted) return false;
  return normalizeAliasKey(quoted[1]) === normQ;
}

function scoreCorporateMatch(normQ: string, match: LiveSearchMatch): number {
  const titleNorm = normalizeAliasKey(match.title);
  const titleNoThe = titleNorm.replace(/^the\s+/, '');
  const baseTitle = titleNoThe
    .replace(/\s+(?:inc|incorporated|corp|corporation|llc|llp|co|company|ltd)$/, '')
    .trim();
  const words = baseTitle.split(' ').filter(Boolean);

  let bonus = 0;
  if (baseTitle === normQ) bonus += 40;
  else if (
    normQ.length >= 4 &&
    titleNoThe.startsWith(`${normQ} `) &&
    words.length <= 2 &&
    !SUBSIDIARY_KEYWORDS.test(match.title)
  ) {
    bonus += 160;
  } else if (SUBSIDIARY_KEYWORDS.test(match.title) && !SUBSIDIARY_KEYWORDS.test(normQ)) {
    bonus -= 60;
  }
  if (/\bSEC\s+CIK\b/i.test(match.subtitle)) bonus += 35;
  return bonus;
}

function scoreMatchRelevance(query: string, match: LiveSearchMatch, parsed: ParsedStructuredQuery): number {
  const normQ = normalizeAliasKey(query);
  const titleNorm = normalizeAliasKey(match.title);
  let score = (ARCHETYPE_AUTHORITY[match.archetype] ?? 30) * 0.25;

  if (parsed.kind === 'bill_key' && match.key.toLowerCase() === parsed.canonical.toLowerCase()) {
    score += 500;
  } else if (
    parsed.kind === 'bill_number' &&
    match.archetype === 'bill-diff' &&
    normalizeAliasKey(match.title.split(':')[0] ?? '') === normalizeAliasKey(parsed.canonical)
  ) {
    score += 480 + parseCongressNumber(match.subtitle) * 2;
  } else if (parsed.kind === 'executive_order' && match.archetype === 'executive-order' && match.key === parsed.eoNumber) {
    score += 500;
  } else if (parsed.kind === 'rin' && match.archetype === 'federal-rule' && match.key.toUpperCase() === parsed.canonical) {
    score += 500;
  }

  // General federal agency acronym / short-name match across ALL agencies (A2)
  if (match.archetype === 'federal-agency') {
    const firstSub = normalizeAliasKey(match.subtitle.split(' · ')[0] ?? '');
    if (match.identifierMatched || (firstSub && firstSub === normQ)) {
      score += 560;
    }
  }

  // Person full name (including common first-name nicknames) beats PACs/programs (A4)
  if (
    (match.archetype === 'member-of-congress' || match.archetype === 'federal-judge') &&
    (titleNorm === normQ || matchesPersonNameWithNicknames(match.title, query))
  ) {
    score += 290;
  }

  const baseTitle = titleNorm.replace(/^the\s+/, '').replace(/\s+(?:inc|incorporated|corp|corporation|llc|llp|co|company|ltd)$/, '').trim();
  if (titleNorm === normQ) score += 240;
  else if (baseTitle === normQ) score += 225;
  else if (titleNorm.startsWith(`${normQ} `)) score += 140;
  else if (containsTokenAtBoundary(match.title, normQ)) score += 95;
  else if (normQ.length >= 4 && (titleNorm.split(' ')[0] ?? '').startsWith(normQ)) score += 120;
  else if (match.aliasNote) score += 180;

  // Exact short-name / official alias match (e.g. "Supreme Court" -> Supreme Court of the United States)
  if (hasExactQuotedShortNameMatch(match.subtitle, normQ)) {
    score += 200;
  }

  // Weight linked records across ALL organization, court, and research/university archetypes (P5)
  const linked = parseLinkedRecordCount(match.subtitle);
  if (ORG_LINKED_WEIGHT_ARCHETYPES.has(match.archetype) && linked > 0) {
    score += Math.min(linked, 100) * 2.5;
  }

  if (match.archetype === 'corporate-family') {
    score += scoreCorporateMatch(normQ, match);
  }

  // Demote unlinked or 1-link SAM.gov contractor stubs below canonical institutions/courts
  if (isSamRegistrantMatch(match)) {
    if (linked === 0) score -= 55;
    else if (linked === 1) score -= 25;
  }

  // Demote court cases on plain company/word queries lacking legal-citation cues (A6);
  // boost court cases above PACs on "X v. Y" case queries (H9).
  const looksLegalQuery = /\b(?:v|vs|court|case|scotus|amendment|u\.s\.)\b/i.test(query);
  const looksCaseVsQuery = /\b(?:v|vs)\.?\s+[a-z]/i.test(query);
  if (match.archetype === 'court-case' && !looksLegalQuery) {
    score -= 90;
  } else if (match.archetype === 'court-case' && looksCaseVsQuery) {
    score += 180;
  }

  // Demote PACs/committees on plain person/company/law/case queries
  if (match.archetype === 'pac-committee' && !/\b(?:pac|committee|fund)\b/i.test(query)) {
    score -= looksCaseVsQuery ? 120 : 35;
  }

  // General federal law acronym match (L3/M4): curated major laws lead; unlisted computed initials stay modest
  if (match.archetype === 'popular-act' && match.identifierMatched) {
    score += CURATED_MAJOR_LAW_ACRONYMS.has(normQ) ? 380 : 120;
  } else if (match.archetype === 'popular-act' && /^[a-z]{3,8}$/.test(normQ)) {
    const actAcronym = computeLawAcronym(match.title);
    if (actAcronym === normQ && !CURATED_MAJOR_LAW_ACRONYMS.has(normQ)) {
      score += 55;
    }
  }

  // Computed organization initials match (M4), weighted by linked record count
  if (
    match.archetype !== 'federal-agency' &&
    match.archetype !== 'popular-act' &&
    /^[a-z]{2,8}$/.test(normQ) &&
    !titleNorm.startsWith(`${normQ} `) &&
    (match.identifierMatched || computeOrgInitials(match.title).includes(normQ))
  ) {
    score += 220 + Math.min(linked, 50) * 4;
  }

  // Demote unconfirmed same-name duplicate records strictly below confirmed ones (L6)
  if (/not confirmed as the same person/i.test(match.subtitle)) {
    score -= 120;
  }

  if (
    match.identifierMatched &&
    match.archetype !== 'federal-agency' &&
    match.archetype !== 'popular-act' &&
    !/^[a-z]{2,8}$/.test(normQ)
  ) {
    score += 200;
  }
  return score;
}

function mergeMemberMatch(prev: LiveSearchMatch, next: LiveSearchMatch): LiveSearchMatch {
  const prevIsGraph = prev.key.startsWith('person:');
  const nextIsGraph = next.key.startsWith('person:');
  const canonical = nextIsGraph && !prevIsGraph ? next : prev;
  const secondary = canonical === prev ? next : prev;
  const spanMatch = secondary.subtitle.match(/\b(\d{4}\s*[–-]\s*(?:\d{4}|present))\b/i);
  let subtitle = canonical.subtitle;
  if (spanMatch && !subtitle.includes(spanMatch[1])) {
    subtitle = `${subtitle} · ${spanMatch[1]}`;
  }
  if (secondary.subtitle.length > subtitle.length && !prevIsGraph && !nextIsGraph) {
    subtitle = secondary.subtitle;
  }
  return { ...canonical, subtitle };
}

function labelDuplicateCompanyRegistry(match: LiveSearchMatch): LiveSearchMatch {
  if (match.archetype !== 'corporate-family') return match;
  if (/\bSEC\s+CIK\b/i.test(match.subtitle) && !/^SEC filing registrant/i.test(match.subtitle)) {
    return { ...match, subtitle: `SEC filing registrant · ${match.subtitle}` };
  }
  if (/\bUEI\s+/i.test(match.subtitle) && !/^Federal contractor/i.test(match.subtitle)) {
    return { ...match, subtitle: `Federal contractor (SAM.gov) · ${match.subtitle}` };
  }
  return match;
}

export function rankAndDedupeSearchMatches(rawQuery: string, matches: LiveSearchMatch[]): LiveSearchMatch[] {
  const parsed = parseStructuredQuery(rawQuery);
  const byCanonical = new Map<string, LiveSearchMatch>();

  for (const m of matches) {
    if (isPlaceholderEntityKey(m.key)) continue;
    const formattedTitle =
      m.archetype === 'court-case'
        ? normalizeCaseName(m.title) || m.title
        : normalizeDisplayName(m.title) || m.title;
    const normalized: LiveSearchMatch = { ...m, title: formattedTitle };

    const bioguide = m.archetype === 'member-of-congress' ? extractBioguideId(m) : null;
    const canonKey = bioguide
      ? `member-of-congress:bioguide:${bioguide}`
      : `${m.archetype}:${m.key.toLowerCase()}`;

    const prev = byCanonical.get(canonKey);
    if (!prev) {
      byCanonical.set(canonKey, normalized);
    } else if (bioguide) {
      byCanonical.set(canonKey, mergeMemberMatch(prev, normalized));
    } else if (normalized.subtitle.length > prev.subtitle.length) {
      byCanonical.set(canonKey, normalized);
    }
  }

  const uniqueList = Array.from(byCanonical.values());
  const titleCounts = new Map<string, number>();
  for (const m of uniqueList) {
    const tk = `${m.archetype}:${normalizeAliasKey(m.title)}`;
    titleCounts.set(tk, (titleCounts.get(tk) ?? 0) + 1);
  }

  const disambiguated = uniqueList.map((m) => {
    const tk = `${m.archetype}:${normalizeAliasKey(m.title)}`;
    if ((titleCounts.get(tk) ?? 0) > 1) {
      const labeled = labelDuplicateCompanyRegistry(m);
      const hasDetail =
        labeled.subtitle &&
        labeled.subtitle.trim().length > 0 &&
        labeled.subtitle.toLowerCase() !== labeled.archetypeLabel.toLowerCase();
      if (!hasDetail) {
        return {
          ...labeled,
          subtitle: `${labeled.archetypeLabel} · Another record with this name, not confirmed as the same person`,
        };
      }
      return labeled;
    }
    return m;
  });

  // M6: collapse bare acronym popular-act stubs when the full statute is already present
  const normQ = normalizeAliasKey(rawQuery);
  const hasFullStatuteForQuery =
    /^[a-z]{3,8}$/.test(normQ) &&
    disambiguated.some((m) => {
      if (m.archetype !== 'popular-act') return false;
      const tNorm = normalizeAliasKey(m.title);
      if (tNorm === normQ) return false;
      return (
        computeLawAcronym(m.title) === normQ ||
        m.title.toLowerCase().includes(`(${normQ})`) ||
        /^Federal popular act name$/i.test(m.subtitle.trim()) === false
      );
    });
  const dedupedActs = hasFullStatuteForQuery
    ? disambiguated.filter((m) => {
        if (m.archetype !== 'popular-act') return true;
        return !(
          normalizeAliasKey(m.title) === normQ &&
          /^Federal popular act name$/i.test(m.subtitle.trim())
        );
      })
    : disambiguated;

  const scored = dedupedActs.map((m) => ({
    m,
    score: scoreMatchRelevance(rawQuery, m, parsed),
    congress: parsed.kind === 'bill_number' ? parseCongressNumber(m.subtitle) : 0,
  }));
  scored.sort(
    (a, b) =>
      b.score - a.score ||
      b.congress - a.congress ||
      a.m.title.length - b.m.title.length ||
      a.m.key.localeCompare(b.m.key)
  );

  // M4: when other entity kinds match, cap non-curated computed-initials laws to at most 2
  const sorted = scored.map((s) => s.m);
  const isUnlistedAcronymQuery =
    /^[a-z]{3,8}$/.test(normQ) && !CURATED_MAJOR_LAW_ACRONYMS.has(normQ);
  const hasOtherKinds = sorted.some((m) => m.archetype !== 'popular-act');
  const capped =
    isUnlistedAcronymQuery && hasOtherKinds
      ? (() => {
          let computedLawCount = 0;
          return sorted.filter((m) => {
            if (m.archetype !== 'popular-act') return true;
            const isComputedInitials =
              computeLawAcronym(m.title) === normQ &&
              !m.title.toLowerCase().includes(`(${normQ})`) &&
              normalizeAliasKey(m.title) !== normQ;
            if (!isComputedInitials) return true;
            if (computedLawCount >= 2) return false;
            computedLawCount += 1;
            return true;
          });
        })()
      : sorted;

  return groupSameNameSamRegistrations(linkLawPairs(capped));
}

/**
 * When a primary non-SAM record (e.g. a university, court, federal agency, or SEC filer)
 * shares an exact normalized name with one or more SAM.gov contractor registrations, roll
 * those SAM.gov registrations under the primary result rather than repeating them as noise.
 */
function groupSameNameSamRegistrations(matches: LiveSearchMatch[]): LiveSearchMatch[] {
  const primaryIndexByTitle = new Map<string, number>();
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    if (isSamRegistrantMatch(m) || m.externalUrl) continue;
    const normTitle = normalizeAliasKey(m.title);
    if (normTitle && !primaryIndexByTitle.has(normTitle)) {
      primaryIndexByTitle.set(normTitle, i);
    }
  }

  if (primaryIndexByTitle.size === 0) return matches;

  const groupedByPrimaryIdx = new Map<number, LiveSearchMatch[]>();
  const absorbed = new Set<number>();

  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    if (!isSamRegistrantMatch(m) || m.externalUrl) continue;
    const normTitle = normalizeAliasKey(m.title);
    const primaryIdx = primaryIndexByTitle.get(normTitle);
    if (primaryIdx === undefined || primaryIdx === i) continue;
    const list = groupedByPrimaryIdx.get(primaryIdx) ?? [];
    list.push(m);
    groupedByPrimaryIdx.set(primaryIdx, list);
    absorbed.add(i);
  }

  if (absorbed.size === 0) return matches;

  const out: LiveSearchMatch[] = [];
  for (let i = 0; i < matches.length; i++) {
    if (absorbed.has(i)) continue;
    const m = matches[i];
    const sams = groupedByPrimaryIdx.get(i);
    if (sams && sams.length > 0) {
      const tag = `+${sams.length} SAM.gov registration${sams.length === 1 ? '' : 's'}`;
      const subtitle = m.subtitle.includes('SAM.gov registration')
        ? m.subtitle
        : m.subtitle
          ? `${m.subtitle} · ${tag}`
          : tag;
      out.push({
        ...m,
        subtitle,
        groupedSamRegistrations: sams,
      });
    } else {
      out.push(m);
    }
  }
  return out;
}

function linkLawPairs(matches: LiveSearchMatch[]): LiveSearchMatch[] {
  const knownPairs: { act: string; billKey: string; billLabel: string }[] = [
    { act: 'affordable care act', billKey: '111-hr-3590', billLabel: 'H.R. 3590 (111th Congress)' },
    { act: 'patient protection and affordable care act', billKey: '111-hr-3590', billLabel: 'H.R. 3590 (111th Congress)' },
    { act: 'infrastructure investment and jobs act', billKey: '117-hr-3684', billLabel: 'H.R. 3684 (117th Congress)' },
    { act: 'inflation reduction act', billKey: '117-hr-5376', billLabel: 'H.R. 5376 (117th Congress)' },
    { act: 'cares act', billKey: '116-hr-748', billLabel: 'H.R. 748 (116th Congress)' },
  ];
  const byBill = new Map(matches.filter((m) => m.archetype === 'bill-diff').map((m) => [m.key.toLowerCase(), m]));
  const byAct = new Map(matches.filter((m) => m.archetype === 'popular-act').map((m) => [normalizeAliasKey(m.title), m]));

  for (const pair of knownPairs) {
    const actMatch = byAct.get(pair.act);
    const billMatch = byBill.get(pair.billKey);
    if (actMatch && billMatch) {
      actMatch.relatedLabel = `Also view enacted bill ${pair.billLabel}`;
      actMatch.relatedHref = `#/entity/bill-diff/${encodeURIComponent(billMatch.key)}`;
      billMatch.relatedLabel = `Also view statute summary: ${actMatch.title}`;
      billMatch.relatedHref = `#/entity/popular-act/${encodeURIComponent(actMatch.key)}`;
    }
  }
  return matches;
}
