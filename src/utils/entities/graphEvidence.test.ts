import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GRAPH_MACRO_URL, GRAPH_PATHS_URL } from '../../config/catalogUrls.ts';
import { readBoundedJson } from '../api.ts';
import { createDdkSearchEngine, normalizeDdkSearchResponse } from '../ddkSearchEngine.ts';
import { providerLane, providerLink } from '../providerOwnership.ts';
import { forgetSiteFiles } from '../siteData.ts';
import { entityConnectionFileOf, unpackNames } from './connectionFiles.ts';
import { ENTITY_CONNECTION_FILES, SITE_SHARDS_SCHEMA_VERSION } from './shardConfig.ts';
import { isAllowedGraphApiUrl, queryDdkGraphNeighbors, queryDdkGraphPaths, queryDdkGraphTwoHopRecords } from './ddkGraphClient.ts';
import { buildNodeTable } from './graphCore.ts';
import { fetchMacro, stressTest } from './graphFindings.ts';
import { checkGraphAccess, MAX_FSGX_RANGE, PrivateGraphError, serviceUnavailable } from './graphRequest.ts';
import { creditLine, isPublicRecord, safeRecordTree } from './publicRecords.ts';
import { loadWitnessPack, parseWitnessPack, verificationPacket } from './witnessPack.ts';

const options = { srcEntityId: 'org:first', dstEntityId: 'org:last' };
const confirmed = { enforced: true, blockConduitTransit: true, allowConduitEndpoints: true, excludeSentinels: true };
const ref = (id: string) => ({ dataset: 'entities', key: [id] });
const hop = (id: string) => ({ target: ref(id), direction: 'out', edgeId: 'CMS:owner_of', provenance: 'ASSERTED' });
const serve = (value: unknown): typeof fetch => async () => Response.json(value);

test('a historical path request nests policy and skips direct links even if the server returns them', async () => {
  const result = await queryDdkGraphPaths(GRAPH_PATHS_URL, { ...options, maxHops: 10, minHops: 2, asOfYear: 2024 }, {
    fetchImpl: async (url, init) => {
      assert.equal(String(url), 'https://catalog.govdataatlas.com/api/graph');
      assert.equal(init?.method, 'POST');
      assert.deepEqual(JSON.parse(String(init.body)), {
        action: 'paths', catalogId: 'spicyentities', start: { dataset: 'organizations', key: ['org:first'] }, target: { dataset: 'organizations', key: ['org:last'] },
        direction: 'both', minHops: 1, maxHops: 6, currentOnly: false, asOfYear: 2024, limit: 5,
        fsgxPolicy: { blockConduitTransit: true, allowConduitEndpoints: true },
      });
      return Response.json({ fsgxPolicy: confirmed, truncated: true, paths: [
        { hops: [hop('org:last')] },
        { hops: [{ ...hop('org:mid'), edgeState: { current: false } }, hop('org:last')] },
      ] });
    },
  });
  assert.deepEqual(result.paths.map((path) => path.entityIds), [['org:first', 'org:mid', 'org:last']]);
  assert.equal(result.truncated, true);
});

test('private graph and oversized range errors never permit fallback', async () => {
  checkGraphAccess({ headerBytes: MAX_FSGX_RANGE, sliceBytes: MAX_FSGX_RANGE });
  assert.throws(() => checkGraphAccess({ headerBytes: MAX_FSGX_RANGE + 1 }), /16 MiB/);
  assert.throws(() => checkGraphAccess({ sliceBytes: -1 }), /16 MiB/);
  let reads = 0;
  const fetchImpl = async () => { reads++; return new Response(null, { status: 403 }); };
  const privateError = (error: unknown) => error instanceof PrivateGraphError && error.status === 403 && !serviceUnavailable(error);
  await assert.rejects(queryDdkGraphPaths(GRAPH_PATHS_URL, { ...options, audienceScope: 'enclave_private' }, { fetchImpl }), privateError);
  assert.equal(reads, 0);
  await assert.rejects(queryDdkGraphPaths(GRAPH_PATHS_URL, options, { fetchImpl }), privateError);
  await assert.rejects(queryDdkGraphPaths(GRAPH_PATHS_URL, options, {
    fetchImpl: serve({ paths: [], handle: { audienceScope: 'enclave_private' } }),
  }), privateError);
  await assert.rejects(queryDdkGraphPaths(GRAPH_PATHS_URL, options, {
    fetchImpl: serve({ paths: [], handle: { sliceBytes: MAX_FSGX_RANGE + 1 } }),
  }), /16 MiB/);
});

test('withdrawn judges cannot reappear through a local search duplicate, alias, or a filed suggestion', async () => {
  const judge = { dataset: 'entities', key: 'person:planted', title: 'Planted Protected Judge' };
  const local = normalizeDdkSearchResponse({ rows: [judge] }).candidates[0].match;
  const engine = createDdkSearchEngine({
    fallback: { search: async (query) => ({ query, matches: [local], dashboards: [], topics: [] }) },
    fetchImpl: serve({ rows: [judge, { ...judge, status: 'withdrawn' }, { ...judge, key: 'person:alternate', withdrawn: true }] }),
  });
  const result = await engine.search('Planted', { exact: false });
  assert.equal(result.matches.length, 0);
  assert.doesNotMatch(JSON.stringify(result), /Protected Judge|person:planted/);
  const repeat = await engine.search('Planted', {
    exact: false, onLocal: () => assert.fail('A cached withdrawal must apply before any preview'),
  });
  assert.deepEqual(repeat.matches, []);
  const hits = unpackNames({
    ids: ['person:a', 'person:b', 'person:c', 'person:d'], names: ['Planted', 'Planted', 'Public', 'Credit'],
    status: ['withdrawn', 'active', 'active', 'active'], withdrawn: [false, true, false, false],
    visibility_rank: [0, 1, 0, 1], attr_group_id: [0, 7, 0, 7], attr_groups: { 7: ['Regional registry'] },
    connections: [9, 7, 5, 4],
  });
  assert.deepEqual(hits.map((hit) => hit[1]), ['Public', 'Credit']);
  assert.equal(creditLine(hits[0][3]![0]), 'CC0-1.0 · Public domain');
  assert.equal(creditLine(hits[1][3]![0]), 'CC-BY-NC-4.0 · Regional registry · Attribution group 7');
  for (const invalid of [{ visibility_rank: 1 }, { visibility_rank: 2 }, { visibility_rank: null }, { status: ' Withdrawn ' }]) {
    assert.equal(safeRecordTree(invalid), false);
  }
});

