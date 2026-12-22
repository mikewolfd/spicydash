import assert from 'node:assert/strict';
import test from 'node:test';
import { DASHBOARD_DIRECTORY_BY_ID } from '../../data/dashboardDirectory.ts';
import type { InsightDashboard } from '../../types/entities.ts';
import type { ComparisonChartSection } from '../../types/visualizations.ts';
import { transformBillVersionDiffRows } from '../explorers/datasets/billDiffsExplorer.ts';
import {
  transformGsaLeaseRows,
  transformUsaspendingAwardRows,
} from '../explorers/datasets/contractingAtlasExplorer.ts';
import { transformSecFilingExplorerRows } from '../explorers/datasets/corporateDistressExplorer.ts';
import { transformExecutiveOrderExplorerRows } from '../explorers/datasets/execLegFrictionExplorer.ts';
import { transformFecLegalMatterRows } from '../explorers/datasets/fecFaraEnforcementExplorer.ts';
import { transformFaraPrincipalExplorerRows } from '../explorers/datasets/foreignFootprintExplorer.ts';
import { transformGaoRecommendationExplorerRows } from '../explorers/datasets/gaoOversightExplorer.ts';
import { transformJudicialReimbursementRows } from '../explorers/datasets/judicialRecusalExplorer.ts';
import { transformScdbCaseExplorerRows } from '../explorers/datasets/judiciaryPrecedentExplorer.ts';
import { transformLobbyingIssueExplorerRows } from '../explorers/datasets/moneyInfluenceExplorer.ts';
import { transformIrs527OrgRows } from '../explorers/datasets/nonprofitGrantFlowExplorer.ts';
import { transformHouseAllowanceRows } from '../explorers/datasets/officeSpendingExplorer.ts';
import { transformOiraReviewExplorerRows } from '../explorers/datasets/rulemakingExplorer.ts';
import { transformFccFilingExplorerRows } from '../explorers/datasets/telecomIndependentExplorer.ts';
import { transformSenateTradeExplorerRows } from '../explorers/datasets/threeBranchTradingExplorer.ts';
import {
  buildSearchBlob,
  filterSortPaginateExplorerRows,
  type ExplorerRow,
} from '../explorers/explorerCore.ts';
import { buildMoneyInsight } from './core/moneyInsight.ts';
import { buildRulemakingInsight } from './core/rulemakingInsight.ts';
import { transformBillDiffs } from './extended/billDiffs.ts';
import { transformContractingAtlas } from './extended/contractingAtlas.ts';
import { transformCorporateDistress } from './extended/corporateDistress.ts';
import { transformExecLegFriction } from './extended/execLegFriction.ts';
import { transformFecFaraEnforcement } from './extended/fecFaraEnforcement.ts';
import { transformForeignFootprint } from './extended/foreignFootprint.ts';
import { transformGaoOversight } from './extended/gaoOversight.ts';
import { transformJudicialRecusal } from './extended/judicialRecusal.ts';
import { transformJudiciaryPrecedent } from './extended/judiciaryPrecedent.ts';
import { transformNonprofitGrantFlow } from './extended/nonprofitGrantFlow.ts';
import { transformOfficeSpending } from './extended/officeSpending.ts';
import { transformTelecomIndependent } from './extended/telecomIndependent.ts';
import { transformThreeBranchTrading } from './extended/threeBranchTrading.ts';

type SourceRows = Record<string, unknown>[];

const RELEASE = 'rel-1';
const UPDATED = '2026-12-18';

function base(id: string): InsightDashboard {
  const found = DASHBOARD_DIRECTORY_BY_ID.get(id);
  assert.ok(found, `Expected dashboard ${id}`);
  return found;
}

const LIVE_CONTEXT = {
  releaseId: RELEASE,
  releaseShortId: RELEASE,
  updatedDate: UPDATED,
  tableRowCounts: {},
};

const slice = (rows: SourceRows) => ({ rows, totalRows: rows.length, sampled: false });

/** Rows the record table shows after each bar's "Filter table" button, by bar label. */
function rowsBehindBars(
  chart: ComparisonChartSection | undefined,
  tableRows: ExplorerRow[]
): Record<string, number> {
  assert.ok(chart && chart.points.length > 0, 'Expected a chart with bars');
  return Object.fromEntries(
    chart.points.map((point) => {
      assert.ok(point.explorerFilter, `Expected a filter on "${point.label}"`);
      const { query, filter } = point.explorerFilter;
      return [
        point.label,
        filterSortPaginateExplorerRows(tableRows, { query, filter }).totalRows,
      ];
    })
  );
}

