/**
 * The groups that connections are listed and filtered in: jobs apart from board seats, appointments,
 * outside services and so on. This is the one place to add a type of connection or a new group.
 *
 * Each group lies inside one relationship family of the entities release, because the release has one
 * search file for each family. A type that is in no group is listed under "Other connections".
 */
import type {
  RelationshipFamily,
  RelationshipGroupMeta,
  RelationshipList,
} from '../types/spicyEntities.ts';

/** In the order that a page lists them. */
export const RELATIONSHIP_GROUPS: readonly RelationshipGroupMeta[] = [
  {
    id: 'ownership',
    family: 'ownership_control',
    title: 'Other ownership ties',
    label: 'Ownership',
    description: 'Parent companies, subsidiaries, large shareholders, funds, affiliates, mergers and licensees.',
    source: 'SEC, Medicare, IRS, state charter and fund records',
    types: [
      'ultimate_parent',
      'gleif_direct_parent',
      'gleif_ultimate_parent',
      'gleif_fund_managed_by',
      'gleif_subfund_of',
      'pudl_ex21_subsidiary_of',
      'ror_parent_of',
      'ror_successor_of',
      'subsidiary_of',
      'owned_by',
      'majority_owned_by',
      'parent_of',
      'ten_percent_owner_of',
      'beneficial_owner_of',
      'cms_direct_owner_of',
      'cms_indirect_owner_of',
      'cms_chow_successor_of',
      'cms_ma_parent_of',
      'sec_adv_direct_owner_of',
      'sec_adv_indirect_owner_of',
      'state_charter_merged_into',
      'bank_holding_subsidiary_of',
      'telecom_holding_subsidiary_of',
      'broadcast_licensee_of',
      'nuclear_licensee_of',
    ],
  },
  {
    id: 'schedule_r_related',
    family: 'ownership_control',
    title: 'Related tax-exempt organizations (IRS Form 990 Schedule R)',
    label: 'Schedule R related',
    description:
      'Common-control, shareholder, affiliated, or fiscal-sponsor relationships reported on IRS Form 990 Schedule R. These are NOT corporate subsidiaries.',
    source: 'IRS Form 990 Schedule R',
    types: [
      'controlled_by_exempt_org',
      'affiliated_exempt_org',
      'fiscally_sponsored_by',
      'related_taxable_org',
    ],
  },
  {
    id: 'epa_facilities',
    family: 'ownership_control',
    title: 'EPA-regulated facilities (Toxics Release Inventory)',
    label: 'EPA facilities',
    description:
      'Industrial, government, or institutional sites that report environmental releases to the EPA under this parent organization. Not corporate subsidiaries or equity ownership ties.',
    source: 'EPA Toxics Release Inventory (TRI)',
    types: ['epa_tri_parent_of'],
  },
  {
    id: 'staff',
    family: 'boards_leadership',
    title: 'Officers and staff',
    label: 'Officers and staff',
    description: 'People who work for an organization: executives, other company officers and employees.',
    source: 'SEC insider filings, hearing disclosures and college records',
    types: [
      'officer_of',
      'executive_of',
      'employed_by',
      'university_president_of',
      'insider_other_role_of',
      'former_insider_role_of',
    ],
  },
  {
    id: 'boards',
    family: 'boards_leadership',
    title: 'Board seats',
    label: 'Board seats',
    description: 'Directors and trustees, who oversee an organization. Nonprofit tax returns list officers with them.',
    source: 'SEC insider filings, nonprofit tax returns, and utility and Federal Reserve records',
    types: [
      'director_of',
      'nonprofit_officer_or_director_of',
      'political_org_director_of',
      'utility_interlock_director_of',
      'fed_reserve_director_of',
      'board_member_of',
      'trustee_of',
      'chair_of',
      'member_of',
      'fiduciary_of',
    ],
  },
  {
    id: 'appointments',
    family: 'revolving_door_hearings',
    title: 'Appointments and judgeships',
    label: 'Appointments',
    description: 'Presidential and other political appointees, and federal judges.',
    source: 'Senate nominations, the OPM list of appointees, and records of federal judges',
    types: ['appointed_to', 'appointed_by', 'judge_of'],
  },
  {
    id: 'advisory_committees',
    family: 'revolving_door_hearings',
    title: 'Federal advisory committees (FACA)',
    label: 'Advisory committees',
    description: 'Members of federal advisory committees tracked by GSA. Distinct from Senate-confirmed appointees and political appointments.',
    source: 'GSA Federal Advisory Committee Act (FACA) database',
    types: ['faca_committee_member_of'],
  },
  {
    id: 'elected',
    family: 'revolving_door_hearings',
    title: 'Legislatures and their committees',
    label: 'Legislatures',
    description: 'Seats that lawmakers hold in state legislatures and on committees of Congress and the states.',
    source: 'committee lists of Congress and state legislatures',
    types: ['committee_member', 'state_legislator_in', 'state_chamber_of'],
  },
  {
    id: 'government_jobs',
    family: 'revolving_door_hearings',
    title: 'Government jobs',
    label: 'Government jobs',
    description: 'Past government jobs that lobbyists reported, and officials who also work elsewhere.',
    source: 'federal and state lobbying reports',
    types: ['former_official_of', 'employed_by_government_unit', 'state_official_dual_employment'],
  },
  {
    id: 'services',
    family: 'boards_leadership',
    title: 'Management and outside services',
    label: 'Management and services',
    description:
      'Organizations that manage, advise, audit or serve another one. Medicare lists some lenders and partners with them.',
    source: 'Medicare, state corporate, SEC fund, audit and benefit plan records',
    types: [
      'cms_managing_control_of',
      'state_corporate_manager_of',
      'sec_13f_manager_of',
      'sec_ncen_adviser_of',
      'audited_by',
      'plan_service_provider_for',
    ],
  },
  {
    id: 'campaigns',
    family: 'boards_leadership',
    title: 'Campaign committees and election spending',
    label: 'Campaigns',
    description: 'Campaign committees, the groups behind them, and outside spending for or against candidates.',
    source: 'FEC committee registrations and spending reports',
    types: [
      'principal_campaign_committee',
      'authorized_committee',
      'joint_fundraising_participant',
      'leadership_pac_sponsor',
      'linked_candidate_committee',
      'connected_organization',
      'affiliated_committee',
      'supports_candidate',
      'opposes_candidate',
      'electioneering_about_candidate',
    ],
  },
  {
    id: 'lobbying_domestic',
    family: 'lobbying_fara',
    title: 'Lobbying disclosures',
    label: 'Lobbying',
    description: 'Domestic federal, state and Canadian lobbyists, their firms and clients, and labor consultants.',
    source: 'federal, state and Canadian lobbying reports and labor consultant reports',
    types: [
      'lobbies_for',
      'lobbyist_at',
      'lobbied_for',
      'affiliated_organization',
      'lobbied_agency',
      'lobbyist_conviction_recorded',
      'lobbyist_connected_pac',
      'state_lobbies_for',
      'state_lobbyist_at',
      'state_lobbied_bill',
      'canada_lobbies_for',
      'canada_lobbyist_at',
      'canada_lobbied_institution',
      'lobbied_bill_sponsored_by',
      'sponsored_official_travel',
      'union_persuader_for',
    ],
  },
  {
    id: 'fara',
    family: 'lobbying_fara',
    title: 'Foreign agent registrations (FARA)',
    label: 'Foreign agents (FARA)',
    description: 'Agents acting on behalf of foreign governments, political parties, or foreign principals under FARA, plus foreign entity lobbying interests.',
    source: 'Justice Department FARA registrations and Senate LDA foreign-entity disclosures',
    types: [
      'foreign_entity_interest',
      'fara_represents_principal',
      'fara_agent_at',
      'fara_agent_for',
      'fara_foreign_principal',
      'fara_registered_for',
      'represents_foreign_principal',
    ],
  },
  {
    id: 'agency_contacts',
    family: 'lobbying_fara',
    title: 'Comments, filings and meetings with agencies',
    label: 'Agency comments and filings',
    description: 'Public comments on rules, FCC filings, and meetings about rules under White House review.',
    source: 'Regulations.gov comments, FCC filings and White House meeting records',
    types: [
      'commented_on_agency',
      'represented_commenter',
      'filed_at_fcc',
      'represented_before_fcc',
      'oira_meeting_with',
    ],
  },
  {
    id: 'grants',
    family: 'grants_payments',
    title: 'Grants, vendors and funding',
    label: 'Grants and payments',
    description:
      'Nonprofit grants, campaign and election vendor payments, Medicare Open Payments to hospitals, and covered drug manufacturers.',
    source: 'nonprofit tax returns, campaign and election vendor reports, and Medicare Open Payments',
    types: [
      'granted_to',
      'paid_vendor',
      'pharma_payment_to_hospital',
      'manufactures_covered_drug',
      'election_vendor_paid_by',
    ],
  },
  {
    id: 'ofac_sanctions',
    family: 'sanctions_exclusions',
    title: 'OFAC Sanctions Designations',
    label: 'OFAC Sanctions',
    description:
      'Treasury OFAC blocking designations (SDN and Non-SDN lists). Distinct from civil penalty enforcement actions. Research only — not for live screening; individuals excluded.',
    source: 'U.S. Treasury OFAC sanctions list',
    types: [
      'ofac_related_to',
      'sanctioned_by',
      'ofac_sdn',
      'blocked_by',
      'designated_by',
    ],
  },
  {
    id: 'enforcement',
    family: 'sanctions_exclusions',
    title: 'Contract bans, enforcement and protests',
    label: 'Enforcement and exclusions',
    description:
      'Parties barred from federal contracts (SAM.gov), subject to agency or FEC enforcement actions, or involved in GAO contract protests.',
    source: 'SAM.gov, federal agencies, FEC enforcement cases and GAO contract protests',
    types: [
      'excluded_by_agency',
      'excluded_by',
      'debarred_by',
      'sam_exclusion',
      'fec_enforcement_respondent',
      'protested_procurement_at',
      'enforcement_action_against',
    ],
  },
  {
    id: 'hearings',
    family: 'revolving_door_hearings',
    title: 'Hearing testimony',
    label: 'Hearing testimony',
    description: 'Witnesses at hearings of Congress, and the organizations that they spoke for or listed.',
    source: 'witness lists and disclosures of congressional hearings',
    types: [
      'testified_representing',
      'listed_affiliation_at_hearing',
      'testified_before',
      'witness_at',
      'represented_at_hearing',
    ],
  },
  {
    id: 'courts',
    family: 'revolving_door_hearings',
    title: 'Court cases and panels',
    label: 'Court cases',
    description: 'Parties and law firms in court cases, and judges who decided cases together.',
    source: 'court records from CourtListener',
    types: ['panel_colleague_of', 'litigated_in_court', 'law_firm_appeared_in_court'],
  },
  {
    id: 'education',
    family: 'revolving_door_hearings',
    title: 'Education',
    label: 'Education',
    description: 'Schools that judges attended.',
    source: 'biographies of judges from CourtListener',
    types: ['educated_at'],
  },
  {
    id: 'leases',
    family: 'revolving_door_hearings',
    title: 'Building leases',
    label: 'Building leases',
    description: 'Owners of buildings that federal agencies lease.',
    source: 'federal building lease records',
    types: ['leases_facility_from'],
  },
];

