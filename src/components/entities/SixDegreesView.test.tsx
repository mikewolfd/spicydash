import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, it } from 'node:test';
import type { PublicationV2Manifest } from '../../types/spicyEntities.ts';
import { GRAPH_PATHS_URL } from '../../config/catalogUrls.ts';
import { installTestDom, uninstallTestDom } from '../../test/domSetup.ts';
import { forgetSiteFiles } from '../../utils/siteData.ts';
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

const pair = { srcEntityId: 'org:01_donor', dstEntityId: 'org:06_custodian', examples: [], onUpdateQuery: () => undefined };
const source = { dataset: 'organizations', key: [pair.srcEntityId], label: 'First company' };
const target = { dataset: 'organizations', key: [pair.dstEntityId], label: 'Live Custodian' };
const liveHop = { edgeId: 'roles:officer_of', direction: 'in', target };

function servePaths(reply: (body: { currentOnly: boolean; edgeIds?: string[] }) => object) {
  const files = globalThis.fetch;
  globalThis.fetch = async (url, init) => String(url) === GRAPH_PATHS_URL
    ? Response.json(reply(JSON.parse(String(init?.body))))
    : files(url, init);
}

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
    forgetSiteFiles();
    globalThis.fetch = realFetch;
    console.error = realConsoleError;
    uninstallTestDom();
  });

  it('blocks routes through intermediaries even when the live service is unavailable', async () => {
    const { render, screen, waitFor } = await import('@testing-library/react');
    const { container } = render(
      <SixDegreesView
        manifest={v73ActiveManifest}
        srcEntityId="org:01_donor"
        dstEntityId="org:10_gov_target"
        examples={[]}
        onUpdateQuery={() => undefined}
      />
    );

    await screen.findByRole('heading', { name: /No connection found under current filters/ });
    await waitFor(() => assert.doesNotMatch(container.textContent ?? '', /Passes through|Treasury OFAC|Delaware Filing Agent/));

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

  });

  it('allows a custodian as the endpoint and identifies its role', async () => {
    const { render, screen } = await import('@testing-library/react');
    const { container } = render(
      <SixDegreesView
        manifest={v73ActiveManifest}
        srcEntityId="org:01_donor"
        dstEntityId="org:06_custodian"
        examples={[]}
        onUpdateQuery={() => undefined}
      />
    );

    await screen.findByText('Global Custody Bank');
    await new Promise((resolve) => setTimeout(resolve, 40));

    assert.equal(topoFetchCount, 1);
    assert.equal(nodesFetchCount, 1);
    assert.deepEqual(consoleErrors, []);

    const text = container.textContent ?? '';
    assert.doesNotMatch(text, /Passes through/);
    assert.match(text, /Fund custodian/);
    assert.match(text, /Global Custody Bank/);
  });

  it('falls back to the pinned shard when a non-legacy reply leaves end dates unverified', async () => {
    const { render, fireEvent } = await import('@testing-library/react');
    servePaths(() => ({ start: source, paths: [{ hops: [liveHop] }] }));
    const view = render(<SixDegreesView {...pair} manifest={v73ActiveManifest} />);
    await view.findByText('Live Custodian');
    assert.equal(topoFetchCount, 0);
    fireEvent.click(view.getByLabelText(/Include past roles and filings with no end date/));
    await view.findByText('Global Custody Bank');
    assert.equal(topoFetchCount, 1);
    assert.ok(view.queryByText('Live Custodian') === null);
    assert.ok(await view.findByRole('button', { name: 'Copy verification packet' }));
  });

  it('warns about unverified end dates if there is no browser shard to check', async () => {
    const { render, fireEvent } = await import('@testing-library/react');
    servePaths(() => ({ start: source, paths: [{ hops: [liveHop] }] }));
    const view = render(<SixDegreesView {...pair} manifest={{ ...v73ActiveManifest, graphArtifacts: undefined }} />);
    await view.findByText('Live Custodian');
    fireEvent.click(view.getByLabelText(/Include past roles/));
    const alert = await view.findByRole('alert');
    assert.match(alert.textContent ?? '', /End date unverified/);
    assert.ok(view.queryByText('Live Custodian') === null);
    assert.ok(view.queryByRole('button', { name: 'Copy verification packet' }) === null);
  });

  it('offers a dated search fallback without exposing the worker or its artifact path', async () => {
    const { render, fireEvent } = await import('@testing-library/react');
    const remoteWorkerUrl = 'https://ddk-row-search.mdeeb.workers.dev/spicyentities/graph/paths';
    const view = render(<SixDegreesView {...pair} manifest={v73ActiveManifest} remoteWorkerUrl={remoteWorkerUrl} />);
    await view.findByText('Global Custody Bank');
    fireEvent.change(view.getByRole('combobox', { name: /As of year/ }), { target: { value: '2024' } });
    const alert = await view.findByRole('alert');
    assert.match(alert.textContent ?? '', /choose Current/i);
    assert.doesNotMatch(view.container.innerHTML, /workers\.dev|graph_topology|\/graph\/paths|<code/);
    assert.ok(view.queryByRole('button', { name: 'Copy verification packet' }) === null);
    assert.equal(topoFetchCount, 1, 'a browser shard cannot answer a historical search');
  });

  it('copies a formula-safe, digest-bound route with its caveat and offers identical text after denial', async () => {
    const { render, fireEvent } = await import('@testing-library/react');
    const liveDigest = 'b'.repeat(64);
    servePaths(({ currentOnly }) => ({
      start: { ...source, label: '\t =SUM(1,2)\n@next' },
      release_sha256: liveDigest, release_id: 'service-v8', conduitNodesSkipped: 4, more: true,
      paths: currentOnly ? [] : [{ hops: [{
        ...liveHop, target: { ...target, hub_class: 'fund_custodian' },
        edgeState: { assumed_open: true }, provenance: 'HYPOTHESIS_SIGNAL',
        visibility_rank: 1, attr_group_id: 7,
      }] }],
    }));
    const writes: string[] = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async (text: string) => {
        writes.push(text);
        if (writes.length > 1) throw new Error('clipboard denied');
      },
    } });
    const view = render(<SixDegreesView {...pair} manifest={v73ActiveManifest} />);
    await view.findByRole('heading', { name: /No connection found/ });
    assert.ok(view.queryByRole('button', { name: 'Copy verification packet' }) === null);
    fireEvent.click(view.getByLabelText(/Include past roles/));
    const button = await view.findByRole('button', { name: 'Copy verification packet' });
    assert.match(button.className, /min-h-11/);
    fireEvent.click(button);
    await view.findByText('Packet copied');
    assert.equal(writes.length, 1);
    const [text] = writes;
    for (const expected of [pair.srcEntityId, pair.dstEntityId, 'Live Custodian', '← `officer_of` ←', 'May have ended',
      'assumedOpen', 'Conduit policy', 'did not confirm enforcement', 'Conduits skipped — 4', 'Fund custodian',
      'seed-v73-test', v73ActiveManifest.lockSha256, 'service-v8', liveDigest, 'Partial results',
      'Unverified Lead', 'Attribution group 7', "'=SUM(1,2) @next"]) {
      assert.ok(text.includes(expected), `Missing ${expected}`);
    }
    assert.doesNotMatch(text, /[\r\t]|^\s*[=+@-]/m);
    const [body, footer] = text.split('Snapshot SHA-256 ');
    assert.ok(footer.startsWith('`' + sha256(Buffer.from(body)) + '`'));
    fireEvent.click(button);
    const fallback = await view.findByRole('textbox', { name: 'Verification packet' }) as HTMLTextAreaElement;
    assert.equal(fallback.readOnly, true);
    assert.equal(fallback.value, text);
    assert.deepEqual(writes, [text, text]);
    assert.ok(view.getByText(/copy it manually/));
    assert.ok(view.queryByText('Packet copied') === null);
    view.rerender(<SixDegreesView {...pair} manifest={null} />);
    assert.ok(view.queryByRole('textbox', { name: 'Verification packet' }) === null);
    assert.ok(view.queryByRole('button', { name: 'Copy verification packet' }) === null);
  });

  it('checks the published Ownership file after an empty parent lookup and finds the fund manager', async () => {
    const { render, fireEvent } = await import('@testing-library/react');
    const requests: string[][] = [];
    servePaths(({ edgeIds }) => {
      if (edgeIds) requests.push(edgeIds);
      return { paths: [] };
    });
    const graph = v73ActiveManifest.graphArtifacts!;
    const manifest = { ...v73ActiveManifest, graphArtifacts: {
      ...graph, active: undefined,
      familyShards: { ownership_control: { family: 'ownership_control' as const, ...graph.active! } },
    } };
    const view = render(<SixDegreesView {...pair} manifest={manifest} />);
    await view.findByRole('heading', { name: /No connection found/ });
    fireEvent.click(view.getByText('Ownership'));
    // The Parquet fixture links these names by gleif_fund_managed_by, absent from the two catalog joins.
    await view.findByText('Global Custody Bank');
    assert.equal(requests.length, 1);
    assert.equal(topoFetchCount, 1);
    assert.equal(nodesFetchCount, 1);
    assert.ok(view.queryByText(/No connection found/) === null);
  });

  it('sends supported group filters from the picker and never exports withdrawn routes', async () => {
    const { render, fireEvent } = await import('@testing-library/react');
    const seen: string[][] = [];
    servePaths(({ edgeIds }) => {
      if (edgeIds) seen.push(edgeIds);
      return { start: source, paths: [{ hops: [edgeIds
        ? { ...liveHop, edgeId: edgeIds[0], target: { ...target, withdrawn: true } }
        : liveHop] }] };
    });
    const view = render(<SixDegreesView {...pair} manifest={v73ActiveManifest} />);
    await view.findByRole('button', { name: 'Copy verification packet' });
    fireEvent.click(view.getByText('Ownership'));
    await view.findByRole('heading', { name: /No connection found/ });
    assert.equal(seen.length, 1);
    assert.ok(seen[0].includes('urn:spicyentities:relationship:organizations-parent'));
    assert.ok(view.queryByRole('button', { name: 'Copy verification packet' }) === null);
    assert.equal(topoFetchCount, 0);
  });
});
