import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import { DDK_ALLOWED_CATALOG_HOST, DDK_POINTER_URL } from '../../config/catalogUrls.ts';
import { getLiveManifest } from '../manifestService.ts';
import {
  readCachedDossierSlice,
  readWholeDossierTable,
  requireReadableSource,
} from './dossierHelpers.ts';

// part-0.parquet holds ids a1..a3, part-1.parquet holds ids b1..b2.
const fixture = (name: string) =>
  readFileSync(new URL(`../core/fixtures/${name}`, import.meta.url));
const FILES: Record<string, { bytes: Buffer; rows: number }> = {
  'part-0.parquet': { bytes: fixture('part-0.parquet'), rows: 3 },
  'part-1.parquet': { bytes: fixture('part-1.parquet'), rows: 2 },
};
const COLUMNS = ['id', 'amount'];

describe('reading dossier tables across data releases', () => {
  const originalFetch = globalThis.fetch;
  let release = { id: 'release-1', file: 'part-0.parquet' };

  before(() => {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url === DDK_POINTER_URL) {
        return Response.json({
          release_id: release.id,
          release_manifest: { remote_key: `${release.id}/manifest.json` },
        });
      }
      if (url.endsWith('manifest.json')) {
        const { bytes, rows } = FILES[release.file];
        const member = { url: `https://${DDK_ALLOWED_CATALOG_HOST}/${release.file}`, size: bytes.length };
        return Response.json({
          release_id: release.id,
          logical_tables: [
            { table_name: 'people', members: [{ ...member, rows }] },
          ],
        });
      }
      return new Response(new Uint8Array(FILES[url.split('/').pop() ?? ''].bytes), { status: 200 });
    }) as typeof fetch;
  });
  after(() => {
    globalThis.fetch = originalFetch;
  });

  it('never serves rows of the previous release after an update', async () => {
    await getLiveManifest(true);
    const first = await readCachedDossierSlice('people', COLUMNS, 100);
    assert.deepEqual(first.rows.map((r) => r.id), ['a1', 'a2', 'a3']);

    release = { id: 'release-2', file: 'part-1.parquet' };
    await getLiveManifest(true);
    const second = await readCachedDossierSlice('people', COLUMNS, 100);
    assert.deepEqual(second.rows.map((r) => r.id), ['b1', 'b2']);
  });

  it('reads a whole small table and refuses one that is too much to download', async () => {
    const small = await readWholeDossierTable('people', COLUMNS);
    assert.equal(small.coverage.state, 'complete');
    assert.equal(small.rows.length, small.totalRows);

    const large = await readWholeDossierTable('people', COLUMNS, 1);
    assert.equal(large.coverage.state, 'not_loaded');
    assert.throws(() => requireReadableSource(large, 'People'), /People could not be read/);
  });

  it('reports a missing table instead of an empty one', async () => {
    const missing = await readWholeDossierTable('nowhere', COLUMNS);
    assert.equal(missing.coverage.state, 'not_loaded');
  });
});
