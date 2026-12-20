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
  });

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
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

    const alert = await screen.findByRole('alert');
    assert.match(alert.textContent ?? '', /Live row preview failed to load\./);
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
    fireEvent.click(screen.getByRole('button', { name: 'Copy query' }));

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
