/**
 * Pure query understanding for search (CL-UX-1 rules UX-02 to UX-12 and Amendments
 * 1-5): identifiers, aliases, shortcuts, typo suggestions and name matching.
 * No server or DOM imports, so it runs fast in `check:search`.
 */
import { LAWS_BY_ACRONYM } from '../data/lawAcronyms.ts';
import { DASHBOARD_CATALOG } from '../data/dashboardCatalog.ts';
import { findDefinedRecord } from '../data/recordDefinitions.ts';
import {
  INTENT_MODIFIERS,
  SEARCH_ALIASES,
  TYPO_VOCABULARY,
  VERIFIED_SEARCH_EXAMPLES,
  type IntentModifier,
  type SearchAliasEntry,
  type SearchAliasTarget,
} from '../data/searchAliases.ts';
import type { DefinedRecordType } from '../types/navigation.ts';
import { formatBillCode, isPlaceholderEntityKey } from './civicPrimitives.ts';

export { SEARCH_ALIASES, TYPO_VOCABULARY, VERIFIED_SEARCH_EXAMPLES };
export type { SearchAliasEntry, SearchAliasTarget };

export interface IntentModifierMatch {
  modifier: string;
  strippedQuery: string;
  /** Dashboard that holds these records. Absent when the site has none. */
  destination?: { insightId: string; tab?: string; actionLabel: string; query?: string };
}

export type BillChamberCode =
  | 'hr' | 's' | 'hjres' | 'sjres' | 'hconres' | 'sconres' | 'hres' | 'sres';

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
    | 'public_law'
    | 'defined_record'
    | 'general';
  canonical: string;
  billChamber?: BillChamberCode;
  billNumber?: string;
  congress?: string;
  eoNumber?: string;
  /** The defined type whose number this is, and for a U.S. Code citation, the key of its page. */
  definedType?: DefinedRecordType;
  definedKey?: string;
  /** U.S. Code title and section, without subsections such as "(a)". */
  uscTitle?: string;
  uscSection?: string;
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
    .replace(/\b(h|s)\.con\.res\./g, '$1conres')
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

const LAW_NAMES_BY_ACRONYM = new Map(
  Object.entries(LAWS_BY_ACRONYM).map(([acronym, names]) => [acronym, new Set(names.map(normalizeAliasKey))])
);

/** True when this law is the one that the short name stands for. */
export function isCommonlyCalled(lawName: string, acronym: string): boolean {
  return LAW_NAMES_BY_ACRONYM.get(acronym.toLowerCase())?.has(normalizeAliasKey(lawName)) ?? false;
}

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
    .trim()
    .replace(/(?:\s+(?:inc|incorporated|corp|corporation|llc|llp|co|company|ltd|lp))+$/i, '');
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

/**
 * Dashboards about `subject` that also hold the records named by the modifier:
 * "supreme court" with "votes", or "sec" with the catch-all "filings".
 */
function dashboardsForIntent(subject: string, modifier: IntentModifier): typeof DASHBOARD_CATALOG {
  return DASHBOARD_CATALOG.filter(
    (d) =>
      d.searchKeywords.some((keyword) => normalizeAliasKey(keyword) === subject) &&
      (modifier.generic ||
        d.slug === modifier.destination?.insightId ||
        containsTokenAtBoundary(`${d.title} ${d.searchKeywords.join(' ')}`, modifier.word))
  );
}

/**
 * Splits "boeing lobbying" into the name and the kind of record. When the other
 * words are the subject of a different dashboard ("sec filings", "supreme court
 * votes"), that dashboard is offered; when they fit several, none is.
 */
