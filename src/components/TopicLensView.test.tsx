import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { TopicBriefingPayload, TopicLens } from '../types/entities';
import {
  installTestDom,
  mockJsonResponse,
  uninstallTestDom,
} from '../test/domSetup';

import { forgetSiteFiles } from '../utils/siteData';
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
    rules: 'No rules in the Federal Register are tagged Health.',
    reports: 'No GAO reports on SpicyGov are listed under Health.',
    lobbying: 'No lobbying issue code maps directly to Health in our data.',
  },
  nextQuestions: [
    { question: 'Browse all 32 official CRS policy areas', href: '#/topics' },
    { question: 'Browse all 26 research dashboards', href: '#/dashboards' },
  ],
  kind: 'area',
  parentTopics: [],
  relatedTopics: [{ slug: 'medicare', name: 'Medicare', billCount: 90 }],
  newLaws: [],
  newLawCount: 0,
  movingBills: [],
  limits: {},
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
  tables: [],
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

    assert.ok(screen.getByText('Loading the Health topic…'));

    resolveFirst(mockJsonResponse({ error: 'Topic service unavailable' }, 503));

    assert.ok(
      await screen.findByText('Could not load this topic')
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
      period: '2025',
      issueCount: issueCodes.length,
      issueCodes,
      issueNames: issueCodes,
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
    forgetSiteFiles();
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
    assert.ok(screen.getByText(/^Source: Congressional bills$/));
    assert.ok(screen.getByText('Agencies writing the rules'));
    assert.doesNotMatch(document.body.textContent ?? '', /congress_bills/);
    // The name is reported in an effect, a moment after the text appears
    const { waitFor } = await import('@testing-library/react');
    await waitFor(() => assert.deepEqual(titles, ['Health']));
  });

  it('lists rules, laws, reports and open advice, each with a way to read it', async () => {
    const screen = await renderBriefing({
      ...SAMPLE_BRIEFING,
      slug: 'medicare',
      name: 'Medicare',
      kind: 'subject',
      parentTopics: [{ slug: 'health', name: 'Health' }],
      rules: {
        openForComment: [
          { id: '2026-00001', hasPage: true, title: 'Hospital payment rates', kind: 'proposed', date: '2026-12-01', commentsClose: '2027-01-30', agency: 'Centers for Medicare & Medicaid Services', url: 'https://www.federalregister.gov/d/r1' },
        ],
        openCount: 1, asOf: "2026-12-22",
        latest: [
          { id: 'r2', title: 'Older rule', kind: 'final', date: '2019-12-01', agency: 'Centers for Medicare & Medicaid Services', url: 'https://www.federalregister.gov/d/r2' },
        ],
        proposedPastYear: 1,
        finalPastYear: 0,
        total: 1,
        byYear: [{ year: 2026, count: 1 }],
      },
      newLaws: [{ id: '119-hr-9', code: 'H.R. 9', title: 'Medicare Card Act', status: 'Became law', date: '2026-03-02' }],
      newLawCount: 1,
      reports: {
        latest: [{ id: 'gao-1', title: 'Medicare billing', date: '2026-05-01', url: 'https://www.gao.gov/products/gao-1' }],
        total: 93,
        pastYear: 4,
        openAdvice: [{ id: 'a1', text: 'CMS should check claims.', agency: 'CMS', reportTitle: 'Medicare billing', url: 'https://www.gao.gov/products/gao-1', date: '2026-05-01', priority: true }],
        openAdviceCount: 1,
      },
      limits: { rules: 'Some rules on Medicare are missing here.' },
    });
    const rule = await screen.findByRole('link', { name: /Hospital payment rates/ });
    assert.equal(rule.getAttribute('href'), '#/entity/federal-rule/2026-00001');
    const older = screen.getByRole('link', { name: /Older rule/ });
    assert.equal(older.getAttribute('href'), 'https://www.federalregister.gov/d/r2');
    assert.ok(screen.getByText('Comments close Jan 30, 2027'));
    assert.ok(screen.getByRole('button', { name: /^Who commented on a rule about “Medicare”/ }));
    assert.equal(screen.getByRole('link', { name: 'H.R. 9: Medicare Card Act' }).getAttribute('href'), '#/entity/bill-diff/119-hr-9');
    assert.ok(screen.getByText('GAO priority'));
    assert.ok(screen.getByText('Some rules on Medicare are missing here.'));
    const parentLink = screen.getByRole('link', { name: 'Health' });
    assert.equal(parentLink.getAttribute('href'), '#/topic/health');
    assert.ok(parentLink.classList.contains('underline'), 'inline parent topic link must be underlined by default');
    assert.ok(!parentLink.classList.contains('hover:underline'), 'inline parent topic link must not rely on hover:underline alone');
    assert.doesNotMatch(document.body.textContent ?? '', /How agencies use this term/);
  });

  it('sends a reader of an election topic to the site about how elections were run', async () => {
    const screen = await renderBriefing({ ...SAMPLE_BRIEFING, name: 'Elections, voting, political campaign regulation' });
    const link = await screen.findByRole('link', { name: /on Data and Democracy/ });
    assert.equal(link.getAttribute('href'), 'https://vote.civictechdc.org/');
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
