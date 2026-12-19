/**
 * Pure citizen-friendly text, name, date, and CSV formatting utilities.
 * Keeps ALL-CAPS registry strings readable, adds explicit date context,
 * removes noisy partial role strings, and escapes CSV safely.
 */
import { formatOrdinal } from './civicPrimitives.ts';

const PRESERVED_ACRONYMS = new Set([
  'FCC',
  'EPA',
  'FDA',
  'FTC',
  'SEC',
  'FEC',
  'GAO',
  'CBO',
  'CMS',
  'HHS',
  'DOJ',
  'DOD',
  'DOE',
  'DOT',
  'DHS',
  'USDA',
  'OSHA',
  'NOAA',
  'NASA',
  'GSA',
  'IRS',
  'OMB',
  'OIRA',
  'OGE',
  'FARA',
  'LDA',
  'FJC',
  'PAC',
  'JFC',
  'LLC',
  'LLP',
  'LP',
  'INC',
  'USA',
  'US',
  'UK',
  'UN',
  'EU',
  'DC',
  'VA',
  'CA',
  'NY',
  'TX',
  'FL',
  'IL',
  'PA',
  'OH',
  'GA',
  'NC',
  'MI',
  'NJ',
  'WA',
  'MA',
  'AZ',
  'TN',
  'IN',
  'MO',
  'MD',
  'WI',
  'CO',
  'MN',
  'SC',
  'AL',
  'LA',
  'KY',
  'OR',
  'OK',
  'CT',
  'UT',
  'IA',
  'NV',
  'AR',
  'MS',
  'KS',
  'NM',
  'NE',
  'WV',
  'ID',
  'HI',
  'NH',
  'ME',
  'MT',
  'RI',
  'DE',
  'SD',
  'ND',
  'AK',
  'VT',
  'WY',
  'PR',
  'CEO',
  'CFO',
  'COO',
  'CIO',
  'CTO',
  'EVP',
  'SVP',
  'VP',
  'MD',
  'PHD',
  'RN',
  'II',
  'III',
  'IV',
  'VI',
  'VII',
  'VIII',
  'IX',
  'TV',
  'AI',
  'IT',
  'TVA',
  'AT&T',
  'IBM',
  'GE',
  'GM',
  'HP',
  'BP',
  'CVS',
  'AARP',
  'AFL-CIO',
  'NAACP',
  'SEIU',
  'UAW',
  'IBEW',
  'NRA',
  'AMA',
  'AHA',
  'ABA',
  'CPA',
  'CFR',
  'USC',
  'APA',
  'SCOTUS',
  'FERC',
  'NERC',
  'FDIC',
  'CFPB',
  'NLRB',
  'EEOC',
  'SBA',
  'SSA',
  'USPTO',
  'CFTC',
  'NRC',
  'NTSB',
  'FAA',
  'FEMA',
  'USPS',
  'NIH',
  'CDC',
  'OPM',
  'FHLB',
  'FHA',
]);

const LOWER_CONNECTORS = new Set([
  'of',
  'and',
  'the',
  'for',
  'in',
  'on',
  'at',
  'to',
  'by',
  'with',
  'a',
  'an',
  'as',
  'or',
  'de',
  'del',
  'la',
  'van',
  'von',
  'v',
  'vs',
]);

const SUFFIX_MAP: Record<string, string> = {
  jr: 'Jr.',
  'jr.': 'Jr.',
  sr: 'Sr.',
  'sr.': 'Sr.',
  ii: 'II',
  iii: 'III',
  iv: 'IV',
  v: 'V',
  esq: 'Esq.',
  'esq.': 'Esq.',
  md: 'M.D.',
  phd: 'Ph.D.',
  llc: 'LLC',
  llp: 'LLP',
  inc: 'Inc.',
  'inc.': 'Inc.',
  corp: 'Corp.',
  'corp.': 'Corp.',
  co: 'Co.',
  'co.': 'Co.',
  ltd: 'Ltd.',
  'ltd.': 'Ltd.',
};

function isMostlyUppercase(text: string): boolean {
  const letters = text.replace(/[^A-Za-z]/g, '');
  if (letters.length < 3) return false;
  let upper = 0;
  for (let i = 0; i < letters.length; i++) {
    const ch = letters[i];
    if (ch >= 'A' && ch <= 'Z') upper++;
  }
  return upper / letters.length >= 0.72;
}

