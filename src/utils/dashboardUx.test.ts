import assert from 'node:assert/strict';
import test from 'node:test';
import { exportKeyFigures, exportVisibleRows } from './ddkBridge.ts';
import { groupDirectoryMatches } from './searchMatching.ts';
import { formatDashboardCard } from './homepageFormatting.ts';
import { DASHBOARD_DIRECTORY_30 } from '../data/dashboardDirectory.ts';
import { DASHBOARD_CATALOG_26, DASHBOARD_GROUPS } from '../data/dashboardCatalog.ts';
import { buildCivicCsvFilename, formatCsvScopeComment } from './downloadFile.ts';
import {
  formatPreviewCellValue,
  formatPreviewColumnHeading,
  partitionPreviewColumns,
} from './drawerSnippetBuilder.ts';
import { formatBillVersionCode } from './civicLabelFormatters.ts';
import { formatHumanSourceTableName } from './homepageFormatting.ts';
import { transformBillDiffs } from '../server/insights/extended/billDiffs.ts';
import type { InsightDashboard, LiveSearchMatch } from '../types/entities.ts';

test('A directory filter contains precisely the entries counted, including explicit identifiers', () => {
  const topic: LiveSearchMatch = {
    key: 'Medicare', archetype: 'atlas-concept', archetypeLabel: 'Policy topic',
    title: 'Medicare', subtitle: '', engineGroup: 'legal-policy', catalog: 'refspec',
  };
  const named = { ...topic, key: 'Medicare Advantage' };
  const identifier = { ...topic, key: 'id123', identifierMatched: 'id123' };
  const buckets = groupDirectoryMatches([topic, identifier, named]);
  assert.deepEqual(buckets.map(b => b.label), ['Policy topic', 'Official ID']);
  assert.deepEqual(buckets[0].matches, [topic, named]);
  assert.deepEqual(buckets[1].matches, [identifier]);
});

test('Two separate time frames do not imply continuous coverage', () => {
  const card = formatDashboardCard({
    title: 'Payments', cardHeadline: '2010 recipient cohort', cardSummary: '2024 disclosures',
    updatedDate: '2026', dataSource: 'live', ddkTables: [{ tableName: 'cms_open_payments_summaries' }],
  });
  assert.equal(card.sourceAndPeriod, 'CMS Open Payments · Site data refreshed 2026');
});

test('Key figures carry the release and scope. Table exports follow visible column and row order.', () => {
  const csv = exportKeyFigures({ id: 'case', releaseId: 'snapshot', stats: [
    { label: 'Filings', value: '1,069', plainNote: 'All years', scopeNote: 'Source rows', stafferNote: '' },
  ] });
  assert.equal(csv.split('\n')[1], 'case,Filings,"1,069",,All years,Source rows,snapshot');
  const rows = ['a', 'b', 'c'].map(id => ({ id, cells: { id, hidden: 'omit' } }));
  assert.equal(exportVisibleRows({
    id: 'records', title: 'Records', subtitle: '', columns: [{ key: 'id', label: 'ID' }], rows,
  }, [rows[2], rows[0]]), 'dataset,ID\nrecords,c\nrecords,a');
});

test('DASHBOARD_CATALOG_26 has 26 dashboards in 7 Option B groups (max 6) and every primaryLegacyId resolves', () => {
  const liveIds = new Set(DASHBOARD_DIRECTORY_30.map((d) => d.id));
  assert.equal(DASHBOARD_CATALOG_26.length, 26);
  assert.equal(DASHBOARD_GROUPS.length, 7);
  for (const group of DASHBOARD_GROUPS) {
    assert.ok(group.dashboardSlugs.length <= 6, `Group ${group.id} has ${group.dashboardSlugs.length} > 6`);
  }
  for (const entry of DASHBOARD_CATALOG_26) {
    assert.ok(liveIds.has(entry.primaryLegacyId), `Unknown primaryLegacyId "${entry.primaryLegacyId}" in ${entry.slug}`);
  }
  // The index page lists dashboards by group, so one in no group, or in two, would vanish or repeat.
  assert.deepEqual(
    DASHBOARD_GROUPS.flatMap((group) => group.dashboardSlugs).sort(),
    DASHBOARD_CATALOG_26.map((entry) => entry.slug).sort()
  );
});

