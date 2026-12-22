import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import express from 'express';
import { apiNotFoundHandler, securityHeaders } from './httpHelpers.ts';

test('every response carries the security headers, including API errors', async () => {
  const app = express();
  app.use(securityHeaders);
  app.get('/page', (_req, res) => {
    res.send('ok');
  });
  app.use('/api', apiNotFoundHandler);
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise((resolve) => server.once('listening', resolve));
    const { port } = server.address() as AddressInfo;
    for (const [path, status] of [['/page', 200], ['/api/missing', 404]] as const) {
      const res = await fetch(`http://127.0.0.1:${port}${path}`);
      assert.equal(res.status, status);
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    }
  } finally {
    server.close();
  }
});
