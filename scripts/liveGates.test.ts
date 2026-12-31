import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { DDK_ALLOWED_CATALOG_HOST } from '../src/config/catalogUrls.ts';
import { ALL_ARCHETYPES } from '../src/data/archetypeRegistry.ts';
import type { MultiCatalogSearchResponse } from '../src/types/entities.ts';
import { checkBundleSizes, MAX_ENTRY_JS_GZIP_BYTES, MAX_HOME_IMAGE_BYTES } from './check-bundle.ts';
import {
  findBillProblems,
  findRecordProblems,
  findUncoveredBillProblems,
  findUnprovenZeros,
} from './check-coverage.ts';
import { DASHBOARD_CATALOG } from '../src/data/dashboardCatalog.ts';
import { findUncoveredRecordTypes, findWronglyEmptyTypes, listDashboards, runTruthCase, selectTruthCases } from './check-data.ts';
import { findWeightProblems, MAX_SOURCE_TABLE_BYTES } from './check-page-weight.ts';
import { CASES, findAnswerProblem, findOfflineProblems } from './check-search.ts';
import { compareWithSource, parsePrintedNumber, type Shown } from './dataTruth.ts';
import { latestFullYear, printedDay, TRUTH_CASES, type SiteView, type SourceView, type TruthCase } from './dataTruthCases.ts';
import { EMPTY_RECORD_TYPES, sampleRecord, SAMPLE_RECORDS } from './sampleRecords.ts';

// --- Page weight gate ------------------------------------------------------------------

test('page weight gate: a page over its limit names its largest files, and a whole source table fails at any total', () => {
  const lists = { url: 'http://localhost/data/directory-lists.json.gz', bytes: 100_000 };
  const table = { url: `https://${DDK_ALLOWED_CATALOG_HOST}/tables/members.parquet`, bytes: MAX_SOURCE_TABLE_BYTES };
  assert.deepEqual(findWeightProblems([lists, table], 200_000), []);
  assert.match(findWeightProblems([lists, table], 120_000).join(), /150 KB of data, over the limit of 120 KB.*100 KB http.*directory-lists/);
  // A table that is read in ranges arrives in several downloads.
  assert.match(findWeightProblems([table, table], 200_000).join(), /reads 100 KB of a source table: .*members\.parquet/);
  assert.deepEqual(findWeightProblems([table, table], 200_000, 'members'), []);
  assert.match(findWeightProblems([table, table], 200_000, 'judges').join(), /members\.parquet/);
  const block = (bytes: number) => [{ url: `https://${DDK_ALLOWED_CATALOG_HOST}/tables/bill_cosponsors.parquet`, bytes }];
  assert.deepEqual(findWeightProblems(block(200_000), 600_000), [], 'a page reads one block of a table in the order of its key');
  assert.match(findWeightProblems(block(400_000), 600_000).join(), /reads 400 KB of a source table/);
  assert.match(findWeightProblems([], 200_000).join(), /loaded no data/);
});

// --- Data gate -------------------------------------------------------------------------

const figure = (text: string, numericValue?: number): Shown => ({ kind: 'figure', text, numericValue });

test('a printed number is read with its rounding', () => {
  assert.deepEqual(parsePrintedNumber('$7.01T'), { value: 7.01e12, step: 1e10 });
  assert.deepEqual(parsePrintedNumber('1,143'), { value: 1143, step: 1 });
  assert.deepEqual(parsePrintedNumber('-$2.5M'), { value: -2.5e6, step: 1e5 });
  assert.equal(parsePrintedNumber('Not reported'), null);
  assert.equal(parsePrintedNumber('6–2'), null);
});

