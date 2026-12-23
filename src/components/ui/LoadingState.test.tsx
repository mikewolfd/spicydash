import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import { installTestDom, uninstallTestDom } from '../../test/domSetup';
import { noteDownloadedBytes } from '../../utils/downloadProgress';
import { AsyncState } from './AsyncState';
import { SLOW_LOAD_MESSAGE, STALLED_AFTER_MS } from './LoadingState';

describe('a page that takes long to load', () => {
  beforeEach(() => {
    installTestDom();
    mock.timers.enable({ apis: ['Date', 'setInterval'], now: 1_000_000 });
  });
  afterEach(async () => {
    mock.timers.reset();
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('shows how much has arrived, then offers a retry when nothing more does', async () => {
    const { render, act, fireEvent } = await import('@testing-library/react');
    let retries = 0;
    const screen = render(<AsyncState kind="slow" onRetry={() => { retries += 1; }} />);
    assert.ok(screen.getByText(SLOW_LOAD_MESSAGE));
    noteDownloadedBytes(2_300_000);
    act(() => mock.timers.tick(STALLED_AFTER_MS - 5000));
    assert.ok(screen.getByText('2.3 MB downloaded so far.'));
    act(() => mock.timers.tick(10_000));
    assert.ok(screen.getByText('Loading has stopped'));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    assert.equal(retries, 1);
  });
});
