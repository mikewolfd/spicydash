/**
 * Pure citizen-friendly text, name, hearing, role, and CSV formatting utilities.
 * Keeps ALL-CAPS registry strings readable, removes noisy partial role strings,
 * and delegates formula-safe CSV escaping to `civicPrimitives.ts`.
 */
import { escapeCsvCell } from './civicPrimitives.ts';

const PRESERVED_ACRONYMS = new Set([
  'FCC', 'EPA', 'FDA', 'FTC', 'SEC', 'FEC', 'GAO', 'CBO', 'CMS', 'HHS',
  'DOJ', 'DOD', 'DOE', 'DOT', 'DHS', 'USDA', 'OSHA', 'NOAA', 'NASA', 'GSA',
  'IRS', 'OMB', 'OIRA', 'OGE', 'FARA', 'LDA', 'FJC', 'PAC', 'JFC', 'LLC',
  'LLP', 'LP', 'INC', 'USA', 'US', 'UK', 'UN', 'EU', 'DC', 'VA', 'CA', 'NY',
  'TX', 'FL', 'IL', 'PA', 'OH', 'GA', 'NC', 'MI', 'NJ', 'WA', 'MA', 'AZ',
  'TN', 'IN', 'MO', 'MD', 'WI', 'CO', 'MN', 'SC', 'AL', 'LA', 'KY', 'OR',
  'OK', 'CT', 'UT', 'IA', 'NV', 'AR', 'MS', 'KS', 'NM', 'NE', 'WV', 'ID',
  'HI', 'NH', 'ME', 'MT', 'RI', 'DE', 'SD', 'ND', 'AK', 'VT', 'WY', 'PR',
  'CEO', 'CFO', 'COO', 'CIO', 'CTO', 'EVP', 'SVP', 'VP', 'PHD', 'RN',
  'II', 'III', 'IV', 'VI', 'VII', 'VIII', 'IX', 'TV', 'AI', 'IT', 'TVA',
  'AT&T', 'IBM', 'GE', 'GM', 'HP', 'BP', 'CVS', 'AARP', 'AFL-CIO', 'NAACP',
  'SEIU', 'UAW', 'IBEW', 'NRA', 'AMA', 'AHA', 'ABA', 'CPA', 'CFR', 'USC',
  'APA', 'SCOTUS', 'FERC', 'NERC', 'FDIC', 'CFPB', 'NLRB', 'EEOC', 'SBA',
  'SSA', 'USPTO', 'CFTC', 'NRC', 'NTSB', 'FAA', 'FEMA', 'USPS', 'NIH', 'CDC',
  'OPM', 'FHLB', 'FHA', 'USAA', '3M', 'U.S.', 'U.S.A.', 'U.S.C.', 'RCRA',
  'AOC', 'ACA', 'STL', 'CARES', 'PATRIOT', 'IRS', 'CDC', 'NASA', 'FBI', 'CIA',
  'NSA', 'DEA', 'ATF', 'TSA', 'CBP', 'BLM', 'NPS', 'FWS', 'USFS', 'HUD',
  'USAID', 'DARPA', 'NSF', 'NNSA', 'ERISA', 'HIPAA', 'FERPA',
  'FOIA', 'NEPA', 'FISA', 'TARP', 'SMP', 'GOP', 'DNC', 'RNC', 'DCCC', 'DSCC',
  'NRCC', 'NRSC', 'HMP',
]);

// Acronyms that are unambiguous (never ordinary English words) so they are safe
// to uppercase even when the source string is already mixed-case.
const SAFE_MIXED_CASE_ACRONYMS = new Set([
  'AOC', 'ACA', 'STL', 'CDC', 'CARES', 'PATRIOT', 'RCRA', 'NASA', 'IRS', 'EPA',
  'FDA', 'FEC', 'GAO', 'SEC', 'CBO', 'FBI', 'CIA', 'NSA', 'OSHA', 'NOAA', 'FEMA',
  'FTC', 'CFR', 'USC', 'SCOTUS', 'FARA', 'LDA', 'FJC', 'OIRA', 'OMB', 'OGE',
  'CMS', 'HHS', 'LLC', 'LLP', 'PAC', 'JFC', 'USA', 'USAID', 'DARPA', 'FERC',
  'FDIC', 'CFPB', 'NLRB', 'EEOC', 'USPTO', 'CFTC', 'NTSB', 'USPS', 'NIH', 'FHLB',
  'FHA', 'USAA', 'IBM', 'NNSA', 'ATF', 'TSA', 'CBP', 'ERISA',
  'HIPAA', 'FERPA', 'FOIA', 'NEPA', 'FISA', 'TARP',
]);

