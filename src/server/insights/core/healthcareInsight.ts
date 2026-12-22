import type {
  BubblePoint,
  ComparisonPoint,
  CoverageCardItem,
  DataTableRow,
} from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import { formatRowCount, formatUsdCompact } from '../../../utils/formatters.ts';
import { asNumber } from '../../../utils/civicPrimitives.ts';
import { scaledUsdChart, usdStat } from '../insightStats.ts';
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

interface CombinedPartDMedicaidDrug {
  brand: string;
  generic: string;
  manufacturer: string;
  partDUsd: number;
  /** Null when Medicaid lists no drug with the same brand and generic name. */
  medicaidUsd: number | null;
  totalUsd: number;
  beneficiaries: number;
  perPatientUsd: number;
}

function makeDrugKey(
  brandRaw: string | null | undefined,
  genericRaw: string | null | undefined
): string {
  const b = cleanDrugBrand(String(brandRaw ?? '')).toLowerCase();
  const g = cleanDrugBrand(String(genericRaw ?? '')).toLowerCase();
  return `${b}||${g}`;
}

function aggregateCombinedDrugs(
  partD: CmsPartDRow[],
  medicaid: CmsMedicaidRow[],
  combinedYear: number
): CombinedPartDMedicaidDrug[] {
  // Track single-manufacturer names separately (display metadata only, never altering all_manufacturers totals)
  const mftrsByKey = new Map<string, Map<string, number>>();
  for (const r of partD) {
    if (Math.round(asNumber(r.benefit_year)) !== combinedYear) continue;
    const aggLevel = String(r.aggregation_level ?? '').toLowerCase();
    if (aggLevel === 'all_manufacturers') continue;
    const brand = cleanDrugBrand(String(r.brand_name ?? ''));
    if (!brand) continue;
    const key = makeDrugKey(r.brand_name, r.generic_name);
    const maker = r.manufacturer_name?.trim();
    if (!maker || maker.toLowerCase() === 'overall') continue;
    const cur = mftrsByKey.get(key) ?? new Map<string, number>();
    cur.set(maker, (cur.get(maker) ?? 0) + asNumber(r.total_spending_usd));
    mftrsByKey.set(key, cur);
  }

  const formatMakerLabel = (key: string): string => {
    const map = mftrsByKey.get(key);
    if (!map || map.size === 0) return 'Manufacturer unavailable';
    const sorted = [...map.entries()].sort((a, b) => b[1] - a[1]);
    if (sorted.length === 1) return sorted[0][0];
    return `${sorted[0][0]} (+${sorted.length - 1} more)`;
  };

  // Aggregate Medicaid strictly on aggregation_level = 'all_manufacturers' for the same benefit_year
  const medicaidByKey = new Map<string, number>();
  for (const r of medicaid) {
    if (Math.round(asNumber(r.benefit_year)) !== combinedYear) continue;
    if (String(r.aggregation_level ?? '').toLowerCase() !== 'all_manufacturers') {
      continue;
    }
    const brand = cleanDrugBrand(String(r.brand_name ?? ''));
    if (!brand) continue;
    const spend = asNumber(r.total_spending_usd);
    if (!cleanDrugBrand(String(r.generic_name ?? '')) || r.total_spending_usd == null) {
      continue;
    }
    const exactKey = makeDrugKey(r.brand_name, r.generic_name);
    medicaidByKey.set(exactKey, (medicaidByKey.get(exactKey) ?? 0) + spend);
  }

  // Rank every Part D drug on its all-manufacturer total. Medicaid spending is added when
  // the exact brand and generic name match. Without a match it stays unknown, never zero.
  const combinedByKey = new Map<string, CombinedPartDMedicaidDrug>();
  for (const r of partD) {
    if (Math.round(asNumber(r.benefit_year)) !== combinedYear) continue;
    if (String(r.aggregation_level ?? '').toLowerCase() !== 'all_manufacturers') {
      continue;
    }
    const brand = cleanDrugBrand(String(r.brand_name ?? ''));
    if (!brand) continue;
    const generic = cleanDrugBrand(String(r.generic_name ?? ''));
    const exactKey = makeDrugKey(brand, generic);
    const partDUsd = asNumber(r.total_spending_usd);
    if (partDUsd <= 0) continue;

    const medicaidUsd = medicaidByKey.get(exactKey) ?? null;
    const existing = combinedByKey.get(exactKey);
    const beneficiaries = Math.round(asNumber(r.beneficiaries));
    if (existing) {
      existing.partDUsd += partDUsd;
      existing.beneficiaries += beneficiaries;
      existing.totalUsd = existing.partDUsd + (existing.medicaidUsd ?? 0);
      existing.perPatientUsd =
        existing.beneficiaries > 0
          ? existing.partDUsd / existing.beneficiaries
          : existing.perPatientUsd;
    } else {
      const perPatientUsd =
        asNumber(r.spending_per_beneficiary_usd) ||
        (beneficiaries > 0 ? partDUsd / beneficiaries : 0);
      combinedByKey.set(exactKey, {
        brand,
        generic,
        manufacturer: formatMakerLabel(exactKey),
        partDUsd,
        medicaidUsd,
        totalUsd: partDUsd + (medicaidUsd ?? 0),
        beneficiaries,
        perPatientUsd,
      });
    }
  }

  return [...combinedByKey.values()].sort((a, b) => b.totalUsd - a.totalUsd);
}

