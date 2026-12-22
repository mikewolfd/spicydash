import type { DdkTableRef } from '../types/navigation';
import type {
  DataTableSection,
  DataTableRow,
} from '../types/visualizations';
import type {
  CatalogConceptRef,
  CatalogRelationship,
  LiveCatalogGraph,
  LiveDdkIndex,
  LiveDdkTableInfo,
} from '../types/catalog';
import type { InsightDashboard } from '../types/entities';
import {
  DDK_CATALOG_WEB_URL,
  DDK_DATA_ORIGIN,
  DDK_POINTER_URL,
} from '../config/catalogUrls.ts';
import { fetchApiJson, type FetchApiJsonOptions } from './api.ts';
import { escapeCsvCell } from './civicPrimitives.ts';
import { TtlCache } from './ttlCache.ts';

export { DDK_CATALOG_WEB_URL, DDK_POINTER_URL };

interface RawPointer {
  release_id: string;
  release_manifest?: { remote_key?: string };
}

interface RawManifest {
  release_id: string;
  catalog_artifacts?: { name: string; remote_key: string }[];
  logical_tables: {
    table_name: string;
    members?: { url: string; rows?: number; size?: number }[];
    iceberg_snapshot?: {
      metadata_location?: string;
      snapshot_id?: number | string;
    };
  }[];
}

interface RawCatalogDdk {
  relationships?: {
    id: string;
    resolution?: string;
    meaning?: string;
    source?: { dataset?: string; paths?: { field: string }[][] };
    target?: { dataset?: string; paths?: { field: string }[][] };
  }[];
  concepts?: {
    concept: string;
    conceptKind?: string;
    description?: string;
    fields?: { dataset?: string }[];
  }[];
}

/** Table info that also lists every data file, for tables split across several. */
interface SplitTableInfo extends LiveDdkTableInfo {
  parquetUrls?: string[];
}

function normalizeDatasetToTable(datasetId: string): string {
  return datasetId.replace(/-/g, '_');
}

export function parseLiveDdkIndex(
  pointer: RawPointer,
  manifest: RawManifest
): LiveDdkIndex {
  const byTableName: Record<string, LiveDdkTableInfo> = {};
  let totalRows = 0;
  let totalFiles = 0;

  for (const lt of manifest.logical_tables || []) {
    const members = lt.members || [];
    const rowCount = members.reduce((sum, m) => sum + (m.rows || 0), 0);
    const sizeBytes = members.reduce((sum, m) => sum + (m.size || 0), 0);
    const fileCount = members.length;
    totalRows += rowCount;
    totalFiles += fileCount;

    const info: SplitTableInfo = {
      tableName: lt.table_name,
      rowCount,
      sizeBytes,
      fileCount,
      parquetUrl: members[0]?.url ?? '',
      icebergMetadataUrl: lt.iceberg_snapshot?.metadata_location,
      snapshotId:
        lt.iceberg_snapshot?.snapshot_id != null
          ? String(lt.iceberg_snapshot.snapshot_id)
          : undefined,
    };
    if (fileCount > 1) info.parquetUrls = members.map((m) => m.url);
    byTableName[lt.table_name] = info;
  }

  const catalogArtifact = (manifest.catalog_artifacts || []).find(
    (a) => a.name === 'catalog.ddk.json'
  );

  const releaseId = pointer.release_id || manifest.release_id || '';
  return {
    releaseId,
    releaseShortId: releaseId.slice(0, 12),
    tableCount: Object.keys(byTableName).length,
    totalRows,
    totalFiles,
    catalogDdkUrl: catalogArtifact
      ? `${DDK_DATA_ORIGIN}${catalogArtifact.remote_key}`
      : undefined,
    byTableName,
  };
}

