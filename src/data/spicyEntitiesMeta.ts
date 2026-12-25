import type {
  ConduitHubClass,
  ControlStatus,
  EvidenceGrade,
  RelationshipFamily,
  RelationshipFamilyMeta,
} from '../types/spicyEntities.ts';

export const ENTITY_ID_RE = /^(?:org|person|gov_unit|ref_org|ref_person):[A-Za-z0-9._-]{1,64}$/;

export const FLAG_IS_CURRENT = 1; // bit 0
export const FLAG_ASSUMED_OPEN = 2; // bit 1
export const FLAG_SOURCE_CONFLICT = 4; // bit 2
export const FLAG_CYCLE_QUARANTINED = 8; // bit 3
export const FLAG_CONFLICT = 16; // bit 4 (bit 2 | bit 3)
export const FLAG_IS_LINK = 32; // bit 5 (bit 0 & !bit 4)
export const FLAG_IS_STRICT_LINK = 64; // bit 6 (bit 5 & !bit 1)
export const FLAG_RESERVED_BIT7 = 128; // bit 7 — forbidden/invalid

export const CONFLICT_MASK =
  FLAG_SOURCE_CONFLICT | FLAG_CYCLE_QUARANTINED | FLAG_CONFLICT;

export const HARD_NEVER_TRAVERSE_MASK =
  FLAG_SOURCE_CONFLICT | FLAG_CYCLE_QUARANTINED | FLAG_CONFLICT | FLAG_RESERVED_BIT7;

export const FORBIDDEN_INTERNAL_TABLES: ReadonlySet<string> = new Set([
  'identity_review_events',
  'identity-review-events',
  'ct_witness_appearances',
  'ct-witness-appearances',
  'review_queue',
  'review-queue',
  'bundle_identifier_claims',
  'bundle-identifier-claims',
  'relationship_mentions',
  'relationship-mentions',
  'entity_overrides',
  'entity-overrides',
  'entity_matches',
  'entity-matches',
  'ct_meetings',
  'ct-meetings',
  'witness_public_mint_admissions',
  'witness-public-mint-admissions',
  'entity_relationships',
  'entity-relationships',
  'identifier_attributes',
  'identifier-attributes',
  'acquisitions',
  'originals',
  'normalized_entity_names',
  'normalized-entity-names',
]);

export const FORBIDDEN_TABLE_PREFIXES: readonly string[] = ['quarantine'];

export const VALID_CONTROL_STATUSES: ReadonlySet<ControlStatus> = new Set([
  'sole_majority',
  'blocking_minority_25',
  'cycle_solved_majority',
  'dispersed_or_cycle_unresolved',
]);

export const CONTROL_STATUS_LABELS: Readonly<
  Record<ControlStatus, { label: string; detail: string }>
> = {
  sole_majority: {
    label: 'Sole majority (≥ 50%)',
    detail: 'One owner holds at least half, counting shares held through other companies.',
  },
  cycle_solved_majority: {
    label: 'Sole majority (≥ 50%), through a loop',
    detail: 'One owner holds at least half. Some companies in the chain own each other, so the share took extra steps to work out.',
  },
  blocking_minority_25: {
    label: 'Blocking minority (≥ 25%)',
    detail: 'Nobody holds half. The largest outside owner holds at least 25%, counting shares held through other companies.',
  },
  dispersed_or_cycle_unresolved: {
    label: 'No one in control, or unclear',
    detail: 'We found no outside owner with 25% or more.',
  },
};

export const EVIDENCE_GRADE_ORDER: Readonly<Record<EvidenceGrade, number>> = {
  E1: 1,
  E2: 2,
  E3: 3,
  E4: 4,
  E5: 5,
};

export const EVIDENCE_GRADE_META: Readonly<
  Record<EvidenceGrade, { shortLabel: string; standing: string; recoverability: string; description: string }>
