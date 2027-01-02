import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { ReactElement } from 'react';
import type { LiveArchetypeDossier } from '../../types/entities';
import type { DataTableSection } from '../../types/visualizations';
import type { GraphEdgeRecord } from '../../types/graph';
import { groupProfileRelationships } from '../../utils/relationshipGrouping';
import { installTestDom, uninstallTestDom } from '../../test/domSetup';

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

async function renderNode(ui: ReactElement) {
  const rtl = await import('@testing-library/react');
  return { ...rtl, ...rtl.render(ui) };
}

const COMPANY: LiveArchetypeDossier = {
  archetype: 'corporate-family',
  archetypeLabel: 'Company',
  engineGroup: 'organizations',
  key: 'org:record-one',
  title: 'Example Holdings',
  subtitle: '',
  catalogSources: [],
  servingTable: 'org_entities',
  rollupMode: 'legal',
  supportsParentRollup: true,
  conflictCount: 0,
  plainSummary: 'Sample company.',
  whyItMatters: '',
  identifiers: [],
  stats: [],
  relationships: [],
  tables: [],
  ddkTables: [],
};

function reviews(count: number, totalMatches?: number): DataTableSection {
  return {
    id: 'agency-reviews',
    title: 'Regulatory reviews',
    subtitle: 'Reviews by date',
    totalMatches,
    columns: [
      { key: 'title', label: 'Rule' },
      { key: 'days', label: 'Days', align: 'right' },
    ],
    rows: Array.from({ length: count }, (_, i) => ({
      id: `r${i}`,
      cells: { title: `Rule ${i}`, days: String(i * 400).replace(/(\d)(\d{3})$/, '$1,$2') },
    })),
  };
}

function edge(id: string, overrides: Partial<GraphEdgeRecord> = {}): GraphEdgeRecord {
  return {
    key: id,
    relationshipType: 'former_official_of',
    subjectId: 'person:1',
    subjectLabel: 'Jane Doe',
    subjectKind: 'person',
    objectId: COMPANY.key,
    objectLabel: COMPANY.title,
    objectKind: 'organization',
    validFrom: '2020-01-01',
    conflict: false,
    sourceCatalog: 'sample',
    ...overrides,
  };
}

beforeEach(() => {
  installTestDom('http://localhost:3000/#/entity/corporate-family/org%3Arecord-one');
  setPhone(false);
});

afterEach(async () => {
  const { cleanup } = await import('@testing-library/react');
  cleanup();
  setPhone(false);
  uninstallTestDom();
});

