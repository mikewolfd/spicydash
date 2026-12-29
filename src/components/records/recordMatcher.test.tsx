import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recordMatcher } from './recordMatcher.ts';

const record = (title: string, key: string, detail = '') => ({ title, key, detail });
const finds = (typed: string, listed: ReturnType<typeof record>) => recordMatcher(typed)?.(listed) ?? true;

test('a number finds one record, however it is punctuated', () => {
  const redCross = record('American Red Cross', '131684331');
  assert.ok(finds('13-1684331', redCross));
  assert.ok(finds('131684331', redCross));
  assert.ok(finds('13-1684331 red cross', redCross));
  assert.ok(!finds('13-1684331 salvation army', redCross));
  assert.ok(!finds('13-1684332', redCross));
  assert.ok(!finds('1191234', record('H.R. 1234', '119-hr-1234')));
  assert.ok(finds('01-0211530', record('Bath Hospital', '10211530')));
  for (const typed of ['CA 7', 'ca-07', 'CA-7']) assert.ok(finds(typed, record('California 7th district', 'CA-07')), typed);
  assert.ok(!finds('CA 7', record('California 17th district', 'CA-17')));
});

test('a bill number is matched whole', () => {
  assert.ok(finds('H.R. 1', record('H.R. 1 (119th Congress)', '119-hr-1')));
  assert.ok(!finds('H.R. 1', record('H.R. 12 (119th Congress)', '119-hr-12')));
  assert.ok(finds('red cross', record('American Red Cross', '131684331')));
  assert.equal(recordMatcher(' - '), undefined);
});