> = {
  E1: {
    shortLabel: 'Strongest match',
    standing: 'Both endpoints',
    recoverability: 'Publisher authoritative',
    description: 'Publisher owns both identifier vocabularies and directly states the crosswalk.',
  },
  E2: {
    shortLabel: 'Match from one publisher',
    standing: 'One endpoint',
    recoverability: 'Publisher unilateral',
    description: 'One publisher asserts an external identifier from its official filing.',
  },
  E3: {
    shortLabel: 'Match from a third party',
    standing: 'Third-party registry',
    recoverability: 'Third-party pinned',
    description: 'Corroborated by a pinned third-party institutional crosswalk.',
  },
  E4: {
    shortLabel: 'Match made by review',
    standing: 'Operator adjudication',
    recoverability: 'Operator record',
    description: 'Adjudicated match backed by cited public source records and review rationale.',
  },
  E5: {
    shortLabel: 'Inferred match',
    standing: 'Derived closure',
    recoverability: 'Derived graph only',
    description: 'Derived via deterministic graph closure or heuristic inference.',
  },
};

export const HUB_CLASSES = [
  'none',
  'daf_conduit',
  'gov_chamber',
  'registered_agent',
  'fund_custodian',
] as const;

export const CONDUIT_HUB_CLASSES: readonly ConduitHubClass[] = [
  'daf_conduit',
  'gov_chamber',
  'registered_agent',
  'fund_custodian',
] as const;

export const CONDUIT_HUB_CLASS_CODES: Readonly<Record<ConduitHubClass, number>> = {
  daf_conduit: 1,
  gov_chamber: 2,
  registered_agent: 3,
  fund_custodian: 4,
};

export const CONDUIT_HUB_CLASS_FROM_CODE: readonly (ConduitHubClass | null)[] = [
  null,
  'daf_conduit',
  'gov_chamber',
  'registered_agent',
  'fund_custodian',
];

export const CONDUIT_HUB_CLASS_LABELS: Readonly<Record<ConduitHubClass, string>> = {
  daf_conduit: 'Donor-advised fund conduit',
  gov_chamber: 'Government body',
  registered_agent: 'Registered agent',
  fund_custodian: 'Fund custodian',
};

export const RELATIONSHIP_FAMILIES: readonly RelationshipFamilyMeta[] = [
  {
    id: 'lobbying_fara',
    label: 'Lobbying and foreign agents',
    shortLabel: 'Lobbying',
    description:
      'Federal and state lobbying, labor consultants, public comments to agencies, FCC filings, and agents of foreign governments and companies.',
  },
  {
    id: 'boards_leadership',
    label: 'Boards and officers',
    shortLabel: 'Boards',
    description:
      'Officers, directors, utility and Federal Reserve boards, university presidents, auditors, plan service providers, fund managers, political committees, and outside spending.',
  },
  {
    id: 'ownership_control',
    label: 'Ownership',
    shortLabel: 'Ownership',
    description:
      'Parent companies, subsidiaries, bank and telecom holding subsidiaries, broadcast and nuclear licensees, investment funds, mergers, and health care and adviser owners.',
  },
  {
    id: 'grants_payments',
    label: 'Grants and payments',
    shortLabel: 'Grants',
    description:
      'Nonprofit grants, campaign and election vendor payments, Medicare Open Payments to hospitals, and covered drug manufacturers.',
  },
  {
    id: 'sanctions_exclusions',
    label: 'Sanctions and enforcement',
    shortLabel: 'Sanctions',
    description:
      'Parties on the Treasury sanctions list, barred from federal contracts, subject to agency enforcement actions, named in FEC enforcement, or involved in GAO contract protests.',
  },
  {
    id: 'revolving_door_hearings',
    label: 'Government jobs and hearings',
    shortLabel: 'Government jobs',
    description:
      'Former officials, appointees, federal advisory committee members, judges, court panels, litigation, education, and hearing witnesses.',
  },
] as const;

export const RELATIONSHIP_FAMILY_IDS: ReadonlySet<RelationshipFamily> = new Set(
  RELATIONSHIP_FAMILIES.map((f) => f.id)
);

