import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import express from 'express';
import { registerCatalogRoutes } from './catalogRoutes.ts';
import { registerInsightRoutes } from './insightRoutes.ts';

/** A catalog that lists one table whose file is gone, and counts manifest requests. */
let pointerRequests = 0;
const realFetch = globalThis.fetch;
const fakeCatalogFetch: typeof fetch = async (input) => {
  const url = String(input);
  if (url.endsWith('spicy-regs/current.json')) {
    pointerRequests += 1;
    return Response.json({ release_id: 'rel1', release_manifest: { remote_key: 'm.json' } });
  }
  if (url.endsWith('/m.json')) {
    return Response.json({
      logical_tables: [
        {
          table_name: 'oira_reviews',
          members: [{ url: 'https://data.spicygov.ai/gone.parquet', rows: 5, size: 900 }],
        },
      ],
    });
  }
  return new Response('missing', { status: 404 });
};

let base = '';
let server: Server;
before(async () => {
  globalThis.fetch = fakeCatalogFetch;
  const app = express();
  registerCatalogRoutes(app);
  registerInsightRoutes(app);
  server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => {
  globalThis.fetch = realFetch;
  server.closeAllConnections();
  server.close();
});

test('previewing a table the catalog does not have is a 404', async () => {
  const res = await realFetch(`${base}/api/catalog/preview?table=nope`);
  assert.equal(res.status, 404);
  const body = (await res.json()) as { notFound?: boolean; rows?: unknown };
  assert.equal(body.notFound, true);
  assert.equal(body.rows, undefined);
});

test('previewing a table whose file cannot be read is a retryable 503 without internal text', async () => {
  const res = await realFetch(`${base}/api/catalog/preview?table=oira_reviews`);
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), {
    error: 'Unable to preview this table right now.',
    retryable: true,
  });
});

test('repeated ?refresh=1 requests reach the catalog once', async () => {
  const start = pointerRequests;
  for (let i = 0; i < 4; i++) {
    // The feed itself cannot be built from this catalog, so each attempt computes again.
    const res = await realFetch(`${base}/api/activity?refresh=1`);
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), {
      error: 'Unable to reach the live federal activity feed.',
      retryable: true,
    });
  }
  assert.equal(pointerRequests - start, 1);
});
