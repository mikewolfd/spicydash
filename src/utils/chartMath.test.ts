import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeBubbleRadius,
  computeDivergingBarMetrics,
  computeDumbbellSpan,
  computeLogDomain,
  computeNiceAxisMax,
  computeYoYPercent,
  formatCompactAxisNumber,
  projectLinearPercent,
  projectLogPercent,
} from './chartMath';

test('projectLinearPercent and projectLogPercent clamp cleanly across ranges', () => {
  assert.equal(projectLinearPercent(50, 0, 100), 50);
  assert.equal(projectLinearPercent(-10, 0, 100), 0);
  assert.equal(projectLinearPercent(150, 0, 100), 100);

  // Midpoint on log10(10..1000) is 100 => 50%
  assert.equal(Math.round(projectLogPercent(100, 10, 1000)), 50);
  assert.equal(projectLogPercent(1, 10, 1000), 0);
  assert.equal(projectLogPercent(10000, 10, 1000), 100);
});

test('computeBubbleRadius gives a value five times larger five times the area', () => {
  const area = (value: number) => computeBubbleRadius(value, 5e9, 25e9, 5, 30) ** 2;
  assert.equal(computeBubbleRadius(25e9, 5e9, 25e9, 5, 30), 30);
  assert.ok(Math.abs(area(25e9) / area(5e9) - 5) < 1e-9);
  assert.ok(Math.abs(area(15e9) / area(5e9) - 3) < 1e-9);
  // Only values too small to see are raised to the minimum size.
  assert.equal(computeBubbleRadius(1, 0, 25e9, 5, 30), 5);
  assert.equal(computeBubbleRadius(0, 0, 25e9, 5, 30), 5);
});

test('formatCompactAxisNumber rounds before it picks a unit and puts the sign first', () => {
  const cases: Array<[number, 'usd' | 'count', string]> = [
    [0, 'usd', '$0'],
    [0.25, 'usd', '$0.25'],
    [2.5, 'usd', '$2.5'],
    [90.4, 'count', '90'],
    [999, 'count', '999'],
    [1_500, 'usd', '$1.5K'],
    [999_999, 'usd', '$1M'],
    [999_999_999, 'usd', '$1B'],
    [2_000_000_000_000, 'usd', '$2T'],
    [-5_000_000, 'usd', '-$5M'],
    [-250_000, 'count', '-250K'],
    [NaN, 'usd', ''],
  ];
  for (const [value, unit, label] of cases) assert.equal(formatCompactAxisNumber(value, unit), label);
});

test('computeLogDomain produces well-spaced ticks and compact formatting', () => {
  const domain = computeLogDomain([63_000, 789_000, 4_400_000], 'count');
  assert.ok(domain.min < 63_000);
  assert.ok(domain.max > 4_400_000);
  assert.ok(domain.ticks.length >= 3 && domain.ticks.length <= 5);
  assert.equal(formatCompactAxisNumber(50_000, 'usd'), '$50K');
  assert.equal(formatCompactAxisNumber(2_500_000, 'count'), '2.5M');
});

test('computeDumbbellSpan returns exact min, max, and spread', () => {
  const span = computeDumbbellSpan([31, 31, 44]);
  assert.deepEqual(span, { min: 31, max: 44, spread: 13 });
});

test('computeNiceAxisMax rounds upper bounds cleanly across magnitudes', () => {
  assert.equal(computeNiceAxisMax(7.02), 8);
  assert.equal(computeNiceAxisMax(12.1), 20);
  assert.equal(computeNiceAxisMax(91), 100);
  assert.equal(computeNiceAxisMax(135), 150);
});

test('computeYoYPercent handles growth, contraction, and zero guard', () => {
  assert.equal(computeYoYPercent(7.02, 6.75), 4.0);
  assert.equal(computeYoYPercent(6.13, 6.27), -2.2);
  assert.equal(computeYoYPercent(5, 0), null);
});

test('computeDivergingBarMetrics places negative left of 50% and positive right of 50%', () => {
  const pos = computeDivergingBarMetrics(8.4, 8.4);
  assert.deepEqual(pos, { leftPct: 50, widthPct: 50, isNegative: false });

  const neg = computeDivergingBarMetrics(-4.2, 8.4);
  assert.deepEqual(neg, { leftPct: 25, widthPct: 25, isNegative: true });

  const zero = computeDivergingBarMetrics(0, 8.4);
  assert.deepEqual(zero, { leftPct: 50, widthPct: 0, isNegative: false });
});
