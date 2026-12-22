/**
 * Domain label formatters for administrations, bill versions, stock actions,
 * courts, FEC matters, SEC reported values, and relationship date contexts.
 */
import { formatOrdinal } from './civicPrimitives.ts';
import { FEDERAL_COURT_LABELS } from './federalCourtLabels.ts';
import { isMostlyUppercase, normalizeDisplayName } from './displayNormalization.ts';
import { formatRecordDate, formatRecordDateRange } from './recordDates.ts';

export function formatAdministrationTag(raw: string | null | undefined): string {
  const cleaned = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'White House';
  const numFirst = cleaned.match(/^(\d+)[_\-\s]+(.+)$/);
  if (numFirst) {
    const num = Number(numFirst[1]);
    const name = normalizeDisplayName(
      numFirst[2].replace(/_/g, ' ').replace(/\s+administration$/i, '').trim()
    );
    return `${name} Administration (${formatOrdinal(num)})`;
  }
  const nameFirst = cleaned.match(/^([a-zA-Z]+)[_\-\s]+(\d+)$/);
  if (nameFirst) {
    const name = normalizeDisplayName(nameFirst[1]);
    const num = Number(nameFirst[2]);
    return `${name} Administration (${formatOrdinal(num)})`;
  }
  const stripped = normalizeDisplayName(
    cleaned.replace(/_/g, ' ').replace(/\s+administration$/i, '').trim()
  );
  return stripped ? `${stripped} Administration` : 'White House';
}

const BILL_VERSION_LABELS: Record<string, string> = {
  ih: 'Introduced (House)',
  is: 'Introduced (Senate)',
  rh: 'Reported (House)',
  rs: 'Reported (Senate)',
  eh: 'Engrossed (House)',
  es: 'Engrossed (Senate)',
  eah: 'Engrossed amendment (House)',
  eas: 'Engrossed amendment (Senate)',
  enr: 'Enrolled bill',
  rfs: 'Referred in Senate',
  rfh: 'Referred in House',
  pcs: 'Placed on calendar (Senate)',
  pch: 'Placed on calendar (House)',
  pp: 'Public print',
  ats: 'Agreed to (Senate)',
  ath: 'Agreed to (House)',
  cph: 'Considered and passed (House)',
  cps: 'Considered and passed (Senate)',
  pl: 'Public law',
  'introduced-in-house': 'Introduced (House)',
  'introduced-in-senate': 'Introduced (Senate)',
  'reported-in-house': 'Reported (House)',
  'reported-in-senate': 'Reported (Senate)',
  'engrossed-in-house': 'Engrossed (House)',
  'engrossed-in-senate': 'Engrossed (Senate)',
  'engrossed-amendment-house': 'Engrossed amendment (House)',
  'engrossed-amendment-senate': 'Engrossed amendment (Senate)',
  'engrossed-amendment-in-house': 'Engrossed amendment (House)',
  'engrossed-amendment-in-senate': 'Engrossed amendment (Senate)',
  'referred-in-senate': 'Referred in Senate',
  'referred-in-house': 'Referred in House',
  'enrolled-bill': 'Enrolled bill',
  'placed-on-calendar-senate': 'Placed on calendar (Senate)',
  'placed-on-calendar-house': 'Placed on calendar (House)',
  'agreed-to-house': 'Agreed to (House)',
  'agreed-to-senate': 'Agreed to (Senate)',
  'public-print': 'Public print',
  'public-law': 'Public law',
  'reported-with-amendment-house': 'Reported with amendment (House)',
  'reported-with-amendment-senate': 'Reported with amendment (Senate)',
  'considered-and-passed-house': 'Considered and passed (House)',
  'considered-and-passed-senate': 'Considered and passed (Senate)',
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
  if (!key) return 'Enforcement matter';
  const map: Record<string, string> = {
    ADVISORY_OPINION: 'Advisory opinion',
    AO: 'Advisory opinion',
    MUR: 'MUR (enforcement)',
    ADR: 'ADR (dispute resolution)',
    ADMIN_FINE: 'Administrative fine',
    AF: 'Administrative fine',
    AUDIT: 'Audit',
    MATTER: 'Enforcement matter',
  };
  return map[key] ?? normalizeDisplayName(key.replace(/_/g, ' '));
}

export function formatCourtName(raw: string | null | undefined): string {
  const cleaned = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Federal court';
  const lower = cleaned.toLowerCase();
  const known = FEDERAL_COURT_LABELS.get(lower);
  if (known) return known;
  if (/^[a-z]{2,8}\d{0,2}$/.test(cleaned)) return `Federal court (code ${cleaned.toUpperCase()})`;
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
  '376': 'Qui tam',
  '410': 'Antitrust',
  '440': 'Civil rights: other',
  '830': 'Patent',
  '850': 'Securities and commodities',
  '890': 'Other statutory actions',
  '893': 'Environmental matters',
  '895': 'Freedom of Information Act',
  '899': 'Administrative Procedure Act',
};

export function formatNatureOfSuit(raw: string | null | undefined): string {
  const cleaned = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Not listed';
  if (NOS_CODE_LABELS[cleaned]) return NOS_CODE_LABELS[cleaned];
  if (/^\d{3}$/.test(cleaned)) return `Suit type ${cleaned}`;
  const m = cleaned.match(/^(\d{3})\s+(.+)$/);
  if (m) {
    const label = m[2].replace(/^Other Statutes:\s*/i, '').trim();
    return label || NOS_CODE_LABELS[m[1]] || cleaned;
  }
  return cleaned;
}

/** Turns an XBRL unit code into a word a reader knows, or '' when the number stands alone. */
function describeXbrlUnit(unit: string): string {
  const name = unit.replace(/^\w+:/, '');
  if (/^(?:pure|number|ratio)$/i.test(name)) return '';
  if (/^[A-Z]{3}$/.test(name)) return name;
  return name
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .toLowerCase();
}

export function formatSecReportedValue(
  valueText: string | null | undefined,
  unit: string | null | undefined,
  compactUsd: (n: number) => string
): string {
  const val = String(valueText ?? '').trim();
  if (!val) return '—';
  const unitName = describeXbrlUnit(String(unit ?? '').trim());
  const num = Number(val.replace(/,/g, ''));
  if (!Number.isFinite(num)) return unitName ? `${val} ${unitName}` : val;

  if (unitName === 'USD') return compactUsd(num);
  if (/^usd\s?(?:\/|per)\s?shares?$/.test(unitName)) {
    const amount = Math.abs(num).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return `${num < 0 ? '-' : ''}$${amount} per share`;
  }
  const amount = num.toLocaleString('en-US', { maximumFractionDigits: unitName === 'shares' ? 0 : 4 });
  return unitName ? `${amount} ${unitName}` : amount;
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
 * Formats an edge/relationship date range with explicit citizen-friendly context.
 */
export function formatRelationshipDateContext(params: {
  relationshipType: string;
  validFrom?: string | null;
  validThrough?: string | null;
  isCurrent?: boolean;
  datePrecision?: string;
}): string {
  const { relationshipType, validFrom, validThrough, isCurrent, datePrecision } = params;
  const from = validFrom ? formatRecordDate(validFrom, datePrecision) : '';
  const through = validThrough ? formatRecordDate(validThrough, datePrecision) : '';
  const range =
    validFrom && validThrough ? formatRecordDateRange(validFrom, validThrough, datePrecision) : '';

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
    return through && through !== from ? `Appointed ${range}` : `Appointed ${from}`;
  }
  if (from && through && from !== through) {
    const prefix = isService ? 'Served ' : '';
    return `${prefix}${range}`;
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
