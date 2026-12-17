import type {
  FederationCatalogSummary,
  FederationCondition,
  FederationEdgeSummary,
  FederationGraphPayload,
  FederationNodeSummary,
  FederationRouteHop,
  FederationRoutePayload,
} from '../types/civic.ts';

export const DDK_FEDERATION_POINTER_URL =
  'https://data.spicygov.ai/ddk-catalogs/federation/current.json';

interface RawWhenClause {
  field?: string;
  equals?: unknown;
  all?: RawWhenClause[];
}

interface RawRecordGraphNode {
  alias?: string;
  catalogId?: string;
  catalogTitle?: string;
  datasetTitle?: string;
  location?: string;
  members?: { path?: string }[];
  byteSize?: number;
}

interface RawRecordGraphEdge {
  id?: string;
  origin?: string;
  nulls?: string;
  source?: {
    node?: number;
    fields?: string[];
    when?: RawWhenClause;
  };
  target?: {
    node?: number;
    fields?: string[];
    when?: RawWhenClause;
  };
}

interface RawRecordGraph {
  schema_version?: string;
  nodes?: RawRecordGraphNode[];
  edges?: RawRecordGraphEdge[];
}

interface RawFederationManifest {
  schema_version?: string;
  catalogs?: Record<
    string,
    {
      id?: string;
      title?: string;
      url?: string;
    }
  >;
  graph?: {
    url?: string;
    size?: number;
  };
  example?: {
    description?: string;
    start?: string;
    end?: string;
    routes?: { url?: string };
    duckdb?: { url?: string };
  };
}

function normalizeWhen(when?: RawWhenClause): FederationCondition[] {
  if (!when) return [];
  if (Array.isArray(when.all)) {
    return when.all.flatMap((clause) => normalizeWhen(clause));
  }
  if (typeof when.field === 'string' && when.field.trim() && when.equals !== undefined) {
    return [{ field: when.field.trim(), equals: String(when.equals) }];
  }
  return [];
}

function normalizeName(raw: string): string {
  return raw.trim().toLowerCase().replace(/[_-]+/g, '-');
}

function conditionSignature(conds: FederationCondition[]): string {
  if (conds.length === 0) return '';
  return [...conds]
    .sort((a, b) => a.field.localeCompare(b.field) || a.equals.localeCompare(b.equals))
    .map((c) => `${c.field}=${c.equals}`)
    .join('&');
}

/**
 * Checks whether arriving at an intermediate node under `arrival` conditions
 * conflicts with departing that same node under `departure` conditions
 * (matching DDK routes.sql conflict semantics).
 */
