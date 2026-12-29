import type { PostCode } from '../types/graph.ts';
/**
 * Pure citizen-friendly text, name, hearing, role, and CSV formatting utilities.
 * Keeps ALL-CAPS registry strings readable, removes noisy partial role strings,
 * and delegates formula-safe CSV escaping to `civicPrimitives.ts`.
 */
import { writeCsv } from './tableCsv.ts';

// Written in capitals wherever they appear in an ALL-CAPS source string.
const PRESERVED_ACRONYMS = new Set([
  'FCC', 'EPA', 'FDA', 'FTC', 'SEC', 'FEC', 'CBO', 'CMS', 'HHS',
  'DOJ', 'DOD', 'DOT', 'DHS', 'USDA', 'OSHA', 'NOAA', 'NASA', 'GSA',
  'IRS', 'OMB', 'OIRA', 'FARA', 'LDA', 'FJC', 'PAC', 'JFC', 'LLC',
  'LLP', 'LP', 'INC', 'USA', 'UK', 'UN', 'EU',
  'CEO', 'CFO', 'COO', 'CIO', 'CTO', 'EVP', 'SVP', 'VP', 'PHD', 'RN',
  'II', 'III', 'IV', 'VI', 'VII', 'VIII', 'IX', 'TV', 'AI', 'TVA',
  'AT&T', 'IBM', 'GE', 'GM', 'HP', 'BP', 'CVS', 'AARP', 'AFL-CIO', 'NAACP',
  'SEIU', 'UAW', 'IBEW', 'NRA', 'AMA', 'AHA', 'ABA', 'CPA', 'CFR', 'USC',
  'APA', 'SCOTUS', 'FERC', 'NERC', 'FDIC', 'CFPB', 'NLRB', 'EEOC', 'SBA',
  'SSA', 'USPTO', 'CFTC', 'NRC', 'NTSB', 'FAA', 'FEMA', 'USPS', 'NIH', 'CDC',
  'OPM', 'FHLB', 'FHA', 'USAA', '3M', 'U.S.', 'U.S.A.', 'U.S.C.', 'RCRA',
  'AOC', 'ACA', 'STL', 'FBI', 'CIA',
  // Companies and universities that go by their initials
  'HCA', 'AEP', 'UPS', 'AIG', 'ADP', 'CACI', 'SAIC', 'ITT', 'AES', 'MIT', 'UCLA',
  'NSA', 'DEA', 'ATF', 'TSA', 'CBP', 'BLM', 'NPS', 'FWS', 'USFS', 'HUD',
  'USAID', 'DARPA', 'NSF', 'NNSA', 'ERISA', 'HIPAA', 'FERPA',
  'FOIA', 'NEPA', 'FISA', 'TARP',
  // "Y" can be a vowel ("LYNN", "BYRD"), so abbreviations with one are listed.
  'NYS', 'NYC', 'NYU', 'NYPD',
]);

// State codes that are not also an everyday word, a first name, or a surname, so they keep
// their capitals anywhere in an ALL-CAPS string ("NY TIMES", "VA MEDICAL CENTER").
const UNAMBIGUOUS_STATE_CODES = new Set([
  'AK', 'AZ', 'CA', 'CT', 'DC', 'FL', 'GA', 'IA', 'ID', 'IL', 'KS', 'KY', 'MN', 'MT', 'NC',
  // "PA" is also a professional association and a physician assistant, both in capitals.
  'ND', 'NH', 'NJ', 'NM', 'NV', 'NY', 'PA', 'PR', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VA',
  'VT', 'WA', 'WI', 'WV', 'WY',
]);

// State codes that double as words or names ("AL GREEN", "JOHN MA", "LA JOLLA", "IN RE").
// They stay in capitals only where the text around them marks a place or a party label.
const AMBIGUOUS_STATE_CODES = new Set([
  'AL', 'AR', 'CO', 'DE', 'HI', 'IN', 'LA', 'MA', 'MD', 'ME', 'MI', 'MO', 'MS', 'NE',
  'OH', 'OK', 'OR',
]);

// Codes that are also common after a surname and a comma ("SMITH, AL", "JONES, JOHN, MD").
const NAME_LIKE_STATE_CODES = new Set(['AL', 'CO', 'MD']);

