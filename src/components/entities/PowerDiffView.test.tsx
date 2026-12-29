import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, test } from 'node:test';
import { DEFAULT_SPICYENTITIES_ORIGIN as origin } from '../../config/catalogUrls.ts';
import { installTestDom, uninstallTestDom } from '../../test/domSetup.ts';
import type { PublicationV2Manifest } from '../../types/spicyEntities.ts';
import { EvidenceReceiptList } from './EvidenceReceiptList.tsx';
import { PowerDiffView } from './PowerDiffView.tsx';

const latestUrl = `${origin}/latest.json`;
const body = JSON.stringify({
  schema_version: 'spicyentities.power_diff.v1',
  privacy: { audience: 'publishable', contains_private_individuals: false },
  prev_release: { release_id: 'previous' }, curr_release: { release_id: 'current' },
  summary: {
    entities_added: 0, entities_redirected: 0, entities_split: 0, edges_added: 0, edges_ended: 1,
    edges_reopened: 0, edges_newly_conflicted: 0, leadership_changes: 0, ownership_changes: 1,
    lobbying_changes: 0, sanctions_exclusions_changes: 0,
  },
  entities_redirected: [], entities_split: [],
  buckets: {
    ownership: [{
      change_kind: 'ended', relationship_key: 'example', relationship_type: 'subsidiary_of',
      subject: { entity_id: 'org:child', canonical_name: 'Example Subsidiary' },
      object: { entity_id: 'org:parent', canonical_name: 'Example Parent' },
      locators: [],
    }],
    leadership: [], lobbying: [], sanctions_exclusions: [],
  },
});
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const copyLabel = 'Copy verified change receipt';
const manifest: PublicationV2Manifest = {
  schemaVersion: 'spicyentities.publication.v2', releaseId: 'current', publishedAt: '', origin,
  baseUrl: origin, lockSha256: 'a'.repeat(64), privacyAudit: { passed: true }, statutoryNotice: '', tables: {},
  powerDiff: { audience: 'publishable', latestUrl, latestSha256: sha256(body) },
};

beforeEach(() => installTestDom());
afterEach(async () => {
  (await import('@testing-library/react')).cleanup();
  uninstallTestDom();
});

test('404 shows only the pinned comparison and scopes the LDA warning to the lobbying panel', async () => {
  const { render, fireEvent } = await import('@testing-library/react');
  const calls: string[] = [];
  const fetchImpl: typeof fetch = async (input) => {
    calls.push(String(input));
    return String(input) === latestUrl ? new Response(body) : new Response(null, { status: 404 });
  };
  const view = render(<PowerDiffView manifest={manifest} fetchImpl={fetchImpl} />);
  await view.findByText(/latest verified comparison only/);
  assert.equal(calls.length, 2);
  assert.ok(view.queryByRole('note') === null);
  fireEvent.click(view.getByRole('tab', { name: /Lobbying and foreign agents/ }));
  const note = view.getByRole('note').textContent ?? '';
  assert.match(note, /Lobbying Disclosure Act.*affiliated organization/i);
  assert.match(note, /fund.*and.*direct.*lobbying/i);
  assert.match(note, /check.*filings/i);
  view.rerender(<PowerDiffView manifest={{ ...manifest, powerDiff: { audience: 'publishable', latestUrl } }} fetchImpl={fetchImpl} />);
  await view.findByText('The change feed is unavailable');
  assert.equal(calls.length, 3);
  assert.ok(view.queryByText(/latest verified comparison only/) === null);
  assert.ok(!view.queryByText(copyLabel));
});

test('an invalid index or mismatched fallback digest cannot produce a comparison or a receipt', async () => {
  const { render } = await import('@testing-library/react');
  let requests = 0;
  const fetchImpl: typeof fetch = async () => {
    requests++;
    if (requests === 1) return Response.json({ audience: 'internal', entries: [] });
    return requests === 2 ? new Response(null, { status: 404 }) : new Response(body + ' ');
  };
  const view = render(<PowerDiffView manifest={manifest} fetchImpl={fetchImpl} />);
  await view.findByText(/privacy check/);
  assert.equal(requests, 1);
  assert.ok(!view.queryByText(copyLabel));
  view.rerender(<PowerDiffView manifest={{ ...manifest, releaseId: 'next' }} fetchImpl={fetchImpl} />);
  await view.findByText(/damaged/);
  assert.equal(requests, 3);
  assert.ok(view.queryByText(/latest verified/) === null);
  assert.ok(!view.queryByText(copyLabel));
  assert.ok(!view.container.textContent?.includes(sha256(body)));
});