function isMostlyLowercase(text: string): boolean {
  const letters = text.replace(/[^A-Za-z]/g, '');
  if (letters.length < 3) return false;
  let lower = 0;
  for (let i = 0; i < letters.length; i++) {
    const ch = letters[i];
    if (ch >= 'a' && ch <= 'z') lower++;
  }
  return lower / letters.length >= 0.9;
}

function titleCaseToken(token: string, isFirst: boolean, isLast: boolean): string {
  if (!token) return token;

  // Handle punctuation wrappers like (FCC) or "SMITH"
  const leadMatch = token.match(/^([^A-Za-z0-9]*)(.*?)([^A-Za-z0-9]*)$/);
  if (!leadMatch) return token;
  const [, prefix, core, suffix] = leadMatch;
  if (!core) return token;

  const upperCore = core.toUpperCase();
  const lowerCore = core.toLowerCase();

  // Check explicit suffix/entity tokens (Jr., Sr., LLC, Inc., Corp.)
  // Never turn legal "v." / "vs." in case names into Roman numeral "V".
  const isLegalVersus = (lowerCore === 'v' || lowerCore === 'vs') && (!isLast || suffix === '.');
  if (!isLegalVersus && SUFFIX_MAP[lowerCore]) {
    if (lowerCore === 'co' || lowerCore === 'co.') {
      return `${prefix}${isLast || suffix === '.' ? 'Co.' : 'Co'}${suffix === '.' ? '' : suffix}`;
    }
    const mapped = SUFFIX_MAP[lowerCore];
    return `${prefix}${mapped}${suffix === '.' && mapped.endsWith('.') ? '' : suffix}`;
  }

  // Lowercase connector words (not first or last, and not parenthesized acronyms like "(IN)")
  if (!isFirst && !isLast && !prefix.includes('(') && !suffix.includes(')') && LOWER_CONNECTORS.has(lowerCore)) {
    return `${prefix}${lowerCore}${suffix}`;
  }

  // Preserved federal/corporate acronyms
  if (PRESERVED_ACRONYMS.has(upperCore)) {
    return `${prefix}${upperCore}${suffix}`;
  }

  // Hyphenated parts (e.g., BRISTOL-MYERS, AFL-CIO)
  if (core.includes('-')) {
    if (PRESERVED_ACRONYMS.has(upperCore)) return `${prefix}${upperCore}${suffix}`;
    const parts = core.split('-').map((p, idx) =>
      titleCaseToken(p, isFirst && idx === 0, isLast && idx === core.split('-').length - 1)
    );
    return `${prefix}${parts.join('-')}${suffix}`;
  }

  // Slash parts (e.g., R&D/PHARMA)
  if (core.includes('/')) {
    const parts = core.split('/').map((p, idx) => titleCaseToken(p, isFirst && idx === 0, false));
    return `${prefix}${parts.join('/')}${suffix}`;
  }

  // Mc / O' Scottish/Irish surnames
  if (/^mc[a-z]{2,}$/.test(lowerCore)) {
    return `${prefix}Mc${lowerCore[2].toUpperCase()}${lowerCore.slice(3)}${suffix}`;
  }
  if (/^o'[a-z]{2,}$/.test(lowerCore)) {
    return `${prefix}O'${lowerCore[2].toUpperCase()}${lowerCore.slice(3)}${suffix}`;
  }

  // Initials like J.R., U.S., U.S.A., D.C. (trailing dot may already be in suffix)
  if (/^(?:[a-z]\.){2,}$/i.test(core) || /^(?:[a-z]\.){1,}[a-z]$/i.test(core)) {
    return `${prefix}${upperCore}${suffix}`;
  }

  // Default capitalize first letter, lowercase rest
  return `${prefix}${lowerCore.charAt(0).toUpperCase()}${lowerCore.slice(1)}${suffix}`;
}

/**
 * Normalizes ALL-CAPS or all-lowercase person and organization names into clean
 * editorial Title Case while preserving acronyms (FCC, EPA, LLC, PAC, III, etc.).
 * Leaves already mixed-case names untouched (except fixing trailing lowercase "jr"/"sr" and "V." in case names).
 */