// Codes that read as a small word in a sentence ("BUILDING IN OHIO", "VOTE FOR ME").
const WORD_LIKE_STATE_CODES = new Set(['DE', 'HI', 'IN', 'LA', 'ME', 'OR']);

// Words that follow a state in the name of a campaign or a legislature ("PA SENATE VICTORY").
const STATE_OFFICE_WORDS = new Set([
  'congress', 'congressional', 'delegation', 'democratic', 'democrats', 'gop', 'governor',
  'house', 'legislature', 'republican', 'republicans', 'senate', 'victory',
]);

// "WESTERN MI", "NW MO": a direction in front of a two-letter code marks a place.
const DIRECTION_WORDS = new Set([
  'central', 'east', 'eastern', 'mid', 'north', 'northeast', 'northeastern', 'northern', 'northwest',
  'northwestern', 'nw', 'se', 'south', 'southeast', 'southeastern', 'southern', 'southwest',
  'southwestern', 'sw', 'west', 'western',
]);

// Local governments write the state last: "CITY OF KENNETT MO", "CRAWFORD COUNTY OH".
const LOCAL_GOVERNMENT_RE =
  /\b(?:authority|borough|city|county|department|district|schools?|town|township|university|village)\b/i;

// Names that belong to an organization, so "OK" in them is Oklahoma and not a given name.
const ORGANIZATION_RE =
  /\b(?:assoc\w*|bank\w*|board|clinic|co|committee|congress|corp|council|county|dept|farms?|foundation|fund|inc|llc|lp|ltd|pac|party|senate|services?)\b/i;

// Words that show "US" is the pronoun ("LET US VOTE"), not the country ("US STEEL").
const PRONOUN_US_CUES = new Set([
  'about', 'among', 'around', 'behind', 'between', 'give', 'help', 'helps', 'join', 'keep',
  'keeps', 'let', 'protect', 'protects', 'save', 'show', 'teach', 'teaches', 'tell', 'tells',
  'trust', 'unite', 'unites',
]);

// Words that show "IT" means information technology, not the pronoun.
const INFORMATION_TECHNOLOGY_CUES = new Set([
  'acquisition', 'acquisitions', 'company', 'consulting', 'dashboard', 'department',
  'group', 'infrastructure', 'investments', 'management', 'modernization', 'procurement',
  'professionals', 'reform', 'security', 'services', 'solutions', 'spending', 'staffing',
  'support', 'systems', 'workforce',
]);

// Acronyms that are never ordinary words or surnames, so they are safe to uppercase even
// when the source string is already mixed-case.
const SAFE_MIXED_CASE_ACRONYMS = new Set([
  'AOC', 'ACA', 'STL', 'CDC', 'RCRA', 'NASA', 'IRS', 'EPA',
  'FDA', 'FEC', 'CBO', 'FBI', 'CIA', 'NSA', 'OSHA', 'NOAA', 'FEMA',
  'FTC', 'CFR', 'USC', 'SCOTUS', 'FARA', 'LDA', 'FJC', 'OIRA', 'OMB',
  'CMS', 'HHS', 'LLC', 'LLP', 'PAC', 'JFC', 'USA', 'USAID', 'DARPA', 'FERC',
  'FDIC', 'CFPB', 'NLRB', 'EEOC', 'USPTO', 'CFTC', 'NTSB', 'USPS', 'NIH', 'FHLB',
  'FHA', 'USAA', 'IBM', 'NNSA', 'ATF', 'TSA', 'CBP', 'ERISA',
  'HIPAA', 'FERPA', 'FOIA', 'NEPA', 'FISA',
]);

const MIXED_CASE_BRANDS: Record<string, string> = {
  actblue: 'ActBlue',
  winred: 'WinRed',
  ebay: 'eBay',
  defazio: 'DeFazio',
  'at&t': 'AT&T',
  usaa: 'USAA',
  '3m': '3M',
  'u.s.': 'U.S.',
  'u.s.c.': 'U.S.C.',
};

