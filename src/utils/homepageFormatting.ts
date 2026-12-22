import type {
  FeedStream,
  InsightPillar,
} from '../types/navigation.ts';
import type { InsightDashboard } from '../types/entities.ts';
import { getStableDashboardTitle } from '../data/dashboardDirectory.ts';
import { formatOrdinal } from './civicPrimitives.ts';

export const SHORT_TOPIC_LABELS: Record<InsightPillar, string> = {
  fiscal: 'Fiscal',
  money: 'Money',
  ethics: 'Ethics',
  legislation: 'Legislation',
  rulemaking: 'Rulemaking',
  healthcare: 'Healthcare',
  courts: 'Courts',
  reference: 'Reference',
};

const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/**
 * Formats ISO dates (YYYY-MM-DD) into a concise editorial date ("Dec 10, 2026")
 * using UTC parts so local timezones never shift the calendar day.
 */
export function formatReadableDate(rawDate: string | undefined | null): string {
  const s = (rawDate ?? '').trim();
  if (!s) return 'Undated';

  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const monthIdx = Number(isoMatch[2]) - 1;
    const day = Number(isoMatch[3]);
    if (monthIdx >= 0 && monthIdx < 12 && day >= 1 && day <= 31) {
      return `${MONTHS_SHORT[monthIdx]} ${day}, ${year}`;
    }
  }

  if (/^\d{4}$/.test(s)) return s;
  return s;
}

export { formatOrdinal };

export interface CommitteeActivityReportMeta {
  chamber: 'Senate' | 'House' | '';
  reportCitation: string;
  periodLabel: string;
  govInfoUrl?: string;
}

/**
 * Extracts distinguishing chamber, report citation, covered Congress period,
 * and GovInfo link strictly from real house_activity_reports metadata.
 */
export function parseCommitteeActivityReportMeta(input: {
  packageId?: string;
  congress?: string;
  coveredCongress?: string;
  title?: string;
}): CommitteeActivityReportMeta {
  const pkg = (input.packageId ?? '').trim();
  const title = (input.title ?? '').trim();
  let chamber: 'Senate' | 'House' | '' = '';
  let reportCitation = '';

  const pkgMatch = pkg.match(/^CRPT-(\d+)(srpt|hrpt)(\d+)$/i);
  if (pkgMatch) {
    const cong = pkgMatch[1];
    const kind = pkgMatch[2].toLowerCase();
    const num = pkgMatch[3];
    chamber = kind === 'srpt' ? 'Senate' : 'House';
    reportCitation = `${kind === 'srpt' ? 'S.' : 'H.'} Rept. ${cong}-${num}`;
  } else if (/united states senate/i.test(title)) {
    chamber = 'Senate';
  } else if (/house of representatives/i.test(title)) {
    chamber = 'House';
  }

  const covered = (input.coveredCongress ?? '').trim();
  const filingCongress = (input.congress ?? '').trim();
  const periodLabel = covered
    ? `${formatOrdinal(covered)} Congress`
    : filingCongress
      ? `${formatOrdinal(filingCongress)} Congress`
      : '';

  const govInfoUrl = pkg
    ? `https://www.govinfo.gov/app/details/${encodeURIComponent(pkg)}`
    : undefined;

  return { chamber, reportCitation, periodLabel, govInfoUrl };
}

