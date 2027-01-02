import type { DdkTableRef } from '../types/navigation';
import type {
  CatalogRelationship,
  FederationGraphPayload,
  FederationNodeSummary,
  LiveDdkIndex,
  PrecomputedTrail,
} from '../types/catalog';
import {
  buildCatalogJoinSnippets,
  buildPythonTableQuery,
  buildTableSnippets,
  DDK_CATALOG_WEB_URL,
  duckDbTableFilter,
} from './ddkBridge';
import {
  buildFederationRouteSnippets,
  resolveFederationNode,
  type DirectFederationLink,
} from './federationGraph';
import { formatBillVersionCode } from './civicLabelFormatters';

/** Optional exact chart/table reproduction SQL injected by dashboard views (c4-charts hook). */
export interface DrawerChartSql {
  title?: string;
  sql: string;
  note?: string;
}

const DRAWER_CATALOG_LABELS: Record<string, string> = {
  spicygov: 'Federal records',
  spicyentities: 'Entity directory',
  refspec: 'Agency and legal reference',
  'congressional-tech': 'Congressional hearings',
  spicyregs: 'Federal rulemaking',
};

export function formatDrawerCatalogLabel(id: string): string {
  return DRAWER_CATALOG_LABELS[id] ?? id;
}

export interface UnifiedDrawerJoin {
  id: string;
  kind: 'federation' | 'catalog';
  isCrossCatalog: boolean;
  peerLabel: string;
  peerCatalog?: string;
  joinKeysLabel: string;
  meaning?: string;
  fedLinkIndex?: number;
  catalogRelIndex?: number;
}

export interface DrawerSnippets {
  duckdb: string;
  cte: string;
  python: string;
  r: string;
  cli: string;
  chart?: string;
  parquetUrl?: string;
  icebergMetadataUrl?: string;
}

function withSqlCommentHeader(sql: string, note?: string, title?: string): string {
  const lines: string[] = [];
  if (title?.trim()) lines.push(`-- Reproduce: ${title.trim().replace(/[\r\n]+/g, ' ')}`);
  if (note?.trim()) {
    for (const part of note.trim().split(/\r?\n/)) {
      const clean = part.trim();
      if (clean) lines.push(clean.startsWith('--') ? clean : `-- ${clean}`);
    }
  }
  return lines.length > 0 ? `${lines.join('\n')}\n\n${sql.trim()}` : sql.trim();
}

function escapeRString(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('"', '\\"');
}

function wrapDuckDbInR(sql: string, needsIceberg = false): string {
  const iceberg = needsIceberg ? 'DBI::dbExecute(con, "INSTALL iceberg; LOAD iceberg;")\n' : '';
  return `library(DBI)\nlibrary(duckdb)\n\ncon <- dbConnect(duckdb::duckdb())\ndbExecute(con, "INSTALL httpfs; LOAD httpfs;")\n${iceberg}df <- dbGetQuery(con, "${escapeRString(sql)}")\nhead(df)\ndbDisconnect(con, shutdown = TRUE)`;
}

function buildRTableQuery(_table: DdkTableRef | undefined, urls: string[], filter: string): string {
  const cleanUrls = urls.filter(Boolean);
  if (cleanUrls.length === 0) {
    return `# Resolve the latest Parquet file URL from the Data Catalog first.\n# library(arrow)\n# df <- arrow::read_parquet("<parquet_url>")`;
  }
  if (!filter || filter.startsWith('--')) {
    const hint = filter ? `# ${filter.replace(/^--\s*/, '')}\n` : '';
    if (cleanUrls.length === 1) {
      return `library(arrow)\n\n${hint}df <- head(arrow::read_parquet("${cleanUrls[0]}"), 500)\nprint(df)`;
    }
    const list = cleanUrls.map((u) => `  "${u}"`).join(',\n');
    return `library(arrow)\nlibrary(dplyr)\n\n${hint}urls <- c(\n${list}\n)\ndf <- dplyr::bind_rows(lapply(urls, arrow::read_parquet))\nhead(df, 500)`;
  }
  const src =
    cleanUrls.length === 1
      ? `read_parquet('${cleanUrls[0]}')`
      : `read_parquet([${cleanUrls.map((u) => `'${u}'`).join(', ')}])`;
  return wrapDuckDbInR(`SELECT *\nFROM ${src}\n${filter}\nLIMIT 500;`);
}