const LOWER_CONNECTORS = new Set([
  'of', 'and', 'the', 'for', 'in', 'on', 'at', 'to', 'by', 'with',
  'a', 'an', 'as', 'or', 'de', 'del', 'la', 'von', 'vs',
]);

const SUFFIX_MAP: Record<string, string> = {
  jr: 'Jr.', 'jr.': 'Jr.', sr: 'Sr.', 'sr.': 'Sr.',
  ii: 'II', iii: 'III', iv: 'IV', v: 'V',
  esq: 'Esq.', 'esq.': 'Esq.', md: 'M.D.', phd: 'Ph.D.',
  llc: 'LLC', llp: 'LLP', inc: 'Inc.', 'inc.': 'Inc.',
  corp: 'Corp.', 'corp.': 'Corp.', co: 'Co.', 'co.': 'Co.',
  ltd: 'Ltd.', 'ltd.': 'Ltd.',
};

const LETTERS_RE = /\p{L}/gu;
const UPPER_LETTERS_RE = /\p{Lu}/gu;
const LOWER_LETTERS_RE = /\p{Ll}/gu;

const countMatches = (text: string, re: RegExp): number => text.match(re)?.length ?? 0;

export function isMostlyUppercase(text: string): boolean {
  const body = text.replace(/\bet\s+al\.?/gi, '');
  const letters = countMatches(body, LETTERS_RE);
  return letters >= 3 && countMatches(body, UPPER_LETTERS_RE) / letters >= 0.72;
}

export function isMostlyLowercase(text: string): boolean {
  const letters = countMatches(text, LETTERS_RE);
  return letters >= 3 && countMatches(text, LOWER_LETTERS_RE) / letters >= 0.9;
}

// Short words with no vowel that are read as words: titles, contractions, and surnames.
const VOWELLESS_WORDS = new Set([
  'BLDG', 'BLVD', 'BRWN', 'CNTR', 'CTR', 'DR', 'FR', 'FT', 'GRP', 'HLDG', 'HRDY', 'MFG', 'MFR', 'MGMT',
  'MGT', 'MR', 'MRS', 'MS', 'MSGR', 'MT', 'NG', 'NTH', 'PKG', 'PVT', 'RD', 'SCH', 'SGT', 'SRB', 'ST',
  'STS', 'SVC', 'SVCS', 'TWP', 'VLK', 'VS', 'WM',
]);

/** "HMP", "RTX", "DCCC": a short word with no vowel cannot be read aloud, so it is an abbreviation. */
const isVowellessAbbreviation = (upperCore: string): boolean =>
  /^[B-DF-HJ-NP-TV-XZ]{2,5}$/.test(upperCore) && !VOWELLESS_WORDS.has(upperCore);

interface TitleCaseContext {
  isFirst: boolean;
  isLast: boolean;
  /** The words on either side as they appear in the source; empty at the edges. */
  prev: string;
  next: string;
  /** The whole name, for clues that are not next to the word. */
  text: string;
  /** True when a lone "A" is the article ("A BETTER AMERICA"), false when it is an initial. */
  loneAIsArticle: boolean;
}

const bareWord = (token: string): string => token.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

/** "HOUSTON, TX", "(TX)", "OAKLAND, CA 94612": places where a two-letter code is a state. */
function isStateCodeInPlaceContext(code: string, prefix: string, suffix: string, ctx: TitleCaseContext): boolean {
  if (prefix.endsWith('(') && suffix.startsWith(')')) return true;
  if (/^\d{5}(?:-\d{4})?\b/.test(ctx.next)) return true;
  if (/^[/[]/.test(prefix) && /^[/\]]/.test(suffix)) return true;
  if (ctx.prev.endsWith(',') && (ctx.isLast || /^[,;)]/.test(suffix)) && !NAME_LIKE_STATE_CODES.has(code)) return true;
  return isStateCodeAfterPlace(code, prefix, suffix, ctx) || isStateCodeInOrganizationName(code, ctx);
}

// Kinds of organization that put their town and state last: "CHURCH RESIDENCES OF DUBLIN OH".
const LOCAL_BRANCH_RE = /\b(?:church|club|health|hospital|housing|ministries|residences?|temple)\b/i;

