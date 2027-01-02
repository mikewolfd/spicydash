import type { ComparisonPoint } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import { asNumber, formatIsoDate } from '../../../utils/civicPrimitives.ts';
import { computeYoYPercent } from '../../../utils/chartMath.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import {
  formatShortDate,
  type CboCostEstimateRow,
  type CboEvalActualRow,
  type CboHistoricalBudgetRow,
  type CoreInsightLoaderContext,
  type LiveBuildContext,
  type TreasuryDebtRow,
  type TreasuryStatementRow,
} from './coreTypes.ts';
import { scaledUsdChart, usdStat, type KeyedStat } from '../insightStats.ts';

/** Amounts for one fiscal year, in billions of dollars. */
interface FyBudgetEntry {
  outlayTotal: number;
  mandatory: number;
  socialSecurity: number;
  medicare: number;
  medicaid: number;
  discretionary: number;
  defense: number;
  nondefense: number;
  netInterest: number;
  revenueTotal: number;
  /** Published deficit as a share of GDP, in percent, when the source gives one. */
  deficitPctGdp: number | null;
  gdp: number;
  indivTax: number;
  payrollTax: number;
  corpTax: number;
}

type BudgetAmountKey = Exclude<keyof FyBudgetEntry, 'deficitPctGdp' | 'gdp'>;

function emptyFyBudgetEntry(): FyBudgetEntry {
  return {
    outlayTotal: 0,
    mandatory: 0,
    socialSecurity: 0,
    medicare: 0,
    medicaid: 0,
    discretionary: 0,
    defense: 0,
    nondefense: 0,
    netInterest: 0,
    revenueTotal: 0,
    deficitPctGdp: null,
    gdp: 0,
    indivTax: 0,
    payrollTax: 0,
    corpTax: 0,
  };
}

function entryFor(byFy: Map<number, FyBudgetEntry>, fy: number): FyBudgetEntry {
  const entry = byFy.get(fy) ?? emptyFyBudgetEntry();
  byFy.set(fy, entry);
  return entry;
}

const HISTORICAL_VARIABLES: Readonly<Record<string, BudgetAmountKey>> = {
  outlays: 'outlayTotal',
  revenues: 'revenueTotal',
  outlays_net_interest: 'netInterest',
  mand_total: 'mandatory',
  mand_social_security: 'socialSecurity',
  mand_medicare: 'medicare',
  mand_medicaid: 'medicaid',
  disc_total: 'discretionary',
  disc_defense: 'defense',
  disc_nondefense: 'nondefense',
  rev_individual_income: 'indivTax',
  rev_payroll: 'payrollTax',
  rev_corporate_income: 'corpTax',
};

const GDP_SHARE_UNITS = new Set(['% of gdp', 'percent_of_gdp']);
const DEFICIT_SHARE_VARIABLES = new Set(['deficit_total_gdp_share', 'deficit_total']);

function readHistoricalBudget(rows: CboHistoricalBudgetRow[]): {
  byFy: Map<number, FyBudgetEntry>;
  vintage: string;
} {
  const byFy = new Map<number, FyBudgetEntry>();
  const vintage = rows
    .map((r) => String(r.vintage ?? '').trim())
    .reduce((latest, v) => (v > latest ? v : latest), '');
  for (const r of rows) {
    if (String(r.vintage ?? '').trim() !== vintage) continue;
    const fy = Number(String(r.date ?? '').trim().match(/^FY(\d{4})$/i)?.[1] ?? 0);
    if (fy < 1990 || r.value == null) continue;
    const unit = String(r.unit ?? '').trim().toLowerCase();
    const variable = String(r.variable ?? '').trim().toLowerCase();
    if (GDP_SHARE_UNITS.has(unit) && DEFICIT_SHARE_VARIABLES.has(variable)) {
      // CBO prints a deficit as a negative share.
      entryFor(byFy, fy).deficitPctGdp = -asNumber(r.value);
    } else if (unit === 'billions_of_dollars' && HISTORICAL_VARIABLES[variable]) {
      entryFor(byFy, fy)[HISTORICAL_VARIABLES[variable]] = asNumber(r.value);
    }
  }
  return { byFy, vintage };
}

const EVAL_REVENUE_CATEGORIES: Readonly<Record<string, BudgetAmountKey>> = {
  Total: 'revenueTotal',
  'Individual Income Taxes': 'indivTax',
  'Payroll Taxes': 'payrollTax',
  'Corporate Income Taxes': 'corpTax',
};