export function parseLiveCatalogGraph(raw: RawCatalogDdk): LiveCatalogGraph {
  const relationships: CatalogRelationship[] = [];

  for (const rel of raw.relationships || []) {
    const sourceDs = rel.source?.dataset;
    const targetDs = rel.target?.dataset;
    if (!sourceDs || !targetDs) continue;
    const sourceFields = (rel.source?.paths || [])
      .map((p) => p.map((seg) => seg.field).join('.'))
      .filter(Boolean);
    const targetFields = (rel.target?.paths || [])
      .map((p) => p.map((seg) => seg.field).join('.'))
      .filter(Boolean);
    if (sourceFields.length === 0 || targetFields.length === 0) continue;

    relationships.push({
      id: rel.id,
      sourceTable: normalizeDatasetToTable(sourceDs),
      sourceFields,
      targetTable: normalizeDatasetToTable(targetDs),
      targetFields,
      resolution: rel.resolution || 'unresolved_allowed',
      meaning: rel.meaning || '',
    });
  }

  const concepts: CatalogConceptRef[] = [];
  for (const c of raw.concepts || []) {
    const parts = c.concept.split(':');
    const shortName = parts[parts.length - 1] || c.concept;
    const tables = Array.from(
      new Set(
        (c.fields || [])
          .map((f) => (f.dataset ? normalizeDatasetToTable(f.dataset) : ''))
          .filter(Boolean)
      )
    );
    concepts.push({
      concept: c.concept,
      shortName,
      kind: c.conceptKind === 'attribute' ? 'attribute' : 'identifier',
      description: c.description || '',
      tables,
    });
  }

  return {
    relationshipCount: relationships.length,
    conceptCount: concepts.length,
    relationships,
    concepts,
  };
}

/**
 * Relationships copied from catalog.ddk.json so join queries work immediately, before
 * the 4.5MB catalog file finishes streaming. Every entry must exist in the current
 * release (last compared on 2026-12-22); drop any the catalog no longer publishes.
 */
export const FALLBACK_CATALOG_RELATIONSHIPS: CatalogRelationship[] = [
  {
    id: 'rel:roll_call_votes:bill_id:congress_bills:bill_id',
    sourceTable: 'roll_call_votes',
    sourceFields: ['bill_id'],
    targetTable: 'congress_bills',
    targetFields: ['bill_id'],
    resolution: 'required',
    meaning: 'Links recorded House and Senate roll-call votes to bills.',
  },
  {
    id: 'rel:cbo_cost_estimates:bill_id:congress_bills:bill_id',
    sourceTable: 'cbo_cost_estimates',
    sourceFields: ['bill_id'],
    targetTable: 'congress_bills',
    targetFields: ['bill_id'],
    resolution: 'required',
    meaning: 'Links CBO cost estimates to scored bills.',
  },
  {
    id: 'rel:member_votes:bioguide_id:members:bioguide_id',
    sourceTable: 'member_votes',
    sourceFields: ['bioguide_id'],
    targetTable: 'members',
    targetFields: ['bioguide_id'],
    resolution: 'unresolved_allowed',
    meaning: 'Links individual floor votes to lawmakers.',
  },
  {
    id: 'rel:oira_meetings:rin:unified_agenda:rin',
    sourceTable: 'oira_meetings',
    sourceFields: ['rin'],
    targetTable: 'unified_agenda',
    targetFields: ['rin'],
    resolution: 'unresolved_allowed',
    meaning: 'Links White House OIRA outside meetings to rulemaking RINs.',
  },
  {
    id: 'rel:comments:docket_id:dockets:docket_id',
    sourceTable: 'comments',
    sourceFields: ['docket_id'],
    targetTable: 'dockets',
    targetFields: ['docket_id'],
    resolution: 'unresolved_allowed',
    meaning: 'Links Regulations.gov public comments to their agency docket.',
  },
  {
    id: 'rel:usaspending_transactions:recipient_uei:sam_entities:uei',
    sourceTable: 'usaspending_transactions',
    sourceFields: ['recipient_uei'],
    targetTable: 'sam_entities',
    targetFields: ['uei'],
    resolution: 'unresolved_allowed',
    meaning: 'Links federal contract transactions to SAM.gov entity profiles.',
  },
  {
    id: 'rel:usaspending_awards:awarding_agency_code:cbo_spending_detail:tin',
    sourceTable: 'usaspending_awards',
    sourceFields: ['awarding_agency_code'],
    targetTable: 'cbo_spending_detail',
    targetFields: ['tin'],
    resolution: 'required',
    meaning: 'Links agency contract awards to CBO spending accounts.',
  },
  {
    id: 'rel:irs527_eains:election_authority_id_number:fec_committees:committee_id',
    sourceTable: 'irs527_eains',
    sourceFields: ['election_authority_id_number'],
    targetTable: 'fec_committees',
    targetFields: ['committee_id'],
    resolution: 'unresolved_allowed',
    meaning: 'Links IRS 527 political groups to FEC committee IDs.',
  },
  {
    id: 'rel:cms_open_payments_summaries:native_id:hospital_cost_reports:ccn',
    sourceTable: 'cms_open_payments_summaries',
    sourceFields: ['native_id'],
    targetTable: 'hospital_cost_reports',
    targetFields: ['ccn'],
    resolution: 'unresolved_allowed',
    meaning: 'Links teaching hospital Open Payments to CMS hospital cost reports.',
  },
  {
    id: 'rel:sam_exclusion_observations:npi:cms_medicare_provider:npi',
    sourceTable: 'sam_exclusion_observations',
    sourceFields: ['npi'],
    targetTable: 'cms_medicare_provider',
    targetFields: ['npi'],
    resolution: 'unresolved_allowed',
    meaning: 'Links SAM.gov excluded providers to Medicare provider NPIs.',
  },
  {
    id: 'rel:person_identity_decisions:external_native_id:lobbying_activity_lobbyists:lobbyist_id',
    sourceTable: 'person_identity_decisions',
    sourceFields: ['external_native_id'],
    targetTable: 'lobbying_activity_lobbyists',
    targetFields: ['lobbyist_id'],
    resolution: 'required',
    meaning: 'Links public officials and hearing witnesses to Senate LDA lobbyists.',
  },
  {
    id: 'rel:court_people:fjc_id:fjc_judges:jid_raw',
    sourceTable: 'court_people',
    sourceFields: ['fjc_id'],
    targetTable: 'fjc_judges',
    targetFields: ['jid_raw'],
    resolution: 'unresolved_allowed',
    meaning: 'Links CourtListener judges to Federal Judicial Center biographical records.',
  },
  {
    id: 'rel:gsa_iolp_leases:congressional_district:census_acs_congressional_district_observations:district_geoid',
    sourceTable: 'gsa_iolp_leases',
    sourceFields: ['congressional_district'],
    targetTable: 'census_acs_congressional_district_observations',
    targetFields: ['district_geoid'],
    resolution: 'unresolved_allowed',
    meaning: 'Links federal GSA property leases to congressional district Census data.',
  },
];

