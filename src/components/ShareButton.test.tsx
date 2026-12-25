import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { installTestDom, uninstallTestDom } from '../test/domSetup';

const PAGE = { kind: 'dashboard', id: 'federal-budget' } as const;

function setUp({ phone }: { phone: boolean }) {
  const shared: string[] = [];
  const copied: string[] = [];
  Object.defineProperty(navigator, 'share', { value: async ({ url }: { url: string }) => void shared.push(url), configurable: true });
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => void copied.push(text) }, configurable: true });
  Object.defineProperty(window, 'matchMedia', { value: () => ({ matches: phone }), configurable: true, writable: true });
  return { shared, copied };
}

describe('ShareButton', () => {
  beforeEach(() => {
    installTestDom();
  });

  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('opens the share menu on a phone', async () => {
    const { render, fireEvent, screen, waitFor } = await import('@testing-library/react');
    const { ShareButton } = await import('./ShareButton');
    const { shared } = setUp({ phone: true });
    render(<ShareButton page={PAGE} title="Budget" />);
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    await waitFor(() => assert.equal(shared.length, 1));
    assert.match(shared[0], /\/dashboard\/federal-budget\/$/);
  });

  it('copies the same address elsewhere', async () => {
    const { render, fireEvent, screen, waitFor } = await import('@testing-library/react');
    const { ShareButton } = await import('./ShareButton');
    const { copied } = setUp({ phone: false });
    render(<ShareButton page={PAGE} title="Budget" />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy link to share' }));
    await waitFor(() => assert.equal(copied.length, 1));
    assert.match(copied[0], /\/dashboard\/federal-budget\/$/);
  });
});
