import { ENTITY_ID_RE } from '../../data/spicyEntitiesMeta.ts';
import type { EntitiesTab, PublicationV2Manifest, SpicyEntityKind } from '../../types/spicyEntities.ts';
import { normalizeDisplayName } from '../displayNormalization.ts';
import { findDirectionalLabel, type RelationshipPerspective } from '../formatters.ts';
import { joinNames } from '../joinNames.ts';
import { formatRecordDate, formatRecordDateRange } from '../recordDates.ts';
import { classifyFetchError } from '../userSafeError.ts';
import { firstDateWord } from './standing.ts';

const COMPACT_COUNT_FORMAT = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

/** Scope banner required on Connections sanctions sections and OFAC agency pages. */
export const SANCTIONS_SCOPE_NOTICE =
  'Public-records research only — not for live OFAC/BIS screening; individuals excluded; BIS Entity List & CBP UFLPA not yet indexed unless noted.';

/** Whether crosswalk chips anchor this entity with both an OFAC SDN UID and a GLEIF LEI. */
export function isVerifiedOfacLeiEntity(crosswalk: readonly { system: string; value: string }[]): boolean {
  const systems = new Set(
    crosswalk
      .filter(({ value }) => value.trim().length > 0 && !/^[a-z][a-z0-9-]*:[0-9a-f]{16}$/i.test(value.trim()))
      .map(({ system }) => system.trim().toLowerCase())
  );
  const hasOfac = systems.has('ofac_uid') || systems.has('ofac');
  const hasLei = systems.has('lei') || systems.has('gleif');
  return hasOfac && hasLei;
}

const LEGISLATIVE_TARGET_RE = /\b(?:united states senate|u\.s\. senate|senate|house of representatives|u\.s\. house|congress)\b/i;

export function isLegislativeTarget(label?: string): boolean {
  return Boolean(label && LEGISLATIVE_TARGET_RE.test(label));
}

/** Dynamic release totals from `manifest.tables` (organizations, public people, connections). */
export function formatEntitiesReleaseCounts(manifest: PublicationV2Manifest): string[] {
  const parts: string[] = [];
  const orgRows = manifest.tables.organizations?.rows;
  if (typeof orgRows === 'number' && orgRows > 0) {
    parts.push(`${COMPACT_COUNT_FORMAT.format(orgRows)} organizations`);
  }
  const peopleRows = manifest.tables.people?.rows;
  if (typeof peopleRows === 'number' && peopleRows > 0) {
    parts.push(`${COMPACT_COUNT_FORMAT.format(peopleRows)} public people`);
  }
  const relRows = manifest.tables.projected_relationships?.rows;
  if (typeof relRows === 'number' && relRows > 0) {
    parts.push(`${COMPACT_COUNT_FORMAT.format(relRows)} connections`);
  }
  return parts;
}

export function isSafeHttpsHref(href: string | undefined): href is string {
  if (typeof href !== 'string' || !href.trim()) return false;
  try {
    const parsed = new URL(href);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
  } catch {
    // Expected: malformed URLs are treated as unsafe and never rendered as links.
    return false;
  }
}

/**
 * Directional labels for entity-explorer relationship types not covered by the shared
 * `formatters.ts` table, plus overrides where source direction is asymmetric.
 * `fromSubject` applies on the subject's page (pointing to object); `fromObject` applies on the
 * object's page (pointing to subject).
 */
const ENTITY_DIRECTIONAL_LABELS: Readonly<
  Record<string, { fromSubject: string; fromObject: string }>
