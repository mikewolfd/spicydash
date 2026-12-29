/**
 * Browser loader and graph algorithms for `csr-slim-v1` (`CSSM0001`, `<= 48 MiB` RAM).
 *
 * Index-based searches only. The current bit cannot tell whether a filing
 * omitted its end date. Entity-ID searches use graphSession's Parquet loader.
 * Uses native `DecompressionStream('gzip')`, opposing-end BiBFS over one `Uint32Array(N)` queue,
 * and multi-edge depth-<=6 pruned-tree LCA. Zero WASM dependencies.
 */
import type {
  ClientRequestOptions,
  CsrSlimArtifactsPin,
  RelationshipFamily,
} from '../../types/spicyEntities.ts';
import { fetchStrictBytes, SpicyEntitiesClientError } from './transport.ts';

export const CSR_SLIM_MAGIC = 'CSSM0001';
export const CSR_SLIM_SCHEMA_VERSION = 'csr-slim-v1';
export const MAX_CSR_SLIM_RAM_BYTES = 48 * 1024 * 1024;
export const MAX_CSR_SLIM_GZIP_BYTES = 48 * 1024 * 1024;
const MAX_NODE_ID_SHARD_BYTES = 4 * 1024 * 1024;

export const CSR_SLIM_HUB_CLASS = {
  NONE: 0,
  DAF_CONDUIT: 1,
  GOV_CHAMBER: 2,
  REGISTERED_AGENT: 3,
  FUND_CUSTODIAN: 4,
} as const;

export interface CsrSlimHeader {
  schema_version: string;
  release_id: string;
  contract_sha256: string;
  node_count: number;
  half_edge_count: number;
  attr_groups: Record<string, string[]>;
  attribution_source_ids: string[];
  node_id_shard_count: number;
  node_id_shard_size: number;
}

export interface CsrSlimGraph {
  header: CsrSlimHeader;
  nodeCount: number;
  halfEdgeCount: number;
  offsets: Uint32Array;
  neighbors: Uint32Array;
  edgeMeta: Uint16Array;
  nodeHubClass: Uint8Array;
  rawBytes: number;
  estimatedBrowserRamBytes: number;
}

export interface DecodedCsrSlimEdgeMeta {
  familyCode: number;
  direction: 'out' | 'in';
  isCurrent: boolean;
  isCcByNc: boolean;
  attrGroupId: number;
}

export interface CsrSlimPathHop {
  from: number;
  to: number;
  meta: number;
  familyCode: number;
  direction: 'out' | 'in';
  isCurrent: boolean;
  isCcByNc: boolean;
  attrGroupId: number;
}

export interface CsrSlimAttributionSummary {
  attrGroupId: number;
  isCcByNc: boolean;
  familyCode: number;
}

export interface CsrSlimBiBfsOptions {
  maxHops?: number;
  currentOnly?: boolean;
  allowedFamilies?: readonly number[];
  hubDegreeCap?: number;
  blockConduits?: boolean;
}

export interface CsrSlimBiBfsResult {
  nodes: number[];
  hops: CsrSlimPathHop[];
  attributions: CsrSlimAttributionSummary[];
}

export interface CsrSlimSharedAncestorOptions {
  maxDepth?: number;
  currentOnly?: boolean;
  allowedFamilies?: readonly number[];
  ancestorDirection?: 'in' | 'out' | 'both';
  hubDegreeCap?: number;
  blockConduits?: boolean;
}

export interface CsrSlimSharedAncestorResult {
  ancestorIdx: number;
  depthFromA: number;
  depthFromB: number;
  edgesFromA: CsrSlimPathHop[];
  edgesFromB: CsrSlimPathHop[];
  attributions: CsrSlimAttributionSummary[];
}

export function decodeCsrSlimEdgeMeta(meta: number): DecodedCsrSlimEdgeMeta {
  return {
    familyCode: meta & 0x3f,
    direction: ((meta >>> 6) & 0x1) === 0 ? 'out' : 'in',
    isCurrent: ((meta >>> 7) & 0x1) === 1,
    isCcByNc: ((meta >>> 8) & 0x1) === 1,
    attrGroupId: (meta >>> 9) & 0x7f,
  };
}

