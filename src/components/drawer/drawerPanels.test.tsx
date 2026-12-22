import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import type { UnifiedDrawerJoin } from '../../utils/drawerSnippetBuilder';
import { installTestDom, uninstallTestDom } from '../../test/domSetup';
import { DrawerOutputPanel } from './DrawerOutputPanel';
import { DrawerTablesAndJoinsPanel } from './DrawerTablesAndJoinsPanel';

const noop = () => undefined;

const JOINS: UnifiedDrawerJoin[] = [
  'oira_meetings',
  'unified_agenda',
  'comment_periods',
  'federal_register_documents',
  'rule_targets',
  'agency_stats',
  'gao_reports',
  'cfr_sections',
].map((peerLabel) => ({
  id: `cat:${peerLabel}`,
  kind: 'catalog',
  isCrossCatalog: false,
  peerLabel,
  joinKeysLabel: 'rin = rin',
}));

describe('Data drawer panels', () => {
  beforeEach(() => {
    installTestDom();
  });

  afterEach(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
    uninstallTestDom();
  });

  it('says how many connections exist and shows the rest on request', async () => {
    const { fireEvent, render, screen } = await import('@testing-library/react');
    render(
      <DrawerTablesAndJoinsPanel
        queryMode="join"
        effectiveTables={[]}
        selectedTable="oira_reviews"
        activeFedNode={null}
        concepts={[]}
        unifiedJoins={JOINS}
        activeJoin={JOINS[0]}
        onSelectTable={noop}
        onSelectJoin={noop}
      />
    );
    assert.ok(screen.getByText('Showing 6 of 8 connections'));
    assert.ok(screen.queryByText(/GAO oversight reports/) === null);

    fireEvent.click(screen.getByRole('button', { name: 'Show all 8' }));
    assert.ok(screen.getByText('Showing 8 of 8 connections'));
    assert.ok(screen.getByText(/White House OIRA rule reviews \+ GAO oversight reports/));
  });

  it('exports every preview column with the values the source sent', async () => {
    const { fireEvent, render, screen } = await import('@testing-library/react');
    let saved: Blob | null = null;
    const createObjectURL = URL.createObjectURL;
    const revokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = (blob: Blob | MediaSource) => {
      if (blob instanceof Blob) saved = blob;
      return 'blob:sample';
    };
    URL.revokeObjectURL = noop;
    try {
      render(
        <DrawerOutputPanel
          selectedTable="section_diffs"
          availableTabs={[{ id: 'preview', label: 'Preview and CSV' }]}
          effectiveToolTab="preview"
          activeCode=""
          copyError={false}
          previewData={{
            tableName: 'section_diffs',
            rowCount: 91_204,
            columns: ['bill_id', 'to_version_code', 'recorded_at', 'source_record_id'],
            omittedColumns: ['section_texts', 'sponsors'],
            rows: [
              {
                bill_id: '119-hr-1',
                to_version_code: 'enr',
                recorded_at: '2026-07-03T14:05:22Z',
                source_record_id: 'a81f',
              },
            ],
          }}
          previewLoading={false}
          previewError={null}
          onSelectTab={noop}
          onCopyResult={noop}
          onRetryPreview={noop}
        />
      );
      fireEvent.click(screen.getByRole('button', { name: 'Download sample CSV' }));
      assert.ok(saved);
      const csv = await (saved as Blob).text();
      assert.match(csv, /bill_id,to_version_code,recorded_at,source_record_id/);
      assert.match(csv, /^"# Scope: Sample of 1 of 91,204 rows and 4 of 6 columns\. Columns left out: section_texts, sponsors\./);
      assert.ok(screen.getByText(/^Left out of this preview: Section texts and Sponsors\. The Parquet file has them\.$/));
      assert.match(screen.getByRole('status').textContent ?? '', /Left out of this preview: Section texts and Sponsors/);
      assert.match(csv, /119-hr-1,enr,2026-07-03T14:05:22Z,a81f/);
      assert.match(
        screen.getByRole('status').textContent ?? '',
        /every column of this preview \(technical ones included\)/
      );
    } finally {
      URL.createObjectURL = createObjectURL;
      URL.revokeObjectURL = revokeObjectURL;
    }
  });
});