test('spending charts filter their record tables to the rows each bar counts', () => {
  const awards: SourceRows = [
    { recipient_name: 'ACME CIVIC CORP', recipient_uei: 'UEI001', federal_action_obligation: 500, award_key: 'A1' },
    { recipient_name: 'Acme Civic Corporation', recipient_uei: 'UEI001', federal_action_obligation: 100, award_key: 'A2' },
    { recipient_name: 'CITY OF AKRON', federal_action_obligation: 50, award_key: 'A3' },
  ];
  const leases: SourceRows = [{ state: 'CA' }, { state: 'CA' }, { state: 'VA' }, { state: '' }];
  const contracting = transformContractingAtlas(
    base('insight-contracting-atlas'), RELEASE, UPDATED, slice(awards), slice(leases)
  );
  const charts = [contracting.comparisonChart, ...(contracting.supportingCharts ?? [])];
  assert.deepEqual(
    rowsBehindBars(charts.find((c) => c.id === 'contracting-recipients'), transformUsaspendingAwardRows([...awards])),
    { 'ACME CIVIC CORP': 2, 'CITY OF AKRON': 1 }
  );
  assert.deepEqual(
    rowsBehindBars(charts.find((c) => c.id === 'contracting-leases-state'), transformGsaLeaseRows([...leases])),
    { CA: 2, Other: 1, VA: 1 }
  );

  const pages: SourceRows = [{ report_year: '2025' }, { report_year: '2025' }, { report_year: '2024' }, {}];
  const office = transformOfficeSpending(
    base('insight-office-spending'), RELEASE, UPDATED, slice(pages), slice([]), 0
  );
  assert.deepEqual(rowsBehindBars(office.comparisonChart, transformHouseAllowanceRows([...pages])), {
    'Year Undated': 1,
    'Year 2025': 2,
    'Year 2024': 1,
  });
});

test('lobbying, FEC, IRS 527 and FARA charts filter their record tables', () => {
  const issues = ['TAX', 'GOV', 'ZZZ'].map((issue_code, i) => ({
    issue_code,
    income: 1_000_000,
    expenses: 5_000_000 - i,
    period_start: '2025-01-01',
    period_end: '2025-03-31',
  }));
  const money = buildMoneyInsight(
    base('insight-money-influence'),
    [{ client_name: 'CORP', filing_year: 2025, income: 0, expenses: 1_000_000 }],
    issues, [], 0, 0,
    LIVE_CONTEXT
  );
  assert.deepEqual(rowsBehindBars(money.comparisonChart, transformLobbyingIssueExplorerRows(issues)), {
    'Taxation and the Internal Revenue Code': 1,
    'Government issues': 1,
    'Issue code ZZZ': 1,
  });

  const matters: SourceRows = [
    { matter_id: '1', native_matter_id: 'AF 1', matter_type: 'administrative_fine', title: 'Fine' },
    { matter_id: '2', native_matter_id: 'MUR 2', matter_type: 'mur', title: 'Matter' },
    { matter_id: '3', native_matter_id: 'ADR 3', matter_type: 'adr', title: 'Dispute' },
  ];
  const fec = transformFecFaraEnforcement(
    base('insight-fec-fara-enforcement'), RELEASE, UPDATED, slice(matters), slice([])
  );
  assert.deepEqual(Object.values(rowsBehindBars(fec.comparisonChart, transformFecLegalMatterRows(matters))), [1, 1, 1]);

  const reports: SourceRows = [
    { ein: '521234567', organization_name: 'GOOD GOVERNMENT FUND', form_id_number: '9', amended_report_indicator: '0', period_begin_date: '2025-01-01', period_end_date: '2025-06-30', total_sched_b: 900 },
  ];
  const irs = transformNonprofitGrantFlow(base('insight-nonprofit-grant-flow'), RELEASE, UPDATED, slice(reports));
  assert.deepEqual(
    rowsBehindBars(irs.comparisonChart, transformIrs527OrgRows([
      { ein: '521234567', organization_name: 'Good Government Fund' },
      { ein: '529999999', organization_name: 'Other Fund' },
    ])),
    { 'GOOD GOVERNMENT FUND': 1 }
  );

  const principals: SourceRows = [
    { registration_number: '1', principal_name: 'Ministry of Trade', country: 'UNITED ARAB EMIRATES' },
    { registration_number: '2', principal_name: 'Tourism Board', country: 'UNITED ARAB EMIRATES' },
    { registration_number: '3', principal_name: 'Embassy', country: '' },
  ];
  const fara = transformForeignFootprint(
    base('insight-foreign-footprint'), RELEASE, UPDATED, slice(principals), 3, slice([])
  );
  assert.deepEqual(rowsBehindBars(fara.comparisonChart, transformFaraPrincipalExplorerRows(principals, [])), {
    'UNITED ARAB EMIRATES': 2,
    Unspecified: 1,
  });
});

