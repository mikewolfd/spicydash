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

  it('says that it copied when the click comes as soon as the button is on the page', async () => {
    const { CopyButton } = await import('./CopyButton');
    const { createRoot } = await import('react-dom/client');
    const testGlobal = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    const wasAct = testGlobal.IS_REACT_ACT_ENVIRONMENT;
    // Effects then run after the page changes, as they do in a browser.
    testGlobal.IS_REACT_ACT_ENVIRONMENT = false;
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => undefined } });
    const host = document.body.appendChild(document.createElement('div'));
    const root = createRoot(host);
    try {
      const shown = new Promise<HTMLButtonElement>((resolve) => {
        new MutationObserver((_, observer) => {
          const button = host.querySelector('button');
          if (!button) return;
          observer.disconnect();
          button.click();
          resolve(button);
        }).observe(host, { childList: true, subtree: true });
      });
      root.render(<CopyButton text="words" />);
      const button = await shown;
      await new Promise((resolve) => setTimeout(resolve, 50));
      assert.equal(button.textContent, 'Copied');

      root.render(<CopyButton text="other words" />);
      await new Promise((resolve) => setTimeout(resolve, 50));
      assert.equal(button.textContent, 'Copy');
    } finally {
      root.unmount();
      host.remove();
      testGlobal.IS_REACT_ACT_ENVIRONMENT = wasAct;
    }
  });
});
