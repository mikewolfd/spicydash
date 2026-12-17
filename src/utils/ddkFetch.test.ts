import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CIVICLEDGER_USER_AGENT,
  assertAllowedDdkUrl,
  buildDdkRequestHeaders,
  ddkFetch,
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
