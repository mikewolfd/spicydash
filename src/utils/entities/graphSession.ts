import { TtlCache } from '../ttlCache.ts';
import { creditsOf, isPublicRecord, RECORD_ACCESS_COLUMNS, VISIBILITY_COLUMNS } from './publicRecords.ts';
/**
 * Opens one kind of connection for searching. When loading all names into JS RAM would exceed the
 * eager-name memory budget (or the file exceeds the single-download cap), only the names a result
 * shows are read by byte range from the pinned node table, and the graph holds only joined names.
 */
import { RELATIONSHIP_GROUPS } from '../../data/connectionGroups.ts';
import { RELATIONSHIP_FAMILIES } from '../../data/spicyEntitiesMeta.ts';
import type {
  ClientRequestOptions,
  CsrGraphIndex,
  EgoNetworkOptions,
  EgoNetworkResult,
  GraphNodeRow,
  PublicationArtifactPin,
  PublicationV2Manifest,
  RelationshipFamily,
  RelationshipFamilyMeta,
  RelationshipGroupMeta,
  SixDegreesOptions,
  SixDegreesSearchResult,
} from '../../types/spicyEntities.ts';
import {
  biBfsShortestPath,
  csrSlimFitsInBrowser,
  fetchCsrSlimGraph,
  fetchCsrSlimNodeId,
  findSharedAncestors,
  MAX_CSR_SLIM_RAM_BYTES,
  resolveCsrSlimFamilyCodes,
  type CsrSlimBiBfsOptions,
  type CsrSlimBiBfsResult,
  type CsrSlimGraph,
  type CsrSlimSharedAncestorOptions,
  type CsrSlimSharedAncestorResult,
} from './csrSlim.ts';
import { isAllowedGraphApiUrl } from './ddkGraphClient.ts';
import {
  buildNodeTable,
  connectGraphNodes,
  createEdgeColumns,
  EDGE_COLUMN_NAMES,
  encodeConduitHubClass,
  estimatedNodeStringBytes,
  graphArrayBytes,
  isSearchableEdge,
  MAX_EAGER_NAME_RAM_BYTES,
  MAX_GRAPH_RAM_BYTES,
  setEdgeValue,
  type EdgeColumnName,
  type EdgeColumns,
} from './graphCore.ts';
import { extractEgoNetwork } from './graphEgo.ts';
import { findShortestPaths } from './graphPaths.ts';
import { classifyRowGroupForKeys } from './tableReads.ts';
import {
  entityKindFromId,
  isTier2ReferenceId,
  MAX_PARQUET_BYTES,
  openRangeParquet,
  parseRelTypeVocab,
  readVerifiedColumns,
  readVerifiedParquet,
  SpicyEntitiesClientError,
  type RangeParquetFile,
} from './transport.ts';

export interface GraphSession {
  readonly graph: CsrGraphIndex;
  findPaths: (options: SixDegreesOptions) => Promise<SixDegreesSearchResult>;
  egoNetwork: (options: EgoNetworkOptions) => Promise<EgoNetworkResult>;
}

export interface OpenGraphSessionOptions extends ClientRequestOptions {
  /** Optional tighter RAM budget ceiling (clamped to <= MAX_GRAPH_RAM_BYTES). */
  maxGraphRamBytes?: number;
}

type ShardFamily = RelationshipFamily | 'all';

interface GraphArtifactPair {
  topology: PublicationArtifactPin;
  nodes: PublicationArtifactPin;
}

/** Room for degree columns or label pages in large name files (within the 20 MiB single-request ceiling). */
const LABEL_BUDGET_BYTES = 16 * 1024 * 1024;
const LABEL_READS_AT_ONCE = 8;
const ENTITY_ID_COL_SET: ReadonlySet<string> = new Set(['entity_id']);

function pinsFitInBrowser(pins: GraphArtifactPair, maxRamBytes = MAX_GRAPH_RAM_BYTES): boolean {
  return (
    pins.topology.bytes <= MAX_PARQUET_BYTES &&
    graphArrayBytes(0, pins.topology.rows) <= maxRamBytes
  );
}