const DDK_CLIENT_CACHE_TTL_MS = 15 * 60 * 1000;
const DDK_CLIENT_TIMEOUT_MS = 20_000;

const liveIndexCache = new TtlCache<LiveDdkIndex>({
  ttlMs: DDK_CLIENT_CACHE_TTL_MS,
  maxEntries: 2,
});

const liveCatalogCache = new TtlCache<LiveCatalogGraph>({
  ttlMs: DDK_CLIENT_CACHE_TTL_MS,
  maxEntries: 2,
});

export async function fetchLiveDdkIndex(
  options?: Pick<FetchApiJsonOptions, 'timeoutMs' | 'fetchImpl'> & {
    forceRefresh?: boolean;
  }
): Promise<LiveDdkIndex> {
  const fetchOpts: FetchApiJsonOptions = {
    timeoutMs: options?.timeoutMs ?? DDK_CLIENT_TIMEOUT_MS,
    cache: 'default',
    fetchImpl: options?.fetchImpl,
  };
  const useSameOriginProxy =
    typeof window !== 'undefined' && !options?.fetchImpl;
  const cacheKey = useSameOriginProxy ? '/api/catalog/ddk-index' : DDK_POINTER_URL;
  return liveIndexCache.getOrLoad(
    cacheKey,
    async () => {
      if (useSameOriginProxy) {
        return fetchApiJson<LiveDdkIndex>(
          '/api/catalog/ddk-index',
          undefined,
          fetchOpts
        );
      }
      const pointer = await fetchApiJson<RawPointer>(
        DDK_POINTER_URL,
        undefined,
        fetchOpts
      );
      const manifestKey = pointer.release_manifest?.remote_key;
      if (!manifestKey) throw new Error('Missing release_manifest.remote_key');

      const manifest = await fetchApiJson<RawManifest>(
        `${DDK_DATA_ORIGIN}${manifestKey.replace(/^\/+/, '')}`,
        undefined,
        fetchOpts
      );
      return parseLiveDdkIndex(pointer, manifest);
    },
    options?.forceRefresh ?? false
  );
}