> = {
  // Grants, vendors, and payments
  granted_to: { fromSubject: 'Awarded grant to', fromObject: 'Received grant from' },
  paid_vendor: { fromSubject: 'Paid vendor', fromObject: 'Paid as vendor by' },
  election_vendor_paid_by: { fromSubject: 'Paid by election office', fromObject: 'Paid election vendor' },
  pharma_payment_to_hospital: {
    fromSubject: 'Open Payments transfer to',
    fromObject: 'Received Open Payments transfer from',
  },
  manufactures_covered_drug: {
    fromSubject: 'Manufactures covered drug',
    fromObject: 'Covered drug manufacturer',
  },
  // Lobbying, rulemaking, FCC, and FARA
  lobbied_agency: { fromSubject: 'Lobbied federal agency', fromObject: 'Lobbied by' },
  lobbyist_conviction_recorded: {
    fromSubject: 'Lobbyist conviction disclosed for',
    fromObject: 'Lobbyist conviction disclosed',
  },
  commented_on_agency: { fromSubject: 'Submitted public comment to', fromObject: 'Received public comment from' },
  represented_commenter: {
    fromSubject: 'Represented public commenter',
    fromObject: 'Public comment represented by',
  },
  filed_at_fcc: { fromSubject: 'Filed with the FCC', fromObject: 'FCC filing submitted by' },
  represented_before_fcc: {
    fromSubject: 'Represented before the FCC',
    fromObject: 'Represented before the FCC by',
  },
  lobbyist_connected_pac: {
    fromSubject: 'Lobbyist-connected PAC registered with',
    fromObject: 'Lobbyist-connected PAC',
  },
  // Up to release seed-v73, these two also hold the filings of the Canadian government.
  // Lobbyists are listed with their clients and with their own employers.
  state_lobbies_for: { fromSubject: 'State, local or Canadian lobbying client', fromObject: 'State, local or Canadian lobbying firm' },
  state_lobbyist_at: { fromSubject: 'State, local or Canadian lobbyist for', fromObject: 'State, local or Canadian lobbyist' },
  state_lobbied_bill: { fromSubject: 'Lobbied state bill', fromObject: 'State bill lobbied by' },
  canada_lobbies_for: { fromSubject: 'Canadian lobbying client', fromObject: 'Canadian lobbying firm' },
  canada_lobbyist_at: { fromSubject: 'Canadian lobbyist for', fromObject: 'Canadian lobbyist' },
  canada_lobbied_institution: { fromSubject: 'Lobbied Canadian institution', fromObject: 'Lobbied by' },
  lobbied_bill_sponsored_by: {
    fromSubject: 'Lobbied bill sponsored by',
    fromObject: 'Sponsored bill lobbied by',
  },
  sponsored_official_travel: {
    fromSubject: 'Sponsored official travel for',
    fromObject: 'Official travel sponsored by',
  },
  fara_agent_at: { fromSubject: 'FARA agent at', fromObject: 'Registered foreign agent' },
  union_persuader_for: {
    fromSubject: 'Employer client (labor consultant)',
    fromObject: 'Hired labor consultant',
  },
  // Elections, boards, and funds
  supports_candidate: {
    fromSubject: 'Spent supporting candidate',
    fromObject: 'Supported by outside spending from',
  },
  opposes_candidate: {
    fromSubject: 'Spent opposing candidate',
    fromObject: 'Opposed by outside spending from',
  },
  electioneering_about_candidate: {
    fromSubject: 'Ran election ads naming',
    fromObject: 'Named in election ads by',
  },
  nonprofit_officer_or_director_of: {
    fromSubject: 'Nonprofit officer or director at',
    fromObject: 'Nonprofit officer or director',
  },
  political_org_director_of: {
    fromSubject: 'Political organization director at',
    fromObject: 'Political organization director',
  },
  state_corporate_manager_of: {
    fromSubject: 'State corporate manager at',
    fromObject: 'State corporate manager',
  },
  cms_managing_control_of: { fromSubject: 'Manages', fromObject: 'Managed by (Medicare)' },
  sec_ncen_adviser_of: { fromSubject: 'SEC N-CEN advised by', fromObject: 'SEC N-CEN adviser to' },
  sec_13f_manager_of: { fromSubject: 'SEC 13F co-manager', fromObject: 'SEC 13F filing manager' },
  affiliated_committee: { fromSubject: 'Affiliated committee', fromObject: 'Affiliated committee' },
  utility_interlock_director_of: {
    fromSubject: 'Interlocking utility board seat',
    fromObject: 'Interlocking utility director',
  },
  fed_reserve_director_of: {
    fromSubject: 'Federal Reserve board seat',
    fromObject: 'Federal Reserve director',
  },
  university_president_of: {
    fromSubject: 'University led as president',
    fromObject: 'University president',
  },
  audited_by: { fromSubject: 'Audited by', fromObject: 'Audit client' },
  plan_service_provider_for: {
    fromSubject: 'Benefit plan served',
    fromObject: 'Benefit plan service provider',
  },
  // Ownership, funds, and mergers
  bank_holding_subsidiary_of: { fromSubject: 'Bank holding company', fromObject: 'Subsidiary bank' },
  telecom_holding_subsidiary_of: { fromSubject: 'Telecom parent company', fromObject: 'Telecom subsidiary' },
  broadcast_licensee_of: { fromSubject: 'Broadcast station licensed', fromObject: 'Broadcast licensee' },
  nuclear_licensee_of: { fromSubject: 'Nuclear plant licensed', fromObject: 'Nuclear plant licensee' },
  epa_tri_parent_of: { fromSubject: 'EPA TRI facility of parent', fromObject: 'Site that reports to the EPA' },
  cms_ma_parent_of: {
    fromSubject: 'CMS Medicare Advantage plan of',
    fromObject: 'CMS Medicare Advantage plan',
  },
  ror_successor_of: { fromSubject: 'Succeeded (ROR) by', fromObject: 'ROR successor of' },
  cms_chow_successor_of: {
    fromSubject: 'Took over from (Medicare)',
    fromObject: 'Taken over by (Medicare)',
  },
  cms_direct_owner_of: { fromSubject: 'Direct owner of (Medicare)', fromObject: 'Directly owned by (Medicare)' },
  cms_indirect_owner_of: {
    fromSubject: 'Indirect owner of (Medicare)',
    fromObject: 'Indirectly owned by (Medicare)',
  },
  sec_adv_direct_owner_of: { fromSubject: 'Direct owner of (SEC ADV)', fromObject: 'Directly owned by (SEC ADV)' },
  sec_adv_indirect_owner_of: {
    fromSubject: 'Indirect owner of (SEC ADV)',
    fromObject: 'Indirectly owned by (SEC ADV)',
  },
  majority_owned_by: { fromSubject: 'Majority owner', fromObject: 'Majority-owned subsidiary' },
  controlled_by_exempt_org: {
    fromSubject: 'Controlling nonprofit',
    fromObject: 'Controlled organization',
  },
  gleif_fund_managed_by: { fromSubject: 'Fund manager (GLEIF)', fromObject: 'Manages GLEIF fund' },
  gleif_subfund_of: { fromSubject: 'Umbrella fund (GLEIF)', fromObject: 'GLEIF sub-fund' },
  state_charter_merged_into: {
    fromSubject: 'Merged into (state charter)',
    fromObject: 'Absorbed predecessor in state charter merger',
  },
  fiscally_sponsored_by: { fromSubject: 'Fiscal sponsor', fromObject: 'Fiscally sponsored organization' },
  affiliated_exempt_org: { fromSubject: 'Affiliated nonprofit', fromObject: 'Affiliated nonprofit' },
  related_taxable_org: { fromSubject: 'Related taxable organization', fromObject: 'Related taxable organization' },
  beneficial_owner_of: { fromSubject: 'Beneficial ownership in', fromObject: 'Beneficial owner' },
  // Sanctions, enforcement, and procurement
  excluded_by_agency: { fromSubject: 'Barred from contracts by', fromObject: 'Barred from contracts' },
  ofac_related_to: { fromSubject: 'OFAC Sanctions Designation linked to', fromObject: 'OFAC Sanctions Designation linked to' },
  ofac_sdn: { fromSubject: 'OFAC Sanctions Designation', fromObject: 'OFAC Sanctions Designation' },
  sanctioned_by: { fromSubject: 'OFAC Sanctions Designation by', fromObject: 'OFAC Sanctions Designation' },
  blocked_by: { fromSubject: 'OFAC Sanctions Designation (blocked) by', fromObject: 'OFAC Sanctions Designation (blocked)' },
  designated_by: { fromSubject: 'OFAC Sanctions Designation by', fromObject: 'OFAC Sanctions Designation' },
  fec_enforcement_respondent: {
    fromSubject: 'FEC enforcement respondent',
    fromObject: 'FEC enforcement against',
  },
  protested_procurement_at: {
    fromSubject: 'Protested federal contract at',
    fromObject: 'Federal contract protested by',
  },
  enforcement_action_against: {
    fromSubject: 'Enforcement action against',
    fromObject: 'Subject of enforcement action by',
  },
  // Courts, education, and government roles
  educated_at: { fromSubject: 'Educated at', fromObject: 'Graduate' },
  panel_colleague_of: {
    fromSubject: 'Served on a court panel with',
    fromObject: 'Served on a court panel with',
  },
  litigated_in_court: { fromSubject: 'Litigated in', fromObject: 'Litigated case here' },
  law_firm_appeared_in_court: { fromSubject: 'Law firm appeared in', fromObject: 'Law firm appearance' },
  state_official_dual_employment: {
    fromSubject: 'Outside employer',
    fromObject: 'Dual-employed state official',
  },
  listed_affiliation_at_hearing: {
    fromSubject: 'Affiliation listed at hearing',
    fromObject: 'Hearing witness',
  },
  state_legislator_in: { fromSubject: 'State legislature served in', fromObject: 'State legislator' },
  state_chamber_of: { fromSubject: 'Part of', fromObject: 'Subcommittee or chamber' },
  leases_facility_from: { fromSubject: 'Facility leased from', fromObject: 'Facility leased by' },
  faca_committee_member_of: {
    fromSubject: 'Federal advisory committee served on',
    fromObject: 'Federal advisory committee member',
  },
};

