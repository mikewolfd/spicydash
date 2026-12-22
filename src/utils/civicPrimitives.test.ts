import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  asNumber,
  asRawString,
  asString,
  compareDatesNewestFirst,
  escapeCsvCell,
  escapeRegExp,
  formatBillCode,
  formatBillIdForProse,
  formatBillIdLabel,
  formatBillIdWithCongress,
  formatCongressFilter,
  formatCongressSession,
  formatIsoDate,
  formatOrdinal,
  formatUtcShortDate,
  stripDisclosureAssetPrefix,
  truncateText,
} from './civicPrimitives.ts';

test('asString normalizes whitespace, dates, bigints, and fallbacks', () => {
  assert.equal(asString(null, '—'), '—');
  assert.equal(asString(undefined, 'n/a'), 'n/a');
  assert.equal(asString('   ', 'empty'), 'empty');
  assert.equal(asString('  Federal   Register  '), 'Federal Register');
  assert.equal(asString(new Date('2026-04-12T15:30:00Z')), '2026-04-12');
  assert.equal(asString(BigInt('9007199254740993')), '9007199254740993');
});

test('asRawString preserves raw string spacing while stringifying dates and primitives', () => {
  assert.equal(asRawString(null), '');
  assert.equal(asRawString(undefined), '');
  assert.equal(asRawString('  keep  spacing  '), '  keep  spacing  ');
  assert.equal(asRawString(new Date('2026-04-12T15:30:00Z')), '2026-04-12');
  assert.equal(asRawString(42), '42');
  assert.equal(asRawString(BigInt(99)), '99');
});

test('asNumber parses finite numbers, bigints, and formatted currency strings', () => {
  assert.equal(asNumber(42), 42);
  assert.equal(asNumber(Number.NaN), 0);
  assert.equal(asNumber(Infinity), 0);
  assert.equal(asNumber(BigInt(1234)), 1234);
  assert.equal(asNumber('$1,234,567.89'), 1234567.89);
  assert.equal(asNumber('12.5%'), 12.5);
  assert.equal(asNumber(''), 0);
  assert.equal(asNumber('not-a-number'), 0);
});

test('truncateText prefers word boundaries and strips trailing punctuation', () => {
  assert.equal(truncateText('Short title', 20), 'Short title');
  assert.equal(
    truncateText('Federal Communications Commission Spectrum Auction Reform Act', 35),
    'Federal Communications Commission…'
  );
  assert.equal(
    truncateText('Alpha, beta, gamma delta epsilon', 18, '...'),
    'Alpha, beta...'
  );
  assert.equal(
    truncateText(
      stripDisclosureAssetPrefix(
        'Business Entity Company: Sweetgrass Land Co. LLC (Cheyenne, Wyoming) Description: Residential lots.'
      ),
      38,
      '...'
    ),
    'Sweetgrass Land Co. LLC (Cheyenne...'
  );
  assert.equal(
    stripDisclosureAssetPrefix('Non-Public Stock Company: Acme Holdings LLC'),
    'Acme Holdings LLC'
  );
  assert.equal(
    stripDisclosureAssetPrefix('Privately Held Company Name: Heartland Rail Corp'),
    'Heartland Rail Corp'
  );
  assert.equal(
    stripDisclosureAssetPrefix('Goldman Sachs Group'),
    'Goldman Sachs Group'
  );
  assert.equal(
    stripDisclosureAssetPrefix('Bitcoin Exchange/Platform: eToro'),
    'Bitcoin Exchange/Platform: eToro'
  );
});

test('formatOrdinal handles teens and standard suffixes', () => {
  assert.equal(formatOrdinal(1), '1st');
  assert.equal(formatOrdinal(2), '2nd');
  assert.equal(formatOrdinal(3), '3rd');
  assert.equal(formatOrdinal(4), '4th');
  assert.equal(formatOrdinal(11), '11th');
  assert.equal(formatOrdinal(12), '12th');
  assert.equal(formatOrdinal(13), '13th');
  assert.equal(formatOrdinal(119), '119th');
  assert.equal(formatOrdinal('112'), '112th');
  assert.equal(formatOrdinal(0), '0');
});

test('Congress and bill formatters produce canonical labels', () => {
  assert.equal(formatCongressFilter(119), '119th Congress');
  assert.equal(formatCongressSession(119), '119th Congress (2025–2026)');
  assert.equal(formatBillCode('hr', '8883'), 'H.R. 8883');
  assert.equal(formatBillCode('S.J.Res.', 14), 'S.J.Res. 14');
  assert.equal(formatBillCode('xyz', 9), 'XYZ 9');
  assert.equal(formatBillIdLabel('119-hconres-42'), 'H.Con.Res. 42');
  assert.equal(formatBillIdLabel('legacy-slug'), 'legacy-slug');
});

