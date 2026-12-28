import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { MultiCatalogSearchResponse, SearchEngine } from '../types/entities.ts';
import {
  buildLiveCoverageNote,
  createDdkSearchEngine,
  isAllowedSearchEndpointUrl,
  mergeSearchMatchesSafely,
  normalizeDdkSearchResponse,
} from './ddkSearchEngine.ts';
import { SEARCH_COVERAGE_NOTE } from './siteSearch.ts';

function makeFallback(
  matches: MultiCatalogSearchResponse['matches'] = [],
  overrides: Partial<MultiCatalogSearchResponse> = {}
): SearchEngine {
  return {
    async search(query) {
      return {
        query,
        matches,
        topics: [],
        dashboards: [],
        aliasNote: SEARCH_COVERAGE_NOTE,
        ...overrides,
      };
    },
  };
}

describe('ddk-search-graph-v2 search adapter', () => {
  it('normalizes v2 rows across bill titles, court cases, hearings, and entities and skips unmapped datasets', () => {
    const normalized = normalizeDdkSearchResponse({
      schema_version: 'ddk-search-graph-v2',
      catalog: 'spicygov',
      rows: [
        { dataset: 'congress_bills', key: ['119-hr-1'], title: 'Clean Energy Act', date: '2025-01-10', score: 0.95, snippet: { text: 'Expands transmission siting.' } },
        { dataset: 'scdb_cases', key: '2023-015', title: 'Loper Bright Enterprises v. Raimondo', score: 0.9 },
        { dataset: 'hearing_transcripts', key: 'CHRG-119hhrg1', title: 'Grid Reliability Hearing', score: 0.85 },
        { dataset: 'entities', key: 'org:abc123', title: 'Acme Grid Corp', score: 0.8 },
        { dataset: 'entities', key: 'person:p42', title: 'Jane Regulator', score: 0.78 },
        { dataset: 'unknown_internal_table', key: 'secret:1', title: 'Should Be Dropped', score: 0.99 },
      ],
    });

    assert.equal(normalized.candidates.length, 5);
    assert.deepEqual(
      normalized.candidates.map((c) => c.match.archetype),
      ['bill-diff', 'court-case', 'hearing-video', 'corporate-family', 'executive-official']
    );
    const note = buildLiveCoverageNote(normalized.coverageLabels, false);
    assert.match(note, /bill titles, court cases, hearings and entities/);
  });

  it('prevents a high-volume catalog from crowding out smaller catalogs and pins exact official-ID hits', () => {
    const fallbackMatches = [
      {
        key: '119-hr-1',
        archetype: 'bill-diff' as const,
        archetypeLabel: 'Bill and text changes',
        engineGroup: 'legal-policy' as const,
        title: 'H.R. 1',
        subtitle: 'Official number',
        catalog: 'spicygov' as const,
        identifierMatched: 'H.R. 1',
      },
    ];
    const bigCatalog = Array.from({ length: 12 }, (_, i) => ({
      score: 0.99 - i * 0.01,
      coverageLabel: 'bill titles',
      match: {
        key: `119-hr-${i + 10}`,
        archetype: 'bill-diff' as const,
        archetypeLabel: 'Bill and text changes',
        engineGroup: 'legal-policy' as const,
        title: `Flooded Bill ${i}`,
        subtitle: 'spicygov',
        catalog: 'spicygov' as const,
      },
    }));
    const smallCatalog = [
      {
        score: 0.5,
        coverageLabel: 'entities',
        match: {
          key: 'urn:ref:federal-register-agency:145',
          archetype: 'federal-agency' as const,
          archetypeLabel: 'Federal agency',
          engineGroup: 'organizations' as const,
          title: 'Environmental Protection Agency',
          subtitle: 'refspec',
          catalog: 'refspec' as const,
        },
      },
    ];

    const merged = mergeSearchMatchesSafely(fallbackMatches, [...bigCatalog, ...smallCatalog], {
      limit: 6,
      maxPerCatalog: 4,
    });
    assert.equal(merged[0].key, '119-hr-1');
    assert.ok(merged.some((m) => m.catalog === 'refspec'));
    assert.ok(merged.filter((m) => m.catalog === 'spicygov').length <= 5);
  });

  it('degrades gracefully to static siteSearch fallback on HTTP errors, network failures, redirects, and empty mapped hits', async () => {
    const localHit = {
      key: 'urn:ref:federal-register-agency:145',
      archetype: 'federal-agency' as const,
      archetypeLabel: 'Federal agency',
      engineGroup: 'organizations' as const,
      title: 'Environmental Protection Agency',
      subtitle: 'Federal agency',
      catalog: 'refspec' as const,
    };
    const warnings: unknown[][] = [];
    const origWarn = console.warn;
    console.warn = (...args: unknown[]) => {
      warnings.push(args);
    };
    try {
      for (const fetchImpl of [
        (async () => new Response('down', { status: 503 })) as typeof fetch,
        (async () => {
          throw new TypeError('offline');
        }) as typeof fetch,
        (async () => new Response('', { status: 302, headers: { location: 'https://evil.example/' } })) as typeof fetch,
        (async () => Response.json({ rows: [{ dataset: 'unmapped_table', key: 'x', title: 'X' }] })) as typeof fetch,
      ]) {
        const engine = createDdkSearchEngine({
          endpointUrl: 'https://ddk.spicygov.ai/api/search',
          fetchImpl,
          fallback: makeFallback([localHit]),
          useCache: false,
        });
        const res = await engine.search('epa', { exact: false });
        assert.equal(res.matches[0]?.key, localHit.key);
        assert.equal(res.aliasNote, SEARCH_COVERAGE_NOTE);
      }
    } finally {
      console.warn = origWarn;
    }
    assert.equal(warnings.length, 3);
  });

  it('short-circuits unsupported ZIP queries without calling the network', async () => {
    let called = 0;
    const engine = createDdkSearchEngine({
      fetchImpl: (async () => {
        called += 1;
        throw new Error('should not be called');
      }) as typeof fetch,
      fallback: makeFallback([], { guidanceMessage: 'ZIP codes are not supported.' }),
      useCache: false,
    });
    const res = await engine.search('20001', { exact: false });
    assert.equal(called, 0);
    assert.equal(res.guidanceMessage, 'ZIP codes are not supported.');
  });

  it('returns merged live results and coverage note on success', async () => {
    const engine = createDdkSearchEngine({
      endpointUrl: 'https://ddk.spicygov.ai/api/search',
      fetchImpl: (async (input) => {
        const u = new URL(String(input));
        assert.equal(u.searchParams.get('catalogIds'), 'all');
        assert.equal(u.searchParams.get('q'), 'clean water');
        assert.equal(u.searchParams.get('searchMode'), 'literal');
        return Response.json({
          schema_version: 'ddk-search-graph-v2',
          rows: [
            { dataset: 'congress_bills', key: ['119-s-12'], title: 'Clean Water Protection Act', score: 0.9 },
            { dataset: 'hearings', key: 'CHRG-119s1', title: 'Hearing on Clean Water Rules', score: 0.8 },
          ],
        });
      }) as typeof fetch,
      fallback: makeFallback(),
      useCache: false,
    });
    const res = await engine.search('clean water', { exact: true });
    assert.equal(res.matches.length, 2);
    assert.match(res.aliasNote ?? '', /Live search included bill titles and hearings/);
  });

  it('normalizes live Viewer results[] + locator.primaryKey + publication_date envelopes', () => {
    const normalized = normalizeDdkSearchResponse({
      results: [
        {
          title: 'Clean Water Act Amendments',
          publication_date: '2025-02-14',
          source_url: 'https://congress.gov/bill/119th-congress/house-bill/99',
          score: 0.88,
          snippet: { text: 'Amends stormwater standards.' },
          locator: {
            catalogId: 'spicygov',
            catalogTitle: 'SpicyGov',
            dataset: 'congress_bills',
            datasetId: 'urn:spicygov:dataset:congress_bills',
            primaryKey: { bill_id: '119-hr-99' },
            versionId: 'v1',
          },
        },
        {
          title: 'EPA Water Rule',
          publication_date: '2025-03-01',
          locator: {
            catalogId: 'spicy-regs',
            catalogTitle: 'SpicyRegs',
            dataset: 'federal-register',
            datasetId: 'urn:spicyregs:dataset:federal-register',
            primaryKey: { document_number: '2025-01234' },
            versionId: 'v1',
          },
        },
      ],
      hasMore: true,
      skippedCatalogs: [{ catalogId: 'refspec', reason: 'timeout' }],
    });
    assert.equal(normalized.degraded, true);
    assert.equal(normalized.candidates.length, 2);
    assert.equal(normalized.candidates[0]?.match.key, '119-hr-99');
    assert.equal(normalized.candidates[0]?.match.catalog, 'spicygov');
    assert.match(normalized.candidates[0]?.match.subtitle ?? '', /2025-02-14/);
    assert.equal(normalized.candidates[1]?.match.catalog, 'spicyregs');
    assert.equal(normalized.candidates[1]?.match.key, '2025-01234');
  });

  it('pins exact-name static hits, preserves local correction notes, checks host allowlist, and trips failure cooldown', async () => {
    assert.equal(isAllowedSearchEndpointUrl('https://ddk.spicygov.ai/api/search'), true);
    assert.equal(isAllowedSearchEndpointUrl('https://evil.example/api/search'), false);
    assert.equal(isAllowedSearchEndpointUrl('http://127.0.0.1:4321/api/search', true), true);

    const exactOrg = {
      key: 'org:2c30ac312e8ac402',
      archetype: 'corporate-family' as const,
      archetypeLabel: 'Company and parent group',
      engineGroup: 'organizations' as const,
      title: 'Pfizer Inc.',
      subtitle: 'SEC filing registrant',
      catalog: 'spicyentities' as const,
    };
    const merged = mergeSearchMatchesSafely(
      [exactOrg],
      [
        {
          score: 0.99,
          coverageLabel: 'bill titles',
          match: {
            key: '119-hr-5',
            archetype: 'bill-diff',
            archetypeLabel: 'Bill and text changes',
            engineGroup: 'legal-policy',
            title: 'Bill mentioning Pfizer',
            subtitle: 'spicygov',
            catalog: 'spicygov',
          },
        },
      ],
      { query: 'pfizer', limit: 5 }
    );
    assert.equal(merged[0]?.key, exactOrg.key);

    let clock = 1_000;
    let calls = 0;
    const origWarn = console.warn;
    console.warn = () => undefined;
    try {
      const cooling = createDdkSearchEngine({
        endpointUrl: 'https://ddk.spicygov.ai/api/search',
        cooldownMs: 30_000,
        now: () => clock,
        useCache: false,
        fetchImpl: (async () => {
          calls += 1;
          throw new TypeError('offline');
        }) as typeof fetch,
        fallback: makeFallback([exactOrg], {
          aliasNote: undefined,
          correction: { originalQuery: 'pfiezer', correctedQuery: 'Pfizer', reason: 'Typo.' },
        }),
      });
      await cooling.search('pfiezer', { exact: false });
      await cooling.search('pfiezer', { exact: false });
      assert.equal(calls, 1);
      clock += 31_000;
      await cooling.search('pfiezer', { exact: false });
      assert.equal(calls, 2);
    } finally {
      console.warn = origWarn;
    }

    const withCorrection = createDdkSearchEngine({
      endpointUrl: 'https://ddk.spicygov.ai/api/search',
      useCache: false,
      fetchImpl: (async () =>
        Response.json({
          results: [{ title: 'Pfizer Bill', locator: { catalogId: 'spicygov', dataset: 'congress_bills', primaryKey: { id: '119-hr-8' } } }],
        })) as typeof fetch,
      fallback: makeFallback([exactOrg], {
        aliasNote: undefined,
        correction: { originalQuery: 'pfiezer', correctedQuery: 'Pfizer', reason: 'Typo.' },
      }),
    });
    const correctedRes = await withCorrection.search('pfiezer', { exact: false });
    assert.equal(correctedRes.aliasNote, undefined);
  });
});
