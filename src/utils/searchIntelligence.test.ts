import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildUnsupportedQueryMessage,
  computeLawAcronym,
  containsTokenAtBoundary,
  damerauLevenshtein,
  lookupSearchAlias,
  matchesAllTokensAtBoundary,
  normalizeAliasKey,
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
  assert.match(dupPeople[0].subtitle, /Another record with this name, not confirmed as the same person/);
  assert.match(dupPeople[1].subtitle, /Another record with this name, not confirmed as the same person/);
  assert.ok(!/spicyentities|spicygov|refspec|\bp1\b|\bp2\b/i.test(dupPeople[0].subtitle));
  assert.ok(!/spicyentities|spicygov|refspec|\bp1\b|\bp2\b/i.test(dupPeople[1].subtitle));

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

test('L2/L3/L4/L6: & equals and, law acronyms, transposition typos, and clean unconfirmed duplicate wording', () => {
  // L2: & and 'and' normalize identically
  assert.equal(normalizeAliasKey('Johnson & Johnson'), normalizeAliasKey('johnson and johnson'));
  assert.equal(containsTokenAtBoundary('Johnson & Johnson', 'johnson and johnson'), true);

  // L3: computed acronyms from law titles + curated TARP/FISA aliases
  assert.equal(computeLawAcronym('Health Insurance Portability and Accountability Act of 1996'), 'hipaa');
  assert.equal(computeLawAcronym('Family Educational Rights and Privacy Act of 1974'), 'ferpa');
  assert.equal(computeLawAcronym('National Environmental Policy Act of 1969'), 'nepa');
  assert.equal(computeLawAcronym('Employee Retirement Income Security Act of 1974'), 'erisa');
  assert.equal(lookupSearchAlias('tarp')?.targets[0]?.preferredTitle, 'Emergency Economic Stabilization Act of 2008');

  // L4: adjacent-letter swap typos
  assert.equal(suggestTypoCorrection('agricluture', false)?.corrected, 'Agriculture');
  assert.equal(suggestTypoCorrection('enviornment', false)?.corrected, 'Environment');
  assert.equal(suggestTypoCorrection('heatlh', false)?.corrected, 'Health');
  assert.equal(suggestTypoCorrection('goverment', false)?.corrected, 'Government');
  assert.equal(suggestTypoCorrection('pentagom', false)?.corrected, 'Pentagon');

  // L6: no internal dataset names in duplicate subtitles; confirmed record ranked #1
  const judges = rankAndDedupeSearchMatches('clarence thomas', [
    {
      key: 'person:5bb6bd33ea7f45aa',
      archetype: 'federal-judge',
      archetypeLabel: 'Federal judge',
      engineGroup: 'people',
      title: 'Clarence Thomas',
      subtitle: 'Federal judge',
      catalog: 'spicyentities',
    },
    {
      key: '1388686',
      archetype: 'federal-judge',
      archetypeLabel: 'Federal judge',
      engineGroup: 'people',
      title: 'Clarence Thomas',
      subtitle: 'Federal Judicial Center Directory · Born 1948',
      catalog: 'spicygov',
    },
  ]);
  assert.equal(judges.length, 2);
  assert.equal(judges[0].key, '1388686');
  assert.match(judges[1].subtitle, /Another record with this name, not confirmed as the same person/);
  assert.equal(/spicyentities|spicygov|refspec|unverified identity/i.test(judges[1].subtitle), false);
});

test('M4/M5/M6/M7: org initials, agency aliases, uppercase law acronyms with stub dedupe, and no internal ID org keys', () => {
  // M5: Pentagon & neutral agency aliases resolve with source notes
  assert.equal(lookupSearchAlias('pentagon')?.targets[0]?.preferredTitle, 'Defense Department');
  assert.equal(lookupSearchAlias('doj')?.targets[0]?.preferredTitle, 'Justice Department');
  assert.equal(lookupSearchAlias('dod')?.targets[0]?.preferredTitle, 'Defense Department');
  assert.equal(lookupSearchAlias('dhs')?.targets[0]?.preferredTitle, 'Homeland Security Department');
  assert.equal(lookupSearchAlias('the fed')?.targets[0]?.preferredTitle, 'Federal Reserve System');
  assert.equal(lookupSearchAlias('white house')?.targets[0]?.preferredTitle, 'Executive Office of the President');

  // M6: bare acronym stub collapses when full statute matches; acronym stays uppercase
  const erisa = rankAndDedupeSearchMatches('erisa', [
    {
      key: 'Erisa',
      archetype: 'popular-act',
      archetypeLabel: 'Federal law',
      engineGroup: 'legal-policy',
      title: 'Erisa',
      subtitle: 'Federal popular act name',
      catalog: 'refspec',
    },
    {
      key: 'Employee Retirement Income Security Act of 1974',
      archetype: 'popular-act',
      archetypeLabel: 'Federal law',
      engineGroup: 'legal-policy',
      title: 'Employee Retirement Income Security Act of 1974',
      subtitle: '29 U.S.C. 1001',
      catalog: 'refspec',
    },
  ]);
  assert.equal(erisa.length, 1);
  assert.match(erisa[0].title, /Employee Retirement Income Security Act/i);

  // M4: org initials match beats non-curated computed law initials and caps computed laws at <= 2
  const nra = rankAndDedupeSearchMatches('nra', [
    {
      key: 'National Recovery Act',
      archetype: 'popular-act',
      archetypeLabel: 'Federal law',
      engineGroup: 'legal-policy',
      title: 'National Recovery Act',
      subtitle: 'Popular act',
      catalog: 'refspec',
    },
    {
      key: 'Nuclear Research Act',
      archetype: 'popular-act',
      archetypeLabel: 'Federal law',
      engineGroup: 'legal-policy',
      title: 'Nuclear Research Act',
      subtitle: 'Popular act',
      catalog: 'refspec',
    },
    {
      key: 'Naval Reserve Act',
      archetype: 'popular-act',
      archetypeLabel: 'Federal law',
      engineGroup: 'legal-policy',
      title: 'Naval Reserve Act',
      subtitle: 'Popular act',
      catalog: 'refspec',
    },
    {
      key: 'org:nra',
      archetype: 'corporate-family',
      archetypeLabel: 'Organization',
      engineGroup: 'organizations',
      title: 'National Rifle Association of America',
      subtitle: 'VA · 10 linked records',
      catalog: 'spicyentities',
    },
  ]);
  assert.equal(nra[0].title, 'National Rifle Association of America');
  const nraLaws = nra.filter((m) => m.archetype === 'popular-act');
  assert.ok(nraLaws.length <= 2, `Expected <= 2 computed-initials laws, got ${nraLaws.length}`);

  // M7: duplicate org subtitles never leak internal ID org:...
  const raytheon = rankAndDedupeSearchMatches('raytheon', [
    {
      key: 'org:53d4a987b221',
      archetype: 'corporate-family',
      archetypeLabel: 'Company',
      engineGroup: 'organizations',
      title: 'RAYTHEON COMPANY',
      subtitle: 'Federal contractor',
      catalog: 'spicyentities',
    },
    {
      key: 'org:99fe12aa4401',
      archetype: 'corporate-family',
      archetypeLabel: 'Company',
      engineGroup: 'organizations',
      title: 'RAYTHEON COMPANY',
      subtitle: 'Federal contractor',
      catalog: 'spicyentities',
    },
  ]);
  for (const r of raytheon) {
    assert.ok(!/ID\s+org:/i.test(r.subtitle), `Leaked internal ID in subtitle: ${r.subtitle}`);
  }
});
