import type { Attribution } from '../../types/recordEvidence.ts';
import { attributionOf, isPublicRecord } from './publicRecords.ts';
import { relationshipGroupOf } from '../../data/connectionGroups.ts';
import {
  CONDUIT_HUB_CLASS_CODES,
  CONDUIT_HUB_CLASS_FROM_CODE,
  FLAG_ASSUMED_OPEN,
  FLAG_CONFLICT,
  FLAG_CYCLE_QUARANTINED,
  FLAG_IS_CURRENT,
  FLAG_IS_LINK,
  FLAG_IS_STRICT_LINK,
  FLAG_RESERVED_BIT7,
  FLAG_SOURCE_CONFLICT,
  HARD_NEVER_TRAVERSE_MASK,
  RELATIONSHIP_FAMILIES,
  RELATIONSHIP_FAMILY_PREDICATES,
} from '../../data/spicyEntitiesMeta.ts';
import type {
  BuildCsrOptions,
  ConduitHubClass,
  CsrGraphIndex,
  GraphNodeRow,
  PublicationV2Manifest,
  GraphTopologyRow,
  NodeSearchHit,
  RelationshipFamily,
  RelationshipGroup,
  SpicyEntityKind,
} from '../../types/spicyEntities.ts';

/** Holds any single kind of connection, but not all kinds together. */
export const MAX_GRAPH_RAM_BYTES = 128 * 1024 * 1024;
/** Eager JS string heap ceiling: above this, keep only typed arrays in RAM and read result names lazily. */
export const MAX_EAGER_NAME_RAM_BYTES = 48 * 1024 * 1024;
/** Conservative per-node JS string + Map entry estimate matching `buildNodeTable`'s `(eid + cname) * 2 + 64`. */
export const ESTIMATED_BYTES_PER_NODE_STRING = 160;
export const DEFAULT_TIER1_HUB_CAP = 250;
export const DEFAULT_TIER2_HUB_CAP = 5000;
export const DEFAULT_MAX_HOPS = 6;
export const DEFAULT_MAX_PATHS = 5;

export function encodeConduitHubClass(raw: unknown): number {
  if (raw == null) return 0;
  const norm = String(raw).trim().toLowerCase();
  if (!norm || !Object.hasOwn(CONDUIT_HUB_CLASS_CODES, norm)) return 0;
  return CONDUIT_HUB_CLASS_CODES[norm as ConduitHubClass];
}

export function decodeConduitHubClass(code: number): ConduitHubClass | null {
  return CONDUIT_HUB_CLASS_FROM_CODE[code] ?? null;
}

export function isConduitHubClass(code: number): boolean {
  return code > 0 && code < CONDUIT_HUB_CLASS_FROM_CODE.length;
}

export class GraphValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GraphValidationError';
  }
}

export function classifyRelationshipFamily(relType: string): RelationshipFamily | 'other' {
  const norm = relType.trim().toLowerCase();
  for (const family of RELATIONSHIP_FAMILIES) {
    if (RELATIONSHIP_FAMILY_PREDICATES[family.id].has(norm)) return family.id;
  }
  if (norm.startsWith('fara_') || norm.startsWith('lobby')) return 'lobbying_fara';
  if (
    norm.includes('sanction') ||
    norm.includes('exclusion') ||
    norm.includes('excluded') ||
    norm.includes('debar') ||
    norm.includes('ofac') ||
    norm.includes('enforcement')
  ) {
    return 'sanctions_exclusions';
  }
  if (
    norm.includes('owner') ||
    norm.includes('parent') ||
    norm.includes('subsidiary') ||
    norm.includes('chow')
  ) {
    return 'ownership_control';
  }
  if (
    norm.includes('director') ||
    norm.includes('officer') ||
    norm.includes('manager') ||
    norm.includes('fiduciary') ||
    norm.includes('trustee') ||
    norm.includes('chair')
  ) {
    return 'boards_leadership';
  }
  return 'other';
}

/**
 * Validate a `graph_topology.parquet` `flags` uint8 byte against the exact SpicyEntities bitmask contract.
 */