test('SEC, trading and judicial disclosure charts filter their record tables', () => {
  const filings: SourceRows = [
    { cik: '1', form: '10-K', filing_date: '2025-02-01' },
    { cik: '1', form: '10-K', filing_date: '2025-03-01' },
    { cik: '2', form: '', filing_date: '2025-03-01' },
  ];
  const sec = transformCorporateDistress(
    base('insight-corporate-distress'), RELEASE, UPDATED, slice(filings),
    { docketsCount: 10, date: '2022-01-01', missing: 1, laterDate: false }, 0
  );
  assert.deepEqual(
    rowsBehindBars(sec.comparisonChart, transformSecFilingExplorerRows([...filings], { orgIdByExternalId: new Map(), orgMetaById: new Map() })),
    { 'Form 10-K': 2, 'Form Unspecified': 1 }
  );

  const trades: SourceRows = [
    { report_id: 'r1', row_number: 1, ticker: 'NVDA', asset_name: 'NVIDIA', transaction_type: 'Purchase', transaction_date: '2025-05-01' },
    { report_id: 'r1', row_number: 2, ticker: 'NVDA', asset_name: 'NVIDIA', transaction_type: 'Sale', transaction_date: '2025-05-02' },
    { report_id: 'r1', row_number: 3, ticker: '--', asset_name: 'Rental property', transaction_type: 'Sale', transaction_date: '2025-05-02' },
  ];
  const trading = transformThreeBranchTrading(
    base('insight-three-branch-trading'), RELEASE, UPDATED, slice([]), slice(trades), 0, 0
  );
  assert.deepEqual(rowsBehindBars(trading.comparisonChart, transformSenateTradeExplorerRows(trades, [])), { NVDA: 2 });

  const reimbursements: SourceRows = [
    { reimbursement_id: '1', financial_disclosure_id: 'd1', source: 'GEORGE MASON UNIVERSITY' },
    { reimbursement_id: '2', financial_disclosure_id: 'd1', source: 'GEORGE MASON UNIVERSITY' },
    { reimbursement_id: '3', financial_disclosure_id: 'd1', source: 'Duke Law School' },
  ];
  const judges = transformJudicialRecusal(
    base('insight-judicial-recusal'), RELEASE, UPDATED,
    slice([{ financial_disclosure_id: 'd1', year: '2023' }]), slice(reimbursements), 0, 0
  );
  assert.deepEqual(rowsBehindBars(judges.comparisonChart, transformJudicialReimbursementRows(reimbursements, [], [])), {
    'GEORGE MASON UNIVERSITY': 2,
    'Duke Law School': 1,
  });
});

