import type {
  ComparisonPoint,
  DataTableRow,
} from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import { computeYoYPercent } from '../../../utils/chartMath.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { composeCongressBillUrl } from '../../../utils/officialUrlComposer.ts';
import { asNumber, formatIsoDate, formatOrdinal } from '../../../utils/civicPrimitives.ts';
import { formatReadableDate } from '../../../utils/homepageFormatting.ts';
import {
  type CboCostEstimateRow,
  type CboEvalActualRow,
  type CboHistoricalBudgetRow,
  type CoreInsightLoaderContext,
  type LiveBuildContext,
  type TreasuryDebtRow,
} from './coreTypes.ts';
import { takeawayList } from '../findings.ts';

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

function emptyFyBudgetEntry(): FyBudgetEntry {
  return {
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
  };
}

function aggregateBudgetYears(
  evalActuals: CboEvalActualRow[],
  historicalBudget: CboHistoricalBudgetRow[]
): {
  completeYears: [number, FyBudgetEntry][];
  usedHistoricalBudget: boolean;
  activeVintage: string;
} {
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
      const val = asNumber(r.value);

      let entry = byFy.get(fy);
      if (!entry) {
        entry = emptyFyBudgetEntry();
        byFy.set(fy, entry);
      }

      if (unit === 'percent_of_gdp') {
        if (variable === 'deficit_total') entry.deficitPctGdp = Math.abs(val);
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
      const fy = Math.round(asNumber(r.fiscal_year));
      if (fy < 1990) continue;

      let entry = byFy.get(fy);
      if (!entry) {
        entry = emptyFyBudgetEntry();
        byFy.set(fy, entry);
      }

      const val = asNumber(r.actual_value_billions);
      const gdp = asNumber(r.gdp_billions);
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

  return { completeYears, usedHistoricalBudget, activeVintage };
}

function buildBudgetSpendingItems(params: {
  latestFy: number;
  latest: FyBudgetEntry;
  cboSourceTable: string;
  hasFullSplit: boolean;
  hasDebt: boolean;
  debtLabel: string;
  debtDateStr: string;
}) {
  const { latestFy, latest, cboSourceTable, hasFullSplit, hasDebt, debtLabel, debtDateStr } = params;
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
  const medicaidAndOtherMandB = Math.max(0, latest.mandatory - earnedBenefitsB);
  const medicaidAndOtherMandUsd = medicaidAndOtherMandB * 1e9;

  const mandPct = Math.round((latest.mandatory / latest.outlayTotal) * 100);
  const ssPct = Math.round((latest.socialSecurity / latest.outlayTotal) * 100);
  const medicarePct = Math.round((latest.medicare / latest.outlayTotal) * 100);
  const medicaidOtherPct = Math.max(0, Math.round((medicaidAndOtherMandB / latest.outlayTotal) * 100));
  const discPct = Math.round((latest.discretionary / latest.outlayTotal) * 100);
  const defensePct = Math.round((latest.defense / latest.outlayTotal) * 100);
  const nondefensePct = Math.round((latest.nondefense / latest.outlayTotal) * 100);
  const intPct = Math.round((latest.netInterest / latest.outlayTotal) * 100);

  if (hasFullSplit) {
    return [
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
        sourceLabel: 'Hospital care (Part A) via payroll taxes; Part B and Part D via premiums and general revenues.',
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
        sourceLabel: 'Annually appropriated civilian agencies, courts, highways, VA healthcare, and research.',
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
    ];
  }

  return [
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
        congress: b.congress ? formatOrdinal(b.congress) : 'Recent',
        published: pubIso || '—',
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
    .filter((d) => asNumber(d.total_debt_usd) > 0)
    .sort((a, b) => formatIsoDate(b.record_date).localeCompare(formatIsoDate(a.record_date)));
  const latestDebt = sortedDebt[0];
  const totalDebtUsd = latestDebt ? asNumber(latestDebt.total_debt_usd) : 0;
  const publicDebtUsd = latestDebt ? asNumber(latestDebt.public_debt_usd) : 0;
  const debtDateIso = latestDebt ? formatIsoDate(latestDebt.record_date) : '';
  const debtDateStr = debtDateIso ? formatReadableDate(debtDateIso) : ctx.updatedDate;

  const outlaysUsd = latest.outlayTotal * 1e9;
  const revUsd = latest.revenueTotal * 1e9;
  const deficitUsd =
    (latest.deficit > 0
      ? latest.deficit
      : Math.max(0, latest.outlayTotal - latest.revenueTotal)) * 1e9;
  const interestUsd = latest.netInterest * 1e9;
  const discUsd = latest.discretionary * 1e9;
  const earnedBenefitsB = latest.socialSecurity + latest.medicare;
  const medicaidAndOtherMandB = Math.max(0, latest.mandatory - earnedBenefitsB);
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
  const earnedBenefitsPct = Math.round((earnedBenefitsB / latest.outlayTotal) * 100);
  const medicaidOtherPct = Math.max(0, Math.round((medicaidAndOtherMandB / latest.outlayTotal) * 100));
  const discPct = Math.round((latest.discretionary / latest.outlayTotal) * 100);
  const intPct = Math.round((latest.netInterest / latest.outlayTotal) * 100);
  const indivPct = latest.revenueTotal > 0 ? Math.round((latest.indivTax / latest.revenueTotal) * 100) : 0;
  const payrollPct = latest.revenueTotal > 0 ? Math.round((latest.payrollTax / latest.revenueTotal) * 100) : 0;
  const corpPct = latest.revenueTotal > 0 ? Math.round((latest.corpTax / latest.revenueTotal) * 100) : 0;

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
      yoy != null ? `${yoy >= 0 ? '+' : ''}${yoy.toFixed(1)}% outlays` : gdpPct || 'Base year';

    return {
      label: `FY ${fy}`,
      callout: yoyLabel,
      meta: `Deficit ${formatUsdCompact(defB * 1e9)}${gdpPct ? ` (${gdpPct})` : ''}`,
      primaryValue: Number((row.outlayTotal / 1000).toFixed(2)),
      primaryLabel: `${formatUsdCompact(row.outlayTotal * 1e9)} outlays`,
      secondaryValue: Number((row.revenueTotal / 1000).toFixed(2)),
      secondaryLabel: `${formatUsdCompact(row.revenueTotal * 1e9)} revenue`,
      lineValue: Number((defB / 1000).toFixed(2)),
      lineLabel: formatUsdCompact(defB * 1e9),
      note: `Mandatory ${formatUsdCompact(row.mandatory * 1e9)} · Discretionary ${formatUsdCompact(row.discretionary * 1e9)} · Net interest ${formatUsdCompact(row.netInterest * 1e9)}.`,
    };
  });

  const distinctBillCount = new Set(costEstimates.map((row) => row.bill_id).filter(Boolean)).size;
  const billRows = buildBudgetCostEstimateRows(costEstimates);
  const debtLabel = totalDebtUsd > 0 ? formatUsdCompact(totalDebtUsd) : 'Unavailable';
  const hasDebt = totalDebtUsd > 0;
  const spendingItems = buildBudgetSpendingItems({
    latestFy,
    latest,
    cboSourceTable,
    hasFullSplit,
    hasDebt,
    debtLabel,
    debtDateStr,
  });

  return {
    ...base,
    title: 'Federal budget, debt, and CBO history',
    dataSource: 'live',
    releaseId: ctx.releaseId,
    updatedDate: ctx.updatedDate,
    cardHeadline: `FY ${latestFy} federal spending totaled ${formatUsdCompact(outlaysUsd)}`,
    cardSummary: `CBO historical actuals for fiscal year ${latestFy} show ${formatUsdCompact(revUsd)} in revenue and a ${formatUsdCompact(deficitUsd)} deficit. Net interest accounted for ${formatUsdCompact(interestUsd)} of spending.`,
    stackedPreview: hasFullSplit
      ? [
          { label: `${earnedBenefitsPct}% Social Security and Medicare`, pct: earnedBenefitsPct, color: 'var(--color-chart-1)' },
          { label: `${medicaidOtherPct}% Medicaid and other`, pct: medicaidOtherPct, color: 'var(--color-chart-5)' },
          { label: `${discPct}% discretionary`, pct: discPct, color: 'var(--color-chart-3)' },
          { label: `${intPct}% interest`, pct: intPct, color: 'var(--color-chart-2)' },
        ]
      : [
          { label: `${mandPct}% mandatory`, pct: mandPct, color: 'var(--color-chart-1)' },
          { label: `${discPct}% discretionary`, pct: discPct, color: 'var(--color-chart-3)' },
          { label: `${intPct}% interest`, pct: intPct, color: 'var(--color-chart-2)' },
        ],
    plainSummary: `${cboVintageNote}: federal outlays totaled ${formatUsdCompact(outlaysUsd)} against ${formatUsdCompact(revUsd)} in revenues, leaving a ${formatUsdCompact(deficitUsd)} deficit and ${formatUsdCompact(interestUsd)} in net interest.`,
    whyItMatters: hasDebt
      ? `Separate daily Treasury Debt to the Penny data recorded ${debtLabel} in gross federal debt${publicDebtUsd > 0 ? ` (${formatUsdCompact(publicDebtUsd)} held by the public)` : ''} as of ${debtDateStr}.`
      : `Net debt interest reached ${formatUsdCompact(interestUsd)} (${intPct}% of outlays) in FY ${latestFy}.`,
    takeaways: takeawayList(
      `The government spent ${formatUsdCompact(deficitUsd)} more than it collected in FY ${latestFy}${deficitPctGdpStr ? ` (${deficitPctGdpStr})` : ''}.`,
      `Interest on the debt took ${formatUsdCompact(interestUsd)}, or ${intPct}% of FY ${latestFy} spending. Discretionary programs took ${formatUsdCompact(discUsd)}.`,
      indivPct > 0 &&
        `Individual income taxes supplied ${indivPct}% of FY ${latestFy} revenue, payroll taxes ${payrollPct}%, and corporate taxes ${corpPct}%.`
    ),
    stats: [
      {
        label: `FY ${latestFy} outlays`,
        value: formatUsdCompact(outlaysUsd),
        numericValue: outlaysUsd,
        unitKind: 'usd',
        periodLabel: `FY ${latestFy}`,
        plainNote: `${cboVintageNote}`,
        stafferNote: `${cboSourceTable} · FY${latestFy}`,
      },
      {
        label: `FY ${latestFy} revenue`,
        value: formatUsdCompact(revUsd),
        numericValue: revUsd,
        unitKind: 'usd',
        periodLabel: `FY ${latestFy}`,
        plainNote: `${formatUsdCompact(deficitUsd)} deficit${deficitPctGdpStr ? ` (${deficitPctGdpStr})` : ''}`,
        stafferNote: `${cboSourceTable} · revenues`,
      },
      {
        label: `FY ${latestFy} net interest`,
        value: formatUsdCompact(interestUsd),
        numericValue: interestUsd,
        unitKind: 'usd',
        periodLabel: `FY ${latestFy}`,
        plainNote: `${intPct}% of FY ${latestFy} outlays`,
        stafferNote: `${cboSourceTable} · net interest`,
      },
      ...(hasDebt
        ? [
            {
              label: 'Treasury gross debt',
              value: debtLabel,
              numericValue: totalDebtUsd,
              unitKind: 'usd' as const,
              asOfDate: debtDateIso || undefined,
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
      subtitle: `${cboVintageNote}. Bars compare outlays and revenue in trillions of dollars. The line shows the size of the annual deficit.`,
      primarySeriesName: 'Actual federal outlays ($T)',
      secondarySeriesName: 'Actual tax revenue ($T)',
      lineSeriesName: 'Annual deficit ($T)',
      lineSeriesColor: 'var(--color-chart-4)',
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
            title: 'Recent CBO cost estimates',
            subtitle: `${costEstimates.length.toLocaleString('en-US')} bill and publication pairs cover ${distinctBillCount.toLocaleString('en-US')} distinct bills. A bill can have several estimates.`,
            sourceTable: 'cbo_cost_estimates',
            columns: [
              { key: 'bill', label: 'Legislation' },
              { key: 'stage', label: 'CBO description' },
              { key: 'congress', label: 'Congress', align: 'right', mono: true },
              { key: 'published', label: 'Published', align: 'right', mono: true },
            ],
            rows: billRows,
          },
        ]
      : [],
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
