import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { judgeSiteSize, MAX_SITE_BYTES, sizeByFolder } from './check-site-size.ts';

test('only a site over the limit of GitHub Pages is stopped, and one close to it gets a warning', () => {
  assert.equal(judgeSiteSize(971_000_000).level, 'ok');
  assert.equal(judgeSiteSize(1_040_000_000).level, 'warning');
  assert.equal(judgeSiteSize(MAX_SITE_BYTES).level, 'warning');
  assert.equal(judgeSiteSize(MAX_SITE_BYTES + 1).level, 'error');
});

test('sizes are added up by folder, down to each lookup', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'site-size-'));
  const files = { 'index.html': 1, 'assets/a.js': 2, 'data/topics.json.gz': 3, 'data/lookups/bills/00/a': 40, 'data/lookups/bills/01/b': 10, 'data/explore/x/y': 6 };
  for (const [file, bytes] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), 'x'.repeat(bytes));
  }
  assert.deepEqual(sizeByFolder(dir), [['data/lookups/bills', 50], ['data/explore', 6], ['data', 3], ['assets', 2], ['.', 1]]);
  fs.rmSync(dir, { recursive: true });
});
