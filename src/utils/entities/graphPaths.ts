/**
 * Edge-Balanced Two-Tier Hub-Capped BiBFS over a compact CSR graph.
 *
 * Frontier expansion balances cumulative edge-degree volume across forward and backward trees
 * (Cerf et al., arXiv:2410.22186v1) while preserving exact shortest-path and tie-breaking
 * semantics with `sql/six_degrees.sql`. Tier 1 skips intermediate nodes above `tier1HubCap`
 * or tagged as pass-through conduits (`hub_class`); Tier 2 fallback allows them up to
 * `tier2HubCap` and attaches explicit conduit metadata so UI views badge conduit hops visibly.
 */
import { countOf } from '../joinNames.ts';
import { FLAG_ASSUMED_OPEN, RELATIONSHIP_FAMILY_IDS } from '../../data/spicyEntitiesMeta.ts';
import type {
  ConduitHubClass,
  CsrGraphIndex,
  PathHop,
  RelationshipFamily,
  ShortestPathMatch,
  SixDegreesOptions,
  SixDegreesSearchResult,
} from '../../types/spicyEntities.ts';
import {
  buildAllowedRelTypeBitset,
  classifyRelationshipFamily,
  decodeConduitHubClass,
  DEFAULT_MAX_HOPS,
  DEFAULT_MAX_PATHS,
  DEFAULT_TIER1_HUB_CAP,
  DEFAULT_TIER2_HUB_CAP,
  forEachValidNeighbor,
  isConduitHubClass,
} from './graphCore.ts';
import {
  compareNumberArrays,
  expandSimpleWalks,
  nodeKey,
  reconstructShortestDagPaths,
  traceHalfDag,
  type ParentStep,
  type StoredPath,
} from './graphPathDag.ts';
import { isUndatedAppointment } from './standing.ts';

function frontierEdgeWork(graph: CsrGraphIndex, frontier: readonly number[]): number {
  let work = 0;
  for (let i = 0; i < frontier.length; i++) {
    const u = frontier[i];
    work += graph.adjOffset[u + 1] - graph.adjOffset[u];
  }
  return work;
}

/** Edge-balanced choice: expand the side with smaller cumulative explored edge-degree sum. */
export function shouldExpandForward(
  cumFwdWork: number,
  fStepWork: number,
  cumBwdWork: number,
  bStepWork: number
): boolean {
  const nextFwd = cumFwdWork + fStepWork;
  const nextBwd = cumBwdWork + bStepWork;
  if (nextFwd !== nextBwd) return nextFwd < nextBwd;
  return fStepWork <= bStepWork;
}

function isConduitNode(graph: CsrGraphIndex, idx: number): boolean {
  return Boolean(graph.hubClasses && isConduitHubClass(graph.hubClasses[idx]));
}

function isIntermediateBlocked(
  graph: CsrGraphIndex,
  idx: number,
  hubCap: number,
  nodeDeg: Int32Array,
  excludeConduits: boolean,
  skippedHubs?: Set<number>,
  skippedConduits?: Set<number>
): boolean {
  const overHub = nodeDeg[idx] > hubCap;
  const conduitBlocked = excludeConduits && isConduitNode(graph, idx);
  if (overHub && skippedHubs) skippedHubs.add(idx);
  if (conduitBlocked && skippedConduits) skippedConduits.add(idx);
  return overHub || conduitBlocked;
}

function expandLengthLayer(
  graph: CsrGraphIndex,
  frontier: number[],
  forbiddenNode: number,
  invertDir: boolean,
  includeAssumedOpen: boolean,
  allowedRelTypes: Uint8Array | null
): { nextSet: Set<number>; revMap: Map<number, ParentStep[]> } {
  const nextSet = new Set<number>();
  const revMap = new Map<number, ParentStep[]>();
  for (const u of frontier) {
    forEachValidNeighbor(graph, u, includeAssumedOpen, allowedRelTypes, (nb, edgeIdx, relTypeId, dir, flags) => {
      if (nb === forbiddenNode) return;
      nextSet.add(nb);
      let arr = revMap.get(nb);
      if (!arr) {
        arr = [];
        revMap.set(nb, arr);
      }
      arr.push({ parent: u, edgeIdx, relTypeId, dir: (invertDir ? -dir : dir) as 1 | -1, flags });
    });
  }
  return { nextSet, revMap };
}