test('one withdrawn endpoint removes the whole route, including its labels and receipts', async () => {
  const planted = { ...ref('person:judge'), status: 'withdrawn', label: 'Planted Judge' };
  const { paths } = await queryDdkGraphPaths(GRAPH_PATHS_URL, options, {
    fetchImpl: serve({ fsgxPolicy: confirmed, paths: [
      { hops: [hop('person:judge'), hop('org:last')] },
      { hops: [{ ...hop('person:judge'), target: planted }, hop('org:last')] },
      { hops: [{ ...hop('org:mid'), target: { ...ref('org:mid'), conduit: true } }, hop('org:last')] },
      { hops: [{ ...hop('org:last'), edgeState: { withdrawn: true } }] },
      { hops: [{ ...hop('org:last'), target: { ...ref('org:last'), sentinel: true } }] },
      { hops: [{ ...hop('org:last'), target: { ...ref('org:last'), visibility_rank: 1, attr_group_id: 3 } }] },
    ] }),
  });
  assert.equal(paths.length, 1);
  assert.doesNotMatch(JSON.stringify(paths), /judge|Planted/);
  assert.equal(paths[0].hopsDetail[0].credits?.[0].group, '3');
  const node = { node_idx: 0, canonical_name: 'Planted Judge', entity_id: 'person:judge',
    entity_kind: 1, strict_degree: 0, link_degree: 0, withdrawn: true };
  assert.throws(() => buildNodeTable([node]), /Restricted/);
});

test('CMS matches keep strict, assumed-open, heuristic and ungraded records separate', () => {
  const base = { audience: 'publishable', relationship_type: 'cms_indirect_owner_of', subject_entity_id: 'org:a',
    object_entity_id: 'org:b', assumed_open: false, conflict: false, evidence_grade: 'E2' };
  const lane = (row: Record<string, unknown>) => {
    const link = providerLink({ ...base, ...row });
    return link && providerLane(link);
  };
  for (const evidence_grade of ['E1', 'E2', 'E3']) {
    assert.equal(lane({ evidence_grade }), 'strict');
    assert.equal(lane({ evidence_grade, assumed_open: true }), 'open');
  }
  for (const evidence_grade of ['E4', 'E5']) {
    assert.equal(lane({ evidence_grade }), 'leads');
    assert.equal(lane({ evidence_grade, assumed_open: true }), 'leads-open');
  }
  assert.equal(lane({ evidence_grade: null, subject_system: 'cms_pac_id', object_system: 'cms_pac_id',
    asserted_by: 'cms:enrollment', subject_identifier: '123', object_identifier: '456' }), 'filings');
  for (const row of [{ conflict: true }, { conflict: null }, { evidence_grade: null }, { object_status: 'withdrawn' },
    { assumed_open: null }, { evidence_grade: 'E6' }, { provenance: 'HYPOTHESIS_SIGNAL' }]) assert.equal(lane(row), undefined);
});

test('the macro request suppresses global counts and refuses unknown tiers and withdrawn names', async () => {
  const result = await fetchMacro({ fetchImpl: async (url, init) => {
    assert.equal(String(url), GRAPH_MACRO_URL);
    assert.equal(init?.method, 'POST');
    assert.deepEqual(JSON.parse(String(init.body)), {
      collection: 'spicyentities', top_k: 20, sort_by: 'surprise', include_global_pills: false, resolve_ids: true,
    });
    const spike = { title: 'Finding', provenance: 'DERIVED' };
    return Response.json({ magic: 'FSMA0001', spikes: [
      { ...spike, id: 'one', cluster: 'hub', projection: 'one_mode' },
      { ...spike, id: 'two', provenance: 'UNKNOWN' }, { ...spike, id: 'three', subject: { withdrawn: true } },
      { ...spike, id: 'four', item: { provenance: 'HYPOTHESIS_SIGNAL' } },
    ] });
  } });
  assert.deepEqual(result.map((row) => [row.id, row.provenance, row.oneMode]),
    [['one', 'DERIVED', true], ['four', 'HYPOTHESIS_SIGNAL', false]]);
  await assert.rejects(fetchMacro({ fetchImpl: async () => new Response(null, { status: 501 }) }), serviceUnavailable);
});

test('stress tests require a one-mode projection and return plain verdicts', async () => {
  let calls = 0;
  const fetchImpl: typeof fetch = async (_, init) => {
    calls++;
    const body = JSON.parse(String(init?.body));
    if (body.action === 'expand_bridge') {
      assert.equal(body.include_semantic, false);
      return Response.json({ verdict: 'true_bridge' });
    }
    assert.equal(body.flow_mode, 'f_conflict');
    return Response.json({ cyclic_fraction: 0.375, filing_id: 'Filing 16' });
  };
  await assert.rejects(stressTest('a', 'expand_bridge', false, { fetchImpl }), /one-mode/);
  assert.equal(calls, 0);
  assert.equal((await stressTest('a', 'expand_bridge', true, { fetchImpl })).label, 'True bridge');
  await assert.rejects(stressTest('a', 'expand_bridge', true, { fetchImpl: serve({ bipartite: true, verdict: 'true_bridge' }) }));
  await assert.rejects(stressTest('a', 'expand_bridge', true, {
    fetchImpl: serve({ projection: 'bipartite', result: { verdict: 'true_bridge' } }),
  }));
  const cut = await stressTest('a', 'pinpoint_knot_cut', false, { fetchImpl });
  assert.equal(cut.detail, 'Filing 16');
  assert.doesNotMatch(JSON.stringify(cut), /0.375/);
  for (const [verdict, label] of [['resilient_core', 'Multi-Record Pattern'], ['relation_driven', 'Source-Field Quirk'],
    ['load_bearing_hub', 'Single-Hub Artifact']]) {
    assert.equal((await stressTest('a', 'what_if_remove', false, { fetchImpl: serve({ verdict }) })).detail, label);
  }
});