export function estimateCsrSlimRamBytes(rawBytes: number, nodeCount: number): number {
  return rawBytes + 12 * nodeCount;
}

export function csrSlimFitsInBrowser(
  pin: CsrSlimArtifactsPin | undefined,
  maxRamBytes: number = MAX_CSR_SLIM_RAM_BYTES
): boolean {
  if (!pin) return false;
  return pin.artifact.bytes <= MAX_CSR_SLIM_GZIP_BYTES && pin.artifact.bytes <= maxRamBytes;
}

export function shardLocationForCsrSlimNode(
  header: CsrSlimHeader,
  nodeIdx: number
): { shardIndex: number; localOffset: number; shardFile: string } {
  const shardSize = header.node_id_shard_size;
  if (shardSize <= 0 || nodeIdx < 0 || nodeIdx >= header.node_count) {
    throw new RangeError(`Invalid nodeIdx ${nodeIdx} for node_count=${header.node_count}`);
  }
  const shardIndex = Math.floor(nodeIdx / shardSize);
  const localOffset = nodeIdx % shardSize;
  const shardFile = `shard_${String(shardIndex).padStart(4, '0')}.ids.gz`;
  return { shardIndex, localOffset, shardFile };
}

export function parseCsrSlim(
  buffer: ArrayBuffer,
  maxRamBytes: number = MAX_CSR_SLIM_RAM_BYTES
): CsrSlimGraph {
  if (buffer.byteLength < 12) {
    throw new SpicyEntitiesClientError('csr-slim-v1 buffer truncated', 'integrity');
  }
  const bytes = new Uint8Array(buffer);
  const magic = new TextDecoder().decode(bytes.subarray(0, 8));
  if (magic !== CSR_SLIM_MAGIC) {
    throw new SpicyEntitiesClientError(`Invalid csr-slim-v1 magic: ${magic}`, 'integrity');
  }
  const view = new DataView(buffer);
  const headerLen = view.getUint32(8, true);
  const headerEnd = 12 + headerLen;
  if (headerEnd > buffer.byteLength) {
    throw new SpicyEntitiesClientError('csr-slim-v1 header extends past end of buffer', 'integrity');
  }
  let header: CsrSlimHeader;
  try {
    header = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(12, headerEnd))
    ) as CsrSlimHeader;
  } catch (err) {
    throw new SpicyEntitiesClientError(
      `csr-slim-v1 header JSON invalid: ${err instanceof Error ? err.message : String(err)}`,
      'integrity'
    );
  }
  if (header.schema_version !== CSR_SLIM_SCHEMA_VERSION) {
    throw new SpicyEntitiesClientError(
      `Unexpected csr-slim schema_version: ${header.schema_version}`,
      'integrity'
    );
  }

  const nodeCount = header.node_count;
  const halfEdgeCount = header.half_edge_count;
  if (!Number.isSafeInteger(nodeCount) || nodeCount < 0 || !Number.isSafeInteger(halfEdgeCount) || halfEdgeCount < 0) {
    throw new SpicyEntitiesClientError('csr-slim-v1 invalid node/edge count', 'integrity');
  }

  const padLen = (4 - (headerEnd % 4)) % 4;
  let offset = headerEnd + padLen;
  const expectedTotal =
    offset + 4 * (nodeCount + 1) + 4 * halfEdgeCount + 2 * halfEdgeCount + nodeCount;
  if (expectedTotal !== buffer.byteLength) {
    throw new SpicyEntitiesClientError(
      `csr-slim-v1 length mismatch: expected ${expectedTotal}, buffer ${buffer.byteLength}`,
      'integrity'
    );
  }

  const offsets = new Uint32Array(buffer, offset, nodeCount + 1);
  offset += 4 * (nodeCount + 1);
  const neighbors = new Uint32Array(buffer, offset, halfEdgeCount);
  offset += 4 * halfEdgeCount;
  const edgeMeta = new Uint16Array(buffer, offset, halfEdgeCount);
  offset += 2 * halfEdgeCount;
  const nodeHubClass = new Uint8Array(buffer, offset, nodeCount);

  const estimatedBrowserRamBytes = estimateCsrSlimRamBytes(buffer.byteLength, nodeCount);
  if (estimatedBrowserRamBytes > maxRamBytes) {
    throw new SpicyEntitiesClientError(
      `csr-slim-v1 browser RAM ${estimatedBrowserRamBytes} B exceeds budget ${maxRamBytes} B`,
      'range_unavailable'
    );
  }

  return {
    header,
    nodeCount,
    halfEdgeCount,
    offsets,
    neighbors,
    edgeMeta,
    nodeHubClass,
    rawBytes: buffer.byteLength,
    estimatedBrowserRamBytes,
  };
}