const EVAL_OUTLAY_SUBCATEGORIES: Readonly<Record<string, BudgetAmountKey>> = {
  'Social Security': 'socialSecurity',
  Medicare: 'medicare',
  Medicaid: 'medicaid',
  'Defense Discretionary': 'defense',
  'Nondefense Discretionary': 'nondefense',
};

const EVAL_OUTLAY_TOTALS: Readonly<Record<string, BudgetAmountKey>> = {
  'Total|Total': 'outlayTotal',
  'Mandatory|Total Mandatory': 'mandatory',
  'Mandatory|Total': 'mandatory',
  'Discretionary|Total Discretionary': 'discretionary',
  'Discretionary|Total': 'discretionary',
};

function evalActualKey(row: CboEvalActualRow): BudgetAmountKey | undefined {
  const category = String(row.category ?? '').trim();
  const subcategory = String(row.subcategory ?? '').trim();
  if (row.component === 'revenue') return EVAL_REVENUE_CATEGORIES[category];
  if (row.component !== 'outlay') return undefined;
  if (category === 'Net Interest') return 'netInterest';
  return EVAL_OUTLAY_TOTALS[`${category}|${subcategory}`] ?? EVAL_OUTLAY_SUBCATEGORIES[subcategory];
}

function readEvalActuals(rows: CboEvalActualRow[]): Map<number, FyBudgetEntry> {
  const byFy = new Map<number, FyBudgetEntry>();
  for (const r of rows) {
    const fy = Math.round(asNumber(r.fiscal_year));
    if (fy < 1990) continue;
    const entry = entryFor(byFy, fy);
    entry.gdp = Math.max(entry.gdp, asNumber(r.gdp_billions));
    const key = evalActualKey(r);
    if (key) entry[key] = asNumber(r.actual_value_billions);
  }
  return byFy;
}

/** One complete fiscal year with every derived amount and share worked out once. */
interface FiscalYear {
  fy: number;
  entry: FyBudgetEntry;
  outlaysUsd: number;
  revenueUsd: number;
  interestUsd: number;
  /** Positive when the government spent more than it collected. */
  deficitUsd: number;
  /** "$1.78T deficit" or "$236B surplus". */
  balanceText: string;
  /** "5.8% of GDP", or empty when neither the share nor GDP is available. */
  gdpShareText: string;
  outlayPct: (billions: number) => number;
  revenuePct: (billions: number) => number;
}

function toFiscalYear(fy: number, entry: FyBudgetEntry): FiscalYear {
  const deficitB = entry.outlayTotal - entry.revenueTotal;
  const pctGdp =
    entry.deficitPctGdp ?? (entry.gdp > 0 ? (deficitB / entry.gdp) * 100 : null);
  const share = (whole: number) => (billions: number) => Math.round((billions / whole) * 100);
  return {
    fy,
    entry,
    outlaysUsd: entry.outlayTotal * 1e9,
    revenueUsd: entry.revenueTotal * 1e9,
    interestUsd: entry.netInterest * 1e9,
    deficitUsd: deficitB * 1e9,
    balanceText: `${formatUsdCompact(Math.abs(deficitB) * 1e9)} ${deficitB >= 0 ? 'deficit' : 'surplus'}`,
    gdpShareText: pctGdp == null ? '' : `${Math.abs(pctGdp).toFixed(1)}% of GDP`,
    outlayPct: share(entry.outlayTotal),
    revenuePct: share(entry.revenueTotal),
  };
}

function aggregateBudgetYears(
  evalActuals: CboEvalActualRow[],
  historicalBudget: CboHistoricalBudgetRow[]
): { completeYears: FiscalYear[]; usedHistoricalBudget: boolean; activeVintage: string } {
  const complete = (byFy: Map<number, FyBudgetEntry>): FiscalYear[] =>
    [...byFy.entries()]
      .filter(([, v]) => v.outlayTotal > 0 && v.revenueTotal > 0)
      .sort((a, b) => a[0] - b[0])
      .map(([fy, entry]) => toFiscalYear(fy, entry));

  const historical = readHistoricalBudget(historicalBudget);
  const historicalYears = complete(historical.byFy);
  if (historicalYears.length > 0) {
    return {
      completeYears: historicalYears,
      usedHistoricalBudget: true,
      activeVintage: historical.vintage,
    };
  }
  return {
    completeYears: complete(readEvalActuals(evalActuals)),
    usedHistoricalBudget: false,
    activeVintage: '',
  };
}