function enumerateLongerLengthPaths(
  graph: CsrGraphIndex,
  sIdx: number,
  tIdx: number,
  targetLen: number,
  includeAssumedOpen: boolean,
  allowedRelTypes: Uint8Array | null,
  hubCap: number,
  excludeConduits: boolean,
  nodeDeg: Int32Array,
  found: Map<string, StoredPath>
): void {
  const fwdReach: Set<number>[] = [new Set([sIdx])];
  const bwdReach: Set<number>[] = [new Set([tIdx])];
  const fwdRev: Map<number, ParentStep[]>[] = [new Map()];
  const bwdRev: Map<number, ParentStep[]>[] = [new Map()];
  let dF = 0;
  let dB = 0;
  let cumFwdWork = 0;
  let cumBwdWork = 0;

  while (dF + dB < targetLen) {
    const fExp = Array.from(fwdReach[dF]).filter(
      (u) => u !== tIdx && (dF === 0 || !isIntermediateBlocked(graph, u, hubCap, nodeDeg, excludeConduits))
    );
    const bExp = Array.from(bwdReach[dB]).filter(
      (u) => u !== sIdx && (dB === 0 || !isIntermediateBlocked(graph, u, hubCap, nodeDeg, excludeConduits))
    );
    if (fExp.length === 0 || bExp.length === 0) return;

    const fWork = frontierEdgeWork(graph, fExp);
    const bWork = frontierEdgeWork(graph, bExp);

    if (shouldExpandForward(cumFwdWork, fWork, cumBwdWork, bWork)) {
      const { nextSet, revMap } = expandLengthLayer(graph, fExp, sIdx, false, includeAssumedOpen, allowedRelTypes);
      if (nextSet.size === 0) return;
      cumFwdWork += fWork;
      fwdReach.push(nextSet);
      fwdRev.push(revMap);
      dF++;
    } else {
      const { nextSet, revMap } = expandLengthLayer(graph, bExp, tIdx, true, includeAssumedOpen, allowedRelTypes);
      if (nextSet.size === 0) return;
      cumBwdWork += bWork;
      bwdReach.push(nextSet);
      bwdRev.push(revMap);
      dB++;
    }
  }

  const canMeet = new Set<number>();
  for (const m of fwdReach[dF]) {
    if (
      bwdReach[dB].has(m) &&
      (dF === 0 || dB === 0 || !isIntermediateBlocked(graph, m, hubCap, nodeDeg, excludeConduits))
    ) {
      canMeet.add(m);
    }
  }
  if (canMeet.size === 0) return;

  const fwdOut = traceHalfDag(dF, canMeet, fwdRev, sIdx);
  const bwdOut = traceHalfDag(dB, canMeet, bwdRev, tIdx);
  if (!fwdOut || !bwdOut) return;

  const fByM = expandSimpleWalks(sIdx, dF, fwdOut, nodeDeg);
  const bByM = expandSimpleWalks(tIdx, dB, bwdOut, nodeDeg);

  for (const m of canMeet) {
    const flist = fByM.get(m);
    const blist = bByM.get(m);
    if (!flist || !blist) continue;
    const meetW = dF > 0 && dB > 0 ? Math.log2(Math.max(nodeDeg[m], 2)) : 0.0;
    for (const fw of flist) {
      const fPrefix = new Set<number>(fw.nodes.slice(0, -1));
      for (const bw of blist) {
        if (bw.nodes.slice(0, -1).some((node) => fPrefix.has(node))) continue;
        const fullNodes = [...fw.nodes, ...bw.nodes.slice(0, -1).reverse()];
        const fullEdges = [...fw.edges, ...bw.edges.slice().reverse()];
        const key = nodeKey(fullNodes);
        const prev = found.get(key);
        if (!prev || compareNumberArrays(fullEdges, prev.edges) < 0) {
          found.set(key, {
            hops: targetLen,
            weight: fw.cost + bw.cost + meetW,
            nodes: fullNodes,
            edges: fullEdges,
            relTypes: [...fw.relTypes, ...bw.relTypes.slice().reverse()],
            dirs: [...fw.dirs, ...bw.dirs.slice().reverse()],
            flags: [...fw.flags, ...bw.flags.slice().reverse()],
          });
        }
      }
    }
  }
}

