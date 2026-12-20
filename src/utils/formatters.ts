export function formatUsdCompact(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000_000_000) {
    return `${sign}$${(abs / 1_000_000_000_000).toFixed(2)}T`;
  }
  if (abs >= 1_000_000_000) {
    return `${sign}$${(abs / 1_000_000_000).toFixed(2).replace(/\.00$/, '')}B`;
  }
  if (abs >= 1_000_000) {
    return `${sign}$${(abs / 1_000_000).toFixed(2).replace(/\.00$/, '')}M`;
  }
  if (abs >= 1_000) {
    return `${sign}$${Math.round(abs / 1_000).toLocaleString('en-US')}K`;
  }
  return `${sign}$${abs.toLocaleString('en-US')}`;
}

export function formatRowCount(rows: number): string {
  if (rows >= 999_500_000) {
    return `${(rows / 1_000_000_000).toFixed(1)}B`;
  }
  if (rows >= 999_500) {
    return `${(rows / 1_000_000).toFixed(1)}M`;
  }
  if (rows >= 1_000) {
    return `${Math.round(rows / 1_000).toLocaleString('en-US')}K`;
  }
  return rows.toLocaleString('en-US');
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes >= 1_000_000_000) {
    return `${(bytes / 1_000_000_000).toFixed(2)} GB`;
  }
  if (bytes >= 1_000_000) {
    return `${(bytes / 1_000_000).toFixed(1)} MB`;
  }
  if (bytes >= 1_000) {
    return `${Math.round(bytes / 1_000).toLocaleString('en-US')} KB`;
  }
  return `${bytes.toLocaleString('en-US')} B`;
}

const RELATIONSHIP_LABELS: Record<string, string> = {
  ultimate_parent: 'Parent company',
  connected_organization: 'Connected PAC sponsor',
  former_official_of: 'Former official',
  testified_representing: 'Testified for',
  ten_percent_owner_of: 'Major shareholder (10%+)',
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

export function formatRelationshipLabel(raw: string | null | undefined): string {
  if (!raw) return 'Connected record';
  const normalized = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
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
    reason: 'Disclosed 10%+ beneficial ownership in SEC Form 3, 4, or 5 filings',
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
    sourceLabel: 'Corporate registry',
    reason: 'Recorded corporate parent–subsidiary ownership link',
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

export function getRelationshipProvenance(
  raw: string | null | undefined
): RelationshipProvenance | null {
  if (!raw) return null;
  const base = raw.split(':')[0].trim().toLowerCase().replace(/[\s-]+/g, '_');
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

const ID_ACRONYMS = new Set([
  'id',
  'rin',
  'fec',
  'ein',
  'uei',
  'cik',
  'npi',
  'irs',
  'sam',
  'sec',
  'cfr',
  'usc',
  'fr',
  'fjc',
  'gao',
  'fcc',
  'ferc',
  'cms',
  'ccn',
  'fda',
  'epa',
  'ftc',
  'lda',
  'fara',
  'crs',
  'oge',
  'pac',
  'gsa',
  'zip',
]);

export function formatIdentifierName(raw: string | null | undefined): string {
  if (!raw) return 'Official ID';
  return raw
    .trim()
    .split(/[_-\s]+/)
    .filter(Boolean)
    .map((word) => {
      const lower = word.toLowerCase();
      if (ID_ACRONYMS.has(lower)) return lower.toUpperCase();
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

/**
 * Format a catalog manifest update date honestly as a catalog publication timestamp
 * rather than falsely claiming source records span through that date.
 */
export function formatCatalogUpdatedLabel(
  updatedDate?: string | null
): string | undefined {
  const trimmed = updatedDate?.trim();
  if (!trimmed || trimmed.toLowerCase() === 'live') return undefined;
  return `Catalog updated ${trimmed}`;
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
  if (trimmed.includes('/')) {
    const parts = trimmed
      .split('/')
      .map((part) => formatFilterPhrasePlural(part))
      .filter(Boolean);
    return `All ${parts.join(' and ')}`;
  }
  return `All ${formatFilterPhrasePlural(trimmed)}`;
}