async function gunzipToBuffer(
  compressed: ArrayBuffer | Uint8Array,
  maxBytes: number,
  label: string
): Promise<ArrayBuffer> {
  const input = compressed instanceof Uint8Array ? compressed : new Uint8Array(compressed);
  const copy = new Uint8Array(input.byteLength);
  copy.set(input);
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream('gzip'));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new SpicyEntitiesClientError(
          `${label}: decompressed payload exceeded ${maxBytes} B budget`,
          'range_unavailable'
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(total);
  let pos = 0;
  for (const chunk of chunks) {
    out.set(chunk, pos);
    pos += chunk.byteLength;
  }
  return out.buffer;
}

export async function decompressGzipCsrSlim(
  compressed: ArrayBuffer | Uint8Array,
  maxRamBytes: number = MAX_CSR_SLIM_RAM_BYTES
): Promise<CsrSlimGraph> {
  const rawBuffer = await gunzipToBuffer(compressed, maxRamBytes, 'csr-slim-v1');
  return parseCsrSlim(rawBuffer, maxRamBytes);
}

/** Downloads and verifies a pinned `csr-slim-v1` gzip artifact via strict same-origin fetch. */
export async function fetchCsrSlimGraph(
  pin: CsrSlimArtifactsPin,
  expectedOrigin: string,
  options: ClientRequestOptions & { maxRamBytes?: number } = {}
): Promise<CsrSlimGraph> {
  const maxRamBytes = Math.min(options.maxRamBytes ?? MAX_CSR_SLIM_RAM_BYTES, MAX_CSR_SLIM_RAM_BYTES);
  const bytes = await fetchStrictBytes(pin.artifact.url, {
    fetchImpl: options.fetchImpl,
    signal: options.signal,
    maxBytes: Math.min(MAX_CSR_SLIM_GZIP_BYTES, maxRamBytes),
    expectedOrigin,
    expectedSha256: pin.artifact.sha256,
    allowLocalHttp: options.allowLocalHttp,
    label: 'csr-slim-v1',
  });
  return decompressGzipCsrSlim(bytes, maxRamBytes);
}

/** Hydrates one node ID from its gzipped `shard_XXXX.ids.gz` file (plain newline-delimited UTF-8). */
export async function fetchCsrSlimNodeId(
  header: CsrSlimHeader,
  baseUrl: string,
  prefix: string,
  expectedOrigin: string,
  nodeIdx: number,
  options: ClientRequestOptions = {}
): Promise<string> {
  const { shardFile, localOffset } = shardLocationForCsrSlimNode(header, nodeIdx);
  const url = `${baseUrl.replace(/\/+$/, '')}/${prefix.replace(/^\/+|\/+$/g, '')}/${shardFile}`;
  const compressed = await fetchStrictBytes(url, {
    fetchImpl: options.fetchImpl,
    signal: options.signal,
    maxBytes: MAX_NODE_ID_SHARD_BYTES,
    expectedOrigin,
    allowLocalHttp: options.allowLocalHttp,
    label: shardFile,
  });
  const raw = await gunzipToBuffer(compressed, MAX_NODE_ID_SHARD_BYTES, shardFile);
  const lines = new TextDecoder('utf-8', { fatal: true }).decode(raw).split(/\r?\n/);
  const value = lines[localOffset]?.trim() ?? '';
  if (!value) {
    throw new SpicyEntitiesClientError(`${shardFile}: missing node ID at offset ${localOffset}`, 'integrity');
  }
  return value;
}

