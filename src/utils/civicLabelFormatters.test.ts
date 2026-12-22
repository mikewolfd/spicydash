import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatCourtName,
  formatNatureOfSuit,
  formatRelationshipDateContext,
  formatSecReportedValue,
} from './civicLabelFormatters.ts';
import { formatUsdCompact } from './formatters.ts';

test('formatCourtName names every federal district court, not only the busiest ones', () => {
  assert.equal(formatCourtName('paed'), 'E.D. Pa.');
  assert.equal(formatCourtName('njd'), 'D.N.J.');
  assert.equal(formatCourtName('mad'), 'D. Mass.');
  assert.equal(formatCourtName('nywd'), 'W.D.N.Y.');
  assert.equal(formatCourtName('wvsd'), 'S.D. W. Va.');
  assert.equal(formatCourtName('ca9'), '9th Circuit');
  assert.equal(formatCourtName('uscfc'), 'U.S. Court of Federal Claims');
  assert.equal(formatCourtName('paeb'), 'Bankr. E.D. Pa.');
  assert.equal(formatCourtName('zzzd'), 'Federal court (code ZZZD)');
  assert.equal(formatCourtName('District Court, E.D. Pennsylvania'), 'District Court, E.D. Pennsylvania');
});

test('formatNatureOfSuit says a missing suit type is not listed', () => {
  assert.equal(formatNatureOfSuit(''), 'Not listed');
  assert.equal(formatNatureOfSuit(null), 'Not listed');
  assert.equal(formatNatureOfSuit('863'), 'Suit type 863');
  assert.equal(formatNatureOfSuit('440 Civil Rights: Other'), 'Civil Rights: Other');
});

test('formatSecReportedValue never shows raw XBRL unit codes', () => {
  assert.equal(formatSecReportedValue('0.21', 'pure', formatUsdCompact), '0.21');
  assert.equal(formatSecReportedValue('12', 'xbrli:pure', formatUsdCompact), '12');
  assert.equal(formatSecReportedValue('3', 'reportableSegment', formatUsdCompact), '3 reportable segment');
  assert.equal(formatSecReportedValue('-1.2', 'USD/shares', formatUsdCompact), '-$1.20 per share');
  assert.equal(formatSecReportedValue('1234567', 'shares', formatUsdCompact), '1,234,567 shares');
});

test('a judge appointment start date is not called a nomination', () => {
  // Judge Mia Roberts Perez: nominated 2022-07-12, commissioned 2022-12-07.
  assert.equal(
    formatRelationshipDateContext({ relationshipType: 'appointed_to', validFrom: '2022-12-07', isCurrent: true }),
    'Appointed Dec 7, 2022'
  );
});