/** Types whose name in the source does not read as "[first name] ... [second name]". */
const RELATION_PHRASES: Readonly<Record<string, string>> = {
  ten_percent_owner_of: 'Owns more than 10% of',
  ultimate_parent: 'Ultimately owned by',
  gleif_ultimate_parent: 'Ultimately owned by',
  gleif_direct_parent: 'Directly owned by',
  gleif_fund_managed_by: 'GLEIF fund managed by',
  gleif_subfund_of: 'GLEIF sub-fund of',
  pudl_ex21_subsidiary_of: 'Subsidiary of',
  ror_parent_of: 'Part of',
  ror_successor_of: 'Succeeded (ROR) by',
  epa_tri_parent_of: 'EPA TRI facility of parent',
  cms_ma_parent_of: 'CMS Medicare Advantage plan of',
  cms_chow_successor_of: 'Took over from (Medicare)',
  cms_direct_owner_of: 'Direct owner of',
  cms_indirect_owner_of: 'Indirect owner of',
  cms_managing_control_of: 'Manages',
  sec_adv_direct_owner_of: 'Direct owner of',
  sec_adv_indirect_owner_of: 'Indirect owner of',
  sec_ncen_adviser_of: 'SEC N-CEN advised by',
  sec_13f_manager_of: 'SEC 13F manager of',
  state_charter_merged_into: 'Merged into (state charter)',
  fara_represents_principal: 'Represents foreign client',
  ofac_related_to: 'OFAC Sanctions Designation linked to',
  ofac_sdn: 'OFAC Sanctions Designation',
  sanctioned_by: 'OFAC Sanctions Designation by',
  blocked_by: 'OFAC Sanctions Designation (blocked) by',
  designated_by: 'OFAC Sanctions Designation by',
  excluded_by_agency: 'Barred from contracts by',
  granted_to: 'Awarded grant to',
  paid_vendor: 'Paid vendor',
  election_vendor_paid_by: 'Election vendor paid by',
  pharma_payment_to_hospital: 'Open Payments transfer to',
  manufactures_covered_drug: 'Manufactures covered drug',
  lobbied_agency: 'Lobbied federal agency',
  commented_on_agency: 'Submitted public comment to',
  represented_commenter: 'Represented public commenter',
  filed_at_fcc: 'Filed with the FCC',
  represented_before_fcc: 'Represented before the FCC',
  lobbyist_connected_pac: 'Lobbyist-connected PAC registered with',
  lobbyist_conviction_recorded: 'Lobbyist conviction disclosed for',
  state_chamber_of: 'Part of',
  state_lobbies_for: 'Lobbied a state, local or Canadian government for',
  affiliated_exempt_org: 'Is affiliated with',
  state_lobbyist_at: 'State, local or Canadian lobbyist for',
  state_lobbied_bill: 'Lobbied state bill',
  canada_lobbies_for: 'Canadian lobbying for',
  canada_lobbyist_at: 'Canadian lobbyist for',
  canada_lobbied_institution: 'Lobbied Canadian institution',
  lobbied_bill_sponsored_by: 'Lobbied bill sponsored by',
  sponsored_official_travel: 'Sponsored official travel for',
  supports_candidate: 'Spent supporting candidate',
  opposes_candidate: 'Spent opposing candidate',
  electioneering_about_candidate: 'Ran election ads naming',
  fec_enforcement_respondent: 'FEC enforcement respondent',
  protested_procurement_at: 'Protested federal contract at',
  educated_at: 'Educated at',
  panel_colleague_of: 'Served on a court panel with',
  litigated_in_court: 'Litigated in',
  law_firm_appeared_in_court: 'Law firm appeared in',
  state_official_dual_employment: 'Dual employment with',
  bank_holding_subsidiary_of: 'Owned by bank holding company',
  telecom_holding_subsidiary_of: 'Owned by telecom parent',
  broadcast_licensee_of: 'Broadcast licensee of',
  nuclear_licensee_of: 'Nuclear licensee of',
  utility_interlock_director_of: 'Interlocking utility director of',
  fed_reserve_director_of: 'Federal Reserve director of',
  university_president_of: 'University president of',
  audited_by: 'Audited by',
  plan_service_provider_for: 'Benefit plan service provider for',
  union_persuader_for: 'Labor consultant for',
  faca_committee_member_of: 'Federal advisory committee member of',
  enforcement_action_against: 'Enforcement action against',
};