export function stripIntentModifier(rawQuery: string): IntentModifierMatch | null {
  const norm = normalizeAliasKey(rawQuery);
  if (!norm || ALIAS_LOOKUP.has(norm)) return null;
  const parts = norm.split(' ').filter(Boolean);
  if (parts.length < 2) return null;
  const mod = INTENT_MODIFIERS.find((m) => m.word === parts[parts.length - 1]);
  if (!mod) return null;
  const strippedQuery = parts.slice(0, -1).join(' ');
  if (strippedQuery.length < 2) return null;

  const base = { modifier: mod.word, strippedQuery };
  const subjectDashboards = dashboardsForIntent(strippedQuery, mod);
  const own = subjectDashboards.some((d) => d.slug === mod.destination?.insightId);
  if (subjectDashboards.length > 0 && !own) {
    if (subjectDashboards.length > 1) return base;
    const [dashboard] = subjectDashboards;
    return { ...base, destination: { insightId: dashboard.slug, actionLabel: `View ${dashboard.title}` } };
  }
  return mod.destination
    ? { ...base, destination: { ...mod.destination, query: strippedQuery } }
    : base;
}

const BILL_TYPE =
  'h\\.?\\s*(?:j\\.?|con\\.?)\\s*res\\.?|s\\.?\\s*(?:j\\.?|con\\.?)\\s*res\\.?|h\\.?\\s*res\\.?|s\\.?\\s*res\\.?|h\\.?\\s*r\\.?|s\\.?';
/** "119-hr-1", "119 HR 1" or "119th Congress H.R. 1". */
const CONGRESS_FIRST_PATTERN = new RegExp(
  `^(\\d{2,3})(?:st|nd|rd|th)?(?:\\s+congress)?[\\s,-]+(${BILL_TYPE})[\\s-]*(\\d{1,5})$`,
  'i'
);
/** "H.R. 1 (119th Congress)" or "HR 1, 119th". */
const CONGRESS_LAST_PATTERN = new RegExp(
  `^(${BILL_TYPE})\\s*(\\d{1,5})[\\s,(-]+(\\d{2,3})(?:(?:st|nd|rd|th)(?:\\s+congress)?|\\s+congress)\\)?$`,
  'i'
);
/** Bill numbers have no leading zero, which tells S. 148 from the lawmaker ID S000148. */
const BILL_NUMBER_PATTERN = new RegExp(`^(${BILL_TYPE})\\s*([1-9]\\d{0,4})$`, 'i');

function parseWrittenBillKey(raw: string): Pick<ParsedStructuredQuery, 'congress' | 'billChamber' | 'billNumber'> | null {
  const [, congress, type, digits] = raw.match(CONGRESS_FIRST_PATTERN) ?? [];
  if (congress) return { congress, billChamber: billTypeCode(type), billNumber: String(Number(digits)) };
  const [, lastType, lastDigits, lastCongress] = raw.match(CONGRESS_LAST_PATTERN) ?? [];
  if (!lastCongress) return null;
  return { congress: lastCongress, billChamber: billTypeCode(lastType), billNumber: String(Number(lastDigits)) };
}

const billTypeCode = (written: string) => written.toLowerCase().replace(/[^a-z]/g, '') as BillChamberCode;
/** Section with optional "§"/"sec.", appendix, and subsections, e.g. "5 U.S.C. 702", "42 USC § 1395(a)". */
const USC_PATTERN =
  /^(\d{1,2})(a?)(?:-|\s*)U\.?\s*S\.?\s*C\.?(?:-|\s*)(app(?:endix)?\.?\s*)?(?:(?:§+|sec(?:tions?|\.)?)\s*)?0*(\d[\dA-Za-z.-]*)((?:\([0-9A-Za-z]+\))*)(?:,?\s*et\s+seq\.?)?$/i;
const CFR_PATTERN =
  /^(\d{1,2})\s*C\.?\s*F\.?\s*R\.?(?:\s*(?:§+\s*|parts?\s+)?(\d[\dA-Za-z.-]*(?:\([0-9A-Za-z]+\))*))?$/i;

