import assert from 'node:assert/strict';
import test from 'node:test';
import { runSweep } from './check-values.ts';
import type { SiteGet } from './checkSite.ts';
import { judgeBar } from './readerSweeps.ts';
import { spread, type Sweep } from './sweep.ts';
import type { SourceView } from './truthCase.ts';
import { VALUE_SWEEPS } from './valueSweeps.ts';

const siteWith = (body: unknown): SiteGet => async <T>() => ({ status: 200, body: body as T });
const sourceWith = (rows: Record<string, unknown>[]): SourceView => ({ rows: async () => rows, select: async (_table, _columns, keep) => rows.filter(keep) });

test('values gate: a sweep that finds too little, or breaks, fails', async () => {
  const sweep = (run: Sweep['run']): Sweep => ({ covers: 'x', what: 'y', atLeast: 2, run });
  const passed = async (run: Sweep['run']) => (await runSweep(sweep(run), siteWith(null), sourceWith([]))).passed;
  assert.equal(await passed(async () => ({ checked: 2, problems: [] })), true);
  assert.equal(await passed(async () => ({ checked: 1, problems: [] })), false);
  assert.equal(await passed(async () => ({ checked: 9, problems: ['wrong'] })), false);
  assert.equal(await passed(async () => Promise.reject(new Error('no answer'))), false);
});

test('values gate: a bar has to open its records, or a list that says it is partial and is still useful', () => {
  const partial = { scopeNote: 'This list has the newest.', scannedRows: 5_000, sourceTotalRows: 493_450 };
  const bar = { primaryValue: 27_607 };
  assert.equal(judgeBar(bar, { totalRows: 27_607 }), null);
  assert.match(judgeBar(bar, { ...partial, totalRows: 91 }) ?? '', /too few/);
  assert.equal(judgeBar(bar, { ...partial, totalRows: 1_000 }), null);
  assert.match(judgeBar(bar, { totalRows: 1_000 }) ?? '', /does not say/);
  assert.match(judgeBar(bar, null) ?? '', /nothing/);
});

test('values gate: corrected SEC reports that the page counts as none are a problem', async () => {
  const sweep = VALUE_SWEEPS.find(({ covers }) => covers === 'sec-corporate-reports');
  assert.ok(sweep);
  const source = sourceWith([{ form: '10-K' }, { form: '10-K' }, { form: '10-K/A' }]);
  const page = (amendments: string) => siteWith({ insight: { tables: [{ id: 'sec-filing-coverage', rows: [{ id: 'sec-form-10-K', cells: { count: '2', amendments } }] }] } });
  assert.deepEqual(await sweep.run(page('1'), source), { checked: 2, problems: [] });
  assert.deepEqual((await sweep.run(page('0'), source)).problems, ['10-K/A: shows 0, the source has 1']);
});

test('values gate: a spread of a list is the same on each run and covers all of it', () => {
  assert.deepEqual(spread([1, 2, 3, 4, 5, 6], 3), [1, 3, 5]);
  assert.deepEqual(spread([1, 2], 5), [1, 2]);
});