export function validateEdgeFlags(flags: number): void {
  if (!Number.isInteger(flags) || flags < 0 || flags > 255) {
    throw new GraphValidationError(`Invalid edge flags value: ${String(flags)}`);
  }
  if ((flags & FLAG_RESERVED_BIT7) !== 0) {
    throw new GraphValidationError(`Reserved bit 7 is set in edge flags (${flags})`);
  }
  const hasCurrent = (flags & FLAG_IS_CURRENT) !== 0;
  const hasAssumed = (flags & FLAG_ASSUMED_OPEN) !== 0;
  const hasSrcOrCyc = (flags & (FLAG_SOURCE_CONFLICT | FLAG_CYCLE_QUARANTINED)) !== 0;
  const hasConflict = (flags & FLAG_CONFLICT) !== 0;
  const hasLink = (flags & FLAG_IS_LINK) !== 0;
  const hasStrict = (flags & FLAG_IS_STRICT_LINK) !== 0;

  if (hasConflict !== hasSrcOrCyc) {
    throw new GraphValidationError(
      `Bitmask invariant violated (${flags}): bit 4 (conflict) must match bit 2 | bit 3`
    );
  }
  if (hasLink !== (hasCurrent && !hasConflict)) {
    throw new GraphValidationError(
      `Bitmask invariant violated (${flags}): bit 5 (is_link) must match bit 0 && !bit 4`
    );
  }
  if (hasStrict !== (hasLink && !hasAssumed)) {
    throw new GraphValidationError(
      `Bitmask invariant violated (${flags}): bit 6 (strict_link) must match bit 5 && !bit 1`
    );
  }
}

/**
 * Defense-in-depth runtime predicate: NEVER traverses conflict (16), cycle_quarantined (8),
 * source_conflict (4), or reserved bit 7 (128).
 */
export function isEdgeTraversable(flags: number, includeAssumedOpen: boolean): boolean {
  if ((flags & HARD_NEVER_TRAVERSE_MASK) !== 0) return false;
  if (includeAssumedOpen) {
    return (flags & FLAG_IS_LINK) !== 0;
  }
  if ((flags & FLAG_ASSUMED_OPEN) !== 0) return false;
  return (flags & FLAG_IS_STRICT_LINK) !== 0;
}

function asNonNegInt(value: unknown, label: string): number {
  if (typeof value === 'bigint') {
    const num = Number(value);
    if (!Number.isSafeInteger(num) || num < 0) {
      throw new GraphValidationError(`${label}: out-of-range integer ${value}`);
    }
    return num;
  }
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new GraphValidationError(`${label}: expected non-negative safe integer, got ${String(value)}`);
  }
  return value;
}

function sortNodeAdjacencySlice(
  start: number,
  end: number,
  adjNeighbor: Int32Array,
  adjEdgeIdx: Int32Array,
  adjRelTypeId: Int16Array,
  adjDir: Int8Array,
  adjFlags: Uint8Array
): void {
  const len = end - start;
  if (len <= 1) return;
  if (len <= 32) {
    for (let i = start + 1; i < end; i++) {
      const nb = adjNeighbor[i];
      const eidx = adjEdgeIdx[i];
      const rtid = adjRelTypeId[i];
      const dir = adjDir[i];
      const flg = adjFlags[i];
      let j = i - 1;
      while (j >= start && (adjNeighbor[j] > nb || (adjNeighbor[j] === nb && adjEdgeIdx[j] > eidx))) {
        adjNeighbor[j + 1] = adjNeighbor[j];
        adjEdgeIdx[j + 1] = adjEdgeIdx[j];
        adjRelTypeId[j + 1] = adjRelTypeId[j];
        adjDir[j + 1] = adjDir[j];
        adjFlags[j + 1] = adjFlags[j];
        j--;
      }
      adjNeighbor[j + 1] = nb;
      adjEdgeIdx[j + 1] = eidx;
      adjRelTypeId[j + 1] = rtid;
      adjDir[j + 1] = dir;
      adjFlags[j + 1] = flg;
    }
    return;
  }
  const order = Array.from({ length: len }, (_, k) => k);
  order.sort((a, b) => {
    const da = adjNeighbor[start + a] - adjNeighbor[start + b];
    return da !== 0 ? da : adjEdgeIdx[start + a] - adjEdgeIdx[start + b];
  });
  const tmpNb = new Int32Array(len);
  const tmpEdge = new Int32Array(len);
  const tmpRel = new Int16Array(len);
  const tmpDir = new Int8Array(len);
  const tmpFlg = new Uint8Array(len);
  for (let k = 0; k < len; k++) {
    const srcPos = start + order[k];
    tmpNb[k] = adjNeighbor[srcPos];
    tmpEdge[k] = adjEdgeIdx[srcPos];
    tmpRel[k] = adjRelTypeId[srcPos];
    tmpDir[k] = adjDir[srcPos];
    tmpFlg[k] = adjFlags[srcPos];
  }
  adjNeighbor.set(tmpNb, start);
  adjEdgeIdx.set(tmpEdge, start);
  adjRelTypeId.set(tmpRel, start);
  adjDir.set(tmpDir, start);
  adjFlags.set(tmpFlg, start);
}

