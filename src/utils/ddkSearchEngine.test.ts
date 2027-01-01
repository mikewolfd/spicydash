import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { encoderFixture } from '../test/browserEncoderFixture.ts';
import type { MultiCatalogSearchResponse, SearchEngine } from '../types/entities.ts';
import {
  buildLiveCoverageNote,
  createDdkSearchEngine,
  DEFAULT_FAILURE_COOLDOWN_MS,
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
          catalogIds: 'spicyentities',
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
      catalogIds: 'spicygov',
      endpointUrl: 'https://ddk.spicygov.ai/api/search',
      fetchImpl: (async (input) => {
        const u = new URL(String(input));
        assert.equal(u.searchParams.get('catalogIds'), 'spicygov');
        assert.equal(u.searchParams.get('limit'), '18');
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
    assert.equal(normalized.candidates[0]?.match.dataset, 'congress-bills');
    assert.match(normalized.candidates[0]?.match.subtitle ?? '', /2025-02-14/);
    assert.equal(normalized.candidates[1]?.match.catalog, 'spicyregs');
    assert.equal(normalized.candidates[1]?.match.dataset, 'federal-register');
    assert.equal(normalized.candidates[1]?.match.key, '2025-01234');
  });

  it('keeps H6 fields separate from publication and refuses invalid dates and unsafe links', () => {
    const rule = { dataset: 'federal-register', title: 'Water quality' };
    const source = 'https://www.federalregister.gov/documents/2024/05/10/2024-08363';
    const { candidates } = normalizeDdkSearchResponse({ rows: [
      { ...rule, key: 'notice', stage: 'Notice', agency: ' EPA ', excerpt: ' New limits. ',
        publication_date: '2024-05-10', updatedAt: '2026-12-01T08:15:00Z', dateKind: 'published', source_url: source },
      { ...rule, key: 'update', date: '2026-01-12', dateKind: 'updated', source_url: 'javascript:void(0)' },
      { ...rule, key: 'as-of', dateKind: 'as_of', date: '2025-02-20', source_url: '//example.org' },
      { ...rule, key: 'invalid', publication_date: '2025-02-29', updatedAt: '2025-13-01', asOfDate: 'yesterday' },
      { ...rule, key: 'excerpt', excerpt: 'Excerpt alone.', snippet: { text: ' ' } },
      { ...rule, key: 'touch', date: '2026-01-12', updatedAt: '2026-01-12T10:15:00Z' },
    ] });
    const [notice, update, currency, invalid, excerpt, touch] = candidates.map((c) => c.match);
    assert.deepEqual([notice.stage, notice.agency, notice.excerpt, notice.sourceUrl], ['Notice', 'EPA', 'New limits.', source]);
    assert.deepEqual([notice.date, notice.updatedAt, notice.dateKind], ['2024-05-10', '2026-12-01', 'published']);
    assert.equal(update.updatedAt, '2026-01-12');
    assert.equal(currency.asOfDate, '2025-02-20');
    assert.equal(invalid.updatedAt, undefined);
    assert.equal(invalid.asOfDate, undefined);
    for (const match of [update, currency, invalid, touch]) {
      assert.equal(match.date, undefined);
      assert.equal(match.sourceUrl, undefined);
      assert.doesNotMatch(match.subtitle, /Published/);
    }
    assert.equal(excerpt.subtitle, 'Excerpt alone.');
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
        catalogIds: 'spicyentities',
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

describe('the order of local and live matches', () => {
  const local = (key: string, title: string, matchReason = 'Name') => ({
    key, title, matchReason, archetype: 'member-of-congress' as const, archetypeLabel: 'Member of Congress',
    engineGroup: 'people' as const, subtitle: 'U.S. Senate', catalog: 'spicygov' as const,
  });
  // Reduced from the 2026-12-29 answers for "Schumer" and "Chuck Schumer".
  const live = (rows: [catalogId: string, dataset: string, primaryKey: object, title: string][]) =>
    normalizeDdkSearchResponse({
      results: rows.map(([catalogId, dataset, primaryKey, title]) =>
        ({ title, snippet: { text: title }, locator: { catalogId, dataset, primaryKey } })),
    }).candidates;

  it('leads with the senator for a last name, not with a record that has the name in it', () => {
    const candidates = live([
      ['spicyentities', 'organizations', { org_id: 'org:e2b65c0af59a83ac' }, "SCHUMER '98"],
      ['spicygov', 'crs-reports', { report_id: 'R41264' }, 'The DISCLOSE Act: Overview and Analysis'],
      ['spicygov', 'members', { bioguide_id: 'S000148' }, 'Charles E. Schumer'],
    ]);
    assert.equal(candidates.length, 3);
    const merged = mergeSearchMatchesSafely([local('S000148', 'Charles E. Schumer')], candidates, { query: 'Schumer' });
    assert.equal(merged[0]?.key, 'S000148');
    assert.equal(merged[0]?.matchReason, 'Name');
    assert.equal(merged.length, 3, 'the live copy of the same record is not a second result');
  });

  it('leads with a record known by the name that was typed', () => {
    const merged = mergeSearchMatchesSafely(
      [local('S000148', 'Charles E. Schumer', 'Also known as “Chuck Schumer”')],
      live([['spicygov', 'congress-bills', { bill_id: '116-hres-886' }, 'Condemning Charles "Chuck" Schumer, Senator of New York.']]),
      { query: 'Chuck Schumer' }
    );
    assert.deepEqual(merged.map(({ key }) => key), ['S000148', '116-hres-886']);
  });

  it('takes turns after the first, so neither list hides the other', () => {
    const merged = mergeSearchMatchesSafely(
      [local('A000001', 'Ann Example'), local('B000002', 'Bo Example')],
      live([
        ['spicygov', 'congress-bills', { bill_id: '118-hr-1' }, 'First bill'],
        ['spicygov', 'congress-bills', { bill_id: '118-hr-2' }, 'Second bill'],
      ]),
      { query: 'Example', limit: 3 }
    );
    assert.deepEqual(merged.map(({ key }) => key), ['A000001', '118-hr-1', 'B000002']);
  });
});

describe('live catalog routing', () => {
  it('keeps every CBO hit on its filtered public table, including IDs that look like bills', () => {
    const tables = [
      ['cbo-cost-estimates', 'bill_id', '118-hjres-116'],
      ['cbo-estimate-cards', 'publication_id', '60123'],
      ['cbo-ten-year-budget', 'source_record_id', '2025/2030 & outlays'],
    ];
    for (const [dataset, find, value] of tables) {
      const results = [dataset, dataset.replaceAll('-', '_')].map((name) => ({
        title: 'Budget estimate', locator: { catalogId: 'spicygov', dataset: name, primaryKey: { [find]: value } },
      }));
      const { candidates } = normalizeDdkSearchResponse({ results });
      assert.equal(candidates.length, 2, dataset);
      for (const { match } of candidates) {
        const url = new URL(match.externalUrl!);
        assert.equal(url.origin + url.pathname, 'https://catalog.govdataatlas.com/table');
        assert.deepEqual(Object.fromEntries(url.searchParams), { catalog: 'spicygov', dataset, find, is: value });
        assert.match(match.archetypeLabel, /^CBO /);
        assert.equal(match.externalLabel, 'Open source table');
      }
    }
  });

  // Reduced from the 2026-12-28 all-catalog climate and election responses.
  const results = [
    { title: 'Michael MacCracken', score: 8.928653717041016, snippet: { text: 'Michael MacCracken\nClimate Institute' },
      locator: { catalogId: 'congressional-tech', dataset: 'witnesses', primaryKey: { witness_key: 'f236eaa0c1db0fc3' } } },
    { title: 'Solutions Project Inc',
      locator: { catalogId: 'eavs-clc', dataset: 'irs-990-election-grants-2021-2025', primaryKey: { grant_uid: '8c61ec4c70582abd9b17cd96' } } },
    { title: 'Climate change and greenhouse gases',
      locator: { catalogId: 'refspec', dataset: 'atlas-concepts', primaryKey: { resource: 'urn:ref:source-concept:v2:loc-lst:019fc9f2-c758-71a3-b7c0-6df6d6d2f3d8' } } },
    { title: 'Climate Services Advisory Committee', score: '21.409547805786133', publication_date: '2024-11-20',
      locator: { catalogId: 'spicygov', dataset: 'federal-register-documents', primaryKey: { document_number: '2024-27064', publication_date: '2024-11-20' } } },
    { title: 'Presidential Election', metadata: { primary_role: 'hearing_witness', status: 'active' },
      locator: { catalogId: 'spicyentities', dataset: 'people', primaryKey: { person_id: 'person:a9bfaaa18d4264ec' } } },
    { title: 'Election', collection: 'state_comments', id: 'state_comments:VA:86343',
      locator: { catalogId: 'spicyregs', dataset: 'state-comments', primaryKey: { jurisdiction: 'VA', comment_id: 86343 } } },
    { title: 'SUTTER COUNTY',
      locator: { catalogId: 'eavs-clc', dataset: 'timeseries', primaryKey: { eavs_row_id: '2020|CA|0610100000|SUTTER COUNTY|1' } } },
    { title: 'Iowa 2nd Congressional District Election Contest',
      locator: { catalogId: 'eavs-clc', dataset: 'purcell-litigation-cases', primaryKey: { case_uid: 'democracy_docket:1230' } } },
  ];

  it('keeps the source catalog, uses viewer field filters and preserves native dossier IDs', () => {
    const { candidates } = normalizeDdkSearchResponse({ results, page: 1, limit: 48, hasMore: true });
    assert.deepEqual(candidates.map(({ match }) => match.catalog), results.map((row) => row.locator.catalogId));
    assert.equal(mergeSearchMatchesSafely([], candidates).length, results.length);
    assert.equal(candidates[3].score, 21.409547805786133);
    for (const [i, { match }] of candidates.entries()) {
      const { catalogId, dataset, primaryKey } = results[i].locator;
      if (dataset === 'atlas-concepts') {
        assert.equal(match.archetype, 'atlas-concept');
        assert.equal(match.key, primaryKey.resource);
        assert.equal(match.externalUrl, undefined);
        continue;
      }
      const url = new URL(match.externalUrl!);
      const [field, value] = dataset === 'state-comments' ? ['comment_id', '86343'] : Object.entries(primaryKey)[0];
      assert.equal(url.origin + url.pathname, 'https://catalog.govdataatlas.com/table');
      assert.deepEqual(Object.fromEntries(url.searchParams), { catalog: catalogId, dataset, find: field, is: value });
    }
    const native = normalizeDdkSearchResponse({ results: [
      { title: 'Bill', locator: { dataset: 'congress-bills', primaryKey: { bill_id: '119-hr-1' } } },
      { title: 'Report', locator: { dataset: 'crs-reports', primaryKey: { report_id: 'R41302', update_date: '2025-06-20T19:53:57+00:00' } } },
    ] });
    assert.deepEqual(native.candidates.map(({ match }) => [match.archetype, match.key, match.externalUrl]),
      [['bill-diff', '119-hr-1', undefined], ['crs-report', 'R41302', undefined]]);
  });

  it('handles both spellings of known tables without guessing a dossier from a row ID', () => {
    const datasets = ['documents', 'court-opinions', 'court-parentheticals', 'courtlistener-bankruptcy-dockets',
      'federal-register-document-bodies', 'cfr-sections', 'sam-entities', 'proceedings', 'lobbying-activities',
      'house-disbursements', 'fcc-filings', 'people', 'witnesses', 'state-comments', 'purcell-litigation-cases'];
    for (const dataset of datasets) {
      const rows = [dataset, dataset.replaceAll('-', '_')].map((name) => ({ dataset: name, title: 'Report', key: ['r1'] }));
      const { candidates } = normalizeDdkSearchResponse({ rows });
      assert.equal(candidates.length, 2, dataset);
      assert.equal(candidates[0].match.externalUrl, candidates[1].match.externalUrl);
      assert.equal(new URL(candidates[0].match.externalUrl!).searchParams.get('dataset'), dataset);
    }
  });

  it('keeps different source tables and their credits separate when their primary keys coincide', () => {
    const document = results[3];
    const body = { ...document, visibility_rank: 1, attr_group_id: 7,
      locator: { ...document.locator, dataset: 'federal-register-document-bodies' } };
    const { candidates } = normalizeDdkSearchResponse({ results: [document, body, body] });
    const merged = mergeSearchMatchesSafely([], candidates);
    assert.deepEqual(merged.map((m) => m.credits?.[0].group), [undefined, '7']);
    assert.match(merged[1].externalUrl!, /dataset=federal-register-document-bodies&/);
  });

  it('blocks withheld duplicates, nested restrictions, placeholder IDs and unpublished tables', () => {
    const person = results[4];
    const { candidates, withheld } = normalizeDdkSearchResponse({ results: [
      person, { ...person, metadata: { withheld: true } },
      { ...results[0], locator: { ...results[0].locator, status: 'withheld' } },
      { ...results[1], locator: { ...results[1].locator, dataset: 'unpublished-election-table' } },
      { ...results[3], locator: { ...results[3].locator, primaryKey: { document_number: 'unknown', publication_date: '2024-11-20' } } },
      { ...results[5], locator: { ...results[5].locator, primaryKey: { jurisdiction: 'VA', comment_id: 'redacted' } } },
      { ...results[0], locator: { ...results[0].locator, catalogId: 'eavs-clc' } },
      { title: 'Bad route', dataset: 'constructor', key: 'r1' },
      { title: 'Bad key', dataset: 'court-opinions', key: ['0000'], id: 'another-id' },
      { title: 'Permitted', locator: { catalogId: 'spicygov', dataset: 'sam-entities', primaryKey: { uei: 'M54ZSV3PLA76', entity_eft_indicator: '' } } },
    ] });
    assert.deepEqual(candidates.map(({ match }) => match.key), ['M54ZSV3PLA76']);
    assert.ok(withheld?.has('person:a9bfaaa18d4264ec'));
    assert.deepEqual(normalizeDdkSearchResponse({ results, audience: 'restricted' }).candidates, []);
  });

  it('accepts responses beyond 350 ms, cools a timed-out source and allows an explicit retry', async () => {
    let calls = 0;
    const engine = createDdkSearchEngine({
      catalogIds: 'spicyentities',
      fallback: makeFallback(),
      fetchImpl: async (_, init) => {
        calls++;
        if (calls === 1) {
          await new Promise((resolve) => setTimeout(resolve, 425));
          init?.signal?.throwIfAborted();
        }
        if (calls === 2) throw new DOMException('Delayed search', 'TimeoutError');
        return Response.json({ results });
      },
    });
    assert.equal((await engine.search('climate', { exact: false })).matches.length, results.length);
    assert.equal((await engine.search('slow', { exact: false })).matches.length, 0);
    assert.equal((await engine.search('election', { exact: false })).catalogStatus?.spicyentities, 'cooldown');
    assert.equal((await engine.search('election', { exact: false, forceRetry: true })).matches.length, results.length);
    assert.equal(calls, 3);
  });
});

describe('catalog profile keys and table links', () => {
  const row = (dataset: string, primaryKey: Record<string, unknown>, catalogId = 'spicygov') => ({
    title: 'Public record', locator: { catalogId, dataset, primaryKey },
  });

  it('opens the stable dossier ID from a versioned key, regardless of column order', () => {
    // Reduced viewer keys. The revision digest and URL are not part of these profile IDs.
    const { candidates } = normalizeDdkSearchResponse({ results: [
      row('amendments', { amendment_id: '108-hamdt-125', update_date: '2022-02-03T04:58:54Z', source_revision_sha256: 'sha256:revision' }),
      row('hearing-transcripts', { package_id: 'CHRG-110hhrg41994', last_modified: '2026-10-30T04:02:23Z' }),
      row('fjc_judges', { snapshot_id: '2026-11-01', nid: 1391951 }),
      row('gao-decisions', { decision_number: 'B-424464', url: 'https://www.gao.gov/products/b-424464' }),
      row('nominations', { nomination_id: '119-pn-129-10', update_date: '2026-11-10T12:00:42Z' }),
    ] });
    assert.deepEqual(candidates.map(({ match }) => [match.key, match.externalUrl]), [
      ['108-hamdt-125', undefined], ['CHRG-110hhrg41994', undefined], ['1391951', undefined],
      ['B-424464', undefined], ['119-pn-129-10', undefined],
    ]);
  });

  it('opens the actual table for keys that cannot name a profile', () => {
    const results = [
      row('irs527-form8871', { source_sha256: 'sha256:source', line_number: 256197 }),
      row('fara-foreign-principals', { source_record_id: 'fara:ForeignPrincipals:sha256:source:12257' }),
      row('cfr-parts', { cfr_title: 49, cfr_part: '232' }, 'refspec'),
      row('nominations', { congress: '119', citation: 'PN1473', update_date: '2026-11-10T12:00:42Z', source_revision_sha256: 'sha256:revision' }),
      row('gao-decisions', { decision_number: 'B-424464,B-424464.2,B-424464.3', url: 'https://www.gao.gov/products/b-424464%2Cb-424464.2%2Cb-424464.3' }),
      row('unified-agenda', { rin: '3052-AD04', agenda_edition: '201410' }),
      row('nominations', { nomination_id: 'PN1473' }),
      row('gao-decisions', { decision_number: 'B-424464 / B-424465' }),
    ];
    const { candidates } = normalizeDdkSearchResponse({ results });
    assert.equal(candidates.length, results.length);
    for (const [i, { match }] of candidates.entries()) {
      const { dataset, catalogId, primaryKey } = results[i].locator;
      const link = new URL(match.externalUrl!);
      assert.equal(link.origin + link.pathname, 'https://catalog.govdataatlas.com/table');
      assert.equal(link.searchParams.get('catalog'), catalogId);
      assert.equal(link.searchParams.get('dataset'), dataset);
      assert.equal(link.searchParams.get('is'), String(primaryKey[link.searchParams.get('find')!]));
      assert.ok(!link.href.includes('%3A%3A'));
    }
  });

  it('never filters a table with an inherited column, blank value, unsafe integer or invalid column', () => {
    const inherited = Object.assign(Object.create({ comment_id: 'other' }), { jurisdiction: 'VA' });
    const { candidates } = normalizeDdkSearchResponse({ results: [
      inherited, { jurisdiction: 'VA', comment_id: '   ' }, { jurisdiction: 'VA', comment_id: Number.MAX_SAFE_INTEGER + 1 },
      { 'invalid name': 'VA' }, { jurisdiction: 'VA', comment_id: '  86343  ' },
    ].map((pk) => row('state-comments', pk, 'spicyregs')) });
    const links = candidates.map(({ match }) => new URL(match.externalUrl!).searchParams);
    assert.deepEqual(links.map((p) => [p.get('find'), p.get('is')]), [
      ['jurisdiction', 'VA'], [null, null], [null, null], [null, null], ['comment_id', '86343'],
    ]);
  });

  it('keeps a local person or organization card at the live rank with all source credits', () => {
    for (const [dataset, key] of [['organizations', 'org:acme'], ['people', 'person:jo']]) {
      const local = normalizeDdkSearchResponse({ rows: [{ dataset: 'entities', key, title: 'Local profile' }] }).candidates[0].match;
      const live = row(dataset, { id: key.toUpperCase() }, 'spicyentities');
      const { candidates } = normalizeDdkSearchResponse({ results: [
        { ...live, visibility_rank: 1, attr_group_id: 7 },
        { ...live, visibility_rank: 1, attr_group_id: 8 },
        row('people', { id: key }, 'congressional-tech'),
      ], attr_groups: { 7: ['Registry'], 8: ['Filings'] } });
      for (const query of ['Local profile', 'other']) {
        const merged = mergeSearchMatchesSafely([local], candidates, { query });
        assert.equal(merged.length, 2);
        assert.equal(merged[0].key, key);
        assert.equal(merged[0].externalUrl, undefined);
        assert.equal(merged[0].title, local.title);
        assert.deepEqual(merged[0].credits, [
          { license: 'CC-BY-NC-4.0', group: '7', sources: ['Registry'] },
          { license: 'CC-BY-NC-4.0', group: '8', sources: ['Filings'] },
        ]);
        assert.equal(merged[1].catalog, 'congressional-tech');
        assert.equal(merged[1].credits, undefined);
      }
    }
  });
});

describe('search visibility and availability across requests', () => {
  const person = { dataset: 'entities', key: 'person:example', title: 'Example' };
  const visible = { dataset: 'entities', key: 'org:public', title: 'Public organization' };
  const [local, other] = normalizeDdkSearchResponse({ rows: [person, visible] }).candidates.map((item) => item.match);

  it('keeps known withdrawals out of previews, cached answers, grouped matches, timeouts and cooldowns', async () => {
    const previews: string[][] = [];
    const fallback = makeFallback([local, { ...other, key: 'group', groupedSamRegistrations: [local] }, other]);
    let calls = 0;
    const engine = createDdkSearchEngine({ catalogIds: 'spicyentities', fallback, retryDelayMs: 0, fetchImpl: async () => {
      calls++;
      if (calls === 2) return Response.json({ rows: [{ ...person, key: 'PERSON:EXAMPLE', source_withheld: 'yes' }] });
      if (calls === 3) throw new DOMException('slow', 'TimeoutError');
      if (calls >= 4) return new Response(null, { status: 503 });
      return Response.json({ rows: [person] });
    } });
    assert.ok((await engine.search('initial', { exact: false })).matches.some((m) => m.key === person.key));
    const search = (q: string, exact = false, forceRetry = false) => engine.search(q, {
      exact, forceRetry, onLocal: (preview) => previews.push(preview.matches.map((m) => m.key)),
    });
    assert.deepEqual((await search('variant')).matches.map((m) => m.key), [other.key]);
    previews.length = 0;
    const responses = [
      await search('initial'), await search('variant', true),
      await search('variants', false, true), await search('during cooldown'),
    ];
    for (const response of responses) assert.deepEqual(response.matches.map((m) => m.key), [other.key]);
    assert.deepEqual(previews, [[other.key], [other.key]]);
    assert.deepEqual(responses.map((res) => Boolean(res.degraded)), [false, true, true, true]);
    assert.equal(calls, 5);
  });

  it('asks a briefly unavailable service once more before it backs off', async () => {
    let calls = 0;
    const engine = createDdkSearchEngine({ catalogIds: 'spicyentities', fallback: makeFallback(), retryDelayMs: 0,
      fetchImpl: async () => ++calls === 1 ? new Response(null, { status: 503 }) : Response.json({ rows: [visible] }) });
    const answer = await engine.search('busy', { exact: false });
    assert.equal(calls, 2);
    assert.deepEqual(answer.matches.map((m) => m.key), [visible.key]);
    assert.equal(Boolean(answer.degraded), false);
  });

  it('aborts immediately during the retry wait without stalling or calling again', async () => {
    const controller = new AbortController();
    let calls = 0;
    const engine = createDdkSearchEngine({
      catalogIds: 'spicyentities',
      fallback: makeFallback([other]),
      retryDelayMs: 5_000,
      useCache: false,
      fetchImpl: async () => {
        calls += 1;
        setTimeout(() => controller.abort(), 20);
        return new Response(null, { status: 503 });
      },
    });
    const startedAt = Date.now();
    await assert.rejects(
      engine.search('cancelled', { exact: false, signal: controller.signal }),
      { name: 'AbortError' }
    );
    assert.equal(calls, 1);
    assert.ok(Date.now() - startedAt < 1_000, 'abort stalled on retry delay');
  });

  it('fails closed without retrying when a 500, 502, or 503 response was redirected', async () => {
    const origWarn = console.warn;
    console.warn = () => undefined;
    try {
      for (const status of [500, 502, 503]) {
        let calls = 0;
        const engine = createDdkSearchEngine({
          catalogIds: 'spicyentities',
          fallback: makeFallback([other]),
          retryDelayMs: 0,
          useCache: false,
          fetchImpl: async () => {
            calls += 1;
            const res = new Response(null, { status });
            Object.defineProperty(res, 'redirected', { value: true });
            return res;
          },
        });
        const answer = await engine.search('redirected-outage', { exact: false });
        assert.equal(calls, 1, String(status));
        assert.equal(answer.degraded, true, String(status));
        assert.equal(answer.matches[0]?.key, other.key, String(status));
      }
    } finally {
      console.warn = origWarn;
    }
  });

  it('resumes live search once the failure cooldown expires', async () => {
    let clock = 10_000;
    let calls = 0;
    const origWarn = console.warn;
    console.warn = () => undefined;
    try {
      const engine = createDdkSearchEngine({
        catalogIds: 'spicyentities',
        fallback: makeFallback([other]),
        cooldownMs: DEFAULT_FAILURE_COOLDOWN_MS,
        retryDelayMs: 0,
        now: () => clock,
        useCache: false,
        fetchImpl: async () => {
          calls += 1;
          return calls <= 2 ? new Response(null, { status: 503 }) : Response.json({ rows: [visible] });
        },
      });
      assert.equal((await engine.search('outage', { exact: false })).degraded, true);
      assert.equal(calls, 2);
      clock += DEFAULT_FAILURE_COOLDOWN_MS - 1;
      assert.equal((await engine.search('cooling', { exact: false })).degraded, true);
      assert.equal(calls, 2);
      clock += 2;
      const recovered = await engine.search('recovered', { exact: false });
      assert.equal(calls, 3);
      assert.equal(Boolean(recovered.degraded), false);
      assert.deepEqual(recovered.matches.map((m) => m.key), [visible.key]);
    } finally {
      console.warn = origWarn;
    }
  });

  it('warns about a table that was not searched, not about one with an older index or long rows', async () => {
    const answer = async (reasons: string[]) => {
      const engine = createDdkSearchEngine({ fallback: makeFallback(), fetchImpl: async () => Response.json({
        rows: [visible], skippedCatalogs: reasons.map((reason) => ({ catalogId: 'spicyregs', reason })),
      }) });
      const { degraded, unfinishedTables } = await engine.search('coverage', { exact: false });
      named = unfinishedTables;
      return Boolean(degraded);
    };
    let named: string[] | undefined;
    // The live service sent these two notes with every answer on 2026-12-29.
    assert.equal(await answer(['dockets:older_index', 'gao-reports:long_rows']), false);
    for (const reason of ['dockets:not_fully_searched', 'search_unavailable', 'bills:hidden_columns']) {
      assert.equal(await answer(['dockets:older_index', reason]), true, reason);
      assert.deepEqual(named, reason === 'dockets:not_fully_searched' ? ['dockets'] : undefined, reason);
    }
    // Naming one table would hide that a whole catalog is missing as well
    await answer(['dockets:not_fully_searched', 'search_interrupted']);
    assert.equal(named, undefined);
  });

  it('backs off only for service failures and keeps partial or failed live answers distinct from valid empty ones', async () => {
    for (const status of [400, 403, 404, 408, 429, 500, 501, 502, 503, 504, 302]) {
      let calls = 0;
      const tries = [500, 502, 503].includes(status) ? 2 : 1;
      const engine = createDdkSearchEngine({
        catalogIds: 'spicyentities',
        fallback: makeFallback([other]),
        retryDelayMs: 0,
        fetchImpl: async () => ++calls <= tries ? new Response(null, { status }) : Response.json({ results: [] }),
      });
      const failed = await engine.search('first', { exact: false });
      assert.equal(failed.degraded, true);
      assert.equal(failed.matches[0].key, other.key);
      const next = await engine.search('next', { exact: false });
      const backsOff = [408, 429, 500, 502, 503, 504, 302].includes(status);
      assert.equal(calls, backsOff ? tries : tries + 1, String(status));
      assert.equal(Boolean(next.degraded), backsOff);
    }
    for (const payload of [{ degraded: true, results: [] }, { unread: true, rows: [{ ...person, dataset: 'unmapped' }] },
      { skippedCatalogs: ['spicygov'], results: [person] }]) {
      const engine = createDdkSearchEngine({ fallback: makeFallback(), fetchImpl: async () => Response.json(payload) });
      assert.equal((await engine.search('partial', { exact: false })).degraded, true);
    }
  });
});

describe('unified ranking, repeat-title damping, and cross-catalog dedupe', () => {
  it('normalizes calibrated and per-catalog legacy BM25 scores uniformly without inverting against unscored rows or leaking rank', () => {
    const normalized = normalizeDdkSearchResponse({
      results: [
        {
          title: 'Dual-Eligible Care Overview',
          score: 2.1,
          locator: { catalogId: 'spicyentities', dataset: 'organizations', primaryKey: { org_id: 'org:dual1' } },
        },
        // Legacy BM25 catalog (max > 4): all explicit scores compress uniformly via 3 * raw / (raw + 12).
        {
          title: 'Legacy Top Hit',
          score: 21.4,
          locator: { catalogId: 'spicygov', dataset: 'gao-reports', primaryKey: { report_id: 'gao-25-1001' } },
        },
        {
          title: 'Legacy Mid Hit',
          score: '8.9',
          locator: { catalogId: 'spicygov', dataset: 'crs-reports', primaryKey: { report_id: 'R48001' } },
        },
        {
          title: 'Legacy Below-Four Hit',
          score: 3.8,
          locator: { catalogId: 'spicygov', dataset: 'congress-bills', primaryKey: { bill_id: '119-hr-38' } },
        },
        {
          title: 'Legacy Low Hit',
          score: 1.5,
          locator: { catalogId: 'spicygov', dataset: 'congress-bills', primaryKey: { bill_id: '119-hr-15' } },
        },
        // Unscored row must remain strictly subordinate to scored BM25 hits even when its title starts with the query.
        {
          title: 'Dual Eligible Hearing',
          locator: { catalogId: 'spicygov', dataset: 'hearing-transcripts', primaryKey: { package_id: 'CHRG-119h1' } },
        },
      ],
    });
    assert.equal(normalized.candidates[0].match.rank?.liveScore, 2.1);
    assert.equal(normalized.candidates[1].score, 21.4);
    assert.equal(normalized.candidates[1].match.rank?.liveScore, (3 * 21.4) / (21.4 + 12));
    assert.equal(normalized.candidates[2].match.rank?.liveScore, (3 * 8.9) / (8.9 + 12));
    assert.equal(normalized.candidates[3].match.rank?.liveScore, (3 * 3.8) / (3.8 + 12));
    assert.equal(normalized.candidates[4].match.rank?.liveScore, (3 * 1.5) / (1.5 + 12));
    assert.equal(normalized.candidates[5].match.rank?.liveScore, undefined);
    assert.ok(normalized.candidates[5].score <= 0.05);

    const legacyScores = normalized.candidates.slice(1, 5).map((c) => c.match.rank!.liveScore!);
    for (let i = 1; i < legacyScores.length; i++) {
      assert.ok(legacyScores[i] < legacyScores[i - 1], 'legacy BM25 ordering must remain strictly descending');
    }

    const fallbackWithRank = {
      key: 'urn:ref:federal-register-agency:145',
      archetype: 'federal-agency' as const,
      archetypeLabel: 'Federal agency',
      engineGroup: 'organizations' as const,
      title: 'Environmental Protection Agency',
      subtitle: 'Federal agency',
      catalog: 'refspec' as const,
      identifierMatched: 'EPA',
      rank: { officialCode: true, liveScore: 2.5 },
    };
    const merged = mergeSearchMatchesSafely([fallbackWithRank], normalized.candidates, { query: 'dual eligible' });
    assert.deepEqual(merged.map((m) => m.key), [fallbackWithRank.key, 'org:dual1', 'gao-25-1001', 'R48001', '119-hr-38', '119-hr-15', 'CHRG-119h1']);
    for (const item of merged) {
      assert.equal('rank' in item, false, 'rank must be stripped from both fallback and live matches');
    }
  });

  it('damps repeated lobbying filings so distinct high-scoring bills, GAO, and CRS reports lead Top 10', () => {
    const coalitionRows = ['Q1', 'Q2', 'Q3', 'Q4', '2024-Q4'].map((quarter, i) => ({
      title: 'THE DUAL ELIGIBLE COALITION',
      publication_date: `2025-0${i + 1}-15`,
      score: 1.98 - i * 0.02,
      locator: {
        catalogId: 'spicyregs',
        dataset: 'lobbying-filings',
        primaryKey: { filing_uuid: `ld2-${quarter}` },
      },
    }));
    const distinctSpicygovRows = [
      { title: 'Dual Eligibles Coordination Act', score: 2.35, dataset: 'congress-bills', pk: { bill_id: '119-hr-401' } },
      { title: 'Medicare and Medicaid Integration Oversight', score: 2.2, dataset: 'gao-reports', pk: { report_id: 'gao-25-2002' } },
      { title: 'Beneficiaries Enrolled in Both Programs', score: 2.05, dataset: 'crs-reports', pk: { report_id: 'R48100' } },
      { title: 'Dual Eligible Special Needs Plan Reform', score: 1.99, dataset: 'congress-bills', pk: { bill_id: '119-s-210' } },
      { title: 'Medicaid Managed Care Alignment', score: 1.72, dataset: 'gao-reports', pk: { report_id: 'gao-25-2003' } },
      { title: 'Part D Low-Income Subsidy Interaction', score: 1.5, dataset: 'crs-reports', pk: { report_id: 'R48101' } },
      { title: 'Integrated Care Demonstration Review', score: 1.35, dataset: 'gao-reports', pk: { report_id: 'gao-25-2004' } },
      { title: 'State Plan Amendments for Integrated Care', score: 1.2, dataset: 'congress-bills', pk: { bill_id: '119-hr-402' } },
    ].map(({ title, score, dataset, pk }) => ({
      title,
      score,
      locator: { catalogId: 'spicygov', dataset, primaryKey: pk },
    }));

    const { candidates } = normalizeDdkSearchResponse({
      results: [...coalitionRows, ...distinctSpicygovRows],
    });
    const merged = mergeSearchMatchesSafely([], candidates, {
      query: 'dual eligible',
      limit: 10,
      maxPerCatalog: 18,
    });

    assert.equal(merged.length, 10);
    // Top 4 are strictly the highest-scoring distinct spicygov records (not stolen by round-robin or title tokens).
    assert.deepEqual(
      merged.slice(0, 4).map((m) => m.key),
      ['119-hr-401', 'gao-25-2002', 'R48100', '119-s-210']
    );
    const coalitionCount = merged.filter((m) => m.title === 'THE DUAL ELIGIBLE COALITION').length;
    assert.ok(coalitionCount <= 2, `expected <= 2 repeated-title filings in Top 10, got ${coalitionCount}`);
    // Copy 0 at 1.0x ranks #5 (1.98*80+9=167.4). Copy 1 at 0.62x ranks #10 (1.96*0.62*80+9≈106.22 < 117.5).
    assert.equal(coalitionCount, 2);
    assert.equal(merged[4].title, 'THE DUAL ELIGIBLE COALITION');
    assert.equal(merged[9].title, 'THE DUAL ELIGIBLE COALITION');
  });

  it('caps even top-scoring repeated titles with 1.0 / 0.62 / 0.42 / 0.30 damping across sibling tables', () => {
    const repeated = Array.from({ length: 5 }, (_, i) => ({
      score: 2.0,
      coverageLabel: 'lobbying',
      match: {
        key: `ld2-${i}`,
        archetype: 'lobbyist-witness' as const,
        // Alternate sibling table labels sharing the same archetype to prove damping ignores archetypeLabel.
        archetypeLabel: i % 2 === 0 ? 'Lobbying filing' : 'Lobbying activity',
        engineGroup: 'people' as const,
        title: 'THE DUAL ELIGIBLE COALITION',
        subtitle: `2025-0${i + 1}-01 · Quarterly filing`,
        catalog: 'spicyregs' as const,
        dataset: i % 2 === 0 ? 'lobbying-filings' : 'lobbying-activities',
        rank: { listPlace: i, liveScore: 2.0 },
      },
    }));
    const distinct = [
      { key: 'd-1', score: 1.5, title: 'Distinct Bill 1' },
      { key: 'd-2', score: 1.0, title: 'Distinct GAO Report' },
      { key: 'd-3', score: 0.6, title: 'Distinct CRS Report' },
      { key: 'd-4', score: 0.4, title: 'Distinct Hearing' },
    ].map((item, i) => ({
      score: item.score,
      coverageLabel: 'bill titles',
      match: {
        key: item.key,
        archetype: 'bill-diff' as const,
        archetypeLabel: 'Bill and text changes',
        engineGroup: 'legal-policy' as const,
        title: item.title,
        subtitle: '2025-01-01',
        catalog: 'spicygov' as const,
        dataset: 'congress-bills',
        rank: { listPlace: 10 + i, liveScore: item.score },
      },
    }));

    const merged = mergeSearchMatchesSafely([], [...repeated, ...distinct], {
      query: 'dual eligible',
      limit: 10,
      maxPerCatalog: 18,
    });
    // Unified scoreMatchRelevance = dampedLiveScore*80 + archetype*0.25 (lobbyist=9, bill=21.5):
    // ld2-0(169), d-1(141.5), ld2-1(108.2), d-2(101.5), ld2-2(76.2), d-3(69.5), ld2-3(57), ld2-4(57), d-4(53.5).
    assert.deepEqual(
      merged.map((m) => m.key),
      ['ld2-0', 'd-1', 'ld2-1', 'd-2', 'ld2-2', 'd-3', 'ld2-3', 'ld2-4', 'd-4']
    );
  });

  it('deduplicates verified spicygov/spicyregs mirrors preferring native dossiers while refusing false card/RIN merges', () => {
    const { candidates } = normalizeDdkSearchResponse({
      attr_groups: { 9: ['LDA Registry'], 11: ['FR Archive'] },
      results: [
        // Verified mirror pair: same canonical lobbying-filings ID.
        {
          title: 'THE DUAL ELIGIBLE COALITION',
          publication_date: '2025-04-20',
          score: 1.9,
          locator: { catalogId: 'spicygov', dataset: 'lobbying_filings', primaryKey: { filing_uuid: 'LD2-2025-Q1' } },
        },
        {
          title: 'The Dual Eligible Coalition',
          publication_date: '2025-04-20',
          score: 1.7,
          visibility_rank: 1,
          attr_group_id: 9,
          locator: { catalogId: 'spicyregs', dataset: 'lobbying-filings', primaryKey: { filing_uuid: 'ld2-2025-q1' } },
        },
        // Negative control (a): distinct IDs sharing identical (archetype, title, date-only subtitle) must NOT collapse.
        {
          title: 'Quarterly Coalition Notice',
          publication_date: '2025-05-01',
          score: 1.65,
          locator: { catalogId: 'spicygov', dataset: 'lobbying-filings', primaryKey: { filing_uuid: 'ld2-distinct-a' } },
        },
        {
          title: 'Quarterly Coalition Notice',
          publication_date: '2025-05-01',
          score: 1.64,
          locator: { catalogId: 'spicyregs', dataset: 'lobbying-filings', primaryKey: { filing_uuid: 'ld2-distinct-b' } },
        },
        // Verified Federal Register mirror: external table row scores 0.1 higher, native dossier must still win.
        {
          title: 'Dual-Eligible Oversight Rule',
          publication_date: '2025-06-01',
          score: 1.6,
          visibility_rank: 1,
          attr_group_id: 11,
          locator: { catalogId: 'spicygov', dataset: 'federal-register-documents', primaryKey: { document_number: '2025-11111', publication_date: '2025-06-01' } },
        },
        {
          title: 'Dual-Eligible Oversight Rule',
          publication_date: '2025-06-01',
          score: 1.5,
          locator: { catalogId: 'spicyregs', dataset: 'federal-register', primaryKey: { document_number: '2025-11111' } },
        },
        // Negative control (b): Unified Agenda RIN with identical title/date must NOT collapse with Federal Register doc.
        {
          title: 'Dual-Eligible Oversight Rule',
          publication_date: '2025-06-01',
          score: 1.4,
          locator: { catalogId: 'spicyregs', dataset: 'unified-agenda', primaryKey: { rin: '0938-AX99' } },
        },
      ],
    });
    const merged = mergeSearchMatchesSafely([], candidates, { query: 'dual eligible' });
    assert.equal(merged.length, 5);
    assert.equal(merged[0].catalog, 'spicygov');
    assert.deepEqual(merged[0].credits, [{ license: 'CC-BY-NC-4.0', group: '9', sources: ['LDA Registry'] }]);
    // Both distinct filings sharing title+date survive.
    assert.equal(merged.filter((m) => m.title === 'Quarterly Coalition Notice').length, 2);
    // Native spicyregs Federal Register dossier wins over higher-scored spicygov /table link, keeping credits and distinct RIN.
    const nativeFr = merged.find((m) => m.key === '2025-11111');
    assert.ok(nativeFr);
    assert.equal(nativeFr.catalog, 'spicyregs');
    assert.equal(nativeFr.externalUrl, undefined);
    assert.deepEqual(nativeFr.credits, [{ license: 'CC-BY-NC-4.0', group: '11', sources: ['FR Archive'] }]);
    assert.ok(merged.some((m) => m.key === '0938-AX99::2025-06-01' || m.key === '0938-AX99'));
  });

  it('uses bounded multi-catalog live-per-local turn ratio so partial local matches do not crowd Top 10', () => {
    const restFallback = Array.from({ length: 10 }, (_, i) => ({
      key: `local-partial-${i}`,
      archetype: 'corporate-family' as const,
      archetypeLabel: 'Company',
      engineGroup: 'organizations' as const,
      title: `Dual Eligible Partners ${i}`,
      subtitle: 'Local partial match',
      catalog: 'spicyentities' as const,
    }));
    const catalogs = ['spicygov', 'spicyregs', 'spicyentities', 'refspec'] as const;
    const liveCandidates = Array.from({ length: 10 }, (_, i) => ({
      score: 2.5 - i * 0.1,
      coverageLabel: 'bill titles',
      match: {
        key: `live-${i}`,
        archetype: 'bill-diff' as const,
        archetypeLabel: 'Bill and text changes',
        engineGroup: 'legal-policy' as const,
        title: `Integrated Care Record ${i}`,
        subtitle: '2025-01-01',
        catalog: catalogs[i % catalogs.length],
        dataset: 'congress-bills',
        rank: { listPlace: i, liveScore: 2.5 - i * 0.1 },
      },
    }));
    const merged = mergeSearchMatchesSafely(restFallback, liveCandidates, {
      query: 'dual eligible',
      limit: 10,
      maxPerCatalog: 18,
    });
    const liveInTop10 = merged.filter((m) => m.key.startsWith('live-')).length;
    const localInTop10 = merged.filter((m) => m.key.startsWith('local-partial-')).length;
    assert.equal(liveInTop10, 8);
    assert.equal(localInTop10, 2);
  });

  it('pins exact official-ID/agency matches, excludes pinned duplicates and cached withdrawals before damping', async () => {
    const agency = {
      key: 'urn:ref:federal-register-agency:145',
      archetype: 'federal-agency' as const,
      archetypeLabel: 'Federal agency',
      engineGroup: 'organizations' as const,
      title: 'Environmental Protection Agency',
      subtitle: 'Federal agency',
      catalog: 'refspec' as const,
      identifierMatched: 'EPA',
    };
    const pinnedBill = {
      key: '119-hr-10',
      archetype: 'bill-diff' as const,
      archetypeLabel: 'Bill and text changes',
      engineGroup: 'legal-policy' as const,
      title: 'SAME TITLE BILL',
      subtitle: '2025-01-01',
      catalog: 'spicygov' as const,
      identifierMatched: 'H.R. 10',
    };
    const pinnedDuplicateLive = {
      score: 3.0,
      coverageLabel: 'bill titles',
      match: {
        ...pinnedBill,
        identifierMatched: undefined,
        rank: { listPlace: 0, liveScore: 3.0 },
      },
    };
    const poisoned = {
      score: 3.0,
      coverageLabel: 'lobbying',
      match: {
        key: 'ld2-withheld',
        archetype: 'lobbyist-witness' as const,
        archetypeLabel: 'Lobbying filing',
        engineGroup: 'people' as const,
        title: 'THE DUAL ELIGIBLE COALITION',
        subtitle: '2025-01-01',
        catalog: 'spicyregs' as const,
        dataset: 'lobbying-filings',
        withdrawn: true,
        rank: { listPlace: 1, liveScore: 3.0 },
      },
    };
    const siblingSameTitleBill = {
      score: 1.4,
      coverageLabel: 'bill titles',
      match: {
        key: '119-hr-11',
        archetype: 'bill-diff' as const,
        archetypeLabel: 'Bill and text changes',
        engineGroup: 'legal-policy' as const,
        title: 'SAME TITLE BILL',
        subtitle: '2025-02-01',
        catalog: 'spicygov' as const,
        dataset: 'congress-bills',
        rank: { listPlace: 2, liveScore: 1.4 },
      },
    };
    const publicFiling = {
      score: 1.6,
      coverageLabel: 'lobbying',
      match: {
        key: 'ld2-public',
        archetype: 'lobbyist-witness' as const,
        archetypeLabel: 'Lobbying filing',
        engineGroup: 'people' as const,
        title: 'THE DUAL ELIGIBLE COALITION',
        subtitle: '2025-04-01',
        catalog: 'spicyregs' as const,
        dataset: 'lobbying-filings',
        rank: { listPlace: 3, liveScore: 1.6 },
      },
    };
    const otherBill = {
      score: 1.2,
      coverageLabel: 'bill titles',
      match: {
        key: '119-hr-500',
        archetype: 'bill-diff' as const,
        archetypeLabel: 'Bill and text changes',
        engineGroup: 'legal-policy' as const,
        title: 'EPA Oversight Act',
        subtitle: '2025-02-01',
        catalog: 'spicygov' as const,
        dataset: 'congress-bills',
        rank: { listPlace: 4, liveScore: 1.2 },
      },
    };
    const merged = mergeSearchMatchesSafely(
      [agency, pinnedBill],
      [pinnedDuplicateLive, poisoned, siblingSameTitleBill, publicFiling, otherBill],
      { query: 'epa' }
    );
    // Neither poisoned nor pinnedDuplicateLive may consume damping slot 0 of publicFiling (1.6) or siblingSameTitleBill (1.4).
    assert.deepEqual(merged.map((m) => m.key), [agency.key, pinnedBill.key, 'ld2-public', '119-hr-11', '119-hr-500']);

    // Verify a cached row later learned as withdrawn neither appears nor eats damping slot 0.
    let calls = 0;
    const engine = createDdkSearchEngine({
      catalogIds: 'spicygov',
      retryDelayMs: 0,
      fallback: makeFallback([agency]),
      fetchImpl: async () => {
        calls += 1;
        if (calls === 1) {
          return Response.json({
            results: [
              { title: 'EPA Coalition', score: 2.5, locator: { catalogId: 'spicyregs', dataset: 'lobbying-filings', primaryKey: { filing_uuid: 'ld2-later-withheld' } } },
              { title: 'EPA Coalition', score: 1.5, locator: { catalogId: 'spicyregs', dataset: 'lobbying-filings', primaryKey: { filing_uuid: 'ld2-surviving' } } },
              { title: 'Distinct Oversight Bill', score: 1.2, locator: { catalogId: 'spicygov', dataset: 'congress-bills', primaryKey: { bill_id: '119-hr-700' } } },
            ],
          });
        }
        return Response.json({
          results: [
            { title: 'EPA Coalition', withdrawn: true, score: 2.5, locator: { catalogId: 'spicyregs', dataset: 'lobbying-filings', primaryKey: { filing_uuid: 'ld2-later-withheld' } } },
          ],
        });
      },
    });
    const first = await engine.search('Environmental Protection Agency', { exact: false });
    assert.equal(first.matches[1]?.key, 'ld2-later-withheld');
    await engine.search('learn withdrawal', { exact: false });
    const cachedAfter = await engine.search('Environmental Protection Agency', { exact: false });
    // ld2-later-withheld is dropped; ld2-surviving keeps 1.0x (1.5*80+9=129 > 1.2*80+21.5=117.5) ahead of 119-hr-700.
    assert.deepEqual(cachedAfter.matches.map((m) => m.key), [agency.key, 'ld2-surviving', '119-hr-700']);
  });
});

describe('calibrated_v1 and rolling upgrades', () => {
  const rank = (tier: number, effectiveScore: number, plane = 'hybrid') => ({
    scoreScale: 'calibrated_v1', tier, score: effectiveScore / 2, effectiveScore, plane,
  });
  const bill = { dataset: 'bills', title: 'Water resources bill', key: '119-hr-7', score: 0.3 };

  it('ignores malformed explicit rank fields and preserves the legacy order and scores', () => {
    const valid = rank(0, 2, 'exact');
    const invalid = [
      null, [], 'bad', {}, { ...valid, scoreScale: 'future' }, { ...valid, plane: 'invented' },
      ...[-1, 4, 1.2, NaN, Infinity, '1', null].map((tier) => ({ ...valid, tier })),
      ...[-0.01, 1.01, NaN, Infinity, '0.5', null].map((score) => ({ ...valid, score })),
      ...[-0.01, 2.01, NaN, Infinity, '2', null].map((effectiveScore) => ({ ...valid, effectiveScore })),
    ];
    const other = { ...bill, title: 'Another bill', key: '119-hr-8', score: 1.7 };
    const legacy = normalizeDdkSearchResponse({ rows: [bill, other] }).candidates;
    for (const malformed of invalid) {
      const { candidates } = normalizeDdkSearchResponse({ rows: [{ ...bill, rank: malformed }, other] });
      assert.deepEqual(candidates, legacy);
      assert.deepEqual(mergeSearchMatchesSafely([], candidates).map((m) => m.key), [other.key, bill.key]);
    }
  });

  it('uses tier before effective score across catalogs, keeps pins and excludes calibrated outliers from BM25 detection', () => {
    const rows = [
      { ...bill, key: 'body', score: 1e9, rank: rank(2, 2, 'passage') },
      { dataset: 'members', key: 'partial', title: 'Water', score: 999, rank: rank(3, 2, 'dense') },
      { ...bill, key: 'title', score: 0, rank: rank(1, 0.01, 'sparse') },
      { dataset: 'entities', key: 'org:exact', title: 'Public works', rank: rank(0, 0, 'exact') },
      { dataset: 'hearings', key: 'hearing', title: 'Hearing', rank: rank(1, 0.011) },
      { ...bill, key: 'legacy', score: 1.2 },
    ];
    const pinned = { ...normalizeDdkSearchResponse({ rows: [bill] }).candidates[0].match, identifierMatched: 'H.R. 7' };
    for (const results of [rows, [...rows].reverse()]) {
      const { candidates } = normalizeDdkSearchResponse({ results });
      assert.equal(candidates.find((c) => c.match.key === 'legacy')?.match.rank?.liveScore, 1.2);
      assert.equal(candidates.find((c) => c.match.key === 'body')?.match.rank?.calibrated?.effectiveScore, 2);
      const merged = mergeSearchMatchesSafely([pinned], candidates, { query: 'water' });
      assert.deepEqual(merged.map((m) => m.key), [bill.key, 'hearing', 'title', 'body', 'legacy', 'partial', 'org:exact']);
      for (const item of merged) assert.equal('rank' in item, false);
    }
  });

  it('keeps repeat damping and catalog spillover inside each calibrated tier, even at the result limit', () => {
    const rows = [
      ...Array.from({ length: 6 }, (_, i) => ({ ...bill, key: `repeat-${i}`, rank: rank(1, 1 - i / 100) })),
      { ...bill, key: 'distinct', title: 'Distinct title', rank: rank(1, 0.6) },
      { dataset: 'members', key: 'low', title: 'Water', rank: rank(2, 2) },
    ];
    const { candidates } = normalizeDdkSearchResponse({ rows });
    const matches = mergeSearchMatchesSafely([], candidates, { query: 'water', limit: 7, maxPerCatalog: 4 });
    assert.deepEqual(matches.map((m) => m.key), ['repeat-0', 'repeat-1', 'distinct', 'repeat-2', 'repeat-3', 'repeat-4', 'repeat-5']);
  });

  it('ranks capped legacy hits in tier 3 within the same catalog', () => {
    const titles = Array.from({ length: 4 }, (_, i) => ({
      ...bill, key: `title-${i}`, rank: rank(1, 1 - i / 10),
    }));
    for (const tier of [2, 3]) {
      const { candidates } = normalizeDdkSearchResponse({ rows: [
        ...titles, { ...bill, key: 'legacy', score: 2 }, { ...bill, key: 'body', rank: rank(tier, 2) },
      ] });
      const expected = [...titles.map((row) => row.key), ...(tier === 2 ? ['body', 'legacy'] : ['legacy', 'body'])];
      for (const limit of [5, 6]) {
        const matches = mergeSearchMatchesSafely([], candidates, { limit, maxPerCatalog: 4 });
        assert.deepEqual(matches.map((m) => m.key), expected.slice(0, limit));
      }
    }
  });

  it('allows an uncapped tier 3 result to pass only the overflow from a legacy catalog', () => {
    const legacy = Array.from({ length: 5 }, (_, i) => ({
      ...bill, title: `Bill ${i}`, key: `legacy-${i}`, score: 2 - i / 10,
    }));
    const rule = { dataset: 'federal-register', key: '2026-10101', title: 'Water rule' };
    for (const tier of [2, 3]) {
      const { candidates } = normalizeDdkSearchResponse({ rows: [...legacy, { ...rule, rank: rank(tier, 2) }] });
      const expected = legacy.map((row) => row.key);
      expected.splice(tier === 2 ? 0 : 4, 0, rule.key);
      for (const limit of [5, 6]) {
        const matches = mergeSearchMatchesSafely([], candidates, { limit, maxPerCatalog: 4 });
        assert.deepEqual(matches.map((m) => m.key), expected.slice(0, limit));
      }
    }
  });

  it('leaves legacy-only overflow until after the remaining local matches', () => {
    const { candidates } = normalizeDdkSearchResponse({ rows: Array.from({ length: 5 }, (_, i) => ({
      ...bill, key: `legacy-${i}`, score: 2 - i / 10,
    })) });
    const local = normalizeDdkSearchResponse({ rows: Array.from({ length: 6 }, (_, i) => ({
      dataset: 'federal-register', key: `local-${i}`, title: `Local rule ${i}`,
    })) }).candidates.map(({ match }) => match);
    const matches = mergeSearchMatchesSafely(local, candidates, { limit: 11, maxPerCatalog: 4 });
    assert.deepEqual(matches.slice(-3).map((m) => m.key), ['local-4', 'local-5', 'legacy-4']);
  });

  it('uses the native rank and retains the edition count from the mirror', () => {
    const { candidates } = normalizeDdkSearchResponse({ rows: [
      { dataset: 'federal-register-documents', catalog: 'spicygov', title: 'Water', key: '2026-10101',
        rank: rank(1, 0.01), groupId: 7, groupSize: 11, collapsedCount: 4, collapsedCountIsLowerBound: true },
      { dataset: 'federal-register', catalog: 'spicyregs', title: 'Notice', key: '2026-10101', rank: rank(3, 2) },
      { ...bill, rank: rank(2, 1) },
    ] });
    const merged = mergeSearchMatchesSafely([], candidates);
    assert.deepEqual(merged.map((m) => m.key), [bill.key, '2026-10101']);
    assert.equal(merged[1].catalog, 'spicyregs');
    assert.equal(merged[1].externalUrl, undefined);
    assert.equal(merged[1].groupId, '7');
    assert.equal(merged[1].groupSize, 11);
    assert.equal(merged[1].collapsedCount, 4);
    assert.equal(merged[1].duplicateCount, 4);
    assert.equal(merged[1].collapsedCountIsLowerBound, true);
  });

  it('keeps a partial local profile at its calibrated tier with its live edition count', () => {
    const person = { dataset: 'entities', key: 'person:river', title: 'River Person' };
    const local = normalizeDdkSearchResponse({ rows: [person] }).candidates[0].match;
    const { candidates } = normalizeDdkSearchResponse({ rows: [
      { ...person, dataset: 'people', rank: rank(3, 2), groupSize: 3 },
      { ...bill, rank: rank(1, 0.1) },
    ] });
    const merged = mergeSearchMatchesSafely([local], candidates, { query: 'river' });
    assert.deepEqual(merged.map((m) => m.key), [bill.key, person.key]);
    assert.equal(merged[1].externalUrl, undefined);
    assert.equal(merged[1].duplicateCount, 2);
  });

  it('honors explicit zero, derives missing edition counts and rejects malformed metadata', () => {
    const groups = [
      { groupSize: 7, collapsedCount: 0, duplicateCount: 5 },
      { groupSize: 6, duplicateCount: 2 }, { groupSize: 2, groupId: ' bill ' }, { groupSize: 1 }, {},
      { groupSize: -2, groupId: {}, collapsedCount: NaN, duplicateCount: 1.2, collapsedCountIsLowerBound: 'yes' },
    ];
    const { candidates } = normalizeDdkSearchResponse({ rows: groups.map((g) => ({ ...bill, ...g })) });
    assert.deepEqual(candidates.map((c) => c.match.duplicateCount), [0, 2, 1, 0, undefined, undefined]);
    assert.equal(candidates[2].match.groupId, 'bill');
    assert.deepEqual(candidates[5].match, { ...candidates[4].match, rank: { listPlace: 5, liveScore: bill.score } });
  });
});

describe('hybrid search transport', () => {
  it('omits the unsupported worker mode on both viewer requests and keeps the vector pair intact', async () => {
    const calls: Array<Record<string, unknown>> = [];
    const engine = createDdkSearchEngine({
      catalogIds: 'spicygov',
      browserEncoder: encoderFixture().options, fallback: makeFallback(),
      fetchImpl: async (url, init) => {
        const body = init?.body ? JSON.parse(String(init.body)) : Object.fromEntries(new URL(String(url)).searchParams);
        calls.push(body);
        if (body.mode) return Response.json({
          error: { code: 'invalid_search_request', message: 'This catalog does not support mode.' },
        }, { status: 400 });
        return Response.json({ rows: [{ dataset: 'bills', key: 'old', title: 'Legacy viewer' }] });
      },
    });
    for (const submitted of [false, true]) {
      const answer = await engine.search('water', { exact: false, submitted, collapseGroups: false });
      assert.equal(answer.matches[0]?.key, 'old');
    }
    assert.deepEqual(calls.map((c) => c.mode), [undefined, undefined]);
    assert.equal(calls[0].collapseGroups, 'false');
    assert.equal(calls[1].collapseGroups, false);
    assert.deepEqual(calls[1].queryVector, Array.from(new Float32Array([0.6, 0.8])));
    assert.deepEqual(calls[1].queryVectorSpace, { vectorSpaceId: 'test-space', dim: 2 });
  });

  it('encodes only submitted hybrid searches and sends a JSON vector pair, never query-string vectors', async () => {
    const { options, events } = encoderFixture();
    const requests: Array<{ url: URL; init?: RequestInit }> = [];
    const engine = createDdkSearchEngine({
      catalogIds: 'spicygov',
      browserEncoder: options, fallback: makeFallback(), fetchImpl: async (input, init) => {
        requests.push({ url: new URL(String(input)), init });
        return Response.json({ rows: [] });
      },
    });
    await engine.search('water', { exact: false });
    await engine.search('water', { exact: true, submitted: true });
    assert.equal(events.length, 0);
    assert.equal(requests[0].url.searchParams.has('mode'), false);
    assert.equal(requests[0].url.searchParams.get('collapseGroups'), 'true');
    assert.equal(requests[1].url.searchParams.has('mode'), false);
    assert.equal(requests[1].url.searchParams.get('searchMode'), 'literal');
    await engine.search('water', { exact: false, submitted: true });
    await engine.search('water', { exact: false, submitted: true, collapseGroups: false });
    assert.deepEqual(requests.map(({ init }) => init?.method), ['GET', 'GET', 'POST', 'POST']);
    for (const { url } of requests) assert.doesNotMatch(url.href, /queryVector/);
    for (const [i, { init }] of requests.slice(2).entries()) {
      assert.deepEqual(JSON.parse(String(init?.body)), {
        catalogIds: ['spicygov'], query: 'water', limit: 18, page: 1, collapseGroups: i === 0, useSuperIndex: false,
        queryVector: Array.from(new Float32Array([0.6, 0.8])), queryVectorSpace: { vectorSpaceId: 'test-space', dim: 2 },
      });
    }
    assert.equal(events.filter((e) => e.startsWith('opened')).length, 1);
  });

  it('continues with server encoding on unavailable OPFS, bad hash, failed WASM, timeout or a rejected vector', async () => {
    const { options } = encoderFixture();
    for (const reason of ['unconfigured', 'storage', 'hash', 'wasm', 'timeout', 'rejected']) {
      const requests: string[] = [];
      const times = [0, 2500];
      const browserEncoder = reason === 'unconfigured' ? undefined : {
        ...encoderFixture().options,
        ...(reason === 'storage' && { opfsRoot: null }),
        ...(reason === 'hash' && { fetchImpl: async () => new Response('tampered') }),
        ...(reason === 'wasm' && { wasmLoader: async () => { throw new Error('failed'); } }),
        ...(reason === 'timeout' && { now: () => times.shift()! }),
      };
      const engine = createDdkSearchEngine({
        catalogIds: 'spicygov',
        browserEncoder, fallback: makeFallback(), fetchImpl: async (input, init) => {
          requests.push(init!.method!);
          if (init?.method === 'POST') return new Response(null, { status: 400 });
          assert.equal(new URL(String(input)).searchParams.has('mode'), false);
          assert.equal(init?.body, undefined);
          return Response.json({ rows: [{ dataset: 'bills', title: 'Water bill', key: '119-hr-3' }] });
        },
      });
      const answer = await engine.search('water', { exact: false, submitted: true });
      assert.deepEqual(requests, reason === 'rejected' ? ['POST', 'GET'] : ['GET'], reason);
      assert.equal(answer.matches[0]?.key, '119-hr-3', reason);
      assert.ok(!answer.degraded, reason);
    }
    const lexical = createDdkSearchEngine({
      catalogIds: 'spicygov',
      mode: 'lexical', browserEncoder: options, fallback: makeFallback(),
      fetchImpl: async (url) => {
        assert.equal(new URL(String(url)).searchParams.has('mode'), false);
        return Response.json({ rows: [] });
      },
    });
    assert.ok(!(await lexical.search('water', { exact: false, submitted: true })).degraded);
  });
});
