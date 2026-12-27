import assert from 'node:assert/strict';
import test from 'node:test';
import { DASHBOARD_DIRECTORY_BY_ID } from '../data/dashboardDirectory.ts';
import type { DashboardExplorerTab, InsightDashboard } from '../types/entities.ts';
import {
  LOBBYING_AND_OUTSIDE_SPENDING_TABS,
  OFFICIAL_DISCLOSURES_TABS,
  SEC_CORPORATE_TABS,
} from './explorers/canonicalExplorerRegistry.ts';
import { transformBillVersionDiffRows } from './explorers/datasets/billDiffsExplorer.ts';
import { BILL_TABS } from './explorers/datasets/congressBillsExplorer.ts';
import { CONTRACTING_TABS, transformGsaLeaseRows } from './explorers/datasets/contractingAtlasExplorer.ts';
import { transformSecFilingExplorerRows } from './explorers/datasets/corporateDistressExplorer.ts';
import { EXEC_LEG_TABS, transformExecutiveOrderExplorerRows } from './explorers/datasets/execLegFrictionExplorer.ts';
import { transformFecLegalMatterRows } from './explorers/datasets/fecFaraEnforcementExplorer.ts';
import { FOREIGN_TABS, transformFaraPrincipalExplorerRows } from './explorers/datasets/foreignFootprintExplorer.ts';
import { transformJudicialReimbursementRows } from './explorers/datasets/judicialRecusalExplorer.ts';
import { transformLobbyingIssueExplorerRows } from './explorers/datasets/moneyInfluenceExplorer.ts';
import { OFFICE_SPENDING_TABS, transformHouseAllowanceRows } from './explorers/datasets/officeSpendingExplorer.ts';
import { transformFccFilingExplorerRows } from './explorers/datasets/telecomIndependentExplorer.ts';
import { transformSenateTradeExplorerRows } from './explorers/datasets/threeBranchTradingExplorer.ts';
import { filterSortPaginateExplorerRows, type ExplorerRow } from './explorers/explorerCore.ts';
import { buildMoneyInsight } from './insights/core/moneyInsight.ts';
import { transformBillDiffs } from './insights/extended/billDiffs.ts';
import { transformContractingAtlas } from './insights/extended/contractingAtlas.ts';
import { transformCorporateDistress } from './insights/extended/corporateDistress.ts';
import { transformExecLegFriction } from './insights/extended/execLegFriction.ts';
import { transformFecFaraEnforcement } from './insights/extended/fecFaraEnforcement.ts';
import { transformForeignFootprint } from './insights/extended/foreignFootprint.ts';
import { transformJudicialRecusal } from './insights/extended/judicialRecusal.ts';
import { transformOfficeSpending } from './insights/extended/officeSpending.ts';
import { transformTelecomIndependent } from './insights/extended/telecomIndependent.ts';
import { transformThreeBranchTrading } from './insights/extended/threeBranchTrading.ts';

// "Filter table" on a chart bar opens the records table below it. The chart and the table are
// built by different code, so each test gives both the same source rows and uses the button.

type Rows = Record<string, unknown>[];

const base = (id: string): InsightDashboard => DASHBOARD_DIRECTORY_BY_ID.get(id)!;
const table = (rows: Rows) => ({ rows, totalRows: rows.length, sampled: false });

/**
 * How many records each bar opens, by bar label. Null stands for a bar without the button.
 * The tab must be one that the page really has, because an unknown tab opens the first one.
 */
function recordsBehindBars(
  insight: InsightDashboard,
  records: ExplorerRow[],
  tab?: string,
  pageTabs: DashboardExplorerTab[] = []
) {
  if (tab) assert.ok(pageTabs.some(({ id }) => id === tab), `The page has no tab "${tab}"`);
  return Object.fromEntries(
    insight.comparisonChart.points.map(({ label, tableFilter }) => {
      if (!tableFilter) return [label, null];
      assert.equal(tableFilter.tab, tab, label);
      return [label, filterSortPaginateExplorerRows(records, tableFilter).totalRows];
    })
  );
}

