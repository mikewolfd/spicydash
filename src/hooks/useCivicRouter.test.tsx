import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { useMemo } from 'react';
import { DASHBOARD_DIRECTORY_26, getStableDashboardTitle } from '../data/dashboardDirectory';
import type { TopicLens } from '../types/entities';
import { AppMainRouter } from '../components/AppMainRouter';
import { resolveBackLabel, resolveDocumentTitle, useCivicRouter } from './useCivicRouter';
import { installTestDom, mockJsonResponse, uninstallTestDom } from '../test/domSetup';

const TEST_TOPICS: TopicLens[] = [
  { id: 'health', name: 'Health', subtitle: 'CRS policy area', keywords: ['health'], insightIds: [] },
  { id: 'energy', name: 'Energy', subtitle: 'CRS policy area', keywords: ['energy'], insightIds: [] },
];

const originalFetch = globalThis.fetch;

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
    () => new Map(DASHBOARD_DIRECTORY_26.map((d) => [d.id, d])),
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
      <button type="button" onClick={() => router.updateResultsState({ typeFilter: 'Company' })}>
        Filter Company
      </button>
      <button type="button" onClick={() => router.handleOpenArchetype('corporate-family', 'org:pfizer', 'Pfizer Inc.')}>
        Open Pfizer Org
      </button>
      <button type="button" onClick={() => router.setHomePillar('money')}>
        Filter Money Pillar
      </button>
      <div data-testid="back-label">{router.backLabel}</div>
      <div data-testid="active-type">{router.view.kind === 'results' ? router.view.typeFilter ?? 'all' : ''}</div>
      <AppMainRouter
        view={router.view}
        queryInput={router.queryInput}
        onQueryChange={router.setQueryInput}
        onReplaceResultsQuery={router.replaceResultsQuery}
        onUpdateResultsState={router.updateResultsState}
        onUpdateArchetypeRelState={router.updateArchetypeRelState}
        onSearchHeadingChange={router.setSearchHeading}
        activeArchetypeTitle={router.activeArchetypeTitle}
        onArchetypeTitleChange={router.setActiveArchetypeTitle}
        onUpdateActiveExplorer={router.updateActiveExplorer}
        onSubmitSearch={router.handleSubmitSearch}
        onOpenInsight={router.handleOpenInsight}
        onOpenTopic={router.handleOpenTopic}
        onOpenArchetype={router.handleOpenArchetype}
        onBack={router.handleBack}
        onGoHome={router.handleGoHome}
        backLabel={router.backLabel}
        onOpenCatalogDrawer={() => undefined}
        onOpenArchetypeDrawer={() => undefined}
        liveDdkIndex={null}
        liveInsights={DASHBOARD_DIRECTORY_26}
        insightsLoading={false}
        insightsError={null}
        failedInsightCount={0}
        onRetryInsights={() => undefined}
        activeInsight={null}
        activeInsightLoading={false}
        activeInsightError={null}
        onRetryActiveInsight={() => undefined}
        activeTopic={router.view.kind === 'topic' ? topicsById.get(router.view.topicId) ?? null : null}
        activityFeed={null}
        activityLoading={false}
        activityError={null}
        onRetryActivity={() => undefined}
        homePillar={router.homePillar}
        onChangeHomePillar={router.setHomePillar}
        homeShowAllInsights={router.homeShowAllInsights}
        onChangeHomeShowAllInsights={router.setHomeShowAllInsights}
        homeStream={router.homeStream}
        onChangeHomeStream={router.setHomeStream}
        homeShowAllFeed={router.homeShowAllFeed}
        onChangeHomeShowAllFeed={router.setHomeShowAllFeed}
      />
    </div>
  );
}