/**
 * Whether both the Parquet download size and full JS string footprint fit cleanly within the
 * eager-name RAM ceiling (`min(maxRamBytes, MAX_EAGER_NAME_RAM_BYTES)`). When false,
 * `openGraphSession` keeps only typed arrays in RAM and reads result names lazily via Range.
 */
export function shouldLoadNamesEagerly(
  pins: GraphArtifactPair,
  maxParquetBytes = MAX_PARQUET_BYTES,
  maxRamBytes = MAX_GRAPH_RAM_BYTES
): boolean {
  const eagerLimit = Math.min(maxRamBytes, MAX_EAGER_NAME_RAM_BYTES);
  return (
    pins.nodes.bytes <= maxParquetBytes &&
    graphArrayBytes(pins.nodes.rows, pins.topology.rows) + estimatedNodeStringBytes(pins.nodes.rows) <= eagerLimit
  );
}

function shardPins(
  manifest: PublicationV2Manifest,
  family: ShardFamily,
  maxRamBytes = MAX_GRAPH_RAM_BYTES
): GraphArtifactPair {
  const ga = manifest.graphArtifacts;
  if (!ga) {
    throw new SpicyEntitiesClientError('This publication does not include CSR graphArtifacts.');
  }
  const fullPair: GraphArtifactPair = { topology: ga.topology, nodes: ga.nodes };
  if (family === 'all') {
    if (ga.active && (pinsFitInBrowser(ga.active, maxRamBytes) || !pinsFitInBrowser(fullPair, maxRamBytes))) {
      return ga.active;
    }
    return fullPair;
  }
  const shard = ga.familyShards[family];
  if (shard) {
    return { topology: shard.topology, nodes: shard.nodes ?? ga.nodes };
  }
  if (ga.active && pinsFitInBrowser(ga.active, maxRamBytes)) {
    return ga.active;
  }
  return fullPair;
}

/**
 * Whether a browser can hold this kind of connection. The names that it joins are counted once it
 * is read, by the limit in `connectGraphNodes`.
 */
export function fitsInBrowser(
  manifest: PublicationV2Manifest,
  family: ShardFamily,
  maxRamBytes = MAX_GRAPH_RAM_BYTES
): boolean {
  return pinsFitInBrowser(shardPins(manifest, family, maxRamBytes), maxRamBytes);
}

export interface CsrSlimSession {
  readonly graph: CsrSlimGraph;
  readonly releaseId: string;
  findPathsByIndex: (startIdx: number, targetIdx: number, options?: CsrSlimBiBfsOptions) => CsrSlimBiBfsResult | null;
  findPathsByFamilies: (
    startIdx: number,
    targetIdx: number,
    families: readonly RelationshipFamily[],
    options?: Omit<CsrSlimBiBfsOptions, 'allowedFamilies'>
  ) => CsrSlimBiBfsResult | null;
  sharedAncestors: (nodeA: number, nodeB: number, options?: CsrSlimSharedAncestorOptions) => CsrSlimSharedAncestorResult[];
  resolveNodeId: (nodeIdx: number, options?: ClientRequestOptions) => Promise<string>;
}

/** Download preflight only. The decoder also checks expanded bytes and working memory. */
export function hasCsrSlimBundle(manifest: PublicationV2Manifest | null, maxRamBytes = MAX_CSR_SLIM_RAM_BYTES): boolean {
  return csrSlimFitsInBrowser(manifest?.graphArtifacts?.slim, Math.min(maxRamBytes, MAX_CSR_SLIM_RAM_BYTES));
}

/** Whether `SixDegreesView` can run a search directly (loadable Parquet shard or live graph API). */
export function hasBrowserLoadableGraphShard(manifest: PublicationV2Manifest | null): boolean {
  const ga = manifest?.graphArtifacts;
  if (!ga) return false;
  if (ga.graphApiUrl && isAllowedGraphApiUrl(ga.graphApiUrl)) return true;
  return loadableFamilies(manifest).length > 0;
}

/**
 * Opens a `csr-slim-v1` (`CSSM0001`, `<= 48 MiB`, native gzip) session when advertised by
 * `manifest.graphArtifacts.slim`. Callers that only need index-based BiBFS/LCA or lazy
 * `shard_XXXX.ids.gz` hydration can use this directly without downloading v1 Parquet shards.
 */