export const RELATIONSHIP_FAMILY_PREDICATES: Readonly<Record<RelationshipFamily, ReadonlySet<string>>> = {
  lobbying_fara: new Set([
    'lobbies_for',
    'lobbyist_at',
    'lobbied_for',
    'affiliated_organization',
    'foreign_entity_interest',
    'fara_represents_principal',
    'fara_agent_at',
    'fara_agent_for',
    'fara_foreign_principal',
    'fara_registered_for',
    'represents_foreign_principal',
    'oira_meeting_with',
    'lobbied_agency',
    'lobbyist_conviction_recorded',
    'commented_on_agency',
    'represented_commenter',
    'filed_at_fcc',
    'represented_before_fcc',
    'lobbyist_connected_pac',
    'state_lobbies_for',
    'state_lobbyist_at',
    'state_lobbied_bill',
    'lobbied_bill_sponsored_by',
    'sponsored_official_travel',
    'union_persuader_for',
  ]),
  boards_leadership: new Set([
    'director_of',
    'officer_of',
    'insider_other_role_of',
    'former_insider_role_of',
    'nonprofit_officer_or_director_of',
    'political_org_director_of',
    'fiduciary_of',
    'employed_by',
    'executive_of',
    'board_member_of',
    'trustee_of',
    'chair_of',
    'member_of',
    'state_corporate_manager_of',
    'cms_managing_control_of',
    'sec_13f_manager_of',
    'sec_ncen_adviser_of',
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
    'utility_interlock_director_of',
    'fed_reserve_director_of',
    'university_president_of',
    'audited_by',
    'plan_service_provider_for',
  ]),
  ownership_control: new Set([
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
    'controlled_by_exempt_org',
    'affiliated_exempt_org',
    'fiscally_sponsored_by',
    'related_taxable_org',
    'cms_direct_owner_of',
    'cms_indirect_owner_of',
    'cms_chow_successor_of',
    'cms_ma_parent_of',
    'sec_adv_direct_owner_of',
    'sec_adv_indirect_owner_of',
    'epa_tri_parent_of',
    'state_charter_merged_into',
    'bank_holding_subsidiary_of',
    'telecom_holding_subsidiary_of',
    'broadcast_licensee_of',
    'nuclear_licensee_of',
  ]),
  grants_payments: new Set([
    'granted_to',
    'paid_vendor',
    'pharma_payment_to_hospital',
    'manufactures_covered_drug',
    'election_vendor_paid_by',
  ]),
  sanctions_exclusions: new Set([
    'ofac_related_to',
    'excluded_by_agency',
    'sanctioned_by',
    'excluded_by',
    'debarred_by',
    'ofac_sdn',
    'sam_exclusion',
    'blocked_by',
    'designated_by',
    'fec_enforcement_respondent',
    'protested_procurement_at',
    'enforcement_action_against',
  ]),
  revolving_door_hearings: new Set([
    'former_official_of',
    'appointed_to',
    'appointed_by',
    'judge_of',
    'committee_member',
    'testified_representing',
    'listed_affiliation_at_hearing',
    'state_legislator_in',
    'state_chamber_of',
    'leases_facility_from',
    'testified_before',
    'witness_at',
    'represented_at_hearing',
    'employed_by_government_unit',
    'educated_at',
    'panel_colleague_of',
    'litigated_in_court',
    'law_firm_appeared_in_court',
    'state_official_dual_employment',
    'faca_committee_member_of',
  ]),
};

export const GRANTS_AND_PAYMENTS_PREDICATES: ReadonlySet<string> =
  RELATIONSHIP_FAMILY_PREDICATES.grants_payments;

export const EGO_FAMILY_LABELS: Readonly<Record<RelationshipFamily | 'other', string>> = {
  lobbying_fara: 'Lobbying and foreign agents',
  boards_leadership: 'Boards and officers',
  ownership_control: 'Ownership',
  grants_payments: 'Grants and payments',
  sanctions_exclusions: 'Sanctions and enforcement',
  revolving_door_hearings: 'Government jobs and hearings',
  other: 'Other connections',
};

export const EGO_FAMILY_ORDER: readonly (RelationshipFamily | 'other')[] = [
  'ownership_control',
  'boards_leadership',
  'lobbying_fara',
  'grants_payments',
  'sanctions_exclusions',
  'revolving_door_hearings',
  'other',
];

