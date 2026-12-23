import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type { CoverageState } from '../../../types/coverage.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import type { RollupMode } from '../../../types/navigation.ts';
import type { DataTableSection, KeyStat } from '../../../types/visualizations.ts';
import {
  asOptionalNumber as optNum,
  asString as s,
  formatIsoDate,
} from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { readRowsByRowGroupKey } from '../../core/parquetSlice.ts';
import { logDegradedRead } from '../../logger.ts';
import { getLiveManifest } from '../../manifestService.ts';
import { reportedAmounts } from '../../reportedText.ts';
import type { FiledTable } from '../../core/lookupFiles.ts';
import { requireReadableSource, type RawDossierRow } from '../dossierHelpers.ts';
import { readFiledRows } from '../keyedReads.ts';
import { isUnreadCoverage } from '../reportedValues.ts';

/** Where form CMS-2552-10 holds the hospital's own name and address (Worksheet S-2, Part I). */
const IDENTITY_WORKSHEET = 'S200001';
const IDENTITY_CELLS = { name: '00300:00100', city: '00200:00100', state: '00200:00200' } as const;

const MEASURE_LABELS: Record<string, string> = {
  hospital_beds: 'Beds',
  net_patient_revenue: 'Net patient revenue (after discounts)',
  total_costs: 'Cost of patient care',
  total_charges: 'Charges billed (before discounts)',
};

export interface HospitalIdentity {
  name: string;
  city: string;
  state: string;
}

/** Reads the name and address the hospital wrote on its own cost report. */
export function parseHospitalIdentity(cells: RawDossierRow[]): HospitalIdentity | null {
  const valueAt = (position: string): string =>
    s(
      cells.find(
        (c) => s(c.worksheet) === IDENTITY_WORKSHEET && `${s(c.line)}:${s(c.column)}` === position
      )?.value_raw
    );
  const name = normalizeDisplayName(valueAt(IDENTITY_CELLS.name));
  if (!name) return null;
  return {
    name,
    city: normalizeDisplayName(valueAt(IDENTITY_CELLS.city)),
    state: valueAt(IDENTITY_CELLS.state).toUpperCase(),
  };
}

function isUsdMeasure(m: RawDossierRow): boolean {
  return s(m.unit) === '$' || s(m.unit).toLowerCase().includes('usd');
}

function formatMeasureValue(m: RawDossierRow): string {
  const value = optNum(m.value);
  if (value === null) return 'Not reported';
  return isUsdMeasure(m) ? formatUsdCompact(value) : value.toLocaleString('en-US');
}

function formatPeriod(row: RawDossierRow | undefined): string {
  const begin = formatIsoDate(row?.fiscal_begin);
  const end = formatIsoDate(row?.fiscal_end);
  if (!begin && !end) return 'Not reported';
  return `${begin || 'start not reported'} to ${end || 'end not reported'}`;
}

function describeReportYears(reports: RawDossierRow[]): string {
  const years = Array.from(new Set(reports.map((r) => s(r.cohort_year)).filter(Boolean))).sort();
  return years.join(', ');
}

function buildMeasureTable(
  measures: RawDossierRow[],
  reportYears: string,
  coverage?: CoverageState
): DataTableSection {
  const unread = isUnreadCoverage(coverage) || coverage?.state === 'partial_sample';
  return {
    id: 'hospital-measures',
    title: 'What the hospital reported',
    subtitle: 'Beds and money from the yearly cost report every Medicare hospital files.',
    scopeNote: reportYears
      ? `From cost reports for fiscal years that began in ${reportYears}. These are not current figures.`
      : undefined,
    sourceTable: 'hospital_cost_report_measures',
    totalMatches: measures.length,
    ...(coverage && unread ? { coverage } : {}),
    columns: [
      { key: 'measure', label: 'Measure' },
      { key: 'period', label: 'Fiscal year', mono: true },
      { key: 'value', label: 'Reported value', align: 'right', mono: true },
    ],
    rows: measures.map((m, idx) => ({
      id: `hm-${idx}`,
      cells: {
        measure: MEASURE_LABELS[s(m.measure)] ?? s(m.measure).replace(/_/g, ' '),
        period: formatPeriod(m),
        value: formatMeasureValue(m),
      },
      sortValues: reportedAmounts({ value: m.value }),
    })),
  };
}

interface HeadlineFigures {
  beds: number | null;
  revenue: number | null;
  costs: number | null;
  charges: number | null;
}

