import type {
  BubblePoint,
  ComparisonPoint,
  CoverageCardItem,
  DataTableRow,
} from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import { formatRowCount, formatUsdCompact } from '../../../utils/formatters.ts';
import { asNumber, asOptionalNumber, formatIsoDate } from '../../../utils/civicPrimitives.ts';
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

/** Select the period before checking values. A missing latest report must not revive an older bed count. */
function latestHospitalBeds(reports: HospitalCostReportRow[], measures: HospitalMeasureRow[]) {
  const byId = new Map<string, HospitalCostReportRow>();
  const latest = new Map<string, { period: string; beds: Set<number>; multiple: boolean }>();
  function select(ccn: string, row: HospitalCostReportRow) {
    const end = formatIsoDate(row.fiscal_end);
    const year = asOptionalNumber(row.cohort_year) ?? Number(end.slice(0, 4));
    const period = `${year}|${end}`;
    const current = latest.get(ccn);
    if (current?.period === period) return current;
    if (current && current.period > period) {
      current.multiple = true;
      return;
    }
    const next = { period, beds: new Set<number>(), multiple: Boolean(current) };
    latest.set(ccn, next);
    return next;
  }
  for (const report of reports) {
    if (!report.ccn) continue;
    if (report.report_id) byId.set(report.report_id, report);
    select(report.ccn, report);
  }
  for (const m of measures) {
    if (m.measure !== 'hospital_beds' || !m.ccn || !latest.has(m.ccn)) continue;
    // The published measures carry fiscal_end but only reports carry cohort_year.
    const report = m.report_id ? byId.get(m.report_id) : undefined;
    if (m.report_id && report?.ccn !== m.ccn) continue;
    const dated = report || m.fiscal_end || m.cohort_year;
    // Older single-period files can supply a count by CCN alone. With multiple
    // periods, an undated count cannot be assigned to the newest report.
    const current = dated
      ? select(m.ccn, { cohort_year: report?.cohort_year ?? m.cohort_year, fiscal_end: report?.fiscal_end ?? m.fiscal_end })
      : latest.get(m.ccn);
    if (!dated && current?.multiple) continue;
    const value = asOptionalNumber(m.value);
    if (current && value != null && value >= 0) current.beds.add(value);
  }
  const reported = [...latest.values()].filter(({ beds }) => beds.size === 1);
  return {
    uniqueHospitalCcnsCount: latest.size,
    reportedBedsCount: reported.length,
    totalHospitalBeds: reported.reduce((sum, { beds }) => sum + [...beds][0], 0),
  };
}

function drugLabel(d: DrugSpending): string {
  return d.generic ? `${d.brand} (${d.generic})` : d.brand;
}

function perYear(usd: number): string {
  return `$${Math.round(usd).toLocaleString('en-US')}`;
}

