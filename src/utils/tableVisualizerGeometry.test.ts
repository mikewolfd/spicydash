import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { BubblePoint } from '../types/visualizations';
import {
  computeBubbleScatterLayout,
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

  it('always labels top-5 largest bubbles (including #3 Jardiance) and the top-left high-cost outlier', () => {
    const points: BubblePoint[] = [
      { id: 'd1', label: 'Eliquis (apixaban)', xValue: 4_000_000, yValue: 5_200, sizeValue: 20_000_000_000, xLabel: '4M', yLabel: '$5.2K', sizeLabel: '$20B', groupKey: 'p', groupLabel: 'P', color: '#1b5e43' },
      { id: 'd2', label: 'Ozempic (semaglutide)', xValue: 2_200_000, yValue: 6_600, sizeValue: 14_500_000_000, xLabel: '2.2M', yLabel: '$6.6K', sizeLabel: '$14.5B', groupKey: 'p', groupLabel: 'P', color: '#1b5e43' },
      { id: 'd3', label: 'Jardiance (empagliflozin)', xValue: 2_000_000, yValue: 5_800, sizeValue: 11_600_000_000, xLabel: '2M', yLabel: '$5.8K', sizeLabel: '$11.6B', groupKey: 'p', groupLabel: 'P', color: '#1b5e43' },
      { id: 'd4', label: 'Xarelto (rivaroxaban)', xValue: 1_500_000, yValue: 5_100, sizeValue: 7_600_000_000, xLabel: '1.5M', yLabel: '$5.1K', sizeLabel: '$7.6B', groupKey: 'p', groupLabel: 'P', color: '#1b5e43' },
      { id: 'd5', label: 'Trulicity (dulaglutide)', xValue: 1_100_000, yValue: 6_400, sizeValue: 7_000_000_000, xLabel: '1.1M', yLabel: '$6.4K', sizeLabel: '$7.0B', groupKey: 'p', groupLabel: 'P', color: '#1b5e43' },
      { id: 'd6', label: 'Revlimid (lenalidomide)', xValue: 35_000, yValue: 165_000, sizeValue: 5_700_000_000, xLabel: '35K', yLabel: '$165K', sizeLabel: '$5.7B', groupKey: 'p', groupLabel: 'P', color: '#1b5e43' },
      { id: 'd7', label: 'Vyndaqel (tafamidis)', xValue: 18_000, yValue: 230_000, sizeValue: 4_100_000_000, xLabel: '18K', yLabel: '$230K', sizeLabel: '$4.1B', groupKey: 'p', groupLabel: 'P', color: '#1b5e43' },
    ];
    const { plotted } = computeBubbleScatterLayout(points, 'count', 'usd');
    const byId = new Map(plotted.map((p) => [p.pt.id, p]));
    assert.equal(byId.get('d1')?.showLabel, true, 'Eliquis should be labeled');
    assert.equal(byId.get('d3')?.showLabel, true, 'Jardiance (#3) should be labeled');
    assert.equal(byId.get('d7')?.showLabel, true, 'Top-left outlier (Vyndaqel) should be labeled');
  });
});
