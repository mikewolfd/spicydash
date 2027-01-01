import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { useMemo } from 'react';
import { PUBLISHED_DASHBOARDS } from '../data/dashboardDirectory';
import type { LiveActivityFeedPayload, TopicLens } from '../types/entities';
import { AppMainRouter } from '../components/AppMainRouter';
import type { CivicAppData } from './useCivicAppBootstrap';
import type { TrailEntry } from './routeHistory';
import { resolveBackLabel, resolveDocumentTitle, useCivicRouter } from './useCivicRouter';
import { installTestDom, mockJsonResponse, uninstallTestDom } from '../test/domSetup';

const TEST_TOPICS: TopicLens[] = [
  { id: 'health', name: 'Health', subtitle: 'CRS policy area', keywords: ['health'] },
  { id: 'energy', name: 'Energy', subtitle: 'CRS policy area', keywords: ['energy'] },
];

const FEED_ITEM = {
  date: '2026-12-10',
  branch: 'judicial',
  entityName: 'U.S. Supreme Court',
  entitySubtitle: 'October Term 2025',
  outcome: '6–3 decision',
  tone: 'neutral',
  plainDetail: 'Decided for the petitioner',
  stafferCitation: '',
} as const;

const TEST_FEED: LiveActivityFeedPayload = {
  releaseId: 'r1',
  releaseShortId: 'r1',
  computedAt: '2026-12-19T00:00:00Z',
  source: 'live',
  items: [
    { ...FEED_ITEM, id: 'case-1', stream: 'courts', title: 'Learning Resources v. Trump', ddkTable: 'scdb_cases', targetInsightId: 'supreme-court-cases' },
    { ...FEED_ITEM, id: 'eo-1', stream: 'rulemaking', date: '2026-12-15', title: 'Ensuring Fair Elections', entityName: 'Executive Order 14400', ddkTable: 'executive_order_observations', targetInsightId: 'executive-orders-and-statements', targetArchetype: 'executive-order', targetKey: '14400' },
    { ...FEED_ITEM, id: 'gao-1', stream: 'oversight', date: '2026-06-02', title: 'Defense Contracting: Actions Needed', entityName: 'Department of Defense', ddkTable: 'gao_recommendations', targetInsightId: 'gao-recommendations', targetArchetype: 'federal-agency', targetKey: 'DOD' },
  ],
};

function loadedResource<T>(data: T | null) {
  return { data, loading: false, slow: false, error: null, retryable: true, retry: () => undefined };
}

const IDLE_APP_DATA: CivicAppData = {
  liveDdkIndex: null,
  liveInsights: PUBLISHED_DASHBOARDS,
  insightsById: new Map(PUBLISHED_DASHBOARDS.map((d) => [d.id, d])),
  dashboards: loadedResource(null),
  failedInsightCount: 0,
  activeInsightLoading: false,
  activeInsightSlow: false,
  activeInsightError: null,
  activeInsightRetryable: true,
  retryActiveInsight: () => undefined,
  resetActiveInsightRetry: () => undefined,
  dashboardMissingParts: [],
    dashboardStaleData: null,
  activity: loadedResource(TEST_FEED),
  topics: loadedResource(null),
  topicsById: new Map(),
  topicList: [],
  allPrecomputedTrails: [],
  liveCatalogGraph: null,
  catalogGraphLoading: false,
  federationGraph: null,
  federationLoading: false,
};

function makeBoardEdge(id: string, subjectLabel: string, relationshipType: string) {
  return {
    id,
    subjectId: `person:${id}`,
    subjectLabel,
    subjectKind: 'person',
    relationshipType,
    objectId: 'org:pfizer',
    objectLabel: 'Pfizer Inc.',
    objectKind: 'organization',
    isCurrent: true,
    conflict: false,
  };
}

const BOARD_EDGES = [
  makeBoardEdge('1', 'Susan Smith', 'director_of'),
  makeBoardEdge('2', 'Joseph Echevarria', 'director_of'),
  makeBoardEdge('3', 'Albert Bourla', 'officer_of'),
];

