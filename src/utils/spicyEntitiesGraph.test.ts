import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  parseStrictRangeHeader,
  resolveAllowlistedKey,
  serveEntitiesGraph,
} from '../../deploy/entities-graph/worker.js';
import { RELATIONSHIP_GROUPS, relationshipGroupOf } from '../data/connectionGroups.ts';
import {
  FLAG_ASSUMED_OPEN,
  FLAG_CONFLICT,
  FLAG_CYCLE_QUARANTINED,
  FLAG_IS_CURRENT,
  FLAG_IS_LINK,
  FLAG_IS_STRICT_LINK,
  FLAG_RESERVED_BIT7,
  FLAG_SOURCE_CONFLICT,
  RELATIONSHIP_FAMILY_PREDICATES,
} from '../data/spicyEntitiesMeta.ts';
import type { EntitiesWorkerRequest, GraphNodeRow } from '../types/spicyEntities.ts';
import { listOfConnection } from './entities/connectionLists.ts';
import {
  buildAllowedRelTypeBitset,
  buildCsrGraph,
  classifyRelationshipFamily,
  decodeConduitHubClass,
  encodeConduitHubClass,
  isEdgeTraversable,
  validateEdgeFlags,
} from './entities/graphCore.ts';
import { extractEgoNetwork } from './entities/graphEgo.ts';
import { findShortestPaths, shouldExpandForward } from './entities/graphPaths.ts';
import { handleWorkerRequest } from './entities/worker.ts';

const rawFixtures = JSON.parse(
  readFileSync(new URL('../test/entitiesFixtures/zstdParquetFixtures.json', import.meta.url), 'utf8')
) as { worker: { nodes: { b64: string }; topo: { b64: string } } };

const STRICT = FLAG_IS_CURRENT | FLAG_IS_LINK | FLAG_IS_STRICT_LINK; // 97
const ASSUMED_OPEN = FLAG_IS_CURRENT | FLAG_ASSUMED_OPEN | FLAG_IS_LINK; // 35
const SOURCE_CONFLICT = FLAG_IS_CURRENT | FLAG_SOURCE_CONFLICT | FLAG_CONFLICT; // 21
const CYCLE_QUARANTINED = FLAG_IS_CURRENT | FLAG_CYCLE_QUARANTINED | FLAG_CONFLICT; // 25
const HISTORICAL = 0;

function makeNode(
  idx: number,
  id: string,
  name: string,
  strictDeg: number,
  linkDeg = strictDeg,
  kind = 1,
  hubClass?: string | null
): GraphNodeRow {
  return {
    node_idx: idx,
    entity_id: id,
    entity_kind: kind,
    canonical_name: name,
    strict_degree: strictDeg,
    link_degree: linkDeg,
    ...(hubClass !== undefined ? { hub_class: hubClass } : {}),
  };
}

test('bitmask validation enforces exact SpicyEntities flags and rejects reserved bit 7 or inconsistent conflict/link bits', () => {
  for (const ok of [STRICT, ASSUMED_OPEN, SOURCE_CONFLICT, CYCLE_QUARANTINED, HISTORICAL]) {
    assert.doesNotThrow(() => validateEdgeFlags(ok));
  }

  assert.throws(() => validateEdgeFlags(FLAG_RESERVED_BIT7 | STRICT), /Reserved bit 7/);
  assert.throws(() => validateEdgeFlags(FLAG_RESERVED_BIT7), /Reserved bit 7/);

  assert.throws(() => validateEdgeFlags(FLAG_CONFLICT | STRICT), /Bitmask invariant/);
  assert.throws(() => validateEdgeFlags(FLAG_CYCLE_QUARANTINED | FLAG_IS_LINK), /Bitmask invariant/);
  assert.throws(
    () => validateEdgeFlags(FLAG_IS_CURRENT | FLAG_ASSUMED_OPEN | FLAG_IS_LINK | FLAG_IS_STRICT_LINK),
    /Bitmask invariant/
  );

  assert.equal(isEdgeTraversable(STRICT, false), true);
  assert.equal(isEdgeTraversable(ASSUMED_OPEN, false), false);
  assert.equal(isEdgeTraversable(ASSUMED_OPEN, true), true);
  assert.equal(isEdgeTraversable(SOURCE_CONFLICT, true), false);
  assert.equal(isEdgeTraversable(CYCLE_QUARANTINED, true), false);
  assert.equal(isEdgeTraversable(FLAG_CONFLICT | STRICT, true), false);
  assert.equal(isEdgeTraversable(FLAG_CYCLE_QUARANTINED | STRICT, true), false);
  assert.equal(isEdgeTraversable(FLAG_RESERVED_BIT7 | STRICT, true), false);
});

test('BiBFS enforces strict_links default, assumed_open opt-in, and HARD NEVER-TRAVERSE on conflict and cycle_quarantined edges', () => {
  const vocab = ['lobbies_for', 'officer_of', 'subsidiary_of'];
  const nodes = [
    makeNode(0, 'org:src', 'Source Corp', 2, 3),
    makeNode(1, 'org:conflict_mid', 'Conflicted Node', 2, 2),
    makeNode(2, 'org:cycle_mid', 'Quarantined Cycle Node', 2, 2),
    makeNode(3, 'org:assumed_mid', 'Assumed Open Node', 1, 2),
    makeNode(4, 'org:dst', 'Target Corp', 2, 3),
  ];
  const edges = [
    { edge_idx: 0, src_idx: 0, dst_idx: 1, rel_type_id: 2, flags: SOURCE_CONFLICT },
    { edge_idx: 1, src_idx: 1, dst_idx: 4, rel_type_id: 2, flags: STRICT },
    { edge_idx: 2, src_idx: 0, dst_idx: 2, rel_type_id: 2, flags: CYCLE_QUARANTINED },
    { edge_idx: 3, src_idx: 2, dst_idx: 4, rel_type_id: 2, flags: STRICT },
    { edge_idx: 4, src_idx: 0, dst_idx: 3, rel_type_id: 1, flags: ASSUMED_OPEN },
    { edge_idx: 5, src_idx: 3, dst_idx: 4, rel_type_id: 0, flags: STRICT },
  ];

  const csr = buildCsrGraph(nodes, edges, vocab);

  const strictRes = findShortestPaths(csr, { srcEntityId: 'org:src', dstEntityId: 'org:dst' });
  assert.equal(strictRes.found, false);
  assert.equal(strictRes.mode, 'strict_links');
  assert.equal(strictRes.paths.length, 0);

  const openRes = findShortestPaths(csr, {
    srcEntityId: 'org:src',
    dstEntityId: 'org:dst',
    includeAssumedOpen: true,
  });
  assert.equal(openRes.found, true);
  assert.equal(openRes.mode, 'links_with_assumed_open');
  assert.equal(openRes.paths.length, 1);
  assert.deepEqual(openRes.paths[0].entityIds, ['org:src', 'org:assumed_mid', 'org:dst']);
  assert.equal(openRes.paths[0].hopsDetail[0].assumedOpen, true);
  assert.equal(openRes.paths[0].hopsDetail[1].assumedOpen, false);
});

