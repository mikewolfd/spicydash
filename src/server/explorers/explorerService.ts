import type { DashboardExploreResponse } from '../../types/entities.ts';
import { pageOfExplorer, type PublishedExplorer } from '../../utils/explorerPages.ts';
import { TtlCache } from '../../utils/ttlCache.ts';
import { agencyRecordsFilter } from '../agencyRecordRules.ts';
import { validateRowCellDestinations } from '../dossiers/linkValidator.ts';
import { getMultiCatalogData } from '../graph/graphStore.ts';
import { getLiveManifest, type CatalogManifestCache } from '../manifestService.ts';
import { buildCongressBillsDataset, loadPublishedBills } from './datasets/congressBillsExplorer.ts';
import {
  buildSearchBlob,
  failedExplorerReads,
  withSortableColumns,
  type DashboardExploreParams,
  type ExplorerDataset,
  type ExplorerDatasetLoader,
  type ExplorerRow,
} from './explorerCore.ts';
import { CANONICAL_EXPLORER_REGISTRY } from './canonicalExplorerRegistry.ts';

interface KnownTabs {
  ids: Set<string>;
  /** Tab that opens when none is requested; unknown until a request without a tab was served. */
  defaultTab?: string;
}

async function buildExplorerDataset(
  loader: ExplorerDatasetLoader,
  requestedTab: string | undefined,
  readManifest: () => Promise<CatalogManifestCache>
): Promise<ExplorerDataset> {
  // A manifest object of its own for this load, so that failed reads can be told apart per load.
  const manifest = { ...(await readManifest()) };
  const dataset = await loader({
    manifest,
    tableCount: (name) => manifest.tableRowCounts[name],
    requestedTab,
  });
  // Several loaders replace a failed read with an empty list. An empty list would be shown,
  // and cached, as "no records", so the whole load fails instead and the reader can retry.
  if (failedExplorerReads(manifest).length > 0) {
    throw new Error('These records could not be loaded right now. Please try again.');
  }
  return { ...dataset, columns: withSortableColumns(dataset.columns, dataset.rows) };
}

/**
 * Loads explorer datasets and keeps them for ten minutes. Entries are stored under the tab
 * that was really opened, so an unknown tab name shares the entry of the default tab.
 */
export function createExplorerDatasetStore(
  registry: Record<string, ExplorerDatasetLoader>,
  readManifest: () => Promise<CatalogManifestCache> = getLiveManifest
) {
  const cache = new TtlCache<ExplorerDataset>({ ttlMs: 10 * 60 * 1000, maxEntries: 24 });
  const tabsByDashboard = new Map<string, KnownTabs>();

  const resolveTab = (insightId: string, requestedTab: string | undefined): string | undefined => {
    const known = tabsByDashboard.get(insightId);
    if (!known) return requestedTab;
    return requestedTab && known.ids.has(requestedTab) ? requestedTab : known.defaultTab;
  };

  return {
    async load(insightId: string, requestedTab?: string): Promise<ExplorerDataset> {
      if (!Object.prototype.hasOwnProperty.call(registry, insightId)) {
        throw new Error('This dashboard has no searchable records.');
      }
      const tab = resolveTab(insightId, requestedTab);
      const key = `${insightId}::${tab ?? ''}`;
      const dataset = await cache.getOrLoad(key, () =>
        buildExplorerDataset(registry[insightId], tab, readManifest)
      );

      const openedDefault = !tab || tab !== dataset.activeTab;
      tabsByDashboard.set(insightId, {
        ids: new Set([dataset.activeTab, ...(dataset.tabs ?? []).map((t) => t.id)]),
        defaultTab: openedDefault ? dataset.activeTab : tabsByDashboard.get(insightId)?.defaultTab,
      });
      if (openedDefault) {
        cache.delete(key);
        cache.set(`${insightId}::${dataset.activeTab}`, dataset);
      }
      return dataset;
    },
    get size(): number {
      return cache.size;
    },
  };
}

const DATASET_STORE = createExplorerDatasetStore(CANONICAL_EXPLORER_REGISTRY);

/**
 * Agency pages link to "X and its offices", a rule rather than a value of the rows. Each row
 * gets the names of the agencies it belongs to, so the browser can filter by them.
 */
function agencyFilterValues(dataset: ExplorerDataset, filters: string[]): (row: ExplorerRow) => string[] {
  const rules = filters.flatMap((filter) => {
    const rule = dataset.filterRule?.(filter);
    return rule ? [{ filter, rule }] : [];
  });
  // Thousands of rows name the same few agencies.
  const known = new Map<string, string[]>();
  return (row) => {
    const agencyKey = JSON.stringify([row._agency?.name, row._agency?.code, row._agency?.rin.slice(0, 5)]);
    const values = known.get(agencyKey) ?? rules.filter(({ rule }) => rule(row)).map(({ filter }) => filter);
    known.set(agencyKey, values);
    return values;
  };
}

/** One tab of a dashboard's records table with every row, ready to publish. */
export async function loadPublishedExplorer(insightId: string, tab?: string): Promise<PublishedExplorer> {
  if (insightId === 'bill-version-changes' && tab === 'bills') {
    const { bills, totalBills } = await loadPublishedBills(await getLiveManifest());
    return { insightId, ...buildCongressBillsDataset(bills, totalBills), bills };
  }
  const data = await getMultiCatalogData();
  const dataset = await DATASET_STORE.load(insightId, tab);
  const valuesOf = agencyFilterValues(dataset, data.agencies.map(agencyRecordsFilter));
  const { decorateRow, filterRule: _rule, ...described } = dataset;
  return {
    insightId,
    ...described,
    rows: dataset.rows.map((source) => {
      const { _agency: _a, _searchBlob: blob, ...row } = decorateRow ? decorateRow(source) : source;
      // Every link that leaves this table is checked here (IA-14).
      const links = validateRowCellDestinations(data, row.cells, row.cellDestinations);
      const agencies = valuesOf(source);
      return {
        ...row,
        cellDestinations: links,
        ...(agencies.length > 0
          ? { _extraFilterVals: [...(row._extraFilterVals ?? []), ...agencies] }
          : {}),
        // The browser writes the ordinary search text itself.
        ...(blob && blob !== buildSearchBlob(row) ? { _searchBlob: blob } : {}),
      };
    }),
  };
}

/** Topic pages ask the same few tables thousands of times. */
const ASKED_TABLES = new TtlCache<PublishedExplorer>({ ttlMs: 60 * 60 * 1000, maxEntries: 4 });

export async function queryDashboardExplorer(
  params: DashboardExploreParams
): Promise<DashboardExploreResponse> {
  const { releaseId } = await getLiveManifest();
  const table = await ASKED_TABLES.getOrLoad([releaseId, params.insightId, params.tab].join('::'), () =>
    loadPublishedExplorer(params.insightId, params.tab)
  );
  return pageOfExplorer(table, params);
}
