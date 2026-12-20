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
        />
      );
    }

    render(<Harness />);

    const input = screen.getByRole('textbox', {
      name: /Search public federal records, topics, and dashboards/i,
    });

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'healthcare' } });

    const dropdown = await screen.findByRole('group', {
      name: /Matching public records, topics, and dashboards/i,
    });
    const optionButtons = Array.from(
      dropdown.querySelectorAll<HTMLElement>('a,button')
    );
    assert.ok(optionButtons.length >= 2, 'Expected multiple dropdown options');

    // ArrowDown moves focus from input to first suggestion item
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    assert.equal(document.activeElement, optionButtons[0]);

    // ArrowDown again moves focus to second item
    fireEvent.keyDown(optionButtons[0], { key: 'ArrowDown' });
    assert.equal(document.activeElement, optionButtons[1]);

    // ArrowUp moves focus back to first item
    fireEvent.keyDown(optionButtons[1], { key: 'ArrowUp' });
    assert.equal(document.activeElement, optionButtons[0]);

    // ArrowUp from first item returns focus to input
    fireEvent.keyDown(optionButtons[0], { key: 'ArrowUp' });
    assert.equal(document.activeElement, input);

    // ArrowDown then Escape closes dropdown and returns focus to input
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    assert.equal(document.activeElement, optionButtons[0]);
    fireEvent.keyDown(optionButtons[0], { key: 'Escape' });
    await waitFor(() => {
      assert.equal(
        screen.queryByRole('group', {
          name: /Matching public records, topics, and dashboards/i,
        }),
        null
      );
    });
    assert.equal(document.activeElement, input);

    // Submitting form calls onSubmit with current query
    fireEvent.submit(input.closest('form') as HTMLFormElement);
    assert.deepEqual(submitted, ['healthcare']);
    assert.equal(selectedInsights.length, 0);
    assert.equal(selectedTopics.length, 0);
  });
});