test('Two-Tier Progressive Hub-Capped BiBFS allows hub arrival/departure, blocks hub transit in Tier 1, and falls back to Tier 2', () => {
  const vocab = ['lobbies_for'];
  const nodes = [
    makeNode(0, 'org:mega_src', 'Mega Source Hub', 900),
    makeNode(1, 'org:mid_hub', 'Intermediate Megahub', 400),
    makeNode(2, 'org:tight_a', 'Tight Institution A', 4),
    makeNode(3, 'org:tight_b', 'Tight Institution B', 4),
    makeNode(4, 'org:mega_dst', 'Mega Target Hub', 800),
    makeNode(5, 'org:tier2_only_dst', 'Tier-2 Target', 3),
    makeNode(6, 'org:super_hub', 'Super Hub 9000', 9000),
    makeNode(7, 'org:blocked_dst', 'Blocked Behind Super Hub', 2),
  ];

  const edges = [
    { edge_idx: 0, src_idx: 0, dst_idx: 1, rel_type_id: 0, flags: STRICT },
    { edge_idx: 1, src_idx: 1, dst_idx: 4, rel_type_id: 0, flags: STRICT },
    { edge_idx: 2, src_idx: 0, dst_idx: 2, rel_type_id: 0, flags: STRICT },
    { edge_idx: 3, src_idx: 2, dst_idx: 3, rel_type_id: 0, flags: STRICT },
    { edge_idx: 4, src_idx: 3, dst_idx: 4, rel_type_id: 0, flags: STRICT },
    { edge_idx: 5, src_idx: 1, dst_idx: 5, rel_type_id: 0, flags: STRICT },
    { edge_idx: 6, src_idx: 0, dst_idx: 6, rel_type_id: 0, flags: STRICT },
    { edge_idx: 7, src_idx: 6, dst_idx: 7, rel_type_id: 0, flags: STRICT },
  ];

  const csr = buildCsrGraph(nodes, edges, vocab);

  const tier1Res = findShortestPaths(csr, {
    srcEntityId: 'org:mega_src',
    dstEntityId: 'org:mega_dst',
  });
  assert.equal(tier1Res.found, true);
  assert.equal(tier1Res.tierUsed, 1);
  assert.equal(tier1Res.hubCapUsed, 250);
  assert.ok(tier1Res.hubNodesSkipped >= 1);
  assert.deepEqual(tier1Res.paths[0].entityIds, ['org:mega_src', 'org:tight_a', 'org:tight_b', 'org:mega_dst']);

  const tier2Res = findShortestPaths(csr, {
    srcEntityId: 'org:mega_src',
    dstEntityId: 'org:tier2_only_dst',
  });
  assert.equal(tier2Res.found, true);
  assert.equal(tier2Res.tierUsed, 2);
  assert.equal(tier2Res.hubCapUsed, 5000);
  assert.deepEqual(tier2Res.paths[0].entityIds, ['org:mega_src', 'org:mid_hub', 'org:tier2_only_dst']);

  const blockedRes = findShortestPaths(csr, {
    srcEntityId: 'org:mega_src',
    dstEntityId: 'org:blocked_dst',
  });
  assert.equal(blockedRes.found, false);
  assert.equal(blockedRes.paths.length, 0);
});

test('deterministic path ranking orders by hops ASC, log2(deg) weight ASC, nodeIndices ASC, and lowest parallel edge_idx', () => {
  const vocab = ['lobbies_for', 'subsidiary_of'];
  const nodes = [
    makeNode(0, 'org:a', 'A', 5),
    makeNode(1, 'org:mid_high_deg', 'High Deg Mid', 64),
    makeNode(2, 'org:mid_tie_low_idx', 'Tie Mid Low Idx', 8),
    makeNode(3, 'org:mid_tie_high_idx', 'Tie Mid High Idx', 8),
    makeNode(4, 'org:z', 'Z', 5),
  ];
  const edges = [
    { edge_idx: 10, src_idx: 0, dst_idx: 2, rel_type_id: 0, flags: STRICT },
    { edge_idx: 2, src_idx: 0, dst_idx: 2, rel_type_id: 0, flags: STRICT },
    { edge_idx: 3, src_idx: 2, dst_idx: 4, rel_type_id: 0, flags: STRICT },
    { edge_idx: 4, src_idx: 0, dst_idx: 3, rel_type_id: 0, flags: STRICT },
    { edge_idx: 5, src_idx: 3, dst_idx: 4, rel_type_id: 0, flags: STRICT },
    { edge_idx: 0, src_idx: 0, dst_idx: 1, rel_type_id: 0, flags: STRICT },
    { edge_idx: 1, src_idx: 1, dst_idx: 4, rel_type_id: 1, flags: STRICT },
  ];

  const csr = buildCsrGraph(nodes, edges, vocab);
  const res = findShortestPaths(csr, { srcEntityId: 'org:a', dstEntityId: 'org:z', maxPaths: 5 });

  assert.equal(res.paths.length, 3);
  assert.deepEqual(res.paths[0].nodeIndices, [0, 2, 4]);
  assert.deepEqual(res.paths[0].edgeIndices, [2, 3]);
  assert.equal(res.paths[0].pathWeight, 3);
  assert.deepEqual(res.paths[1].nodeIndices, [0, 3, 4]);
  assert.equal(res.paths[1].pathWeight, 3);
  assert.deepEqual(res.paths[2].nodeIndices, [0, 1, 4]);
  assert.equal(res.paths[2].pathWeight, 6);

  const lobbyingOnly = findShortestPaths(csr, {
    srcEntityId: 'org:a',
    dstEntityId: 'org:z',
    relationshipFamilies: ['lobbying_fara'],
  });
  assert.equal(lobbyingOnly.paths.length, 2);
  assert.equal(lobbyingOnly.paths.some((p) => p.nodeIndices.includes(1)), false);

  const multiNodes = [
    makeNode(0, 'org:s', 'S', 2),
    makeNode(1, 'org:m1', 'M1', 2),
    makeNode(2, 'org:m2', 'M2', 2),
    makeNode(3, 'org:m3', 'M3', 2),
    makeNode(4, 'org:t', 'T', 2),
  ];
  const multiEdges = [
    { edge_idx: 0, src_idx: 0, dst_idx: 1, rel_type_id: 0, flags: STRICT },
    { edge_idx: 1, src_idx: 4, dst_idx: 1, rel_type_id: 0, flags: STRICT },
    { edge_idx: 2, src_idx: 0, dst_idx: 2, rel_type_id: 0, flags: STRICT },
    { edge_idx: 3, src_idx: 2, dst_idx: 3, rel_type_id: 0, flags: STRICT },
    { edge_idx: 4, src_idx: 4, dst_idx: 3, rel_type_id: 0, flags: STRICT },
  ];
  const multiCsr = buildCsrGraph(multiNodes, multiEdges, vocab);
  const multiRes = findShortestPaths(multiCsr, {
    srcEntityId: 'org:s',
    dstEntityId: 'org:t',
    maxPaths: 5,
    maxHops: 4,
  });
  assert.equal(multiRes.paths.length, 2);
  assert.deepEqual(multiRes.paths[0].nodeIndices, [0, 1, 4]);
  assert.deepEqual(multiRes.paths[0].edgeDirs, [1, -1]);
  assert.deepEqual(multiRes.paths[1].nodeIndices, [0, 2, 3, 4]);
  assert.deepEqual(multiRes.paths[1].edgeDirs, [1, 1, -1]);
});

