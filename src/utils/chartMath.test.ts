import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeBubbleRadius,
  computeDaysSince,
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

test('computeBubbleRadius scales area proportionally to value', () => {
  const rSmall = computeBubbleRadius(5e9, 5e9, 25e9, 10, 30);
  const rLarge = computeBubbleRadius(25e9, 5e9, 25e9, 10, 30);
  const rMid = computeBubbleRadius(15e9, 5e9, 25e9, 10, 30);

  assert.equal(rSmall, 10);
  assert.equal(rLarge, 30);
  // Area at midpoint should be average of minArea (100) and maxArea (900) => 500 => sqrt(500) ≈ 22.36
  assert.ok(Math.abs(rMid * rMid - 500) < 0.01);
});

test('computeLogDomain produces well-spaced ticks and compact formatting', () => {
  const domain = computeLogDomain([63_000, 789_000, 4_400_000], 'count');
  assert.ok(domain.min < 63_000);
  assert.ok(domain.max > 4_400_000);
  assert.ok(domain.ticks.length >= 3 && domain.ticks.length <= 5);
  assert.equal(formatCompactAxisNumber(50_000, 'usd'), '$50K');
  assert.equal(formatCompactAxisNumber(2_500_000, 'count'), '2.5M');
});

test('computeDaysSince calculates calendar holds and guards invalid dates', () => {
  assert.equal(computeDaysSince('2026-07-10', '2026-12-15'), 158);
  assert.equal(computeDaysSince('2026-12-15', '2026-12-15'), 0);
  assert.equal(computeDaysSince('invalid', '2026-12-15'), null);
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
});
