import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  asNumber,
  asRawString,
  asString,
  formatBillCode,
  formatBillIdLabel,
  formatCongressFilter,
  formatCongressSession,
  formatOrdinal,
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