test('Web Worker handler decodes real ZSTD CSR Parquet shards and serves BiBFS, node search, and ego network', async () => {
  const nodesBuf = Buffer.from(rawFixtures.worker.nodes.b64, 'base64');
  const topoBuf = Buffer.from(rawFixtures.worker.topo.b64, 'base64');

  const loadRes = await handleWorkerRequest({
    type: 'load-buffers',
    requestId: 'req-1',
    shardKey: 'test:all',
    nodesBuffer: nodesBuf.buffer.slice(nodesBuf.byteOffset, nodesBuf.byteOffset + nodesBuf.byteLength),
    topologyBuffer: topoBuf.buffer.slice(topoBuf.byteOffset, topoBuf.byteOffset + topoBuf.byteLength),
  });
  assert.equal(loadRes.type, 'shard-ready');
  if (loadRes.type === 'shard-ready') {
    assert.equal(loadRes.numNodes, 3);
    assert.equal(loadRes.numEdges, 2);
  }

  const searchRes = await handleWorkerRequest({
    type: 'search-paths',
    requestId: 'req-2',
    shardKey: 'test:all',
    options: { srcEntityId: 'org:alpha', dstEntityId: 'org:omega' },
  });
  assert.equal(searchRes.type, 'paths-result');
  if (searchRes.type === 'paths-result') {
    assert.equal(searchRes.result.found, true);
    assert.deepEqual(searchRes.result.paths[0].entityIds, ['org:alpha', 'person:bridge', 'org:omega']);
    assert.equal(searchRes.result.paths[0].hopsDetail[0].relationshipType, 'director_of');
    assert.equal(searchRes.result.paths[0].hopsDetail[1].relationshipType, 'lobbies_for');
  }

  const acRes = await handleWorkerRequest({
    type: 'search-nodes',
    requestId: 'req-3',
    shardKey: 'test:all',
    query: 'jordan',
  });
  assert.equal(acRes.type, 'nodes-result');
  if (acRes.type === 'nodes-result') {
    assert.equal(acRes.hits[0].entityId, 'person:bridge');
  }

  const egoRes = await handleWorkerRequest({
    type: 'ego-network',
    requestId: 'req-ego',
    shardKey: 'test:all',
    options: { entityId: 'org:alpha' },
  });
  assert.equal(egoRes.type, 'ego-network-result');
  if (egoRes.type === 'ego-network-result') {
    assert.equal(egoRes.result.found, true);
    assert.equal(egoRes.result.totalDirectNeighbors, 1);
    assert.equal(egoRes.result.clusters[0].group, 'boards');
    assert.equal(egoRes.result.sharedPeers.length, 1);
    assert.equal(egoRes.result.sharedPeers[0].entityId, 'org:omega');
    assert.equal(egoRes.result.sharedPeers[0].sharedCount, 1);
    assert.equal(egoRes.result.sharedPeers[0].sharedConnectors[0].entityId, 'person:bridge');
  }

  const unknownRes = await handleWorkerRequest({
    type: 'unsupported-op',
    requestId: 'req-unknown',
  } as unknown as EntitiesWorkerRequest);
  assert.equal(unknownRes.type, 'error');
  if (unknownRes.type === 'error') {
    assert.equal(unknownRes.requestId, 'req-unknown');
    assert.match(unknownRes.message, /Unsupported worker request type/);
  }

  const malformedRes = await handleWorkerRequest(null as unknown as EntitiesWorkerRequest);
  assert.equal(malformedRes.type, 'error');
  assert.equal(malformedRes.requestId, '');
});