/** What a graph knows about its names, apart from how they connect. */
export type GraphNodeTable = Pick<
  CsrGraphIndex,
  'numNodes' | 'strictDegree' | 'linkDegree' | 'entityKinds' | 'hubClasses' | 'nodeCredits' | 'entityIds' | 'canonicalNames' | 'entityToIdx'
> & { stringBytes: number };

/** The connections of a graph as columns, so that millions of them need no object each. */
export interface EdgeColumns {
  readonly length: number;
  readonly edge_idx: Int32Array;
  readonly src_idx: Int32Array;
  readonly dst_idx: Int32Array;
  readonly rel_type_id: Uint16Array;
  readonly flags: Uint16Array;
}

export const EDGE_COLUMN_NAMES = ['edge_idx', 'src_idx', 'dst_idx', 'rel_type_id', 'flags'] as const;
export type EdgeColumnName = (typeof EDGE_COLUMN_NAMES)[number];

export function createEdgeColumns(length: number): EdgeColumns {
  return {
    length,
    edge_idx: new Int32Array(length),
    src_idx: new Int32Array(length),
    dst_idx: new Int32Array(length),
    rel_type_id: new Uint16Array(length),
    flags: new Uint16Array(length),
  };
}

/** Store one value, refusing a number that the column can't hold exactly. */
export function setEdgeValue(edges: EdgeColumns, column: EdgeColumnName, row: number, value: unknown): void {
  const number = asNonNegInt(value, `edges[${row}].${column}`);
  edges[column][row] = number;
  if (edges[column][row] !== number) {
    throw new GraphValidationError(`edges[${row}].${column}: ${number} is out of range`);
  }
}

function edgeColumnsOf(rows: readonly GraphTopologyRow[]): EdgeColumns {
  const edges = createEdgeColumns(rows.length);
  rows.forEach((row, i) => {
    if (!isPublicRecord(row)) throw new GraphValidationError('Restricted graph edge');
    for (const column of EDGE_COLUMN_NAMES) setEdgeValue(edges, column, i, row[column]);
  });
  return edges;
}

/** Whether any search can follow this connection. Past and disputed ones are only listed on pages. */
export function isSearchableEdge(edges: EdgeColumns, i: number): boolean {
  return edges.src_idx[i] !== edges.dst_idx[i] && isEdgeTraversable(edges.flags[i], true);
}

/** Memory a graph's number arrays need: 14 bytes a node (including hub class), and 12 for each end of an edge. */
export function graphArrayBytes(numNodes: number, numEdges: number): number {
  return (numNodes + 1) * 4 + numNodes * 10 + numEdges * 2 * 12;
}