export function hasWhenConflict(
  arrival: FederationCondition[],
  departure: FederationCondition[]
): boolean {
  if (arrival.length === 0 || departure.length === 0) return false;
  for (const a of arrival) {
    for (const d of departure) {
      if (a.field === d.field && a.equals !== d.equals) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Parses live `ddk-federation-v1` + `ddk-record-graph-v1` JSON documents into a
 * normalized, serializable graph payload for API and UI consumers.
 */
export function parseFederationRecordGraph(
  federationRaw: unknown,
  recordGraphRaw: unknown,
  releaseId = 'live'
): FederationGraphPayload {
  const fed = (federationRaw ?? {}) as RawFederationManifest;
  const rg = (recordGraphRaw ?? {}) as RawRecordGraph;

  const nodes: FederationNodeSummary[] = (rg.nodes ?? []).map((n, index) => {
    const catalogId = String(n.catalogId ?? 'unknown');
    const alias = String(n.alias ?? `node-${index}`);
    const location =
      typeof n.location === 'string' && n.location
        ? n.location
        : n.members?.[0]?.path ?? '';
    return {
      index,
      key: `${catalogId}.${alias}`,
      catalogId,
      catalogTitle: String(n.catalogTitle ?? catalogId),
      alias,
      datasetTitle: String(n.datasetTitle ?? alias),
      location,
      byteSize: typeof n.byteSize === 'number' ? n.byteSize : undefined,
    };
  });

  const nodeByIndex = new Map(nodes.map((n) => [n.index, n]));

  const edges: FederationEdgeSummary[] = [];
  let crossCatalogBridgeCount = 0;

  for (const raw of rg.edges ?? []) {
    const srcIdx = raw.source?.node;
    const dstIdx = raw.target?.node;
    if (typeof srcIdx !== 'number' || typeof dstIdx !== 'number') continue;
    const srcNode = nodeByIndex.get(srcIdx);
    const dstNode = nodeByIndex.get(dstIdx);
    if (!srcNode || !dstNode) continue;

    const isCrossCatalog = srcNode.catalogId !== dstNode.catalogId;
    if (isCrossCatalog) crossCatalogBridgeCount += 1;

    const nulls: 'skip' | 'reject' | 'match' =
      raw.nulls === 'reject'
        ? 'reject'
        : raw.nulls === 'match'
          ? 'match'
          : 'skip';

    edges.push({
      id: String(raw.id ?? `edge-${edges.length}`),
      origin: raw.origin === 'federation' ? 'federation' : 'catalog',
      nulls,
      sourceNode: srcIdx,
      targetNode: dstIdx,
      sourceKey: srcNode.key,
      targetKey: dstNode.key,
      sourceCatalogId: srcNode.catalogId,
      targetCatalogId: dstNode.catalogId,
      sourceAlias: srcNode.alias,
      targetAlias: dstNode.alias,
      sourceFields: (raw.source?.fields ?? []).map(String),
      targetFields: (raw.target?.fields ?? []).map(String),
      sourceWhen: normalizeWhen(raw.source?.when),
      targetWhen: normalizeWhen(raw.target?.when),
      isCrossCatalog,
    });
  }

  const catalogMap = new Map<string, FederationCatalogSummary>();
  for (const [key, meta] of Object.entries(fed.catalogs ?? {})) {
    catalogMap.set(key, {
      id: key,
      title: String(meta?.title ?? key),
      url: String(meta?.url ?? ''),
      nodeCount: 0,
      crossCatalogBridgeCount: 0,
    });
  }

  for (const node of nodes) {
    let entry = catalogMap.get(node.catalogId);
    if (!entry) {
      entry = {
        id: node.catalogId,
        title: node.catalogTitle,
        url: '',
        nodeCount: 0,
        crossCatalogBridgeCount: 0,
      };
      catalogMap.set(node.catalogId, entry);
    }
    entry.nodeCount += 1;
  }

  for (const edge of edges) {
    if (!edge.isCrossCatalog) continue;
    const s = catalogMap.get(edge.sourceCatalogId);
    const t = catalogMap.get(edge.targetCatalogId);
    if (s) s.crossCatalogBridgeCount += 1;
    if (t) t.crossCatalogBridgeCount += 1;
  }

  return {
    releaseId,
    releaseShortId: releaseId.slice(0, 12),
    schemaVersion: String(rg.schema_version ?? fed.schema_version ?? 'ddk-record-graph-v1'),
    graphUrl: fed.graph?.url ?? '',
    routesSqlUrl: fed.example?.routes?.url,
    traverseSqlUrl: fed.example?.duckdb?.url,
    exampleDescription: fed.example?.description,
    catalogs: Array.from(catalogMap.values()),
    nodeCount: nodes.length,
    edgeCount: edges.length,
    crossCatalogBridgeCount,
    nodes,
    edges,
  };
}

/**
 * Resolves a dataset selector (`catalogId.alias`, `alias`, or snake_case table name)
 * to a node in the federation record graph.
 */
export function resolveFederationNode(
  graph: FederationGraphPayload,
  selector: string,
  preferredCatalog?: string
): FederationNodeSummary | null {
  const raw = selector.trim();
  if (!raw) return null;

  // 1. Exact catalogId.alias match
  if (raw.includes('.')) {
    const [catPart, ...rest] = raw.split('.');
    const aliasPart = normalizeName(rest.join('.'));
    const catNorm = catPart.trim().toLowerCase();
    const exact = graph.nodes.find(
      (n) =>
        n.catalogId.toLowerCase() === catNorm &&
        normalizeName(n.alias) === aliasPart
    );
    if (exact) return exact;
  }

  const targetNorm = normalizeName(raw);
  const candidates = graph.nodes.filter(
    (n) => normalizeName(n.alias) === targetNorm
  );
  if (candidates.length === 0) {
    // Fallback substring match on alias or dataset title
    const fuzzy = graph.nodes.find(
      (n) =>
        normalizeName(n.alias).includes(targetNorm) ||
        normalizeName(n.datasetTitle).includes(targetNorm)
    );
    return fuzzy ?? null;
  }

  if (preferredCatalog) {
    const pref = candidates.find((c) => c.catalogId === preferredCatalog);
    if (pref) return pref;
  }
  const spicygovMatch = candidates.find((c) => c.catalogId === 'spicygov');
  return spicygovMatch ?? candidates[0];
}

interface DirectedArc {
  edge: FederationEdgeSummary;
  direction: 'forward' | 'reverse';
  src: number;
  dst: number;
  fromFields: string[];
  toFields: string[];
  departureWhen: FederationCondition[];
  arrivalWhen: FederationCondition[];
}

/**
 * Computes the shortest conflict-free multi-hop join route between any two
 * datasets across all federated DDK catalogs, matching DDK's `routes.sql` rules.
 */
export function findFederationRoute(
  graph: FederationGraphPayload,
  fromSelector: string,
  toSelector: string,
  maxHops = 6
): FederationRoutePayload {
  const startNode = resolveFederationNode(graph, fromSelector);
  const endNode = resolveFederationNode(graph, toSelector);

  if (!startNode || !endNode) {
    return {
      found: false,
      fromKey: startNode?.key ?? fromSelector,
      toKey: endNode?.key ?? toSelector,
      hopCount: 0,
      catalogsTouched: [],
      hops: [],
      duckdbSql: '',
      pythonPolars: '',
      cliCommand: '',
      note: !startNode
        ? `Could not locate dataset "${fromSelector}" in the federated catalog graph.`
        : `Could not locate dataset "${toSelector}" in the federated catalog graph.`,
    };
  }

  if (startNode.index === endNode.index) {
    return {
      found: true,
      fromKey: startNode.key,
      toKey: endNode.key,
      hopCount: 0,
      catalogsTouched: [startNode.catalogId],
      hops: [],
      duckdbSql: startNode.location
        ? `-- ${startNode.catalogTitle}: ${startNode.datasetTitle}\nSELECT * FROM read_parquet('${startNode.location}') LIMIT 25;`
        : '',
      pythonPolars: startNode.location
        ? `import polars as pl\ndf = pl.scan_parquet("${startNode.location}").head(25).collect()\nprint(df)`
        : '',
      cliCommand: startNode.location
        ? `duckdb -c "SELECT * FROM read_parquet('${startNode.location}') LIMIT 25;"`
        : '',
      note: 'Source and destination resolve to the same dataset.',
    };
  }

  const adj = new Map<number, DirectedArc[]>();
  for (const edge of graph.edges) {
    if (edge.nulls === 'reject') continue;
    const fwd: DirectedArc = {
      edge,
      direction: 'forward',
      src: edge.sourceNode,
      dst: edge.targetNode,
      fromFields: edge.sourceFields,
      toFields: edge.targetFields,
      departureWhen: edge.sourceWhen,
      arrivalWhen: edge.targetWhen,
    };
    const rev: DirectedArc = {
      edge,
      direction: 'reverse',
      src: edge.targetNode,
      dst: edge.sourceNode,
      fromFields: edge.targetFields,
      toFields: edge.sourceFields,
      departureWhen: edge.targetWhen,
      arrivalWhen: edge.sourceWhen,
    };
    if (!adj.has(fwd.src)) adj.set(fwd.src, []);
    if (!adj.has(rev.src)) adj.set(rev.src, []);
    adj.get(fwd.src)!.push(fwd);
    adj.get(rev.src)!.push(rev);
  }

  // Deterministic ordering: prefer cross-catalog federation bridges when equidistant, then by edge id
  for (const list of adj.values()) {
    list.sort((a, b) => {
      if (a.edge.origin !== b.edge.origin) {
        return a.edge.origin === 'federation' ? -1 : 1;
      }
      return a.edge.id.localeCompare(b.edge.id);
    });
  }

  interface QueueState {
    nodeIdx: number;
    arrivalWhen: FederationCondition[];
    path: DirectedArc[];
    visitedNodes: Set<number>;
  }

  const visitedStates = new Set<string>([`${startNode.index}::`]);
  const queue: QueueState[] = [
    {
      nodeIdx: startNode.index,
      arrivalWhen: [],
      path: [],
      visitedNodes: new Set([startNode.index]),
    },
  ];

  let winningPath: DirectedArc[] | null = null;
  const clampedMaxHops = Math.max(1, Math.min(8, maxHops));

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current.path.length >= clampedMaxHops) continue;

    const outgoing = adj.get(current.nodeIdx) ?? [];
    for (const arc of outgoing) {
      if (current.visitedNodes.has(arc.dst)) continue;
      if (hasWhenConflict(current.arrivalWhen, arc.departureWhen)) continue;

      const nextPath = [...current.path, arc];
      if (arc.dst === endNode.index) {
        winningPath = nextPath;
        break;
      }

      const stateKey = `${arc.dst}::${conditionSignature(arc.arrivalWhen)}`;
      if (visitedStates.has(stateKey)) continue;
      visitedStates.add(stateKey);

      const nextVisited = new Set(current.visitedNodes);
      nextVisited.add(arc.dst);
      queue.push({
        nodeIdx: arc.dst,
        arrivalWhen: arc.arrivalWhen,
        path: nextPath,
        visitedNodes: nextVisited,
      });
    }
    if (winningPath) break;
  }

  if (!winningPath) {
    return {
      found: false,
      fromKey: startNode.key,
      toKey: endNode.key,
      hopCount: 0,
      catalogsTouched: [],
      hops: [],
      duckdbSql: '',
      pythonPolars: '',
      cliCommand: '',
      note: `No executable join path found within ${clampedMaxHops} hops between ${startNode.key} and ${endNode.key}.`,
    };
  }

  const nodeByIdx = new Map(graph.nodes.map((n) => [n.index, n]));
  const hops: FederationRouteHop[] = winningPath.map((arc) => {
    const fromN = nodeByIdx.get(arc.src)!;
    const toN = nodeByIdx.get(arc.dst)!;
    return {
      edgeId: arc.edge.id,
      direction: arc.direction,
      origin: arc.edge.origin,
      isCrossCatalog: arc.edge.isCrossCatalog,
      nulls: arc.edge.nulls,
      fromKey: fromN.key,
      fromCatalogId: fromN.catalogId,
      fromCatalogTitle: fromN.catalogTitle,
      fromAlias: fromN.alias,
      fromTitle: fromN.datasetTitle,
      fromLocation: fromN.location,
      fromFields: arc.fromFields,
      toKey: toN.key,
      toCatalogId: toN.catalogId,
      toCatalogTitle: toN.catalogTitle,
      toAlias: toN.alias,
      toTitle: toN.datasetTitle,
      toLocation: toN.location,
      toFields: arc.toFields,
      fromWhen: arc.departureWhen,
      toWhen: arc.arrivalWhen,
    };
  });

  const catalogsTouched = Array.from(
    new Set([startNode.catalogId, ...hops.map((h) => h.toCatalogId)])
  );
  const snippets = buildFederationRouteSnippets(startNode, hops);

  return {
    found: true,
    fromKey: startNode.key,
    toKey: endNode.key,
    hopCount: hops.length,
    catalogsTouched,
    hops,
    duckdbSql: snippets.duckdbSql,
    pythonPolars: snippets.pythonPolars,
    cliCommand: snippets.cliCommand,
    note: `Connected ${startNode.key} to ${endNode.key} in ${hops.length} ${
      hops.length === 1 ? 'hop' : 'hops'
    } across ${catalogsTouched.length} ${
      catalogsTouched.length === 1 ? 'catalog' : 'catalogs'
    }.`,
  };
}

function sqlIdent(field: string): string {
  return `"${field.replace(/"/g, '""')}"`;
}

function sqlLiteral(val: string): string {
  return `'${val.replace(/'/g, "''")}'`;
}

/**
 * Generates executable multi-hop DuckDB SQL, Python Polars, and CLI snippets
 * mirroring DDK's official `traverse.sql` format.
 */
export function buildFederationRouteSnippets(
  startNode: FederationNodeSummary,
  hops: FederationRouteHop[]
): { duckdbSql: string; pythonPolars: string; cliCommand: string } {
  if (hops.length === 0) {
    const loc = startNode.location || `https://data.spicygov.ai/${startNode.alias}.parquet`;
    return {
      duckdbSql: `SELECT * FROM read_parquet('${loc}') LIMIT 25;`,
      pythonPolars: `import polars as pl\ndf = pl.scan_parquet("${loc}").head(25).collect()\nprint(df)`,
      cliCommand: `duckdb -c "SELECT * FROM read_parquet('${loc}') LIMIT 25;"`,
    };
  }

  const selectCols: string[] = [];
  const joins: string[] = [];
  const whereClauses: string[] = [];
  const seenWhere = new Set<string>();

  const addWhere = (clause: string) => {
    if (!seenWhere.has(clause)) {
      seenWhere.add(clause);
      whereClauses.push(clause);
    }
  };

  hops.forEach((hop, idx) => {
    const leftAlias = `t${idx}`;
    const rightAlias = `t${idx + 1}`;
    const pairsCount = Math.min(hop.fromFields.length, hop.toFields.length);
    const onParts: string[] = [];

    for (let f = 0; f < pairsCount; f++) {
      const lf = hop.fromFields[f];
      const rf = hop.toFields[f];
      selectCols.push(
        `  ${leftAlias}.${sqlIdent(lf)} AS hop_${idx + 1}_from_${f + 1}`,
        `  ${rightAlias}.${sqlIdent(rf)} AS hop_${idx + 1}_to_${f + 1}`
      );
      if (hop.nulls === 'match') {
        onParts.push(
          `${leftAlias}.${sqlIdent(lf)} IS NOT DISTINCT FROM ${rightAlias}.${sqlIdent(rf)}`
        );
      } else {
        onParts.push(`${leftAlias}.${sqlIdent(lf)} = ${rightAlias}.${sqlIdent(rf)}`);
      }
    }

    for (const cond of hop.fromWhen) {
      addWhere(`${leftAlias}.${sqlIdent(cond.field)} = ${sqlLiteral(cond.equals)}`);
    }
    for (const cond of hop.toWhen) {
      addWhere(`${rightAlias}.${sqlIdent(cond.field)} = ${sqlLiteral(cond.equals)}`);
    }

    const toUrl = hop.toLocation || `https://data.spicygov.ai/${hop.toAlias}.parquet`;
    const onExpr = onParts.length > 0 ? onParts.join(' AND ') : 'TRUE';
    joins.push(
      `JOIN read_parquet('${toUrl}') AS ${rightAlias}\n  ON ${onExpr}`
    );
  });

  const startUrl = startNode.location || `https://data.spicygov.ai/${startNode.alias}.parquet`;
  const whereBlock =
    whereClauses.length > 0 ? `\nWHERE ${whereClauses.join('\n  AND ')}` : '';

  const duckdbSql = [
    `-- Multi-hop DDK Federation Route (${hops.length} ${hops.length === 1 ? 'hop' : 'hops'})`,
    `-- ${startNode.key} -> ${hops.map((h) => h.toKey).join(' -> ')}`,
    'INSTALL httpfs; LOAD httpfs;',
    'SELECT',
    `${selectCols.join(',\n')},`,
    '  count(*) AS matching_rows',
    `FROM read_parquet('${startUrl}') AS t0`,
    ...joins,
    ...(whereBlock ? [whereBlock.trimStart()] : []),
    'GROUP BY ALL',
    'ORDER BY matching_rows DESC',
    'LIMIT 25;',
  ].join('\n');

  // Python Polars chained lazy joins
  const polarsLines: string[] = [
    'import polars as pl',
    '',
    `# Start: ${startNode.key}`,
    `df = pl.scan_parquet("${startUrl}")`,
  ];
  hops.forEach((hop, idx) => {
    const toUrl = hop.toLocation || `https://data.spicygov.ai/${hop.toAlias}.parquet`;
    const rightVar = `t${idx + 1}`;
    polarsLines.push(``, `# Hop ${idx + 1}: ${hop.fromKey} -> ${hop.toKey}`);
    polarsLines.push(`${rightVar} = pl.scan_parquet("${toUrl}")`);
    for (const cond of hop.fromWhen) {
      polarsLines.push(`df = df.filter(pl.col("${cond.field}") == "${cond.equals}")`);
    }
    for (const cond of hop.toWhen) {
      polarsLines.push(
        `${rightVar} = ${rightVar}.filter(pl.col("${cond.field}") == "${cond.equals}")`
      );
    }
    const leftOn = JSON.stringify(hop.fromFields);
    const rightOn = JSON.stringify(hop.toFields);
    polarsLines.push(
      `df = df.join(${rightVar}, left_on=${leftOn}, right_on=${rightOn}, how="inner", suffix="_h${idx + 1}")`
    );
  });
  polarsLines.push('', 'result = df.head(25).collect()', 'print(result)');

  const compactSql = duckdbSql
    .split('\n')
    .filter((l) => !l.trim().startsWith('--'))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    duckdbSql,
    pythonPolars: polarsLines.join('\n'),
    cliCommand: `duckdb -c "${compactSql.replace(/"/g, '\\"')}"`,
  };
}

