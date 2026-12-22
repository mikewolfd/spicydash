import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DASHBOARD_DIRECTORY_BY_SLUG } from '../data/dashboardDirectory';
import type { InsightDashboard } from '../types/entities';
import type { ComparisonChartSection, DataTableSection } from '../types/visualizations';
import { installTestDom, uninstallTestDom } from '../test/domSetup';

const originalFetch = globalThis.fetch;

function chart(id: string, title: string): ComparisonChartSection {
  return {
    id,
    title,
    subtitle: 'All records in this release.',
    primarySeriesName: 'Links',
    unit: 'count',
    points: [{ label: 'Victory Fund', primaryValue: 9, primaryLabel: '9 links' }],
  };
}

function table(id: string, title: string, rowCount: number): DataTableSection {
  return {
    id,
    title,
    subtitle: '',
    columns: [{ key: 'name', label: 'Name' }],
    rows: Array.from({ length: rowCount }, (_, i) => ({
      id: `${id}-${i}`,
      cells: { name: `${title} row ${i + 1}` },
    })),
  };
}

function liveDashboard(): InsightDashboard {
  const base = DASHBOARD_DIRECTORY_BY_SLUG.get('campaign-committees-and-groups');
  assert.ok(base);
  return {
    ...base,
    dataSource: 'live',
    updatedDate: 'Dec 19, 2026',
    takeaways: ['Victory Fund has the most joint fundraising links: 9.'],
    stats: [
      {
        label: 'Joint fundraising',
        value: '9',
        plainNote: 'Participant links',
        stafferNote: '',
        targetSectionId: 'committees',
      },
    ],
    comparisonChart: chart('joint', 'Committees with the most links'),
    supportingCharts: [chart('irs', 'Largest reported expenditures')],
    tables: [table('committees', 'Joint fundraising committees', 3), table('empty', 'Empty table', 0)],
  };
}

describe('InsightDashboardView', () => {
  beforeEach(() => {
    installTestDom();
    // The explorer stays in its loading state until the page unmounts and aborts the request.
    globalThis.fetch = ((_url: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      })) as typeof fetch;
  });

  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    globalThis.fetch = originalFetch;
    uninstallTestDom();
  });

  async function renderDashboard() {
    const testing = await import('@testing-library/react');
    const { InsightDashboardView } = await import('./InsightDashboardView');
    testing.render(
      <InsightDashboardView
        insight={liveDashboard()}
        onExplore={() => undefined}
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
      />
    );
    return testing;
  }

  it('states the findings before every chart', async () => {
    const { screen } = await renderDashboard();
    assert.ok(screen.getByText(/has the most joint fundraising links: 9/));
    const headings = screen
      .getAllByRole('heading', { level: 2 })
      .map((h) => h.textContent ?? '');
    const order = ['What stands out', 'Committees with the most links', 'Largest reported expenditures'].map(
      (title) => headings.indexOf(title)
    );
    assert.ok(order.every((position) => position >= 0), headings.join(' | '));
    assert.deepEqual(order, [...order].sort((a, b) => a - b));
  });

  it('offers a table without a chart behind its row count and leaves out empty ones', async () => {
    const { screen, fireEvent } = await renderDashboard();
    assert.ok(screen.queryByText('Joint fundraising committees row 1') === null);
    assert.ok(screen.queryByText('Empty table') === null);
    fireEvent.click(screen.getByRole('button', { name: 'Show 3 rows' }));
    assert.ok(screen.getAllByText('Joint fundraising committees row 1').length >= 1);
  });
});