/**
 * The final Treasury statement of a fiscal year comes out in October. CBO adds the year to its
 * tables months later, so until then the newest totals come from Treasury, without the parts.
 */
function newerTreasuryYears(statements: TreasuryStatementRow[], afterFy: number): FiscalYear[] {
  const byFy = new Map<number, { reportDate: string; entry: FyBudgetEntry }>();
  for (const row of statements) {
    const fy = Math.round(asNumber(row.economic_fiscal_year));
    const reportDate = formatIsoDate(row.report_date);
    if (row.period_kind !== 'fiscal_year_to_date' || fy <= afterFy) continue;
    if (formatIsoDate(row.period_end) !== `${fy}-09-30`) continue;
    const outlayTotal = asNumber(row.budget_outlays_usd) / 1e9;
    const revenueTotal = asNumber(row.budget_receipts_usd) / 1e9;
    if (outlayTotal <= 0 || revenueTotal <= 0) continue;
    if ((byFy.get(fy)?.reportDate ?? '') > reportDate) continue;
    byFy.set(fy, { reportDate, entry: { ...emptyFyBudgetEntry(), outlayTotal, revenueTotal } });
  }
  return [...byFy].sort((a, b) => a[0] - b[0]).map(([fy, { entry }]) => toFiscalYear(fy, entry));
}

/** Formats spending breakdown items in uniform trillions when any item reaches $1T, else billions. */
function formatUniformBudgetAmount(amountUsd: number, useTrillions: boolean): string {
  if (useTrillions) {
    return `$${(amountUsd / 1e12).toFixed(2)}T`;
  }
  return `$${(amountUsd / 1e9).toFixed(1)}B`;
}

function buildBudgetSpendingItems(params: {
  year: FiscalYear;
  cboSourceTable: string;
  hasFullSplit: boolean;
  debtNote: string;
}) {
  const { year, cboSourceTable, hasFullSplit, debtNote } = params;
  const { fy: latestFy, entry: latest, outlayPct } = year;
  const otherMandatoryB = Math.max(0, latest.mandatory - latest.socialSecurity - latest.medicare);
  const useTrillions = Math.max(
    latest.socialSecurity,
    latest.medicare,
    otherMandatoryB,
    latest.defense,
    latest.nondefense,
    latest.mandatory,
    latest.discretionary,
    latest.netInterest
  ) >= 1000;
  const fmt = (usd: number) => formatUniformBudgetAmount(usd, useTrillions);
  const interestItem = {
    label: 'Net interest on federal debt',
    amountUsd: year.interestUsd,
    valueLabel: fmt(year.interestUsd),
    sharePct: outlayPct(latest.netInterest),
    sourceLabel: `FY ${latestFy} net interest outlays.${debtNote}`,
    filingRef: `${cboSourceTable} · FY${latestFy} · Net Interest`,
  };

  if (hasFullSplit) {
    return [
      {
        label: 'Social Security (mandatory)',
        destination: { kind: 'topic', topicId: 'social-security' } as const,
        amountUsd: latest.socialSecurity * 1e9,
        valueLabel: fmt(latest.socialSecurity * 1e9),
        sharePct: outlayPct(latest.socialSecurity),
        sourceLabel: 'Earned benefits, funded mostly by payroll taxes.',
        filingRef: `${cboSourceTable} · FY${latestFy} · Social Security`,
      },
      {
        label: 'Medicare (mandatory)',
        destination: { kind: 'topic', topicId: 'medicare' } as const,
        amountUsd: latest.medicare * 1e9,
        valueLabel: fmt(latest.medicare * 1e9),
        sharePct: outlayPct(latest.medicare),
        sourceLabel: 'Hospital care (Part A) via payroll taxes; Part B and Part D via premiums and general revenues.',
        filingRef: `${cboSourceTable} · FY${latestFy} · Medicare`,
      },
      {
        label: 'Medicaid and other mandatory (net of offsetting receipts)',
        amountUsd: otherMandatoryB * 1e9,
        valueLabel: fmt(otherMandatoryB * 1e9),
        sharePct: outlayPct(otherMandatoryB),
        sourceLabel: `Medicaid (${fmt(latest.medicaid * 1e9)}), income security, veterans benefits, federal retirement, and other mandatory programs net of offsetting receipts.`,
        filingRef: `${cboSourceTable} · FY${latestFy} · Other Mandatory`,
      },
      {
        label: 'National defense (discretionary)',
        amountUsd: latest.defense * 1e9,
        valueLabel: fmt(latest.defense * 1e9),
        sharePct: outlayPct(latest.defense),
        sourceLabel: 'Annually appropriated defense spending.',
        filingRef: `${cboSourceTable} · FY${latestFy} · Defense`,
      },
      {
        label: 'Nondefense discretionary',
        amountUsd: latest.nondefense * 1e9,
        valueLabel: fmt(latest.nondefense * 1e9),
        sharePct: outlayPct(latest.nondefense),
        sourceLabel: 'Annually appropriated civilian agencies, courts, highways, VA healthcare, and research.',
        filingRef: `${cboSourceTable} · FY${latestFy} · Nondefense`,
      },
      interestItem,
    ];
  }

  return [
    {
      label: 'Mandatory programs',
      amountUsd: latest.mandatory * 1e9,
      valueLabel: fmt(latest.mandatory * 1e9),
      sharePct: outlayPct(latest.mandatory),
      sourceLabel: 'Social Security, Medicare, Medicaid, and other standing-law programs.',
      filingRef: `${cboSourceTable} · FY${latestFy} · Mandatory`,
    },
    {
      label: 'Discretionary budgets',
      amountUsd: latest.discretionary * 1e9,
      valueLabel: fmt(latest.discretionary * 1e9),
      sharePct: outlayPct(latest.discretionary),
      sourceLabel: 'Defense and civilian agency budgets appropriated annually.',
      filingRef: `${cboSourceTable} · FY${latestFy} · Discretionary`,
    },
    interestItem,
  ];
}

