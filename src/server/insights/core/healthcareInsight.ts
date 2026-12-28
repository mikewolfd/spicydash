import type {
  BubblePoint,
  ComparisonPoint,
  CoverageCardItem,
  DataTableRow,
} from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import { formatRowCount, formatUsdCompact } from '../../../utils/formatters.ts';
import { asNumber } from '../../../utils/civicPrimitives.ts';
import { countStat, scaledUsdChart, usdStat } from '../insightStats.ts';
import {
  cleanDrugBrand,
  type CmsMedicaidRow,
  type CmsPartBRow,
  type CmsPartDRow,
  type CoreInsightLoaderContext,
  type HospitalCostReportRow,
  type HospitalMeasureRow,
  type LiveBuildContext,
} from './coreTypes.ts';

import { aggregateCombinedDrugs, drugLeaders, sumDrugAmounts, type DrugSpending } from './drugSpending.ts';

function spendingParts(d: DrugSpending): string {
  const value = (amount: number | null) => amount == null ? 'unknown' : formatUsdCompact(amount);
  return `Medicare Part D ${value(d.partDUsd)}, Medicaid ${value(d.medicaidUsd)}`;
}

function sumSpending(rows: { total_spending_usd?: number | string | null }[]): number {
  return rows.reduce((sum, r) => sum + asNumber(r.total_spending_usd), 0);
}

function drugLabel(d: DrugSpending): string {
  return d.generic ? `${d.brand} (${d.generic})` : d.brand;
}

function perYear(usd: number): string {
  return `$${Math.round(usd).toLocaleString('en-US')} a year`;
}