const BOARD_PROFILE = {
  archetype: 'corporate-family',
  archetypeLabel: 'Company',
  engineGroup: 'organizations',
  key: 'org:pfizer',
  title: 'Pfizer Inc.',
  subtitle: 'Drug maker',
  catalogSources: [],
  servingTable: '',
  rollupMode: 'legal',
  supportsParentRollup: false,
  conflictCount: 0,
  plainSummary: 'Drug maker.',
  whyItMatters: '',
  identifiers: [],
  stats: [],
  relationships: BOARD_EDGES,
  tables: [],
  ddkTables: [],
};

const BOARD_CONNECTIONS = {
  key: 'org:pfizer',
  totalRelationships: 3,
  filteredTotal: 3,
  page: 1,
  pageSize: 25,
  totalPages: 1,
  roleCounts: [
    { role: 'director_of', label: 'Director', count: 2 },
    { role: 'officer_of', label: 'Officer', count: 1 },
  ],
  relationships: BOARD_EDGES,
  destinations: {},
};

const originalFetch = globalThis.fetch;

/** What a browser does for a plain <a href="#/..."> link: a new entry with no saved state, then both events. */
function followPlainLink(hash: string): void {
  window.history.pushState(null, '', hash);
  dispatchPopState(null);
  dispatchHashChange();
}

function dispatchPopState(state: unknown): void {
  const PopStateCtor = (window as unknown as { PopStateEvent?: typeof PopStateEvent }).PopStateEvent;
  const event = PopStateCtor
    ? new PopStateCtor('popstate', { state })
    : Object.assign(new Event('popstate'), { state });
  window.dispatchEvent(event);
}

function dispatchHashChange(): void {
  const HashChangeCtor = (window as unknown as { HashChangeEvent?: typeof HashChangeEvent }).HashChangeEvent;
  const event = HashChangeCtor
    ? new HashChangeCtor('hashchange')
    : new Event('hashchange');
  window.dispatchEvent(event);
}

function RouterTestHarness() {
  const insightsById = useMemo(
    () => new Map(PUBLISHED_DASHBOARDS.map((d) => [d.id, d])),
    []
  );
  const topicsById = useMemo(
    () => new Map(TEST_TOPICS.map((t) => [t.id, t])),
    []
  );
  const router = useCivicRouter({
    insightsById,
    topicsById,
    onCloseDrawer: () => undefined,
    onResetInsightRetry: () => undefined,
  });

  return (
    <div ref={router.mainRef} id="main-content" tabIndex={-1}>
      <button type="button" onClick={() => router.handleSubmitSearch('pfizer')}>
        Go Pfizer Search
      </button>
      <button type="button" onClick={() => router.replaceResultsQuery('m')}>
        Type M
      </button>
      <button type="button" onClick={() => router.replaceResultsQuery('merck')}>
        Type Merck
      </button>
      <button type="button" onClick={() => router.updateResultsState({ typeFilter: 'Company' })}>
        Filter Company
      </button>
      <button type="button" onClick={() => router.handleOpenArchetype('corporate-family', 'org:pfizer', 'Pfizer Inc.')}>
        Open Pfizer Org
      </button>
      <button type="button" onClick={() => router.setHomeShowAllInsights(true)}>
        Show All Dashboards
      </button>
      <button
        type="button"
        onClick={() =>
          router.navActions.navigateToDestination({
            kind: 'jump',
            sectionId: 'profile-relationships',
            filterRole: 'director_of',
            label: 'Directors',
          })
        }
      >
        Jump To Directors
      </button>
      <div data-testid="back-label">{router.backLabel}</div>
      <div data-testid="search-words">{router.queryInput}</div>
      <div data-testid="active-type">{router.view.kind === 'results' ? router.view.typeFilter ?? 'all' : ''}</div>
      <AppMainRouter
        router={router}
        data={{ ...IDLE_APP_DATA, topicsById, topicList: TEST_TOPICS }}
        activeInsight={null}
        activeTopic={router.view.kind === 'topic' ? topicsById.get(router.view.topicId) ?? null : null}
        onOpenCatalogDrawer={() => undefined}
        onOpenArchetypeDrawer={() => undefined}
      />
    </div>
  );
}

