import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { LiveArchetypeDossier } from '../types/entities';
import {
  installTestDom,
  mockJsonResponse,
  uninstallTestDom,
} from '../test/domSetup';

const originalFetch = globalThis.fetch;

function makeSampleDossier(
  overrides: Partial<LiveArchetypeDossier> = {}
): LiveArchetypeDossier {
  return {
    archetype: 'federal-agency',
    archetypeLabel: 'Federal Agency',
    engineGroup: 'organizations',
    key: 'EPA',
    title: 'Environmental Protection Agency',
    subtitle: 'Independent federal environmental regulator',
    catalogSources: ['spicygov'],
    servingTable: 'federal_register_rules',
    rollupMode: 'legal',
    supportsParentRollup: false,
    conflictCount: 0,
    plainSummary: 'Oversees Clean Air Act and Clean Water Act enforcement.',
    whyItMatters: 'Regulates national air and water standards.',
    identifiers: [{ label: 'Agency Code', value: 'EPA' }],
    stats: [
      {
        label: 'Active Rules',
        value: '142',
        plainNote: 'Published rules',
        stafferNote: 'Federal Register',
      },
    ],
    relationships: [],
    tables: [
      {
        id: 'agency-rules',
        title: 'Recent Agency Rules',
        subtitle: 'Published Federal Register actions',
        columns: [
          { key: 'title', label: 'Rule Title' },
          { key: 'date', label: 'Published' },
        ],
        rows: [
          {
            id: 'rule-1',
            cells: { title: 'Clean Water Standard', date: '2026-04-12' },
          },
        ],
      },
    ],
    ddkTables: [
      {
        tableName: 'federal_register_rules',
        plainRole: 'Federal Register rule documents',
        filterHint: "agency = 'EPA'",
      },
    ],
    inConnectionGraph: false,
    ...overrides,
  };
}

