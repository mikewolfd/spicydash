import {
  asString as s } from '../../../utils/civicPrimitives.ts';
import {
  normalizeCaseName,
  normalizeDisplayName,
  normalizeJudgeLookupName,
} from '../../../utils/displayNormalization.ts';
import {
  formatCourtName,
  formatNatureOfSuit,
} from '../../../utils/civicLabelFormatters.ts';
import type { CivicDestination } from '../../../types/navigation.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import { warnEmpty } from '../../logger.ts';
import {
  readExplorerSliceRows,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';
import {
  getExplorerEntityLookup,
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
      const rawCourt = s(r.court, 'Federal court');
      const court = formatCourtName(rawCourt);
      const judge = normalizeJudgeLookupName(normalizeDisplayName(s(r.assigned_to))) || '—';
      const cellDestinations: Record<string, CivicDestination> = {};
      if (lookup) {
        const courtDest = lookup.resolveCourt(court) ?? lookup.resolveCourt(rawCourt);
        if (courtDest) cellDestinations.court = courtDest;
        if (judge !== '—') {
          const judgeDest = lookup.resolveJudge(judge);
          if (judgeDest) cellDestinations.judge = judgeDest;
        }
      }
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
        ...(Object.keys(cellDestinations).length > 0 ? { cellDestinations } : {}),
        cellHrefs: {
          caseName: {
            url: did
              ? `https://www.courtlistener.com/docket/${encodeURIComponent(did)}/`
              : `https://www.courtlistener.com/?q=${encodeURIComponent(s(r.case_name))}`,
            label: 'Inspect docket on CourtListener',
            external: true,
          },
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
    ).catch(warnEmpty('dashboardExplorer', 'slice')),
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
