import type {
  BubblePoint,
  ComparisonPoint,
  CoverageCardItem,
  DataTableRow,
} from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import { formatRowCount, formatUsdCompact } from '../../../utils/formatters.ts';
import { asNumber } from '../../../utils/civicPrimitives.ts';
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
import { takeawayList } from '../findings.ts';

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

  // Combine Part D + Medicaid strictly on aggregation_level = 'all_manufacturers'
  // joined by exact brand_name + generic_name + benefit_year (Part B excluded from combined measure).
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

    const medicaidUsd = medicaidByKey.get(exactKey);
    if (medicaidUsd == null) continue;
    const existing = combinedByKey.get(exactKey);
    const beneficiaries = Math.round(asNumber(r.beneficiaries));
    if (existing) {
      existing.partDUsd += partDUsd;
      existing.beneficiaries += beneficiaries;
      existing.totalUsd = existing.partDUsd + existing.medicaidUsd;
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
        totalUsd: partDUsd + medicaidUsd,
        beneficiaries,
        perPatientUsd,
      });
    }
  }

  return [...combinedByKey.values()].sort((a, b) => b.totalUsd - a.totalUsd);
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

  const partDTotalAll = partDAllMftrRows.reduce(
    (s, r) => s + asNumber(r.total_spending_usd),
    0
  );
  const partBTotalAll = partB
    .filter((r) => Math.round(asNumber(r.benefit_year)) === maxBY)
    .reduce((s, r) => s + asNumber(r.total_spending_usd), 0);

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
        cohort: `CMS Part B drug codes (${maxBY})`,
        records: `${partB.filter((r) => Math.round(asNumber(r.benefit_year)) === maxBY).length.toLocaleString('en-US')} codes`,
        keyFigure: formatUsdCompact(partBTotalAll),
        context: `Separate physician-administered Part B cohort (${maxBY}, excluded from Part D + Medicaid sum)`,
      },
      sortValues: { keyFigure: 2 },
    },
    {
      id: 'hc-live-3',
      cells: {
        cohort: `CMS hospital cost reports (${hospitalCohortLabel})`,
        records: `${uniqueHospitalCcnsCount.toLocaleString('en-US')} hospitals`,
        keyFigure: `${Math.round(totalHospitalBeds).toLocaleString('en-US')} beds`,
        context: `Counted one value per facility for ${reportedBedsCount.toLocaleString('en-US')} facility IDs. Missing or conflicting counts are excluded.`,
      },
      sortValues: { keyFigure: 3 },
    },
    {
      id: 'hc-live-4',
      cells: {
        cohort: 'Open Payments summary rows and SAM exclusions',
        records: `${openPaymentsRowCount.toLocaleString('en-US')} summary rows`,
        keyFigure: `${samExclusionsRowCount.toLocaleString('en-US')} SAM rows`,
        context: 'CMS Open Payments summary rows (not individual transactions) alongside SAM.gov exclusions',
      },
      sortValues: { keyFigure: 4 },
    },
  ];

  const tables: InsightDashboard['tables'] = [
    {
      id: 'cms-drug-manufacturers-live',
      title: `Top ${leaders.length} Medicare Part D and Medicaid drugs (${combinedYear}, before rebates)`,
      subtitle: `Combined across all-manufacturer totals and matched on exact brand and generic name for ${combinedYear}. Medicare Part B is reported separately below.`,
      sourceTable: 'cms_part_d_drug_spending',
      columns: [
        { key: 'drug', label: 'Brand (generic)' },
        { key: 'manufacturer', label: 'Part D manufacturer by spending' },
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
          { key: 'Part D', label: 'Part D + Medicaid (all-manufacturer totals)', color: 'var(--color-chart-1)' },
        ],
        points: leaders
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
            color: 'var(--color-chart-1)',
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
    title: 'Healthcare dataset coverage and cohorts',
    subtitle: `Dataset scopes across ${combinedYear} Part D and Medicaid, ${maxBY} Part B, ${hospitalCohortLabel} hospital cost reports, Open Payments summary rows, and SAM exclusions.`,
    sourceTable: 'hospital_cost_reports',
    columns: [
      { key: 'cohort', label: 'Program or dataset cohort' },
      { key: 'records', label: 'Rows or facilities', align: 'right', mono: true },
      { key: 'keyFigure', label: 'Key figure', align: 'right', mono: true },
      { key: 'context', label: 'Scope' },
    ],
    rows: oversightRows,
    visual: {
      kind: 'coverage-grid',
      items: oversightRows.map((r, idx): CoverageCardItem => {
        const labels: [string, string, CoverageCardItem['tone']][] = [
          ['Part D gross', 'All manufacturers', 'forest'],
          ['Part B gross', 'Drug codes', 'teal'],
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
    label: d.generic ? `${d.brand} (${d.generic})` : d.brand,
    callout: `${formatUsdCompact(d.totalUsd)} combined`,
    meta: d.manufacturer,
    primaryValue: Number((d.partDUsd / 1e9).toFixed(2)),
    primaryLabel: `${formatUsdCompact(d.partDUsd)} Part D`,
    secondaryValue: Number((d.medicaidUsd / 1e9).toFixed(2)),
    secondaryLabel: `${formatUsdCompact(d.medicaidUsd)} Medicaid`,
    note: `All-manufacturers ${combinedYear} gross spending before rebates · ${formatRowCount(d.beneficiaries)} Medicare Part D patients (~$${Math.round(d.perPatientUsd).toLocaleString('en-US')}/yr Part D avg).`,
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
  return {
    ...base,
    title: 'Medicare and Medicaid drug spending and hospitals',
    dataSource: 'live',
    releaseId: ctx.releaseId,
    updatedDate: ctx.updatedDate,
    cardHeadline: `Top ${leaders.length} Part D and Medicaid drugs reached ${formatUsdCompact(leadingTotalUsd)} (${combinedYear}, before rebates)`,
    cardSummary: `In ${combinedYear}, Medicare Part D and Medicaid spent ${formatUsdCompact(leadingTotalUsd)} before rebates on the top ${leaders.length} drugs listed in both programs. ${leader.brand} ranked first.`,
    plainSummary: `Top ${leaders.length} combined Medicare Part D and Medicaid drugs totaled ${formatUsdCompact(leadingTotalUsd)} in ${combinedYear} gross spending before rebates (${formatUsdCompact(leadingPartDUsd)} Part D + ${formatUsdCompact(leadingMedicaidUsd)} Medicaid), using all-manufacturer totals matched on exact brand and generic name. Medicare Part B (${maxBY}) is reported in a separate table below.`,
    whyItMatters: `Hospital cost reports in our data cover the ${hospitalCohortLabel} (${uniqueHospitalCcns.size.toLocaleString('en-US')} unique facilities), and Open Payments reflects summary totals rather than individual transactions.`,
    takeaways: takeawayList(
      `${leader.brand} ranks first at ${formatUsdCompact(leader.totalUsd)} before rebates in ${combinedYear}: ${formatUsdCompact(leader.partDUsd)} from Medicare Part D and ${formatUsdCompact(leader.medicaidUsd)} from Medicaid.`,
      `Drugs given in clinics (Medicare Part B) are listed separately for ${maxBY} and are not part of this ranking.`,
      hospitalReports.length > 0 &&
        `Hospital cost reports cover ${uniqueHospitalCcns.size.toLocaleString('en-US')} facilities (${hospitalCohortLabel}).`
    ),
    stats: [
      {
        label: `Top ${leaders.length} Part D + Medicaid (${combinedYear})`,
        value: formatUsdCompact(leadingTotalUsd),
        plainNote: `${formatUsdCompact(leadingPartDUsd)} Part D + ${formatUsdCompact(leadingMedicaidUsd)} Medicaid before rebates (all-manufacturer totals; excludes Part B)`,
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
        value: openPaymentsRowCount.toLocaleString('en-US'),
        plainNote: 'Aggregated summary records (not individual payments)',
        stafferNote: 'cms_open_payments_summaries · rows',
      },
      {
        label: 'SAM exclusion records',
        value: samExclusionsRowCount.toLocaleString('en-US'),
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