const spellOut = (code: string): string =>
  code
    .replace(/_/g, ' ')
    .replace(
      /\b(?:fara|sec|cms|gleif|ofac|sam|epa|oira|fcc|gao|fec|irs|pac|ror|chow|lda|tri|ferc|pcaob|faca|olms|nrc|ipeds|dol|ftc|cftc|cfpb|msha)\b/gi,
      (acronym) => acronym.toUpperCase()
    )
    .replace(/^./, (c) => c.toUpperCase());

/**
 * A relationship in words. On a page about one of the two names, pass which one it is, and the
 * label says what the other name is to it ("Board director"). Without it, the label reads between
 * the two names ("Director of").
 */
export function formatEntityRelLabel(
  relType: string,
  perspective?: RelationshipPerspective,
  targetLabel?: string
): string {
  const norm = relType.trim().toLowerCase();
  if (norm === 'lobbied_agency' && perspective !== 'object' && isLegislativeTarget(targetLabel)) {
    return 'Lobbied Congress';
  }
  if (perspective) {
    const entityDir = ENTITY_DIRECTIONAL_LABELS[norm];
    if (entityDir) return perspective === 'object' ? entityDir.fromObject : entityDir.fromSubject;
    const sharedDir = findDirectionalLabel(norm, perspective);
    if (sharedDir) return sharedDir;
  }
  const phrase = RELATION_PHRASES[norm] ?? spellOut(relType);
  return perspective === 'object' ? phrase.replace(/ of$/, '') : phrase;
}

