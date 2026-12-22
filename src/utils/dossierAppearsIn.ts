import { getDashboardCatalogEntry } from '../data/dashboardCatalog.ts';
import type { LiveArchetypeDossier } from '../types/entities.ts';
import type { EntityArchetypeId } from '../types/navigation.ts';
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
 * - `state`: filter to the place's state;
 * - `browse`: no search, because the dashboard reads only part of the table or its rows do not
 *   carry the name, so a name search could come back empty.
 */
type OpenWith = 'name' | 'state' | 'browse';

export interface DashboardTarget {
  slug: string;
  tab?: string;
  openWith: OpenWith;
}

/**
 * The dashboard that shows each source table used on a profile page, by exact table name.
 * `null` means no dashboard lists those rows, so the table adds nothing to "Appears in".
 * A test reads the profile builders and fails when one of their tables is missing here.
 */
export const DASHBOARD_BY_SOURCE_TABLE: Readonly<Record<string, DashboardTarget | null>> = {
  'atlas-concepts': { slug: 'policy-topic-vocabularies', openWith: 'browse' },
  bill_actions: { slug: 'bill-version-changes', tab: 'bills', openWith: 'browse' },
  bill_subjects: { slug: 'bill-version-changes', tab: 'bills', openWith: 'browse' },
  census_acs_congressional_district_observations: null,
  cms_medicare_provider: { slug: 'clinician-industry-payments', tab: 'providers', openWith: 'name' },
  cms_open_payments_summaries: { slug: 'clinician-industry-payments', tab: 'payments', openWith: 'name' },
  cms_part_d_drug_spending: { slug: 'medicare-medicaid-drugs', tab: 'partd', openWith: 'browse' },
  congress_bills: { slug: 'bill-version-changes', tab: 'bills', openWith: 'browse' },
  court_dockets: { slug: 'agency-court-challenges', openWith: 'name' },
  court_financial_disclosure_gifts: { slug: 'official-financial-disclosures', tab: 'gifts', openWith: 'name' },
  court_financial_disclosure_reimbursements: { slug: 'official-financial-disclosures', tab: 'reimbursements', openWith: 'name' },
  court_financial_disclosures: null,
  executive_disclosure_transactions: { slug: 'official-financial-disclosures', tab: 'executive', openWith: 'name' },
  // The orders tab searches titles, which rarely name the agencies an order concerns.
  executive_order_observations: { slug: 'executive-orders-and-statements', tab: 'orders', openWith: 'browse' },
  fara_filings: { slug: 'foreign-agent-registrations', tab: 'fara', openWith: 'name' },
  fara_foreign_principals: { slug: 'foreign-agent-registrations', tab: 'fara', openWith: 'name' },
  fcc_filings: { slug: 'fcc-filings', openWith: 'name' },
  fec_committees: { slug: 'campaign-committees-and-groups', tab: 'committees', openWith: 'name' },
  fec_election_results: null,
  fec_financial_profiles: { slug: 'campaign-committees-and-groups', tab: 'committees', openWith: 'name' },
  fec_outside_spending_spenders: { slug: 'lobbying-and-outside-spending', tab: 'spenders', openWith: 'name' },
  fjc_appointments: null,
  gao_recommendations: { slug: 'gao-recommendations', openWith: 'name' },
  gsa_iolp_leases: { slug: 'awards-and-leases', tab: 'leases', openWith: 'state' },
  hearing_transcripts: { slug: 'hearings-and-witnesses', tab: 'hearings', openWith: 'name' },
  hospital_cost_report_measures: { slug: 'medicare-medicaid-drugs', tab: 'hospitals', openWith: 'browse' },
  house_disclosure_transactions: { slug: 'official-financial-disclosures', tab: 'house', openWith: 'name' },
  irs527_contributions: { slug: 'campaign-committees-and-groups', tab: 'contributions', openWith: 'browse' },
  irs527_expenditures: { slug: 'campaign-committees-and-groups', tab: 'expenditures', openWith: 'browse' },
  irs527_form8871: { slug: 'campaign-committees-and-groups', tab: 'orgs', openWith: 'name' },
  irs527_form8872: { slug: 'campaign-committees-and-groups', tab: 'orgs', openWith: 'name' },
  member_terms: null,
  members: null,
  oira_meetings: { slug: 'federal-rulemaking', tab: 'meetings', openWith: 'name' },
  oira_reviews: { slug: 'federal-rulemaking', tab: 'reviews', openWith: 'name' },
  'refspec.agency-registry-organizations': { slug: 'agency-history', openWith: 'browse' },
  scdb_cases: { slug: 'supreme-court-cases', openWith: 'name' },
  scorecard_member_ratings: { slug: 'scorecards-and-votes', openWith: 'browse' },
  sec_filings: { slug: 'sec-corporate-reports', tab: 'sec', openWith: 'name' },
  section_diff_items: { slug: 'bill-version-changes', tab: 'sections', openWith: 'browse' },
  section_diffs: { slug: 'bill-version-changes', tab: 'diffs', openWith: 'browse' },
  senate_disclosure_transactions: { slug: 'official-financial-disclosures', tab: 'senate', openWith: 'name' },
  // Relationship records are matched one by one through RELATIONSHIP_DASHBOARDS below.
  'spicyentities.projected_relationships': null,
  'spicyentities.entity_labels': null,
  'spicygov.members': null,
  'congressional-tech.committees': null,
  'refspec.atlas-concepts': { slug: 'policy-topic-vocabularies', openWith: 'name' },
  'refspec.atlas-relations': { slug: 'policy-topic-vocabularies', openWith: 'name' },
  usaspending_recipients: { slug: 'awards-and-leases', openWith: 'name' },
  usaspending_transactions: { slug: 'awards-and-leases', tab: 'recipients', openWith: 'name' },
  'usc-popular-names': { slug: 'popular-acts-and-us-code', openWith: 'name' },
};