test('F2 & F3: CSV scope comments are quoted as one cell and filenames are readable and dated', () => {
  const comment = formatCsvScopeComment(
    'Scope: 118th Congress, Senate & House — "Bill Diffs", 4,151 rows'
  );
  assert.ok(comment.startsWith('"# Scope: '), 'Must quote scope comment as a single cell');
  assert.ok(comment.endsWith('"'));
  assert.ok(comment.includes('""Bill Diffs""'), 'Internal quotes must be RFC-4180 escaped');

  const filename = buildCivicCsvFilename({
    baseTitle: 'insight-bill-diffs',
    filterValue: 'Enrolled',
    queryText: 'HR 1',
    date: new Date('2026-12-20T12:00:00Z'),
  });
  assert.equal(filename, 'civicledger-bill-diffs-enrolled-hr-1-2026-12-20.csv');
});

test('F6 & F7: Drawer preview puts readable columns first, hides technical hashes, trims ISO timestamps, and uses plain table titles', () => {
  const cols = ['row_hash', 'from_printing_id', 'bill_id', 'from_version_date', 'from_version_code', 'added_count'];
  const sample: Record<string, string>[] = [
    {
      row_hash: 'a'.repeat(40),
      from_printing_id: 'BILLS-119hr1ih',
      bill_id: '119-hr-1',
      from_version_date: '2026-07-23T04:00:00Z',
      from_version_code: 'engrossed-amendment-senate',
      added_count: '14',
    },
  ];
  const { readableColumns, technicalColumns } = partitionPreviewColumns(cols, sample);
  assert.deepEqual(readableColumns, ['bill_id', 'from_version_code', 'from_version_date', 'added_count']);
  assert.deepEqual(technicalColumns, ['row_hash', 'from_printing_id']);
  assert.equal(formatPreviewColumnHeading('from_version_date'), 'From date');
  assert.equal(formatPreviewCellValue('from_version_date', '2026-07-23T04:00:00Z'), '2026-07-23');
  assert.equal(
    formatPreviewCellValue('from_version_code', 'engrossed-amendment-senate'),
    'Engrossed amendment (Senate)'
  );
  assert.equal(formatHumanSourceTableName('section_diffs'), 'Bill section changes');
});

test('F10: Bill version codes and diff transitions use plain names and real arrows', () => {
  assert.equal(formatBillVersionCode('engrossed-amendment-senate'), 'Engrossed amendment (Senate)');
  assert.equal(formatBillVersionCode('passed-house'), 'Passed House');
  const base = DASHBOARD_DIRECTORY_30.find((d) => d.id === 'insight-bill-diffs') as InsightDashboard;
  const dashboard = transformBillDiffs(
    base,
    'test-release',
    '2026-12-20',
    {
      totalRows: 1,
      sampled: false,
      rows: [
        {
          bill_id: '119-hr-1',
          from_version_code: 'engrossed-amendment-senate',
          to_version_code: 'enrolled',
          from_version_date: '2025-05-22T04:00:00Z',
          to_version_date: '2025-07-04T04:00:00Z',
          added_count: 50,
          modified_count: 120,
          removed_count: 10,
          unchanged_count: 400,
        },
      ],
    },
    0
  );
  const stageCell = String(dashboard.tables[0].rows[0].cells.transition);
  assert.ok(stageCell.includes('→'), `Expected real arrow in "${stageCell}"`);
  assert.ok(!stageCell.includes('->'), `Did not expect ASCII arrow in "${stageCell}"`);
  assert.ok(
    stageCell.includes('Engrossed amendment (Senate)'),
    `Expected readable version name in "${stageCell}"`
  );
});

