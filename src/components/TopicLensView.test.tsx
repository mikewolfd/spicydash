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
    lobbying: 'No lobbying issue code maps directly to Health in our data.',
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
    },
  ],
  dashboardLinks: [
    {
      slug: 'medicare-medicaid-drugs',
      insightId: 'insight-medicare-medicaid',
      title: 'Medicare and Medicaid drug spending',
      summary: 'Drug spending trends across federal programs.',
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

  async function renderBriefing(briefing: TopicBriefingPayload, onTitleResolved?: (title: string) => void) {
    const { render, screen } = await import('@testing-library/react');
    const { TopicLensView } = await import('./TopicLensView');
    globalThis.fetch = (async () => mockJsonResponse(briefing)) as typeof fetch;
    render(
      <TopicLensView
        topicId={briefing.slug}
        topic={null}
        queryInput=""
        onQueryChange={() => undefined}
        onSubmitSearch={() => undefined}
        onBack={() => undefined}
        onGoHome={() => undefined}
        backLabel="Back to home"
        onTitleResolved={onTitleResolved}
        onOpenInsight={() => undefined}
        onOpenTopic={() => undefined}
        onOpenArchetype={() => undefined}
        insights={[]}
        topics={[HEALTH_TOPIC]}
      />
    );
    return screen;
  }

  it('links to dashboards that hold records, not to a search for the topic name', async () => {
    const lobbying = (issueCodes: string[]) => ({
      firmIncomeUsd: 1_200_000,
      inHouseExpensesUsd: 62_470_000,
      issueCount: issueCodes.length,
      issueCodes,
    });
    const defense: TopicBriefingPayload = {
      ...SAMPLE_BRIEFING,
      slug: 'armed-forces-and-national-security',
      name: 'Armed Forces and National Security',
      lobbyingSummary: lobbying(['DEF', 'HOM']),
      stats: [
        {
          label: 'Sampled lobbying',
          value: '$62.47M',
          unit: '2 issue codes',
          plainNote: 'Added up from the most recent reports only.',
          stafferNote: '',
        },
      ],
    };
    const screen = await renderBriefing(defense);
    const lobbyLink = await screen.findByRole('link', { name: 'Open lobbying dashboard' });
    assert.equal(lobbyLink.getAttribute('href'), '#/dashboard/lobbying-and-outside-spending?tab=issues');
    const drugLink = screen.getByText('Medicare and Medicaid drug spending').closest('a');
    assert.equal(drugLink?.getAttribute('href'), '#/dashboard/medicare-medicaid-drugs');
    // The figure says what it was added up from
    assert.ok(screen.getByText('Added up from the most recent reports only.'));

    const { cleanup } = await import('@testing-library/react');
    cleanup();
    const again = await renderBriefing({ ...defense, lobbyingSummary: lobbying(['DEF']) });
    const oneCode = await again.findByRole('link', { name: 'Open lobbying dashboard' });
    assert.equal(
      oneCode.getAttribute('href'),
      '#/dashboard/lobbying-and-outside-spending?q=DEF&tab=issues'
    );
  });

  it('uses plain source names and correct singulars, and reports the real topic name', async () => {
    const titles: string[] = [];
    const screen = await renderBriefing(
      {
        ...SAMPLE_BRIEFING,
        busiestCommittees: [{ ...SAMPLE_BRIEFING.busiestCommittees[0], count: 1 }],
      },
      (title) => titles.push(title)
    );
    // Before the name is known the page does not invent one from the address
    assert.ok(screen.getByRole('heading', { level: 1, name: 'Policy topic' }));
    assert.ok(await screen.findByText('1 bill'));
    assert.ok(screen.getByText(/Source: Congressional bills/));
    assert.ok(screen.getByText('Federal agencies involved'));
    assert.doesNotMatch(document.body.textContent ?? '', /congress_bills/);
    // The name is reported in an effect, a moment after the text appears
    const { waitFor } = await import('@testing-library/react');
    await waitFor(() => assert.deepEqual(titles, ['Health']));
  });

  it('suggests topics when the topic does not exist', async () => {
    const { render, screen } = await import('@testing-library/react');
    const { TopicLensView } = await import('./TopicLensView');
    globalThis.fetch = (async () => mockJsonResponse({ notFound: true }, 404)) as typeof fetch;
    render(
      <TopicLensView
        topicId="health-care"
        topic={null}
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
    const similar = await screen.findByRole('region', { name: 'Pages with a similar name' });
    assert.equal(similar.querySelector('a')?.getAttribute('href'), '#/topic/health');
  });
});