test('escapeCsvCell guards spreadsheet formula prefixes while keeping genuine negative numbers numeric', () => {
  // Formula-injection vectors (=, +, -, @, tab, CR)
  assert.equal(escapeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(escapeCsvCell('+1+1'), "'+1+1");
  assert.equal(escapeCsvCell('-1+1'), "'-1+1");
  assert.equal(escapeCsvCell('-cmd|"/C calc"!A0'), '"\'-cmd|""/C calc""!A0"');
  assert.equal(escapeCsvCell('@SUM(1+1)'), "'@SUM(1+1)");
  assert.equal(escapeCsvCell('\t=1+1'), "'\t=1+1");
  assert.equal(escapeCsvCell('\r=1+1'), '"\'\r=1+1"');

  // Genuine negative numbers export as plain numbers (no leading apostrophe)
  assert.equal(escapeCsvCell(-42), '-42');
  assert.equal(escapeCsvCell('-42'), '-42');
  assert.equal(escapeCsvCell('-12.50'), '-12.50');
  assert.equal(escapeCsvCell('-.5'), '-.5');
  assert.equal(escapeCsvCell(' -100.25 '), ' -100.25 ');

  // RFC-4180 quoting for commas, quotes, CR, and LF
  assert.equal(escapeCsvCell('Eli Lilly, Inc.'), '"Eli Lilly, Inc."');
  assert.equal(escapeCsvCell('He said "hi"'), '"He said ""hi"""');
  assert.equal(escapeCsvCell('line1\nline2'), '"line1\nline2"');
  assert.equal(escapeCsvCell('line1\r\nline2'), '"line1\r\nline2"');
  assert.equal(escapeCsvCell(null), '');
  assert.equal(escapeCsvCell(undefined), '');
});

test('escapeRegExp and shared date formatters work identically across callers', () => {
  const escaped = escapeRegExp('H.R. (119) [a+b]?');
  assert.equal(new RegExp(escaped).test('H.R. (119) [a+b]?'), true);
  assert.equal(new RegExp(escaped).test('HXRX (119) [a+b]?'), false);

  assert.equal(formatIsoDate('2026-12-15T14:30:00Z'), '2026-12-15');
  assert.equal(formatIsoDate(new Date('2025-07-04T00:00:00Z')), '2025-07-04');
  assert.equal(formatIsoDate('not-a-date'), '');

  assert.equal(formatUtcShortDate('2026-12-15T14:30:00Z'), 'Dec 15, 2026');
  assert.equal(formatUtcShortDate('2025-01-05'), 'Jan 5, 2025');
  assert.equal(formatUtcShortDate('invalid', 'Fallback'), 'Fallback');
});

test('formatIsoDate reads the date formats that the source tables use', () => {
  assert.equal(formatIsoDate('2026-3-9'), '2026-03-09');
  assert.equal(formatIsoDate('20240315'), '2024-03-15');
  assert.equal(formatIsoDate('3/9/2026'), '2026-03-09');
  assert.equal(formatIsoDate('03/15/24 10:30'), '2024-03-15');
  assert.equal(formatIsoDate('5/6/99'), '1999-05-06');
  assert.equal(formatIsoDate('2023'), '2023-01-01');
});

test('formatIsoDate does not find dates in text or accept impossible ones', () => {
  for (const text of ['Form 10', 'N/A 2023', 'FY 2025', '13/45/2024', '2024-13-01', '1234567', '']) {
    assert.equal(formatIsoDate(text), '', text);
  }
  assert.equal(formatIsoDate('unknown', '—'), '—');
});

test('compareDatesNewestFirst puts missing dates and typing errors last', () => {
  const sorted = ['', '2024-03-05', '03/04/3031', '12/1/2024', 'N/A', '1/2/24'].sort(
    compareDatesNewestFirst
  );
  assert.deepEqual(sorted.slice(0, 3), ['12/1/2024', '2024-03-05', '1/2/24']);
  assert.deepEqual(sorted.slice(3).sort(), ['', '03/04/3031', 'N/A']);
});

test('bill labels name the Congress with the right ordinal', () => {
  assert.equal(formatBillIdLabel('103-s-22'), 'S. 22');
  assert.equal(formatBillIdWithCongress('103-s-22'), 'S. 22 (103rd)');
  assert.equal(formatBillIdForProse('103-s-22'), 'S. 22 (103rd Congress)');
  assert.equal(formatBillIdForProse('Senate Bill 22'), 'Senate Bill 22');
});
