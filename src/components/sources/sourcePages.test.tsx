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
    assert.ok(!screen.queryByRole('region', { name: 'Primary sources' }));
    fireEvent.click(screen.getByRole('button', { name: /Show the data/, expanded: false }));
    assert.ok(screen.getByText('Catalog note: Daily issues.'));
  });

  it('keeps rural housing references and dated counts available without live figures', async () => {
    globalThis.fetch = (async () => mockJsonResponse({ error: 'not published' }, 404)) as typeof fetch;
    const { render, screen, within } = await import('@testing-library/react');
    const guide = getSourceGuide('usda-rd-rural-housing');
    assert.ok(guide);
    render(
      <SourceDetailView {...SEARCH} guide={guide} backLabel="Back" onBack={() => undefined} onGoHome={() => undefined} />
    );
    await screen.findByText('Could not load the figures for this source');
    const sources = screen.getByRole('region', { name: 'Primary sources' });
    const links = within(sources).getAllByRole('link');
    assert.deepEqual(links.map((link) => link.getAttribute('href')), [
      'https://www.govinfo.gov/content/pkg/USCODE-2024-title42/html/USCODE-2024-title42-chap8A-subchapIII-sec1485.htm',
      'https://www.sc.egov.usda.gov/data/files/MFH_Section_515/ActiveProjects/USDA-RUR.PDF#page=2',
      'https://www.sc.egov.usda.gov/data/files/MFH/USDA%20Multifamily%20Housing%20Program%20Exit%20Data_Data%20Dictionary-May%202023.pdf#page=2',
    ]);
    for (const link of links) {
      assert.equal(link.getAttribute('target'), '_blank');
      assert.equal(link.getAttribute('rel'), 'noopener noreferrer');
    }
    const [statute, active, exits] = within(sources).getAllByRole('listitem');
    assert.match(statute.textContent ?? '', /42 U\.S\.C\. § 1485\(a\)/);
    assert.match(active.textContent ?? '', /Public Data Dictionary, p\. 2 · April 2016.*December 17, 2026.*12,380.*395,556.*455 Section 514.*309,628.*773.*fewer than 11/);
    assert.match(exits.textContent ?? '', /Program Exit Data Dictionary, p\. 2 · May 2023.*September 30, 2026.*12,372.*1,402.*2026–2030.*2,604.*2031–2035/);
  });

  it('marks pre-1980 sources, styles titles as links, and avoids mislabeling archived Bankruptcy upload dates', async () => {
    const oldCoverage: SourceCoverage = {
      ...coverageOf('bankruptcy-dockets'),
      years: [{ year: 1965, count: 10 }, { year: 2022, count: 500 }],
      newest: '2022-09-19',
      publishedOn: '2027-01-01',
    };
    globalThis.fetch = (async () =>
      mockJsonResponse({
        ...INDEX,
        sources: SOURCE_GUIDES.map((g) => (g.id === 'bankruptcy-dockets' ? oldCoverage : coverageOf(g.id))),
      })) as typeof fetch;
    const { render, screen, cleanup } = await import('@testing-library/react');
    const { container } = render(<SourcesIndexView {...SEARCH} onGoHome={() => undefined} />);
    await screen.findByText('← pre-1980');
    assert.ok(container.querySelector('.sticky.top-0'));
    assert.ok(container.querySelector('a span.text-link.underline'));
    cleanup();

    globalThis.fetch = (async () =>
      mockJsonResponse({ ...DETAIL, coverage: oldCoverage })) as typeof fetch;
    const bankGuide = getSourceGuide('bankruptcy-dockets');
    assert.ok(bankGuide);
    render(
      <SourceDetailView {...SEARCH} guide={bankGuide} backLabel="Back" onBack={() => undefined} onGoHome={() => undefined} />
    );
    await screen.findByText('Catalog archive uploaded');
    assert.ok(!screen.queryByText('Data file published'));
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

  it('registers Treasury OFAC sanctions in #/sources with research-only and privacy limits', () => {
    const ofac = getSourceGuide('ofac-sanctions');
    assert.ok(ofac);
    assert.equal(ofac.records.table, 'ofac_entity_observations');
    assert.equal(ofac.officialUrl, 'https://sanctionssearch.ofac.treas.gov/');
    assert.ok(ofac.knownLimits.some((l) => /research.*only.*not a live compliance/i.test(l)));
    assert.ok(ofac.knownLimits.some((l) => /individual persons.*excluded/i.test(l)));
  });
});