/** One key for a join however it is written: always "this table's field = the other table's field". */
function joinPairKey(peerKey: string, localFields: string[], peerFields: string[]): string {
  const pairs = localFields.map((field, i) => `${field}=${peerFields[i] ?? ''}`).sort();
  return `${peerKey}:${pairs.join(',')}`;
}

const formatJoinKeys = (localFields: string[], peerFields: string[]): string =>
  `${localFields.join(', ')} = ${peerFields.join(', ')}`;

/** Every distinct join from the selected table, cross-catalog links first. */
export function buildUnifiedDrawerJoins(
  federationLinks: DirectFederationLink[],
  catalogRelationships: CatalogRelationship[],
  selectedTable: string
): UnifiedDrawerJoin[] {
  const items: UnifiedDrawerJoin[] = [];
  const seenPairs = new Set<string>();
  const isRepeat = (pairKey: string) => seenPairs.size === seenPairs.add(pairKey).size;

  federationLinks.forEach((link, idx) => {
    if (isRepeat(joinPairKey(link.peerNode.key, link.localFields, link.peerFields))) return;
    items.push({
      id: `fed:${link.edge.id}:${link.direction}`,
      kind: 'federation',
      isCrossCatalog: link.edge.isCrossCatalog,
      peerLabel: link.edge.isCrossCatalog
        ? `${link.peerNode.catalogId}.${link.peerNode.alias}`
        : link.peerNode.alias,
      peerCatalog: link.peerNode.catalogId,
      joinKeysLabel: formatJoinKeys(link.localFields, link.peerFields),
      meaning: link.edge.isCrossCatalog
        ? `Cross-catalog bridge to ${formatDrawerCatalogLabel(link.peerNode.catalogId)} (${link.peerNode.datasetTitle})`
        : link.peerNode.datasetTitle,
      fedLinkIndex: idx,
    });
  });

  catalogRelationships.forEach((rel, idx) => {
    const isSource = rel.sourceTable === selectedTable;
    const peer = isSource ? rel.targetTable : rel.sourceTable;
    const localFields = isSource ? rel.sourceFields : rel.targetFields;
    const peerFields = isSource ? rel.targetFields : rel.sourceFields;
    if (isRepeat(joinPairKey(`spicygov.${peer.replace(/_/g, '-')}`, localFields, peerFields))) return;
    items.push({
      id: `cat:${rel.id}`,
      kind: 'catalog',
      isCrossCatalog: false,
      peerLabel: peer,
      peerCatalog: 'spicygov',
      joinKeysLabel: formatJoinKeys(localFields, peerFields),
      meaning: rel.meaning,
      catalogRelIndex: idx,
    });
  });

  return items;
}

/** SQL, Python and curl for one published file, with the same record filter in the SQL and the Python. */
function buildSingleFileSnippets(
  node: FederationNodeSummary,
  table: DdkTableRef | undefined
): Pick<DrawerSnippets, 'duckdb' | 'python' | 'r' | 'cli'> {
  const filter = table ? duckDbTableFilter(table) : '';
  const query = ['SELECT *', `FROM read_parquet(\n  '${node.location}'\n)`, filter, 'LIMIT 100']
    .filter(Boolean)
    .join('\n');
  return {
    duckdb: `-- Pull "${node.key}" (${node.catalogTitle}) over HTTPS\nINSTALL httpfs; LOAD httpfs;\n\n${query};`,
    python: buildPythonTableQuery(
      table ?? { tableName: node.key, plainRole: '', filterHint: '' },
      { parquetUrls: [node.location] }
    ),
    r: buildRTableQuery(table, [node.location], filter),
    cli: `# Download the immutable Parquet file directly via curl\ncurl -L -o ${node.alias}.parquet \\\n  "${node.location}"`,
  };
}

export interface BuildDrawerSnippetsArgs {
  queryMode: 'trails' | 'single' | 'join';
  activeTrail: PrecomputedTrail | null;
  activeRecipe: NonNullable<PrecomputedTrail['entityRecipes']>[number] | null;
  activeJoin: UnifiedDrawerJoin | null;
  federationLinks: DirectFederationLink[];
  catalogRelationships: CatalogRelationship[];
  effectiveTables: DdkTableRef[];
  selectedTable: string;
  liveDdkIndex: LiveDdkIndex | null;
  federationGraph: FederationGraphPayload | null;
  chartSql?: DrawerChartSql | null;
}