test('witness packs preserve exact quotes, page numbers, and the release digest and fail closed on bleed', async () => {
  const item = { provenance: 'ASSERTED', quote: 'One  line.\nNext line.', page_start: 9, page_end: 12,
    source_url: 'https://www.cms.gov/report.pdf' };
  const pack = { magic: 'FSPG0001', record_id: 'f', release_sha256: 'a'.repeat(64), page_anchored_count: 1,
    hypothesis_bleed_count: 0, items: [item] };
  const loaded = await loadWitnessPack('f', 'DERIVED', { fetchImpl: async (_, init) => {
    assert.equal(JSON.parse(String(init?.body)).params.name, 'graph_witness_pack');
    const response = { result: { structuredContent: pack } };
    return new Response('event: message\ndata: ' + JSON.stringify(response) + '\n\n', { headers: { 'content-type': 'text/event-stream' } });
  } });
  assert.ok(loaded.citation?.includes(item.quote));
  assert.ok(loaded.citation?.includes('p.9-12'));
  assert.ok(loaded.citation?.includes(pack.release_sha256));
  for (const invalid of [{ hypothesis_bleed_count: 1 }, { hypothesis_bleed_count: undefined }, { page_anchored_count: 0 },
    { release_sha256: 'a' }, { items: [{ ...item, status: 'withdrawn' }] }, { record_id: 'wrong' }]) {
    assert.throws(() => parseWitnessPack({ ...pack, ...invalid }, 'f'));
  }
  assert.equal(parseWitnessPack(pack, 'f', 'HYPOTHESIS_SIGNAL').citation, undefined);
  assert.equal(parseWitnessPack({ ...pack, items: [{ ...item, provenance: 'HYPOTHESIS_SIGNAL' }] }, 'f').citation, undefined);
});

test('only publishable string audiences can reach search, graph paths or citations', async () => {
  for (const audience of ['internal_evidence_only', 'restricted', 'internal', 'enclave_private', 'unknown', '']) {
    for (const key of ['audience', 'audienceScope', 'audience_scope']) {
      assert.equal(isPublicRecord({ [key]: audience }), false);
      assert.equal(isPublicRecord({ [key]: 'publishable' }), true);
      assert.equal(isPublicRecord({ [key]: null }), true);
    }
    const row = { dataset: 'entities', key: 'org:hidden', title: 'Internal record', audience };
    assert.equal(normalizeDdkSearchResponse({ rows: [row] }).candidates.length, 0);
    const result = await queryDdkGraphPaths(GRAPH_PATHS_URL, options, {
      fetchImpl: serve({ paths: [{ hops: [{ ...hop('org:last'), edgeState: { audience } }] }] }),
    });
    assert.equal(result.paths.length, 0);
    const item = { audience, quote: 'Private', provenance: 'ASSERTED', page_anchor: 'p.1', source_url: 'https://www.cms.gov/' };
    assert.throws(() => parseWitnessPack({ magic: 'FSPG0001', release_sha256: 'c'.repeat(64), page_anchored_count: 1,
      hypothesis_bleed_count: 0, items: [item] }, 'record'), { code: 'integrity' });
  }
  const hit = { dataset: 'entities', key: 'org:hidden', title: 'Internal record' };
  assert.equal(normalizeDdkSearchResponse({ audienceScope: 'restricted', rows: [hit] }).candidates.length, 0);
  const file = { ids: ['org:public', 'org:hidden'], names: ['Public', 'Restricted'], connections: [2, 4] };
  assert.deepEqual(unpackNames({ ...file, audience: ['publishable', 'internal_evidence_only'] }).map(([id]) => id), ['org:public']);
  assert.deepEqual(unpackNames({ ...file, audience_scope: 'restricted' }), []);
  assert.ok(isPublicRecord({ label: 'restricted', audience: 7 }));
});

test('a withdrawn proposal in formatted cells is distinct from a withdrawn identity', () => {
  const dossier = { archetype: 'federal-agency', tables: [{ rows: [{ cells: { status: 'Withdrawn' } }] }] };
  assert.ok(safeRecordTree(dossier));
  assert.ok(safeRecordTree({ withdrawn: 0 }));
  assert.ok(safeRecordTree({ object_withdrawn: 0, withdrawn: false }));
  for (const flag of [{ withdrawn: true }, { withdrawn: 1 }, { status: 'withdrawn' }, { status: 'Withdrawn' }]) {
    assert.equal(safeRecordTree({ entity_id: 'person:judge', ...flag }), false);
    assert.equal(safeRecordTree({ ...dossier, tables: [{ rows: [{ ...dossier.tables[0].rows[0], ...flag }] }] }), false);
    assert.equal(safeRecordTree({ ...dossier, references: [flag] }), false);
  }
  assert.equal(safeRecordTree({ cells: { status: 'withdrawn' } }), false);
});