export async function fetchLiveCatalogGraph(
  catalogDdkUrl?: string,
  options?: Pick<FetchApiJsonOptions, 'timeoutMs' | 'fetchImpl'> & {
    forceRefresh?: boolean;
  }
): Promise<LiveCatalogGraph> {
  const fetchOpts: FetchApiJsonOptions = {
    timeoutMs: options?.timeoutMs ?? DDK_CLIENT_TIMEOUT_MS,
    cache: 'default',
    fetchImpl: options?.fetchImpl,
  };
  const cacheKey = catalogDdkUrl || '__default_catalog_graph__';
  return liveCatalogCache.getOrLoad(
    cacheKey,
    async () => {
      let url = catalogDdkUrl;
      if (!url) {
        const idx = await fetchLiveDdkIndex(options);
        url = idx.catalogDdkUrl;
      }
      if (!url) throw new Error('Missing catalog.ddk.json artifact URL');
      const raw = await fetchApiJson<RawCatalogDdk>(url, undefined, fetchOpts);
      return parseLiveCatalogGraph(raw);
    },
    options?.forceRefresh ?? false
  );
}

export function findRelationshipsForTable(
  tableName: string,
  catalogGraph: LiveCatalogGraph | null,
  preferredPeerTables: string[] = []
): CatalogRelationship[] {
  const source = catalogGraph?.relationships ?? FALLBACK_CATALOG_RELATIONSHIPS;
  const preferredSet = new Set(preferredPeerTables);

  const matches = source.filter(
    (r) =>
      (r.sourceTable === tableName || r.targetTable === tableName) &&
      r.sourceTable !== r.targetTable
  );

  return matches.sort((a, b) => {
    const aPeer = a.sourceTable === tableName ? a.targetTable : a.sourceTable;
    const bPeer = b.sourceTable === tableName ? b.targetTable : b.sourceTable;
    const aPref = preferredSet.has(aPeer) ? 1 : 0;
    const bPref = preferredSet.has(bPeer) ? 1 : 0;
    if (bPref !== aPref) return bPref - aPref;
    const aReq = a.resolution === 'required' ? 1 : 0;
    const bReq = b.resolution === 'required' ? 1 : 0;
    return bReq - aReq;
  });
}

export function findConceptsForTable(
  tableName: string,
  catalogGraph: LiveCatalogGraph | null
): CatalogConceptRef[] {
  if (!catalogGraph) return [];
  return catalogGraph.concepts
    .filter((c) => c.tables.includes(tableName))
    .slice(0, 8);
}

export interface DdkEtlSnippets {
  tableName: string;
  duckdb: string;
  python: string;
  cli: string;
  isLiveUrl: boolean;
  parquetUrl?: string;
  icebergMetadataUrl?: string;
}

/** Every known file of a table, or only its first when the full list is not available. */
function listParquetUrls(live: SplitTableInfo | undefined, fallbackUrl?: string): string[] {
  if (live?.parquetUrls?.length) return live.parquetUrls;
  const url = live?.parquetUrl || fallbackUrl;
  return url ? [url] : [];
}

function readParquetExpression(urls: string[]): string {
  if (urls.length === 1) return `read_parquet(\n  '${urls[0]}'\n)`;
  return `read_parquet([\n  ${urls.map((url) => `'${url}'`).join(',\n  ')}\n])`;
}

function getScanExpression(
  tableName: string,
  liveIndex: LiveDdkIndex | null
): { expr: string; usesIceberg: boolean } {
  const live = liveIndex?.byTableName[tableName];
  if (live && live.fileCount !== 1 && live.icebergMetadataUrl) {
    return { expr: `iceberg_scan('${live.icebergMetadataUrl}')`, usesIceberg: true };
  }
  const urls = listParquetUrls(live);
  return {
    expr: readParquetExpression(urls.length > 0 ? urls : [`<${tableName}_parquet_url>`]),
    usesIceberg: false,
  };
}

export function duckDbTableFilter(table: DdkTableRef): string {
  if (table.whereSql) return 'WHERE ' + table.whereSql;
  return table.filterHint ? '-- ' + table.filterHint.replace(/[\r\n]+/g, ' ') : '';
}

/** Makes SQL safe inside a Python triple-quoted string. */
function escapeForPythonString(sql: string): string {
  return sql.replaceAll('\\', '\\\\').replaceAll('"""', '\\"\\"\\"');
}

/**
 * Python for the first rows of a table, with the same record filter as the SQL version.
 * Filters are written in DuckDB SQL, so a filtered query runs through DuckDB too.
 */