describe('LiveArchetypeView states', () => {
  beforeEach(() => {
    installTestDom();
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('shows loading state while fetch is pending, then renders success dossier', async () => {
    const { render, screen, waitFor } = await import('@testing-library/react');
    const { LiveArchetypeView } = await import('./LiveArchetypeView');

    let resolveFetch!: (response: Response) => void;
    globalThis.fetch = ((url: string) =>
      url.includes('/records/')
        ? new Promise<Response>((resolve) => {
            resolveFetch = resolve;
          })
        : Promise.resolve(mockJsonResponse({ error: 'not used' }, 404))) as typeof fetch;

    render(
      <LiveArchetypeView
        archetype="federal-agency"
        entityKey="EPA"
        onBack={() => undefined}
        backLabel="Back to home"
        onOpenArchetype={() => undefined}
      />
    );

    assert.ok(screen.getByText('Loading this federal agency…'));

    await waitFor(() => assert.ok(resolveFetch));
    resolveFetch(mockJsonResponse(makeSampleDossier()));

    await waitFor(() => {
      assert.ok(screen.getByText('Environmental Protection Agency'));
      assert.ok(screen.getByText('Clean Water Standard'));
    });
  });

  it('says what the record is before it offers actions', async () => {
    const { render, screen } = await import('@testing-library/react');
    const { LiveArchetypeView } = await import('./LiveArchetypeView');
    globalThis.fetch = (async () => mockJsonResponse(makeSampleDossier())) as typeof fetch;
    render(
      <LiveArchetypeView
        archetype="federal-agency"
        entityKey="EPA"
        onBack={() => undefined}
        backLabel="Back to home"
        onOpenArchetype={() => undefined}
        onOpenCatalogDrawer={() => undefined}
      />
    );
    const summary = await screen.findByText(/Oversees Clean Air Act/);
    assert.ok(summary.closest('[data-lead-insight="true"]'));
    const actions = Array.from(document.querySelectorAll('[data-primary-action="true"]'));
    assert.equal(actions.length, 1);
    assert.ok(summary.compareDocumentPosition(actions[0]) & Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('shows error state with Retry button and recovers on retry', async () => {
    const { render, fireEvent, screen, waitFor } = await import(
      '@testing-library/react'
    );
    const { LiveArchetypeView } = await import('./LiveArchetypeView');

    let calls = 0;
    globalThis.fetch = (async (url: string) => {
      if (!url.includes('/records/')) return mockJsonResponse({ error: 'not used' }, 404);
      calls += 1;
      if (calls === 1) {
        return mockJsonResponse({ error: 'Upstream catalog timeout' }, 504);
      }
      return mockJsonResponse(makeSampleDossier());
    }) as typeof fetch;

    render(
      <LiveArchetypeView
        archetype="federal-agency"
        entityKey="EPA"
        onBack={() => undefined}
        backLabel="Back to home"
        onOpenArchetype={() => undefined}
      />
    );

    assert.ok(await screen.findByText('Could not load this federal agency'));
    fireEvent.click(
      screen.getByRole('button', { name: /Retry record fetch/i })
    );

    await waitFor(() => {
      assert.ok(screen.getByText('Environmental Protection Agency'));
    });
    assert.equal(calls, 2);
  });

  it('renders StaleDataBanner when dossier carries staleData metadata', async () => {
    const { render, screen } = await import('@testing-library/react');
    const { LiveArchetypeView } = await import('./LiveArchetypeView');

    globalThis.fetch = (async () =>
      mockJsonResponse(
        makeSampleDossier({
          staleData: {
            stale: true,
            asOf: '2026-09-14T12:00:00.000Z',
            sources: ['Agency Activity'],
          },
        })
      )) as typeof fetch;

    render(
      <LiveArchetypeView
        archetype="federal-agency"
        entityKey="EPA"
        onBack={() => undefined}
        backLabel="Back to home"
        onOpenArchetype={() => undefined}
      />
    );

    const bannerText = await screen.findByText(/Showing cached catalog data as of Sep 14, 2026/);
    const banner = bannerText.closest('[role="status"]');
    assert.ok(banner);
    assert.match(banner.textContent ?? '', /Agency Activity/);
    assert.match(
      banner.textContent ?? '',
      /displayed records reflect the last successful load/
    );
  });

  it('says a missing record is missing, for the 404 the server sends', async () => {
    const { render, screen } = await import('@testing-library/react');
    const { LiveArchetypeView } = await import('./LiveArchetypeView');

    globalThis.fetch = (async () =>
      mockJsonResponse(
        makeSampleDossier({
          key: 'UNKNOWN-AGENCY',
          title: 'UNKNOWN-AGENCY',
          notFound: true,
          stats: [],
          tables: [],
          relationships: [],
        }),
        404
      )) as typeof fetch;

    render(
      <LiveArchetypeView
        archetype="federal-agency"
        entityKey="UNKNOWN-AGENCY"
        onBack={() => undefined}
        backLabel="Back to home"
        onOpenArchetype={() => undefined}
      />
    );

    assert.ok(await screen.findByRole('heading', { level: 1, name: /Record not found/i }));
    assert.ok(screen.getByText(/We could not find this federal agency on GovData Atlas/i));
    assert.ok(screen.getByRole('button', { name: /Go to home/i }));
    assert.ok(screen.queryByText('Retry record fetch') === null);
    assert.equal(document.title, 'Record not found · GovData Atlas');
  });

  function makeTable(id: string, title: string, sourceTable: string) {
    return {
      id,
      title,
      subtitle: '',
      sourceTable,
      columns: [{ key: 'title', label: 'Title' }],
      rows: [{ id: `${id}-1`, cells: { title: `${title} row` } }],
    };
  }

  async function renderProfile(dossier: LiveArchetypeDossier) {
    const { render, screen } = await import('@testing-library/react');
    const { LiveArchetypeView } = await import('./LiveArchetypeView');
    globalThis.fetch = (async () => mockJsonResponse(dossier)) as typeof fetch;
    render(
      <LiveArchetypeView
        archetype="federal-agency"
        entityKey="EPA"
        onBack={() => undefined}
        backLabel="Back to home"
        onOpenArchetype={() => undefined}
      />
    );
    await screen.findByRole('heading', { name: dossier.tables[0].title });
    return screen;
  }

  it('dates a table only by its own source, never by the date of the connection records', async () => {
    const screen = await renderProfile(
      makeSampleDossier({
        asOfDate: '2026-11-22',
        tables: [
          makeTable('agency-rules', 'Recent rules', 'federal_register_documents'),
          makeTable('agency-ties', 'Listed ties', 'spicyentities.projected_relationships'),
        ],
      })
    );
    const card = (title: string) => screen.getByRole('heading', { name: title }).closest('#agency-rules, #agency-ties');
    assert.doesNotMatch(card('Recent rules')?.textContent ?? '', /As of/);
    assert.match(card('Listed ties')?.textContent ?? '', /As of Nov 22, 2026/);
  });

  it('writes the date of saved data the way people read it', async () => {
    const screen = await renderProfile(
      makeSampleDossier({
        staleData: { stale: true, asOf: '2026-09-14T12:00:00.000Z', sources: ['Agency Activity'] },
      })
    );
    assert.ok(screen.getAllByText(/Saved data from Sep 14, 2026/).length > 0);
    assert.ok(screen.queryByText(/2026-09-14T12/) === null);
  });

  it('opens only the section chosen in the section list', async () => {
    const { fireEvent, within } = await import('@testing-library/react');
    const screen = await renderProfile(
      makeSampleDossier({
        tables: ['Rules', 'Audits', 'Leases', 'Meetings', 'Awards'].map((title) =>
          makeTable(title.toLowerCase(), title, 'gao_reports')
        ),
      })
    );
    assert.ok(screen.queryByText('Leases row') === null);
    const contents = screen.getByRole('navigation', { name: 'On this page' });
    fireEvent.click(within(contents).getByRole('button', { name: 'Leases' }));
    assert.ok(screen.getByText('Leases row'));
    assert.ok(screen.queryByText('Meetings row') === null);
  });

  it('labels connection counts as loaded when the full list cannot be read', async () => {
    const { render, screen } = await import('@testing-library/react');
    const { LiveArchetypeView } = await import('./LiveArchetypeView');
    const edge = (id: string, relationshipType: string) => ({
      id,
      subjectId: `person:${id}`,
      subjectLabel: `Person ${id}`,
      subjectKind: 'person',
      relationshipType,
      objectId: 'EPA',
      objectLabel: 'Environmental Protection Agency',
      objectKind: 'organization',
    });
    globalThis.fetch = (async (input: RequestInfo | URL) =>
      String(input).includes('/relationships')
        ? mockJsonResponse({ error: 'unavailable' }, 503)
        : mockJsonResponse({
            ...makeSampleDossier(),
            relationships: [edge('1', 'director_of'), edge('2', 'director_of'), edge('3', 'officer_of')],
          })) as typeof fetch;
    render(
      <LiveArchetypeView
        archetype="federal-agency"
        entityKey="EPA"
        onBack={() => undefined}
        backLabel="Back to home"
        onOpenArchetype={() => undefined}
      />
    );
    assert.ok(await screen.findByText('Could not update connected records'));
    const chips = Array.from(
      screen.getByRole('group', { name: 'Filter relationships by type' }).querySelectorAll('button')
    ).map((button) => button.textContent ?? '');
    assert.equal(chips.length, 3);
    assert.ok(chips.every((chip) => /loaded/.test(chip)), chips.join(' | '));
  });
});
