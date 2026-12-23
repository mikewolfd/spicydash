import assert from 'node:assert/strict';
import test from 'node:test';
import { logDegradedRead, watchFailedReads } from './logger.ts';

test('a page learns which sources failed while it was built', () => {
  const stop = watchFailedReads();
  logDegradedRead('page', 'oira_meetings', new Error('blocked'));
  logDegradedRead('lookupFiles', 'bill_actions', new Error('the source itself is read instead'));
  assert.deepEqual(stop(), ['oira_meetings']);
  logDegradedRead('page', 'sec_filings', new Error('later'));
  assert.deepEqual(stop(), ['oira_meetings']);
});
