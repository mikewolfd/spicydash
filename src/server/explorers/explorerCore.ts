import { formatRecordDate } from '../../utils/recordDates.ts';
import type { ExplorerRow } from '../../utils/explorerRows.ts';
import type { EntityArchetypeId } from '../../types/navigation.ts';
import type { DataTableColumn } from '../../types/visualizations.ts';
import type {
  DashboardExplorerFilterOption,
  DashboardExplorerTab,
} from '../../types/entities.ts';
import { asString as s } from '../../utils/civicPrimitives.ts';
import {
  cleanRoleDetail,
  normalizeDisplayName,
} from '../../utils/displayNormalization.ts';
import { formatRelationshipLabel } from '../../utils/formatters.ts';
import {
  openReleaseTableParts,
  readBoundedParquetSlice,
  readFilteredReleaseTable,
} from '../core/parquetSlice.ts';
import { logDegradedRead } from '../logger.ts';
import { subsidiariesFilter } from '../tableFilterNames.ts';
import type { CatalogManifestCache } from '../manifestService.ts';
import type { getMultiCatalogData } from '../graph/graphStore.ts';

export type { DashboardExploreParams, ExplorerRow } from '../../utils/explorerRows.ts';
export {
  buildSearchBlob,
  compareSortKeys,
  filterSortPaginateExplorerRows,
  isSortableExplorerColumn,
  withSortableColumns,
} from '../../utils/explorerRows.ts';

export type ExplorerMultiCatalogData = Awaited<ReturnType<typeof getMultiCatalogData>>;

export interface ExplorerDataset {
  title: string;
  subtitle: string;
  searchPlaceholder: string;
  sourceTable: string;
  tabs?: DashboardExplorerTab[];
  activeTab: string;
  filterLabel?: string;
  filterOptions?: DashboardExplorerFilterOption[];
  sourceTotalRows?: number;
  scannedRows?: number;
  sliceOrder?: 'first' | 'last' | 'most_recent';
  scopeNote?: string;
  columns: DataTableColumn[];
  rows: ExplorerRow[];
  /** Adds links to the rows of one page, so that large datasets do not hold them for every row. */
  decorateRow?: (row: ExplorerRow) => ExplorerRow;
  /** Rule of a filter that is not a value of the rows, or null when the filter is not of that kind. */
  filterRule?: (filter: string) => ((row: ExplorerRow) => boolean) | null;
}

export interface ExplorerLoaderContext {
  manifest: CatalogManifestCache;
  tableCount: (name: string) => number | undefined;
  requestedTab?: string;
}

export type ExplorerDatasetLoader = (
  ctx: ExplorerLoaderContext
) => Promise<ExplorerDataset>;

/** Tables up to this size are searched in full. Larger ones wait for the search engine. */
const FULL_READ_MAX_ROWS = 200_000;
/** Compressed size of the requested columns only: a table can be large because of one text column. */
const FULL_READ_MAX_COLUMN_BYTES = 32 * 1024 * 1024;
/** Raw rows of larger full reads are not kept in the shared slice cache next to the built dataset. */
const SHARED_CACHE_MAX_ROWS = 50_000;

const FAILED_READS = new WeakMap<ExplorerManifest, string[]>();

export type ExplorerManifest = Parameters<typeof readBoundedParquetSlice>[0];

/** Tables that could not be read for this manifest object, even when a loader handled the error. */
export function failedExplorerReads(manifest: ExplorerManifest): string[] {
  return FAILED_READS.get(manifest) ?? [];
}

async function requestedColumnBytes(
  manifest: ExplorerManifest,
  tableName: string,
  columns: string[]
): Promise<number> {
  const wanted = new Set(columns);
  let bytes = 0;
  for (const part of await openReleaseTableParts(manifest, tableName)) {
    for (const group of part.meta.row_groups) {
      for (const { meta_data: column } of group.columns) {
        if (column && wanted.has(column.path_in_schema[0])) {
          bytes += Number(column.total_compressed_size);
        }
      }
    }
  }
  return bytes;
}

async function canReadAllRows(
  manifest: ExplorerManifest,
  tableName: string,
  columns: string[],
  maxFullRows: number
): Promise<boolean> {
  const rowCount = manifest.byTableName[tableName]?.rowCount ?? 0;
  if (rowCount <= 0 || rowCount > maxFullRows) return false;
  return (await requestedColumnBytes(manifest, tableName, columns)) <= FULL_READ_MAX_COLUMN_BYTES;
}

/**
 * Reads the rows an explorer searches: the whole table when it is small enough, otherwise
 * `maxRows` rows from one end. With `requireComplete` a table that no longer fits is an
 * error instead of a silent sample. `maxFullRows` raises the row limit for one table that has
 * many short rows. Errors reject; do not turn them into an empty list.
 */
