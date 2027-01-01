import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { installTestDom, mockJsonResponse, uninstallTestDom } from '../test/domSetup';
import type { LiveArchetypeDossier, RecordOpening, ShowOpening } from '../types/entities';
import { provideRecordPages } from '../utils/recordPages';
import { ApiError } from '../utils/userSafeError';

const originalFetch = globalThis.fetch;
const NOT_LOADED = /The rest of this page hasn’t loaded yet/;

const OPENING: RecordOpening = {
  archetype: 'bill-diff',
  archetypeLabel: 'Bill',
  title: 'H.R. 1 (118th Congress): A long bill',
  subtitle: '118th Congress (2023–2024)',
  identifiersHeading: 'Bill record',
  identifiers: [{ label: 'Bill ID', value: '118-hr-1', system: 'congress_gov', href: 'https://www.congress.gov/bill/118th-congress/house-bill/1' }],
};

const PAGE: LiveArchetypeDossier = {
  ...OPENING,
  key: '118-hr-1',
  engineGroup: 'legal-policy',
  catalogSources: ['spicygov'],
  servingTable: 'congress_bills',
  rollupMode: 'legal',
  supportsParentRollup: false,
  conflictCount: 0,
  plainSummary: 'A bill about long things.',
  whyItMatters: '',
  stats: [{ label: 'Recorded actions', value: '3', plainNote: '', stafferNote: '' }],
  relationships: [],
  tables: [{ id: 'bill-actions', title: 'Actions', subtitle: '', columns: [{ key: 'action', label: 'Action' }], rows: [{ id: 'a', cells: { action: 'Introduced' } }] }],
  ddkTables: [],
};

/** One visit to a page whose parts arrive when the test says so. */
interface Visit {
  key: string;
  open: ShowOpening;
  finish: (page: LiveArchetypeDossier) => void;
  fail: (err: unknown) => void;
}

describe('a record page that shows its heading first', () => {
  let visits: Visit[] = [];

  beforeEach(() => {
    installTestDom();
    visits = [];
    globalThis.fetch = (async () => mockJsonResponse({}, 404)) as typeof fetch;
    provideRecordPages(async () => ({
      buildRecordPage: (_, key, showOpening) =>
        new Promise((finish, fail) => {
          visits.push({ key, open: (opening) => showOpening?.(opening), finish, fail });
        }),
      loadRelationships: async () => assert.fail('not used'),
      loadBillSummary: async () => '',
      previewTable: async () => null,
    }));
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  async function visit(entityKey = '118-hr-1') {
    const { act, render, screen, waitFor } = await import('@testing-library/react');
    const { LiveArchetypeView } = await import('./LiveArchetypeView');
    const view = (key: string) => (
      <LiveArchetypeView archetype="bill-diff" entityKey={key} onBack={() => undefined} backLabel="Back" onOpenArchetype={() => undefined} />
    );
    const { rerender } = render(view(entityKey));
    const nextVisit = async (count: number) => {
      await waitFor(() => assert.equal(visits.length, count));
      return visits[count - 1];
    };
    return { act, screen, waitFor, nextVisit, first: await nextVisit(1), goTo: (key: string) => rerender(view(key)) };
  }

  const loadingLabels = () =>
    [...document.querySelectorAll('[role="status"][aria-label^="Loading"]')].map((el) => el.getAttribute('aria-label'));
  const mainText = () => document.querySelector('main')?.textContent ?? '';

  it('names the record and says that the rest is loading, without calling anything empty', async () => {
    const { act, screen, first } = await visit();
    assert.deepEqual(loadingLabels(), ['Loading this bill…']);

    act(() => first.open(OPENING));
    assert.ok(screen.getByRole('heading', { level: 1, name: OPENING.title }));
    assert.equal(document.title, `${OPENING.title} · GovData Atlas`);
    assert.ok(screen.getByText('118th Congress (2023–2024)'));
    assert.ok(screen.getByText('118-hr-1'));
    assert.deepEqual(loadingLabels(), ['Loading the rest of this page…']);
    assert.match(mainText(), NOT_LOADED);
    assert.doesNotMatch(mainText(), /\bno\b|none|nothing|not covered|not reported|recorded actions|\b0\b/i);
  });

  it('adds the rest around the heading, which stays where it is and keeps the focus', async () => {
    const { act, screen, first, waitFor } = await visit();
    act(() => first.open(OPENING));
    const official = screen.getByRole('link', { name: /118-hr-1/ });
    official.focus();

    await act(async () => first.finish(PAGE));
    await waitFor(() => assert.ok(screen.getByText('Introduced')));
    assert.ok(screen.getByRole('link', { name: /Bill ID: 118-hr-1/ }) === official);
    assert.ok(document.activeElement === official);
    assert.deepEqual(loadingLabels(), []);
    assert.doesNotMatch(mainText(), NOT_LOADED);
  });

  it('keeps the heading when the rest fails, also during another try', async () => {
    const { act, screen, first, nextVisit } = await visit();
    act(() => first.open(OPENING));
    // A missing file of the page is no missing record.
    await act(async () => first.fail(new ApiError('We couldn’t find this information.', { kind: 'not-found', retryable: false, status: 404 })));

    assert.match(screen.getByRole('alert').textContent ?? '', /Could not load the rest of this page/);
    assert.ok(screen.getByRole('heading', { level: 1, name: OPENING.title }));
    assert.equal(document.title, `${OPENING.title} · GovData Atlas`);
    assert.doesNotMatch(mainText(), NOT_LOADED);

    const retry = screen.getByRole('button', { name: 'Try again' });
    act(() => retry.click());
    const second = await nextVisit(2);
    assert.ok(screen.getByRole('heading', { level: 1, name: OPENING.title }));
    assert.deepEqual(loadingLabels(), ['Loading the rest of this page…']);
    await act(async () => second.finish(PAGE));
    assert.ok(await screen.findByText('Introduced'));
    assert.ok(!screen.queryByRole('alert'));
  });

  it('says that a record is missing when that is known only at the end', async () => {
    const { act, screen, first } = await visit();
    act(() => first.open(OPENING));
    await act(async () => first.finish({ ...PAGE, notFound: true }));
    assert.ok(await screen.findByRole('heading', { level: 1, name: /Record not found/ }));
    assert.equal(document.title, 'Record not found · GovData Atlas');
  });

  it('never puts the heading or the page of a record that was left over the next one', async () => {
    const { act, screen, first, goTo, nextVisit } = await visit();
    act(() => first.open(OPENING));
    goTo('118-hr-2');
    assert.ok(!screen.queryByText(OPENING.title));

    const second = await nextVisit(2);
    const next = { ...OPENING, title: 'H.R. 2 (118th Congress): Another bill' };
    act(() => second.open(next));
    assert.throws(() => first.open(OPENING), { name: 'AbortError' });
    await act(async () => first.finish(PAGE));
    assert.ok(screen.getByRole('heading', { level: 1, name: next.title }));
    assert.ok(!screen.queryByText('Introduced'));
    assert.equal(document.title, `${next.title} · GovData Atlas`);
  });
});