const DOTGOV_HOST_RE =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.gov$/i;

/**
 * Display metadata and official lookup URLs for all canonical SpicyEntities
 * identifier schemes plus crosswalk column aliases.
 */
export const CROSSWALK_SYSTEM_META: Readonly<
  Record<string, { label: string; url?: (val: string) => string | undefined }>
> = {
  sam: { label: 'UEI', url: (v) => `https://sam.gov/search/?index=ei&q=${encodeURIComponent(v)}` },
  uei: { label: 'UEI', url: (v) => `https://sam.gov/search/?index=ei&q=${encodeURIComponent(v)}` },
  sec: { label: 'CIK', url: (v) => `https://www.sec.gov/edgar/browse/?CIK=${encodeURIComponent(v)}` },
  cik: { label: 'CIK', url: (v) => `https://www.sec.gov/edgar/browse/?CIK=${encodeURIComponent(v)}` },
  sec_cik: { label: 'CIK', url: (v) => `https://www.sec.gov/edgar/browse/?CIK=${encodeURIComponent(v)}` },
  sec_person: { label: 'SEC Insider CIK', url: (v) => `https://www.sec.gov/edgar/browse/?CIK=${encodeURIComponent(v)}` },
  sec_series: { label: 'SEC Series', url: (v) => `https://www.sec.gov/edgar/search/#/q=${encodeURIComponent(v)}` },
  sec_crd: { label: 'SEC CRD', url: (v) => `https://adviserinfo.sec.gov/firm/summary/${encodeURIComponent(v)}` },
  sec_adv_file: { label: 'SEC ADV File', url: (v) => `https://adviserinfo.sec.gov/IAPD/Default.aspx?q=${encodeURIComponent(v)}` },
  sec_adv_owner: { label: 'SEC ADV Owner' },
  ein: { label: 'EIN', url: (v) => `https://apps.irs.gov/app/eos/allSearch?ein1=${encodeURIComponent(v)}` },
  irs_eo_bmf: { label: 'IRS Exempt Org (BMF)', url: (v) => `https://apps.irs.gov/app/eos/allSearch?ein1=${encodeURIComponent(v)}` },
  irs990_grant_org: { label: 'IRS 990 Grant Org' },
  irs527_org: { label: 'IRS 527 Organization', url: () => 'https://forms.irs.gov/app/pod/basicSearch/search' },
  fec_committee: { label: 'FEC Committee', url: (v) => `https://www.fec.gov/data/committee/${encodeURIComponent(v)}/` },
  fec_candidate: { label: 'FEC Candidate', url: (v) => `https://www.fec.gov/data/candidate/${encodeURIComponent(v)}/` },
  fec_candidate_ids: { label: 'FEC Candidate', url: (v) => `https://www.fec.gov/data/candidate/${encodeURIComponent(v)}/` },
  lda_registrant: { label: 'LDA Registrant', url: (v) => `https://lda.senate.gov/filings/public/filing/search/?registrant_id=${encodeURIComponent(v)}` },
  lda_client: { label: 'LDA Client', url: (v) => `https://lda.senate.gov/filings/public/filing/search/?client_id=${encodeURIComponent(v)}` },
  lda_lobbyist: { label: 'LDA Lobbyist' },
  state_lobbying_client: { label: 'State Lobbying Client' },
  state_lobbying_firm: { label: 'State Lobbying Firm' },
  state_lobbyist: { label: 'State Lobbyist' },
  regulations_gov_agency: { label: 'Regulations.gov Agency', url: (v) => `https://www.regulations.gov/search?filter=${encodeURIComponent(v)}` },
  regulations_gov_agency_codes: { label: 'Regulations.gov Agency', url: (v) => `https://www.regulations.gov/search?filter=${encodeURIComponent(v)}` },
  agency_code: { label: 'Agency Code', url: (v) => `https://www.regulations.gov/search?filter=${encodeURIComponent(v)}` },
  federal_agencies: { label: 'Federal Agency', url: (v) => `https://www.federalregister.gov/agencies/${encodeURIComponent(v)}` },
  agency: { label: 'Federal Agency', url: (v) => `https://www.federalregister.gov/agencies/${encodeURIComponent(v)}` },
  federal_register_agency: { label: 'Federal Register Agency', url: (v) => `https://www.federalregister.gov/api/v1/agencies/${encodeURIComponent(v)}.json` },
  federal_hierarchy_org: { label: 'Federal Hierarchy Org' },
  fpds_agency: { label: 'FPDS Agency' },
  ecfr_agency: { label: 'eCFR Agency' },
  opm_subelement: { label: 'OPM Subelement' },
  congressional_institution: { label: 'Congressional Body' },
  house_committee: { label: 'House Committee' },
  thomas_committee: { label: 'Thomas Committee' },
  lcnaf: { label: 'LCNAF', url: (v) => `https://id.loc.gov/authorities/names/${encodeURIComponent(v)}` },
  lei: { label: 'LEI', url: (v) => `https://search.gleif.org/#/record/${encodeURIComponent(v)}` },
  gleif: { label: 'LEI', url: (v) => `https://search.gleif.org/#/record/${encodeURIComponent(v)}` },
  gleif_ra_entity: { label: 'GLEIF Registry ID' },
  bic: { label: 'ISO BIC' },
  mic: { label: 'ISO MIC' },
  fdic_cert: { label: 'FDIC Cert', url: (v) => `https://banks.data.fdic.gov/bankfind-suite/bankfind?cert=${encodeURIComponent(v)}` },
  ror: {
    label: 'ROR',
    url: (v) => {
      const clean = v.trim().replace(/^https?:\/\/(?:www\.)?ror\.org\/+/i, '').replace(/^\/+/, '');
      return clean ? `https://ror.org/${encodeURIComponent(clean)}` : undefined;
    },
  },
  pudl_ex21_sub: { label: 'SEC Ex. 21 Sub' },
  state_charter: { label: 'State Charter' },
  gem_entity_id: { label: 'Global Energy Monitor' },
  scorecard_publisher: { label: 'Scorecard Publisher' },
  election_jurisdiction: { label: 'Election Jurisdiction' },
  election_vendor_org: { label: 'Election Vendor' },
  fara_reg: { label: 'FARA Reg', url: (v) => `https://efile.fara.gov/ords/fara/f?p=1381:200:::NO::P200_REG_NUMBER:${encodeURIComponent(v)}` },
  fara: { label: 'FARA Reg', url: (v) => `https://efile.fara.gov/ords/fara/f?p=1381:200:::NO::P200_REG_NUMBER:${encodeURIComponent(v)}` },
  ofac_uid: { label: 'OFAC SDN UID', url: () => 'https://sanctionssearch.ofac.treas.gov/' },
  ofac: { label: 'OFAC SDN UID', url: () => 'https://sanctionssearch.ofac.treas.gov/' },
  sam_exclusion_id: { label: 'SAM Exclusion', url: () => 'https://sam.gov/content/exclusions' },
  npi: { label: 'Org NPI', url: (v) => `https://npiregistry.cms.hhs.gov/provider-view/${encodeURIComponent(v)}` },
  nppes: { label: 'Clinician NPI', url: (v) => `https://npiregistry.cms.hhs.gov/provider-view/${encodeURIComponent(v)}` },
  cms_pac_id: { label: 'CMS PAC ID', url: () => 'https://data.cms.gov/' },
  cms_ccn: { label: 'CMS CCN', url: () => 'https://data.cms.gov/' },
  cms_ma_plan: { label: 'CMS Medicare Advantage Plan', url: () => 'https://data.cms.gov/' },
  cms_open_payments_entity: { label: 'CMS Open Payments Entity', url: () => 'https://openpaymentsdata.cms.gov/' },
  cms_open_payments_hospital: { label: 'CMS Open Payments Hospital', url: () => 'https://openpaymentsdata.cms.gov/' },
  fcc_frn: { label: 'FCC FRN', url: () => 'https://apps.fcc.gov/cores/publicHome.do' },
  epa_frs: { label: 'EPA FRS', url: (v) => `https://ofmpub.epa.gov/frs_public2/fii_query_detail.disp_program_facility?p_registry_id=${encodeURIComponent(v)}` },
  epa_tri_facility: { label: 'EPA TRI Facility', url: (v) => `https://enviro.epa.gov/facts/tri/ef-facilities/#/Release/${encodeURIComponent(v)}` },
  epa_tri_org: { label: 'EPA TRI Org' },
  dotgov_domain: {
    label: '.gov Domain',
    url: (v) => {
      const host = v.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
      return DOTGOV_HOST_RE.test(host) ? `https://${host.toLowerCase()}` : undefined;
    },
  },
  cisa_dotgov_org: { label: 'CISA .gov Org' },
  ipeds_unitid: { label: 'IPEDS UnitID', url: (v) => `https://nces.ed.gov/collegenavigator/?id=${encodeURIComponent(v)}` },
  ipeds_unitid_previous: { label: 'IPEDS UnitID (Prior)' },
  ipeds_system: { label: 'IPEDS System' },
  opeid: { label: 'OPEID' },
  bioguide: { label: 'Bioguide', url: (v) => `https://bioguide.congress.gov/search/bio/${encodeURIComponent(v)}` },
  bioguide_previous: { label: 'Bioguide (Prior)', url: (v) => `https://bioguide.congress.gov/search/bio/${encodeURIComponent(v)}` },
  fjc: { label: 'FJC Judge', url: () => 'https://www.fjc.gov/history/judges/search/glossary-search' },
  fjc_nid: { label: 'FJC Judge', url: () => 'https://www.fjc.gov/history/judges/search/glossary-search' },
  fjc_court_label: { label: 'FJC Court' },
  courtlistener_person: { label: 'CourtListener', url: (v) => `https://www.courtlistener.com/person/${encodeURIComponent(v)}/` },
  courtlistener_court: { label: 'CourtListener Court', url: (v) => `https://www.courtlistener.com/api/rest/v4/courts/${encodeURIComponent(v)}/` },
  courtlistener_school: { label: 'CourtListener School' },
  pacer_pcl_court: { label: 'PACER Court' },
  scdb_justice: { label: 'SCDB Justice' },
  senate_nomination: { label: 'Senate Nomination', url: (v) => `https://www.congress.gov/search?q=${encodeURIComponent(v)}` },
  opm_plum_appointee: { label: 'OPM Plum Appointee' },
  ct_witness_appearance: { label: 'Hearing Witness' },
  ocd_person: { label: 'OCD Person' },
  ocd_organization: { label: 'OCD Organization' },
  govtrack: { label: 'GovTrack', url: (v) => `https://www.govtrack.us/congress/members/${encodeURIComponent(v)}` },
  icpsr: { label: 'ICPSR' },
  icpsr_ids: { label: 'ICPSR' },
  lis: { label: 'Senate LIS' },
  thomas: { label: 'Thomas ID' },
  house_history: { label: 'House History', url: (v) => `https://history.house.gov/People/Detail/${encodeURIComponent(v)}` },
  cspan: { label: 'C-SPAN', url: (v) => `https://www.c-span.org/person/?${encodeURIComponent(v)}` },
  ballotpedia: { label: 'Ballotpedia', url: (v) => `https://ballotpedia.org/${encodeURIComponent(v)}` },
  opensecrets: { label: 'OpenSecrets', url: (v) => `https://www.opensecrets.org/members-of-congress/summary?cid=${encodeURIComponent(v)}` },
  votesmart: { label: 'Vote Smart' },
  maplight: { label: 'MapLight' },
  bonica_rid: { label: 'Bonica DIME' },
  pictorial: { label: 'Congress Pictorial' },
  google_entity_id: { label: 'Google KG' },
  wikidata: { label: 'Wikidata', url: (v) => `https://www.wikidata.org/wiki/${encodeURIComponent(v)}` },
  wikidata_org: { label: 'Wikidata', url: (v) => `https://www.wikidata.org/wiki/${encodeURIComponent(v)}` },
  wikipedia: { label: 'Wikipedia', url: (v) => `https://en.wikipedia.org/wiki/${encodeURIComponent(v)}` },
};