test('data gate: rounding passes, any other difference fails', () => {
  const pass: Array<[Shown, Parameters<typeof compareWithSource>[1]]> = [
    [figure('$7.01T', 7_009_986_000_000), 7_009_986_000_000],
    [figure('59'), 59],
    [figure('$35K'), 35_325.46],
    [{ kind: 'list', items: ['b', 'a'] }, ['a', 'b']],
    [{ kind: 'text', text: '6-2' }, '6-2'],
  ];
  for (const [shown, truth] of pass) assert.equal(compareWithSource(shown, truth), null, JSON.stringify(shown));

  const fail: Array<[Shown | null, Parameters<typeof compareWithSource>[1], RegExp]> = [
    [null, 59, /not shown/],
    [figure('58'), 59, /shows 58, the source gives 59/],
    [figure('6,000'), 6_001, /the source gives 6001/],
    [figure('$7.02T'), 7_009_986_000_000, /the source gives/],
    [figure('$7.01T', 7_100_000_000_000), 7_009_986_000_000, /carries the value 7100000000000/],
    [figure('Not reported'), 12, /not a number/],
    [figure('0'), 0, /proves nothing/],
    [{ kind: 'list', items: ['a'] }, ['a', 'b'], /1 missing \(b\)/],
    [{ kind: 'list', items: ['a', 'b', 'c'] }, ['a', 'b'], /1 not in the source \(c\)/],
    [{ kind: 'list', items: ['a', 'a'] }, ['a'], /2 shown, 1 in the source/],
    [{ kind: 'list', items: [] }, [], /proves nothing/],
    [{ kind: 'text', text: '6-3' }, '6-2', /shows "6-3"/],
  ];
  for (const [shown, truth, expected] of fail) assert.match(compareWithSource(shown, truth) ?? '(passed)', expected);
});

const NO_SITE: SiteView = {
  record: async () => null,
  connections: async () => null,
  dashboard: async () => { throw new Error('dashboard failed to load'); },
  allDashboards: async () => [],
  billSummary: async () => '',
  topicFigure: async () => null,
  recordTableTotal: async () => figure('0'),
};
const NO_SOURCE: SourceView = { rows: async () => [], select: async () => [] };

test('data gate: an error or an empty source is a failed case, never a skipped one', async () => {
  const base: TruthCase = { covers: 'x', what: 'y', shown: async () => figure('5'), truth: async () => 5 };
  assert.equal((await runTruthCase(base, NO_SITE, NO_SOURCE)).problem, null);
  assert.match((await runTruthCase({ ...base, truth: async () => { throw new Error('no table'); } }, NO_SITE, NO_SOURCE)).problem ?? '', /no table/);
  assert.match((await runTruthCase({ ...base, truth: async () => Number.NaN }, NO_SITE, NO_SOURCE)).problem ?? '', /no usable number/);
  for (const c of TRUTH_CASES) {
    const { label, problem } = await runTruthCase(c, NO_SITE, NO_SOURCE);
    assert.ok(problem, `${label} passes on an empty site and an empty source`);
  }
});

test('data gate: every record type has a case, a missing one is reported, and --only must match', () => {
  const types = ALL_ARCHETYPES.map((a) => a.id);
  assert.deepEqual(findUncoveredRecordTypes(TRUTH_CASES, types), []);
  assert.deepEqual(findUncoveredRecordTypes(TRUTH_CASES.filter((c) => c.covers !== 'court'), types), ['court']);
  assert.ok(TRUTH_CASES.length >= 30);
  assert.throws(() => selectTruthCases(TRUTH_CASES, ['--only=nothing']), /matches no case/);
});

test('data gate: a record type called empty fails as soon as the source has a record of it', async () => {
  const link = { relationship_type: 'director_of', subject_kind: 'organization' };
  const withRows = (rows: Array<Record<string, unknown>>): SourceView => ({ ...NO_SOURCE, select: async () => rows });
  assert.deepEqual(await findWronglyEmptyTypes(withRows([link]), ['corporate-insider']), []);
  assert.match((await findWronglyEmptyTypes(withRows([{ ...link, subject_kind: 'person' }]), ['corporate-insider']))[0], /source has 1 records/);
  assert.match((await findWronglyEmptyTypes(NO_SOURCE, ['court']))[0], /uncounted/);
});