const MIXED_CASE_BRANDS: Record<string, string> = {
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
  'a', 'an', 'as', 'or', 'de', 'del', 'la', 'van', 'von', 'vs',
]);

const SUFFIX_MAP: Record<string, string> = {
  jr: 'Jr.', 'jr.': 'Jr.', sr: 'Sr.', 'sr.': 'Sr.',
  ii: 'II', iii: 'III', iv: 'IV', v: 'V',
  esq: 'Esq.', 'esq.': 'Esq.', md: 'M.D.', phd: 'Ph.D.',
  llc: 'LLC', llp: 'LLP', inc: 'Inc.', 'inc.': 'Inc.',
  corp: 'Corp.', 'corp.': 'Corp.', co: 'Co.', 'co.': 'Co.',
  ltd: 'Ltd.', 'ltd.': 'Ltd.',
};

const KNOWN_SINGLE_ROLES = new Set([
  'director', 'officer', 'chair', 'chairman', 'chairwoman', 'member',
  'commissioner', 'secretary', 'administrator', 'counsel', 'attorney',
  'chief', 'president', 'partner', 'witness', 'lobbyist', 'treasurer',
  'trustee', 'owner', 'ceo', 'cfo', 'coo', 'senator', 'representative',
  'judge', 'justice', 'staff', 'advisor', 'adviser', 'fellow',
]);

export function isMostlyUppercase(text: string): boolean {
  const letters = text.replace(/\bet\s+al\.?/gi, '').replace(/[^A-Za-z]/g, '');
  if (letters.length < 3) return false;
  let upper = 0;
  for (let i = 0; i < letters.length; i++) {
    const ch = letters[i];
    if (ch >= 'A' && ch <= 'Z') upper++;
  }
  return upper / letters.length >= 0.72;
}

export function isMostlyLowercase(text: string): boolean {
  const letters = text.replace(/[^A-Za-z]/g, '');
  if (letters.length < 3) return false;
  let lower = 0;
  for (let i = 0; i < letters.length; i++) {
    const ch = letters[i];
    if (ch >= 'a' && ch <= 'z') lower++;
  }
  return lower / letters.length >= 0.9;
}

function titleCaseToken(
  token: string,
  isFirst: boolean,
  isLast: boolean,
  allowLegalVersus = false
): string {
  if (!token) return token;

  const leadMatch = token.match(/^([^A-Za-z0-9]*)(.*?)([^A-Za-z0-9]*)$/);
  if (!leadMatch) return token;
  const [, prefix, core, suffix] = leadMatch;
  if (!core) return token;

  const upperCore = core.toUpperCase();
  const lowerCore = core.toLowerCase();

  const isLegalVersus =
    allowLegalVersus && (lowerCore === 'v' || lowerCore === 'vs') && (!isLast || suffix === '.');
  if (!isLegalVersus && SUFFIX_MAP[lowerCore]) {
    if (lowerCore === 'co' || lowerCore === 'co.') {
      return `${prefix}${isLast || suffix === '.' ? 'Co.' : 'Co'}${suffix === '.' ? '' : suffix}`;
    }
    const mapped = SUFFIX_MAP[lowerCore];
    return `${prefix}${mapped}${suffix === '.' && mapped.endsWith('.') ? '' : suffix}`;
  }

  const isInitial = lowerCore.length === 1 && suffix === '.';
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

  if (PRESERVED_ACRONYMS.has(upperCore)) {
    return `${prefix}${upperCore}${suffix}`;
  }

  if (core.includes('-')) {
    if (PRESERVED_ACRONYMS.has(upperCore)) return `${prefix}${upperCore}${suffix}`;
    const parts = core.split('-').map((p, idx) =>
      titleCaseToken(p, isFirst && idx === 0, isLast && idx === core.split('-').length - 1)
    );
    return `${prefix}${parts.join('-')}${suffix}`;
  }

  if (core.includes('/')) {
    const parts = core.split('/').map((p, idx) => titleCaseToken(p, isFirst && idx === 0, false));
    return `${prefix}${parts.join('/')}${suffix}`;
  }

  if (/^mc[a-z]{2,}$/.test(lowerCore)) {
    return `${prefix}Mc${lowerCore[2].toUpperCase()}${lowerCore.slice(3)}${suffix}`;
  }
  if (/^o'[a-z]{2,}$/.test(lowerCore)) {
    return `${prefix}O'${lowerCore[2].toUpperCase()}${lowerCore.slice(3)}${suffix}`;
  }

  if (/^(?:[a-z]\.){2,}$/i.test(core) || /^(?:[a-z]\.){1,}[a-z]$/i.test(core)) {
    return `${prefix}${upperCore}${suffix}`;
  }

  return `${prefix}${lowerCore.charAt(0).toUpperCase()}${lowerCore.slice(1)}${suffix}`;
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
    .replace(/\b([A-Za-z]{2,8})\b/g, (word) => {
      const upper = word.toUpperCase();
      return SAFE_MIXED_CASE_ACRONYMS.has(upper) ? upper : word;
    })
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
    String(raw ?? '').replace(/\s+/g, ' ').trim()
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

  const tokens = cleaned.split(' ');
  const titled = tokens
    .map((tok, i) => titleCaseToken(tok, i === 0, i === tokens.length - 1, false))
    .join(' ');
  return normalizePunctuationAndAbbreviations(fixMixedCaseAcronyms(titled));
}