const SOURCE_LABELS_BY_TABLE: Record<string, string> = {
  cbo_historical_budget: 'CBO',
  cbo_ten_year_budget: 'CBO',
  cbo_eval_actuals: 'CBO',
  cbo_cost_estimates: 'CBO',
  cbo_spending_detail: 'CBO',
  treasury_statement_periods: 'Treasury',
  treasury_debt_observations: 'Treasury',
  usaspending_awards: 'USAspending',
  usaspending_transactions: 'USAspending',
  lobbying_quarterly_profiles: 'Senate LDA',
  lobbying_issue_financial_observations: 'Senate LDA',
  lobbying_activity_lobbyists: 'Senate LDA',
  lobbying_activities: 'Senate LDA',
  lobbying_conviction_disclosures: 'Senate LDA',
  fec_outside_spending_profiles: 'FEC',
  fec_outside_spending_spenders: 'FEC',
  fec_contribution_profiles: 'FEC',
  fec_committees: 'FEC',
  fec_account_transfers: 'FEC',
  fec_legal_matters: 'FEC',
  irs527_eains: 'IRS 527',
  irs527_form8872: 'IRS Form 8872',
  court_financial_disclosure_gifts: 'CourtListener',
  court_financial_disclosure_reimbursements: 'CourtListener',
  fara_registrants: 'DOJ FARA',
  federal_register_cfr_references: 'Federal Register',
  federal_register_docket_candidates: 'Federal Register',
  hospital_cost_report_measures: 'CMS HCRIS',
  house_allowance_summary_pages: 'House of Representatives',
  house_activity_reports: 'GovInfo',
  house_disclosure_filings: 'House Clerk',
  house_disclosure_reports: 'House Clerk',
  lobbying_foreign_entities: 'Senate LDA',
  members: 'Congress.gov',
  scorecard_publishers: 'Advocacy Scorecards',
  scorecards: 'Advocacy Scorecards',
  irs990_grants: 'IRS 990',
  irs990_filings: 'IRS 990',
  irs990_officers: 'IRS 990',
  org_committee_links: 'Entity Registry',
  person_identity_decisions: 'Entity Registry',
  witness_appearance_decisions: 'Hearing and lobbying registry',
  'spicyentities.witness-appearance-decisions': 'Hearing and lobbying registry',
  'spicyentities.projected-relationships': 'Entity Registry',
  projected_relationships: 'Entity Registry',
  'spicyentities.organization-crosswalk': 'Entity Registry',
  'spicyentities.person-crosswalk': 'Entity Registry',
  'spicyentities.entity-labels': 'Entity Registry',
  'spicyentities.entity_labels': 'Entity Registry',
  'spicyentities.entity-lifecycle-events': 'Organization History',
  'spicyentities.entity-redirects': 'Entity Registry',
  'agency-registry-organizations': 'Federal Agency Registry',
  'refspec.agency-registry-organizations': 'Federal Agency Registry',
  'refspec.agency-registry-events': 'Federal Agency Registry',
  'refspec.agency-registry-aliases': 'Federal Agency Registry',
  'refspec.agency-registry-current-successors': 'Federal Agency Registry',
  'refspec.usc-popular-names': 'U.S. Code',
  'refspec.atlas-concepts': 'Federal Vocabularies',
  'refspec.atlas-schemes': 'Federal Vocabularies',
  'refspec.atlas-relations': 'Federal Vocabularies',
  'refspec.identifier-definitions': 'Federal ID Standards',
  'congressional-tech.witnesses': 'Congressional Hearings',
  'congressional-tech.channels': 'Congressional Hearings',
  unified_agenda: 'OIRA',
  oira_meetings: 'OIRA',
  oira_reviews: 'OIRA',
  comment_periods: 'Regulations.gov',
  agency_lifecycle_stats: 'Federal Register',
  agency_stats: 'Federal Register',
  federal_register_documents: 'Federal Register',
  executive_order_observations: 'Federal Register',
  cms_part_d_drug_spending: 'CMS',
  cms_part_b_drug_spending: 'CMS',
  cms_medicaid_drug_spending: 'CMS',
  cms_open_payments_summaries: 'CMS Open Payments',
  hospital_cost_reports: 'CMS HCRIS',
  sam_exclusion_observations: 'SAM.gov',
  sam_entities: 'SAM.gov',
  gsa_iolp_leases: 'GSA',
  house_disclosure_transactions: 'House Clerk',
  house_disbursements: 'House Clerk',
  senate_disclosure_transactions: 'Senate eFD',
  senate_disbursements: 'Senate',
  executive_disclosure_transactions: 'OGE',
  court_financial_disclosures: 'CourtListener',
  court_financial_disclosure_investments: 'CourtListener',
  court_opinion_cluster_panels: 'CourtListener',
  court_dockets: 'CourtListener',
  court_citation_map: 'CourtListener',
  courtlistener_bankruptcy_dockets: 'CourtListener',
  scdb_justice_votes: 'SCDB',
  scdb_cases: 'SCDB',
  scorecard_member_ratings: 'Advocacy Scorecards',
  scorecard_member_links: 'Advocacy Scorecards',
  scorecard_action_comparisons: 'Advocacy Scorecards',
  fara_foreign_principals: 'DOJ FARA',
  foreign_assistance_observations: 'ForeignAssistance.gov',
  ofac_entity_observations: 'OFAC',
  sec_filings: 'SEC EDGAR',
  sec_reported_facts: 'SEC EDGAR',
  section_diffs: 'Congress.gov',
  financial_changes: 'Congress.gov',
  administration_policy_statements: 'White House SAP',
  nominations: 'Congress.gov',
  hearing_transcripts: 'Congress.gov',
  hearing_bill_links: 'Congress.gov',
  table3_records: 'U.S. Code',
  uscode_edition_sections: 'U.S. Code',
  rule_targets: 'eCFR',
  cfr_sections: 'eCFR',
  fcc_proceedings: 'FCC ECFS',
  fcc_filings: 'FCC ECFS',
  gao_reports: 'GAO',
  gao_recommendations: 'GAO',
  gao_decisions: 'GAO',
  bill_subjects: 'CRS and Congress.gov',
};

