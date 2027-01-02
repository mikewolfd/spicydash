import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  installTestDom,
  mockJsonResponse,
  uninstallTestDom,
} from '../test/domSetup';

const originalFetch = globalThis.fetch;

describe('DdkEtlDrawer', () => {
  beforeEach(() => {
    installTestDom();
    window.localStorage?.clear();
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('opens directly on code tab, updates copy label dynamically, remembers code choice, and deep-links catalog URL', async () => {
    const { render, fireEvent, screen } = await import('@testing-library/react');
    const { DdkEtlDrawer } = await import('./DdkEtlDrawer');

    const { unmount } = render(
      <DdkEtlDrawer
        title="Part D Drugs"
        tables={[
          {
            tableName: 'cms_part_d_drug_spending',
            plainRole: 'Medicare Part D spending',
            filterHint: '',
          },
        ]}
        liveDdkIndex={{
          releaseId: 'rel-1',
          releaseShortId: 'rel-1',
          tableCount: 423,
          totalRows: 1000,
          totalFiles: 10,
          byTableName: {},
        }}
        federationGraph={{
          releaseId: 'fed-1',
          releaseShortId: 'fed-1',
          schemaVersion: 'ddk-federation-v1',
          graphUrl: 'https://data.govdataatlas.com/graph.json',
          catalogs: Array.from({ length: 6 }, (_, i) => ({
            id: `cat-${i}`,
            title: `Catalog ${i}`,
            url: '',
            nodeCount: 96,
            crossCatalogBridgeCount: 1,
          })),
          nodes: [],
          edges: [],
          nodeCount: 578,
          edgeCount: 1025,
          crossCatalogBridgeCount: 12,
        }}
        liveCatalogGraph={null}
        onClose={() => undefined}
      />
    );

    assert.ok(screen.getByText(/423 core federal-records tables · 578 total across 6 connected catalogs/));
    assert.ok(screen.getByRole('button', { name: 'Copy SQL' }));
    const link = screen.getByRole('link', { name: /Open data catalog/i });
    assert.equal(
      link.getAttribute('href'),
      'https://catalog.govdataatlas.com/dataset?catalog=spicygov&dataset=cms-part-d-drug-spending'
    );

    fireEvent.click(screen.getByRole('button', { name: 'R' }));
    assert.ok(screen.getByRole('button', { name: 'Copy R' }));
    unmount();

    // Re-opening remembers the user's R choice.
    render(
      <DdkEtlDrawer
        title="Part D Drugs"
        tables={[{ tableName: 'cms_part_d_drug_spending', plainRole: 'Medicare Part D', filterHint: '' }]}
        liveDdkIndex={null}
        liveCatalogGraph={null}
        onClose={() => undefined}
      />
    );
    assert.ok(screen.getByRole('button', { name: 'Copy R' }));
  });

  it('renders a distinct preview failure alert with Retry and recovers when retry succeeds', async () => {
    const { render, fireEvent, screen, waitFor } = await import(
      '@testing-library/react'
    );
    const { DdkEtlDrawer } = await import('./DdkEtlDrawer');

    let attempts = 0;
    globalThis.fetch = (async () => {
      attempts += 1;
      if (attempts === 1) {
        return mockJsonResponse({ error: 'Parquet mirror unreachable' }, 503);
      }
      return mockJsonResponse({
        tableName: 'federal_register_rules',
        rowCount: 142,
        columns: ['agency', 'title'],
        rows: [
          { agency: 'EPA', title: 'Clean Water Guidance' },
          { agency: 'FDA', title: 'Food Labeling Update' },
        ],
      });
    }) as typeof fetch;

    render(
      <DdkEtlDrawer
        title="Federal Rulemaking"
        tables={[
          {
            tableName: 'federal_register_rules',
            plainRole: 'Published Federal Register rules',
            filterHint: 'SELECT * FROM federal_register_rules LIMIT 20',
          },
        ]}
        liveDdkIndex={null}
        liveCatalogGraph={null}
        onClose={() => undefined}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Preview and CSV' }));
    const alert = await screen.findByRole('alert');
    assert.match(alert.textContent ?? '', /Could not load live row preview/);
    assert.ok(
      screen.queryByText(/No preview rows returned for this catalog table/i) ===
        null
    );

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => {
      assert.ok(screen.getByText('Clean Water Guidance'));
      assert.ok(screen.getByText('Food Labeling Update'));
    });
    assert.equal(attempts, 2);
  });

  it('surfaces clipboard failure alert when Copy Query fails in DuckDB SQL tab', async () => {
    const { render, fireEvent, screen, waitFor } = await import(
      '@testing-library/react'
    );
    const { DdkEtlDrawer } = await import('./DdkEtlDrawer');

    globalThis.fetch = (async () =>
      mockJsonResponse({
        tableName: 'federal_register_rules',
        rowCount: 0,
        columns: [],
        rows: [],
      })) as typeof fetch;

    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async () => {
          throw new Error('NotAllowedError');
        },
      },
      configurable: true,
    });

    render(
      <DdkEtlDrawer
        title="Federal Rulemaking"
        tables={[
          {
            tableName: 'federal_register_rules',
            plainRole: 'Published Federal Register rules',
            filterHint: 'SELECT * FROM federal_register_rules LIMIT 20',
          },
        ]}
        liveDdkIndex={null}
        liveCatalogGraph={null}
        onClose={() => undefined}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'DuckDB SQL' }));
    fireEvent.click(screen.getByRole('button', { name: 'Copy SQL' }));

    await waitFor(() => {
      assert.equal(screen.getByRole('button', { name: 'Copy failed' }).textContent, 'Copy failed');
      const alert = screen.getByRole('alert');
      assert.match(
        alert.textContent ?? '',
        /Clipboard access is unavailable in this browser context/
      );
    });
    assert.ok(screen.queryByText('Copied') === null);
  });
});
