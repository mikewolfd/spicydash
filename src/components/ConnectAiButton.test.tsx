import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { installTestDom, uninstallTestDom } from '../test/domSetup';
import { ConnectAiButton } from './ConnectAiButton';

describe('ConnectAiButton', () => {
  beforeEach(() => {
    installTestDom();
  });

  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('shows the working address and no link to the old site', async () => {
    const { render, screen, fireEvent } = await import('@testing-library/react');
    const { container } = render(<ConnectAiButton label="Connect to AI" className="" />);
    fireEvent.click(screen.getByRole('button', { name: 'Connect to AI' }));
    await screen.findByText('Connect your AI assistant');
    assert.match(container.textContent ?? '', /https:\/\/mcp\.spicygov\.ai\/mcp/);
    const hrefs = [...container.querySelectorAll('a')].map((a) => a.getAttribute('href') ?? '');
    assert.ok(hrefs.length > 0 && hrefs.every((href) => !href.includes('spicygov.ai')));
  });
});
