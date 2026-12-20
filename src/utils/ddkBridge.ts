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

    byTableName[lt.table_name] = {
      tableName: lt.table_name,
      rowCount,
      sizeBytes,
      fileCount,
      parquetUrl: members[0]?.url || lt.iceberg_snapshot?.metadata_location || '',
      icebergMetadataUrl: lt.iceberg_snapshot?.metadata_location,
      snapshotId:
        lt.iceberg_snapshot?.snapshot_id != null
          ? String(lt.iceberg_snapshot.snapshot_id)
          : undefined,
    };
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
 * Verified baseline relationships extracted from catalog.ddk.json so join queries
 * work immediately even before the 4.5MB catalog file finishes streaming.
 */
const FALLBACK_CATALOG_RELATIONSHIPS: CatalogRelationship[] = [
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
    resolution: 'required',
    meaning: 'Links individual floor votes to lawmakers.',
  },
  {
    id: 'rel:scorecard_member_links:bioguide_id:members:bioguide_id',
    sourceTable: 'scorecard_member_links',
    sourceFields: ['bioguide_id'],
    targetTable: 'members',
    targetFields: ['bioguide_id'],
    resolution: 'unresolved_allowed',
    meaning: 'Links advocacy scorecard member ratings to lawmakers.',
  },
  {
    id: 'rel:oira_meetings:rin:unified_agenda:rin',
    sourceTable: 'oira_meetings',
    sourceFields: ['rin'],
    targetTable: 'unified_agenda',
    targetFields: ['rin'],
    resolution: 'required',
    meaning: 'Links White House OIRA outside meetings to rulemaking RINs.',
  },
  {
    id: 'rel:comments:docket_id:dockets:docket_id',
    sourceTable: 'comments',
    sourceFields: ['docket_id'],
    targetTable: 'dockets',
    targetFields: ['docket_id'],
    resolution: 'required',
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

function getScanExpression(
  tableName: string,
  liveIndex: LiveDdkIndex | null
): { expr: string; usesIceberg: boolean; url: string } {
  const live = liveIndex?.byTableName[tableName];
  if (live && live.fileCount > 1 && live.icebergMetadataUrl) {
    return {
      expr: `iceberg_scan('${live.icebergMetadataUrl}')`,
      usesIceberg: true,
      url: live.icebergMetadataUrl,
    };
  }
  if (live && live.parquetUrl) {
    return {
      expr: `read_parquet('${live.parquetUrl}')`,
      usesIceberg: false,
      url: live.parquetUrl,
    };
  }
  return {
    expr: `read_parquet('<${tableName}_parquet_url>')`,
    usesIceberg: false,
    url: DDK_POINTER_URL,
  };
}

export function duckDbTableFilter(table: DdkTableRef): string {
  if (table.whereSql) return 'WHERE ' + table.whereSql;
  return table.filterHint ? '-- ' + table.filterHint.replace(/[\r\n]+/g, ' ') : '';
}

export function buildTableSnippets(
  tables: DdkTableRef[],
  tableName: string,
  liveIndex: LiveDdkIndex | null
): DdkEtlSnippets {
  const tableRef =
    tables.find((t) => t.tableName === tableName) ?? tables[0];
  const live = liveIndex?.byTableName[tableRef.tableName];

  const isMultiFile = (live?.fileCount ?? 0) > 1;
  const parquetUrl = live?.parquetUrl ?? tableRef.parquetUrl;
  const icebergUrl = live?.icebergMetadataUrl;

  if (parquetUrl || (isMultiFile && icebergUrl)) {
    const duckdb =
      isMultiFile && icebergUrl
        ? `-- Pull "${tableRef.tableName}" (${live?.fileCount} Parquet files) from the Data Catalog
INSTALL httpfs; LOAD httpfs;
INSTALL iceberg; LOAD iceberg;

SELECT *
FROM iceberg_scan(
  '${icebergUrl}'
)
${duckDbTableFilter(tableRef)}
LIMIT 100;`
        : `-- Pull "${tableRef.tableName}" directly over HTTPS from the Data Catalog (no login)
INSTALL httpfs; LOAD httpfs;

SELECT *
FROM read_parquet(
  '${parquetUrl}'
)
${duckDbTableFilter(tableRef)}
LIMIT 100;`;

    const python =
      isMultiFile && icebergUrl
        ? `import duckdb

con = duckdb.connect()
con.execute("INSTALL httpfs; LOAD httpfs; INSTALL iceberg; LOAD iceberg;")

df = con.execute("""
    SELECT *
    FROM iceberg_scan('${icebergUrl}')
    LIMIT 500
""").pl()
print(df.head())`
        : `import polars as pl

# Stream public Parquet straight from the Data Catalog into Polars
df = pl.scan_parquet("${parquetUrl}").limit(500).collect()
print(df.head())`;

    const cli = `# Download the immutable Parquet file directly via curl
curl -L -o ${tableRef.tableName}.parquet \\
  "${parquetUrl ?? icebergUrl}"

# Browse the SpicyGov Data Catalog at ${DDK_CATALOG_WEB_URL}`;

    return {
      tableName: tableRef.tableName,
      duckdb,
      python,
      cli,
      isLiveUrl: true,
      parquetUrl,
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

  const duckdb = `-- Verified Data Catalog JOIN: ${rel.sourceTable} -> ${rel.targetTable}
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
    parquetUrl: liveIndex?.byTableName[rel.sourceTable]?.parquetUrl,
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
