import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { installTestDom, uninstallTestDom } from '../test/domSetup';
import { useChartSelection } from './useChartSelection';

function SampleChart({ names }: { names: string[] }) {
  const { activeIdx, itemProps, rowProps } = useChartSelection(names.length);
  return (
    <div>
      {names.map((name, idx) => (
        <div key={name} data-testid={`row-${name}`} {...rowProps(idx)}>
          <button type="button" {...itemProps(idx)}>
            {name}
          </button>
        </div>
      ))}
      <output data-testid="detail">{activeIdx === null ? 'none' : names[activeIdx]}</output>
    </div>
  );
}

describe('useChartSelection', () => {
  beforeEach(() => {
    installTestDom();
  });

  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('toggles an item from its button or from the row around it', async () => {
    const { render, fireEvent, screen } = await import('@testing-library/react');
    render(<SampleChart names={['House', 'Senate']} />);
    const detail = () => screen.getByTestId('detail').textContent;

    const house = screen.getByRole('button', { name: 'House' });
    fireEvent.click(house);
    assert.equal(detail(), 'House');
    fireEvent.click(house);
    assert.equal(detail(), 'none');
    fireEvent.click(screen.getByTestId('row-Senate'));
    assert.equal(detail(), 'Senate');
  });

  it('moves with the arrow, Home and End keys and clears with Escape', async () => {
    const { render, fireEvent, screen } = await import('@testing-library/react');
    render(<SampleChart names={['House', 'Senate', 'Joint']} />);
    const detail = () => screen.getByTestId('detail').textContent;
    const press = (name: string, key: string) =>
      fireEvent.keyDown(screen.getByRole('button', { name }), { key });

    press('House', 'ArrowRight');
    assert.equal(detail(), 'Senate');
    assert.equal(document.activeElement?.textContent, 'Senate');
    press('Senate', 'End');
    assert.equal(detail(), 'Joint');
    press('Joint', 'ArrowDown');
    assert.equal(detail(), 'House');
    press('House', 'Escape');
    assert.equal(detail(), 'none');
  });

  it('drops the selection when the selected item is no longer in the chart', async () => {
    const { render, fireEvent, screen } = await import('@testing-library/react');
    const { rerender } = render(<SampleChart names={['House', 'Senate']} />);
    fireEvent.click(screen.getByRole('button', { name: 'Senate' }));
    rerender(<SampleChart names={['House']} />);
    assert.equal(screen.getByTestId('detail').textContent, 'none');
  });
});
