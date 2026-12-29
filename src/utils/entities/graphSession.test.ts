import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { GRAPH_PATHS_URL, SPICYENTITIES_PUBLICATION_URL } from '../../config/catalogUrls.ts';
import { findPath } from '../connectionFinder.ts';
import { creditLine } from './publicRecords.ts';
import { FLAG_IS_CURRENT, FLAG_IS_LINK, FLAG_IS_STRICT_LINK } from '../../data/spicyEntitiesMeta.ts';
import type { PublicationV2Manifest } from '../../types/spicyEntities.ts';
import {
  connectGraphNodes,
  createEdgeColumns,
  estimatedNodeStringBytes,
  graphArrayBytes,
  GraphValidationError,
  MAX_EAGER_NAME_RAM_BYTES,
} from './graphCore.ts';
import {
  chooseBrowserLoadableFamily,
  fitsInBrowser,
  hasBrowserLoadableGraphShard,
  loadableFamilies,
  openGraphSession,
  shouldLoadNamesEagerly,
} from './graphSession.ts';

const ORIGIN = 'https://data.spicygov.ai';
const fixtures = JSON.parse(
  readFileSync(new URL('../../test/entitiesFixtures/zstdParquetFixtures.json', import.meta.url), 'utf8')
) as {
  publicRecords: { nodes: { b64: string }; restrictedTopology: { b64: string } };
  worker: { nodes: { b64: string }; topo: { b64: string } };
  activeConduit: { nodes: { b64: string; rows: number }; topo: { b64: string; rows: number } };
};
const files = new Map<string, Buffer>([
  [ORIGIN + '/restricted-topology', Buffer.from(fixtures.publicRecords.restrictedTopology.b64, 'base64')],
  [ORIGIN + '/licensed-nodes', Buffer.from(fixtures.publicRecords.nodes.b64, 'base64')],
  ...Object.entries(fixtures.worker).map(([name, file]): [string, Buffer] => [
    `${ORIGIN}/${name}`,
    Buffer.from(file.b64, 'base64'),
  ]),
  ...Object.entries(fixtures.activeConduit).map(([name, file]): [string, Buffer] => [
    `${ORIGIN}/active-conduit/${name}`,
    Buffer.from(file.b64, 'base64'),
  ]),
]);

function pin(name: string, rows: number) {
  const url = `${ORIGIN}/${name}`;
  const bytes = files.get(url)!;
  return { path: name, url, rows, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
}

const manifest = {
  origin: ORIGIN,
  graphArtifacts: { nodes: pin('nodes', 3), topology: pin('topo', 2), familyShards: {} },
} as unknown as PublicationV2Manifest;

const wholeFileReads: string[] = [];
const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  const bytes = files.get(url)!;
  const range = /bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get('range') ?? '');
  if (!range) {
    wholeFileReads.push(url);
    return new Response(new Uint8Array(bytes));
  }
  const [start, end] = [Number(range[1]), Number(range[2])];
  return new Response(new Uint8Array(bytes.subarray(start, end + 1)), {
    status: 206,
    headers: { 'content-range': `bytes ${start}-${end}/${bytes.length}` },
  });
}) as typeof fetch;

test('a names file over the size limit is read in part and gives the same answers', async () => {
  const { nodes, topology } = manifest.graphArtifacts!;
  assert.ok(topology.bytes < nodes.bytes, 'the fixture needs a names file larger than its connections');

  const whole = await openGraphSession(manifest, 'all', { fetchImpl });
  wholeFileReads.length = 0;
  const inPart = await openGraphSession(manifest, 'all', { fetchImpl, maxParquetBytes: topology.bytes });
  assert.deepEqual(wholeFileReads, [topology.url]);

  const pair = { srcEntityId: 'org:alpha', dstEntityId: 'org:omega' };
  const paths = await inPart.findPaths(pair);
  assert.equal(paths.found, true);
  assert.deepEqual({ ...paths, elapsedMs: 0 }, { ...(await whole.findPaths(pair)), elapsedMs: 0 });

  const network = await inPart.egoNetwork({ entityId: 'org:alpha' });
  assert.equal(network.found, true);
  assert.deepEqual(
    { ...network, elapsedMs: 0 },
    { ...(await whole.egoNetwork({ entityId: 'org:alpha' })), elapsedMs: 0 }
  );

  assert.equal((await inPart.egoNetwork({ entityId: 'org:unknown' })).found, false);
});