export function buildDrawerSnippets({
  queryMode,
  activeTrail,
  activeRecipe,
  activeJoin,
  federationLinks,
  catalogRelationships,
  effectiveTables,
  selectedTable,
  liveDdkIndex,
  federationGraph,
  chartSql = null,
}: BuildDrawerSnippetsArgs): DrawerSnippets {
  const chart = chartSql?.sql?.trim()
    ? withSqlCommentHeader(chartSql.sql, chartSql.note, chartSql.title)
    : undefined;

  if (queryMode === 'trails' && activeTrail) {
    if (activeRecipe) {
      const compactRecipe = activeRecipe.sql
        .split('\n')
        .filter((l) => !l.trim().startsWith('--'))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      return {
        duckdb: activeRecipe.sql,
        cte: activeTrail.duckdbRecursiveCteSql,
        python: `import duckdb\n\ncon = duckdb.connect()\ndf = con.execute("""\n${activeRecipe.sql}\n""").pl()\nprint(df.head())`,
        r: wrapDuckDbInR(activeRecipe.sql),
        cli: `duckdb -c "${compactRecipe.replace(/"/g, '\\"')}"`,
        chart,
        parquetUrl: activeTrail.hops[0]?.fromLocation || undefined,
        icebergMetadataUrl: undefined,
      };
    }
    return {
      duckdb: activeTrail.duckdbTraverseSql,
      cte: activeTrail.duckdbRecursiveCteSql,
      python: activeTrail.pythonPolars,
      r: wrapDuckDbInR(activeTrail.duckdbTraverseSql),
      cli: activeTrail.cliCommand,
      chart,
      parquetUrl: activeTrail.hops[0]?.fromLocation || undefined,
      icebergMetadataUrl: undefined,
    };
  }

  if (queryMode === 'join' && activeJoin) {
    if (
      activeJoin.kind === 'federation' &&
      activeJoin.fedLinkIndex !== undefined
    ) {
      const link = federationLinks[activeJoin.fedLinkIndex];
      if (link) {
        const hop = {
          edgeId: link.edge.id,
          direction: link.direction,
          origin: link.edge.origin,
          isCrossCatalog: link.edge.isCrossCatalog,
          nulls: link.edge.nulls,
          fromKey: link.localNode.key,
          fromCatalogId: link.localNode.catalogId,
          fromCatalogTitle: link.localNode.catalogTitle,
          fromAlias: link.localNode.alias,
          fromTitle: link.localNode.datasetTitle,
          fromLocation: link.localNode.location,
          fromFields: link.localFields,
          toKey: link.peerNode.key,
          toCatalogId: link.peerNode.catalogId,
          toCatalogTitle: link.peerNode.catalogTitle,
          toAlias: link.peerNode.alias,
          toTitle: link.peerNode.datasetTitle,
          toLocation: link.peerNode.location,
          toFields: link.peerFields,
          fromWhen:
            link.direction === 'forward'
              ? link.edge.sourceWhen
              : link.edge.targetWhen,
          toWhen:
            link.direction === 'forward'
              ? link.edge.targetWhen
              : link.edge.sourceWhen,
        };
        const built = buildFederationRouteSnippets(link.localNode, [hop]);
        return {
          duckdb: built.duckdbSql,
          cte: activeTrail?.duckdbRecursiveCteSql ?? '',
          python: built.pythonPolars,
          r: wrapDuckDbInR(built.duckdbSql),
          cli: built.cliCommand,
          chart,
          parquetUrl: link.localNode.location || undefined,
          icebergMetadataUrl: undefined,
        };
      }
    }
    if (
      activeJoin.kind === 'catalog' &&
      activeJoin.catalogRelIndex !== undefined
    ) {
      const rel = catalogRelationships[activeJoin.catalogRelIndex];
      if (rel) {
        const built = buildCatalogJoinSnippets(rel, liveDdkIndex);
        return {
          ...built,
          r: wrapDuckDbInR(built.duckdb, built.duckdb.includes('iceberg_scan(')),
          cte: activeTrail?.duckdbRecursiveCteSql ?? '',
          chart,
        };
      }
    }
  }

  const resolvedFedNode = federationGraph
    ? resolveFederationNode(federationGraph, selectedTable)
    : null;
  const single = buildTableSnippets(effectiveTables, selectedTable, liveDdkIndex);
  if (!single.isLiveUrl && resolvedFedNode?.location) {
    return {
      ...buildSingleFileSnippets(
        resolvedFedNode,
        effectiveTables.find((t) => t.tableName === selectedTable)
      ),
      parquetUrl: resolvedFedNode.location,
      icebergMetadataUrl: undefined,
      cte: activeTrail?.duckdbRecursiveCteSql ?? '',
      chart,
    };
  }
  const liveTable = liveDdkIndex?.byTableName[selectedTable];
  const tableRef = effectiveTables.find((t) => t.tableName === selectedTable);
  const urls = liveTable?.parquetUrls?.length
    ? liveTable.parquetUrls
    : single.parquetUrl
      ? [single.parquetUrl]
      : [];
  const rCode = single.duckdb.includes('iceberg_scan(')
    ? wrapDuckDbInR(single.duckdb, true)
    : buildRTableQuery(tableRef, urls, tableRef ? duckDbTableFilter(tableRef) : '');
  return {
    ...single,
    r: rCode,
    cte: activeTrail?.duckdbRecursiveCteSql ?? '',
    chart,
  };
}

