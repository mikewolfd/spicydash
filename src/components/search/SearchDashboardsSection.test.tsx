import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { installTestDom, uninstallTestDom } from '../../test/domSetup';
import { SearchDashboardsSection } from './SearchDashboardsSection';

describe('SearchDashboardsSection', () => {
  beforeEach(() => {
    installTestDom();
  });

  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('calls a policy area a policy topic, not a dashboard collection', async () => {
    const { render, screen } = await import('@testing-library/react');
    const { container } = render(
      <SearchDashboardsSection
        matchingTopics={[
          {
            id: 'health',
            name: 'Health',
            subtitle: 'Medical research, insurance and public health.',
            keywords: [],
            insightIds: [],
          },
        ]}
        matchingInsights={[]}
        onOpenTopic={() => undefined}
        onOpenInsight={() => undefined}
      />
    );
    assert.ok(screen.getByRole('heading', { name: 'Policy topics' }));
    assert.ok(screen.getByText('1 policy topic'));
    assert.ok(screen.getByText('Policy topic'));
    assert.doesNotMatch(container.textContent ?? '', /collection/i);
  });
});