/** "Public Law 119-1", "Pub. L. 111-148", "P.L. 117-58", or the bare number of a law since 1987. */
const PUBLIC_LAW_PATTERN =
  /^(?:(?:public\s+law|pub\.?\s*l\.?|p\.?\s*l\.?)\s*(?:no\.?\s*)?(\d{2,3}-\d{1,4})|(1\d{2}-\d{1,4}))$/i;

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

  const billKey = parseWrittenBillKey(raw);
  if (billKey) {
    const { congress, billChamber, billNumber } = billKey;
    return { raw, normalized, kind: 'bill_key', canonical: `${congress}-${billChamber}-${billNumber}`, ...billKey };
  }

  const billNumMatch = raw.match(BILL_NUMBER_PATTERN);
  if (billNumMatch) {
    const billChamber = billTypeCode(billNumMatch[1]);
    const num = billNumMatch[2];
    return { raw, normalized, kind: 'bill_number', canonical: formatBillCode(billChamber, num), billChamber, billNumber: num };
  }

  const eoMatch = raw.match(/^(?:executive\s+order|e\.?\s*o\.?)\s*(?:no\.?\s*)?(\d{4,5})$/i);
  if (eoMatch) {
    return { raw, normalized, kind: 'executive_order', canonical: `EO ${eoMatch[1]}`, eoNumber: eoMatch[1] };
  }

  const publicLaw = raw.match(PUBLIC_LAW_PATTERN);
  if (publicLaw) return { raw, normalized, kind: 'public_law', canonical: publicLaw[1] ?? publicLaw[2] };

  const defined = findDefinedRecord(raw, raw);
  // Citations of the U.S. Code are read below, with their subsections.
  if (defined && defined.archetype !== 'usc-section') {
    return { raw, normalized, kind: 'defined_record', canonical: defined.key, definedType: defined.archetype };
  }

  const upper = raw.toUpperCase();
  if (/^(?:RIN\s*)?\d{4}-[A-Z]{2}\d{2}$/.test(upper)) {
    return { raw, normalized, kind: 'rin', canonical: upper.replace(/^RIN\s*/, '') };
  }
  const cfr = raw.match(CFR_PATTERN);
  if (cfr) {
    return { raw, normalized, kind: 'cfr', canonical: [cfr[1], 'CFR', cfr[2]].filter(Boolean).join(' ') };
  }
  // Section letters keep their case: 42 U.S.C. 1396a and 1396A are different sections.
  const usc = raw.match(USC_PATTERN);
  if (usc) {
    const [, rawTitle, inAppendix, appendix, uscSection, subsections] = usc;
    const uscTitle = rawTitle.replace(/^0+/, '') || rawTitle;
    const appLabel = inAppendix || appendix ? ' App.' : '';
    return {
      raw,
      normalized,
      kind: 'usc',
      canonical: `${uscTitle} U.S.C.${appLabel} ${uscSection}${subsections}`,
      uscTitle,
      uscSection,
      ...(defined ? { definedType: defined.archetype, definedKey: defined.key } : {}),
    };
  }
  if (/^[A-Z]{2,6}(-[A-Z0-9]{1,8}){0,3}-\d{4}-\d{3,6}$/.test(upper)) {
    return { raw, normalized, kind: 'docket', canonical: upper };
  }
  if (/^C\d{8}$/.test(upper)) return { raw, normalized, kind: 'fec_committee', canonical: upper };
  if (/^[HSP]\d[A-Z]{2}\d{5}$/.test(upper)) return { raw, normalized, kind: 'fec_candidate', canonical: upper };
  if (/^[A-Z]\d{6}$/.test(upper)) return { raw, normalized, kind: 'bioguide', canonical: upper };
  const ein = raw.match(/^(?:EIN\s*)?(\d{2})-(\d{7})$|^EIN\s*(\d{2})(\d{7})$/i);
  if (ein) {
    return { raw, normalized, kind: 'ein', canonical: `${ein[1] ?? ein[3]}-${ein[2] ?? ein[4]}` };
  }
  if (/^\d{10}$/.test(raw)) return { raw, normalized, kind: 'npi', canonical: raw };
  if (/^CIK\s*\d{4,10}$/i.test(raw)) return { raw, normalized, kind: 'cik', canonical: upper.replace(/\s+/g, ' ') };
  if (/^[A-Z0-9]{12}$/.test(upper) && /[A-Z]/.test(upper) && /\d/.test(upper)) {
    return { raw, normalized, kind: 'uei', canonical: upper };
  }
  return { raw, normalized, kind: 'general', canonical: normalized };
}

export interface EmbeddedCitations {
  cfrs: string[];
  uscs: string[];
  rins: string[];
  tds: string[];
  cmsCodes: string[];
  dfars: string[];
  eccns: string[];
  sections: string[];
  bills: string[];
  /** Deduplicated ordered list of all extracted structured identifiers. */
  allIds: string[];
}