export function buildPythonTableQuery(
  table: DdkTableRef,
  source: { parquetUrls: string[]; icebergUrl?: string }
): string {
  const { parquetUrls, icebergUrl } = source;
  if (!icebergUrl && !table.whereSql) {
    const hint = table.filterHint ? `# ${table.filterHint.replace(/[\r\n]+/g, ' ')}\n` : '';
    const target =
      parquetUrls.length === 1
        ? `"${parquetUrls[0]}"`
        : `[\n${parquetUrls.map((url) => `    "${url}",`).join('\n')}\n]`;
    return `import polars as pl

# Stream public Parquet straight from the Data Catalog into Polars
${hint}df = pl.scan_parquet(${target}).limit(500).collect()
print(df.head())`;
  }
  const scan = icebergUrl ? `iceberg_scan('${icebergUrl}')` : readParquetExpression(parquetUrls);
  const query = ['SELECT *', `FROM ${scan}`, duckDbTableFilter(table), 'LIMIT 500']
    .filter(Boolean)
    .join('\n');
  return `import duckdb

con = duckdb.connect()
con.execute("INSTALL httpfs; LOAD httpfs;${icebergUrl ? ' INSTALL iceberg; LOAD iceberg;' : ''}")

df = con.execute("""
${escapeForPythonString(query)}
""").pl()
print(df.head())`;
}

/** Shell commands that download the whole table, never one part that looks complete. */
function buildDownloadCommand(
  tableName: string,
  parquetUrls: string[],
  fileCount: number,
  icebergUrl?: string
): string {
  const browse = `# Browse the SpicyGov Data Catalog at ${DDK_CATALOG_WEB_URL}`;
  if (parquetUrls.length === 0) {
    return `# This table is published through Iceberg. Use the SQL or Python query to read it:
# ${icebergUrl}

${browse}`;
  }
  if (parquetUrls.length > 1) {
    return `# This table is split into ${parquetUrls.length} Parquet files. Download all of them:
# one file alone holds only part of the rows.
part=1
for url in \\
${parquetUrls.map((url) => `  "${url}"`).join(' \\\n')}
do
  curl -L -o "${tableName}.part-$part-of-${parquetUrls.length}.parquet" "$url"
  part=$((part + 1))
done

${browse}`;
  }
  if (fileCount > 1) {
    return `# Part 1 of ${fileCount}: this file alone holds only part of the rows.
# Use the SQL or Python query to read the whole table.
curl -L -o ${tableName}.part-1-of-${fileCount}.parquet \\
  "${parquetUrls[0]}"

${browse}`;
  }
  return `# Download the immutable Parquet file directly via curl
curl -L -o ${tableName}.parquet \\
  "${parquetUrls[0]}"

${browse}`;
}

export function buildTableSnippets(
  tables: DdkTableRef[],
  tableName: string,
  liveIndex: LiveDdkIndex | null
): DdkEtlSnippets {
  const tableRef =
    tables.find((t) => t.tableName === tableName) ?? tables[0];
  const live: SplitTableInfo | undefined = liveIndex?.byTableName[tableRef.tableName];
  const fileCount = live?.fileCount ?? 1;
  const parquetUrls = listParquetUrls(live, tableRef.parquetUrl);
  const icebergUrl = live?.icebergMetadataUrl;
  // Iceberg names every file of a split table; a single file is simpler to read directly.
  const scanIcebergUrl = fileCount !== 1 ? icebergUrl : undefined;

  if (parquetUrls.length > 0 || scanIcebergUrl) {
    const filter = duckDbTableFilter(tableRef);
    const duckdb = scanIcebergUrl
      ? `-- Pull "${tableRef.tableName}" (${fileCount} Parquet files) from the Data Catalog
INSTALL httpfs; LOAD httpfs;
INSTALL iceberg; LOAD iceberg;

SELECT *
FROM iceberg_scan(
  '${scanIcebergUrl}'
)
${filter}
LIMIT 100;`
      : `-- Pull "${tableRef.tableName}" directly over HTTPS from the Data Catalog (no login)
INSTALL httpfs; LOAD httpfs;

SELECT *
FROM ${readParquetExpression(parquetUrls)}
${filter}
LIMIT 100;`;

    return {
      tableName: tableRef.tableName,
      duckdb,
      python: buildPythonTableQuery(tableRef, { parquetUrls, icebergUrl: scanIcebergUrl }),
      cli: buildDownloadCommand(tableRef.tableName, parquetUrls, fileCount, icebergUrl),
      isLiveUrl: true,
      parquetUrl: parquetUrls[0],
      icebergMetadataUrl: icebergUrl,
    };
  }

  return {
    tableName: tableRef.tableName,
    duckdb: `-- Resolve latest "${tableRef.tableName}" release from Data Catalog index:
-- ${DDK_POINTER_URL}
INSTALL httpfs; LOAD httpfs;

-- Replace <parquet_url> from the Data Catalog manifest:
SELECT *
FROM read_parquet('<parquet_url>')
${duckDbTableFilter(tableRef)}
LIMIT 100;`,
    python: `import urllib.request, json, polars as pl

pointer = json.loads(urllib.request.urlopen("${DDK_POINTER_URL}").read())
print("Latest Data Catalog release:", pointer["release_id"])`,
    cli: `# Fetch the latest live Data Catalog index JSON
curl -sL "${DDK_POINTER_URL}" | jq '.iceberg_snapshots[] | select(.table_name == "${tableRef.tableName}")'`,
    isLiveUrl: false,
  };
}