export async function openCsrSlimSession(
  manifest: PublicationV2Manifest,
  options: OpenGraphSessionOptions = {}
): Promise<CsrSlimSession> {
  const slim = manifest.graphArtifacts?.slim;
  if (!slim) {
    throw new SpicyEntitiesClientError('This publication does not include a csr-slim-v1 graph bundle.');
  }
  const maxRamBytes = Math.min(options.maxGraphRamBytes ?? MAX_CSR_SLIM_RAM_BYTES, MAX_CSR_SLIM_RAM_BYTES);
  if (!hasCsrSlimBundle(manifest, maxRamBytes)) {
    throw new SpicyEntitiesClientError('The slim graph exceeds the browser limit.', 'range_unavailable');
  }
  const graph = await fetchCsrSlimGraph(slim, manifest.origin, { ...options, maxRamBytes });
  if (graph.header.release_id !== manifest.releaseId) {
    throw new SpicyEntitiesClientError('The slim graph belongs to a different release.', 'integrity');
  }
  const shardsPrefix = slim.nodeIdShardsPrefix ?? 'csr_node_ids';
  return {
    graph,
    releaseId: manifest.releaseId,
    findPathsByIndex: (startIdx, targetIdx, bfsOptions = {}) =>
      biBfsShortestPath(graph, startIdx, targetIdx, bfsOptions),
    findPathsByFamilies: (startIdx, targetIdx, families, bfsOptions = {}) =>
      biBfsShortestPath(graph, startIdx, targetIdx, {
        ...bfsOptions,
        allowedFamilies: resolveCsrSlimFamilyCodes(slim, families),
      }),
    sharedAncestors: (nodeA, nodeB, lcaOptions = {}) =>
      findSharedAncestors(graph, nodeA, nodeB, lcaOptions),
    resolveNodeId: (nodeIdx, reqOptions = {}) =>
      fetchCsrSlimNodeId(
        graph.header,
        manifest.baseUrl,
        shardsPrefix,
        manifest.origin,
        nodeIdx,
        { ...options, ...reqOptions }
      ),
  };
}

/** The kinds of connection to offer: those that this browser can search. */
export function loadableFamilies(manifest: PublicationV2Manifest | null): readonly RelationshipFamilyMeta[] {
  const ga = manifest?.graphArtifacts;
  if (!manifest || !ga || fitsInBrowser(manifest, 'all')) return RELATIONSHIP_FAMILIES;
  return RELATIONSHIP_FAMILIES.filter(({ id }) => Boolean(ga.familyShards[id]) && fitsInBrowser(manifest, id));
}

/**
 * The groups to offer in a filter: those that this browser can search, and that the release has
 * connections of. A release that does not say which types it has offers them all.
 */
export function loadableGroups(manifest: PublicationV2Manifest | null): readonly RelationshipGroupMeta[] {
  const families = new Set(loadableFamilies(manifest).map(({ id }) => id));
  const parts = manifest?.tables.projected_relationships?.parts ?? [];
  const types = new Set(parts.map(({ partitionValues }) => partitionValues.relationship_type));
  const saysTypes = types.size > 0 && !types.has(undefined as never);
  return RELATIONSHIP_GROUPS.filter(
    (group) => families.has(group.family) && (!saysTypes || group.types.some((type) => types.has(type)))
  );
}

/** Picks a default kind of connection that fits in the browser, preferring `active` cross-family or `preferred` when it fits. */
export function chooseBrowserLoadableFamily(
  manifest: PublicationV2Manifest,
  preferred?: RelationshipFamily
): RelationshipFamily | 'all' {
  const ga = manifest.graphArtifacts;
  if (!ga) return preferred ?? 'all';
  if (ga.active && fitsInBrowser(manifest, 'all')) return 'all';
  if (preferred && ga.familyShards[preferred] && fitsInBrowser(manifest, preferred)) return preferred;
  if (!preferred && fitsInBrowser(manifest, 'all')) return 'all';
  return loadableFamilies(manifest)[0]?.id ?? preferred ?? 'all';
}

