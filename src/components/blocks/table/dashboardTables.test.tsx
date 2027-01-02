import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { DashboardExploreResponse } from '../../../types/entities';
import type { ExplorerCsv } from '../../../utils/explorerPages';
import type { DataTableRow, DataTableSection, TableVisualConfig } from '../../../types/visualizations';
import type { ExplorerRequest } from '../../../utils/destinationModel';
import { installTestDom, uninstallTestDom } from '../../../test/domSetup';
import { sortTableRows } from './sortTableRows';

function setPhone(isPhone: boolean): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: () => ({
      matches: isPhone,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  });
}

function rowsFrom(values: string[]): DataTableRow[] {
  return values.map((value, idx) => ({ id: `r${idx}`, cells: { col: value } }));
}

function sorted(values: string[], dir: 'asc' | 'desc'): string[] {
  return sortTableRows(rowsFrom(values), 'col', dir).map((row) => row.cells.col);
}

describe('sortTableRows', () => {
  it('orders counts with thousands separators by size', () => {
    assert.deepEqual(sorted(['895', '2,304', '854', '1,925'], 'desc'), [
      '2,304',
      '1,925',
      '895',
      '854',
    ]);
  });

  it('orders money with K, M and B by amount', () => {
    assert.deepEqual(sorted(['$900K', '$3.30B', '-$2M', '$574.30M'], 'asc'), [
      '-$2M',
      '$900K',
      '$574.30M',
      '$3.30B',
    ]);
  });

  it('orders written dates by time, not by month name', () => {
    assert.deepEqual(sorted(['Dec 16, 2024', 'Jan 3, 2026', 'Apr 9, 2025'], 'desc'), [
      'Jan 3, 2026',
      'Apr 9, 2025',
      'Dec 16, 2024',
    ]);
  });

  it('keeps missing values last in both directions', () => {
    assert.deepEqual(sorted(['Not reported', '12', '—', '7'], 'asc').slice(0, 2), ['7', '12']);
    assert.deepEqual(sorted(['Not reported', '12', '—', '7'], 'desc').slice(0, 2), ['12', '7']);
  });

  it('keeps text order when any value in the column is not a number', () => {
    assert.deepEqual(sorted(['3 Rivers Fund', '12', 'Acme'], 'asc'), ['3 Rivers Fund', '12', 'Acme']);
  });

  it('prefers the values the server sends', () => {
    const rows: DataTableRow[] = [
      { id: 'a', cells: { col: '$1,001 to $15,000' }, sortValues: { col: 15000 } },
      { id: 'b', cells: { col: '$50,001 to $100,000' }, sortValues: { col: 100000 } },
      { id: 'c', cells: { col: 'Not reported' } },
    ];
    assert.deepEqual(sortTableRows(rows, 'col', 'desc').map((r) => r.id), ['b', 'a', 'c']);
  });
});

const TESTIMONY_TABLE: DataTableSection = {
  id: 'testimony-orgs',
  title: 'Organizations named in testimony records',
  subtitle: 'Appearances by organization',
  columns: [
    { key: 'org', label: 'Organization' },
    { key: 'appearances', label: 'Appearances', align: 'right', mono: true },
  ],
  rows: [
    { id: '1', cells: { org: 'Department of Energy', appearances: '895' } },
    { id: '2', cells: { org: 'Department of Defense', appearances: '2,304' } },
    { id: '3', cells: { org: 'Department of Justice', appearances: '1,925' } },
  ],
};

/** Enough rows to get a filter, a sort menu and a download. */
const TOOL_TABLE: DataTableSection = {
  ...TESTIMONY_TABLE,
  rows: [
    ...TESTIMONY_TABLE.rows,
    ...Array.from({ length: 10 }, (_, i) => ({ id: `more-${i}`, cells: { org: `Bureau ${i}`, appearances: String(i + 1) } })),
  ],
};

