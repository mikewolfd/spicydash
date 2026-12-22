import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { request, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';
import express, { type Express } from 'express';
import { compressResponses } from './compression.ts';
import {
  apiNotFoundHandler,
  asyncRoute,
  clampInt,
  clampStr,
  sendJsonCached,
  streamCsvDownload,
} from './httpHelpers.ts';

async function serve(t: TestContext, configure: (app: Express) => void): Promise<string> {
  const app = express();
  app.use(compressResponses);
  configure(app);
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

function ignoreHangUp(): void {
  // Destroying our own request reports a hang-up; the test expects it.
}

/** 20,000 filings, about 1.5 MB: several times more than any socket or gzip buffer. */
const FILINGS = Array.from({ length: 20_000 }, (_, i) => ({
  cells: { id: String(i), client: `Client ${i}, Inc.`, note: Math.sin(i).toString(36).repeat(3) },
}));
const CSV_OPTIONS = {
  filename: 'filings.csv',
  rowCount: FILINGS.length,
  scopeComment: '# All filings',
  columns: ['id', 'client', 'note'].map((key) => ({ key, label: key })),
  rows: FILINGS,
  escapeCell: (val: unknown) => `"${String(val).replace(/"/g, '""')}"`,
};

test('apiNotFoundHandler returns HTTP 404 with a JSON error envelope', async (t) => {
  const base = await serve(t, (app) => app.use('/api', apiNotFoundHandler));
  const res = await fetch(`${base}/api/nope`);
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: 'API route not found' });
});

test('query values are clamped to their limits and fall back when unusable', () => {
  assert.equal(clampInt('500', 5, 50, 20), 50);
  assert.equal(clampInt('1', 5, 50, 20), 5);
  assert.equal(clampInt('12.9', 5, 50, 20), 12);
  for (const unusable of ['abc', '-3', '0', undefined, 'Infinity']) {
    assert.equal(clampInt(unusable, 5, 50, 20), 20);
  }
  assert.equal(clampStr('x'.repeat(300), 120).length, 120);
  assert.equal(clampStr(undefined, 10, 'all'), 'all');
  assert.equal(clampStr(0, 10), '0');
});

test('a failed route sends its own message, never the internal one, and is not cached', async (t) => {
  const base = await serve(t, (app) => {
    app.get('/api/insights', asyncRoute(
      { label: 'test', fallbackMessage: 'Dashboards are unavailable.', retryable: true },
      async (_req, res) => {
        res.setHeader('Cache-Control', 'public, max-age=300');
        res.setHeader('Content-Disposition', 'attachment; filename="x.csv"');
        throw new Error('Incomplete release table congress_bills');
      }
    ));
  });
  const res = await fetch(`${base}/api/insights`);
  assert.equal(res.status, 503);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('content-disposition'), null);
  assert.deepEqual(await res.json(), { error: 'Dashboards are unavailable.', retryable: true });
});

test('a compressed CSV download carries every row and its row count', async (t) => {
  const base = await serve(t, (app) => {
    app.get('/csv', asyncRoute({ label: 'csv', fallbackMessage: 'x' }, (_req, res) =>
      streamCsvDownload(res, CSV_OPTIONS)));
  });
  const res = await fetch(`${base}/csv`);
  assert.equal(res.headers.get('content-encoding'), 'gzip');
  assert.equal(res.headers.get('x-export-row-count'), '20000');
  const lines = (await res.text()).split('\n');
  assert.equal(lines.length, 20_002);
  assert.equal(lines[0], '# All filings');
  assert.ok(lines[20_001].startsWith('"19999","Client 19999, Inc."'));
});