interface FederalDebt {
  totalUsd: number;
  publicUsd: number;
  asOf: string;
  asOfLabel: string;
}

function latestFederalDebt(debtObs: TreasuryDebtRow[]): FederalDebt | null {
  const latest = [...debtObs]
    .filter((d) => asNumber(d.total_debt_usd) > 0 && formatIsoDate(d.record_date))
    .sort((a, b) => formatIsoDate(b.record_date).localeCompare(formatIsoDate(a.record_date)))[0];
  if (!latest) return null;
  const asOf = formatIsoDate(latest.record_date);
  return {
    totalUsd: asNumber(latest.total_debt_usd),
    publicUsd: asNumber(latest.public_debt_usd),
    asOf,
    asOfLabel: formatShortDate(asOf),
  };
}

/** Parts of a year's spending. A part with no source row is left out, never shown as $0. */
function spendingBreakdown(entry: FyBudgetEntry): string | undefined {
  const parts = (
    [
      ['Mandatory', entry.mandatory],
      ['Discretionary', entry.discretionary],
      ['Net interest', entry.netInterest],
    ] as const
  )
    .filter(([, billions]) => billions > 0)
    .map(([label, billions]) => `${label} ${formatUsdCompact(billions * 1e9)}`);
  return parts.length > 0 ? `${parts.join(' · ')}.` : undefined;
}

function budgetChartPoints(years: FiscalYear[], cboMaxFy: number): ComparisonPoint[] {
  return years.map((year, idx) => {
    const { entry } = year;
    const previous = idx > 0 ? years[idx - 1].entry : null;
    const yoy = previous ? computeYoYPercent(entry.outlayTotal, previous.outlayTotal) : null;
    const isTreasurySplice = year.fy > cboMaxFy;
    return {
      label: isTreasurySplice ? `FY ${year.fy}*` : `FY ${year.fy}`,
      callout:
        yoy != null
          ? `Spending ${yoy >= 0 ? `+${yoy.toFixed(1)}%` : `−${Math.abs(yoy).toFixed(1)}%`}`
          : 'First year shown',
      meta: `${year.balanceText}${year.gdpShareText ? ` (${year.gdpShareText})` : ''}${isTreasurySplice ? ' · Treasury MTS' : ''}`,
      primaryValue: Number((entry.outlayTotal / 1000).toFixed(2)),
      primaryLabel: `${formatUsdCompact(year.outlaysUsd)} spending`,
      secondaryValue: Number((entry.revenueTotal / 1000).toFixed(2)),
      secondaryLabel: `${formatUsdCompact(year.revenueUsd)} revenue`,
      lineValue: Number((year.deficitUsd / 1e12).toFixed(2)),
      lineLabel: year.balanceText,
      isAlternateSource: isTreasurySplice || undefined,
      note: isTreasurySplice
        ? 'Preliminary full-year total from Treasury Final Monthly Statement; CBO program breakdown not yet published.'
        : spendingBreakdown(entry),
    };
  });
}

