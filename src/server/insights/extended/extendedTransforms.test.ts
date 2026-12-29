import assert from 'node:assert/strict';
import test from 'node:test';
import { DASHBOARD_DIRECTORY_BY_ID } from '../../../data/dashboardDirectory.ts';
import type { DashboardSample, InsightDashboard } from '../../../types/entities.ts';
import { pickStats } from '../insightStats.ts';
import { transformBillDiffs } from './billDiffs.ts';
import { transformContractingAtlas } from './contractingAtlas.ts';
import { FilingCounts, transformCorporateDistress } from './corporateDistress.ts';
import { transformExecLegFriction } from './execLegFriction.ts';
import { EXTENDED_LIVE_INSIGHT_IDS } from './extendedHelpers.ts';
import { transformGaoOversight } from './gaoOversight.ts';
import { transformNonprofitGrantFlow } from './nonprofitGrantFlow.ts';
import { DashboardSources, withCardFigures } from '../../dashboardSources.ts';
import { buildCanonicalDashboardFromParts } from '../mergedInsights.ts';
import { checkedExtendedRead, EXTENDED_INSIGHT_REGISTRY } from './registry.ts';

function baseDashboard(id: string): InsightDashboard {
  const found = DASHBOARD_DIRECTORY_BY_ID.get(id);
  assert.ok(found, `Expected base dashboard ${id} in DASHBOARD_DIRECTORY_BY_ID`);
  return found;
}

test('EXTENDED_INSIGHT_REGISTRY matches EXTENDED_LIVE_INSIGHT_IDS 1-to-1', () => {
  const keys = Object.keys(EXTENDED_INSIGHT_REGISTRY).sort();
  const ids = Array.from(EXTENDED_LIVE_INSIGHT_IDS).sort();
  assert.deepEqual(keys, ids);
  assert.equal(keys.length, 18);
});

test('without the recipient list, the awards page leads with the building leases', () => {
  const out = transformContractingAtlas(baseDashboard('insight-contracting-atlas'), 'rel-1', '2026-12-18', {
    rows: ['CA', 'CA', 'VA'].map((state) => ({ snapshot_date: '2026-11-01', state })),
    totalRows: 3,
    sampled: false,
  });
  const [leases] = pickStats(out, ['leases']);
  assert.equal(leases.value, '3');
  assert.match(out.cardHeadline, /3 building leases nationwide, with the most in California \(2\)$/);
  assert.equal(out.tables.length, 1);
});

test('transformNonprofitGrantFlow excludes amendments from rankings while counting them', () => {
  const out = transformNonprofitGrantFlow(
    baseDashboard('insight-nonprofit-grant-flow'),
    'rel-1',
    '2026-12-18',
    {
      rows: [
        {
          form_id_number: '101',
          organization_name: 'Original Org',
          ein: '11-1111111',
          period_begin_date: '2026-01-01',
          period_end_date: '2026-06-30',
          total_sched_a: 250_000,
          total_sched_b: 200_000,
          amended_report_indicator: '0',
        },
        {
          form_id_number: '102',
          organization_name: 'Amended Org',
          ein: '22-2222222',
          period_begin_date: '2026-01-01',
          period_end_date: '2026-06-30',
          total_sched_a: 900_000,
          total_sched_b: 800_000,
          amended_report_indicator: '1',
        },
      ],
      totalRows: 2,
      sampled: false,
    }
  );
  const [reports, organizations, amendments] = pickStats(out, [
    'irs-reports',
    'irs-organizations',
    'irs-amendments',
  ]);
  assert.deepEqual([reports.value, organizations.value, amendments.value], ['2', '2', '1']);
  assert.equal(out.tables[0].rows.length, 1);
  assert.equal(out.tables[0].rows[0].cells.org, 'Original Org');
});

