import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { ALL_ARCHETYPES } from '../../data/archetypeRegistry.ts';
import { DDK_ALLOWED_CATALOG_HOST } from '../../config/catalogUrls.ts';
import { forgetSiteFiles } from '../../utils/siteData.ts';
import { createLookupFiler, useLookupFiles } from '../core/lookupFiles.ts';
import { getLiveManifest } from '../manifestService.ts';
import { buildNonprofit527Dossier, POLITICAL_GROUPS, POLITICAL_GROUPS_BY_WORD } from './archetypes/nonprofit527Dossier.ts';

const SOURCE = `https://${DDK_ALLOWED_CATALOG_HOST}/irs527_form8871.parquet`;
const FILES = 3;

/** One group more than the file of a word keeps. */
const NOTICES = Array.from({ length: POLITICAL_GROUPS_BY_WORD.mostRowsPerKey + 1 }, (_, i) => ({
  ein: String(100000000 + i),
  organization_name: i === 7 ? 'Grocers Political Fund' : `Political Fund ${i}`,
  insert_datetime_raw: '2020-01-01',
}));

describe('a search by part of a name', () => {
  const originalFetch = globalThis.fetch;
  after(() => {
    globalThis.fetch = originalFetch;
    forgetSiteFiles();
  });

  it('reads the files of the words, never the whole table, and says when the words are too common', async () => {
    const files = new Map<string, unknown>();
    const lookups = [POLITICAL_GROUPS, POLITICAL_GROUPS_BY_WORD].map((source) => {
      const filer = createLookupFiler(source, FILES);
      filer.add(NOTICES);
      for (let n = 0; n < FILES; n++) files.set(`lookups/${source.table}-by-${source.keyColumn}/${String(n).padStart(4, '0')}`, {});
      for (const [name, content] of filer.contents) files.set(name, content);
      const { table, keyColumn, columns } = source;
      return { table, keyColumn, columns, sources: [SOURCE], totalRows: NOTICES.length, files: FILES, congressRange: null, coverage: { state: 'complete', count: NOTICES.length } };
    });
    files.set('lookups', lookups);
    files.set('catalog-tables', { releaseId: 'r', byTableName: { irs527_form8871: { tableName: 'irs527_form8871', url: SOURCE, rowCount: NOTICES.length } }, generatedAt: new Date().toISOString() });
    const read: string[] = [];
    forgetSiteFiles();
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      read.push(url);
      const content = files.get(url.replace(/^data\/|\.json\.gz$/g, ''));
      return content ? Response.json(content) : new Response('', { status: 404 });
    }) as typeof fetch;
    useLookupFiles();
    await getLiveManifest(true).catch(() => undefined);
    const spec = ALL_ARCHETYPES.find(({ id }) => id === 'nonprofit-527')!;

    const found = await buildNonprofit527Dossier(spec, 'grocers fund', 'legal');
    assert.equal(found?.title, 'Records matching “grocers fund”');
    assert.deepEqual(found?.tables[0].rows.map((row) => row.cells.name), ['Grocers Political Fund']);
    assert.equal(found?.tables[0].totalMatches, 1);

    const common = await buildNonprofit527Dossier(spec, 'political fund', 'legal');
    assert.equal(common?.tables[0].totalMatches, undefined);
    assert.match(common?.plainSummary ?? '', /too many political groups to list them all/);
    assert.ok(!read.includes(SOURCE), 'the table itself was not read');
  });
});