function spendingParts(d: CombinedPartDMedicaidDrug): string {
  const partD = `${formatUsdCompact(d.partDUsd)} Medicare Part D`;
  return d.medicaidUsd == null
    ? `${partD}, Medicaid amount not available`
    : `${partD} and ${formatUsdCompact(d.medicaidUsd)} Medicaid`;
}

/** Says when a leading drug has no Medicaid figure, so its total is Medicare only. */
function matchingNote(drugs: CombinedPartDMedicaidDrug[]): string {
  const unmatched = drugs.filter((d) => d.medicaidUsd == null).map((d) => d.brand);
  return unmatched.length > 0
    ? `Medicaid spending is not available for ${unmatched.join(', ')}, so ${unmatched.length === 1 ? 'that total covers' : 'those totals cover'} Medicare only. `
    : '';
}

function sumSpending(rows: { total_spending_usd?: number | string | null }[]): number {
  return rows.reduce((sum, r) => sum + asNumber(r.total_spending_usd), 0);
}

function drugLabel(d: CombinedPartDMedicaidDrug): string {
  return d.generic ? `${d.brand} (${d.generic})` : d.brand;
}

function perYear(usd: number): string {
  return `$${Math.round(usd).toLocaleString('en-US')} a year`;
}

function buildHealthcareTables(params: {
  leaders: CombinedPartDMedicaidDrug[];
  topPartB: CmsPartBRow[];
  combinedYear: number;
  maxBY: number;
  hospitalCohortLabel: string;
  partDAllMftrRows: CmsPartDRow[];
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
    partDAllMftrRows,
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
      partD: formatUsdCompact(d.partDUsd),
      medicaid: d.medicaidUsd == null ? 'Not matched' : formatUsdCompact(d.medicaidUsd),
      total: formatUsdCompact(d.totalUsd),
      patients: formatRowCount(d.beneficiaries),
    },
    sortValues: {
      partD: d.partDUsd,
      ...(d.medicaidUsd == null ? {} : { medicaid: d.medicaidUsd }),
      total: d.totalUsd,
      patients: d.beneficiaries,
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
        records: `${partDAllMftrRows.length.toLocaleString('en-US')} drugs`,
        keyFigure: formatUsdCompact(sumSpending(partDAllMftrRows)),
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

  const tables: InsightDashboard['tables'] = [
    {
      id: 'cms-drug-manufacturers-live',
      title: `Top ${leaders.length} Medicare Part D and Medicaid drugs (${combinedYear}, before rebates)`,
      subtitle: `Medicare Part D and Medicaid spending combined, before rebates. ${matchingNote(leaders)}Drugs given in clinics (Medicare Part B) are listed separately.`,
      sourceTable: 'cms_part_d_drug_spending',
      columns: [
        { key: 'drug', label: 'Brand (generic)' },
        { key: 'manufacturer', label: 'Part D manufacturer by spending' },
        { key: 'partD', label: `Part D (${combinedYear})`, align: 'right', mono: true },
        { key: 'medicaid', label: `Medicaid (${combinedYear})`, align: 'right', mono: true },
        { key: 'total', label: 'Combined', align: 'right', mono: true },
        { key: 'patients', label: 'Part D patients', align: 'right', mono: true },
      ],
      rows: drugRows,
      visual: {
        kind: 'bubble-scatter',
        xAxisLabel: 'Medicare Part D patients (log scale)',
        yAxisLabel: 'Average Part D cost per patient (log scale)',
        sizeNote: `Bubble area shows ${combinedYear} Part D and Medicaid spending`,
        xUnit: 'count',
        yUnit: 'usd',
        quadrantLabels: {
          topLeft: 'Higher cost, fewer patients',
          bottomRight: 'Lower cost, more patients',
        },
        legend: [
          { key: 'Part D', label: 'Part D and Medicaid', color: 'var(--color-chart-1)' },
        ],
        points: leaders
          .filter((d) => d.beneficiaries > 0 && d.perPatientUsd > 0)
          .map((d, idx): BubblePoint => ({
            id: `live-drug-${idx}`,
            label: drugLabel(d),
            sublabel: d.manufacturer,
            xValue: d.beneficiaries,
            xLabel: formatRowCount(d.beneficiaries),
            yValue: d.perPatientUsd,
            yLabel: `$${Math.round(d.perPatientUsd).toLocaleString('en-US')}/yr`,
            sizeValue: d.totalUsd,
            sizeLabel: formatUsdCompact(d.totalUsd),
            groupKey: 'Part D',
            groupLabel: 'Medicare Part D and Medicaid',
            color: 'var(--color-chart-1)',
            detail: `${spendingParts(d)}, before rebates.`,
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
  const maxBY = Math.max(0, ...partB.map((r) => Math.round(asNumber(r.benefit_year))));
  const combinedYear = sharedYears.at(-1);
  if (combinedYear == null) return base;

  const rankedCombined = aggregateCombinedDrugs(partD, medicaid, combinedYear);
  const leaders = rankedCombined.slice(0, 5);
  if (!leaders.length) return base;

  const leadingPartDUsd = leaders.reduce((s, d) => s + d.partDUsd, 0);
  const leadingMedicaidUsd = leaders.reduce((s, d) => s + (d.medicaidUsd ?? 0), 0);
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
      ? 'cohort year unavailable'
      : hospitalCohortYears.length === 1
        ? `${hospitalCohortYears[0]} cohort`
        : `${hospitalCohortYears[0]}-${hospitalCohortYears[hospitalCohortYears.length - 1]} cohorts`;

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
    ...(d.medicaidUsd == null
      ? { secondaryLabel: 'Medicaid not available' }
      : {
          secondaryValue: Number((d.medicaidUsd / 1e9).toFixed(2)),
          secondaryLabel: `${formatUsdCompact(d.medicaidUsd)} Medicaid`,
        }),
    note:
      d.beneficiaries > 0
        ? `${formatRowCount(d.beneficiaries)} Medicare Part D patients, about ${perYear(d.perPatientUsd)} each.`
        : 'The number of patients is not reported.',
  }));

  const partDAllMftrRows = partD.filter(
    (r) =>
      Math.round(asNumber(r.benefit_year)) === combinedYear &&
      String(r.aggregation_level ?? '').toLowerCase() === 'all_manufacturers'
  );
  const tables = buildHealthcareTables({
    leaders,
    topPartB,
    combinedYear,
    maxBY,
    hospitalCohortLabel,
    partDAllMftrRows,
    partB,
    uniqueHospitalCcnsCount: uniqueHospitalCcns.size,
    reportedBedsCount: reportedBeds.length,
    totalHospitalBeds,
    openPaymentsRowCount,
    samExclusionsRowCount,
  });

  const leader = leaders[0];
  const partDTotalUsd = sumSpending(partDAllMftrRows);
  const partBTotalUsd = sumSpending(partB.filter((r) => Math.round(asNumber(r.benefit_year)) === maxBY));
  const headline = `Medicare Part D drugs cost ${formatUsdCompact(partDTotalUsd)} in ${combinedYear} before rebates, and ${leader.brand} alone cost ${formatUsdCompact(leader.partDUsd)}`;
  const topDrugsSentence = `With Medicaid included, the ${leaders.length} costliest drugs came to ${formatUsdCompact(leadingTotalUsd)}. ${matchingNote(leaders)}`.trim();
  return {
    ...base,
    title: 'Medicare and Medicaid drug spending and hospitals',
    dataSource: 'live',
    releaseId: ctx.releaseId,
    updatedDate: ctx.updatedDate,
    cardHeadline: headline,
    cardSummary: `${headline}. ${topDrugsSentence}`,
    plainSummary: `${headline}. ${topDrugsSentence} Drugs given in clinics (Medicare Part B, ${maxBY}) are counted separately.`,
    whyItMatters: `The hospital cost reports here are old: they cover the ${hospitalCohortLabel} (${uniqueHospitalCcns.size.toLocaleString('en-US')} hospitals).`,
    takeaways: [
      topDrugsSentence,
      ...(leader.beneficiaries > 0
        ? [
            `${formatRowCount(leader.beneficiaries)} Medicare patients took ${leader.brand}, at about ${perYear(leader.perPatientUsd)} each before rebates.`,
          ]
        : []),
      `Drugs given in clinics (Medicare Part B) cost ${formatUsdCompact(partBTotalUsd)} in ${maxBY}. They are not part of the ranking above.`,
    ],
    stats: [
      usdStat({
        key: 'part-d-total',
        label: `Medicare Part D drugs (${combinedYear})`,
        value: partDTotalUsd,
        periodLabel: String(combinedYear),
        plainNote: `Total cost of ${partDAllMftrRows.length.toLocaleString('en-US')} pharmacy drugs before rebates`,
        stafferNote: `cms_part_d_drug_spending · ${combinedYear} · all_manufacturers`,
      }),
      usdStat({
        key: 'top-drug',
        label: `Costliest drug: ${leader.brand}`,
        value: leader.totalUsd,
        periodLabel: String(combinedYear),
        plainNote:
          leader.beneficiaries > 0
            ? `${formatRowCount(leader.beneficiaries)} Medicare patients, about ${perYear(leader.perPatientUsd)} each`
            : 'The number of patients is not reported',
        scopeNote: `${spendingParts(leader)}, before rebates`,
        stafferNote: `cms_part_d_drug_spending · cms_medicaid_drug_spending · ${combinedYear}`,
        targetSectionId: 'cms-drug-manufacturers-live',
      }),
      usdStat({
        key: 'top-drugs-combined',
        label: `Top ${leaders.length} Part D + Medicaid (${combinedYear})`,
        value: leadingTotalUsd,
        periodLabel: String(combinedYear),
        plainNote: `${formatUsdCompact(leadingPartDUsd)} Part D and ${formatUsdCompact(leadingMedicaidUsd)} Medicaid, before rebates`,
        stafferNote: `cms_part_d_drug_spending · cms_medicaid_drug_spending · ${combinedYear}`,
        targetSectionId: 'cms-drug-manufacturers-live',
      }),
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
    comparisonChart: scaledUsdChart(
      {
        id: 'cms-top-drugs-live',
        variant: 'stacked-composition',
        title: `Top Medicare Part D and Medicaid drugs (${combinedYear}, before rebates)`,
        subtitle: `Medicare Part D and Medicaid combined, in billions of dollars before rebates. ${matchingNote(leaders)}`.trim(),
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