function readHeadlineFigures(measures: RawDossierRow[], reportId: string): HeadlineFigures {
  const own = measures.filter((m) => !s(m.report_id) || s(m.report_id) === reportId);
  const valueOf = (measure: string) => optNum(own.find((m) => s(m.measure) === measure)?.value);
  return {
    beds: valueOf('hospital_beds'),
    revenue: valueOf('net_patient_revenue'),
    costs: valueOf('total_costs'),
    charges: valueOf('total_charges'),
  };
}

function buildFigureStat(input: {
  label: string;
  value: number | null;
  isUsd: boolean;
  period: string;
  plainNote: string;
  measure: string;
}): KeyStat {
  const { label, value, isUsd, period, plainNote, measure } = input;
  return {
    label,
    value: value === null ? 'Not reported' : isUsd ? formatUsdCompact(value) : value.toLocaleString('en-US'),
    numericValue: value ?? undefined,
    unitKind: isUsd ? 'usd' : 'count',
    periodLabel: period,
    scopeNote: `Fiscal year ${period}`,
    targetSectionId: 'hospital-measures',
    plainNote,
    stafferNote: `hospital_cost_report_measures, measure ${measure}.`,
  };
}

/** Costs and charges come from the same worksheet, so their ratio is a fair comparison. */
function describeCostPerCharge(figures: HeadlineFigures): string {
  if (figures.costs === null || figures.charges === null) return '';
  // Billing less than the cost of care points to a filing problem, not a price.
  if (figures.charges <= 0 || figures.costs > figures.charges) return '';
  const perHundred = Math.round((figures.costs / figures.charges) * 100);
  return ` For every $100 it billed before discounts, care cost it about $${perHundred.toLocaleString('en-US')}.`;
}

function describeHospital(label: string, place: string, period: string, figures: HeadlineFigures): string {
  const parts = [
    figures.beds !== null ? `${figures.beds.toLocaleString('en-US')} beds` : '',
    figures.revenue !== null ? `${formatUsdCompact(figures.revenue)} in patient revenue` : '',
    figures.costs !== null ? `${formatUsdCompact(figures.costs)} in costs` : '',
  ].filter(Boolean);
  const list =
    parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
  const reported = list
    ? ` reported ${list} for the fiscal year ${period}.`
    : ` filed a cost report for the fiscal year ${period} without these figures.`;
  return `${label}${place ? ` in ${place}` : ''}${reported}${describeCostPerCharge(figures)}`;
}

/** Newest fiscal year first; the longer report first when two end on the same day. */
function sortReports(reports: RawDossierRow[]): RawDossierRow[] {
  return reports
    .slice()
    .sort(
      (a, b) =>
        formatIsoDate(b.fiscal_end).localeCompare(formatIsoDate(a.fiscal_end)) ||
        formatIsoDate(a.fiscal_begin).localeCompare(formatIsoDate(b.fiscal_begin))
    );
}

const hospitalNumberOf = (key: string): string => key.trim().replace(/^ccn[:\s-]*/i, '').toLowerCase();

export const HOSPITAL_REPORTS: FiledTable = {
  table: 'hospital_cost_reports',
  keyColumn: 'hospital-or-report',
  columns: ['report_id', 'ccn', 'form', 'cohort_year', 'fiscal_begin', 'fiscal_end'],
  keysOf: (row) => [s(row.ccn), s(row.report_id)],
};

export const HOSPITAL_MEASURES: FiledTable = {
  table: 'hospital_cost_report_measures',
  keyColumn: 'ccn',
  columns: ['report_id', 'ccn', 'fiscal_begin', 'fiscal_end', 'measure', 'unit', 'value'],
  keysOf: (row) => [s(row.ccn)],
};

export function findHospitalReports(reportRows: RawDossierRow[], key: string): RawDossierRow[] {
  const wanted = hospitalNumberOf(key);
  if (!wanted) return [];
  const byCcn = reportRows.filter((r) => s(r.ccn).toLowerCase() === wanted);
  return sortReports(byCcn.length > 0 ? byCcn : reportRows.filter((r) => s(r.report_id) === wanted));
}

