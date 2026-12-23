import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readHearingDate } from './hearingDate.ts';

test('readHearingDate keeps a day inside the Congress', () => {
  assert.equal(readHearingDate('2026-02-24', 119), '2026-02-24');
  assert.equal(readHearingDate('1965-06-15T00:00:00Z', '89'), '1965-06-15');
  assert.equal(readHearingDate('2027-01-02', 119), '2027-01-02');
  assert.equal(readHearingDate('2026-02-24', null), '2026-02-24');
});

test('readHearingDate drops the fiscal year end and years outside the Congress', () => {
  assert.equal(readHearingDate('2026-09-30', 119), '');
  assert.equal(readHearingDate('2019-05-08', 119), '');
  assert.equal(readHearingDate('', 119), '');
});