/** "Version 71" for a release ID that holds "v71". */
export function formatReleaseName(releaseId: string): string {
  const version = /\bv(\d+)\b/.exec(releaseId)?.[1];
  return version ? `Version ${version}` : releaseId;
}

const MERGE_REASONS: Readonly<Record<string, string>> = {
  tier2_promotion: 'a stronger source confirmed it',
};

/** Why two records became one, in words. */
export function formatMergeReason(code: string): string {
  return MERGE_REASONS[code] ?? code.replace(/_/g, ' ');
}

const SOURCE_NAMES: Readonly<Record<string, string>> = {
  'sec:forms345': 'SEC insider filings',
  'sam:exclusions': 'SAM.gov exclusions list',
  'fec:committee-master': 'FEC committee registrations',
  'opm:plum-book': 'OPM list of appointees',
  'doj:fara-short-forms': 'Justice Department foreign agent registrations',
  'irs990:schedule-i-grants': 'IRS nonprofit tax returns',
  'congress-legislators:membership': 'Congress committee lists',
};

/** Who publishes the records whose code begins with these letters. */
const SOURCE_PUBLISHERS: ReadonlyArray<readonly [prefix: string, publisher: string]> = [
  ['congressional-tech', 'Congressional hearing records'],
  ['congress', 'Congress'],
  ['courtlistener', 'CourtListener'],
  ['openstates', 'Open States'],
  ['regulations', 'Regulations.gov'],
  ['cms', 'Medicare'],
  ['doj', 'Justice Department'],
  ['epa', 'EPA'],
  ['fara', 'Justice Department foreign agent registrations'],
  ['fcc', 'FCC'],
  ['fec', 'FEC'],
  ['fjc', 'Federal Judicial Center'],
  ['gao', 'GAO'],
  ['gleif', 'GLEIF'],
  ['gsa', 'GSA'],
  ['irs', 'IRS'],
  ['lda', 'Senate lobbying reports'],
  ['ofac', 'Treasury sanctions list'],
  ['opm', 'OPM'],
  ['pcaob', 'PCAOB audit reports'],
  ['pudl', 'SEC annual reports'],
  ['ror', 'ROR'],
  ['sam', 'SAM.gov'],
  ['sec', 'SEC'],
  ['senate', 'Senate lobbying reports'],
  ['state-charter', 'State business registries'],
  ['state-lobbying', 'US state or Canadian lobbying reports'],
  ['eavs-clc', 'Election office spending records'],
  ['treasury', 'Treasury Department'],
  ['usaspending', 'USAspending'],
];