test('transformBillDiffs ranks transitions by total section churn and preserves undated count', () => {
  const out = transformBillDiffs(
    baseDashboard('insight-bill-diffs'),
    'rel-1',
    '2026-12-18',
    {
      rows: [
        {
          bill_id: '119-hr-1',
          from_version_code: 'ih',
          to_version_code: 'eh',
          from_version_date: '2026-01-10',
          to_version_date: '2026-03-15',
          added_count: 10,
          removed_count: 2,
          modified_count: 5,
        },
        {
          bill_id: '119-hr-2',
          from_version_code: 'ih',
          to_version_code: 'rh',
          from_version_date: '',
          to_version_date: '2026-02-01',
          added_count: 1,
          removed_count: 0,
          modified_count: 1,
        },
      ],
      totalRows: 2,
      sampled: false,
    },
    14
  );
  // Readers see the bill number as Congress writes it, never the "119-hr-1" key.
  assert.equal(out.tables[0].rows[0].cells.bill, 'H.R. 1 (119th Congress)');
  assert.equal(out.stats[2].value, 'H.R. 1 (119th Congress)');
  assert.match(out.stats[2].plainNote, /^17 sections/);
  assert.equal(out.stats[3].value, 'Mar 15, 2026');
  assert.match(out.stats[3].plainNote, /^1 comparisons lack a date/);
});

test('orders, open recommendations and SEC filings are counted from the rows given', () => {
  const eo = transformExecLegFriction(
    baseDashboard('insight-exec-leg-friction'),
    'rel-1',
    '2026-12-18',
    {
      rows: [
        {
          executive_order_number: '14250',
          document_number: '2026-00999',
          signing_date: '2026-05-01',
          publication_date: '2026-05-04',
          title: 'Grid Security Order',
          president_name: 'President Example',
        },
      ],
      totalRows: 1,
      sampled: false,
    },
    20
  );
  assert.equal(eo.tables[0].rows[0].cells.eo, 'EO 14250');

  const gao = transformGaoOversight(
    baseDashboard('insight-gao-oversight'),
    'rel-1',
    '2026-12-18',
    {
      rows: [
        {
          publication_number: 'GAO-26-500',
          publication_title: 'Audit Title',
          recommendation: 'Fix tracking',
          publication_date: '2026-07-01',
          agency: 'Department of Energy',
          status: 'Open',
          listed_open: true,
          priority: 'Yes',
        },
      ],
      totalRows: 1,
      sampled: false,
    },
    100
  );
  assert.equal(gao.stats[0].value, '1');
  assert.equal(gao.stats[1].value, '1');
  assert.deepEqual(gao.comparisonChart.points[0].tableFilter, { filter: 'Open: Department of Energy' });

  const distress = transformCorporateDistress(
    baseDashboard('insight-corporate-distress'),
    'rel-1',
    '2026-12-18',
    {
      rows: [
        {
          form: '10-K',
          filing_date: '2026-03-01',
          cik: '0000012345',
          is_amendment: false,
        },
      ],
      totalRows: 1,
      sampled: false,
    },
    { docketsCount: 5000, date: '2026-09-01', missing: 12, laterDate: false },
    999
  );
  assert.equal(distress.stats[0].value, '5,000');
  assert.match(distress.stats[0].scopeNote ?? '', /^12 have no filing date/);
  assert.equal(distress.tables[0].rows[0].cells.form, 'Annual report (Form 10-K)');
  assert.match(distress.cardHeadline, /^1 company filed 1 report with the SEC, 2026$/);
  assert.equal(distress.stats[0].numericValue, 5000);

  const bankruptcy = buildCanonicalDashboardFromParts(
    'bankruptcy-filings',
    baseDashboard('insight-corporate-distress'),
    new Map([['insight-corporate-distress', distress]])
  );
  assert.ok(bankruptcy, 'Expected bankruptcy-filings merged dashboard');
  assert.ok(withCardFigures(bankruptcy).comparisonChart.points.length > 0);
});

