import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { installTestDom, uninstallTestDom } from '../../test/domSetup';
import { ChartFrame } from './ChartFrame';

describe('ChartFrame', () => {
  beforeEach(() => {
    installTestDom();
  });

  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('shows the scroll hint when new data makes the chart wider than its frame', async () => {
    const { render, screen } = await import('@testing-library/react');
    const renderChart = (years: number) => (
      <ChartFrame ariaLabel="Spending by year">
        <svg data-years={years} />
      </ChartFrame>
    );
    const { rerender } = render(renderChart(4));
    const box = screen.getByRole('region', { name: 'Spending by year' });
    const hint = screen.getByText('Scroll chart').parentElement;
    assert.ok(hint);
    assert.match(hint.className, /\binvisible\b/);

    // 40 years of data at 30px each no longer fit a 340px phone frame.
    Object.defineProperty(box, 'clientWidth', { value: 340, configurable: true });
    Object.defineProperty(box, 'scrollWidth', { value: 1200, configurable: true });
    rerender(renderChart(40));
    assert.doesNotMatch(hint.className, /\binvisible\b/);
  });
});