/**
 * Generates an executable DuckDB `WITH RECURSIVE` CTE mirroring DDK's official
 * `routes.sql` against `record-graph.json`, parameterized for any start and
 * destination dataset pair with strict SQL literal escaping.
 */
export function buildFederationRecursiveCteSql(params: {
  graphUrl?: string;
  fromCatalogId: string;
  fromAlias: string;
  toCatalogId: string;
  toAlias: string;
  maxHops?: number;
  label?: string;
}): string {
  const safeGraphUrl =
    params.graphUrl && params.graphUrl.startsWith('https://')
      ? params.graphUrl
      : 'https://data.spicygov.ai/ddk-catalogs/federation/current.json';
  const hopCap = Math.max(1, Math.min(8, Math.floor(params.maxHops ?? 6)));
  const titleComment = params.label
    ? `-- Verified Trail Route Discovery: ${params.label.replace(/[\r\n]+/g, ' ')}\n`
    : '';

  return `${titleComment}-- DuckDB with httpfs. Discovers shortest conflict-free routes across all 5 catalogs.
INSTALL httpfs; LOAD httpfs;

WITH RECURSIVE
graph AS MATERIALIZED (
  SELECT * FROM read_json(
    ${sqlLiteral(safeGraphUrl)},
    format = 'unstructured',
    columns = {
      nodes: 'STRUCT(catalogId VARCHAR, alias VARCHAR)[]',
      edges: 'STRUCT(id VARCHAR, nulls VARCHAR, source STRUCT(node INTEGER, "when" JSON), target STRUCT(node INTEGER, "when" JSON))[]'
    }
  )
),
datasets AS (
  SELECT unnest(nodes) AS ds, generate_subscripts(nodes, 1) - 1 AS n FROM graph
),
links AS (
  SELECT unnest(edges) AS e FROM graph
),
arcs AS (
  SELECT e.source.node AS src, e.target.node AS dst, e.id AS id, 'forward' AS direction,
         e.source."when" AS departure, e.target."when" AS arrival
  FROM links WHERE e.nulls <> 'reject'
  UNION ALL
  SELECT e.target.node, e.source.node, e.id, 'reverse',
         e.target."when", e.source."when"
  FROM links WHERE e.nulls <> 'reject'
),
conditions AS (
  SELECT src, arcs.id, direction, c.value->>'field' AS field_name, c.value->'equals' AS expected
  FROM arcs, json_each(coalesce(departure->'all', json_array(departure))) c
  WHERE departure IS NOT NULL
),
conflicts AS (
  SELECT l.id AS prior_id, l.direction AS opposite, r.id AS next_id, r.direction AS next_direction
  FROM conditions l JOIN conditions r USING (src, field_name)
  WHERE l.expected <> r.expected
),
walk(n, depth, route) AS (
  SELECT n, 0, []::STRUCT(id VARCHAR, direction VARCHAR)[]
  FROM datasets
  WHERE ds.catalogId = ${sqlLiteral(params.fromCatalogId)}
    AND ds.alias = ${sqlLiteral(params.fromAlias)}
  UNION ALL
  SELECT a.dst, w.depth + 1, list_append(w.route, struct_pack(id := a.id, direction := a.direction))
  FROM walk w JOIN arcs a ON a.src = w.n
  ANTI JOIN conflicts c
    ON w.route[-1].id = c.prior_id
   AND w.route[-1].direction <> c.opposite
   AND a.id = c.next_id
   AND a.direction = c.next_direction
  WHERE w.depth < ${hopCap}
  QUALIFY row_number() OVER (PARTITION BY a.dst, a.arrival ORDER BY w.n, a.id, w.route) = 1
)
SELECT depth, route
FROM walk JOIN datasets USING (n)
WHERE ds.catalogId = ${sqlLiteral(params.toCatalogId)}
  AND ds.alias = ${sqlLiteral(params.toAlias)}
ORDER BY depth
LIMIT 1;`;
}

