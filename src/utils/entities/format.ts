import type { EntitiesTab, PublicationV2Manifest } from '../../types/spicyEntities.ts';
import { classifyFetchError } from '../userSafeError.ts';

const COMPACT_COUNT_FORMAT = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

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
    parts.push(`${COMPACT_COUNT_FORMAT.format(relRows)} relationships`);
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

const OUTGOING_REL_LABELS: Readonly<Record<string, string>> = {
  granted_to: 'Awarded grant to',
  lobbied_agency: 'Lobbied federal agency',
  commented_on_agency: 'Submitted public comment to',
  panel_colleague_of: 'Served on judicial panel with',
  educated_at: 'Educated at',
  supports_candidate: 'Spent supporting candidate',
  opposes_candidate: 'Spent opposing candidate',
  electioneering_about_candidate: 'Electioneering communication about',
  pudl_ex21_subsidiary_of: 'SEC Ex. 21 subsidiary of',
  gleif_fund_managed_by: 'GLEIF fund managed by',
  gleif_subfund_of: 'GLEIF sub-fund of',
  state_charter_merged_into: 'State charter merged into',
  state_lobbies_for: 'State-level lobbying for',
  state_lobbyist_at: 'State lobbyist at',
  state_lobbied_bill: 'Lobbied state bill',
  paid_vendor: 'Paid vendor',
  election_vendor_paid_by: 'Election vendor paid by',
  cms_chow_successor_of: 'CMS CHOW successor of',
  cms_ma_parent_of: 'CMS Medicare Advantage plan of',
  epa_tri_parent_of: 'EPA TRI facility of parent',
  sec_ncen_adviser_of: 'SEC N-CEN advised by',
  sec_13f_manager_of: 'SEC 13F manager of',
  lobbyist_conviction_recorded: 'Lobbyist conviction recorded',
  represented_commenter: 'Represented rulemaking commenter',
  state_official_dual_employment: 'State official dual employment',
  lobbied_bill_sponsored_by: 'Lobbied bill sponsored by',
  sponsored_official_travel: 'Sponsored official travel',
  fec_enforcement_respondent: 'FEC enforcement respondent',
  protested_procurement_at: 'Protested procurement at',
  pharma_payment_to_hospital: 'Open Payments transfer to',
  manufactures_covered_drug: 'Manufactures covered drug',
  filed_at_fcc: 'Filed with FCC',
  represented_before_fcc: 'Represented before FCC',
  litigated_in_court: 'Litigated in court',
  law_firm_appeared_in_court: 'Law firm appeared in court',
  lobbyist_connected_pac: 'Lobbyist-connected PAC registered with',
  ror_parent_of: 'ROR child of',
  ror_successor_of: 'Succeeded (ROR) by',
  gleif_direct_parent: 'GLEIF direct parent',
  gleif_ultimate_parent: 'GLEIF ultimate parent',
  ultimate_parent: 'Ultimate parent',
  subsidiary_of: 'Subsidiary of',
  owned_by: 'Owned by',
  majority_owned_by: 'Majority owned by',
  controlled_by_exempt_org: 'Controlled by exempt org',
  parent_of: 'Parent of',
  cms_direct_owner_of: 'CMS direct owner of',
  cms_indirect_owner_of: 'CMS indirect owner of',
  sec_adv_direct_owner_of: 'SEC ADV direct owner of',
  sec_adv_indirect_owner_of: 'SEC ADV indirect owner of',
  fara_agent_at: 'FARA agent at',
  fara_represents_principal: 'FARA agent representing',
  ofac_related_to: 'OFAC-linked to',
  excluded_by_agency: 'Excluded by agency',
  leadership_pac_sponsor: 'Sponsors leadership PAC',
  principal_campaign_committee: 'Principal campaign committee',
  authorized_committee: 'Authorized committee',
  joint_fundraising_participant: 'Joint fundraising participant',
  linked_candidate_committee: 'Linked candidate committee',
  connected_organization: 'Connected organization',
};

