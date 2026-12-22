import type {
  ComparisonPoint,
  DataTableRow,
} from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import { asNumber, formatIsoDate, formatOrdinal } from '../../../utils/civicPrimitives.ts';
import { computeYoYPercent } from '../../../utils/chartMath.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { composeCongressBillUrl } from '../../../utils/officialUrlComposer.ts';
import {
  formatShortDate,
  type CboCostEstimateRow,
  type CboEvalActualRow,
  type CboHistoricalBudgetRow,
  type CoreInsightLoaderContext,
  type LiveBuildContext,
  type TreasuryDebtRow,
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

function buildBudgetSpendingItems(params: {
  year: FiscalYear;
  cboSourceTable: string;
  hasFullSplit: boolean;
  debtNote: string;
}) {
  const { year, cboSourceTable, hasFullSplit, debtNote } = params;
  const { fy: latestFy, entry: latest, outlayPct } = year;
  const otherMandatoryB = Math.max(0, latest.mandatory - latest.socialSecurity - latest.medicare);
  const interestItem = {
    label: 'Net interest on federal debt',
    amountUsd: year.interestUsd,
    sharePct: outlayPct(latest.netInterest),
    sourceLabel: `FY ${latestFy} net interest outlays.${debtNote}`,
    filingRef: `${cboSourceTable} · FY${latestFy} · Net Interest`,
  };

  if (hasFullSplit) {
    return [
      {
        label: 'Social Security (mandatory)',
        destination: { kind: 'archetype', archetype: 'atlas-concept', key: 'Social Security' } as const,
        amountUsd: latest.socialSecurity * 1e9,
        sharePct: outlayPct(latest.socialSecurity),
        sourceLabel: `Earned benefits funded by payroll taxes${latest.payrollTax > 0 ? ` (FY ${latestFy} payroll tax receipts: ${formatUsdCompact(latest.payrollTax * 1e9)})` : ''}.`,
        filingRef: `${cboSourceTable} · FY${latestFy} · Social Security`,
      },
      {
        label: 'Medicare (mandatory)',
        destination: { kind: 'archetype', archetype: 'atlas-concept', key: 'Medicare' } as const,
        amountUsd: latest.medicare * 1e9,
        sharePct: outlayPct(latest.medicare),
        sourceLabel: 'Hospital care (Part A) via payroll taxes; Part B and Part D via premiums and general revenues.',
        filingRef: `${cboSourceTable} · FY${latestFy} · Medicare`,
      },
      {
        label: 'Medicaid and other mandatory (net of offsetting receipts)',
        amountUsd: otherMandatoryB * 1e9,
        sharePct: outlayPct(otherMandatoryB),
        sourceLabel: `Medicaid (${formatUsdCompact(latest.medicaid * 1e9)}), income security, veterans benefits, federal retirement, and other mandatory programs net of offsetting receipts.`,
        filingRef: `${cboSourceTable} · FY${latestFy} · Other Mandatory`,
      },
      {
        label: 'National defense (discretionary)',
        amountUsd: latest.defense * 1e9,
        sharePct: outlayPct(latest.defense),
        sourceLabel: 'Annually appropriated defense spending.',
        filingRef: `${cboSourceTable} · FY${latestFy} · Defense`,
      },
      {
        label: 'Nondefense discretionary',
        amountUsd: latest.nondefense * 1e9,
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
      sharePct: outlayPct(latest.mandatory),
      sourceLabel: 'Social Security, Medicare, Medicaid, and other standing-law programs.',
      filingRef: `${cboSourceTable} · FY${latestFy} · Mandatory`,
    },
    {
      label: 'Discretionary budgets',
      amountUsd: latest.discretionary * 1e9,
      sharePct: outlayPct(latest.discretionary),
      sourceLabel: 'Defense and civilian agency budgets appropriated annually.',
      filingRef: `${cboSourceTable} · FY${latestFy} · Discretionary`,
    },
    interestItem,
  ];
}

function buildBudgetCostEstimateRows(costEstimates: CboCostEstimateRow[]): DataTableRow[] {
  const sortedBills = [...costEstimates]
    .filter((b) => b.title && b.pub_date)
    .sort((a, b) => formatIsoDate(b.pub_date).localeCompare(formatIsoDate(a.pub_date)))
    .slice(0, 6);

  return sortedBills.map((b, idx) => {
    const pubIso = formatIsoDate(b.pub_date);
    const titleStr = String(b.title ?? '').trim();
    const descStr = String(b.description ?? '').trim() || 'No description provided';
    const cites = Math.round(asNumber(b.report_citation_count));
    const congressUrl =
      (b.bill_id ? composeCongressBillUrl(b.bill_id, b.congress) : null) ??
      composeCongressBillUrl(titleStr, b.congress);

    return {
      id: `live-cbo-${idx}`,
      cells: {
        bill: titleStr,
        stage: descStr,
        congress: b.congress ? formatOrdinal(b.congress) : 'Not listed',
        published: pubIso || 'Undated',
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
        congress: asNumber(b.congress),
      },
      stafferNote: `bill_id ${b.bill_id ?? 'N/A'} · ${cites} committee report citation${cites === 1 ? '' : 's'}`,
    };
  });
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

function budgetChartPoints(years: FiscalYear[]): ComparisonPoint[] {
  return years.map((year, idx) => {
    const { entry } = year;
    const previous = idx > 0 ? years[idx - 1].entry : null;
    const yoy = previous ? computeYoYPercent(entry.outlayTotal, previous.outlayTotal) : null;
    return {
      label: `FY ${year.fy}`,
      callout:
        yoy != null
          ? `${yoy >= 0 ? '+' : ''}${yoy.toFixed(1)}% spending`
          : year.gdpShareText || 'First year shown',
      meta: `${year.balanceText}${year.gdpShareText ? ` (${year.gdpShareText})` : ''}`,
      primaryValue: Number((entry.outlayTotal / 1000).toFixed(2)),
      primaryLabel: `${formatUsdCompact(year.outlaysUsd)} spending`,
      secondaryValue: Number((entry.revenueTotal / 1000).toFixed(2)),
      secondaryLabel: `${formatUsdCompact(year.revenueUsd)} revenue`,
      lineValue: Number((year.deficitUsd / 1e12).toFixed(2)),
      lineLabel: year.balanceText,
      note: spendingBreakdown(entry),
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

function budgetStats(
  year: FiscalYear,
  debt: FederalDebt | null,
  sourceNote: string,
  sourceTable: string
): KeyedStat[] {
  const period = `FY ${year.fy}`;
  const share = year.gdpShareText ? `, or ${year.gdpShareText}` : '';
  return [
    usdStat({
      key: 'outlays',
      label: `${period} outlays`,
      value: year.outlaysUsd,
      periodLabel: period,
      plainNote: `Total federal spending. ${sourceNote}.`,
      stafferNote: `${sourceTable} · FY${year.fy}`,
    }),
    usdStat({
      key: 'revenue',
      label: `${period} revenue`,
      value: year.revenueUsd,
      periodLabel: period,
      plainNote: `Leaves a ${year.balanceText}${share}.`,
      stafferNote: `${sourceTable} · revenues`,
    }),
    ...(year.interestUsd > 0
      ? [
          usdStat({
            key: 'net-interest',
            label: `${period} net interest`,
            value: year.interestUsd,
            periodLabel: period,
            plainNote: `${year.outlayPct(year.entry.netInterest)}% of ${period} spending`,
            stafferNote: `${sourceTable} · net interest`,
          }),
        ]
      : []),
    ...(debt
      ? [
          usdStat({
            key: 'gross-debt',
            label: 'Treasury gross debt',
            value: debt.totalUsd,
            asOfDate: debt.asOf,
            plainNote: `Total owed on ${debt.asOfLabel}${debt.publicUsd > 0 ? `, including ${formatUsdCompact(debt.publicUsd)} held by the public` : ''}.`,
            scopeNote: 'Treasury daily figure, separate from the fiscal-year totals',
            stafferNote: 'treasury_debt_observations · latest',
          }),
        ]
      : []),
  ];
}

function costEstimateTables(costEstimates: CboCostEstimateRow[]): InsightDashboard['tables'] {
  const rows = buildBudgetCostEstimateRows(costEstimates);
  if (rows.length === 0) return [];
  const billCount = new Set(costEstimates.map((row) => row.bill_id).filter(Boolean)).size;
  return [
    {
      id: 'cbo-recent-cost-estimates',
      title: 'Recent CBO cost estimates',
      subtitle: `The newest of ${costEstimates.length.toLocaleString('en-US')} estimates for ${billCount.toLocaleString('en-US')} bills. A bill can have several estimates.`,
      sourceTable: 'cbo_cost_estimates',
      columns: [
        { key: 'bill', label: 'Legislation' },
        { key: 'stage', label: 'CBO description' },
        { key: 'congress', label: 'Congress', align: 'right', mono: true },
        { key: 'published', label: 'Published', align: 'right', mono: true },
      ],
      rows,
    },
  ];
}

export function buildBudgetInsight(
  base: InsightDashboard,
  evalActuals: CboEvalActualRow[],
  debtObs: TreasuryDebtRow[],
  costEstimates: CboCostEstimateRow[],
  ctx: LiveBuildContext,
  historicalBudget: CboHistoricalBudgetRow[] = []
): InsightDashboard {
  const { completeYears, usedHistoricalBudget, activeVintage } =
    aggregateBudgetYears(evalActuals, historicalBudget);
  const latest = completeYears.at(-1);
  if (!latest) return base;

  const { fy, entry } = latest;
  const recent5 = completeYears.slice(-5);
  const sourceTable = usedHistoricalBudget ? 'cbo_historical_budget' : 'cbo_eval_actuals';
  const sourceNote = `CBO historical actuals${activeVintage ? `, published ${activeVintage}` : ''}`;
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
      ? `${formatUsdCompact(latest.interestUsd)} went to interest on the debt, ${latest.outlayPct(entry.netInterest)}% of spending.`
      : null;
  const discretionary =
    entry.discretionary > 0
      ? `Congress set ${formatUsdCompact(entry.discretionary * 1e9)} of it in yearly spending bills, ${latest.outlayPct(entry.discretionary)}% of spending. The rest follows standing law.`
      : null;
  const revenueMix =
    entry.indivTax > 0
      ? `Individual income taxes brought in ${latest.revenuePct(entry.indivTax)}% of revenue, payroll taxes ${latest.revenuePct(entry.payrollTax)}% and corporate income taxes ${latest.revenuePct(entry.corpTax)}%.`
      : null;

  return {
    ...base,
    title: 'Federal budget, debt, and CBO history',
    dataSource: 'live',
    releaseId: ctx.releaseId,
    updatedDate: ctx.updatedDate,
    cardHeadline: `The federal government spent ${spent} and collected ${collected} in FY ${fy}, a ${latest.balanceText}${gdpShare}`,
    cardSummary: `CBO historical actuals for FY ${fy} show ${spent} in spending, ${collected} in revenue and a ${latest.balanceText}${gdpShare}.${interest ? ` ${interest}` : ''}`,
    stackedPreview: budgetPreview(latest, hasFullSplit),
    plainSummary: `In FY ${fy} the federal government spent ${spent} and collected ${collected}, leaving a ${latest.balanceText}${gdpShare}.${interest ? ` ${interest}` : ''}`,
    whyItMatters: debt
      ? `Federal debt stood at ${formatUsdCompact(debt.totalUsd)} on ${debt.asOfLabel}.`
      : '',
    takeaways: [interest, discretionary, revenueMix].filter((line): line is string => line !== null),
    stats: budgetStats(latest, debt, sourceNote, sourceTable),
    comparisonChart: scaledUsdChart(
      {
        id: 'cbo-actual-outlays-vs-revenue',
        variant: 'bar-line-combo',
        title: `Federal spending, revenue and annual deficit (FY ${recent5[0].fy} to FY ${fy})`,
        subtitle: `Bars compare spending and revenue in trillions of dollars, not adjusted for inflation. The line shows the size of the annual deficit. Source: ${sourceNote}.`,
        primarySeriesName: 'Federal spending ($T)',
        secondarySeriesName: 'Federal revenue ($T)',
        lineSeriesName: 'Annual deficit ($T)',
        lineSeriesColor: 'var(--color-chart-4)',
        lineAxis: 'same',
        lineUnit: 'usd',
        unit: 'usd',
        sourceTable,
        points: budgetChartPoints(recent5),
      },
      1e12
    ),
    moneySectionTitle: `Where FY ${fy} spending went (${spent})`,
    moneySectionNote: `${sourceNote}.`,
    moneyItems: buildBudgetSpendingItems({
      year: latest,
      cboSourceTable: sourceTable,
      hasFullSplit,
      debtNote,
    }).filter((item) => item.amountUsd > 0),
    tables: costEstimateTables(costEstimates),
  };
}

export async function loadBudgetInsight(
  loaderCtx: CoreInsightLoaderContext
): Promise<InsightDashboard> {
  const [historicalBudget, evalActuals, debtObs, costEstimates] =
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
    ]);
  return buildBudgetInsight(
    loaderCtx.base,
    evalActuals,
    debtObs,
    costEstimates,
    loaderCtx.ctx,
    historicalBudget
  );
}