test('lobbying issues open one row for each year of that issue', () => {
  const issues = ['TAX', 'GOV', 'ZZZ'].map((issue_code, i) => ({
    issue_code, income: 1_000_000, expenses: 5_000_000 - i, period_start: '2025-01-01', period_end: '2025-03-31',
  }));
  const quarterly = [{ registrant_name: 'CORP', registrant_id: '1', filing_year: 2025, income: 0, expenses: 1_000_000, selection_state: 'selected' }];
  const money = buildMoneyInsight(base('insight-money-influence'), quarterly, issues, [], 0, 0, {
    releaseId: 'r', releaseShortId: 'r', updatedDate: '2026-12-18', tableRowCounts: {},
  });
  const records = transformLobbyingIssueExplorerRows([
    ...issues,
    { issue_code: 'TAX', income: 5, period_start: '2024-01-01', period_end: '2024-03-31' },
  ]);
  assert.deepEqual(recordsBehindBars(money, records, 'issues', LOBBYING_AND_OUTSIDE_SPENDING_TABS), {
    'Taxation/Internal Revenue Code': 2,
    'Government Issues': 1,
    'Issue code ZZZ': 1,
  });
});

test('FEC matters and foreign agents open the matters and clients that the bar counts', () => {
  const matters = [
    { matter_id: '1', native_matter_id: 'AF 1', matter_type: 'administrative_fine', title: 'Fine' },
    // The same matter in a second FEC collection
    { matter_id: '1', native_matter_id: 'AF 1', matter_type: 'administrative_fine', title: 'Fine' },
    { matter_id: '2', native_matter_id: 'MUR 2', matter_type: 'mur', title: 'Matter' },
    { matter_id: '3', native_matter_id: '3', matter_type: '', title: 'No type' },
  ];
  const fec = transformFecFaraEnforcement(base('insight-fec-fara-enforcement'), 'r', 'd', table(matters), table([]));
  assert.deepEqual(
    recordsBehindBars(fec, transformFecLegalMatterRows(matters), 'fec', LOBBYING_AND_OUTSIDE_SPENDING_TABS),
    { 'Administrative Fine': 1, 'Enforcement matter': 1, 'MUR (enforcement)': 1 }
  );

  const principals = ['GREAT BRITAIN', 'UNITED KINGDOM', ''].map((country, i) => ({
    registration_number: String(i), principal_name: `Client ${i}`, country,
  }));
  const fara = transformForeignFootprint(base('insight-foreign-footprint'), 'r', 'd', table(principals), 3, table([]));
  assert.deepEqual(recordsBehindBars(fara, transformFaraPrincipalExplorerRows(principals, []), 'fara', FOREIGN_TABS), {
    'United Kingdom': 2,
    'Not reported': 1,
  });
});

test('SEC forms and building leases open their records, and blank values open nothing', () => {
  const filings = [
    { cik: '1', form: '10-K', filing_date: '2025-02-01' },
    { cik: '1', form: '10-K', filing_date: '2025-03-01' },
    // The SEC gives a corrected report a form of its own.
    { cik: '1', form: '10-K/A', filing_date: '2025-04-01' },
    { cik: '2', form: '', filing_date: '2025-03-01' },
  ];
  const sec = transformCorporateDistress(
    base('insight-corporate-distress'), 'r', 'd', table(filings),
    { docketsCount: 10, date: '2022-01-01', missing: 1, laterDate: false }, 0
  );
  const secRecords = transformSecFilingExplorerRows([...filings], { orgIdByExternalId: new Map(), orgMetaById: new Map() });
  assert.deepEqual(recordsBehindBars(sec, secRecords, 'sec', SEC_CORPORATE_TABS), {
    'Annual report (Form 10-K)': 2,
    'Form Unspecified': null,
  });
  assert.deepEqual(sec.tables[0].rows.map(({ cells }) => [cells.form, cells.count, cells.amendments]), [['Annual report (Form 10-K)', '2', '1'], ['Form Unspecified', '1', '0']]);

  const leases = [
    { state: 'CA', location_code: 'A' },
    { state: 'CA', location_code: 'B' },
    { state: 'VA', location_code: 'C' },
    { state: '', location_code: 'D' },
  ];
  const atlas = transformContractingAtlas(base('insight-contracting-atlas'), 'r', 'd', table(leases));
  assert.deepEqual(recordsBehindBars(atlas, transformGsaLeaseRows(leases), 'leases', CONTRACTING_TABS), {
    California: 2,
    'State not reported': null,
    Virginia: 1,
  });
});