interface SingleTierOutput {
  paths: StoredPath[];
  hubNodesSkipped: number;
  conduitNodesSkipped: number;
}

function expandBfsStep(
  graph: CsrGraphIndex,
  frontier: number[],
  nextDepth: number,
  dist: Int32Array,
  invertDir: boolean,
  includeAssumedOpen: boolean,
  allowedRelTypes: Uint8Array | null
): { nxtLayer: Set<number>; pmap: Map<number, ParentStep[]> } {
  const nxtLayer = new Set<number>();
  const pmap = new Map<number, ParentStep[]>();
  for (const u of frontier) {
    forEachValidNeighbor(graph, u, includeAssumedOpen, allowedRelTypes, (nb, edgeIdx, relTypeId, dir, flags) => {
      const prevD = dist[nb];
      if (prevD !== -1 && prevD < nextDepth) return;
      if (prevD === -1) {
        dist[nb] = nextDepth;
        nxtLayer.add(nb);
      }
      let arr = pmap.get(nb);
      if (!arr) {
        arr = [];
        pmap.set(nb, arr);
      }
      arr.push({ parent: u, edgeIdx, relTypeId, dir: (invertDir ? -dir : dir) as 1 | -1, flags });
    });
  }
  return { nxtLayer, pmap };
}

function collectEligibleFrontier(
  graph: CsrGraphIndex,
  layer: Set<number>,
  depth: number,
  targetIdx: number,
  hubCap: number,
  excludeConduits: boolean,
  nodeDeg: Int32Array,
  skippedHubs: Set<number>,
  skippedConduits: Set<number>
): number[] {
  const eligible: number[] = [];
  for (const u of layer) {
    if (u === targetIdx) continue;
    if (depth > 0 && isIntermediateBlocked(graph, u, hubCap, nodeDeg, excludeConduits, skippedHubs, skippedConduits)) {
      continue;
    }
    eligible.push(u);
  }
  return eligible;
}

function collectMeetingNodes(
  graph: CsrGraphIndex,
  newLayer: Set<number>,
  otherLayer: Set<number>,
  dF: number,
  dB: number,
  hubCap: number,
  excludeConduits: boolean,
  nodeDeg: Int32Array,
  skippedHubs: Set<number>,
  skippedConduits: Set<number>
): Set<number> {
  const meets = new Set<number>();
  for (const m of newLayer) {
    if (!otherLayer.has(m)) continue;
    if (dF > 0 && dB > 0 && isIntermediateBlocked(graph, m, hubCap, nodeDeg, excludeConduits, skippedHubs, skippedConduits)) {
      continue;
    }
    meets.add(m);
  }
  return meets;
}