for (const encoding of ['gzip', 'identity']) {
  test(`an error part way through a CSV ends the download as a failure (${encoding})`, async (t) => {
    const rows = [...FILINGS.slice(0, 1500), {
      get cells(): Record<string, string> {
        throw new Error('row could not be read');
      },
    }];
    const base = await serve(t, (app) => {
      app.get('/csv', asyncRoute({ label: 'csv', fallbackMessage: 'x' }, (_req, res) =>
        streamCsvDownload(res, { ...CSV_OPTIONS, rows, rowCount: rows.length })));
    });
    const res = await fetch(`${base}/csv`, { headers: { 'Accept-Encoding': encoding } }).catch(() => null);
    // Depending on how much was sent first, either the request or its body fails.
    if (res) await assert.rejects(res.text());
  });

  test(`an error before the first chunk leaves the server still cuts the download (${encoding})`, async (t) => {
    // A few rows fit in the gzip buffer, so nothing has reached the network when the row fails.
    const rows = [...FILINGS.slice(0, 3), {
      get cells(): Record<string, string> {
        throw new Error('row could not be read');
      },
    }];
    const base = await serve(t, (app) => {
      app.get('/csv', asyncRoute({ label: 'csv', fallbackMessage: 'x' }, (_req, res) =>
        streamCsvDownload(res, { ...CSV_OPTIONS, rows, rowCount: rows.length, chunkSize: 1 })));
    });
    const body = await fetch(`${base}/csv`, { headers: { 'Accept-Encoding': encoding } })
      .then((res) => res.text())
      .catch(() => null);
    assert.equal(body, null, 'part of the file was delivered as a finished response');
  });

  test(`a reader who leaves part way stops the export (${encoding})`, { timeout: 10_000 }, async (t) => {
    // 100,000 rows of incompressible text: 20 MB, far beyond what the network can buffer.
    let rowsRead = 0;
    const row = {
      get cells(): Record<string, string> {
        rowsRead += 1;
        return { id: String(rowsRead), client: '', note: randomBytes(100).toString('hex') };
      },
    };
    const rows = new Array(100_000).fill(row);
    let exportDone: Promise<void> | undefined;
    const base = await serve(t, (app) => {
      app.get('/csv', (_req, res) => {
        exportDone = streamCsvDownload(res, { ...CSV_OPTIONS, rows, rowCount: rows.length });
      });
    });
    await new Promise<void>((resolve) => {
      const req = request(`${base}/csv`, { headers: { 'Accept-Encoding': encoding } }, (res) => {
        res.once('data', () => {
          req.destroy();
          resolve();
        });
      });
      req.on('error', ignoreHangUp);
      req.end();
    });
    await exportDone;
    assert.ok(rowsRead < rows.length, `kept reading: ${rowsRead} rows`);
  });
}

test('an export that starts after the reader has left does not wait forever', { timeout: 5000 }, async (t) => {
  let started: Promise<void> | undefined;
  const base = await serve(t, (app) => {
    app.get('/csv', (_req, res) => {
      started = new Promise((resolve) => {
        res.once('close', () => resolve(streamCsvDownload(res, CSV_OPTIONS)));
      });
    });
  });
  const req = request(`${base}/csv`);
  req.on('error', ignoreHangUp);
  req.end();
  setTimeout(() => req.destroy(), 50);
  while (!started) await new Promise((resolve) => setTimeout(resolve, 5));
  await started;
});

test('small JSON is sent plain, large JSON is compressed, and both vary by encoding', async (t) => {
  const base = await serve(t, (app) => {
    app.get('/small', (_req, res) => sendJsonCached(res, { ok: true }));
    app.get('/large', (_req, res) => sendJsonCached(res, FILINGS.slice(0, 100), 60));
    app.get('/image', (_req, res) => {
      res.type('image/png').send(Buffer.alloc(5000));
    });
  });
  const small = await fetch(`${base}/small`);
  assert.equal(small.headers.get('content-encoding'), null);
  assert.match(small.headers.get('vary') ?? '', /Accept-Encoding/);
  assert.deepEqual(await small.json(), { ok: true });

  const large = await fetch(`${base}/large`);
  assert.equal(large.headers.get('content-encoding'), 'gzip');
  assert.match(large.headers.get('vary') ?? '', /Accept-Encoding/);
  assert.equal(large.headers.get('cache-control'), 'public, max-age=60');
  assert.equal(((await large.json()) as unknown[]).length, 100);

  const etag = large.headers.get('etag') ?? '';
  // fetch() adds `Cache-Control: no-cache` to conditional requests, so ask as a browser cache would.
  const revalidated = await new Promise<IncomingMessage>((resolve) => {
    request(`${base}/large`, { headers: { 'If-None-Match': etag, 'Accept-Encoding': 'gzip' } }, resolve).end();
  });
  revalidated.resume();
  assert.equal(revalidated.statusCode, 304);
  assert.match(revalidated.headers.vary ?? '', /Accept-Encoding/);

  const plain = await fetch(`${base}/large`, { headers: { 'Accept-Encoding': 'identity' } });
  assert.equal(plain.headers.get('content-encoding'), null);
  assert.equal(((await plain.json()) as unknown[]).length, 100);

  const image = await fetch(`${base}/image`);
  assert.equal(image.headers.get('content-encoding'), null);
  assert.equal((await image.arrayBuffer()).byteLength, 5000);
});