test('buffered and streaming tool responses share event parsing and byte limits', async () => {
  const frame = 'event: message\r\ndata: {"result":"café"}\r\n\r\n';
  const size = new TextEncoder().encode(frame).byteLength;
  for (const buffered of [false, true]) {
    const response = (text: string) => {
      const res = new Response(text, { headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } });
      if (buffered) Object.defineProperty(res, 'body', { value: null });
      return res;
    };
    assert.deepEqual(await readBoundedJson(response(frame), size, 'witness', true), { result: 'café' });
    await assert.rejects(readBoundedJson(response(frame), size - 1, 'witness', true), /exceeded/);
    await assert.rejects(readBoundedJson(response('event: message'), size, 'witness', true), /Missing tool response/);
    await assert.rejects(readBoundedJson(response(frame), size), SyntaxError);
  }
});

test('viewer paths use catalog node tables and honor the returned endpoints, pagination and withdrawals', async () => {
  const start = { dataset: 'organizations', key: ['org:first'] };
  const target = { dataset: 'people', key: ['person:last'], external: false };
  const destination = { ...options, dstEntityId: 'person:last' };
  const edge = { ...hop('person:last'), target, edgeState: { current: true, asserted: true, conflict: false, quarantined: false } };
  const answer = {
    schema_version: 'ddk-search-graph-v2', catalog: 'urn:spicyentities:catalog:public',
    start, target, paths: [{ hops: [edge], score: 1 }], more: true, unread: false,
  };
  const result = await queryDdkGraphPaths('https://ddk.spicygov.ai/v1/graph/paths', destination, {
    fetchImpl: async (url, init) => {
      assert.equal(String(url), 'https://ddk.spicygov.ai/api/graph');
      const body = JSON.parse(String(init?.body));
      assert.deepEqual(body.start, start);
      assert.deepEqual(body.target, { dataset: 'people', key: ['person:last'] });
      return Response.json(answer);
    },
  });
  assert.equal(result.truncated, true);
  assert.deepEqual(result.paths[0].entityIds, ['org:first', 'person:last']);
  const hidden = { ...edge, target: { ...target, withheld: true } };
  assert.equal((await queryDdkGraphPaths(GRAPH_PATHS_URL, destination, {
    fetchImpl: serve({ ...answer, paths: [...answer.paths, { hops: [hidden] }] }),
  })).found, false);
  for (const invalid of [{ target: start }, { start: { ...start, withdrawn: true } }, { target: { ...target, sentinel: true } }]) {
    await assert.rejects(queryDdkGraphPaths(GRAPH_PATHS_URL, destination, { fetchImpl: serve({ ...answer, ...invalid }) }),
      (err: unknown) => !serviceUnavailable(err));
  }
});

test('explicit worker graph paths stay on the worker, keep dataset format, and send nested fsgxPolicy without excludeSentinels', async () => {
  const worker = 'https://ddk-row-search.mdeeb.workers.dev';
  assert.equal(isAllowedGraphApiUrl(worker + '/spicyentities/search'), false);
  assert.equal(isAllowedGraphApiUrl('https://other.workers.dev/v1/graph/paths'), false);
  for (const prefix of ['v1', 'spicyentities']) {
    const endpoint = worker + '/' + prefix + '/graph/paths';
    const result = await queryDdkGraphPaths(endpoint, options, {
      fetchImpl: async (url, init) => {
        assert.equal(String(url), endpoint);
        const body = JSON.parse(String(init?.body));
        assert.equal(body.start.dataset, prefix === 'v1' ? 'entities' : 'organizations');
        assert.equal('action' in body, false);
        assert.equal('catalogId' in body, false);
        assert.deepEqual(body.fsgxPolicy, { blockConduitTransit: true, allowConduitEndpoints: true });
        assert.equal('excludeSentinels' in body.fsgxPolicy, false);
        return Response.json({ paths: [
          { hops: [hop('org:last')] },
          { hops: [{ ...hop('org:mid'), target: { ...ref('org:mid'), conduit: true } }, hop('org:last')] },
        ] });
      },
    });
    assert.equal(result.paths.length, 1);
  }
  const neighborsEndpoint = worker + '/spicyentities/graph/neighbors';
  await queryDdkGraphNeighbors(neighborsEndpoint, { dataset: 'organizations', key: ['org:first'] }, {
    fetchImpl: async (url, init) => {
      assert.equal(String(url), neighborsEndpoint);
      const body = JSON.parse(String(init?.body));
      assert.equal('action' in body, false);
      assert.equal('catalogId' in body, false);
      assert.deepEqual(body.fsgxPolicy, { blockConduitTransit: true, allowConduitEndpoints: true });
      assert.equal('excludeSentinels' in body.fsgxPolicy, false);
      return Response.json({ node: { dataset: 'organizations', key: ['org:first'] }, neighbors: [] });
    },
  });
  for (const status of [501, 409]) {
    await assert.rejects(
      queryDdkGraphPaths(worker + '/spicyentities/graph/paths', options, {
        fetchImpl: async () => Response.json({ error: { code: status === 409 ? 'catalog_mismatch' : 'unsupported' } }, { status }),
      }),
      serviceUnavailable
    );
  }
  for (const status of [400, 403]) {
    await assert.rejects(
      queryDdkGraphPaths(worker + '/spicyentities/graph/paths', options, {
        fetchImpl: async () => new Response(null, { status }),
      }),
      (err: unknown) => !serviceUnavailable(err)
    );
  }
});

test('a direct-only shortest path is inconclusive when skipping direct links, unlike an empty or refused result', async () => {
  const indirect = { ...options, minHops: 2 as const };
  const direct = { hops: [hop('org:last')] };
  await assert.rejects(queryDdkGraphPaths(GRAPH_PATHS_URL, indirect, {
    fetchImpl: serve({ paths: [direct] }),
  }), serviceUnavailable);
  for (const payload of [{ paths: [] }, { paths: [], unread: true, filteredWithheld: 1 },
    { paths: [direct], filteredWithheld: 1 }, { paths: [{ ...direct, withdrawn: true }] }]) {
    const result = await queryDdkGraphPaths(GRAPH_PATHS_URL, indirect, { fetchImpl: serve(payload) });
    assert.equal(result.found, false);
  }
});