const HUMAN_TABLE_TITLES: Record<string, string> = {
  'refspec.agency-registry-organizations': 'Federal agency directory',
  'refspec.agency-registry-events': 'Agency reorganization history',
  'refspec.agency-registry-aliases': 'Agency alternate names',
  'refspec.agency-registry-current-successors': 'Agency successor map',
  'refspec.agency-registry-anchors': 'Agency lineage anchors',
  'refspec.agency-anchors': 'Agency lineage anchors',
  'refspec.usc-popular-names': 'U.S. Code popular names',
  'refspec.atlas-concepts': 'Federal legal and policy terms',
  'atlas-concepts': 'Federal legal and policy terms',
  'refspec.atlas-schemes': 'Official government vocabularies',
  'refspec.atlas-relations': 'Related policy terms',
  'refspec.identifier-definitions': 'Official federal ID formats',
  'spicyentities.projected-relationships': 'Public-record relationships',
  'spicyentities.projected_relationships': 'Public-record relationships',
  projected_relationships: 'Public-record relationships',
  'spicyentities.organization-crosswalk': 'Organization directory',
  'spicyentities.organization_crosswalk': 'Organization directory',
  'spicyentities.organizations': 'Organizations directory',
  'spicyentities.person-crosswalk': 'Public officials and people directory',
  'spicyentities.person_crosswalk': 'Public officials and people directory',
  'spicyentities.people': 'Public figure directory',
  'spicyentities.entity-labels': 'Alternate and historical names',
  'spicyentities.entity_labels': 'Alternate and historical names',
  'spicyentities.entity-identifiers': 'Cross-agency IDs',
  'spicyentities.entity-lifecycle-events': 'Organization name and status changes',
  'spicyentities.entity-redirects': 'Merged organization and person IDs',
  'spicyentities.witness-appearance-decisions': 'Witness and lobbyist matches',
  witness_appearance_decisions: 'Witness and lobbyist matches',
  'congressional-tech.witnesses': 'Congressional hearing witnesses',
  'congressional-tech.committees': 'Congressional committee roster',
  'congressional-tech.members': 'Congressional member service history',
  'congressional-tech.meetings': 'Congressional hearings',
  'congressional-tech.organizations': 'Hearing witness organizations',
  'congressional-tech.bills': 'Congressional hearing bills',
  section_diffs: 'Bill section changes',
  section_diff_items: 'Individual bill section edits',
  financial_changes: 'Bill funding changes',
  administration_policy_statements: 'White House policy statements',
  bill_subjects: 'Bill policy subjects',
  congress_bills: 'Congressional bills',
  oira_reviews: 'White House OIRA rule reviews',
  oira_meetings: 'White House OIRA stakeholder meetings',
  unified_agenda: 'Federal rulemaking agenda',
  scdb_cases: 'Supreme Court decisions',
  scdb_justice_votes: 'Supreme Court justice votes',
  fec_legal_matters: 'FEC enforcement matters',
  fec_account_transfers: 'Joint fundraising transfers',
  irs527_form8872: 'IRS Section 527 reports',
  irs527_eains: 'IRS Section 527 organizations',
  gao_recommendations: 'GAO oversight recommendations',
  gao_reports: 'GAO oversight reports',
  cms_part_d_drug_spending: 'Medicare Part D drug spending',
  cms_medicaid_drug_spending: 'Medicaid drug spending',
  cms_open_payments_summaries: 'Industry payments to clinicians',
  hospital_cost_reports: 'CMS hospital cost reports',
  hospital_cost_report_measures: 'Hospital financial measures',
  executive_order_observations: 'Presidential executive orders',
  federal_register_documents: 'Federal Register publications',
  federal_register_cfr_references: 'CFR regulatory citations',
  fcc_filings: 'FCC public filings',
  fara_foreign_principals: 'DOJ FARA foreign principals',
  fara_registrants: 'DOJ FARA registered agents',
  court_people: 'Federal judge directory',
  court_financial_disclosures: 'Federal judge financial disclosures',
  house_disclosure_reports: 'House financial disclosure reports',
  senate_disclosure_reports: 'Senate financial disclosure reports',
  executive_disclosure_filings: 'Executive branch disclosure filings',
};

