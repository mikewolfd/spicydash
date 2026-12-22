import {
  formatGaoOpenLabel,
  GAO_AGENCY_UNSPECIFIED,
} from '../../../utils/civicLabelFormatters.ts';
import { asString as s } from '../../../utils/civicPrimitives.ts';
import {
  readExplorerSliceRows,
  topFilterOptions,
  type ExplorerDataset,
  type ExplorerLoaderContext,
  type ExplorerRow,
} from '../explorerCore.ts';

export function transformGaoRecommendationExplorerRows(
  raw: Record<string, unknown>[]
): ExplorerRow[] {
  return raw
    .filter((r) => s(r.publication_title))
    .sort((a, b) => s(b.publication_date).localeCompare(s(a.publication_date)))
    .map((r, i) => {
      const pub = s(r.publication_number);
      const agency = s(r.agency, GAO_AGENCY_UNSPECIFIED);
      const status = s(r.status, 'Open');
      return {
        id: `gao-r-${s(r.recommendation_id) || i}`,
        _filterVal: status,
        _alsoMatches: r.listed_open === true ? [formatGaoOpenLabel(agency)] : undefined,
        cells: {
          report: pub || 'GAO report',
          title: s(r.publication_title),
          agency,
          status: s(r.priority).toLowerCase().includes('priority') ? `${status} (priority)` : status,
          date: s(r.publication_date).slice(0, 10) || '—',
        },
        cellSubtext: s(r.recommendation)
          ? { title: s(r.recommendation).slice(0, 140) }
          : undefined,
        cellDestinations: s(r.agency)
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
        sortValues: { date: s(r.publication_date) },
      };
    });
}

export async function loadGaoOversightExplorer(
  ctx: ExplorerLoaderContext
): Promise<ExplorerDataset> {
  const raw = await readExplorerSliceRows(
    ctx.manifest,
    'gao_recommendations',
    ['recommendation_id', 'publication_number', 'publication_title', 'publication_date', 'agency', 'status', 'listed_open', 'priority', 'recommendation'],
    3000,
    5000
  );
  const rows = transformGaoRecommendationExplorerRows(raw);
  return {
    title: 'Explore GAO watchdog audits and open recommendations',
    subtitle: 'Searchable Government Accountability Office recommendations by agency, status, and priority.',
    searchPlaceholder: 'Search GAO report number, agency, or oversight topic…',
    sourceTable: 'gao_recommendations',
    activeTab: 'default',
    filterLabel: 'Recommendation status',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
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
  };
}
