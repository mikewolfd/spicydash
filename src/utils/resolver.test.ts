import test from 'node:test';
import assert from 'node:assert/strict';
import { detectQueryIntent } from './resolver.ts';

test('detectQueryIntent identifies official IDs, ZIP codes, and districts accurately', () => {
  assert.equal(detectQueryIntent('43215').kind, 'zip');
  assert.equal(detectQueryIntent('43215-1234').normalized, '43215');
  assert.equal(detectQueryIntent('OH-09').kind, 'district');
  assert.equal(detectQueryIntent('2040-AG12').kind, 'rin');
  assert.equal(detectQueryIntent('RIN 2040-AG12').normalized, '2040-AG12');
  assert.equal(detectQueryIntent('FERC-2026-0148').kind, 'docket');
  assert.equal(detectQueryIntent('EPA-HQ-OW-2026-0042').kind, 'docket');
  assert.equal(detectQueryIntent('C00419822').kind, 'fec_committee');
  assert.equal(detectQueryIntent('S6OH00284').kind, 'fec_candidate');
  assert.equal(detectQueryIntent('V000142').kind, 'bioguide');
  assert.equal(detectQueryIntent('31-1184290').kind, 'ein');
  assert.equal(detectQueryIntent('1497821034').kind, 'npi');
  assert.equal(detectQueryIntent('H.R. 4182').kind, 'bill');
  assert.equal(detectQueryIntent('CIK 0001092481').kind, 'cik');
  assert.equal(detectQueryIntent('K9L4M2N8P1Q6').kind, 'uei');
  assert.equal(detectQueryIntent('Clean Water Act').kind, 'general');
});