export function normalizeDisplayName(raw: string | null | undefined): string {
  const cleaned = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';

  // Fix trailing lowercase suffixes & legal "V." even on already-mixed strings
  if (!isMostlyUppercase(cleaned) && !isMostlyLowercase(cleaned)) {
    return cleaned
      .replace(/\b(jr|sr)\.?(?=$|,|\s)/gi, (m) =>
        m.toLowerCase().startsWith('j') ? 'Jr.' : 'Sr.'
      )
      .replace(/\b(iii|ii|iv)\b/gi, (m) => m.toUpperCase())
      .replace(/\s+V\.(\s+)/g, ' v.$1');
  }

  const tokens = cleaned.split(' ');
  return tokens
    .map((tok, i) => titleCaseToken(tok, i === 0, i === tokens.length - 1))
    .join(' ');
}

export function normalizeCaseName(raw: string | null | undefined): string {
  const base = normalizeDisplayName(raw);
  if (!base) return '';
  return base
    .replace(/\s+(?:V|Vs)\.?\s+/g, ' v. ')
    .replace(/\s+v\s+/g, ' v. ');
}

export function formatAdministrationTag(raw: string | null | undefined): string {
  const cleaned = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Administration';
  const numFirst = cleaned.match(/^(\d+)[_\-\s]+(.+)$/);
  if (numFirst) {
    const num = Number(numFirst[1]);
    const name = normalizeDisplayName(numFirst[2].replace(/_/g, ' '));
    return `${name} Administration (${formatOrdinal(num)})`;
  }
  const nameFirst = cleaned.match(/^([a-zA-Z]+)[_\-\s]+(\d+)$/);
  if (nameFirst) {
    const name = normalizeDisplayName(nameFirst[1]);
    const num = Number(nameFirst[2]);
    return `${name} Administration (${formatOrdinal(num)})`;
  }
  return normalizeDisplayName(cleaned.replace(/_/g, ' '));
}

const BILL_VERSION_LABELS: Record<string, string> = {
  ih: 'Introduced (House)',
  is: 'Introduced (Senate)',
  rh: 'Reported (House)',
  rs: 'Reported (Senate)',
  eh: 'Engrossed (House)',
  es: 'Engrossed (Senate)',
  eah: 'Engrossed Amendment (House)',
  eas: 'Engrossed Amendment (Senate)',
  enr: 'Enrolled Bill',
  rfs: 'Referred in Senate',
  rfh: 'Referred in House',
  pcs: 'Placed on Calendar (Senate)',
  pch: 'Placed on Calendar (House)',
  pp: 'Public Print',
  ats: 'Agreed to (Senate)',
  ath: 'Agreed to (House)',
  cph: 'Considered & Passed (House)',
  cps: 'Considered & Passed (Senate)',
  pl: 'Public Law',
  'introduced-in-house': 'Introduced (House)',
  'introduced-in-senate': 'Introduced (Senate)',
  'reported-in-house': 'Reported (House)',
  'reported-in-senate': 'Reported (Senate)',
  'engrossed-in-house': 'Engrossed (House)',
  'engrossed-in-senate': 'Engrossed (Senate)',
  'engrossed-amendment-house': 'Engrossed Amendment (House)',
  'engrossed-amendment-senate': 'Engrossed Amendment (Senate)',
  'referred-in-senate': 'Referred in Senate',
  'referred-in-house': 'Referred in House',
  'enrolled-bill': 'Enrolled Bill',
  'placed-on-calendar-senate': 'Placed on Calendar (Senate)',
};

export function formatBillVersionCode(raw: string | null | undefined): string {
  const cleaned = String(raw ?? '').trim();
  if (!cleaned) return '—';
  const key = cleaned.toLowerCase().replace(/[_\s]+/g, '-');
  if (BILL_VERSION_LABELS[key]) return BILL_VERSION_LABELS[key];
  if (cleaned.includes('-') || cleaned.includes('_')) {
    return normalizeDisplayName(cleaned.replace(/[-_]+/g, ' '));
  }
  return cleaned.toUpperCase();
}

export function formatStockAction(raw: string | null | undefined): string {
  const cleaned = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Transaction';
  const lower = cleaned.toLowerCase();
  if (lower === 'p' || lower === 'purchase' || lower === 'buy') return 'Purchase';
  if (lower === 's' || lower === 'sale' || lower === 'sell' || lower === 'sale_full') return 'Sale';
  if (lower === 's (partial)' || lower === 'sale (partial)' || lower === 'sale_partial' || lower === 'partial sale') return 'Partial sale';
  if (lower === 's (full)' || lower === 'sale (full)') return 'Full sale';
  if (lower === 'e' || lower === 'exchange') return 'Exchange';
  if (lower === 'g' || lower === 'gift') return 'Gift';
  return normalizeDisplayName(cleaned.replace(/_/g, ' '));
}

