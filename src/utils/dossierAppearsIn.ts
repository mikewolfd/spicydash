import { getDashboardCatalogEntry } from '../data/dashboardCatalog.ts';
import { isDefinedRecordType, RECORD_DEFINITIONS } from '../data/recordDefinitions.ts';
import type { LiveArchetypeDossier } from '../types/entities.ts';
import { buildDestinationHref } from './destinationModel.ts';
import { parseDistrictCode } from './districtParser.ts';
import { isExcludedPolicyAreaLabel, toPolicyAreaSlug } from './topicSlug.ts';

export interface AppearsInItem {
  slug: string;
  title: string;
  /** Records on this profile from the dashboard's source. Not the number the linked search returns. */
  count: number;
  countLabel: string;
  href: string;
  tab?: string;
}

export interface ProfilePolicyTopicLink {
  name: string;
  slug: string;
  href: string;
}

/**
 * How the link opens the dashboard:
 * - `name`: search for the profile's name, where the rows carry it and the dashboard reads them all;
 * - `state`: filter to the place's state.
 */
type OpenWith = 'name' | 'state';

export interface DashboardTarget {
  slug: string;
  tab?: string;
  openWith: OpenWith;
}

/**
 * The dashboard that shows each source table used on a profile page, by exact table name.
 * `null` means no dashboard can open on this profile's rows: none lists them, or the one that
 * does reads only part of the table or does not carry the name. A link would drop the reader at
 * the start of a long list, so there is none.
 * A test reads the profile builders and fails when one of their tables is missing here.
 */
