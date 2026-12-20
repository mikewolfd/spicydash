import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildUnsupportedQueryMessage,
  containsTokenAtBoundary,
  damerauLevenshtein,
  lookupSearchAlias,
  matchesAllTokensAtBoundary,
  parseStructuredQuery,
  rankAndDedupeSearchMatches,
  SEARCH_ALIASES,
  stripIntentModifier,
  suggestTypoCorrection,
} from './searchIntelligence.ts';
import type { LiveSearchMatch } from '../types/entities.ts';

test('parseStructuredQuery detects bills, EOs, RINs, CFR, U.S.C., ZIP, phone, SQL, and placeholder keys', () => {
  assert.equal(parseStructuredQuery('HR 1').kind, 'bill_number');
  assert.equal(parseStructuredQuery('HR 1').canonical, 'H.R. 1');
  assert.equal(parseStructuredQuery('H.R. 1').canonical, 'H.R. 1');
  assert.equal(parseStructuredQuery('111-hr-3590').kind, 'bill_key');
  assert.equal(parseStructuredQuery('EO 12866').kind, 'executive_order');
  assert.equal(parseStructuredQuery('E.O. 12866').eoNumber, '12866');
  assert.equal(parseStructuredQuery('2060-AV09').kind, 'rin');
  assert.equal(parseStructuredQuery('40 CFR').kind, 'cfr');
  assert.equal(parseStructuredQuery('33 U.S.C. 1251').kind, 'usc');
  assert.equal(parseStructuredQuery('20001').kind, 'zip');
  assert.equal(parseStructuredQuery('Unknown').kind, 'placeholder');
  assert.equal(parseStructuredQuery('   ').kind, 'empty');
  assert.equal(parseStructuredQuery('DROP TABLE users').kind, 'sql_noise');
  assert.ok(buildUnsupportedQueryMessage(parseStructuredQuery('20001'))?.includes('ZIP codes'));
});

test('word-boundary matching prevents HR 1 from matching Christopher or Rohrabacher', () => {
  assert.equal(containsTokenAtBoundary('Christopher Robinson', 'hr'), false);
  assert.equal(containsTokenAtBoundary('Dana Rohrabacher', 'hr'), false);
  assert.equal(containsTokenAtBoundary('Edward Rohrbough', 'hr'), false);
  assert.equal(matchesAllTokensAtBoundary('H.R. 1: Lower Energy Costs Act', ['hr', '1']), true);
  assert.equal(containsTokenAtBoundary('Section 230', 'sec'), false);
  assert.equal(containsTokenAtBoundary('Securities and Exchange Commission (SEC)', 'sec'), true);
});

test('all aliases carry neutral source notes (Amendment 2) and AOC lists both targets (Amendment 3)', () => {
  for (const entry of SEARCH_ALIASES) {
    assert.ok(entry.sourceNote.trim().length > 10, `Missing sourceNote on alias "${entry.alias}"`);
    for (const t of entry.targets) {
      assert.ok(t.sourceNote.trim().length > 10, `Missing target sourceNote on alias "${entry.alias}"`);
    }
  }
  const aoc = lookupSearchAlias('aoc');
  assert.ok(aoc);
  assert.equal(aoc.targets[0].preferredTitle, 'Alexandria Ocasio-Cortez');
  assert.equal(aoc.targets[1].preferredTitle, 'Architect of the Capitol');
});

test('typo correction obeys Amendment 1 (never triggers when a strong match exists)', () => {
  assert.equal(damerauLevenshtein('pfiezer', 'pfizer'), 1);
  assert.equal(suggestTypoCorrection('medicaire', true), null);
  assert.equal(suggestTypoCorrection('medicaire', false)?.corrected, 'Medicare');
  assert.equal(suggestTypoCorrection('enviroment', false)?.corrected, 'Environment');
  assert.equal(suggestTypoCorrection('infrastucture', false)?.corrected, 'Infrastructure');
  assert.equal(suggestTypoCorrection('pfiezer', false)?.corrected, 'Pfizer');
  assert.equal(suggestTypoCorrection('bidget', false)?.corrected, 'Budget');
  assert.equal(suggestTypoCorrection('nope-zz', false), null);
});

test('intent modifier stripping extracts Boeing from "boeing contracts"', () => {
  const mod = stripIntentModifier('boeing contracts');
  assert.ok(mod);
  assert.equal(mod.strippedQuery, 'boeing');
  assert.equal(mod.modifier, 'contracts');
  assert.equal(mod.insightId, 'insight-contracting-atlas');
});

test('rankAndDedupeSearchMatches ranks Pfizer Inc. above Pitzer College, dedupes, disambiguates John Roberts, and links law pairs', () => {
  const raw: LiveSearchMatch[] = [
    {
      key: 'org_pitzer',
      archetype: 'corporate-family',
      archetypeLabel: 'Organization',
      engineGroup: 'organizations',
      title: 'Pitzer College',
      subtitle: 'Higher education',
      catalog: 'spicyentities',
    },
    {
      key: 'org_pfizer',
      archetype: 'corporate-family',
      archetypeLabel: 'Company',
      engineGroup: 'organizations',
      title: 'PFIZER INC',
      subtitle: 'Pharmaceuticals',
      catalog: 'spicyentities',
    },
    {
      key: 'org_pfizer',
      archetype: 'corporate-family',
      archetypeLabel: 'Company',
      engineGroup: 'organizations',
      title: 'PFIZER INC',
      subtitle: 'Pharmaceuticals',
      catalog: 'spicyentities',
    },
  ];
  const ranked = rankAndDedupeSearchMatches('pfizer', raw);
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].title, 'Pfizer Inc.');
  assert.equal(ranked[1].title, 'Pitzer College');

  const dupPeople = rankAndDedupeSearchMatches('john roberts', [
    {
      key: 'p1',
      archetype: 'lobbyist-witness',
      archetypeLabel: 'Hearing witness',
      engineGroup: 'people',
      title: 'John Roberts',
      subtitle: 'Hearing witness',
      catalog: 'spicyentities',
    },
    {
      key: 'p2',
      archetype: 'lobbyist-witness',
      archetypeLabel: 'Hearing witness',
      engineGroup: 'people',
      title: 'John Roberts',
      subtitle: 'Hearing witness',
      catalog: 'spicyentities',
    },
  ]);
  assert.notEqual(dupPeople[0].subtitle, dupPeople[1].subtitle);

  const lawPair = rankAndDedupeSearchMatches('affordable care act', [
    {
      key: 'Affordable Care Act',
      archetype: 'popular-act',
      archetypeLabel: 'Major federal law',
      engineGroup: 'legal-policy',
      title: 'Affordable Care Act',
      subtitle: '42 U.S.C.',
      catalog: 'refspec',
    },
    {
      key: '111-hr-3590',
      archetype: 'bill-diff',
      archetypeLabel: 'Congressional bill',
      engineGroup: 'legal-policy',
      title: 'Affordable Care Act',
      subtitle: '111th Congress',
      catalog: 'spicygov',
    },
  ]);
  assert.ok(lawPair[0].relatedHref);
  assert.ok(lawPair[1].relatedHref);
});
