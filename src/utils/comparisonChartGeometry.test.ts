import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { ComparisonChartSection } from '../types/visualizations';
import {
  computeBarLineComboLayout,
  computeBenchmarkBarLayout,
  computeStackedCompositionLayout,
  extractShortBarValue,
  formatComparisonAxisTick,
} from './comparisonChartGeometry';

describe('comparisonChartGeometry', () => {
  it('formats comparison axis ticks by unit', () => {
    assert.equal(formatComparisonAxisTick(0, 'usd'), '$0');
    assert.equal(formatComparisonAxisTick(6, 'usd'), '$6T');
    assert.equal(formatComparisonAxisTick(6.5, 'usd'), '$6.5T');
    assert.equal(formatComparisonAxisTick(12.5, 'percent'), '12.5%');
    assert.equal(formatComparisonAxisTick(90.4, 'days'), '90d');
    assert.equal(formatComparisonAxisTick(42.2, 'count'), '42');
    assert.equal(formatComparisonAxisTick(250_000, 'count'), '250,000');
    assert.equal(formatComparisonAxisTick(-1.5, 'usd'), '-$1.5T');
    assert.equal(formatComparisonAxisTick(2_000_000_000, 'usd', 1), '$2B');
  });

  it('extracts short first-token value from bar labels', () => {
    assert.equal(extractShortBarValue('$6.75T outlays'), '$6.75T');
    assert.equal(extractShortBarValue('   '), '   ');
  });

  it('computes bar-line combo coordinates and SVG path cleanly', () => {
    const chart: ComparisonChartSection = {
      id: 'chart-budget',
      title: 'Federal Outlays vs Revenue',
      subtitle: 'FY 2023–2025',
      primarySeriesName: 'Outlays',
      secondarySeriesName: 'Revenue',
      lineSeriesName: 'Deficit',
      unit: 'usd',
      variant: 'bar-line-combo',
      points: [
        {
          label: 'FY23',
          primaryValue: 6.1,
          primaryLabel: '$6.1T outlays',
          secondaryValue: 4.4,
          secondaryLabel: '$4.4T revenue',
          lineValue: 1.7,
          lineLabel: '$1.7T',
        },
        {
          label: 'FY24',
          primaryValue: 6.8,
          primaryLabel: '$6.8T outlays',
          secondaryValue: 4.9,
          secondaryLabel: '$4.9T revenue',
          lineValue: 1.9,
          lineLabel: '$1.9T',
        },
      ],
    };

    const layout = computeBarLineComboLayout(chart);
    assert.equal(layout.hasLine, true);
    assert.equal(layout.useRightAxis, false);
    assert.equal(layout.leftAxisMax, 8);
    assert.equal(layout.plotted.length, 2);
    assert.ok(layout.linePath.startsWith('M '));
    assert.ok(layout.linePath.includes(' L '));
    assert.ok(layout.plotted[0].pH > layout.plotted[0].sH);
    assert.ok(layout.plotted[1].pH > layout.plotted[0].pH);
  });

  it('computes right-axis scaling when lineAxis is right', () => {
    const chart: ComparisonChartSection = {
      id: 'chart-dual',
      title: 'Volume & Share',
      subtitle: 'Dual axis',
      primarySeriesName: 'Volume',
      lineSeriesName: 'Rate',
      lineAxis: 'right',
      lineUnit: 'percent',
      unit: 'count',
      points: [
        { label: '2024', primaryValue: 100, primaryLabel: '100', lineValue: 25, lineLabel: '25%' },
        { label: '2025', primaryValue: 200, primaryLabel: '200', lineValue: 50, lineLabel: '50%' },
      ],
    };
    const layout = computeBarLineComboLayout(chart);
    assert.equal(layout.useRightAxis, true);
    assert.equal(layout.padR, 60);
    assert.equal(layout.rightTicks[0].label, '50%');
    assert.equal(layout.rightTicks[2].label, '0%');
  });

  it('suppresses duplicate callout matching x-axis label and resolves label collisions', () => {
    const chart: ComparisonChartSection = {
      id: 'chart-dedupe',
      title: 'FY Dedupe Check',
      subtitle: 'Duplicate callout test',
      primarySeriesName: 'Outlays',
      secondarySeriesName: 'Revenue',
      lineSeriesName: 'Deficit',
      unit: 'usd',
      variant: 'bar-line-combo',
      points: [
        {
          label: 'FY 2021',
          callout: 'FY 2021',
          primaryValue: 6.8,
          primaryLabel: '$6.8T outlays',
          secondaryValue: 6.7,
          secondaryLabel: '$6.7T revenue',
          lineValue: 6.75,
          lineLabel: '$6.75T',
        },
      ],
    };
    const layout = computeBarLineComboLayout(chart);
    assert.equal(layout.plotted[0].cleanCallout, null);
    assert.equal(layout.plotted[0].showLineLabel, true);
    // Adjacent bars at nearly identical heights should not both draw overlapping labels
    assert.ok(!(layout.plotted[0].showPrimaryLabel && layout.plotted[0].showSecondaryLabel));
  });

  it('labels dollar ticks by the scale of the chart, never always in trillions', () => {
    const base: ComparisonChartSection = {
      id: 'chart-awards', title: 'Awards', subtitle: '', primarySeriesName: 'Awards', unit: 'usd',
      points: [{ label: '2025', primaryValue: 2_000_000_000, primaryLabel: '$2B' }],
    };
    assert.deepEqual(computeBarLineComboLayout(base).leftTicks.map((t) => t.label), ['$2B', '$1.5B', '$1B', '$500M', '$0']);

    const billions = { ...base, usdPerUnit: 1e9, points: [{ label: '2025', primaryValue: 40, primaryLabel: '$40B' }] };
    assert.equal(computeBarLineComboLayout(billions).leftTicks[0].label, '$40B');

    const trillions = { ...base, points: [{ label: 'FY 2025', primaryValue: 7.01, primaryLabel: '$7.01T' }] };
    assert.equal(computeBarLineComboLayout(trillions).leftTicks[0].label, '$8T');
  });

  it('uses whole-number ticks for counts', () => {
    const labels = (max: number) =>
      computeBarLineComboLayout({
        id: 'c', title: '', subtitle: '', primarySeriesName: 'Cases', unit: 'count',
        points: [{ label: '2025', primaryValue: max, primaryLabel: String(max) }],
      }).leftTicks.map((t) => t.label);
    assert.deepEqual(labels(30), ['30', '20', '10', '0']);
    assert.deepEqual(labels(3), ['3', '2', '1', '0']);
    assert.deepEqual(labels(1_000_000), ['1,000,000', '750,000', '500,000', '250,000', '0']);
  });

  it('hangs values below zero from the zero line, for bars and for the trend line', () => {
    // A federal budget year with a surplus has a negative deficit (FY 2000: -$0.24T).
    const layout = computeBarLineComboLayout({
      id: 'deficit', title: '', subtitle: '', primarySeriesName: 'Deficit', lineSeriesName: 'Deficit', unit: 'usd',
      points: [
        { label: 'FY 2000', primaryValue: -0.24, primaryLabel: '-$0.24T', lineValue: -0.24, lineLabel: '-$0.24T' },
        { label: 'FY 2002', primaryValue: 0.16, primaryLabel: '$0.16T', lineValue: 0.16, lineLabel: '$0.16T' },
        { label: 'FY 2003', primaryValue: 0, primaryLabel: '$0', lineValue: 0, lineLabel: '$0' },
      ],
    });
    const [surplus, deficit, balanced] = layout.plotted;
    assert.equal(surplus.pY, layout.zeroY);
    assert.ok(Math.abs(deficit.pY + deficit.pH - layout.zeroY) < 1e-9);
    assert.ok(Math.abs(surplus.pH / deficit.pH - 0.24 / 0.16) < 1e-9);
    assert.equal(balanced.pH, 0);
    assert.ok(surplus.lY! > layout.zeroY && deficit.lY! < layout.zeroY);
    assert.equal(layout.leftTicks.find((t) => t.value === 0)?.y, layout.zeroY);
    assert.ok(layout.leftTicks.some((t) => t.label === '-$200B'));
  });

  it('keeps one zero line when only the right axis goes below zero', () => {
    const layout = computeBarLineComboLayout({
      id: 'growth', title: '', subtitle: '', primarySeriesName: 'Spending', lineSeriesName: 'Change',
      lineAxis: 'right', lineUnit: 'percent', unit: 'count',
      points: [
        { label: '2024', primaryValue: 100, primaryLabel: '100', lineValue: -10, lineLabel: '-10%' },
        { label: '2025', primaryValue: 80, primaryLabel: '80', lineValue: 10, lineLabel: '10%' },
      ],
    });
    const zeroOf = (ticks: { value: number; y: number }[]) => ticks.find((t) => t.value === 0)?.y;
    assert.equal(zeroOf(layout.leftTicks), layout.zeroY);
    assert.ok(Math.abs(zeroOf(layout.rightTicks)! - layout.zeroY) < 1e-9);
    assert.ok(layout.zeroY < layout.padT + layout.plotH);
  });

  it('classifies benchmark bars into over, near, and under states', () => {
    const chart: ComparisonChartSection = {
      id: 'chart-benchmark',
      title: 'OIRA Review Times',
      subtitle: 'Days vs 90-day benchmark',
      primarySeriesName: 'Avg Days',
      benchmarkValue: 90,
      unit: 'days',
      variant: 'benchmark-bar',
      points: [
        { label: 'EPA', primaryValue: 112, primaryLabel: '112 days' },
        { label: 'HHS', primaryValue: 78, primaryLabel: '78 days' },
        { label: 'DOT', primaryValue: 55, primaryLabel: '55 days' },
        { label: 'DOE', primaryValue: 90, primaryLabel: '90 days' },
      ],
    };
    const layout = computeBenchmarkBarLayout(chart);
    assert.equal(layout.benchmark, 90);
    assert.equal(layout.rows[0].deltaText, '+22d over');
    assert.equal(layout.rows[0].barColor, 'var(--color-chart-4)');
    assert.equal(layout.rows[1].deltaText, '12d under');
    assert.equal(layout.rows[1].barColor, 'var(--color-chart-2)');
    assert.equal(layout.rows[2].deltaText, '35d under');
    assert.equal(layout.rows[2].barColor, 'var(--color-chart-1)');
    assert.equal(layout.rows[3].deltaText, 'At benchmark');
    // No benchmark given: the layout must not invent one.
    assert.throws(() => computeBenchmarkBarLayout({ ...chart, benchmarkValue: undefined }), /no benchmark value/);
  });

  it('computes proportional stacked composition shares summing to 100%', () => {
    const rows = computeStackedCompositionLayout([
      { label: 'Alpha', primaryValue: 75, primaryLabel: '75', secondaryValue: 25, secondaryLabel: '25' },
      { label: 'Beta', primaryValue: 25, primaryLabel: '25', secondaryValue: 25, secondaryLabel: '25' },
    ]);
    assert.equal(rows[0].barWidthPct, 100);
    assert.equal(rows[0].pShare, 75);
    assert.equal(rows[0].sShare, 25);
    assert.equal(rows[1].barWidthPct, 50);
    assert.equal(rows[1].pShare, 50);
    assert.equal(rows[1].sShare, 50);
  });

  it('claims no share for a row with nothing in it', () => {
    const [empty] = computeStackedCompositionLayout([
      { label: 'None', primaryValue: 0, primaryLabel: 'Not reported', secondaryValue: 0, secondaryLabel: 'Not reported' },
    ]);
    assert.deepEqual([empty.barWidthPct, empty.pShare, empty.sShare], [0, 0, 0]);
  });
});
