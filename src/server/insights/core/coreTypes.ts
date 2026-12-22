import type { InsightDashboard } from '../../../types/entities.ts';
import type { DashboardSources } from '../../dashboardSources.ts';
import type { CatalogManifestCache } from '../../manifestService.ts';

export const CORE_INSIGHT_IDS = [
  'insight-budget',
  'insight-money-influence',
  'insight-rulemaking',
  'insight-healthcare',
  'insight-revolving-door',
  'insight-scorecards',
] as const;

export type CoreInsightId = (typeof CORE_INSIGHT_IDS)[number];

export interface LiveBuildContext {
  releaseId: string;
  releaseShortId: string;
  updatedDate: string;
  tableRowCounts: Record<string, number>;
}

export interface CoreInsightLoaderContext {
  base: InsightDashboard;
  manifest: CatalogManifestCache;
  sources: DashboardSources;
  ctx: LiveBuildContext;
  read: <T>(table: string, columns: string[]) => Promise<T[]>;
}

export type CoreInsightLoader = (
  loaderCtx: CoreInsightLoaderContext
) => Promise<InsightDashboard>;

export interface CboEvalActualRow {
  component?: string | null;
  category?: string | null;
  subcategory?: string | null;
  fiscal_year?: number | bigint | string | null;
  actual_value_billions?: number | string | null;
  gdp_billions?: number | string | null;
}

export interface CboHistoricalBudgetRow {
  vintage?: string | null;
  date?: string | null;
  variable?: string | null;
  value?: number | string | null;
  unit?: string | null;
  category?: string | null;
}

export interface TreasuryDebtRow {
  record_date?: string | Date | null;
  total_debt_usd?: number | string | null;
  public_debt_usd?: number | string | null;
}

export interface CboCostEstimateRow {
  bill_id?: string | null;
  congress?: string | number | null;
  pub_date?: string | Date | null;
  title?: string | null;
  description?: string | null;
  report_citation_count?: number | bigint | null;
}

export interface LobbyQuarterlyRow {
  client_name?: string | null;
  registrant_name?: string | null;
  filing_year?: number | bigint | string | null;
  selection_status?: string | null;
  income?: number | string | null;
  expenses?: number | string | null;
}

export interface LobbyIssueRow {
  issue_code?: string | null;
  income?: number | string | null;
  expenses?: number | string | null;
  period_start?: string | Date | null;
}

export interface FecOutsideSpenderRow {
  spender_name?: string | null;
  candidate_name?: string | null;
  support_oppose?: string | null;
  total?: number | string | null;
  source_cycle?: number | string | null;
  reported_transaction_count?: number | bigint | null;
}

export interface FecOutsideProfileRow {
  candidate_id?: string | null;
  candidate_name?: string | null;
  support_oppose?: string | null;
  total?: number | string | null;
  source_cycle?: number | string | null;
}

export interface OiraReviewRow {
  rin?: string | null;
  agency_code?: string | null;
  agency_name?: string | null;
  title?: string | null;
  stage?: string | null;
  review_status?: string | null;
  received_date?: string | Date | null;
  review_days?: number | bigint | string | null;
  economically_significant?: boolean | string | null;
  major?: boolean | string | null;
}

export interface OiraMeetingRow {
  meeting_date?: string | Date | null;
  meeting_status?: string | null;
  rin?: string | null;
  agency_code?: string | null;
  requestor_organization?: string | null;
}

export interface AgencyLifecycleStatRow {
  agency_code?: string | null;
  stratum?: string | null;
  rules?: number | bigint | null;
  finals?: number | bigint | null;
  median_days?: number | bigint | null;
}

export interface CmsPartDRow {
  benefit_year?: number | bigint | string | null;
  brand_name?: string | null;
  generic_name?: string | null;
  manufacturer_name?: string | null;
  aggregation_level?: string | null;
  total_spending_usd?: number | string | null;
  beneficiaries?: number | bigint | string | null;
  spending_per_beneficiary_usd?: number | string | null;
}

export interface CmsPartBRow {
  benefit_year?: number | bigint | string | null;
  brand_name?: string | null;
  generic_name?: string | null;
  hcpcs_code?: string | null;
  total_spending_usd?: number | string | null;
  beneficiaries?: number | bigint | string | null;
  spending_per_beneficiary_usd?: number | string | null;
}

export interface CmsMedicaidRow {
  benefit_year?: number | bigint | string | null;
  brand_name?: string | null;
  generic_name?: string | null;
  aggregation_level?: string | null;
  total_spending_usd?: number | string | null;
}

export interface HospitalCostReportRow {
  ccn?: string | null;
  cohort_year?: number | bigint | string | null;
}

export interface HospitalMeasureRow {
  ccn?: string | null;
  measure?: string | null;
  value?: number | string | null;
}

export interface PersonIdentityDecisionRow {
  decision?: string | null;
  stated_name?: string | null;
  stated_org?: string | null;
  relation?: string | null;
  role?: string | null;
  decided_at?: string | Date | null;
  external_native_id?: string | null;
  as_of?: string | Date | null;
  witness_key?: string | null;
  witness_key_current?: string | null;
  lda_lobbyist_id?: string | null;
  occasion?: string | null;
  chamber?: string | null;
  witness_name?: string | null;
  witness_org?: string | null;
  witness_position?: string | null;
  witness_package_id?: string | null;
}

export interface ScorecardPublisherRow {
  publisher_id?: string | null;
  name?: string | null;
  abbreviation?: string | null;
}

export interface ScorecardMetaRow {
  scorecard_id?: string | null;
  publisher_id?: string | null;
  publisher_name_text?: string | null;
  title?: string | null;
  congress_text?: string | null;
  year_text?: string | null;
}

export interface ScorecardRatingRow {
  scorecard_id?: string | null;
  metric_id?: string | null;
  publisher_member_key?: string | null;
  value_number?: number | string | null;
}

export interface ScorecardLinkRow {
  resolution_status?: string | null;
  scorecard_id?: string | null;
  publisher_member_key?: string | null;
  bioguide_id?: string | null;
}

export interface ScorecardComparisonRow {
  vote_id?: string | null;
  scorecard_id?: string | null;
  comparison_status?: string | null;
}

export interface MemberRow {
  roster?: string | null;
  bioguide_id?: string | null;
  name_official_full?: string | null;
  name_first?: string | null;
  name_last?: string | null;
  current_term_type?: string | null;
  current_term_state?: string | null;
  current_term_party?: string | null;
  current_term_district?: number | string | null;
}

export function cleanDrugBrand(raw: string): string {
  return raw
    .replace(/\*+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