export interface OrFallbackPlan {
  fallbackQuery: string;
  keptTerms: string[];
  droppedTerms: string[];
}

const EMBEDDED_CFR_RE = /\b(\d{1,2})\s*C\.?\s*F\.?\s*R\.?\s*(?:§+\s*|parts?\s+)?(\d[\dA-Za-z.-]*)/gi;
const EMBEDDED_USC_RE =
  /\b(\d{1,2})(a?)(?:-|\s*)U\.?\s*S\.?\s*C\.?(?:-|\s*)(app(?:endix)?\.?\s*)?(?:(?:§+|sec(?:tions?|\.)?)\s*)?0*(\d[\dA-Za-z.-]*)/gi;
const EMBEDDED_RIN_RE = /\b(\d{4}-[A-Z]{2}\d{2})\b/gi;
const EMBEDDED_TD_RE = /\bT\.?\s*D\.?\s*(\d{4,5})\b/gi;
const EMBEDDED_CMS_CODE_RE = /\b(CMS-\d{4}-[A-Z0-9]+)\b/gi;
const EMBEDDED_DFARS_RE = /\b(?:DFARS\s+(?:Case\s+)?)(\d{4}-D\d{3})\b/gi;
const EMBEDDED_ECCN_RE = /\b(?:ECCN\s+)([0-9][A-E][0-9]{3})\b/gi;
const EMBEDDED_SECTION_RE = /\bSection\s+(\d{2,5}[A-Za-z](?:-\d+)?)\b/gi;
const EMBEDDED_BILL_RE = /\b(H\.?\s*R\.?|S\.?)\s*([1-9]\d{0,4})\b/gi;

function collectMatches(raw: string, re: RegExp, format: (m: RegExpExecArray) => string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const copy = new RegExp(re.source, re.flags);
  let match: RegExpExecArray | null;
  while ((match = copy.exec(raw)) !== null) {
    const val = format(match).trim();
    if (!val) continue;
    const key = val.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(val);
    }
  }
  return out;
}

/** Extracts structured regulatory and statutory citations embedded anywhere inside a multi-word query. */
export function extractEmbeddedCitations(rawQuery: string): EmbeddedCitations {
  const raw = rawQuery.trim();
  const cfrs = collectMatches(raw, EMBEDDED_CFR_RE, (m) => `${m[1]} CFR ${m[2]}`);
  const uscs = collectMatches(
    raw,
    EMBEDDED_USC_RE,
    (m) => `${m[1].replace(/^0+/, '') || m[1]} U.S.C.${m[2] || m[3] ? ' App.' : ''} ${m[4]}`
  );
  const rins = collectMatches(raw, EMBEDDED_RIN_RE, (m) => m[1].toUpperCase());
  const tds = collectMatches(raw, EMBEDDED_TD_RE, (m) => `TD ${m[1]}`);
  const cmsCodes = collectMatches(raw, EMBEDDED_CMS_CODE_RE, (m) => m[1].toUpperCase());
  const dfars = collectMatches(raw, EMBEDDED_DFARS_RE, (m) => m[1].toUpperCase());
  const eccns = collectMatches(raw, EMBEDDED_ECCN_RE, (m) => m[1].toUpperCase());
  const sections = collectMatches(raw, EMBEDDED_SECTION_RE, (m) => `Section ${m[1].toUpperCase()}`);
  const bills = collectMatches(raw, EMBEDDED_BILL_RE, (m) => `${m[1].replace(/\s+/g, '')} ${m[2]}`);
  const allIds = [...new Set([...rins, ...cmsCodes, ...tds, ...dfars, ...eccns, ...cfrs, ...uscs, ...sections, ...bills])];
  return { cfrs, uscs, rins, tds, cmsCodes, dfars, eccns, sections, bills, allIds };
}

const FALLBACK_STOPWORDS = new Set([
  'the', 'and', 'for', 'of', 'in', 'on', 'to', 'by', 'at', 'a', 'an', 'with', 'or', 'as', 'from',
]);