export function buildCatalogJoinSnippets(
  rel: CatalogRelationship,
  liveIndex: LiveDdkIndex | null
): DdkEtlSnippets {
  const left = getScanExpression(rel.sourceTable, liveIndex);
  const right = getScanExpression(rel.targetTable, liveIndex);
  const needsIceberg = left.usesIceberg || right.usesIceberg;

  const joinClause = rel.sourceFields
    .map((sf, idx) => {
      const tf = rel.targetFields[idx] ?? rel.targetFields[0];
      return `a.${sf} = b.${tf}`;
    })
    .join('\n  AND ');

  const icebergSetup = needsIceberg
    ? 'INSTALL iceberg; LOAD iceberg;\n'
    : '';

  const duckdb = `-- Data Catalog JOIN: ${rel.sourceTable} -> ${rel.targetTable}
INSTALL httpfs; LOAD httpfs;
${icebergSetup}
SELECT a.*, b.*
FROM ${left.expr} AS a
JOIN ${right.expr} AS b
  ON ${joinClause}
LIMIT 100;`;

  const python = `import duckdb

con = duckdb.connect()
con.execute("INSTALL httpfs; LOAD httpfs;${needsIceberg ? ' INSTALL iceberg; LOAD iceberg;' : ''}")

df = con.execute("""
    SELECT a.*, b.*
    FROM ${left.expr} AS a
    JOIN ${right.expr} AS b
      ON ${joinClause}
    LIMIT 250
""").pl()
print(df.head())`;

  const cli = `# Inspect both tables in the live Data Catalog index
curl -sL "${DDK_POINTER_URL}" | jq '.iceberg_snapshots[] | select(.table_name == "${rel.sourceTable}" or .table_name == "${rel.targetTable}")'`;

  return {
    tableName: `${rel.sourceTable} + ${rel.targetTable}`,
    duckdb,
    python,
    cli,
    isLiveUrl: Boolean(
      liveIndex?.byTableName[rel.sourceTable] &&
        liveIndex?.byTableName[rel.targetTable]
    ),
    parquetUrl: liveIndex?.byTableName[rel.sourceTable]?.parquetUrl || undefined,
    icebergMetadataUrl:
      liveIndex?.byTableName[rel.sourceTable]?.icebergMetadataUrl,
  };
}

export function exportTableRowsToCsv(
  title: string,
  headers: string[],
  rows: string[][]
): string {
  const safeTitle = title.replace(/[^a-z0-9]+/gi, '_').toLowerCase();
  const headerLine = ['dataset', ...headers].map(escapeCsvCell).join(',');
  const dataLines = rows.map((r) =>
    [safeTitle, ...r].map(escapeCsvCell).join(',')
  );
  return [headerLine, ...dataLines].join('\n');
}

export function exportKeyFigures(insight: Pick<InsightDashboard, 'id' | 'releaseId' | 'stats'>): string {
  return exportTableRowsToCsv(
    insight.id,
    ['Measure', 'Value', 'Unit', 'Explanation', 'Scope', 'Release'],
    insight.stats.map(stat => [
      stat.label, stat.value, stat.unit ?? '', stat.plainNote, stat.scopeNote ?? '', insight.releaseId ?? '',
    ])
  );
}

export function exportVisibleRows(section: DataTableSection, rows: DataTableRow[]): string {
  return exportTableRowsToCsv(
    section.id,
    section.columns.map(col => col.label),
    rows.map(row => section.columns.map(col => row.cells[col.key] ?? ''))
  );
}