export async function readExplorerSliceRows(
  manifest: ExplorerManifest,
  tableName: string,
  columns: string[],
  maxRows = 1500,
  hardCap = 1500,
  options?: { fromHead?: boolean; requireComplete?: boolean; maxFullRows?: number }
): Promise<Record<string, unknown>[]> {
  try {
    const readAll = await canReadAllRows(
      manifest,
      tableName,
      columns,
      options?.maxFullRows ?? FULL_READ_MAX_ROWS
    );
    if (!readAll && options?.requireComplete) {
      throw new Error(`${tableName} is too large to read in full`);
    }
    const rowCount = manifest.byTableName[tableName]?.rowCount ?? 0;
    if (readAll && rowCount > SHARED_CACHE_MAX_ROWS) {
      return await readFilteredReleaseTable(manifest, tableName, columns, undefined);
    }
    const res = await readBoundedParquetSlice(
      manifest,
      tableName,
      columns,
      readAll ? rowCount : maxRows,
      readAll ? rowCount : hardCap,
      { fromHead: options?.fromHead ?? false }
    );
    if (readAll && res.coverage.state === 'partial_sample') {
      throw new Error(`${tableName} was cut although all of it was asked for`);
    }
    return res.rows;
  } catch (err) {
    FAILED_READS.set(manifest, [...failedExplorerReads(manifest), tableName]);
    logDegradedRead('dashboardExplorer', tableName, err);
    throw err;
  }
}

/**
 * Sort values for the numbers and dates that a record reports. Missing ones are left
 * out, so that they sort last in both directions.
 */
export function reportedSortValues(
  values: Record<string, number | string | null | undefined>
): Record<string, number | string> {
  const out: Record<string, number | string> = {};
  for (const [key, value] of Object.entries(values)) {
    if (value !== null && value !== undefined && value !== '') out[key] = value;
  }
  return out;
}

export function parseExplorerDateKey(v: unknown): string {
  const txt = s(v);
  const iso = txt.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const mdy = txt.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (mdy) return `${mdy[3]}-${mdy[1].padStart(2, '0')}-${mdy[2].padStart(2, '0')}`;
  return '';
}

export function topFilterOptions(
  values: string[],
  limit = 18
): DashboardExplorerFilterOption[] {
  const counts = new Map<string, number>();
  for (const raw of values) {
    const val = raw.trim();
    if (!val || val === '—') continue;
    counts.set(val, (counts.get(val) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([value, count]) => ({ value, label: `${value} (${count})`, count }));
}

export function buildCorporateRelationshipExplorerDataset(
  edges: ExplorerMultiCatalogData['edges']
): ExplorerDataset {
  const targetRelTypes = new Set(['ultimate_parent', 'connected_organization', 'subsidiary_of']);
  const matched = edges.filter((e) => targetRelTypes.has(e.relationshipType));
  const rows: ExplorerRow[] = matched.map((e, i) => {
    const relLabel = formatRelationshipLabel(e.relationshipType);
    const subj = normalizeDisplayName(e.subjectLabel);
    const obj = normalizeDisplayName(e.objectLabel);
    return {
      id: `corp-edge-${i}`,
      _filterVal: relLabel,
      ...(e.relationshipType === 'ultimate_parent' ? { _extraFilterVals: [subsidiariesFilter(e.objectLabel)] } : {}),
      cells: {
        subject: subj,
        relation: relLabel,
        object: obj,
        detail: cleanRoleDetail(e.roleDetail, subj) || '—',
        dates: (e.validFrom ? formatRecordDate(e.validFrom, e.datePrecision) : '') || (e.isCurrent ? 'Current' : '—'),
      },
      cellDestinations: {
        subject: {
          kind: 'archetype' as const,
          archetype: (e.subjectKind === 'person'
            ? 'corporate-insider'
            : e.relationshipType === 'connected_organization'
              ? 'pac-committee'
              : 'corporate-family') as EntityArchetypeId,
          key: e.subjectId,
        },
        object: {
          kind: 'archetype' as const,
          archetype: 'corporate-family' as EntityArchetypeId,
          key: e.objectId,
        },
      },
      sortValues: reportedSortValues({ dates: e.validFrom }),
    };
  });
  return {
    title: 'Explore corporate parent and connected PAC links',
    subtitle: 'Searchable parent-company hierarchies and corporate-sponsored political action committees.',
    searchPlaceholder: 'Search company, executive, investor, or PAC name…',
    sourceTable: 'spicyentities.projected_relationships',
    activeTab: 'default',
    filterLabel: 'Relationship type',
    filterOptions: topFilterOptions(rows.map((r) => r._filterVal || '')),
    sourceTotalRows: matched.length,
    scannedRows: rows.length,
    columns: [
      { key: 'subject', label: 'Person or organization' },
      { key: 'relation', label: 'Relationship' },
      { key: 'object', label: 'Company or parent' },
      { key: 'detail', label: 'Role detail' },
      { key: 'dates', label: 'Filed or status', mono: true },
    ],
    rows,
  };
}