function buildHealthcareTables(params: {
  leaders: DrugSpending[];
  totalDrugs: number;
  topPartB: CmsPartBRow[];
  combinedYear: number;
  maxBY: number;
  hospitalCohortLabel: string;
  partDCount: number;
  partDTotalUsd: number | null;
  partB: CmsPartBRow[];
  uniqueHospitalCcnsCount: number;
  reportedBedsCount: number;
  totalHospitalBeds: number;
  openPaymentsRowCount: number;
  samExclusionsRowCount: number;
}): InsightDashboard['tables'] {
  const {
    leaders,
    topPartB,
    combinedYear,
    maxBY,
    hospitalCohortLabel,
    partDCount,
    partDTotalUsd,
    partB,
    uniqueHospitalCcnsCount,
    reportedBedsCount,
    totalHospitalBeds,
    openPaymentsRowCount,
    samExclusionsRowCount,
  } = params;

  const drugRows: DataTableRow[] = leaders.map((d, idx) => ({
    id: `live-drug-${idx}`,
    cells: {
      drug: drugLabel(d),
      manufacturer: d.manufacturer,
      partD: d.partDUsd == null ? 'Unknown' : formatUsdCompact(d.partDUsd),
      medicaid: d.medicaidUsd == null ? 'Unknown' : formatUsdCompact(d.medicaidUsd),
      total: d.totalUsd == null ? 'Unknown' : formatUsdCompact(d.totalUsd),
      patients: d.beneficiaries == null ? 'Not reported' : formatRowCount(d.beneficiaries),
      perPatient: d.perPatientUsd != null ? perYear(d.perPatientUsd) : 'Not reported',
    },
    sortValues: {
      ...(d.partDUsd == null ? {} : { partD: d.partDUsd }),
      ...(d.medicaidUsd == null ? {} : { medicaid: d.medicaidUsd }),
      ...(d.totalUsd == null ? {} : { total: d.totalUsd }),
      ...(d.beneficiaries == null ? {} : { patients: d.beneficiaries }),
      ...(d.perPatientUsd != null ? { perPatient: d.perPatientUsd } : {}),
    },
    stafferNote: `CMS ${combinedYear} all_manufacturers: ${spendingParts(d)}`,
  }));

  const partBRows: DataTableRow[] = topPartB.map((r, idx) => {
    const brand = cleanDrugBrand(String(r.brand_name ?? 'Part B Biologic'));
    const generic = cleanDrugBrand(String(r.generic_name ?? ''));
    const spend = asNumber(r.total_spending_usd);
    const bens = Math.round(asNumber(r.beneficiaries));
    const perBen =
      asNumber(r.spending_per_beneficiary_usd) || (bens > 0 ? spend / bens : 0);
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

  const partBRowsInYear = partB.filter((r) => Math.round(asNumber(r.benefit_year)) === maxBY);

  const oversightRows: DataTableRow[] = [
    {
      id: 'hc-live-1',
      cells: {
        cohort: `Medicare Part D pharmacy drugs (${combinedYear})`,
        records: `${partDCount.toLocaleString('en-US')} drugs`,
        keyFigure: partDTotalUsd == null ? 'Unknown' : formatUsdCompact(partDTotalUsd),
        context: `Total ${combinedYear} cost before rebates`,
      },
      sortValues: { keyFigure: 1 },
    },
    {
      id: 'hc-live-2',
      cells: {
        cohort: `Medicare Part B clinic drugs (${maxBY})`,
        records: `${partBRowsInYear.length.toLocaleString('en-US')} billing codes`,
        keyFigure: formatUsdCompact(sumSpending(partBRowsInYear)),
        context: `Drugs given by a doctor or clinic in ${maxBY}, not part of the Part D and Medicaid total`,
      },
      sortValues: { keyFigure: 2 },
    },
    {
      id: 'hc-live-3',
      cells: {
        cohort: `Hospital cost reports (${hospitalCohortLabel})`,
        records: `${uniqueHospitalCcnsCount.toLocaleString('en-US')} hospitals`,
        keyFigure: `${Math.round(totalHospitalBeds).toLocaleString('en-US')} beds`,
        context: `Counted one value per facility for ${reportedBedsCount.toLocaleString('en-US')} hospitals. Missing or conflicting counts are left out.`,
      },
      sortValues: { keyFigure: 3 },
    },
    {
      id: 'hc-live-4',
      cells: {
        cohort: 'Industry payment summaries and federal exclusions',
        records: `${openPaymentsRowCount.toLocaleString('en-US')} summaries`,
        keyFigure: `${samExclusionsRowCount.toLocaleString('en-US')} exclusions`,
        context: 'Payment totals from drug and device makers, and people or companies barred from federal awards',
      },
      sortValues: { keyFigure: 4 },
    },
  ];

  const hasPartD = leaders.some((drug) => drug.partDUsd != null);
  const tables: InsightDashboard['tables'] = [
    {
      id: 'cms-drug-manufacturers-live',
      title: hasPartD ? `What Medicare Part D paid per patient in ${combinedYear}` : `Medicaid drug spending in ${combinedYear}`,
      subtitle: (hasPartD ? 'The chart uses Part D dollars and patients only. ' : 'Part D spending is unknown. ') +
        'The table shows up to five leading drugs in each group, ranked separately for matched drugs, Part D alone and Medicaid alone. Both names must match to combine spending.',
      totalMatches: params.totalDrugs,
      sourceTable: hasPartD ? 'cms_part_d_drug_spending' : 'cms_medicaid_drug_spending',
      columns: [
        { key: 'drug', label: 'Brand (generic)' },
        { key: 'manufacturer', label: 'Part D manufacturer by spending' },
        { key: 'partD', label: `Part D (${combinedYear})`, align: 'right', mono: true },
        { key: 'medicaid', label: `Medicaid (${combinedYear})`, align: 'right', mono: true },
        { key: 'total', label: 'Combined', align: 'right', mono: true },
        { key: 'patients', label: 'Part D patients', align: 'right', mono: true },
        { key: 'perPatient', label: 'Part D per patient', align: 'right', mono: true },
      ],
      rows: drugRows,
      visual: !hasPartD ? undefined : {
        kind: 'bubble-scatter',
        xAxisLabel: 'Medicare Part D patients (log scale)',
        yAxisLabel: 'Average Part D cost per patient (log scale)',
        sizeNote: `Bubble area shows ${combinedYear} Medicare Part D spending`,
        xUnit: 'count',
        yUnit: 'usd',
        quadrantLabels: {
          topLeft: 'Higher cost, fewer patients',
          bottomRight: 'Lower cost, more patients',
        },
        legend: [
          { key: 'Part D', label: 'Medicare Part D', color: 'var(--color-chart-1)' },
        ],
        points: leaders.flatMap((d, idx): BubblePoint[] => {
          if (d.partDUsd == null || d.beneficiaries == null || d.perPatientUsd == null || d.perPatientUsd <= 0) return [];
          return [{
            id: `live-drug-${idx}`,
            label: drugLabel(d),
            sublabel: d.manufacturer,
            xValue: d.beneficiaries,
            xLabel: formatRowCount(d.beneficiaries),
            yValue: d.perPatientUsd,
            yLabel: `$${Math.round(d.perPatientUsd).toLocaleString('en-US')}/yr`,
            sizeValue: d.partDUsd,
            sizeLabel: formatUsdCompact(d.partDUsd),
            groupKey: 'Part D',
            groupLabel: 'Medicare Part D',
            color: 'var(--color-chart-1)',
            detail: `${formatUsdCompact(d.partDUsd)} in Part D spending before rebates.`,
            stafferNote: `CMS ${combinedYear} all_manufacturers gross outlays before rebates`,
          }];
        }),
      },
    },
  ];

  if (partBRows.length > 0) {
    tables.push({
      id: 'cms-part-b-biologics-live',
      title: `Costliest drugs given in clinics (Medicare Part B, ${maxBY})`,
      subtitle: `Drugs given by a doctor or clinic. Not part of the Part D and Medicaid total.`,
      sourceTable: 'cms_part_b_drug_spending',
      columns: [
        { key: 'drug', label: 'Brand (generic)' },
        { key: 'hcpcs', label: 'HCPCS', mono: true },
        { key: 'patients', label: 'Part B patients', align: 'right', mono: true },
        { key: 'spending', label: `Part B (${maxBY})`, align: 'right', mono: true },
        { key: 'perPatient', label: 'Average per patient', align: 'right', mono: true },
      ],
      rows: partBRows,
    });
  }

  tables.push({
    id: 'hospital-oversight-live',
    title: 'What each health dataset covers',
    subtitle: 'The programs cover different years and cannot be added together.',
    sourceTable: 'hospital_cost_reports',
    columns: [
      { key: 'cohort', label: 'Program' },
      { key: 'records', label: 'Records', align: 'right', mono: true },
      { key: 'keyFigure', label: 'Key figure', align: 'right', mono: true },
      { key: 'context', label: 'Scope' },
    ],
    rows: oversightRows,
    visual: {
      kind: 'coverage-grid',
      items: oversightRows.map((r, idx): CoverageCardItem => {
        const labels: [string, string][] = [
          ['Part D cost', 'Drugs'],
          ['Part B cost', 'Billing codes'],
          ['Beds reported', 'Hospitals'],
          ['Federal exclusions', 'Payment summaries'],
        ];
        const [primaryLabel, secondaryLabel] = labels[idx] ?? ['Key metric', 'Volume'];
        return {
          id: r.id,
          title: r.cells.cohort,
          primaryMetric: r.cells.keyFigure,
          primaryLabel,
          secondaryMetric: r.cells.records,
          secondaryLabel,
          description: r.cells.context,
        };
      }),
    },
  });

  return tables;
}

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
    partD.map((r) => Math.round(asNumber(r.benefit_year))).filter((y) => y >= 2000)
  );
  const medicaidYears = new Set(
    medicaid.map((r) => Math.round(asNumber(r.benefit_year))).filter((y) => y >= 2000)
  );
  const sharedYears = [...partDYears]
    .filter((y) => medicaidYears.has(y))
    .sort((a, b) => a - b);
  const maxBY = partB.reduce((year, r) => Math.max(year, asNumber(r.benefit_year)), 0);
  // Keep a one-program release visible without ever joining across benefit years.
  const combinedYear = sharedYears.at(-1) ?? Math.max(...partDYears, ...medicaidYears);
  if (!Number.isFinite(combinedYear)) return base;

  const drugs = aggregateCombinedDrugs(partD, medicaid, combinedYear);
  const { combined: leaders, shown, scope } = drugLeaders(drugs);
  if (!shown.length) return base;

  const leadingPartDUsd = leaders.reduce((s, d) => s + d.partDUsd, 0);
  const leadingMedicaidUsd = leaders.reduce((s, d) => s + d.medicaidUsd, 0);
  const leadingTotalUsd = leadingPartDUsd + leadingMedicaidUsd;

  const topPartB = [...partB]
    .filter(
      (r) =>
        Math.round(asNumber(r.benefit_year)) === maxBY &&
        asNumber(r.total_spending_usd) > 0
    )
    .sort((a, b) => asNumber(b.total_spending_usd) - asNumber(a.total_spending_usd))
    .slice(0, 6);

  const hospitalCohortYears = [
    ...new Set(
      hospitalReports
        .map((h) => Math.round(asNumber(h.cohort_year)))
        .filter((y) => y >= 1990 && y <= 2100)
    ),
  ].sort((a, b) => a - b);
  const hospitalCohortLabel =
    hospitalCohortYears.length === 0
      ? 'year not reported'
      : hospitalCohortYears.length === 1
        ? `${hospitalCohortYears[0]}`
        : `${hospitalCohortYears[0]}-${hospitalCohortYears[hospitalCohortYears.length - 1]}`;

  const uniqueHospitalCcns = new Set(
    hospitalReports.map((h) => String(h.ccn ?? '')).filter(Boolean)
  );
  const bedsByFacility = new Map<string, Set<number>>();
  for (const m of hospitalMeasures) {
    if (
      m.measure !== 'hospital_beds' ||
      !m.ccn ||
      !uniqueHospitalCcns.has(m.ccn) ||
      m.value == null ||
      !String(m.value).trim() ||
      !Number.isFinite(Number(m.value))
    ) {
      continue;
    }
    const values = bedsByFacility.get(m.ccn) ?? new Set<number>();
    values.add(Number(m.value));
    bedsByFacility.set(m.ccn, values);
  }
  const reportedBeds = [...bedsByFacility.values()].filter(
    (values) => values.size === 1
  );
  const totalHospitalBeds = reportedBeds.reduce(
    (total, values) => total + [...values][0],
    0
  );

  const chartPoints: ComparisonPoint[] = leaders.map((d) => ({
    label: drugLabel(d),
    callout: `${formatUsdCompact(d.totalUsd)} combined`,
    meta: d.manufacturer,
    primaryValue: Number((d.partDUsd / 1e9).toFixed(2)),
    primaryLabel: `${formatUsdCompact(d.partDUsd)} Part D`,
    secondaryValue: Number((d.medicaidUsd / 1e9).toFixed(2)),
    secondaryLabel: `${formatUsdCompact(d.medicaidUsd)} Medicaid`,
  }));

  const partDAllMftrRows = partD.filter(
    (r) =>
      Math.round(asNumber(r.benefit_year)) === combinedYear &&
      String(r.aggregation_level ?? '').toLowerCase() === 'all_manufacturers'
  );
  const partDTotalUsd = sumDrugAmounts(partDAllMftrRows, 'total_spending_usd');
  const tables = buildHealthcareTables({
    leaders: shown,
    totalDrugs: drugs.length,
    topPartB,
    combinedYear,
    maxBY,
    hospitalCohortLabel,
    partDCount: partDAllMftrRows.length,
    partDTotalUsd,
    partB,
    uniqueHospitalCcnsCount: uniqueHospitalCcns.size,
    reportedBedsCount: reportedBeds.length,
    totalHospitalBeds,
    openPaymentsRowCount,
    samExclusionsRowCount,
  });

  const leader = leaders[0];
  const partBTotalUsd = sumSpending(partB.filter((r) => Math.round(asNumber(r.benefit_year)) === maxBY));
  const headline = partDTotalUsd == null
    ? `Medicare Part D spending is incomplete for ${combinedYear}`
    : `Medicare Part D drug spending reached ${formatUsdCompact(partDTotalUsd)} in ${combinedYear} before rebates`;
  const topDrugsSentence = leader
    ? `${leader.brand} led drugs matched across both programs at ${formatUsdCompact(leader.totalUsd)} combined. ${scope}`
    : `No drugs could be ranked across both programs. ${scope}`;
  return {
    ...base,
    title: 'Medicare and Medicaid drug spending and hospitals',
    dataSource: 'live',
    releaseId: ctx.releaseId,
    updatedDate: ctx.updatedDate,
    cardHeadline: headline,
    cardSummary: `${headline}. ${topDrugsSentence}`,
    plainSummary: `${headline}. ${topDrugsSentence}` + (maxBY ? ` Drugs given in clinics (Medicare Part B, ${maxBY}) are counted separately.` : ''),
    takeaways: [],
    stats: [
      partDTotalUsd == null ? countStat({
        key: 'drug-count', label: `Drug records in ${combinedYear}`, value: drugs.length,
        plainNote: 'Drugs reported by either program. A missing amount leaves combined spending unknown.',
        stafferNote: 'cms_part_d_drug_spending · cms_medicaid_drug_spending',
      }) : usdStat({
        key: 'part-d-total',
        label: `Medicare Part D drugs (${combinedYear})`,
        value: partDTotalUsd,
        periodLabel: String(combinedYear),
        plainNote: `Total cost of ${partDAllMftrRows.length.toLocaleString('en-US')} pharmacy drugs before rebates`,
        stafferNote: `cms_part_d_drug_spending · ${combinedYear} · all_manufacturers`,
      }),
      ...(leader ? [usdStat({
        key: 'top-drug',
        label: `Highest matched spending · ${leader.brand}`,
        value: leader.totalUsd,
        periodLabel: String(combinedYear),
        plainNote: 'Combined spending among drugs with a reported amount in both programs',
        scopeNote: `${spendingParts(leader)}, before rebates`,
        stafferNote: `cms_part_d_drug_spending · cms_medicaid_drug_spending · ${combinedYear}`,
        targetSectionId: 'cms-drug-manufacturers-live',
      }),
      usdStat({
        key: 'top-drugs-combined',
        label: `Top ${leaders.length} matched drugs (${combinedYear})`,
        value: leadingTotalUsd,
        periodLabel: String(combinedYear),
        plainNote: `${formatUsdCompact(leadingPartDUsd)} Part D and ${formatUsdCompact(leadingMedicaidUsd)} Medicaid, before rebates`,
        stafferNote: `cms_part_d_drug_spending · cms_medicaid_drug_spending · ${combinedYear}`,
        targetSectionId: 'cms-drug-manufacturers-live',
      })] : []),
      ...(partBTotalUsd > 0
        ? [
            usdStat({
              key: 'part-b-total',
              label: `Drugs given in clinics (${maxBY})`,
              value: partBTotalUsd,
              periodLabel: String(maxBY),
              plainNote: 'Medicare Part B, counted separately from pharmacy drugs',
              stafferNote: `cms_part_b_drug_spending · ${maxBY}`,
              targetSectionId: 'cms-part-b-biologics-live',
            }),
          ]
        : []),
    ],
    comparisonChart: !leader ? {
      id: 'cms-unmatched-drugs', title: 'Drug spending reported in one program',
      subtitle: `Each bar covers only the named program. Combined costs are unknown. ${scope}`,
      unit: 'usd', primarySeriesName: 'Reported spending before rebates',
      sourceTable: partDAllMftrRows.length ? 'cms_part_d_drug_spending' : 'cms_medicaid_drug_spending',
      points: shown.map((drug) => {
        const amount = drug.partDUsd ?? drug.medicaidUsd!;
        return { label: drugLabel(drug), primaryValue: amount, primaryLabel: formatUsdCompact(amount),
          meta: drug.partDUsd == null ? 'Medicaid only' : 'Part D only' };
      }),
    } : scaledUsdChart(
      {
        id: 'cms-top-drugs-live',
        variant: 'stacked-composition',
        title: `Top drugs matched across Part D and Medicaid (${combinedYear}, before rebates)`,
        subtitle: `Only drugs with both amounts enter the combined ranking. ${scope}`,
        primarySeriesName: `Medicare Part D ($B, ${combinedYear})`,
        secondarySeriesName: `Medicaid ($B, ${combinedYear})`,
        unit: 'usd',
        sourceTable: 'cms_part_d_drug_spending',
        points: chartPoints,
      },
      1e9
    ),
    tables,
  };
}