test('deploy/entities-graph worker enforces strict path allowlist, bounded Range/ETag, and fail-closed redirect refusal', async () => {
  assert.equal(resolveAllowlistedKey('/entities-graph/publication.v2.json')?.key, 'publication.v2.json');
  assert.equal(
    resolveAllowlistedKey('/entities-graph/power_diff/index.json')?.key,
    'power_diff/index.json'
  );
  assert.equal(
    resolveAllowlistedKey('/entities-graph/power_diff/seed-v70__to__seed-v71.v1.json')?.key,
    'power_diff/seed-v70__to__seed-v71.v1.json'
  );

  // All 6 canonical families for flat & nested graph_topology_<family> and graph_nodes_<family> shards
  const allFamilies = [
    'lobbying_fara',
    'boards_leadership',
    'ownership_control',
    'grants_payments',
    'sanctions_exclusions',
    'revolving_door_hearings',
  ];
  for (const family of allFamilies) {
    for (const relPath of [
      `releases/seed-v73/graph_topology_${family}.parquet`,
      `releases/seed-v73/graph_nodes_${family}.parquet`,
      `releases/seed-v73/graph/graph_topology_${family}.parquet`,
      `releases/seed-v73/graph/graph_nodes_${family}.parquet`,
    ]) {
      assert.equal(resolveAllowlistedKey(`/entities-graph/${relPath}`)?.key, relPath, relPath);
    }
  }

  assert.equal(
    resolveAllowlistedKey('/entities-graph/releases/seed-v73/graph_nodes.parquet')?.key,
    'releases/seed-v73/graph_nodes.parquet'
  );
  assert.equal(
    resolveAllowlistedKey('/entities-graph/releases/seed-v73/graph_topology.parquet')?.key,
    'releases/seed-v73/graph_topology.parquet'
  );
  assert.equal(
    resolveAllowlistedKey('/entities-graph/releases/seed-v73/graph_nodes_active.parquet')?.key,
    'releases/seed-v73/graph_nodes_active.parquet'
  );
  assert.equal(
    resolveAllowlistedKey('/entities-graph/releases/seed-v73/graph_topology_active.parquet')?.key,
    'releases/seed-v73/graph_topology_active.parquet'
  );
  assert.equal(
    resolveAllowlistedKey('/entities-graph/releases/seed-v73/graph/graph_nodes_active.parquet')?.key,
    'releases/seed-v73/graph/graph_nodes_active.parquet'
  );
  assert.equal(
    resolveAllowlistedKey('/entities-graph/releases/seed-v73/graph/graph_topology_active.parquet')?.key,
    'releases/seed-v73/graph/graph_topology_active.parquet'
  );
  assert.equal(
    resolveAllowlistedKey('/entities-graph/releases/seed-v71/entity_judgements.parquet')?.key,
    'releases/seed-v71/entity_judgements.parquet'
  );
  assert.equal(
    resolveAllowlistedKey('/entities-graph/releases/seed-v71/entity_lifecycle_events.parquet')?.key,
    'releases/seed-v71/entity_lifecycle_events.parquet'
  );
  assert.equal(
    resolveAllowlistedKey('/entities-graph/releases/seed-v71/witness_appearance_decisions.parquet')?.key,
    'releases/seed-v71/witness_appearance_decisions.parquet'
  );
  assert.equal(
    resolveAllowlistedKey('/entities-graph/releases/seed-v71/derived_ultimate_controllers.parquet')?.key,
    'releases/seed-v71/derived_ultimate_controllers.parquet'
  );
  assert.equal(
    resolveAllowlistedKey('/entities-graph/releases/seed-v71/tables/organizations/part-0.parquet')?.key,
    'releases/seed-v71/tables/organizations/part-0.parquet'
  );
  assert.equal(
    resolveAllowlistedKey('/entities-graph/releases/seed-v71/organizations.parquet')?.key,
    'releases/seed-v71/organizations.parquet'
  );
  assert.equal(
    resolveAllowlistedKey('/entities-graph/releases/seed-v71/projected_relationships/relationship_type=lobbies_for/part-0.parquet')?.key,
    'releases/seed-v71/projected_relationships/relationship_type=lobbies_for/part-0.parquet'
  );
  assert.equal(
    resolveAllowlistedKey('/entities-graph/releases/seed-v71/search_entities/shard_bucket=0/part-0.parquet')?.key,
    'releases/seed-v71/search_entities/shard_bucket=0/part-0.parquet'
  );
  assert.equal(
    resolveAllowlistedKey('/entities-graph/releases/seed-v72-d1f760889985/power_diff/index.json')?.key,
    'releases/seed-v72-d1f760889985/power_diff/index.json'
  );
  const v72DiffPath =
    'releases/seed-v72-d1f760889985/power_diff/urn-spicyentities-release-seed-v71-0613b24b-4e5acc3f57ed__to__urn-spicyentities-release-seed-v72-a90058ff-425af4f83d1c.v1.json';
  assert.equal(
    resolveAllowlistedKey(`/entities-graph/${v72DiffPath}`)?.key,
    v72DiffPath
  );
  // Boundary checks for 192-char SAFE_SEGMENT_RE and 88-char per-side Power-Diff filenames (190 chars total <= 192)
  const maxPowerDiffFile = `${'a'.repeat(88)}__to__${'b'.repeat(88)}.v1.json`;
  assert.equal(maxPowerDiffFile.length, 190);
  const maxPowerDiffPath = `releases/seed-v73/power_diff/${maxPowerDiffFile}`;
  assert.equal(resolveAllowlistedKey(`/entities-graph/${maxPowerDiffPath}`)?.key, maxPowerDiffPath);

  const exact192Leaf = `${'p'.repeat(184)}.parquet`;
  assert.equal(exact192Leaf.length, 192);
  const exact192Path = `releases/seed-v73/tables/organizations/${exact192Leaf}`;
  assert.equal(resolveAllowlistedKey(`/entities-graph/${exact192Path}`)?.key, exact192Path);

  const over192Leaf = `${'p'.repeat(185)}.parquet`;
  const over88PowerDiffFile = `${'a'.repeat(89)}__to__${'b'.repeat(88)}.v1.json`;

  for (const badPath of [
    '/entities-graph/../secret.json',
    '/entities-graph/%2e%2e/secret.json',
    '/entities-graph/releases/../seed-v73/graph_topology_active.parquet',
    '/entities-graph/releases/seed-v73/%2e%2e/graph_nodes_active.parquet',
    '/entities-graph/releases/bad slug/graph_nodes_active.parquet',
    '/entities-graph/releases/seed-v71/review_queue.parquet',
    '/entities-graph/releases/seed-v71/review_queue/part-0.parquet',
    '/entities-graph/releases/seed-v71/tables/review_queue/part-0.parquet',
    '/entities-graph/releases/seed-v71/tables/entity_relationships/part-0.parquet',
    '/entities-graph/releases/seed-v71/graph_topology_unknown_family.parquet',
    '/entities-graph/releases/seed-v73/graph_nodes_unknown_family.parquet',
    '/entities-graph/releases/seed-v71/graph/graph_topology_unknown.parquet',
    '/entities-graph/releases/seed-v73/graph/graph_nodes_unknown.parquet',
    '/entities-graph/releases/seed-v73/graph/graph_topology_active_evil.parquet',
    '/entities-graph/releases/seed-v73/graph_nodes_active.json',
    '/entities-graph/releases/seed-v71/graph/evil.parquet',
    '/entities-graph/releases/seed-v71/graph/sub/graph_topology_lobbying_fara.parquet',
    '/entities-graph/releases/seed-v73/graph/sub/graph_topology_grants_payments.parquet',
    '/entities-graph/releases/seed-v73/graph/sub/graph_nodes_grants_payments.parquet',
    '/entities-graph/releases/seed-v72-d1f760889985/power_diff/evil.json',
    '/entities-graph/releases/seed-v72-d1f760889985/power_diff/sub/index.json',
    '/entities-graph/releases/seed-v72-d1f760889985/power_diff/evil.parquet',
    `/entities-graph/releases/seed-v73/power_diff/${over88PowerDiffFile}`,
    `/entities-graph/releases/seed-v73/tables/organizations/${over192Leaf}`,
    '/other-prefix/publication.v2.json',
  ]) {
    assert.equal(resolveAllowlistedKey(badPath), null, badPath);
  }

  assert.deepEqual(parseStrictRangeHeader('bytes=0-1023'), {
    kind: 'explicit',
    start: 0,
    end: 1023,
    span: 1024,
    header: 'bytes=0-1023',
  });
  assert.deepEqual(parseStrictRangeHeader('bytes=-64'), {
    kind: 'suffix',
    length: 64,
    span: 64,
    header: 'bytes=-64',
  });
  assert.equal(parseStrictRangeHeader('bytes=0-10, 20-30'), null);
  assert.equal(parseStrictRangeHeader(`bytes=0-${25 * 1024 * 1024}`), null);
  assert.equal(parseStrictRangeHeader(`bytes=-${25 * 1024 * 1024}`), null);

  const reqUrl = 'https://worker.example/entities-graph/releases/seed-v71/graph_topology_lobbying_fara.parquet';
  const ok206 = await serveEntitiesGraph(
    new Request(reqUrl, {
      headers: { Range: 'bytes=0-9', 'If-Range': '"abc123"', Cookie: 'session=secret' },
    }),
    { UPSTREAM_BASE: 'https://data.spicygov.ai/spicyentities/' },
    async (url: URL, opts: { redirect: string; headers: Headers }) => {
      assert.equal(url.href, 'https://data.spicygov.ai/spicyentities/releases/seed-v71/graph_topology_lobbying_fara.parquet');
      assert.equal(opts.redirect, 'manual');
      assert.equal(opts.headers.get('Cookie'), null);
      assert.equal(opts.headers.get('Range'), 'bytes=0-9');
      assert.equal(opts.headers.get('If-Range'), '"abc123"');
      return new Response('0123456789', {
        status: 206,
        headers: { ETag: '"abc123"', 'Content-Length': '10', 'Content-Range': 'bytes 0-9/100' },
      });
    }
  );
  assert.equal(ok206.status, 206);
  assert.equal(ok206.headers.get('Access-Control-Allow-Origin'), '*');
  assert.equal(ok206.headers.get('ETag'), '"abc123"');
  assert.equal(await ok206.text(), '0123456789');

  const redir502 = await serveEntitiesGraph(
    new Request(reqUrl, { headers: { Range: 'bytes=0-9' } }),
    {},
    async () => new Response(null, { status: 302, headers: { Location: 'https://evil.example/' } })
  );
  assert.equal(redir502.status, 502);

  const noEtag502 = await serveEntitiesGraph(
    new Request(reqUrl, { headers: { Range: 'bytes=0-9' } }),
    {},
    async () => new Response('0123456789', { status: 206, headers: { 'Content-Length': '10', 'Content-Range': 'bytes 0-9/100' } })
  );
  assert.equal(noEtag502.status, 502);

  const unsolicited206 = await serveEntitiesGraph(
    new Request(reqUrl),
    {},
    async () => new Response('0123456789', { status: 206, headers: { ETag: '"abc123"', 'Content-Length': '10', 'Content-Range': 'bytes 0-9/100' } })
  );
  assert.equal(unsolicited206.status, 502);

  const ignoredRange200 = await serveEntitiesGraph(
    new Request(reqUrl, { headers: { Range: 'bytes=0-9' } }),
    {},
    async () => new Response('full-body', { status: 200, headers: { ETag: '"abc123"', 'Content-Length': '9' } })
  );
  assert.equal(ignoredRange200.status, 502);

  const missingCl200 = await serveEntitiesGraph(
    new Request(reqUrl),
    {},
    async () => new Response('chunked-body', { status: 200, headers: { ETag: '"abc123"' } })
  );
  assert.equal(missingCl200.status, 502);

  const missingCl206 = await serveEntitiesGraph(
    new Request(reqUrl, { headers: { Range: 'bytes=0-9' } }),
    {},
    async () => new Response('0123456789', { status: 206, headers: { ETag: '"abc123"', 'Content-Range': 'bytes 0-9/100' } })
  );
  assert.equal(missingCl206.status, 502);

  const outOfTotalRange = await serveEntitiesGraph(
    new Request(reqUrl, { headers: { Range: 'bytes=0-99' } }),
    {},
    async () => new Response('x'.repeat(100), { status: 206, headers: { ETag: '"abc123"', 'Content-Length': '100', 'Content-Range': 'bytes 0-99/50' } })
  );
  assert.equal(outOfTotalRange.status, 502);

  const shortSuffixRange = await serveEntitiesGraph(
    new Request(reqUrl, { headers: { Range: 'bytes=-64' } }),
    {},
    async () => new Response('x'.repeat(10), { status: 206, headers: { ETag: '"abc123"', 'Content-Length': '10', 'Content-Range': 'bytes 990-999/1000' } })
  );
  assert.equal(shortSuffixRange.status, 502);

  const okSuffixRange = await serveEntitiesGraph(
    new Request(reqUrl, { headers: { Range: 'bytes=-64' } }),
    {},
    async () => new Response('x'.repeat(64), { status: 206, headers: { ETag: '"abc123"', 'Content-Length': '64', 'Content-Range': 'bytes 936-999/1000' } })
  );
  assert.equal(okSuffixRange.status, 206);

  // Verify 200 full-object proxy on active CSR, per-family nodes/topology, and release-scoped Power-Diff
  for (const [relKey, expectedContentType] of [
    ['releases/seed-v73/graph_topology_active.parquet', 'application/vnd.apache.parquet'],
    ['releases/seed-v73/graph_nodes_active.parquet', 'application/vnd.apache.parquet'],
    ['releases/seed-v73/graph_nodes_grants_payments.parquet', 'application/vnd.apache.parquet'],
    ['releases/seed-v73/graph/graph_topology_grants_payments.parquet', 'application/vnd.apache.parquet'],
    ['releases/seed-v73/graph/graph_nodes_grants_payments.parquet', 'application/vnd.apache.parquet'],
    [v72DiffPath, 'application/json; charset=utf-8'],
  ] as const) {
    const res200 = await serveEntitiesGraph(
      new Request(`https://worker.example/entities-graph/${relKey}`),
      { UPSTREAM_BASE: 'https://data.spicygov.ai/spicyentities/' },
      async (url: URL, opts: { redirect: string }) => {
        assert.equal(url.href, `https://data.spicygov.ai/spicyentities/${relKey}`);
        assert.equal(opts.redirect, 'manual');
        return new Response('PAR1', {
          status: 200,
          headers: { ETag: '"v73etag"', 'Content-Length': '4' },
        });
      }
    );
    assert.equal(res200.status, 200, relKey);
    assert.equal(res200.headers.get('Content-Type'), expectedContentType);
    assert.equal(res200.headers.get('X-SpicyEntities-Object'), relKey);
    assert.equal(res200.headers.get('Access-Control-Allow-Origin'), '*');
    assert.equal(await res200.text(), 'PAR1');
  }

  const unexpected = () => assert.fail('must not call upstream');
  assert.equal(
    (await serveEntitiesGraph(new Request('https://worker.example/entities-graph/releases/seed-v71/tables/review_queue/part-0.parquet'), {}, unexpected)).status,
    404
  );
  assert.equal(
    (await serveEntitiesGraph(new Request('https://worker.example/entities-graph/releases/seed-v73/graph/graph_nodes_unknown.parquet'), {}, unexpected)).status,
    404
  );
  assert.equal(
    (await serveEntitiesGraph(new Request('https://worker.example/entities-graph/releases/%2e%2e/graph_nodes_active.parquet'), {}, unexpected)).status,
    404
  );
  assert.equal((await serveEntitiesGraph(new Request(reqUrl, { method: 'POST' }), {}, unexpected)).status, 405);
  assert.equal(
    (await serveEntitiesGraph(new Request(reqUrl, { headers: { Range: `bytes=0-${30 * 1024 * 1024}` } }), {}, unexpected)).status,
    416
  );
});

