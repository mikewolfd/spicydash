import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import type { GraphEdgeRecord } from '../../types/graph.ts';
import {
  buildCorporateRelationshipExplorerDataset,
  failedExplorerReads,
  filterSortPaginateExplorerRows,
  isSortableExplorerColumn,
  readExplorerSliceRows,
  type ExplorerManifest,
} from './explorerCore.ts';
import { fmtReportedCount, fmtReportedUsd } from '../reportedText.ts';

// 120,000 rows with ids "first", "middle"…, "last".
const FILE = readFileSync(new URL('./fixtures/rows-120k.parquet', import.meta.url));
const URL_120K = 'https://data.spicygov.ai/test/rows-120k.parquet';

function manifestFor(releaseId: string, rowCount = 120_000): ExplorerManifest {
  const part = { url: URL_120K, rowCount, byteLength: FILE.length };
  return {
    releaseId,
    releaseShortId: releaseId,
    updatedDate: 'Dec 22, 2026',
    // The table as a whole is far over the size limit because of a text column nobody asked for.
    byTableName: { committees: { ...part, byteLength: 231_421_032, parts: [part] } },
    tableRowCounts: { committees: rowCount },
  };
}

describe('readExplorerSliceRows', () => {
  const originalFetch = globalThis.fetch;
  const originalWarn = console.warn;
  before(() => {
    globalThis.fetch = (async () => new Response(new Uint8Array(FILE), { status: 200 })) as typeof fetch;
    console.warn = () => undefined;
  });
  after(() => {
    globalThis.fetch = originalFetch;
    console.warn = originalWarn;
  });

  it('reads a 120,000-row table in full, not its last 2,000 rows', async () => {
    const rows = await readExplorerSliceRows(manifestFor('core-1'), 'committees', ['id'], 2000, 3000);
    assert.equal(rows.length, 120_000);
    assert.equal(rows[0].id, 'first');
    assert.equal(rows[119_999].id, 'last');
  });

  it('rejects a failed read and remembers the table, so that no caller can show it as empty', async () => {
    const manifest = manifestFor('core-2');
    await assert.rejects(readExplorerSliceRows(manifest, 'no_such_table', ['id']));
    const swallowed = await readExplorerSliceRows(manifest, 'other_missing_table', ['id']).catch(() => []);
    assert.deepEqual(swallowed, []);
    assert.deepEqual(failedExplorerReads(manifest), ['no_such_table', 'other_missing_table']);
    assert.deepEqual(failedExplorerReads(manifestFor('core-2')), []);
  });

  it('refuses to sample a table that must be complete', async () => {
    const manifest = manifestFor('core-3', 34_653_306);
    await assert.rejects(
      readExplorerSliceRows(manifest, 'committees', ['id'], 2000, 3000, { requireComplete: true }),
      /too large to read in full/
    );
  });
});

describe('explorer amounts and sorting', () => {
  it('keeps zero and missing apart', () => {
    assert.equal(fmtReportedUsd(0), '$0');
    assert.equal(fmtReportedUsd(null), 'Not reported');
    assert.equal(fmtReportedUsd('17458'), '$17.5K');
    assert.equal(fmtReportedCount(0), '0');
    assert.equal(fmtReportedCount(undefined), 'Not reported');
  });

  it('sorts names, years, bill numbers and ISO dates as text, but not money, percentages or US dates', () => {
    const column = (...texts: string[]) => texts.map((v, i) => ({ id: String(i), cells: { v } }));
    for (const texts of [['Alaska', 'Texas'], ['2023', '1999'], ['H.R. 2', 'H.R. 10'], ['2026-01-02', '2025-12-31'], ['10-K', '8-K']]) {
      assert.equal(isSortableExplorerColumn(column(...texts), 'v'), true, texts.join());
    }
    for (const texts of [['$1,200.00', '$90.00'], ['12.5%', '9%'], ['12/31/2025', '01/15/2026'], ['1,234', '99'], ['-$1.2B', '+$3M']]) {
      assert.equal(isSortableExplorerColumn(column(...texts), 'v'), false, texts.join());
    }
  });

  it('finds a row through any of its filter values', () => {
    const rows = [
      { id: 'a', _filterVal: 'Open', _extraFilterVals: ['Priority'], cells: { t: 'A' } },
      { id: 'b', _filterVal: 'Open', cells: { t: 'B' } },
    ];
    assert.deepEqual(filterSortPaginateExplorerRows(rows, { filter: 'priority' }).matchingRows.map((r) => r.id), ['a']);
    assert.equal(filterSortPaginateExplorerRows(rows, { filter: 'Open' }).totalRows, 2);
  });
});

it('company ownership keeps every link, so that a search reaches the last one', () => {
  const edges = Array.from({ length: 3463 }, (_, i) => ({
    key: `sam:${i}|ultimate_parent|sam:p`,
    relationshipType: 'ultimate_parent',
    subjectId: `org:${i}`,
    subjectLabel: i === 3462 ? 'COLLINS AEROSPACE' : `SUBSIDIARY ${i}`,
    subjectKind: 'organization',
    objectId: 'org:rtx',
    objectLabel: 'RTX CORPORATION',
    objectKind: 'organization',
    isCurrent: true,
    conflict: false,
    sourceCatalog: 'spicyentities',
  })) as GraphEdgeRecord[];
  const dataset = buildCorporateRelationshipExplorerDataset(edges);
  assert.equal(filterSortPaginateExplorerRows(dataset.rows, { query: 'rtx' }).totalRows, 3463);
  assert.equal(filterSortPaginateExplorerRows(dataset.rows, { query: 'collins' }).totalRows, 1);
  assert.equal(dataset.filterOptions?.[0].count, 3463);
  assert.equal(dataset.scannedRows, dataset.sourceTotalRows);
});