export function formatInvertedDepartmentName(raw: string | null | undefined): string {
  const cleaned = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  const m = cleaned.match(/^([^,]+),\s*(?:Department|Dept\.?)\s+of(\s+the)?$/i);
  if (m) {
    const prep = m[2] ? 'of the' : 'of';
    return `Department ${prep} ${normalizeDisplayName(m[1])}`;
  }
  return normalizeDisplayName(cleaned);
}

export function formatFecMatterType(raw: string | null | undefined): string {
  const key = String(raw ?? '').trim().toUpperCase();
  if (!key) return 'Enforcement Matter';
  const map: Record<string, string> = {
    ADVISORY_OPINION: 'Advisory Opinion',
    AO: 'Advisory Opinion',
    MUR: 'MUR (Enforcement)',
    ADR: 'ADR (Dispute Resolution)',
    ADMIN_FINE: 'Administrative Fine',
    AF: 'Administrative Fine',
    AUDIT: 'Audit',
    MATTER: 'Enforcement Matter',
  };
  return map[key] ?? normalizeDisplayName(key.replace(/_/g, ' '));
}

const FEDERAL_COURT_LABELS: Record<string, string> = {
  scotus: 'U.S. Supreme Court',
  cadc: 'D.C. Circuit',
  cafc: 'Federal Circuit',
  dcd: 'U.S. District Court, D.C.',
  nysd: 'S.D.N.Y.',
  nyed: 'E.D.N.Y.',
  cand: 'N.D. Cal.',
  cacd: 'C.D. Cal.',
  txsd: 'S.D. Tex.',
  txnd: 'N.D. Tex.',
  ilnd: 'N.D. Ill.',
  flsd: 'S.D. Fla.',
  vaed: 'E.D. Va.',
  deb: 'Bankr. D. Del.',
  nysb: 'Bankr. S.D.N.Y.',
  nyeb: 'Bankr. E.D.N.Y.',
  txsb: 'Bankr. S.D. Tex.',
  txnb: 'Bankr. N.D. Tex.',
  txwb: 'Bankr. W.D. Tex.',
  cacb: 'Bankr. C.D. Cal.',
  canb: 'Bankr. N.D. Cal.',
  caeb: 'Bankr. E.D. Cal.',
  casb: 'Bankr. S.D. Cal.',
  ilnb: 'Bankr. N.D. Ill.',
  flsb: 'Bankr. S.D. Fla.',
  flmb: 'Bankr. M.D. Fla.',
  ganb: 'Bankr. N.D. Ga.',
  njb: 'Bankr. D.N.J.',
  vaeb: 'Bankr. E.D. Va.',
  paeb: 'Bankr. E.D. Pa.',
  ianb: 'Bankr. N.D. Iowa',
  iasb: 'Bankr. S.D. Iowa',
  mab: 'Bankr. D. Mass.',
  mdb: 'Bankr. D. Md.',
  mib: 'Bankr. E.D. Mich.',
  mieb: 'Bankr. E.D. Mich.',
  miwb: 'Bankr. W.D. Mich.',
  ohsb: 'Bankr. S.D. Ohio',
  ohnb: 'Bankr. N.D. Ohio',
  wawb: 'Bankr. W.D. Wash.',
  cob: 'Bankr. D. Colo.',
  azb: 'Bankr. D. Ariz.',
  nvb: 'Bankr. D. Nev.',
};

export function formatCourtName(raw: string | null | undefined): string {
  const cleaned = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Federal Court';
  const lower = cleaned.toLowerCase();
  if (FEDERAL_COURT_LABELS[lower]) return FEDERAL_COURT_LABELS[lower];
  if (isMostlyUppercase(cleaned)) {
    return normalizeDisplayName(cleaned)
      .replace(/\b([NSEWM])\.d\./g, (_, d: string) => `${d}.D.`)
      .replace(/\bD\.c\./g, 'D.C.')
      .replace(/\bU\.s\./g, 'U.S.');
  }
  return cleaned;
}