function budgetPreview(year: FiscalYear, hasFullSplit: boolean): InsightDashboard['stackedPreview'] {
  const { entry, outlayPct } = year;
  const benefitsB = entry.socialSecurity + entry.medicare;
  const segments: [label: string, billions: number, color: string][] = hasFullSplit
    ? [
        ['Social Security and Medicare', benefitsB, 'var(--color-chart-1)'],
        ['Medicaid and other', Math.max(0, entry.mandatory - benefitsB), 'var(--color-chart-5)'],
      ]
    : [['mandatory', entry.mandatory, 'var(--color-chart-1)']];
  segments.push(
    ['discretionary', entry.discretionary, 'var(--color-chart-3)'],
    ['interest', entry.netInterest, 'var(--color-chart-2)']
  );
  return segments.filter(([, billions]) => billions > 0).map(([label, billions, color]) => {
    const pct = outlayPct(billions);
    return { label: `${pct}% ${label}`, pct, color };
  });
}

/** Where the amounts of one year come from. */
interface YearSource {
  note: string;
  table: string;
}

function budgetStats(
  year: FiscalYear,
  yearSource: YearSource,
  detail: FiscalYear,
  detailSource: YearSource,
  debt: FederalDebt | null
): KeyedStat[] {
  const period = `FY ${year.fy}`;
  const detailPeriod = `FY ${detail.fy}`;
  const share = year.gdpShareText ? `, or ${year.gdpShareText}` : '';
  return [
    usdStat({
      key: 'outlays',
      label: `${period} outlays`,
      value: year.outlaysUsd,
      periodLabel: period,
      plainNote: `Total federal spending. ${yearSource.note}.`,
      stafferNote: `${yearSource.table} · FY${year.fy}`,
    }),
    usdStat({
      key: 'revenue',
      label: `${period} revenue`,
      value: year.revenueUsd,
      periodLabel: period,
      plainNote: `Leaves a ${year.balanceText}${share}, worked out before rounding.`,
      stafferNote: `${yearSource.table} · revenues`,
    }),
    ...(detail.interestUsd > 0
      ? [
          usdStat({
            key: 'net-interest',
            label: `${detailPeriod} net interest`,
            value: detail.interestUsd,
            periodLabel: detailPeriod,
            plainNote: `${detail.outlayPct(detail.entry.netInterest)}% of ${detailPeriod} spending`,
            stafferNote: `${detailSource.table} · net interest`,
          }),
        ]
      : []),
    ...(debt
      ? [
          debt.publicUsd > 0
            ? usdStat({
                key: 'public-debt',
                label: 'Debt held by the public',
                value: debt.publicUsd,
                asOfDate: debt.asOf,
                plainNote: `Borrowed from investors on ${debt.asOfLabel}. Gross federal debt (including intragovernmental trust funds) was ${formatUsdCompact(debt.totalUsd)}.`,
                scopeNote: 'Treasury daily figure, separate from fiscal-year totals',
                stafferNote: 'treasury_debt_observations · public_debt_usd latest',
              })
            : usdStat({
                key: 'gross-debt',
                label: 'Treasury gross debt',
                value: debt.totalUsd,
                asOfDate: debt.asOf,
                plainNote: `Total owed on ${debt.asOfLabel}.`,
                scopeNote: 'Treasury daily figure, separate from fiscal-year totals',
                stafferNote: 'treasury_debt_observations · latest',
              }),
        ]
      : []),
  ];
}

