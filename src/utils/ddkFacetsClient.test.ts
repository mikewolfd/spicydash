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

    assert.equal(seenUrl, 'https://catalog.govdataatlas.com/api/facets');
    assert.deepEqual(seenBody, {
      catalogId: 'eavs-clc',
      dataset: 'irs-990-election-grants-2021-2025',
      query: 'health',
      filters: { recipient_state: ['CA'] },
      limit: 50,
    });
    assert.equal(result.status, 'ok');
    assert.equal(result.catalogId, 'eavs-clc');
    assert.equal(result.dataset, 'irs-990-election-grants-2021-2025');
    assert.equal(result.totalMatching, 1);
    assert.equal(result.countsTruncated, false);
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

    // Recovery via skipCache clears the negative-cache entry so ordinary calls succeed again.
    let recoverCalls = 0;
    const recovering = createDdkFacetsClient({
      fetchImpl: (async () => {
        recoverCalls += 1;
        if (recoverCalls === 1) return Response.json({ error: { code: 'catalog_mismatch' } }, { status: 409 });
        return Response.json({
          catalog: 'spicygov',
          dataset: 'congress-bills',
          totalMatching: 12,
          matchedComplete: true,
          facets: { policy_area: [{ value: 'Health', count: 12 }] },
        });
      }) as typeof fetch,
    });
    assert.equal((await recovering.fetchFacets({ catalogId: 'spicygov', dataset: 'congress-bills', query: 'health' })).status, 'unavailable');
    assert.equal((await recovering.fetchFacets({ catalogId: 'spicygov', dataset: 'congress-bills', query: 'health' }, { skipCache: true })).status, 'ok');
    const cachedAfterRecovery = await recovering.fetchFacets({ catalogId: 'spicygov', dataset: 'congress-bills', query: 'health' });
    assert.equal(cachedAfterRecovery.status, 'ok');
    assert.equal(cachedAfterRecovery.countsTruncated, false);
    assert.equal(recoverCalls, 2);

    // Delimiter collision resistance: pipe/comma characters must produce distinct cache entries.
    const seenKeys: string[] = [];
    const collisionClient = createDdkFacetsClient({
      fetchImpl: (async (_url, init) => {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        seenKeys.push(JSON.stringify(body));
        return Response.json({
          catalog: 'eavs-clc',
          dataset: 'irs-990-election-grants-2021-2025',
          facets: { recipient_state: [{ value: 'CA', count: 1 }] },
        });
      }) as typeof fetch,
    });
    await collisionClient.fetchFacets({ catalogId: 'eavs-clc', dataset: 'irs-990-election-grants-2021-2025', query: 'a|b' });
    await collisionClient.fetchFacets({ catalogId: 'eavs-clc', dataset: 'irs-990-election-grants-2021-2025', query: 'a', field: 'b|' });
    await collisionClient.fetchFacets({ catalogId: 'eavs-clc', dataset: 'irs-990-election-grants-2021-2025', query: 'x', filters: { name: ['Smith, John'] } });
    await collisionClient.fetchFacets({ catalogId: 'eavs-clc', dataset: 'irs-990-election-grants-2021-2025', query: 'x', filters: { name: ['Smith', 'John'] } });
    assert.equal(seenKeys.length, 4);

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

  it('flags truncated, partial-shard, and invalid coverage metadata fail-closed', async () => {
    const cases: Array<{ body: Record<string, unknown>; query?: string; truncated: boolean; shards?: number }> = [
      { body: { totalMatching: 12, matchedComplete: true }, query: 'health', truncated: false },
      { body: { totalMatching: 100, matchedComplete: false }, query: 'health', truncated: true },
      { body: { totalMatching: 100 }, query: 'health', truncated: true },
      { body: { totalMatching: 100 }, query: '', truncated: false },
      { body: { matchedDocIds: 100 }, query: '', truncated: true },
      { body: { totalMatching: 5, unavailableShards: 1 }, query: 'health', truncated: true, shards: 1 },
      { body: { totalMatching: 5, matchedComplete: 'yes' }, query: 'health', truncated: true },
      { body: { totalMatching: 5, unavailableShards: -1 }, query: 'health', truncated: true },
    ];
    for (const c of cases) {
      const res = await fetchDdkFacets(
        { catalogId: 'eavs-clc', dataset: 'irs-990-election-grants-2021-2025', query: c.query },
        {
          useCache: false,
          fetchImpl: (async () =>
            Response.json({
              catalog: 'eavs-clc',
              dataset: 'irs-990-election-grants-2021-2025',
              facets: { recipient_state: [{ value: 'CA', count: 1 }] },
              ...c.body,
            })) as typeof fetch,
        }
      );
      assert.equal(res.status, 'ok');
      assert.equal(res.countsTruncated, c.truncated, JSON.stringify(c.body));
      assert.equal(res.unavailableShards, c.shards, JSON.stringify(c.body));
    }
  });

  it('posts dataset-scoped filtered searches, forwards searchMode literal, isolates catalog/dataset, ignores non-string filter entries, and drops withheld rows', async () => {
    const client = createDdkFacetsClient({
      useCache: false,
      fetchImpl: (async (input, init) => {
        assert.equal(String(input), 'https://catalog.govdataatlas.com/api/search');
        assert.deepEqual(JSON.parse(String(init?.body)), {
          catalogId: 'eavs-clc',
          dataset: 'irs-990-election-grants-2021-2025',
          query: 'health',
          searchMode: 'literal',
          useSuperIndex: false,
          collapseGroups: true,
          filters: { recipient_state: ['CA'] },
          limit: 50,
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
              title: 'Wrong Dataset Leak',
              locator: {
                catalogId: 'eavs-clc',
                dataset: 'purcell-litigation-cases',
                primaryKey: { case_uid: 'c-1' },
              },
            },
            {
              title: 'Wrong Catalog Leak',
              locator: {
                catalogId: 'spicygov',
                dataset: 'irs-990-election-grants-2021-2025',
                primaryKey: { grant_uid: 'grant-wrong-cat' },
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
      exact: true,
      filters: { recipient_state: ['CA', 42 as unknown as string, null as unknown as string] },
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

  it('preserves backend order on same-title rows in single-dataset filtered views', async () => {
    const client = createDdkFacetsClient({
      useCache: false,
      fetchImpl: (async () =>
        Response.json({
          results: [
            {
              title: 'Repeated Grantee',
              score: 2.0,
              locator: { catalogId: 'eavs-clc', dataset: 'irs-990-election-grants-2021-2025', primaryKey: { grant_uid: 'g-1' } },
            },
            {
              title: 'Repeated Grantee',
              score: 1.9,
              locator: { catalogId: 'eavs-clc', dataset: 'irs-990-election-grants-2021-2025', primaryKey: { grant_uid: 'g-2' } },
            },
            {
              title: 'Distinct Grantee',
              score: 1.5,
              locator: { catalogId: 'eavs-clc', dataset: 'irs-990-election-grants-2021-2025', primaryKey: { grant_uid: 'g-3' } },
            },
          ],
        })) as typeof fetch,
    });
    const res = await client.fetchFilteredMatches({
      catalogId: 'eavs-clc',
      dataset: 'irs-990-election-grants-2021-2025',
      query: 'grantee',
      filters: { recipient_state: ['CA'] },
    });
    assert.equal(res.status, 'ok');
    assert.deepEqual(res.matches.map((m) => m.key), ['g-1', 'g-2', 'g-3']);
  });
});