export const OWNERSHIP_CHILD_TO_PARENT: ReadonlySet<string> = new Set([
  'ultimate_parent',
  'subsidiary_of',
  'owned_by',
  'majority_owned_by',
  'gleif_direct_parent',
  'gleif_ultimate_parent',
  'gleif_subfund_of',
  'ror_parent_of',
  'pudl_ex21_subsidiary_of',
  'controlled_by_exempt_org',
  'cms_ma_parent_of',
  'epa_tri_parent_of',
  'bank_holding_subsidiary_of',
  'telecom_holding_subsidiary_of',
]);

export const OWNERSHIP_PARENT_TO_CHILD: ReadonlySet<string> = new Set([
  'parent_of',
  'cms_direct_owner_of',
  'cms_indirect_owner_of',
  'sec_adv_direct_owner_of',
  'sec_adv_indirect_owner_of',
]);

export const OWNERSHIP_PREDECESSOR_TO_SUCCESSOR: ReadonlySet<string> = new Set([
  'ror_successor_of',
  'state_charter_merged_into',
]);

export const OWNERSHIP_SUCCESSOR_TO_PREDECESSOR: ReadonlySet<string> = new Set([
  'cms_chow_successor_of',
]);

export const ORG_CROSSWALK_COLUMN_SYSTEMS: Readonly<Record<string, string>> = {
  uei: 'sam',
  ein: 'ein',
  sec_cik: 'sec',
  fec_committee_id: 'fec_committee',
  agency_id: 'federal_agencies',
  agency_code: 'regulations_gov_agency',
  regulations_gov_agency_codes: 'regulations_gov_agency',
  lda_registrant_id: 'lda_registrant',
  lda_client_id: 'lda_client',
  lei: 'lei',
  gleif_ra_entity: 'gleif_ra_entity',
  fdic_cert: 'fdic_cert',
  ror: 'ror',
  ror_id: 'ror',
  npi: 'npi',
  org_npi: 'npi',
  cms_pac_id: 'cms_pac_id',
  cms_ccn: 'cms_ccn',
  fcc_frn: 'fcc_frn',
  fara_reg: 'fara_reg',
  ofac_uid: 'ofac_uid',
  sam_exclusion_id: 'sam_exclusion_id',
  state_charter_id: 'state_charter',
  sec_crd: 'sec_crd',
  sec_adv_file: 'sec_adv_file',
  bic: 'bic',
  mic: 'mic',
  dotgov_domain: 'dotgov_domain',
  ipeds_unitid: 'ipeds_unitid',
  opeid: 'opeid',
  ocd_organization_id: 'ocd_organization',
  epa_tri_facility_id: 'epa_tri_facility',
  epa_frs_id: 'epa_frs',
};