export function buildBudgetInsight(
  base: InsightDashboard,
  evalActuals: CboEvalActualRow[],
  debtObs: TreasuryDebtRow[],
  _costEstimates: CboCostEstimateRow[],
  ctx: LiveBuildContext,
  historicalBudget: CboHistoricalBudgetRow[] = [],
  treasuryStatements: TreasuryStatementRow[] = []
): InsightDashboard {
  const { completeYears, usedHistoricalBudget, activeVintage } =
    aggregateBudgetYears(evalActuals, historicalBudget);
  // The parts of spending and revenue come from CBO, so their year can be older than the totals.
  const detail = completeYears.at(-1);
  if (!detail) return base;

  const treasuryYears = newerTreasuryYears(treasuryStatements, detail.fy);
  const latest = treasuryYears.at(-1) ?? detail;
  const isDetailOlder = latest !== detail;
  const { fy } = latest;
  const { entry } = detail;
  const recent5 = [...completeYears, ...treasuryYears].slice(-5);
  const detailSource: YearSource = {
    note: `CBO historical actuals${activeVintage ? `, published ${activeVintage}` : ''}`,
    table: usedHistoricalBudget ? 'cbo_historical_budget' : 'cbo_eval_actuals',
  };
  const latestSource: YearSource = isDetailOlder
    ? { note: `Treasury’s final monthly statement for fiscal year ${fy}`, table: 'treasury_statement_periods' }
    : detailSource;
  const debt = latestFederalDebt(debtObs);
  const debtNote = debt
    ? ` Total federal debt was ${formatUsdCompact(debt.totalUsd)} on ${debt.asOfLabel}, a separate daily Treasury figure.`
    : '';
  const hasFullSplit =
    entry.socialSecurity > 0 && entry.medicare > 0 && entry.defense > 0 && entry.nondefense > 0;
  const spent = formatUsdCompact(latest.outlaysUsd);
  const collected = formatUsdCompact(latest.revenueUsd);
  const gdpShare = latest.gdpShareText ? ` (${latest.gdpShareText})` : '';
  const interest =
    entry.netInterest > 0
      ? `${isDetailOlder ? `In fiscal year ${detail.fy}, the newest year with a full breakdown, ` : ''}${formatUsdCompact(detail.interestUsd)} went to interest on the debt, ${detail.outlayPct(entry.netInterest)}% of spending.`
      : null;
  const discretionary =
    entry.discretionary > 0
      ? `Congress set ${formatUsdCompact(entry.discretionary * 1e9)} of the ${isDetailOlder ? `fiscal year ${detail.fy} ` : ''}spending in yearly bills, ${detail.outlayPct(entry.discretionary)}% of the total. The rest follows standing law.`
      : null;
  const revenueMix =
    entry.indivTax > 0
      ? `Individual income taxes brought in ${detail.revenuePct(entry.indivTax)}% of ${isDetailOlder ? `fiscal year ${detail.fy} ` : ''}revenue, payroll taxes ${detail.revenuePct(entry.payrollTax)}% and corporate income taxes ${detail.revenuePct(entry.corpTax)}%.`
      : null;

  const budgetReproSql = usedHistoricalBudget
    ? `SELECT\n  date,\n  MAX(CASE WHEN variable = 'outlays' THEN value END) AS outlays_b,\n  MAX(CASE WHEN variable = 'revenues' THEN value END) AS revenues_b,\n  MAX(CASE WHEN variable = 'deficit_total' THEN value END) AS deficit_b\nFROM cbo_historical_budget\nWHERE vintage = '${activeVintage}' -- filter to ONE vintage to avoid duplicate rows per FY\n  AND unit = 'billions_of_dollars'\n  AND variable IN ('outlays', 'revenues', 'deficit_total')\nGROUP BY date\nORDER BY date DESC\nLIMIT 5;`
    : `SELECT fiscal_year, component, category, actual_value_billions\nFROM cbo_eval_actuals\nWHERE fiscal_year >= ${recent5[0].fy}\nORDER BY fiscal_year DESC;`;

  return {
    ...base,
    title: 'Federal budget, deficit and debt',
    dataSource: 'live',
    releaseId: ctx.releaseId,
    updatedDate: ctx.updatedDate,
    cardHeadline: `The federal government spent ${spent} and collected ${collected} in fiscal year ${fy}, a ${latest.balanceText}${gdpShare}`,
    cardSummary: `${isDetailOlder ? 'Treasury' : 'Congressional Budget Office'} figures for fiscal year ${fy} show ${spent} in spending, ${collected} in revenue and a ${latest.balanceText}${gdpShare}.${interest ? ` ${interest}` : ''}`,
    stackedPreview: budgetPreview(detail, hasFullSplit),
    plainSummary: `In fiscal year ${fy} the federal government spent ${spent} and collected ${collected}, leaving a ${latest.balanceText}${gdpShare}.${interest ? ` ${interest}` : ''}`,
    takeaways: [discretionary, revenueMix].filter((line): line is string => line !== null),
    stats: budgetStats(latest, latestSource, detail, detailSource, debt),
    comparisonChart: scaledUsdChart(
      {
        id: 'cbo-actual-outlays-vs-revenue',
        variant: 'bar-line-combo',
        title: `Federal spending, revenue and annual deficit (FY ${recent5[0].fy} to FY ${fy}${isDetailOlder ? '*' : ''})`,
        subtitle: `Bars compare spending and revenue in trillions of dollars, not adjusted for inflation. The dashed line labels the annual deficit directly.`,
        alternateSourceLabel: isDetailOlder
          ? `* FY ${fy} from Treasury Final Monthly Statement (hatched bars)`
          : undefined,
        sourceAttribution: isDetailOlder
          ? `Sources: CBO historical actuals${activeVintage ? ` (vintage ${activeVintage}, FY ${recent5[0].fy}–${detail.fy})` : ''} and U.S. Treasury Final Monthly Statement (FY ${fy}*).`
          : `Source: ${detailSource.note}.`,
        reproduceSql: budgetReproSql,
        sqlNote: usedHistoricalBudget
          ? `Always filter vintage = '${activeVintage}' on cbo_historical_budget so older releases do not double-count fiscal years.${isDetailOlder ? ` FY ${fy}* is spliced from treasury_statement_periods (period_kind = 'fiscal_year_to_date').` : ''}`
          : undefined,
        primarySeriesName: 'Federal spending ($T)',
        secondarySeriesName: 'Federal revenue ($T)',
        lineSeriesName: 'Annual deficit ($T)',
        lineSeriesColor: 'var(--color-chart-4)',
        lineAxis: 'same',
        lineUnit: 'usd',
        unit: 'usd',
        sourceTable: detailSource.table,
        points: budgetChartPoints(recent5, detail.fy),
      },
      1e12
    ),
    moneySectionTitle: `Where FY ${detail.fy} spending went (${formatUsdCompact(detail.outlaysUsd)})`,
    moneySectionNote: `${detailSource.note}.${isDetailOlder ? ` CBO has not published the parts of fiscal year ${fy} in this table yet.` : ''}`,
    moneyItems: buildBudgetSpendingItems({
      year: detail,
      cboSourceTable: detailSource.table,
      hasFullSplit,
      debtNote,
    }).filter((item) => item.amountUsd > 0),
    // Keep cost estimates in the single filterable explorer tab below to avoid duplicate stacked tables.
    tables: [],
  };
}

