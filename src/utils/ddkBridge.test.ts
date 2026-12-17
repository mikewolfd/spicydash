import test from 'node:test';
import assert from 'node:assert/strict';
import { CIVIC_RECORDS } from '../data/civicGraph';
import {
  buildCatalogJoinSnippets,
  buildDdkEtlSnippets,
  exportRecordToCsv,
  exportTableRowsToCsv,
  findRelationshipsForTable,
  parseLiveCatalogGraph,
  parseLiveDdkIndex,
} from './ddkBridge';

test('parseLiveDdkIndex aggregates row counts and maps live Parquet/Iceberg URLs', () => {
  const idx = parseLiveDdkIndex(
    { release_id: '2ce18d845b073aee13268ef6' },
    {
      release_id: '2ce18d845b073aee13268ef6',
      catalog_artifacts: [
        { name: 'catalog.ddk.json', remote_key: 'ddk-catalogs/spicy-regs/releases/2ce1/catalog.ddk.json' },
      ],
      logical_tables: [
        {
          table_name: 'oira_meetings',
          members: [
            {
              url: 'https://data.spicygov.ai/generations/oira/oira_meetings.parquet',
              rows: 1197,
              size: 49_000,
            },
          ],
          iceberg_snapshot: {
            metadata_location:
              'https://data.spicygov.ai/ddk-catalogs/spicy-regs/releases/2ce1/iceberg/oira_meetings/metadata/2ce1.metadata.json',
            snapshot_id: 887609,
          },
        },
        {
          table_name: 'comments',
          members: [
            { url: 'https://data.spicygov.ai/generations/c/p0.parquet', rows: 1000, size: 1000 },
            { url: 'https://data.spicygov.ai/generations/c/p1.parquet', rows: 2000, size: 2000 },
          ],
          iceberg_snapshot: {
            metadata_location:
              'https://data.spicygov.ai/ddk-catalogs/spicy-regs/releases/2ce1/iceberg/comments/metadata/2ce1.metadata.json',
          },
        },
      ],
    }
  );

  assert.equal(idx.tableCount, 2);
  assert.equal(idx.totalRows, 4197);
  assert.equal(idx.totalFiles, 3);
  assert.equal(idx.releaseShortId, '2ce18d845b07');
  assert.equal(idx.byTableName.oira_meetings.fileCount, 1);
  assert.equal(idx.byTableName.comments.fileCount, 2);
  assert.equal(
    idx.catalogDdkUrl,
    'https://data.spicygov.ai/ddk-catalogs/spicy-regs/releases/2ce1/catalog.ddk.json'
  );
});

test('buildDdkEtlSnippets generates live read_parquet for 1-file tables and iceberg_scan for multi-file tables', () => {
  const epa = CIVIC_RECORDS.find((r) => r.id === 'epa-agency')!;
  const idx = parseLiveDdkIndex(
    { release_id: '2ce18d845b073aee' },
    {
      release_id: '2ce18d845b073aee',
      logical_tables: [
        {
          table_name: 'oira_meetings',
          members: [
            { url: 'https://data.spicygov.ai/generations/oira/m.parquet', rows: 1197, size: 49_000 },
          ],
        },
        {
          table_name: 'comments',
          members: [
            { url: 'https://data.spicygov.ai/generations/c/p0.parquet', rows: 10, size: 100 },
            { url: 'https://data.spicygov.ai/generations/c/p1.parquet', rows: 10, size: 100 },
          ],
          iceberg_snapshot: {
            metadata_location: 'https://data.spicygov.ai/iceberg/comments.metadata.json',
          },
        },
      ],
    }
  );

  const single = buildDdkEtlSnippets(epa, 'oira_meetings', idx);
  assert.equal(single.isLiveUrl, true);
  assert.ok(single.duckdb.includes('read_parquet'));
  assert.ok(single.duckdb.includes('https://data.spicygov.ai/generations/oira/m.parquet'));
  assert.ok(single.python.includes('pl.scan_parquet'));

  const multi = buildDdkEtlSnippets(epa, 'comments', idx);
  assert.equal(multi.isLiveUrl, true);
  assert.ok(multi.duckdb.includes('iceberg_scan'));
  assert.ok(multi.duckdb.includes('https://data.spicygov.ai/iceberg/comments.metadata.json'));
});

test('parseLiveCatalogGraph and buildCatalogJoinSnippets build verified multi-table SQL JOIN queries', () => {
  const graph = parseLiveCatalogGraph({
    relationships: [
      {
        id: 'rel:oira-meetings:rin:unified-agenda:rin',
        resolution: 'required',
        meaning: 'Links OIRA meetings to Unified Agenda rules',
        source: { dataset: 'oira-meetings', paths: [[{ field: 'rin' }]] },
        target: { dataset: 'unified-agenda', paths: [[{ field: 'rin' }]] },
      },
    ],
    concepts: [
      {
        concept: 'gov:reg:rin',
        conceptKind: 'identifier',
        description: 'Regulation Identifier Number',
        fields: [{ dataset: 'oira-meetings' }, { dataset: 'unified-agenda' }],
      },
    ],
  });

  assert.equal(graph.relationshipCount, 1);
  assert.equal(graph.conceptCount, 1);
  const rels = findRelationshipsForTable('oira_meetings', graph);
  assert.equal(rels.length, 1);
  assert.equal(rels[0].targetTable, 'unified_agenda');

  const joinSnippet = buildCatalogJoinSnippets(rels[0], null);
  assert.ok(joinSnippet.duckdb.includes('JOIN'));
  assert.ok(joinSnippet.duckdb.includes('ON a.rin = b.rin'));
});

test('exportRecordToCsv and exportTableRowsToCsv output valid CSV lines', () => {
  const vance = CIVIC_RECORDS.find((r) => r.id === 'sen-elena-vance')!;
  const csv = exportRecordToCsv(vance);
  const lines = csv.split('\n');
  assert.equal(lines.length, vance.events.length + 1);
  assert.ok(lines[0].startsWith('entity_uid,entity_name,branch'));

  const tableCsv = exportTableRowsToCsv(
    'Federal Budget',
    ['Agency', 'Outlays'],
    [['HHS', '$1.9T']]
  );
  assert.equal(tableCsv.split('\n').length, 2);
  assert.ok(tableCsv.includes('federal_budget,HHS,$1.9T'));
});