test('data gate: a real case fails when the page and the source disagree', async () => {
  const testimony = TRUTH_CASES.find((c) => c.covers === 'hospital-research');
  assert.ok(testimony);
  const { key } = sampleRecord('hospital-research');
  const edge = { relationship_type: 'testified_representing', subject_entity_id: 'person:1', object_entity_id: key, is_current: false };
  const source: SourceView = { ...NO_SOURCE, select: async () => [edge, edge, { ...edge, object_entity_id: 'org:other' }] };
  const siteWith = (value: string): SiteView => ({
    ...NO_SITE,
    record: async () => ({ stats: [{ label: 'Congressional testimony', value, plainNote: '', stafferNote: '' }] }) as unknown as Awaited<ReturnType<SiteView['record']>>,
  });
  assert.equal((await runTruthCase(testimony, siteWith('2'), source)).problem, null);
  assert.match((await runTruthCase(testimony, siteWith('3'), source)).problem ?? '', /shows 3, the source gives 2/);
});

test('data gate: a dashboard that is missing, listed twice or failed to build fails the combined list', async () => {
  const combined = TRUTH_CASES.find((c) => c.covers === 'all dashboards');
  assert.ok(combined);
  const insights = DASHBOARD_CATALOG.map((d) => ({ id: d.slug }));
  const problemWith = async (load: () => string[]) => (await runTruthCase(combined, { ...NO_SITE, allDashboards: async () => load() }, NO_SOURCE)).problem;
  assert.equal(await problemWith(() => listDashboards({ insights })), null);
  assert.match((await problemWith(() => listDashboards({ insights: insights.slice(1) }))) ?? '', /1 missing/);
  assert.match((await problemWith(() => listDashboards({ insights: [...insights, insights[0]] }))) ?? '', /29 shown, 28/);
  assert.match((await problemWith(() => listDashboards({ insights, failedIds: ['bankruptcy-filings'] }))) ?? '', /bankruptcy-filings \(failed to build\)/);
  // What the server did on 8438731: one dashboard without a chart value took down the whole list.
  assert.match((await problemWith(() => { throw new Error('Missing dashboard measures for bankruptcy-filings'); })) ?? '', /bankruptcy-filings/);
});

test('data gate: Lilly lobbying uses release asOf date instead of max(dt_posted) across Feb 1 cutoff', async () => {
  const lobbying = TRUTH_CASES.find((c) => c.covers === 'corporate-family' && c.what.includes('lobbying costs'));
  assert.ok(lobbying);
  const rows = [
    { client_name: 'Eli Lilly and Company', client_id: 'c1', registrant_id: 'r1', filing_type: 'Q4', filing_year: 2025, filing_period: 'fourth_quarter', dt_posted: '2026-01-20', expenses: 100 },
    { client_name: 'Eli Lilly and Company', client_id: 'c1', registrant_id: 'r1', filing_type: 'Q4', filing_year: 2026, filing_period: 'fourth_quarter', dt_posted: '2027-01-25', expenses: 250 },
  ];
  const sourceAt = (asOf: string): SourceView => ({ ...NO_SOURCE, asOf: async () => asOf, select: async () => rows });
  const siteWith = (value: string, numericValue: number, periodLabel: string, asOfDate: string): SiteView => ({
    ...NO_SITE,
    record: async () => ({
      stats: [{ label: 'Spent on lobbying', value, numericValue, periodLabel, asOfDate, plainNote: '', stafferNote: '' }],
    }) as unknown as Awaited<ReturnType<SiteView['record']>>,
  });
  // On Feb 1, 2027 both sides select 2026 even though the newest filing dt_posted is Jan 25, 2027.
  assert.equal((await runTruthCase(lobbying, siteWith('$250', 250, '2026', 'Feb 1, 2027'), sourceAt('2027-02-01'))).problem, null);
  assert.match((await runTruthCase(lobbying, siteWith('$100', 100, '2025', 'Feb 1, 2027'), sourceAt('2027-02-01'))).problem ?? '', /shows \$100, the source gives 250/);
  assert.equal((await runTruthCase(lobbying, siteWith('$100', 100, '2025', 'Jan 31, 2027'), sourceAt('2027-01-31'))).problem, null);
  assert.match((await runTruthCase(lobbying, siteWith('$250', 250, '2026', 'Jan 31, 2027'), sourceAt('2027-01-31'))).problem ?? '', /a text is shown where a figure is expected/);
  const badPeriod = await lobbying.shown(siteWith('$250', 250, '2026', 'Jan 31, 2027'));
  assert.match(badPeriod?.kind === 'text' ? badPeriod.text : '', /does not match asOfDate/);
});

