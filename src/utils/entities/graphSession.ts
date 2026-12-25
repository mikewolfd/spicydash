/**
 * Opens one kind of connection for searching. When loading all names into JS RAM would exceed the
 * browser memory budget (or the file exceeds the single-download cap), only the names a result
 * shows are read by byte range from the pinned node table.
 */
import { RELATIONSHIP_FAMILIES } from '../../data/spicyEntitiesMeta.ts';
import type {
  ClientRequestOptions,
  CsrGraphIndex,
  EgoNetworkOptions,
  EgoNetworkResult,
  GraphNodeRow,
  GraphTopologyRow,
  PublicationArtifactPin,
  PublicationV2Manifest,
  RelationshipFamily,
  SixDegreesOptions,
  SixDegreesSearchResult,
} from '../../types/spicyEntities.ts';
import {
  buildNodeTable,
  connectGraphNodes,
  encodeConduitHubClass,
  estimatedNodeStringBytes,
  graphArrayBytes,
  MAX_GRAPH_RAM_BYTES,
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
    graphArrayBytes(pins.nodes.rows, pins.topology.rows) <= maxRamBytes
  );
}

/**
 * Whether both the Parquet download size and full JS string footprint fit cleanly in browser RAM.
 * When false, `openGraphSession` keeps only typed arrays in RAM and reads result names lazily via Range.
 */
export function shouldLoadNamesEagerly(
  pins: GraphArtifactPair,
  maxParquetBytes = MAX_PARQUET_BYTES,
  maxRamBytes = MAX_GRAPH_RAM_BYTES
): boolean {
  return (
    pins.nodes.bytes <= maxParquetBytes &&
    graphArrayBytes(pins.nodes.rows, pins.topology.rows) + estimatedNodeStringBytes(pins.nodes.rows) <= maxRamBytes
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

/** Whether a browser can hold this kind of connection. */
export function fitsInBrowser(
  manifest: PublicationV2Manifest,
  family: ShardFamily,
  maxRamBytes = MAX_GRAPH_RAM_BYTES
): boolean {
  return pinsFitInBrowser(shardPins(manifest, family, maxRamBytes), maxRamBytes);
}

/** Whether at least one connection file (all kinds or a single family) fits in the browser memory budget. */
export function hasBrowserLoadableGraphShard(manifest: PublicationV2Manifest | null): boolean {
  const ga = manifest?.graphArtifacts;
  if (!ga) return false;
  if (fitsInBrowser(manifest, 'all')) return true;
  return RELATIONSHIP_FAMILIES.some(
    (fam) => Boolean(ga.familyShards[fam.id]) && fitsInBrowser(manifest, fam.id)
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
  if (fitsInBrowser(manifest, 'all')) return 'all';
  const firstFitting = RELATIONSHIP_FAMILIES.find(
    (fam) => Boolean(ga.familyShards[fam.id]) && fitsInBrowser(manifest, fam.id)
  );
  return firstFitting?.id ?? preferred ?? 'all';
}

/** A graph whose names are all in memory. */
export function sessionFromGraph(graph: CsrGraphIndex): GraphSession {
  return {
    graph,
    findPaths: async (options) => findShortestPaths(graph, options),
    egoNetwork: async (options) => extractEgoNetwork(graph, options),
  };
}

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
    const decoded = await readVerifiedParquet(pins.topology, manifest.origin, {
      ...options,
      columns: ['edge_idx', 'src_idx', 'dst_idx', 'rel_type_id', 'flags'],
      label: `graph_topology(${family})`,
    });
    return {
      edges: decoded.rows as unknown as GraphTopologyRow[],
      vocab: parseRelTypeVocab(decoded.keyValueMetadata),
    };
  };

  if (shouldLoadNamesEagerly(pins, maxParquetBytes, maxRamBytes)) {
    const [nodes, { edges, vocab }] = await Promise.all([
      readVerifiedParquet(pins.nodes, manifest.origin, {
        ...options,
        columns: ['node_idx', 'entity_id', 'entity_kind', 'canonical_name', 'strict_degree', 'link_degree', 'hub_class'],
        label: `graph_nodes(${family})`,
      }),
      readTopology(),
    ]);
    const nodeTable = buildNodeTable(nodes.rows as unknown as GraphNodeRow[]);
    if (graphArrayBytes(nodeTable.numNodes, edges.length) + nodeTable.stringBytes <= maxRamBytes) {
      return sessionFromGraph(connectGraphNodes(nodeTable, edges, vocab, { maxRamBytes }));
    }
    const names = await openNameFile(pins.nodes, manifest.origin, options);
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

  const names = await openNameFile(pins.nodes, manifest.origin, options);
  const [degrees, { edges, vocab }] = await Promise.all([names.readDegrees(), readTopology()]);
  return sessionWithoutNames(names, degrees, edges, vocab, maxRamBytes);
}

interface NodeLabel {
  entityId: string;
  canonicalName: string;
}

interface LazyNodeArrays {
  strictDegree: Int32Array;
  linkDegree: Int32Array;
  hubClasses: Uint8Array;
}

interface NameFile {
  numNodes: number;
  readDegrees: () => Promise<LazyNodeArrays>;
  /** Where these IDs stand in the graph. An ID that is not in it is left out. */
  locate: (entityIds: readonly string[]) => Promise<Map<string, number>>;
  readLabels: (indices: Iterable<number>) => Promise<Map<number, NodeLabel>>;
}

async function openNameFile(
  pin: PublicationArtifactPin,
  origin: string,
  options: ClientRequestOptions
): Promise<NameFile> {
  const first = await openRangeParquet(pin, origin, {
    ...options,
    maxRangeBudgetBytes: LABEL_BUDGET_BYTES,
    label: 'graph_nodes(range)',
  });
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
    numNodes: pin.rows,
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
          const row = await file.readRow(idx, ['node_idx', 'entity_id', 'canonical_name']);
          const entityId = String(row?.entity_id ?? '');
          if (Number(row?.node_idx) !== idx || !entityId) {
            throw new SpicyEntitiesClientError(
              `graph_nodes(range): row ${idx} does not hold node ${idx}`,
              'integrity'
            );
          }
          labels.set(idx, { entityId, canonicalName: String(row?.canonical_name ?? '') || entityId });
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

function sessionWithoutNames(
  names: NameFile,
  degrees: LazyNodeArrays,
  edges: readonly GraphTopologyRow[],
  vocab: readonly string[],
  maxRamBytes: number
): GraphSession {
  const { numNodes } = names;
  const graph = connectGraphNodes(
    {
      numNodes,
      ...degrees,
      // An ID's prefix says what kind of name it is, so the result fills this in with the ID.
      entityKinds: new Int8Array(numNodes).fill(1),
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
      for (const [id, idx] of await names.locate(unknown)) located.set(id, idx);
    }
    return { ...graph, entityToIdx: located };
  };

  return {
    graph,
    async findPaths(options) {
      const result = findShortestPaths(
        await graphKnowing([options.srcEntityId, options.dstEntityId]),
        options
      );
      const labels = await names.readLabels(
        result.paths.filter((path) => path.hops > 0).flatMap((path) => path.nodeIndices)
      );
      return nameThePaths(result, labels);
    },
    async egoNetwork(options) {
      const result = extractEgoNetwork(await graphKnowing([options.entityId]), options);
      if (!result.found) return result;
      const labels = await names.readLabels(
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
