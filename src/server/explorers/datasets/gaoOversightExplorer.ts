import { asString as s, truncateText } from '../../../utils/civicPrimitives.ts';
import { reportedYes } from '../../dashboardSources.ts';
import { agencyOfRecordsFilter, agencyRecordMatcher } from '../../agencyRecordRules.ts';
import { getMultiCatalogData } from '../../graph/graphStore.ts';
import { openGaoFilter } from '../../tableFilterNames.ts';
import {
  readExplorerSliceRows,
  reportedSortValues,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';
import { NOT_REPORTED } from '../../reportedText.ts';

const PRIORITY_FILTER = 'Priority, open or not';
const NOT_LISTED_OPEN = 'No longer on GAO’s open list';

/** "Open--Partially Addressed" becomes "Open, partially addressed". */
function formatGaoStatus(raw: string): string {
  const [first, ...rest] = raw.split(/\s*--\s*/);
  return [first, ...rest.map((part) => part.toLowerCase())].filter(Boolean).join(', ') || NOT_REPORTED;
}

export function transformGaoRecommendationExplorerRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  return raw
    .filter((r) => s(r.publication_title))
    .sort((a, b) => s(b.publication_date).localeCompare(s(a.publication_date)))
    .map((r, i) => {
      const pub = s(r.publication_number);
      const agency = s(r.agency);
      // GAO took these off its open list without publishing a new status.
      const leftOpenList = r.listed_open === false && /^open/i.test(s(r.status));
      const status = leftOpenList ? NOT_LISTED_OPEN : formatGaoStatus(s(r.status));
      const isPriority = reportedYes(r.priority);
      const extraFilters = [
        ...(isPriority ? [PRIORITY_FILTER] : []),
        ...(agency && r.listed_open === true ? [openGaoFilter(agency)] : []),
      ];
      return {
        id: `gao-r-${s(r.recommendation_id) || i}`,
        _filterVal: status,
        _agency: { name: agency, code: '', rin: '' },
        ...(extraFilters.length > 0 ? { _extraFilterVals: extraFilters } : {}),
        cells: {
          report: pub || NOT_REPORTED,
          title: s(r.publication_title),
          agency: agency || NOT_REPORTED,
          status: isPriority ? `${status} (priority)` : status,
          date: s(r.publication_date).slice(0, 10) || NOT_REPORTED,
        },
        cellSubtext: s(r.recommendation)
          ? { title: truncateText(s(r.recommendation), 160) }
          : undefined,
        cellDestinations: agency
          ? { agency: { kind: 'archetype', archetype: 'federal-agency', key: agency } }
          : undefined,
        cellHrefs: pub
          ? {
              report: {
                url: `https://www.gao.gov/products/${encodeURIComponent(pub.toLowerCase())}`,
                label: `Read ${pub} on GAO.gov`,
                external: true,
              },
            }
          : undefined,
        sortValues: reportedSortValues({ date: s(r.publication_date) }),
      };
    });
}

export async function loadGaoOversightExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const { agencies } = await getMultiCatalogData();
  const raw = await readExplorerSliceRows(
    ctx.manifest,
    'gao_recommendations',
    ['recommendation_id', 'publication_number', 'publication_title', 'publication_date', 'agency', 'status', 'priority', 'listed_open', 'recommendation'],
    3000,
    5000
  );
  const rows = transformGaoRecommendationExplorerRows(raw);
  const priorityCount = rows.filter((r) => r._extraFilterVals?.includes(PRIORITY_FILTER)).length;
  const openByAgency = topFilterOptions(
    rows.flatMap((r) => (r._extraFilterVals ?? []).filter((v) => v !== PRIORITY_FILTER))
  );
  return {
    title: 'GAO reports and open recommendations',
    subtitle: 'What the Government Accountability Office asked agencies and Congress to fix, including items no longer on its open list. Filter by status, or show only the recommendations GAO marked as priority.',
    searchPlaceholder: 'Search GAO report number, agency, or oversight topic…',
    sourceTable: 'gao_recommendations',
    activeTab: 'default',
    filterLabel: 'Status, or open by agency',
    filterOptions: [
      ...topFilterOptions(rows.map((r) => r._filterVal || '')),
      ...(priorityCount > 0
        ? [{ value: PRIORITY_FILTER, label: `${PRIORITY_FILTER} (${priorityCount})`, count: priorityCount }]
        : []),
      ...openByAgency,
    ],
    sourceTotalRows: ctx.tableCount('gao_recommendations'),
    scannedRows: raw.length,
    columns: [
      { key: 'report', label: 'Report number', mono: true, officialIdType: 'gao' },
      { key: 'title', label: 'Audit title and recommendation' },
      { key: 'agency', label: 'Agency' },
      { key: 'status', label: 'Status' },
      { key: 'date', label: 'Published', mono: true },
    ],
    rows,
    filterRule: (filter) => {
      const agency = agencyOfRecordsFilter(agencies, filter);
      if (!agency) return null;
      const { ownsRecommendation } = agencyRecordMatcher(agencies, agency);
      return (row) => Boolean(row._agency?.name && ownsRecommendation(row._agency.name));
    },
  };
}