export function normalizeCaseName(raw: string | null | undefined): string {
  const prepped = normalizePunctuationAndAbbreviations(
    String(raw ?? '').replace(/\s+/g, ' ').trim()
  );
  if (!prepped) return '';
  // Title-case each party side independently so ALL-CAPS parties normalize
  // cleanly even when the other side is already mixed-case.
  const sides = prepped.split(/\s+(?:v\.?|vs\.?|V\.?|VS\.?)\s+/);
  const formatted = sides
    .map((side) => normalizeDisplayName(side))
    .join(' v. ');
  return normalizePunctuationAndAbbreviations(formatted)
    .replace(/\s+v\.\s+/gi, ' v. ')
    .replace(/\bEt\s+[Aa][Ll]\./g, 'et al.');
}

export function normalizeHearingTitle(raw: string | null | undefined): string {
  let cleaned = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  cleaned = cleaned.replace(/^\[(?:House|Senate|Joint)\s+Hearing[^\]]*\]\s*/i, '').trim();
  if (!cleaned) return '';
  const hasBrokenMixedCase =
    /^[a-z]\s/.test(cleaned) ||
    /\s(?:IN|OF|THE|TO|ON|FOR|AND|AT|BY|WITH)\s/.test(cleaned);
  if (isMostlyUppercase(cleaned) || isMostlyLowercase(cleaned) || hasBrokenMixedCase) {
    const tokens = cleaned.split(' ');
    return tokens
      .map((tok, i) => {
        const prev = i > 0 ? tokens[i - 1] : '';
        const afterColon = prev.endsWith(':') || prev.endsWith('—') || prev.endsWith('–');
        return titleCaseToken(tok, i === 0 || afterColon, i === tokens.length - 1);
      })
      .join(' ');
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
export function cleanRoleDetail(raw: string | null | undefined, personName?: string): string {
  let s = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!s || s === '-' || s === '—' || /^n\/?a$/i.test(s) || /^none$/i.test(s)) {
    return '';
  }
  if (/^[0-9a-f]{10,}$/i.test(s) || /^\d{5,}$/.test(s)) {
    return '';
  }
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
  s = s.replace(/^(?:to\s+be\s+)?(?:an?\s+)(?=[A-Z])/i, '');
  s = s.replace(/^to\s+be\s+/i, '');
  if (s && /^[a-z]/.test(s)) {
    s = s.charAt(0).toUpperCase() + s.slice(1);
  }
  if (!/\s/.test(s)) {
    const lower = s.toLowerCase();
    if (!KNOWN_SINGLE_ROLES.has(lower)) {
      if (personName && personName.toLowerCase().includes(lower)) return '';
      if (/^[A-Z][a-z]{2,15}$/.test(s)) return '';
    }
  }
  return isMostlyUppercase(s) ? normalizeDisplayName(s) : s;
}

export function buildCsvDocument(
  columns: { key: string; label: string }[],
  rows: Record<string, unknown>[]
): string {
  const header = columns.map((c) => escapeCsvCell(c.label)).join(',');
  const lines = rows.map((row) =>
    columns.map((c) => escapeCsvCell(row[c.key] ?? '')).join(',')
  );
  return [header, ...lines].join('\n');
}