/** A graph whose names are all in memory. */
export function sessionFromGraph(graph: CsrGraphIndex): GraphSession {
  return {
    graph,
    findPaths: async (options) => findShortestPaths(graph, options),
    egoNetwork: async (options) => extractEgoNetwork(graph, options),
  };
}

/**
 * Both Six Degrees and its worker use this Parquet fallback for entity IDs.
 * Slim v1 resolves indexes to IDs only, and has no exact relationship type or
 * assumed-open bit. It cannot verify the same routes. An index from another
 * shard is not interchangeable, even within one release.
 */
export async function openGraphSession(
  manifest: PublicationV2Manifest,
  family: ShardFamily,
  options: OpenGraphSessionOptions = {}
): Promise<GraphSession> {
  const maxRamBytes = Math.min(options.maxGraphRamBytes ?? MAX_GRAPH_RAM_BYTES, MAX_GRAPH_RAM_BYTES);
  const maxParquetBytes = Math.min(options.maxParquetBytes ?? MAX_PARQUET_BYTES, MAX_PARQUET_BYTES);
  const pins = shardPins(manifest, family, maxRamBytes);
  if (!pinsFitInBrowser(pins, maxRamBytes)) {
    throw new SpicyEntitiesClientError(`graph(${family}): exceeds browser limit`);
  }
  const readTopology = async () => {
    const edges = createEdgeColumns(pins.topology.rows);
    const keyValueMetadata = await readVerifiedColumns(
      pins.topology,
      manifest.origin,
      [...EDGE_COLUMN_NAMES],
      (column, values, rowStart) => {
        // Reject the whole graph before a restricted edge can be used as a shortcut.
        if (!Object.hasOwn(edges, column)) {
          for (let i = 0; i < values.length; i++) {
            if (!isPublicRecord({ [column]: values[i] })) throw new SpicyEntitiesClientError('Restricted graph edge', 'security');
          }
          return;
        }
        for (let i = 0; i < values.length; i++) {
          setEdgeValue(edges, column as EdgeColumnName, rowStart + i, values[i]);
        }
      },
      { ...options, optionalColumns: RECORD_ACCESS_COLUMNS, label: `graph_topology(${family})` }
    );
    return { edges, vocab: parseRelTypeVocab(keyValueMetadata) };
  };

  if (shouldLoadNamesEagerly(pins, maxParquetBytes, maxRamBytes)) {
    const [nodes, { edges, vocab }] = await Promise.all([
      readVerifiedParquet(pins.nodes, manifest.origin, {
        ...options,
        columns: ['node_idx', 'entity_id', 'entity_kind', 'canonical_name', 'strict_degree', 'link_degree', 'hub_class', ...VISIBILITY_COLUMNS],
        label: `graph_nodes(${family})`,
      }),
      readTopology(),
    ]);
    const nodeTable = buildNodeTable(nodes.rows as unknown as GraphNodeRow[], manifest.attrGroups);
    const eagerLimit = Math.min(maxRamBytes, MAX_EAGER_NAME_RAM_BYTES);
    if (graphArrayBytes(nodeTable.numNodes, edges.length) + nodeTable.stringBytes <= eagerLimit) {
      return sessionFromGraph(connectGraphNodes(nodeTable, edges, vocab, { maxRamBytes }));
    }
    const names = await openNameFile(pins.nodes, manifest, options);
    return sessionWithoutNames(
      names,
      {
        strictDegree: nodeTable.strictDegree,
        linkDegree: nodeTable.linkDegree,
        hubClasses: nodeTable.hubClasses ?? new Uint8Array(nodeTable.numNodes),
      },
      edges,
      vocab,
      maxRamBytes
    );
  }

  const names = await openNameFile(pins.nodes, manifest, options);
  const [degrees, { edges, vocab }] = await Promise.all([names.readDegrees(), readTopology()]);
  return sessionWithoutNames(names, degrees, edges, vocab, maxRamBytes);
}

interface NodeLabel {
  credits?: ReturnType<typeof creditsOf>;
  entityId: string;
  canonicalName: string;
}