describe('tables on a record page', () => {
  it('sorts by a column of numbers and offers CSV', async () => {
    const { DossierEvidenceTable } = await import('./DossierEvidenceTable');
    const { container, screen, fireEvent } = await renderNode(
      <DossierEvidenceTable tbl={reviews(19)} />
    );
    fireEvent.click(screen.getByRole('button', { name: /^Days/ }));
    const first = container.querySelector('tbody tr')?.textContent ?? '';
    assert.match(first, /Rule 18.*7,200/);
    assert.ok(screen.getByRole('button', { name: 'Download loaded rows for Regulatory reviews as CSV' }));
  });

  it('states loaded and total rows on a collapsed table and avoids Show 0 rows when no preview rows are loaded', async () => {
    const { DossierEvidenceTable } = await import('./DossierEvidenceTable');
    const { screen, rerender } = await renderNode(
      <DossierEvidenceTable tbl={reviews(100, 163)} defaultCollapsed />
    );
    assert.ok(screen.getByText('100 of 163 rows loaded'));
    assert.ok(screen.getByRole('button', { name: 'Show 100 rows of Regulatory reviews' }));

    rerender(<DossierEvidenceTable tbl={reviews(0, 454)} defaultCollapsed />);
    assert.ok(screen.getByText(/454 records on file — individual rows are not loaded in this preview/));
    assert.ok(screen.getByRole('button', { name: 'Show details of Regulatory reviews' }));
    assert.ok(screen.queryByText(/Show 0 rows/i) === null);
  });

  it('moves focus to the table that opens, then to the first row that is added', async () => {
    const { DossierEvidenceTable } = await import('./DossierEvidenceTable');
    const { screen, fireEvent } = await renderNode(
      <DossierEvidenceTable tbl={reviews(19)} defaultCollapsed />
    );
    fireEvent.click(screen.getByRole('button', { name: /^Show 19 rows/ }));
    assert.equal(document.activeElement?.id, 'agency-reviews');
    fireEvent.click(screen.getByRole('button', { name: /^Show 14 more rows/ }));
    assert.match(document.activeElement?.textContent ?? '', /^Rule 5/);
    fireEvent.click(screen.getByRole('button', { name: /^Show first 5 rows/ }));
    assert.match(document.activeElement?.textContent ?? '', /^Show 14 more rows/);
  });

  it('says that a filter searched only part of the rows', async () => {
    const { DossierEvidenceTable } = await import('./DossierEvidenceTable');
    const filterFor = 'Filter Regulatory reviews';
    const { container, screen, fireEvent, rerender } = await renderNode(
      <DossierEvidenceTable tbl={reviews(80, 2435)} />
    );
    assert.doesNotMatch(container.textContent ?? '', /Showing matches from/);
    fireEvent.change(screen.getByLabelText(filterFor), { target: { value: 'tips' } });
    assert.ok(screen.getByText('Showing 0 of 0 matching rows (80 searched)'));
    assert.ok(screen.getByText(/^Showing matches from 80 of 2,435 rows\. A missing match here does not confirm/));

    rerender(<DossierEvidenceTable tbl={reviews(80)} />);
    assert.ok(screen.getByText('Showing 0 of 0 matching rows (80 searched)'));
    assert.doesNotMatch(container.textContent ?? '', /Showing matches from/);
  });

  it('links to every record when the server gives a page that lists them', async () => {
    const { DossierEvidenceTable } = await import('./DossierEvidenceTable');
    const destination = {
      kind: 'dashboard' as const, insightId: 'federal-rulemaking', explorer: { tab: 'reviews', filter: 'EPA and its offices' },
    };
    const { screen } = await renderNode(
      <DossierEvidenceTable tbl={{ ...reviews(100, 163), allRows: { destination, text: 'See all 240 reviews' } }} />
    );
    const href = screen.getByRole('link', { name: /See all 240 reviews/ }).getAttribute('href') ?? '';
    assert.match(href, /federal-rulemaking/);
    assert.match(decodeURIComponent(href.replaceAll('+', ' ')), /EPA and its offices/);
  });

  it('ignores a filter in the address when the table is too short for a filter box', async () => {
    const { makeWidgetParamPrefix } = await import('../../hooks/useUrlWidgetParams');
    window.location.hash = `#/entity/x/y?${makeWidgetParamPrefix('agency-reviews', 'tb')}f=nothing`;
    const { DossierEvidenceTable } = await import('./DossierEvidenceTable');
    const { screen } = await renderNode(<DossierEvidenceTable tbl={reviews(12)} />);
    assert.ok(screen.queryByText(/^See all/) === null);
    assert.ok(screen.getByText('Rule 11'));
    assert.ok(screen.queryByRole('button', { name: /CSV|Show/ }) === null);
    assert.ok(screen.queryByText('1 filter active') === null);
  });
});