/** Estimated JS heap bytes needed to keep all node IDs and canonical names eagerly in RAM. */
export function estimatedNodeStringBytes(numNodes: number): number {
  return numNodes * ESTIMATED_BYTES_PER_NODE_STRING;
}

/**
 * Build a compact typed-array undirected CSR index from decoded `graph_nodes` and `graph_topology` rows.
 */
export function buildCsrGraph(
  nodes: readonly GraphNodeRow[],
  edges: readonly GraphTopologyRow[],
  relTypeVocab: readonly string[],
  options: BuildCsrOptions = {}
): CsrGraphIndex {
  return connectGraphNodes(buildNodeTable(nodes), edgeColumnsOf(edges), relTypeVocab, options);
}

export function buildNodeTable(
  nodes: readonly GraphNodeRow[],
  attrGroups?: PublicationV2Manifest['attrGroups']
): GraphNodeTable {
  const numNodes = nodes.length;

  const entityIds = new Array<string>(numNodes);
  const canonicalNames = new Array<string>(numNodes);
  const entityKinds = new Int8Array(numNodes);
  const strictDegree = new Int32Array(numNodes);
  const linkDegree = new Int32Array(numNodes);
  const hubClasses = new Uint8Array(numNodes);
  const entityToIdx = new Map<string, number>();
  const nodeCredits = new Map<number, Attribution>();

  let stringBytes = 0;
  for (let i = 0; i < numNodes; i++) {
    const row = nodes[i];
    if (!isPublicRecord(row)) throw new GraphValidationError('Restricted graph node');
    const credit = attributionOf(row, attrGroups);
    if (credit) nodeCredits.set(i, credit);
    const idx = asNonNegInt(row.node_idx, `nodes[${i}].node_idx`);
    if (idx !== i) {
      throw new GraphValidationError(
        `graph_nodes must be densely indexed 0..N-1 (row ${i} had node_idx=${idx})`
      );
    }
    const eid = String(row.entity_id ?? '').trim();
    if (!eid) throw new GraphValidationError(`graph_nodes[${i}] missing entity_id`);
    if (entityToIdx.has(eid)) {
      throw new GraphValidationError(`Duplicate entity_id in graph_nodes: ${eid}`);
    }
    const cname = String(row.canonical_name ?? '');
    entityIds[i] = eid;
    canonicalNames[i] = cname;
    entityKinds[i] = Number(row.entity_kind ?? 1);
    strictDegree[i] = asNonNegInt(row.strict_degree, `nodes[${i}].strict_degree`);
    linkDegree[i] = asNonNegInt(row.link_degree, `nodes[${i}].link_degree`);
    hubClasses[i] = encodeConduitHubClass(row.hub_class);
    entityToIdx.set(eid, i);
    stringBytes += (eid.length + cname.length) * 2 + 64;
  }
  return {
    numNodes,
    strictDegree,
    linkDegree,
    entityKinds,
    hubClasses,
    ...(nodeCredits.size && { nodeCredits }),
    entityIds,
    canonicalNames,
    entityToIdx,
    stringBytes,
  };
}

