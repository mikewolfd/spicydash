import { findAgencyRecord, type AgencyLookupCandidate } from '../utils/federalAgencyProfile.ts';
import type { CivicDestination } from '../types/civic.ts';
import type {
  BubblePoint,
  ComparisonPoint,
  CoverageCardItem,
  DataTableRow,
  DumbbellItem,
  InsightDashboard,
  RankedBarItem,
  RangeBarItem,
  ScorecardItem,
  StackedSplitItem,
  ThresholdBarItem,
} from '../types/civic.ts';
import {
  computeDaysSince,
  computeDumbbellSpan,
  computeYoYPercent,
} from '../utils/chartMath.ts';
import { formatRowCount, formatUsdCompact } from '../utils/formatters.ts';
import { composeCongressBillUrl } from '../utils/officialUrlComposer.ts';

export interface LiveBuildContext {
  releaseId: string;
  releaseShortId: string;
  updatedDate: string;
  tableRowCounts: Record<string, number>;
}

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
  // Live spicyentities.witness_appearance_decisions + congressional-tech.witnesses join fields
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
  scorecard_id?: string | null;
  publisher_member_key?: string | null;
  bioguide_id?: string | null;
}

export interface ScorecardComparisonRow {
  scorecard_id?: string | null;
  comparison_status?: string | null;
}

export interface MemberRow {
  bioguide_id?: string | null;
  name_official_full?: string | null;
  name_first?: string | null;
  name_last?: string | null;
  current_term_type?: string | null;
  current_term_state?: string | null;
  current_term_party?: string | null;
  current_term_district?: number | string | null;
}

const US_HOUSEHOLDS = 132_000_000;

function toNum(v: unknown): number {
  if (v == null || v === '') return 0;
  if (typeof v === 'bigint') return Number(v);
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function toIsoDate(v: string | Date | null | undefined): string {
  if (!v) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).slice(0, 10);
}

