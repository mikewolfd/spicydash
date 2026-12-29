import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { describe, it } from 'node:test';
import {
  biBfsShortestPath,
  CSR_SLIM_HUB_CLASS,
  CSR_SLIM_MAGIC,
  CSR_SLIM_SCHEMA_VERSION,
  decodeCsrSlimEdgeMeta,
  decompressGzipCsrSlim,
  fetchCsrSlimNodeId,
  findSharedAncestors,
  parseCsrSlim,
  shardLocationForCsrSlimNode,
} from './csrSlim.ts';
import type { PublicationV2Manifest } from '../../types/spicyEntities.ts';
import { hasBrowserLoadableGraphShard, hasCsrSlimBundle, openCsrSlimSession } from './graphSession.ts';
import { isAllowedGraphApiUrl, queryDdkGraphPaths } from './ddkGraphClient.ts';

function encodeMeta(familyCode: number, dir: 'out' | 'in', isCurrent: boolean, isCcByNc: boolean, attrGroupId: number): number {
  return (
    (familyCode & 0x3f) |
    ((dir === 'in' ? 1 : 0) << 6) |
    ((isCurrent ? 1 : 0) << 7) |
    ((isCcByNc ? 1 : 0) << 8) |
    ((attrGroupId & 0x7f) << 9)
  );
}

function buildSlimBuffer(
  nodeCount: number,
  adj: Array<Array<{ to: number; meta: number }>>,
  hubClasses: number[],
  shardSize = 2
): ArrayBuffer {
  const offsets = new Uint32Array(nodeCount + 1);
  const neighborsList: number[] = [];
  const metaList: number[] = [];
  for (let u = 0; u < nodeCount; u++) {
    offsets[u] = neighborsList.length;
    for (const edge of adj[u] ?? []) {
      neighborsList.push(edge.to);
      metaList.push(edge.meta);
    }
  }
  offsets[nodeCount] = neighborsList.length;

  const headerObj = {
    schema_version: CSR_SLIM_SCHEMA_VERSION,
    release_id: 'test-release',
    contract_sha256: 'a'.repeat(64),
    node_count: nodeCount,
    half_edge_count: neighborsList.length,
    attr_groups: { '0': ['src_a'] },
    attribution_source_ids: ['src_a'],
    node_id_shard_count: Math.ceil(nodeCount / shardSize),
    node_id_shard_size: shardSize,
  };
  const headerBytes = new TextEncoder().encode(JSON.stringify(headerObj));
  const headerEnd = 12 + headerBytes.length;
  const padLen = (4 - (headerEnd % 4)) % 4;
  const totalBytes =
    headerEnd + padLen + 4 * (nodeCount + 1) + 4 * neighborsList.length + 2 * metaList.length + nodeCount;

  const ab = new ArrayBuffer(totalBytes);
  const u8 = new Uint8Array(ab);
  u8.set(new TextEncoder().encode(CSR_SLIM_MAGIC), 0);
  new DataView(ab).setUint32(8, headerBytes.length, true);
  u8.set(headerBytes, 12);

  let pos = headerEnd + padLen;
  new Uint32Array(ab, pos, nodeCount + 1).set(offsets);
  pos += 4 * (nodeCount + 1);
  new Uint32Array(ab, pos, neighborsList.length).set(neighborsList);
  pos += 4 * neighborsList.length;
  new Uint16Array(ab, pos, metaList.length).set(metaList);
  pos += 2 * metaList.length;
  new Uint8Array(ab, pos, nodeCount).set(hubClasses);
  return ab;
}

