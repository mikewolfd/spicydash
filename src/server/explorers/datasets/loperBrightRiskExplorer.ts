import {
  asString as s } from '../../../utils/civicPrimitives.ts';
import { normalizeCaseName } from '../../../utils/displayNormalization.ts';
import { formatNatureOfSuit } from '../../../utils/civicLabelFormatters.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import {
  readExplorerSliceRows,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';
import {
  describeDocketCourtAndJudge,
  getExplorerEntityLookup,
  linkCourtListenerDocket,
  type ExplorerEntityLookup,
} from '../explorerEntityLinking.ts';

export function transformApaCourtDocketRows(
  raw: Record<string, unknown>[],
  lookup?: Pick<ExplorerEntityLookup, 'resolveCourt' | 'resolveJudge'>
): ExplorerRow[] {
  return raw
    .filter((r) => s(r.case_name))
    .sort((a, b) => s(b.date_filed).localeCompare(s(a.date_filed)))
    .map((r, i) => {
      const did = s(r.cl_docket_id);
      const { court, judge, cellDestinations } = describeDocketCourtAndJudge(
        s(r.court, 'Federal court'),
        s(r.assigned_to),
        lookup
      );
      return {
        id: `apa-dock-${did || i}`,
        _filterVal: court,
        cells: {
          caseName: normalizeCaseName(s(r.case_name)),
          court,
          docket: s(r.docket_number) || '—',
          suit: formatNatureOfSuit(s(r.nature_of_suit || r.cause, 'Administrative review')),
          judge,
          filed: s(r.date_filed).slice(0, 10) || '—',
        },
        cellDestinations,
        cellHrefs: {
          caseName: linkCourtListenerDocket(did, s(r.case_name), 'Inspect docket on CourtListener'),
        },
        sortValues: { filed: s(r.date_filed) },
      };
    });
}

export async function loadLoperBrightRiskExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const [raw, multi] = await Promise.all([
    readExplorerSliceRows(
      ctx.manifest,
      'court_dockets',
      ['cl_docket_id', 'case_name', 'court', 'docket_number', 'date_filed', 'nature_of_suit', 'cause', 'assigned_to'],
      2500,
      4000
    ),
    getMultiCatalogData(),
  ]);
  const rows = transformApaCourtDocketRows(raw, getExplorerEntityLookup(multi));
  return {
    title: 'Explore administrative law court challenges (APA)',
    subtitle: 'Federal court dockets challenging agency actions under the Administrative Procedure Act, linked directly to CourtListener.',
    searchPlaceholder: 'Search case name, agency defendant (e.g. EPA, HHS, SEC), court, or docket…',
    sourceTable: 'court_dockets',
    activeTab: 'default',
    filterLabel: 'Federal court',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || ''), 20),
    sourceTotalRows: ctx.tableCount('court_dockets'),
    scannedRows: raw.length,
    columns: [
      { key: 'caseName', label: 'Case name' },
      { key: 'court', label: 'Court' },
      { key: 'docket', label: 'Docket number', mono: true },
      { key: 'suit', label: 'Nature of suit' },
      { key: 'judge', label: 'Assigned judge' },
      { key: 'filed', label: 'Filed', mono: true },
    ],
    rows,
  };
}