const INCOMING_REL_LABELS: Readonly<Record<string, string>> = {
  granted_to: 'Received grant from',
  paid_vendor: 'Paid as vendor by',
  election_vendor_paid_by: 'Paid election vendor',
  pharma_payment_to_hospital: 'Received Open Payments transfer from',
  manufactures_covered_drug: 'Covered drug manufacturer',
  lobbied_agency: 'Lobbied by',
  lobbies_for: 'Lobbied for by',
  lobbied_for: 'Lobbied for by',
  lobbyist_at: 'Employs lobbyist',
  state_lobbies_for: 'State-level lobbying by',
  state_lobbyist_at: 'Employs state lobbyist',
  state_lobbied_bill: 'State bill lobbied by',
  lobbied_bill_sponsored_by: 'Sponsored bill lobbied by',
  commented_on_agency: 'Received public comment from',
  represented_commenter: 'Rulemaking comment represented by',
  filed_at_fcc: 'FCC filing submitted by',
  represented_before_fcc: 'Represented before FCC by',
  lobbyist_connected_pac: 'Lobbyist-connected PAC',
  lobbyist_conviction_recorded: 'Lobbyist conviction disclosed for',
  sponsored_official_travel: 'Official travel sponsored by',
  fara_agent_at: 'FARA agent',
  fara_represents_principal: 'Represented under FARA by',
  supports_candidate: 'Supported by independent spending from',
  opposes_candidate: 'Opposed by independent spending from',
  electioneering_about_candidate: 'Named in electioneering communication by',
  director_of: 'Director',
  officer_of: 'Officer',
  nonprofit_officer_or_director_of: 'Nonprofit officer or director',
  political_org_director_of: 'Political organization director',
  state_corporate_manager_of: 'State corporate manager',
  cms_managing_control_of: 'Under CMS managing control of',
  sec_ncen_adviser_of: 'SEC N-CEN adviser to',
  sec_13f_manager_of: 'SEC 13F managed by',
  fiduciary_of: 'Fiduciary',
  employed_by: 'Employer of',
  executive_of: 'Executive',
  board_member_of: 'Board member',
  trustee_of: 'Trustee',
  chair_of: 'Chair',
  member_of: 'Member',
  principal_campaign_committee: 'Principal campaign committee for',
  authorized_committee: 'Authorized committee for',
  joint_fundraising_participant: 'Joint fundraising participant',
  leadership_pac_sponsor: 'Leadership PAC sponsored by',
  linked_candidate_committee: 'Linked to candidate',
  connected_organization: 'Connected PAC',
  affiliated_committee: 'Affiliated committee',
  gleif_direct_parent: 'GLEIF direct subsidiary',
  gleif_ultimate_parent: 'GLEIF ultimate subsidiary',
  ultimate_parent: 'Subsidiary (ultimate parent)',
  subsidiary_of: 'Parent of subsidiary',
  owned_by: 'Owner of',
  majority_owned_by: 'Majority owner of',
  controlled_by_exempt_org: 'Controls exempt org',
  parent_of: 'Subsidiary of',
  cms_direct_owner_of: 'CMS directly owned by',
  cms_indirect_owner_of: 'CMS indirectly owned by',
  sec_adv_direct_owner_of: 'SEC ADV directly owned by',
  sec_adv_indirect_owner_of: 'SEC ADV indirectly owned by',
  gleif_fund_managed_by: 'Manages GLEIF fund',
  gleif_subfund_of: 'GLEIF umbrella fund for',
  pudl_ex21_subsidiary_of: 'SEC Ex. 21 subsidiary',
  state_charter_merged_into: 'Absorbed predecessor in state charter merger',
  cms_chow_successor_of: 'Succeeded in CMS CHOW by',
  cms_ma_parent_of: 'CMS Medicare Advantage plan',
  epa_tri_parent_of: 'EPA TRI facility',
  ror_parent_of: 'ROR child organization',
  ror_successor_of: 'ROR successor of',
  ten_percent_owner_of: '10%+ owner',
  beneficial_owner_of: 'Beneficial owner',
  affiliated_exempt_org: 'Affiliated exempt org',
  related_taxable_org: 'Related taxable org',
  fiscally_sponsored_by: 'Fiscal sponsor of',
  educated_at: 'Alumnus',
  panel_colleague_of: 'Served on judicial panel with',
  litigated_in_court: 'Case litigated by',
  law_firm_appeared_in_court: 'Law firm appearance by',
  state_official_dual_employment: 'Dual-employed state official',
  former_official_of: 'Former official',
  appointed_to: 'Appointee',
  appointed_by: 'Appointed',
  judge_of: 'Judge',
  committee_member: 'Committee member',
  testified_representing: 'Represented at hearing by',
  listed_affiliation_at_hearing: 'Affiliated hearing witness',
  state_legislator_in: 'State legislator',
  state_chamber_of: 'Includes state body',
  leases_facility_from: 'Facility leased by',
  excluded_by_agency: 'Excluded entity',
  ofac_related_to: 'OFAC-linked to',
  fec_enforcement_respondent: 'FEC enforcement against',
  protested_procurement_at: 'Procurement protested by',
};

