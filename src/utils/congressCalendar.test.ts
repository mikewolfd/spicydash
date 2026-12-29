import assert from 'node:assert/strict';
import test from 'node:test';
import {
  awaitsNewMemberList,
  congressionalDay,
  congressOn,
  describeEndedCongress,
  hasCongressEnded,
  isCongressSettling,
  lastDayBeforeCongress,
  soFar,
} from './congressCalendar.ts';

test('a Congress begins on January 3 of an odd year', () => {
  const days = ['2025-01-02', '2025-01-03', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2028-06-01'];
  assert.deepEqual(days.map((day) => congressOn(day)), [118, 119, 119, 119, 119, 120, 120]);
  assert.equal(lastDayBeforeCongress('2027-02-10'), '2027-01-02');
  assert.equal(describeEndedCongress(119), 'the 119th Congress, which ended on Jan 3, 2027');
});

test('a count is "so far" only while its Congress sits', () => {
  assert.equal(soFar(119, '2027-01-02'), ' so far');
  assert.equal(soFar(119, '2027-01-03'), '');
  assert.equal(soFar(120, '2027-01-03'), ' so far');
});

test('the first weeks of a Congress are a time of late and nearly empty lists', () => {
  assert.equal(isCongressSettling('2027-01-02'), false);
  assert.equal(isCongressSettling('2027-01-03'), true);
  assert.equal(isCongressSettling('2027-05-01'), false);
  assert.equal(awaitsNewMemberList('2027-01-03', '2027-01-02', '2027-01-05'), true);
  // The new list has arrived, the Congress still sits, or the member left early.
  assert.equal(awaitsNewMemberList('2027-01-03', '2027-01-20', '2027-01-20'), false);
  assert.equal(awaitsNewMemberList('2027-01-03', '2027-01-02', '2027-01-02'), false);
  assert.equal(awaitsNewMemberList('2026-11-30', '2027-01-02', '2027-01-05'), false);
});

test('a Congress turns over at noon EST (17:00Z) on January 3, not UTC midnight', () => {
  assert.equal(congressionalDay('2027-01-03T16:59:59Z'), '2027-01-02');
  assert.equal(congressionalDay('2027-01-03T17:00:00Z'), '2027-01-03');
  assert.equal(congressOn('2027-01-03T16:59:59Z'), 119);
  assert.equal(congressOn('2027-01-03T17:00:00Z'), 120);
  assert.equal(hasCongressEnded(119, '2027-01-03T16:59:59Z'), false);
  assert.equal(hasCongressEnded(119, '2027-01-03T17:00:00Z'), true);
  assert.equal(awaitsNewMemberList('2027-01-03', '2027-01-02', '2027-01-03T16:59:59Z'), false);
  assert.equal(awaitsNewMemberList('2027-01-03', '2027-01-02', '2027-01-03T17:00:00Z'), true);
});