/** Builds a single deterministic OR-fallback query when a multi-term query returns zero hits. */
export function buildOrFallbackPlan(rawQuery: string): OrFallbackPlan | null {
  const cleaned = rawQuery.replace(/["“”]+/g, ' ').replace(/\s+/g, ' ').trim();
  const words = cleaned.split(' ').filter((w) => w && !FALLBACK_STOPWORDS.has(w.toLowerCase()));
  if (words.length < 2) return null;

  const citations = extractEmbeddedCitations(cleaned);
  // Prefer a single exact agency/rule/CFR citation over dropping everything to a generic acronym.
  const preferredId =
    citations.cmsCodes[0] ??
    citations.rins[0] ??
    citations.tds[0] ??
    citations.cfrs[0] ??
    citations.uscs[0] ??
    citations.dfars[0] ??
    citations.eccns[0] ??
    citations.sections[0] ??
    citations.bills[0];
  if (preferredId) {
    const keptNorm = new Set(normalizeAliasKey(preferredId).split(' ').filter(Boolean));
    const droppedTerms = words.filter((w) => {
      const tokens = normalizeAliasKey(w).split(' ').filter(Boolean);
      return tokens.length === 0 || !tokens.every((tok) => keptNorm.has(tok));
    });
    if (droppedTerms.length > 0) {
      return { fallbackQuery: preferredId, keptTerms: preferredId.split(' '), droppedTerms };
    }
  }

  // Otherwise keep the leading high-signal agency/topic anchor token(s) so zero-hit queries recover transparently.
  const keepCount = words.length >= 4 ? 1 : Math.min(2, words.length - 1);
  const keptTerms = words.slice(0, keepCount);
  const droppedTerms = words.slice(keepCount);
  if (keptTerms.length === 0 || droppedTerms.length === 0) return null;
  return {
    fallbackQuery: keptTerms.join(' '),
    keptTerms,
    droppedTerms,
  };
}

/** Also recognize agency rule codes (CMS-2442-F), Treasury Decisions (TD 10024), Section 1260H, and dashed bill numbers. */
export function isStructuredSearchCode(query: string): boolean {
  const parsed = parseStructuredQuery(query);
  if (parsed.kind !== 'general') return Boolean(parsed.raw) && !buildUnsupportedQueryMessage(parsed);
  if (/^(?:T\.?\s*D\.?\s*\d{4,5}|Section\s+\d{2,5}[A-Za-z](?:-\d+)?|ECCN\s+[0-9][A-E][0-9]{3}|DFARS\s+(?:Case\s+)?\d{4}-D\d{3})$/i.test(parsed.raw)) {
    return true;
  }
  return /^(?:[a-z0-9]+[-.:])+[a-z0-9]+$/i.test(parsed.raw) && /\d/.test(parsed.raw);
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

/** True when the text holds the words of `phrase` whole and in order: "john roberts" is not in "John Robertson". */
export function containsWholePhrase(text: string, phrase: string): boolean {
  const wanted = normalizeAliasKey(phrase);
  return wanted !== '' && ` ${normalizeAliasKey(text)} `.includes(` ${wanted} `);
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

const NAME_SUFFIXES = new Set(['jr', 'sr', 'ii', 'iii', 'iv', 'v']);

/** Last name of a "First Middle Last Jr" style name, normalized. */
export function surnameOf(personName: string): string {
  const tokens = normalizeAliasKey(personName).split(' ').filter(Boolean);
  while (tokens.length > 1 && NAME_SUFFIXES.has(tokens[tokens.length - 1])) tokens.pop();
  return tokens[tokens.length - 1] ?? '';
}

export function matchesPersonNameWithNicknames(
  candidateName: string,
  queryName: string
): boolean {
  const cTokens = normalizeAliasKey(candidateName).split(' ').filter(Boolean);
  const qTokens = normalizeAliasKey(queryName).split(' ').filter(Boolean);
  if (qTokens.length < 2 || cTokens.length < 2) return false;
  if (surnameOf(candidateName) !== surnameOf(queryName)) return false;
  const qFirstVars = new Set(getFirstNameVariants(qTokens[0]));
  return cTokens.slice(0, -1).some((tok) => qFirstVars.has(tok));
}