export const DASHBOARD_BY_SOURCE_TABLE: Readonly<Record<string, DashboardTarget | null>> = {
  'atlas-concepts': null,
  bill_actions: null,
  bill_cosponsors: null,
  crs_reports: null,
  fcc_proceedings: null,
  nominations: null,
  hearing_bill_links: null,
  committees: null,
  committee_meetings: null,
  committee_reports: null,
  house_communications: null,
  gao_reports: null,
  unified_agenda: null,
  scdb_justice_votes: null,
  administration_policy_statements: null,
  cbo_cost_estimates: null,
  bill_committees: null,
  bill_subjects: null,
  bill_versions: null,
  census_acs_congressional_district_observations: null,
  cms_medicare_provider: { slug: 'clinician-industry-payments', tab: 'providers', openWith: 'name' },
  cms_open_payments_summaries: { slug: 'clinician-industry-payments', tab: 'payments', openWith: 'name' },
  cms_part_d_drug_spending: null,
  congress_bills: null,
  court_dockets: { slug: 'agency-court-challenges', openWith: 'name' },
  court_financial_disclosure_gifts: { slug: 'official-financial-disclosures', tab: 'gifts', openWith: 'name' },
  court_financial_disclosure_reimbursements: { slug: 'official-financial-disclosures', tab: 'reimbursements', openWith: 'name' },
  court_financial_disclosures: null,
  executive_disclosure_transactions: { slug: 'official-financial-disclosures', tab: 'executive', openWith: 'name' },
  // The orders tab searches titles, which rarely name the agencies an order concerns
  comments: null,
  executive_order_observations: null,
  fara_filings: { slug: 'foreign-agent-registrations', tab: 'fara', openWith: 'name' },
  fara_foreign_principals: { slug: 'foreign-agent-registrations', tab: 'fara', openWith: 'name' },
  fcc_filings: { slug: 'fcc-filings', openWith: 'name' },
  federal_register_cfr_references: null,
  fec_committees: { slug: 'campaign-committees-and-groups', tab: 'committees', openWith: 'name' },
  fec_election_results: null,
  fec_financial_profiles: { slug: 'campaign-committees-and-groups', tab: 'committees', openWith: 'name' },
  fec_outside_spending_spenders: { slug: 'lobbying-and-outside-spending', tab: 'spenders', openWith: 'name' },
  fjc_appointments: null,
  gao_recommendations: { slug: 'gao-recommendations', openWith: 'name' },
  gsa_iolp_leases: { slug: 'awards-and-leases', tab: 'leases', openWith: 'state' },
  hearing_transcripts: { slug: 'hearings-and-witnesses', tab: 'hearings', openWith: 'name' },
  hospital_cost_report_measures: null,
  house_disclosure_transactions: { slug: 'official-financial-disclosures', tab: 'house', openWith: 'name' },
  irs527_contributions: null,
  irs527_expenditures: null,
  irs527_form8871: { slug: 'campaign-committees-and-groups', tab: 'orgs', openWith: 'name' },
  irs527_form8872: { slug: 'campaign-committees-and-groups', tab: 'orgs', openWith: 'name' },
  lobbying_activities: null,
  member_terms: null,
  member_votes: null,
  members: null,
  oira_meetings: { slug: 'federal-rulemaking', tab: 'meetings', openWith: 'name' },
  oira_reviews: { slug: 'federal-rulemaking', tab: 'reviews', openWith: 'name' },
  'refspec.agency-registry-organizations': null,
  roll_call_votes: null,
  scdb_cases: { slug: 'supreme-court-cases', openWith: 'name' },
  scorecard_member_ratings: null,
  sec_enforcement_actions: { slug: 'sec-enforcement-actions', openWith: 'name' },
  sec_insider_trades: { slug: 'sec-corporate-reports', tab: 'insiders', openWith: 'name' },
  sec_filings: { slug: 'sec-corporate-reports', tab: 'sec', openWith: 'name' },
  section_diff_items: null,
  section_diffs: null,
  senate_disclosure_transactions: { slug: 'official-financial-disclosures', tab: 'senate', openWith: 'name' },
  'spicyentities.projected_relationships': null,
  'spicyentities.entity_labels': null,
  'spicygov.members': null,
  'congressional-tech.committees': null,
  'refspec.atlas-concepts': { slug: 'policy-topic-vocabularies', openWith: 'name' },
  'refspec.atlas-relations': { slug: 'policy-topic-vocabularies', openWith: 'name' },
  usaspending_recipients: { slug: 'awards-and-leases', openWith: 'name' },
  usaspending_transactions: { slug: 'awards-and-leases', tab: 'recipients', openWith: 'name' },
  usda_coa_cd118_profiles: null,
  usda_coa_state_series: { slug: 'farm-subsidies-and-food-access', tab: 'counties', openWith: 'state' },
  usda_fns_snap_state_monthly: { slug: 'farm-subsidies-and-food-access', tab: 'snap', openWith: 'state' },
  usda_rd_mfh_active_projects: { slug: 'food-chain-and-rural-housing', tab: 'housing-exits', openWith: 'name' },
  usda_rma_county_year_summary: { slug: 'farm-subsidies-and-food-access', tab: 'subsidies', openWith: 'state' },
  'usc-popular-names': { slug: 'popular-acts-and-us-code', openWith: 'name' },
};

const MAX_DASHBOARDS = 6;
const MAX_TOPICS = 3;

/** The meeting log spells some names its own way, such as "Eli Lilly and Company", so a search uses the log's name. */
function nameToSearch(target: DashboardTarget, dossier: LiveArchetypeDossier): string {
  if (target.tab === 'meetings') {
    const asLogged = dossier.tables.find(({ sourceTable }) => sourceTable === 'oira_meetings')?.rows[0]?.cells.org;
    if (asLogged) return asLogged;
  }
  return dossier.title;
}

/** The link and its short label for one dashboard, opened on this profile's records where possible. */
function openDashboard(target: DashboardTarget, dossier: LiveArchetypeDossier): { href: string; label: string } {
  const state = target.openWith === 'state' ? parseDistrictCode(dossier.key) : null;
  const byNumber = isDefinedRecordType(dossier.archetype) && RECORD_DEFINITIONS[dossier.archetype].isListedByKey;
  const query = target.openWith === 'name' ? (byNumber ? dossier.key : nameToSearch(target, dossier)).trim() : '';
  const hasSearchState = Boolean(state || query || target.tab);
  const href = buildDestinationHref({
    kind: 'dashboard',
    insightId: target.slug,
    explorer: hasSearchState ? { query, filter: state?.stateAbbr ?? 'all', tab: target.tab } : undefined,
  });
  const label = state ? `See ${state.stateName}` : byNumber ? 'Search this number' : 'Search this name';
  return { href: href ?? `#/dashboard/${target.slug}`, label };
}

