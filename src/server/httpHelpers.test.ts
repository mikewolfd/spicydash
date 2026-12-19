import assert from 'node:assert/strict';
import test from 'node:test';
import type { Request, Response } from 'express';
import { apiNotFoundHandler } from './httpHelpers.ts';
import { previewToCsv } from './catalogPreviewService.ts';

test('apiNotFoundHandler returns HTTP 404 with a JSON error envelope', () => {
  let statusCode = 200;
  let body: unknown = null;
  const fakeRes = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(payload: unknown) {
      body = payload;
      return this;
    },
  } as unknown as Response;

  apiNotFoundHandler({} as Request, fakeRes);
  assert.equal(statusCode, 404);
  assert.deepEqual(body, { error: 'API route not found' });
});

test('previewToCsv guards spreadsheet formulas while preserving negative numbers', () => {
  const csv = previewToCsv({
    tableName: 'budget_test',
    rowCount: 2,
    columns: ['label', 'amount'],
    rows: [
      { label: '=1+1', amount: '-42.5' },
      { label: 'Plain, "quoted"', amount: '-1+2' },
    ],
  });
  const lines = csv.split('\n');
  assert.equal(lines[0], 'label,amount');
  assert.equal(lines[1], "'=1+1,-42.5");
  assert.equal(lines[2], '"Plain, ""quoted""",\'-1+2');
});