export async function loadBudgetInsight(
  loaderCtx: CoreInsightLoaderContext
): Promise<InsightDashboard> {
  const [historicalBudget, evalActuals, debtObs, costEstimates, treasuryStatements] =
    await Promise.all([
      loaderCtx.read<CboHistoricalBudgetRow>('cbo_historical_budget', [
        'vintage',
        'date',
        'variable',
        'value',
        'unit',
        'category',
      ]),
      loaderCtx.read<CboEvalActualRow>('cbo_eval_actuals', [
        'component',
        'category',
        'subcategory',
        'fiscal_year',
        'actual_value_billions',
        'gdp_billions',
      ]),
      loaderCtx.read<TreasuryDebtRow>('treasury_debt_observations', [
        'record_date',
        'total_debt_usd',
        'public_debt_usd',
      ]),
      loaderCtx.read<CboCostEstimateRow>('cbo_cost_estimates', [
        'bill_id',
        'congress',
        'pub_date',
        'title',
        'description',
        'report_citation_count',
      ]),
      loaderCtx.read<TreasuryStatementRow>('treasury_statement_periods', [
        'report_date',
        'economic_fiscal_year',
        'period_kind',
        'period_end',
        'budget_receipts_usd',
        'budget_outlays_usd',
      ]),
    ]);
  return buildBudgetInsight(
    loaderCtx.base,
    evalActuals,
    debtObs,
    costEstimates,
    loaderCtx.ctx,
    historicalBudget,
    treasuryStatements
  );
}
