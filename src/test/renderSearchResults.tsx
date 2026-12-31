import { afterEach, beforeEach } from 'node:test';
import { useState } from 'react';
import { PUBLISHED_DASHBOARDS } from '../data/dashboardDirectory';
import type { LiveSearchMatch } from '../types/entities';
import { installTestDom, uninstallTestDom } from './domSetup';

export function setupSearchResultsDom() {
  const originalFetch = globalThis.fetch;
  beforeEach(async () => {
    installTestDom();
    // Pages load their code on demand, which can take over a second on a busy machine
    const { configure } = await import('@testing-library/react');
    configure({ asyncUtilTimeout: 5000 });
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });
}

export function makeMatch(index: number, archetypeLabel: string): LiveSearchMatch {
  const isAgency = archetypeLabel === 'Federal agency';
  return {
    key: `${archetypeLabel}-${index}`,
    archetype: isAgency ? 'federal-agency' : 'member-of-congress',
    archetypeLabel,
    engineGroup: isAgency ? 'organizations' : 'people',
    title: `${archetypeLabel} number ${index}`,
    subtitle: 'From the public record',
    catalog: 'spicygov',
  };
}

export async function renderResults(initialQuery: string) {
  const { render, screen } = await import('@testing-library/react');
  const { SearchResultsView } = await import('../components/SearchResultsView');
  function Harness() {
    const [query, setQuery] = useState(initialQuery);
    const [typeFilter, setTypeFilter] = useState('all');
    const [exact, setExact] = useState(false);
    const [limit, setLimit] = useState(18);
    return (
      <SearchResultsView
        query={query}
        typeFilter={typeFilter}
        onChangeTypeFilter={setTypeFilter}
        exactOnly={exact}
        onChangeExactOnly={setExact}
        limit={limit}
        onChangeLimit={setLimit}
        onQueryChange={setQuery}
        onSubmitSearch={setQuery}
        onOpenInsight={() => undefined}
        onOpenTopic={() => undefined}
        onOpenArchetype={() => undefined}
        onReset={() => setQuery('')}
        insights={PUBLISHED_DASHBOARDS}
      />
    );
  }
  render(<Harness />);
  return screen;
}
