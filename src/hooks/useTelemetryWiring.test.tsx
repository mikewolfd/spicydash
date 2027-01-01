import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { PUBLISHED_DASHBOARDS } from '../data/dashboardDirectory';
import { installTestDom, uninstallTestDom } from '../test/domSetup';
import type { MultiCatalogSearchResponse, TopicLens } from '../types/entities';
import { provideSearchEngine } from '../utils/multiCatalogClient';
import type { TelemetryPayload } from '../utils/telemetry';

interface CapturedBeacon {
  url: string;
  raw: string;
  payload: TelemetryPayload;
}

function setupProdBeacon(url = 'https://govdataatlas.com/#/'): CapturedBeacon[] {
  installTestDom(url);
  const sent: CapturedBeacon[] = [];
  Object.defineProperty(navigator, 'sendBeacon', {
    configurable: true,
    value: (targetUrl: string, data: unknown) => {
      assert.equal(typeof data, 'string');
      sent.push({
        url: targetUrl,
        raw: data as string,
        payload: JSON.parse(data as string) as TelemetryPayload,
      });
      return true;
    },
  });
  return sent;
}

const SAMPLE_TOPICS: TopicLens[] = [
  { id: 'energy', name: 'Energy', subtitle: 'Policy topic', keywords: ['energy'] },
];

const SAMPLE_INSIGHT = PUBLISHED_DASHBOARDS[0];
const SAMPLE_INSIGHTS = [SAMPLE_INSIGHT];

