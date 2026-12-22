import assert from 'node:assert/strict';
import test from 'node:test';
import { DASHBOARD_DIRECTORY_BY_ID } from '../data/dashboardDirectory.ts';
import { filterSortPaginateExplorerRows } from './explorers/explorerCore.ts';
import { transformFccFilingExplorerRows } from './explorers/datasets/telecomIndependentExplorer.ts';
import { transformApaCourtDocketRows } from './explorers/datasets/loperBrightRiskExplorer.ts';
import { transformAwardRecipientRows } from './explorers/datasets/awardRecipients.ts';
import { transformFaraPrincipalExplorerRows } from './explorers/datasets/foreignFootprintExplorer.ts';
import { summarizeIndependentExpenditures } from './explorers/datasets/independentExpenditures.ts';
import { transformJudicialGiftRows } from './explorers/datasets/judicialRecusalExplorer.ts';
import { transformPopularActRows } from './explorers/datasets/popularActChurnExplorer.ts';
import { titleCaseOrg } from './insights/core/coreTypes.ts';
import { aggregateOutsideSpending } from './insights/core/outsideSpending.ts';
import { rankAwardRecipients } from './insights/extended/awardRecipients.ts';
import { transformTelecomIndependent } from './insights/extended/telecomIndependent.ts';
import { transformLoperBrightRisk } from './insights/extended/loperBrightRisk.ts';
import { reportedJudicialGifts } from './judicialDisclosureRules.ts';
import { committeesWithFinanceReports } from './outsideSpendingRules.ts';

// The summary on top of a dashboard and the records table below it come from different
// code. Each test gives both the same rows and checks that they tell the reader the same.

const base = (id: string) => DASHBOARD_DIRECTORY_BY_ID.get(id)!;
const table = (rows: Record<string, unknown>[]) => ({ rows, totalRows: rows.length, sampled: false });

test('outside spending: the national total is the sum of the records table', () => {
  const line = (over: Record<string, unknown>) => ({
    spender_native_id: 'C00571703', spender_name: 'SLF', candidate_name: 'Brown, Sherrod', support_oppose_code: 'O',
    amount: 1_000, report_number: '1', previous_report_number: '', source_cycle: 2024, ...over,
  });
  const lines = [
    line({}),
    line({ report_number: '2', previous_report_number: '1', amount: 900 }),
    line({ spender_native_id: 'C00999999', amount: 9_000_000_000 }),
    line({ spender_native_id: 'C90011156', amount: 50, support_oppose_code: 'S' }),
    line({ amount: null }),
  ];
  const reports = [{ summary_type: 'committee-summary', source_cycle: 2024, committee_native_id: 'C00571703' }];
  const summary = aggregateOutsideSpending(lines, reports);
  const { totals, unsupportedFilers } = summarizeIndependentExpenditures(lines, committeesWithFinanceReports(reports));
  assert.equal(summary?.totalUsd, 950);
  assert.equal(totals.reduce((sum, t) => sum + t.total, 0), 950);
  assert.equal(summary?.unsupportedFilers, unsupportedFilers);
});

test('award recipients: one recipient has one name and one place in the order', () => {
  const rows = [
    { recipient_id: 'a-R', uei: 'A', name: 'HEALTH CARE SERVICES, CALIFORNIA DEPARTMENT OF', recipient_level: 'R', total_award_amount: 200 },
    { recipient_id: 'b-P', uei: 'B', name: 'L3HARRIS TECHNOLOGIES INC', recipient_level: 'P', total_award_amount: 100 },
    { recipient_id: 'b-C', uei: 'B', name: 'L3HARRIS TECHNOLOGIES INC', recipient_level: 'C', total_award_amount: 100 },
  ];
  const names = ['California Department of Health Care Services', 'L3HARRIS Technologies Inc.'];
  assert.deepEqual(rankAwardRecipients(rows).recipients.map((r) => r.name), names);
  assert.deepEqual(transformAwardRecipientRows(rows).map((r) => r.cells.recipient), names);
});

test('foreign agents: the chart and the country filter use the same country names', () => {
  const principals = ['KOREA REPUBLIC OF', 'KOREA SOUTH', 'GREAT BRITAIN', 'USSR'].map((country, i) => ({
    registration_number: String(i), principal_name: `Client ${i}`, country, registration_date: '2020-01-01',
  }));
  const rows = transformFaraPrincipalExplorerRows(principals, []);
  const filters = new Set(rows.map((r) => r._filterVal));
  for (const wrong of ['Korea South', 'Great Britain', 'Ussr']) assert.equal(filters.has(wrong), false, wrong);
  assert.ok(filters.has('South Korea') && filters.has('United Kingdom') && filters.has('Soviet Union'));
});

