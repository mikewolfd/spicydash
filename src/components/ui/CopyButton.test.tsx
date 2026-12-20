import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { installTestDom, uninstallTestDom } from '../../test/domSetup';

describe('CopyButton', () => {
  beforeEach(() => {
    installTestDom();
  });

  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('shows Copied when clipboard write succeeds', async () => {
    const { render, fireEvent, screen, waitFor } = await import(
      '@testing-library/react'
    );
    const { CopyButton } = await import('./CopyButton');

    let writtenText = '';
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (value: string) => {
          writtenText = value;
        },
      },
      configurable: true,
    });

    const results: boolean[] = [];
    render(
      <CopyButton
        text="SELECT 1"
        label="Copy Query"
        onCopyResult={(ok) => results.push(ok)}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Copy Query' }));

    await waitFor(() => {
      assert.equal(screen.getByRole('button').textContent, 'Copied');
    });
    assert.equal(writtenText, 'SELECT 1');
    assert.deepEqual(results, [true]);
  });

  it('shows Copy failed and never Copied when clipboard write rejects', async () => {
    const { render, fireEvent, screen, waitFor } = await import(
      '@testing-library/react'
    );
    const { CopyButton } = await import('./CopyButton');

    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async () => {
          throw new Error('Clipboard permission denied');
        },
      },
      configurable: true,
    });

    const results: boolean[] = [];
    render(
      <CopyButton
        text="SELECT 1"
        label="Copy Query"
        onCopyResult={(ok) => results.push(ok)}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Copy Query' }));

    await waitFor(() => {
      assert.equal(screen.getByRole('button').textContent, 'Copy failed');
    });
    assert.ok(screen.queryByText('Copied') === null);
    assert.deepEqual(results, [false]);
  });

  it('shows Copy failed when navigator.clipboard is unavailable', async () => {
    const { render, fireEvent, screen, waitFor } = await import(
      '@testing-library/react'
    );
    const { CopyButton } = await import('./CopyButton');

    Object.defineProperty(navigator, 'clipboard', {
      value: undefined,
      configurable: true,
    });

    render(<CopyButton text="https://example.gov" label="Copy URL" />);

    fireEvent.click(screen.getByRole('button', { name: 'Copy URL' }));

    await waitFor(() => {
      assert.equal(screen.getByRole('button').textContent, 'Copy failed');
    });
    assert.ok(screen.queryByText('Copied') === null);
  });
});