const NOS_CODE_LABELS: Record<string, string> = {
  '375': 'False Claims Act',
  '376': 'Qui Tam',
  '410': 'Antitrust',
  '440': 'Civil Rights: Other',
  '830': 'Patent',
  '850': 'Securities / Commodities',
  '890': 'Other Statutory Actions',
  '893': 'Environmental Matters',
  '895': 'Freedom of Information Act',
  '899': 'Administrative Procedure Act',
};

export function formatNatureOfSuit(raw: string | null | undefined): string {
  const cleaned = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Administrative Review';
  if (NOS_CODE_LABELS[cleaned]) return NOS_CODE_LABELS[cleaned];
  const m = cleaned.match(/^(\d{3})\s+(.+)$/);
  if (m) {
    const label = m[2].replace(/^Other Statutes:\s*/i, '').trim();
    return label || NOS_CODE_LABELS[m[1]] || cleaned;
  }
  return cleaned;
}

export function normalizeHearingTitle(raw: string | null | undefined): string {
  let cleaned = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  cleaned = cleaned.replace(/^\[(?:House|Senate|Joint)\s+Hearing[^\]]*\]\s*/i, '').trim();
  if (!cleaned) return '';
  // Fix ALL-CAPS or broken mixed-case like "a Day IN the Life"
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

