/**
 * Domain label formatters for administrations, bill versions, stock actions,
 * courts, FEC matters, SEC reported values, and relationship date contexts.
 */
import { formatOrdinal } from './civicPrimitives.ts';
import { isMostlyUppercase, normalizeDisplayName } from './displayNormalization.ts';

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