function searchSingleTier(
  graph: CsrGraphIndex,
  sIdx: number,
  tIdx: number,
  hubCap: number,
  excludeConduits: boolean,
  maxHops: number,
  includeAssumedOpen: boolean,
  allowedRelTypes: Uint8Array | null,
  nodeDeg: Int32Array,
  maxPaths: number,
  minHops = 1
): SingleTierOutput {
  const fwdDist = new Int32Array(graph.numNodes).fill(-1);
  const bwdDist = new Int32Array(graph.numNodes).fill(-1);
  fwdDist[sIdx] = 0;
  bwdDist[tIdx] = 0;

  const fwdLayers: Set<number>[] = [new Set([sIdx])];
  const bwdLayers: Set<number>[] = [new Set([tIdx])];
  const fwdParents: Map<number, ParentStep[]>[] = [new Map()];
  const bwdParents: Map<number, ParentStep[]>[] = [new Map()];
  const skippedHubs = new Set<number>();
  const skippedConduits = new Set<number>();

  let dF = 0;
  let dB = 0;
  let cumFwdWork = 0;
  let cumBwdWork = 0;
  let meetNodes = new Set<number>();

  while (dF + dB < maxHops) {
    const fExp = collectEligibleFrontier(
      graph, fwdLayers[dF], dF, tIdx, hubCap, excludeConduits, nodeDeg, skippedHubs, skippedConduits
    );
    const bExp = collectEligibleFrontier(
      graph, bwdLayers[dB], dB, sIdx, hubCap, excludeConduits, nodeDeg, skippedHubs, skippedConduits
    );
    if (fExp.length === 0 || bExp.length === 0) {
      return { paths: [], hubNodesSkipped: skippedHubs.size, conduitNodesSkipped: skippedConduits.size };
    }
    const fWork = frontierEdgeWork(graph, fExp);
    const bWork = frontierEdgeWork(graph, bExp);

    if (shouldExpandForward(cumFwdWork, fWork, cumBwdWork, bWork)) {
      const nextDepth = dF + 1;
      const { nxtLayer, pmap } = expandBfsStep(graph, fExp, nextDepth, fwdDist, false, includeAssumedOpen, allowedRelTypes);
      if (nxtLayer.size === 0) {
        return { paths: [], hubNodesSkipped: skippedHubs.size, conduitNodesSkipped: skippedConduits.size };
      }
      cumFwdWork += fWork;
      fwdLayers.push(nxtLayer);
      fwdParents.push(pmap);
      dF = nextDepth;
      const meets = collectMeetingNodes(
        graph, nxtLayer, bwdLayers[dB], dF, dB, hubCap, excludeConduits, nodeDeg, skippedHubs, skippedConduits
      );
      if (meets.size > 0) {
        meetNodes = meets;
        break;
      }
    } else {
      const nextDepth = dB + 1;
      const { nxtLayer, pmap } = expandBfsStep(graph, bExp, nextDepth, bwdDist, true, includeAssumedOpen, allowedRelTypes);
      if (nxtLayer.size === 0) {
        return { paths: [], hubNodesSkipped: skippedHubs.size, conduitNodesSkipped: skippedConduits.size };
      }
      cumBwdWork += bWork;
      bwdLayers.push(nxtLayer);
      bwdParents.push(pmap);
      dB = nextDepth;
      const meets = collectMeetingNodes(
        graph, nxtLayer, fwdLayers[dF], dF, dB, hubCap, excludeConduits, nodeDeg, skippedHubs, skippedConduits
      );
      if (meets.size > 0) {
        meetNodes = meets;
        break;
      }
    }
  }

  if (meetNodes.size === 0) {
    return { paths: [], hubNodesSkipped: skippedHubs.size, conduitNodesSkipped: skippedConduits.size };
  }

  const shortestHops = dF + dB;
  const found = reconstructShortestDagPaths(sIdx, tIdx, dF, dB, meetNodes, fwdParents, bwdParents, nodeDeg, maxPaths);
  if (shortestHops < minHops) found.clear();
  if (found.size < maxPaths && shortestHops < maxHops) {
    for (let targetLen = shortestHops + 1; targetLen <= maxHops; targetLen++) {
      enumerateLongerLengthPaths(
        graph, sIdx, tIdx, targetLen, includeAssumedOpen, allowedRelTypes, hubCap, excludeConduits, nodeDeg, found
      );
      if (found.size >= maxPaths) break;
    }
  }

  const ranked = Array.from(found.values())
    .sort((a, b) => {
      if (a.hops !== b.hops) return a.hops - b.hops;
      const wa = Math.round(a.weight * 1e12);
      const wb = Math.round(b.weight * 1e12);
      if (wa !== wb) return wa - wb;
      const dn = compareNumberArrays(a.nodes, b.nodes);
      return dn !== 0 ? dn : compareNumberArrays(a.edges, b.edges);
    })
    .slice(0, maxPaths);

  return { paths: ranked, hubNodesSkipped: skippedHubs.size, conduitNodesSkipped: skippedConduits.size };
}

