import assert from 'node:assert/strict';
import test from 'node:test';
import { GLOSSARY_TOKEN_REGEX, lookupGlossaryTerm } from '../data/glossaryTerms.ts';

/** The terms a sentence would offer to define, the way GlossaryText walks it. */
function definedTerms(text: string): string[] {
  return Array.from(text.matchAll(GLOSSARY_TOKEN_REGEX))
    .map((m) => lookupGlossaryTerm(m[0])?.term)
    .filter((t): t is string => Boolean(t));
}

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
  assert.deepEqual(definedTerms('An SEC 10-K filing'), ['SEC']);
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
