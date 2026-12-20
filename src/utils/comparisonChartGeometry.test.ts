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
});
