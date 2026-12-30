import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createDdkFacetsClient,
  fetchDdkFacets,
  formatFacetFieldLabel,
  formatFacetValueLabel,
} from './ddkFacetsClient.ts';

describe('ddkFacetsClient', () => {
  it('posts JSON facet requests, normalizes URN catalog IDs, sorts counts desc, and preserves zero counts', async () => {
    let seenUrl = '';
    let seenBody: Record<string, unknown> = {};
    const client = createDdkFacetsClient({
      useCache: false,
      fetchImpl: (async (input, init) => {
        seenUrl = String(input);
        assert.equal(init?.method, 'POST');
        assert.equal(init?.redirect, 'error');
        seenBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return Response.json({
          schema_version: 'ddk-search-graph-v2',
          catalog: 'urn:eavs-clc:catalog',
          dataset: 'irs-990-election-grants-2021-2025',
          totalMatching: 1,
          facets: {
            recipient_state: [
              { value: 'AK', count: 0 },
              { value: 'CA', count: 1 },
            ],
            tax_year: [
              { value: '2024', count: 0 },
              { value: '2025', count: 1 },
            ],
            is_government_grantee: [
              { value: 'false', count: 1 },
              { value: 'true', count: 0 },
            ],
          },
        });
      }) as typeof fetch,
    });

    const result = await client.fetchFacets({
      catalogId: 'eavs-clc',
      dataset: 'irs_990_election_grants_2021_2025',
      query: '  health  ',
      filters: { recipient_state: ['CA', 'CA', ''], empty_field: ['  '] },
      limit: 500,
    });

    assert.equal(seenUrl, 'https://ddk.spicygov.ai/api/facets');
    assert.deepEqual(seenBody, {
      catalogId: 'eavs-clc',
      dataset: 'irs-990-election-grants-2021-2025',
      query: 'health',
      filters: { recipient_state: ['CA'] },
      limit: 100,
    });
    assert.equal(result.status, 'ok');
    assert.equal(result.catalogId, 'eavs-clc');
    assert.equal(result.dataset, 'irs-990-election-grants-2021-2025');
    assert.equal(result.totalMatching, 1);
    assert.deepEqual(
      result.facets.map((f) => f.label),
      ['Government recipient', 'State', 'Tax year']
    );
    assert.deepEqual(result.facets[1]?.values, [
      { value: 'CA', label: 'CA', count: 1 },
      { value: 'AK', label: 'AK', count: 0 },
    ]);
    assert.equal(formatFacetFieldLabel('policy_area'), 'Policy area');
    assert.equal(formatFacetFieldLabel('custom_flag'), 'Custom flag');
    assert.equal(formatFacetValueLabel('is_government_grantee', 'true'), 'Yes');
    assert.equal(formatFacetValueLabel('is_government_grantee', 'false'), 'No');
    assert.equal(formatFacetValueLabel('recipient_state', 'CA'), 'CA');
  });

  it('degrades gracefully on 409, 501, 404, 403, 500, redirects, timeouts, and network errors', async () => {
    const cases: Array<[() => Promise<Response>, string]> = [
      [
        async () =>
          Response.json(
            { error: { code: 'catalog_mismatch', message: 'Digest mismatch' } },
            { status: 409 }
          ),
        'catalog_mismatch',
      ],
      [async () => Response.json({ error: { code: 'search_not_supported' } }, { status: 501 }), 'unsupported'],
      [async () => Response.json({ error: { code: 'search_not_indexed' } }, { status: 404 }), 'not_indexed'],
      [async () => Response.json({ error: { code: 'disclosure_refused' } }, { status: 403 }), 'refused'],
      [async () => new Response('boom', { status: 500 }), 'error'],
      [
        async () => new Response('', { status: 302, headers: { location: 'https://evil.example/facets' } }),
        'error',
      ],
      [
        async () => {
          throw new TypeError('offline');
        },
        'error',
      ],
      [
        async () => {
          throw new DOMException('timed out', 'TimeoutError');
        },
        'error',
      ],
    ];
    const origWarn = console.warn;
    console.warn = () => undefined;
    try {
      for (const [responder, expected] of cases) {
        const result = await fetchDdkFacets(
          { catalogId: 'spicygov', dataset: 'congress-bills', query: 'health' },
          { fetchImpl: responder as typeof fetch, useCache: false }
        );
        assert.equal(result.status, 'unavailable', expected);
        assert.equal(result.reason, expected);
      }
    } finally {
      console.warn = origWarn;
    }
  });

  it('rejects disallowed hosts, withdrawn payloads, mismatched catalogs/datasets, prototype keys, and corrupt counts', async () => {
    let calls = 0;
    const blocked = await fetchDdkFacets(
      { catalogId: 'spicygov', dataset: 'bills' },
      {
        facetsEndpointUrl: 'https://evil.example/api/facets',
        fetchImpl: (async () => {
          calls += 1;
          return Response.json({});
        }) as typeof fetch,
      }
    );
    assert.equal(blocked.status, 'unavailable');
    assert.equal(calls, 0);

    const refused = await fetchDdkFacets(
      { catalogId: 'eavs-clc', dataset: 'irs-990-election-grants-2021-2025' },
      {
        useCache: false,
        fetchImpl: (async () =>
          Response.json({
            catalog: 'eavs-clc',
            dataset: 'irs-990-election-grants-2021-2025',
            audience: 'restricted',
            facets: { recipient_state: [{ value: 'CA', count: 1 }] },
          })) as typeof fetch,
      }
    );
    assert.deepEqual(refused, {
      status: 'unavailable',
      reason: 'refused',
      catalogId: 'eavs-clc',
      dataset: 'irs-990-election-grants-2021-2025',
    });

    const mismatched = await fetchDdkFacets(
      { catalogId: 'eavs-clc', dataset: 'irs-990-election-grants-2021-2025' },
      {
        useCache: false,
        fetchImpl: (async () =>
          Response.json({
            catalog: 'spicygov',
            dataset: 'congress-bills',
            facets: { policy_area: [{ value: 'Health', count: 3 }] },
          })) as typeof fetch,
      }
    );
    assert.equal(mismatched.status, 'unavailable');
    assert.equal(mismatched.reason, 'error');

    const polluted = JSON.parse(
      JSON.stringify({
        catalog: 'eavs-clc',
        dataset: 'irs-990-election-grants-2021-2025',
        facets: {
          ['__proto__']: [{ value: 'bad', count: 1 }],
          constructor: [{ value: 'bad', count: 1 }],
          recipient_state: [
            { value: 'CA', count: 2 },
            { value: 'TX', count: -1 },
            { value: 'NY', count: 1.5 },
            { value: 'FL', count: '3' },
            { value: '', count: 4 },
          ],
          tax_year: [
            { value: '2025', count: 1 },
            { value: '2025', count: 2 },
          ],
        },
      })
    );
    const sanitized = await fetchDdkFacets(
      { catalogId: 'eavs-clc', dataset: 'irs-990-election-grants-2021-2025' },
      { useCache: false, fetchImpl: (async () => Response.json(polluted)) as typeof fetch }
    );
    assert.equal(sanitized.status, 'ok');
    assert.deepEqual(sanitized.facets, [
      { field: 'recipient_state', label: 'State', values: [{ value: 'CA', label: 'CA', count: 2 }] },
    ]);
  });

  it('caches negative dataset states across queries unless skipCache is set, and honors AbortSignal', async () => {
    let calls = 0;
    const client = createDdkFacetsClient({
      fetchImpl: (async () => {
        calls += 1;
        return Response.json({ error: { code: 'catalog_mismatch' } }, { status: 409 });
      }) as typeof fetch,
    });
    const r1 = await client.fetchFacets({ catalogId: 'spicygov', dataset: 'congress-bills', query: 'alpha' });
    const r2 = await client.fetchFacets({ catalogId: 'spicygov', dataset: 'congress-bills', query: 'beta' });
    assert.equal(r1.status, 'unavailable');
    assert.equal(r2.status, 'unavailable');
    assert.equal(calls, 1);

    await client.fetchFacets(
      { catalogId: 'spicygov', dataset: 'congress-bills', query: 'beta' },
      { skipCache: true }
    );
    assert.equal(calls, 2);

    const preAborted = new AbortController();
    preAborted.abort(new DOMException('Cancelled', 'AbortError'));
    await assert.rejects(
      client.fetchFacets(
        { catalogId: 'eavs-clc', dataset: 'irs-990-election-grants-2021-2025', query: 'x' },
        { signal: preAborted.signal }
      ),
      { name: 'AbortError' }
    );
    assert.equal(calls, 2);

    const midController = new AbortController();
    const slowClient = createDdkFacetsClient({
      useCache: false,
      fetchImpl: (async (_url, init) => {
        setTimeout(() => midController.abort(new DOMException('Cancelled', 'AbortError')), 15);
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
        });
      }) as typeof fetch,
    });
    await assert.rejects(
      slowClient.fetchFacets(
        { catalogId: 'eavs-clc', dataset: 'irs-990-election-grants-2021-2025', query: 'slow' },
        { signal: midController.signal }
      ),
      { name: 'AbortError' }
    );
  });

  it('posts dataset-scoped filtered searches and drops withheld rows', async () => {
    const client = createDdkFacetsClient({
      useCache: false,
      fetchImpl: (async (input, init) => {
        assert.equal(String(input), 'https://ddk.spicygov.ai/api/search');
        assert.deepEqual(JSON.parse(String(init?.body)), {
          catalogId: 'eavs-clc',
          dataset: 'irs-990-election-grants-2021-2025',
          query: 'health',
          filters: { recipient_state: ['CA'] },
          limit: 48,
          page: 1,
        });
        return Response.json({
          results: [
            {
              title: 'Tides Center',
              locator: {
                catalogId: 'eavs-clc',
                dataset: 'irs-990-election-grants-2021-2025',
                primaryKey: { grant_uid: 'grant-1' },
              },
            },
            {
              title: 'Withheld Grant',
              withheld: true,
              locator: {
                catalogId: 'eavs-clc',
                dataset: 'irs-990-election-grants-2021-2025',
                primaryKey: { grant_uid: 'grant-2' },
              },
            },
          ],
        });
      }) as typeof fetch,
    });

    const filtered = await client.fetchFilteredMatches({
      catalogId: 'eavs-clc',
      dataset: 'irs-990-election-grants-2021-2025',
      query: 'health',
      filters: { recipient_state: ['CA'] },
    });
    assert.equal(filtered.status, 'ok');
    assert.deepEqual(
      filtered.matches.map((m) => [m.title, m.dataset]),
      [['Tides Center', 'irs-990-election-grants-2021-2025']]
    );

    const refusedFiltered = await createDdkFacetsClient({
      useCache: false,
      fetchImpl: (async () => Response.json({ error: { code: 'catalog_mismatch' } }, { status: 409 })) as typeof fetch,
    }).fetchFilteredMatches({
      catalogId: 'eavs-clc',
      dataset: 'irs-990-election-grants-2021-2025',
      query: 'health',
      filters: { recipient_state: ['CA'] },
    });
    assert.deepEqual(refusedFiltered, {
      status: 'unavailable',
      reason: 'catalog_mismatch',
      catalogId: 'eavs-clc',
      dataset: 'irs-990-election-grants-2021-2025',
    });
  });
});
