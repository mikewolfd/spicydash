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

export interface SenateDisclosureTxRow {
  filing_year?: number | bigint | string | null;
  transaction_date?: string | Date | null;
  owner?: string | null;
  ticker?: string | null;
  asset_name?: string | null;
  transaction_type?: string | null;
  amount_raw?: string | null;
  amount_lower_usd?: number | string | null;
  amount_upper_usd?: number | string | null;
}

export interface HouseDisclosureReportRow {
  extraction_status?: string | null;
  index_year?: number | bigint | string | null;
  transaction_count?: number | bigint | string | null;
  filer_name_raw?: string | null;
  state_district_raw?: string | null;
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

export function toNum(v: unknown): number {
  if (v == null || v === '') return 0;
  if (typeof v === 'bigint') return Number(v);
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function toIsoDate(v: string | Date | null | undefined): string {
  if (!v) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).slice(0, 10);
}

export function formatShortDate(iso: string): string {
  if (!iso || iso.length < 10) return iso || 'Recent';
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function titleCaseOrg(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (!cleaned) return 'Unknown organization';
  const isAllCaps = cleaned === cleaned.toUpperCase() && /[A-Z]/.test(cleaned);
  if (!isAllCaps) return cleaned;
  const keepUpper = new Set([
    'U.S.', 'U.S.A.', 'USA', 'PAC', 'LLC', 'INC', 'INC.', 'LLP', 'LP',
    'CORP', 'CORP.', 'IRS', 'EPA', 'FTC', 'FDA', 'FAA', 'FCC', 'FERC',
    'DOE', 'DOD', 'DHS', 'HHS', 'CMS', 'SMP', 'GOP', 'DNC', 'RNC',
    'AFL-CIO', 'NRA', 'AARP', 'AI',
  ]);
  const lowerWords = new Set([
    'of', 'and', 'for', 'the', 'in', 'on', 'to', 'at', 'by', 'a', 'an',
  ]);
  return cleaned
    .split(' ')
    .map((word, idx) => {
      const upper = word.toUpperCase();
      if (keepUpper.has(upper)) return upper;
      const lower = word.toLowerCase();
      if (idx > 0 && lowerWords.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

export const LDA_ISSUE_LABELS: Record<string, string> = {
  TAX: 'Taxation and IRS policy',
  BUD: 'Federal budget and appropriations',
  TRD: 'Trade and tariffs',
  HCR: 'Healthcare and pharmaceuticals',
  DEF: 'Defense and national security',
  ENG: 'Energy and nuclear power',
  FIN: 'Banking and financial services',
  MMM: 'Medicare and Medicaid',
  TEC: 'Telecom and technology',
  ENV: 'Environment and Superfund',
  TRA: 'Transportation and infrastructure',
  COM: 'Communications and media',
  AGR: 'Agriculture and food',
  EDU: 'Education policy',
  NAT: 'Natural resources and public lands',
  CPT: 'Copyright and intellectual property',
  IMM: 'Immigration',
  LBR: 'Labor and workplace rules',
  SCI: 'Science and AI research',
  GOV: 'Government contracting',
};

export function cleanDrugBrand(raw: string): string {
  return raw
    .replace(/\*+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