function makeFamilyMask(allowedFamilies?: readonly number[]): Uint8Array | null {
  if (!allowedFamilies || allowedFamilies.length === 0) return null;
  const table = new Uint8Array(64);
  for (const code of allowedFamilies) {
    if (Number.isInteger(code) && code >= 0 && code < 64) table[code] = 1;
  }
  return table;
}

function edgeMatchesFilter(meta: number, currentOnly: boolean, familyMask: Uint8Array | null): boolean {
  if (currentOnly && ((meta >>> 7) & 0x1) === 0) return false;
  if (familyMask !== null && familyMask[meta & 0x3f] === 0) return false;
  return true;
}

function toHop(from: number, to: number, meta: number): CsrSlimPathHop {
  return { from, to, meta, ...decodeCsrSlimEdgeMeta(meta) };
}

function dedupeAttributions(hops: readonly CsrSlimPathHop[]): CsrSlimAttributionSummary[] {
  const seen = new Set<string>();
  const out: CsrSlimAttributionSummary[] = [];
  for (const h of hops) {
    const key = `${h.attrGroupId}:${h.isCcByNc ? 1 : 0}:${h.familyCode}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ attrGroupId: h.attrGroupId, isCcByNc: h.isCcByNc, familyCode: h.familyCode });
  }
  return out;
}

/**
 * Opposing-end BiBFS over a single `Uint32Array(N)` queue.
 * Forward frontier grows from index 0 rightward; backward frontier grows from N-1 leftward.
 * Blocks intermediate conduits and over-cap hubs while allowing endpoint arrival/departure.
 */
export function biBfsShortestPath(
  graph: CsrSlimGraph,
  startIdx: number,
  targetIdx: number,
  options: CsrSlimBiBfsOptions = {}
): CsrSlimBiBfsResult | null {
  const n = graph.nodeCount;
  if (startIdx < 0 || startIdx >= n || targetIdx < 0 || targetIdx >= n) return null;
  if (startIdx === targetIdx) return { nodes: [startIdx], hops: [], attributions: [] };

  const maxHops = Math.min(6, Math.max(0, options.maxHops ?? 6));
  const currentOnly = options.currentOnly ?? false;
  const familyMask = makeFamilyMask(options.allowedFamilies);
  const hubDegreeCap = options.hubDegreeCap ?? 5000;
  const blockConduits = options.blockConduits ?? true;
  const { offsets, neighbors, edgeMeta, nodeHubClass } = graph;

  const queue = new Uint32Array(n);
  const side = new Uint8Array(n);
  const parentNode = new Int32Array(n).fill(-1);
  const parentMeta = new Uint16Array(n);
  let fwdHead = 0;
  let fwdTail = 0;
  let bwdHead = n - 1;
  let bwdTail = n - 1;

  queue[fwdTail++] = startIdx;
  side[startIdx] = 1;
  queue[bwdTail--] = targetIdx;
  side[targetIdx] = 2;

  let fwdDepth = 0;
  let bwdDepth = 0;
  let meetFwd = -1;
  let meetBwd = -1;
  let meetMeta = 0;

  const isBlocked = (node: number): boolean =>
    (blockConduits && nodeHubClass[node] !== CSR_SLIM_HUB_CLASS.NONE) ||
    offsets[node + 1] - offsets[node] > hubDegreeCap;

  const expandSide = (isFwd: boolean): void => {
    const levelEnd = isFwd ? fwdTail : bwdTail;
    if (isFwd) fwdDepth += 1;
    else bwdDepth += 1;
    while ((isFwd ? fwdHead < levelEnd : bwdHead > levelEnd) && meetFwd === -1) {
      const u = isFwd ? queue[fwdHead++] : queue[bwdHead--];
      for (let pos = offsets[u]; pos < offsets[u + 1]; pos++) {
        const meta = edgeMeta[pos];
        if (!edgeMatchesFilter(meta, currentOnly, familyMask)) continue;
        const v = neighbors[pos];
        if (side[v] === (isFwd ? 2 : 1)) {
          meetFwd = isFwd ? u : v;
          meetBwd = isFwd ? v : u;
          meetMeta = isFwd ? meta : meta ^ 0x40;
          break;
        }
        if (side[v] !== 0) continue;
        if (v !== (isFwd ? targetIdx : startIdx) && isBlocked(v)) continue;
        side[v] = isFwd ? 1 : 2;
        parentNode[v] = u;
        parentMeta[v] = meta;
        if (isFwd) queue[fwdTail++] = v;
        else queue[bwdTail--] = v;
      }
    }
  };

  while (fwdHead < fwdTail && bwdHead > bwdTail && fwdDepth + bwdDepth < maxHops && meetFwd === -1) {
    expandSide(fwdTail - fwdHead <= bwdHead - bwdTail);
  }
  if (meetFwd === -1) return null;

  const fwdHops: CsrSlimPathHop[] = [];
  for (let cur = meetFwd; cur !== startIdx; cur = parentNode[cur]) {
    fwdHops.push(toHop(parentNode[cur], cur, parentMeta[cur]));
  }
  fwdHops.reverse();

  const hops: CsrSlimPathHop[] = [...fwdHops, toHop(meetFwd, meetBwd, meetMeta)];
  for (let cur = meetBwd; cur !== targetIdx; cur = parentNode[cur]) {
    hops.push(toHop(cur, parentNode[cur], parentMeta[cur] ^ 0x40));
  }
  return { nodes: [startIdx, ...hops.map((h) => h.to)], hops, attributions: dedupeAttributions(hops) };
}

interface AncestorTree {
  depth: Map<number, number>;
  incoming: Map<number, Array<{ child: number; metas: number[] }>>;
}

function buildPrunedAncestorTree(
  graph: CsrSlimGraph,
  rootIdx: number,
  maxDepth: number,
  currentOnly: boolean,
  familyMask: Uint8Array | null,
  ancestorDirection: 'in' | 'out' | 'both',
  hubDegreeCap: number,
  blockConduits: boolean
): AncestorTree {
  const { offsets, neighbors, edgeMeta, nodeHubClass } = graph;
  const depth = new Map<number, number>([[rootIdx, 0]]);
  const incoming = new Map<number, Array<{ child: number; metas: number[] }>>();
  const queue: number[] = [rootIdx];
  for (let head = 0; head < queue.length; head++) {
    const u = queue[head];
    const d = depth.get(u)!;
    if (d >= maxDepth) continue;
    const grouped = new Map<number, number[]>();
    for (let pos = offsets[u]; pos < offsets[u + 1]; pos++) {
      const meta = edgeMeta[pos];
      if (!edgeMatchesFilter(meta, currentOnly, familyMask)) continue;
      const dirBit = (meta >>> 6) & 0x1;
      if ((ancestorDirection === 'in' && dirBit !== 1) || (ancestorDirection === 'out' && dirBit !== 0)) {
        continue;
      }
      const v = neighbors[pos];
      if (blockConduits && nodeHubClass[v] !== CSR_SLIM_HUB_CLASS.NONE) continue;
      if (offsets[v + 1] - offsets[v] > hubDegreeCap) continue;
      const list = grouped.get(v) ?? [];
      list.push(meta);
      grouped.set(v, list);
    }
    for (const [v, metas] of grouped.entries()) {
      const prevDepth = depth.get(v);
      if (prevDepth === undefined) {
        depth.set(v, d + 1);
        incoming.set(v, [{ child: u, metas }]);
        queue.push(v);
      } else if (prevDepth === d + 1) {
        incoming.get(v)!.push({ child: u, metas });
      }
    }
  }
  return { depth, incoming };
}

function collectAncestorEdges(tree: AncestorTree, ancestorIdx: number): CsrSlimPathHop[] {
  const visited = new Set<number>([ancestorIdx]);
  const stack = [ancestorIdx];
  const hops: CsrSlimPathHop[] = [];
  while (stack.length > 0) {
    const node = stack.pop()!;
    for (const { child, metas } of tree.incoming.get(node) ?? []) {
      for (const meta of metas) hops.push(toHop(child, node, meta));
      if (!visited.has(child)) {
        visited.add(child);
        stack.push(child);
      }
    }
  }
  return hops;
}

function unionDescendantsOf(start: number, treeA: AncestorTree, treeB: AncestorTree): Set<number> {
  const visited = new Set<number>();
  const stack = [start];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    for (const tree of [treeA, treeB]) {
      for (const { child } of tree.incoming.get(cur) ?? []) {
        if (!visited.has(child)) {
          visited.add(child);
          stack.push(child);
        }
      }
    }
  }
  visited.delete(start);
  return visited;
}

/** Multi-edge depth-<=6 pruned-tree LCA returning shared lowest common ancestors. */
export function findSharedAncestors(
  graph: CsrSlimGraph,
  nodeA: number,
  nodeB: number,
  options: CsrSlimSharedAncestorOptions = {}
): CsrSlimSharedAncestorResult[] {
  const n = graph.nodeCount;
  if (nodeA < 0 || nodeA >= n || nodeB < 0 || nodeB >= n) return [];
  const maxDepth = Math.min(6, Math.max(0, options.maxDepth ?? 6));
  const currentOnly = options.currentOnly ?? false;
  const familyMask = makeFamilyMask(options.allowedFamilies);
  const ancestorDirection = options.ancestorDirection ?? 'in';
  const hubDegreeCap = options.hubDegreeCap ?? 5000;
  const blockConduits = options.blockConduits ?? true;

  const treeA = buildPrunedAncestorTree(graph, nodeA, maxDepth, currentOnly, familyMask, ancestorDirection, hubDegreeCap, blockConduits);
  const treeB = buildPrunedAncestorTree(graph, nodeB, maxDepth, currentOnly, familyMask, ancestorDirection, hubDegreeCap, blockConduits);
  const common = new Set<number>();
  for (const anc of treeA.depth.keys()) {
    if (treeB.depth.has(anc)) common.add(anc);
  }
  const descCache = new Map<number, Set<number>>();
  const descOf = (node: number): Set<number> => {
    const hit = descCache.get(node);
    if (hit) return hit;
    const computed = unionDescendantsOf(node, treeA, treeB);
    descCache.set(node, computed);
    return computed;
  };
  const lcas: CsrSlimSharedAncestorResult[] = [];
  for (const anc of common) {
    const ancDesc = descOf(anc);
    let dominated = false;
    for (const c of common) {
      if (c !== anc && ancDesc.has(c) && !descOf(c).has(anc)) {
        dominated = true;
        break;
      }
    }
    if (dominated) continue;
    const edgesFromA = collectAncestorEdges(treeA, anc);
    const edgesFromB = collectAncestorEdges(treeB, anc);
    lcas.push({
      ancestorIdx: anc,
      depthFromA: treeA.depth.get(anc)!,
      depthFromB: treeB.depth.get(anc)!,
      edgesFromA,
      edgesFromB,
      attributions: dedupeAttributions([...edgesFromA, ...edgesFromB]),
    });
  }
  return lcas.sort(
    (x, y) => x.depthFromA + x.depthFromB - (y.depthFromA + y.depthFromB) || x.ancestorIdx - y.ancestorIdx
  );
}

/** Only an unfiltered search may omit the mask. Missing codes must never widen a search. */
export function resolveCsrSlimFamilyCodes(
  pin: CsrSlimArtifactsPin,
  families: readonly RelationshipFamily[] | undefined
): number[] | undefined {
  if (!families?.length) return undefined;
  const wanted = new Set(families);
  const codes = Object.entries(pin.familyCodes ?? {}).filter(([code, name]) =>
    wanted.has(name) && /^\d+$/.test(code) && Number(code) < 64);
  if (new Set(codes.map(([, name]) => name)).size !== wanted.size) {
    throw new SpicyEntitiesClientError('The slim graph cannot apply every requested family.', 'unavailable');
  }
  return codes.map(([code]) => Number(code));
}
