import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, it } from 'node:test';
import type { PublicationV2Manifest } from '../../types/spicyEntities.ts';
import { installTestDom, uninstallTestDom } from '../../test/domSetup.ts';
import { SixDegreesView } from './SixDegreesView.tsx';

const ORIGIN = 'https://data.spicygov.ai';
const fixtures = JSON.parse(
  readFileSync(new URL('../../test/entitiesFixtures/zstdParquetFixtures.json', import.meta.url), 'utf8')
) as {
  activeConduit: { nodes: { b64: string; rows: number }; topo: { b64: string; rows: number } };
};

const activeNodesBuf = Buffer.from(fixtures.activeConduit.nodes.b64, 'base64');
const activeTopoBuf = Buffer.from(fixtures.activeConduit.topo.b64, 'base64');
const ACTIVE_NODES_URL = `${ORIGIN}/spicyentities/releases/seed-v73/graph/graph_nodes_active.parquet`;
const ACTIVE_TOPO_URL = `${ORIGIN}/spicyentities/releases/seed-v73/graph/graph_topology_active.parquet`;

const sha256 = (buf: Buffer): string => createHash('sha256').update(buf).digest('hex');

const v73ActiveManifest: PublicationV2Manifest = {
  schemaVersion: 'spicyentities.publication.v2',
  releaseId: 'seed-v73-test',
  lockSha256: 'a'.repeat(64),
  publishedAt: '2026-12-25T00:00:00Z',
  origin: ORIGIN,
  baseUrl: `${ORIGIN}/spicyentities`,
  statutoryNotice: 'Publishable only.',
  privacyAudit: { passed: true },
  tables: {},
  graphArtifacts: {
    audience: 'publishable',
    nodes: {
      path: 'releases/seed-v73/graph_nodes.parquet',
      url: `${ORIGIN}/spicyentities/releases/seed-v73/graph_nodes.parquet`,
      sha256: 'b'.repeat(64),
      bytes: 140_000_000,
      rows: 4_500_000,
    },
    topology: {
      path: 'releases/seed-v73/graph_topology.parquet',
      url: `${ORIGIN}/spicyentities/releases/seed-v73/graph_topology.parquet`,
      sha256: 'c'.repeat(64),
      bytes: 40_000_000,
      rows: 8_000_000,
    },
    active: {
      nodes: {
        path: 'releases/seed-v73/graph/graph_nodes_active.parquet',
        url: ACTIVE_NODES_URL,
        sha256: sha256(activeNodesBuf),
        bytes: activeNodesBuf.byteLength,
        rows: fixtures.activeConduit.nodes.rows,
      },
      topology: {
        path: 'releases/seed-v73/graph/graph_topology_active.parquet',
        url: ACTIVE_TOPO_URL,
        sha256: sha256(activeTopoBuf),
        bytes: activeTopoBuf.byteLength,
        rows: fixtures.activeConduit.topo.rows,
      },
    },
    familyShards: {},
  },
};

describe('SixDegreesView (live mount with seed-v73 graphArtifacts.active)', () => {
  let realFetch: typeof fetch;
  let realConsoleError: typeof console.error;
  let consoleErrors: string[];
  let topoFetchCount: number;
  let nodesFetchCount: number;

  beforeEach(() => {
    installTestDom();
    realFetch = globalThis.fetch;
    realConsoleError = console.error;
    consoleErrors = [];
    topoFetchCount = 0;
    nodesFetchCount = 0;

    console.error = (...args: unknown[]) => {
      consoleErrors.push(args.map((a) => String(a)).join(' '));
    };

    const files = new Map<string, Buffer>([
      [ACTIVE_NODES_URL, activeNodesBuf],
      [ACTIVE_TOPO_URL, activeTopoBuf],
    ]);
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === ACTIVE_TOPO_URL) topoFetchCount++;
      if (url === ACTIVE_NODES_URL) nodesFetchCount++;
      const buf = files.get(url);
      if (!buf) return new Response('not found', { status: 404 });
      const rangeHdr = new Headers(init?.headers).get('range');
      if (rangeHdr) {
        const m = /^bytes=(\d+)-(\d+)$/.exec(rangeHdr);
        const start = Number(m![1]);
        const end = Math.min(buf.byteLength - 1, Number(m![2]));
        const slice = buf.subarray(start, end + 1);
        return new Response(new Uint8Array(slice), {
          status: 206,
          headers: {
            'Content-Length': String(slice.byteLength),
            'Content-Range': `bytes ${start}-${end}/${buf.byteLength}`,
          },
        });
      }
      return new Response(new Uint8Array(buf), {
        status: 200,
        headers: { 'Content-Length': String(buf.byteLength) },
      });
    }) as typeof fetch;
  });

  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    globalThis.fetch = realFetch;
    console.error = realConsoleError;
    uninstallTestDom();
  });

  it('executes exactly one search with zero re-render loops and renders Tier-2 conduit badges visibly', async () => {
    const { render, screen, waitFor } = await import('@testing-library/react');
    const { container } = render(
      <SixDegreesView
        manifest={v73ActiveManifest}
        manifestError={null}
        srcEntityId="org:01_donor"
        dstEntityId="org:10_gov_target"
        examples={[]}
        onUpdateQuery={() => undefined}
        onNavigateEntity={() => undefined}
      />
    );

    await screen.findByText('Sanctioned Entity Co');
    await waitFor(() => {
      assert.match(container.textContent ?? '', /Passes through 2 shared intermediaries/);
    });

    // Give React an extra tick to verify no runaway re-render loop or repeat fetches occur
    await new Promise((resolve) => setTimeout(resolve, 40));

    assert.equal(topoFetchCount, 1, `Expected exactly 1 topology fetch, got ${topoFetchCount}`);
    assert.equal(nodesFetchCount, 1, `Expected exactly 1 nodes fetch, got ${nodesFetchCount}`);
    assert.equal(
      consoleErrors.some((msg) => /Maximum update depth exceeded/i.test(msg)),
      false,
      `Unexpected React update depth error: ${consoleErrors.join('\n')}`
    );
    assert.deepEqual(consoleErrors, [], `Unexpected console.error calls: ${consoleErrors.join('\n')}`);

    const text = container.textContent ?? '';
    assert.match(text, /Passes through 2 shared intermediaries/);
    assert.match(text, /Registered agent/);
    assert.match(text, /Government body/);
    assert.match(text, /Treasury OFAC/);
    assert.match(text, /Delaware Filing Agent/);
    assert.doesNotMatch(text, /Legislative chamber/);
  });

  it('renders Fund custodian conduit badge for a fund_custodian Tier-2 path with a single search', async () => {
    const { render, screen } = await import('@testing-library/react');
    const { container } = render(
      <SixDegreesView
        manifest={v73ActiveManifest}
        manifestError={null}
        srcEntityId="org:01_donor"
        dstEntityId="org:07_custodian_target"
        examples={[]}
        onUpdateQuery={() => undefined}
        onNavigateEntity={() => undefined}
      />
    );

    await screen.findByText('Custodian Only Fund');
    await new Promise((resolve) => setTimeout(resolve, 40));

    assert.equal(topoFetchCount, 1);
    assert.equal(nodesFetchCount, 1);
    assert.deepEqual(consoleErrors, []);

    const text = container.textContent ?? '';
    assert.match(text, /Passes through 1 shared intermediary/);
    assert.match(text, /Fund custodian/);
    assert.match(text, /Global Custody Bank/);
  });
});