test('the published graph rejects internal edges between public names', async () => {
  const graphArtifacts = { ...manifest.graphArtifacts!, topology: pin('restricted-topology', 2) };
  await assert.rejects(openGraphSession({ ...manifest, graphArtifacts }, 'all', { fetchImpl }), { code: 'security' });
});

test('both eager and range-read graph nodes credit the named source behind each licensed hop', async () => {
  const topology = pin('topo', 2);
  const release = { ...manifest, attrGroups: { 9: ['Regional registry'] },
    graphArtifacts: { ...manifest.graphArtifacts!, topology, nodes: pin('licensed-nodes', 3) } };
  for (const maxParquetBytes of [undefined, topology.bytes]) {
    wholeFileReads.length = 0;
    let reads = 0;
    const session = await openGraphSession(release, 'all', {
      maxParquetBytes,
      fetchImpl: async (input, init) => { reads++; return fetchImpl(input, init); },
    });
    const pair = { srcEntityId: 'org:alpha', dstEntityId: 'org:omega' };
    const result = await session.findPaths(pair);
    const initialReads = reads;
    await session.findPaths({ ...pair, maxHops: 3 });
    assert.equal(reads, initialReads, 'another path search should reuse labels from this release');
    assert.equal(wholeFileReads.includes(release.graphArtifacts.nodes.url), maxParquetBytes === undefined);
    assert.equal(result.paths[0]?.hopsDetail.length, 2);
    for (const hop of result.paths[0].hopsDetail) {
      assert.ok(hop.credits?.map(creditLine).includes('CC-BY-NC-4.0 · Regional registry · Attribution group 9'));
    }
  }
});

test('404, 500, 501 and unconfirmed two-hop answers share a pinned graph, but a 403 or dated request never reuses it', async (t) => {
  const { nodes, topology } = manifest.graphArtifacts!;
  const publication = {
    schemaVersion: 'spicyentities.publication.v2', releaseId: 'test-release', lockSha256: 'a'.repeat(64),
    publishedAt: '2026-12-23T00:00:00Z', baseUrl: ORIGIN, privacyAudit: { passed: true },
    tables: { entities: { audience: 'publishable', rows: nodes.rows, bytes: nodes.bytes, parts: [{ ...nodes, partId: '1' }] } },
    graphArtifacts: { audience: 'publishable', nodes, topology, active: { nodes, topology } },
  };
  let status = 404;
  let liveReads = 0;
  let manifestReads = 0;
  wholeFileReads.length = 0;
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input) === GRAPH_PATHS_URL) {
      liveReads++;
      if (status === 200) return Response.json({ paths: [{ hops: ['org:unverified', 'org:omega'].map((id) => ({
        edgeId: 'owner_of', direction: 'out', target: { dataset: 'organizations', key: [id], external: false },
        edgeState: { current: true, conflict: false, quarantined: false, asserted: true },
      })) }] });
      return new Response(null, { status });
    }
    if (String(input) === SPICYENTITIES_PUBLICATION_URL) {
      manifestReads++;
      return Response.json(publication);
    }
    return fetchImpl(input, init);
  });
  const trace = (max: number) => findPath('org:alpha', 'org:omega', max);
  const [short, longer] = await Promise.all([trace(1), trace(2)]);
  assert.equal(short.found, false);
  assert.equal(longer.hopCount, 2);
  assert.equal(longer.manifest?.releaseId, publication.releaseId);
  for (status of [500, 501, 200]) {
    assert.equal((await trace(4)).manifest, longer.manifest);
  }
  await assert.rejects(findPath('org:alpha', 'org:omega', 2, { minHops: 1, asOfYear: 2024 }), { code: 'unavailable' });
  status = 403;
  await assert.rejects(trace(3), { status: 403 });
  assert.equal(liveReads, 7);
  assert.equal(manifestReads, 1);
  assert.deepEqual(wholeFileReads.sort(), [nodes.url, topology.url].sort());
});

test('names that no connection of a kind joins take no room, and are not found in it', async () => {
  const { topology } = manifest.graphArtifacts!;
  const inPart = await openGraphSession(manifest, 'all', { fetchImpl, maxParquetBytes: topology.bytes });
  const whole = await openGraphSession(manifest, 'all', { fetchImpl });
  assert.equal(whole.graph.numNodes, 3);
  const joined = new Set(whole.graph.adjNeighbor);
  assert.equal(inPart.graph.numNodes, joined.size);
});