export type DrawerToolTabId = 'chart' | 'preview' | 'duckdb' | 'cte' | 'python' | 'r' | 'cli';

export type DrawerCodeTabId = 'duckdb' | 'python' | 'r' | 'cli';

export function copyLabelForTab(tab: DrawerToolTabId): string {
  switch (tab) {
    case 'chart':
      return 'Copy chart SQL';
    case 'duckdb':
      return 'Copy SQL';
    case 'cte':
      return 'Copy CTE';
    case 'python':
      return 'Copy Python';
    case 'r':
      return 'Copy R';
    case 'cli':
      return 'Copy command';
    default:
      return 'Copy query';
  }
}

export function buildCatalogDatasetUrl(params: {
  catalogId: string;
  selectedTable: string;
  federationGraph: FederationGraphPayload | null;
}): string {
  const { catalogId, selectedTable, federationGraph } = params;
  const trimmed = selectedTable.trim();
  if (!trimmed) return DDK_CATALOG_WEB_URL;
  const fedNode = federationGraph ? resolveFederationNode(federationGraph, trimmed) : null;
  const resolvedCatalog = fedNode?.catalogId || catalogId || 'spicygov';
  const rawAlias = fedNode?.alias || trimmed.replace(/^[a-z0-9_-]+\./i, '');
  const dataset = rawAlias.replace(/_/g, '-').toLowerCase();
  if (!dataset) return DDK_CATALOG_WEB_URL;
  const url = new URL('/dataset', DDK_CATALOG_WEB_URL);
  url.searchParams.set('catalog', resolvedCatalog);
  url.searchParams.set('dataset', dataset);
  return url.toString();
}

export function resolveDrawerCatalogMeta(params: {
  queryMode: 'trails' | 'single' | 'join';
  activeTrail: PrecomputedTrail | null;
  selectedTable: string;
  liveDdkIndex: LiveDdkIndex | null;
  federationGraph: FederationGraphPayload | null;
}): {
  activeCatalogId: string;
  activeCatalogJsonUrl?: string;
} {
  const { queryMode, activeTrail, selectedTable, liveDdkIndex, federationGraph } = params;
  const liveInfo = liveDdkIndex?.byTableName[selectedTable];
  const activeFedNode = federationGraph
    ? resolveFederationNode(federationGraph, selectedTable)
    : null;

  let activeCatalogId = 'spicygov';
  if (queryMode === 'trails' && activeTrail?.hops[0]?.fromCatalogId) {
    activeCatalogId = activeTrail.hops[0].fromCatalogId;
  } else if (selectedTable.includes('.')) {
    activeCatalogId = selectedTable.split('.')[0].toLowerCase();
  } else if (liveInfo) {
    activeCatalogId = 'spicygov';
  } else if (activeFedNode?.catalogId) {
    activeCatalogId = activeFedNode.catalogId;
  }

  let activeCatalogJsonUrl: string | undefined;
  if (activeCatalogId === 'spicygov' && liveDdkIndex?.catalogDdkUrl) {
    activeCatalogJsonUrl = liveDdkIndex.catalogDdkUrl;
  } else {
    const fedCat = federationGraph?.catalogs.find((c) => c.id === activeCatalogId);
    activeCatalogJsonUrl =
      fedCat?.url ?? (activeCatalogId === 'spicygov' ? liveDdkIndex?.catalogDdkUrl : undefined);
  }

  return { activeCatalogId, activeCatalogJsonUrl };
}