interface LazyNodeArrays {
  strictDegree: Int32Array;
  linkDegree: Int32Array;
  hubClasses: Uint8Array;
}

interface NameFile {
  numRows: number;
  readDegrees: () => Promise<LazyNodeArrays>;
  /** The rows that hold these IDs. An ID that is not in the file is left out. */
  locate: (entityIds: readonly string[]) => Promise<Map<string, number>>;
  readLabels: (rows: Iterable<number>) => Promise<Map<number, NodeLabel>>;
}

async function readGraphNodeLabel(
  file: RangeParquetFile,
  idx: number,
  attrGroups: PublicationV2Manifest['attrGroups']
): Promise<NodeLabel> {
  const row = await file.readRow(idx, ['node_idx', 'entity_id', 'canonical_name', ...VISIBILITY_COLUMNS]);
  if (!isPublicRecord(row)) throw new SpicyEntitiesClientError('Restricted graph node', 'security');
  const entityId = String(row?.entity_id ?? '');
  if (Number(row?.node_idx) !== idx || !entityId) {
    throw new SpicyEntitiesClientError(
      `graph_nodes(range): row ${idx} does not hold node ${idx}`,
      'integrity'
    );
  }
  const credits = creditsOf(row, attrGroups);
  return { entityId, ...(credits.length && { credits }), canonicalName: String(row?.canonical_name ?? '') || entityId };
}

async function openNameFile(
  pin: PublicationArtifactPin,
  { origin, attrGroups }: PublicationV2Manifest,
  options: ClientRequestOptions
): Promise<NameFile> {
  const first = await openRangeParquet(pin, origin, {
    ...options,
    maxRangeBudgetBytes: LABEL_BUDGET_BYTES,
    label: 'graph_nodes(range)',
  });
  // Cache only validated names from this release. Each new lookup retains its own byte budget.
  const knownLabels = new TtlCache<NodeLabel, number>({ ttlMs: 600_000, maxEntries: 256 });
  const { metadata } = first;
  const schemaCols = new Set(metadata.schema.map((s) => s.name));
  const hasHubClass = schemaCols.has('hub_class');
  const open = (maxRangeBudgetBytes?: number): Promise<RangeParquetFile> =>
    openRangeParquet(pin, origin, { ...options, metadata, maxRangeBudgetBytes, label: 'graph_nodes(range)' });

  // The file is sorted by ID, so each block's UTF-8 min/max bounds say which block to read.
  const blocks = metadata.row_groups.map((group) => ({ group, rowStart: 0, rowEnd: 0 }));
  let nextRow = 0;
  for (const block of blocks) {
    block.rowStart = nextRow;
    nextRow += Number(block.group.num_rows);
    block.rowEnd = nextRow;
  }

  return {
    numRows: pin.rows,
    async readDegrees() {
      const strictDegree = new Int32Array(pin.rows);
      const linkDegree = new Int32Array(pin.rows);
      const hubClasses = new Uint8Array(pin.rows);
      const cols = hasHubClass
        ? ['strict_degree', 'link_degree', 'hub_class']
        : ['strict_degree', 'link_degree'];
      await first.readRuns(cols, { rowStart: 0, rowEnd: pin.rows }, (column, values, rowStart) => {
        if (column === 'hub_class') {
          for (let i = 0; i < values.length; i++) hubClasses[rowStart + i] = encodeConduitHubClass(values[i]);
          return;
        }
        const target = column === 'strict_degree' ? strictDegree : linkDegree;
        for (let i = 0; i < values.length; i++) target[rowStart + i] = Number(values[i]);
      });
      return { strictDegree, linkDegree, hubClasses };
    },
    async locate(entityIds) {
      const found = new Map<string, number>();
      const wanted = new Set(entityIds);
      const file = await open();
      for (const block of blocks) {
        const remaining = [...wanted].filter((id) => !found.has(id));
        if (remaining.length === 0) break;
        if (classifyRowGroupForKeys(block.group, ENTITY_ID_COL_SET, remaining) === 'skip') continue;
        await file.readRuns(['entity_id'], block, (_column, values, rowStart) => {
          for (let i = 0; i < values.length; i++) {
            const id = String(values[i]);
            if (wanted.has(id)) found.set(id, rowStart + i);
          }
        });
      }
      return found;
    },
    async readLabels(indices) {
      const labels = new Map<number, NodeLabel>();
      const file = await open(LABEL_BUDGET_BYTES);
      const waiting = [...new Set(indices)].sort((a, b) => a - b);
      const readNext = async (): Promise<void> => {
        for (let idx = waiting.shift(); idx !== undefined; idx = waiting.shift()) {
          labels.set(idx, await knownLabels.getOrLoad(idx, () => readGraphNodeLabel(file, idx, attrGroups)));
        }
      };
      await Promise.all(Array.from({ length: LABEL_READS_AT_ONCE }, readNext));
      return labels;
    },
  };
}