function hydratePaths(
  graph: CsrGraphIndex,
  tier: 1 | 2,
  stored: readonly StoredPath[]
): ShortestPathMatch[] {
  const hubClassAt = (idx: number): ConduitHubClass | null =>
    graph.hubClasses ? decodeConduitHubClass(graph.hubClasses[idx]) : null;

  return stored.map((item) => {
    const entityIds = item.nodes.map((idx) => graph.entityIds[idx]);
    let conduitHopCount = 0;
    const conduitClassSet = new Set<ConduitHubClass>();
    for (let k = 1; k < item.nodes.length - 1; k++) {
      const cls = hubClassAt(item.nodes[k]);
      if (cls) {
        conduitHopCount++;
        conduitClassSet.add(cls);
      }
    }

    const hopsDetail: PathHop[] = [];
    for (let i = 0; i < item.edges.length; i++) {
      const fromIdx = item.nodes[i];
      const toIdx = item.nodes[i + 1];
      const relTypeId = item.relTypes[i];
      const relationshipType = graph.relTypeVocab[relTypeId] ?? `rel_${relTypeId}`;
      const flags = item.flags[i];
      const fromHubClass = hubClassAt(fromIdx);
      const toHubClass = hubClassAt(toIdx);
      const intermediateTo = i + 1 < item.nodes.length - 1 ? toHubClass : null;
      const intermediateFrom = i > 0 ? fromHubClass : null;
      const hubClass = intermediateTo ?? intermediateFrom;
      hopsDetail.push({
        ...(graph.nodeCredits && { credits: [fromIdx, toIdx].flatMap((idx) => graph.nodeCredits?.get(idx) ?? []) }),
        fromEntityId: graph.entityIds[fromIdx],
        fromName: graph.canonicalNames[fromIdx] || graph.entityIds[fromIdx],
        toEntityId: graph.entityIds[toIdx],
        toName: graph.canonicalNames[toIdx] || graph.entityIds[toIdx],
        edgeIdx: item.edges[i],
        relTypeId,
        relationshipType,
        family: classifyRelationshipFamily(relationshipType),
        direction: item.dirs[i],
        flags,
        assumedOpen:
          (flags & FLAG_ASSUMED_OPEN) !== 0 ||
          isUndatedAppointment(relationshipType, graph.canonicalNames[fromIdx], graph.canonicalNames[toIdx]),
        hubClass,
        fromHubClass,
        toHubClass,
      });
    }
    return {
      tier,
      hops: item.hops,
      pathWeight: item.weight,
      nodeIndices: item.nodes,
      edgeIndices: item.edges,
      edgeDirs: item.dirs,
      entityIds,
      hopsDetail,
      conduitHopCount,
      conduitClasses: Array.from(conduitClassSet).sort(),
    };
  });
}

/**
 * Run Edge-Balanced Two-Tier Progressive Hub-Capped BiBFS over a loaded CsrGraphIndex.
 */
