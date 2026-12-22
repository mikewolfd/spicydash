import type { CoverageState } from '../../../types/coverage.ts';
import type { ArchetypeSpec } from '../../../data/archetypeRegistry.ts';
import type { RollupMode } from '../../../types/navigation.ts';
import type { DataTableSection } from '../../../types/visualizations.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import {
  asOptionalNumber as optNum,
  asString as s,
} from '../../../utils/civicPrimitives.ts';
import {
  formatCleanDateToken,
} from '../../../utils/civicLabelFormatters.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import {
  readCachedDossierSlice,
  type RawDossierRow,
} from '../dossierHelpers.ts';

export function transformHospitalResearchDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode,
  reportRows: RawDossierRow[],
  measureRows: RawDossierRow[],
  measuresCoverage?: CoverageState
): LiveArchetypeDossier | null {
  const trimmed = key.trim().replace(/^ccn[:\s-]*/i, '');
  const matchedReports = reportRows.filter(
    (r) => s(r.ccn).toLowerCase() === trimmed.toLowerCase() || s(r.report_id) === trimmed
  );
  if (!matchedReports.length) return null;

  const ccn = s(matchedReports[0].ccn);
  const matchedMeasures = measureRows.filter((m) => s(m.ccn) === ccn);

  const tables: DataTableSection[] = [
    {
      id: 'hospital-measures',
      title: 'CMS hospital cost report measures',
      subtitle: 'Financial and operational measures reported to the Centers for Medicare & Medicaid Services.',
      scopeNote: 'Historical CMS HCRIS cohort (fiscal year 2010 baseline).',
      sourceTable: 'hospital_cost_report_measures',
      ...(measuresCoverage ? { coverage: measuresCoverage } : {}),
      columns: [
        { key: 'measure', label: 'Measure' },
        { key: 'period', label: 'Fiscal period', mono: true },
        { key: 'value', label: 'Reported value', align: 'right', mono: true },
        { key: 'unit', label: 'Unit' },
      ],
      rows: matchedMeasures.map((m, idx) => {
        const val = optNum(m.value);
        const isUsd = s(m.unit).toLowerCase().includes('usd') || s(m.unit) === '$';
        return {
          id: `hm-${idx}`,
          cells: {
            measure: s(m.measure).replace(/_/g, ' '),
            period: `${formatCleanDateToken(s(m.fiscal_begin))} to ${formatCleanDateToken(s(m.fiscal_end))}`,
            value:
              val === null
                ? 'Not reported'
                : isUsd
                  ? formatUsdCompact(val)
                  : val.toLocaleString('en-US'),
            unit: s(m.unit) || '—',
          },
        };
      }),
    },
  ];

  return {
    key: ccn,
    archetype: 'hospital-research',
    archetypeLabel: spec.label,
    engineGroup: spec.engineGroup,
    title: `CMS hospital provider ${ccn}`,
    subtitle: `Medicare Certification Number (CCN) ${ccn} · Cohort ${s(matchedReports[0].cohort_year) || '2010'}`,
    catalogSources: ['spicygov'],
    servingTable: 'hospital_cost_reports',
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: false,
    notableTwoHopPaths: [],
    precomputedTrails: [],
    conflictCount: 0,
    plainSummary: `CMS hospital cost report profile for Medicare Certification Number (CCN) ${ccn}, covering ${matchedReports.length} filed cost ${matchedReports.length === 1 ? 'report' : 'reports'} and ${matchedMeasures.length} reported financial and utilization measures.`,
    whyItMatters:
      'CMS Hospital Cost Reports disclose facility-level revenue, costs, beds, and charity care for Medicare-certified hospitals.',
    identifiersHeading: 'Hospital record',
    identifiers: [
      { label: 'CMS CCN', value: ccn, system: 'plain' },
      { label: 'HCRIS form', value: s(matchedReports[0].form) || '2552-10', system: 'plain' },
      { label: 'Cohort year', value: s(matchedReports[0].cohort_year) || '2010', system: 'plain' },
    ],
    stats: [
      {
        label: 'Cost reports',
        value: String(matchedReports.length),
        scopeNote: `Cohort ${s(matchedReports[0].cohort_year) || '2010'}`,
        plainNote: 'HCRIS filings indexed for this Medicare hospital ID.',
        stafferNote: 'hospital_cost_reports by ccn.',
      },
      {
        label: 'Financial measures',
        value: String(matchedMeasures.length),
        targetSectionId: 'hospital-measures',
        plainNote: 'Structured financial and capacity figures reported.',
        stafferNote: 'hospital_cost_report_measures by ccn.',
      },
    ],
    relationships: [],
    tables,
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

export async function buildHospitalResearchDossier(
  spec: ArchetypeSpec,
  key: string,
  rollupMode: RollupMode
): Promise<LiveArchetypeDossier | null> {
  const [reportsSlice, measuresSlice] = await Promise.all([
    readCachedDossierSlice(
      'hospital_cost_reports',
      ['report_id', 'ccn', 'form', 'cohort_year', 'report_status_raw', 'fiscal_begin', 'fiscal_end', 'period_days'],
      3000
    ),
    readCachedDossierSlice(
      'hospital_cost_report_measures',
      ['report_id', 'ccn', 'fiscal_begin', 'fiscal_end', 'measure', 'unit', 'value_raw', 'value'],
      10000
    ),
  ]);

  return transformHospitalResearchDossier(
    spec,
    key,
    rollupMode,
    reportsSlice.rows,
    measuresSlice.rows,
    measuresSlice.coverage
  );
}