describe('useCivicRouter navigation behavior (B1-B6)', () => {
  beforeEach(() => {
    installTestDom();
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/entities/')) {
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
      if (url.includes('/api/topics/')) {
        return mockJsonResponse({ error: 'Topic not found', notFound: true }, 404);
      }
      return mockJsonResponse({
        query: 'pfizer',
        totalMatches: 0,
        detectedIdentifiers: [],
        matches: [],
      });
    }) as typeof fetch;
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('B1: syncs search type filter and home pillar into hash and restores them on popstate Back', async () => {
    const { render, fireEvent, screen, act, waitFor } = await import('@testing-library/react');
    window.location.hash = '#/';
    render(<RouterTestHarness />);

    fireEvent.click(screen.getByRole('button', { name: 'Filter Money Pillar' }));
    assert.ok(window.location.hash.includes('pillar=money'));

    fireEvent.click(screen.getByRole('button', { name: 'Go Pfizer Search' }));
    assert.equal(window.location.hash, '#/search?q=pfizer');

    fireEvent.click(screen.getByRole('button', { name: 'Filter Company' }));
    assert.ok(window.location.hash.includes('type=Company'));
    assert.equal(screen.getByTestId('active-type').textContent, 'Company');

    fireEvent.click(screen.getByRole('button', { name: 'Open Pfizer Org' }));
    assert.ok(window.location.hash.startsWith('#/entity/corporate-family/'));
    assert.equal(screen.getByTestId('back-label').textContent, 'Back to “pfizer”');

    await act(async () => {
      window.history.back();
      dispatchPopState(window.history.state);
    });

    await waitFor(() => {
      assert.equal(screen.getByTestId('active-type').textContent, 'Company');
    });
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
    const insightsById = new Map(DASHBOARD_DIRECTORY_26.map((d) => [d.id, d]));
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
      'Back to Former federal officials and source disagreements'
    );
    assert.equal(
      resolveBackLabel([{ kind: 'topic', topicId: TEST_TOPICS[0].id }], insightsById, topicsById),
      `Back to ${TEST_TOPICS[0].name}`
    );
  });

  it('B4: unknown path, topic, and dashboard render NotFoundView with search, home link, and no Retry', async () => {
    const { render, screen, act, waitFor } = await import('@testing-library/react');
    window.location.hash = '#/unknown/route';
    render(<RouterTestHarness />);

    const h1Page = await screen.findByRole('heading', { level: 1, name: 'Page not found' });
    assert.ok(h1Page);
    assert.equal(document.title, 'Page not found · CivicLedger');
    assert.ok(await screen.findByRole('button', { name: /Go to home/i }));
    assert.ok(screen.queryByRole('button', { name: /Retry/i }) === null);

    await act(async () => {
      window.location.hash = '#/topic/no-such-topic';
      dispatchHashChange();
    });
    await waitFor(() => {
      assert.ok(screen.getByRole('heading', { level: 1, name: 'Topic not found' }));
      assert.equal(document.title, 'Topic not found · CivicLedger');
    });
    assert.ok(screen.queryByRole('button', { name: /Retry/i }) === null);

    await act(async () => {
      window.location.hash = '#/dashboard/no-such-dashboard';
      dispatchHashChange();
    });
    await waitFor(() => {
      assert.ok(screen.getByRole('heading', { level: 1, name: 'Dashboard not found' }));
      assert.equal(document.title, 'Dashboard not found · CivicLedger');
    });
    assert.ok(screen.queryByRole('button', { name: /Retry/i }) === null);
  });

  it('B5: document.title uses one source of truth for all 26 canonical dashboards and all topics', () => {
    const insightsById = new Map(DASHBOARD_DIRECTORY_26.map((d) => [d.id, d]));
    const topicsById = new Map(TEST_TOPICS.map((t) => [t.id, t]));
    assert.equal(DASHBOARD_DIRECTORY_26.length, 26);
    for (const d of DASHBOARD_DIRECTORY_26) {
      const expected = `${getStableDashboardTitle(d.id, d.title)} · CivicLedger`;
      assert.equal(
        resolveDocumentTitle({ kind: 'insight', insightId: d.id }, insightsById, topicsById),
        expected
      );
    }
    assert.equal(
      resolveDocumentTitle({ kind: 'insight', insightId: 'former-officials-and-data-flags' }, insightsById, topicsById),
      'Former federal officials and source disagreements · CivicLedger'
    );
    for (const t of TEST_TOPICS) {
      assert.equal(
        resolveDocumentTitle({ kind: 'topic', topicId: t.id }, insightsById, topicsById),
        `${t.name} · CivicLedger`
      );
    }
    assert.equal(
      resolveDocumentTitle({ kind: 'dashboards' }, insightsById, topicsById),
      'Dashboards · CivicLedger'
    );
    assert.equal(
      resolveDocumentTitle({ kind: 'topics' }, insightsById, topicsById),
      'Topics · CivicLedger'
    );
    assert.equal(
      resolveDocumentTitle({ kind: 'activity' }, insightsById, topicsById),
      'Recent activity · CivicLedger'
    );
  });

  it('M1: keeps the exact same h1 element mounted across loading and loaded dossier states and focuses it once', async () => {
    const { render, fireEvent, screen, waitFor } = await import('@testing-library/react');
    let resolveDossier: ((res: Response) => void) | null = null;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/entities/')) {
        return new Promise<Response>((resolve) => {
          resolveDossier = resolve;
        });
      }
      return mockJsonResponse({ query: '', totalMatches: 0, detectedIdentifiers: [], matches: [] });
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
});