test('classifyRelationshipFamily pins all 127 canonical predicates across 6 families with 0 other fallthroughs', () => {
  const expectedAll: Record<string, keyof typeof RELATIONSHIP_FAMILY_PREDICATES> = {
    // lobbying_fara (25)
    affiliated_organization: 'lobbying_fara',
    commented_on_agency: 'lobbying_fara',
    fara_agent_at: 'lobbying_fara',
    fara_agent_for: 'lobbying_fara',
    fara_foreign_principal: 'lobbying_fara',
    fara_registered_for: 'lobbying_fara',
    fara_represents_principal: 'lobbying_fara',
    filed_at_fcc: 'lobbying_fara',
    foreign_entity_interest: 'lobbying_fara',
    lobbied_agency: 'lobbying_fara',
    lobbied_bill_sponsored_by: 'lobbying_fara',
    lobbied_for: 'lobbying_fara',
    lobbies_for: 'lobbying_fara',
    lobbyist_at: 'lobbying_fara',
    lobbyist_connected_pac: 'lobbying_fara',
    lobbyist_conviction_recorded: 'lobbying_fara',
    oira_meeting_with: 'lobbying_fara',
    represented_before_fcc: 'lobbying_fara',
    represented_commenter: 'lobbying_fara',
    represents_foreign_principal: 'lobbying_fara',
    sponsored_official_travel: 'lobbying_fara',
    state_lobbied_bill: 'lobbying_fara',
    canada_lobbied_institution: 'lobbying_fara',
    canada_lobbies_for: 'lobbying_fara',
    canada_lobbyist_at: 'lobbying_fara',
    state_lobbies_for: 'lobbying_fara',
    state_lobbyist_at: 'lobbying_fara',
    union_persuader_for: 'lobbying_fara',
    // boards_leadership (32)
    affiliated_committee: 'boards_leadership',
    audited_by: 'boards_leadership',
    authorized_committee: 'boards_leadership',
    board_member_of: 'boards_leadership',
    chair_of: 'boards_leadership',
    cms_managing_control_of: 'boards_leadership',
    connected_organization: 'boards_leadership',
    director_of: 'boards_leadership',
    electioneering_about_candidate: 'boards_leadership',
    employed_by: 'boards_leadership',
    executive_of: 'boards_leadership',
    fed_reserve_director_of: 'boards_leadership',
    fiduciary_of: 'boards_leadership',
    former_insider_role_of: 'boards_leadership',
    insider_other_role_of: 'boards_leadership',
    joint_fundraising_participant: 'boards_leadership',
    leadership_pac_sponsor: 'boards_leadership',
    linked_candidate_committee: 'boards_leadership',
    member_of: 'boards_leadership',
    nonprofit_officer_or_director_of: 'boards_leadership',
    officer_of: 'boards_leadership',
    opposes_candidate: 'boards_leadership',
    plan_service_provider_for: 'boards_leadership',
    political_org_director_of: 'boards_leadership',
    principal_campaign_committee: 'boards_leadership',
    sec_13f_manager_of: 'boards_leadership',
    sec_ncen_adviser_of: 'boards_leadership',
    state_corporate_manager_of: 'boards_leadership',
    supports_candidate: 'boards_leadership',
    trustee_of: 'boards_leadership',
    university_president_of: 'boards_leadership',
    utility_interlock_director_of: 'boards_leadership',
    // ownership_control (30)
    affiliated_exempt_org: 'ownership_control',
    bank_holding_subsidiary_of: 'ownership_control',
    beneficial_owner_of: 'ownership_control',
    broadcast_licensee_of: 'ownership_control',
    cms_chow_successor_of: 'ownership_control',
    cms_direct_owner_of: 'ownership_control',
    cms_indirect_owner_of: 'ownership_control',
    cms_ma_parent_of: 'ownership_control',
    controlled_by_exempt_org: 'ownership_control',
    epa_tri_parent_of: 'ownership_control',
    fiscally_sponsored_by: 'ownership_control',
    gleif_direct_parent: 'ownership_control',
    gleif_fund_managed_by: 'ownership_control',
    gleif_subfund_of: 'ownership_control',
    gleif_ultimate_parent: 'ownership_control',
    majority_owned_by: 'ownership_control',
    nuclear_licensee_of: 'ownership_control',
    owned_by: 'ownership_control',
    parent_of: 'ownership_control',
    pudl_ex21_subsidiary_of: 'ownership_control',
    related_taxable_org: 'ownership_control',
    ror_parent_of: 'ownership_control',
    ror_successor_of: 'ownership_control',
    sec_adv_direct_owner_of: 'ownership_control',
    sec_adv_indirect_owner_of: 'ownership_control',
    state_charter_merged_into: 'ownership_control',
    subsidiary_of: 'ownership_control',
    telecom_holding_subsidiary_of: 'ownership_control',
    ten_percent_owner_of: 'ownership_control',
    ultimate_parent: 'ownership_control',
    // grants_payments (5)
    election_vendor_paid_by: 'grants_payments',
    granted_to: 'grants_payments',
    manufactures_covered_drug: 'grants_payments',
    paid_vendor: 'grants_payments',
    pharma_payment_to_hospital: 'grants_payments',
    // sanctions_exclusions (12)
    blocked_by: 'sanctions_exclusions',
    debarred_by: 'sanctions_exclusions',
    designated_by: 'sanctions_exclusions',
    enforcement_action_against: 'sanctions_exclusions',
    excluded_by: 'sanctions_exclusions',
    excluded_by_agency: 'sanctions_exclusions',
    fec_enforcement_respondent: 'sanctions_exclusions',
    ofac_related_to: 'sanctions_exclusions',
    ofac_sdn: 'sanctions_exclusions',
    protested_procurement_at: 'sanctions_exclusions',
    sam_exclusion: 'sanctions_exclusions',
    sanctioned_by: 'sanctions_exclusions',
    // revolving_door_hearings (20)
    appointed_by: 'revolving_door_hearings',
    appointed_to: 'revolving_door_hearings',
    committee_member: 'revolving_door_hearings',
    educated_at: 'revolving_door_hearings',
    employed_by_government_unit: 'revolving_door_hearings',
    faca_committee_member_of: 'revolving_door_hearings',
    former_official_of: 'revolving_door_hearings',
    judge_of: 'revolving_door_hearings',
    law_firm_appeared_in_court: 'revolving_door_hearings',
    leases_facility_from: 'revolving_door_hearings',
    listed_affiliation_at_hearing: 'revolving_door_hearings',
    litigated_in_court: 'revolving_door_hearings',
    panel_colleague_of: 'revolving_door_hearings',
    represented_at_hearing: 'revolving_door_hearings',
    state_chamber_of: 'revolving_door_hearings',
    state_legislator_in: 'revolving_door_hearings',
    state_official_dual_employment: 'revolving_door_hearings',
    testified_before: 'revolving_door_hearings',
    testified_representing: 'revolving_door_hearings',
    witness_at: 'revolving_door_hearings',
  };

  const predicates = Object.keys(expectedAll);
  assert.equal(predicates.length, 127);
  assert.equal(Object.keys(RELATIONSHIP_FAMILY_PREDICATES).length, 6);
  for (const [predicate, expectedFamily] of Object.entries(expectedAll)) {
    const actual = classifyRelationshipFamily(predicate);
    assert.notEqual(actual, 'other');
    assert.equal(actual, expectedFamily);
    assert.equal(classifyRelationshipFamily(`  ${predicate.toUpperCase()}  `), expectedFamily);
    assert.equal(RELATIONSHIP_FAMILY_PREDICATES[expectedFamily].has(predicate), true);
  }

  const seen = new Map<string, string>();
  for (const [family, set] of Object.entries(RELATIONSHIP_FAMILY_PREDICATES)) {
    for (const pred of set) {
      assert.equal(seen.has(pred), false, `duplicate predicate ${pred}`);
      seen.set(pred, family);
    }
  }
  assert.equal(seen.size, predicates.length);
  assert.equal(classifyRelationshipFamily('unrecognized_custom_edge'), 'other');
});