/** Every list, in page order, with the one for types that nobody has put in a group. */
export const RELATIONSHIP_LISTS: readonly RelationshipList[] = [...RELATIONSHIP_GROUPS.map(({ id }) => id), 'other'];

const GROUP_OF_TYPE: ReadonlyMap<string, RelationshipGroupMeta> = new Map(
  RELATIONSHIP_GROUPS.flatMap((group) => group.types.map((type) => [type, group] as const))
);

/** The group of a type of connection, or undefined for a type that nobody has put in one. */
export const relationshipGroupOf = (relType: string): RelationshipGroupMeta | undefined =>
  GROUP_OF_TYPE.get(relType.trim().toLowerCase());

/** The types of a relationship family: those of its groups. */
export const typesOfFamily = (family: RelationshipFamily): ReadonlySet<string> =>
  new Set(RELATIONSHIP_GROUPS.filter((group) => group.family === family).flatMap(({ types }) => types));

/**
 * Kinds that a record page lists whole, and that the connection finder and the dashboards use. A page
 * lists every other kind from the entity files (see archetype/MoreConnectionsSection.tsx). To add one
 * here, check first how many rows it has, how much memory `npm run data` then takes, and how large the
 * site gets.
 */
export const DIRECTORY_LINK_TYPES: ReadonlySet<string> = new Set([
  'appointed_by',
  'appointed_to',
  'authorized_committee',
  'committee_member',
  'connected_organization',
  'former_official_of',
  'joint_fundraising_participant',
  'judge_of',
  'leadership_pac_sponsor',
  'linked_candidate_committee',
  'principal_campaign_committee',
  'ten_percent_owner_of',
  'testified_representing',
  'ultimate_parent',
]);

/** Loaded for the dashboard on board seats only. With their 76,000 links, the record files would not fit on the site. */
export const BOARD_LINK_TYPES: ReadonlySet<string> = new Set(['director_of', 'officer_of']);

/**
 * A page's main list describes every committee seat as one from the rosters of the House and Senate,
 * so it leaves out the seats of state legislators. They are listed with the kinds from the entity files.
 */
export const isStateCommitteeSeat = (type: string, assertedBy: unknown): boolean =>
  type === 'committee_member' && JSON.stringify(assertedBy ?? '').includes('openstates:committees');
