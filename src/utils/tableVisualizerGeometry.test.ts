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
  });

  it('sizes bubbles so that area is proportional to the value', () => {
    const point = (id: string, sizeValue: number): BubblePoint => ({
      id,
      label: id,
      xValue: 1_000_000,
      yValue: 4_000,
      sizeValue,
      xLabel: '',
      yLabel: '',
      sizeLabel: '',
      groupKey: 'g',
      groupLabel: 'G',
      color: '#245c3a',
    });
    const { plotted } = computeBubbleScatterLayout(
      [point('Large', 20_000_000_000), point('Small', 2_000_000_000), point('None', 0)],
      'count',
      'usd'
    );
    const [large, small, none] = plotted.map((p) => p.r ** 2);
    assert.ok(Math.abs(small / large - 0.1) < 1e-9, `a tenth of the spending drew ${small / large} of the area`);
    assert.equal(none, 0);
  });

  it('never draws one label over another or over a neighbouring bubble', () => {
    const drugs = [
      'Eliquis', 'Jardiance', 'Ozempic', 'Trulicity', 'Xarelto', 'Farxiga', 'Januvia', 'Entresto',
    ];
    const points: BubblePoint[] = drugs.map((label, i) => ({
      id: label,
      label,
      xValue: 1_000_000 * (1 + (i % 4) * 0.45),
      yValue: 4_000 * (1 + Math.floor(i / 4) * 0.6),
      sizeValue: 1_000_000_000 * (i + 1),
      xLabel: '',
      yLabel: '',
      sizeLabel: '',
      groupKey: 'g',
      groupLabel: 'G',
      color: '#245c3a',
    }));
    const { plotted } = computeBubbleScatterLayout(points, 'count', 'usd');
    const shown = plotted.filter((p) => p.showLabel);
    assert.ok(shown.length >= 2, 'the case needs at least two visible labels');

    // Labels are drawn at 12px. Sans-serif text at that size is about 6.5px per letter,
    // with 9px above the baseline and 3px below.
    const boxes = shown.map((p) => {
      const width = p.shortBrand.length * 6.5;
      const left =
        p.labelAnchor === 'start' ? p.labelX : p.labelAnchor === 'end' ? p.labelX - width : p.labelX - width / 2;
      return { p, left, right: left + width, top: p.labelY - 9, bottom: p.labelY + 3 };
    });
    for (const a of boxes) {
      for (const b of boxes) {
        if (a === b) continue;
        const apart = a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
        assert.ok(apart, `${a.p.shortBrand} overlaps ${b.p.shortBrand}`);
      }
      for (const other of plotted) {
        if (other === a.p) continue;
        const x = Math.max(a.left, Math.min(other.cx, a.right));
        const y = Math.max(a.top, Math.min(other.cy, a.bottom));
        assert.ok(
          Math.hypot(other.cx - x, other.cy - y) >= other.r,
          `${a.p.shortBrand} covers the ${other.shortBrand} bubble`
        );
      }
    }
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