test('data gate: printed dates are compared by day, and a year counts once all four quarters are in', () => {
  assert.equal(printedDay('Dec 21, 2026'), '2026-12-21');
  assert.equal(printedDay('2026-12-21'), '2026-12-21');
  assert.equal(printedDay('Not reported'), 'Not reported');
  const reports = (year: number, perQuarter: number[]) =>
    perQuarter.flatMap((n, q) => Array.from({ length: n }, () => ({ filing_year: year, filing_period: `Q${q + 1}` })));
  assert.equal(latestFullYear([...reports(2024, [8, 9, 8, 9]), ...reports(2025, [8, 8, 9, 8]), ...reports(2026, [8, 8, 8, 1])]), 2025);
});

// --- Coverage gate -----------------------------------------------------------------------

type Dossier = Parameters<typeof findUnprovenZeros>[0];
const page = (stats: Array<Partial<Dossier['stats'][number]>>, rows = 0): Dossier => ({
  title: 'Nancy Pelosi',
  stats: stats.map((s) => ({ label: 'Recorded actions', value: '', plainNote: '', stafferNote: '', ...s })),
  tables: [{ id: 'bill-actions', title: '', subtitle: '', columns: [], rows: Array.from({ length: rows }, (_, i) => ({ id: String(i), cells: {} })) }],
});

test('coverage gate: a wrong count, a missing page and an empty source fail', () => {
  assert.deepEqual(findBillProblems('b', page([{ value: '1,084' }], 1084), 1084), []);
  assert.match(findBillProblems('b', page([{ value: '80' }], 84), 84)[0], /figure 80, table 84 rows, source 84/);
  assert.match(findBillProblems('b', page([{ value: '84' }], 60), 84)[0], /table 60 rows/);
  assert.match(findBillProblems('b', page([{ value: '0' }], 0), 0)[0], /proves nothing/);
  assert.match(findBillProblems('b', page([]), 84)[0], /\(missing\)/);
  assert.match(findBillProblems('b', null, 84)[0], /does not exist/);
});

test('coverage gate: a bill outside the table must say so', () => {
  const uncovered = { state: 'not_covered' as const, reason: 'before the 108th Congress' };
  assert.deepEqual(findUncoveredBillProblems('b', page([{ value: 'Not covered', coverage: uncovered }]), 0), []);
  assert.match(findUncoveredBillProblems('b', page([{ value: '0', coverage: uncovered }]), 0)[0], /expected "not covered", got "0"/);
  assert.match(findUncoveredBillProblems('b', page([{ value: 'Not covered', coverage: uncovered }]), 12)[0], /choose an older bill/);
});