test('extended reads reject over-limit and incomplete data unless a preview is deliberate and documented', async () => {
  const manifest = {
    releaseId: 'r', releaseShortId: 'r', updatedDate: '', tableRowCounts: { filings: 3 }, byTableName: {},
  };
  const notes: DashboardSample[] = [];
  const sources = new DashboardSources();
  const read = (ceiling: number, preview?: { allowSampled: true; sampleReason: string }) =>
    checkedExtendedRead(manifest, sources, notes, 'filings', ceiling, preview, async () => ({
      rows: [{}, {}], totalRows: 3, sampled: true, end: 'tail',
      coverage: { state: 'partial_sample', loadedRows: 2, sourceTotalRows: 3, matchedInSample: 2, reason: 'tail' },
    }));
  await assert.rejects(read(2), /full-table limit/);
  await assert.rejects(read(3), /Incomplete/);
  await assert.rejects(read(2, { allowSampled: true, sampleReason: '  ' }), /sample reason/);
  const preview = await read(2, { allowSampled: true, sampleReason: 'Examples only' });
  assert.deepEqual(preview.coverage, {
    state: 'partial_sample', loadedRows: 2, sourceTotalRows: 3, matchedInSample: 2,
    tableName: 'filings', title: 'filings', reason: 'Last 2 of 3 rows in file order. Examples only',
  });
  assert.deepEqual(notes, [preview.coverage]);
  const short = checkedExtendedRead(manifest, sources, notes, 'filings', 3, undefined, async () => ({
    rows: [], totalRows: 3, sampled: false, end: 'tail', coverage: { state: 'complete', count: 3 },
  }));
  await assert.rejects(short, /Incomplete/);
});

test('SEC totals include late row groups, amendments, missing forms and each issuer exactly once', () => {
  const counts = new FilingCounts();
  counts.add(Array.from({ length: 10_000 }, (_, i) => ({ form: i < 8 ? String(i) : '10-K', filing_date: '2024-02-02', cik: '1' })));
  assert.throws(() => counts.finish(10_003), /counted 10000 of 10003/);
  counts.add([
    { form: '10-K/A', filing_date: '2026-01-01', cik: '1' },
    { form: '4', is_amendment: true, cik: '2' },
    { form: null, filing_date: '2001-01-01', cik: '3' },
  ]);
  const filings = counts.finish(10_003);
  const page = transformCorporateDistress(baseDashboard('insight-corporate-distress'), 'r', 'd', filings,
    { docketsCount: 1, date: '2026-01-01', missing: 0, laterDate: false }, 0);
  assert.match(page.cardHeadline, /3 companies filed 10,003 reports with the SEC, 2001 to 2026/);
  assert.equal(page.tables[0].rows.reduce((n, row) =>
    n + Number(row.sortValues?.count) + Number(row.sortValues?.amendments), 0), filings.totalRows);
  assert.equal(page.comparisonChart.points.reduce((n, point) =>
    n + point.primaryValue + (point.secondaryValue ?? 0), 0), filings.totalRows);
  assert.equal(filings.byForm.reduce((n, form) => n + form.corrections, 0), 2);
});

test('a president with two separate terms does not get the years between them', () => {
  const order = (n: number, signing_date: string, president_name: string | null) =>
    ({ executive_order_number: String(n), document_number: `d${n}`, signing_date, publication_date: signing_date, title: 'Order', president_name });
  const out = transformExecLegFriction(baseDashboard('insight-exec-leg-friction'), 'r', 'd', {
    rows: [
      order(1, '2017-01-20', 'Pat Early'), order(2, '2021-01-15', 'Pat Early'),
      order(3, '2021-01-20', 'Sam Middle'), order(4, '2025-01-14', 'Sam Middle'), order(5, '2025-01-20', 'Pat Early'),
      // Unattributed orders must neither split a continuous term nor be split themselves.
      order(6, '2018-06-01', null), order(7, '2022-06-01', null), order(8, '2026-06-01', null),
    ], totalRows: 8, sampled: false,
  }, 0);
  const metaOf = (label: string) => out.comparisonChart.points.find((p) => p.label === label)?.meta ?? '';
  assert.match(metaOf('Pat Early'), /2017.*2021, and .*2025/);
  assert.doesNotMatch(metaOf('Sam Middle'), /, and /);
  assert.doesNotMatch(metaOf('President not reported'), /, and /);
});