/** The dashboard tab that lists each relationship type. */
const RELATIONSHIP_DASHBOARDS: Readonly<Record<string, DashboardTarget>> = {
  former_official_of: { slug: 'former-officials-and-data-flags', tab: 'former', openWith: 'browse' },
  testified_representing: { slug: 'hearings-and-witnesses', tab: 'witnesses', openWith: 'browse' },
  ultimate_parent: { slug: 'company-ownership-and-boards', tab: 'ownership', openWith: 'browse' },
  connected_organization: { slug: 'company-ownership-and-boards', tab: 'ownership', openWith: 'browse' },
  subsidiary_of: { slug: 'company-ownership-and-boards', tab: 'ownership', openWith: 'browse' },
  director_of: { slug: 'company-ownership-and-boards', tab: 'interlocks', openWith: 'browse' },
  officer_of: { slug: 'company-ownership-and-boards', tab: 'interlocks', openWith: 'browse' },
  ten_percent_owner_of: { slug: 'company-ownership-and-boards', tab: 'interlocks', openWith: 'browse' },
};

/** Record types whose own page is a text, not a table, and the dashboard that lists them. */
const DASHBOARD_BY_RECORD_TYPE: Partial<Record<EntityArchetypeId, DashboardTarget>> = {
  'executive-order': { slug: 'executive-orders-and-statements', tab: 'orders', openWith: 'browse' },
};

const MAX_DASHBOARDS = 6;
const MAX_TOPICS = 3;

/** The link and its short label for one dashboard, opened on this profile's records where possible. */
function openDashboard(target: DashboardTarget, dossier: LiveArchetypeDossier): { href: string; label: string } {
  const state = target.openWith === 'state' ? parseDistrictCode(dossier.key) : null;
  const query = target.openWith === 'name' ? dossier.title.trim() : '';
  const hasSearchState = Boolean(state || query || target.tab);
  const href = buildDestinationHref({
    kind: 'dashboard',
    insightId: target.slug,
    explorer: hasSearchState ? { query, filter: state?.stateAbbr ?? 'all', tab: target.tab } : undefined,
  });
  const label = state ? `Browse ${state.stateName}` : query ? 'Search this name' : 'Browse';
  return { href: href ?? `#/dashboard/${target.slug}`, label };
}

/** Counts this profile's records for every dashboard tab that lists them. */
function countRecordsByDashboardTab(
  dossier: LiveArchetypeDossier
): Array<{ target: DashboardTarget; count: number }> {
  const byTab = new Map<string, { target: DashboardTarget; count: number }>();
  const add = (target: DashboardTarget | null | undefined, count: number) => {
    if (!target || count <= 0) return;
    const key = `${target.slug}|${target.tab ?? ''}`;
    const entry = byTab.get(key);
    if (entry) entry.count += count;
    else byTab.set(key, { target, count });
  };
  for (const table of dossier.tables) {
    add(DASHBOARD_BY_SOURCE_TABLE[(table.sourceTable ?? '').trim()], table.totalMatches ?? table.rows.length);
  }
  for (const rel of dossier.relationships) add(RELATIONSHIP_DASHBOARDS[rel.relationshipType], 1);
  if (!dossier.notFound) add(DASHBOARD_BY_RECORD_TYPE[dossier.archetype], 1);
  return [...byTab.values()];
}

/**
 * Dashboards that list records shown on this profile. Each dashboard appears once, opened on
 * the tab that holds most of the profile's records. The label carries no number, because what
 * the dashboard lists can differ from the profile's own table.
 */
export function buildDossierAppearsIn(dossier: LiveArchetypeDossier): AppearsInItem[] {
  const bestTab = new Map<string, { target: DashboardTarget; count: number }>();
  for (const entry of countRecordsByDashboardTab(dossier)) {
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

/** Record types that fall under one Congressional Research Service policy area by definition. */
const POLICY_AREA_BY_RECORD_TYPE: Partial<Record<EntityArchetypeId, string>> = {
  court: 'Law',
  'court-case': 'Law',
  'federal-judge': 'Law',
  'hospital-research': 'Health',
  'healthcare-provider': 'Health',
  'foreign-principal': 'International Affairs',
  'pac-committee': 'Government Operations and Politics',
  'nonprofit-527': 'Government Operations and Politics',
};

/**
 * Policy topics for a profile, taken from the policy area the Congressional Research Service
 * assigned to the record's own bills, or from what the record type is. Returns nothing when
 * neither says so; words in a name or summary are never used.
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
  if (counts.size === 0) add(POLICY_AREA_BY_RECORD_TYPE[dossier.archetype]);

  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, MAX_TOPICS)
    .map(([name]) => {
      const slug = toPolicyAreaSlug(name);
      return { name, slug, href: `#/topic/${slug}` };
    });
}
