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
    direction: 'both', currentOnly: true, limit: 16,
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

test('rulemaking links preserve graph keys, route by canonical ID and show RefSpec records without resolving them', async () => {
  const { screen, fireEvent } = await import('@testing-library/react');
  const urls: string[] = [];
  const bodies: Record<string, unknown>[] = [];
  const edge = (dataset: string, key: (number | string)[], label?: string) => ({
    edgeId: 'urn:spicygov:relationship:' + dataset, direction: 'out', target: { dataset, key, label },
  });
  const agenda = edge('unified-agenda', ['0938-AU68', '202404'], 'Ensuring access to Medicaid services');
  const agency = edge('refspec:agency-registry-organizations', ['urn:ref:federal-register-agency:45'], 'CMS');
  const parts = [438, 441, 447, 483, 999].map((part) => edge('refspec:cfr-parts', [42, String(part)], '42 CFR Part ' + part));
  globalThis.fetch = async (url, init) => {
    urls.push(new URL(String(url)).pathname);
    const body = JSON.parse(String(init?.body));
    bodies.push(body);
    if (body.action === 'paths') return Response.json({
      start: body.start, metadata: { fsgxPolicy: { enforced: true, blockConduitTransit: true } },
      paths: [
        { hops: [agenda, edge('cfr-parts', [42, '440'])] },
        { hops: [agenda, { ...agency, withdrawn: true }] },
        { hops: [{ ...agenda, target: { ...agenda.target, conduit: true } }, edge('bills', ['119-hr-1'], 'Forbidden route')] },
      ],
    });
    return Response.json({ node: body.node, neighbors: [
      agenda, agency, ...parts, edge('dockets', ['CMS-2023-0070']), edge('oira-reviews', ['Review-42']),
      edge('lobbying-filings', ['filing-17', 2], 'Lobbying disclosure'),
    ] });
  };
  await renderCards('CMS-2442-F', [rule('2024-08364')]);
  const link = await screen.findByText('Ensuring access to Medicaid services');
  assert.equal(link.closest('a')?.getAttribute('href'), '#/entity/federal-rule/0938-AU68');
  assert.ok(link.closest('li')?.textContent?.includes('Edition 202404'));
  assert.equal(screen.getByRole('link', { name: 'CMS' }).getAttribute('href'),
    '#/entity/federal-agency/urn%3Aref%3Afederal-register-agency%3A45');
  for (const part of [438, 441, 447, 483]) {
    assert.equal(screen.getByRole('link', { name: '42 CFR Part ' + part }).getAttribute('href'), '#/entity/cfr-part/42-cfr-' + part);
  }
  assert.ok(!screen.queryByText('42 CFR Part 999'));
  assert.ok(screen.getByText('Docket · CMS-2023-0070'));
  assert.ok(screen.getByText('OIRA Review · Review-42'));
  assert.ok(screen.getByText('Lobbying disclosure').closest('li')?.textContent?.includes('2'));
  assert.equal(bodies.length, 1);
  assert.equal('maxPerEdgeType' in bodies[0], false);
  fireEvent.click(screen.getByRole('button', { name: 'Show records two steps away' }));
  const indirect = await screen.findByRole('link', { name: '42 CFR Part 440' });
  assert.equal(indirect.getAttribute('href'), '#/entity/cfr-part/42-cfr-440');
  assert.match(indirect.closest('li')!.textContent!, /Via Ensuring access to Medicaid services/);
  assert.equal(screen.getAllByText('CMS').length, 1);
  assert.ok(!screen.queryByText('Forbidden route'));
  assert.deepEqual(bodies[1], {
    catalogId: 'spicygov', action: 'paths', start: { dataset: 'federal-register', key: ['2024-08364', 3] },
    direction: 'both', minHops: 2, maxHops: 2, currentOnly: true, limit: 16,
    fsgxPolicy: { blockConduitTransit: true, allowConduitEndpoints: true },
  });
  assert.deepEqual(urls, ['/api/graph', '/api/graph']);
});

test('Federal Register dates stay in badges and U.S. Code section numbers stay in the citation', async () => {
  const { screen } = await import('@testing-library/react');
  const urls: string[] = [];
  const edge = (dataset: string, key: (string | number)[], label?: string) => ({
    edgeId: 'urn:spicygov:relationship:references', direction: 'out', target: { dataset, key, label },
  });
  globalThis.fetch = async (url, init) => {
    urls.push(new URL(String(url)).pathname);
    const { node } = JSON.parse(String(init?.body));
    return Response.json({ node, neighbors: [
      edge('federal-register', ['2024-08363', '2024-05-10'], 'Access rule'),
      edge('congressional-tech:federal-register-documents', ['C1-2024-123', '2024-07-05'], 'Correction'),
      edge('refspec:usc-section-names', [42, '1396a'], 'State plans for medical assistance'),
      edge('congressional-tech:usc-oracle-sections', [42, '1396A', '2023']),
      { ...edge('federal-register', ['2024-123456'], 'Invalid document'), edgeId: 'urn:spicygov:relationship:other' },
    ] });
  };
  await renderCards('CMS-2442-F', [rule('2024-08365')]);
  const ruleLink = (await screen.findByText('Access rule')).closest('a')!;
  assert.equal(ruleLink.getAttribute('href'), '#/entity/federal-rule/2024-08363');
  assert.ok(ruleLink.contains(screen.getByText('2024-05-10')));
  assert.equal(screen.getByText('Correction').closest('a')?.getAttribute('href'), '#/entity/federal-rule/C1-2024-123');
  assert.equal(screen.getByRole('link', { name: 'State plans for medical assistance' }).getAttribute('href'),
    '#/entity/usc-section/42-usc-1396a');
  const section = screen.getByText('42 U.S.C. 1396A').closest('a')!;
  assert.equal(section.getAttribute('href'), '#/entity/usc-section/42-usc-1396A');
  assert.ok(section.contains(screen.getByText('2023')));
  assert.ok(!screen.queryByText('1396a'));
  assert.equal(screen.getByText('Invalid document').closest('a')?.getAttribute('href'), '#/search?q=2024-123456');
  assert.deepEqual(urls, ['/api/graph']);
});

test('unconfirmed nested receipts cannot reveal two-step records, even beside a confirmed top-level receipt', async () => {
  const { screen, fireEvent, cleanup } = await import('@testing-library/react');
  const confirmed = { enforced: true, blockConduitTransit: true };
  const via = { edgeId: 'urn:graph:via', direction: 'out', target: { dataset: 'dockets', key: ['CMS-2023-0070'] } };
  const end = { ...via, target: { dataset: 'refspec:cfr-parts', key: [42, '438'], label: 'Unverified rule' } };
  for (const [i, enforced] of [undefined, null, false, 1, 'true'].entries()) {
    const actions: string[] = [];
    globalThis.fetch = async (_, init) => {
      const { action, node, start } = JSON.parse(String(init?.body));
      actions.push(action);
      return Response.json(action === 'neighbors' ? { node, neighbors: [via] } : {
        start, paths: [{ hops: [via, end] }], fsgxPolicy: confirmed, metadata: { fsgxPolicy: { ...confirmed, enforced } },
      });
    };
    await renderCards('CMS-2442-F', [rule('2024-0837' + i)]);
    fireEvent.click(await screen.findByRole('button', { name: 'Show records two steps away' }));
    await screen.findByText('Couldn’t verify two-step connections.');
    assert.ok(!screen.queryByText('Unverified rule'));
    assert.ok(screen.getByText('Docket · CMS-2023-0070'));
    assert.deepEqual(actions, ['neighbors', 'paths']);
    cleanup();
  }
});