/** Add the connections to a table of names. */
export function connectGraphNodes(
  nodeTable: GraphNodeTable,
  edges: EdgeColumns,
  relTypeVocab: readonly string[],
  options: BuildCsrOptions = {}
): CsrGraphIndex {
  const strictValidation = options.strictValidation ?? true;
  const maxRamBytes = options.maxRamBytes ?? MAX_GRAPH_RAM_BYTES;
  const { stringBytes, ...names } = nodeTable;
  const { numNodes } = names;

  const counts = new Int32Array(numNodes);
  let validUndirectedPairs = 0;
  for (let i = 0; i < edges.length; i++) {
    const flags = edges.flags[i];
    if (strictValidation) validateEdgeFlags(flags);
    else if ((flags & FLAG_RESERVED_BIT7) !== 0) {
      throw new GraphValidationError(`Reserved bit 7 is set in edge flags (${flags})`);
    }
    const src = edges.src_idx[i];
    const dst = edges.dst_idx[i];
    if (src >= numNodes || dst >= numNodes) {
      throw new GraphValidationError(
        `Edge ${i} endpoint out of bounds: (${src}, ${dst}) vs numNodes=${numNodes}`
      );
    }
    const relId = edges.rel_type_id[i];
    if (relId >= relTypeVocab.length) {
      throw new GraphValidationError(
        `Edge ${i} rel_type_id ${relId} exceeds relTypeVocab length ${relTypeVocab.length}`
      );
    }
    if (!isSearchableEdge(edges, i)) continue;
    counts[src]++;
    counts[dst]++;
    validUndirectedPairs++;
  }

  const totalAdjEntries = validUndirectedPairs * 2;
  const estimatedBytes = graphArrayBytes(numNodes, validUndirectedPairs) + stringBytes;
  if (estimatedBytes > maxRamBytes) {
    throw new GraphValidationError(
      `CSR shard memory footprint (${(estimatedBytes / (1024 * 1024)).toFixed(1)} MiB) exceeds browser limit (${(maxRamBytes / (1024 * 1024)).toFixed(1)} MiB)`
    );
  }

  const adjOffset = new Int32Array(numNodes + 1);
  for (let i = 0; i < numNodes; i++) adjOffset[i + 1] = adjOffset[i] + counts[i];

  const adjNeighbor = new Int32Array(totalAdjEntries);
  const adjEdgeIdx = new Int32Array(totalAdjEntries);
  const adjRelTypeId = new Int16Array(totalAdjEntries);
  const adjDir = new Int8Array(totalAdjEntries);
  const adjFlags = new Uint8Array(totalAdjEntries);

  const cursor = new Int32Array(adjOffset.subarray(0, numNodes));
  for (let i = 0; i < edges.length; i++) {
    if (!isSearchableEdge(edges, i)) continue;
    const src = edges.src_idx[i];
    const dst = edges.dst_idx[i];
    const edgeIdx = edges.edge_idx[i];
    const relId = edges.rel_type_id[i];
    const flags = edges.flags[i];

    const posS = cursor[src]++;
    adjNeighbor[posS] = dst;
    adjEdgeIdx[posS] = edgeIdx;
    adjRelTypeId[posS] = relId;
    adjDir[posS] = 1;
    adjFlags[posS] = flags;

    const posD = cursor[dst]++;
    adjNeighbor[posD] = src;
    adjEdgeIdx[posD] = edgeIdx;
    adjRelTypeId[posD] = relId;
    adjDir[posD] = -1;
    adjFlags[posD] = flags;
  }

  for (let u = 0; u < numNodes; u++) {
    sortNodeAdjacencySlice(
      adjOffset[u],
      adjOffset[u + 1],
      adjNeighbor,
      adjEdgeIdx,
      adjRelTypeId,
      adjDir,
      adjFlags
    );
  }

  return {
    ...names,
    numDirectedEdges: edges.length,
    adjOffset,
    adjNeighbor,
    adjEdgeIdx,
    adjRelTypeId,
    adjDir,
    adjFlags,
    relTypeVocab: [...relTypeVocab],
    estimatedBytes,
  };
}

export function buildAllowedRelTypeBitset(
  relTypeVocab: readonly string[],
  families: readonly RelationshipFamily[] = [],
  groups: readonly RelationshipGroup[] = []
): Uint8Array | null {
  if (families.length === 0 && groups.length === 0) return null;
  const allowed = new Uint8Array(relTypeVocab.length);
  for (let i = 0; i < relTypeVocab.length; i++) {
    const family = classifyRelationshipFamily(relTypeVocab[i]);
    const group = relationshipGroupOf(relTypeVocab[i])?.id;
    const isInFamily = families.length === 0 || (family !== 'other' && families.includes(family));
    const isInGroup = groups.length === 0 || (group !== undefined && groups.includes(group));
    if (isInFamily && isInGroup) allowed[i] = 1;
  }
  return allowed;
}

