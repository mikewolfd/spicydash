import assert from 'node:assert/strict';
import test from 'node:test';
import { DASHBOARD_DIRECTORY_BY_ID } from '../../data/dashboardDirectory.ts';
import type { InsightDashboard } from '../../types/entities.ts';
import { withCardFigures } from '../dashboardSources.ts';
import { transformCorporateDistress } from './extended/corporateDistress.ts';
import { countStat, usdStat } from './insightStats.ts';
import { buildCanonicalDashboardFromParts, getRequiredLegacyIdsForSlug } from './mergedInsights.ts';

function seed(id: string): InsightDashboard {
  const found = DASHBOARD_DIRECTORY_BY_ID.get(id);
  assert.ok(found, `No directory entry for ${id}`);
  return found;
}

const count = (key: string, label: string, value: number) =>
  countStat({ key, label, value, plainNote: label, stafferNote: `source_table · ${key}` });

function part(id: string, overrides: Partial<InsightDashboard>): InsightDashboard {
  return {
    ...seed(id),
    dataSource: 'live',
    cardHeadline: `Finding of ${id}`,
    cardSummary: `Summary of ${id}.`,
    takeaways: [`Takeaway of ${id}.`],
    updatedDate: 'Dec 20, 2026',
    tables: [],
    stats: [{ label: 'X', value: '1', numericValue: 1, plainNote: '', stafferNote: 'source_table' }],
    comparisonChart: {
      id: `${id}-chart`,
      title: `Chart of ${id}`,
      subtitle: '',
      primarySeriesName: 'Records',
      unit: 'count',
      points: [{ label: 'A', primaryValue: 2, primaryLabel: '2' }],
    },
    ...overrides,
  };
}

function merge(slug: string, parts: InsightDashboard[]): InsightDashboard {
  const merged = buildCanonicalDashboardFromParts(slug, parts[0], new Map(parts.map((p) => [p.id, p])));
  assert.ok(merged, `${slug} was not built`);
  return withCardFigures(merged);
}

const distress = (withoutClosingDate: number | null) =>
  transformCorporateDistress(
    seed('insight-corporate-distress'),
    'r1',
    'Dec 22, 2026',
    {
      rows: [
        { form: '4', filing_date: '2023-01-12', cik: '1', is_amendment: false },
        { form: '4', filing_date: '2024-12-18', cik: '2', is_amendment: false },
        { form: '10-K', filing_date: '2024-02-01', cik: '2', is_amendment: false },
      ],
      totalRows: 3,
      sampled: false,
    },
    { docketsCount: 34_653_306, date: '2022-09-19', missing: 75_389, laterDate: true, withoutClosingDate },
    142,
    2
  );

test('the bankruptcy page loads with raw counts, the right date and a real comparison', () => {
  const page = merge('bankruptcy-filings', [distress(821_225)]);
  assert.equal(page.cardHeadline, 'Federal court records listed 34,653,306 bankruptcy cases as of Sep 19, 2022');
  assert.deepEqual(
    page.comparisonChart.points.map((p) => p.primaryValue),
    [33_832_081, 821_225]
  );
  // Without closing dates in the file the page still loads, on the total alone.
  assert.deepEqual(
    merge('bankruptcy-filings', [distress(null)]).comparisonChart.points.map((p) => p.primaryValue),
    [34_653_306]
  );
});

test('the SEC page says in its headline that it covers two companies', () => {
  const page = merge('sec-corporate-reports', [distress(null)]);
  assert.equal(
    page.cardHeadline,
    '2 companies filed 3 reports with the SEC, 2023 to 2024. 2 of them are insider trades (Form 4)'
  );
  assert.deepEqual(page.stats.map((s) => s.label), ['SEC filings', 'SEC financial facts']);
});

test('the SEC page distinguishes filing companies from the source file population', () => {
  const filings = Array.from({ length: 8 }, (_, i) => ({
    form: i < 5 ? '8-K' : '10-K', filing_date: `2025-0${i + 1}-03`, cik: String(i), is_amendment: false,
  }));
  const wide = transformCorporateDistress(
    seed('insight-corporate-distress'),
    'r1',
    'Dec 26, 2026',
    { rows: filings, totalRows: 8, sampled: false },
    { docketsCount: 1, date: '2022-09-19', missing: 0, laterDate: false },
    9,
    9
  );
  const page = merge('sec-corporate-reports', [wide]);
  assert.equal(page.cardHeadline, '8 companies filed 8 reports with the SEC, 2025. 5 of them are major events (Form 8-K)');
  assert.match(page.plainSummary ?? '', /^All filings in this release, .*identify 9 issuers\.$/);
});

test('figures are chosen by key, whatever their order or wording', () => {
  const jfc = part('insight-jfc-coalitions', {
    stats: [count('leadership-pacs', 'Leadership PACs', 1045), count('joint-committees', 'Joint committees', 2200)],
  });
  const irs = part('insight-nonprofit-grant-flow', {
    stats: [
      count('irs-reports', '2026 reports', 2436),
      count('irs-organizations', 'Organizations', 695),
      count('irs-amendments', 'Corrected reports', 151),
      count('irs-all-reports', 'All years', 56756),
    ],
  });
  const page = merge('campaign-committees-and-groups', [jfc, irs]);
  assert.deepEqual(
    page.stats.map((s) => [s.label, s.numericValue]),
    [['Joint committees', 2200], ['Leadership PACs', 1045], ['Organizations', 695], ['2026 reports', 2436], ['Corrected reports', 151]]
  );
});