test('every type is in exactly one group, and an unknown type in none', () => {
  const types = RELATIONSHIP_GROUPS.flatMap((group) => group.types);
  assert.equal(new Set(types).size, types.length);
  assert.equal(relationshipGroupOf(' Officer_Of ')?.id, 'staff');
  assert.equal(relationshipGroupOf('director_of')?.id, 'boards');
  assert.equal(relationshipGroupOf('appointed_to')?.id, 'appointments');
  assert.equal(relationshipGroupOf('audited_by')?.id, 'services');
  assert.equal(relationshipGroupOf('new_director_of'), undefined);
  assert.equal(listOfConnection('new_director_of', 'outgoing'), 'other');
  assert.equal(listOfConnection('subsidiary_of', 'outgoing'), 'parents');
  assert.equal(listOfConnection('cms_direct_owner_of', 'outgoing'), 'subsidiaries');
  assert.equal(listOfConnection('ten_percent_owner_of', 'outgoing'), 'ownership');
});

test('a search narrowed to a group leaves out the other groups of its family', () => {
  const vocab = ['director_of', 'officer_of', 'lobbies_for'];
  assert.equal(buildAllowedRelTypeBitset(vocab), null);
  assert.deepEqual([...buildAllowedRelTypeBitset(vocab, ['boards_leadership'])!], [1, 1, 0]);
  assert.deepEqual([...buildAllowedRelTypeBitset(vocab, [], ['boards'])!], [1, 0, 0]);
  assert.deepEqual([...buildAllowedRelTypeBitset(vocab, [], ['staff', 'lobbying_domestic'])!], [0, 1, 1]);
});

