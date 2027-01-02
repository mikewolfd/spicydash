import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { MultiCatalogSearchResponse } from '../types/entities';
import { searchAnswer } from '../test/searchAnswer';
import { createDdkSearchEngine } from '../utils/ddkSearchEngine';
import { provideSearchEngine } from '../utils/multiCatalogClient';
import { mockJsonResponse } from '../test/domSetup';
import { setupSearchResultsDom, makeMatch, renderResults } from '../test/renderSearchResults';

// What the server really sends for a broad word: 48 of the 60 matches it kept after its own caps
const BROAD_RESPONSE: MultiCatalogSearchResponse & { totalMatches: number } = {
  query: 'health',
  totalMatches: 60,
  topics: [],
  dashboards: [],
  matches: [
    ...Array.from({ length: 6 }, (_, i) => makeMatch(i, 'Federal agency')),
    ...Array.from({ length: 42 }, (_, i) => makeMatch(i, 'Member of Congress')),
  ],
};

describe('SearchResultsView', () => {
  setupSearchResultsDom();
  let requests: string[] = [];
  beforeEach(() => { requests = []; });

  function respondWith(respond: (url: URL) => unknown) {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost');
      requests.push(`${url.pathname}${url.search}`);
      return url.pathname === '/test/search'
        ? mockJsonResponse(respond(url))
        : mockJsonResponse({ error: 'not used' }, 503);
    }) as typeof fetch;
  }

  const heading = () => document.querySelector('h1')?.textContent ?? '';
  const recordCards = () => document.querySelectorAll('a[data-record-class]').length;

  it('names the results without a match count, and every match it mentions can be reached', async () => {
    const { fireEvent } = await import('@testing-library/react');
    respondWith(() => BROAD_RESPONSE);
    const screen = await renderResults('health');
    // The first paint is already "searching", never "0 matches"
    assert.equal(heading(), 'Searching public records for “health”…');

    await screen.findByText('Showing 18 of 48 matches');
    assert.equal(heading(), 'Top results for “health”');
    assert.doesNotMatch(document.body.textContent ?? '', /\b60\b/);

    fireEvent.click(screen.getByRole('button', { name: /Show more matches/ }));
    fireEvent.click(screen.getByRole('button', { name: /Show more matches/ }));
    assert.equal(recordCards(), 48);
    assert.ok(screen.queryByRole('button', { name: /Show more matches/ }) === null);
  });

  it('names the chosen record type and leaves dashboards out of a filtered list', async () => {
    const { fireEvent } = await import('@testing-library/react');
    respondWith(() => ({
      ...BROAD_RESPONSE,
      query: 'medicare',
      dashboards: [{ id: 'medicare-medicaid-drugs' }],
    }));
    const screen = await renderResults('medicare');
    await screen.findByText('Medicare and Medicaid drug spending and hospitals');
    fireEvent.click(screen.getByRole('button', { name: /^Federal agency/ }));
    assert.equal(heading(), 'Federal agency results for “medicare”');
    assert.equal(recordCards(), 6);
    assert.ok(screen.queryByText('Medicare and Medicaid drug spending and hospitals') === null);
  });

  it('asks for more text instead of reporting on a one-letter search', async () => {
    respondWith(() => BROAD_RESPONSE);
    const screen = await renderResults('h');
    assert.equal(heading(), 'Type at least two characters');
    assert.ok(screen.queryByText(/No matches/) === null);
    await new Promise((resolve) => setTimeout(resolve, 250));
    assert.deepEqual(requests, []);
  });

  it('offers a way back when the original spelling finds nothing', async () => {
    const { fireEvent } = await import('@testing-library/react');
    respondWith((url) =>
      url.searchParams.get('exact') === '1'
        ? searchAnswer({ query: 'pfzer' })
        : searchAnswer({
            query: 'pfzer',
            matches: [makeMatch(1, 'Company')],
            correction: {
              originalQuery: 'pfzer',
              correctedQuery: 'pfizer',
              reason: 'Showing results for “pfizer”.',
            },
          })
    );
    const screen = await renderResults('pfzer');
    fireEvent.click(await screen.findByRole('button', { name: /Search “pfzer” instead/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Back to results for “pfizer”' }));
    assert.ok(await screen.findByText('Company number 1'));
  });

  it('sends one request for text that both the list and the results need', async () => {
    const { fireEvent } = await import('@testing-library/react');
    respondWith(() => ({ ...BROAD_RESPONSE, query: 'veterans' }));
    const screen = await renderResults('');
    const input = screen.getByRole('combobox');
    input.focus();
    fireEvent.change(input, { target: { value: 'veterans' } });
    await screen.findByText('Showing 18 of 48 matches');
    await new Promise((resolve) => setTimeout(resolve, 250));
    assert.deepEqual(requests, ['/test/search?q=veterans']);
  });

  it('says what an official code in the search stands for', async () => {
    const note = 'EPA is the Regulations.gov code for the Environmental Protection Agency.';
    respondWith(() =>
      searchAnswer({
        query: 'EPA',
        recognizedFormat: { label: 'agency code', value: 'EPA' },
        identifierNote: note,
        matches: [makeMatch(1, 'Agency')],
      })
    );
    const screen = await renderResults('EPA');
    assert.ok(await screen.findByText(note));
    assert.ok(screen.queryByText(/format/) === null);
  });

  it('shows only the dashboards the search names, in its order, and does no matching of its own', async () => {
    respondWith(() =>
      searchAnswer({
        query: 'medicare fraud',
        dashboards: [{ id: 'gao-recommendations' }, { id: 'no-such-page' }, { id: 'federal-budget' }],
      })
    );
    const screen = await renderResults('medicare fraud');
    await screen.findByText('Matching dashboards');
    const shown = Array.from(document.querySelectorAll('main section a[href^="#/dashboard/"]'), (a) => a.getAttribute('href'));
    assert.deepEqual(shown.slice(0, 2), ['#/dashboard/gao-recommendations', '#/dashboard/federal-budget']);
    assert.ok(screen.queryByText('Medicare and Medicaid drug spending and hospitals') === null);
  });

  it('asks the search about every query, and shows its guidance for one it cannot answer', async () => {
    const guidance = 'ZIP codes are not searchable here.';
    respondWith(() =>
      searchAnswer({ query: '20001', guidanceMessage: guidance, recognizedFormat: { label: 'ZIP code', value: '20001' } })
    );
    const screen = await renderResults('20001');
    assert.ok(await screen.findByText(guidance));
    assert.equal(heading(), 'No matches for “20001”');
    assert.deepEqual(requests, ['/test/search?q=20001']);
  });

  it('answers what a code can mean even when no record matches it', async () => {
    respondWith(() => searchAnswer({
      query: '01001',
      nameAnswers: [{
        kind: 'code', name: '01001',
        meanings: [{ title: 'A county, 2020 Census', detail: '' }, { title: 'A ZIP Code area', detail: '' }],
        evidence: { basis: 'publisher', detail: '', sourceTable: 'refspec.identifier-definitions' },
      }],
    }));
    const screen = await renderResults('01001');
    await screen.findByText('01001 can mean 2 different things');
    assert.doesNotMatch(document.body.textContent ?? '', /no matches|nothing/i);
  });

  it('distinguishes incomplete coverage from an empty search, with or without local matches', async () => {
    respondWith(() => searchAnswer({ degraded: true }));
    const screen = await renderResults('incomplete');
    await screen.findByText(/Some sources could not finish/);
    assert.equal(heading(), 'Search incomplete for “incomplete”');
    assert.doesNotMatch(document.body.textContent ?? '', /No matches|doesn’t cover bill titles/);
    respondWith(() => searchAnswer({ degraded: true, matches: [makeMatch(7, 'Federal agency')] }));
    const { fireEvent } = await import('@testing-library/react');
    // Both notices offer another try, and a complete answer takes the notice away
    const retryBtn = screen.getByRole('button', { name: 'Try again' });
    fireEvent.click(retryBtn);
    await screen.findByText('Federal agency number 7');
    const partialMsg = screen.getByText(/These results may be incomplete/);
    const partialRetry = screen.getByRole('button', { name: 'Try again' });
    assert.equal(partialMsg.contains(partialRetry), false, 'Try again must be rendered via Notice action slot');
    assert.notEqual(partialMsg.parentElement, partialRetry.parentElement);
    assert.match(partialMsg.textContent ?? '', /These results may be incomplete\.$/);
    respondWith(() => searchAnswer({ matches: [makeMatch(8, 'Federal agency')] }));
    fireEvent.click(partialRetry);
    await screen.findByText('Federal agency number 8');
    assert.doesNotMatch(document.body.textContent ?? '', /may be incomplete/);
  });

  it('names the sources that the search did not finish', async () => {
    const matches = [makeMatch(9, 'Federal agency')];
    respondWith(() => searchAnswer({ degraded: true, matches, unfinishedTables: ['oira-meetings', 'unified-agenda'] }));
    const screen = await renderResults('agenda');
    await screen.findByText('The search ran out of time in White House OIRA stakeholder meetings and Federal rulemaking agenda. Matches there may be missing.');
    assert.ok(screen.getByRole('button', { name: 'Try again' }));
  });

  it('states accurate bill-title and court-case search coverage when nothing is found', async () => {
    respondWith(() => searchAnswer({ query: 'zzzz' }));
    const screen = await renderResults('zzzz');
    assert.ok(await screen.findByText(/federal bills and bill titles/i));
    assert.doesNotMatch(document.body.textContent ?? '', /doesn’t cover bill titles/i);
  });

  it('opens the connection tracer, and runs it, for an address that holds two names', async () => {
    respondWith(() => searchAnswer({ query: 'boeing' }));
    window.location.hash = '#/search?q=boeing&tr_f=Boeing&tr_fi=org%3Aboeing&tr_to=FAA&tr_ti=org%3Afaa';
    const screen = await renderResults('boeing');
    const from = (await screen.findByLabelText('First person or organization')) as HTMLInputElement;
    assert.equal(from.value, 'Boeing');
    const { waitFor } = await import('@testing-library/react');
    await waitFor(() =>
      assert.ok(
        requests.includes('/test/connections/path?from=org%3Aboeing&to=org%3Afaa&maxHops=6'),
        requests.join(' ')
      )
    );
  });

  it('never replaces a name typed in the tracer when the search changes', async () => {
    const { fireEvent } = await import('@testing-library/react');
    respondWith((url) =>
      searchAnswer({
        matches: [{ ...makeMatch(1, 'Company'), title: `Top match for ${url.searchParams.get('q')}` }],
      })
    );
    const screen = await renderResults('lockheed');
    await screen.findByText('Top match for lockheed');
    fireEvent.click(screen.getByRole('button', { name: 'Check how two names connect' }));
    const from = (await screen.findByLabelText('First person or organization')) as HTMLInputElement;
    assert.equal(from.value, 'Top match for lockheed');

    fireEvent.change(from, { target: { value: 'Raytheon' } });
    fireEvent.change(screen.getByLabelText(/Search public federal records/), { target: { value: 'grumman' } });
    await screen.findByText('Top match for grumman');
    assert.equal(from.value, 'Raytheon');
  });

  it('never injects sub-facets under All types, loads them after selecting a type pill, applies filters, and hides single-value facets', async () => {
    const { fireEvent, waitFor } = await import('@testing-library/react');
    const siblingRule = {
      title: 'Election Administration Notice',
      locator: { catalogId: 'spicyregs', dataset: 'federal-register', primaryKey: { document_number: '2025-11111' } },
    };
    const engine = createDdkSearchEngine({
      useCache: false,
      fallback: { search: async (query) => searchAnswer({ query }) },
      fetchImpl: async (input, init) => {
        const url = new URL(String(input));
        if (url.pathname === '/api/search' && init?.method === 'POST') {
          const body = JSON.parse(String(init.body)) as { filters?: Record<string, string[]> };
          assert.deepEqual(body.filters, { recipient_state: ['CA'] });
          return Response.json({
            results: [
              {
                title: 'Tides Center',
                locator: {
                  catalogId: 'eavs-clc',
                  dataset: 'irs-990-election-grants-2021-2025',
                  primaryKey: { grant_uid: 'grant-ca' },
                },
              },
            ],
          });
        }
        return Response.json({
          results: [
            {
              title: 'Tides Center',
              locator: {
                catalogId: 'eavs-clc',
                dataset: 'irs-990-election-grants-2021-2025',
                primaryKey: { grant_uid: 'grant-ca' },
              },
            },
            {
              title: 'Midwest Voter Fund',
              locator: {
                catalogId: 'eavs-clc',
                dataset: 'irs-990-election-grants-2021-2025',
                primaryKey: { grant_uid: 'grant-mi' },
              },
            },
            siblingRule,
          ],
        });
      },
    });
    provideSearchEngine(async () => engine);

    const facetRequests: Record<string, unknown>[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/facets') {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        facetRequests.push(body);
        const filtered = Boolean(body.filters);
        return Response.json({
          catalog: 'urn:eavs-clc:catalog',
          dataset: 'irs-990-election-grants-2021-2025',
          totalMatching: filtered ? 1 : 2,
          facets: {
            recipient_state: filtered
              ? [{ value: 'CA', count: 1 }]
              : [
                  { value: 'CA', count: 1 },
                  { value: 'MI', count: 1 },
                  { value: 'AK', count: 0 },
                ],
            is_government_grantee: filtered
              ? [{ value: 'false', count: 1 }]
              : [
                  { value: 'false', count: 1 },
                  { value: 'true', count: 1 },
                ],
            constant_only: [{ value: 'only_val', count: filtered ? 1 : 2 }],
            source_release: [{ value: 'urn:ref:atlas-release:abc', count: 2 }],
          },
        });
      }
      if (url.pathname === '/api/search' && init?.method === 'POST') {
        return Response.json({
          results: [
            {
              title: 'Tides Center',
              locator: {
                catalogId: 'eavs-clc',
                dataset: 'irs-990-election-grants-2021-2025',
                primaryKey: { grant_uid: 'grant-ca' },
              },
            },
          ],
        });
      }
      return mockJsonResponse({ error: 'unexpected' }, 500);
    }) as typeof fetch;

    const screen = await renderResults('election grants');
    await screen.findByText('Midwest Voter Fund');
    await new Promise((resolve) => setTimeout(resolve, 40));
    assert.equal(facetRequests.length, 0, 'sub-facets must never load under All types');
    assert.ok(screen.queryByText(/Narrow /) === null);

    const grantPill = screen.getAllByRole('button').find((btn) =>
      btn.textContent?.includes('Tides Center') ? false : /grant/i.test(btn.textContent ?? '') && Boolean(btn.closest('[data-chip-row="true"]'))
    );
    assert.ok(grantPill, 'expected a grant record-type pill');
    fireEvent.click(grantPill);

    const caChip = await screen.findByRole('button', { name: /^CA/ });
    assert.ok(screen.queryByRole('button', { name: /^AK/ }) === null, 'zero-count chips stay hidden');
    assert.ok(screen.queryByText(/Only Val/i) === null, 'single-value 100% facets stay hidden');
    assert.ok(screen.queryByText(/atlas-release/i) === null, 'internal release fields stay hidden');
    assert.ok(screen.getByRole('button', { name: /^No/ }), 'boolean false renders as No');
    assert.ok(screen.getByRole('button', { name: /^Yes/ }), 'boolean true renders as Yes');

    fireEvent.click(caChip);
    await waitFor(() => assert.ok(screen.queryByText('Midwest Voter Fund') === null));
    assert.ok(screen.getByText('Tides Center'));
    assert.equal(caChip.getAttribute('aria-pressed'), 'true');
    assert.deepEqual(facetRequests.at(-1)?.filters, { recipient_state: ['CA'] });

    const clearButtons = screen.getAllByRole('button', { name: 'Clear filters' });
    fireEvent.click(clearButtons[clearButtons.length - 1]);
    await screen.findByText('Midwest Voter Fund');
    assert.ok(screen.getByText('Tides Center'));
  });

  it('ignores 409/501/empty facets and discards stale facet responses after rapid query changes', async () => {
    const { fireEvent, waitFor } = await import('@testing-library/react');
    const siblingRule = {
      title: 'Procedural Filing Notice',
      locator: { catalogId: 'spicyregs', dataset: 'federal-register', primaryKey: { document_number: '2025-22222' } },
    };
    const engine = createDdkSearchEngine({
      useCache: false,
      fallback: { search: async (query) => searchAnswer({ query }) },
      fetchImpl: async (input) => {
        const q = new URL(String(input)).searchParams.get('q') ?? '';
        const dataset = q === 'mismatch' ? 'congress-bills' : 'irs-990-election-grants-2021-2025';
        const catalogId = q === 'mismatch' ? 'spicygov' : 'eavs-clc';
        return Response.json({
          results: [
            {
              title: `Record for ${q}`,
              locator: { catalogId, dataset, primaryKey: { id: `${q}-1` } },
            },
            siblingRule,
          ],
        });
      },
    });
    provideSearchEngine(async () => engine);

    let resolveAlpha!: (res: Response) => void;
    let alphaAborted = false;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/facets') {
        const body = JSON.parse(String(init?.body)) as { query?: string; dataset?: string };
        if (body.dataset === 'congress-bills') {
          return Response.json({ error: { code: 'catalog_mismatch' } }, { status: 409 });
        }
        if (body.query === 'alpha') {
          init?.signal?.addEventListener('abort', () => {
            alphaAborted = true;
          }, { once: true });
          return new Promise<Response>((resolve) => {
            resolveAlpha = resolve;
          });
        }
        return Response.json({
          catalog: 'eavs-clc',
          dataset: 'irs-990-election-grants-2021-2025',
          facets: {
            recipient_state: [
              { value: 'WA', count: 1 },
              { value: 'OR', count: 1 },
            ],
          },
        });
      }
      return mockJsonResponse({ error: 'unexpected' }, 500);
    }) as typeof fetch;

    const screen = await renderResults('mismatch');
    await screen.findByText('Record for mismatch');
    const billPill = screen.getAllByRole('button').find(
      (btn) => /bill/i.test(btn.textContent ?? '') && Boolean(btn.closest('[data-chip-row="true"]'))
    );
    assert.ok(billPill);
    fireEvent.click(billPill);
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.ok(screen.queryByText(/Narrow/) === null);

    fireEvent.change(screen.getByLabelText(/Search public federal records/), { target: { value: 'alpha' } });
    await screen.findByText('Record for alpha');
    const grantPill = screen.getAllByRole('button').find(
      (btn) => /grant/i.test(btn.textContent ?? '') && Boolean(btn.closest('[data-chip-row="true"]'))
    );
    assert.ok(grantPill);
    fireEvent.click(grantPill);
    await waitFor(() => assert.ok(typeof resolveAlpha === 'function'));

    fireEvent.change(screen.getByLabelText(/Search public federal records/), { target: { value: 'beta' } });
    await screen.findByText('Record for beta');
    const betaGrantPill = screen.getAllByRole('button').find(
      (btn) => /grant/i.test(btn.textContent ?? '') && Boolean(btn.closest('[data-chip-row="true"]'))
    );
    assert.ok(betaGrantPill);
    fireEvent.click(betaGrantPill);
    await screen.findByRole('button', { name: /^WA/ });
    assert.equal(alphaAborted, true);

    resolveAlpha(
      Response.json({
        catalog: 'eavs-clc',
        dataset: 'irs-990-election-grants-2021-2025',
        facets: {
          recipient_state: [
            { value: 'ZZ', count: 9 },
            { value: 'YY', count: 1 },
          ],
        },
      })
    );
    await new Promise((resolve) => setTimeout(resolve, 40));
    assert.ok(screen.queryByRole('button', { name: /^ZZ/ }) === null);
    assert.ok(screen.getByRole('button', { name: /^WA/ }));
  });

  it('keeps original search results visible when a filtered search returns 501', async () => {
    const { fireEvent } = await import('@testing-library/react');
    const engine = createDdkSearchEngine({
      useCache: false,
      fallback: { search: async (query) => searchAnswer({ query }) },
      fetchImpl: async () =>
        Response.json({
          results: [
            {
              title: 'Sample Election Grant',
              locator: {
                catalogId: 'eavs-clc',
                dataset: 'irs-990-election-grants-2021-2025',
                primaryKey: { grant_uid: 'g-1' },
              },
            },
            {
              title: 'Election Rule Notice',
              locator: {
                catalogId: 'spicyregs',
                dataset: 'federal-register',
                primaryKey: { document_number: '2025-33333' },
              },
            },
          ],
        }),
    });
    provideSearchEngine(async () => engine);

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/facets') {
        return Response.json({
          catalog: 'eavs-clc',
          dataset: 'irs-990-election-grants-2021-2025',
          facets: {
            recipient_state: [
              { value: 'OR', count: 1 },
              { value: 'CA', count: 1 },
            ],
          },
        });
      }
      if (url.pathname === '/api/search') {
        return Response.json({ error: { code: 'search_not_supported' } }, { status: 501 });
      }
      return mockJsonResponse({ error: 'unexpected' }, 500);
    }) as typeof fetch;

    const screen = await renderResults('oregon grant');
    await screen.findByText('Sample Election Grant');
    const grantPill = screen.getAllByRole('button').find(
      (btn) => /grant/i.test(btn.textContent ?? '') && Boolean(btn.closest('[data-chip-row="true"]'))
    );
    assert.ok(grantPill);
    fireEvent.click(grantPill);
    fireEvent.click(await screen.findByRole('button', { name: /^OR/ }));
    await screen.findByText('Could not apply this filter right now. Showing all matches instead.');
    assert.ok(screen.getByText('Sample Election Grant'));
  });

  it('discloses truncated or partial-shard facet counts and hides stale counts on refresh failure', async () => {
    const { fireEvent, waitFor } = await import('@testing-library/react');
    const engine = createDdkSearchEngine({
      useCache: false,
      fallback: { search: async (query) => searchAnswer({ query }) },
      fetchImpl: async (input) => {
        const q = new URL(String(input)).searchParams.get('q') ?? '';
        return Response.json({
          results: [
            {
              title: `Grant for ${q}`,
              locator: {
                catalogId: 'eavs-clc',
                dataset: 'irs-990-election-grants-2021-2025',
                primaryKey: { grant_uid: `g-${q}` },
              },
            },
            {
              title: `Rule for ${q}`,
              locator: {
                catalogId: 'spicyregs',
                dataset: 'federal-register',
                primaryKey: { document_number: '2025-44444' },
              },
            },
          ],
        });
      },
    });
    provideSearchEngine(async () => engine);

    let failFilteredFacets = false;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/facets') {
        const body = JSON.parse(String(init?.body)) as { query?: string; filters?: unknown };
        if (body.filters && failFilteredFacets) {
          return new Response('temporary failure', { status: 500 });
        }
        if (body.query === 'exact count') {
          return Response.json({
            catalog: 'eavs-clc',
            dataset: 'irs-990-election-grants-2021-2025',
            totalMatching: 12,
            matchedComplete: true,
            facets: {
              recipient_state: [
                { value: 'VT', count: 8 },
                { value: 'NH', count: 4 },
              ],
            },
          });
        }
        if (body.query === 'partial shards') {
          return Response.json({
            catalog: 'eavs-clc',
            dataset: 'irs-990-election-grants-2021-2025',
            totalMatching: 5,
            unavailableShards: 1,
            facets: {
              recipient_state: [
                { value: 'TX', count: 3 },
                { value: 'NM', count: 2 },
              ],
            },
          });
        }
        return Response.json({
          catalog: 'eavs-clc',
          dataset: 'irs-990-election-grants-2021-2025',
          totalMatching: 100,
          matchedComplete: false,
          facets: {
            recipient_state: [
              { value: 'NY', count: 40 },
              { value: 'NJ', count: 25 },
            ],
          },
        });
      }
      if (url.pathname === '/api/search' && init?.method === 'POST') {
        return Response.json({
          results: [
            {
              title: 'Filtered NY Grant',
              locator: {
                catalogId: 'eavs-clc',
                dataset: 'irs-990-election-grants-2021-2025',
                primaryKey: { grant_uid: 'g-ny' },
              },
            },
          ],
        });
      }
      return mockJsonResponse({ error: 'unexpected' }, 500);
    }) as typeof fetch;

    const clickGrantPill = (screen: Awaited<ReturnType<typeof renderResults>>) => {
      const grantPill = screen.getAllByRole('button').find(
        (btn) => /grant/i.test(btn.textContent ?? '') && Boolean(btn.closest('[data-chip-row="true"]'))
      );
      assert.ok(grantPill);
      fireEvent.click(grantPill);
    };

    const screen = await renderResults('exact count');
    await screen.findByText('Grant for exact count');
    clickGrantPill(screen);
    await screen.findByRole('button', { name: /^VT/ });
    assert.ok(screen.queryByText(/Sampled from top matching records/) === null);
    assert.ok(screen.queryByText(/Some parts of this source/) === null);

    fireEvent.change(screen.getByLabelText(/Search public federal records/), { target: { value: 'partial shards' } });
    await screen.findByText('Grant for partial shards');
    clickGrantPill(screen);
    await screen.findByText('Some parts of this source could not be counted, so these filter counts are incomplete.');

    fireEvent.change(screen.getByLabelText(/Search public federal records/), { target: { value: 'capped query' } });
    await screen.findByText('Grant for capped query');
    clickGrantPill(screen);
    await screen.findByText('Sampled from top matching records in this source (may differ from total type counts).');
    const nyChip = await screen.findByRole('button', { name: /^NY/ });
    assert.match(nyChip.textContent ?? '', /40/);

    failFilteredFacets = true;
    fireEvent.click(nyChip);
    await screen.findByText('Could not update filter counts right now.');
    await waitFor(() => assert.doesNotMatch(nyChip.textContent ?? '', /40/));
  });

  it('screens previously withdrawn records from filtered search responses and skips facets while livePending', async () => {
    const { fireEvent, waitFor } = await import('@testing-library/react');
    let finishLive!: (res: Response) => void;
    let facetCallsDuringPending = 0;
    let liveCalls = 0;
    const engine = createDdkSearchEngine({
      catalogIds: 'eavs-clc',
      useCache: false,
      fallback: {
        search: async (query) =>
          searchAnswer({
            query,
            matches: [
              {
                key: 'local-1',
                archetype: 'grant-opportunity',
                archetypeLabel: 'Grant notice',
                engineGroup: 'legal-policy',
                title: 'Local Preview Grant',
                subtitle: 'Local',
                catalog: 'eavs-clc',
                dataset: 'irs-990-election-grants-2021-2025',
              },
              {
                key: 'local-rule-1',
                archetype: 'federal-rule',
                archetypeLabel: 'Federal rule',
                engineGroup: 'legal-policy',
                title: 'Local Preview Rule',
                subtitle: 'Local',
                catalog: 'spicyregs',
                dataset: 'federal-register',
              },
            ],
          }),
      },
      fetchImpl: async () => {
        liveCalls += 1;
        if (liveCalls === 1) {
          return new Promise<Response>((resolve) => {
            finishLive = resolve;
          });
        }
        return Response.json({
          results: [
            {
              title: 'Public Grant',
              locator: {
                catalogId: 'eavs-clc',
                dataset: 'irs-990-election-grants-2021-2025',
                primaryKey: { grant_uid: 'g-public' },
              },
            },
            {
              title: 'Public Election Rule',
              locator: {
                catalogId: 'spicyregs',
                dataset: 'federal-register',
                primaryKey: { document_number: '2025-55555' },
              },
            },
          ],
        });
      },
    });
    provideSearchEngine(async () => engine);

    let liveResolved = false;
    let sawLiteral = false;
    let filteredPostCalls = 0;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/facets') {
        if (!liveResolved) facetCallsDuringPending += 1;
        return Response.json({
          catalog: 'eavs-clc',
          dataset: 'irs-990-election-grants-2021-2025',
          totalMatching: 2,
          matchedComplete: true,
          facets: {
            recipient_state: [
              { value: 'FL', count: 1 },
              { value: 'GA', count: 1 },
            ],
          },
        });
      }
      if (url.pathname === '/api/search' && init?.method === 'POST') {
        filteredPostCalls += 1;
        const body = JSON.parse(String(init.body)) as { searchMode?: string };
        sawLiteral = body.searchMode === 'literal';
        // Filtered response omits withdrawn flag for g-withdrawn learned earlier.
        return Response.json({
          results: [
            {
              title: 'Public Grant (FL filtered)',
              locator: {
                catalogId: 'eavs-clc',
                dataset: 'irs-990-election-grants-2021-2025',
                primaryKey: { grant_uid: 'g-public' },
              },
            },
            {
              title: 'Suppressed Earlier Grant',
              locator: {
                catalogId: 'eavs-clc',
                dataset: 'irs-990-election-grants-2021-2025',
                primaryKey: { grant_uid: 'g-withdrawn' },
              },
            },
          ],
        });
      }
      return mockJsonResponse({ error: 'unexpected' }, 500);
    }) as typeof fetch;

    const screen = await renderResults('pending withdrawal');
    await screen.findByText('Local Preview Grant');
    await waitFor(() => assert.ok(typeof finishLive === 'function'));
    await new Promise((resolve) => setTimeout(resolve, 40));
    assert.equal(facetCallsDuringPending, 0, 'facets must wait until livePending clears');

    liveResolved = true;
    finishLive(
      Response.json({
        results: [
          {
            title: 'Public Grant',
            locator: {
              catalogId: 'eavs-clc',
              dataset: 'irs-990-election-grants-2021-2025',
              primaryKey: { grant_uid: 'g-public' },
            },
          },
          {
            title: 'Public Election Rule',
            locator: {
              catalogId: 'spicyregs',
              dataset: 'federal-register',
              primaryKey: { document_number: '2025-55555' },
            },
          },
          {
            title: 'Suppressed Earlier Grant',
            withdrawn: true,
            locator: {
              catalogId: 'eavs-clc',
              dataset: 'irs-990-election-grants-2021-2025',
              primaryKey: { grant_uid: 'g-withdrawn' },
            },
          },
        ],
      })
    );
    await screen.findByText('Public Election Rule');
    assert.equal(facetCallsDuringPending, 0);
    const grantPill = screen.getAllByRole('button').find(
      (btn) => /grant/i.test(btn.textContent ?? '') && Boolean(btn.closest('[data-chip-row="true"]'))
    );
    assert.ok(grantPill);
    fireEvent.click(grantPill);
    const flChip = await screen.findByRole('button', { name: /^FL/ });
    fireEvent.click(flChip);
    await screen.findByText('Public Grant (FL filtered)');
    assert.equal(filteredPostCalls, 1);
    assert.ok(screen.queryByText('Suppressed Earlier Grant') === null);
    assert.equal(sawLiteral, false);
  });
});