export function resolveDrawerTabState(
  queryMode: 'trails' | 'single' | 'join',
  toolTab: DrawerToolTabId,
  snippets: DrawerSnippets
): {
  effectiveToolTab: DrawerToolTabId;
  activeCode: string;
  availableTabs: { id: DrawerToolTabId; label: string }[];
} {
  const showCteTab = queryMode === 'trails' && Boolean(snippets.cte);
  const showPreviewTab = queryMode === 'single';
  const showChartTab = Boolean(snippets.chart);
  const effectiveToolTab: DrawerToolTabId =
    toolTab === 'chart' && !showChartTab
      ? 'duckdb'
      : toolTab === 'cte' && !showCteTab
        ? 'duckdb'
        : toolTab === 'preview' && !showPreviewTab
          ? 'duckdb'
          : toolTab;

  const activeCode =
    effectiveToolTab === 'chart'
      ? (snippets.chart ?? '')
      : effectiveToolTab === 'duckdb'
        ? snippets.duckdb
        : effectiveToolTab === 'cte'
          ? snippets.cte
          : effectiveToolTab === 'python'
            ? snippets.python
            : effectiveToolTab === 'r'
              ? snippets.r
              : snippets.cli;

  const chartTab: { id: DrawerToolTabId; label: string }[] = showChartTab
    ? [{ id: 'chart', label: 'Chart SQL' }]
    : [];

  const availableTabs: { id: DrawerToolTabId; label: string }[] = showCteTab
    ? [
        ...chartTab,
        { id: 'duckdb', label: 'DuckDB SQL' },
        { id: 'cte', label: 'Recursive CTE' },
        { id: 'python', label: 'Python' },
        { id: 'r', label: 'R' },
        { id: 'cli', label: 'curl or CLI' },
      ]
    : showPreviewTab
      ? [
          ...chartTab,
          { id: 'duckdb', label: 'DuckDB SQL' },
          { id: 'python', label: 'Python' },
          { id: 'r', label: 'R' },
          { id: 'cli', label: 'curl or CLI' },
          { id: 'preview', label: 'Preview and CSV' },
        ]
      : [
          ...chartTab,
          { id: 'duckdb', label: 'DuckDB SQL' },
          { id: 'python', label: 'Python' },
          { id: 'r', label: 'R' },
          { id: 'cli', label: 'curl or CLI' },
        ];

  return { effectiveToolTab, activeCode, availableTabs };
}

const TECHNICAL_COL_RE =
  /(?:^_|(?:^|_)(?:observation_id|locator|pointer|json|row_index|hash|sha256|md5|uuid|guid|urn|etag|checksum|digest|fingerprint|printing_id|source_record_id|record_id|row_id|raw_json|raw_payload|metadata_json|payload|blob|snapshot_id|commit_sha|commit_id|release_id|ingest\w*|extracted_at|loaded_at|batch_id|run_id|file_key|object_key|remote_key|source_key|row_hash|content_hash|canonical_id|entity_key|node_key|edge_key|subject_id|object_id|filing_uuid|package_id|document_id|external_native_id)$)/i;