// What follows a state inside a company name: "NGP V DAYTON OH LLC", "MI PAC", "SEIU MI STATE COUNCIL".
const AFTER_STATE_WORDS = new Set(['fund', 'inc', 'llc', 'lp', 'opco', 'pac', 'pllc', 'ssa', 'state', 'tc']);

/**
 * "PRESBYTERIAN VILLAGES OF MI", "DAYTON OH LLC", "TRINITY HEALTH MI". MI, OH and MO are also a Spanish
 * word, an exclamation and a surname ("MI CASITA", "OH BOY", "THOMAS OH"), so each case needs a clue.
 */
function isStateCodeAfterPlace(code: string, prefix: string, suffix: string, ctx: TitleCaseContext): boolean {
  const prev = bareWord(ctx.prev);
  if (ctx.isLast && prev === 'of') return /^(?:LA|MI|MO|MS|NE|OH|OK)$/.test(code);
  if (code === 'AL') return ctx.isLast && prev !== 'et' && /\b(?:city|county|town) of\b/i.test(ctx.text);
  if (code === 'NE') return ctx.isLast && (prev === 'avenue' || (LOCAL_BRANCH_RE.test(ctx.text) && /\bof \S+$/i.test(ctx.text)));
  if (code === 'OK') return ctx.isLast && LOCAL_GOVERNMENT_RE.test(ctx.text);
  if (!/^(?:MI|MO|OH)$/.test(code)) return false;
  if (ctx.isLast) return LOCAL_BRANCH_RE.test(ctx.text) || (suffix.startsWith(')') && !prefix.endsWith('('));
  const next = bareWord(ctx.next);
  if (ctx.isFirst) return next === 'pac' || next === 'state';
  // "LEE & OH LLC", "YO RE MI INC", "NO MO PAC" and "DON MO LLC" are not places.
  if (!AFTER_STATE_WORDS.has(next) || /^(?:and|no|re|)$/.test(prev) || ctx.prev.endsWith('!')) return false;
  return code === 'MI' || prev === 'of' || ctx.text.toUpperCase().split(` ${code}`)[0].includes(' ');
}

/** "FETTERMAN FOR MI", "MI SENATE", "NW MO", "CITY OF KENNETT MO", "NC OH VICTORY". */
function isStateCodeInOrganizationName(code: string, ctx: TitleCaseContext): boolean {
  const prev = bareWord(ctx.prev);
  const next = bareWord(ctx.next);
  const isNickname = code === 'AL' || code === 'CO' || code === 'MD';
  const namesOffice =
    /^(?:senate|congressional)$/.test(next) ||
    (!isNickname && (STATE_OFFICE_WORDS.has(next) || /^\d+(?:st|nd|rd|th)$/.test(next)));
  if (namesOffice && !/^(?:IN|ME|OR)$/.test(code)) return true;
  // A name does not begin with the conjunction: "OR SENATE REPUBLICAN NOMINEE FUND".
  if (namesOffice && code === 'OR' && ctx.isFirst) return true;
  if (code === 'OR' && ctx.isLast && DIRECTION_WORDS.has(prev)) return true;
  if (ctx.isLast && /^(?:senate|congress)$/.test(prev) && !isNickname && !WORD_LIKE_STATE_CODES.has(code)) return true;
  const isCampaignTarget = prev === 'for' || prev === '4';
  if (isCampaignTarget && !isNickname && (ctx.isLast || /^\d+$/.test(next)) && !/^(?:HI|IN|ME|OR)$/.test(code)) return true;
  if (WORD_LIKE_STATE_CODES.has(code)) return false;
  if (code !== 'CO' && DIRECTION_WORDS.has(prev)) return true;
  if ([prev, next].some((word) => UNAMBIGUOUS_STATE_CODES.has(word.toUpperCase()))) return !isNickname;
  if (code === 'OK') return ORGANIZATION_RE.test(ctx.text);
  return !isNickname && code !== 'NE' && ctx.isLast && LOCAL_GOVERNMENT_RE.test(ctx.text);
}

