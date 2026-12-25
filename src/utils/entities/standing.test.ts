import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeRowFields } from '../../server/publish/entityConnectionPacker.ts';
import { ASSUMED_OPEN, CURRENT } from './connectionFiles.ts';
import { formatEntityDateSpan } from './format.ts';
import { mayHaveEnded, presidentialTermStart } from './standing.ts';

const confirmed = {
  valid_from: '2005-01-20',
  valid_through: null,
  is_current: true,
  assumed_open: false,
  asserted_by: 'congress:nominations',
  as_of: '2026-12-24',
};

test('a term starts on January 20 after an election year', () => {
  assert.equal(presidentialTermStart('2026-12-24'), '2025-01-20');
  assert.equal(presidentialTermStart('2025-01-20'), '2025-01-20');
  assert.equal(presidentialTermStart('2025-01-19'), '2021-01-20');
  assert.equal(presidentialTermStart('2028-06-01'), '2025-01-20');
  assert.equal(presidentialTermStart('2029-01-01'), '2025-01-20');
});

test('an old confirmation alone does not show that an official is still in office', () => {
  assert.equal(mayHaveEnded(confirmed), true);
  assert.equal(normalizeRowFields(confirmed).state, CURRENT | ASSUMED_OPEN);
  assert.equal(mayHaveEnded({ ...confirmed, valid_from: '2025-03-03' }), false);
  // The OPM list names who holds a post, so it backs an old date.
  assert.equal(mayHaveEnded({ ...confirmed, asserted_by: 'congress:nominations; opm:plum-book' }), false);
  // A register of owners lists what holds today, however long ago it began.
  assert.equal(mayHaveEnded({ ...confirmed, asserted_by: 'gleif:rr-cdf' }), false);
  // A known end is not a doubt.
  assert.equal(mayHaveEnded({ ...confirmed, valid_through: '2009-01-20', is_current: false }), false);
  assert.equal(mayHaveEnded({ ...confirmed, asserted_by: 'sec:forms345', assumed_open: true }), true);
});

test('a date that is only a confirmation is written as one', () => {
  assert.equal(
    formatEntityDateSpan('2005-01-20', null, true, 'exact_day', 'congress:nominations'),
    'Confirmed Jan 20, 2005'
  );
  assert.equal(formatEntityDateSpan('2005-01-20', null, true, 'exact_day', 'gleif:rr-cdf'), 'Since Jan 20, 2005');
});