test('every kind of connection of the v72 release can be searched, one at a time', () => {
  const shard = (bytes: number, rows: number) => ({ topology: { ...pin('topo', rows), bytes } });
  const release = {
    graphArtifacts: {
      nodes: { ...pin('nodes', 3_459_207), bytes: 108_800_000 },
      topology: { ...pin('topo', 5_914_788), bytes: 30_300_000 },
      familyShards: {
        lobbying_fara: shard(6_600_000, 1_311_399),
        boards_leadership: shard(1_300_000, 244_733),
        ownership_control: shard(18_900_000, 4_186_437),
        sanctions_exclusions: shard(180_000, 34_961),
        revolving_door_hearings: shard(860_000, 137_258),
      },
    },
  } as unknown as PublicationV2Manifest;
  assert.equal(fitsInBrowser(release, 'all'), false);
  assert.equal(loadableFamilies(release).length, 5);
  assert.equal(chooseBrowserLoadableFamily(release, 'lobbying_fara'), 'lobbying_fara');
});

test('P0-1: RAM-gated lazy name loading handles seed-v72 active CSR (504K nodes / 674K edges, 11.06 MiB nodes) cleanly under 48 MiB', async () => {
  const activeNodesRows = 504_373;
  const activeTopoRows = 674_125;
  const activeNodesBytes = Math.round(11.06 * 1024 * 1024); // 11.06 MiB (<= 20 MiB download cap!)
  const activeTopoBytes = Math.round(3.19 * 1024 * 1024); // 3.19 MiB

  const v72ActiveManifest = {
    origin: ORIGIN,
    graphArtifacts: {
      audience: 'publishable',
      nodes: { ...pin('nodes', 3_479_518), bytes: 109_402_869 },
      topology: { ...pin('topo', 5_934_524), bytes: 30_608_764 },
      active: {
        nodes: { ...pin('nodes', activeNodesRows), bytes: activeNodesBytes },
        topology: { ...pin('topo', activeTopoRows), bytes: activeTopoBytes },
      },
      familyShards: {},
    },
  } as unknown as PublicationV2Manifest;

  // Fits in browser typed-array RAM (~22.2 MiB << 48 MiB) via graphArtifacts.active
  assert.equal(fitsInBrowser(v72ActiveManifest, 'all'), true);
  assert.equal(hasBrowserLoadableGraphShard(v72ActiveManifest), true);
  assert.equal(chooseBrowserLoadableFamily(v72ActiveManifest, 'lobbying_fara'), 'all');

  // Even though nodes.bytes (11.06 MiB) <= 20 MiB, eager JS strings (~77 MiB) would blow past the 48 MiB eager-name cap
  const activePins = v72ActiveManifest.graphArtifacts!.active!;
  const arrayRam = graphArrayBytes(activeNodesRows, activeTopoRows);
  const eagerRam = arrayRam + estimatedNodeStringBytes(activeNodesRows);
  assert.ok(arrayRam < 25 * 1024 * 1024, `expected typed arrays < 25 MiB, got ${arrayRam}`);
  assert.ok(eagerRam > MAX_EAGER_NAME_RAM_BYTES, `expected eager RAM > 48 MiB, got ${eagerRam}`);
  assert.equal(shouldLoadNamesEagerly(activePins), false);

  // Build actual 504,373-node / 674,125-edge CSR in lazy mode (stringBytes = 0) without throwing GraphValidationError
  const STRICT = FLAG_IS_CURRENT | FLAG_IS_LINK | FLAG_IS_STRICT_LINK;
  const syntheticEdges = createEdgeColumns(activeTopoRows);
  for (let i = 0; i < activeTopoRows; i++) {
    syntheticEdges.edge_idx[i] = i;
    syntheticEdges.src_idx[i] = i % activeNodesRows;
    syntheticEdges.dst_idx[i] = (i + 1 + Math.floor(i / activeNodesRows)) % activeNodesRows;
    syntheticEdges.rel_type_id[i] = 0;
    syntheticEdges.flags[i] = STRICT;
  }
  const lazyTable = {
    numNodes: activeNodesRows,
    strictDegree: new Int32Array(activeNodesRows).fill(2),
    linkDegree: new Int32Array(activeNodesRows).fill(2),
    entityKinds: new Int8Array(activeNodesRows).fill(1),
    hubClasses: new Uint8Array(activeNodesRows),
    entityIds: [] as string[],
    canonicalNames: [] as string[],
    entityToIdx: new Map<string, number>(),
    stringBytes: 0,
  };
  const csr = connectGraphNodes(lazyTable, syntheticEdges, ['lobbies_for'], {
    maxRamBytes: MAX_EAGER_NAME_RAM_BYTES,
  });
  assert.equal(csr.numNodes, activeNodesRows);
  assert.equal(csr.numDirectedEdges, activeTopoRows);
  assert.ok(csr.estimatedBytes <= MAX_EAGER_NAME_RAM_BYTES);
  assert.ok(csr.estimatedBytes < 25 * 1024 * 1024);

  // Confirm eager stringBytes at this scale WOULD exceed 48 MiB and throw GraphValidationError
  assert.throws(
    () =>
      connectGraphNodes(
        { ...lazyTable, stringBytes: estimatedNodeStringBytes(activeNodesRows) },
        syntheticEdges,
        ['lobbies_for'],
        { maxRamBytes: MAX_EAGER_NAME_RAM_BYTES }
      ),
    GraphValidationError
  );

  // Verify openGraphSession takes the lazy Range path when nodes.bytes <= 20 MiB but eager RAM > maxGraphRamBytes,
  // and prefers manifest.graphArtifacts.active over oversized full topology/nodes
  const activeUrlManifest = {
    origin: ORIGIN,
    graphArtifacts: {
      audience: 'publishable',
      nodes: { path: 'full_nodes', url: `${ORIGIN}/full_nodes`, rows: 4_500_000, bytes: 140_000_000, sha256: 'a'.repeat(64) },
      topology: { path: 'full_topo', url: `${ORIGIN}/full_topo`, rows: 8_000_000, bytes: 40_000_000, sha256: 'b'.repeat(64) },
      active: {
        nodes: pin('nodes', 3),
        topology: pin('topo', 2),
      },
      familyShards: {},
    },
  } as unknown as PublicationV2Manifest;

  assert.equal(fitsInBrowser(activeUrlManifest, 'all'), true);
  // Budget tight enough that arrayBytes (94 B) fits, while arrayBytes + estimatedNodeStringBytes (574 B) exceeds it
  const tightRamBudget = graphArrayBytes(3, 2) + 64;
  assert.equal(shouldLoadNamesEagerly(activeUrlManifest.graphArtifacts!.active!, 20 * 1024 * 1024, tightRamBudget), false);
  wholeFileReads.length = 0;
  const session = await openGraphSession(activeUrlManifest, 'all', {
    fetchImpl,
    maxGraphRamBytes: tightRamBudget,
  });
  // Only topology was read whole; nodes used lazy Range reads (never downloaded whole into JS strings)
  assert.deepEqual(wholeFileReads, [`${ORIGIN}/topo`]);
  assert.ok(session.graph.estimatedBytes <= tightRamBudget);
  const pathRes = await session.findPaths({ srcEntityId: 'org:alpha', dstEntityId: 'org:omega' });
  assert.equal(pathRes.found, true);
  assert.deepEqual(pathRes.paths[0].entityIds, ['org:alpha', 'person:bridge', 'org:omega']);
});