function isCampaignAppearsTarget(target: DashboardTarget, sourceTable: string): boolean {
  const key = sourceTable.trim().toLowerCase();
  if (key.startsWith('fec_') && key !== 'fec_election_results') return true;
  if (target.slug === 'campaign-committees-and-groups') return true;
  return target.slug === 'lobbying-and-outside-spending' && target.tab === 'spenders';
}

/** Counts this profile's records for every dashboard tab that lists them. */
function countRecordsByDashboardTab(
  dossier: LiveArchetypeDossier,
  options?: { includeCampaign?: boolean }
): Array<{ target: DashboardTarget; count: number }> {
  const hideCampaign =
    dossier.archetype === 'member-of-congress' && !options?.includeCampaign;
  const byTab = new Map<string, { target: DashboardTarget; count: number }>();
  const add = (target: DashboardTarget | null | undefined, sourceTable: string, count: number) => {
    if (!target || count <= 0) return;
    if (hideCampaign && isCampaignAppearsTarget(target, sourceTable)) return;
    const key = `${target.slug}|${target.tab ?? ''}`;
    const entry = byTab.get(key);
    if (entry) entry.count += count;
    else byTab.set(key, { target, count });
  };
  for (const table of dossier.tables) {
    const sourceTable = (table.sourceTable ?? '').trim();
    add(DASHBOARD_BY_SOURCE_TABLE[sourceTable], sourceTable, table.totalMatches ?? table.rows.length);
  }
  return [...byTab.values()];
}

/**
 * Dashboards that list records shown on this profile. Each dashboard appears once, opened on
 * the tab that holds most of the profile's records. The label carries no number, because what
 * the dashboard lists can differ from the profile's own table.
 */
export function buildDossierAppearsIn(
  dossier: LiveArchetypeDossier,
  options?: { includeCampaign?: boolean }
): AppearsInItem[] {
  const bestTab = new Map<string, { target: DashboardTarget; count: number }>();
  for (const entry of countRecordsByDashboardTab(dossier, options)) {
    const best = bestTab.get(entry.target.slug);
    if (!best || entry.count > best.count) bestTab.set(entry.target.slug, entry);
  }

  return [...bestTab.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, MAX_DASHBOARDS)
    .flatMap(({ target, count }) => {
      const meta = getDashboardCatalogEntry(target.slug);
      if (!meta) return [];
      const { href, label } = openDashboard(target, dossier);
      return [{
        slug: target.slug,
        title: meta.title,
        count,
        countLabel: label,
        href,
        tab: target.tab,
      }];
    });
}

/**
 * Policy topics for a profile, taken from the policy area the Congressional Research Service
 * assigned to the record's own bills. Returns nothing when no bill says so: what kind of record
 * this is, or a word in its name, says nothing about its subject.
 */
export function buildDossierPolicyTopics(
  dossier: LiveArchetypeDossier
): ProfilePolicyTopicLink[] {
  const counts = new Map<string, number>();
  const add = (area: string | undefined) => {
    const name = area?.trim();
    if (!name || !/[a-z]/i.test(name) || isExcludedPolicyAreaLabel(name)) return;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  };

  if (dossier.archetype === 'bill-diff') {
    add(dossier.identifiers.find((id) => id.label === 'Policy area')?.value);
  }
  for (const table of dossier.tables) {
    if (table.sourceTable !== 'congress_bills') continue;
    for (const row of table.rows) add(row.cells.policy);
  }

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, MAX_TOPICS)
    .map(([name]) => {
      const slug = toPolicyAreaSlug(name);
      return { name, slug, href: `#/topic/${slug}` };
    });
}
