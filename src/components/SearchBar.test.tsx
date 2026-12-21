import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { useState } from 'react';
import type { InsightDashboard, TopicLens } from '../types/entities';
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
    taskId: 'budget',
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
    taskId: 'healthcare',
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
    insightIds: ['insight-healthcare-oversight'],
    keywords: ['health', 'healthcare', 'medical', 'drug'],
  },
];

describe('SearchBar keyboard navigation', () => {
  beforeEach(() => {
    installTestDom();
    globalThis.fetch = (async () =>
      mockJsonResponse({ query: '', totalMatches: 0, matches: [] })) as typeof fetch;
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
});