test('real ZSTD multi-row-group Parquet with hub_class (no node col) decodes identically in eager and lazy openGraphSession with Tier-1/Tier-2 conduit badging', async () => {
  const activeNodesPin = pin('active-conduit/nodes', fixtures.activeConduit.nodes.rows);
  const activeTopoPin = pin('active-conduit/topo', fixtures.activeConduit.topo.rows);
  assert.ok(activeTopoPin.bytes < activeNodesPin.bytes);

  const conduitManifest = {
    origin: ORIGIN,
    graphArtifacts: {
      audience: 'publishable',
      nodes: { path: 'full_nodes', url: `${ORIGIN}/full_nodes`, rows: 4_500_000, bytes: 140_000_000, sha256: 'a'.repeat(64) },
      topology: { path: 'full_topo', url: `${ORIGIN}/full_topo`, rows: 8_000_000, bytes: 40_000_000, sha256: 'b'.repeat(64) },
      active: {
        nodes: activeNodesPin,
        topology: activeTopoPin,
      },
      familyShards: {},
    },
  } as unknown as PublicationV2Manifest;

  // Verify eager path
  wholeFileReads.length = 0;
  const eager = await openGraphSession(conduitManifest, 'all', { fetchImpl });
  assert.deepEqual(wholeFileReads.slice().sort(), [activeNodesPin.url, activeTopoPin.url].sort());
  assert.ok(eager.graph.hubClasses);

  // Verify lazy Range path (nodes.bytes <= 20 MiB, gated by RAM budget so openNameFile.readDegrees reads multi-RG hub_class)
  const lazyRamBudget = graphArrayBytes(activeNodesPin.rows, activeTopoPin.rows) + 128;
  assert.equal(shouldLoadNamesEagerly(conduitManifest.graphArtifacts!.active!, 20 * 1024 * 1024, lazyRamBudget), false);
  wholeFileReads.length = 0;
  const lazy = await openGraphSession(conduitManifest, 'all', {
    fetchImpl,
    maxGraphRamBytes: lazyRamBudget,
  });
  assert.deepEqual(wholeFileReads, [activeTopoPin.url]);
  assert.deepEqual(Array.from(lazy.graph.hubClasses ?? []), Array.from(eager.graph.hubClasses ?? []));
  // Confirm all 5 string values ("none", "daf_conduit", "gov_chamber", "registered_agent", "fund_custodian") decoded
  assert.deepEqual(Array.from(lazy.graph.hubClasses ?? []), [0, 0, 0, 1, 0, 4, 0, 3, 2, 0]);

  // 1. Tier-1 skips daf_conduit (org:04_daf) and takes the 3-hop clean bridge path
  const cleanPair = { srcEntityId: 'org:01_donor', dstEntityId: 'org:05_recipient' };
  const eagerClean = await eager.findPaths(cleanPair);
  const lazyClean = await lazy.findPaths(cleanPair);
  assert.equal(lazyClean.found, true);
  assert.equal(lazyClean.tierUsed, 1);
  assert.equal(lazyClean.conduitNodesSkipped, 1);
  assert.deepEqual(lazyClean.paths[0].entityIds, [
    'org:01_donor',
    'org:02_bridge_a',
    'org:03_bridge_b',
    'org:05_recipient',
  ]);
  assert.equal(lazyClean.paths[0].conduitHopCount, 0);
  assert.deepEqual({ ...lazyClean, elapsedMs: 0 }, { ...eagerClean, elapsedMs: 0 });

  // 2. Tier-2 fallback transits fund_custodian (org:06_custodian) with conduit metadata
  const custodianPair = { srcEntityId: 'org:01_donor', dstEntityId: 'org:07_custodian_target' };
  const eagerCust = await eager.findPaths(custodianPair);
  const lazyCust = await lazy.findPaths(custodianPair);
  assert.equal(lazyCust.found, true);
  assert.equal(lazyCust.tierUsed, 2);
  assert.equal(lazyCust.paths[0].conduitHopCount, 1);
  assert.deepEqual(lazyCust.paths[0].conduitClasses, ['fund_custodian']);
  assert.equal(lazyCust.paths[0].hopsDetail[0].toHubClass, 'fund_custodian');
  assert.equal(lazyCust.paths[0].hopsDetail[0].hubClass, 'fund_custodian');
  assert.equal(lazyCust.paths[0].hopsDetail[1].fromHubClass, 'fund_custodian');
  assert.equal(lazyCust.paths[0].hopsDetail[1].toName, 'Custodian Only Fund');
  assert.deepEqual({ ...lazyCust, elapsedMs: 0 }, { ...eagerCust, elapsedMs: 0 });

  // 3. Multi-conduit Tier-2 fallback transits registered_agent + gov_chamber
  const govPair = { srcEntityId: 'org:01_donor', dstEntityId: 'org:10_gov_target' };
  const eagerGov = await eager.findPaths(govPair);
  const lazyGov = await lazy.findPaths(govPair);
  assert.equal(lazyGov.found, true);
  assert.equal(lazyGov.tierUsed, 2);
  assert.equal(lazyGov.paths[0].conduitHopCount, 2);
  assert.deepEqual(lazyGov.paths[0].conduitClasses, ['gov_chamber', 'registered_agent']);
  assert.deepEqual({ ...lazyGov, elapsedMs: 0 }, { ...eagerGov, elapsedMs: 0 });
});