/** Stands in for an ID until the result is known and its names are read. */
const placeholder = (idx: number): string => `#${idx}`;
const placeholderIndex = (id: string): number => Number(id.slice(1));

/** A list that gives each node's stand-in without storing a million of them. */
function lazyList(length: number, valueAt: (idx: number) => string): readonly string[] {
  return new Proxy([] as string[], {
    get: (target, key) => {
      if (key === 'length') return length;
      const idx = typeof key === 'string' ? Number(key) : NaN;
      return Number.isInteger(idx) ? valueAt(idx) : Reflect.get(target, key);
    },
  });
}

/**
 * Number the names that these connections join from 0, in file order. Returns the connections with
 * those numbers, and the row of the names file that each number stands for.
 */
function keepJoinedNames(edges: EdgeColumns, numRows: number): { edges: EdgeColumns; rows: Int32Array } {
  const numberOf = new Int32Array(numRows).fill(-1);
  for (let i = 0; i < edges.length; i++) {
    const [src, dst] = [edges.src_idx[i], edges.dst_idx[i]];
    if (src >= numRows || dst >= numRows) {
      throw new SpicyEntitiesClientError(`Edge ${i} names a row outside the names file`, 'integrity');
    }
    if (!isSearchableEdge(edges, i)) continue;
    numberOf[src] = 0;
    numberOf[dst] = 0;
  }
  let count = 0;
  for (let row = 0; row < numRows; row++) if (numberOf[row] === 0) numberOf[row] = count++;
  const rows = new Int32Array(count);
  for (let row = 0; row < numRows; row++) if (numberOf[row] >= 0) rows[numberOf[row]] = row;

  const kept = createEdgeColumns(edges.length);
  let length = 0;
  for (let i = 0; i < edges.length; i++) {
    if (!isSearchableEdge(edges, i)) continue;
    kept.edge_idx[length] = edges.edge_idx[i];
    kept.src_idx[length] = numberOf[edges.src_idx[i]];
    kept.dst_idx[length] = numberOf[edges.dst_idx[i]];
    kept.rel_type_id[length] = edges.rel_type_id[i];
    kept.flags[length++] = edges.flags[i];
  }
  return { edges: { ...kept, length }, rows };
}

/** Where a sorted list holds this value, or -1. */
function positionIn(sorted: Int32Array, value: number): number {
  let [low, high] = [0, sorted.length - 1];
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (sorted[middle] === value) return middle;
    if (sorted[middle] < value) low = middle + 1;
    else high = middle - 1;
  }
  return -1;
}