test('source coverage changes do not assert that a connection ended', async () => {
  const { render } = await import('@testing-library/react');
  const view = render(<PowerDiffView manifest={manifest} latestOnly fetchImpl={async () => new Response(body)} />);
  await view.findByText('Example Subsidiary');
  assert.ok(view.getByText('Connections no longer listed'));
  assert.ok(view.getByText('No longer listed'));
  assert.ok(!view.queryByText(/^(Connections )?ended$/i));
  assert.match(view.container.textContent ?? '', /“Added”.*source.*“No longer listed”.*source/i);
});

test('change tabs wrap on phones, skip empty categories and move focus with selection', async () => {
  const { render, fireEvent, within } = await import('@testing-library/react');
  const view = render(<PowerDiffView manifest={manifest} latestOnly fetchImpl={async () => new Response(body)} />);
  await view.findByText('Example Subsidiary');
  const list = view.getByRole('tablist', { name: 'Kinds of change' });
  assert.ok(list.classList.contains('flex-wrap'));
  const tabs = within(list).getAllByRole('tab');
  assert.equal(tabs.length, 2);
  assert.match(tabs[0].textContent ?? '', /Ownership/);
  assert.match(tabs[1].textContent ?? '', /Lobbying/);
  tabs[0].focus();
  const check = (index: number) => {
    assert.ok(document.activeElement === tabs[index]);
    assert.deepEqual(tabs.map((t) => t.tabIndex), tabs.map((_, i) => i === index ? 0 : -1));
    assert.ok(tabs.every((t, i) => !t.hasAttribute('aria-pressed') && t.getAttribute('aria-selected') === String(i === index)));
    for (const tab of tabs) {
      const panel = document.getElementById(tab.getAttribute('aria-controls') ?? '');
      assert.ok(panel && tab.id && panel.getAttribute('aria-labelledby') === tab.id);
      assert.ok(panel.hidden === (tab !== tabs[index]));
    }
    assert.ok(view.getByRole('tabpanel').contains(view.getByRole('searchbox')));
  };
  check(0);
  for (const [key, next] of [['ArrowLeft', 1], ['ArrowRight', 0], ['End', 1], ['Home', 0], ['Tab', 0]] as const) {
    fireEvent.keyDown(document.activeElement!, { key });
    check(next);
  }
});

test('a receipt identifies the verified file and disappears for a comparison without a digest', async () => {
  const { render, fireEvent } = await import('@testing-library/react');
  const earlierUrl = origin + '/earlier.json';
  const unsignedUrl = origin + '/unsigned.json';
  const earlier = body.replace('"current"', '"older"');
  const entries = [
    { url: latestUrl, prevReleaseId: 'previous', currReleaseId: 'current' },
    { url: earlierUrl, prevReleaseId: 'previous', currReleaseId: 'older', sha256: sha256(earlier) },
    { url: unsignedUrl, prevReleaseId: 'previous', currReleaseId: 'unsigned' },
  ];
  const fetchImpl: typeof fetch = async (url) => {
    if (url === latestUrl) return new Response(body);
    if (url === earlierUrl) return new Response(earlier);
    if (url === unsignedUrl) return new Response(body.replace('"current"', '"unsigned"'));
    return Response.json({ entries });
  };
  const view = render(<PowerDiffView manifest={manifest} fetchImpl={fetchImpl} />);
  await view.findByText(sha256(body));
  const versions = view.getByRole('combobox');
  fireEvent.change(versions, { target: { value: earlierUrl } });
  assert.ok(!view.queryByText(sha256(body)));
  await view.findByText(sha256(earlier));
  fireEvent.click(view.getByRole('button', { name: copyLabel }));
  await view.findByText('Copied');
  const receipt = await navigator.clipboard.readText();
  for (const fact of ['previous', 'older', earlierUrl, sha256(earlier)]) assert.ok(receipt.includes(fact));
  assert.ok(!receipt.includes(sha256(body)) && !receipt.includes('Example Subsidiary'));
  fireEvent.change(versions, { target: { value: unsignedUrl } });
  await view.findByText('Example Subsidiary');
  assert.ok(!view.queryByText(sha256(earlier)));
  assert.ok(!view.queryByRole('button', { name: copyLabel }));
});

test('filing links have phone touch targets and unsafe references stay plain text', async () => {
  const { render } = await import('@testing-library/react');
  const view = render(<EvidenceReceiptList defaultOpen receipts={[
    { rawLocator: 'sample', sourceTag: 'Test', label: 'Public filing', href: 'https://example.org/filing' },
    { rawLocator: 'unsafe', sourceTag: 'Test', label: 'Plain reference', href: 'javascript:void(0)' },
  ]} />);
  const link = view.getByRole('link');
  assert.match(link.textContent ?? '', /Public filing/);
  assert.ok(link.classList.contains('min-h-11') && link.classList.contains('sm:min-h-6'));
  assert.ok(view.getAllByRole('button').every((b) => b.classList.contains('min-h-11')));
  assert.ok(!view.getByText('Plain reference').closest('a'));
});