export function transformHospitalResearchDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode,
  reportRows: RawDossierRow[],
  measureRows: RawDossierRow[],
  measuresCoverage?: CoverageState,
  identity?: HospitalIdentity | null
): LiveArchetypeDossier | null {
  const reports = findHospitalReports(reportRows, key);
  if (reports.length === 0) return null;

  const latest = reports[0];
  const ccn = s(latest.ccn);
  const measures = measureRows.filter((m) => s(m.ccn) === ccn);
  const figures = readHeadlineFigures(measures, s(latest.report_id));
  const period = formatPeriod(latest);
  const reportYears = describeReportYears(reports);
  const label = identity?.name || `Hospital with Medicare number ${ccn}`;
  const place = [identity?.city, identity?.state].filter(Boolean).join(', ');

  return {
    key: ccn,
    archetype: 'hospital-research',
    archetypeLabel: 'Hospital',
    engineGroup: spec.engineGroup,
    title: label,
    subtitle: [place, `Medicare number ${ccn}`, reportYears ? `${reportYears} cost report` : '']
      .filter(Boolean)
      .join(' · '),
    catalogSources: ['spicygov'],
    servingTable: 'hospital_cost_reports',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: describeHospital(label, place, period, figures),
    whyItMatters:
      'Hospitals paid by Medicare must report their beds, costs and revenue each year.',
    identifiersHeading: 'Hospital record',
    identifiers: [
      { label: 'CMS CCN', value: ccn, system: 'plain' },
      { label: 'Cost report form', value: s(latest.form) || 'Not reported', system: 'plain' },
      { label: 'Report year', value: reportYears || 'Not reported', system: 'plain' },
      ...(identity?.state ? [{ label: 'State', value: identity.state, system: 'plain' }] : []),
    ],
    stats: [
      buildFigureStat({
        label: 'Beds', value: figures.beds, isUsd: false, period,
        plainNote: 'Hospital beds available.', measure: 'hospital_beds',
      }),
      buildFigureStat({
        label: 'Net patient revenue', value: figures.revenue, isUsd: true, period,
        plainNote: 'What patients and insurers paid after discounts.', measure: 'net_patient_revenue',
      }),
      buildFigureStat({
        label: 'Cost of patient care', value: figures.costs, isUsd: true, period,
        plainNote: 'What it cost the hospital to treat patients.', measure: 'total_costs',
      }),
      {
        label: 'Cost reports',
        value: reports.length.toLocaleString('en-US'),
        scopeNote: reportYears ? `Fiscal years that began in ${reportYears}` : undefined,
        plainNote: 'Cost reports on file here for this hospital.',
        stafferNote: 'hospital_cost_reports by ccn.',
      },
    ],
    relationships: [],
    tables: [buildMeasureTable(measures, reportYears, measuresCoverage)],
    ddkTables: [
      { tableName: 'hospital_cost_reports', plainRole: 'CMS HCRIS hospital cost report headers', filterHint: `ccn = '${ccn}'` },
      {
        tableName: 'hospital_cost_report_measures',
        plainRole: 'Hospital cost report financial and operational measures',
        filterHint: `ccn = '${ccn}'`,
      },
    ],
  };
}

/** Looks up one report's cells by report ID; the table is far too large to read whole. */
async function readHospitalIdentity(reportId: string): Promise<HospitalIdentity | null> {
  try {
    const manifest = await getLiveManifest();
    const { rows } = await readRowsByRowGroupKey<RawDossierRow>(
      manifest,
      'hospital_cost_report_cells',
      'report_id',
      [reportId],
      ['report_id', 'worksheet', 'line', 'column', 'value_raw']
    );
    return parseHospitalIdentity(rows);
  } catch (err) {
    logDegradedRead('hospitalResearchDossier', 'hospital_cost_report_cells', err);
    return null;
  }
}

export async function buildHospitalResearchDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  // Relationship-graph IDs belong to universities and other organizations, never to a hospital report.
  if (/^org:/i.test(key.trim())) return null;
  const found = await readFiledRows(HOSPITAL_REPORTS, [hospitalNumberOf(key)]);
  requireReadableSource(found, 'Hospital cost reports');
  const reports = findHospitalReports(found.rows, key);
  if (reports.length === 0) return null;
  const [measures, identity] = await Promise.all([
    readFiledRows(HOSPITAL_MEASURES, [s(reports[0].ccn)]),
    readHospitalIdentity(s(reports[0].report_id)),
  ]);
  return transformHospitalResearchDossier(
    spec,
    key,
    rollupMode,
    reports,
    measures.rows,
    measures.coverage,
    identity
  );
}