test('coverage gate: a 0 without proof of a complete read fails, also when coverage is not stated', () => {
  const zeros = findUnprovenZeros(
    page([
      { label: 'No coverage field', value: '0' },
      { label: 'Sample', value: '$0', coverage: { state: 'partial_sample', loadedRows: 1, sourceTotalRows: 9, matchedInSample: 0, reason: '' } },
      { label: 'Checked', value: '0', coverage: { state: 'confirmed_empty' } },
      { label: 'Ten', value: '10' },
    ])
  );
  assert.deepEqual(zeros.map((z) => z.match(/"([^"]+)"/)?.[1]), ['No coverage field', 'Sample']);
});

test('coverage gate: a page that is missing or about something else fails', () => {
  const record = sampleRecord('member-of-congress');
  assert.deepEqual(findRecordProblems(record, page([])), []);
  assert.match(findRecordProblems(record, null)[0], /not found/);
  assert.match(findRecordProblems(record, { ...page([]), notFound: true })[0], /not found/);
  assert.match(findRecordProblems(record, { ...page([]), title: 'Members of Congress' })[0], /expected "Pelosi"/);
});

test('sample records are identifiers, not names of tables or relationships', () => {
  assert.equal(SAMPLE_RECORDS.length + EMPTY_RECORD_TYPES.length, ALL_ARCHETYPES.length);
  for (const r of SAMPLE_RECORDS) assert.doesNotMatch(r.key, /^[a-z]+(?:[_-][a-z]+)+$/, r.key);
});

// --- Search gate ---------------------------------------------------------------------------

test('search gate, offline: all queries are understood as stated, and a wrong one is reported', () => {
  assert.equal(CASES.length, 80);
  assert.deepEqual(findOfflineProblems(), []);
  const wrong = findOfflineProblems([
    { id: 1, query: 'medicaire', offline: 'words medicaire' },
    { id: 2, query: 'obamacare', offline: 'alias bill-diff/117-hr-3684' },
    { id: 3, query: 'HR 1', offline: 'words hr 1' },
  ]);
  assert.equal(wrong.length, 3);
  assert.match(wrong[0], /understood as "typo Medicare"/);
});

test('search gate: empty answers and look-alikes fail', () => {
  const answer = (matches: Array<Partial<MultiCatalogSearchResponse['matches'][number]>>) =>
    ({ query: '', matches: matches.map((m) => ({ subtitle: '', ...m })) }) as unknown as MultiCatalogSearchResponse;
  const problem = (id: number, res: MultiCatalogSearchResponse) => {
    const c = CASES.find((x) => x.id === id);
    assert.ok(c);
    return findAnswerProblem(c, res, [], []);
  };
  const byQuery = (query: string) => CASES.find((c) => c.query === query)?.id ?? 0;
  for (const query of ['40 CFR', 'john roberts', 'mike johnson', 'epa', 'pfizer', 'nancy pelosi']) assert.ok(problem(byQuery(query), answer([])), query);

  assert.match(problem(byQuery('mike johnson'), answer([{ archetype: 'pac-committee', key: 'x', title: 'Mike Johnson Victory' }])) ?? '', /must be member-of-congress/);
  assert.equal(problem(byQuery('mike johnson'), answer([{ archetype: 'member-of-congress', key: 'x', title: 'Mike Johnson' }])), null);
  assert.ok(problem(byQuery('40 CFR'), answer([{ archetype: 'federal-rule', key: 'x', title: 'A rule about something else' }])));
  assert.equal(problem(byQuery('40 CFR'), answer([{ archetype: 'federal-rule', key: 'x', title: 'Closure -- 40 CFR Part 264' }])), null);
  const twins = [{ archetype: 'federal-judge' as const, key: '1391841', title: 'John Roberts' }, { archetype: 'lobbyist-witness' as const, key: 'b', title: 'John Roberts' }];
  assert.ok(problem(byQuery('john roberts'), answer(twins)), 'two people without a distinguishing line');
  assert.equal(problem(byQuery('john roberts'), answer(twins.map((t) => ({ ...t, subtitle: t.key })))), null);
  const otherJudge = twins.map((t) => ({ ...t, key: `x-${t.key}`, subtitle: t.key }));
  assert.match(problem(byQuery('john roberts'), answer(otherJudge)) ?? '', /1391841/, 'another John Roberts first');
  assert.match(problem(byQuery('epa'), answer([{ archetype: 'federal-agency', key: 'urn:ref:federal-register-agency:1', title: 'Environmental Protection Agency' }])) ?? '', /agency:145/);
});

// --- Bundle gate ---------------------------------------------------------------------------

function bundleOf(files: Record<string, string | Buffer>): ReturnType<typeof checkBundleSizes> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bundle-gate-'));
  try {
    for (const [file, content] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, 'dist', file)), { recursive: true });
      fs.writeFileSync(path.join(dir, 'dist', file), content);
    }
    return checkBundleSizes(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** A script of random text, which gzip cannot shrink below three quarters. */
const bulk = (bytes: number) => `export const s="${crypto.randomBytes(bytes).toString('base64')}";`;

test('bundle gate: preloaded and statically imported chunks count towards the first load', () => {
  const html = '<link rel="stylesheet" href="/assets/i.css"><link rel="modulepreload" href="/assets/vendor.js"><script type="module" src="/assets/i.js"></script>';
  const base = { 'index.html': html, 'assets/i.css': 'a{}', 'assets/vendor.js': 'export const v=1;', 'assets/i.js': 'import{v}from"./vendor.js";import("./lazy.js");' };
  const lazy = { 'assets/lazy.js': 'export const l=1;' };
  const good = bundleOf({ ...base, ...lazy });
  assert.deepEqual(good.failures, []);
  assert.deepEqual(good.assets.filter((a) => a.isEntry).map((a) => a.file), ['i.css', 'i.js', 'vendor.js']);

  const big = bulk(MAX_ENTRY_JS_GZIP_BYTES);
  assert.match(bundleOf({ ...base, ...lazy, 'assets/vendor.js': big }).failures[0], /First-load JS/);
  const chained = { ...base, ...lazy, 'assets/vendor.js': 'import"./deep.js";', 'assets/deep.js': big };
  assert.match(bundleOf(chained).failures[0], /First-load JS/);
  assert.deepEqual(bundleOf({ ...base, 'assets/lazy.js': big }).failures, []);
  assert.match(bundleOf({ 'index.html': html, 'assets/i.css': 'a{}', 'assets/i.js': 'x' }).failures[0], /did not write/);
  assert.match(bundleOf({ 'index.html': '<html></html>', 'assets/other.js': 'x' }).failures.join(), /No entry JS.*No stylesheet/);
});

test('bundle gate: catches eager encoder code, inline WASM and model preloads while allowing a lazy encoder', () => {
  const html = '<link rel="stylesheet" href="/assets/i.css"><script type="module" src="/assets/i.js"></script>';
  const files = {
    'index.html': html, 'assets/i.css': 'a{}', 'assets/i.js': 'import("./browserQueryEncoder-test.js");',
    'assets/browserQueryEncoder-test.js': 'Tier1EncoderHandle.fromFsq1Bytes(bytes);',
  };
  assert.deepEqual(bundleOf(files).failures, []);
  for (const eager of ['import "./browserQueryEncoder-test.js";', 'handle.fromFsq1Bytes(model);',
    'const src="data:application/wasm;base64,AGFzbQEAAAA=";']) {
    assert.match(bundleOf({ ...files, 'assets/i.js': eager }).failures.join(), /First load includes/);
  }
  for (const asset of ['model.fsq1', 'module.wasm?v=1']) {
    const link = `<link rel="preload" as="fetch" href="/assets/${asset}">`;
    assert.match(bundleOf({ ...files, 'index.html': html + link }).failures.join(), /First load includes/);
  }
});

test('bundle gate: a heavy Home picture fails, an unused one does not', () => {
  const files = {
    'index.html': '<link rel="stylesheet" href="/assets/i.css"><script type="module" src="/assets/i.js"></script>',
    'assets/i.css': 'a{}',
    'assets/i.js': 'const src="/src/assets/images/hero.jpg";',
  };
  const heavy = Buffer.alloc(MAX_HOME_IMAGE_BYTES + 1);
  assert.match(bundleOf({ ...files, 'src/assets/images/hero.jpg': heavy }).failures[0], /hero\.jpg/);
  assert.deepEqual(bundleOf({ ...files, 'src/assets/images/unused.jpg': heavy, 'src/assets/images/hero.jpg': 'x' }).failures, []);
});
