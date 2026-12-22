import assert from 'node:assert/strict';
import test from 'node:test';
import { DASHBOARD_DIRECTORY_BY_ID } from '../../../data/dashboardDirectory.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import { pickStats } from '../insightStats.ts';
import { transformBillDiffs } from './billDiffs.ts';
import { transformContractingAtlas } from './contractingAtlas.ts';
import { transformCorporateDistress } from './corporateDistress.ts';
import { transformExecLegFriction } from './execLegFriction.ts';
import { EXTENDED_LIVE_INSIGHT_IDS } from './extendedHelpers.ts';
import { transformGaoOversight } from './gaoOversight.ts';
import { transformNonprofitGrantFlow } from './nonprofitGrantFlow.ts';
import { withCardFigures } from '../../dashboardSources.ts';
import { buildCanonicalDashboardFromParts } from '../mergedInsights.ts';
import { EXTENDED_INSIGHT_REGISTRY } from './registry.ts';

function baseDashboard(id: string): InsightDashboard {
  const found = DASHBOARD_DIRECTORY_BY_ID.get(id);
  assert.ok(found, `Expected base dashboard ${id} in DASHBOARD_DIRECTORY_BY_ID`);
  return found;
}

test('EXTENDED_INSIGHT_REGISTRY matches EXTENDED_LIVE_INSIGHT_IDS 1-to-1', () => {
  const keys = Object.keys(EXTENDED_INSIGHT_REGISTRY).sort();
  const ids = Array.from(EXTENDED_LIVE_INSIGHT_IDS).sort();
  assert.deepEqual(keys, ids);
  assert.equal(keys.length, 15);
});

test('transformContractingAtlas computes net obligations, negative adjustments, and state lease totals', () => {
  const out = transformContractingAtlas(
    baseDashboard('insight-contracting-atlas'),
    'rel-1',
    '2026-12-18',
    {
      rows: [
        {
          recipient_name: 'Acme Civic Corp',
          recipient_uei: 'UEI001',
          recipient_state_code: 'VA',
          awarding_agency_code: '070',
          award_family: 'grants',
          fiscal_year: '2026',
          federal_action_obligation: 500_000,
          award_key: 'AWD-1',
        },
        {
          recipient_name: 'Acme Civic Corp',
          recipient_uei: 'UEI001',
          recipient_state_code: 'VA',
          awarding_agency_code: '070',
          award_family: 'grants',
          fiscal_year: '2026',
          federal_action_obligation: -100_000,
          award_key: 'AWD-1',
        },
      ],
      totalRows: 2,
      sampled: false,
    },
    {
      rows: [
        { snapshot_date: '2026-11-01', state: 'CA' },
        { snapshot_date: '2026-11-01', state: 'CA' },
        { snapshot_date: '2026-11-01', state: 'VA' },
      ],
      totalRows: 3,
      sampled: false,
    }
  );
  const [net, awards, leases] = pickStats(out, ['net-awards', 'awards', 'leases']);
  assert.equal(net.value, '$400K');
  assert.match(net.plainNote, /after 1 reductions/);
  assert.equal(awards.value, '1');
  assert.equal(leases.value, '3');
  assert.deepEqual(out.tables[0].rows[0].cells, { state: 'California', leases: '2' });
  assert.equal(out.tables[1].rows[0].cells.recipient, 'Acme Civic Corp');
  assert.match(out.tables[1].scopeNote ?? '', /only, not all federal awards/);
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
  assert.match(distress.cardHeadline, /1 of the 1 SEC filings on record for 1 company, 2026/);
  assert.equal(distress.stats[0].numericValue, 5000);

  const bankruptcy = buildCanonicalDashboardFromParts(
    'bankruptcy-filings',
    baseDashboard('insight-corporate-distress'),
    new Map([['insight-corporate-distress', distress]])
  );
  assert.ok(bankruptcy, 'Expected bankruptcy-filings merged dashboard');
  assert.ok(withCardFigures(bankruptcy).comparisonChart.points.length > 0);
});
