import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { useState } from 'react';
import { searchAnswer } from '../test/searchAnswer';
import type { InsightDashboard, LiveSearchMatch, MultiCatalogSearchResponse, TopicLens } from '../types/entities';
import {
  installTestDom,
  mockJsonResponse,
  uninstallTestDom,
} from '../test/domSetup';

const originalFetch = globalThis.fetch;

const EMPTY_CHART = {
  id: 'summary-chart',
  title: 'Summary',
  subtitle: 'Sample',
  primarySeriesName: 'Primary',
  unit: 'usd' as const,
  points: [],
};

const SAMPLE_INSIGHTS: InsightDashboard[] = [
  {
    id: 'insight-budget',
    pillar: 'fiscal',
    title: 'Federal Budget & Deficit',
    kicker: 'Spending',
    accentClass: 'text-[#245c3a]',
    cardHeadline: 'FY 2025 federal spending and receipts',
    cardSummary: 'CBO budget outlays, revenue, and interest trend.',
    cardStats: [],
    updatedDate: 'Dec 19, 2026',
    plainSummary: 'Tracks federal spending, receipts, and deficit.',
    whyItMatters: 'Shows federal fiscal trajectory.',
    takeaways: [],
    stafferBrief: 'CBO projections.',
    comparisonChart: EMPTY_CHART,
    relatedRecordIds: [],
    searchKeywords: ['budget', 'deficit', 'spending'],
    dataSource: 'live',
    stats: [],
    tables: [],
    ddkTables: [],
  },
  {
    id: 'insight-healthcare-oversight',
    pillar: 'healthcare',
    title: 'Healthcare & Drug Safety Oversight',
    kicker: 'Healthcare',
    accentClass: 'text-[#245c3a]',
    cardHeadline: 'FDA recalls and HHS rules',
    cardSummary: 'Tracks federal healthcare agencies and safety actions.',
    cardStats: [],
    updatedDate: 'Dec 19, 2026',
    plainSummary: 'Tracks healthcare rulemaking and FDA recalls.',
    whyItMatters: 'Monitors drug and public health regulation.',
    takeaways: [],
    stafferBrief: 'FDA & HHS oversight.',
    comparisonChart: EMPTY_CHART,
    relatedRecordIds: [],
    searchKeywords: ['healthcare', 'fda', 'hhs'],
    dataSource: 'live',
    stats: [],
    tables: [],
    ddkTables: [],
  },
];

const SAMPLE_TOPICS: TopicLens[] = [
  {
    id: 'health',
    name: 'Health',
    subtitle: 'Official CRS policy area covering federal health legislation.',
    keywords: ['health', 'healthcare', 'medical', 'drug'],
  },
];

