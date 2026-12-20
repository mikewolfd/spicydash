import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { TopicBriefingPayload, TopicLens } from '../types/entities';
import {
  installTestDom,
  mockJsonResponse,
  uninstallTestDom,
} from '../test/domSetup';

const originalFetch = globalThis.fetch;

const HEALTHCARE_TOPIC: TopicLens = {
  id: 'topic-healthcare',
  name: 'Healthcare & Public Health',
  subtitle: 'FDA, HHS, CMS, and drug pricing oversight',
  keywords: ['healthcare', 'fda', 'hhs'],
  insightIds: ['insight-healthcare-oversight'],
};

const SAMPLE_BRIEFING: TopicBriefingPayload = {
  id: 'topic-healthcare',
  name: 'Healthcare & Public Health',
  subtitle: 'FDA, HHS, CMS, and drug pricing oversight',
  releaseId: 'rel-2026-12-19',
  updatedDate: 'Dec 19, 2026',
  plainSummary: 'Tracks federal healthcare rulemaking, bills, and GAO oversight.',
  stats: [
    {
      label: 'Agencies tracked',
      value: '6',
      plainNote: 'Core health regulators',
      stafferNote: 'Federal health agencies',
    },
  ],
  agencies: [
    {
      key: 'FDA',
      name: 'Food and Drug Administration',
      shortName: 'FDA',
      ruleCount: 396,
      gaoCount: 50,
    },
  ],
  dashboardLinks: [
    {
      insightId: 'insight-healthcare-oversight',
      title: 'Healthcare & Drug Safety Oversight',
      kicker: 'Healthcare',
      summary: 'FDA recalls and HHS regulatory filings.',
      filterHint: 'Filtered to FDA & HHS',
    },
  ],
  pendingRules: {
    id: 'topic-rules',
    title: 'Pending Rules',
    subtitle: 'Active regulatory reviews',
    columns: [{ key: 'title', label: 'Rule' }],
    rows: [],
  },
  recentBills: {
    id: 'topic-bills',
    title: 'Recent Bills',
    subtitle: 'Current Congress bills',
    columns: [{ key: 'title', label: 'Bill' }],
    rows: [],
  },
  lobbyingIssues: {
    id: 'topic-lobbying',
    title: 'Lobbying Issues',
    subtitle: 'Recent LDA disclosures',
    columns: [{ key: 'issue', label: 'Issue' }],
    rows: [],
  },
  policyConcepts: [],
  ddkTables: [],
};

describe('TopicLensView states', () => {
  beforeEach(() => {
    installTestDom();
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('renders loading skeleton, error/retry recovery, and honest Catalog updated label', async () => {
    const { render, fireEvent, screen, waitFor } = await import(
      '@testing-library/react'
    );
    const { TopicLensView } = await import('./TopicLensView');

    let calls = 0;
    let resolveFirst!: (res: Response) => void;
    globalThis.fetch = (() => {
      calls += 1;
      if (calls === 1) {
        return new Promise<Response>((resolve) => {
          resolveFirst = resolve;
        });
      }
      return Promise.resolve(mockJsonResponse(SAMPLE_BRIEFING));
    }) as typeof fetch;

    render(
      <TopicLensView
        topic={HEALTHCARE_TOPIC}
        searchQuery=""
        onSearchQueryChange={() => undefined}
        onSubmitSearch={() => undefined}
        onOpenInsight={() => undefined}
        onOpenTopic={() => undefined}
        onOpenArchetype={() => undefined}
        onBack={() => undefined}
        backLabel="Back to home"
        onOpenCatalogDrawer={() => undefined}
        liveDdkIndex={null}
        insights={[]}
      />
    );

    assert.ok(screen.getByText('Loading this topic briefing…'));

    resolveFirst(mockJsonResponse({ error: 'Topic service unavailable' }, 503));

    assert.ok(
      await screen.findByText('Topic briefing is temporarily unavailable')
    );

    fireEvent.click(
      screen.getByRole('button', { name: /Retry topic briefing/i })
    );

    await waitFor(() => {
      assert.ok(screen.getAllByText('Catalog updated Dec 19, 2026').length >= 1);
      assert.ok(screen.getByText('Food and Drug Administration'));
    });
    assert.ok(screen.queryByText(/Data through/i) === null);
    assert.equal(calls, 2);
  });
});
