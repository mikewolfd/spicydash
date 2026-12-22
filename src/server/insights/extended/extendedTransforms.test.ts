import assert from 'node:assert/strict';
import test from 'node:test';
import { DASHBOARD_DIRECTORY_BY_ID } from '../../../data/dashboardDirectory.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import { transformBillDiffs } from './billDiffs.ts';
import { transformContractingAtlas } from './contractingAtlas.ts';
import { transformCorporateDistress } from './corporateDistress.ts';
import { transformExecLegFriction } from './execLegFriction.ts';
import { EXTENDED_LIVE_INSIGHT_IDS } from './extendedHelpers.ts';
import { transformGaoOversight } from './gaoOversight.ts';
import { transformNonprofitGrantFlow } from './nonprofitGrantFlow.ts';
import { transformThreeBranchTrading } from './threeBranchTrading.ts';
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
  assert.equal(out.stats[0].value, '$400K');
  assert.equal(out.stats[1].value, '1');
  assert.equal(out.stats[3].value, 'CA');
  assert.equal(out.tables[0].rows[0].cells.recipient, 'Acme Civic Corp');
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
  assert.equal(out.stats[2].value, '1');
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
  assert.equal(out.tables[0].rows[0].cells.bill, '119-hr-1');
  assert.equal(out.stats[2].value, '119-hr-1');
  assert.equal(out.stats[3].value, '2026-03-15');
});

test('transformExecLegFriction and transformGaoOversight and transformCorporateDistress produce pure outputs', () => {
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
  assert.equal(distress.stats[0].numericValue, 5000);
  assert.equal(distress.tables[0].rows[0].cells.form, '10-K');

  const bankruptcy = buildCanonicalDashboardFromParts(
    'bankruptcy-filings',
    baseDashboard('insight-corporate-distress'),
    new Map([['insight-corporate-distress', distress]])
  );
  assert.ok(bankruptcy, 'Expected bankruptcy-filings merged dashboard');
  const finalized = withCardFigures(bankruptcy);
  assert.deepEqual(
    finalized.comparisonChart.points.map((p) => [p.label, p.primaryValue]),
    [
      ['Filing date recorded', 4988],
      ['No filing date', 12],
    ]
  );
  assert.match(finalized.takeaways[0], /^12 of 5,000 dockets \(less than 1%\) have no filing date/);

  const sec = buildCanonicalDashboardFromParts(
    'sec-corporate-reports',
    baseDashboard('insight-corporate-distress'),
    new Map([['insight-corporate-distress', distress]])
  );
  assert.ok(sec, 'Expected sec-corporate-reports merged dashboard');
  assert.equal(sec.takeaways[0], 'Form 10-K is the most common filing: 1 of 1 SEC filings (100%).');
  assert.equal(sec.supportingCharts, undefined);
});

test('transformThreeBranchTrading ranks Senate trades by the top of their reported range', () => {
  const out = transformThreeBranchTrading(
    baseDashboard('insight-three-branch-trading'),
    'rel-1',
    '2026-12-18',
    { rows: [], totalRows: 0, sampled: false },
    {
      rows: [
        {
          filing_year: 2025,
          transaction_date: '2025-10-10',
          owner: 'Self',
          ticker: 'NVDA',
          asset_name: 'NVIDIA Corp',
          transaction_type: 'Purchase',
          amount_raw: '$100,001 - $250,000',
          amount_lower_usd: 100_001,
          amount_upper_usd: 250_000,
        },
        {
          filing_year: 2025,
          transaction_date: '2025-10-12',
          owner: 'Self',
          ticker: '--',
          asset_name:
            'Business Entity Company: Sweetgrass Land Co. LLC (Cheyenne, Wyoming) Description: Residential lots.',
          transaction_type: 'Sale',
          amount_raw: '$1,000,001 - $5,000,000',
          amount_lower_usd: 1_000_001,
          amount_upper_usd: 5_000_000,
        },
      ],
      totalRows: 2,
      sampled: false,
    },
    3,
    4
  );
  const trades = out.tables[0];
  assert.equal(trades.id, 'live-senate-stock-trades');
  assert.equal(trades.rows[1].cells.asset, 'NVIDIA Corp (NVDA)');
  assert.equal(
    trades.visual?.kind === 'range-bar' ? trades.visual.items[0].label : '',
    'Sweetgrass Land Co. LLC (Cheyenne…'
  );
  assert.match(out.takeaways[0], /^NVDA is the ticker named most often/);
  assert.match(out.takeaways[1], /\$1,000,001 - \$5,000,000 on Oct 12, 2025\.$/);
});
