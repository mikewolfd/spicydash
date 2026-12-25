import assert from 'node:assert/strict';
import test from 'node:test';
import { CFR_KEY, cfrCitationOf, cfrKeyOf } from './cfrCitations.ts';

test('a citation of the federal rule book becomes the key of its part', () => {
  const cases: [string, string | undefined][] = [
    ['40 CFR Part 60', '40-cfr-60'],
    ['40 C.F.R. § 60.5(a)', '40-cfr-60'],
    ['14 CFR 39', '14-cfr-39'],
    ['41 CFR 102-3', '41-cfr-102-3'],
    ['40-cfr-60', '40-cfr-60'],
    ['5 U.S.C. 702', undefined],
    ['40 CFR', undefined],
  ];
  for (const [citation, key] of cases) {
    assert.equal(cfrKeyOf(citation), key, citation);
    if (key) assert.match(key, CFR_KEY);
  }
  assert.equal(cfrCitationOf('40-cfr-60'), '40 CFR Part 60');
});
