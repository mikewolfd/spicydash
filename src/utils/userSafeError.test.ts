import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { fetchApiJson } from './api.ts';
import {
  ApiError,
  classifyFetchError,
  sanitizeUserErrorText,
} from './userSafeError.ts';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe('userSafeError & fetchApiJson', () => {
  it('sanitizes raw technical error strings', () => {
    const cases = [
      'Failed to fetch',
      'Unexpected token < in JSON at position 0',
      'HTTP 500 Internal Server Error',
      'NetworkError when attempting to fetch resource.',
      '<!doctype html><html><body>502</body></html>',
    ];
    for (const raw of cases) {
      const safe = sanitizeUserErrorText(raw, 'search results');
      assert.ok(
        !/failed to fetch|unexpected token|http 500|networkerror|<!doctype/i.test(safe),
        `Leaked raw error text for "${raw}": ${safe}`
      );
      assert.ok(safe.includes('search results'));
    }
  });

  it('classifies 404 and 400 responses as non-retryable without leaking status codes', async () => {
    for (const status of [400, 404]) {
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ error: `HTTP ${status} raw backend error` }), {
          status,
          headers: { 'content-type': 'application/json' },
        })) as typeof fetch;

      await assert.rejects(
        () => fetchApiJson('/api/entities/bill-diff/does-not-exist'),
        (err: unknown) => {
          assert.ok(err instanceof ApiError);
          assert.equal(err.retryable, false);
          assert.ok(!/\b40[04]\b|http\s*40/i.test(err.message));
          return true;
        }
      );
    }
  });

  it('classifies 500 raw bodies, 200 HTML proxy responses, network failures, and timeouts as retryable without leaks', async () => {
    // 500 raw text
    globalThis.fetch = (async () =>
      new Response('Internal Server Error: stack trace here', {
        status: 500,
        headers: { 'content-type': 'text/plain' },
      })) as typeof fetch;
    await assert.rejects(
      () => fetchApiJson('/api/search?q=epa'),
      (err: unknown) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.retryable, true);
        assert.ok(!/500|stack trace|internal server error/i.test(err.message));
        return true;
      }
    );

    // 200 HTML proxy response
    globalThis.fetch = (async () =>
      new Response('<!DOCTYPE html><html><body>Login</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      })) as typeof fetch;
    await assert.rejects(
      () => fetchApiJson('/api/search?q=epa'),
      (err: unknown) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.kind, 'bad-response');
        assert.equal(err.retryable, true);
        assert.ok(!/unexpected token|html|doctype/i.test(err.message));
        return true;
      }
    );

    // Network failure
    globalThis.fetch = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;
    await assert.rejects(
      () => fetchApiJson('/api/search?q=epa'),
      (err: unknown) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.kind, 'network');
        assert.equal(err.retryable, true);
        assert.ok(!/failed to fetch/i.test(err.message));
        return true;
      }
    );

    // Timeout
    const abortErr = Object.assign(new Error('The operation was aborted.'), {
      name: 'AbortError',
    });
    const info = classifyFetchError(abortErr, 'this dashboard');
    assert.equal(info.kind, 'timeout');
    assert.equal(info.retryable, true);
    assert.ok(info.userMessage.includes('too long'));
  });
});
