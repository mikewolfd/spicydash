import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeServiceYears } from './directory.ts';
import { serviceSpans } from '../utils/serviceSpans.ts';

const term = (start: string, end: string) => ({ start, end });

test('years away from Congress are not counted as service', () => {
  const terms = [term('2023-01-03', '2027-01-03'), term('2017-01-03', '2019-01-03')];
  assert.deepEqual(serviceSpans(terms).map((s) => s.start), ['2017-01-03', '2023-01-03']);
  assert.equal(describeServiceYears(terms, '2026-12-29'), 'In Congress since 2023, after 2017–2019');
  assert.equal(describeServiceYears([term('2001-01-03', '2003-01-03'), term('2003-01-07', '2005-01-03')], '2026-12-29'), 'In Congress 2001–2005');
  assert.equal(describeServiceYears([term('1868-07-01', '1868-12-01')], '2026-12-29'), 'In Congress 1868');
  assert.equal(describeServiceYears([], '2026-12-29'), '');
});

test('early terms dated from the first session in December are one unbroken time', () => {
  assert.equal(serviceSpans([term('1901-12-02', '1903-03-03'), term('1903-11-09', '1905-03-03'), term('1905-12-04', '1907-03-03')]).length, 1);
  assert.equal(serviceSpans([term('1901-12-02', '1903-03-03'), term('1905-12-04', '1907-03-03')]).length, 2);
});