test('Edge-Balanced Two-Tier BiBFS excludes hub_class conduits in Tier 1, allows them in Tier 2 with badges, and balances cumulative edge work', () => {
  // Prototype-pollution / Object.prototype key safety on encodeConduitHubClass
  for (const nonConduit of ['none', '', 'constructor', 'toString', '__proto__', 'valueOf', null, undefined]) {
    assert.equal(encodeConduitHubClass(nonConduit), 0, `expected 0 for ${String(nonConduit)}`);
  }
  for (const cls of ['daf_conduit', 'gov_chamber', 'registered_agent', 'fund_custodian'] as const) {
    assert.equal(decodeConduitHubClass(encodeConduitHubClass(cls)), cls);
  }

  // Cumulative edge-degree balance (Cerf et al. 2410.22186v1): never expand a 10K hub before balanced backward layers
  assert.equal(shouldExpandForward(0, 10_000, 0, 3), false);
  assert.equal(shouldExpandForward(0, 10_000, 3, 20), false);
  assert.equal(shouldExpandForward(0, 10_000, 23, 400), false);
  assert.equal(shouldExpandForward(0, 10_000, 423, 12_000), true);
  assert.equal(shouldExpandForward(100, 50, 120, 30), false); // tied cumulative 150 vs 150 -> smaller step (bStep 30 < fStep 50)
  assert.equal(shouldExpandForward(100, 30, 120, 30), true); // smaller cumulative (130 < 150)

  const vocab = ['granted_to', 'director_of', 'gleif_fund_managed_by'];
  const nodes = [
    makeNode(0, 'org:donor', 'Donor Corp', 4),
    makeNode(1, 'org:daf', 'Mega DAF Trust', 10, 10, 1, 'daf_conduit'),
    makeNode(2, 'org:bridge_a', 'Board Bridge A', 3),
    makeNode(3, 'org:bridge_b', 'Board Bridge B', 3),
    makeNode(4, 'org:recipient', 'Recipient Org', 4),
    makeNode(5, 'org:custodian', 'Custody Bank', 12, 12, 1, 'fund_custodian'),
    makeNode(6, 'org:custodian_only', 'Custodian-Only Fund', 2),
    makeNode(7, 'org:reg_agent', 'Charter Agent LLC', 6, 6, 1, 'registered_agent'),
    makeNode(8, 'org:chamber', 'State Assembly', 8, 8, 2, 'gov_chamber'),
    makeNode(9, 'org:chamber_only', 'Chamber-Only Target', 2),
  ];
  const edges = [
    { edge_idx: 0, src_idx: 0, dst_idx: 1, rel_type_id: 0, flags: STRICT }, // donor -> DAF
    { edge_idx: 1, src_idx: 1, dst_idx: 4, rel_type_id: 0, flags: STRICT }, // DAF -> recipient
    { edge_idx: 2, src_idx: 0, dst_idx: 2, rel_type_id: 1, flags: STRICT }, // donor -> bridge_a
    { edge_idx: 3, src_idx: 2, dst_idx: 3, rel_type_id: 1, flags: STRICT }, // bridge_a -> bridge_b
    { edge_idx: 4, src_idx: 3, dst_idx: 4, rel_type_id: 1, flags: STRICT }, // bridge_b -> recipient
    { edge_idx: 5, src_idx: 0, dst_idx: 5, rel_type_id: 2, flags: STRICT }, // donor -> custodian
    { edge_idx: 6, src_idx: 5, dst_idx: 6, rel_type_id: 2, flags: STRICT }, // custodian -> custodian_only
    { edge_idx: 7, src_idx: 0, dst_idx: 7, rel_type_id: 1, flags: STRICT }, // donor -> reg_agent
    { edge_idx: 8, src_idx: 7, dst_idx: 8, rel_type_id: 1, flags: STRICT }, // reg_agent -> chamber
    { edge_idx: 9, src_idx: 8, dst_idx: 9, rel_type_id: 1, flags: STRICT }, // chamber -> chamber_only
  ];

  const csr = buildCsrGraph(nodes, edges, vocab);

  // Tier 1 skips the low-degree DAF conduit (deg=10 <= 250) and finds the 3-hop clean path
  const cleanRes = findShortestPaths(csr, { srcEntityId: 'org:donor', dstEntityId: 'org:recipient' });
  assert.equal(cleanRes.found, true);
  assert.equal(cleanRes.tierUsed, 1);
  assert.ok((cleanRes.conduitNodesSkipped ?? 0) >= 1);
  assert.deepEqual(cleanRes.paths[0].entityIds, ['org:donor', 'org:bridge_a', 'org:bridge_b', 'org:recipient']);
  assert.equal(cleanRes.paths[0].conduitHopCount, 0);
  assert.deepEqual(cleanRes.paths[0].conduitClasses, []);

  // Tier 2 fallback allows transiting through fund_custodian and attaches explicit conduit metadata
  const tier2Res = findShortestPaths(csr, { srcEntityId: 'org:donor', dstEntityId: 'org:custodian_only' });
  assert.equal(tier2Res.found, true);
  assert.equal(tier2Res.tierUsed, 2);
  assert.deepEqual(tier2Res.paths[0].entityIds, ['org:donor', 'org:custodian', 'org:custodian_only']);
  assert.equal(tier2Res.paths[0].conduitHopCount, 1);
  assert.deepEqual(tier2Res.paths[0].conduitClasses, ['fund_custodian']);
  assert.equal(tier2Res.paths[0].hopsDetail[0].toHubClass, 'fund_custodian');
  assert.equal(tier2Res.paths[0].hopsDetail[0].hubClass, 'fund_custodian');
  assert.equal(tier2Res.paths[0].hopsDetail[1].fromHubClass, 'fund_custodian');
  assert.equal(tier2Res.paths[0].hopsDetail[1].hubClass, 'fund_custodian');

  // Multi-conduit Tier 2 path (registered_agent + gov_chamber)
  const multiConduitRes = findShortestPaths(csr, { srcEntityId: 'org:donor', dstEntityId: 'org:chamber_only' });
  assert.equal(multiConduitRes.found, true);
  assert.equal(multiConduitRes.tierUsed, 2);
  assert.equal(multiConduitRes.paths[0].conduitHopCount, 2);
  assert.deepEqual(multiConduitRes.paths[0].conduitClasses, ['gov_chamber', 'registered_agent']);

  // Direct arrival at / departure from a conduit endpoint is still allowed in Tier 1 (0 intermediate conduits)
  const directConduitRes = findShortestPaths(csr, { srcEntityId: 'org:daf', dstEntityId: 'org:recipient' });
  assert.equal(directConduitRes.found, true);
  assert.equal(directConduitRes.tierUsed, 1);
  assert.equal(directConduitRes.paths[0].hops, 1);
  assert.equal(directConduitRes.paths[0].conduitHopCount, 0);
  assert.equal(directConduitRes.paths[0].hopsDetail[0].fromHubClass, 'daf_conduit');
  assert.equal(directConduitRes.paths[0].hopsDetail[0].hubClass, null);

  // Asymmetric mega-hub source vs tiny-degree target: edge-balanced expansion reaches target via backward hops
  const asymNodes: GraphNodeRow[] = [makeNode(0, 'org:hub_src', 'Mega Source', 80), makeNode(1, 'org:mid', 'Clean Mid', 2), makeNode(2, 'org:tiny_dst', 'Tiny Target', 1)];
  const asymEdges = [
    { edge_idx: 0, src_idx: 0, dst_idx: 1, rel_type_id: 1, flags: STRICT },
    { edge_idx: 1, src_idx: 1, dst_idx: 2, rel_type_id: 1, flags: STRICT },
  ];
  for (let i = 0; i < 40; i++) {
    const idx = i + 3;
    asymNodes.push(makeNode(idx, `org:spoke_${i}`, `Spoke ${i}`, 1));
    asymEdges.push({ edge_idx: idx, src_idx: 0, dst_idx: idx, rel_type_id: 1, flags: STRICT });
  }
  const asymCsr = buildCsrGraph(asymNodes, asymEdges, vocab);
  const asymRes = findShortestPaths(asymCsr, { srcEntityId: 'org:hub_src', dstEntityId: 'org:tiny_dst' });
  assert.equal(asymRes.found, true);
  assert.equal(asymRes.tierUsed, 1);
  assert.deepEqual(asymRes.paths[0].entityIds, ['org:hub_src', 'org:mid', 'org:tiny_dst']);
  assert.deepEqual(asymRes.paths[0].edgeIndices, [0, 1]);
  assert.deepEqual(asymRes.paths[0].edgeDirs, [1, 1]);
});

