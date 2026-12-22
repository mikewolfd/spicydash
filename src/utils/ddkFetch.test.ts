import assert from 'node:assert/strict';
import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import {
  CIVICLEDGER_USER_AGENT,
  assertAllowedDdkUrl,
  buildDdkRequestHeaders,
  ddkFetch,
  ddkFetchArrayBuffer,
  ddkFetchJsonWithMeta,
} from './ddkFetch.ts';

test('ddkFetch sends CivicLedger User-Agent and preserves Range headers without monkeypatching global fetch', async () => {
  const captured: { url: string; headers?: Headers } = { url: '' };

  const mockFetch: typeof fetch = async (input, init) => {
    captured.url = String(input);
    captured.headers = new Headers(init?.headers);
    return new Response(new Uint8Array([1, 2, 3, 4]), {
      status: 206,
      headers: { 'Content-Range': 'bytes 0-3/100' },
    });
  };

  const res = await ddkFetch(
    'https://data.spicygov.ai/catalog/example.parquet',
    { headers: { Range: 'bytes=0-1023' } },
    { fetchImpl: mockFetch, retries: 1 }
  );

  assert.equal(res.status, 206);
  assert.equal(captured.url, 'https://data.spicygov.ai/catalog/example.parquet');
  assert.equal(captured.headers?.get('user-agent'), CIVICLEDGER_USER_AGENT);
  assert.equal(captured.headers?.get('range'), 'bytes=0-1023');
});

test('ddkFetch retries transient 409 and 503 responses and succeeds on subsequent attempt', async () => {
  let attempts = 0;
  const mockFetch: typeof fetch = async () => {
    attempts += 1;
    if (attempts === 1) return new Response('conflict', { status: 409 });
    if (attempts === 2) return new Response('unavailable', { status: 503 });
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Last-Modified': 'Wed, 16 Dec 2026 00:00:00 GMT',
      },
    });
  };

  const result = await ddkFetchJsonWithMeta<{ ok: boolean }>(
    'https://ddk.spicygov.ai/manifest.json',
    { fetchImpl: mockFetch, retries: 3, timeoutMs: 5000 }
  );

  assert.equal(attempts, 3);
  assert.deepEqual(result.data, { ok: true });
  assert.equal(result.lastModified, 'Wed, 16 Dec 2026 00:00:00 GMT');
});

test('assertAllowedDdkUrl and ddkFetch reject disallowed hosts and non-HTTPS URLs before calling fetch', async () => {
  let called = false;
  const mockFetch: typeof fetch = async () => {
    called = true;
    return new Response('should not run', { status: 200 });
  };

  assert.throws(
    () => assertAllowedDdkUrl('https://example.com/data.parquet'),
    /Disallowed DDK host/
  );
  assert.throws(
    () => assertAllowedDdkUrl('http://data.spicygov.ai/data.parquet'),
    /Disallowed DDK host/
  );

  await assert.rejects(
    () =>
      ddkFetch('https://evil.example.com/secret.json', undefined, {
        fetchImpl: mockFetch,
      }),
    /Disallowed DDK host/
  );
  assert.equal(called, false);

  const headers = buildDdkRequestHeaders({ Range: 'bytes=0-63' });
  assert.equal(headers.get('user-agent'), CIVICLEDGER_USER_AGENT);
  assert.equal(headers.get('range'), 'bytes=0-63');
});

/** Runs a real HTTP server and a fetch that sends allowed catalog URLs to it. */
async function withCatalogServer(
  listener: RequestListener,
  run: (fetchImpl: typeof fetch) => Promise<void>
): Promise<void> {
  const server = createServer(listener);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const fetchImpl: typeof fetch = (input, init) =>
    fetch(`http://127.0.0.1:${port}${new URL(String(input)).pathname}`, init);
  try {
    await run(fetchImpl);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

test('a body that stalls after its headers is timed out and retried', async () => {
  let requests = 0;
  await withCatalogServer(
    (_req, res) => {
      requests += 1;
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': '8' });
      res.write('PAR1');
      if (requests > 1) res.end('PAR1');
    },
    async (fetchImpl) => {
      const buffer = await ddkFetchArrayBuffer('https://data.spicygov.ai/table.parquet', {
        fetchImpl,
        timeoutMs: 100,
        retries: 1,
      });
      assert.equal(new TextDecoder().decode(buffer), 'PAR1PAR1');
      assert.equal(requests, 2);

      requests = 0;
      await assert.rejects(
        ddkFetchArrayBuffer('https://data.spicygov.ai/table.parquet', {
          fetchImpl,
          timeoutMs: 100,
          retries: 0,
        }),
        { name: 'AbortError' }
      );
    }
  );
});

test('a slow download that keeps moving is allowed to run past the stall limit', async () => {
  await withCatalogServer(
    (_req, res) => {
      res.writeHead(200);
      let sent = 0;
      const timer = setInterval(() => {
        res.write('x');
        sent += 1;
        if (sent === 8) {
          clearInterval(timer);
          res.end();
        }
      }, 40);
    },
    async (fetchImpl) => {
      const buffer = await ddkFetchArrayBuffer('https://data.spicygov.ai/large.parquet', {
        fetchImpl,
        timeoutMs: 200,
        retries: 0,
      });
      assert.equal(buffer.byteLength, 8);
    }
  );
});

test('the caller can cancel while the body is still arriving', async () => {
  await withCatalogServer(
    (_req, res) => {
      res.writeHead(200);
      res.write('start');
    },
    async (fetchImpl) => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(), 40);
      await assert.rejects(
        ddkFetch('https://data.spicygov.ai/x.json', { signal: controller.signal }, { fetchImpl, timeoutMs: 5000 }),
        { name: 'AbortError' }
      );
    }
  );
});

test('redirects are followed on allowed hosts and refused everywhere else', async () => {
  const visited: string[] = [];
  const redirectTo = (location: string): typeof fetch => async (input) => {
    visited.push(String(input));
    return visited.length === 1
      ? new Response(null, { status: 302, headers: { Location: location } })
      : new Response('ok', { status: 200 });
  };

  const res = await ddkFetch('https://data.spicygov.ai/old.json', undefined, {
    fetchImpl: redirectTo('/new.json'),
  });
  assert.equal(await res.text(), 'ok');
  assert.deepEqual(visited, ['https://data.spicygov.ai/old.json', 'https://data.spicygov.ai/new.json']);

  visited.length = 0;
  await assert.rejects(
    ddkFetch('https://data.spicygov.ai/old.json', undefined, {
      fetchImpl: redirectTo('http://169.254.169.254/latest/meta-data/'),
    }),
    /Disallowed DDK host/
  );
  assert.deepEqual(visited, ['https://data.spicygov.ai/old.json']);
});
