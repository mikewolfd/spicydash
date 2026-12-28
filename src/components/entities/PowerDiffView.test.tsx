import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { DEFAULT_SPICYENTITIES_ORIGIN as origin } from '../../config/catalogUrls.ts';
import { installTestDom, uninstallTestDom } from '../../test/domSetup.ts';
import type { PublicationV2Manifest } from '../../types/spicyEntities.ts';
import { PowerDiffView } from './PowerDiffView.tsx';

const latestUrl = `${origin}/latest.json`;
const body = JSON.stringify({
  schema_version: 'spicyentities.power_diff.v1',
  privacy: { audience: 'publishable', contains_private_individuals: false },
  prev_release: { release_id: 'previous' }, curr_release: { release_id: 'current' },
  summary: {
    entities_added: 0, entities_redirected: 0, entities_split: 0, edges_added: 1, edges_ended: 0,
    edges_reopened: 0, edges_newly_conflicted: 0, leadership_changes: 0, ownership_changes: 1,
    lobbying_changes: 0, sanctions_exclusions_changes: 0,
  },
  entities_redirected: [], entities_split: [],
  buckets: { ownership: [], leadership: [], lobbying: [], sanctions_exclusions: [] },
});
const manifest: PublicationV2Manifest = {
  schemaVersion: 'spicyentities.publication.v2', releaseId: 'current', publishedAt: '', origin,
  baseUrl: origin, lockSha256: 'a'.repeat(64), privacyAudit: { passed: true }, statutoryNotice: '', tables: {},
  powerDiff: { audience: 'publishable', latestUrl, latestSha256: createHash('sha256').update(body).digest('hex') },
};

test('404 shows only the pinned comparison and scopes the LDA warning to the lobbying panel', async (t) => {
  installTestDom();
  const { render, cleanup, fireEvent } = await import('@testing-library/react');
  t.after(() => { cleanup(); uninstallTestDom(); });
  const calls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    calls.push(String(input));
    return String(input) === latestUrl ? new Response(body) : new Response(null, { status: 404 });
  });
  const view = render(<PowerDiffView manifest={manifest} />);
  await view.findByText(/latest verified comparison only/);
  assert.equal(calls.length, 2);
  assert.ok(view.queryByRole('note') === null);
  fireEvent.click(view.getByRole('button', { name: /Lobbying and foreign agents/ }));
  assert.match(view.getByRole('note').textContent ?? '', /LDA\) filing links are published.*Only affiliated organization links are held pending verification across filings/);
  view.rerender(<PowerDiffView manifest={{ ...manifest, powerDiff: { audience: 'publishable', latestUrl } }} />);
  await view.findByText('The change feed is unavailable');
  assert.equal(calls.length, 3);
  assert.ok(view.queryByText(/latest verified comparison only/) === null);
});

test('an invalid index or mismatched fallback digest cannot produce a comparison', async (t) => {
  installTestDom();
  const { render, cleanup } = await import('@testing-library/react');
  t.after(() => { cleanup(); uninstallTestDom(); });
  let requests = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    requests++;
    if (requests === 1) return Response.json({ audience: 'internal', entries: [] });
    return requests === 2 ? new Response(null, { status: 404 }) : new Response(body + ' ');
  });
  const view = render(<PowerDiffView manifest={manifest} />);
  await view.findByText(/privacy check/);
  assert.equal(requests, 1);
  view.rerender(<PowerDiffView manifest={{ ...manifest, releaseId: 'next' }} />);
  await view.findByText(/damaged/);
  assert.equal(requests, 3);
  assert.ok(view.queryByText(/latest verified/) === null);
});
