import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { installTestDom, uninstallTestDom } from '../../test/domSetup';
import { normalizeDdkSearchResponse, mergeSearchMatchesSafely } from '../../utils/ddkSearchEngine';
import type { LiveSearchMatch } from '../../types/entities';

const originalFetch = globalThis.fetch;
beforeEach(() => { installTestDom(); });
afterEach(async () => {
  globalThis.fetch = originalFetch;
  (await import('@testing-library/react')).cleanup();
  uninstallTestDom();
});

function rule(key: string, tier = 0): LiveSearchMatch {
  const { candidates } = normalizeDdkSearchResponse({ results: [{
    title: 'Ensuring access to care', rank: { scoreScale: 'calibrated_v1', tier, plane: 'sparse', score: 0.9, effectiveScore: 0.9 },
    locator: { catalogId: 'spicygov', dataset: 'federal-register', primaryKey: { document_number: key, version: 3 } },
  }] });
  return mergeSearchMatchesSafely([], candidates)[0];
}

async function renderCards(query: string, matches: LiveSearchMatch[]) {
  const { render, screen } = await import('@testing-library/react');
  const { SearchDirectoryMatchesSection } = await import('./SearchDirectoryMatchesSection');
  render(
    <SearchDirectoryMatchesSection
      query={query} liveMatches={matches} filteredLiveMatches={matches} paginatedLiveMatches={matches}
      totalDirectoryMatches={matches.length} matchTypeBuckets={[]} activeTypeFilter="all"
      onSelectTypeFilter={() => undefined} onShowMore={() => undefined} onOpenArchetype={() => undefined}
    />
  );
  return screen.findAllByRole('button', { name: 'Related records' }, { timeout: 5000 });
}

test('one hop — only the top code ID opens, with source labels, readable fallbacks, cached links and no resolution calls', async () => {
  const { fireEvent, screen, waitFor } = await import('@testing-library/react');
  const urls: string[] = [];
  const bodies: Record<string, unknown>[] = [];
  const relation = (dataset: string, key: string, label?: string) => ({
    edgeId: 'urn:spicygov:relationship:rule_to_' + dataset,
    direction: 'out', target: { dataset, key: [key], label },
  });
  globalThis.fetch = async (url, init) => {
    urls.push(String(url));
    assert.equal(init?.method, 'POST');
    const body = JSON.parse(String(init?.body));
    bodies.push(body);
    return Response.json({ node: body.node, neighbors: bodies.length === 1 ? [
      relation('dockets', 'CMS-2023-0070'),
      relation('oira_reviews', 'review-42'),
      relation('unified-agenda', '0938-AU68'),
      relation('bills', '119-hr-2', 'The public access bill'),
      { ...relation('bills', '119-hr-3', 'Hidden title'), withdrawn: true },
    ] : [] });
  };
  const cards = await renderCards('CMS-2442-F', [rule('2024-08363'), rule('2023-12345')]);
  assert.deepEqual(cards.map((button) => button.getAttribute('aria-expanded')), ['true', 'false']);
  assert.ok(cards.every((button) => !button.closest('a') && document.getElementById(button.getAttribute('aria-controls')!)));
  const link = await screen.findByRole('link', { name: 'The public access bill' });
  assert.equal(link.getAttribute('href'), '#/entity/bill-diff/119-hr-2');
  assert.ok(screen.getByRole('link', { name: 'Docket · CMS-2023-0070' }));
  assert.ok(screen.getByRole('link', { name: 'OIRA Review · review-42' }).getAttribute('href')?.startsWith('#/search?q='));
  assert.ok(screen.getByRole('link', { name: 'Unified Agenda · 0938-AU68' }));
  assert.ok(!screen.queryByText('Hidden title'));
  assert.deepEqual(bodies, [{
    action: 'neighbors', catalogId: 'spicygov', node: { dataset: 'federal-register', key: ['2024-08363', 3] },
    direction: 'both', currentOnly: true, maxPerEdgeType: 4, limit: 16,
  }]);
  assert.equal('fsgxPolicy' in bodies[0], false);
  fireEvent.click(cards[0]);
  fireEvent.click(cards[0]);
  await waitFor(() => assert.ok(screen.getByText('The public access bill')));
  assert.equal(bodies.length, 1);
  fireEvent.click(cards[1]);
  await screen.findByText('No related records available.');
  assert.equal(bodies.length, 2);
  assert.ok(urls.every((url) => new URL(url).pathname === '/api/graph'));
  assert.equal(urls.filter((url) => url.includes('/api/resolve')).length, 0);
});

test('one hop — a title hit for a code stays closed, a 404 is quiet, and an ordinary query never auto-opens', async () => {
  const { cleanup, fireEvent, screen } = await import('@testing-library/react');
  let requests = 0;
  globalThis.fetch = async () => { requests++; return new Response(null, { status: 404 }); };
  const [button] = await renderCards('CMS-2442-F', [rule('2025-09191', 1), rule('2025-09192')]);
  assert.equal(button.getAttribute('aria-expanded'), 'false');
  assert.equal(requests, 0);
  fireEvent.click(button);
  await screen.findByText('No related records available.');
  assert.equal(requests, 1);
  cleanup();
  const [general] = await renderCards('ensuring access to care', [rule('2026-10000')]);
  assert.equal(general.getAttribute('aria-expanded'), 'false');
  assert.equal(requests, 1);
  cleanup();
  const [exact] = await renderCards('0938-AU68', [rule('0938-AU68', 1)]);
  assert.equal(exact.getAttribute('aria-expanded'), 'true');
  await screen.findByText('No related records available.');
  assert.equal(requests, 2);
});