export function formatSecReportedValue(
  valueText: string | null | undefined,
  unit: string | null | undefined,
  compactUsd: (n: number) => string
): string {
  const val = String(valueText ?? '').trim();
  if (!val) return '—';
  const u = String(unit ?? '').trim();
  const num = Number(val.replace(/,/g, ''));
  if (Number.isFinite(num)) {
    if (u.toUpperCase() === 'USD') {
      return compactUsd(num);
    }
    if (u.toLowerCase() === 'usd/shares' || u.toLowerCase() === 'usd/share') {
      return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/sh`;
    }
    if (u.toLowerCase() === 'shares') {
      return `${Math.round(num).toLocaleString('en-US')} shares`;
    }
    if (Math.abs(num) >= 1000) {
      return `${num.toLocaleString('en-US', { maximumFractionDigits: 2 })}${u ? ` ${u}` : ''}`;
    }
  }
  return u ? `${val} ${u}` : val;
}

export function normalizeJudgeLookupName(raw: string | null | undefined): string {
  return String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    // Strip trailing CourtListener numeric disambiguators like "Henry A. Callaway 3"
    .replace(/\s+\d+$/, '')
    .trim();
}

export const US_STATE_BY_ABBR: Record<string, { name: string; fips: string }> = {
  AL: { name: 'Alabama', fips: '01' }, AK: { name: 'Alaska', fips: '02' },
  AZ: { name: 'Arizona', fips: '04' }, AR: { name: 'Arkansas', fips: '05' },
  CA: { name: 'California', fips: '06' }, CO: { name: 'Colorado', fips: '08' },
  CT: { name: 'Connecticut', fips: '09' }, DE: { name: 'Delaware', fips: '10' },
  DC: { name: 'District of Columbia', fips: '11' }, FL: { name: 'Florida', fips: '12' },
  GA: { name: 'Georgia', fips: '13' }, HI: { name: 'Hawaii', fips: '15' },
  ID: { name: 'Idaho', fips: '16' }, IL: { name: 'Illinois', fips: '17' },
  IN: { name: 'Indiana', fips: '18' }, IA: { name: 'Iowa', fips: '19' },
  KS: { name: 'Kansas', fips: '20' }, KY: { name: 'Kentucky', fips: '21' },
  LA: { name: 'Louisiana', fips: '22' }, ME: { name: 'Maine', fips: '23' },
  MD: { name: 'Maryland', fips: '24' }, MA: { name: 'Massachusetts', fips: '25' },
  MI: { name: 'Michigan', fips: '26' }, MN: { name: 'Minnesota', fips: '27' },
  MS: { name: 'Mississippi', fips: '28' }, MO: { name: 'Missouri', fips: '29' },
  MT: { name: 'Montana', fips: '30' }, NE: { name: 'Nebraska', fips: '31' },
  NV: { name: 'Nevada', fips: '32' }, NH: { name: 'New Hampshire', fips: '33' },
  NJ: { name: 'New Jersey', fips: '34' }, NM: { name: 'New Mexico', fips: '35' },
  NY: { name: 'New York', fips: '36' }, NC: { name: 'North Carolina', fips: '37' },
  ND: { name: 'North Dakota', fips: '38' }, OH: { name: 'Ohio', fips: '39' },
  OK: { name: 'Oklahoma', fips: '40' }, OR: { name: 'Oregon', fips: '41' },
  PA: { name: 'Pennsylvania', fips: '42' }, RI: { name: 'Rhode Island', fips: '44' },
  SC: { name: 'South Carolina', fips: '45' }, SD: { name: 'South Dakota', fips: '46' },
  TN: { name: 'Tennessee', fips: '47' }, TX: { name: 'Texas', fips: '48' },
  UT: { name: 'Utah', fips: '49' }, VT: { name: 'Vermont', fips: '50' },
  VA: { name: 'Virginia', fips: '51' }, WA: { name: 'Washington', fips: '53' },
  WV: { name: 'West Virginia', fips: '54' }, WI: { name: 'Wisconsin', fips: '55' },
  WY: { name: 'Wyoming', fips: '56' }, PR: { name: 'Puerto Rico', fips: '72' },
};

export interface ParsedDistrictQuery {
  stateAbbr: string;
  stateName: string;
  stateFips: string;
  districtPadded: string | null; // e.g. '01', '00' for at-large, null for state-only
  districtNum: number | null;
  geoid: string | null; // e.g. '0601'
  displayLabel: string;
}

export function parseDistrictCode(raw: string | null | undefined): ParsedDistrictQuery | null {
  const cleaned = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;

  const ordinal = (n: number): string => (n === 0 ? 'At-Large' : formatOrdinal(n));

  // Match "CA01", "CA-01", "CA 1", "MS03", "DE-AL", "AK-00"
  const abbrDist = cleaned.match(/^([A-Za-z]{2})[\s-]?(\d{1,2}|AL)$/i);
  if (abbrDist) {
    const abbr = abbrDist[1].toUpperCase();
    const st = US_STATE_BY_ABBR[abbr];
    if (st) {
      const distRaw = abbrDist[2].toUpperCase();
      const num = distRaw === 'AL' ? 0 : Number(distRaw);
      const pad = String(num).padStart(2, '0');
      return {
        stateAbbr: abbr,
        stateName: st.name,
        stateFips: st.fips,
        districtPadded: pad,
        districtNum: num,
        geoid: `${st.fips}${pad}`,
        displayLabel:
          num === 0
            ? `${st.name} At-Large Congressional District`
            : `${st.name}'s ${ordinal(num)} Congressional District`,
      };
    }
  }

  // Match bare 2-letter state abbr "CA"
  const abbrOnly = cleaned.match(/^([A-Za-z]{2})$/);
  if (abbrOnly) {
    const abbr = abbrOnly[1].toUpperCase();
    const st = US_STATE_BY_ABBR[abbr];
    if (st) {
      return {
        stateAbbr: abbr,
        stateName: st.name,
        stateFips: st.fips,
        districtPadded: null,
        districtNum: null,
        geoid: null,
        displayLabel: st.name,
      };
    }
  }

  // Match full state name + optional district number ("California 11", "Congressional District 1 (119th Congress), Alabama")
  const lower = cleaned.toLowerCase();
  for (const [abbr, st] of Object.entries(US_STATE_BY_ABBR)) {
    if (lower.includes(st.name.toLowerCase())) {
      const distMatch = cleaned.match(/(?:district\s+|-\s*|\s)(\d{1,2})(?:st|nd|rd|th)?\b/i);
      const atLarge = /\bat[-\s]?large\b/i.test(cleaned);
      const num = atLarge ? 0 : distMatch ? Number(distMatch[1]) : null;
      const pad = num !== null ? String(num).padStart(2, '0') : null;
      return {
        stateAbbr: abbr,
        stateName: st.name,
        stateFips: st.fips,
        districtPadded: pad,
        districtNum: num,
        geoid: pad ? `${st.fips}${pad}` : null,
        displayLabel:
          num === null
            ? st.name
            : num === 0
              ? `${st.name} At-Large Congressional District`
              : `${st.name}'s ${ordinal(num)} Congressional District`,
      };
    }
  }

  return null;
}

/**
 * Collapses synthetic Jan-1 placeholder dates ("2021-01-01") into clean year strings ("2021")
 * while keeping exact non-Jan-1 dates ("2025-04-12") intact.
 */
export function formatCleanDateToken(raw: string | null | undefined): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return s;
  const [, year, month, day] = m;
  if (month === '01' && day === '01') return year;
  return `${year}-${month}-${day}`;
}

