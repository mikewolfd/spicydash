import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { TopicBriefingPayload, TopicLens } from '../types/entities';
import {
  installTestDom,
  mockJsonResponse,
  uninstallTestDom,
} from '../test/domSetup';

const originalFetch = globalThis.fetch;

const HEALTH_TOPIC: TopicLens = {
  id: 'health',
  name: 'Health',
  subtitle: 'Bills, agencies, committees, sponsors, and lobbying touching Health.',
  keywords: ['health', 'fda', 'hhs'],
  insightIds: [],
};

const SAMPLE_BRIEFING: TopicBriefingPayload = {
  id: 'health',
  slug: 'health',
  name: 'Health',
  subtitle: 'Bills, agencies, committees, sponsors, and lobbying touching Health.',
  releaseId: 'rel-2026-12-19',
  updatedDate: 'Dec 19, 2026',
  plainSummary: 'Health covers federal bills, agencies, committees, and lobbying.',
  totalBills: 1200,
  currentCongress: 119,
  currentCongressBills: 180,
  priorCongress: 118,
  priorCongressBills: 210,
  congressSpan: '118th–119th Congress',
  congressTrend: [
    { congress: 118, label: '118th', billCount: 210 },
    { congress: 119, label: '119th', billCount: 180 },
  ],
  busiestCommittees: [
    { key: 'hsif00', name: 'House Energy and Commerce', count: 95, archetype: 'congressional-committee' },
  ],
  topSponsors: [
    { key: 'P000197', name: 'Rep. Example Sponsor', count: 14, archetype: 'member-of-congress' },
  ],
  lobbyingSummary: undefined,
  missingNotes: {
    committees: 'No committee rows.',
    sponsors: 'No sponsor rows.',
    agencies: 'No agency rows.',
    rules: 'No regulatory review rows.',
    lobbying: 'No lobbying issue code maps directly to Health in this release.',
    dashboards: 'No related dashboards.',
  },
  nextQuestions: [
    { question: 'Browse all 32 official CRS policy areas', href: '#/topics' },
    { question: 'Browse all 26 research dashboards', href: '#/dashboards' },
  ],
  relatedSubjectTerms: [],
  stats: [
    {
      label: 'Total bills',
      value: '1,200',
      unit: '118th–119th Congress',
      plainNote: 'Official CRS policy area count',
      stafferNote: 'Counted from congress_bills',
    },
  ],
  agencies: [
    {
      key: 'urn:ref:federal-register-agency:145',
      name: 'Food and Drug Administration',
      shortName: 'FDA',
      ruleCount: 396,
      gaoCount: 50,
    },
  ],
  dashboardLinks: [
    {
      slug: 'medicare-medicaid-drugs',
      insightId: 'insight-medicare-medicaid',
      title: 'Medicare and Medicaid drug spending',
      kicker: 'Health',
      summary: 'Drug spending trends across federal programs.',
      filterHint: '',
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

  it('renders loading skeleton, error/retry recovery, dynamic CRS briefing, and empty lobbying note', async () => {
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
        topicId="health"
        topic={HEALTH_TOPIC}
        queryInput=""
        onQueryChange={() => undefined}
        onSubmitSearch={() => undefined}
        onBack={() => undefined}
        onGoHome={() => undefined}
        backLabel="Back to home"
        onOpenInsight={() => undefined}
        onOpenTopic={() => undefined}
        onOpenArchetype={() => undefined}
        insights={[]}
        topics={[HEALTH_TOPIC]}
      />
    );

    assert.ok(screen.getByText('Loading Health policy area…'));

    resolveFirst(mockJsonResponse({ error: 'Topic service unavailable' }, 503));

    assert.ok(
      await screen.findByText('Could not load this policy area')
    );

    fireEvent.click(
      screen.getByRole('button', { name: /Try again/i })
    );

    await waitFor(() => {
      assert.ok(screen.getAllByText(/Updated Dec 19, 2026/).length >= 1);
      assert.ok(screen.queryByText(/rel-2026-12-19/) === null);
      assert.ok(screen.getByText(/Food and Drug Administration/));
      assert.ok(screen.getByText(/House Energy and Commerce/));
      assert.ok(screen.getByText(/No lobbying issue code maps directly to Health/));
    });
    assert.equal(calls, 2);
  });
});