export function forEachValidNeighbor(
  graph: CsrGraphIndex,
  u: number,
  includeAssumedOpen: boolean,
  allowedRelTypes: Uint8Array | null,
  visit: (nb: number, edgeIdx: number, relTypeId: number, dir: 1 | -1, flags: number) => void
): void {
  const start = graph.adjOffset[u];
  const end = graph.adjOffset[u + 1];
  const { adjNeighbor, adjEdgeIdx, adjRelTypeId, adjDir, adjFlags } = graph;
  let lastV = -1;
  for (let pos = start; pos < end; pos++) {
    const flags = adjFlags[pos];
    if (!isEdgeTraversable(flags, includeAssumedOpen)) continue;
    const relTypeId = adjRelTypeId[pos];
    if (allowedRelTypes !== null && allowedRelTypes[relTypeId] === 0) continue;
    const nb = adjNeighbor[pos];
    if (nb === lastV) continue;
    lastV = nb;
    visit(nb, adjEdgeIdx[pos], relTypeId, adjDir[pos] as 1 | -1, flags);
  }
}

export function entityKindFromCode(code: number, entityId: string): SpicyEntityKind {
  if (entityId.startsWith('gov_unit:') || code === 2) return 'government_unit';
  if (entityId.startsWith('person:') || entityId.startsWith('ref_person:') || code === 0) return 'person';
  return 'organization';
}

export function searchEntityCsrNodes(
  graph: CsrGraphIndex,
  query: string,
  limit = 12
): NodeSearchHit[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed || limit <= 0) return [];
  const exactIdIdx = graph.entityToIdx.get(query.trim());
  const scored: { idx: number; score: number }[] = [];

  for (let i = 0; i < graph.numNodes; i++) {
    const eid = graph.entityIds[i];
    const nameLower = graph.canonicalNames[i].toLowerCase();
    const idLower = eid.toLowerCase();
    let score = 0;
    if (i === exactIdIdx || idLower === trimmed) score = 1000;
    else if (nameLower === trimmed) score = 900;
    else if (nameLower.startsWith(trimmed)) score = 700;
    else if (idLower.startsWith(trimmed)) score = 650;
    else {
      const pos = nameLower.indexOf(trimmed);
      if (pos < 0) continue;
      score = pos === 0 || nameLower[pos - 1] === ' ' ? 500 : 300;
    }
    score += Math.min(50, Math.log2(Math.max(graph.strictDegree[i], 1)) * 6);
    scored.push({ idx: i, score });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return graph.canonicalNames[a.idx].localeCompare(graph.canonicalNames[b.idx]);
  });

  return scored.slice(0, limit).map(({ idx }) => {
    const entityId = graph.entityIds[idx];
    return {
      entityId,
      canonicalName: graph.canonicalNames[idx] || entityId,
      entityKind: entityKindFromCode(graph.entityKinds[idx], entityId),
      isTier2Ref: entityId.startsWith('ref_org:') || entityId.startsWith('ref_person:'),
      strictDegree: graph.strictDegree[idx],
      linkDegree: graph.linkDegree[idx],
    };
  });
}

export function buildEntitiesGraphWorkerUrl(
  workerBaseUrl: string,
  relativeArtifactPath: string
): string {
  const base = new URL(workerBaseUrl);
  if (
    base.protocol !== 'https:' &&
    !(base.protocol === 'http:' && (base.hostname === '127.0.0.1' || base.hostname === 'localhost'))
  ) {
    throw new GraphValidationError('Entities graph worker URL must use HTTPS.');
  }
  const cleanRel = relativeArtifactPath.replace(/^\/+/, '');
  if (!cleanRel || cleanRel.includes('..') || cleanRel.includes('\\') || cleanRel.includes('\0')) {
    throw new GraphValidationError(`Unsafe relative artifact path: ${relativeArtifactPath}`);
  }
  const normalizedBase = base.href.endsWith('/') ? base.href : `${base.href}/`;
  const resolved = new URL(cleanRel, normalizedBase);
  if (resolved.origin !== base.origin) {
    throw new GraphValidationError('Resolved worker artifact URL escaped worker origin.');
  }
  return resolved.href;
}
