import assert from 'node:assert/strict';
import test from 'node:test';
import { US_CODE_KEY, usCodeCitationOf, usCodeKeyOf } from './usCodeCitations.ts';

test('a citation of the U.S. Code becomes the key of its section', () => {
  const cases: [string, string | undefined][] = [
    ['5 U.S.C. 702', '5-usc-702'],
    ['33 U.S.C. § 1251', '33-usc-1251'],
    ['42 USC § 1395ww(d)(5)', '42-usc-1395ww'],
    ['42 U.S.C. 1396A', '42-usc-1396A'],
    ['42 U.S.C. 7401 et seq.', '42-usc-7401'],
    ['42 U.S.C. 290bb–22', '42-usc-290bb-22'],
    ['5 U.S.C. §§ 701-706', '5-usc-701'],
    ['16 U.S.C. 470-1', '16-usc-470-1'],
    ['5 U.S.C. App. 3', '5a-usc-3'],
    ['5-usc-702', '5-usc-702'],
    ['48 U.S.C. § note', undefined],
    ['15 U.S.C.', undefined],
    ['40 CFR 60', undefined],
  ];
  for (const [citation, key] of cases) {
    assert.equal(usCodeKeyOf(citation), key, citation);
    if (key) assert.match(key, US_CODE_KEY);
  }
  assert.equal(usCodeCitationOf('42-usc-290bb-22'), '42 U.S.C. 290bb-22');
  assert.equal(usCodeCitationOf('5a-usc-3'), '5 U.S.C. App. 3');
});
