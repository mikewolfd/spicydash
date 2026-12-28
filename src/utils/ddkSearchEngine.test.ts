import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { MultiCatalogSearchResponse, SearchEngine } from '../types/entities.ts';
import {
  buildLiveCoverageNote,
  createDdkSearchEngine,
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
    const res = await engine.search('clean water', { exact: false });
    assert.equal(res.matches.length, 2);
    assert.match(res.aliasNote ?? '', /Live search included bill titles and hearings/);
  });
});
