import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { installTestDom, uninstallTestDom } from '../../test/domSetup';
import { HomeTopicsSection } from './HomeTopicsSection';

describe('HomeTopicsSection', () => {
  beforeEach(() => {
    installTestDom();
  });

  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('says when the policy areas failed to load, and retries them', async () => {
    const { render, fireEvent, screen } = await import('@testing-library/react');
    let retries = 0;
    render(
      <HomeTopicsSection
        topicsIndex={null}
        loading={false}
        error="We could not load policy-area topics."
        onRetry={() => {
          retries += 1;
        }}
      />
    );
    assert.ok(screen.getByText('Policy areas are temporarily unavailable'));
    fireEvent.click(screen.getByText('Retry policy areas'));
    assert.equal(retries, 1);
  });
});