export function findShortestPaths(
  graph: CsrGraphIndex,
  options: SixDegreesOptions
): SixDegreesSearchResult & { hubNodesSkipped: number; conduitNodesSkipped: number } {
  const t0 = performance.now();
  const maxHops = Math.max(0, Math.min(6, Math.trunc(options.maxHops ?? DEFAULT_MAX_HOPS)));
  const maxPaths = Math.max(1, Math.min(10, Math.trunc(options.maxPaths ?? DEFAULT_MAX_PATHS)));
  const includeAssumedOpen = Boolean(options.includeAssumedOpen);
  const tier1HubCap = Math.max(1, Math.trunc(options.tier1HubCap ?? DEFAULT_TIER1_HUB_CAP));
  const tier2HubCap = Math.max(tier1HubCap, Math.trunc(options.tier2HubCap ?? DEFAULT_TIER2_HUB_CAP));
  const families: RelationshipFamily[] = (options.relationshipFamilies ?? []).filter((f) =>
    RELATIONSHIP_FAMILY_IDS.has(f)
  );
  const mode = includeAssumedOpen ? 'links_with_assumed_open' : 'strict_links';
  const baseResult = {
    srcEntityId: options.srcEntityId,
    dstEntityId: options.dstEntityId,
    tier1HubCap,
    tier2HubCap,
    mode,
    relationshipFamilies: families,
  } as const;

  const sIdx = graph.entityToIdx.get(options.srcEntityId);
  const tIdx = graph.entityToIdx.get(options.dstEntityId);
  if (sIdx === undefined || tIdx === undefined) {
    return {
      ...baseResult,
      found: false,
      tierUsed: null,
      hubCapUsed: null,
      hubNodesSkipped: 0,
      conduitNodesSkipped: 0,
      hubCapExplanation:
        sIdx === undefined && tIdx === undefined
          ? 'Neither name has current connections of this kind.'
          : `The ${sIdx === undefined ? 'first' : 'second'} name has no current connections of this kind.`,
      elapsedMs: performance.now() - t0,
      paths: [],
    };
  }

  if (sIdx === tIdx) {
    return {
      ...baseResult,
      found: true,
      tierUsed: 1,
      hubCapUsed: tier1HubCap,
      hubNodesSkipped: 0,
      conduitNodesSkipped: 0,
      hubCapExplanation: 'Both names are the same record.',
      elapsedMs: performance.now() - t0,
      paths: [
        {
          tier: 1,
          hops: 0,
          pathWeight: 0,
          nodeIndices: [sIdx],
          edgeIndices: [],
          edgeDirs: [],
          entityIds: [options.srcEntityId],
          hopsDetail: [],
          conduitHopCount: 0,
          conduitClasses: [],
        },
      ],
    };
  }

  if (maxHops === 0) {
    return {
      ...baseResult,
      found: false,
      tierUsed: null,
      hubCapUsed: null,
      hubNodesSkipped: 0,
      conduitNodesSkipped: 0,
      hubCapExplanation: 'The search was set to allow no steps.',
      elapsedMs: performance.now() - t0,
      paths: [],
    };
  }

  const allowedRelTypes = buildAllowedRelTypeBitset(graph.relTypeVocab, families, options.relationshipGroups);
  const nodeDeg = includeAssumedOpen ? graph.linkDegree : graph.strictDegree;
  const tier1 = searchSingleTier(
    graph, sIdx, tIdx, tier1HubCap, true, maxHops, includeAssumedOpen, allowedRelTypes, nodeDeg, maxPaths, options.minHops
  );

  if (tier1.paths.length > 0) {
    const skippedNote =
      tier1.hubNodesSkipped > 0
        ? ` It skipped ${countOf(tier1.hubNodesSkipped, 'name')} with more connections than that, because a link through them says little.`
        : '';
    const conduitNote =
      tier1.conduitNodesSkipped > 0
        ? ` It also skipped ${countOf(tier1.conduitNodesSkipped, 'pass-through intermediary', 'pass-through intermediaries')}.`
        : '';
    return {
      ...baseResult,
      found: true,
      tierUsed: 1,
      hubCapUsed: tier1HubCap,
      hubNodesSkipped: tier1.hubNodesSkipped,
      conduitNodesSkipped: tier1.conduitNodesSkipped,
      hubCapExplanation: `This search went only through names with up to ${tier1HubCap.toLocaleString('en-US')} connections.${skippedNote}${conduitNote}`,
      elapsedMs: performance.now() - t0,
      paths: hydratePaths(graph, 1, tier1.paths),
    };
  }

  const tier2 = searchSingleTier(
    graph, sIdx, tIdx, tier2HubCap, Boolean(options.strictTransit), maxHops, includeAssumedOpen, allowedRelTypes, nodeDeg, maxPaths, options.minHops
  );
  if (tier2.paths.length > 0) {
    const hydrated = hydratePaths(graph, 2, tier2.paths);
    const hasConduit = hydrated.some((p) => (p.conduitHopCount ?? 0) > 0);
    return {
      ...baseResult,
      found: true,
      tierUsed: 2,
      hubCapUsed: tier2HubCap,
      hubNodesSkipped: tier1.hubNodesSkipped + tier2.hubNodesSkipped,
      conduitNodesSkipped: tier1.conduitNodesSkipped,
      hubCapExplanation: hasConduit
        ? `No route within ${countOf(maxHops, 'step')} avoids very widely connected names or pass-through intermediaries, so this search also checked names with up to ${tier2HubCap.toLocaleString('en-US')} connections and shared pass-through intermediaries. Routes through less connected names come first.`
        : `No route within ${countOf(maxHops, 'step')} goes only through names with up to ${tier1HubCap.toLocaleString('en-US')} connections, so this search also used names with up to ${tier2HubCap.toLocaleString('en-US')}. Routes through less connected names come first.`,
      elapsedMs: performance.now() - t0,
      paths: hydrated,
    };
  }

  return {
    ...baseResult,
    found: false,
    tierUsed: null,
    hubCapUsed: tier2HubCap,
    hubNodesSkipped: tier1.hubNodesSkipped + tier2.hubNodesSkipped,
    conduitNodesSkipped: tier1.conduitNodesSkipped,
    hubCapExplanation: `We found no route within ${countOf(maxHops, 'step')} among the connections searched. The search skips names with more than ${tier2HubCap.toLocaleString('en-US')} connections only as intermediate steps; your chosen start and end names are always searched.`,
    elapsedMs: performance.now() - t0,
    paths: [],
  };
}