function buildHealthcareTables(params: {
  leaders: DrugSpending[];
  bubbleDrugs: DrugSpending[];
  totalDrugs: number;
  topPartB: CmsPartBRow[];
  combinedYear: number;
  maxBY: number;
  hospitalCohortLabel: string;
  partDCount: number;
  partDTotalUsd: number | null;
  partBCount: number;
  partBTotalUsd: number | null;
  uniqueHospitalCcnsCount: number;
  reportedBedsCount: number;
  totalHospitalBeds: number;
  openPaymentsRowCount: number;
  samExclusionsRowCount: number;
}): InsightDashboard['tables'] {
  const {
    leaders,
    bubbleDrugs,
    topPartB,
    combinedYear,
    maxBY,
    hospitalCohortLabel,
    partDCount,
    partDTotalUsd,
    partBCount,
    partBTotalUsd,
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
        perPatient: `$${Math.round(perBen).toLocaleString('en-US')}`,
      },
      sortValues: {
        patients: bens,
        spending: spend,
        perPatient: perBen,
      },
      stafferNote: `cms_part_b_drug_spending · ${maxBY} · HCPCS ${r.hcpcs_code ?? ''}`,
    };
  });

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
        cohort: `Medicare Part B clinic drugs (${maxBY || 'year not reported'})`,
        records: `${partBCount.toLocaleString('en-US')} billing codes`,
        keyFigure: partBTotalUsd == null ? 'Unknown' : formatUsdCompact(partBTotalUsd),
        context: 'Drugs given by a doctor or clinic. Counted separately from Part D and Medicaid.',
      },
      sortValues: { keyFigure: 2 },
    },
    {
      id: 'hc-live-3',
      cells: {
        cohort: `Hospital cost reports (${hospitalCohortLabel} archive)`,
        records: `${uniqueHospitalCcnsCount.toLocaleString('en-US')} hospitals`,
        keyFigure: reportedBedsCount ? `${Math.round(totalHospitalBeds).toLocaleString('en-US')} beds` : 'Unknown',
        context: `Historical ${hospitalCohortLabel} snapshot (not current financials). ${reportedBedsCount.toLocaleString('en-US')} of ${uniqueHospitalCcnsCount.toLocaleString('en-US')} unique hospitals (CCN) reported one unambiguous bed count.`,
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

  const partDReproSql = `SELECT\n  brand_name,\n  generic_name,\n  total_spending_usd,\n  beneficiaries,\n  spending_per_beneficiary_usd\nFROM cms_part_d_drug_spending\nWHERE benefit_year = ${combinedYear}\n  AND aggregation_level = 'all_manufacturers' -- REQUIRED: avoids 2x double-counting per-manufacturer rows\nORDER BY total_spending_usd DESC\nLIMIT 15;`;
  const hasPartD = bubbleDrugs.length > 0;
  const tables: InsightDashboard['tables'] = [
    {
      id: 'cms-drug-manufacturers-live',
      title: hasPartD ? `Top ${bubbleDrugs.length} Medicare Part D drugs by total gross spending (${combinedYear})` : `Medicaid drug spending in ${combinedYear}`,
      subtitle: (hasPartD
        ? `Bubble plot shows the top ${bubbleDrugs.length} Medicare Part D drugs by total gross spending (${combinedYear}, before rebates). `
        : 'Part D spending is unknown. ') +
        'Table includes leading matched, Part D-only and Medicaid-only drugs. Both names must match to combine spending.',
      totalMatches: params.totalDrugs,
      sourceTable: hasPartD ? 'cms_part_d_drug_spending' : 'cms_medicaid_drug_spending',
      reproduceSql: partDReproSql,
      sqlNote: "Always filter aggregation_level = 'all_manufacturers' on cms_part_d_drug_spending so per-manufacturer rows are not counted twice.",
      columns: [
        { key: 'drug', label: 'Drug (generic)' },
        { key: 'manufacturer', label: 'Manufacturer' },
        { key: 'partD', label: `Part D (${combinedYear})`, align: 'right', mono: true },
        { key: 'medicaid', label: `Medicaid (${combinedYear})`, align: 'right', mono: true },
        { key: 'total', label: 'Combined', align: 'right', mono: true },
        { key: 'patients', label: 'Patients', align: 'right', mono: true },
        { key: 'perPatient', label: 'Per patient (/yr)', align: 'right', mono: true },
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
        points: bubbleDrugs.map((d, idx): BubblePoint => ({
          id: `live-drug-${idx}`,
          label: drugLabel(d),
          sublabel: d.manufacturer,
          xValue: d.beneficiaries!,
          xLabel: formatRowCount(d.beneficiaries!),
          yValue: d.perPatientUsd!,
          yLabel: `$${Math.round(d.perPatientUsd!).toLocaleString('en-US')}/yr`,
          sizeValue: d.partDUsd!,
          sizeLabel: formatUsdCompact(d.partDUsd!),
          groupKey: 'Part D',
          groupLabel: 'Medicare Part D',
          color: 'var(--color-chart-1)',
          detail: `${formatUsdCompact(d.partDUsd!)} in Part D spending before rebates.`,
          stafferNote: `CMS ${combinedYear} all_manufacturers gross outlays before rebates`,
        })),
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
        { key: 'perPatient', label: 'Per patient (/yr)', align: 'right', mono: true },
      ],
      rows: partBRows,
    });
  }

  tables.push({
    id: 'hospital-oversight-live',
    title: 'What each health dataset covers',
    subtitle: 'These datasets count different things, so do not add them together.',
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

  const partBRows = partB.filter((r) => maxBY > 0 && asNumber(r.benefit_year) === maxBY);
  const partBTotalUsd = sumDrugAmounts(partBRows, 'total_spending_usd');
  const topPartB = partBRows
    .filter((r) => asNumber(r.total_spending_usd) > 0)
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
  const bubbleDrugs = [...drugs]
    .filter((d) => d.partDUsd != null && d.beneficiaries != null && d.perPatientUsd != null && d.perPatientUsd > 0)
    .sort((a, b) => b.partDUsd! - a.partDUsd!)
    .slice(0, 15);
  const partDTotalUsd = sumDrugAmounts(partDAllMftrRows, 'total_spending_usd');
  const tables = buildHealthcareTables({
    leaders: shown,
    bubbleDrugs,
    totalDrugs: drugs.length,
    topPartB,
    combinedYear,
    maxBY,
    hospitalCohortLabel,
    partDCount: partDAllMftrRows.length,
    partDTotalUsd,
    partBCount: partBRows.length,
    partBTotalUsd,
    ...latestHospitalBeds(hospitalReports, hospitalMeasures),
    openPaymentsRowCount,
    samExclusionsRowCount,
  });

  const leader = leaders[0];
  const headline = partDTotalUsd == null
    ? `Medicare Part D spending is incomplete for ${combinedYear}`
    : `Medicare Part D drug spending reached ${formatUsdCompact(partDTotalUsd)} in ${combinedYear} before rebates`;
  const topDrugsSentence = leader
    ? `${leader.brand} led drugs matched across both programs at ${formatUsdCompact(leader.totalUsd)} combined. ${scope}`
    : `No drugs could be ranked across both programs. ${scope}`;
  const hospitalNote = hospitalCohortYears.length > 0
    ? ` Hospital cost reports shown in the coverage table are a historical ${hospitalCohortLabel} snapshot.`
    : '';
  return {
    ...base,
    title: 'Medicare and Medicaid drug spending',
    dataSource: 'live',
    releaseId: ctx.releaseId,
    updatedDate: ctx.updatedDate,
    cardHeadline: headline,
    cardSummary: `${headline}. ${topDrugsSentence}${hospitalNote}`,
    plainSummary: `${headline}. ${topDrugsSentence}` + (maxBY ? ` Drugs given in clinics (Medicare Part B, ${maxBY}) are counted separately.` : '') + hospitalNote,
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
        plainNote: `Total cost of ${partDAllMftrRows.length.toLocaleString('en-US')} pharmacy drugs`,
        stafferNote: `cms_part_d_drug_spending · ${combinedYear} · all_manufacturers`,
      }),
      ...(leader ? [usdStat({
        key: 'top-drug',
        label: `Highest matched spending · ${leader.brand}`,
        value: leader.totalUsd,
        periodLabel: String(combinedYear),
        plainNote: 'Combined spending among drugs with a reported amount in both programs',
        scopeNote: spendingParts(leader),
        stafferNote: `cms_part_d_drug_spending · cms_medicaid_drug_spending · ${combinedYear}`,
        targetSectionId: 'cms-drug-manufacturers-live',
      }),
      usdStat({
        key: 'top-drugs-combined',
        label: `Top ${leaders.length} matched drugs (${combinedYear})`,
        value: leadingTotalUsd,
        periodLabel: String(combinedYear),
        plainNote: `${formatUsdCompact(leadingPartDUsd)} Part D and ${formatUsdCompact(leadingMedicaidUsd)} Medicaid`,
        stafferNote: `cms_part_d_drug_spending · cms_medicaid_drug_spending · ${combinedYear}`,
        targetSectionId: 'cms-drug-manufacturers-live',
      })] : []),
      ...(partBTotalUsd != null
        ? [
            usdStat({
              key: 'part-b-total',
              label: `Drugs given in clinics (${maxBY})`,
              value: partBTotalUsd,
              periodLabel: String(maxBY),
              plainNote: 'Medicare Part B, counted separately from pharmacy drugs',
              stafferNote: `cms_part_b_drug_spending · ${maxBY}`,
              targetSectionId: topPartB.length ? 'cms-part-b-biologics-live' : 'hospital-oversight-live',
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
        sourceAttribution: `Sources: CMS Medicare Part D drug spending and CMS Medicaid drug spending (${combinedYear}, all_manufacturers).`,
        reproduceSql: `SELECT\n  p.brand_name,\n  p.generic_name,\n  p.total_spending_usd AS part_d_usd,\n  m.total_spending_usd AS medicaid_usd\nFROM cms_part_d_drug_spending p\nINNER JOIN cms_medicaid_drug_spending m\n  ON LOWER(p.brand_name) = LOWER(m.brand_name)\n AND LOWER(p.generic_name) = LOWER(m.generic_name)\n AND p.benefit_year = m.benefit_year\nWHERE p.benefit_year = ${combinedYear}\n  AND p.aggregation_level = 'all_manufacturers'\n  AND m.aggregation_level = 'all_manufacturers'\nORDER BY (p.total_spending_usd + m.total_spending_usd) DESC\nLIMIT 5;`,
        sqlNote: "Both Part D and Medicaid require aggregation_level = 'all_manufacturers' to prevent double-counting.",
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
        'report_id',
        'ccn',
        'cohort_year',
        'fiscal_end',
      ]),
      loaderCtx.read<HospitalMeasureRow>('hospital_cost_report_measures', [
        'report_id',
        'ccn',
        'fiscal_end',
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
