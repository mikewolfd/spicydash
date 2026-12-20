import test from 'node:test';
import assert from 'node:assert/strict';
import type { DdkTableRef } from '../types/navigation.ts';
import {
  buildCatalogJoinSnippets,
  buildTableSnippets,
  exportTableRowsToCsv,
  fetchLiveCatalogGraph,
  fetchLiveDdkIndex,
  findRelationshipsForTable,
  parseLiveCatalogGraph,
  parseLiveDdkIndex,
} from './ddkBridge.ts';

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

test('buildTableSnippets generates live read_parquet for 1-file tables and iceberg_scan for multi-file tables', () => {
  const tables: DdkTableRef[] = [
    { tableName: 'oira_meetings', plainRole: 'Stakeholder meetings' },
    { tableName: 'comments', plainRole: 'Docket comments' },
  ];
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

  const single = buildTableSnippets(tables, 'oira_meetings', idx);
  assert.equal(single.isLiveUrl, true);
  assert.ok(single.duckdb.includes('read_parquet'));
  assert.ok(single.duckdb.includes('https://data.spicygov.ai/generations/oira/m.parquet'));
  assert.ok(single.python.includes('pl.scan_parquet'));

  const multi = buildTableSnippets(tables, 'comments', idx);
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

test('exportTableRowsToCsv guards formula injection while keeping genuine negative numbers numeric', () => {
  const tableCsv = exportTableRowsToCsv(
    'Federal Budget',
    ['Agency', 'Delta', 'Formula'],
    [
      ['HHS', '-1782.5', '=HYPERLINK("http://evil")'],
      ['EPA', '-42', '+1+1'],
      ['DOE', '-0.5', '-1+1'],
      ['FCC', '100', '@SUM(A1)'],
      ['FDA', '10', '\t=1'],
      ['SEC', '20', '\r=2'],
    ]
  );
  const lines = tableCsv.split('\n');
  assert.equal(lines[0], 'dataset,Agency,Delta,Formula');
  assert.equal(lines[1], 'federal_budget,HHS,-1782.5,"\'=HYPERLINK(""http://evil"")"');
  assert.equal(lines[2], "federal_budget,EPA,-42,'+1+1");
  assert.equal(lines[3], "federal_budget,DOE,-0.5,'-1+1");
  assert.equal(lines[4], "federal_budget,FCC,100,'@SUM(A1)");
  assert.equal(lines[5], "federal_budget,FDA,10,'\t=1");
  assert.equal(lines[6], 'federal_budget,SEC,20,"\'\r=2"');
});

test('fetchLiveDdkIndex and fetchLiveCatalogGraph coalesce via TtlCache and enforce fetch timeouts', async () => {
  let pointerCalls = 0;
  let manifestCalls = 0;
  let catalogCalls = 0;

  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.endsWith('current.json')) {
      pointerCalls++;
      return new Response(
        JSON.stringify({
          release_id: 'rel-abc123456789',
          release_manifest: { remote_key: 'ddk-catalogs/spicy-regs/releases/rel-abc/manifest.json' },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    if (url.endsWith('manifest.json')) {
      manifestCalls++;
      return new Response(
        JSON.stringify({
          release_id: 'rel-abc123456789',
          catalog_artifacts: [
            { name: 'catalog.ddk.json', remote_key: 'ddk-catalogs/spicy-regs/releases/rel-abc/catalog.ddk.json' },
          ],
          logical_tables: [
            {
              table_name: 'oira_meetings',
              members: [{ url: 'https://data.spicygov.ai/oira.parquet', rows: 5, size: 100 }],
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    if (url.endsWith('catalog.ddk.json')) {
      catalogCalls++;
      return new Response(
        JSON.stringify({ relationships: [], concepts: [] }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    return new Response('Not Found', { status: 404 });
  };

  // Two concurrent calls coalesce into a single network fetch
  const [a, b] = await Promise.all([
    fetchLiveDdkIndex({ fetchImpl: mockFetch }),
    fetchLiveDdkIndex({ fetchImpl: mockFetch }),
  ]);
  assert.equal(a.releaseShortId, 'rel-abc12345');
  assert.equal(b.tableCount, 1);
  assert.equal(pointerCalls, 1);
  assert.equal(manifestCalls, 1);

  const graph = await fetchLiveCatalogGraph(undefined, { fetchImpl: mockFetch });
  assert.equal(graph.relationshipCount, 0);
  assert.equal(catalogCalls, 1);

  // Timeout aborts a hung request via shared fetchApiJson
  const slowFetch: typeof fetch = (_input, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        reject(new DOMException('Aborted', 'AbortError'));
      });
    });

  await assert.rejects(
    () =>
      fetchLiveDdkIndex({
        fetchImpl: slowFetch,
        timeoutMs: 25,
        forceRefresh: true,
      }),
    (err: unknown) =>
      err instanceof Error &&
      'kind' in err &&
      (err as { kind?: string }).kind === 'timeout' &&
      (err as { retryable?: boolean }).retryable === true &&
      /took too long/i.test(err.message) &&
      !/abort/i.test(err.message)
  );
});