describe('header, history and tiles', () => {
  async function renderHeader(parentOrg: LiveArchetypeDossier['parentOrg']) {
    const { DossierHeader } = await import('./DossierHeader');
    return renderNode(
      <DossierHeader archetype="corporate-family" opening={COMPANY} dossier={{ ...COMPANY, parentOrg }} lead={null} />
    );
  }

  it('never says a top-level company is linked to itself', async () => {
    const { container } = await renderHeader({ id: COMPANY.key, name: COMPANY.title, subsidiaryCount: 4 });
    const text = container.textContent ?? '';
    assert.match(text, /Ultimate parent of 4 linked subsidiaries/);
    assert.doesNotMatch(text, /Linked to ultimate parent/);
  });

  it('says nothing about a parent record that has no subsidiaries and is this record', async () => {
    const { container } = await renderHeader({ id: COMPANY.key, name: 'EXAMPLE HOLDINGS', subsidiaryCount: 0 });
    assert.doesNotMatch(container.textContent ?? '', /0 linked/);
  });

  it('opens the exact company in Entities in the same tab and skips unrecognized IDs', async () => {
    const { DossierLead } = await import('./DossierLead');
    const lead = (facts: Partial<LiveArchetypeDossier>) => (
      <DossierLead archetype="corporate-family" dossier={{ ...COMPANY, ...facts }} />
    );
    const view = await renderNode(lead({}));
    const destination = () => {
      const link = view.getByRole('link', { name: 'Open in Connections' });
      assert.ok(!link.hasAttribute('target'));
      return link.getAttribute('href');
    };
    assert.equal(destination(), '#/entities/org%3Arecord-one');
    view.rerender(lead({ entityId: 'org:canonical', graphNodeId: 'org:node' }));
    assert.equal(destination(), '#/entities/org%3Acanonical');
    view.rerender(lead({ key: 'local-only', graphNodeId: 'org:node' }));
    assert.equal(destination(), '#/entities/org%3Anode');
    view.rerender(lead({ key: 'local-only', entityId: 'org:../path' }));
    assert.ok(!view.queryByRole('link', { name: 'Open in Connections' }));
  });

  it('offers witness verification only when a dossier identifies a graph record', async () => {
    const { DossierSources } = await import('./DossierSources');
    const dossier = { ...COMPANY, key: 'agency-report', graphNodeId: undefined };
    const { container, rerender } = await renderNode(<DossierSources dossier={dossier} />);
    assert.match(container.textContent ?? '', /Copy citation/);
    assert.doesNotMatch(container.textContent ?? '', /Verify & Cite/);
    rerender(<DossierSources dossier={{ ...dossier, graphNodeId: 'org:example' }} />);
    assert.match(container.textContent ?? '', /Verify & Cite/);
  });

  it('derives corporate citation source attribution dynamically from present sections instead of hardcoding Medicare or SAM.gov (ss-mr04)', async () => {
    const { citedSourceOfDossier } = await import('../../utils/citation');
    const eliLillyLike: LiveArchetypeDossier = {
      ...COMPANY,
      archetype: 'corporate-family',
      servingTable: 'spicyentities.projected_relationships',
      identifiers: [{ label: 'SEC CIK', value: '0000059478', system: 'sec_cik' }],
      tables: [
        { id: 't1', title: 'SEC filings', subtitle: '', sourceTable: 'sec_filings', columns: [], rows: [{ id: '1', cells: {} }] },
        { id: 't2', title: 'Lobbying', subtitle: '', sourceTable: 'lobbying_quarterly_profiles', columns: [], rows: [{ id: '2', cells: {} }] },
        { id: 't3', title: 'OIRA meetings', subtitle: '', sourceTable: 'oira_meetings', columns: [], rows: [{ id: '3', cells: {} }] },
      ],
      ddkTables: [
        { tableName: 'spicyentities.projected_relationships', plainRole: 'Graph', filterHint: '' },
        { tableName: 'fec_contribution_profiles', plainRole: 'FEC', filterHint: '' },
      ],
      relationships: [],
    };
    const cited = citedSourceOfDossier(eliLillyLike);
    assert.ok(cited);
    assert.match(cited.publisher, /SEC/);
    assert.match(cited.publisher, /Senate LDA/);
    assert.match(cited.publisher, /OIRA/);
    assert.match(cited.publisher, /FEC/);
    assert.doesNotMatch(cited.publisher, /Medicare|SAM\.gov/);

    const bareCorporate = citedSourceOfDossier({
      ...COMPANY,
      archetype: 'corporate-family',
      servingTable: 'spicyentities.projected_relationships',
      identifiers: [],
      tables: [],
      ddkTables: [{ tableName: 'spicyentities.projected_relationships', plainRole: 'Graph', filterHint: '' }],
      relationships: [],
    });
    assert.equal(bareCorporate?.publisher, 'Public federal records, matched by GovData Atlas');
  });

  it('places CRS PDF and Congress.gov CTAs above the summary and clamps long summaries behind a toggle (ss-tdmy)', async () => {
    const { DossierLead } = await import('./DossierLead');
    const longSummary = [
      'First paragraph explaining the statutory framework in detail. '.repeat(6).trim(),
      'Second paragraph analyzing agency rulemaking procedures. '.repeat(6).trim(),
      'Third paragraph covering recent congressional oversight and funding options.',
    ].join('\n\n');
    const crsDossier: LiveArchetypeDossier = {
      ...COMPANY,
      archetype: 'crs-report',
      key: 'R47682',
      title: 'Example CRS Report',
      plainSummary: longSummary,
      inConnectionGraph: false,
      externalLinks: [
        { label: 'Download official CRS PDF', url: 'https://www.congress.gov/crs.pdf', primary: true },
        { label: 'Read on Congress.gov', url: 'https://www.congress.gov/crs-product/R47682' },
      ],
    };
    const { container, fireEvent, screen } = await renderNode(
      <DossierLead archetype="crs-report" dossier={crsDossier} />
    );
    const pdfLink = screen.getByRole('link', { name: /Download official CRS PDF/ });
    const summaryBlock = container.querySelector('[data-lead-insight="true"]');
    assert.ok(summaryBlock);
    assert.ok(
      Boolean(pdfLink.compareDocumentPosition(summaryBlock) & Node.DOCUMENT_POSITION_FOLLOWING),
      'CRS PDF CTA must appear above the summary text'
    );
    assert.ok(screen.queryByText(/Third paragraph covering/) === null);
    fireEvent.click(screen.getByRole('button', { name: 'Read full summary' }));
    assert.ok(screen.getByText(/Third paragraph covering/));
  });

  it('says what day the data is from, unless a banner gives the date of saved data', async () => {
    const { DossierSources } = await import('./DossierSources');
    const sources = async (facts: Partial<LiveArchetypeDossier>) => {
      const { container, unmount } = await renderNode(
        <DossierSources dossier={{ ...COMPANY, ...facts }} />
      );
      const text = container.textContent ?? '';
      unmount();
      return text;
    };
    assert.match(await sources({ dataDate: 'Dec 20, 2026' }), /Site data refreshed Dec 20, 2026/);
    assert.doesNotMatch(await sources({}), /Site data refreshed/);
    const staleData = { stale: true as const, asOf: '2026-12-19', sources: ['Companies'] };
    assert.doesNotMatch(await sources({ dataDate: 'Dec 20, 2026', staleData }), /Site data refreshed/);
  });

  it('labels only the latest reorganization as current', async () => {
    const { DossierLineageSection } = await import('./DossierLineageAndPaths');
    const { screen } = await renderNode(
      <DossierLineageSection
        stages={[
          { label: 'A → B', date: '1996-01-01', status: 'current' },
          { label: 'C → B', date: '2004-05-01', status: 'current' },
        ]}
      />
    );
    assert.equal(screen.getAllByText('Current').length, 1);
    assert.equal(screen.getAllByText('Completed').length, 1);
  });

  it('keeps the full page address on a figure tile', async () => {
    const { DossierStatsStrip } = await import('./DossierStatsStrip');
    const { container } = await renderNode(
      <DossierStatsStrip
        dossier={{
          ...COMPANY,
          stats: [
            { label: 'Current directors', value: '9', plainNote: '', stafferNote: '', targetSectionId: 'profile-relationships' },
          ],
        }}
        dataDateLabel="As of Dec 1, 2026"
        onJumpToRelationships={() => undefined}
      />
    );
    assert.match(container.querySelector('a')?.getAttribute('href') ?? '', /^#\/entity\/corporate-family\//);
    // The page says its date once, not on every tile.
    assert.doesNotMatch(container.textContent ?? '', /Dec 1, 2026/);
  });
});

describe('connected people and organizations', () => {
  async function renderSection(
    overrides: {
      edges?: GraphEdgeRecord[];
      relSearchText?: string;
      withPage?: boolean;
      expanded?: boolean;
    } = {}
  ) {
    const { DossierRelationshipsSection } = await import('./DossierRelationshipsSection');
    const edges = overrides.edges ?? [edge('1')];
    const groups = groupProfileRelationships(edges, { dossierKey: COMPANY.key });
    return renderNode(
      <DossierRelationshipsSection
        dossier={{ ...COMPANY, relationships: edges }}
        relPageData={
          overrides.withPage
            ? {
                key: COMPANY.key,
                title: COMPANY.title,
                totalRelationships: 725,
                filteredTotal: 725,
                connectionTotal: 698,
                firstRecord: 1,
                lastRecord: 41,
                page: 1,
                pageSize: 25,
                totalPages: 29,
                query: '',
                roleFilter: 'all',
                roleCounts: [],
                relationships: edges,
                destinations: {},
              }
            : null
        }
        relLoading={false}
        relError={overrides.withPage ? null : 'Connected records are unavailable.'}
        activeRoleFilter="all"
        relSearchText={overrides.relSearchText ?? ''}
        relSubmittedQuery=""
        roleFilterOptions={[]}
        mergedDestinations={{}}
        groupedRelationships={groups}
        expandedRelGroups={overrides.expanded ? { [groups[0].groupKey]: true } : {}}
        onSearchTextChange={() => undefined}
        onSubmitSearch={() => undefined}
        onResetFilters={() => undefined}
        onSelectRole={() => undefined}
        onToggleGroup={() => undefined}
        onPageChange={() => undefined}
      />
    );
  }

  it('counts connection records in the header and people in the expand button', async () => {
    const edges = Array.from({ length: 8 }, (_, i) =>
      edge(`e${i}`, { subjectId: `person:${i}`, subjectLabel: `Person Number${i}` })
    );
    const { screen } = await renderSection({ edges, withPage: true });
    assert.ok(screen.getByText('Showing 1–41 of 725 connection records'));
    assert.ok(screen.getByRole('button', { name: 'Show 2 more people and organizations' }));
    // Pages hold whole people and organizations, so nobody is split over two of them.
    assert.ok(screen.getByText(/698 people and organizations, 725 connection records/));
    assert.ok(screen.queryByText(/listed on each/) === null);
  });

  it('moves focus to the first person that is added', async () => {
    const edges = Array.from({ length: 8 }, (_, i) =>
      edge(`e${i}`, { subjectId: `person:${i}`, subjectLabel: `Person Number${i}` })
    );
    const { container, screen, fireEvent } = await renderSection({ edges, withPage: true });
    const before = container.querySelectorAll('tbody tr').length;
    fireEvent.click(screen.getByRole('button', { name: /^Show 2 more/ }));
    assert.ok(document.activeElement === container.querySelectorAll('tbody tr')[before]);
    fireEvent.click(screen.getByRole('button', { name: 'Show first 6 people and organizations' }));
    assert.match(document.activeElement?.textContent ?? '', /^Show 2 more/);
  });

  it('does not present the preview length as the total when the full list fails', async () => {
    const { screen } = await renderSection({
      edges: Array.from({ length: 40 }, (_, i) => edge(`e${i}`)),
    });
    assert.ok(screen.getByText('Showing the first 40 connection records (full count unavailable)'));
  });

  it('does not count unsent search words as a filter', async () => {
    const { screen } = await renderSection({ relSearchText: 'smith', withPage: true });
    assert.ok(screen.queryByText(/filters? active/) === null);
  });

  it('dates a single record like any other, and never reads a filing date as a start', async () => {
    const { container } = await renderSection({
      edges: [
        edge('d', { relationshipType: 'director_of', validFrom: '2025-11-13', validThrough: '2025-11-13', isCurrent: true, datePrecision: 'exact_day' }),
      ],
      withPage: true,
    });
    const row = container.querySelector('tbody tr')?.textContent ?? '';
    assert.match(row, /Filed Nov 13, 2025/);
    assert.doesNotMatch(row, /since|2025-11-13/i);
  });

  it('names the records button with the words it shows', async () => {
    const { screen } = await renderSection({ edges: [edge('1'), edge('2', { validFrom: '2015-01-01' })], withPage: true });
    assert.ok(screen.getByRole('button', { name: /^2 records for / }));
  });

  it('never prints the placeholder word "Recorded" as a role detail', async () => {
    const { container } = await renderSection({ withPage: true });
    assert.doesNotMatch(container.querySelector('tbody')?.textContent ?? '', /Recorded/);
  });

  it('shows repeats, disagreements and the source on a phone', async () => {
    setPhone(true);
    const { container } = await renderSection({
      edges: [edge('1'), edge('2', { conflict: true }), edge('3', { validFrom: '2015-01-01' })],
      withPage: true,
      expanded: true,
    });
    const text = container.querySelector('[data-phone-record]')?.textContent ?? '';
    assert.match(text, /via /);
    const history = container.querySelector('[id^="rel-group-card-panel"]')?.textContent ?? '';
    assert.match(history, /×2/);
    assert.match(history, /Source disagreement/);
  });
});