test('extractEgoNetwork builds 1-hop family clusters, ranks 2-hop shared neighbors with hub/visit capping, and never traverses conflicts/cycles', () => {
  const vocab = ['lobbies_for', 'director_of', 'subsidiary_of'];
  const nodes = [
    makeNode(0, 'org:center', 'Center Corp', 4, 5),
    makeNode(1, 'person:conn_a', 'Connector Alice', 3),
    makeNode(2, 'person:conn_b', 'Connector Bob', 4),
    makeNode(3, 'org:megahub', 'Megahub Agency', 600),
    makeNode(4, 'org:top_peer', 'Top Shared Peer', 4),
    makeNode(5, 'org:hub_only_peer', 'Hub-Only Peer', 2),
    makeNode(6, 'org:conflict_nb', 'Conflicted Neighbor', 2),
    makeNode(7, 'org:assumed_nb', 'Assumed Open Neighbor', 1, 2),
  ];
  const edges = [
    { edge_idx: 0, src_idx: 1, dst_idx: 0, rel_type_id: 1, flags: STRICT },
    { edge_idx: 1, src_idx: 2, dst_idx: 0, rel_type_id: 0, flags: STRICT },
    { edge_idx: 2, src_idx: 0, dst_idx: 3, rel_type_id: 0, flags: STRICT },
    { edge_idx: 3, src_idx: 1, dst_idx: 4, rel_type_id: 1, flags: STRICT },
    { edge_idx: 4, src_idx: 2, dst_idx: 4, rel_type_id: 0, flags: STRICT },
    { edge_idx: 5, src_idx: 3, dst_idx: 5, rel_type_id: 0, flags: STRICT },
    { edge_idx: 6, src_idx: 0, dst_idx: 6, rel_type_id: 2, flags: SOURCE_CONFLICT },
    { edge_idx: 7, src_idx: 7, dst_idx: 0, rel_type_id: 1, flags: ASSUMED_OPEN },
  ];

  const csr = buildCsrGraph(nodes, edges, vocab);
  const strictEgo = extractEgoNetwork(csr, { entityId: 'org:center' });

  assert.equal(strictEgo.found, true);
  assert.equal(strictEgo.totalDirectNeighbors, 3);
  assert.equal(strictEgo.hubNeighborsSkippedForShared, 1);
  assert.equal(strictEgo.clusters.some((c) => c.neighbors.some((n) => n.entityId === 'org:conflict_nb')), false);
  assert.equal(strictEgo.clusters.some((c) => c.neighbors.some((n) => n.entityId === 'org:assumed_nb')), false);

  assert.equal(strictEgo.sharedPeers.length, 1);
  assert.equal(strictEgo.sharedPeers[0].entityId, 'org:top_peer');
  assert.equal(strictEgo.sharedPeers[0].sharedCount, 2);
  assert.deepEqual(
    strictEgo.sharedPeers[0].sharedConnectors.map((c) => c.entityId),
    ['person:conn_a', 'person:conn_b']
  );

  const openEgo = extractEgoNetwork(csr, { entityId: 'org:center', includeAssumedOpen: true });
  assert.equal(openEgo.totalDirectNeighbors, 4);
  assert.equal(
    openEgo.clusters.some((c) => c.neighbors.some((n) => n.entityId === 'org:assumed_nb' && n.assumedOpenOnly)),
    true
  );
  assert.equal(openEgo.clusters.some((c) => c.neighbors.some((n) => n.entityId === 'org:conflict_nb')), false);

  const cappedEgo = extractEgoNetwork(csr, { entityId: 'org:center', maxConnectorsForShared: 1 });
  assert.equal(cappedEgo.sharedPeersTruncated, true);
  assert.equal(cappedEgo.sharedPeers.length, 1);
  assert.equal(cappedEgo.sharedPeers[0].sharedCount, 1);
  assert.deepEqual(
    cappedEgo.sharedPeers[0].sharedConnectors.map((c) => c.entityId),
    ['person:conn_a']
  );

  // Per-predicate directionality when mixed incoming & outgoing edges connect the same neighbor
  const mixedCsr = buildCsrGraph(
    [makeNode(0, 'org:center', 'Center', 2), makeNode(1, 'org:peer', 'Peer', 2)],
    [
      { edge_idx: 0, src_idx: 0, dst_idx: 1, rel_type_id: 0, flags: STRICT }, // outgoing lobbies_for
      { edge_idx: 1, src_idx: 1, dst_idx: 0, rel_type_id: 1, flags: STRICT }, // incoming director_of
    ],
    ['lobbies_for', 'director_of']
  );
  const mixedEgo = extractEgoNetwork(mixedCsr, { entityId: 'org:center' });
  const peerNb = mixedEgo.clusters[0].neighbors[0];
  assert.equal(peerNb.direction, 'both');
  assert.deepEqual(peerNb.relationshipDirections, {
    lobbies_for: 'outgoing',
    director_of: 'incoming',
  });
});

test('a two-step minimum still finds an indirect route when the direct link fills the path limit', () => {
  const graph = buildCsrGraph([
    makeNode(0, 'org:src', 'Owner', 2, 2),
    makeNode(1, 'org:mid', 'Parent', 2, 2),
    makeNode(2, 'org:dst', 'Provider', 2, 2),
  ], [
    { edge_idx: 0, src_idx: 0, dst_idx: 2, rel_type_id: 0, flags: STRICT },
    { edge_idx: 1, src_idx: 0, dst_idx: 1, rel_type_id: 0, flags: STRICT },
    { edge_idx: 2, src_idx: 1, dst_idx: 2, rel_type_id: 0, flags: STRICT },
  ], ['subsidiary_of']);
  const options = { srcEntityId: 'org:src', dstEntityId: 'org:dst', strictTransit: true, maxPaths: 1 };
  assert.deepEqual(findShortestPaths(graph, options).paths[0]?.entityIds, ['org:src', 'org:dst']);
  const indirect = findShortestPaths(graph, { ...options, minHops: 2 });
  assert.deepEqual(indirect.paths[0]?.entityIds, ['org:src', 'org:mid', 'org:dst']);
});
