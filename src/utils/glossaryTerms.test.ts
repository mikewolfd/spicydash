import assert from 'node:assert/strict';
import test from 'node:test';
import { findGlossaryUses, GLOSSARY_ENTRIES } from '../data/glossaryTerms.ts';

/** The terms a sentence would offer to define, the way GlossaryText walks it. */
const definedTerms = (text: string): string[] => findGlossaryUses(text).map(({ entry }) => entry.term);

test('numbers, party names and section headings are not taken for acronyms', () => {
  assert.deepEqual(definedTerms('Spending reached $527 million on 527 bills'), []);
  assert.deepEqual(definedTerms('JOHN DOE v. Ashcroft'), []);
  assert.deepEqual(definedTerms('DOE v. University of Iowa'), []);
  assert.deepEqual(definedTerms('Smith v. DOE'), []);
  assert.deepEqual(definedTerms('SEC. 101. Short title.'), []);
  assert.deepEqual(definedTerms('An office in Reston, VA 20190'), []);
});

test('the same tokens are defined when they really are the agency or group', () => {
  assert.deepEqual(definedTerms('Registered as a Section 527 organization'), ['527']);
  assert.deepEqual(definedTerms('Every 527 group files with the IRS'), ['527', 'IRS']);
  assert.deepEqual(definedTerms('Rules from DOE and EPA'), ['DOE', 'EPA']);
  assert.deepEqual(definedTerms('An SEC filing'), ['SEC']);
  assert.deepEqual(definedTerms('Care provided by the VA'), ['VA']);
  assert.deepEqual(definedTerms('LD-203 reports and HUD, SBA, DOT and FBI records'), [
    'LD-203',
    'HUD',
    'SBA',
    'DOT',
    'FBI',
  ]);
});

test('terms for how the site is built are not offered to readers', () => {
  assert.deepEqual(definedTerms('DDK URN MCP'), []);
});

test('phrases are explained however a page writes them', () => {
  for (const label of [
    '2025 in-house expenses',
    'In-house expenses',
    'In-house expenses on filings',
    '2025 in-house lobbying expenses',
    'Organizations with the highest in-house lobbying costs (2025)',
  ]) {
    assert.deepEqual(definedTerms(label), ['In-house expenses'], label);
  }
  assert.deepEqual(definedTerms('CLOTURE vote'), ['Cloture']);
  assert.deepEqual(definedTerms('Leadership PACs'), ['Leadership PAC']);
  assert.deepEqual(definedTerms('Missed votes in the 119th Congress'), ['Congress number']);
});

test('the longest term wins over a shorter one inside it', () => {
  assert.deepEqual(definedTerms('An interim final rule'), ['Interim final rule']);
  assert.deepEqual(definedTerms('Median household income'), ['Median household income']);
  assert.deepEqual(definedTerms('A super PAC'), ['Super PAC']);
});

test('of two terms side by side, only the one being named is explained', () => {
  assert.deepEqual(definedTerms('IRS EIN'), ['EIN']);
  assert.deepEqual(definedTerms('An SEC 10-K, filed with the SEC'), ['10-K', 'SEC']);
});

test('words that only look like a term are left alone', () => {
  assert.deepEqual(definedTerms('Part D of title IV of the Social Security Act'), []);
  assert.deepEqual(definedTerms('Chapter 7 of title 42'), []);
  assert.deepEqual(definedTerms('Attention deficit/hyperactivity disorder'), []);
  assert.deepEqual(definedTerms('Reported by the agency'), []);
});

test('an acronym that the text spells out is not explained again, unless the words themselves are a term', () => {
  assert.deepEqual(definedTerms('Government Accountability Office (GAO)'), []);
  assert.deepEqual(
    findGlossaryUses('Published in the Federal Register (FR)').map(({ token }) => token),
    ['Federal Register']
  );
});

test('every entry can be found by its own name or one of its forms', () => {
  // These only count in a context that their pattern describes.
  const needsContext = new Set(['527', 'Congress number', 'Hop', 'Reported', 'Sanctions']);
  // Shown only as a badge, which names its entry. In running text "E1" can mean other things.
  const badges = new Set(['E1', 'E2', 'E3', 'E4', 'E5']);
  for (const { term, forms = [] } of GLOSSARY_ENTRIES) {
    if (needsContext.has(term) || badges.has(term)) continue;
    const isFound = [term, ...forms].some((text) => definedTerms(text).includes(term)) || definedTerms(`${term} cases`).includes(term);
    assert.ok(isFound, `Nothing on a page would match "${term}"`);
  }
});

test('names are unique and definitions stay short enough to read in place', () => {
  const names = GLOSSARY_ENTRIES.map(({ term }) => term.toLowerCase());
  assert.equal(new Set(names).size, names.length);
  for (const { term, definition } of GLOSSARY_ENTRIES) {
    assert.ok(definition.length <= 220 && /[.)”]$/.test(definition), `${term}: ${definition.length} characters`);
  }
});