export interface DirectFederationLink {
  edge: FederationEdgeSummary;
  direction: 'forward' | 'reverse';
  localNode: FederationNodeSummary;
  peerNode: FederationNodeSummary;
  localFields: string[];
  peerFields: string[];
}

/**
 * Finds all direct 1-hop links in the 5-catalog federation graph for a table,
 * sorting cross-catalog federation bridges first.
 */
export function findDirectFederationLinks(
  graph: FederationGraphPayload | null,
  tableNameOrKey: string
): DirectFederationLink[] {
  if (!graph || !tableNameOrKey.trim()) return [];
  const localNode = resolveFederationNode(graph, tableNameOrKey);
  if (!localNode) return [];

  const nodeByIdx = new Map(graph.nodes.map((n) => [n.index, n]));
  const results: DirectFederationLink[] = [];

  for (const edge of graph.edges) {
    if (edge.sourceNode === localNode.index) {
      const peer = nodeByIdx.get(edge.targetNode);
      if (!peer) continue;
      results.push({
        edge,
        direction: 'forward',
        localNode,
        peerNode: peer,
        localFields: edge.sourceFields,
        peerFields: edge.targetFields,
      });
    } else if (edge.targetNode === localNode.index) {
      const peer = nodeByIdx.get(edge.sourceNode);
      if (!peer) continue;
      results.push({
        edge,
        direction: 'reverse',
        localNode,
        peerNode: peer,
        localFields: edge.targetFields,
        peerFields: edge.sourceFields,
      });
    }
  }

  return results.sort((a, b) => {
    if (a.edge.isCrossCatalog !== b.edge.isCrossCatalog) {
      return a.edge.isCrossCatalog ? -1 : 1;
    }
    return a.peerNode.key.localeCompare(b.peerNode.key);
  });
}

