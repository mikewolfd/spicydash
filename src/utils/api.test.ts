import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countCsvDataRows, fetchCsvDownload } from './api.ts';
import { formatCsvScopeComment } from './downloadFile.ts';
import { ApiError } from './userSafeError.ts';

const CSV = `${formatCsvScopeComment('3 matches in the first 3 of 90 records, "as filed"')}
Client,Note
"Acme, Inc.","line one
line two"
Beta,
Gamma,ok`;

function csvResponse(body: BodyInit, rowCount: string): Response {
  return new Response(body, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': 'attachment; filename="lobbying.csv"',
      'x-export-row-count': rowCount,
    },
  });
}

const isApiError = (kind: ApiError['kind']) => (err: unknown) =>
  err instanceof ApiError && err.kind === kind && err.retryable;

test('rows are counted by record, not by line', () => {
  assert.equal(countCsvDataRows(CSV), 3);
  assert.equal(countCsvDataRows('Client,Note'), 0);
  assert.equal(countCsvDataRows('Client,Note\n'), 0);
  assert.equal(countCsvDataRows('Client\nA\nB\n'), 2);
});

test('a complete CSV is returned with its name and row count', async () => {
  const result = await fetchCsvDownload('/x', undefined, { fetchImpl: async () => csvResponse(CSV, '3') });
  assert.equal(result.filename, 'lobbying.csv');
  assert.equal(result.rowCount, 3);
  assert.equal(await result.blob.text(), CSV);
});

test('a CSV with fewer rows than announced is an error, not a short file', async () => {
  await assert.rejects(
    fetchCsvDownload('/x', undefined, { fetchImpl: async () => csvResponse(CSV, '4') }),
    (err) => isApiError('bad-response')(err) && /before every row arrived/.test((err as Error).message)
  );
});

test('a stalled download times out and a cancelled one stops', async () => {
  const stalled: typeof fetch = async () =>
    csvResponse(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('Client\nA'));
        },
      }),
      '2'
    );
  await assert.rejects(
    fetchCsvDownload('/x', undefined, { fetchImpl: stalled, timeoutMs: 30 }),
    isApiError('timeout')
  );

  const controller = new AbortController();
  setTimeout(() => controller.abort(), 20);
  await assert.rejects(
    fetchCsvDownload('/x', undefined, { fetchImpl: stalled, signal: controller.signal }),
    { name: 'AbortError' }
  );
});
