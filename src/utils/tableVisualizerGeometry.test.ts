import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { BubblePoint, ThresholdBarItem } from '../types/visualizations';
import {
  computeBubbleScatterLayout,
  computeThresholdBarsLayout,
} from './tableVisualizerGeometry';

describe('tableVisualizerGeometry', () => {
  it('computes log-scaled bubble coordinates and avoids label overlap for adjacent bubbles', () => {
    const points: BubblePoint[] = [
      {
        id: 'drug-a',
        label: 'Eliquis (apixaban)',
        xValue: 3_500_000,
        yValue: 5_200,
        sizeValue: 18_000_000_000,
        xLabel: '3.5M',
        yLabel: '$5.2K',
        sizeLabel: '$18B',
        groupKey: 'anticoagulant',
        groupLabel: 'Anticoagulant',
        color: '#245c3a',
      },
      {
        id: 'drug-b',
        label: 'Jardiance (empagliflozin)',
        xValue: 3_400_000,
        yValue: 5_100,
        sizeValue: 10_000_000_000,
        xLabel: '3.4M',
        yLabel: '$5.1K',
        sizeLabel: '$10B',
        groupKey: 'diabetes',
        groupLabel: 'Diabetes',
        color: '#995e0d',
      },
      {
        id: 'drug-c',
        label: 'Revlimid (lenalidomide)',
        xValue: 45_000,
        yValue: 140_000,
        sizeValue: 6_000_000_000,
        xLabel: '45K',
        yLabel: '$140K',
        sizeLabel: '$6B',
        groupKey: 'oncology',
        groupLabel: 'Oncology',
        color: '#b84434',
      },
    ];

    const layout = computeBubbleScatterLayout(points, 'count', 'usd');
    assert.equal(layout.plotted.length, 3);
    assert.ok(layout.xTicks.length >= 2);
    assert.ok(layout.yTicks.length >= 2);
    assert.equal(layout.plotted[0].shortBrand, 'Eliquis');
    // Higher spend gets larger bubble radius
    assert.ok(layout.plotted[0].r > layout.plotted[2].r);
    // Adjacent bubbles get distinct label anchors/coordinates
    assert.notDeepEqual(
      [layout.plotted[0].labelX, layout.plotted[0].labelY],
      [layout.plotted[1].labelX, layout.plotted[1].labelY]
    );
  });

  it('computes threshold bar layout and classifies over, near, and below threshold items', () => {
    const items: ThresholdBarItem[] = [
      { id: 'r1', label: 'Rule Over', value: 145, valueLabel: '145d' },
      { id: 'r2', label: 'Rule Near', value: 75, valueLabel: '75d' },
      { id: 'r3', label: 'Rule Below', value: 30, valueLabel: '30d' },
    ];
    const layout = computeThresholdBarsLayout(items, 90);
    assert.ok(layout.axisMax >= 145);
    assert.ok(layout.thresholdPct > 0 && layout.thresholdPct < 100);
    assert.equal(layout.rows[0].barColor, 'var(--color-chart-4)');
    assert.equal(layout.rows[1].barColor, 'var(--color-chart-2)');
    assert.equal(layout.rows[2].barColor, 'var(--color-chart-1)');
  });
});
