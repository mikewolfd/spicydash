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
    globalThis.fetch = (() =>
      new Promise<Response>((resolve) => {
        resolveFetch = resolve;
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

    assert.ok(screen.getByText('Loading this federal agency…'));

    resolveFetch(mockJsonResponse(makeSampleDossier()));

    await waitFor(() => {
      assert.ok(screen.getByText('Environmental Protection Agency'));
      assert.ok(screen.getByText('Clean Water Standard'));
    });
  });

  it('shows error state with Retry button and recovers on retry', async () => {
    const { render, fireEvent, screen, waitFor } = await import(
      '@testing-library/react'
    );
    const { LiveArchetypeView } = await import('./LiveArchetypeView');

    let calls = 0;
    globalThis.fetch = (async () => {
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

    assert.ok(await screen.findByText('Could not load this public record'));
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

  it('renders honest empty/notFound notice when no matching record exists', async () => {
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
        })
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
    assert.ok(screen.getByText(/No federal agency record was found for ID “UNKNOWN-AGENCY”/i));
    assert.ok(screen.getByRole('button', { name: /Go to home/i }));
    assert.ok(screen.queryByText('Retry record fetch') === null);
    assert.equal(document.title, 'Record not found · CivicLedger');
  });
});
