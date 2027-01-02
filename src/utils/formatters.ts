import type { PostCode } from '../types/graph.ts';
const USD_UNITS = [
  { size: 1e12, suffix: 'T' },
  { size: 1e9, suffix: 'B' },
  { size: 1e6, suffix: 'M' },
] as const;

/**
 * Short dollar amount for cards and tables. Each amount is rounded before its unit is chosen,
 * so 999,999 reads "$1M" and not "$1,000K". Small amounts stay exact enough to trust:
 * full dollars below $10K and one decimal below $100K.
 */
export function formatUsdCompact(amount: number): string {
  if (!Number.isFinite(amount)) return 'Not reported';
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';

  if (abs < 999.995) {
    const hasCents = Math.round(abs * 100) % 100 !== 0;
    const digits = hasCents ? 2 : 0;
    const text = abs.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
    return `${Number(text) === 0 ? '' : sign}$${text}`;
  }
  if (abs < 9_999.5) return `${sign}$${Math.round(abs).toLocaleString('en-US')}`;
  if (abs < 99_950) return `${sign}$${(abs / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  if (abs < 999_500) return `${sign}$${Math.round(abs / 1_000)}K`;

  const unit = USD_UNITS.find(({ size }) => abs >= size * 0.999995) ?? USD_UNITS[USD_UNITS.length - 1];
  const scaled = (abs / unit.size).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${sign}$${unit.suffix === 'T' ? scaled : scaled.replace(/\.00$/, '')}${unit.suffix}`;
}

/** Dollars counted in billions with fixed `.0` precision so budget columns align cleanly. */
export function formatUsdBillions(amount: number): string {
  const billions = Math.abs(amount) / 1e9;
  const formatted = billions.toLocaleString('en-US', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return `${amount < 0 ? '-' : ''}$${formatted}B`;
}

/** Replaces a leading ASCII hyphen on numeric values (e.g. `-$4.2B`, `-12%`) with typographic minus `−` (U+2212). */
export function formatTypographicMinus(value: string | number): string {
  const str = String(value);
  return str.replace(/^-(?=\$?\d)/, '−');
}

const HUMAN_DATE_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** Formats ISO dates (`2025-12-03` or `2025-12-03T...`) as `Dec 3, 2025` in UTC with calendar validation and zero timezone drift. */
export function formatHumanDate(raw: string | null | undefined): string {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) return '';
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);
  if (!match) return trimmed;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const month = HUMAN_DATE_MONTHS[monthIdx];
  const date = new Date(Date.UTC(year, monthIdx, day));
  if (
    !month ||
    !Number.isFinite(date.getTime()) ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== monthIdx ||
    date.getUTCDate() !== day
  ) {
    return trimmed;
  }
  return `${month} ${day}, ${year}`;
}

export function formatRowCount(rows: number): string {
  if (!Number.isFinite(rows)) return 'Not reported';
  if (rows >= 999_950_000) {
    return `${(rows / 1_000_000_000).toFixed(1)}B`;
  }
  if (rows >= 999_500) {
    return `${(rows / 1_000_000).toFixed(1)}M`;
  }
  if (rows >= 10_000) {
    return `${Math.round(rows / 1_000).toLocaleString('en-US')}K`;
  }
  return rows.toLocaleString('en-US');
}

/** How much data the catalog holds, such as “389 tables with 646.9M rows”. */
export function formatCatalogSize({ tableCount, totalRows }: { tableCount: number; totalRows: number }): string {
  return `${tableCount.toLocaleString('en-US')} tables with ${formatRowCount(totalRows)} rows`;
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return 'Size not reported';
  if (bytes >= 999_950_000) {
    return `${(bytes / 1_000_000_000).toFixed(2)} GB`;
  }
  if (bytes >= 999_500) {
    return `${(bytes / 1_000_000).toFixed(1)} MB`;
  }
  if (bytes >= 1_000) {
    return `${Math.round(bytes / 1_000).toLocaleString('en-US')} KB`;
  }
  return `${bytes.toLocaleString('en-US')} B`;
}

