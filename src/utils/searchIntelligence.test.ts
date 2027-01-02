import { rankSearchFixtures } from '../test/rankSearchFixtures.ts';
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
  SEARCH_ALIASES,
  stripIntentModifier,
  suggestTypoCorrection,
} from './searchIntelligence.ts';
import { rankSearchMatches, type RankableSearchMatch } from './searchRanking.ts';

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
  // The awards dashboard holds no contracts, so nothing is offered for the word.
  assert.equal(mod.destination, undefined);
});

test('search ranks Pfizer Inc. above Pitzer College, dedupes, disambiguates John Roberts, and links law pairs', () => {
  const raw: RankableSearchMatch[] = [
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
  const ranked = rankSearchFixtures('pfizer', raw);
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].title, 'Pfizer Inc.');
  assert.equal(ranked[1].title, 'Pitzer College');

  const dupPeople = rankSearchFixtures('john roberts', [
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

  const lawPair = rankSearchFixtures('affordable care act', [
    {
      key: 'Affordable Care Act',
      archetype: 'popular-act',
      archetypeLabel: 'Federal law',
      engineGroup: 'legal-policy',
      title: 'Affordable Care Act',
      subtitle: '42 U.S.C.',
      catalog: 'refspec',
      rank: { publicLaw: '111-148' },
    },
    {
      key: '111-hr-3590',
      archetype: 'bill-diff',
      archetypeLabel: 'Congressional bill',
      engineGroup: 'legal-policy',
      title: 'Affordable Care Act',
      subtitle: '111th Congress',
      catalog: 'spicygov',
      rank: { publicLaw: '111-148' },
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
  const judges = rankSearchFixtures('clarence thomas', [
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
  const erisa = rankSearchFixtures('erisa', [
    {
      key: 'Erisa',
      archetype: 'popular-act',
      archetypeLabel: 'Federal law',
      engineGroup: 'legal-policy',
      title: 'Erisa',
      subtitle: 'Federal popular act name',
      catalog: 'refspec',
      rank: { hasCitation: false },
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
  const nra = rankSearchFixtures('nra', [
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
  const raytheon = rankSearchFixtures('raytheon', [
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

test('concurrent resolutions are recognised in every common spelling', () => {
  for (const q of ['H.Con.Res. 14', 'hconres 14', 'H Con Res 14', 'HCONRES14']) {
    const parsed = parseStructuredQuery(q);
    assert.equal(parsed.kind, 'bill_number', q);
    assert.equal(parsed.billChamber, 'hconres', q);
    assert.equal(parsed.canonical, 'H.Con.Res. 14', q);
  }
  assert.equal(parseStructuredQuery('S. Con. Res. 7').billChamber, 'sconres');
  const key = parseStructuredQuery('119-hconres-14');
  assert.deepEqual([key.kind, key.congress, key.billChamber, key.billNumber], ['bill_key', '119', 'hconres', '14']);
});

test('a lawmaker ID that starts with S is not read as a Senate bill', () => {
  assert.equal(parseStructuredQuery('S000148').kind, 'bioguide');
  assert.equal(parseStructuredQuery('S 148').kind, 'bill_number');
});

test('U.S. Code sections keep their letter case and accept single-digit titles, optional section signs, appendix, and subsections', () => {
  const section = (q: string) => {
    const { kind, uscTitle, uscSection, definedKey } = parseStructuredQuery(q);
    return [kind, uscTitle, uscSection, definedKey];
  };
  assert.deepEqual(section('5 U.S.C. 702'), ['usc', '5', '702', '5-usc-702']);
  assert.deepEqual(section('5 U.S.C. § 702'), ['usc', '5', '702', '5-usc-702']);
  assert.deepEqual(section('2 U.S.C. 192'), ['usc', '2', '192', '2-usc-192']);
  assert.deepEqual(section('8 U.S.C. 1182'), ['usc', '8', '1182', '8-usc-1182']);
  assert.deepEqual(section('34 U.S.C. 12601'), ['usc', '34', '12601', '34-usc-12601']);
  assert.deepEqual(section('5 U.S.C. sec. 702'), ['usc', '5', '702', '5-usc-702']);
  assert.deepEqual(section('5 U.S.C. App. 3'), ['usc', '5', '3', '5a-usc-3']);
  assert.deepEqual(section('42 U.S.C. 1396a'), ['usc', '42', '1396a', '42-usc-1396a']);
  assert.deepEqual(section('42 USC 1395(a)'), ['usc', '42', '1395', '42-usc-1395']);
  assert.deepEqual(section('42 USC § 1395ww(d)(5)'), ['usc', '42', '1395ww', '42-usc-1395ww']);
  assert.equal(parseStructuredQuery('40 CFR § 60.5').canonical, '40-cfr-60');
});

test('a tax ID is told apart from other nine-digit numbers', () => {
  assert.equal(parseStructuredQuery('04-2103580').canonical, '04-2103580');
  assert.equal(parseStructuredQuery('EIN 042103580').canonical, '04-2103580');
});

test('"filings" and "votes" open the dashboard of the subject in front of them', () => {
  const target = (q: string) => stripIntentModifier(q)?.destination?.insightId;
  assert.equal(target('boeing filings'), 'lobbying-and-outside-spending');
  assert.equal(target('sec filings'), 'sec-corporate-reports');
  assert.equal(target('bankruptcy filings'), 'bankruptcy-filings');
  assert.equal(target('supreme court votes'), 'supreme-court-cases');
  assert.equal(stripIntentModifier('boeing donations')?.destination?.tab, 'contributions');
  assert.equal(stripIntentModifier('boeing grants')?.destination?.tab, 'recipients');
});

const organization = (key: string, over: Partial<RankableSearchMatch> = {}): RankableSearchMatch => ({
  key,
  archetype: 'corporate-family',
  archetypeLabel: 'Company',
  engineGroup: 'organizations',
  title: 'Acme Holdings',
  subtitle: 'Company',
  catalog: 'spicyentities',
  rank: {},
  ...over,
});

test('records with the same name are described by their own type', () => {
  const companies = rankSearchMatches('acme holdings', [organization('org:1'), organization('org:2')]);
  for (const m of companies) {
    assert.match(m.subtitle, /not confirmed as the same organization/);
    assert.doesNotMatch(m.subtitle, /person/);
  }
});

test('a contractor registration is never placed under a person, and says it is unconfirmed', () => {
  const sam = (key: string, title: string) =>
    organization(key, { title, archetypeLabel: 'SAM.gov registrant', subtitle: 'UEI X · VA', rank: { registry: 'sam' } });
  const witness = organization('person:1', {
    title: 'John Smith',
    archetype: 'lobbyist-witness',
    archetypeLabel: 'Hearing witness',
    engineGroup: 'people',
    subtitle: 'Hearing witness',
  });
  const people = rankSearchMatches('john smith', [witness, sam('org:s', 'John Smith')]);
  assert.equal(people.length, 2);
  assert.ok(people.every((m) => !m.groupedSamRegistrations));

  const university = organization('org:u', { title: 'Georgetown University', archetype: 'hospital-research', subtitle: 'DC' });
  const [first, ...rest] = rankSearchMatches('georgetown university', [university, sam('org:s', 'Georgetown University')]);
  assert.equal(rest.length, 0);
  assert.match(first.subtitle, /\+1 SAM\.gov registration with the same name, not confirmed as the same organization/);
});

test('a law and its bill are linked by public law number, whatever the law', () => {
  const act = organization('Social Security Fairness Act', {
    title: 'Social Security Fairness Act',
    archetype: 'popular-act',
    archetypeLabel: 'Federal law',
    engineGroup: 'legal-policy',
    subtitle: '138 Stat. 3232',
    rank: { publicLaw: '118-273' },
  });
  const bill = (key: string, publicLaw: string) =>
    organization(key, {
      title: 'H.R. 82: Social Security Fairness Act',
      archetype: 'bill-diff',
      archetypeLabel: 'Congressional bill',
      engineGroup: 'legal-policy',
      subtitle: key,
      rank: { publicLaw },
    });
  const byKey = new Map(
    rankSearchMatches('social security fairness', [act, bill('118-hr-82', '118-273'), bill('117-hr-82', '')]).map((m) => [m.key, m])
  );
  assert.match(byKey.get(act.key)?.relatedHref ?? '', /118-hr-82$/);
  assert.equal(byKey.get('117-hr-82')?.relatedHref, undefined);
});