/** Decides whether a word from an ALL-CAPS source is an acronym here, given the words around it. */
function isAcronymHere(upperCore: string, prefix: string, suffix: string, ctx: TitleCaseContext): boolean {
  if (upperCore === 'SEC') return suffix !== '.' || !/^\d/.test(ctx.next);
  if (PRESERVED_ACRONYMS.has(upperCore) || UNAMBIGUOUS_STATE_CODES.has(upperCore)) return true;
  if (AMBIGUOUS_STATE_CODES.has(upperCore)) return isStateCodeInPlaceContext(upperCore, prefix, suffix, ctx);
  const inParens = prefix.endsWith('(') && suffix.startsWith(')');
  switch (upperCore) {
    case 'US':
      return !PRONOUN_US_CUES.has(bareWord(ctx.prev)) && !/^[?!]/.test(suffix);
    case 'IT':
      return inParens || INFORMATION_TECHNOLOGY_CUES.has(bareWord(ctx.next));
    case 'GAO':
    case 'DOE':
      // Also surnames: "MING GAO", "GAO, MING" and "JANE DOE 1" are people, "GAO REPORT" is the agency.
      if (inParens || !ctx.prev) return suffix !== ',';
      return LOWER_CONNECTORS.has(bareWord(ctx.prev));
    case 'OGE':
      // Also a given name: "OGE ONUBOGU".
      return !/^OGE [A-Z'’-]+$/i.test(ctx.text.trim()) || /^(?:energy|forms?|reports?|filings?)$/.test(bareWord(ctx.next));
    case 'CARES':
    case 'PATRIOT':
      return bareWord(ctx.next) === 'act';
    default:
      return isVowellessAbbreviation(upperCore);
  }
}

/** "R-TX", "TX-09": a state code joined to a party letter or a district number. */
function formatPartyStateCode(core: string): string | null {
  const m = core.toUpperCase().match(/^(?:([A-Z])-([A-Z]{2})|([A-Z]{2})-(\d{1,2}|AL))$/);
  if (!m) return null;
  const isParty = m[1] ? ['D', 'R', 'I', 'L', 'G'].includes(m[1]) : true;
  const code = m[2] ?? m[3];
  const isState = UNAMBIGUOUS_STATE_CODES.has(code) || AMBIGUOUS_STATE_CODES.has(code);
  return isParty && isState ? core.toUpperCase() : null;
}

function titleCaseToken(token: string, ctx: TitleCaseContext): string {
  if (!token) return token;

  const leadMatch = token.match(/^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/u);
  if (!leadMatch) return token;
  const [, prefix, core, suffix] = leadMatch;
  if (!core) return token;
  const { isFirst, isLast } = ctx;

  const upperCore = core.toUpperCase();
  const lowerCore = core.toLowerCase();

  if (AMBIGUOUS_STATE_CODES.has(upperCore) && isStateCodeInPlaceContext(upperCore, prefix, suffix, ctx)) {
    return `${prefix}${upperCore}${suffix}`;
  }
  if (lowerCore === 're' && bareWord(ctx.prev) === 'in') {
    return `${prefix}re${suffix}`;
  }

  if (SUFFIX_MAP[lowerCore]) {
    if (lowerCore === 'co' || lowerCore === 'co.') {
      return `${prefix}${isLast || suffix === '.' ? 'Co.' : 'Co'}${suffix === '.' ? '' : suffix}`;
    }
    const mapped = SUFFIX_MAP[lowerCore];
    return `${prefix}${mapped}${suffix === '.' && mapped.endsWith('.') ? '' : suffix}`;
  }

  const isInitial = lowerCore === 'a' && (suffix.startsWith('.') || !ctx.loneAIsArticle);
  if (
    !isFirst &&
    !isLast &&
    !isInitial &&
    !prefix.includes('(') &&
    !suffix.includes(')') &&
    LOWER_CONNECTORS.has(lowerCore)
  ) {
    return `${prefix}${lowerCore}${suffix}`;
  }

  if (MIXED_CASE_BRANDS[lowerCore]) {
    return `${prefix}${MIXED_CASE_BRANDS[lowerCore]}${suffix}`;
  }
  const withDot = `${lowerCore}${suffix}`;
  if (MIXED_CASE_BRANDS[withDot]) {
    return `${prefix}${MIXED_CASE_BRANDS[withDot]}`;
  }

  if (isAcronymHere(upperCore, prefix, suffix, ctx)) {
    return `${prefix}${upperCore}${suffix}`;
  }
  // "EPA'S"
  const possessive = core.match(/^(.+)(['’])s$/i);
  if (possessive && isAcronymHere(possessive[1].toUpperCase(), prefix, suffix, ctx)) {
    return `${prefix}${possessive[1].toUpperCase()}${possessive[2]}s${suffix}`;
  }

  // "L3HARRIS"
  if (/^[a-z]\d[a-z]{3,}$/.test(lowerCore)) {
    return `${prefix}${upperCore.slice(0, 3)}${lowerCore.slice(3)}${suffix}`;
  }

  // "OH13", "MD6": a state and its district.
  const district = upperCore.match(/^([A-Z]{2})\d{1,2}$/);
  if (district && (AMBIGUOUS_STATE_CODES.has(district[1]) || UNAMBIGUOUS_STATE_CODES.has(district[1]))) {
    return `${prefix}${upperCore}${suffix}`;
  }

  // "A&M", "B&O"
  if (/^\p{L}(?:&\p{L})+$/u.test(core)) return `${prefix}${upperCore}${suffix}`;

  if (core.includes('-')) {
    const partyState = formatPartyStateCode(core);
    if (partyState) return `${prefix}${partyState}${suffix}`;
    const pieces = core.split('-');
    const parts = pieces.map((p, idx) =>
      titleCaseToken(p, {
        ...ctx,
        isFirst: isFirst && idx === 0,
        isLast: isLast && idx === pieces.length - 1,
        prev: '',
        next: '',
      })
    );
    return `${prefix}${parts.join('-')}${suffix}`;
  }

  if (core.includes('/')) {
    const isStateList = core.split('/').every((p) => {
      const code = p.toUpperCase();
      return UNAMBIGUOUS_STATE_CODES.has(code) || AMBIGUOUS_STATE_CODES.has(code) || /^\d+$/.test(p);
    });
    if (isStateList) return `${prefix}${upperCore}${suffix}`;
    const parts = core.split('/').map((p, idx) =>
      titleCaseToken(p, { ...ctx, isFirst: isFirst && idx === 0, isLast: false, prev: '', next: '' })
    );
    return `${prefix}${parts.join('/')}${suffix}`;
  }

  if (/^mc\p{L}{2,}$/u.test(lowerCore)) {
    return `${prefix}Mc${lowerCore[2].toUpperCase()}${lowerCore.slice(3)}${suffix}`;
  }
  if (/^[od]['’]\p{L}{2,}$/u.test(lowerCore)) {
    return `${prefix}${upperCore.slice(0, 3)}${lowerCore.slice(3)}${suffix}`;
  }

  if (/^(?:[a-z]\.){2,}$/i.test(core) || /^(?:[a-z]\.){1,}[a-z]$/i.test(core)) {
    return `${prefix}${upperCore}${suffix}`;
  }

  return `${prefix}${lowerCore.charAt(0).toUpperCase()}${lowerCore.slice(1)}${suffix}`;
}

const SENTENCE_BREAK_RE = /[:—–?!]$/;

/** Title-cases every word of an ALL-CAPS or all-lowercase string. */
function titleCaseWords(text: string, options: { isTitle: boolean }): string {
  const tokens = text.split(' ');
  const bodyText = tokens.slice(0, -1).join(' ');
  return tokens
    .map((token, i) => {
      const prev = i > 0 ? tokens[i - 1] : '';
      return titleCaseToken(token, {
        isFirst: i === 0 || (options.isTitle && SENTENCE_BREAK_RE.test(prev)),
        isLast: i === tokens.length - 1,
        prev,
        next: tokens[i + 1] ?? '',
        text: i === tokens.length - 1 ? bodyText : text,
        // In a name, "A" is an article only after a small word: "COMMITTEE FOR A BETTER STATE"
        // against "JOHN A SMITH".
        loneAIsArticle: options.isTitle || LOWER_CONNECTORS.has(bareWord(prev)) || bareWord(prev) === 'is',
      });
    })
    .join(' ');
}

function normalizePunctuationAndAbbreviations(input: string): string {
  return input
    .replace(/\bU\.\s*S\.\s*A\.(?=$|[\s,;:])/gi, 'U.S.A.')
    .replace(/\bU\.\s*S\.\s*C\.(?=$|[\s,;:])/gi, 'U.S.C.')
    .replace(/\bU\.\s*S\.(?=$|[\s,;:])/gi, 'U.S.')
    .replace(/\b(Inc|Corp|Co|Ltd)\.\.,/gi, '$1.,')
    .replace(/\b(Inc|Corp|Co|Ltd)\.\.(?=$|\s|,)/gi, '$1.')
    .replace(/\bet\s+al\.(?=$|[\s,;:])/gi, 'et al.');
}

function fixMixedCaseAcronyms(input: string): string {
  return input
    .replace(/(?<![\p{L}\p{N}])[A-Za-z]{2,8}(?![\p{L}\p{N}])/gu, (word) => {
      const upper = word.toUpperCase();
      return SAFE_MIXED_CASE_ACRONYMS.has(upper) ? upper : word;
    })
    .replace(/\b(?:actblue|winred)\b/gi, (name) => MIXED_CASE_BRANDS[name.toLowerCase()])
    .replace(/\b(cares|patriot)(?=\s+act\b)/gi, (a) => a.toUpperCase())
    .replace(/\((rico|cobra)\)/gi, (_m, a: string) => `(${a.toUpperCase()})`)
    .replace(/^(rico|cobra)$/i, (a) => a.toUpperCase())
    .replace(/\b(rico|cobra)(?=\s+(?:act|statute|claim|claims|case|continuation|notice|coverage|subsidy|amendment|amendments)\b)/gi, (a) => a.toUpperCase());
}

/**
 * Normalizes ALL-CAPS or all-lowercase person and organization names into clean
 * editorial Title Case while preserving acronyms (FCC, EPA, LLC, PAC, III, etc.).
 */
export function normalizeDisplayName(raw: string | null | undefined): string {
  const cleaned = normalizePunctuationAndAbbreviations(
    String(raw ?? '').normalize('NFC').replace(/\s+/g, ' ').trim()
  );
  if (!cleaned) return '';

  if (!isMostlyUppercase(cleaned) && !isMostlyLowercase(cleaned)) {
    return fixMixedCaseAcronyms(
      cleaned
        .replace(/\b(jr|sr)\.?(?=$|,|\s)/gi, (m) =>
          m.toLowerCase().startsWith('j') ? 'Jr.' : 'Sr.'
        )
        .replace(/\b(iii|ii|iv)\b/gi, (m) => m.toUpperCase())
    );
  }

  return normalizePunctuationAndAbbreviations(
    fixMixedCaseAcronyms(titleCaseWords(cleaned, { isTitle: false }))
  );
}

/** `parties` is 'people' where "DOE" is always an unnamed person and never the Energy Department, as in Supreme Court case names. */
export function normalizeCaseName(raw: string | null | undefined, parties: 'any' | 'people' = 'any'): string {
  const prepped = normalizePunctuationAndAbbreviations(
    String(raw ?? '').replace(/\s+/g, ' ').trim()
  );
  if (!prepped) return '';
  // Some records leave out who brought the case: "v. Oz"
  if (/^vs?\.?\s/.test(prepped)) return `Unnamed party v. ${normalizeCaseName(prepped.replace(/^vs?\.?\s+/, ''))}`;
  // Title-case each party side independently so ALL-CAPS parties normalize
  // cleanly even when the other side is already mixed-case.
  const sides = prepped.split(/\s+(?:v\.?|vs\.?|V\.?|VS\.?)\s+/);
  const formatted = sides
    .map((side) => (parties === 'people' && /^DOE\b/.test(side) ? normalizeDisplayName(side).replace(/^DOE\b/, 'Doe') : normalizeDisplayName(side)))
    .join(' v. ');
  return normalizePunctuationAndAbbreviations(formatted)
    .replace(/\s+v\.\s+/gi, ' v. ')
    .replace(/\bEt\s+[Aa][Ll]\./g, 'et al.');
}

export function normalizeHearingTitle(raw: string | null | undefined): string {
  let cleaned = String(raw ?? '')
    .replace(/\s+/g, ' ')
    // A word broken over two lines in print: "Service- Members"
    .replace(/([a-z])- (?=[A-Z](?!nd\b|r\b))/g, '$1-')
    .trim();
  if (!cleaned) return '';
  cleaned = cleaned.replace(/^\[(?:House|Senate|Joint)\s+Hearing[^\]]*\]\s*/i, '').trim();
  if (!cleaned) return '';
  const hasBrokenMixedCase =
    /^[a-z]\s/.test(cleaned) ||
    /\s(?:IN|OF|THE|TO|ON|FOR|AND|AT|BY|WITH)\s/.test(cleaned);
  if (isMostlyUppercase(cleaned) || isMostlyLowercase(cleaned) || hasBrokenMixedCase) {
    return titleCaseWords(cleaned, { isTitle: true });
  }
  return cleaned;
}

export function normalizeJudgeLookupName(raw: string | null | undefined): string {
  return String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\s+\d+$/, '')
    .trim();
}

/**
 * Filters out noisy, broken, or uninformative raw role detail strings from source filings.
 */
// Only before a word that starts a job title, so "PricewaterhouseCoopers" stays whole
const JOBS_RUN_TOGETHER =
  /(\p{Ll}{2})(?=(?:Associate|Assistant|Staff|General|Legislative|Leg|District|Director|Chief|Counsel|Senior|Deputy|Special|Professional|Press|Policy|Communications|Intern|Executive|Administrative|Member|Clerk|Research|Law|Attorney|Advisor|Adviser|Scheduler|Vice|President)\b)/gu;

/** How a post is filled, in the codes of the government's list of appointees. */
const POST_CODE = /\s*\[(PAS|PA|NA|SC)\]$/i;

/** A connection's role as a reader sees it. The code goes into a field of its own, since it says who fills the post. */
export function readRoleDetail(raw: string | null | undefined): { roleDetail: string; postCode?: PostCode } {
  const code = POST_CODE.exec(raw?.trim() ?? '')?.[1].toUpperCase();
  return { roleDetail: cleanRoleDetail(raw), ...(code ? { postCode: code as PostCode } : {}) };
}

export function cleanRoleDetail(raw: string | null | undefined, personName?: string): string {
  let s = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!s || s === '-' || s === '—' || /^n\/?a$/i.test(s) || /^none$/i.test(s)) {
    return '';
  }
  if (/^[0-9a-f]{10,}$/i.test(s) || /^\d{5,}$/.test(s)) {
    return '';
  }
  s = s.replace(POST_CODE, '');
  if (/^ccl\s+candidate_committee_link$/i.test(s)) {
    return 'Candidate committee link';
  }
  const fecDesig = s.match(/^designation\s+([A-Z])$/i);
  if (fecDesig) {
    const code = fecDesig[1].toUpperCase();
    const map: Record<string, string> = {
      P: 'Principal campaign committee',
      A: 'Authorized committee',
      U: 'Unauthorized committee',
      J: 'Joint fundraising committee',
      B: 'Lobbyist or registrant PAC',
      D: 'Leadership PAC',
    };
    return map[code] ?? `FEC committee designation ${code}`;
  }
  // Lobbying filings can run several jobs together: "Appropriations CommitteeGeneral Counsel"
  s = s.replace(JOBS_RUN_TOGETHER, '$1; ');
  s = s.replace(/^(?:to\s+be\s+)?(?:an?\s+)(?=[A-Z])/i, '');
  s = s.replace(/^to\s+be\s+/i, '');
  if (s && /^[a-z]/.test(s)) {
    s = s.charAt(0).toUpperCase() + s.slice(1);
  }
  if (personName && !/\s/.test(s) && personName.toLowerCase().split(/[\s,]+/).includes(s.toLowerCase())) {
    return '';
  }
  return isMostlyUppercase(s) ? normalizeDisplayName(s) : s;
}

export function buildCsvDocument(
  columns: { key: string; label: string }[],
  rows: Record<string, unknown>[]
): string {
  return writeCsv([
    columns.map((c) => c.label),
    ...rows.map((row) => columns.map((c) => row[c.key])),
  ]);
}
