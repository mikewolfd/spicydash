import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { installTestDom, uninstallTestDom } from '../test/domSetup';
import { CopyCitation } from './CopyCitation';
import { VerifyAndCiteDrawer } from './VerifyAndCiteDrawer';

const originalFetch = globalThis.fetch;

describe('VerifyAndCiteDrawer & CopyCitation', () => {
  beforeEach(() => {
    installTestDom();
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async () => undefined },
      configurable: true,
    });
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('shows honest outage fallback and static citation copy when MCP is unreachable', async () => {
    const { fireEvent, render, screen } = await import('@testing-library/react');
    globalThis.fetch = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;

    render(
      <VerifyAndCiteDrawer
        recordId="org:eli-lilly"
        staticCitation={{
          source: { publisher: 'SEC EDGAR', title: 'SEC corporate filings' },
          title: 'Eli Lilly and Company',
          coverage: '2023 to 2026',
        }}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Verify & Cite' }));
    assert.ok(await screen.findByText(/Live verification service temporarily unreachable/i));
    assert.ok(screen.getByText(/Primary filings are still linked on this page/i));
    assert.ok(screen.queryByText(/No verified citation is available/i) === null);
    const preview = screen.getByTestId('static-citation-preview');
    assert.match(preview.textContent ?? '', /SEC EDGAR.*Eli Lilly and Company/);
    assert.ok(screen.getByText('org:eli-lilly'));
    assert.ok(screen.getByRole('button', { name: 'Copy static citation' }));
  });

  it('opens inline APA, Chicago, and BibTeX citation preview with SHA-256 on Copy citation', async () => {
    const { fireEvent, render, screen, waitFor } = await import('@testing-library/react');
    const sha256 = 'cd'.repeat(32);

    render(
      <CopyCitation
        source={{ publisher: 'CMS', title: 'Medicare Part D drug spending' }}
        coverage="2019 to 2023"
        title="Medicare drug spending"
        sha256={sha256}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Copy citation' }));
    await waitFor(() => {
      assert.ok(screen.getByRole('region', { name: 'Citation preview' }));
    });
    const region = screen.getByRole('region', { name: 'Citation preview' });
    assert.match(region.querySelector('pre')?.textContent ?? '', /CMS\. \(n\.d\.\)\. Medicare drug spending/);
    assert.match(region.querySelector('code')?.textContent ?? '', /cdcd/);

    fireEvent.click(screen.getByRole('button', { name: 'Chicago' }));
    assert.ok(screen.getByRole('button', { name: 'Copy Chicago' }));
    assert.match(screen.getByText(/Accessed /).textContent ?? '', /“Medicare drug spending\.”/);

    fireEvent.click(screen.getByRole('button', { name: 'BibTeX' }));
    assert.ok(screen.getByRole('button', { name: 'Copy BibTeX' }));
    assert.match(screen.getByText(/@misc\{govdataatlas_/).textContent ?? '', /author = \{\{CMS\}\}/);
  });
});