test('the viewer returns neighbors as direct hops, with a cursor and no hidden duplicates', async () => {
  // From the live Congressional Tech response for the Climate Change Education Act.
  const node = { dataset: 'bills', key: ['116-hr-2349'] };
  const committee = (code: string) => ({
    edgeId: 'urn:congressional-tech:relationship:bills_committees', direction: 'out',
    target: { dataset: 'committees', key: [code], external: false },
    edgeState: { current: true, asserted: true, conflict: false, quarantined: false },
    startYear: null, endYear: null, weight: 1,
  });
  const allowed = committee('hsed00');
  const hidden = committee('hsif00');
  const result = await queryDdkGraphNeighbors(GRAPH_PATHS_URL, node, {
    catalogId: 'congressional-tech', limit: 3,
    fetchImpl: async (url, init) => {
      assert.equal(String(url), 'https://catalog.govdataatlas.com/api/graph');
      const request = JSON.parse(String(init?.body));
      assert.equal(request.catalogId, 'congressional-tech');
      assert.equal(request.action, 'neighbors');
      assert.deepEqual(request.node, node);
      assert.deepEqual(request.fsgxPolicy, { blockConduitTransit: true, allowConduitEndpoints: true });
      assert.equal('excludeSentinels' in request.fsgxPolicy, false);
      return Response.json({
        schema_version: 'ddk-search-graph-v2', catalog: 'urn:congressional-tech:catalog:archive', node,
        neighbors: [allowed, hidden, { ...hidden, target: { ...hidden.target, withdrawn: true } },
          { ...committee('hsif18'), edgeState: { conflict: true } }],
        more: true, unread: false, nextCursor: 'g0:3',
      });
    },
  });
  assert.deepEqual(result, { neighbors: [allowed], more: true, unread: false, nextCursor: 'g0:3' });
  for (const status of [404, 500, 501]) {
    await assert.rejects(queryDdkGraphNeighbors(GRAPH_PATHS_URL, node, {
      fetchImpl: async () => new Response(null, { status }),
    }), serviceUnavailable);
  }
});

test('multi-hop catalog paths require an enforcement receipt, even when the viewer echoes the request', async () => {
  // Captured from /api/graph. The viewer omits transit and sentinel classifications.
  const ids = ['org:000b986d33b4fd51', 'org:b78ace7de39106e2', 'org:2f56032c95054975'];
  const pair = { srcEntityId: ids[0], dstEntityId: ids[2] };
  const node = (id: string) => ({ dataset: 'organizations', key: [id] });
  const hops = ids.slice(1).map((id, i) => ({
    edgeId: 'urn:spicyentities:relationship:organizations-parent', direction: i === 0 ? 'out' : 'in',
    target: { ...node(id), external: false },
    edgeState: { current: true, asserted: i === 0, conflict: false, quarantined: false },
    startYear: null, endYear: null, weight: 1,
  }));
  const answer = {
    schema_version: 'ddk-search-graph-v2', catalog: 'urn:spicyentities:catalog:public',
    start: node(ids[0]), target: node(ids[2]), paths: [{ hops, score: 1 }], more: false, unread: false,
  };
  for (const url of [GRAPH_PATHS_URL, 'https://ddk-row-search.mdeeb.workers.dev/spicyentities/graph/paths']) {
    for (const fsgxPolicy of [
      undefined,
      { ...confirmed, enforced: undefined },
      { ...confirmed, enforced: null },
      { ...confirmed, enforced: false },
      { ...confirmed, enforced: 1 },
      { ...confirmed, enforced: 'true' },
      { ...confirmed, excludeSentinels: false },
      { ...confirmed, excludeSentinels: null },
    ]) {
      await assert.rejects(queryDdkGraphPaths(url, pair, { fetchImpl: serve({ ...answer, fsgxPolicy }) }), serviceUnavailable);
      await assert.rejects(queryDdkGraphPaths(url, pair, {
        fetchImpl: serve({ ...answer, metadata: { fsgxPolicy } }),
      }), serviceUnavailable);
    }
    for (const [outer, nested] of [[confirmed, { ...confirmed, enforced: false }],
      [{ ...confirmed, enforced: false }, confirmed], [confirmed, null]]) {
      await assert.rejects(queryDdkGraphPaths(url, pair, {
        fetchImpl: serve({ ...answer, fsgxPolicy: outer, metadata: { fsgxPolicy: nested } }),
      }), serviceUnavailable);
    }
    const conduitOnlyReceipt = { enforced: true, blockConduitTransit: true, allowConduitEndpoints: true };
    const conduitResult = await queryDdkGraphPaths(url, pair, { fetchImpl: serve({ ...answer, fsgxPolicy: conduitOnlyReceipt }) });
    assert.deepEqual(conduitResult.paths[0].entityIds, ids);
    const verified = { ...answer, metadata: { fsgxPolicy: confirmed } };
    const result = await queryDdkGraphPaths(url, pair, { fetchImpl: serve(verified) });
    assert.deepEqual(result.paths[0].entityIds, ids);
    assert.equal(result.liveGraph?.policyEnforced, true);
    const both = await queryDdkGraphPaths(url, pair, { fetchImpl: serve({ ...verified, fsgxPolicy: confirmed }) });
    assert.deepEqual(both.paths[0].entityIds, ids);
    const withRoles = { ...pair, includeAssumedOpen: true };
    await assert.rejects(queryDdkGraphPaths(url, withRoles, { fetchImpl: serve(verified) }), serviceUnavailable);
    const marked = [
      { ...hops[0], target: { ...hops[0].target, assumedOpen: true } },
      { ...hops[1], edgeState: { ...hops[1].edgeState, assumedOpen: false } },
    ];
    await assert.rejects(queryDdkGraphPaths(url, pair, {
      fetchImpl: serve({ ...verified, paths: [{ hops: marked }] }),
    }), serviceUnavailable);
    const roles = await queryDdkGraphPaths(url, withRoles, { fetchImpl: serve({ ...verified, paths: [{ hops: marked }] }) });
    assert.deepEqual(roles.paths[0].hopsDetail.map((detail) => detail.assumedOpen), [true, false]);
  }
});

