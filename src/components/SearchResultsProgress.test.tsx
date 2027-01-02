import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { setupSearchResultsDom, makeMatch, renderResults } from '../test/renderSearchResults';
import { searchAnswer } from '../test/searchAnswer';
import { createDdkSearchEngine } from '../utils/ddkSearchEngine';
import { provideSearchEngine } from '../utils/multiCatalogClient';

describe('Progressive results and editions', () => {
  setupSearchResultsDom();

  it('shows only positive edition counts, expands outside the link and resets grouping with the query', async () => {
    const { fireEvent, waitFor } = await import('@testing-library/react');
    globalThis.fetch = async () => new Response(null, { status: 503 });
    const calls: Array<[string, string | null]> = [];
    const engine = createDdkSearchEngine({
      catalogIds: 'spicygov',
      fallback: { search: async (query) => searchAnswer({ query }) },
      fetchImpl: async (input) => {
        const params = new URL(String(input)).searchParams;
        const query = params.get('q')!;
        const collapsed = params.get('collapseGroups');
        calls.push([query, collapsed]);
        const bill = { dataset: 'bills', title: 'Coastal survey', key: '119-hr-1' };
        if (collapsed === 'false') return Response.json({ rows: [
          { ...bill, groupSize: 3 }, { ...bill, title: 'Coastal survey amendment', key: '119-hr-2' },
        ] });
        return Response.json({ rows: [
          { ...bill, groupSize: 3, collapsedCount: 0 },
          { ...bill, key: '119-hr-3', title: 'Legacy bill' },
          { ...bill, key: '119-hr-4', title: 'Earlier survey', duplicateCount: 1 },
          { ...bill, key: '119-hr-5', title: 'Other surveys', collapsedCount: 4, collapsedCountIsLowerBound: true },
          { ...bill, key: '119-hr-6', title: 'More surveys', groupSize: 3 },
        ] });
      },
    });
    provideSearchEngine(async () => engine);
    const screen = await renderResults('coastal surveys');
    await screen.findByText('+4+ related editions');
    assert.ok(screen.getByText('+1 related edition'));
    assert.ok(screen.getByText('+2 related editions'));
    assert.ok(screen.queryByText(/^\+0/) === null);
    const expand = () => screen.getAllByRole('button', { name: 'Show all editions' });
    assert.equal(expand().length, 3);
    assert.ok(expand().every((button) => !button.closest('a')));
    fireEvent.click(expand()[0]);
    await screen.findByText('Coastal survey amendment');
    assert.ok(screen.queryByRole('button', { name: 'Show all editions' }) === null);
    assert.deepEqual(calls, [['coastal surveys', 'true'], ['coastal surveys', 'false']]);
    fireEvent.click(screen.getByRole('button', { name: 'Group related editions' }));
    await screen.findByText('+4+ related editions');
    fireEvent.click(expand()[0]);
    await screen.findByText('Coastal survey amendment');
    fireEvent.change(screen.getByLabelText(/Search public federal records/), { target: { value: 'tidal basins' } });
    await waitFor(() => assert.deepEqual(calls.at(-1), ['tidal basins', 'true']));
    await screen.findByText('+4+ related editions');
    assert.ok(screen.queryByRole('button', { name: 'Group related editions' }) === null);
    assert.equal(calls.length, 3, 'switching back uses the cache for that edition mode');
  });

  it('shows local results in both views, shares the pending request and replaces the preview just once', async () => {
    const { waitFor, within } = await import('@testing-library/react');
    let finish!: (response: Response) => void;
    let requests = 0;
    const local = makeMatch(9, 'Federal agency');
    const blocked = { ...makeMatch(10, 'Federal agency'), withdrawn: true };
    const engine = createDdkSearchEngine({
      catalogIds: 'congressional-tech',
      fallback: { search: async (query) => searchAnswer({
        query, matches: [local, blocked],
        correction: { originalQuery: query, correctedQuery: 'climate witnesses', reason: 'Showing results for climate witnesses.' },
      }) },
      fetchImpl: async () => {
        requests++;
        return new Promise<Response>((resolve) => { finish = resolve; });
      },
    });
    provideSearchEngine(async () => engine);
    const screen = await renderResults('climate witness');
    await screen.findByText(local.title);
    assert.ok(screen.getByText('Showing results for climate witnesses.'));
    assert.ok(screen.getByText('Searching more public records…'));
    assert.ok(screen.queryByText(blocked.title) === null);
    // Join the in-flight search after the preview has already arrived.
    screen.getByRole('combobox').focus();
    const suggestions = within(await screen.findByRole('listbox'));
    assert.ok(suggestions.getByText(local.title));
    assert.equal(requests, 1);
    finish(Response.json({ results: [
      { title: 'Michael MacCracken', locator: { catalogId: 'congressional-tech', dataset: 'witnesses',
        primaryKey: { witness_key: 'witness-42' } } },
      { title: local.title, dataset: 'entities', key: local.key, withdrawn: true },
    ] }));
    await waitFor(() => assert.ok(suggestions.getByText('Michael MacCracken')));
    const record = within(screen.getByRole('main')).getByRole('link', { name: /Michael MacCracken/ });
    assert.equal(record.getAttribute('href'),
      'https://catalog.govdataatlas.com/table?catalog=congressional-tech&dataset=witnesses&find=witness_key&is=witness-42');
    assert.doesNotMatch(document.body.textContent ?? '', /Federal agency number (9|10)|Searching more public records/);
    assert.equal(requests, 1);
  });

  it('control #6 — keeps the painted rule in its slot, withholds warnings and applies late IDs only on Update', async () => {
    const { fireEvent, waitFor } = await import('@testing-library/react');
    const fetches: string[] = [];
    globalThis.fetch = async (input) => {
      fetches.push(new URL(String(input)).pathname);
      return new Response(null, { status: 404 });
    };
    const rank = (tier: number, plane: string, score: number) => ({
      scoreScale: 'calibrated_v1', tier, plane, score, effectiveScore: score,
    });
    let release!: (res: Response) => void;
    const slow = new Promise<Response>((resolve) => { release = resolve; });
    const engine = createDdkSearchEngine({
      catalogIds: 'spicyregs,spicygov,refspec',
      fallback: { search: async (query) => searchAnswer({ query }) },
      fetchImpl: async (input) => {
        const id = new URL(String(input)).searchParams.get('catalogIds');
        if (id === 'spicygov') return slow;
        if (id === 'refspec') return new Response(null, { status: 504 });
        return Response.json({ rows: [{
          key: ['2024-08363', '2024-05-10'], title: 'Home care table entry', dataset: 'federal-register-documents',
          rank: rank(1, 'sparse', 0.8), groupSize: 7, duplicateCount: 4, visibility_rank: 1, attr_group_id: 9,
        }] });
      },
    });
    provideSearchEngine(async () => engine);
    // Pinning activates when the reader has scrolled down so top-of-page results auto-merge without manual clicks.
    Object.defineProperty(window, 'scrollY', { value: 400, configurable: true });
    try {
      const screen = await renderResults('CMS-2442-F');
      await screen.findByText('Home care table entry');
      const filters = screen.getByRole('group', { name: 'Filter matching records by type' });
      assert.equal(filters.querySelectorAll('button').length, 2);
      assert.ok(screen.getByText('Searching more public records…'));
      assert.ok(!screen.queryByText(/could not finish|incomplete|ran out of time/i));
      assert.ok(!screen.queryByRole('button', { name: 'Try again' }));
      assert.ok(!fetches.length);
      release(Response.json({ rows: [
        { key: '2024-08363', title: 'Native home care rule', dataset: 'federal-register', rank: rank(1, 'sparse', 0.7) },
        { key: '2024-20111', title: 'Final notice', dataset: 'federal-register', rank: rank(0, 'exact', 0.4) },
        { key: '2023-20111', title: 'Earlier notice', dataset: 'federal-register', rank: rank(0, 'sparse', 0.8) },
        { key: '119-hr-42', title: 'Background material', dataset: 'bills', rank: rank(2, 'passage', 0.8) },
      ] }));
      const update = await screen.findByRole('button', { name: '2 new matches — Update' });
      assert.ok(screen.getByText(/could not finish/));
      assert.ok(!screen.queryByText('Searching more public records…'));
      assert.ok(!screen.queryByText('Home care table entry'));
      assert.ok(!screen.queryByText('Final notice'));
      assert.ok(screen.getByText('+4 related editions'));
      assert.ok(screen.getByText(/Attribution group 9/));
      assert.ok(screen.getByText('Background material'));
      assert.equal(filters.querySelectorAll('button').length, 3);
      const top = () => document.querySelector('main a[data-record-class]')?.getAttribute('href');
      assert.equal(top(), '#/entity/federal-rule/2024-08363');
      assert.equal(fetches.filter((path) => path === '/api/graph').length, 0);
      fireEvent.click(update);
      await screen.findByText('Final notice');
      assert.equal(top(), '#/entity/federal-rule/2024-20111');
      assert.ok(!screen.queryByRole('button', { name: /new matches/ }));
      await waitFor(() => assert.equal(fetches.filter((path) => path === '/api/graph').length, 1));
      assert.equal(fetches.filter((path) => path === '/api/resolve').length, 0);
    } finally {
      Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
    }
  });

  it('auto-merges late hits without an Update banner when at top of page (scrollY = 0)', async () => {
    const rank = (tier: number, plane: string, score: number) => ({
      scoreScale: 'calibrated_v1', tier, plane, score, effectiveScore: score,
    });
    let release!: (res: Response) => void;
    const slow = new Promise<Response>((resolve) => { release = resolve; });
    const engine = createDdkSearchEngine({
      catalogIds: 'spicyregs,spicygov',
      fallback: { search: async (query) => searchAnswer({ query }) },
      fetchImpl: async (input) => {
        const id = new URL(String(input)).searchParams.get('catalogIds');
        if (id === 'spicygov') return slow;
        return Response.json({ rows: [{
          key: ['2024-08363', '2024-05-10'], title: 'Initial home care entry', dataset: 'federal-register-documents',
          rank: rank(1, 'sparse', 0.8),
        }] });
      },
    });
    provideSearchEngine(async () => engine);
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
    const screen = await renderResults('CMS-2442-F');
    await screen.findByText('Initial home care entry');
    release(Response.json({ rows: [
      { key: '2024-20111', title: 'Final top notice', dataset: 'federal-register', rank: rank(0, 'exact', 0.9) },
    ] }));
    await screen.findByText('Final top notice');
    assert.ok(!screen.queryByRole('button', { name: /new matches/i }));
  });
});