export const PERSON_CROSSWALK_COLUMN_SYSTEMS: Readonly<Record<string, string>> = {
  bioguide_id: 'bioguide',
  fjc_nid: 'fjc',
  courtlistener_person_id: 'courtlistener_person',
  scdb_justice_id: 'scdb_justice',
  fec_candidate_id: 'fec_candidate',
  fec_candidate_ids: 'fec_candidate',
  npi: 'nppes',
  icpsr_id: 'icpsr',
  icpsr_ids: 'icpsr',
  ct_witness_appearance_key: 'ct_witness_appearance',
  lda_lobbyist_id: 'lda_lobbyist',
  sec_person_cik: 'sec_person',
  ocd_person_id: 'ocd_person',
  wikidata_id: 'wikidata',
  senate_nomination_id: 'senate_nomination',
  opm_plum_appointee_id: 'opm_plum_appointee',
};

export const MENTION_SOURCE_SYSTEMS: ReadonlySet<string> = new Set(['org_mention', 'person_mention']);

export const AUDIENCE_REQUIRED_TABLES: ReadonlySet<string> = new Set([
  'people',
  'organizations',
  'entity_resolution',
  'person_crosswalk',
  'organization_crosswalk',
  'entity_identifiers',
  'entity_judgements',
  'projected_relationships',
  'relationship_episodes',
  'government_units',
  'government_unit_codes',
  'government_unit_events',
]);