describe('SearchBar keyboard navigation', () => {
  beforeEach(() => {
    installTestDom();
    globalThis.fetch = (async () =>
      mockJsonResponse(
        searchAnswer({ topics: [{ id: 'health' }], dashboards: [{ id: 'insight-healthcare-oversight' }] })
      )) as typeof fetch;
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('opens suggestions on input, moves focus with ArrowDown/ArrowUp, closes on Escape, and submits on Enter', async () => {
    const { render, fireEvent, screen, waitFor } = await import(
      '@testing-library/react'
    );
    const { SearchBar } = await import('./SearchBar');

    const submitted: string[] = [];
    const selectedInsights: string[] = [];
    const selectedTopics: string[] = [];

    function Harness() {
      const [query, setQuery] = useState('');
      return (
        <SearchBar
          value={query}
          onChange={setQuery}
          onSubmit={(q) => submitted.push(q)}
          onSelectInsight={(ins) => selectedInsights.push(ins.id)}
          onSelectTopic={(t: TopicLens) => selectedTopics.push(t.id)}
          insights={SAMPLE_INSIGHTS}
          topics={SAMPLE_TOPICS}
        />
      );
    }

    render(<Harness />);

    const input = screen.getByRole('combobox', {
      name: /Search public federal records, topics, and dashboards/i,
    });
    assert.equal(input.getAttribute('aria-autocomplete'), 'list');
    assert.equal(input.getAttribute('aria-expanded'), 'false');

    input.focus();
    fireEvent.change(input, { target: { value: 'healthcare' } });

    const listbox = await screen.findByRole('listbox', {
      name: /Search suggestions/i,
    });
    assert.equal(input.getAttribute('aria-expanded'), 'true');
    const options = Array.from(listbox.querySelectorAll<HTMLElement>('[role="option"]'));
    assert.ok(options.length >= 2, 'Expected multiple listbox options');

    // ArrowDown highlights first option via aria-activedescendant while keeping focus in input
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    assert.ok(document.activeElement === input);
    assert.equal(input.getAttribute('aria-activedescendant'), options[0].id);
    assert.equal(options[0].getAttribute('aria-selected'), 'true');

    // ArrowDown moves to second option
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    assert.equal(input.getAttribute('aria-activedescendant'), options[1].id);
    assert.equal(options[1].getAttribute('aria-selected'), 'true');
    assert.equal(options[0].getAttribute('aria-selected'), 'false');

    // ArrowUp moves back to first option
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    assert.equal(input.getAttribute('aria-activedescendant'), options[0].id);

    // Escape closes dropdown, clears active descendant, keeps text & focus
    fireEvent.keyDown(input, { key: 'Escape' });
    await waitFor(() => {
      assert.ok(screen.queryByRole('listbox') === null);
    });
    assert.equal(input.getAttribute('aria-expanded'), 'false');
    assert.equal(input.getAttribute('aria-activedescendant'), null);
    assert.equal((input as HTMLInputElement).value, 'healthcare');
    assert.ok(document.activeElement === input);

    // Submitting form calls onSubmit with current query
    fireEvent.submit(input.closest('form') as HTMLFormElement);
    assert.deepEqual(submitted, ['healthcare']);
    assert.equal(selectedInsights.length, 0);
    assert.equal(selectedTopics.length, 0);

    // Re-open, ArrowDown + Enter selects highlighted option directly
    fireEvent.focus(input);
    const reopened = await screen.findByRole('listbox', { name: /Search suggestions/i });
    assert.ok(reopened);
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    assert.equal(selectedInsights.length + selectedTopics.length, 1);
  });

  const GAO_MATCH: LiveSearchMatch = {
    key: 'GAO-24-106203',
    archetype: 'federal-rule',
    archetypeLabel: 'GAO report',
    engineGroup: 'legal-policy',
    title: 'Healthcare Fraud: Actions Needed',
    subtitle: 'GAO-24-106203',
    catalog: 'spicygov',
    externalUrl: 'https://www.gao.gov/products/gao-24-106203',
    externalLabel: 'GAO.gov',
  };
  const AGENCY_MATCH: LiveSearchMatch = {
    key: 'HHS',
    archetype: 'federal-agency',
    archetypeLabel: 'Federal agency',
    engineGroup: 'organizations',
    title: 'Department of Health and Human Services',
    subtitle: 'Cabinet department',
    catalog: 'spicygov',
  };

  /** Renders the search box with a search that answers only when told to. */
  async function renderWithDelayedSearch(initial = '') {
    const { render, screen } = await import('@testing-library/react');
    const { SearchBar } = await import('./SearchBar');
    const answers = new Map<string, (parts: Partial<MultiCatalogSearchResponse>) => void>();
    globalThis.fetch = ((input: RequestInfo | URL) => {
      const query = new URL(String(input), 'http://localhost').searchParams.get('q') ?? '';
      return new Promise<Response>((resolve) => {
        answers.set(query, (parts) => resolve(mockJsonResponse(searchAnswer({ query, ...parts }))));
      });
    }) as typeof fetch;
    const opened: string[] = [];
    function Harness() {
      const [query, setQuery] = useState(initial);
      return (
        <SearchBar
          value={query}
          onChange={setQuery}
          onSubmit={(q) => opened.push(`search:${q}`)}
          onSelectInsight={(ins) => opened.push(ins.id)}
          onSelectTopic={(t) => opened.push(t.id)}
          onSelectArchetype={(archetype, key) => opened.push(`${archetype}:${key}`)}
          insights={SAMPLE_INSIGHTS}
          topics={SAMPLE_TOPICS}
        />
      );
    }
    render(<Harness />);
    const input = screen.getByRole('combobox') as HTMLInputElement;
    return { screen, input, answers, opened };
  }

  it('lists promoted pages first, then records, then the other pages, and matches nothing itself', async () => {
    const { fireEvent, waitFor } = await import('@testing-library/react');
    const { screen, input, answers, opened } = await renderWithDelayedSearch();
    input.focus();
    fireEvent.change(input, { target: { value: 'healthcare safety' } });
    await waitFor(() => assert.ok(answers.has('healthcare safety')));
    // Both sample dashboards are known here, but only the search says which ones fit
    assert.ok(screen.queryByRole('listbox') === null);
    answers.get('healthcare safety')?.({
      matches: [AGENCY_MATCH],
      topics: [{ id: 'health', promoted: true }],
      dashboards: [{ id: 'insight-budget' }, { id: 'no-such-page' }],
      recognizedFormat: { label: 'test format', value: 'HEALTHCARE' },
    });
    await screen.findByText('Department of Health and Human Services');
    const rows = screen.getAllByRole('option').map((row) => row.textContent ?? '');
    assert.equal(rows.length, 3);
    assert.match(rows[0], /Official CRS policy area/);
    assert.match(rows[1], /Department of Health and Human Services/);
    assert.match(rows[2], /Federal Budget & Deficit/);
    assert.ok(screen.getByText('Detected test format: HEALTHCARE'));

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    assert.deepEqual(opened, ['health']);
  });

  it('Enter on an outside record opens the same address as a click', async () => {
    const { fireEvent, waitFor } = await import('@testing-library/react');
    const { screen, input, answers, opened } = await renderWithDelayedSearch();
    const windowsOpened: string[] = [];
    window.open = ((url: string) => {
      windowsOpened.push(url);
      return null;
    }) as typeof window.open;
    input.focus();
    fireEvent.change(input, { target: { value: 'GAO-24-106203' } });
    await waitFor(() => assert.ok(answers.has('GAO-24-106203')));
    answers.get('GAO-24-106203')?.({ matches: [GAO_MATCH] });
    const link = (await screen.findByText('Healthcare Fraud: Actions Needed')).closest('a');

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    assert.deepEqual(windowsOpened, [link?.getAttribute('href')]);
    assert.deepEqual(opened, []);
  });

  it('never tells screen readers there are no suggestions while the lookup runs', async () => {
    const { fireEvent, waitFor } = await import('@testing-library/react');
    const { screen, input, answers } = await renderWithDelayedSearch();
    const status = () => document.querySelector('[role="status"]')?.textContent;
    input.focus();
    fireEvent.change(input, { target: { value: 'zoning variance' } });
    assert.equal(status(), 'Looking for suggestions.');
    // Nothing to control yet
    assert.equal(input.getAttribute('aria-expanded'), 'false');
    assert.equal(input.getAttribute('aria-controls'), null);

    await waitFor(() => assert.ok(answers.has('zoning variance')));
    answers.get('zoning variance')?.({});
    await waitFor(() =>
      assert.equal(status(), 'No instant suggestions. Press Enter to search all records.')
    );
    assert.ok(screen.queryByRole('listbox') === null);
  });

  it('ignores a late answer to older text', async () => {
    const { fireEvent, waitFor, act } = await import('@testing-library/react');
    const { screen, input, answers } = await renderWithDelayedSearch();
    input.focus();
    fireEvent.change(input, { target: { value: 'older words' } });
    await waitFor(() => assert.ok(answers.has('older words')));
    fireEvent.change(input, { target: { value: 'newer words' } });
    await waitFor(() => assert.ok(answers.has('newer words')));
    await act(async () => {
      answers.get('newer words')?.({ matches: [AGENCY_MATCH] });
      answers.get('older words')?.({ matches: [GAO_MATCH] });
    });
    await screen.findByText('Department of Health and Human Services');
    assert.ok(screen.queryByText('Healthcare Fraud: Actions Needed') === null);
  });

  it('highlights the first row on the first Down Arrow of a closed list', async () => {
    const { fireEvent, waitFor } = await import('@testing-library/react');
    const { screen, input, answers } = await renderWithDelayedSearch();
    input.focus();
    fireEvent.change(input, { target: { value: 'health rules' } });
    await waitFor(() => assert.ok(answers.has('health rules')));
    answers.get('health rules')?.({ matches: [AGENCY_MATCH] });
    await screen.findByRole('listbox');
    fireEvent.keyDown(input, { key: 'Escape' });
    assert.ok(screen.queryByRole('listbox') === null);

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    const listbox = await screen.findByRole('listbox');
    const first = listbox.querySelector('[role="option"]');
    assert.ok(first?.id);
    assert.equal(input.getAttribute('aria-activedescendant'), first?.id);
    assert.equal(input.getAttribute('aria-controls'), listbox.id);
  });
});