test('agency lawsuits: both halves count the same cases and name them the same way', () => {
  const dockets = ['899 Administrative Procedures Act', '2899 Admin Proc Act/Review', '442 Civil Rights: Jobs'].map((nature_of_suit, i) => ({
    cl_docket_id: i + 1, case_name: `Doe v. Agency ${i}`, court: 'District Court, District of Columbia', docket_number: `1:26-cv-${i}`, date_filed: '2026-12-18', nature_of_suit,
  }));
  // One docket in the source has no case name. It is still a case.
  dockets[1].case_name = '';
  const summary = transformLoperBrightRisk(base('insight-loper-bright-risk'), 'r1', 'Dec 22, 2026', table([]), 0, table(dockets));
  const label = 'Review of a federal agency decision';
  const inTable = transformApaCourtDocketRows(dockets).filter((r) => r.cells.suit === label).length;
  assert.equal(inTable, 2);
  assert.equal(summary.tables[0].totalMatches, inTable);
  assert.equal(transformApaCourtDocketRows(dockets).length, dockets.length);
  assert.deepEqual(new Set(summary.tables[0].rows.map((r) => r.cells.caseName)), new Set(['Doe v. Agency 0', 'Case name not reported']));
  assert.deepEqual(new Set(summary.tables[0].rows.map((r) => r.cells.suit)), new Set([label]));
});

test('judges: blank and repeated gift lines count in neither half', () => {
  const gifts = [
    { gift_id: 1, financial_disclosure_id: 'd1', source: 'State Bar', description: 'Painting', value: '$500' },
    { gift_id: 2, financial_disclosure_id: 'd1', source: 'State Bar', description: 'Painting', value: '$500' },
    { gift_id: 3, financial_disclosure_id: 'd1', source: 'Exempt', description: '', value: '' },
    { gift_id: 4, financial_disclosure_id: 'd1', source: '5.', description: '', value: '' },
  ];
  assert.equal(reportedJudicialGifts(gifts).entries.length, 1);
  assert.equal(transformJudicialGiftRows(gifts, [], []).length, 1);
});

test('named laws: a note is not cited as a section, and a stray bracket is dropped', () => {
  const act = (name: string, usc_title: string, usc_section: string) => ({
    name, name_key: name.toLowerCase(), table3_key: '95-217', usc_title, usc_section, release_point: '', statutes_at_large_volume: '91', statutes_at_large_page: '1566',
  });
  const cited = new Map(transformPopularActRows([act('Pacific Act', '48', 'note'), act('Oceans Act', '33', '4004a)')]).map((r) => [r.cells.name, r.cells.usc]));
  assert.equal(cited.get('Pacific Act'), '48 U.S.C. note');
  assert.equal(cited.get('Oceans Act'), '33 U.S.C. § 4004a');
});

test('initials in an all-capitals name stay in capitals, ordinary short words do not', () => {
  for (const [raw, shown] of [
    ['RA CAPITAL HEALTHCARE FUND', 'RA Capital Healthcare Fund'],
    ['PMI MGMT. S.A.', 'PMI Mgmt. S.A.'],
    ['LEE FAMILY AKA FARM TRUST', 'Lee Family AKA Farm Trust'],
    ['BIG SKY OIL AND GAS CO', 'Big Sky Oil and Gas Co.'],
  ]) {
    assert.equal(titleCaseOrg(raw), shown);
  }
});

test('FCC filings: a bar counts the filings that its bureau filter lists', () => {
  const rows = [
    { id_submission: '1', date_received: '2026-12-01', proceedings: [{ name: '1', bureau_name: 'Office of Engineering & Technology' }, { name: '2', bureau_name: 'Wireline Competition Bureau' }] },
    { id_submission: '2', date_received: '2026-12-02', proceedings: [{ name: '3', bureau_name: 'Office of Engineering and Technology' }] },
  ];
  const summary = transformTelecomIndependent(base('insight-telecom-independent'), 'r', 'd', table(rows), 0);
  const records = transformFccFilingExplorerRows(rows);
  for (const bar of summary.comparisonChart.points) {
    assert.equal(filterSortPaginateExplorerRows(records, { filter: bar.label }).totalRows, bar.primaryValue, bar.label);
  }
  assert.deepEqual(summary.comparisonChart.points.map((p) => p.primaryValue), [2, 1]);
});
