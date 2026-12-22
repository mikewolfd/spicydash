import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import express from 'express';
import { compressResponses } from './compression.ts';
import { resolveServerMode } from './serverMode.ts';
import { registerStaticSite } from './staticSite.ts';

let base = '';
let server: Server;
const distDir = fs.mkdtempSync(path.join(os.tmpdir(), 'civicledger-dist-'));
const SCRIPT = `console.log(${JSON.stringify('civic '.repeat(2000))});`;

before(async () => {
  const files: Record<string, string> = {
    'index.html': '<!doctype html><title>CivicLedger</title>',
    'assets/index-B7x_Qa9Z.js': SCRIPT,
    'src/assets/images/seal-official.svg': '<svg/>',
    'fonts/fraunces-latin.woff2': 'font',
  };
  for (const [name, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(distDir, name)), { recursive: true });
    fs.writeFileSync(path.join(distDir, name), content);
  }
  const app = express();
  app.use(compressResponses);
  registerStaticSite(app, distDir);
  server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => {
  server.closeAllConnections();
  server.close();
  fs.rmSync(distDir, { recursive: true });
});

test('a hashed script is compressed and cached for good', async () => {
  const res = await fetch(`${base}/assets/index-B7x_Qa9Z.js`);
  assert.equal(res.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  assert.equal(res.headers.get('content-encoding'), 'gzip');
  assert.equal(await res.text(), SCRIPT);
});

test('the page is always revalidated, on every address that shows it', async () => {
  for (const address of ['/', '/index.html', '/dashboard/federal-budget']) {
    const res = await fetch(`${base}${address}`);
    assert.equal(res.status, 200, address);
    assert.equal(res.headers.get('cache-control'), 'no-cache', address);
    assert.match(await res.text(), /<title>CivicLedger/);
  }
});

test('a file with a fixed name is not cached for good', async () => {
  const res = await fetch(`${base}/src/assets/images/seal-official.svg`);
  assert.equal(res.status, 200);
  assert.doesNotMatch(res.headers.get('cache-control') ?? '', /immutable/);
});

test('a script from an earlier deploy is a 404, not the home page', async () => {
  for (const address of ['/assets/index-0ldH4sh1.js', '/src/assets/images/gone.png', '/assets/']) {
    const res = await fetch(`${base}${address}`);
    assert.equal(res.status, 404, address);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.doesNotMatch(await res.text(), /<title>/);
  }
});

test('npm start serves the build even when the host does not set NODE_ENV', () => {
  const start = { nodeEnv: undefined, npmScript: 'start', hasBuild: true };
  assert.equal(resolveServerMode(start), 'production');
  assert.equal(resolveServerMode({ ...start, hasBuild: false }), 'development');
  assert.equal(resolveServerMode({ ...start, npmScript: 'dev' }), 'development');
  assert.equal(resolveServerMode({ ...start, nodeEnv: 'development' }), 'development');
  assert.equal(resolveServerMode({ nodeEnv: 'production', npmScript: 'dev', hasBuild: false }), 'production');
});