function formatFallbackRelLabel(relType: string): string {
  return relType
    .replace(/_/g, ' ')
    .replace(/\bfara\b/gi, 'FARA')
    .replace(/\bsec\b/gi, 'SEC')
    .replace(/\bcms\b/gi, 'CMS')
    .replace(/\bgleif\b/gi, 'GLEIF')
    .replace(/\bofac\b/gi, 'OFAC')
    .replace(/\bsam\b/gi, 'SAM')
    .replace(/\bepa\b/gi, 'EPA')
    .replace(/\bfcc\b/gi, 'FCC')
    .replace(/\bgao\b/gi, 'GAO')
    .replace(/\bfec\b/gi, 'FEC')
    .replace(/\birs\b/gi, 'IRS')
    .replace(/\bpac\b/gi, 'PAC')
    .replace(/\bror\b/gi, 'ROR')
    .replace(/\bchow\b/gi, 'CHOW')
    .replace(/\blda\b/gi, 'LDA')
    .replace(/\btri\b/gi, 'TRI')
    .replace(/^./, (c) => c.toUpperCase());
}

export function formatEntityRelLabel(
  relType: string,
  direction: 'outgoing' | 'incoming' = 'outgoing'
): string {
  const norm = relType.trim().toLowerCase();
  if (direction === 'incoming') {
    const inverse = INCOMING_REL_LABELS[norm];
    if (inverse) return inverse;
    const base = OUTGOING_REL_LABELS[norm] ?? formatFallbackRelLabel(relType);
    return `${base} (incoming)`;
  }
  return OUTGOING_REL_LABELS[norm] ?? formatFallbackRelLabel(relType);
}

export function formatEntityDateSpan(
  from: string | null,
  through: string | null,
  isCurrent: boolean
): string {
  if (from && through) return `${from} – ${through}`;
  if (from) return isCurrent ? `${from} – present` : `From ${from}`;
  if (through) return `Through ${through}`;
  return isCurrent ? 'Current' : 'Historical';
}

export function formatEntityEpisodeMeta(item: {
  episodeCount?: number | null;
  datePrecision?: string | null;
  dateBasis?: string | null;
  endKind?: string | null;
  observedAt?: string | null;
}): string[] {
  const parts: string[] = [];
  if (item.episodeCount != null && item.episodeCount > 0) {
    parts.push(`${item.episodeCount} ${item.episodeCount === 1 ? 'episode' : 'episodes'}`);
  }
  if (item.datePrecision) parts.push(`precision: ${item.datePrecision}`);
  if (item.dateBasis) parts.push(`basis: ${item.dateBasis.replace(/_/g, ' ')}`);
  if (item.endKind) parts.push(`end: ${item.endKind.replace(/_/g, ' ')}`);
  if (item.observedAt) parts.push(`observed ${item.observedAt}`);
  return parts;
}

export function formatEntityLabelKind(kind: string | null): string {
  if (!kind) return 'Alias';
  const low = kind.toLowerCase();
  if (low === 'dba') return 'DBA';
  if (low === 'former') return 'Former';
  if (low === 'short') return 'Short';
  if (low === 'canonical') return 'Canonical';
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
  if (/graph_nodes.*exceeds browser limit/i.test(raw)) {
    return 'This release’s shared network index is larger than the 20 MB in-browser limit, so live connection search requires a server proxy.';
  }
  if (/exceeds browser limit/i.test(raw)) {
    return 'This full-network shard is larger than the 20 MB browser limit. Select a single relationship family to run the search locally in your browser.';
  }
  if (/does not include CSR graph/i.test(raw)) {
    return 'This release does not include browser connection shards for path searches.';
  }
  if (/Invalid SpicyEntities ID/i.test(raw)) {
    return 'That entity ID format is not recognized. Paste a canonical organization, person, or government-unit ID, or choose a suggestion.';
  }
  if (/privacy/i.test(raw)) {
    return 'This release could not pass the public privacy verification check and was refused.';
  }
  if (/SHA-256 mismatch|row count mismatch|byte length mismatch/i.test(raw)) {
    return `The downloaded file for ${subject} failed integrity verification. Please try again.`;
  }
  if (/Graph shard .* is not loaded/i.test(raw)) {
    return 'The browser connection shard expired from memory. Run the request again to reload it.';
  }
  return classifyFetchError(err, subject).userMessage;
}