/** The publisher behind a code such as "sam:exclusions", in words. */
export function formatEntitySource(code: string): string {
  // Several records can say the same: "usaspending:prime-transaction-parent; usaspending:recipient-profile"
  if (code.includes(';')) {
    return joinNames([...new Set(code.split(';').map((one) => one.trim()).filter(Boolean).map(formatEntitySource))]);
  }
  const known = SOURCE_NAMES[code];
  if (known) return known;
  const system = code.toLowerCase().split(':')[0];
  const publisher = SOURCE_PUBLISHERS.find(([prefix]) => new RegExp(`^${prefix}(?![a-z])`).test(system));
  if (publisher) return publisher[1];
  const words = code.replace(/[:_-]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** SEC adds the state of a company to its name: "BANK OF AMERICA CORP /DE/". */
const SEC_NAME_ENDING_RE = /\s*\/[A-Z]{2,4}\/?$/;
/** Witness org strings occasionally carry trailing footnote digits ("The Heritage Foundation.302"). */
const TRAILING_FOOTNOTE_RE = /(?<=[A-Za-z]{2})\.\d{1,3}$/;

/** A name as a reader would write it. The records hold many in capitals only. */
export function formatEntityName(name: string): string {
  const cleaned = name.replace(SEC_NAME_ENDING_RE, '').replace(TRAILING_FOOTNOTE_RE, '').trim();
  return normalizeDisplayName(cleaned) || name;
}

export function formatEntityKind(kind: SpicyEntityKind): string {
  if (kind === 'person') return 'Public person';
  return kind === 'government_unit' ? 'Government unit' : 'Organization';
}

export function formatEntityDateSpan(
  from: string | null,
  through: string | null,
  isCurrent: boolean,
  precision?: string | null,
  assertedBy?: string | null,
  assumedOpen = false
): string {
  const known = precision ?? undefined;
  // SEC insider reports with no stated end: the last date is that of the newest report, not of the end.
  if (through && assumedOpen) return `Last reported ${formatRecordDate(through, known)}`;
  // A year alone, stored as its first and last day: a degree of 1997 did not run from January to December.
  if (from && through && from.slice(4, 10) === '-01-01' && through.slice(0, 10) === `${from.slice(0, 4)}-12-31`) return from.slice(0, 4);
  if (from && through) return formatRecordDateRange(from, through, known);
  if (from) return `${firstDateWord(assertedBy) ?? (isCurrent ? 'Since' : 'From')} ${formatRecordDate(from, known)}`;
  if (through) return `Through ${formatRecordDate(through, known)}`;
  return isCurrent ? 'Current' : 'Past';
}

const DATE_BASIS_WORDS: Readonly<Record<string, string>> = {
  observed_span: 'Dates are of the first and last filing we have',
  stated: 'Dates are as the filing states them',
  filing_effective_date: 'Dates are when the filing took effect',
  filing_period: 'Dates are of the periods the filings cover',
};

/** How sure the dates of a connection are. A date known to the day needs no remark. */
export function formatEntityEpisodeMeta(item: {
  episodeCount?: number | null;
  datePrecision?: string | null;
  dateBasis?: string | null;
  endKind?: string | null;
  observedAt?: string | null;
}): string[] {
  const parts: string[] = [];
  if (item.episodeCount != null && item.episodeCount > 1) parts.push(`${item.episodeCount} separate periods`);
  if (item.datePrecision && item.datePrecision !== 'exact_day') {
    parts.push(`Date precision: ${item.datePrecision.replace(/_/g, ' ')}`);
  }
  if (item.dateBasis) parts.push(DATE_BASIS_WORDS[item.dateBasis] ?? `Date basis: ${item.dateBasis.replace(/_/g, ' ')}`);
  // A stated end needs no remark either.
  if (item.endKind && item.endKind !== 'exact') {
    const end = item.endKind.replace(/_/g, ' ');
    parts.push(/assumed/.test(end) ? 'No end reported, may have ended' : /^open\b/.test(end) ? 'No end reported' : `End: ${end}`);
  }
  if (item.observedAt) parts.push(`Last seen ${formatRecordDate(item.observedAt, 'exact_day')}`);
  return parts;
}

export function formatEntityLabelKind(kind: string | null): string {
  if (!kind) return 'Also known as';
  const low = kind.toLowerCase();
  if (low === 'dba') return 'Trade name';
  if (low === 'former') return 'Former name';
  if (low === 'short') return 'Short name';
  if (low === 'canonical') return 'Main name';
  return low.charAt(0).toUpperCase() + low.slice(1).replace(/_/g, ' ');
}

export function formatEntitySharePct(share: number): string {
  const pct = share * 100;
  return pct >= 99.95 ? '100%' : `${pct.toFixed(1)}%`;
}

export function entitiesRouteHref(options: {
  tab?: EntitiesTab;
  entityId?: string;
  src?: string;
  dst?: string;
}): string {
  const tab = options.tab ?? 'dossier';
  if (tab === 'six-degrees') {
    const params = new URLSearchParams();
    if (options.src?.trim()) params.set('src', options.src.trim());
    if (options.dst?.trim()) params.set('dst', options.dst.trim());
    const qs = params.toString();
    return qs ? `#/entities/six-degrees?${qs}` : '#/entities/six-degrees';
  }
  if (tab === 'power-diff') return '#/entities/power-diff';
  const id = options.entityId?.trim();
  return id ? `#/entities/${encodeURIComponent(id)}` : '#/entities';
}

/**
 * Translates SpicyEntities client/graph failures into plain, citizen-safe sentences
 * so raw exception text or HTTP status dumps never reach rendered UI components.
 */
export function formatEntitiesErrorForReader(err: unknown, subject: string): string {
  const raw = err instanceof Error ? err.message : '';
  if (/graph\((?!all\))[a-z_]+\).*exceeds browser limit|graph_nodes.*exceeds browser limit|CSR shard memory/i.test(raw)) {
    return 'This set of connections is too large to load in a browser. Try another kind of connection.';
  }
  if (/exceeds browser limit/i.test(raw)) {
    return 'All kinds of connection together are too large to load in a browser. Choose one kind and search again.';
  }
  if (/does not include CSR graph/i.test(raw)) {
    return 'This version of the data does not include what this search needs.';
  }
  if (/Invalid SpicyEntities ID/i.test(raw)) {
    return 'We do not recognize that ID. Type a name and choose a suggestion.';
  }
  if (/privacy/i.test(raw)) {
    return 'This version of the data did not pass our privacy check, so we do not show it.';
  }
  if (/SHA-256 mismatch|row count mismatch|byte length mismatch/i.test(raw)) {
    return `The download for ${subject} was damaged on the way. Please try again.`;
  }
  if (/Graph shard .* is not loaded/i.test(raw)) {
    return 'The connections are no longer in memory. Search again to reload them.';
  }
  return classifyFetchError(err, subject).userMessage;
}

/** A record's ID in the entities data, when it has one. */
export function entityIdOf(record: { entityId?: string; graphNodeId?: string; key: string }): string | undefined {
  return [record.entityId, record.graphNodeId, record.key].find((id) => id !== undefined && ENTITY_ID_RE.test(id));
}