describe('useCivicRouter navigation behavior (B1-B6)', () => {
  beforeEach(async () => {
    installTestDom();
    // Pages load their code on demand, which can take over a second on a busy machine
    const { configure } = await import('@testing-library/react');
    configure({ asyncUtilTimeout: 5000 });
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/test/records/')) {
        return mockJsonResponse({
          archetype: 'corporate-family',
          archetypeLabel: 'Company',
          key: 'org:pfizer',
          title: 'Pfizer Inc.',
          subtitle: 'Federal contractor',
          plainSummary: 'Pharmaceutical company profile.',
          stats: [],
          relationships: [],
          tables: [],
          identifiers: [],
          ddkTables: [],
          destinations: {},
          conflictCount: 0,
        });
      }
      if (url.includes('data/topics/')) {
        return mockJsonResponse({ error: 'Topic not found', notFound: true }, 404);
      }
      return mockJsonResponse({
        query: 'pfizer',
        matches: [],
        topics: [],
        dashboards: [],
      });
    }) as typeof fetch;
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('B1: syncs search type filter and all home dashboards into hash and restores them on popstate Back', async () => {
    const { render, fireEvent, screen, act, waitFor } = await import('@testing-library/react');
    window.location.hash = '#/';
    render(<RouterTestHarness />);

    fireEvent.click(screen.getByRole('button', { name: 'Show All Dashboards' }));
    assert.match(window.location.hash, /^#\/\?allDashboards=1$/);

    fireEvent.click(screen.getByRole('button', { name: 'Go Pfizer Search' }));
    assert.equal(window.location.hash, '#/search?q=pfizer');

    fireEvent.click(screen.getByRole('button', { name: 'Filter Company' }));
    assert.ok(window.location.hash.includes('type=Company'));
    assert.equal(screen.getByTestId('active-type').textContent, 'Company');

    fireEvent.click(screen.getByRole('button', { name: 'Open Pfizer Org' }));
    assert.ok(window.location.hash.startsWith('#/entity/corporate-family/'));
    assert.equal(screen.getByTestId('back-label').textContent, 'Back to “pfizer”');
    // The words stay with the search: gone from the box here, and there again on the way back
    assert.equal(screen.getByTestId('search-words').textContent, '');

    await act(async () => {
      window.history.back();
      dispatchPopState(window.history.state);
    });

    await waitFor(() => {
      assert.equal(screen.getByTestId('active-type').textContent, 'Company');
    });
    assert.equal(screen.getByTestId('search-words').textContent, 'pfizer');
  });

  it('keeps a finished search on the way back, and not every letter of the next one', async () => {
    const { render, fireEvent, screen } = await import('@testing-library/react');
    window.location.hash = '#/';
    render(<RouterTestHarness />);
    fireEvent.click(screen.getByRole('button', { name: 'Go Pfizer Search' }));
    const entries = window.history.length;
    fireEvent.click(screen.getByRole('button', { name: 'Type M' }));
    fireEvent.click(screen.getByRole('button', { name: 'Type Merck' }));
    assert.equal(window.location.hash, '#/search?q=merck');
    assert.equal(window.history.length, entries + 1);
    assert.equal(screen.getByTestId('back-label').textContent, 'Back to “pfizer”');
  });

  it('B2 & B6: restores saved scroll on Back without stealing scroll and focuses h1 on forward nav', async () => {
    const { render, fireEvent, screen, act, waitFor } = await import('@testing-library/react');
    const scrollCalls: number[] = [];
    let currentY = 0;
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      get: () => currentY,
    });
    Object.defineProperty(document.documentElement, 'scrollHeight', {
      configurable: true,
      get: () => 4000,
    });
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      get: () => 800,
    });
    window.scrollTo = ((arg?: number | ScrollToOptions) => {
      const top = typeof arg === 'number' ? arg : arg?.top ?? 0;
      currentY = top;
      scrollCalls.push(top);
    }) as typeof window.scrollTo;

    window.location.hash = '#/search?q=pfizer';
    render(<RouterTestHarness />);

    currentY = 1500;
    window.dispatchEvent(new Event('scroll'));

    fireEvent.click(screen.getByRole('button', { name: 'Open Pfizer Org' }));
    await waitFor(() => {
      assert.ok(scrollCalls.includes(0));
    });

    // Forward navigation focuses the page heading (B6)
    fireEvent.click(screen.getByRole('button', { name: 'Go Pfizer Search' }));
    await waitFor(() => {
      const h1 = document.querySelector('#main-content h1');
      assert.ok(h1 !== null);
      assert.ok(document.activeElement === h1);
    });

    scrollCalls.length = 0;
    // Simulate returning to search entry at y = 1500 via Back (popstate)
    const searchState = { civicEntryId: 'saved-search', civicTrail: [], civicScrollY: 1500 };
    window.history.replaceState(searchState, '', '#/search?q=pfizer');
    await act(async () => {
      dispatchPopState(searchState);
    });
    await waitFor(() => {
      assert.ok(scrollCalls.some((y) => Math.abs(y - 1500) <= 40));
    });
  });

  it('B3: back link names the real origin and never says Back to search on direct entry', () => {
    const insightsById = new Map(PUBLISHED_DASHBOARDS.map((d) => [d.id, d]));
    const topicsById = new Map(TEST_TOPICS.map((t) => [t.id, t]));
    assert.equal(resolveBackLabel([], insightsById, topicsById), 'Back to home');
    assert.equal(
      resolveBackLabel([{ kind: 'home' }], insightsById, topicsById),
      'Back to home'
    );
    assert.equal(
      resolveBackLabel([{ kind: 'results', query: 'epa' }], insightsById, topicsById),
      'Back to “epa”'
    );
    assert.equal(
      resolveBackLabel([{ kind: 'insight', insightId: 'former-officials-and-data-flags' }], insightsById, topicsById),
      'Back to Former officials in lobbying, and records that disagree'
    );
    assert.equal(
      resolveBackLabel([{ kind: 'topic', topicId: TEST_TOPICS[0].id }], insightsById, topicsById),
      `Back to ${TEST_TOPICS[0].name}`
    );
  });

  it('B3b: names earlier records and topics by title, never by raw ID', () => {
    const insightsById = new Map(PUBLISHED_DASHBOARDS.map((d) => [d.id, d]));
    const noTopics = new Map<string, TopicLens>();
    const label = (entry: TrailEntry) => resolveBackLabel([entry], insightsById, noTopics);
    assert.equal(
      label({ kind: 'archetype', archetype: 'member-of-congress', key: 'B001297', pageTitle: 'Ken Buck' }),
      'Back to Ken Buck'
    );
    assert.equal(
      label({ kind: 'archetype', archetype: 'federal-judge', key: '1388686' }),
      'Back to previous record'
    );
    assert.equal(
      label({ kind: 'archetype', archetype: 'bill-diff', key: '111-hr-3590', pageTitle: 'Record not found' }),
      'Back to previous record'
    );
    assert.equal(label({ kind: 'topic', topicId: 'health' }), 'Back to previous topic');
    assert.equal(label({ kind: 'topic', topicId: 'health', pageTitle: 'Health' }), 'Back to Health');
  });

  it('B4: unknown path, topic, and dashboard render NotFoundView with search, home link, and no Retry', async () => {
    const { render, screen, act, waitFor } = await import('@testing-library/react');
    window.location.hash = '#/unknown/route';
    render(<RouterTestHarness />);

    const h1Page = await screen.findByRole('heading', { level: 1, name: 'Page not found' });
    assert.ok(h1Page);
    assert.equal(document.title, 'Page not found · GovData Atlas');
    assert.ok(await screen.findByRole('button', { name: /Go to home/i }));
    assert.ok(screen.queryByRole('button', { name: /Retry/i }) === null);

    await act(async () => {
      window.location.hash = '#/topic/no-such-topic';
      dispatchHashChange();
    });
    await waitFor(() => {
      assert.ok(screen.getByRole('heading', { level: 1, name: 'Topic not found' }));
      assert.equal(document.title, 'Topic not found · GovData Atlas');
    });
    assert.ok(screen.queryByRole('button', { name: /Retry/i }) === null);

    await act(async () => {
      window.location.hash = '#/dashboard/no-such-dashboard';
      dispatchHashChange();
    });
    await waitFor(() => {
      assert.ok(screen.getByRole('heading', { level: 1, name: 'Dashboard not found' }));
      assert.equal(document.title, 'Dashboard not found · GovData Atlas');
    });
    assert.ok(screen.queryByRole('button', { name: /Retry/i }) === null);
  });

  it('B5: document.title uses one source of truth for all 30 canonical dashboards and all topics', () => {
    const insightsById = new Map(PUBLISHED_DASHBOARDS.map((d) => [d.id, d]));
    const topicsById = new Map(TEST_TOPICS.map((t) => [t.id, t]));
    const title = (insightId: string) =>
      resolveDocumentTitle({ kind: 'insight', insightId }, insightsById, topicsById);
    assert.equal(title('federal-budget'), 'Federal budget, deficit and debt · GovData Atlas');
    assert.equal(title('supreme-court-cases'), 'Supreme Court cases and votes · GovData Atlas');
    assert.equal(
      title('former-officials-and-data-flags'),
      'Former officials in lobbying, and records that disagree · GovData Atlas'
    );
    const allTitles = PUBLISHED_DASHBOARDS.map((d) => title(d.id));
    assert.equal(new Set(allTitles).size, 30, 'every dashboard has its own title');
    assert.ok(!allTitles.includes('Dashboard not found · GovData Atlas'));
    for (const t of TEST_TOPICS) {
      assert.equal(
        resolveDocumentTitle({ kind: 'topic', topicId: t.id }, insightsById, topicsById),
        `${t.name} · GovData Atlas`
      );
    }
    assert.equal(
      resolveDocumentTitle({ kind: 'dashboards' }, insightsById, topicsById),
      'Dashboards · GovData Atlas'
    );
    assert.equal(
      resolveDocumentTitle({ kind: 'topics' }, insightsById, topicsById),
      'Topics · GovData Atlas'
    );
    assert.equal(
      resolveDocumentTitle({ kind: 'activity' }, insightsById, topicsById),
      'Recent activity · GovData Atlas'
    );
    assert.equal(
      resolveDocumentTitle({ kind: 'home' }, insightsById, topicsById),
      'GovData Atlas · Search public federal records'
    );
    assert.equal(
      resolveDocumentTitle({ kind: 'results', query: 'epa' }, insightsById, topicsById),
      'Results for “epa” · GovData Atlas'
    );
    assert.equal(
      resolveDocumentTitle({ kind: 'results', query: '' }, insightsById, topicsById),
      'Search · GovData Atlas'
    );
  });

  it('M1: keeps the exact same h1 element mounted across loading and loaded dossier states and focuses it once', async () => {
    const { render, fireEvent, screen, waitFor } = await import('@testing-library/react');
    let resolveDossier: ((res: Response) => void) | null = null;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/test/records/')) {
        return new Promise<Response>((resolve) => {
          resolveDossier = resolve;
        });
      }
      return mockJsonResponse({ query: '', matches: [], topics: [], dashboards: [] });
    }) as typeof fetch;

    window.location.hash = '#/';
    render(<RouterTestHarness />);

    fireEvent.click(screen.getByRole('button', { name: 'Open Pfizer Org' }));

    let loadingH1: Element | null = null;
    await waitFor(() => {
      loadingH1 = document.querySelector('#main-content h1');
      assert.ok(loadingH1 !== null);
      assert.ok(loadingH1.textContent?.includes('Pfizer Inc.'), 'Loading h1 must show the clicked record name immediately');
      assert.ok(document.activeElement === loadingH1);
    });

    // Track focus calls on the same h1 node to ensure it is NOT re-focused when data arrives
    let focusCount = 0;
    const origFocus = (loadingH1 as unknown as HTMLElement).focus.bind(loadingH1);
    (loadingH1 as unknown as HTMLElement).focus = (opts?: FocusOptions) => {
      focusCount += 1;
      origFocus(opts);
    };

    assert.ok(resolveDossier !== null);
    (resolveDossier as (res: Response) => void)(
      mockJsonResponse({
        archetype: 'corporate-family',
        archetypeLabel: 'Company',
        key: 'org:pfizer',
        title: 'Pfizer Inc.',
        subtitle: 'Federal contractor',
        plainSummary: 'Pharmaceutical company profile.',
        stats: [],
        relationships: [],
        tables: [],
        identifiers: [],
        ddkTables: [],
        destinations: {},
        conflictCount: 0,
      })
    );

    await waitFor(() => {
      const loadedH1 = document.querySelector('#main-content h1');
      assert.ok(loadedH1 !== null);
      assert.ok(loadedH1.textContent?.includes('Pfizer Inc.'));
      assert.ok(loadedH1 === loadingH1, 'Expected the same h1 DOM node to stay mounted');
    });
    assert.equal(focusCount, 0, 'h1 must not be re-focused when data arrives');
  });

  it('M2: trailing hashchange immediately after popstate does not reset scroll to 0', async () => {
    const { render, screen, act, waitFor } = await import('@testing-library/react');
    const scrollCalls: number[] = [];
    let currentY = 0;
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      get: () => currentY,
    });
    Object.defineProperty(document.documentElement, 'scrollHeight', {
      configurable: true,
      get: () => 4000,
    });
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      get: () => 800,
    });
    window.scrollTo = ((arg?: number | ScrollToOptions) => {
      const top = typeof arg === 'number' ? arg : arg?.top ?? 0;
      currentY = top;
      scrollCalls.push(top);
    }) as typeof window.scrollTo;

    window.location.hash = '#/';
    render(<RouterTestHarness />);

    const savedState = { civicEntryId: 'search-entry', civicTrail: [], civicScrollY: 1034 };
    window.history.replaceState(savedState, '', '#/search?q=pfizer');
    await act(async () => {
      dispatchPopState(savedState);
      dispatchHashChange();
    });

    await waitFor(() => {
      assert.ok(screen.getByRole('heading', { level: 1 }));
      assert.ok(scrollCalls.some((y) => Math.abs(y - 1034) <= 4));
    });
    assert.equal(scrollCalls.includes(0), false, 'Trailing hashchange must not reset scroll to 0');
  });

  it('N1: an ordinary link keeps the Back trail and saves it on the new entry', async () => {
    const { render, screen, act, waitFor } = await import('@testing-library/react');
    window.location.hash = '#/topics';
    render(<RouterTestHarness />);

    await act(async () => followPlainLink('#/topic/health'));
    assert.equal(screen.getByTestId('back-label').textContent, 'Back to topics');

    await act(async () => followPlainLink('#/dashboard/federal-rulemaking'));
    assert.equal(screen.getByTestId('back-label').textContent, 'Back to Health');
    const saved = window.history.state as { civicEntryId: string; civicTrail: TrailEntry[] };
    assert.ok(saved.civicEntryId);
    assert.deepEqual(saved.civicTrail.map((entry) => entry.kind), ['topics', 'topic']);

    await act(async () => {
      window.history.back();
      dispatchPopState(window.history.state);
      dispatchHashChange();
    });
    await waitFor(() => assert.equal(window.location.hash, '#/topic/health'));
    assert.equal(screen.getByTestId('back-label').textContent, 'Back to topics');
  });

  it('N2: filtering Recent activity stays on the page, and a filtered link opens filtered', async () => {
    const { render, screen, fireEvent, cleanup, within } = await import('@testing-library/react');
    window.location.hash = '#/activity';
    render(<RouterTestHarness />);
    // The list of contents has a Courts button too, which only scrolls.
    const filters = await screen.findByRole('group', { name: 'Filter activity by kind' });
    fireEvent.click(within(filters).getByRole('button', { name: 'Courts' }));

    assert.equal(window.location.hash, '#/activity?stream=courts');
    assert.ok(screen.getByRole('heading', { level: 1, name: 'Recent activity' }));
    const records = () =>
      Array.from(document.querySelectorAll('main ol h3')).map((h) => h.textContent);
    assert.deepEqual(records(), ['Learning Resources v. Trump']);

    fireEvent.click(screen.getByRole('button', { name: 'All activity' }));
    assert.equal(window.location.hash, '#/activity');
    assert.equal(records().length, 3);

    cleanup();
    window.location.hash = '#/activity?stream=oversight';
    render(<RouterTestHarness />);
    await screen.findByRole('button', { name: 'Oversight' });
    assert.deepEqual(records(), ['Defense Contracting: Actions Needed']);
  });

  it('N3: a filter with no records does not claim that nothing happened', async () => {
    const { render, screen } = await import('@testing-library/react');
    window.location.hash = '#/activity?stream=money';
    render(<RouterTestHarness />);
    assert.ok(await screen.findByText(/does not mean nothing happened/));
    assert.ok(screen.getByRole('link', { name: /Open .*[Ll]obbying/ }));
  });

  it('N4: Recent activity says what the list covers and does not retell its first records', async () => {
    const { render, screen } = await import('@testing-library/react');
    window.location.hash = '#/activity';
    render(<RouterTestHarness />);
    assert.ok(await screen.findByText(/dated Jun 2, 2026 to Dec 15, 2026/));
    assert.ok(screen.queryByText(/^The newest /) === null);
    assert.ok(screen.queryByText(/Items by government stream/) === null);
  });

  it('N5: opening a page stops the scroll restoration that Back started', async () => {
    const { render, screen, fireEvent, act } = await import('@testing-library/react');
    const scrollCalls: number[] = [];
    let currentY = 0;
    Object.defineProperty(window, 'scrollY', { configurable: true, get: () => currentY });
    // The page stays short, so the restoration keeps trying
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, get: () => 900 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => 800 });
    window.scrollTo = ((arg?: number | ScrollToOptions) => {
      currentY = typeof arg === 'number' ? arg : arg?.top ?? 0;
      scrollCalls.push(currentY);
    }) as typeof window.scrollTo;

    window.location.hash = '#/';
    render(<RouterTestHarness />);
    const saved = { civicEntryId: 'long-page', civicTrail: [], civicScrollY: 3000 };
    window.history.replaceState(saved, '', '#/search?q=pfizer');
    await act(async () => {
      dispatchPopState(saved);
      await new Promise((resolve) => setTimeout(resolve, 150));
    });
    assert.ok(scrollCalls.includes(100), 'restoration is running');

    fireEvent.click(screen.getByRole('button', { name: 'Open Pfizer Org' }));
    scrollCalls.length = 0;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    assert.deepEqual(scrollCalls, []);
  });

  it('N6: a link to a dashboard group moves to that group', async () => {
    const { render, act, waitFor } = await import('@testing-library/react');
    window.location.hash = '#/dashboard/supreme-court-cases';
    render(<RouterTestHarness />);
    const groupLink = Array.from(document.querySelectorAll('nav[aria-label="Breadcrumb"] a')).find(
      (a) => a.textContent === 'Courts & reference'
    );
    assert.equal(groupLink?.getAttribute('href'), '#/dashboards?group=courts-and-reference');

    await act(async () => followPlainLink('#/dashboards?group=courts-and-reference'));
    await waitFor(() => {
      assert.equal(document.activeElement?.id, 'group-courts-and-reference');
    });
  });

  it('N7: choosing a connection type keeps it in the address', async () => {
    const { render, screen, fireEvent, waitFor } = await import('@testing-library/react');
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/relationships')) return mockJsonResponse(BOARD_CONNECTIONS);
      return mockJsonResponse(BOARD_PROFILE);
    }) as typeof fetch;
    window.location.hash = '#/entity/corporate-family/org%3Apfizer';
    render(<RouterTestHarness />);

    fireEvent.click(await screen.findByRole('button', { name: /Director/ }));
    assert.equal(window.location.hash, '#/entity/corporate-family/org%3Apfizer?role=director_of');

    fireEvent.change(screen.getByLabelText(/Search all connected people/), { target: { value: 'smith' } });
    const find = screen.getByRole('button', { name: 'Find' }) as HTMLButtonElement;
    await waitFor(() => assert.equal(find.disabled, false));
    fireEvent.click(find);
    assert.equal(
      window.location.hash,
      '#/entity/corporate-family/org%3Apfizer?role=director_of&rq=smith'
    );
    await screen.findByRole('button', { name: /Clear filters/ });
  });

  it('N8: a jump that names a connection type also filters the list', async () => {
    const { render, screen, fireEvent } = await import('@testing-library/react');
    window.location.hash = '#/entity/corporate-family/org%3Apfizer';
    render(<RouterTestHarness />);
    fireEvent.click(screen.getByRole('button', { name: 'Jump To Directors' }));
    assert.equal(window.location.hash, '#/entity/corporate-family/org%3Apfizer?role=director_of');
  });
});