test('filtered shortest paths are inconclusive, including a direct link beside a blocked detour', async () => {
  const direct = { hops: [hop('org:last')] };
  const blocked = { hops: [{ ...hop('org:mid'), target: { ...ref('org:mid'), conduit: true } }, hop('org:last')] };
  for (const path of [blocked, { hops: [{ ...hop('org:last'), edgeState: { conflict: true } }] },
    { hops: [{ ...hop('org:last'), target: { ...ref('org:last'), assumedOpen: 'unknown' } }] },
    { hops: [{ ...hop('org:last'), target: { ...ref('org:last'), sentinel: true } }] }]) {
    await assert.rejects(queryDdkGraphPaths(GRAPH_PATHS_URL, options, {
      fetchImpl: serve({ paths: [path], fsgxPolicy: confirmed }),
    }), serviceUnavailable);
  }
  await assert.rejects(queryDdkGraphPaths(GRAPH_PATHS_URL, { ...options, minHops: 2 }, {
    fetchImpl: serve({ paths: [direct, blocked], fsgxPolicy: confirmed }),
  }), serviceUnavailable);
});

test('neighbor withdrawals apply to the entire table key and retain unrelated rows with the same prefix', async () => {
  const node = { dataset: 'dim-state', key: ['VA'] };
  const neighbor = (dataset: string, key: string[], withheld = false) => ({
    ...hop('unused'), target: { dataset, key, withheld },
  });
  const keep = [neighbor('counts', ['VA', '2024']), neighbor('budgets', ['VA', '2022'])];
  const result = await queryDdkGraphNeighbors(GRAPH_PATHS_URL, node, {
    fetchImpl: serve({ node, neighbors: [
      neighbor('counts', ['VA', '2022']), ...keep, neighbor('counts', ['VA', '2022'], true),
      neighbor('entities', ['org:one']), neighbor('entities', ['org:one'], true),
    ] }),
  });
  assert.deepEqual(result.neighbors, keep);
});

test('withheld and withdrawn flags reject any nonzero value, including nested source flags', () => {
  for (const flag of ['withheld', 'src_withheld', 'targetWithheld', 'withdrawn', 'src_withdrawn', 'targetWithdrawn']) {
    for (const value of [null, undefined, false, 0, BigInt(0)]) assert.equal(safeRecordTree({ nested: { [flag]: value } }), true);
    for (const value of [true, 1, 2, BigInt(1), 'yes', 'false']) assert.equal(safeRecordTree({ nested: { [flag]: value } }), false);
  }
});

test('live counts distinguish unreported, invalid and zero, and hub classes identify endpoints only', async () => {
  const path = {
    start: { ...ref('org:first'), hub_class: 'registered_agent' },
    hops: [{ ...hop('org:last'), target: { ...ref('org:last'), hubClass: 'fund_custodian', conduit: true } }],
  };
  const search = (metadata: object) => queryDdkGraphPaths(GRAPH_PATHS_URL, options, {
    fetchImpl: serve({ ...metadata, paths: [path] }),
  });
  const result = await search({ fsgxPolicy: { ...confirmed, conduitNodesSkipped: 7 }, hub_nodes_skipped: 3 });
  assert.equal(result.conduitNodesSkipped, 7);
  assert.equal(result.hubNodesSkipped, 3);
  assert.match(result.hubCapExplanation, /7 pass-through intermediaries/);
  const [step] = result.paths[0].hopsDetail;
  assert.equal(step.fromHubClass, 'registered_agent');
  assert.equal(step.toHubClass, 'fund_custodian');
  assert.equal(step.hubClass, undefined);
  assert.equal((await search({ conduitNodesSkipped: 0 })).conduitNodesSkipped, 0);
  const nested = await search({ metadata: { fsgxPolicy: { ...confirmed, conduitNodesSkipped: 4 },
    telemetry: { hub_nodes_skipped: 0 } } });
  assert.equal(nested.conduitNodesSkipped, 4);
  assert.equal(nested.hubNodesSkipped, 0);
  assert.equal((await search({ telemetry: { conduit_nodes_skipped: 2 } })).conduitNodesSkipped, 2);
  for (const metadata of [{}, { conduitNodesSkipped: -1 }, { conduitNodesSkipped: 0.5 },
    { conduitNodesSkipped: 0, metadata: { telemetry: { conduitNodesSkipped: 2 } } },
    { conduitNodesSkipped: '0' }, { conduitNodesSkipped: 0, stats: { conduit_nodes_skipped: 2 } }]) {
    const unknown = await search(metadata);
    assert.equal(unknown.conduitNodesSkipped, undefined);
    assert.equal(unknown.hubNodesSkipped, undefined);
    assert.match(unknown.hubCapExplanation, /did not report/);
  }
  const same = await queryDdkGraphPaths(GRAPH_PATHS_URL, { ...options, dstEntityId: options.srcEntityId });
  assert.equal(same.conduitNodesSkipped, undefined);
  for (const classification of [{ hubClass: 'gov_chamber' }, { hub_class: 1 }, { hub_class: 'new_class' }]) {
    const middle = { ...hop('org:mid'), target: { ...ref('org:mid'), conduit: false, ...classification } };
    await assert.rejects(queryDdkGraphPaths(GRAPH_PATHS_URL, options, {
      fetchImpl: serve({ fsgxPolicy: confirmed, paths: [{ hops: [middle, hop('org:last')] }] }),
    }), serviceUnavailable);
  }
});