function formatShortDate(iso: string): string {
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

function titleCaseOrg(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (!cleaned) return 'Unknown Organization';
  const isAllCaps = cleaned === cleaned.toUpperCase() && /[A-Z]/.test(cleaned);
  if (!isAllCaps) return cleaned;
  const keepUpper = new Set(['U.S.', 'U.S.A.', 'USA', 'PAC', 'LLC', 'INC', 'INC.', 'LLP', 'LP', 'CORP', 'CORP.', 'IRS', 'EPA', 'FTC', 'FDA', 'FAA', 'FCC', 'FERC', 'DOE', 'DOD', 'DHS', 'HHS', 'CMS', 'SMP', 'GOP', 'DNC', 'RNC', 'AFL-CIO', 'NRA', 'AARP', 'AI']);
  const lowerWords = new Set(['of', 'and', 'for', 'the', 'in', 'on', 'to', 'at', 'by', 'a', 'an']);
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

function truncateText(text: string, maxLen: number): string {
  const clean = text.trim().replace(/\s+/g, ' ');
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}...`;
}

const LDA_ISSUE_LABELS: Record<string, string> = {
  TAX: 'Taxation & IRS Policy',
  BUD: 'Federal Budget & Appropriations',
  TRD: 'Trade & Tariffs',
  HCR: 'Healthcare & Pharmaceuticals',
  DEF: 'Defense & National Security',
  ENG: 'Energy & Nuclear Power',
  FIN: 'Banking & Financial Services',
  MMM: 'Medicare & Medicaid',
  TEC: 'Telecom & Technology',
  ENV: 'Environment & Superfund',
  TRA: 'Transportation & Infrastructure',
  COM: 'Communications & Media',
  AGR: 'Agriculture & Food',
  EDU: 'Education Policy',
  NAT: 'Natural Resources & Public Lands',
  CPT: 'Copyright & Intellectual Property',
  IMM: 'Immigration',
  LBR: 'Labor & Workplace Rules',
  SCI: 'Science & AI Research',
  GOV: 'Government Contracting',
};

const DRUG_MANUFACTURER_DISPLAY: Record<string, string> = {
  'bms primarycare': 'Bristol Myers Squibb / Pfizer',
  'boehringer ing.': 'Boehringer Ingelheim / Eli Lilly',
  'novo nordisk': 'Novo Nordisk',
  'eli lilly & co.': 'Eli Lilly',
  'janssen pharm.': 'Janssen (Johnson & Johnson)',
  'janssen biotech': 'Janssen (Johnson & Johnson)',
  'abbvie us llc': 'AbbVie',
  'sanofi-aventis': 'Sanofi / Regeneron',
  'regeneron pharm': 'Regeneron',
  'astrazeneca': 'AstraZeneca',
  'gilead sciences': 'Gilead Sciences',
  'merck sharp & d': 'Merck',
  'amgen': 'Amgen',
  'vertex pharmace': 'Vertex Pharmaceuticals',
  'pfizer us pharm': 'Pfizer',
  'novartis': 'Novartis',
};

const PART_B_KNOWN_MAKERS: Record<string, string> = {
  keytruda: 'Merck',
  'darzalex faspro': 'Janssen (Johnson & Johnson)',
  prolia: 'Amgen',
  eylea: 'Regeneron',
  'eylea hd': 'Regeneron',
  opdivo: 'Bristol Myers Squibb',
  ocrevus: 'Genentech (Roche)',
  vabysmo: 'Genentech (Roche)',
  'tecentriq': 'Genentech (Roche)',
  'imfinzi': 'AstraZeneca',
  'padcev': 'Astellas / Pfizer',
  'enhertu': 'Daiichi Sankyo / AstraZeneca',
};

function cleanDrugBrand(raw: string): string {
  return raw
    .replace(/\*+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeManufacturer(raw: string | null | undefined, brand: string): string {
  const cleaned = (raw ?? '').trim();
  if (cleaned && cleaned.toLowerCase() !== 'overall') {
    const mapped = DRUG_MANUFACTURER_DISPLAY[cleaned.toLowerCase()];
    if (mapped) return mapped;
    return cleaned;
  }
  const byBrand = PART_B_KNOWN_MAKERS[cleanDrugBrand(brand).toLowerCase()];
  return byBrand ?? 'CMS Reported Brand';
}

// ---------------------------------------------------------------------------
// 1. FEDERAL BUDGET, DEBT & CBO HISTORY
// ---------------------------------------------------------------------------
export function buildBudgetInsight(
  base: InsightDashboard,
  evalActuals: CboEvalActualRow[],
  debtObs: TreasuryDebtRow[],
  costEstimates: CboCostEstimateRow[],
  ctx: LiveBuildContext,
  historicalBudget: CboHistoricalBudgetRow[] = []
): InsightDashboard {
  interface FyBudgetEntry {
    outlayTotal: number;
    mandatory: number;
    socialSecurity: number;
    medicare: number;
    medicaid: number;
    otherMandatory: number;
    discretionary: number;
    defense: number;
    nondefense: number;
    netInterest: number;
    revenueTotal: number;
    deficit: number;
    deficitPctGdp: number | null;
    gdp: number;
    indivTax: number;
    payrollTax: number;
    corpTax: number;
    customsTax: number;
  }

  const makeEntry = (): FyBudgetEntry => ({
    outlayTotal: 0,
    mandatory: 0,
    socialSecurity: 0,
    medicare: 0,
    medicaid: 0,
    otherMandatory: 0,
    discretionary: 0,
    defense: 0,
    nondefense: 0,
    netInterest: 0,
    revenueTotal: 0,
    deficit: 0,
    deficitPctGdp: null,
    gdp: 0,
    indivTax: 0,
    payrollTax: 0,
    corpTax: 0,
    customsTax: 0,
  });

  const byFy = new Map<number, FyBudgetEntry>();
  let usedHistoricalBudget = false;
  let activeVintage = '';

  if (historicalBudget.length > 0) {
    const vintages = [
      ...new Set(
        historicalBudget
          .map((r) => String(r.vintage ?? '').trim())
          .filter(Boolean)
      ),
    ].sort();
    activeVintage = vintages[vintages.length - 1] ?? '';

    for (const r of historicalBudget) {
      if (activeVintage && String(r.vintage ?? '').trim() !== activeVintage) {
        continue;
      }
      const dateStr = String(r.date ?? '').trim();
      const fyMatch = dateStr.match(/^FY(\d{4})$/i);
      if (!fyMatch) continue;
      const fy = Number(fyMatch[1]);
      if (fy < 1990) continue;

      const unit = String(r.unit ?? '').trim().toLowerCase();
      const variable = String(r.variable ?? '').trim().toLowerCase();
      const val = toNum(r.value);

      let entry = byFy.get(fy);
      if (!entry) {
        entry = makeEntry();
        byFy.set(fy, entry);
      }

      if (unit === 'percent_of_gdp') {
        if (variable === 'deficit_total') {
          entry.deficitPctGdp = Math.abs(val);
        }
        continue;
      }

      if (unit !== 'billions_of_dollars') continue;

      if (variable === 'outlays') entry.outlayTotal = val;
      else if (variable === 'revenues') entry.revenueTotal = val;
      else if (variable === 'deficit_total') entry.deficit = Math.abs(val);
      else if (variable === 'outlays_net_interest') entry.netInterest = val;
      else if (variable === 'mand_total') entry.mandatory = val;
      else if (variable === 'mand_social_security') entry.socialSecurity = val;
      else if (variable === 'mand_medicare') entry.medicare = val;
      else if (variable === 'mand_medicaid') entry.medicaid = val;
      else if (variable === 'disc_total') entry.discretionary = val;
      else if (variable === 'disc_defense') entry.defense = val;
      else if (variable === 'disc_nondefense') entry.nondefense = val;
      else if (variable === 'rev_individual_income') entry.indivTax = val;
      else if (variable === 'rev_payroll') entry.payrollTax = val;
      else if (variable === 'rev_corporate_income') entry.corpTax = val;
      else if (variable === 'rev_customs') entry.customsTax = val;
    }

    const histComplete = [...byFy.values()].some(
      (v) => v.outlayTotal > 0 && v.revenueTotal > 0
    );
    if (histComplete) {
      usedHistoricalBudget = true;
    } else {
      byFy.clear();
    }
  }

  if (!usedHistoricalBudget) {
    for (const r of evalActuals) {
      const fy = Math.round(toNum(r.fiscal_year));
      if (fy < 1990) continue;

      let entry = byFy.get(fy);
      if (!entry) {
        entry = makeEntry();
        byFy.set(fy, entry);
      }

      const val = toNum(r.actual_value_billions);
      const gdp = toNum(r.gdp_billions);
      if (gdp > entry.gdp) entry.gdp = gdp;

      const comp = String(r.component ?? '').trim();
      const cat = String(r.category ?? '').trim();
      const sub = String(r.subcategory ?? '').trim();

      if (comp === 'outlay' && cat === 'Total' && sub === 'Total') entry.outlayTotal = val;
      else if (comp === 'outlay' && cat === 'Mandatory' && (sub === 'Total Mandatory' || sub === 'Total')) entry.mandatory = val;
      else if (comp === 'outlay' && sub === 'Social Security') entry.socialSecurity = val;
      else if (comp === 'outlay' && sub === 'Medicare') entry.medicare = val;
      else if (comp === 'outlay' && sub === 'Medicaid') entry.medicaid = val;
      else if (comp === 'outlay' && sub === 'Other Mandatory') entry.otherMandatory = val;
      else if (comp === 'outlay' && cat === 'Discretionary' && (sub === 'Total Discretionary' || sub === 'Total')) entry.discretionary = val;
      else if (comp === 'outlay' && sub === 'Defense Discretionary') entry.defense = val;
      else if (comp === 'outlay' && sub === 'Nondefense Discretionary') entry.nondefense = val;
      else if (comp === 'outlay' && cat === 'Net Interest') entry.netInterest = val;
      else if (comp === 'revenue' && cat === 'Total' && sub === 'Total') entry.revenueTotal = val;
      else if (comp === 'deficit' && cat === 'Total') entry.deficit = Math.abs(val);
      else if (comp === 'revenue' && cat === 'Individual Income Taxes') entry.indivTax = val;
      else if (comp === 'revenue' && cat === 'Payroll Taxes') entry.payrollTax = val;
      else if (comp === 'revenue' && cat === 'Corporate Income Taxes') entry.corpTax = val;
      else if (comp === 'revenue' && cat === 'Customs Duties') entry.customsTax = val;
    }
  }

  const completeYears = [...byFy.entries()]
    .filter(([, v]) => v.outlayTotal > 0 && v.revenueTotal > 0)
    .sort((a, b) => a[0] - b[0]);

  if (completeYears.length === 0) return base;

  const [latestFy, latest] = completeYears[completeYears.length - 1];
  const recent5 = completeYears.slice(-5);
  const cboSourceTable = usedHistoricalBudget
    ? 'cbo_historical_budget'
    : 'cbo_eval_actuals';
  const cboVintageNote = activeVintage
    ? `CBO historical budget (vintage ${activeVintage}, FY ${latestFy} actuals)`
    : `CBO historical actuals (FY ${latestFy})`;

  const sortedDebt = [...debtObs]
    .filter((d) => toNum(d.total_debt_usd) > 0)
    .sort((a, b) => toIsoDate(b.record_date).localeCompare(toIsoDate(a.record_date)));
  const latestDebt = sortedDebt[0];
  const totalDebtUsd = latestDebt ? toNum(latestDebt.total_debt_usd) : 0;
  const publicDebtUsd = latestDebt ? toNum(latestDebt.public_debt_usd) : 0;
  const debtDateIso = latestDebt ? toIsoDate(latestDebt.record_date) : '';
  const debtDateStr = debtDateIso ? formatShortDate(debtDateIso) : ctx.updatedDate;

  const outlaysUsd = latest.outlayTotal * 1e9;
  const revUsd = latest.revenueTotal * 1e9;
  const deficitUsd =
    (latest.deficit > 0
      ? latest.deficit
      : Math.max(0, latest.outlayTotal - latest.revenueTotal)) * 1e9;
  const interestUsd = latest.netInterest * 1e9;
  const mandatoryUsd = latest.mandatory * 1e9;
  const discUsd = latest.discretionary * 1e9;
  const ssUsd = latest.socialSecurity * 1e9;
  const medicareUsd = latest.medicare * 1e9;
  const medicaidUsd = latest.medicaid * 1e9;
  const defenseUsd = latest.defense * 1e9;
  const nondefenseUsd = latest.nondefense * 1e9;
  const payrollTaxUsd = latest.payrollTax * 1e9;
  const earnedBenefitsB = latest.socialSecurity + latest.medicare;
  const earnedBenefitsUsd = earnedBenefitsB * 1e9;
  const medicaidAndOtherMandB = Math.max(0, latest.mandatory - earnedBenefitsB);
  const medicaidAndOtherMandUsd = medicaidAndOtherMandB * 1e9;
  const hasFullSplit =
    latest.socialSecurity > 0 &&
    latest.medicare > 0 &&
    latest.defense > 0 &&
    latest.nondefense > 0;

  const deficitPctGdpStr =
    latest.deficitPctGdp != null
      ? `${latest.deficitPctGdp.toFixed(1)}% GDP`
      : latest.gdp > 0
        ? `${((deficitUsd / 1e9 / latest.gdp) * 100).toFixed(1)}% GDP`
        : '';
  const mandPct = Math.round((latest.mandatory / latest.outlayTotal) * 100);
  const ssPct = Math.round((latest.socialSecurity / latest.outlayTotal) * 100);
  const medicarePct = Math.round((latest.medicare / latest.outlayTotal) * 100);
  const earnedBenefitsPct = Math.round((earnedBenefitsB / latest.outlayTotal) * 100);
  const medicaidOtherPct = Math.max(
    0,
    Math.round((medicaidAndOtherMandB / latest.outlayTotal) * 100)
  );
  const discPct = Math.round((latest.discretionary / latest.outlayTotal) * 100);
  const defensePct = Math.round((latest.defense / latest.outlayTotal) * 100);
  const nondefensePct = Math.round((latest.nondefense / latest.outlayTotal) * 100);
  const intPct = Math.round((latest.netInterest / latest.outlayTotal) * 100);

  const indivPct =
    latest.revenueTotal > 0 ? Math.round((latest.indivTax / latest.revenueTotal) * 100) : 0;
  const payrollPct =
    latest.revenueTotal > 0 ? Math.round((latest.payrollTax / latest.revenueTotal) * 100) : 0;
  const corpPct =
    latest.revenueTotal > 0 ? Math.round((latest.corpTax / latest.revenueTotal) * 100) : 0;

  const perHouseholdOutlay = Math.round(outlaysUsd / US_HOUSEHOLDS / 1000);
  const perHouseholdRev = Math.round(revUsd / US_HOUSEHOLDS / 1000);

  const chartPoints: ComparisonPoint[] = recent5.map(([fy, row], idx) => {
    const defB =
      row.deficit > 0 ? row.deficit : Math.max(0, row.outlayTotal - row.revenueTotal);
    const gdpPct =
      row.deficitPctGdp != null
        ? `${row.deficitPctGdp.toFixed(1)}% GDP`
        : row.gdp > 0
          ? `${((defB / row.gdp) * 100).toFixed(1)}% GDP`
          : '';
    const prevRow = idx > 0 ? recent5[idx - 1][1] : null;
    const yoy = prevRow ? computeYoYPercent(row.outlayTotal, prevRow.outlayTotal) : null;
    const yoyLabel =
      yoy != null ? `${yoy >= 0 ? '+' : ''}${yoy.toFixed(1)}% YoY` : gdpPct || `FY ${fy}`;

    return {
      label: `FY ${fy}`,
      callout: yoyLabel,
      meta: `Deficit ${formatUsdCompact(defB * 1e9)}${gdpPct ? ` (${gdpPct})` : ''}`,
      primaryValue: Number((row.outlayTotal / 1000).toFixed(2)),
      primaryLabel: `${formatUsdCompact(row.outlayTotal * 1e9)} outlays`,
      secondaryValue: Number((row.revenueTotal / 1000).toFixed(2)),
      secondaryLabel: `${formatUsdCompact(row.revenueTotal * 1e9)} revenue`,
      lineValue: Number((defB / 1000).toFixed(2)),
      lineLabel: `-${formatUsdCompact(defB * 1e9)}`,
      note: `Mandatory ${formatUsdCompact(row.mandatory * 1e9)} · Discretionary ${formatUsdCompact(row.discretionary * 1e9)} · Net interest ${formatUsdCompact(row.netInterest * 1e9)}.`,
    };
  });

  const sortedBills = [...costEstimates]
    .filter((b) => b.title && b.pub_date)
    .sort((a, b) => toIsoDate(b.pub_date).localeCompare(toIsoDate(a.pub_date)))
    .slice(0, 6);

  const billRows: DataTableRow[] = sortedBills.map((b, idx) => {
    const pubIso = toIsoDate(b.pub_date);
    const titleStr = String(b.title ?? '').trim();
    const descStr = truncateText(String(b.description ?? 'CBO cost estimate'), 110);
    const descLower = descStr.toLowerCase();
    const cites = Math.round(toNum(b.report_citation_count));
    const stageTone: 'forest' | 'teal' | 'marigold' | 'neutral' =
      descLower.includes('enacted') || descLower.includes('public law')
        ? 'forest'
        : descLower.includes('passed')
          ? 'teal'
          : descLower.includes('ordered reported') || descLower.includes('committee')
            ? 'marigold'
            : 'neutral';
    const stageTag =
      descLower.includes('enacted') || descLower.includes('public law')
        ? 'Enacted law'
        : descLower.includes('passed')
          ? 'Passed chamber'
          : descLower.includes('ordered reported')
            ? 'Committee reported'
            : cites > 0
              ? `${cites} report citation${cites === 1 ? '' : 's'}`
              : 'CBO estimate';

    const congressUrl =
      (b.bill_id ? composeCongressBillUrl(b.bill_id, b.congress) : null) ??
      composeCongressBillUrl(titleStr, b.congress);

    return {
      id: `live-cbo-${idx}`,
      cells: {
        bill: truncateText(titleStr, 66),
        stage: descStr,
        congress: b.congress ? `${b.congress}th` : 'Recent',
        published: formatShortDate(pubIso),
      },
      cellHrefs: congressUrl
        ? {
            bill: {
              url: congressUrl.url,
              label: congressUrl.label,
              external: true,
            },
          }
        : undefined,
      sortValues: {
        published: pubIso,
        congress: toNum(b.congress),
      },
      inlineVisuals: {
        stage: { kind: 'stance', stanceLabel: stageTag, tone: stageTone },
      },
      stafferNote: `bill_id ${b.bill_id ?? 'N/A'} · ${cites} committee report citation${cites === 1 ? '' : 's'}`,
    };
  });

  const debtLabel = totalDebtUsd > 0 ? formatUsdCompact(totalDebtUsd) : 'Unavailable';
  const hasDebt = totalDebtUsd > 0;

  const spendingItems = hasFullSplit
    ? [
        {
          label: 'Social Security (mandatory)',
          destination: { kind: 'archetype', archetype: 'atlas-concept', key: 'Social Security' } as const,
          amountUsd: ssUsd,
          sharePct: ssPct,
          sourceLabel: `Earned benefits funded by payroll taxes${payrollTaxUsd > 0 ? ` (FY ${latestFy} payroll tax receipts: ${formatUsdCompact(payrollTaxUsd)})` : ''}.`,
          filingRef: `${cboSourceTable} · FY${latestFy} · Social Security`,
        },
        {
          label: 'Medicare (mandatory)',
          destination: { kind: 'archetype', archetype: 'atlas-concept', key: 'Medicare' } as const,
          amountUsd: medicareUsd,
          sharePct: medicarePct,
          sourceLabel:
            'Hospital care (Part A) via payroll taxes; Part B and Part D via premiums and general revenues.',
          filingRef: `${cboSourceTable} · FY${latestFy} · Medicare`,
        },
        {
          label: 'Medicaid and other mandatory (net of offsetting receipts)',
          amountUsd: medicaidAndOtherMandUsd,
          sharePct: medicaidOtherPct,
          sourceLabel: `Medicaid (${formatUsdCompact(medicaidUsd)}), income security, veterans benefits, federal retirement, and other mandatory programs net of offsetting receipts.`,
          filingRef: `${cboSourceTable} · FY${latestFy} · Other Mandatory`,
        },
        {
          label: 'National defense (discretionary)',
          amountUsd: defenseUsd,
          sharePct: defensePct,
          sourceLabel: 'Annually appropriated defense spending.',
          filingRef: `${cboSourceTable} · FY${latestFy} · Defense`,
        },
        {
          label: 'Nondefense discretionary',
          amountUsd: nondefenseUsd,
          sharePct: nondefensePct,
          sourceLabel:
            'Annually appropriated civilian agencies, courts, highways, VA healthcare, and research.',
          filingRef: `${cboSourceTable} · FY${latestFy} · Nondefense`,
        },
        {
          label: 'Net interest on federal debt',
          amountUsd: interestUsd,
          sharePct: intPct,
          sourceLabel: hasDebt
            ? `FY ${latestFy} net interest outlays. Separate daily Treasury gross debt stood at ${debtLabel} on ${debtDateStr}.`
            : `FY ${latestFy} net interest outlays.`,
          filingRef: `${cboSourceTable} · FY${latestFy} · Net Interest`,
        },
      ]
    : [
        {
          label: 'Mandatory programs',
          amountUsd: mandatoryUsd,
          sharePct: mandPct,
          sourceLabel: 'Social Security, Medicare, Medicaid, and other standing-law programs.',
          filingRef: `${cboSourceTable} · FY${latestFy} · Mandatory`,
        },
        {
          label: 'Discretionary budgets',
          amountUsd: discUsd,
          sharePct: discPct,
          sourceLabel: 'Defense and civilian agency budgets appropriated annually.',
          filingRef: `${cboSourceTable} · FY${latestFy} · Discretionary`,
        },
        {
          label: 'Net interest on federal debt',
          amountUsd: interestUsd,
          sharePct: intPct,
          sourceLabel: hasDebt
            ? `FY ${latestFy} net interest outlays. Separate daily Treasury gross debt stood at ${debtLabel} on ${debtDateStr}.`
            : `FY ${latestFy} net interest outlays.`,
          filingRef: `${cboSourceTable} · FY${latestFy} · Net Interest`,
        },
      ];

  const baseDdkTables = base.ddkTables.some(
    (t) => t.tableName === 'cbo_historical_budget'
  )
    ? base.ddkTables
    : [
        {
          tableName: 'cbo_historical_budget',
          plainRole:
            'CBO Historical Budget Data (outlays, revenues, deficits, and spending components)',
          filterHint: activeVintage
            ? `WHERE vintage = '${activeVintage}' AND unit = 'billions_of_dollars'`
            : "WHERE unit = 'billions_of_dollars'",
        },
        ...base.ddkTables,
      ];

  return {
    ...base,
    title: 'Federal budget, debt, and CBO history',
    dataSource: 'live',
    releaseId: ctx.releaseId,
    updatedDate: ctx.updatedDate,
    ddkTables: baseDdkTables,
    cardHeadline: `FY ${latestFy} federal spending totaled ${formatUsdCompact(outlaysUsd)}`,
    cardSummary: `CBO historical actuals: ${formatUsdCompact(revUsd)} revenue, ${formatUsdCompact(deficitUsd)} deficit, and ${formatUsdCompact(interestUsd)} net interest in FY ${latestFy}.`,
    cardStats: [
      { label: `FY ${latestFy} Outlays`, value: formatUsdCompact(outlaysUsd) },
      { label: 'Net Interest', value: formatUsdCompact(interestUsd), tone: 'alert' },
      ...(hasDebt ? [{ label: 'National Debt', value: debtLabel }] : []),
    ],
    stackedPreview: hasFullSplit
      ? [
          { label: `${earnedBenefitsPct}% SS & Medicare`, pct: earnedBenefitsPct, color: '#245c3a' },
          { label: `${medicaidOtherPct}% Medicaid & Other`, pct: medicaidOtherPct, color: '#6b9478' },
          { label: `${discPct}% Discretionary`, pct: discPct, color: '#3b6d52' },
          { label: `${intPct}% Interest`, pct: intPct, color: '#9a5b13' },
        ]
      : [
          { label: `${mandPct}% Mandatory`, pct: mandPct, color: '#245c3a' },
          { label: `${discPct}% Discretionary`, pct: discPct, color: '#4d7f5e' },
          { label: `${intPct}% Interest`, pct: intPct, color: '#9a5b13' },
        ],
    plainSummary: `${cboVintageNote}: federal outlays totaled ${formatUsdCompact(outlaysUsd)} (~$${perHouseholdOutlay}K per U.S. household) against ${formatUsdCompact(revUsd)} in revenues (~$${perHouseholdRev}K per household), leaving a ${formatUsdCompact(deficitUsd)} deficit and ${formatUsdCompact(interestUsd)} in net interest.`,
    whyItMatters: hasDebt
      ? `Separate daily Treasury Debt to the Penny data recorded ${debtLabel} in gross federal debt${publicDebtUsd > 0 ? ` (${formatUsdCompact(publicDebtUsd)} held by the public)` : ''} as of ${debtDateStr}.`
      : `Net debt interest reached ${formatUsdCompact(interestUsd)} (${intPct}% of outlays) in FY ${latestFy}.`,
    takeaways: [
      `FY ${latestFy} actual outlays totaled ${formatUsdCompact(outlaysUsd)} against ${formatUsdCompact(revUsd)} in revenues${indivPct > 0 ? ` (${indivPct}% individual income, ${payrollPct}% payroll, ${corpPct}% corporate)` : ''}, leaving a ${formatUsdCompact(deficitUsd)} deficit${deficitPctGdpStr ? ` (${deficitPctGdpStr})` : ''}.`,
      `Net interest totaled ${formatUsdCompact(interestUsd)} (${intPct}% of FY ${latestFy} outlays), while discretionary spending totaled ${formatUsdCompact(discUsd)}.`,
      `Catalog includes ${formatRowCount(costEstimates.length)} published CBO bill cost estimates${hasDebt ? ` alongside daily Treasury debt records through ${debtDateStr}` : ''}.`,
    ],
    stats: [
      {
        label: `FY ${latestFy} outlays`,
        value: formatUsdCompact(outlaysUsd),
        plainNote: `${cboVintageNote}`,
        stafferNote: `${cboSourceTable} · FY${latestFy}`,
      },
      {
        label: `FY ${latestFy} revenue`,
        value: formatUsdCompact(revUsd),
        plainNote: `${formatUsdCompact(deficitUsd)} deficit${deficitPctGdpStr ? ` (${deficitPctGdpStr})` : ''}`,
        stafferNote: `${cboSourceTable} · revenues`,
      },
      {
        label: `FY ${latestFy} net interest`,
        value: formatUsdCompact(interestUsd),
        plainNote: `${intPct}% of FY ${latestFy} outlays`,
        stafferNote: `${cboSourceTable} · net interest`,
      },
      ...(hasDebt
        ? [
            {
              label: 'Treasury gross debt',
              value: debtLabel,
              plainNote: `Daily Debt to the Penny as of ${debtDateStr} (separate from FY ${latestFy} CBO totals)`,
              stafferNote: 'treasury_debt_observations · latest',
            },
          ]
        : []),
    ],
    comparisonChart: {
      id: 'cbo-actual-outlays-vs-revenue',
      variant: 'bar-line-combo',
      title: `Federal outlays, revenue, and annual deficit (FY ${recent5[0][0]} to FY ${latestFy})`,
      subtitle: `${cboVintageNote}. Vertical bars compare annual outlays vs. tax revenue ($T); the line tracks the annual deficit.`,
      primarySeriesName: 'Actual federal outlays ($T)',
      secondarySeriesName: 'Actual tax revenue ($T)',
      lineSeriesName: 'Annual deficit ($T)',
      lineSeriesColor: '#b84434',
      lineAxis: 'same',
      lineUnit: 'usd',
      unit: 'usd',
      sourceTable: cboSourceTable,
      points: chartPoints,
    },
    moneySectionTitle: `FY ${latestFy} spending breakdown (${formatUsdCompact(outlaysUsd)} actual outlays)`,
    moneySectionNote: `${cboVintageNote}. Components use direct CBO actuals.`,
    moneyItems: spendingItems,
    tables: billRows.length
      ? [
          {
            id: 'cbo-recent-cost-estimates',
            title: 'Recent bills scored by CBO',
            subtitle: `Latest published CBO cost estimates (${formatRowCount(costEstimates.length)} scored bills in catalog).`,
            sourceTable: 'cbo_cost_estimates',
            columns: [
              { key: 'bill', label: 'Legislation' },
              { key: 'stage', label: 'Legislative stage' },
              { key: 'congress', label: 'Congress', align: 'right', mono: true },
              { key: 'published', label: 'Published', align: 'right', mono: true },
            ],
            rows: billRows,
          },
        ]
      : [],
  };
}

// ---------------------------------------------------------------------------
// 2. MONEY, LOBBYING & DARK-MONEY LINKS
// ---------------------------------------------------------------------------
export function buildMoneyInsight(
  base: InsightDashboard,
  lobbyQuarterly: LobbyQuarterlyRow[],
  lobbyIssues: LobbyIssueRow[],
  outsideSpenders: FecOutsideSpenderRow[],
  irs527Count: number,
  orgCommitteeCount: number,
  ctx: LiveBuildContext,
  outsideProfiles: FecOutsideProfileRow[] = []
): InsightDashboard {
  const yearCounts = new Map<number, number>();
  for (const r of lobbyQuarterly) {
    const status = String(r.selection_status ?? 'selected').trim().toLowerCase();
    if (status !== 'selected') continue;
    const y = Math.round(toNum(r.filing_year));
    if (y >= 2015) yearCounts.set(y, (yearCounts.get(y) ?? 0) + 1);
  }
  const yearsWithVolume = [...yearCounts.entries()]
    .filter(([, count]) => count >= 50)
    .map(([y]) => y)
    .sort((a, b) => a - b);
  const allLobbyYears = [...yearCounts.keys()].sort((a, b) => a - b);
  const latestYear =
    yearsWithVolume[yearsWithVolume.length - 1] ??
    allLobbyYears[allLobbyYears.length - 1] ??
    0;

  // Overlap policy: NEVER sum reported firm income with in-house expenses because
  // in-house expenses can include fees paid to outside lobbying firms.
  let selectedProfilesCount = 0;
  let unresolvedProfilesCount = 0;
  let totalFirmIncomeUsd = 0;
  let totalInHouseExpensesUsd = 0;

  const inHouseAgg = new Map<string, { expenses: number; filings: number }>();
  const firmIncomeAgg = new Map<string, { income: number; filings: number }>();

  if (latestYear > 0) {
    for (const r of lobbyQuarterly) {
      if (Math.round(toNum(r.filing_year)) !== latestYear) continue;
      const status = String(r.selection_status ?? 'selected').trim().toLowerCase();
      if (status !== 'selected') {
        unresolvedProfilesCount += 1;
        continue;
      }
      selectedProfilesCount += 1;
      const inc = toNum(r.income);
      const exp = toNum(r.expenses);

      if (exp > 0) {
        totalInHouseExpensesUsd += exp;
        const orgName = String(r.client_name ?? r.registrant_name ?? '').trim();
        if (orgName) {
          const cur = inHouseAgg.get(orgName) ?? { expenses: 0, filings: 0 };
          cur.expenses += exp;
          cur.filings += 1;
          inHouseAgg.set(orgName, cur);
        }
      }
      if (inc > 0) {
        totalFirmIncomeUsd += inc;
        const firmName = String(r.registrant_name ?? r.client_name ?? '').trim();
        if (firmName) {
          const cur = firmIncomeAgg.get(firmName) ?? { income: 0, filings: 0 };
          cur.income += inc;
          cur.filings += 1;
          firmIncomeAgg.set(firmName, cur);
        }
      }
    }
  }

  // Issue observations also keep in-house expenses and outside firm income strictly separate.
  const issueAgg = new Map<string, { inHouse: number; firmIncome: number; filings: number }>();
  if (latestYear > 0) {
    const yearPrefix = String(latestYear);
    for (const r of lobbyIssues) {
      if (!toIsoDate(r.period_start).startsWith(yearPrefix)) continue;
      const code = String(r.issue_code ?? '').trim().toUpperCase();
      if (!code) continue;
      const inc = toNum(r.income);
      const exp = toNum(r.expenses);
      if (inc <= 0 && exp <= 0) continue;
      const cur = issueAgg.get(code) ?? { inHouse: 0, firmIncome: 0, filings: 0 };
      if (exp > 0) cur.inHouse += exp;
      if (inc > 0) cur.firmIncome += inc;
      cur.filings += 1;
      issueAgg.set(code, cur);
    }
  }

  // Rank issues by their largest single non-overlapping metric (never by income + expenses).
  const topIssues = [...issueAgg.entries()]
    .sort((a, b) => Math.max(b[1].inHouse, b[1].firmIncome) - Math.max(a[1].inHouse, a[1].firmIncome))
    .slice(0, 6);

  // Group FEC independent expenditures strictly per election cycle (never summing across cycles).
  type CycleSpenderAgg = {
    name: string;
    cycle: string;
    total: number;
    support: number;
    oppose: number;
    other: number;
    topCandidate: string;
    topCandAmt: number;
  };
  const byCycle = new Map<
    string,
    {
      spendersTotalUsd: number;
      positiveSpenderRows: number;
      spenders: Map<string, CycleSpenderAgg>;
      spenderCandidates: Set<string>;
      profilesTotalUsd: number;
      profileCount: number;
      profileCandidates: Set<string>;
    }
  >();
  let skippedNonPositiveRows = 0;

  const ensureCycleBucket = (cycle: string) => {
    let bucket = byCycle.get(cycle);
    if (!bucket) {
      bucket = {
        spendersTotalUsd: 0,
        positiveSpenderRows: 0,
        spenders: new Map<string, CycleSpenderAgg>(),
        spenderCandidates: new Set<string>(),
        profilesTotalUsd: 0,
        profileCount: 0,
        profileCandidates: new Set<string>(),
      };
      byCycle.set(cycle, bucket);
    }
    return bucket;
  };

  for (const p of outsideProfiles) {
    const amt = toNum(p.total);
    if (amt <= 0) {
      skippedNonPositiveRows += 1;
      continue;
    }
    const rawCycle = String(p.source_cycle ?? '').trim();
    const cycleMatch = rawCycle.match(/^(19|20)\d{2}$/);
    const cycle = cycleMatch ? cycleMatch[0] : rawCycle || 'Unspecified';
    const bucket = ensureCycleBucket(cycle);
    bucket.profilesTotalUsd += amt;
    bucket.profileCount += 1;
    const candKey = String(p.candidate_id ?? p.candidate_name ?? '').trim().toLowerCase();
    if (candKey) bucket.profileCandidates.add(candKey);
  }

  for (const r of outsideSpenders) {
    const amt = toNum(r.total);
    if (amt <= 0) {
      skippedNonPositiveRows += 1;
      continue;
    }
    const rawCycle = String(r.source_cycle ?? '').trim();
    const cycleMatch = rawCycle.match(/^(19|20)\d{2}$/);
    const cycle = cycleMatch ? cycleMatch[0] : rawCycle || 'Unspecified';
    const name = String(r.spender_name ?? '').trim();

    const bucket = ensureCycleBucket(cycle);
    bucket.spendersTotalUsd += amt;
    bucket.positiveSpenderRows += 1;
    const candKey = String(r.candidate_name ?? '').trim().toLowerCase();
    if (candKey) bucket.spenderCandidates.add(candKey);

    if (name) {
      const spenderKey = name.toLowerCase();
      const cur = bucket.spenders.get(spenderKey) ?? {
        name,
        cycle,
        total: 0,
        support: 0,
        oppose: 0,
        other: 0,
        topCandidate: '',
        topCandAmt: 0,
      };
      cur.total += amt;
      const postureCode = String(r.support_oppose ?? '').trim().toUpperCase();
      if (postureCode === 'S') cur.support += amt;
      else if (postureCode === 'O') cur.oppose += amt;
      else cur.other += amt;
      if (amt > cur.topCandAmt && r.candidate_name) {
        cur.topCandAmt = amt;
        cur.topCandidate = titleCaseOrg(String(r.candidate_name));
      }
      bucket.spenders.set(spenderKey, cur);
    }
  }

  // Sort cycles descending numerically (e.g. 2026, 2024, 2022), placing 'Unspecified' last
  const availableCycles = [...byCycle.keys()].sort((a, b) => {
    const na = /^\d{4}$/.test(a) ? Number(a) : -1;
    const nb = /^\d{4}$/.test(b) ? Number(b) : -1;
    return nb - na;
  });
  const primaryCycle = availableCycles[0] ?? '';
  const primaryCycleBucket = primaryCycle ? byCycle.get(primaryCycle) : undefined;
  const hasProfileScope = Boolean(primaryCycleBucket && primaryCycleBucket.profileCount > 0);
  const primaryCycleUsd = hasProfileScope
    ? primaryCycleBucket!.profilesTotalUsd
    : primaryCycleBucket?.spendersTotalUsd ?? 0;
  const primaryCycleProfileCount = primaryCycleBucket?.profileCount ?? 0;
  const primaryCycleCandidateCount = hasProfileScope
    ? primaryCycleBucket!.profileCandidates.size
    : primaryCycleBucket?.spenderCandidates.size ?? 0;
  const otherCycles = availableCycles.slice(1);

  const topInHouse = [...inHouseAgg.entries()]
    .sort((a, b) => b[1].expenses - a[1].expenses)
    .slice(0, 6);
  const topFirms = [...firmIncomeAgg.entries()]
    .sort((a, b) => b[1].income - a[1].income)
    .slice(0, 6);
  const topSpenders: CycleSpenderAgg[] = primaryCycleBucket
    ? [...primaryCycleBucket.spenders.values()]
        .sort((a, b) => b.total - a.total)
        .slice(0, 8)
    : [];

  if (
    topIssues.length === 0 &&
    topInHouse.length === 0 &&
    topFirms.length === 0 &&
    topSpenders.length === 0 &&
    primaryCycleUsd <= 0
  ) {
    return base;
  }

  const chartPoints: ComparisonPoint[] = topIssues.map(([code, agg]) => {
    const label = LDA_ISSUE_LABELS[code] ?? `Issue Code ${code}`;
    const inHouseM = Number((agg.inHouse / 1e6).toFixed(1));
    const firmM = Number((agg.firmIncome / 1e6).toFixed(1));
    return {
      label,
      callout: `${formatUsdCompact(agg.inHouse)} expenses · ${formatUsdCompact(agg.firmIncome)} firm income`,
      meta: `${agg.filings.toLocaleString('en-US')} filings · Code ${code}`,
      primaryValue: inHouseM,
      primaryLabel: `${formatUsdCompact(agg.inHouse)} in-house expenses`,
      secondaryValue: firmM,
      secondaryLabel: `${formatUsdCompact(agg.firmIncome)} firm income`,
      note: `Separate issue-tagged metrics across ${agg.filings.toLocaleString('en-US')} Senate LDA reports (in-house expenses can include outside firm fees, and multi-issue filings appear in each tagged issue).`,
    };
  });

  const inHouseRows: DataTableRow[] = topInHouse.map(([name, agg], idx) => ({
    id: `live-lob-exp-${idx}`,
    cells: {
      org: truncateText(titleCaseOrg(name), 52),
      filings: agg.filings.toLocaleString('en-US'),
      expenses: formatUsdCompact(agg.expenses),
    },
    sortValues: { filings: agg.filings, expenses: agg.expenses },
    stafferNote: `lobbying_quarterly_profiles · ${latestYear} selected expenses · raw "${name}"`,
  }));

  const firmRows: DataTableRow[] = topFirms.map(([name, agg], idx) => ({
    id: `live-lob-inc-${idx}`,
    cells: {
      firm: truncateText(titleCaseOrg(name), 52),
      filings: agg.filings.toLocaleString('en-US'),
      income: formatUsdCompact(agg.income),
    },
    sortValues: { filings: agg.filings, income: agg.income },
    stafferNote: `lobbying_quarterly_profiles · ${latestYear} selected firm income · raw "${name}"`,
  }));

  const spenderRows: DataTableRow[] = topSpenders.map((agg, idx) => {
    const labeledTotal = agg.oppose + agg.support;
    const posture =
      labeledTotal === 0
        ? 'Posture unspecified'
        : agg.oppose >= agg.support
          ? `${Math.round((agg.oppose / labeledTotal) * 100)}% oppose`
          : `${Math.round((agg.support / labeledTotal) * 100)}% support`;
    return {
      id: `live-ie-${agg.cycle}-${idx}`,
      cells: {
        pac: truncateText(titleCaseOrg(agg.name), 42),
        cycle: agg.cycle,
        posture,
        topTarget: truncateText(agg.topCandidate || 'Multiple federal races', 34),
        total: formatUsdCompact(agg.total),
      },
      sortValues: { total: agg.total },
      stafferNote: `fec_outside_spending_spenders · ${agg.cycle} cycle · Support ${formatUsdCompact(agg.support)} / Oppose ${formatUsdCompact(agg.oppose)}`,
    };
  });

  const hasInHouse = latestYear > 0 && totalInHouseExpensesUsd > 0;
  const hasFirmIncome = latestYear > 0 && totalFirmIncomeUsd > 0;
  const hasLobby = hasInHouse || hasFirmIncome;
  const hasFecCycle = Boolean(primaryCycle) && primaryCycleUsd > 0;
  const cycleLabel =
    primaryCycle && /^\d{4}$/.test(primaryCycle)
      ? `${primaryCycle} cycle`
      : primaryCycle || 'available FEC records';
  const fecScopeShort =
    hasProfileScope
      ? `${primaryCycleCandidateCount} ${primaryCycleCandidateCount === 1 ? 'candidate' : 'candidates'} (${primaryCycleProfileCount} ${primaryCycleProfileCount === 1 ? 'profile' : 'profiles'})`
      : primaryCycleCandidateCount > 0
        ? `${primaryCycleCandidateCount} ${primaryCycleCandidateCount === 1 ? 'candidate' : 'candidates'} in available records`
        : 'available positive-amount records';
  const fecCoverageQualifier =
    skippedNonPositiveRows > 0
      ? `available positive-amount FEC independent expenditure records covering ${fecScopeShort} (partial catalog coverage; excludes negative/zero adjustments)`
      : `available positive-amount FEC independent expenditure records covering ${fecScopeShort} (partial catalog coverage, not national spending)`;
  const lobbyCoverageNote =
    unresolvedProfilesCount > 0
      ? `${selectedProfilesCount.toLocaleString('en-US')} selected profiles (${unresolvedProfilesCount.toLocaleString('en-US')} unresolved; incomplete coverage). Expenses and firm income overlap and cannot be summed.`
      : `${selectedProfilesCount.toLocaleString('en-US')} selected profiles (incomplete coverage). Expenses and firm income overlap and cannot be summed.`;

  const topInHouseEntry = topInHouse[0];
  const topInHouseName = topInHouseEntry ? titleCaseOrg(topInHouseEntry[0]) : '';
  const topInHouseAmt = topInHouseEntry ? formatUsdCompact(topInHouseEntry[1].expenses) : '';
  const topFirmEntry = topFirms[0];
  const topFirmName = topFirmEntry ? titleCaseOrg(topFirmEntry[0]) : '';
  const topFirmAmt = topFirmEntry ? formatUsdCompact(topFirmEntry[1].income) : '';
  const topSpenderEntry = topSpenders[0];
  const topSpenderName = topSpenderEntry ? titleCaseOrg(topSpenderEntry.name) : '';
  const topSpenderAmt = topSpenderEntry ? formatUsdCompact(topSpenderEntry.total) : '';

  const cardHeadline =
    hasInHouse && hasFirmIncome
      ? `${latestYear} lobbying: ${formatUsdCompact(totalInHouseExpensesUsd)} expenses, ${formatUsdCompact(totalFirmIncomeUsd)} firm income`
      : hasInHouse
        ? `${formatUsdCompact(totalInHouseExpensesUsd)} in ${latestYear} in-house lobbying expenses`
        : hasFirmIncome
          ? `${formatUsdCompact(totalFirmIncomeUsd)} in ${latestYear} lobbying firm income`
          : hasFecCycle
            ? `${formatUsdCompact(primaryCycleUsd)} in ${primaryCycle} FEC outside spend (${fecScopeShort})`
            : base.title;

  const summaryParts: string[] = [];
  if (hasInHouse && hasFirmIncome) {
    summaryParts.push(
      `Selected ${latestYear} filings report ${formatUsdCompact(totalInHouseExpensesUsd)} in expenses and ${formatUsdCompact(totalFirmIncomeUsd)} in firm income. Read them separately because expenses can include fees.`
    );
  } else if (hasLobby) {
    summaryParts.push(`Selected ${latestYear} Senate LDA profiles (incomplete coverage).`);
  }
  if (hasFecCycle) {
    summaryParts.push(
      `${primaryCycle} FEC outside spend: ${formatUsdCompact(primaryCycleUsd)} across ${fecScopeShort} (partial coverage).`
    );
  }
  const cardSummary = summaryParts.length > 0 ? summaryParts.join(' ') : base.cardSummary;

  const cardStats: InsightDashboard['cardStats'] = [];
  if (hasInHouse) {
    cardStats.push({
      label: `${latestYear} Expenses`,
      value: formatUsdCompact(totalInHouseExpensesUsd),
    });
  }
  if (hasFirmIncome) {
    cardStats.push({
      label: `${latestYear} Firm Income`,
      value: formatUsdCompact(totalFirmIncomeUsd),
    });
  }
  if (hasFecCycle) {
    cardStats.push({
      label: `${primaryCycle} FEC (${primaryCycleCandidateCount || 'partial'} cands)`,
      value: formatUsdCompact(primaryCycleUsd),
    });
  }

  const takeaways: string[] = [];
  if (hasInHouse && hasFirmIncome) {
    takeaways.push(
      `In ${latestYear} selected Senate LDA quarterly profiles, organizations reported ${formatUsdCompact(totalInHouseExpensesUsd)} in in-house lobbying expenses${topInHouseName ? ` (led by ${topInHouseName} at ${topInHouseAmt})` : ''} and outside lobbying firms reported ${formatUsdCompact(totalFirmIncomeUsd)} in client income${topFirmName ? ` (led by ${topFirmName} at ${topFirmAmt})` : ''}. Because in-house expenses can include fees paid to outside firms, the two figures overlap and are never added together.`
    );
  } else if (hasInHouse) {
    takeaways.push(
      `Selected ${latestYear} Senate LDA quarterly profiles report ${formatUsdCompact(totalInHouseExpensesUsd)} in in-house lobbying expenses${topInHouseName ? `, led by ${topInHouseName} (${topInHouseAmt})` : ''}.`
    );
  } else if (hasFirmIncome) {
    takeaways.push(
      `Selected ${latestYear} Senate LDA quarterly profiles report ${formatUsdCompact(totalFirmIncomeUsd)} in outside lobbying firm income${topFirmName ? `, led by ${topFirmName} (${topFirmAmt})` : ''}.`
    );
  }
  if (hasLobby) {
    takeaways.push(
      `Coverage note: ${latestYear} totals reflect ${selectedProfilesCount.toLocaleString('en-US')} selected quarterly profiles${unresolvedProfilesCount > 0 ? ` with ${unresolvedProfilesCount.toLocaleString('en-US')} unresolved profiles excluded` : ''} and incomplete reporting coverage.`
    );
  }
  if (hasFecCycle) {
    const otherCyclesNote =
      otherCycles.length > 0
        ? ` Earlier cycles present in the catalog (${otherCycles.join(', ')}) are kept separate and not combined.`
        : '';
    takeaways.push(
      `In the ${cycleLabel}, available positive-amount FEC outside spending totals ${formatUsdCompact(primaryCycleUsd)} across ${fecScopeShort}${topSpenderName && topSpenderAmt ? `, with ${topSpenderName} (${topSpenderAmt}) leading recorded outside spenders` : ''}. This reflects partial catalog coverage, not national outside spending.${otherCyclesNote}`
    );
  }
  if (irs527Count > 0 || orgCommitteeCount > 0) {
    const parts: string[] = [];
    if (irs527Count > 0) parts.push(`${irs527Count.toLocaleString('en-US')} IRS 527 political organization records`);
    if (orgCommitteeCount > 0) parts.push(`${orgCommitteeCount.toLocaleString('en-US')} organization-to-committee links`);
    takeaways.push(`Cross-referenced registry tables include ${parts.join(' and ')}.`);
  }

  const stats: InsightDashboard['stats'] = [];
  if (hasInHouse) {
    stats.push({
      label: `${latestYear} In-House Expenses`,
      value: formatUsdCompact(totalInHouseExpensesUsd),
      scopeNote: 'Separate metric · overlaps firm income',
      plainNote: `Reported in-house lobbying expenses across ${selectedProfilesCount.toLocaleString('en-US')} selected ${latestYear} profiles${unresolvedProfilesCount > 0 ? ` (${unresolvedProfilesCount.toLocaleString('en-US')} unresolved excluded)` : ''}. Can include outside firm fees; incomplete coverage.`,
      stafferNote: `lobbying_quarterly_profiles · ${latestYear} · selection_status='selected' · sum(expenses)`,
      targetSectionId: inHouseRows.length > 0 ? 'live-top-inhouse-lobbying' : undefined,
    });
  }
  if (hasFirmIncome) {
    stats.push({
      label: `${latestYear} Firm Income`,
      value: formatUsdCompact(totalFirmIncomeUsd),
      scopeNote: 'Separate metric · overlaps expenses',
      plainNote: `Reported lobbying firm income across ${selectedProfilesCount.toLocaleString('en-US')} selected ${latestYear} profiles. Never summed with in-house expenses; incomplete coverage.`,
      stafferNote: `lobbying_quarterly_profiles · ${latestYear} · selection_status='selected' · sum(income)`,
      targetSectionId: firmRows.length > 0 ? 'live-top-lobbying-firms' : undefined,
    });
  }
  if (hasFecCycle) {
    stats.push({
      label: `${primaryCycle} FEC Outside Spend`,
      value: formatUsdCompact(primaryCycleUsd),
      scopeNote: `${fecScopeShort} · partial coverage`,
      plainNote: `Positive-only ${cycleLabel} FEC independent expenditures across ${fecScopeShort}. Partial catalog coverage, not national spending.`,
      stafferNote: `fec_outside_spending_profiles · source_cycle=${primaryCycle}`,
      targetSectionId: spenderRows.length > 0 ? 'live-fec-outside-spenders' : undefined,
    });
  }
  if (orgCommitteeCount > 0 && stats.length < 4) {
    stats.push({
      label: 'Org-PAC Links',
      value: orgCommitteeCount.toLocaleString('en-US'),
      scopeNote: 'Catalog registry rows',
      plainNote: 'Organizations matched to FEC committees in the catalog.',
      stafferNote: 'org_committee_links · catalog rows',
    });
  } else if (irs527Count > 0 && stats.length < 4) {
    stats.push({
      label: 'IRS 527 Filings',
      value: irs527Count.toLocaleString('en-US'),
      scopeNote: 'Catalog registry rows',
      plainNote: 'Tax-exempt political organization IDs.',
      stafferNote: 'irs527_eains · catalog rows',
    });
  }

  const tables: InsightDashboard['tables'] = [];
  if (inHouseRows.length > 0 && hasInHouse) {
    tables.push({
      id: 'live-top-inhouse-lobbying',
      title: `Top In-House Lobbying Filers (${latestYear} Expenses)`,
      subtitle: `Ranked strictly by reported in-house expenses (${latestYear}, selection_status = selected). ${lobbyCoverageNote}`,
      sourceTable: 'lobbying_quarterly_profiles',
      columns: [
        { key: 'org', label: 'Organization' },
        { key: 'filings', label: 'Selected Profiles', align: 'right', mono: true },
        { key: 'expenses', label: `${latestYear} Expenses`, align: 'right', mono: true },
      ],
      rows: inHouseRows,
      visual: {
        kind: 'ranked-bar',
        legend: [{ label: 'Reported in-house expenses (can include outside firm fees)', color: '#245c3a' }],
        items: topInHouse.map(([name, agg], idx): RankedBarItem => ({
          id: `live-lob-exp-${idx}`,
          label: truncateText(titleCaseOrg(name), 48),
          sublabel: `${agg.filings} selected profiles`,
          value: agg.expenses,
          valueLabel: formatUsdCompact(agg.expenses),
          meta: 'Expenses only',
          color: '#245c3a',
          detail: `${formatUsdCompact(agg.expenses)} in reported ${latestYear} in-house lobbying expenses across ${agg.filings} selected quarterly profiles (kept separate from outside firm income).`,
          stafferNote: `lobbying_quarterly_profiles · ${latestYear} · raw "${name}"`,
        })),
      },
    });
  }

  if (firmRows.length > 0 && hasFirmIncome) {
    tables.push({
      id: 'live-top-lobbying-firms',
      title: `Top Outside Lobbying Firms (${latestYear} Reported Income)`,
      subtitle: `Ranked strictly by reported firm client income (${latestYear}, selection_status = selected). Kept separate from in-house expenses because client expenses can include these fees.`,
      sourceTable: 'lobbying_quarterly_profiles',
      columns: [
        { key: 'firm', label: 'Lobbying Firm (Registrant)' },
        { key: 'filings', label: 'Selected Profiles', align: 'right', mono: true },
        { key: 'income', label: `${latestYear} Firm Income`, align: 'right', mono: true },
      ],
      rows: firmRows,
      visual: {
        kind: 'ranked-bar',
        legend: [{ label: 'Reported outside firm income (kept separate from in-house expenses)', color: '#2f6f8f' }],
        items: topFirms.map(([name, agg], idx): RankedBarItem => ({
          id: `live-lob-inc-${idx}`,
          label: truncateText(titleCaseOrg(name), 48),
          sublabel: `${agg.filings} selected profiles`,
          value: agg.income,
          valueLabel: formatUsdCompact(agg.income),
          meta: 'Firm income only',
          color: '#2f6f8f',
          detail: `${formatUsdCompact(agg.income)} in reported ${latestYear} outside lobbying firm income across ${agg.filings} selected quarterly profiles (not added to in-house expenses).`,
          stafferNote: `lobbying_quarterly_profiles · ${latestYear} · raw "${name}"`,
        })),
      },
    });
  }

  if (spenderRows.length > 0 && hasFecCycle) {
    const otherCyclesText =
      otherCycles.length > 0
        ? ` Other indexed cycles (${otherCycles.join(', ')}) are excluded so cycles are not merged.`
        : '';
    tables.push({
      id: 'live-fec-outside-spenders',
      title: `Top FEC Independent Expenditure Spenders (${primaryCycle} Cycle)`,
      subtitle: `Per-cycle ranking of outside election spenders (Super PACs, party committees, and other non-candidate filers) from ${fecCoverageQualifier}.${otherCyclesText}`,
      sourceTable: 'fec_outside_spending_spenders',
      columns: [
        { key: 'pac', label: 'Outside Spender (FEC)' },
        { key: 'cycle', label: 'Cycle', mono: true },
        { key: 'posture', label: 'Ad Mix' },
        { key: 'topTarget', label: 'Largest Target Race' },
        { key: 'total', label: `${primaryCycle} Spend`, align: 'right', mono: true },
      ],
      rows: spenderRows,
      visual: {
        kind: 'stacked-split',
        primarySeriesName: 'Oppose Candidate Ads',
        secondarySeriesName: 'Support Candidate Ads',
        primaryColor: '#b84434',
        secondaryColor: '#2f6f8f',
        items: topSpenders.map((agg, idx): StackedSplitItem => {
          const splitBase = agg.oppose + agg.support || agg.total;
          const opposePct = splitBase > 0 ? Math.round((agg.oppose / splitBase) * 100) : 0;
          const supportPct = Math.max(0, 100 - opposePct);
          const targetName = truncateText(agg.topCandidate || 'Multiple federal races', 32);
          return {
            id: `live-ie-${agg.cycle}-${idx}`,
            label: truncateText(titleCaseOrg(agg.name), 42),
            sublabel: `${agg.cycle} cycle · Top target: ${targetName}`,
            primaryValue: agg.oppose,
            secondaryValue: agg.support,
            totalValue: agg.total,
            totalLabel: formatUsdCompact(agg.total),
            primaryPct: opposePct,
            secondaryPct: supportPct,
            primaryText: `${formatUsdCompact(agg.oppose)} oppose (${opposePct}%)`,
            secondaryText: `${formatUsdCompact(agg.support)} support (${supportPct}%)`,
            detail: `Positive-amount ${agg.cycle}-cycle FEC independent expenditures (partial coverage). Largest recorded target race: ${targetName}.`,
            stafferNote: `fec_outside_spending_spenders · cycle ${agg.cycle}`,
          };
        }),
      },
    });
  }

  return {
    ...base,
    title: 'Lobbying filings and FEC outside spending',
    dataSource: 'live',
    releaseId: ctx.releaseId,
    updatedDate: ctx.updatedDate,
    cardHeadline,
    cardSummary,
    cardStats,
    plainSummary: `Senate Lobbying Disclosure Act (LDA) quarterly profiles report two distinct, overlapping metrics that cannot be combined: in-house lobbying expenses (which can include fees paid to outside firms) and outside lobbying firm income. Separately, Federal Election Commission (FEC) outside spending profiles report one candidate, election cycle, and support/oppose posture per profile with partial catalog coverage.`,
    whyItMatters: '',
    takeaways,
    stats,
    comparisonChart:
      chartPoints.length > 0
        ? {
            id: 'lobby-issues-live',
            variant: 'horizontal',
            title: `Top ${latestYear} Federal Lobbying Issues: In-House Expenses vs. Firm Income`,
            subtitle: `Shown as separate non-additive bars for ${latestYear} Senate LDA issue disclosures. In-house expenses can include outside firm fees, and multi-issue filings appear in each tagged issue.`,
            primarySeriesName: 'In-House Expenses ($M)',
            secondarySeriesName: 'Outside Firm Income ($M)',
            unit: 'usd',
            sourceTable: 'lobbying_issue_financial_observations',
            points: chartPoints,
          }
        : {
            id: 'lobby-issues-live',
            variant: 'horizontal',
            title: 'Federal Lobbying Issues: In-House Expenses vs. Firm Income',
            subtitle:
              'No Senate LDA issue observations were available in this catalog snapshot.',
            primarySeriesName: 'In-House Expenses ($M)',
            secondarySeriesName: 'Outside Firm Income ($M)',
            unit: 'usd',
            sourceTable: 'lobbying_issue_financial_observations',
            points: [],
          },
    tables,
  };
}

// ---------------------------------------------------------------------------
// 3. RULEMAKING PIPELINE & REGULATORY BOTTLENECKS
// ---------------------------------------------------------------------------
export function buildRulemakingInsight(
  base: InsightDashboard,
  oiraReviews: OiraReviewRow[],
  oiraMeetings: OiraMeetingRow[],
  lifecycleStats: AgencyLifecycleStatRow[],
  commentPeriodsRowCount: number,
  ctx: LiveBuildContext,
  agencies: AgencyLookupCandidate[] = []
): InsightDashboard {
  // OIRA office codes are local to the review file. Prefer the publisher's full
  // name and link only when a directory entry resolves without ambiguity.
  const officeNames = new Map<string, Set<string>>();
  function office(code: string) {
    const names = officeNames.get(code);
    const label = names?.size === 1 ? [...names][0] : code;
    const agency = names && names.size > 1 ? undefined :
      findAgencyRecord(agencies, label) ?? findAgencyRecord(agencies, code);
    const destination: CivicDestination = agency
      ? { kind: 'archetype', archetype: 'federal-agency', key: agency.resource_iri }
      : { kind: 'none' };
    return { label, destination };
  }
  const underReview = oiraReviews.filter(
    (r) => String(r.review_status ?? '').toLowerCase() === 'under review'
  );
  const meetingsByAgency = new Map<string, number>();
  const meetingsByRin = new Map<string, number>();
  for (const m of oiraMeetings) {
    const ag = String(m.agency_code ?? '').trim().toUpperCase();
    const rin = String(m.rin ?? '').trim();
    if (ag) meetingsByAgency.set(ag, (meetingsByAgency.get(ag) ?? 0) + 1);
    if (rin) meetingsByRin.set(rin, (meetingsByRin.get(rin) ?? 0) + 1);
  }

  // Recent concluded reviews (2024+) with valid review_days
  const agencyDays = new Map<string, { sumDays: number; count: number; majorCount: number }>();
  const allRecentDays: number[] = [];

  for (const r of oiraReviews) {
    const code = String(r.agency_code ?? '').trim().toUpperCase();
    const name = r.agency_name?.trim();
    if (name && code) {
      const existing = officeNames.get(code) ?? new Set<string>();
      existing.add(name);
      officeNames.set(code, existing);
    }
    if (String(r.review_status ?? '').toLowerCase() === 'under review') continue;
    const days = r.review_days != null ? toNum(r.review_days) : -1;
    const recDate = toIsoDate(r.received_date);
    if (days < 0 || !recDate || recDate < '2024-01-01') continue;
    allRecentDays.push(days);
    const ag = code;
    if (!ag) continue;
    const cur = agencyDays.get(ag) ?? { sumDays: 0, count: 0, majorCount: 0 };
    cur.sumDays += days;
    cur.count += 1;
    if (r.economically_significant || r.major) cur.majorCount += 1;
    agencyDays.set(ag, cur);
  }

  allRecentDays.sort((a, b) => a - b);
  const medianOiraDays =
    allRecentDays.length > 0
      ? Math.round(allRecentDays[Math.floor(allRecentDays.length / 2)])
      : null;

  const overallStat = lifecycleStats.find(
    (s) => !s.agency_code && String(s.stratum ?? '').toLowerCase() === 'all'
  );
  const overallRulesCount = overallStat ? Math.round(toNum(overallStat.rules)) : null;
  const overallMedianDays = overallStat ? Math.round(toNum(overallStat.median_days)) : null;

  // Pick top 6 highest-volume agencies with >= 25 recent reviews, sorted by average review days desc
  const topAgencies = [...agencyDays.entries()]
    .filter(([, v]) => v.count >= 25)
    .map(([code, v]) => ({
      code,
      avgDays: Math.round(v.sumDays / v.count),
      count: v.count,
      majorCount: v.majorCount,
      meetings: meetingsByAgency.get(code) ?? 0,
    }))
    .sort((a, b) => b.avgDays - a.avgDays)
    .slice(0, 6);

  if (topAgencies.length === 0) return base;

  const chartPoints: ComparisonPoint[] = topAgencies.map((ag) => ({
    ...office(ag.code),
    meta: `${ag.count} reviews · ${ag.meetings} logged OIRA meetings`,
    primaryValue: ag.avgDays,
    primaryLabel: `${ag.avgDays} days avg`,
    secondaryValue: 90,
    secondaryLabel: '90-day limit',
    note:
      ag.avgDays > 90
        ? `Exceeds the 90-day Executive Order 12866 review benchmark across ${ag.count} recent concluded reviews (${ag.majorCount} economically significant/major).`
        : `Completed within the 90-day standard review benchmark across ${ag.count} recent concluded reviews (${ag.majorCount} economically significant/major).`,
  }));

  const activeSorted = [...underReview]
    .sort((a, b) => {
      const mDiff = (meetingsByRin.get(String(b.rin ?? '')) ?? 0) - (meetingsByRin.get(String(a.rin ?? '')) ?? 0);
      if (mDiff !== 0) return mDiff;
      return toIsoDate(b.received_date).localeCompare(toIsoDate(a.received_date));
    })
    .slice(0, 6);

  const maxActiveDays = Math.max(
    120,
    ...activeSorted.map((r) => computeDaysSince(toIsoDate(r.received_date)) ?? 0)
  );

  const activeRows: DataTableRow[] = activeSorted.map((r, idx) => {
    const rin = String(r.rin ?? 'N/A').trim();
    const ag = String(r.agency_code ?? '').trim();
    const recIso = toIsoDate(r.received_date);
    const mtgs = meetingsByRin.get(rin) ?? 0;
    const daysHeld = computeDaysSince(recIso);
    return {
      id: `live-oira-${idx}`,
      cells: {
        rule: truncateText(String(r.title ?? 'Federal Rulemaking'), 62),
        agency: ag || 'Federal',
        rin,
        stage: String(r.stage ?? 'Active'),
        received: formatShortDate(recIso),
        meetings: String(mtgs),
      },
      cellDestinations: { agency: office(ag).destination },
      sortValues: { received: recIso, meetings: mtgs },
      inlineVisuals:
        daysHeld != null
          ? {
              received: {
                kind: 'threshold-bar',
                value: daysHeld,
                max: maxActiveDays,
                threshold: 90,
                sublabel:
                  daysHeld > 90
                    ? `${daysHeld}d held (>90d limit)`
                    : `${daysHeld}d held`,
              },
            }
          : undefined,
      stafferNote: `${r.agency_name ?? ag} · oira_reviews status: ${r.review_status}`,
    };
  });

  const slowest = topAgencies[0];

  return {
    ...base,
    title: 'Federal rulemaking and OIRA reviews',
    dataSource: 'live',
    releaseId: ctx.releaseId,
    updatedDate: ctx.updatedDate,
    cardHeadline:
      medianOiraDays != null
        ? `${underReview.length} rules pending at OIRA · ${medianOiraDays}-day median concluded review (since Jan 2024)`
        : `${underReview.length} rules pending at OIRA`,
    cardSummary: `${oiraReviews.length.toLocaleString('en-US')} OIRA reviews, ${oiraMeetings.length.toLocaleString('en-US')} logged outside meetings, and ${formatRowCount(commentPeriodsRowCount)} comment periods.`,
    cardStats: [
      { label: 'Pending Queue', value: String(underReview.length) },
      ...(medianOiraDays != null ? [{ label: 'Concluded Median', value: `${medianOiraDays}d` }] : []),
      { label: 'OIRA Meetings', value: oiraMeetings.length.toLocaleString('en-US') },
    ],
    plainSummary: `OIRA tracks Executive Order 12866 regulatory reviews against a 90-day benchmark. The ${underReview.length} pending reviews currently in queue are reported separately from the ${medianOiraDays ?? 'N/A'}-day median duration for concluded reviews received since January 2024.`,
    whyItMatters: `${underReview.length} rules are awaiting OIRA clearance alongside ${oiraMeetings.length.toLocaleString('en-US')} logged outside-party meetings.`,
    takeaways: [
      `${underReview.length} rules are currently pending in the OIRA queue out of ${oiraReviews.length.toLocaleString('en-US')} total logged reviews.`,
      `Concluded OIRA reviews received since Jan 2024 had a ${medianOiraDays ?? 'N/A'}-day median duration (${office(slowest.code).label} averaged ${slowest.avgDays} days).`,
      ...(overallRulesCount != null && overallMedianDays != null
        ? [
            `Across ${overallRulesCount.toLocaleString('en-US')} historical rulemakings, median proposal-to-final duration is ${overallMedianDays} days.`,
          ]
        : []),
    ],
    stats: [
      {
        label: 'Pending OIRA queue',
        value: String(underReview.length),
        plainNote: 'Rules currently under White House review (separate from concluded median)',
        stafferNote: "oira_reviews · status='Under Review'",
      },
      ...(medianOiraDays != null
        ? [
            {
              label: 'Concluded review median',
              value: `${medianOiraDays} days`,
              plainNote: `Concluded OIRA reviews received since Jan 2024 (${allRecentDays.length.toLocaleString('en-US')} reviews; vs. 90-day benchmark)`,
              stafferNote: 'oira_reviews · concluded received_date >= 2024-01-01',
            },
          ]
        : []),
      ...(overallRulesCount != null && overallMedianDays != null
        ? [
            {
              label: 'Proposal-to-final median',
              value: `${overallMedianDays} days`,
              plainNote: `${formatRowCount(overallRulesCount)} historical rulemakings`,
              stafferNote: 'agency_lifecycle_stats · stratum=all',
            },
          ]
        : []),
      {
        label: 'Logged OIRA meetings',
        value: oiraMeetings.length.toLocaleString('en-US'),
        plainNote: 'Outside-party White House meetings',
        stafferNote: 'oira_meetings · catalog rows',
      },
    ],
    comparisonChart: {
      id: 'oira-avg-days-live',
      variant: 'benchmark-bar',
      benchmarkValue: 90,
      benchmarkLabel: '90-day EO 12866 limit',
      title: 'Average concluded OIRA review time by agency (received since Jan 2024)',
      subtitle: 'Average calendar days for concluded EO 12866 reviews received since Jan 2024 (agencies with 25+ concluded reviews) vs. the 90-day benchmark.',
      primarySeriesName: 'Avg. concluded review days',
      secondarySeriesName: 'EO 12866 90-day benchmark',
      unit: 'days',
      sourceTable: 'oira_reviews',
      points: chartPoints,
    },
    tables: [
      {
        id: 'live-active-oira-rules',
        title: 'Active Federal Rules Currently Under OIRA Review',
        subtitle: 'Queue of rules awaiting White House clearance, plotted by days held against the 90-day EO 12866 review limit alongside logged outside meetings.',
        sourceTable: 'oira_reviews',
        columns: [
          { key: 'rule', label: 'Rule Title' },
          { key: 'agency', label: 'Agency', mono: true },
          { key: 'rin', label: 'RIN', mono: true, officialIdType: 'rin' },
          { key: 'stage', label: 'Stage' },
          { key: 'received', label: 'Received', align: 'right', mono: true },
          { key: 'meetings', label: 'Mtgs', align: 'right', mono: true },
        ],
        rows: activeRows,
        visual: {
          kind: 'threshold-bars',
          thresholdValue: 90,
          thresholdLabel: 'EO 12866 90-day limit',
          unitLabel: 'd',
          items: activeSorted.map((r, idx): ThresholdBarItem => {
            const rin = String(r.rin ?? 'N/A').trim();
            const ag = String(r.agency_code ?? 'Federal').trim();
            const recIso = toIsoDate(r.received_date);
            const mtgs = meetingsByRin.get(rin) ?? 0;
            const daysHeld = computeDaysSince(recIso) ?? 0;
            const overDelta = daysHeld - 90;
            return {
              id: `live-oira-${idx}`,
              label: truncateText(String(r.title ?? 'Federal Rulemaking'), 56),
              sublabel: `${ag} · RIN ${rin} · ${String(r.stage ?? 'Active')}`,
              value: daysHeld,
              valueLabel:
                overDelta > 0
                  ? `${daysHeld}d (+${overDelta}d over)`
                  : `${daysHeld}d held`,
              meta: `${mtgs} OIRA mtg${mtgs === 1 ? '' : 's'}`,
              detail: `Received ${formatShortDate(recIso)} (${String(r.stage ?? 'Active')}). ${mtgs} outside-party meeting${mtgs === 1 ? '' : 's'} logged with White House OIRA reviewers.`,
              stafferNote: `${r.agency_name ?? ag} · RIN ${rin}`,
            };
          }),
        },
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// 4. MEDICARE & MEDICAID DRUG SPENDING AND HOSPITALS
// ---------------------------------------------------------------------------
export function buildHealthcareInsight(
  base: InsightDashboard,
  partD: CmsPartDRow[],
  partB: CmsPartBRow[],
  medicaid: CmsMedicaidRow[],
  hospitalReports: HospitalCostReportRow[],
  hospitalMeasures: HospitalMeasureRow[],
  openPaymentsRowCount: number,
  samExclusionsRowCount: number,
  ctx: LiveBuildContext
): InsightDashboard {
  const partDYears = new Set(
    partD
      .map((r) => Math.round(toNum(r.benefit_year)))
      .filter((y) => y >= 2000)
  );
  const medicaidYears = new Set(
    medicaid
      .map((r) => Math.round(toNum(r.benefit_year)))
      .filter((y) => y >= 2000)
  );
  const sharedYears = [...partDYears]
    .filter((y) => medicaidYears.has(y))
    .sort((a, b) => a - b);
  const maxDY = Math.max(0, ...partDYears);
  const maxBY = Math.max(0, ...partB.map((r) => Math.round(toNum(r.benefit_year))));
  const maxMY = Math.max(0, ...medicaidYears);
  const combinedYear = sharedYears[sharedYears.length - 1] ?? maxDY;

  const makeDrugKey = (
    brandRaw: string | null | undefined,
    genericRaw: string | null | undefined
  ) => {
    const b = cleanDrugBrand(String(brandRaw ?? '')).toLowerCase();
    const g = cleanDrugBrand(String(genericRaw ?? '')).toLowerCase();
    return `${b}||${g}`;
  };

  // Track single-manufacturer names separately (display metadata only, never altering all_manufacturers totals)
  const mftrsByKey = new Map<string, Map<string, number>>();
  for (const r of partD) {
    if (Math.round(toNum(r.benefit_year)) !== combinedYear) continue;
    const aggLevel = String(r.aggregation_level ?? '').toLowerCase();
    if (aggLevel === 'all_manufacturers') continue;
    const brand = cleanDrugBrand(String(r.brand_name ?? ''));
    if (!brand) continue;
    const key = makeDrugKey(r.brand_name, r.generic_name);
    const maker = normalizeManufacturer(r.manufacturer_name, brand);
    const cur = mftrsByKey.get(key) ?? new Map<string, number>();
    cur.set(maker, (cur.get(maker) ?? 0) + toNum(r.total_spending_usd));
    mftrsByKey.set(key, cur);
  }

  const formatMakerLabel = (key: string, brand: string): string => {
    const map = mftrsByKey.get(key);
    if (!map || map.size === 0) return 'All manufacturers';
    const sorted = [...map.entries()].sort((a, b) => b[1] - a[1]);
    if (sorted.length === 1) return sorted[0][0];
    return `${sorted[0][0]} (+${sorted.length - 1} more)`;
  };

  // Aggregate Medicaid strictly on aggregation_level = 'all_manufacturers' for the same benefit_year
  const medicaidByKey = new Map<string, number>();
  const medicaidByBrandOnly = new Map<string, number>();
  for (const r of medicaid) {
    if (Math.round(toNum(r.benefit_year)) !== combinedYear) continue;
    if (String(r.aggregation_level ?? '').toLowerCase() !== 'all_manufacturers') {
      continue;
    }
    const brand = cleanDrugBrand(String(r.brand_name ?? ''));
    if (!brand) continue;
    const spend = toNum(r.total_spending_usd);
    const hasGeneric = Boolean(cleanDrugBrand(String(r.generic_name ?? '')));
    if (hasGeneric) {
      const exactKey = makeDrugKey(r.brand_name, r.generic_name);
      medicaidByKey.set(exactKey, (medicaidByKey.get(exactKey) ?? 0) + spend);
    } else {
      const bKey = brand.toLowerCase();
      medicaidByBrandOnly.set(
        bKey,
        (medicaidByBrandOnly.get(bKey) ?? 0) + spend
      );
    }
  }

  interface CombinedPartDMedicaidDrug {
    brand: string;
    generic: string;
    manufacturer: string;
    partDUsd: number;
    medicaidUsd: number;
    totalUsd: number;
    beneficiaries: number;
    perPatientUsd: number;
  }

  // Combine Part D + Medicaid strictly on aggregation_level = 'all_manufacturers'
  // joined by exact brand_name + generic_name + benefit_year (Part B excluded from combined measure).
  const combinedByKey = new Map<string, CombinedPartDMedicaidDrug>();
  for (const r of partD) {
    if (Math.round(toNum(r.benefit_year)) !== combinedYear) continue;
    if (String(r.aggregation_level ?? '').toLowerCase() !== 'all_manufacturers') {
      continue;
    }
    const brand = cleanDrugBrand(String(r.brand_name ?? ''));
    if (!brand) continue;
    const generic = cleanDrugBrand(String(r.generic_name ?? ''));
    const exactKey = makeDrugKey(brand, generic);
    const partDUsd = toNum(r.total_spending_usd);
    if (partDUsd <= 0) continue;

    const existing = combinedByKey.get(exactKey);
    const beneficiaries = Math.round(toNum(r.beneficiaries));
    if (existing) {
      existing.partDUsd += partDUsd;
      existing.beneficiaries += beneficiaries;
      existing.totalUsd = existing.partDUsd + existing.medicaidUsd;
      existing.perPatientUsd =
        existing.beneficiaries > 0
          ? existing.partDUsd / existing.beneficiaries
          : existing.perPatientUsd;
    } else {
      const medicaidUsd =
        medicaidByKey.get(exactKey) ??
        (medicaidByKey.size === 0
          ? medicaidByBrandOnly.get(brand.toLowerCase()) ?? 0
          : 0);
      const perPatientUsd =
        toNum(r.spending_per_beneficiary_usd) ||
        (beneficiaries > 0 ? partDUsd / beneficiaries : 0);
      combinedByKey.set(exactKey, {
        brand,
        generic,
        manufacturer: formatMakerLabel(exactKey, brand),
        partDUsd,
        medicaidUsd,
        totalUsd: partDUsd + medicaidUsd,
        beneficiaries,
        perPatientUsd,
      });
    }
  }

  const rankedCombined = [...combinedByKey.values()].sort(
    (a, b) => b.totalUsd - a.totalUsd
  );
  const top6 = rankedCombined.slice(0, 6);
  if (top6.length === 0) return base;

  const top5 = top6.slice(0, 5);
  const top5PartDUsd = top5.reduce((s, d) => s + d.partDUsd, 0);
  const top5MedicaidUsd = top5.reduce((s, d) => s + d.medicaidUsd, 0);
  const top5TotalUsd = top5PartDUsd + top5MedicaidUsd;

  // Separate Medicare Part B cohort (never merged into the Part D + Medicaid combined total)
  const topPartB = [...partB]
    .filter(
      (r) =>
        Math.round(toNum(r.benefit_year)) === maxBY &&
        toNum(r.total_spending_usd) > 0
    )
    .sort((a, b) => toNum(b.total_spending_usd) - toNum(a.total_spending_usd))
    .slice(0, 6);

  // Compute exact observed hospital cost report cohort years (e.g., 2010)
  const hospitalCohortYears = [
    ...new Set(
      hospitalReports
        .map((h) => Math.round(toNum(h.cohort_year)))
        .filter((y) => y >= 1990 && y <= 2100)
    ),
  ].sort((a, b) => a - b);
  const hospitalCohortLabel =
    hospitalCohortYears.length === 0
      ? 'cohort year unavailable'
      : hospitalCohortYears.length === 1
        ? `${hospitalCohortYears[0]} cohort`
        : `${hospitalCohortYears[0]}-${hospitalCohortYears[hospitalCohortYears.length - 1]} cohorts`;

  const uniqueHospitalCcns = new Set(
    hospitalReports.map((h) => String(h.ccn ?? '')).filter(Boolean)
  );
  let totalHospitalBeds = 0;
  const latestBedsByCcn = new Map<string, number>();
  for (const m of hospitalMeasures) {
    if (String(m.measure ?? '').toLowerCase() === 'hospital_beds' && m.ccn) {
      latestBedsByCcn.set(String(m.ccn), toNum(m.value));
    }
  }
  for (const beds of latestBedsByCcn.values()) totalHospitalBeds += beds;

  const chartPoints: ComparisonPoint[] = top6.map((d) => ({
    label: d.generic ? `${d.brand} (${d.generic})` : d.brand,
    callout: `${formatUsdCompact(d.totalUsd)} combined`,
    meta: d.manufacturer,
    primaryValue: Number((d.partDUsd / 1e9).toFixed(2)),
    primaryLabel: `${formatUsdCompact(d.partDUsd)} Part D`,
    secondaryValue: Number((d.medicaidUsd / 1e9).toFixed(2)),
    secondaryLabel: `${formatUsdCompact(d.medicaidUsd)} Medicaid`,
    note: `All-manufacturers ${combinedYear} gross spending before rebates · ${formatRowCount(d.beneficiaries)} Medicare Part D patients (~$${Math.round(d.perPatientUsd).toLocaleString('en-US')}/yr Part D avg).`,
  }));

  const drugRows: DataTableRow[] = top6.map((d, idx) => ({
    id: `live-drug-${idx}`,
    cells: {
      drug: d.generic ? `${d.brand} (${d.generic})` : d.brand,
      manufacturer: d.manufacturer,
      partD: formatUsdCompact(d.partDUsd),
      medicaid: formatUsdCompact(d.medicaidUsd),
      total: formatUsdCompact(d.totalUsd),
      patients: formatRowCount(d.beneficiaries),
    },
    sortValues: {
      partD: d.partDUsd,
      medicaid: d.medicaidUsd,
      total: d.totalUsd,
      patients: d.beneficiaries,
    },
    stafferNote: `CMS ${combinedYear} all_manufacturers: Part D (${formatUsdCompact(d.partDUsd)}) + Medicaid (${formatUsdCompact(d.medicaidUsd)}) before rebates`,
  }));

  const partBRows: DataTableRow[] = topPartB.map((r, idx) => {
    const brand = cleanDrugBrand(String(r.brand_name ?? 'Part B Biologic'));
    const generic = cleanDrugBrand(String(r.generic_name ?? ''));
    const spend = toNum(r.total_spending_usd);
    const bens = Math.round(toNum(r.beneficiaries));
    const perBen =
      toNum(r.spending_per_beneficiary_usd) || (bens > 0 ? spend / bens : 0);
    return {
      id: `live-partb-${idx}`,
      cells: {
        drug: generic ? `${brand} (${generic})` : brand,
        hcpcs: String(r.hcpcs_code ?? 'N/A').trim(),
        patients: formatRowCount(bens),
        spending: formatUsdCompact(spend),
        perPatient: `$${Math.round(perBen).toLocaleString('en-US')}/yr`,
      },
      sortValues: {
        patients: bens,
        spending: spend,
        perPatient: perBen,
      },
      stafferNote: `cms_part_b_drug_spending · ${maxBY} · HCPCS ${r.hcpcs_code ?? ''}`,
    };
  });

  const partDAllMftrRows = partD.filter(
    (r) =>
      Math.round(toNum(r.benefit_year)) === combinedYear &&
      String(r.aggregation_level ?? '').toLowerCase() === 'all_manufacturers'
  );
  const partDTotalAll = partDAllMftrRows.reduce(
    (s, r) => s + toNum(r.total_spending_usd),
    0
  );
  const partBTotalAll = partB
    .filter((r) => Math.round(toNum(r.benefit_year)) === maxBY)
    .reduce((s, r) => s + toNum(r.total_spending_usd), 0);

  const oversightRows: DataTableRow[] = [
    {
      id: 'hc-live-1',
      cells: {
        cohort: `CMS Part D pharmacy cohort (${combinedYear})`,
        records: `${partDAllMftrRows.length.toLocaleString('en-US')} drug rows`,
        keyFigure: formatUsdCompact(partDTotalAll),
        context: `All-manufacturers gross ${combinedYear} Medicare Part D spending before rebates`,
      },
      sortValues: { keyFigure: 1 },
    },
    {
      id: 'hc-live-2',
      cells: {
        cohort: `CMS Part B clinic biologics (${maxBY})`,
        records: `${partB.filter((r) => Math.round(toNum(r.benefit_year)) === maxBY).length.toLocaleString('en-US')} biologics`,
        keyFigure: formatUsdCompact(partBTotalAll),
        context: `Separate physician-administered Part B cohort (${maxBY}, excluded from Part D + Medicaid sum)`,
      },
      sortValues: { keyFigure: 2 },
    },
    {
      id: 'hc-live-3',
      cells: {
        cohort: `CMS hospital cost reports (${hospitalCohortLabel})`,
        records: `${uniqueHospitalCcns.size.toLocaleString('en-US')} hospitals`,
        keyFigure: `${Math.round(totalHospitalBeds).toLocaleString('en-US')} beds`,
        context: `${hospitalReports.length.toLocaleString('en-US')} CMS-2552-10 cost reports (${hospitalCohortLabel})`,
      },
      sortValues: { keyFigure: 3 },
    },
    {
      id: 'hc-live-4',
      cells: {
        cohort: 'Open Payments summary rows and SAM exclusions',
        records: `${formatRowCount(openPaymentsRowCount)} summary rows`,
        keyFigure: `${formatRowCount(samExclusionsRowCount)} SAM rows`,
        context: 'CMS Open Payments summary rows (not individual transactions) alongside SAM.gov exclusions',
      },
      sortValues: { keyFigure: 4 },
    },
  ];

  const leader = top6[0];
  const tables: InsightDashboard['tables'] = [
    {
      id: 'cms-drug-manufacturers-live',
      title: `Top 6 Medicare Part D and Medicaid drugs (${combinedYear}, before rebates)`,
      subtitle: `Combined across all-manufacturer totals and matched on exact brand and generic name for ${combinedYear}. Medicare Part B is reported separately below.`,
      sourceTable: 'cms_part_d_drug_spending',
      columns: [
        { key: 'drug', label: 'Brand (Generic)' },
        { key: 'manufacturer', label: 'Reported manufacturers' },
        { key: 'partD', label: `Part D (${combinedYear})`, align: 'right', mono: true },
        { key: 'medicaid', label: `Medicaid (${combinedYear})`, align: 'right', mono: true },
        { key: 'total', label: 'Combined gross', align: 'right', mono: true },
        { key: 'patients', label: 'Part D patients', align: 'right', mono: true },
      ],
      rows: drugRows,
      visual: {
        kind: 'bubble-scatter',
        xAxisLabel: 'Medicare Part D patients (log scale)',
        yAxisLabel: 'Avg. Part D gross cost / patient (log scale)',
        sizeNote: `Bubble area = ${combinedYear} Part D + Medicaid gross spending`,
        xUnit: 'count',
        yUnit: 'usd',
        xScale: 'log',
        yScale: 'log',
        quadrantLabels: {
          topLeft: 'Higher per-patient cost, smaller cohort',
          bottomRight: 'Larger patient cohort, lower unit cost',
        },
        legend: [
          { key: 'Part D', label: 'Part D + Medicaid (all-manufacturer totals)', color: '#245c3a' },
        ],
        points: top6
          .filter((d) => d.beneficiaries > 0 && d.perPatientUsd > 0)
          .map((d, idx): BubblePoint => ({
            id: `live-drug-${idx}`,
            label: d.generic ? `${d.brand} (${d.generic})` : d.brand,
            sublabel: d.manufacturer,
            xValue: d.beneficiaries,
            xLabel: formatRowCount(d.beneficiaries),
            yValue: d.perPatientUsd,
            yLabel: `$${Math.round(d.perPatientUsd).toLocaleString('en-US')}/yr`,
            sizeValue: d.totalUsd,
            sizeLabel: formatUsdCompact(d.totalUsd),
            groupKey: 'Part D',
            groupLabel: 'Medicare Part D + Medicaid (all-manufacturer totals)',
            color: '#245c3a',
            detail: `${formatUsdCompact(d.partDUsd)} Part D + ${formatUsdCompact(d.medicaidUsd)} Medicaid before rebates.`,
            stafferNote: `CMS ${combinedYear} all_manufacturers gross outlays before rebates`,
          })),
      },
    },
  ];

  if (partBRows.length > 0) {
    tables.push({
      id: 'cms-part-b-biologics-live',
      title: `Top Medicare Part B clinic-administered drugs (${maxBY}, separate cohort)`,
      subtitle: `Physician-administered Medicare Part B spending (${maxBY}). Kept separate from the Part D and Medicaid combined total.`,
      sourceTable: 'cms_part_b_drug_spending',
      columns: [
        { key: 'drug', label: 'Brand (Generic)' },
        { key: 'hcpcs', label: 'HCPCS', mono: true },
        { key: 'patients', label: 'Part B patients', align: 'right', mono: true },
        { key: 'spending', label: `Part B (${maxBY})`, align: 'right', mono: true },
        { key: 'perPatient', label: 'Avg / patient', align: 'right', mono: true },
      ],
      rows: partBRows,
    });
  }

  tables.push({
    id: 'hospital-oversight-live',
    title: 'Healthcare dataset coverage and cohorts',
    subtitle: `Dataset scopes across ${combinedYear} Part D/Medicaid, ${maxBY} Part B, ${hospitalCohortLabel} hospital cost reports, Open Payments summary rows, and SAM exclusions.`,
    sourceTable: 'hospital_cost_reports',
    columns: [
      { key: 'cohort', label: 'Program / dataset cohort' },
      { key: 'records', label: 'Rows / facilities', align: 'right', mono: true },
      { key: 'keyFigure', label: 'Key figure', align: 'right', mono: true },
      { key: 'context', label: 'Scope' },
    ],
    rows: oversightRows,
    visual: {
      kind: 'coverage-grid',
      items: oversightRows.map((r, idx): CoverageCardItem => {
        const labels: [string, string, CoverageCardItem['tone']][] = [
          ['Part D gross', 'All-mftr drugs', 'forest'],
          ['Part B gross', 'Biologics', 'teal'],
          ['Beds reported', 'Unique CCNs', 'marigold'],
          ['SAM exclusions', 'Summary rows', 'crimson'],
        ];
        const [primaryLabel, secondaryLabel, tone] = labels[idx] ?? [
          'Key metric',
          'Volume',
          'forest',
        ];
        return {
          id: r.id,
          title: r.cells.cohort,
          primaryMetric: r.cells.keyFigure,
          primaryLabel,
          secondaryMetric: r.cells.records,
          secondaryLabel,
          description: r.cells.context,
          tone,
        };
      }),
    },
  });

  const baseDdkTables = base.ddkTables.some(
    (t) => t.tableName === 'cms_medicaid_drug_spending'
  )
    ? base.ddkTables
    : [
        base.ddkTables[0],
        {
          tableName: 'cms_medicaid_drug_spending',
          plainRole: 'Medicaid prescription drug gross spending by brand and generic name',
          filterHint: `WHERE benefit_year = ${combinedYear} AND aggregation_level = 'all_manufacturers'`,
        },
        {
          tableName: 'cms_part_b_drug_spending',
          plainRole: 'Medicare Part B clinic-administered drug spending (separate cohort)',
          filterHint: `WHERE benefit_year = ${maxBY}`,
        },
        ...base.ddkTables.slice(1),
      ].filter(Boolean);

  return {
    ...base,
    title: 'Medicare and Medicaid drug spending and hospitals',
    dataSource: 'live',
    releaseId: ctx.releaseId,
    updatedDate: ctx.updatedDate,
    ddkTables: baseDdkTables,
    cardHeadline: `Top 5 Part D & Medicaid drugs reached ${formatUsdCompact(top5TotalUsd)} (${combinedYear}, before rebates)`,
    cardSummary: `${formatUsdCompact(top5PartDUsd)} Part D + ${formatUsdCompact(top5MedicaidUsd)} Medicaid gross spending led by ${leader.brand}; Part B and ${hospitalCohortLabel} hospital reports kept separate.`,
    cardStats: [
      { label: `Top 5 (${combinedYear})`, value: formatUsdCompact(top5TotalUsd) },
      { label: 'Hospital cohort', value: hospitalCohortLabel },
      { label: 'SAM exclusions', value: formatRowCount(samExclusionsRowCount), tone: 'alert' },
    ],
    plainSummary: `Top 5 combined Medicare Part D and Medicaid drugs totaled ${formatUsdCompact(top5TotalUsd)} in ${combinedYear} gross spending before rebates (${formatUsdCompact(top5PartDUsd)} Part D + ${formatUsdCompact(top5MedicaidUsd)} Medicaid), using all-manufacturer totals matched on exact brand and generic name. Medicare Part B (${maxBY}) is reported in a separate table below.`,
    whyItMatters: `Hospital cost reports in this release cover the ${hospitalCohortLabel} (${uniqueHospitalCcns.size.toLocaleString('en-US')} unique facilities), and Open Payments reflects summary totals rather than individual transactions.`,
    takeaways: [
      `Top 5 Part D + Medicaid drugs (${combinedYear}, across all manufacturers, before rebates): ${formatUsdCompact(top5TotalUsd)} (${formatUsdCompact(top5PartDUsd)} Part D + ${formatUsdCompact(top5MedicaidUsd)} Medicaid).`,
      `Medicare Part B clinic-administered drugs (${maxBY}) are tracked separately and excluded from the Part D + Medicaid combined ranking.`,
      `Hospital cost reports cover ${hospitalReports.length.toLocaleString('en-US')} filings (${hospitalCohortLabel}) alongside ${formatRowCount(openPaymentsRowCount)} Open Payments summary records and ${formatRowCount(samExclusionsRowCount)} SAM.gov exclusion records.`,
    ],
    stats: [
      {
        label: `Top 5 Part D + Medicaid (${combinedYear})`,
        value: formatUsdCompact(top5TotalUsd),
        plainNote: `${formatUsdCompact(top5PartDUsd)} Part D + ${formatUsdCompact(top5MedicaidUsd)} Medicaid before rebates (all-manufacturer totals; excludes Part B)`,
        stafferNote: `cms_part_d + cms_medicaid (${combinedYear}, all_manufacturers)`,
      },
      {
        label: `Hospital cost reports (${hospitalCohortLabel})`,
        value: hospitalReports.length.toLocaleString('en-US'),
        plainNote: `${uniqueHospitalCcns.size.toLocaleString('en-US')} unique CMS hospital facilities`,
        stafferNote: `hospital_cost_reports · ${hospitalCohortLabel}`,
      },
      {
        label: 'Open Payments summary rows',
        value: formatRowCount(openPaymentsRowCount),
        plainNote: 'Aggregated summary records (not individual payments)',
        stafferNote: 'cms_open_payments_summaries · rows',
      },
      {
        label: 'SAM exclusion records',
        value: formatRowCount(samExclusionsRowCount),
        plainNote: 'Federal billing and contract exclusion observations',
        stafferNote: 'sam_exclusion_observations · rows',
      },
    ],
    comparisonChart: {
      id: 'cms-top-drugs-live',
      variant: 'stacked-composition',
      title: `Top Medicare Part D and Medicaid drugs (${combinedYear}, before rebates)`,
      subtitle: `Combined gross spending ($B, ${combinedYear}) from all-manufacturer totals matched on exact brand and generic name. Excludes Medicare Part B.`,
      primarySeriesName: `Medicare Part D ($B, ${combinedYear})`,
      secondarySeriesName: `Medicaid ($B, ${combinedYear})`,
      unit: 'usd',
      sourceTable: 'cms_part_d_drug_spending',
      points: chartPoints,
    },
    tables,
  };
}

// ---------------------------------------------------------------------------
// 5. REVOLVING DOOR & OFFICIAL FINANCIAL DISCLOSURES
// ---------------------------------------------------------------------------
export function buildRevolvingDoorInsight(
  base: InsightDashboard,
  identityDecisions: PersonIdentityDecisionRow[],
  senateTx: SenateDisclosureTxRow[],
  houseReports: HouseDisclosureReportRow[],
  courtDisclosuresRowCount: number,
  ctx: LiveBuildContext
): InsightDashboard {
  const accepted = identityDecisions.filter((r) => {
    const d = String(r.decision ?? '').toLowerCase();
    return d === 'accepted' || d === 'accept';
  });
  if (accepted.length === 0 && senateTx.length === 0) return base;

  const distinctWitnessKeys = new Set<string>();
  const distinctLobbyistIds = new Set<string>();
  let maxAsOfIso = '';

  const byOrg = new Map<string, { decisions: number; witnesses: Set<string>; lobbyists: Set<string> }>();
  for (const r of accepted) {
    const wk = String(r.witness_key_current ?? r.witness_key ?? r.stated_name ?? '').trim();
    if (wk) distinctWitnessKeys.add(wk);
    const lid = String(r.lda_lobbyist_id ?? r.external_native_id ?? '').trim();
    if (lid) distinctLobbyistIds.add(lid);
    const rawAsOf = toIsoDate(r.as_of ?? r.decided_at);
    if (rawAsOf && rawAsOf > maxAsOfIso) maxAsOfIso = rawAsOf;

    const org = String(r.witness_org ?? r.stated_org ?? '').trim();
    if (!org) continue;
    const cleanOrg = org.replace(/,\s*Washington,?\s*D\.?C\.?$/i, '').replace(/:\s*$/, '').trim();
    if (!cleanOrg) continue;
    const cur = byOrg.get(cleanOrg) ?? {
      decisions: 0,
      witnesses: new Set<string>(),
      lobbyists: new Set<string>(),
    };
    cur.decisions += 1;
    if (wk) cur.witnesses.add(wk);
    if (lid) cur.lobbyists.add(lid);
    byOrg.set(cleanOrg, cur);
  }

  const acceptedDecisionsCount = accepted.length;
  const distinctWitnessCount = distinctWitnessKeys.size;
  const distinctLobbyistCount = distinctLobbyistIds.size;
  const asOfDateLabel = maxAsOfIso ? formatShortDate(maxAsOfIso) : ctx.updatedDate;

  const topOrgs = [...byOrg.entries()]
    .sort((a, b) => b[1].decisions - a[1].decisions)
    .slice(0, 6);

  const houseTxTotal = houseReports.reduce((s, r) => s + Math.round(toNum(r.transaction_count)), 0);

  const chartPoints: ComparisonPoint[] = topOrgs.map(([org, info]) => ({
    label: truncateText(org, 44),
    meta: `${info.witnesses.size} distinct witness${info.witnesses.size === 1 ? '' : 'es'} · ${info.lobbyists.size} lobbyist${info.lobbyists.size === 1 ? '' : 's'}`,
    primaryValue: info.decisions,
    primaryLabel: `${info.decisions} accepted decisions`,
    note: `Accepted witness-to-lobbyist decisions for ${truncateText(org, 50)} (spicyentities.witness_appearance_decisions joined to congressional-tech.witnesses).`,
  }));

  const recentMatches = [...accepted]
    .filter((r) => Boolean(r.witness_name || r.stated_name || r.witness_key_current))
    .sort((a, b) =>
      toIsoDate(b.as_of ?? b.decided_at).localeCompare(toIsoDate(a.as_of ?? a.decided_at))
    )
    .slice(0, 8);

  const matchRows: DataTableRow[] = recentMatches.map((r, idx) => {
    const displayName =
      String(r.witness_name ?? r.stated_name ?? '').trim() ||
      String(r.witness_key_current ?? r.witness_key ?? 'Witness record').trim();
    const displayOrg =
      String(r.witness_org ?? r.stated_org ?? '').trim() || 'Not listed in witness roster';
    const chamberStr = r.chamber
      ? `${String(r.chamber).charAt(0).toUpperCase()}${String(r.chamber).slice(1).toLowerCase()} hearing`
      : String(r.role ?? 'Hearing witness -> LDA lobbyist').replace(/_/g, ' ');
    const lid = String(r.lda_lobbyist_id ?? r.external_native_id ?? '').trim();
    const pkg = String(r.witness_package_id ?? '').trim();
    return {
      id: `live-wad-${idx}`,
      cells: {
        person: displayName,
        org: truncateText(displayOrg, 48),
        role: chamberStr,
        verified: lid || formatShortDate(toIsoDate(r.as_of ?? r.decided_at)),
      },
      cellHrefs: pkg
        ? {
            person: {
              url: `https://www.govinfo.gov/app/details/${encodeURIComponent(pkg)}`,
              label: `Open hearing ${pkg} on GovInfo`,
              external: true,
            },
          }
        : undefined,
      sortValues: { verified: toIsoDate(r.as_of ?? r.decided_at) },
      stafferNote: `spicyentities.witness_appearance_decisions · witness_key_current ${r.witness_key_current ?? r.witness_key ?? 'N/A'} · lda_lobbyist_id ${lid || 'N/A'}`,
    };
  });

  const topSenateTx = [...senateTx]
    .filter((t) => toNum(t.amount_upper_usd) > 0 && t.asset_name)
    .sort((a, b) => {
      const amtDiff = toNum(b.amount_upper_usd) - toNum(a.amount_upper_usd);
      if (amtDiff !== 0) return amtDiff;
      return toIsoDate(b.transaction_date).localeCompare(toIsoDate(a.transaction_date));
    })
    .slice(0, 6);

  const txRows: DataTableRow[] = topSenateTx.map((t, idx) => {
    const ticker = t.ticker && t.ticker !== '--' ? ` (${t.ticker})` : '';
    return {
      id: `live-stx-${idx}`,
      cells: {
        asset: `${truncateText(String(t.asset_name ?? ''), 38)}${ticker}`,
        action: String(t.transaction_type ?? 'Trade'),
        owner: String(t.owner ?? 'Self'),
        amount: String(t.amount_raw ?? formatUsdCompact(toNum(t.amount_lower_usd))),
        date: formatShortDate(toIsoDate(t.transaction_date)),
      },
      sortValues: {
        amount: toNum(t.amount_upper_usd),
        date: toIsoDate(t.transaction_date),
      },
      stafferNote: `senate_disclosure_transactions · filing year ${t.filing_year ?? 'Recent'}`,
    };
  });

  const asOfSuffix = asOfDateLabel ? ` (as of ${asOfDateLabel})` : '';
  return {
    ...base,
    title: 'Witness appearances and financial disclosures',
    dataSource: 'live',
    releaseId: ctx.releaseId,
    updatedDate: asOfDateLabel,
    cardHeadline: `Lobbyist hearing appearances & official financial disclosures`,
    cardSummary: `${acceptedDecisionsCount.toLocaleString('en-US')} accepted witness-lobbyist decisions (${distinctWitnessCount.toLocaleString('en-US')} witness appearances, ${distinctLobbyistCount.toLocaleString('en-US')} LDA lobbyists${asOfSuffix}) plus STOCK Act trades and judge filings.`,
    cardStats: [
      { label: 'Accepted Decisions', value: acceptedDecisionsCount.toLocaleString('en-US') },
      { label: 'Witness Appearances', value: distinctWitnessCount.toLocaleString('en-US') },
      { label: 'Distinct Lobbyists', value: distinctLobbyistCount.toLocaleString('en-US') },
    ],
    plainSummary: `Federal ethics disclosures span three distinct public records: confirmed matches linking congressional hearing witness appearances to registered Senate LDA lobbyists, STOCK Act periodic transaction reports filed by members of Congress in dollar ranges, and annual federal judicial financial disclosure filings.`,
    whyItMatters: '',
    takeaways: [
      `Entity matching records ${acceptedDecisionsCount.toLocaleString('en-US')} accepted witness-to-lobbyist decisions${asOfSuffix}, spanning ${distinctWitnessCount.toLocaleString('en-US')} distinct witness appearances (one person can appear multiple times) and ${distinctLobbyistCount.toLocaleString('en-US')} distinct registered Senate LDA lobbyists.`,
      `Congressional STOCK Act records currently include ${senateTx.length.toLocaleString('en-US')} Senate transactions and ${houseTxTotal.toLocaleString('en-US')} House transactions across ${houseReports.length.toLocaleString('en-US')} Periodic Transaction Reports.`,
      `Federal judicial oversight covers ${courtDisclosuresRowCount.toLocaleString('en-US')} published federal judge financial disclosure filings.`,
    ],
    stats: [
      {
        label: 'Accepted Match Decisions',
        value: acceptedDecisionsCount.toLocaleString('en-US'),
        scopeNote: asOfDateLabel ? `As of ${asOfDateLabel}` : 'Confirmed match decisions',
        plainNote: `${distinctWitnessCount.toLocaleString('en-US')} witness appearances and ${distinctLobbyistCount.toLocaleString('en-US')} distinct LDA lobbyists (reported separately)`,
        stafferNote: "spicyentities.witness_appearance_decisions · decision='accepted'",
        targetSectionId: matchRows.length > 0 ? 'live-revolving-matches' : undefined,
      },
      {
        label: 'Witness appearances',
        value: distinctWitnessCount.toLocaleString('en-US'),
        scopeNote: 'Distinct hearing appearances (one person can appear multiple times)',
        plainNote: `Matched to ${distinctLobbyistCount.toLocaleString('en-US')} unique Senate LDA lobbyists`,
        stafferNote: 'COUNT(DISTINCT witness_key_current) · COUNT(DISTINCT lda_lobbyist_id)',
        targetSectionId: matchRows.length > 0 ? 'live-revolving-matches' : undefined,
      },
      {
        label: 'Senate & House Trades',
        value: formatRowCount(senateTx.length + houseTxTotal),
        plainNote: `${senateTx.length.toLocaleString('en-US')} Senate transactions · ${houseTxTotal.toLocaleString('en-US')} House transactions (${houseReports.length.toLocaleString('en-US')} PTRs)`,
        stafferNote: 'senate_disclosure_transactions + house_disclosure_reports',
        targetSectionId: txRows.length > 0 ? 'live-senate-stock-trades' : undefined,
      },
      {
        label: 'Judge Disclosures',
        value: formatRowCount(courtDisclosuresRowCount),
        plainNote: 'Federal judicial financial disclosure filings',
        stafferNote: 'court_financial_disclosures · rows',
      },
    ],
    comparisonChart: {
      id: 'revolving-door-orgs-live',
      title: 'Top stated organizations in accepted witness-lobbyist decisions',
      subtitle: `Ranked by confirmed witness-to-lobbyist matches from congressional hearing rosters${asOfSuffix}.`,
      primarySeriesName: 'Accepted Witness-Lobbyist Decisions',
      unit: 'count',
      sourceTable: 'spicyentities.witness-appearance-decisions',
      points: chartPoints,
    },
    tables: [
      {
        id: 'live-revolving-matches',
        title: 'Accepted hearing witness-to-lobbyist decisions',
        subtitle: `Confirmed matches linking congressional hearing witnesses to Senate LDA lobbyists${asOfSuffix}.`,
        scopeNote: `${acceptedDecisionsCount.toLocaleString('en-US')} accepted decisions · ${distinctWitnessCount.toLocaleString('en-US')} witness appearances · ${distinctLobbyistCount.toLocaleString('en-US')} distinct LDA lobbyists`,
        sourceTable: 'spicyentities.witness-appearance-decisions',
        columns: [
          { key: 'person', label: 'Hearing Witness' },
          { key: 'org', label: 'Stated Organization' },
          { key: 'role', label: 'Chamber / Context' },
          { key: 'verified', label: 'LDA Lobbyist ID', align: 'right', mono: true },
        ],
        rows: matchRows,
      },
      ...(txRows.length
        ? [
            {
              id: 'live-senate-stock-trades',
              title: 'Largest Recent Senate STOCK Act Financial Transactions',
              subtitle: 'Highest-value disclosed trades parsed from official Senate Periodic Transaction Reports (plotted on a log dollar range scale).',
              sourceTable: 'senate_disclosure_transactions',
              columns: [
                { key: 'asset', label: 'Asset & Ticker' },
                { key: 'action', label: 'Type' },
                { key: 'owner', label: 'Owner' },
                { key: 'amount', label: 'Disclosed Range', align: 'right' as const, mono: true },
                { key: 'date', label: 'Trade Date', align: 'right' as const, mono: true },
              ],
              rows: txRows,
              visual: {
                kind: 'range-bar' as const,
                minBound: 10_000,
                maxBound: Math.max(
                  10_000_000,
                  ...topSenateTx.map((t) => toNum(t.amount_upper_usd) * 1.4)
                ),
                ticks: [
                  { value: 15_000, label: '$15K' },
                  { value: 100_000, label: '$100K' },
                  { value: 1_000_000, label: '$1M' },
                  { value: 5_000_000, label: '$5M' },
                ],
                legend: [
                  { key: 'purchase', label: 'Purchase', color: '#245c3a' },
                  { key: 'sale', label: 'Sale', color: '#b84434' },
                  { key: 'other', label: 'Exchange / Other', color: '#9a6510' },
                ],
                items: topSenateTx.map((t, idx): RangeBarItem => {
                  const ticker = t.ticker && t.ticker !== '--' ? ` (${t.ticker})` : '';
                  const actRaw = String(t.transaction_type ?? 'Trade');
                  const actLower = actRaw.toLowerCase();
                  const directionKey: RangeBarItem['directionKey'] = actLower.includes('purchase')
                    ? 'purchase'
                    : actLower.includes('sale')
                      ? 'sale'
                      : 'other';
                  const color =
                    directionKey === 'purchase'
                      ? '#245c3a'
                      : directionKey === 'sale'
                        ? '#b84434'
                        : '#9a6510';
                  const low = Math.max(10_000, toNum(t.amount_lower_usd) || 15_000);
                  const high = Math.max(low * 1.3, toNum(t.amount_upper_usd) || low * 2);
                  return {
                    id: `live-stx-${idx}`,
                    label: `${truncateText(String(t.asset_name ?? ''), 38)}${ticker}`,
                    sublabel: String(t.owner ?? 'Self'),
                    lowValue: low,
                    highValue: high,
                    rangeLabel: String(t.amount_raw ?? `${formatUsdCompact(low)} - ${formatUsdCompact(high)}`),
                    directionKey,
                    directionLabel: actRaw,
                    color,
                    dateLabel: formatShortDate(toIsoDate(t.transaction_date)),
                    detail: `Owner: ${String(t.owner ?? 'Self')} · Trade date ${formatShortDate(toIsoDate(t.transaction_date))}.`,
                    stafferNote: `senate_disclosure_transactions · filing year ${t.filing_year ?? 'Recent'}`,
                  };
                }),
              },
            },
          ]
        : []),
    ],
  };
}

