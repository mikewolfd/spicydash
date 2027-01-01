import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { getSourceGuide, SOURCE_GUIDES } from '../../data/sourceRegistry';
import { installTestDom, mockJsonResponse, uninstallTestDom } from '../../test/domSetup';
import type { SourceCoverage, SourceDetailPayload, SourcesPayload } from '../../types/sources';
import type { PageSearchProps } from '../PageToolbar';
import { SourceDetailView } from './SourceDetailView';
import { SourcesIndexView } from './SourcesIndexView';

const SEARCH: PageSearchProps = {
  queryInput: '',
  onQueryChange: () => undefined,
  onSubmitSearch: () => undefined,
  onOpenInsight: () => undefined,
  onOpenTopic: () => undefined,
  onOpenArchetype: () => undefined,
  insights: [],
  topics: [],
};

function coverageOf(id: string): SourceCoverage {
  return {
    id,
    recordCount: 1200,
    dateState: 'dated',
    years: [{ year: 1994, count: 400 }, { year: 2025, count: 500 }, { year: 2026, count: 300 }],
    newest: '2026-12-21',
    unusableDates: 0,
    publishedOn: null,
    newerCopyPublished: true,
  };
}

const INDEX: SourcesPayload = {
  asOf: '2026-12-22',
  updatedDate: 'Dec 22, 2026',
  sources: SOURCE_GUIDES.map((guide) => coverageOf(guide.id)),
};

const DETAIL: SourceDetailPayload = {
  asOf: '2026-12-22',
  updatedDate: 'Dec 22, 2026',
  coverage: coverageOf('federal-register'),
  tables: [{ tableName: 'federal_register_documents', rowCount: 1200, note: 'Daily issues.' }],
};

const originalFetch = globalThis.fetch;

describe('source pages', () => {
  beforeEach(() => {
    installTestDom();
  });
  afterEach(async () => {
    globalThis.fetch = originalFetch;
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('opens with the finding and links every source to its page', async () => {
    globalThis.fetch = (async () => mockJsonResponse(INDEX)) as typeof fetch;
    const { render, screen } = await import('@testing-library/react');
    const { container } = render(<SourcesIndexView {...SEARCH} onGoHome={() => undefined} />);
    await screen.findByText(new RegExp(`^${SOURCE_GUIDES.length} of these ${SOURCE_GUIDES.length} sources`));
    const links = new Set([...container.querySelectorAll('li > a')].map((a) => a.getAttribute('href')));
    assert.deepEqual(SOURCE_GUIDES.filter((g) => !links.has(`#/source/${g.id}`)).map((g) => g.id), []);
    assert.equal(container.querySelectorAll('table').length, 0);
  });

  it('shows the figures, the limits and, one press away, the tables of a source', async () => {
    globalThis.fetch = (async () => mockJsonResponse(DETAIL)) as typeof fetch;
    const { render, screen, fireEvent } = await import('@testing-library/react');
    const guide = getSourceGuide('federal-register');
    assert.ok(guide);
    render(
      <SourceDetailView {...SEARCH} guide={guide} backLabel="Back" onBack={() => undefined} onGoHome={() => undefined} />
    );
    // The limits are written by hand, so they show before any figure has loaded
    assert.ok(screen.getByText(guide.knownLimits[0]));
    await screen.findByText(/^GovData Atlas has 1,200 documents, from 1994 to Dec 21, 2026, but nothing for 1995 to 2024\./);
    assert.ok(screen.getByText('There are no documents for 1995 to 2024.'));
    assert.ok(screen.getByText('Newer copy waiting'));
    assert.ok(!screen.queryByText('federal_register_documents'));
    fireEvent.click(screen.getByRole('button', { name: /Show the data/, expanded: false }));
    assert.ok(screen.getByText('Catalog note: Daily issues.'));
  });

  it('offers a retry when the figures cannot be loaded, and keeps the limits', async () => {
    globalThis.fetch = (async () => mockJsonResponse({ error: 'x', retryable: true }, 503)) as typeof fetch;
    const { render, screen } = await import('@testing-library/react');
    const guide = getSourceGuide('scorecards');
    assert.ok(guide);
    render(
      <SourceDetailView {...SEARCH} guide={guide} backLabel="Back" onBack={() => undefined} onGoHome={() => undefined} />
    );
    await screen.findByText('Could not load the figures for this source');
    assert.ok(screen.getByText(guide.knownLimits[0]));
  });
});
