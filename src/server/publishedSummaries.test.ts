import assert from 'node:assert/strict';
import test from 'node:test';
import { buildTableSnippets } from '../utils/ddkBridge.ts';
import { measuredCounts, optionalSortValue, reportedYes, witnessMeasures } from './dashboardSources.ts';
import { docketCoverage, openPaymentsTotals } from './publishedSummaries.ts';

const pair = (category: string, state?: string) =>
  ['Covered Recipient Physician', 'Covered Recipient Non-Physician Practitioner'].map((recipient_type, i) => ({
    program_year: 2024, payment_category: category, recipient_type, country_code: 'US',
    aggregation_level: state ? 'states' : 'national', state,
    category_amount_usd: i ? '0.02' : '1.10', category_payment_count: i ? 0 : 3,
  }));
const national = [...pair('General'), ...pair('Research')];
const geo = pair('General', 'FL');

test('CMS totals keep geography, year, payment category and recipient group separate', () => {
  const data = [
    ...national, ...geo, ...pair('Research', 'FL'),
    { ...geo[0], country_code: 'CA' },
    { ...national[0], program_year: 2023 },
    { ...national[0], recipient_type: 'Teaching Hospital', category_amount_usd: '999' },
    { ...national[0], aggregation_level: 'recipients' },
  ];
  assert.deepEqual(openPaymentsTotals(data.reverse()), {
    year: 2024,
    general: { category: 'General', amount: 1.12, payments: 3 },
    research: { category: 'Research', amount: 1.12, payments: 3 },
    states: [{ category: 'FL', state: 'FL', amount: 1.12, payments: 3 }],
  });
});

test('A partial CMS release, duplicated summary or missing value cannot become a total', () => {
  const rows = [...national, ...geo];
  assert.throws(() => openPaymentsTotals([...rows, { ...national[0], program_year: 2025 }]));
  assert.throws(() => openPaymentsTotals([...rows, national[0]]), /duplicate/);
  assert.throws(() => openPaymentsTotals([...national, geo[0], geo[0]]), /duplicate/);
  assert.throws(() => openPaymentsTotals(rows.slice(1)), /Missing/);
  for (const value of [null, '', ' ', 'unknown']) {
    assert.throws(() => openPaymentsTotals([{ ...rows[0], category_amount_usd: value }, ...rows.slice(1)]), /Invalid/);
  }
});

test('Archive coverage checks all row groups and refuses ambiguous snapshot statistics', () => {
  const group = (date: string, missing?: number) => ({
    num_rows: 10,
    columns: [
      { meta_data: { path_in_schema: ['dump_date'], statistics: { min_value: date, max_value: date, null_count: 0 } } },
      { meta_data: { path_in_schema: ['date_filed'], statistics: { null_count: missing, max_value: new Date('2022-09-20') } } },
    ],
  });
  const date = '2022-09-19';
  const check = (last: ReturnType<typeof group>, num_rows = 20) => docketCoverage({
    num_rows, row_groups: [group(date, 0), last],
  } as unknown as Parameters<typeof docketCoverage>[0]);
  assert.deepEqual(check(group(date, 2)), { date, missing: 2, laterDate: true });
  assert.throws(() => check(group(date)), /Incomplete/);
  assert.throws(() => check(group('2022-09-20', 1)), /Inconsistent/);
  assert.throws(() => check(group(date, 1), 21), /Inconsistent/);
});

test('Decisions count independently from identified appearances and lobbyists', () => {
  const { accepted, distinctWitnessCount, distinctLobbyistCount } = witnessMeasures([
    { decision: 'accepted', witness_key: 'old', witness_key_current: 'new', lda_lobbyist_id: 'L' },
    { decision: 'accept', witness_key: 'new', external_native_id: 'L' },
    { decision: 'accepted', witness_key: ' ', lda_lobbyist_id: null },
    { decision: 'rejected', witness_key: 'other', external_native_id: 'M' },
  ]);
  assert.deepEqual([accepted.length, distinctWitnessCount, distinctLobbyistCount], [3, 1, 1]);
  assert.deepEqual([true, ' Yes ', 'No', false, null].map(reportedYes), [true, true, false, false, false]);
  assert.deepEqual(optionalSortValue('pct', 0), { pct: 0 });
  assert.deepEqual(optionalSortValue('pct', ' '), {});
});

test('A manifest-only table has a working source URL and query without a graph node', () => {
  const tableName = 'refspec.identifier-definitions';
  const parquetUrl = 'https://data.spicygov.ai/ddk-catalogs/refspec/data/example/identifier-definitions.parquet';
  const snippets = buildTableSnippets([{ tableName, parquetUrl, plainRole: '', filterHint: '' }], tableName, null);
  assert.equal(snippets.parquetUrl, parquetUrl);
  assert.equal(snippets.isLiveUrl, true);
  assert.ok(snippets.duckdb.includes("'" + parquetUrl + "'"));
  assert.ok(snippets.python.includes(parquetUrl));
});

test('A chart can summarize multiple tables without misattributing the key figures', () => {
  const { stats, comparisonChart } = measuredCounts('Agency changes', 'Catalog totals', 'events', [
    ['Events', 1, 'One event'],
    ['Successors', 2, 'Two outcomes', 'successors'],
  ]);
  assert.deepEqual(stats.map(s => s.stafferNote), ['events', 'successors']);
  assert.deepEqual(comparisonChart.points.map(p => p.primaryLabel), stats.map(s => s.value));
});