test('stock trades open by ticker, and one sponsor of judges is one bar however it is typed', () => {
  const trade = (row_number: number, ticker: string, asset_name: string) => ({
    report_id: 'r1', row_number, ticker, asset_name, transaction_type: 'Purchase', transaction_date: '2025-05-01',
  });
  const trades = [trade(1, 'NVDA', 'NVIDIA'), trade(2, 'NVDA', 'NVIDIA'), trade(3, '--', 'Rental property')];
  const reports = [{ report_id: 'r1', first_name: 'Pat', last_name: 'Doe' }];
  const trading = transformThreeBranchTrading(
    base('insight-three-branch-trading'), 'r', 'd', table([]), table(trades), 0, { senateReports: reports }
  );
  const senateRecords = transformSenateTradeExplorerRows(trades, reports);
  assert.deepEqual(recordsBehindBars(trading, senateRecords, 'senate', OFFICIAL_DISCLOSURES_TABS), { 'NVIDIA (NVDA)': 2 });

  const sponsors = [
    'GEORGE MASON UNIVERSITY', 'George Mason University', 'George Mason University', 'Duke Law school', 'Duke Law School', 'Duke Law School', '-',
  ];
  const trips = sponsors.map((source, i) => ({
    reimbursement_id: String(i), financial_disclosure_id: 'd1', source, location: 'Arlington', purpose: `Seminar ${i}`,
  }));
  const judges = transformJudicialRecusal(
    base('insight-judicial-recusal'), 'r', 'd', table([{ financial_disclosure_id: 'd1', year: '2023' }]), table(trips), table([])
  );
  const records = transformJudicialReimbursementRows(trips, [], []);
  assert.deepEqual(recordsBehindBars(judges, records, 'reimbursements', OFFICIAL_DISCLOSURES_TABS), {
    'Duke Law School': 3,
    'George Mason University': 3,
  });
  assert.deepEqual(judges.comparisonChart.points.map((p) => p.primaryValue), [3, 3]);
});

test('bills, executive orders, House budgets and FCC filings open the records of their bar', () => {
  const diffs = [
    { bill_id: '119-hr-1', from_version_code: 'ih', to_version_code: 'eh', added_count: 9 },
    { bill_id: '119-hr-1', from_version_code: 'eh', to_version_code: 'enr', added_count: 5 },
    { bill_id: '118-s-12', from_version_code: 'is', to_version_code: 'es', added_count: 2 },
  ];
  const bills = transformBillDiffs(base('insight-bill-diffs'), 'r', 'd', table(diffs), 0);
  assert.deepEqual(Object.values(recordsBehindBars(bills, transformBillVersionDiffRows(diffs, [], []), 'diffs', BILL_TABS)), [2, 1]);

  const orders = [
    { executive_order_number: '14000', document_number: 'a', title: 'One', president_name: 'joseph r. biden', signing_date: '2021-01-20' },
    { executive_order_number: '', document_number: 'b', title: 'Correction', president_name: 'joseph r. biden', signing_date: '2021-02-20' },
    { executive_order_number: '13000', document_number: 'c', title: 'Two', signing_date: '1996-01-20' },
    // The first order again, with a corrected title
    { executive_order_number: '14000', document_number: 'd', title: 'Correction', president_name: 'joseph r. biden', signing_date: '2021-01-20' },
  ];
  const eos = transformExecLegFriction(base('insight-exec-leg-friction'), 'r', 'd', table(orders), 0);
  assert.deepEqual(Object.values(recordsBehindBars(eos, transformExecutiveOrderExplorerRows(orders), 'orders', EXEC_LEG_TABS)), [1, null]);

  const budgets = [2024, 2025, 2025].map((allowance_year, i) => ({
    label: `Member ${i}`, state_literal: 'TX', district_literal: String(i + 1), allowance_year,
    value_name: 'allowance_amount', value_decimal: 1_900_000 + i, report_period_end: `${allowance_year}-12-31`,
  }));
  const offices = transformOfficeSpending(base('insight-office-spending'), 'r', 'd', table([]), budgets);
  const allowances = transformHouseAllowanceRows(budgets);
  assert.deepEqual(recordsBehindBars(offices, allowances, 'allowances', OFFICE_SPENDING_TABS), { 2024: 1, 2025: 2 });

  const filings = [
    { id_submission: '1', date_received: '2026-12-01', proceedings: [{ name: '17-108', bureau_name: 'Office Of Engineering & Technology' }] },
    { id_submission: '2', date_received: '2026-12-02' },
  ];
  const fcc = transformTelecomIndependent(base('insight-telecom-independent'), 'r', 'd', table(filings));
  assert.deepEqual(Object.values(recordsBehindBars(fcc, transformFccFilingExplorerRows(filings))), [1]);
});