/**
 * Formats an edge/relationship date range with explicit citizen-friendly context
 * (e.g., "Filed 2021", "Served 1999–2001", "Hearing 2023-05-11", "Current since 2023").
 */
export function formatRelationshipDateContext(params: {
  relationshipType: string;
  validFrom?: string | null;
  validThrough?: string | null;
  isCurrent?: boolean;
}): string {
  const { relationshipType, validFrom, validThrough, isCurrent } = params;
  const from = formatCleanDateToken(validFrom);
  const through = formatCleanDateToken(validThrough);

  const isFilingEvent =
    relationshipType === 'former_official_of' ||
    relationshipType === 'lobbied_for' ||
    relationshipType === 'registered_for' ||
    relationshipType === 'ten_percent_owner_of';
  const isHearing = relationshipType === 'testified_representing';
  const isService =
    relationshipType === 'committee_member' ||
    relationshipType === 'officer_of' ||
    relationshipType === 'director_of' ||
    relationshipType === 'served_at';

  if (from && relationshipType === 'appointed_to') {
    return through && through !== from ? `Appointed ${from}–${through}` : `Nominated ${from}`;
  }
  if (from && through && from !== through) {
    const prefix = isService ? 'Served ' : '';
    return `${prefix}${from}–${through}`;
  }
  if (from && isCurrent) {
    return isService ? `Serving since ${from}` : `Active since ${from}`;
  }
  if (from) {
    if (isHearing) return `Hearing ${from}`;
    if (isFilingEvent) return `Filed ${from}`;
    if (isService) return `Served ${from}`;
    return from;
  }
  if (through) {
    return `Through ${through}`;
  }
  return isCurrent ? 'Current' : 'Date not listed';
}

/**
 * Filters out noisy, broken, or uninformative raw role detail strings from source filings
 * (such as stray single first names like "Kathleen", bare punctuation, or raw hashes).
 */
export function cleanRoleDetail(raw: string | null | undefined, personName?: string): string {
  let s = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!s || s === '-' || s === '—' || /^n\/?a$/i.test(s) || /^none$/i.test(s)) {
    return '';
  }
  // Drop raw hex hashes or opaque numeric IDs
  if (/^[0-9a-f]{10,}$/i.test(s) || /^\d{5,}$/.test(s)) {
    return '';
  }
  // Translate raw FEC linkage / committee designation codes into plain English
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
      B: 'Lobbyist / registrant PAC',
      D: 'Leadership PAC',
    };
    return map[code] ?? `FEC committee designation ${code}`;
  }
  // Trim awkward leading indefinite articles/infinitives from Senate nomination descriptions
  s = s.replace(/^(?:to\s+be\s+)?(?:an?\s+)(?=[A-Z])/i, '');
  s = s.replace(/^to\s+be\s+/i, '');
  if (s && /^[a-z]/.test(s)) {
    s = s.charAt(0).toUpperCase() + s.slice(1);
  }
  // Drop single-word strings that are just a person's first/last name fragment (e.g. "Kathleen")
  if (!/\s/.test(s)) {
    const lower = s.toLowerCase();
    const knownSingleRoles = new Set([
      'director',
      'officer',
      'chair',
      'chairman',
      'chairwoman',
      'member',
      'commissioner',
      'secretary',
      'administrator',
      'counsel',
      'attorney',
      'chief',
      'president',
      'partner',
      'witness',
      'lobbyist',
      'treasurer',
      'trustee',
      'owner',
      'ceo',
      'cfo',
      'coo',
      'senator',
      'representative',
      'judge',
      'justice',
      'staff',
      'advisor',
      'adviser',
      'fellow',
    ]);
    if (!knownSingleRoles.has(lower)) {
      if (personName && personName.toLowerCase().includes(lower)) return '';
      // If it's just a capitalized single word with no digits/hyphens/role keywords, likely a stray name
      if (/^[A-Z][a-z]{2,15}$/.test(s)) return '';
    }
  }
  return isMostlyUppercase(s) ? normalizeDisplayName(s) : s;
}

/**
 * Escapes a single CSV field per RFC 4180 and neutralizes leading spreadsheet formula characters.
 */
export function escapeCsvCell(value: unknown): string {
  let str = String(value ?? '').replace(/\r?\n/g, ' ');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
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
