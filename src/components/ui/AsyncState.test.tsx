import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AsyncState } from './AsyncState';
import { SLOW_LOAD_MESSAGE } from './LoadingState';
import { installTestDom, uninstallTestDom } from '../../test/domSetup';

describe('AsyncState (CL-UX-1 UX-22 to UX-25)', () => {
  beforeEach(() => {
    installTestDom();
  });

  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('renders loading and slow states with the shared 4s slow message', async () => {
    const { render, screen } = await import('@testing-library/react');
    const { container, rerender } = render(
      <AsyncState kind="loading" subject="search results" variant="cards" rows={2} />
    );
    assert.ok(container.textContent?.includes('Loading search results'));
    assert.ok(!container.textContent?.includes(SLOW_LOAD_MESSAGE));

    rerender(<AsyncState kind="slow" subject="search results" variant="cards" rows={2} />);
    const statuses = screen.getAllByRole('status');
    assert.ok(statuses.some((el) => el.textContent?.includes('Still loading')));
  });

  it('renders confirmed empty, partial, stale, and not-covered states accurately', async () => {
    const { render, screen } = await import('@testing-library/react');
    const empty = render(
      <AsyncState kind="empty" subject="enforcement actions" checkedRows={12400} />
    );
    assert.ok(empty.container.textContent?.includes('No enforcement actions exist'));
    assert.ok(empty.container.textContent?.includes('12,400'));

    const partial = render(
      <AsyncState
        kind="partial"
        subject="filings"
        loadedRows={500}
        totalRows={12000}
        sampleOrder="most recent first"
      />
    );
    assert.ok(partial.container.textContent?.includes('500 of 12,000 rows'));
    assert.ok(partial.container.textContent?.includes('does not confirm zero'));

    let refreshed = 0;
    const stale = render(
      <AsyncState
        kind="stale"
        subject="dashboard"
        asOfDate="Dec 10, 2026"
        onRetry={() => {
          refreshed += 1;
        }}
      />
    );
    assert.ok(stale.container.textContent?.includes('Dec 10, 2026'));
    screen.getByRole('button', { name: /Try refreshing/i }).click();
    assert.equal(refreshed, 1);

    const notCovered = render(
      <AsyncState
        kind="not-covered"
        subject="bills before 2019"
        availableRange="2019–2026"
        externalUrl="https://www.congress.gov"
        externalLabel="Search Congress.gov"
      />
    );
    assert.ok(notCovered.container.textContent?.includes('2019–2026'));
    const ext = notCovered.container.querySelector('a[href="https://www.congress.gov/"]');
    assert.ok(ext !== null);
    assert.equal(ext.getAttribute('rel'), 'noopener noreferrer');
    assert.match(ext.textContent ?? '', /\(opens in new tab\)/);
  });

  it('sanitizes raw technical errors on failed state and hides Retry on non-retryable or not-found', async () => {
    const { render, screen } = await import('@testing-library/react');
    let retried = 0;
    const failedLeak = render(
      <AsyncState
        kind="failed"
        subject="search results"
        detail="Failed to fetch: Unexpected token < in JSON at position 0 (HTTP 500)"
        onRetry={() => {
          retried += 1;
        }}
      />
    );
    const alertText = failedLeak.container.textContent ?? '';
    assert.ok(!/failed to fetch|unexpected token|http 500/i.test(alertText));
    assert.ok(alertText.includes('Couldn’t load search results'));
    screen.getByRole('button', { name: /Try again/i }).click();
    assert.equal(retried, 1);

    const nonRetryable = render(
      <AsyncState
        kind="failed"
        subject="this record"
        detail="No record exists with that ID."
        retryable={false}
        onRetry={() => {
          retried += 1;
        }}
      />
    );
    assert.ok(nonRetryable.container.querySelector('button') === null);

    const notFound = render(
      <AsyncState
        kind="not-found"
        title="Record not found"
        detail="Check the identifier and search again."
        onRetry={() => {
          retried += 1;
        }}
      />
    );
    assert.ok(notFound.container.querySelector('h1')?.textContent === 'Record not found');
    assert.ok(!/retry/i.test(notFound.container.textContent ?? ''));
  });
});
