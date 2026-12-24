import test from 'node:test';
import assert from 'node:assert/strict';
import { detectQueryIntent, type QueryIntent } from './resolver.ts';

test('detectQueryIntent recognizes every ID format and its normalized form', () => {
  const cases: Array<[string, QueryIntent['kind'], string]> = [
    ['43215', 'zip', '43215'],
    ['43215-1234', 'zip', '43215'],
    ['oh-09', 'district', 'OH-09'],
    ['RIN 2040-AG12', 'rin', '2040-AG12'],
    ['FERC-2026-0148', 'docket', 'FERC-2026-0148'],
    ['EPA-HQ-OW-2026-0042', 'defined_record', 'EPA-HQ-OW-2026-0042'],
    ['C00419822', 'fec_committee', 'C00419822'],
    ['S6OH00284', 'fec_candidate', 'S6OH00284'],
    ['V000142', 'bioguide', 'V000142'],
    ['31-1184290', 'ein', '31-1184290'],
    ['1497821034', 'npi', '1497821034'],
    ['H.R. 4182', 'bill', 'H.R. 4182'],
    ['119-HR-4182', 'bill_key', '119-hr-4182'],
    ['Executive Order No. 14110', 'eo', 'EO 14110'],
    ['E.O. 12866', 'eo', 'EO 12866'],
    ['40 CFR 63', 'defined_record', '40-cfr-63'],
    ['42 U.S.C. 7401', 'usc', '42 U.S.C. 7401'],
    ['CIK 0001092481', 'cik', 'CIK 0001092481'],
    ['k9l4m2n8p1q6', 'uei', 'K9L4M2N8P1Q6'],
    ['n/a', 'placeholder', 'n/a'],
  ];
  for (const [query, kind, normalized] of cases) {
    const intent = detectQueryIntent(query);
    assert.deepEqual([intent.kind, intent.normalized], [kind, normalized], query);
  }
});

test('ordinary words are not announced as official IDs', () => {
  for (const query of [
    'Clean Water Act',
    'covid19virus',
    'coronavirus19',
    '0ABCDEFGH123',
    'pharmaceutical',
    '202-555-0143',
    '',
  ]) {
    assert.equal(detectQueryIntent(query).kind, 'general', query);
  }
});

test('a SAM.gov ID is only ever offered as a possibility', () => {
  assert.match(detectQueryIntent('DZ8RD2EBBMK5').label, /possible/);
});