const EXPLORER_DATA: DashboardExploreResponse = {
  insightId: 'federal-rulemaking',
  title: 'Search federal rules',
  subtitle: 'OIRA reviews and meetings',
  searchPlaceholder: 'Search rules',
  sourceTable: 'oira_reviews',
  tabs: [
    { id: 'reviews', label: 'Reviews' },
    { id: 'meetings', label: 'Meetings' },
  ],
  activeTab: 'reviews',
  activeFilter: 'all',
  query: '',
  dir: 'desc',
  page: 1,
  pageSize: 10,
  totalRows: 2,
  totalPages: 1,
  columns: [
    { key: 'title', label: 'Rule' },
    { key: 'date', label: 'Date' },
  ],
  rows: [
    { id: '1', cells: { title: 'Clean Water Standard', date: '2026-04-12' } },
    { id: '2', cells: { title: 'Clean Air Standard', date: '2026-02-01' } },
  ],
};

describe('dashboard tables', () => {
  beforeEach(() => {
    installTestDom('http://localhost:3000/#/dashboard/hearings-and-witnesses');
    setPhone(false);
  });

  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    setPhone(false);
    uninstallTestDom();
  });

  it('gives an ordinary table one sort menu on a phone, and the menu sorts it', async () => {
    const { render, fireEvent, screen } = await import('@testing-library/react');
    const { DataTableBlock } = await import('../DataTableBlock');
    setPhone(true);
    const { container } = render(<DataTableBlock section={TOOL_TABLE} />);
    const menus = screen.getAllByRole('combobox');
    assert.equal(menus.length, 1);
    fireEvent.change(menus[0], { target: { value: 'appearances:desc' } });
    const records = [...container.querySelectorAll('[data-phone-record]')].map(
      (el) => el.textContent ?? ''
    );
    assert.match(records[0], /Department of Defense/);
    assert.match(records[2], /Department of Energy/);
  });

  it('shows a short list whole and without tools, with its dates in words', async () => {
    const { render, screen } = await import('@testing-library/react');
    const { DataTableBlock } = await import('../DataTableBlock');
    setPhone(true);
    const columns = [{ key: 'org', label: 'Organization' }, { key: 'day', label: 'Latest', mono: true }];
    const rows = Array.from({ length: 12 }, (_, i) => ({ id: String(i), cells: { org: `Organization ${i}`, day: '2026-12-11' } }));
    const { container } = render(<DataTableBlock section={{ ...TESTIMONY_TABLE, columns, rows }} />);
    assert.equal(container.querySelectorAll('[data-phone-record]').length, 12);
    assert.equal(screen.getAllByText('Dec 11, 2026').length, 12);
    assert.ok(screen.queryByRole('combobox') === null);
    assert.ok(screen.queryByRole('textbox') === null);
    assert.ok(screen.queryByRole('button', { name: /CSV|Show/ }) === null);
  });

  const LONG_TABLE: DataTableSection = {
    ...TESTIMONY_TABLE,
    totalMatches: 164016,
    rows: Array.from({ length: 14 }, (_, i) => ({
      id: String(i),
      cells: { org: `Organization ${i}`, appearances: String(i) },
    })),
  };

  it('lets the browser count the lines of a long text, so that the row stays short', async () => {
    const { render, screen } = await import('@testing-library/react');
    const { DataTableBlock } = await import('../DataTableBlock');
    const title = 'The bureaus seek comment on the accessibility of advanced communications. '.repeat(4).trim();
    const [first] = TESTIMONY_TABLE.columns;
    const rows = [{ id: 'long', cells: { [first.key]: title } }];
    render(<DataTableBlock section={{ ...TESTIMONY_TABLE, rows }} />);
    const text = screen.getByText(title);
    const cell = text.closest('[data-clamp-cell]');
    assert.ok(cell);
    // A flex box counts as one line, however tall, and is never cut.
    for (let el: Element | null = text; el && el !== cell; el = el.parentElement) {
      assert.doesNotMatch(el.className, /\b(?:inline-(?:block|flex|grid)|flex|grid)\b/);
    }
  });

  it('moves focus to the first row that a phone adds', async () => {
    const { render, fireEvent, screen } = await import('@testing-library/react');
    const { DataTableBlock } = await import('../DataTableBlock');
    setPhone(true);
    render(<DataTableBlock section={LONG_TABLE} />);
    fireEvent.click(screen.getByRole('button', { name: /^Show 4 more rows in Organizations named/ }));
    assert.match(document.activeElement?.textContent ?? '', /^Organization 10/);
    fireEvent.click(screen.getByRole('button', { name: /^Show first 10 rows/ }));
    assert.match(document.activeElement?.textContent ?? '', /^Show 4 more rows/);
  });

  it('never presents the loaded rows as all of them, with or without a filter', async () => {
    const { render, fireEvent, screen } = await import('@testing-library/react');
    const { DataTableBlock } = await import('../DataTableBlock');
    render(<DataTableBlock section={LONG_TABLE} />);
    assert.ok(screen.getByText('Showing 14 of 164,016 rows'));
    fireEvent.change(screen.getByLabelText(`Filter ${LONG_TABLE.title}`), { target: { value: 'boeing' } });
    assert.ok(screen.getByText(/^Showing matches from 14 of 164,016 rows\./));
  });

  it('shows the rows when a table arrives with a chart kind the page cannot draw', async () => {
    const { render, screen } = await import('@testing-library/react');
    const { DataTableBlock } = await import('../DataTableBlock');
    render(
      <DataTableBlock
        section={{
          ...TESTIMONY_TABLE,
          visual: { kind: 'range-bar', items: [] } as unknown as TableVisualConfig,
        }}
      />
    );
    assert.ok(screen.getByText('Department of Defense'));
  });

  type LoadCsv = (signal: AbortSignal) => Promise<ExplorerCsv>;
  async function renderFilterBar(
    overrides: { draftQuery?: string; activeFilter?: string; data?: DashboardExploreResponse; hasFiltersActive?: boolean; loadCsv?: LoadCsv } = {}
  ) {
    const rtl = await import('@testing-library/react');
    const { ExplorerFilterBar } = await import('../explorer/ExplorerFilterBar');
    const updates: Partial<ExplorerRequest>[] = [];
    const { unmount } = rtl.render(
      <ExplorerFilterBar
        data={overrides.data ?? EXPLORER_DATA}
        loading={false}
        draftQuery={overrides.draftQuery ?? ''}
        onChangeDraftQuery={() => undefined}
        activeFilter={overrides.activeFilter ?? 'all'}
        activeSort="date"
        activeDir="desc"
        hasFiltersActive={overrides.hasFiltersActive ?? false}
        startIdx={1}
        endIdx={2}
        loadCsv={overrides.loadCsv ?? (async () => ({ filename: 'x.csv', rowCount: 0, csv: '' }))}
        onPushUpdate={(patch) => updates.push(patch)}
      />
    );
    return { ...rtl, updates, unmount };
  }

  it('does not count words that are still being typed as a filter', async () => {
    const { screen } = await renderFilterBar({ draftQuery: 'water' });
    assert.ok(screen.queryByText(/filters? active/) === null);
    assert.ok(screen.queryByRole('button', { name: 'Clear filters' }) === null);
  });

  it('wraps long amber scopeNote caveat banners inside their container without whitespace-nowrap (ss-mr04)', async () => {
    const longScope =
      'USAspending totals for the past 12 months, as listed in our 2026-12-20 data. Subsidiaries are counted under their parent and are not listed on their own.';
    const { screen } = await renderFilterBar({
      data: { ...EXPLORER_DATA, scopeNote: longScope },
    });
    const badge = screen.getByText(longScope).closest('[data-status-tone="warn"]');
    assert.ok(badge, 'expected warn StatusBadge for scopeNote');
    assert.match(badge.className, /\bwhitespace-normal\b/);
    assert.match(badge.className, /\bmax-w-full\b/);
    assert.doesNotMatch(badge.className, /\bwhitespace-nowrap\b/);
  });

  it('shows a filter that came with a link although the short list lacks it', async () => {
    const { screen } = await renderFilterBar({
      activeFilter: 'EPA and its offices',
      hasFiltersActive: true,
      data: { ...EXPLORER_DATA, filterOptions: ['EPA', 'NASA'].map((value) => ({ value, label: value, count: 1 })) },
    });
    assert.equal(screen.getByRole<HTMLSelectElement>('combobox').value, 'EPA and its offices');
  });

  it('counts the search once it has run', async () => {
    const { screen } = await renderFilterBar({
      draftQuery: 'water',
      hasFiltersActive: true,
      data: { ...EXPLORER_DATA, query: 'water' },
    });
    assert.ok(screen.getByText('1 filter active'));
  });

  it('clears the sort when the reader opens another view', async () => {
    const { fireEvent, screen, updates } = await renderFilterBar();
    const meetings = screen.getByRole('button', { name: 'Meetings' });
    assert.equal(meetings.getAttribute('aria-pressed'), 'false');
    fireEvent.click(meetings);
    assert.equal(updates[0].sort, '');
    assert.equal(updates[0].tab, 'meetings');
  });

  it('says why a download failed, and stops one when the reader leaves', async () => {
    const originalError = console.error;
    console.error = () => undefined;
    let signal: AbortSignal | undefined;
    let fail = true;
    const { fireEvent, screen, unmount } = await renderFilterBar({
      loadCsv: (given) => {
        if (fail) return Promise.reject(new TypeError('Failed to fetch'));
        signal = given;
        return new Promise(() => undefined);
      },
    });
    try {
      fireEvent.click(screen.getByRole('button', { name: /CSV/ }));
      assert.doesNotMatch((await screen.findByRole('alert')).textContent ?? '', /Failed to fetch/);
      fail = false;
      fireEvent.click(screen.getByRole('button', { name: /CSV/ }));
      assert.equal(signal?.aborted, false);
      unmount();
      assert.equal(signal?.aborted, true);
    } finally {
      console.error = originalError;
    }
  });

  it('offers sorting in the explorer on a phone', async () => {
    setPhone(true);
    const { fireEvent, screen, updates } = await renderFilterBar();
    const menu = screen.getByRole('combobox', { name: 'Sort Search federal rules' });
    fireEvent.change(menu, { target: { value: 'title:asc' } });
    assert.deepEqual(updates, [{ sort: 'title', dir: 'asc', page: 1 }]);
  });

  async function renderExplorer(data: Partial<DashboardExploreResponse>, status = 200) {
    const rtl = await import('@testing-library/react');
    const { mockJsonResponse } = await import('../../../test/domSetup');
    const { UnifiedLiveExplorerBlock } = await import('../UnifiedLiveExplorerBlock');
    const originalFetch = globalThis.fetch;
    const firstPages = { defaultTab: 'reviews', tabs: { reviews: { ...EXPLORER_DATA, ...data } } };
    globalThis.fetch = (async () => mockJsonResponse(firstPages, status)) as typeof fetch;
    const view = rtl.render(
      <UnifiedLiveExplorerBlock insightId="federal-rulemaking" onExplore={() => undefined} />
    );
    return { ...rtl, ...view, restore: () => (globalThis.fetch = originalFetch) };
  }

  it('does not call a source indexed when the number of rows read is unknown', async () => {
    const { container, screen, restore } = await renderExplorer({ sourceTotalRows: 913479 });
    try {
      await screen.findByText('Clean Water Standard');
      assert.match(container.textContent ?? '', /The source holds 913,479 records/);
      assert.doesNotMatch(container.textContent ?? '', /Searches \d|rows indexed/);
    } finally {
      restore();
    }
  });
});
