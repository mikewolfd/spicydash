import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { installTestDom, uninstallTestDom } from '../../test/domSetup';
import { ReportView } from './ReportView';

const stubSearch = {
  queryInput: '',
  onQueryChange: () => undefined,
  onSubmitSearch: () => undefined,
  onOpenInsight: () => undefined,
  onOpenTopic: () => undefined,
  onOpenArchetype: () => undefined,
  insights: [],
  topics: [],
};

describe('ReportView & Turnstile container', () => {
  beforeEach(() => installTestDom());
  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('splits Data corrections and Feature ideas copy and renders an unclipped Turnstile slot', async () => {
    const { render, screen, waitFor } = await import('@testing-library/react');

    render(<ReportView {...stubSearch} onGoHome={() => undefined} />);
    assert.ok(screen.getByText('Data corrections'));
    assert.ok(screen.getByText('Feature ideas'));
    const mail = screen.getByRole('link', { name: 'corrections@govdataatlas.com' });
    assert.equal(mail.getAttribute('href'), 'mailto:corrections@govdataatlas.com');

    await waitFor(() => {
      const slot = screen.getByTestId('turnstile-container');
      assert.match(slot.className, /\bmin-h-20\b/);
      assert.match(slot.className, /\boverflow-visible\b/);
    });
  });

  it('tailors heading and lead copy for ?about=idea', async () => {
    const { render, screen } = await import('@testing-library/react');
    render(<ReportView {...stubSearch} idea onGoHome={() => undefined} />);
    assert.ok(screen.getByRole('heading', { level: 1, name: 'Share a feature idea' }));
    assert.ok(screen.queryByRole('link', { name: 'Switch to idea form' }) === null);
  });

  it('surfaces email and pre-filled GitHub issue fallbacks if Turnstile stalls past timeout (ss-mr04)', async () => {
    const { render, screen, waitFor } = await import('@testing-library/react');
    const { ReportForm } = await import('./ReportForm');
    render(
      <ReportForm
        page="https://govdataatlas.com/#/dashboard/awards-and-leases"
        idea={false}
        botCheckTimeoutMs={25}
      />
    );
    assert.ok(screen.getByRole('button', { name: 'Getting ready…' }));
    await waitFor(() => {
      assert.ok(screen.getByText(/Spam check could not start in this browser/i));
    });
    assert.ok(screen.queryByRole('button', { name: 'Getting ready…' }) === null);
    const emailLink = screen.getByRole('link', { name: /Email corrections@govdataatlas\.com/i });
    assert.match(emailLink.getAttribute('href') ?? '', /^mailto:corrections@govdataatlas\.com\?/);
    const ghLink = screen.getByRole('link', { name: /Open a pre-filled GitHub issue/i });
    assert.match(ghLink.getAttribute('href') ?? '', /^https:\/\/github\.com\/.*\/issues\/new\?/);
  });
});
