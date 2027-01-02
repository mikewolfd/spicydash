import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createDdkFacetsClient } from './ddkFacetsClient.ts';
import { createDdkSearchEngine, normalizeDdkSearchResponse } from './ddkSearchEngine.ts';
import { buildOrFallbackPlan, extractEmbeddedCitations, isStructuredSearchCode } from './searchQuery.ts';
import { rankSearchMatches, type RankableSearchMatch } from './searchRanking.ts';
import { SEARCH_COVERAGE_NOTE } from './siteSearch.ts';

const match = (over: Partial<RankableSearchMatch> & Pick<RankableSearchMatch, 'key' | 'archetype' | 'title'>): RankableSearchMatch => ({
  archetypeLabel: over.archetype,
  engineGroup: over.archetype === 'bill-diff' || over.archetype === 'federal-rule' || over.archetype === 'popular-act' || over.archetype === 'court-case'
    ? 'legal-policy'
    : 'organizations',
  subtitle: '',
  catalog: 'spicygov',
  ...over,
});

describe('DC Council search regression suite (ss-1dvx, ss-faku, ss-euiu, ss-ht23)', () => {
  it('routes pre-2021 Federal Register hits like 2016-01448 to FederalRegister.gov', () => {
    const batch = normalizeDdkSearchResponse({
      results: [
        {
          title: 'Assessments',
          publication_date: '2016-01-25',
          locator: { catalogId: 'spicyregs', dataset: 'federal-register', primaryKey: { document_number: '2016-01448' } },
          snippet: { text: '<!DOCTYPE html><html><head></head><body><p><span data-teams="true">FDIC&rsquo;s brokered deposits rule.</span></p></body></html>' },
        },
      ],
    });
    assert.equal(batch.candidates.length, 1);
    const card = batch.candidates[0]!.match;
    assert.equal(card.externalUrl, 'https://www.federalregister.gov/d/2016-01448');
    assert.equal(card.externalLabel, 'Read on FederalRegister.gov');
    assert.doesNotMatch(card.subtitle, /<!DOCTYPE|<html|<span|data-teams|&rsquo;/i);
  });

  it('extracts embedded citations and recognizes Section 1260H, TD 10024, and CMS codes', () => {
    assert.equal(isStructuredSearchCode('Section 1260H'), true);
    assert.equal(isStructuredSearchCode('TD 10024'), true);
    assert.deepEqual(extractEmbeddedCitations('42 CFR 422.101 CMS-4208-F').allIds, ['CMS-4208-F', '42 CFR 422.101']);
    assert.deepEqual(extractEmbeddedCitations('12 CFR Part 5 RIN 1557-AF24').allIds, ['1557-AF24', '12 CFR 5']);
    assert.deepEqual(extractEmbeddedCitations('52 U.S.C. 20507 NVRA').allIds, ['52 U.S.C. 20507']);

    const plan = buildOrFallbackPlan('CISA BOD 23-01 KEV');
    assert.ok(plan);
    assert.equal(plan.fallbackQuery, 'CISA');
    assert.deepEqual(plan.droppedTerms, ['BOD', '23-01', 'KEV']);
  });

  it('pins TD 10024, ranks 119th NDAA above FY1989, blocks 7 U.S.C. 2012 airline orders, and keeps Medicare -> CMS #1', () => {
    const tdRanked = rankSearchMatches('TD 10024', [
      match({ key: '119-hr-10024', archetype: 'bill-diff', title: 'H.R. 10024 Water Act', rank: { congress: 119 } }),
      match({ key: '2025-11111', archetype: 'federal-rule', title: 'Safety Zone; NYC 10024' }),
      match({ key: '2025-22222', archetype: 'federal-rule', title: 'TD 10024 Guidance on Foreign Trusts' }),
    ]);
    assert.equal(tdRanked[0]?.key, '2025-22222');

    const ndaa = rankSearchMatches('National Defense Authorization Act', [
      match({ key: '100-hr-4481', archetype: 'bill-diff', title: 'National Defense Authorization Act FY1989', rank: { congress: 100 } }),
      match({ key: '119-hr-5009', archetype: 'bill-diff', title: 'National Defense Authorization Act FY2026', rank: { congress: 119 } }),
    ]);
    assert.equal(ndaa[0]?.key, '119-hr-5009');

    const usc = rankSearchMatches('7 U.S.C. 2012', [
      match({ key: 'dot-1', archetype: 'federal-rule', title: '2012 Airline Consent Orders', date: '2012-06-01' }),
      match({ key: '7-usc-2012', archetype: 'usc-section', title: '7 U.S.C. 2012 Definitions' }),
    ]);
    assert.equal(usc[0]?.key, '7-usc-2012');

    const medicare = rankSearchMatches('Medicare', [
      match({ key: 'org:1', archetype: 'corporate-family', title: 'Medicare Rights Center' }),
      match({ key: 'cms', archetype: 'federal-agency', title: 'Centers for Medicare & Medicaid Services' }),
    ]);
    assert.equal(medicare[0]?.key, 'cms');

    const chamber = rankSearchMatches('Chamber of Commerce', [
      match({ key: 'org:hi', archetype: 'corporate-family', title: 'Chamber of Commerce Hawaii' }),
      match({ key: 'org:us', archetype: 'corporate-family', title: 'Chamber of Commerce of the United States of America' }),
    ]);
    assert.equal(chamber[0]?.key, 'org:us');

    const meta = rankSearchMatches('Meta', [
      match({ key: 'org:cmc', archetype: 'corporate-family', title: 'Commercial Metals Company' }),
      match({ key: 'org:meta', archetype: 'corporate-family', title: 'Meta Platforms, Inc.' }),
    ]);
    assert.equal(meta[0]?.key, 'org:meta');

    const osha = rankSearchMatches('OSHA heat illness', [
      match({ key: 'va-1', archetype: 'docket', dataset: 'state-comments', archetypeLabel: 'State rule comment', title: 'OSHA heat illness Virginia comment', date: '2021-07-01' }),
      match({ key: 'fed-1', archetype: 'federal-rule', title: 'OSHA heat illness prevention rule', date: '2025-09-01' }),
    ]);
    assert.equal(osha[0]?.key, 'fed-1');

    const vanderstok = rankSearchMatches('VanDerStok', [
      match({ key: 'C00868711', archetype: 'pac-committee', title: 'VAN METER FOR VIRGINIA' }),
      match({ key: '2024-001', archetype: 'court-case', title: 'Bondi v. VanDerStok' }),
    ]);
    assert.equal(vanderstok[0]?.key, '2024-001');
  });

  it('triggers bounded OR-fallback with explicit fallbackNotice when compound queries hit 0', async () => {
    const engine = createDdkSearchEngine({
      fallback: {
        search: async (query) => ({ query, matches: [], topics: [], dashboards: [] }),
      },
      useCache: false,
      fetchImpl: (async (input) => {
        const q = new URL(String(input)).searchParams.get('q') ?? '';
        if (q === 'CMS-4208-F') {
          return Response.json({
            rows: [{ key: '2025-06008', dataset: 'federal-register', title: 'Medicare Advantage CMS-4208-F', publication_date: '2025-04-15' }],
          });
        }
        return Response.json({ rows: [] });
      }) as typeof fetch,
    });
    const res = await engine.search('42 CFR 422.101 CMS-4208-F', { exact: false });
    assert.equal(res.matches.length, 1);
    assert.ok(res.fallbackNotice);
    assert.equal(res.fallbackNotice.fallbackQuery, 'CMS-4208-F');
    assert.deepEqual(res.fallbackNotice.droppedTerms, ['42', 'CFR', '422.101']);
  });

  it('strips SHA-256 release facets and humanizes slugs/booleans in ddkFacetsClient', async () => {
    const client = createDdkFacetsClient({
      useCache: false,
      fetchImpl: (async () =>
        Response.json({
          catalog: 'spicygov',
          dataset: 'federal-register',
          facets: {
            source_release: [{ value: 'urn:ref:atlas-release:v3:' + 'a'.repeat(64), count: 5 }],
            source_system: [{ value: 'mods', count: 4 }, { value: 'house_xml', count: 2 }],
            significant: [{ value: 'false', count: 5 }, { value: 'true', count: 1 }],
          },
        })) as typeof fetch,
    });
    const res = await client.fetchFacets({ catalogId: 'spicygov', dataset: 'federal-register', query: 'OSHA' });
    assert.equal(res.status, 'ok');
    assert.deepEqual(res.facets.map((f) => f.field), ['significant', 'source_system']);
    assert.equal(res.facets[0]?.values[0]?.label, 'Not economically significant');
    assert.equal(res.facets[1]?.values[0]?.label, 'GovInfo');
    assert.equal(res.facets[1]?.values[1]?.label, 'House XML');
  });

  it('updates SEARCH_COVERAGE_NOTE to reflect bill titles and court cases', () => {
    assert.match(SEARCH_COVERAGE_NOTE, /bill titles/i);
    assert.match(SEARCH_COVERAGE_NOTE, /Supreme Court/i);
    assert.doesNotMatch(SEARCH_COVERAGE_NOTE, /doesn’t cover bill titles/i);
  });
});
