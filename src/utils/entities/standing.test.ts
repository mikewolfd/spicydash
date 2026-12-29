import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeRowFields } from '../../server/publish/entityConnectionPacker.ts';
import { ASSUMED_OPEN, CURRENT } from './connectionFiles.ts';
import { formatEntityDateSpan } from './format.ts';
import { isUndatedAppointment, mayHaveEnded, presidentialTermStart } from './standing.ts';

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

test('a judge who serves for life keeps the seat, and one with a fixed term does not', () => {
  const post = (role_detail: string) => mayHaveEnded({ ...confirmed, role_detail });
  assert.equal(post('Chief Justice of the United States; vice William H. Rehnquist'), false);
  assert.equal(post('an Associate Justice of the Supreme Court of the United States; vice David H. Souter, retired'), false);
  assert.equal(post('United States District Judge for the Southern District of Texas; vice a new position'), false);
  assert.equal(post('a Judge of the United States Court of International Trade; vice Richard W. Goldberg'), false);
  assert.equal(post('a Judge of the United States Tax Court for a term of fifteen years'), true);
  assert.equal(post('Inspector General, Department of Justice; vice Glenn A. Fine, resigned'), true);
  // Officials with a term that still runs often left early, and the records do not say so.
  assert.equal(post('Director of the Federal Bureau of Investigation for a term of ten years'), true);

  assert.equal(isUndatedAppointment('appointed_to', 'Elena Kagan', 'Supreme Court of the United States'), false);
  assert.equal(isUndatedAppointment('appointed_to', 'District Court, S.D. New York', 'Pat Roe'), false);
  assert.equal(isUndatedAppointment('appointed_to', 'Pat Roe', 'Department of Education'), true);
  assert.equal(isUndatedAppointment('judge_of', 'Pat Roe', 'Tax Court'), false);
});

test('a date that is only a confirmation is written as one', () => {
  assert.equal(
    formatEntityDateSpan('2005-01-20', null, true, 'exact_day', 'congress:nominations'),
    'Nominated Jan 20, 2005'
  );
  assert.equal(formatEntityDateSpan('2005-01-20', null, true, 'exact_day', 'gleif:rr-cdf'), 'Since Jan 20, 2005');
});

test('a first date that is not the day a connection began does not read as one', () => {
  const span = (assertedBy: string) => formatEntityDateSpan('2025-10-21', null, true, 'exact_day', assertedBy);
  assert.equal(span('sec:forms345'), 'First reported Oct 21, 2025');
  assert.equal(span('state-charter:corporate-officers'), 'Company record dated Oct 21, 2025');
  assert.equal(span('state-charter:mergers'), 'Dated Oct 21, 2025');
  assert.equal(span('openstates:committees; openstates:organizations'), 'Listed as of Oct 21, 2025');
  assert.equal(span('openstates:committees; gleif:rr-cdf'), 'Since Oct 21, 2025');
  assert.equal(span('openstates:committees'), 'Listed as of Oct 21, 2025');
  assert.equal(span('sec:foia-adv-schedule-ab'), 'Listed as of Oct 21, 2025');
  assert.equal(span('congress:nominations'), 'Nominated Oct 21, 2025');
  assert.equal(span('gleif:rr-cdf'), 'Since Oct 21, 2025');
});