describe('telemetry wiring in React hooks and components', () => {
  afterEach(() => {
    uninstallTestDom();
  });

  it('tracks view_open across dashboard and compare-pair switches without filter spam', async () => {
    const sent = setupProdBeacon('https://govdataatlas.com/#/dashboard/tariffs');
    const { cleanup, fireEvent, render } = await import('@testing-library/react');
    const { useCivicRouter } = await import('./useCivicRouter');

    function RouterProbe() {
      const router = useCivicRouter({
        insightsById: new Map(),
        topicsById: new Map(),
        onCloseDrawer: () => undefined,
        onResetInsightRetry: () => undefined,
      });
      return (
        <div>
          <button
            type="button"
            onClick={() => router.navActions.openDashboard('spending')}
          >
            open-spending
          </button>
          <button
            type="button"
            onClick={() => router.updateActiveExplorer({ query: 'epa', filter: 'all', page: 2 })}
          >
            filter-dashboard
          </button>
          <button
            type="button"
            onClick={() => router.handleNavigateEntities({ tab: 'six-degrees', src: 'org-a', dst: 'org-b' })}
          >
            pair-ab
          </button>
          <button
            type="button"
            onClick={() => router.handleNavigateEntities({ tab: 'six-degrees', src: 'org-a', dst: 'org-c' })}
          >
            pair-ac
          </button>
        </div>
      );
    }

    const view = render(<RouterProbe />);
    fireEvent.click(view.getByText('open-spending'));
    fireEvent.click(view.getByText('filter-dashboard'));
    fireEvent.click(view.getByText('pair-ab'));
    fireEvent.click(view.getByText('pair-ac'));
    cleanup();

    const views = sent.filter((item) => item.payload.event === 'view_open');
    assert.equal(views.length, 4);
    assert.equal(views[0].payload.route_template, '/#/dashboard/:id');
    assert.equal(views[0].payload.item_id, 'tariffs');
    assert.equal(views[1].payload.item_id, 'spending');
    assert.equal(views[1].payload.referrer_kind, 'internal');
    assert.equal(views[2].payload.route_template, '/#/entities/six-degrees');
    assert.equal(views[2].payload.item_id, 'org-a..org-b');
    assert.equal(views[3].payload.item_id, 'org-a..org-c');
  });

  it('tracks cross_site and outbound_source actions from ExternalLink', async () => {
    const sent = setupProdBeacon('https://govdataatlas.com/#/');
    const { cleanup, fireEvent, render } = await import('@testing-library/react');
    const { ExternalLink } = await import('../components/ui/ExternalLink');

    const view = render(
      <div>
        <ExternalLink href="https://vote.civictechdc.org/#/state/VA">Elections</ExternalLink>
        <ExternalLink href="https://www.gao.gov/products/gao-24-1" variant="plain">
          GAO Report
        </ExternalLink>
      </div>
    );
    fireEvent.click(view.getByText('Elections'));
    fireEvent.click(view.getByText('GAO Report'));
    cleanup();

    assert.equal(sent.length, 2);
    assert.equal(sent[0].payload.event, 'action');
    assert.equal(sent[0].payload.action_name, 'cross_site');
    assert.equal(sent[0].payload.item_id, 'vote.civictechdc.org');
    assert.equal(sent[0].payload.referrer_kind, 'cross_site:vote.civictechdc.org');

    assert.equal(sent[1].payload.event, 'action');
    assert.equal(sent[1].payload.action_name, 'outbound_source');
    assert.equal(sent[1].payload.item_id, 'www.gao.gov');
    assert.equal(sent[1].payload.referrer_kind, 'external:www.gao.gov');
  });

  it('emits sanitized client_error from ErrorBoundary with error name only', async () => {
    const sent = setupProdBeacon('https://govdataatlas.com/#/');
    const { cleanup, render } = await import('@testing-library/react');
    const { ErrorBoundary } = await import('../components/ErrorBoundary');

    const originalError = console.error;
    console.error = () => undefined;
    try {
      function Explode(): never {
        throw new RangeError('internal secret text must never leave');
      }
      render(
        <ErrorBoundary onReset={() => undefined} resetLabel="Home">
          <Explode />
        </ErrorBoundary>
      );
      cleanup();
    } finally {
      console.error = originalError;
    }

    const errors = sent.filter((item) => item.payload.event === 'client_error');
    assert.equal(errors.length, 1);
    assert.equal(errors[0].payload.surface, 'error_boundary');
    assert.equal(errors[0].payload.action_name, 'render_error');
    assert.equal(errors[0].payload.status, 'RangeError');
    assert.ok(!errors[0].raw.includes('internal secret text'));
  });

  it('waits on typed queries and flushes search + result_click with the same search_id on early click', async () => {
    const sent = setupProdBeacon('https://govdataatlas.com/#/search');
    const mockResponse: MultiCatalogSearchResponse = {
      query: 'energy tariffs',
      catalogStatus: { spicygov: 'complete' },
      matches: [],
      topics: [{ id: 'energy' }],
      dashboards: [{ id: SAMPLE_INSIGHT.id }],
    };
    provideSearchEngine(async () => ({
      async search() {
        return mockResponse;
      },
    }));

    const { act, cleanup, fireEvent, render, waitFor } = await import('@testing-library/react');
    const { useSearchResults } = await import('./useSearchResults');
    const { SearchDashboardsSection } = await import('../components/search/SearchDashboardsSection');

    function SearchProbe({ query, submitted }: { query: string; submitted: boolean }) {
      const results = useSearchResults(query, SAMPLE_INSIGHTS, {
        topics: SAMPLE_TOPICS,
        submitted,
        typeFilter: 'all',
        onChangeTypeFilter: () => undefined,
        exactOnly: false,
        onChangeExactOnly: () => undefined,
        limit: 18,
        onChangeLimit: () => undefined,
      });
      return (
        <div>
          <span data-testid="state">{results.searchLoading ? 'loading' : 'ready'}</span>
          {!results.searchLoading && (
            <SearchDashboardsSection
              matchingTopics={results.matchingTopics}
              matchingInsights={results.matchingInsights}
              onOpenTopic={() => undefined}
              onOpenInsight={() => undefined}
            />
          )}
        </div>
      );
    }

    const view = render(<SearchProbe query="" submitted={false} />);
    await act(async () => {
      view.rerender(<SearchProbe query="energy tariffs" submitted={false} />);
    });
    await waitFor(() => {
      assert.equal(view.getByTestId('state').textContent, 'ready');
    });

    // Typed query waits 1500ms before firing — zero search beacons right after settle
    assert.equal(sent.filter((item) => item.payload.event === 'search').length, 0);

    // Clicking the 2nd card (dashboard) flushes search FIRST then emits result_click with same search_id
    fireEvent.click(view.getByText(SAMPLE_INSIGHT.title));
    cleanup();

    assert.equal(sent.length, 2);
    assert.equal(sent[0].payload.event, 'search');
    assert.equal(sent[0].payload.query_norm, 'energy tariffs');
    assert.equal(sent[0].payload.engine_path, 'ddk-search');
    assert.equal(sent[0].payload.status, 'ok');
    assert.equal(sent[0].payload.result_count, 2);

    assert.equal(sent[1].payload.event, 'result_click');
    assert.equal(sent[1].payload.search_id, sent[0].payload.search_id);
    assert.equal(sent[1].payload.result_kind, 'dashboard');
    assert.equal(sent[1].payload.item_id, SAMPLE_INSIGHT.id);
    assert.equal(sent[1].payload.rank, 2);
  });

  it('preserves settled search_id across quick epa -> ep -> epa revert without duplicate search', async () => {
    const sent = setupProdBeacon('https://govdataatlas.com/#/search');
    provideSearchEngine(async () => ({
      async search(q) {
        return {
          query: q,
          catalogStatus: { spicygov: 'complete' },
          matches: [],
          topics: [{ id: 'energy' }],
          dashboards: [{ id: SAMPLE_INSIGHT.id }],
        };
      },
    }));

    const { act, cleanup, fireEvent, render, waitFor } = await import('@testing-library/react');
    const { useSearchResults } = await import('./useSearchResults');
    const { SearchDashboardsSection } = await import('../components/search/SearchDashboardsSection');

    function SearchRevertProbe({ query, submitted }: { query: string; submitted: boolean }) {
      const results = useSearchResults(query, SAMPLE_INSIGHTS, {
        topics: SAMPLE_TOPICS,
        submitted,
        typeFilter: 'all',
        onChangeTypeFilter: () => undefined,
        exactOnly: false,
        onChangeExactOnly: () => undefined,
        limit: 18,
        onChangeLimit: () => undefined,
      });
      return (
        <div>
          <span data-testid="ready">{`${query}:${results.searchLoading ? 'loading' : 'ready'}`}</span>
          {!results.searchLoading && (
            <SearchDashboardsSection
              matchingTopics={results.matchingTopics}
              matchingInsights={results.matchingInsights}
              onOpenTopic={() => undefined}
              onOpenInsight={() => undefined}
            />
          )}
        </div>
      );
    }

    const view = render(<SearchRevertProbe query="epa" submitted />);
    await waitFor(() => {
      assert.equal(view.getByTestId('ready').textContent, 'epa:ready');
    });
    const initialSearches = sent.filter((item) => item.payload.event === 'search');
    assert.equal(initialSearches.length, 1);
    const epaSearchId = initialSearches[0].payload.search_id;
    assert.ok(epaSearchId);

    // Quick backspace to "ep" and immediate revert to "epa" before 1500ms settle
    await act(async () => {
      view.rerender(<SearchRevertProbe query="ep" submitted={false} />);
    });
    await act(async () => {
      view.rerender(<SearchRevertProbe query="epa" submitted={false} />);
    });
    await waitFor(() => {
      assert.equal(view.getByTestId('ready').textContent, 'epa:ready');
    });

    fireEvent.click(view.getByText('Energy'));
    cleanup();

    const allSearches = sent.filter((item) => item.payload.event === 'search');
    const clicks = sent.filter((item) => item.payload.event === 'result_click');
    assert.equal(allSearches.length, 1, 'reverting to epa must not emit a duplicate search');
    assert.equal(clicks.length, 1);
    assert.equal(clicks[0].payload.search_id, epaSearchId, 'reverted epa click must retain original search_id');
    assert.equal(clicks[0].payload.rank, 1);
  });
});