test('live filters use catalog edge IDs or legacy families, and cannot override policy or broaden the selection', async () => {
  const parent = 'urn:spicyentities:relationship:organizations-parent';
  const child = 'urn:spicyentities:relationship:organizations-child-organizations';
  const edge = { ...hop('org:last'), edgeId: child };
  const selected = { ...options, relationshipFamilies: ['ownership_control'] as const };
  const result = await queryDdkGraphPaths(GRAPH_PATHS_URL, selected, {
    fetchImpl: async (_, init) => {
      const body = JSON.parse(String(init?.body));
      assert.deepEqual(body.edgeIds, [parent, child]);
      assert.equal(body.relationshipFamilies, undefined);
      assert.equal(body.fsgxPolicy.blockConduitTransit, true);
      return Response.json({ paths: [{ hops: [edge] }] });
    },
  });
  assert.equal(result.paths[0].hopsDetail[0].family, 'ownership_control');
  const middle = { ...hop('org:middle'), edgeId: parent };
  for (const hops of [[middle, edge], [hop('org:last')]]) {
    await assert.rejects(queryDdkGraphPaths(GRAPH_PATHS_URL, selected, {
      fetchImpl: serve({ paths: [{ hops }] }),
    }), serviceUnavailable);
  }
  await assert.rejects(queryDdkGraphPaths(GRAPH_PATHS_URL, { ...options, relationshipGroups: ['boards', 'ownership'] }, {
    fetchImpl: async () => assert.fail('An incomplete mapping must not search a subset'),
  }), serviceUnavailable);
  const legacy = 'https://ddk-row-search.mdeeb.workers.dev/v1/graph/paths';
  await queryDdkGraphPaths(legacy, { ...options, relationshipGroups: ['boards'] }, {
    fetchImpl: async (_, init) => {
      const body = JSON.parse(String(init?.body));
      assert.deepEqual(body.relationshipFamilies, ['boards_leadership']);
      assert.deepEqual(body.fsgxPolicy, { blockConduitTransit: true, allowConduitEndpoints: true });
      assert.equal('excludeSentinels' in body.fsgxPolicy, false);
      return Response.json({ paths: [{ hops: [{ ...edge, edgeId: 'roles:director_of' }] }] });
    },
  });
  const node = ref(options.srcEntityId);
  const neighbors = await queryDdkGraphNeighbors(GRAPH_PATHS_URL, node, {
    edgeIds: [child, child],
    fetchImpl: async (_, init) => {
      assert.deepEqual(JSON.parse(String(init?.body)).edgeIds, [child]);
      return Response.json({ node, neighbors: [edge, middle] });
    },
  });
  assert.deepEqual(neighbors.neighbors, [edge]);
});

test('an unmarked role makes even a mixed live reply inconclusive without retrying a privacy refusal', async () => {
  const requested = { ...options, includeAssumedOpen: true };
  const dated = { hops: [{ ...hop('org:last'), edgeState: { assumedOpen: false } }] };
  const unmarked = { hops: [hop('org:last')] };
  for (const paths of [[unmarked], [dated, unmarked]]) {
    await assert.rejects(queryDdkGraphPaths(GRAPH_PATHS_URL, requested, { fetchImpl: serve({ paths }) }),
      (error: unknown) => serviceUnavailable(error) && error instanceof Error && error.message === 'End date unverified');
  }
  const withheld = await queryDdkGraphPaths(GRAPH_PATHS_URL, requested, {
    fetchImpl: serve({ paths: [unmarked], filteredWithheld: 1 }),
  });
  assert.equal(withheld.found, false);
});

test('Ownership skips parent-only searches for people, government units and indirect-only routes', async () => {
  const selection = { ...options, relationshipGroups: ['ownership'] as const };
  let calls = 0;
  const fetchImpl = async () => { calls++; return Response.json({ paths: [] }); };
  for (const pair of [{ srcEntityId: 'person:first' }, { dstEntityId: 'person:last' },
    { srcEntityId: 'gov_unit:first' }, { dstEntityId: 'gov_unit:last' }, { minHops: 2 as const }]) {
    await assert.rejects(queryDdkGraphPaths(GRAPH_PATHS_URL, { ...selection, ...pair }, { fetchImpl }), serviceUnavailable);
  }
  await assert.rejects(queryDdkGraphNeighbors(GRAPH_PATHS_URL, ref(options.srcEntityId), {
    relationshipFamilies: ['ownership_control'], fetchImpl,
  }), serviceUnavailable);
  assert.equal(calls, 0);
});

test('Ownership treats empty parent joins as inconclusive, while explicit edges and privacy refusals stay final', async () => {
  const selection = { ...options, relationshipFamilies: ['ownership_control'] as const };
  const empty = { paths: [] };
  const requests: { maxHops: number; parentLookup?: boolean }[] = [];
  await assert.rejects(queryDdkGraphPaths(GRAPH_PATHS_URL, selection, {
    fetchImpl: async (_, init) => {
      requests.push(JSON.parse(String(init?.body)));
      return Response.json(empty);
    },
  }), serviceUnavailable);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].maxHops, 1);
  assert.equal(requests[0].parentLookup, undefined);
  const exact = await queryDdkGraphPaths(GRAPH_PATHS_URL, {
    ...options, edgeIds: ['urn:spicyentities:relationship:organizations-parent'],
  }, { fetchImpl: serve(empty) });
  assert.equal(exact.found, false);
  const withheld = await queryDdkGraphPaths(GRAPH_PATHS_URL, selection, {
    fetchImpl: serve({ ...empty, filteredWithheld: 1 }),
  });
  assert.equal(withheld.found, false);
});