/**
 * Discovers reachable destination datasets from a starting dataset using
 * conflict-free BFS (respecting `nulls !== 'reject'` and `when` compatibility),
 * prioritizing cross-catalog destinations and well-known civic hub datasets so
 * every suggested Multi-Hop Route button is guaranteed to resolve cleanly.
 */
export function getSuggestedFederationTargets(
  graph: FederationGraphPayload | null,
  fromTableOrKey: string,
  maxHops = 6
): { key: string; label: string; catalogId: string; hops: number }[] {
  if (!graph) return [];
  const start = resolveFederationNode(graph, fromTableOrKey);
  if (!start) return [];

  const preferredLabels: Record<string, string> = {
    'congressional-tech.organizations': 'Hearing Witness Orgs (Congressional Tech)',
    'congressional-tech.meetings': 'Congressional Hearings (Congressional Tech)',
    'congressional-tech.committees': 'House & Senate Committees (Congressional Tech)',
    'congressional-tech.members': 'Hearing Members (Congressional Tech)',
    'congressional-tech.bills': 'Hearing Bills (Congressional Tech)',
    'spicyentities.organization-crosswalk': 'Org ID Crosswalk (SpicyEntities)',
    'spicyentities.entity-identifiers': 'Cross-System Entity IDs (SpicyEntities)',
    'refspec.agency-registry-organizations': 'Federal Agency Registry (RefSpec)',
    'refspec.agency-anchors': 'Agency Anchors (RefSpec)',
    'spicyregs.oira-meetings': 'OIRA Lobbying Meetings (SpicyRegs)',
    'spicyregs.dockets': 'Rulemaking Dockets (SpicyRegs)',
    'spicyregs.agency-stats': 'Agency Rulemaking Stats (SpicyRegs)',
    'spicygov.members': 'Members of Congress (SpicyGov)',
    'spicygov.congress-bills': 'Federal Bills (SpicyGov)',
    'spicygov.agency-stats': 'Federal Agency Stats (SpicyGov)',
  };

  // Build adjacency honoring nulls !== 'reject'
  const adj = new Map<number, DirectedArc[]>();
  for (const edge of graph.edges) {
    if (edge.nulls === 'reject') continue;
    const fwd: DirectedArc = {
      edge,
      direction: 'forward',
      src: edge.sourceNode,
      dst: edge.targetNode,
      fromFields: edge.sourceFields,
      toFields: edge.targetFields,
      departureWhen: edge.sourceWhen,
      arrivalWhen: edge.targetWhen,
    };
    const rev: DirectedArc = {
      edge,
      direction: 'reverse',
      src: edge.targetNode,
      dst: edge.sourceNode,
      fromFields: edge.targetFields,
      toFields: edge.sourceFields,
      departureWhen: edge.targetWhen,
      arrivalWhen: edge.sourceWhen,
    };
    if (!adj.has(fwd.src)) adj.set(fwd.src, []);
    if (!adj.has(rev.src)) adj.set(rev.src, []);
    adj.get(fwd.src)!.push(fwd);
    adj.get(rev.src)!.push(rev);
  }

  const minHopsByNode = new Map<number, number>();
  const visitedStates = new Set<string>([`${start.index}::`]);
  const queue: { nodeIdx: number; arrivalWhen: FederationCondition[]; depth: number }[] = [
    { nodeIdx: start.index, arrivalWhen: [], depth: 0 },
  ];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur.depth >= maxHops) continue;
    for (const arc of adj.get(cur.nodeIdx) ?? []) {
      if (hasWhenConflict(cur.arrivalWhen, arc.departureWhen)) continue;
      const nextDepth = cur.depth + 1;
      if (arc.dst !== start.index && !minHopsByNode.has(arc.dst)) {
        minHopsByNode.set(arc.dst, nextDepth);
      }
      const stateKey = `${arc.dst}::${conditionSignature(arc.arrivalWhen)}`;
      if (visitedStates.has(stateKey)) continue;
      visitedStates.add(stateKey);
      queue.push({ nodeIdx: arc.dst, arrivalWhen: arc.arrivalWhen, depth: nextDepth });
    }
  }

  const nodeByIdx = new Map(graph.nodes.map((n) => [n.index, n]));
  const reachable = Array.from(minHopsByNode.entries())
    .map(([idx, hops]) => {
      const node = nodeByIdx.get(idx)!;
      const isCrossCatalog = node.catalogId !== start.catalogId;
      const isPreferred = Boolean(preferredLabels[node.key]);
      return {
        key: node.key,
        label: preferredLabels[node.key] ?? `${node.datasetTitle} (${node.catalogTitle})`,
        catalogId: node.catalogId,
        hops,
        isCrossCatalog,
        isPreferred,
      };
    })
    .sort((a, b) => {
      if (a.isCrossCatalog !== b.isCrossCatalog) return a.isCrossCatalog ? -1 : 1;
      if (a.isPreferred !== b.isPreferred) return a.isPreferred ? -1 : 1;
      if (a.hops !== b.hops) return a.hops - b.hops;
      return a.key.localeCompare(b.key);
    });

  // Deduplicate by catalog first so presets span diverse catalogs when possible
  const selected: { key: string; label: string; catalogId: string; hops: number }[] = [];
  const seenKeys = new Set<string>();
  const seenCatalogs = new Set<string>();

  for (const item of reachable) {
    if (selected.length >= 6) break;
    if (item.isCrossCatalog && !seenCatalogs.has(item.catalogId)) {
      seenCatalogs.add(item.catalogId);
      seenKeys.add(item.key);
      selected.push({
        key: item.key,
        label: item.label,
        catalogId: item.catalogId,
        hops: item.hops,
      });
    }
  }
  for (const item of reachable) {
    if (selected.length >= 6) break;
    if (!seenKeys.has(item.key)) {
      seenKeys.add(item.key);
      selected.push({
        key: item.key,
        label: item.label,
        catalogId: item.catalogId,
        hops: item.hops,
      });
    }
  }

  return selected;
}