test('bill, order, rule, FCC, GAO and Supreme Court charts filter their record tables', () => {
  const diffs: SourceRows = [
    { bill_id: '119-hr-1', from_version_code: 'ih', to_version_code: 'eh', added_count: 9 },
    { bill_id: '119-hr-1', from_version_code: 'eh', to_version_code: 'enr', added_count: 5 },
    { bill_id: '102-s-12', from_version_code: 'is', to_version_code: 'es', added_count: 2 },
  ];
  const bills = transformBillDiffs(base('insight-bill-diffs'), RELEASE, UPDATED, slice(diffs), 0);
  const billRows = transformBillVersionDiffRows([...diffs], [{ bill_id: '119-hr-1', title: 'A bill', policy_area: 'Taxation' }]);
  assert.deepEqual(rowsBehindBars(bills.comparisonChart, billRows), { '119-hr-1': 2, '102-s-12': 1 });
  assert.equal(billRows.at(-1)?.cells.bill, 'S. 12 (102nd)');

  const orders: SourceRows = [
    { executive_order_number: '14000', title: 'One', president_name: 'joseph r. biden', signing_date: '2021-01-20' },
    { executive_order_number: '13000', title: 'Two', signing_date: '1996-01-20' },
  ];
  const eos = transformExecLegFriction(base('insight-exec-leg-friction'), RELEASE, UPDATED, slice(orders), 0);
  assert.deepEqual(rowsBehindBars(eos.comparisonChart, transformExecutiveOrderExplorerRows(orders)), {
    'joseph r. biden': 1,
    Unspecified: 1,
  });

  const reviews = ['Food and Drug Administration', 'Bureau of Land Management'].flatMap((agency_name, a) =>
    Array.from({ length: 25 }, (_, i) => ({
      rin: `09${a}0-AA${10 + i}`,
      agency_code: a === 0 ? 'FDA' : 'BLM',
      agency_name: a === 1 && i === 0 ? 'Interior Land Bureau' : agency_name,
      title: `Rule ${i}`,
      review_status: 'Concluded',
      received_date: '2025-05-01',
      review_days: 90 + a,
    }))
  );
  const rules = buildRulemakingInsight(base('insight-rulemaking'), reviews, [], [], 0, LIVE_CONTEXT);
  const reviewRows = transformOiraReviewExplorerRows([...reviews]);
  for (const row of reviewRows) row._searchBlob ??= buildSearchBlob(row);
  // An office with two names in the log is found by its code instead of either name.
  assert.deepEqual(rowsBehindBars(rules.comparisonChart, reviewRows), {
    BLM: 25,
    'Food and Drug Administration': 25,
  });

  const fccFilings: SourceRows = [
    { id_submission: '1', bureaus: [{ name: 'Office Of Engineering & Technology' }], date_received: '2025-01-01' },
    { id_submission: '2', bureaus: [{ name: 'Office of Engineering and Technology' }], date_received: '2025-01-02' },
    { id_submission: '3', proceedings: [{ name: '17-108', bureau_name: 'Wireline Competition Bureau' }], date_received: '2025-01-03' },
    { id_submission: '4', date_received: '2025-01-04' },
  ];
  const fcc = transformTelecomIndependent(base('insight-telecom-independent'), RELEASE, UPDATED, slice(fccFilings), 0);
  assert.deepEqual(rowsBehindBars(fcc.comparisonChart, transformFccFilingExplorerRows([...fccFilings])), {
    'Office of Engineering and Technology': 2,
    Unspecified: 1,
    'Wireline Competition Bureau': 1,
  });

  const recommendations: SourceRows = [
    { publication_number: 'GAO-25-1', publication_title: 'A', agency: 'Department of Defense', status: 'Open', listed_open: true },
    { publication_number: 'GAO-25-2', publication_title: 'B', agency: 'Department of Defense', status: 'Closed', listed_open: false },
    { publication_number: 'GAO-25-3', publication_title: 'C', status: 'Open', listed_open: true },
  ];
  const gao = transformGaoOversight(base('insight-gao-oversight'), RELEASE, UPDATED, slice(recommendations), 0);
  assert.deepEqual(rowsBehindBars(gao.comparisonChart, transformGaoRecommendationExplorerRows(recommendations)), {
    'Department of Defense': 1,
    'Unspecified agency': 1,
  });

  const cases: SourceRows = [
    { case_id: '1', case_name: 'A v. B', chief: 'Roberts', term: 2021, precedent_alteration: 1 },
    { case_id: '2', case_name: 'C v. D', chief: 'Roberts', term: 2022, precedent_alteration: 0 },
    { case_id: '3', case_name: 'E v. F', chief: 'Warren', term: 1960 },
  ];
  const scotus = transformJudiciaryPrecedent(base('insight-judiciary-precedent'), RELEASE, UPDATED, slice(cases), 0, 0);
  const caseRows = transformScdbCaseExplorerRows(cases);
  assert.deepEqual(rowsBehindBars(scotus.comparisonChart, caseRows), { 'Roberts Court': 2, 'Warren Court': 1 });
  assert.equal(filterSortPaginateExplorerRows(caseRows, { filter: 'Precedent-altering' }).totalRows, 1);
});
