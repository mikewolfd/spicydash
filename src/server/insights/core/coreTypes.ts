import type { InsightDashboard } from '../../../types/entities.ts';
import type { DashboardSources } from '../../dashboardSources.ts';
import type { CatalogManifestCache } from '../../manifestService.ts';
import { formatUtcShortDate } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';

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

/** Totals of a month, or of a fiscal year so far, from the Monthly Treasury Statement. */
export interface TreasuryStatementRow {
  report_date?: string | Date | null;
  economic_fiscal_year?: number | string | null;
  period_kind?: string | null;
  period_end?: string | Date | null;
  budget_receipts_usd?: number | string | null;
  budget_outlays_usd?: number | string | null;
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
  registrant_id?: string | null;
  registrant_name?: string | null;
  filing_period?: string | null;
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
  spender_id?: string | null;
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

/** One line of the FEC bulk independent-expenditure file. */
export interface FecIndependentExpenditureRow {
  spender_native_id?: string | null;
  spender_name?: string | null;
  candidate_id?: string | null;
  candidate_name?: string | null;
  support_oppose_code?: string | null;
  amount?: number | string | null;
  report_number?: string | null;
  /** The report that this one replaces, when it is an amendment. */
  previous_report_number?: string | null;
  source_cycle?: number | string | null;
  receipt_date?: string | Date | null;
}

/** A committee's yearly finance report, used to check that a spender really exists. */
export interface FecFinanceReportRow {
  summary_type?: string | null;
  source_cycle?: number | string | null;
  committee_native_id?: string | null;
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

export interface SenateDisclosureReportRow {
  report_id?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  source_url?: string | null;
}

export interface SenateDisclosureTxRow {
  report_id?: string | null;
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

export function formatShortDate(iso: string): string {
  return formatUtcShortDate(iso, iso || 'Undated');
}

const BRACKETED_ACRONYM_RE = /^[("'\u2018\u201c[]+[A-Z0-9&]{2,6}[)"'\u2019\u201d\],.]+$/;

/**
 * Words and given names of two or three letters. Any other short word of an all-capitals name
 * ("RA Capital", "PMI Mgmt.") is taken for initials and stays as filed.
 */
const SHORT_WORDS = new Set(
  `
  abe doe act ada add age aid air ali all am amy an ana and ann apt art as at ave bar bay be bee
  ben big bin bio bob box boy bus by cal cap car che co com con cox ctr cty cut da dan day de
  del dem des dev di do dog don dos dow dr dry du eco el elk elm en end era et eva eye far
  fay fed for fox fun gas gay gem gen geo get go god gov gun gus guy hal hay her hi his ho
  hon hot hub ian ibn ice ida if ike in inc ind inn int ira is its ivy jan jay jeb jet jim job
  joe jon joy jr kai kay ken key kim kit la lab las law le lea lee leo les let liz los lot
  lou low ltd lyn mac mae map mar mas max may me med meg mel men mfg mid min mr mrs ms my
  nam nan nat ned net new no non nor not now oak of off oh oil ola old on one or org ost our
  out owl own pam pan pat pay peg pen per pet pig pit por pro pub ram raw ray rd red rep rev
  rex rio rob rod ron row roy run sal sam san sao sch sea see sen sid sin six sky so sol son
  spa sr st sud sue sum sun sur svc tad tax tea ted ten the tim to tom top toy tri two twp
  ty una und up use val van vet via vic von war way we web wes wet who win you zev zip zoe
`.trim().split(/\s+/)
);

/**
 * Whether one word of an all-capitals name must stay in capitals. The source gives no other
 * hint, so only words that are not ordinary ones qualify: a letter-and-digit name (L3HARRIS),
 * words of two or three letters that are in no word list, words without a vowel (BGR, SLF), and
 * short ones set in brackets or quotes ('UDP').
 */
function isAcronymToken(token: string): boolean {
  if (BRACKETED_ACRONYM_RE.test(token)) return true;
  const core = token.replace(/^[^A-Z0-9]+|[^A-Z0-9]+$/g, '');
  // "L3HARRIS" and "3M" are names; "1ST" and "20TH" are not.
  if (/\d/.test(core)) return /[A-Z]/.test(core) && !/^\d+(?:ST|ND|RD|TH|S)$/.test(core);
  const letters = core.replace(/[^A-Z]/g, '');
  if (letters !== core.replace(/[.&]/g, '') || letters.length < 2) return false;
  if (SHORT_WORDS.has(letters.toLowerCase()) || /^(?:MGMT|BLDG|DEPT|CORP|GRP)$/.test(letters)) return false;
  return letters.length <= 3 || (letters.length <= 5 && !/[AEIOUY]/.test(letters));
}

/**
 * Readable form of an organization name. Mixed-case names are kept as filed. A
 * one-word name in capitals is also kept, because nothing says how to case it.
 */
export function titleCaseOrg(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (!cleaned) return 'Name not reported';
  if (cleaned !== cleaned.toUpperCase() || !/[A-Z]/.test(cleaned)) return cleaned;
  if (!cleaned.includes(' ')) return cleaned;
  const sourceTokens = cleaned.split(' ');
  const titled = normalizeDisplayName(cleaned);
  const tokens = titled.split(' ');
  if (tokens.length !== sourceTokens.length) return titled;
  return tokens
    .map((token, i) => (isAcronymToken(sourceTokens[i]) ? sourceTokens[i] : token))
    .join(' ');
}

/** "PAXTON, WARREN KENNETH JR." as "Warren Kenneth Paxton Jr.", the order readers use. */
export function candidateNameInOrder(raw: string): string {
  const [surname, given = ''] = raw.split(',').map((part) => part.trim());
  const suffix = given.match(/\s+((?:jr|sr|ii|iii|iv)\.?)$/i);
  const firstNames = suffix ? given.slice(0, suffix.index) : given;
  return normalizeDisplayName([firstNames, surname, suffix?.[1]].filter(Boolean).join(' '));
}

/** General issue areas, worded as on the Senate and House lobbying report form. */
export const LDA_ISSUE_LABELS: Record<string, string> = {
  AGR: 'Agriculture',
  AVI: 'Aviation/Airlines/Airports',
  BAN: 'Banking',
  BUD: 'Budget/Appropriations',
  COM: 'Communications/Broadcasting/Radio/TV',
  CPI: 'Computer Industry',
  CPT: 'Copyright/Patent/Trademark',
  CSP: 'Consumer Issues/Safety/Products',
  DEF: 'Defense',
  EDU: 'Education',
  ENG: 'Energy/Nuclear',
  ENV: 'Environment/Superfund',
  FIN: 'Financial Institutions/Investments/Securities',
  FOR: 'Foreign Relations',
  FUE: 'Fuel/Gas/Oil',
  GOV: 'Government Issues',
  HCR: 'Health Issues',
  HOM: 'Homeland Security',
  HOU: 'Housing',
  IMM: 'Immigration',
  INS: 'Insurance',
  LBR: 'Labor Issues/Antitrust/Workplace',
  MAN: 'Manufacturing',
  MMM: 'Medicare/Medicaid',
  NAT: 'Natural Resources',
  PHA: 'Pharmacy',
  RET: 'Retirement',
  SCI: 'Science/Technology',
  SMB: 'Small Business',
  TAX: 'Taxation/Internal Revenue Code',
  TEC: 'Telecommunications',
  TRA: 'Transportation',
  TRD: 'Trade (domestic/foreign)',
  VET: 'Veterans',
};

export function cleanDrugBrand(raw: string): string {
  return raw
    .replace(/\*+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