test('the page keeps the chart of its main source and never plots dollars as record counts', () => {
  const money = part('insight-money-influence', {
    stats: [usdStat({ key: 'lobbying-in-house', label: 'In-house', value: 3_300_000_000, plainNote: '', stafferNote: 't_x' })],
  });
  const page = merge('lobbying-and-outside-spending', [
    money,
    part('insight-fec-fara-enforcement', { stats: [count('fec-matters', 'FEC legal matters', 128)] }),
  ]);
  assert.deepEqual(page.comparisonChart, money.comparisonChart);
});

test('a second source keeps its chart where no table shows it as bars, unless it already leads', () => {
  const trading = part('insight-three-branch-trading', {});
  const judicial = part('insight-judicial-recusal', {});
  const enforcement = part('insight-fec-fara-enforcement', {});
  assert.deepEqual(merge('official-financial-disclosures', [trading, judicial]).supportingCharts, [judicial.comparisonChart]);
  assert.deepEqual(
    merge('lobbying-and-outside-spending', [part('insight-money-influence', {}), enforcement]).supportingCharts,
    [enforcement.comparisonChart]
  );
  const judgesOnly = merge('official-financial-disclosures', [judicial]);
  assert.deepEqual(judgesOnly.comparisonChart, judicial.comparisonChart);
  assert.deepEqual(judgesOnly.supportingCharts, []);
  // Its chart shows its finding, so the page doesn't repeat that in words
  assert.deepEqual(merge('official-financial-disclosures', [trading, judicial]).takeaways, [
    'Takeaway of insight-three-branch-trading.',
    'Takeaway of insight-judicial-recusal.',
  ]);
});

test('the newest date wins, not the last one in the alphabet', () => {
  const page = merge('company-ownership-and-boards', [
    part('insight-corporate-shadow-footprint', { updatedDate: 'Nov 22, 2026' }),
    part('insight-ownership-interlocks', { updatedDate: 'Dec 20, 2026' }),
  ]);
  assert.equal(page.updatedDate, 'Dec 20, 2026');
  // Reported stakes lead the page; the count of registered subsidiaries does not.
  assert.equal(page.cardHeadline, 'Finding of insight-ownership-interlocks');
});

test('each page speaks only for its own sources', () => {
  const table = (id: string) => ({ id, title: id, subtitle: '', columns: [], rows: [] });
  const hearings = part('insight-hearing-intelligence', { tables: [table('hearing-witness-lobbyist-decisions')] });
  const matches = part('insight-revolving-door', {
    takeaways: ['Senators reported 975 stock trades.'],
    tables: ['live-revolving-matches', 'live-senate-stock-trades', 'live-witness-organizations'].map(table),
  });
  const page = merge('hearings-and-witnesses', [hearings, matches]);
  assert.doesNotMatch([page.plainSummary, ...page.takeaways].join(' '), /stock trades/);
  // The same matches are not listed twice, and stock trades are on the disclosures page.
  assert.deepEqual(page.tables.map((t) => t.id), ['hearing-witness-lobbyist-decisions', 'live-witness-organizations']);
  const disclosures = merge('official-financial-disclosures', [part('insight-three-branch-trading', {}), matches]);
  assert.deepEqual(disclosures.tables.map((t) => t.id), ['live-senate-stock-trades']);
  assert.ok(getRequiredLegacyIdsForSlug('official-financial-disclosures').includes('insight-revolving-door'));
});

test('text never mentions a source that did not load', () => {
  const page = merge('campaign-committees-and-groups', [
    part('insight-nonprofit-grant-flow', { cardSummary: 'Political groups filed 2,436 reports.' }),
  ]);
  assert.equal(page.plainSummary, 'Political groups filed 2,436 reports.');
  assert.equal(page.cardHeadline, 'Finding of insight-nonprofit-grant-flow');
});

test('a merged page carries the contributing sample through to the headline and omits unrelated samples', () => {
  const sample = {
    state: 'partial_sample' as const, loadedRows: 2, sourceTotalRows: 4, matchedInSample: 2,
    tableName: 'example', title: 'Example data', reason: 'Last 2 of 4 rows in file order. Preview only.',
  };
  const page = merge('lobbying-and-outside-spending', [
    part('insight-money-influence', { stats: [count('outside-spending', 'Outside spending', 10)] }),
    part('insight-fec-fara-enforcement', { sampleCoverage: [sample] }),
    part('insight-nonprofit-grant-flow', { sampleCoverage: [{ ...sample, tableName: 'unrelated' }] }),
  ]);
  assert.deepEqual(page.sampleCoverage, [sample]);
  assert.match(page.cardHeadline, /Sampled data/);
});