const RELATIONSHIP_LABELS: Record<string, string> = {
  ultimate_parent: 'Parent company',
  connected_organization: 'Connected organization',
  former_official_of: 'Former official',
  testified_representing: 'Testified for',
  ten_percent_owner_of: 'Major shareholder (over 10%)',
  director_of: 'Board director',
  officer_of: 'Officer',
  joint_fundraising_participant: 'Joint fundraising partner',
  leadership_pac_sponsor: 'Leadership PAC sponsor',
  principal_campaign_committee: 'Principal campaign committee',
  authorized_committee: 'Authorized committee',
  candidate_committee: 'Candidate committee',
  committee_member: 'Committee member',
  appointed_to: 'Appointed official',
  subsidiary_of: 'Subsidiary',
  affiliated_with: 'Affiliated organization',
  lobbied_for: 'Lobbied for',
};

/** Which end of the source record the page is about: "subject -> relationship -> object". */
export type RelationshipPerspective = 'subject' | 'object';

/**
 * What the other party is to the page's own record. `fromSubject` applies when the page is
 * about the subject, so for ultimate_parent the other party is the parent; `fromObject` applies
 * when the page is about the object, so the other party is the subsidiary.
 */
const DIRECTIONAL_RELATIONSHIP_LABELS: Record<string, { fromSubject: string; fromObject: string }> = {
  ultimate_parent: { fromSubject: 'Parent company', fromObject: 'Subsidiary' },
  subsidiary_of: { fromSubject: 'Parent company', fromObject: 'Subsidiary' },
  connected_organization: { fromSubject: 'Connected organization', fromObject: 'Connected committee' },
  former_official_of: { fromSubject: 'Former government employer', fromObject: 'Former official' },
  testified_representing: { fromSubject: 'Testified for', fromObject: 'Hearing witness' },
  ten_percent_owner_of: { fromSubject: 'Company owned (over 10%)', fromObject: 'Major shareholder (over 10%)' },
  director_of: { fromSubject: 'Board seat', fromObject: 'Board director' },
  officer_of: { fromSubject: 'Officer position', fromObject: 'Officer' },
  joint_fundraising_participant: { fromSubject: 'Joint fundraising committee', fromObject: 'Joint fundraising partner' },
  leadership_pac_sponsor: { fromSubject: 'Leadership PAC', fromObject: 'Leadership PAC sponsor' },
  principal_campaign_committee: { fromSubject: 'Principal campaign committee', fromObject: 'Candidate' },
  authorized_committee: { fromSubject: 'Authorized committee', fromObject: 'Candidate' },
  candidate_committee: { fromSubject: 'Candidate committee', fromObject: 'Candidate' },
  linked_candidate_committee: { fromSubject: 'Linked candidate committee', fromObject: 'Linked candidate' },
  committee_member: { fromSubject: 'Committee membership', fromObject: 'Committee member' },
  appointed_to: { fromSubject: 'Appointed to', fromObject: 'Appointed official' },
  appointed_by: { fromSubject: 'Appointing president', fromObject: 'Appointed judge' },
  judge_of: { fromSubject: 'Court served on', fromObject: 'Judge' },
  lobbied_for: { fromSubject: 'Lobbied for', fromObject: 'Lobbyist' },
  lobbies_for: { fromSubject: 'Lobbying client', fromObject: 'Lobbying firm' },
  lobbyist_at: { fromSubject: 'Lobbyist at', fromObject: 'Lobbyist' },
  fara_represents_principal: { fromSubject: 'Foreign client', fromObject: 'Registered foreign agent' },
  employed_by: { fromSubject: 'Employer', fromObject: 'Employee' },
  owned_by: { fromSubject: 'Owner', fromObject: 'Company owned' },
  parent_of: { fromSubject: 'Subsidiary', fromObject: 'Parent company' },
  pudl_ex21_subsidiary_of: { fromSubject: 'Parent company', fromObject: 'Subsidiary' },
  gleif_direct_parent: { fromSubject: 'Direct parent', fromObject: 'Subsidiary' },
  gleif_ultimate_parent: { fromSubject: 'Parent company at the top', fromObject: 'Subsidiary' },
  ror_parent_of: { fromSubject: 'Parent organization', fromObject: 'Part of this organization' },
};

/** What the other party is to the page's own record, for the relationship types that have such words. */
export function findDirectionalLabel(type: string, perspective: RelationshipPerspective): string | undefined {
  return DIRECTIONAL_RELATIONSHIP_LABELS[type]?.[perspective === 'object' ? 'fromObject' : 'fromSubject'];
}