function sessionWithoutNames(
  names: NameFile,
  degrees: LazyNodeArrays,
  allEdges: EdgeColumns,
  vocab: readonly string[],
  maxRamBytes: number
): GraphSession {
  const { edges, rows } = keepJoinedNames(allEdges, names.numRows);
  const numNodes = rows.length;
  const strictDegree = new Int32Array(numNodes);
  const linkDegree = new Int32Array(numNodes);
  const hubClasses = new Uint8Array(numNodes);
  for (let i = 0; i < numNodes; i++) {
    const row = rows[i];
    strictDegree[i] = degrees.strictDegree[row];
    linkDegree[i] = degrees.linkDegree[row];
    hubClasses[i] = degrees.hubClasses[row];
  }
  const graph = connectGraphNodes(
    {
      numNodes,
      strictDegree,
      linkDegree,
      // An ID's prefix says what kind of name it is, so the result fills this in with the ID.
      entityKinds: new Int8Array(numNodes).fill(1),
      hubClasses,
      entityIds: lazyList(numNodes, placeholder),
      canonicalNames: lazyList(numNodes, () => ''),
      entityToIdx: new Map(),
      stringBytes: 0,
    },
    edges,
    vocab,
    { maxRamBytes }
  );

  const located = new Map<string, number>();
  const graphKnowing = async (entityIds: readonly string[]): Promise<CsrGraphIndex> => {
    const unknown = entityIds.filter((id) => !located.has(id));
    if (unknown.length > 0) {
      for (const [id, row] of await names.locate(unknown)) {
        const idx = positionIn(rows, row);
        if (idx >= 0) located.set(id, idx);
      }
    }
    return { ...graph, entityToIdx: located };
  };
  const readLabels = async (indices: readonly number[]): Promise<Map<number, NodeLabel>> => {
    const byRow = await names.readLabels(indices.map((idx) => rows[idx]));
    return new Map(indices.map((idx) => [idx, byRow.get(rows[idx])!]));
  };

  return {
    graph,
    async findPaths(options) {
      const result = findShortestPaths(
        await graphKnowing([options.srcEntityId, options.dstEntityId]),
        options
      );
      const labels = await readLabels(
        result.paths.filter((path) => path.hops > 0).flatMap((path) => path.nodeIndices)
      );
      return nameThePaths(result, labels);
    },
    async egoNetwork(options) {
      const result = extractEgoNetwork(await graphKnowing([options.entityId]), options);
      if (!result.found) return result;
      const labels = await readLabels(
        [
          result.centerEntityId,
          ...result.clusters.flatMap((cluster) => cluster.neighbors.map((nb) => nb.entityId)),
          ...result.sharedPeers.flatMap((peer) => [
            peer.entityId,
            ...peer.sharedConnectors.map((conn) => conn.entityId),
          ]),
        ].map(placeholderIndex)
      );
      return nameTheNetwork(result, labels);
    },
  };
}

function labelFor(labels: ReadonlyMap<number, NodeLabel>, id: string): NodeLabel {
  return labels.get(placeholderIndex(id)) ?? { entityId: id, canonicalName: id };
}

function nameThePaths(
  result: SixDegreesSearchResult,
  labels: ReadonlyMap<number, NodeLabel>
): SixDegreesSearchResult {
  return {
    ...result,
    paths: result.paths.map((path) =>
      path.hops === 0
        ? path
        : {
            ...path,
            entityIds: path.entityIds.map((id) => labelFor(labels, id).entityId),
            hopsDetail: path.hopsDetail.map((hop) => {
              const from = labelFor(labels, hop.fromEntityId);
              const to = labelFor(labels, hop.toEntityId);
              return {
                ...hop,
                ...((from.credits?.length || to.credits?.length) && { credits: [...(from.credits ?? []), ...(to.credits ?? [])] }),
                fromEntityId: from.entityId,
                fromName: from.canonicalName,
                toEntityId: to.entityId,
                toName: to.canonicalName,
              };
            }),
          }
    ),
  };
}

function nameTheNetwork(
  result: EgoNetworkResult,
  labels: ReadonlyMap<number, NodeLabel>
): EgoNetworkResult {
  const named = <T extends { entityId: string }>(item: T) => {
    const label = labelFor(labels, item.entityId);
    return {
      ...item,
      ...label,
      entityKind: entityKindFromId(label.entityId),
      isTier2Ref: isTier2ReferenceId(label.entityId),
    };
  };
  const center = labelFor(labels, result.centerEntityId);
  return {
    ...result,
    centerEntityId: center.entityId,
    centerName: center.canonicalName,
    centerKind: entityKindFromId(center.entityId),
    clusters: result.clusters.map((cluster) => ({ ...cluster, neighbors: cluster.neighbors.map(named) })),
    sharedPeers: result.sharedPeers.map((peer) => ({
      ...named(peer),
      sharedConnectors: peer.sharedConnectors.map((conn) => ({
        ...labelFor(labels, conn.entityId),
        degree: conn.degree,
      })),
    })),
  };
}