const UPPERCASE_TABLE_TOKENS = new Set([
  'cfr',
  'cms',
  'crs',
  'doj',
  'ecfs',
  'epa',
  'eo',
  'fara',
  'fcc',
  'fec',
  'gao',
  'gsa',
  'hcris',
  'id',
  'ids',
  'iolp',
  'irs',
  'lda',
  'ofac',
  'oge',
  'oira',
  'pac',
  'rin',
  'sam',
  'scdb',
  'sec',
  'usc',
]);

/**
 * Converts internal catalog-prefixed dataset identifiers (e.g.
 * `refspec.agency-registry-events` or `spicyentities.projected-relationships`)
 * into intuitive plain-English dataset titles for non-technical readers.
 */
export function formatHumanSourceTableName(tableName: string): string {
  const trimmed = tableName.trim();
  if (!trimmed) return 'Public dataset';
  if (HUMAN_TABLE_TITLES[trimmed]) return HUMAN_TABLE_TITLES[trimmed];

  const stripped = trimmed.replace(
    /^(?:refspec|spicyentities|spicygov|spicyregs|congressional-tech)\./i,
    ''
  );
  if (HUMAN_TABLE_TITLES[stripped]) return HUMAN_TABLE_TITLES[stripped];

  return stripped
    .split(/[-_.]+/)
    .filter(Boolean)
    .map((part) => {
      const lower = part.toLowerCase();
      if (UPPERCASE_TABLE_TOKENS.has(lower)) return lower.toUpperCase();
      if (/^irs\d+$/i.test(lower)) return lower.toUpperCase();
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

function deriveSourcesFromTables(tables: { tableName: string }[] | undefined): string[] {
  if (!tables || tables.length === 0) return [];
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const t of tables) {
    const mapped = SOURCE_LABELS_BY_TABLE[t.tableName] ??
      (t.tableName.startsWith('refspec.') ? 'Federal Reference Registry' :
        t.tableName.startsWith('spicyentities.') ? 'Entity Registry' :
        t.tableName.startsWith('congressional-tech.') ? 'Congressional Hearings' : undefined);
    if (mapped && !seen.has(mapped)) {
      seen.add(mapped);
      labels.push(mapped);
    }
    if (labels.length >= 3) break;
  }
  return labels;
}

function extractExplicitPeriod(text: string): string | null {
  // A cohort year, a filing year and a release year do not define a range.
  const years = new Set(text.match(/\b(?:17|18|19|20)\d{2}\b/g));
  const congresses = new Set(text.match(/\b1\d{2}(?:st|nd|rd|th)\s+Congress\b/gi));
  if (years.size + congresses.size !== 1) return null;
  const fiscal = text.match(/\bFY\s*(?:19|20)\d{2}\b/i);
  return fiscal?.[0] ?? [...congresses, ...years][0];
}

function stripLiveMarketingCopy(text: string): string {
  return text
    .replace(/^Live\s+/i, '')
    .replace(/\blive\s+(?=(?:20\d{2}|USAspending|federal|Federal|public|court))/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface FormattedDashboardCard {
  topicLabel: string;
  heading: string;
  detail: string;
  sourceAndPeriod: string;
}

/**
 * Formats a dashboard card for the homepage editorial grid:
 * - Short topic label
 * - Stable, human-readable directory title before and after data loads
 * - Single concise supporting line of measured data or clear description
 * - Quiet source + explicit data period line derived strictly from real tables and data dates
 */
export function formatDashboardCard(
  insight: Pick<
    InsightDashboard,
    'pillar' | 'title' | 'cardHeadline' | 'cardSummary' | 'updatedDate' | 'dataSource'
  > & { id?: string; ddkTables?: { tableName: string }[] }
): FormattedDashboardCard {
  const topicLabel = insight.pillar
    ? SHORT_TOPIC_LABELS[insight.pillar] ?? 'Policy'
    : 'Policy';

  const heading = getStableDashboardTitle(insight.id, insight.title);
  const rawHeadline = (insight.cardHeadline ?? '').trim();
  const detail =
    stripLiveMarketingCopy(insight.cardSummary ?? '') ||
    stripLiveMarketingCopy(rawHeadline);
  const sources = deriveSourcesFromTables(insight.ddkTables);

  if (insight.dataSource === 'directory') {
    return {
      topicLabel,
      heading,
      detail,
      sourceAndPeriod: sources.join(', '),
    };
  }

  const period = extractExplicitPeriod(
    `${rawHeadline} ${insight.cardSummary ?? ''}`
  );

  const parts: string[] = [];
  if (sources.length > 0) parts.push(sources.join(', '));
  if (period) {
    parts.push(period);
  } else if (insight.updatedDate) {
    parts.push(`Catalog updated ${formatReadableDate(insight.updatedDate)}`);
  }

  return {
    topicLabel,
    heading,
    detail,
    sourceAndPeriod: parts.join(' · '),
  };
}

/**
 * Extracts a leading dataset/table identifier from an internal technical note
 * (e.g. "senate_disclosure_transactions · filing year 2025") so UI captions can
 * display its plain-English source name.
 */
export function extractSourceTableFromNote(stafferNote?: string): string | null {
  if (!stafferNote) return null;
  const trimmed = stafferNote.trim();
  const first = trimmed.split(/[\s·+,(]+/)[0] ?? '';
  if (
    first &&
    !/^[A-Z]+\(/.test(first) &&
    /[a-z]/.test(first) &&
    (first.includes('_') || first.includes('.') || first.includes('-'))
  ) {
    return first;
  }
  const embedded = trimmed.match(/\b(?:in|from)\s+([a-z][a-z0-9]*(?:[._-][a-z0-9]+)+)\b/i);
  if (embedded?.[1]) {
    return embedded[1];
  }
  return null;
}

/**
 * Formats a concise, honest source-and-date attribution caption for headline figures,
 * charts, and tables (CL-UX-1 UX-56).
 */
export function formatSourceAttributionLine(params: {
  sourceTable?: string | null;
  fallbackSourceTable?: string | null;
  dataDateLabel?: string | null;
  sampledNote?: string | null;
  includePrefix?: boolean;
}): string | null {
  const {
    sourceTable,
    fallbackSourceTable,
    dataDateLabel,
    sampledNote,
    includePrefix = true,
  } = params;
  const rawTable = (sourceTable || fallbackSourceTable || '').trim();
  const sourceName = rawTable ? formatHumanSourceTableName(rawTable) : '';
  const parts: string[] = [];
  if (sourceName) {
    parts.push(includePrefix ? `Source: ${sourceName}` : sourceName);
  }
  if (dataDateLabel?.trim()) {
    parts.push(dataDateLabel.trim());
  }
  if (sampledNote?.trim()) {
    parts.push(sampledNote.trim());
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

const ACTIVITY_TYPE_BY_TABLE: Record<string, string> = {
  oira_reviews: 'OIRA review',
  fcc_filings: 'FCC filing',
  executive_order_observations: 'Executive order',
  administration_policy_statements: 'Policy statement',
  court_dockets: 'Court docket',
  scdb_cases: 'Supreme Court',
  senate_disclosure_transactions: 'Senate disclosure',
  fec_legal_matters: 'FEC matter',
  fara_foreign_principals: 'FARA filing',
  gao_recommendations: 'GAO report',
  house_activity_reports: 'Committee report',
};

const ACTIVITY_TYPE_BY_STREAM: Record<Exclude<FeedStream, 'all'>, string> = {
  legislation: 'Legislation',
  rulemaking: 'Rulemaking',
  courts: 'Court filing',
  money: 'Disclosure',
  oversight: 'Oversight',
};

export function formatActivityRowType(
  ddkTable: string | undefined,
  stream: Exclude<FeedStream, 'all'>
): string {
  if (ddkTable && ACTIVITY_TYPE_BY_TABLE[ddkTable]) {
    return ACTIVITY_TYPE_BY_TABLE[ddkTable];
  }
  return ACTIVITY_TYPE_BY_STREAM[stream] ?? 'Record';
}