/**
 * Plain label for a relationship. Pass `perspective` on any page about one of the two parties,
 * so a parent company's page lists its children as "Subsidiary" and not "Parent company".
 * Without it the label names the relationship type itself (filters, legends, paths).
 */
export function formatRelationshipLabel(
  raw: string | null | undefined,
  perspective?: RelationshipPerspective
): string {
  if (!raw) return 'Connected record';
  const normalized = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  const directional = perspective && findDirectionalLabel(normalized, perspective);
  if (directional) return directional;
  if (RELATIONSHIP_LABELS[normalized]) {
    return RELATIONSHIP_LABELS[normalized];
  }
  const spaced = raw.trim().replace(/[_-]+/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export interface RelationshipProvenance {
  sourceLabel: string;
  reason: string;
}

const RELATIONSHIP_PROVENANCE: Record<string, RelationshipProvenance> = {
  appointed_to: {
    sourceLabel: 'Senate nomination',
    reason: 'Nominated by the President in Senate nomination records',
  },
  judge_of: {
    sourceLabel: 'Federal Judicial Center',
    reason: 'Recorded in the Federal Judicial Center directory of federal judges',
  },
  appointed_by: {
    sourceLabel: 'Federal Judicial Center',
    reason: 'Appointing president recorded by the Federal Judicial Center',
  },
  former_official_of: {
    sourceLabel: 'Lobbying disclosure',
    reason: 'Disclosed prior covered government service on a federal lobbying filing',
  },
  testified_representing: {
    sourceLabel: 'Congressional hearing',
    reason: 'Appeared as a witness before Congress representing this organization',
  },
  committee_member: {
    sourceLabel: 'Congressional roster',
    reason: 'Recorded on official House or Senate committee assignment rosters',
  },
  principal_campaign_committee: {
    sourceLabel: 'FEC campaign filing',
    reason: 'Primary campaign committee registered with the Federal Election Commission',
  },
  authorized_committee: {
    sourceLabel: 'FEC campaign filing',
    reason: 'Committee authorized by the candidate in FEC filings',
  },
  candidate_committee: {
    sourceLabel: 'FEC campaign filing',
    reason: 'Candidate committee registered with the Federal Election Commission',
  },
  linked_candidate_committee: {
    sourceLabel: 'FEC campaign filing',
    reason: 'Candidate-to-committee linkage on file with the FEC',
  },
  joint_fundraising_participant: {
    sourceLabel: 'FEC campaign filing',
    reason: 'Joint fundraising participant listed on FEC filings',
  },
  leadership_pac_sponsor: {
    sourceLabel: 'FEC campaign filing',
    reason: 'Leadership PAC sponsor listed in FEC records',
  },
  connected_organization: {
    sourceLabel: 'FEC PAC filing',
    reason: 'Sponsoring organization listed on the PAC’s FEC statement of organization',
  },
  ten_percent_owner_of: {
    sourceLabel: 'SEC ownership filing',
    reason: 'Reported owning more than 10% of the company in SEC Form 3, 4, or 5 filings',
  },
  director_of: {
    sourceLabel: 'SEC insider filing',
    reason: 'Listed as a corporate board director in SEC insider filings',
  },
  officer_of: {
    sourceLabel: 'SEC insider filing',
    reason: 'Listed as a corporate executive officer in SEC insider filings',
  },
  ultimate_parent: {
    sourceLabel: 'SAM.gov registration',
    reason: 'Parent company named in a SAM.gov registration',
  },
  subsidiary_of: {
    sourceLabel: 'Corporate registry',
    reason: 'Recorded corporate subsidiary relationship',
  },
  lobbied_for: {
    sourceLabel: 'Lobbying disclosure',
    reason: 'Listed on a federal Lobbying Disclosure Act filing',
  },
};

const APPOINTEE_LIST: RelationshipProvenance = {
  sourceLabel: 'OPM list of appointees',
  reason: 'Named in the government’s list of appointed posts',
};

export function getRelationshipProvenance(
  raw: string | null | undefined,
  postCode?: PostCode
): RelationshipProvenance | null {
  if (!raw) return null;
  const base = raw.split(':')[0].trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (base === 'appointed_to' && postCode) return APPOINTEE_LIST;
  return RELATIONSHIP_PROVENANCE[base] ?? null;
}

const LIFECYCLE_EVENT_LABELS: Record<string, string> = {
  agency_succession: 'Agency reorganization',
  status_change: 'Status update',
  lifecycle_event: 'Status update',
  activated: 'Activated',
  deactivated: 'Deactivated',
  merged: 'Merged',
  renamed: 'Renamed',
  split: 'Split',
  transferred: 'Transferred',
  created: 'Created',
  retired: 'Retired',
  dissolved: 'Dissolved',
  reorganization: 'Reorganization',
};

export function formatLifecycleEventKind(raw: string | null | undefined): string {
  if (!raw) return 'Status update';
  const normalized = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (LIFECYCLE_EVENT_LABELS[normalized]) {
    return LIFECYCLE_EVENT_LABELS[normalized];
  }
  const spaced = raw.trim().replace(/[_-]+/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

const TOPIC_RELATION_LABELS: Record<string, string> = {
  hasindexedsubject: 'Official subject',
  exactmatch: 'Exact match',
  closematch: 'Close match',
  broadmatch: 'Broader topic',
  narrowmatch: 'Narrower topic',
  relatedmatch: 'Related topic',
  related: 'Related topic',
  broader: 'Broader topic',
  narrower: 'Narrower topic',
};

export function formatTopicRelationLabel(raw: string | null | undefined): string {
  if (!raw) return 'Related topic';
  const short = raw.split(/[#/]/).pop() || raw;
  const compact = short.trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (TOPIC_RELATION_LABELS[compact]) {
    return TOPIC_RELATION_LABELS[compact];
  }
  const spaced = short
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1).toLowerCase();
}

/**
 * The day this site last refreshed its data. It says nothing about how recent the records are,
 * which each finding or its limits must say for itself.
 */
export function formatCatalogUpdatedLabel(
  updatedDate?: string | null
): string | undefined {
  const trimmed = updatedDate?.trim();
  if (!trimmed || trimmed.toLowerCase() === 'live') return undefined;
  return `Site data refreshed ${trimmed}`;
}

const PRESERVED_FILTER_TOKENS = new Set(['FCC', 'SEC', 'U.S.', 'OIRA', 'GAO', 'FEC', 'IRS', 'EPA', 'FDA', 'CMS', 'HHS', 'LDA', 'CFR']);

function pluralizeNoun(word: string): string {
  const lower = word.toLowerCase();
  if (lower.endsWith('status')) return `${word}es`;
  if (/(?:s|ss|sh|ch|x|z)$/i.test(lower)) return `${word}es`;
  if (/[^aeiou]y$/i.test(lower)) return `${word.slice(0, -1)}ies`;
  return `${word}s`;
}

function formatFilterPhrasePlural(phrase: string): string {
  const tokens = phrase.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return 'categories';
  return tokens
    .map((token, idx) => {
      const upper = token.toUpperCase();
      const base = PRESERVED_FILTER_TOKENS.has(upper)
        ? upper
        : token === 'Code' && idx > 0 && tokens[idx - 1].toUpperCase() === 'U.S.'
          ? 'Code'
          : token.toLowerCase();
      return idx === tokens.length - 1 ? pluralizeNoun(base) : base;
    })
    .join(' ');
}

/**
 * Build a grammatically correct "All <plural>" option label for explorer filter selects
 * (e.g. "Congress" -> "All congresses", "Agency" -> "All agencies", "Agency / Body" -> "All agencies and bodies").
 */
export function formatAllFilterOptionLabel(filterLabel?: string | null): string {
  const trimmed = filterLabel?.trim();
  if (!trimmed) return 'All categories';
  // A phrase such as "What the total covers" has no plural.
  if (/,|\bor\b|\bcover/i.test(trimmed)) return 'All records';
  if (trimmed.includes('/')) {
    const parts = trimmed
      .split('/')
      .map((part) => formatFilterPhrasePlural(part))
      .filter(Boolean);
    return `All ${parts.join(' and ')}`;
  }
  return `All ${formatFilterPhrasePlural(trimmed)}`;
}