// ---------------------------------------------------------------------------
// 6. SCORECARDS VS. ACTUAL VOTES & DONORS
// ---------------------------------------------------------------------------
export function buildScorecardsInsight(
  base: InsightDashboard,
  publishers: ScorecardPublisherRow[],
  scorecards: ScorecardMetaRow[],
  ratings: ScorecardRatingRow[],
  links: ScorecardLinkRow[],
  comparisons: ScorecardComparisonRow[],
  members: MemberRow[],
  ctx: LiveBuildContext
): InsightDashboard {
  // Automatically pick latest LCV, Heritage Action, and AFL-CIO scorecards
  const pickLatest = (pubId: string): ScorecardMetaRow | undefined =>
    scorecards
      .filter((s) => String(s.publisher_id ?? '').toLowerCase() === pubId)
      .sort((a, b) => {
        const ay = toNum(a.year_text) || toNum(a.congress_text) * 20;
        const by = toNum(b.year_text) || toNum(b.congress_text) * 20;
        return by - ay;
      })[0];

  const lcvCard = pickLatest('lcv');
  const heritageCard = pickLatest('heritage_action');
  const aflCard = pickLatest('afl_cio');

  if (!lcvCard || !heritageCard) return base;

  const targetIds = new Set(
    [lcvCard.scorecard_id, heritageCard.scorecard_id, aflCard?.scorecard_id].filter(Boolean) as string[]
  );

  // Map (scorecard_id + publisher_member_key) -> bioguide_id
  const keyToBio = new Map<string, string>();
  for (const l of links) {
    if (!l.scorecard_id || !targetIds.has(l.scorecard_id) || !l.bioguide_id || !l.publisher_member_key) {
      continue;
    }
    keyToBio.set(`${l.scorecard_id}::${l.publisher_member_key}`, l.bioguide_id);
  }

  const memberByBio = new Map<string, MemberRow>();
  const houseBioBySeat = new Map<string, string>();
  const senateBioByStateLast = new Map<string, string>();
  for (const m of members) {
    if (!m.bioguide_id) continue;
    memberByBio.set(m.bioguide_id, m);
    const st = String(m.current_term_state ?? '').toUpperCase().trim();
    const tType = String(m.current_term_type ?? '').toLowerCase();
    if (st && tType === 'rep') {
      const distNum = Number(m.current_term_district ?? 0);
      const distKey = Number.isFinite(distNum) ? String(distNum) : '0';
      houseBioBySeat.set(`${st}:${distKey}`, m.bioguide_id);
    } else if (st && tType === 'sen') {
      const last = String(m.name_last ?? '').toLowerCase().replace(/[^a-z]/g, '');
      if (last) senateBioByStateLast.set(`${st}:${last}`, m.bioguide_id);
    }
  }

  const resolvePublisherMemberKey = (scorecardId: string, rawKey: string): string => {
    const linked = keyToBio.get(`${scorecardId}::${rawKey}`);
    if (linked) return linked;
    if (/^[A-Z]\d{6}$/.test(rawKey)) return rawKey;
    // Handle AFL-CIO style keys: "House:Rep.%20Aaron%20Bean:FL:4" or "Senate:Sen.%20Susan%20Collins:ME:"
    const parts = rawKey.split(':');
    if (parts.length >= 3) {
      const chamberPart = parts[0].toLowerCase();
      const statePart = parts[2].toUpperCase().trim();
      if (chamberPart === 'house' && parts.length >= 4) {
        const distPart = String(Number(parts[3] || 0));
        const bySeat = houseBioBySeat.get(`${statePart}:${distPart}`);
        if (bySeat) return bySeat;
      } else if (chamberPart === 'senate') {
        let decodedName = parts[1];
        try {
          decodedName = decodeURIComponent(parts[1]);
        } catch {
          // keep raw name if malformed encoding
        }
        const cleaned = decodedName
          .replace(/^(Sen\.|Rep\.)\s*/i, '')
          .replace(/\b(Jr\.?|Sr\.?|II|III|IV)\b/gi, '')
          .trim();
        const tokens = cleaned.split(/\s+/).filter(Boolean);
        const last = (tokens[tokens.length - 1] ?? '').toLowerCase().replace(/[^a-z]/g, '');
        if (last) {
          const bySen = senateBioByStateLast.get(`${statePart}:${last}`);
          if (bySen) return bySen;
        }
      }
    }
    return '';
  };

  // Extract 0-100 annual/overall score per bioguide_id
  const lcvByBio = new Map<string, number>();
  const heritageByBio = new Map<string, number>();
  const aflByBio = new Map<string, number>();

  for (const r of ratings) {
    if (!r.scorecard_id || !targetIds.has(r.scorecard_id)) continue;
    const metric = String(r.metric_id ?? '').toLowerCase();
    const val = toNum(r.value_number);
    if (val < 0 || val > 100) continue;

    const bio = resolvePublisherMemberKey(r.scorecard_id, String(r.publisher_member_key ?? ''));
    if (!bio) continue;

    if (r.scorecard_id === lcvCard.scorecard_id && (metric === 'annual' || metric === 'score')) {
      lcvByBio.set(bio, Math.round(val));
    } else if (
      r.scorecard_id === heritageCard.scorecard_id &&
      (metric === 'overall' || metric === 'session' || metric === 'score')
    ) {
      heritageByBio.set(bio, Math.round(val));
    } else if (
      aflCard &&
      r.scorecard_id === aflCard.scorecard_id &&
      (metric === 'senate:annual' || metric === 'house:annual' || metric === 'annual')
    ) {
      aflByBio.set(bio, Math.round(val));
    }
  }

  interface ScoredMember {
    bio: string;
    name: string;
    party: string;
    state: string;
    chamber: 'Senate' | 'House';
    seatLabel: string;
    lcv: number;
    heritage: number;
    afl?: number;
  }

  const scored: ScoredMember[] = [];
  for (const [bio, lcv] of lcvByBio.entries()) {
    const heritage = heritageByBio.get(bio);
    if (heritage == null) continue;
    const m = memberByBio.get(bio);
    if (!m) continue;
    const partyRaw = String(m.current_term_party ?? '');
    const party = partyRaw.startsWith('Dem')
      ? 'D'
      : partyRaw.startsWith('Rep')
        ? 'R'
        : partyRaw.startsWith('Ind')
          ? 'I'
          : '';
    if (!party) continue;
    const state = String(m.current_term_state ?? '');
    const chamber: 'Senate' | 'House' =
      String(m.current_term_type ?? '').toLowerCase() === 'sen' ? 'Senate' : 'House';
    const fullName =
      String(m.name_official_full ?? '').trim() ||
      `${m.name_first ?? ''} ${m.name_last ?? ''}`.trim();
    if (!fullName) continue;
    const seatLabel =
      chamber === 'Senate'
        ? `${party} · ${state} (Senate)`
        : `${party} · ${state}-${m.current_term_district ?? 'AL'} (House)`;
    scored.push({
      bio,
      name: chamber === 'Senate' ? `Sen. ${fullName}` : `Rep. ${fullName}`,
      party,
      state,
      chamber,
      seatLabel,
      lcv,
      heritage,
      afl: aflByBio.get(bio),
    });
  }

  if (scored.length === 0) return base;

  const avgGroup = (list: ScoredMember[]) => {
    if (list.length === 0) return { lcv: 0, heritage: 0, count: 0 };
    const lcv = Math.round(list.reduce((s, m) => s + m.lcv, 0) / list.length);
    const heritage = Math.round(list.reduce((s, m) => s + m.heritage, 0) / list.length);
    return { lcv, heritage, count: list.length };
  };

  const senD = avgGroup(scored.filter((m) => m.chamber === 'Senate' && (m.party === 'D' || m.party === 'I')));
  const senR = avgGroup(scored.filter((m) => m.chamber === 'Senate' && m.party === 'R'));
  const houseD = avgGroup(scored.filter((m) => m.chamber === 'House' && m.party === 'D'));
  const houseR = avgGroup(scored.filter((m) => m.chamber === 'House' && m.party === 'R'));

  const chartPoints: ComparisonPoint[] = [
    {
      label: 'Senate Democrats & Independents',
      meta: `${senD.count} sitting Senators`,
      primaryValue: senD.lcv,
      primaryLabel: `${senD.lcv}% LCV`,
      secondaryValue: senD.heritage,
      secondaryLabel: `${senD.heritage}% Heritage`,
      note: `Average ${lcvCard.year_text ?? '2025'} LCV environmental score vs. ${heritageCard.congress_text ?? '119'}th Congress Heritage Action conservative score.`,
    },
    {
      label: 'Senate Republicans',
      meta: `${senR.count} sitting Senators`,
      primaryValue: senR.lcv,
      primaryLabel: `${senR.lcv}% LCV`,
      secondaryValue: senR.heritage,
      secondaryLabel: `${senR.heritage}% Heritage`,
      note: `Average Senate Republican alignment across ${senR.count} matched lawmakers.`,
    },
    {
      label: 'House Democrats',
      meta: `${houseD.count} sitting Representatives`,
      primaryValue: houseD.lcv,
      primaryLabel: `${houseD.lcv}% LCV`,
      secondaryValue: houseD.heritage,
      secondaryLabel: `${houseD.heritage}% Heritage`,
      note: `Average House Democratic alignment across ${houseD.count} matched lawmakers.`,
    },
    {
      label: 'House Republicans',
      meta: `${houseR.count} sitting Representatives`,
      primaryValue: houseR.lcv,
      primaryLabel: `${houseR.lcv}% LCV`,
      secondaryValue: houseR.heritage,
      secondaryLabel: `${houseR.heritage}% Heritage`,
      note: `Average House Republican alignment across ${houseR.count} matched lawmakers.`,
    },
  ];

  // Pick 8 most bipartisan / crossover lawmakers (smallest |lcv - heritage| difference!)
  const crossoverMembers = [...scored]
    .sort((a, b) => {
      const diffA = Math.abs(a.lcv - a.heritage);
      const diffB = Math.abs(b.lcv - b.heritage);
      if (diffA !== diffB) return diffA - diffB;
      return b.lcv + b.heritage - (a.lcv + a.heritage);
    })
    .slice(0, 8);

  const memberRows: DataTableRow[] = crossoverMembers.map((m) => ({
    id: `live-sc-${m.bio}`,
    cells: {
      lawmaker: m.name,
      seat: m.seatLabel,
      lcv: `${m.lcv}%`,
      heritage: `${m.heritage}%`,
      afl: m.afl != null ? `${m.afl}%` : 'N/A',
    },
    sortValues: {
      lcv: m.lcv,
      heritage: m.heritage,
      afl: m.afl ?? -1,
    },
    stafferNote: `bioguide_id ${m.bio} · ${lcvCard.scorecard_id} vs ${heritageCard.scorecard_id}`,
  }));

  // Compute real roll-call verification coverage from scorecard_action_comparisons
  // Live catalog statuses: 'same', 'different', 'not_voting', 'present' = verified against Congress.gov roll calls;
  // 'unresolved' / 'not_applicable' = not matched to a federal roll-call record.
  const VERIFIED_STATUSES = new Set([
    'same',
    'different',
    'not_voting',
    'present',
    'match',
    'matched',
    'exact_match',
  ]);
  const compByCard = new Map<string, { matched: number; total: number }>();
  let totalVerified = 0;
  for (const c of comparisons) {
    const sid = String(c.scorecard_id ?? '');
    if (!sid) continue;
    const cur = compByCard.get(sid) ?? { matched: 0, total: 0 };
    cur.total += 1;
    const st = String(c.comparison_status ?? '').toLowerCase();
    if (VERIFIED_STATUSES.has(st)) {
      cur.matched += 1;
      totalVerified += 1;
    }
    compByCard.set(sid, cur);
  }

  const scNameById = new Map(scorecards.map((s) => [s.scorecard_id ?? '', s]));
  const topVerifiedCards: ScorecardItem[] = [...compByCard.entries()]
    .filter(([, v]) => v.total >= 100 && v.matched > 0)
    .sort((a, b) => b[1].matched - a[1].matched)
    .slice(0, 3)
    .map(([sid, v]) => {
      const meta = scNameById.get(sid);
      const pct = Math.round((v.matched / v.total) * 100);
      return {
        group: meta?.publisher_name_text ?? sid,
        topic: `Roll-call verification · ${v.total.toLocaleString('en-US')} votes checked`,
        score: pct,
        maxScore: 100,
        cycle: meta?.year_text ?? (meta?.congress_text ? `${meta.congress_text}th Congress` : 'Latest'),
        plainNote: `${v.matched.toLocaleString('en-US')} of ${v.total.toLocaleString('en-US')} scored member votes verified against official Congress.gov roll calls (not an ideology score).`,
        stafferMethodology: `scorecard_action_comparisons · ${sid}`,
      };
    });

  const crossoverCount = scored.filter(
    (m) => Math.abs(m.lcv - m.heritage) <= 50
  ).length;

  return {
    ...base,
    title: 'Advocacy scorecards and congressional votes',
    dataSource: 'live',
    releaseId: ctx.releaseId,
    updatedDate: ctx.updatedDate,
    cardHeadline: `${publishers.length} advocacy publishers & ${scorecards.length} scorecards across ${scored.length} sitting lawmakers`,
    cardSummary: `Compares ${lcvCard.year_text ?? '2025'} LCV environmental, ${heritageCard.congress_text ?? '119'}th Heritage Action conservative, and AFL-CIO labor ratings against official roll calls.`,
    cardStats: [
      { label: 'Publishers', value: String(publishers.length) },
      { label: 'Editions', value: String(scorecards.length) },
      { label: 'Matched Members', value: String(scored.length) },
    ],
    plainSummary: `Interest groups across the political spectrum publish 0-to-100 scorecards grading every member of Congress. A score is NOT a neutral "quality" grade: it measures the percentage of times a lawmaker voted the way that specific advocacy group wanted (for example, LCV grades environmental votes, AFL-CIO grades labor union priorities, and Heritage Action grades conservative positions).`,
    whyItMatters: `Viewing opposing scorecards side by side across all ${scored.length} matched members of Congress prevents cherry-picking and immediately reveals the ${crossoverCount} moderate or crossover lawmakers who split their votes between opposing coalitions.`,
    takeaways: [
      `Public records track ${publishers.length} advocacy publishers and ${scorecards.length} historical scorecard editions, with ${formatRowCount(comparisons.length)} individual scored votes audited against official Congress.gov roll-call records.`,
      `In the 119th Congress / 2025 cohort, Senate Democrats averaged ${senD.lcv}% LCV vs. ${senD.heritage}% Heritage Action, while Senate Republicans averaged ${senR.lcv}% LCV vs. ${senR.heritage}% Heritage Action.`,
      `${crossoverCount} sitting lawmakers recorded a crossover gap of 50 points or less between environmental (LCV) and conservative (Heritage Action) scorecards, listed in the table below.`,
    ],
    stats: [
      {
        label: 'Scorecard Publishers',
        value: String(publishers.length),
        plainNote: 'Environmental, labor, business & conservative',
        stafferNote: 'scorecard_publishers · catalog rows',
      },
      {
        label: 'Scorecard Editions',
        value: String(scorecards.length),
        plainNote: `${formatRowCount(ratings.length)} published member scores`,
        stafferNote: 'scorecards + scorecard_member_ratings',
      },
      {
        label: 'Cross-Matched Seats',
        value: String(scored.length),
        plainNote: 'Sitting lawmakers in both LCV & Heritage',
        stafferNote: 'scorecard_member_links -> members',
      },
      {
        label: 'Votes Matched',
        value: formatRowCount(totalVerified || comparisons.length),
        plainNote: 'Checked against Congress.gov roll calls',
        stafferNote: 'scorecard_action_comparisons',
      },
    ],
    comparisonChart: {
      id: 'scorecard-party-chamber-live',
      variant: 'polarization-dumbbell',
      title: 'Environmental (LCV) vs. Conservative (Heritage Action) Party Averages',
      subtitle: `Shared 0-to-100% alignment scale across ${scored.length} matched sitting members of Congress (${lcvCard.scorecard_id} vs. ${heritageCard.scorecard_id}). Connecting bars highlight the exact partisan gap.`,
      primarySeriesName: 'LCV Environmental Score (%)',
      secondarySeriesName: 'Heritage Action Conservative Score (%)',
      unit: 'percent',
      sourceTable: 'scorecard_member_ratings',
      points: chartPoints,
    },
    tables: [
      {
        id: 'live-crossover-lawmakers',
        title: 'Most Bipartisan / Crossover Sitting Lawmakers',
        subtitle: 'Sitting members of Congress with the tightest spread across LCV environmental, Heritage Action conservative, and AFL-CIO labor ratings (0% to 100% scale).',
        sourceTable: 'scorecard_member_ratings',
        columns: [
          { key: 'lawmaker', label: 'Lawmaker' },
          { key: 'seat', label: 'Party & Seat', mono: true },
          { key: 'lcv', label: 'LCV', align: 'right', mono: true },
          { key: 'heritage', label: 'Heritage', align: 'right', mono: true },
          { key: 'afl', label: 'AFL-CIO', align: 'right', mono: true },
        ],
        rows: memberRows,
        visual: {
          kind: 'dumbbell',
          min: 0,
          max: 100,
          unit: '%',
          series: [
            { key: 'lcv', label: 'LCV Environmental', color: '#245c3a' },
            { key: 'heritage', label: 'Heritage Conservative', color: '#995e0d' },
            { key: 'afl', label: 'AFL-CIO Labor', color: '#2f6f8f' },
          ],
          items: crossoverMembers.map((m): DumbbellItem => {
            const dots = [
              { seriesKey: 'lcv', value: m.lcv, label: `${m.lcv}%` },
              { seriesKey: 'heritage', value: m.heritage, label: `${m.heritage}%` },
              ...(m.afl != null
                ? [{ seriesKey: 'afl', value: m.afl, label: `${m.afl}%` }]
                : []),
            ];
            const span = computeDumbbellSpan(dots.map((d) => d.value));
            return {
              id: `live-sc-${m.bio}`,
              label: m.name,
              sublabel: m.seatLabel,
              dots,
              spreadLabel: `${span.spread}-pt total spread`,
              stafferNote: `bioguide_id ${m.bio} · ${lcvCard.scorecard_id} vs ${heritageCard.scorecard_id}`,
            };
          }),
        },
      },
    ],
    scorecardSectionTitle: 'Scorecard Roll-Call Verification Coverage',
    scorecards: topVerifiedCards.length ? topVerifiedCards : base.scorecards,
  };
}