for (const visibility of ['public', 'unlisted', 'withdrawn', 'restricted']) {
  test(`ID-only packet uses the live release when an intermediate is ${visibility}`, async (t) => {
    forgetSiteFiles();
    t.after(forgetSiteFiles);
    const origin = 'https://data.spicygov.ai';
    const prefix = 'releases/seed-v74/site-shards';
    const baseUrl = `${origin}/spicyentities/${prefix}`;
    const manifest = {
      schemaVersion: 'spicyentities.publication.v2' as const, releaseId: 'seed-v74', lockSha256: 'a'.repeat(64),
      origin, baseUrl: origin + '/spicyentities', publishedAt: '2026-12-26T00:00:00Z',
      privacyAudit: { passed: true as const }, statutoryNotice: '', tables: {},
      siteShards: { schemaVersion: SITE_SHARDS_SCHEMA_VERSION, baseUrl, prefix,
        connectionsPrefix: 'entity-connections', namesPrefix: 'entity-names', connectionBuckets: ENTITY_CONNECTION_FILES },
    };
    const ids = [options.srcEntityId, 'person:bridge', options.dstEntityId];
    const names = ['First Company', 'Newly Filed Name', 'Last Company'];
    const urls = ids.map((id) => `${baseUrl}/${entityConnectionFileOf(id)}.json.gz`);
    const reads: string[] = [];
    t.mock.method(globalThis, 'fetch', async (url: RequestInfo | URL) => {
      reads.push(String(url));
      const index = urls.indexOf(String(url));
      // The old static build still lists the intermediate as public.
      if (String(url).endsWith('entity-shards-config.json.gz')) return Response.json({ mode: 'local', releaseId: 'seed-v73' });
      if (index < 0) return Response.json({ ids, names: ids.map(() => 'Stale public name') });
      if (index === 1 && visibility === 'unlisted') return Response.json({ ids: [], names: [] });
      return Response.json({ ids: [ids[index]], names: [names[index]],
        withdrawn: [index === 1 && visibility === 'withdrawn'],
        audience: [index === 1 && visibility === 'restricted' ? 'restricted' : 'publishable'] });
    });
    const result = await queryDdkGraphPaths(GRAPH_PATHS_URL, options, {
      fetchImpl: serve({ fsgxPolicy: confirmed, paths: [{ hops: [hop(ids[1]), hop(ids[2])] }] }),
    });
    const packet = await verificationPacket(result, manifest);
    if (visibility === 'public') {
      assert.ok(packet);
      for (const value of [...names, manifest.releaseId, manifest.lockSha256]) assert.ok(packet.includes(value));
      assert.doesNotMatch(packet, /Stale public name/);
    } else {
      assert.equal(packet, null);
    }
    assert.deepEqual(reads.sort(), urls.sort(), 'each ID must be checked once against the live release');
  });
}

test('legacy worker paths also require explicit policy enforcement before showing a second hop', async () => {
  const url = 'https://ddk-row-search.mdeeb.workers.dev/v1/graph/paths';
  const paths = [{ hops: [hop('org:mid'), hop('org:last')] }];
  for (const enforced of [undefined, null, false, 1, 'true']) {
    await assert.rejects(queryDdkGraphPaths(url, options, {
      fetchImpl: serve({ paths, fsgxPolicy: { ...confirmed, enforced } }),
    }), serviceUnavailable);
  }
  const answer = await queryDdkGraphPaths(url, options, { fetchImpl: serve({ paths, fsgxPolicy: confirmed }) });
  assert.deepEqual(answer.paths[0].entityIds, ['org:first', 'org:mid', 'org:last']);
});

test('two-step record discovery rejects every unconfirmed receipt and keeps only complete public paths', async () => {
  const start = { dataset: 'unified-agenda', key: ['0938-AU68', '202404'] };
  const via = { ...hop('2024-08363'), target: { dataset: 'federal-register', key: ['2024-08363'] } };
  const end = { ...hop('438'), target: { dataset: 'refspec:cfr-parts', key: [42, '438'] } };
  const paths = [{ hops: [via, end] }];
  const read = (payload: object) => queryDdkGraphTwoHopRecords(GRAPH_PATHS_URL, start, {
    catalogId: 'spicygov', fetchImpl: serve({ paths, start, ...payload }),
  });
  for (const enforced of [undefined, false, null, 'true', 1]) {
    await assert.rejects(read({ fsgxPolicy: { ...confirmed, enforced } }), serviceUnavailable);
    await assert.rejects(read({ metadata: { fsgxPolicy: { ...confirmed, enforced } } }), serviceUnavailable);
  }
  const denied = { ...confirmed, enforced: false };
  await assert.rejects(read({ fsgxPolicy: confirmed, metadata: { fsgxPolicy: denied } }), serviceUnavailable);
  await assert.rejects(read({ fsgxPolicy: denied, metadata: { fsgxPolicy: confirmed } }), serviceUnavailable);
  const rows = await read({ metadata: { fsgxPolicy: confirmed } });
  assert.deepEqual(rows.map(({ hop }) => hop.target.key), [[42, '438']]);
  assert.deepEqual(await read({ fsgxPolicy: confirmed }), rows);
  for (const invalid of [
    { hops: [via] }, { hops: [via, end], withdrawn: true }, { hops: [via, { ...end, target: start }] },
    { hops: [{ ...via, target: { ...via.target, hubClass: 'unknown' } }, end] },
    { hops: [via, { ...end, edgeState: { current: false } }] },
  ]) assert.deepEqual(await read({ fsgxPolicy: confirmed, paths: [invalid] }), []);
  assert.deepEqual(await read({ fsgxPolicy: confirmed, paths: [
    ...paths, { hops: [via, { ...end, target: { ...end.target, withdrawn: true } }] },
  ] }), []);
});