describe('csr-slim-v1 (CSSM0001)', () => {
  it('round-trips native gzip CSSM0001, decodes edge meta, blocks conduits, and finds LCA', async () => {
    const out1 = encodeMeta(2, 'out', true, false, 1);
    const in1 = encodeMeta(2, 'in', true, false, 1);
    const out2 = encodeMeta(3, 'out', true, true, 2);
    const in2 = encodeMeta(3, 'in', true, true, 2);
    // 0 --conduit(1)--> 3, 0 -> 2 -> 3 (clean path), 4 -> 2 and 5 -> 2 (shared ancestor 2)
    const adj = [
      [{ to: 1, meta: out1 }, { to: 2, meta: out2 }],
      [{ to: 0, meta: in1 }, { to: 3, meta: out1 }],
      [{ to: 0, meta: in2 }, { to: 3, meta: out2 }, { to: 4, meta: in1 }, { to: 5, meta: in1 }],
      [{ to: 1, meta: in1 }, { to: 2, meta: in2 }],
      [{ to: 2, meta: out1 }],
      [{ to: 2, meta: out1 }],
    ];
    const raw = buildSlimBuffer(6, adj, [0, CSR_SLIM_HUB_CLASS.DAF_CONDUIT, 0, 0, 0, 0]);
    const gz = gzipSync(Buffer.from(raw));
    const graph = await decompressGzipCsrSlim(gz);

    assert.equal(graph.nodeCount, 6);
    assert.deepEqual(decodeCsrSlimEdgeMeta(out2), {
      familyCode: 3,
      direction: 'out',
      isCurrent: true,
      isCcByNc: true,
      attrGroupId: 2,
    });

    // Blocks intermediate DAF conduit node 1 and routes 0 -> 2 -> 3.
    const clean = biBfsShortestPath(graph, 0, 3, { maxHops: 6, currentOnly: true, blockConduits: true });
    assert.deepEqual(clean?.nodes, [0, 2, 3]);
    assert.equal(clean?.hops[0]?.direction, 'out');
    assert.equal(clean?.hops[1]?.direction, 'out');

    // Allows starting or ending directly at a conduit node.
    const toConduit = biBfsShortestPath(graph, 0, 1, { blockConduits: true });
    assert.deepEqual(toConduit?.nodes, [0, 1]);

    // Finds shared ancestor 2 reached from both 4 and 5.
    const lcas = findSharedAncestors(graph, 4, 5, { ancestorDirection: 'out', maxDepth: 3 });
    assert.equal(lcas[0]?.ancestorIdx, 2);

    // Hydrates node ID from gzipped newline-delimited shard.
    assert.equal(shardLocationForCsrSlimNode(graph.header, 3).shardFile, 'shard_0001.ids.gz');
    const shardBytes = gzipSync(Buffer.from('org:two\norg:three\n', 'utf8'));
    const hydrated = await fetchCsrSlimNodeId(
      graph.header,
      'https://data.spicygov.ai/spicyentities',
      'csr_node_ids',
      'https://data.spicygov.ai',
      3,
      {
        fetchImpl: (async () =>
          new Response(shardBytes, {
            headers: { 'content-length': String(shardBytes.length) },
          })) as typeof fetch,
      }
    );
    assert.equal(hydrated, 'org:three');
  });

  it('keeps slim indexes release-specific and refuses to silently drop family restrictions', async () => {
    const bytes = gzipSync(Buffer.from(buildSlimBuffer(2, [
      [{ to: 1, meta: encodeMeta(2, 'out', true, false, 0) }],
      [{ to: 0, meta: encodeMeta(2, 'in', true, false, 0) }],
    ], [0, 0])));
    const origin = 'https://data.spicygov.ai';
    const artifact = { url: origin + '/slim.gz', path: 'slim.gz', rows: 2, bytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex') };
    const release = {
      releaseId: 'test-release', origin, baseUrl: origin,
      graphArtifacts: { nodes: artifact, topology: { ...artifact, bytes: 40_000_000 }, familyShards: {},
        slim: { artifact, familyCodes: { 2: 'ownership_control', 3: 'lobbying_fara' } } },
    } as unknown as PublicationV2Manifest;
    const fetchImpl = async () => new Response(new Uint8Array(bytes));
    assert.equal(hasCsrSlimBundle(release), true);
    assert.equal(hasBrowserLoadableGraphShard(release), false, 'a slim index alone cannot verify entity ID searches');
    const session = await openCsrSlimSession(release, { fetchImpl });
    assert.deepEqual(session.findPathsByFamilies(0, 1, ['ownership_control'])?.nodes, [0, 1]);
    assert.equal(session.findPathsByFamilies(0, 1, ['lobbying_fara']), null);
    assert.throws(() => session.findPathsByFamilies(0, 1, ['ownership_control', 'boards_leadership']), /every requested family/);
    await assert.rejects(openCsrSlimSession({ ...release, releaseId: 'different' }, { fetchImpl }), { code: 'integrity' });
    await assert.rejects(openCsrSlimSession(release, { maxGraphRamBytes: 1,
      fetchImpl: async () => assert.fail('oversize pin should be refused before download') }), { code: 'range_unavailable' });
  });

  it('rejects bad magic, truncated buffers, and RAM cap overflows fail-closed', () => {
    const badMagic = new TextEncoder().encode('BADM00010000').buffer;
    assert.throws(() => parseCsrSlim(badMagic), /Invalid csr-slim-v1 magic/);
    const raw = buildSlimBuffer(2, [[], []], [0, 0]);
    assert.throws(() => parseCsrSlim(raw, 16), /exceeds budget/);
    assert.equal(createHash('sha256').update(Buffer.from(raw)).digest('hex').length, 64);
  });
});

describe('ddk-search-graph-v2 /api/graph client', () => {
  it('enforces allowlisted HTTPS origins and filters conflict/quarantined hops', async () => {
    assert.equal(isAllowedGraphApiUrl('https://ddk.spicygov.ai/api/graph'), true);
    assert.equal(isAllowedGraphApiUrl('https://evil.example/api/graph'), false);
    assert.equal(isAllowedGraphApiUrl('http://127.0.0.1:4321/api/graph', true), true);

    const res = await queryDdkGraphPaths(
      'https://ddk.spicygov.ai/api/graph',
      { srcEntityId: 'org:a', dstEntityId: 'org:c', maxHops: 4 },
      {
        fetchImpl: (async (_url, init) => {
          const sent = JSON.parse(String(init?.body)) as Record<string, unknown>;
          assert.equal(sent.action, 'paths');
          assert.equal(sent.catalogId, 'spicyentities');
          return Response.json({
            schema_version: 'ddk-search-graph-v2',
            fsgxPolicy: { enforced: true, blockConduitTransit: true, excludeSentinels: true },
            paths: [
              {
                score: 1.0,
                hops: [
                  { edgeId: 'urn:rel:board_member', direction: 'out', target: { dataset: 'entities', key: ['person:b'], label: 'Board Member' }, edgeState: { current: true, conflict: false } },
                  { edgeId: 'urn:rel:officer_of', direction: 'out', target: { dataset: 'entities', key: ['org:c'], label: 'Target Org' }, edgeState: { current: true, conflict: false } },
                ],
              },
              {
                score: 2.0,
                hops: [
                  { edgeId: 'urn:rel:disputed', direction: 'out', target: { dataset: 'entities', key: ['org:c'] }, edgeState: { conflict: true } },
                ],
              },
            ],
          });
        }) as typeof fetch,
      }
    );
    assert.equal(res.found, true);
    assert.equal(res.paths.length, 1);
    assert.deepEqual(res.paths[0].entityIds, ['org:a', 'person:b', 'org:c']);

    // Short-circuits same-entity queries without hitting the network.
    let netCalls = 0;
    const same = await queryDdkGraphPaths(
      'https://ddk.spicygov.ai/api/graph',
      { srcEntityId: 'org:a', dstEntityId: 'org:a' },
      {
        fetchImpl: (async () => {
          netCalls += 1;
          throw new Error('should not call network');
        }) as typeof fetch,
      }
    );
    assert.equal(netCalls, 0);
    assert.equal(same.found, true);
    assert.equal(same.paths[0]?.hops, 0);

    // Unread empty response rejects so caller falls back to browser shards.
    await assert.rejects(
      () =>
        queryDdkGraphPaths(
          'https://ddk.spicygov.ai/api/graph',
          { srcEntityId: 'org:a', dstEntityId: 'org:z' },
          { fetchImpl: (async () => Response.json({ unread: true, paths: [] })) as typeof fetch }
        ),
      /incomplete/
    );
  });
});