const HEX_OR_URN_VALUE_RE = /^(?:[0-9a-f]{24,64}|urn:[a-z0-9._:-]+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

const FRIENDLY_COLUMN_LABELS: Record<string, string> = {
  bill_id: 'Bill',
  from_version_code: 'From version',
  to_version_code: 'To version',
  from_version_date: 'From date',
  to_version_date: 'To date',
  from_printing_id: 'From printing ID',
  to_printing_id: 'To printing ID',
  added_count: 'Added',
  modified_count: 'Modified',
  removed_count: 'Removed',
  unchanged_count: 'Unchanged',
  section_number: 'Section',
  financial_amounts_changed: 'Dollar figures changed',
  rin: 'RIN',
  cik: 'CIK',
  ein: 'EIN',
  npi: 'NPI',
  ccn: 'CCN',
  uei: 'UEI',
  bioguide_id: 'Bioguide ID',
  committee_id: 'Committee ID',
  matter_id: 'Matter ID',
  docket_id: 'Docket ID',
  case_id: 'Case ID',
  eo_number: 'Executive order',
  pub_date: 'Published date',
  signing_date: 'Signed date',
  received_date: 'Received date',
  decision_date: 'Decision date',
  date_decision: 'Decision date',
};

const UPPERCASE_COL_TOKENS = new Set([
  'id', 'ids', 'rin', 'cik', 'ein', 'npi', 'ccn', 'uei', 'fec', 'sec', 'gao',
  'gsa', 'epa', 'cms', 'irs', 'fcc', 'oira', 'pac', 'cfr', 'usc', 'lda', 'fara',
  'eo', 'fy', 'url', 'pdf', 'usa', 'sap', 'scdb', 'acs', 'geoid',
]);

export function formatPreviewColumnHeading(colName: string): string {
  const key = colName.trim().toLowerCase();
  if (FRIENDLY_COLUMN_LABELS[key]) return FRIENDLY_COLUMN_LABELS[key];
  const tokens = key.split(/[_\-.]+/).filter(Boolean);
  if (tokens.length === 0) return colName;
  return tokens
    .map((tok, idx) => {
      if (UPPERCASE_COL_TOKENS.has(tok)) return tok.toUpperCase();
      if (idx === 0) return tok.charAt(0).toUpperCase() + tok.slice(1);
      return tok;
    })
    .join(' ');
}

function scoreReadableColumn(colName: string): number {
  const k = colName.toLowerCase();
  if (/(?:^|_)(?:title|name|case_name|subject|heading|summary|description|organization|agency|bill_id|bill_number)$/.test(k)) return 0;
  if (/(?:^|_)(?:from_version_code|to_version_code|version|stage|status|type|party|chamber|state|country|op|role|category)$/.test(k)) return 1;
  if (/(?:date|year|period|filed|signed|published|received|decided)/.test(k)) return 2;
  if (/(?:amount|total|spend|receipt|payment|outlay|revenue|count|added|modified|removed|votes|value|score)/.test(k)) return 3;
  if (/_id$/.test(k)) return 5;
  return 4;
}

export function isTechnicalPreviewColumn(
  colName: string,
  rows: Record<string, string>[]
): boolean {
  if (TECHNICAL_COL_RE.test(colName.trim())) return true;
  const nonEmpty = rows
    .map((r) => (r[colName] ?? '').trim())
    .filter((v) => v.length > 0 && v !== '—');
  if (nonEmpty.length === 0) return false;
  const techHits = nonEmpty.filter(
    (v) => HEX_OR_URN_VALUE_RE.test(v) || /^\s*[\[{].{20,}[\]}]\s*$/.test(v)
  ).length;
  return techHits / nonEmpty.length >= 0.7;
}

export interface PartitionedPreviewColumns {
  readableColumns: string[];
  technicalColumns: string[];
}

/**
 * Splits preview columns into human-readable columns (ordered most readable first)
 * and technical identifier/hash plumbing columns hidden behind a toggle (CL-UX-1 F6).
 */
export function partitionPreviewColumns(
  columns: string[],
  rows: Record<string, string>[]
): PartitionedPreviewColumns {
  const readable: string[] = [];
  const technical: string[] = [];
  for (const col of columns) {
    if (isTechnicalPreviewColumn(col, rows)) {
      technical.push(col);
    } else {
      readable.push(col);
    }
  }
  readable.sort((a, b) => scoreReadableColumn(a) - scoreReadableColumn(b));
  if (readable.length === 0 && technical.length > 0) {
    return { readableColumns: technical, technicalColumns: [] };
  }
  return { readableColumns: readable, technicalColumns: technical };
}

const ISO_TIMESTAMP_RE = /^(\d{4}-\d{2}-\d{2})(?:T|\s+)\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/;

/**
 * Formats preview cell values cleanly: collapses ISO timestamps to YYYY-MM-DD (VIS-45)
 * and expands raw bill version codes into readable labels (F6, F10).
 */
export function formatPreviewCellValue(colName: string, rawVal: string | undefined): string {
  const val = (rawVal ?? '').trim();
  if (!val) return '—';
  const isoMatch = val.match(ISO_TIMESTAMP_RE);
  if (isoMatch) return isoMatch[1];
  if (/(?:^|_)(?:from_version_code|to_version_code|version_code)$/i.test(colName)) {
    return formatBillVersionCode(val);
  }
  return val;
}