export async function loadHealthcareInsight(
  loaderCtx: CoreInsightLoaderContext
): Promise<InsightDashboard> {
  const [partD, partB, medicaid, hospitalReports, hospitalMeasures] =
    await Promise.all([
      loaderCtx.read<CmsPartDRow>('cms_part_d_drug_spending', [
        'benefit_year',
        'brand_name',
        'generic_name',
        'manufacturer_name',
        'aggregation_level',
        'total_spending_usd',
        'beneficiaries',
        'spending_per_beneficiary_usd',
      ]),
      loaderCtx.read<CmsPartBRow>('cms_part_b_drug_spending', [
        'benefit_year',
        'brand_name',
        'generic_name',
        'hcpcs_code',
        'total_spending_usd',
        'beneficiaries',
        'spending_per_beneficiary_usd',
      ]),
      loaderCtx.read<CmsMedicaidRow>('cms_medicaid_drug_spending', [
        'benefit_year',
        'brand_name',
        'generic_name',
        'aggregation_level',
        'total_spending_usd',
      ]),
      loaderCtx.read<HospitalCostReportRow>('hospital_cost_reports', [
        'ccn',
        'cohort_year',
      ]),
      loaderCtx.read<HospitalMeasureRow>('hospital_cost_report_measures', [
        'ccn',
        'measure',
        'value',
      ]),
    ]);
  return buildHealthcareInsight(
    loaderCtx.base,
    partD,
    partB,
    medicaid,
    hospitalReports,
    hospitalMeasures,
    loaderCtx.sources.count(
      'cms_open_payments_summaries',
      loaderCtx.manifest.tableRowCounts
    ),
    loaderCtx.sources.count(
      'sam_exclusion_observations',
      loaderCtx.manifest.tableRowCounts
    ),
    loaderCtx.ctx
  );
}
