import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PUBLISHED_DASHBOARDS } from '../data/dashboardDirectory';
import { CivicNavigationProvider } from '../context/CivicNavigationContext';
import type { CivicNavigationActions } from '../context/CivicNavigationContext';
import type { InsightDashboard, TopicLens } from '../types/entities';
import { installTestDom, mockJsonResponse, uninstallTestDom } from '../test/domSetup';
import { ActionDestination } from './ActionDestination';
import { UnreadSourcesNotice } from './archetype/UnreadSourcesNotice';
import { ErrorBoundary } from './ErrorBoundary';
import { Modal } from './Modal';
import { NotFoundView } from './NotFoundView';

const originalFetch = globalThis.fetch;
const originalConsoleError = console.error;

describe('page parts', () => {
  beforeEach(() => {
    installTestDom();
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    console.error = originalConsoleError;
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('names the sources that failed to load, and says when there were others', async () => {
    const { render } = await import('@testing-library/react');
    const textFor = (tables: string[]) => {
      const { container, unmount } = render(<UnreadSourcesNotice tables={tables} onRetry={() => {}} />);
      const text = container.textContent ?? '';
      unmount();
      return text;
    };
    assert.match(textFor(['members', 'committee_meetings']), /We couldn’t load Members of Congress and /);
    assert.match(textFor(['member_terms', 'enrich:corporate-family']), /load Congressional member service history and other sources\./);
    assert.match(textFor(['enrich:corporate-family']), /We couldn’t load one or more sources\./);
  });

  it('shows an address inside this site that the server marks as external', async () => {
    const { render, screen } = await import('@testing-library/react');
    render(
      <ActionDestination
        text="Humira"
        destination={{
          kind: 'external',
          url: '#/dashboard/medicare-medicaid-drugs?q=Humira',
          publisher: 'CMS',
          label: 'Medicare drug spending',
        }}
      />
    );
    const link = screen.getByRole('link', { name: 'Humira' });
    assert.equal(link.getAttribute('href'), '#/dashboard/medicare-medicaid-drugs?q=Humira');
    assert.equal(link.getAttribute('target'), null);
  });

  it('makes a search target a real link that also works in place', async () => {
    const { render, screen, fireEvent } = await import('@testing-library/react');
    const searches: string[] = [];
    const actions = {
      openSearch: (query: string) => searches.push(query),
    } as unknown as CivicNavigationActions;
    render(
      <CivicNavigationProvider actions={actions}>
        <ActionDestination text="Boeing" destination={{ kind: 'search', query: 'Boeing Company' }} />
      </CivicNavigationProvider>
    );
    const link = screen.getByRole('link', { name: 'Search for Boeing' });
    assert.equal(link.getAttribute('href'), '#/search?q=Boeing%20Company');
    fireEvent.click(link);
    assert.deepEqual(searches, ['Boeing Company']);
  });

  function Broken({ message }: { message: string }): never {
    throw new TypeError(message);
  }

  it('offers a reload when part of the site did not download, and home for other faults', async () => {
    const { render, screen, fireEvent, cleanup } = await import('@testing-library/react');
    console.error = () => undefined;
    let wentHome = 0;
    const show = (message: string) =>
      render(
        <ErrorBoundary onReset={() => { wentHome += 1; }} resetLabel="Go to home">
          <Broken message={message} />
        </ErrorBoundary>
      );

    show('Failed to fetch dynamically imported module: https://example.test/assets/TopicLensView-a1.js');
    assert.ok(screen.getByRole('button', { name: 'Reload page' }));
    assert.ok(screen.queryByText(/TopicLensView/) === null);
    cleanup();

    show('Cannot read properties of undefined');
    fireEvent.click(screen.getByRole('button', { name: 'Go to home' }));
    assert.equal(wentHome, 1);
    assert.ok(screen.queryByRole('button', { name: 'Try again' }) === null);
  });

  it('closes a dialog only for a press that began on the backdrop', async () => {
    const { render, screen, fireEvent } = await import('@testing-library/react');
    let closed = 0;
    render(
      <Modal titleId="t" onClose={() => { closed += 1; }}>
        <p>Dialog text</p>
      </Modal>
    );
    const text = screen.getByText('Dialog text');
    const backdrop = text.parentElement as HTMLElement;

    fireEvent.mouseDown(text);
    fireEvent.click(backdrop);
    assert.equal(closed, 0);

    fireEvent.mouseDown(backdrop);
    fireEvent.click(backdrop);
    assert.equal(closed, 1);
  });

  it('suggests pages with a similar name instead of printing the missing ID', async () => {
    const { render, screen } = await import('@testing-library/react');
    const topics: TopicLens[] = [
      { id: 'health', name: 'Health', subtitle: '', keywords: [] },
    ];
    render(
      <NotFoundView
        heading="Dashboard not found"
        detail="We could not find this dashboard."
        missingName="insight-gao-recommendation"
        backLabel="Back to home"
        onBack={() => undefined}
        onGoHome={() => undefined}
        searchQuery=""
        onSearchQueryChange={() => undefined}
        onSubmitSearch={() => undefined}
        insights={PUBLISHED_DASHBOARDS}
        topics={topics}
      />
    );
    const similar = screen.getByRole('region', { name: 'Pages with a similar name' });
    assert.equal(similar.querySelector('a')?.getAttribute('href'), '#/dashboard/gao-recommendations');
    assert.doesNotMatch(document.body.textContent ?? '', /insight-gao-recommendation/);
  });

  it('opens the selected USDA subject without carrying filters between programs', async () => {
    const { render, fireEvent } = await import('@testing-library/react');
    const { InsightDashboardView } = await import('./InsightDashboardView');
    globalThis.fetch = (async () => mockJsonResponse({ error: 'not used' }, 503)) as typeof fetch;
    for (const [slug, sections] of [
      ['farm-subsidies-and-food-access', [['Crop insurance by county', 'subsidies'], ['Food aid by state', 'snap']]],
      ['food-chain-and-rural-housing', [['Rural housing preservation', 'housing-exits'], ['Livestock concentration', 'livestock']]],
    ] as const) {
      const insight = PUBLISHED_DASHBOARDS.find((item) => item.id === slug);
      assert.ok(insight);
      const opened: unknown[] = [];
      const view = render(
        <InsightDashboardView
          insight={insight}
          explorer={{ query: 'previous search', filter: 'IA', page: 3 }}
          onExplore={(request) => opened.push(request)}
          onSubmitSearch={() => undefined}
          onOpenCatalogDrawer={() => undefined}
          liveDdkIndex={null}
        />
      );
      for (const [title, tab] of sections) {
        assert.ok(view.getByRole('region', { name: title }));
        fireEvent.click(view.getByRole('button', { name: `Explore ${title}` }));
        assert.deepEqual(opened.at(-1), { tab, query: '', filter: 'all', page: 1 });
      }
      view.unmount();
    }
  });

  it('keeps tables without a chart behind "Show the data", and does not re-add the print listener', async () => {
    const { render, screen, fireEvent } = await import('@testing-library/react');
    const { InsightDashboardView } = await import('./InsightDashboardView');
    globalThis.fetch = (async () => mockJsonResponse({ error: 'not used' }, 503)) as typeof fetch;
    const base = PUBLISHED_DASHBOARDS.find((d) => d.id === 'gao-recommendations') as InsightDashboard;
    const insight: InsightDashboard = {
      ...base,
      dataSource: 'live',
      tables: [
        {
          id: 'open-recs',
          title: 'Open recommendations',
          subtitle: 'Not yet carried out',
          columns: [{ key: 'title', label: 'Recommendation' }],
          rows: [{ id: 'r1', cells: { title: 'Improve inventory records' } }],
        },
      ],
    };
    let printListeners = 0;
    const addListener = window.addEventListener.bind(window);
    window.addEventListener = ((type: string, ...rest: [EventListener]) => {
      if (type === 'beforeprint') printListeners += 1;
      addListener(type, ...rest);
    }) as typeof window.addEventListener;

    const view = (query: string) => (
      <InsightDashboardView
        insight={insight}
        onExplore={() => undefined}
        explorer={{ query, filter: 'all' }}
        onSubmitSearch={() => undefined}
        onOpenCatalogDrawer={() => undefined}
        liveDdkIndex={null}
      />
    );
    const { rerender } = render(view(''));
    assert.ok(screen.getByRole('button', { name: 'Copy citation' }));
    assert.ok(screen.queryByRole('button', { name: 'Verify & Cite' }) === null);
    rerender(view('a'));
    rerender(view('ab'));
    assert.equal(printListeners, 1);

    assert.ok(screen.queryByText('Improve inventory records') === null);
    fireEvent.click(screen.getByRole('button', { name: /Show the data/ }));
    assert.ok(screen.getByText('Improve inventory records'));
  });

  it('moves focus to an extra dashboard table when its button opens it', async () => {
    const { render, screen, fireEvent } = await import('@testing-library/react');
    const { InsightDashboardView } = await import('./InsightDashboardView');
    globalThis.fetch = (async () => mockJsonResponse({ error: 'not used' }, 503)) as typeof fetch;
    const base = PUBLISHED_DASHBOARDS.find((d) => d.id === 'gao-recommendations') as InsightDashboard;
    const tables = ['one', 'two', 'three'].map((id) => ({
      id: `table-${id}`,
      title: `Table ${id}`,
      subtitle: '',
      columns: [{ key: 'name', label: 'Name' }],
      rows: [{ id: 'r1', cells: { name: `Row of ${id}` } }],
      visual: { kind: 'ranked-bar' as const, items: [] },
      startAsTable: true,
    }));
    render(
      <InsightDashboardView
        insight={{ ...base, dataSource: 'live', tables }}
        onExplore={() => undefined}
        onSubmitSearch={() => undefined}
        onOpenCatalogDrawer={() => undefined}
        liveDdkIndex={null}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Show 1 row of Table three' }));
    assert.ok(screen.getByText('Row of three'));
    assert.equal(document.activeElement?.id, 'table-three');
  });

  it('filters the records only for a bar that carries an exact filter', async () => {
    const { render, screen, fireEvent } = await import('@testing-library/react');
    const { InsightDashboardView } = await import('./InsightDashboardView');
    globalThis.fetch = (async () => mockJsonResponse({ error: 'not used' }, 503)) as typeof fetch;
    const base = PUBLISHED_DASHBOARDS.find((d) => d.id === 'gao-recommendations') as InsightDashboard;
    const point = {
      label: 'Department of Defense',
      primaryValue: 60,
      primaryLabel: 'Open',
      primaryPct: 60,
      primaryText: '60 open',
      secondaryPct: 0,
      secondaryText: '',
      tableFilter: { filter: 'open', query: 'Department of Defense' },
    };
    const explored: unknown[] = [];
    render(
      <InsightDashboardView
        insight={{
          ...base,
          dataSource: 'live',
          comparisonChart: {
            id: 'open-by-agency',
            unit: 'count',
            title: 'Open recommendations by agency',
            subtitle: '',
            primarySeriesName: 'Open',
            points: [point],
          },
          supportingCharts: [
            {
              id: 'open-by-year',
              unit: 'count',
              title: 'Open recommendations by year',
              subtitle: '',
              primarySeriesName: 'Open',
              points: [{ label: '2025', primaryValue: 7, primaryLabel: '7' }],
            },
          ],
          takeaways: ['GAO marked 12 of them as a priority.'],
        }}
        onExplore={(request) => explored.push(request)}
        onSubmitSearch={() => undefined}
        onOpenCatalogDrawer={() => undefined}
        liveDdkIndex={null}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /filter table/i }));
    assert.deepEqual(explored, [{ query: 'Department of Defense', filter: 'open', page: 1 }]);
    assert.ok(screen.getByRole('heading', { name: /by year$/ }));
    assert.ok(screen.getByText(/marked 12 of them as a priority/));
  });
});
