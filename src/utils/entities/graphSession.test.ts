import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { PublicationV2Manifest } from '../../types/spicyEntities.ts';
import { fitsInBrowser, openGraphSession } from './graphSession.ts';

const ORIGIN = 'https://data.spicygov.ai';
const fixtures = JSON.parse(
  readFileSync(new URL('../../test/entitiesFixtures/zstdParquetFixtures.json', import.meta.url), 'utf8')
) as { worker: { nodes: { b64: string }; topo: { b64: string } } };
const files = new Map(
  Object.entries(fixtures.worker).map(([name, file]) => [`${ORIGIN}/${name}`, Buffer.from(file.b64, 'base64')])
);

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

test('one kind of connection fits in a browser at the size of the v71 release, all kinds together do not', () => {
  const sized = (topologyRows: number) =>
    ({
      graphArtifacts: {
        nodes: { ...pin('nodes', 1_231_707), bytes: 38_097_688 },
        topology: { ...pin('topo', topologyRows), bytes: 4_348_755 },
        familyShards: {},
      },
    }) as unknown as PublicationV2Manifest;
  assert.equal(fitsInBrowser(sized(825_608), 'all'), true);
  assert.equal(fitsInBrowser(sized(1_903_414), 'all'), false);
});
