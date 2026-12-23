import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { describeHouseSeat } from '../../houseSeats.ts';
import { committeeCycleKey } from '../../outsideSpendingRules.ts';
import { summarizeIndependentExpenditures } from './independentExpenditures.ts';
import { transformFecCommitteeExplorerRows } from './jfcCoalitionsExplorer.ts';
import {
  transformFecOutsideSpenderExplorerRows,
  transformLobbyingIssueExplorerRows,
} from './moneyInfluenceExplorer.ts';
import {
  transformIrs527ContributionRows,
  transformIrs527OrgRows,
} from './nonprofitGrantFlowExplorer.ts';
import {
  latestCompleteYear,
  transformCommitteeActivityReportRows,
  transformHouseAllowanceRows,
  transformHouseOfficeSpendingRows,
  transformSenateAccountRows,
} from './officeSpendingExplorer.ts';
import { vocabularyLabelsByCode } from './vocabularyLabels.ts';

describe('independent expenditures', () => {
  const row = (over: Record<string, unknown>) => ({
    spender_native_id: 'C00571703', spender_name: 'Senate Leadership Fund', candidate_name: 'Brown, Sherrod',
    support_oppose_code: 'O', amount: 1_000_000, report_number: '100', previous_report_number: '', source_cycle: 2024, ...over,
  });
  const withReports = new Set([committeeCycleKey(2024, 'C00571703')]);

  it('does not count a report again after an amendment replaces it', () => {
    const { totals } = summarizeIndependentExpenditures(
      [row({}), row({ report_number: '200', previous_report_number: '100', amount: 900_000 }), row({ report_number: '300', amount: 50_000 })],
      withReports
    );
    assert.equal(totals.reduce((sum, t) => sum + t.total, 0), 950_000);
  });

  it('leaves out committees with no finance report, but keeps groups that never file one', () => {
    const { totals, unsupportedFilers } = summarizeIndependentExpenditures(
      [
        row({}),
        row({ spender_native_id: 'C00874586', spender_name: 'THE COMMITTEE OF 300', amount: 17_738_007_416 }),
        row({ spender_native_id: 'C90011156', spender_name: 'Working America', amount: 11_016_168 }),
        row({ source_cycle: null, amount: 5_000 }),
      ],
      withReports
    );
    assert.equal(unsupportedFilers, 1);
    assert.deepEqual(totals.map((t) => [t.spender_name, t.total]), [
      ['Senate Leadership Fund', 1_000_000],
      ['Working America', 11_016_168],
    ]);
  });

  it('names the largest target without mixing candidates who share a surname', () => {
    const { totals } = summarizeIndependentExpenditures(
      [row({ amount: 63 }), row({ candidate_name: 'BROWN, SHERROD', amount: 40 }), row({ candidate_name: 'Brown, Sam', support_oppose_code: 'S', amount: 70 })],
      withReports
    );
    const [spender] = transformFecOutsideSpenderExplorerRows(totals);
    assert.equal(spender.cellSubtext?.committee, 'Largest target: opposing Sherrod Brown');
    assert.deepEqual([spender.sortValues?.total, spender.sortValues?.support, spender.sortValues?.oppose], [173, 70, 103]);
  });
});

describe('lobbying by issue', () => {
  it('uses the official issue name and keeps unreported amounts apart from zero', () => {
    const names = vocabularyLabelsByCode(
      [
        { scheme: 'lda', pref_label: 'Consumer Issues/Safety/Products', notations_json: '["CSP"]' },
        { scheme: 'other', pref_label: 'Wrong list', notations_json: '["CSP"]' },
      ],
      'lda'
    );
    const [issue] = transformLobbyingIssueExplorerRows(
      [
        { issue_code: 'CSP', income: null, expenses: '20000.000000', period_end: '2025-03-31' },
        { issue_code: 'CSP', income: null, expenses: '30000.000000', period_end: '2025-06-30' },
      ],
      names
    );
    assert.equal(issue.cells.issue, 'Consumer Issues/Safety/Products');
    assert.equal(issue.cells.expenses, '$50K');
    assert.equal(issue.cells.income, 'Not reported');
    assert.equal(issue.cells.filings, '2');
  });
});

describe('political committees and groups', () => {
  it('opens the committee list on the most recent filers', () => {
    const rows = transformFecCommitteeExplorerRows([
      { committee_id: 'C00000000', name: 'UFWA COPE COMMITTEE', designation_full: 'Unauthorized', last_file_date: '1989-06-29' },
      { committee_id: 'C00504530', name: 'CLF', designation_full: 'Joint fundraising committee', last_file_date: '2026-12-20' },
      { committee_id: 'C00000001', name: '', last_file_date: null },
    ]);
    assert.deepEqual(rows.map((r) => r.cells.id), ['C00504530', 'C00000000', 'C00000001']);
    assert.equal(rows[1].cells.designation, 'Not authorized by a candidate');
    assert.equal(rows[2].cells.name, 'Unnamed committee C00000001');
  });

  it('shows a 527 group under its latest name and keeps earlier names searchable', () => {
    const filing = (organization_name: string, insert_datetime_raw: string) => ({ ein: '752891147', organization_name, insert_datetime_raw });
    const rows = transformIrs527OrgRows([
      filing('Texas Employee Political Action Committee of Texas', '2002-04-15 17:10:05'),
      filing('TEXAS EMPLOYEE POLITICAL ACTION COMMITTEE OF TEXAS', '2003-04-15 17:10:05'),
      filing('Vistra Energy', '2018-04-11 15:28:03'),
    ]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].cells.name, 'Vistra Energy');
    assert.equal((rows[0].cellSubtext?.name.match(/Texas Employee/gi) ?? []).length, 1);
  });

  it('treats NA employers as missing and does not rank a sample of donations by size', () => {
    const rows = transformIrs527ContributionRows([
      { org_name: 'Group', contributor_name: 'Big Donor', contributor_employer: 'NA', contribution_amount: 5_000_000, contribution_date: '2026-09-01' },
      { org_name: 'Group', contributor_name: 'Small Donor', contributor_employer: 'N/A', contribution_amount: 200, contribution_date: '2026-10-30' },
    ]);
    assert.deepEqual(rows.map((r) => r.cells.contributor), ['Small Donor', 'Big Donor']);
    assert.deepEqual(rows.map((r) => r.cells.employer), ['Not reported', 'Not reported']);
  });
});

describe('congressional office money', () => {
  it('adds House office spending from detail lines over four quarters, not from totals', () => {
    const line = (row_kind: string, description: string, qtd_amount: number, organization = '2025 HON. NANCY PELOSI') => ({
      row_kind, description, qtd_amount, organization, program: 'OFFICIAL EXPENSES OF MEMBERS',
    });
    const rows = transformHouseOfficeSpendingRows([
      line('summary', 'PERSONNEL COMPENSATION', 298818.42),
      line('summary', 'FRANKED MAIL', -213.2),
      line('subtotal', 'OFFICIAL EXPENSES OF MEMBERS TOTALS:', 298605.22),
      line('organization_total', 'OFFICE TOTALS:', 298605.22),
      line('summary', 'TRAVEL', 3938.68),
      line('summary', 'TRAVEL', 500, 'CONGRESSIONAL BLACK CAUCUS'),
    ]);
    const pelosi = rows.find((r) => r.cells.office === 'Nancy Pelosi');
    assert.equal(Math.round(Number(pelosi?.sortValues?.total) * 100), 30254390);
    assert.equal(pelosi?.cells.kind, 'Member office');
    assert.equal(pelosi?.cellSubtext?.office, 'Largest cost: personnel compensation');
    assert.equal(rows.find((r) => r !== pelosi)?.cells.kind, 'Member caucus');
  });

  it('picks the latest year that has all four quarters', () => {
    const quarters = [2025, 2026].flatMap((report_year) =>
      [1, 2, 3, 4].filter((q) => report_year === 2025 || q < 3).map((report_quarter) => ({ report_year, report_quarter }))
    );
    assert.equal(latestCompleteYear(quarters), 2025);
  });

  it('shows Senate spending, not the appropriation, and counts a repeated page once', () => {
    const line = (value_name: string, value_decimal: number | null) => ({
      summary_kind: 'appropriation_summary', row_kind: 'appropriation_funding_period', appropriation_title: 'COMPENSATION OF MEMBERS',
      funding_period_literal: '2024', summary_period_start: '2023-10-01', summary_period_end: '2024-03-31', value_name, value_decimal,
    });
    const page = [line('funds_available', 24949150), line('net_expenditures', -12113593.63), line('unexpended_balance', 12835556.37)];
    const [row, ...rest] = transformSenateAccountRows([...page, ...page]);
    assert.equal(rest.length, 0);
    assert.equal(row.cells.spent, '$12.11M');
    assert.equal(row.cells.available, '$24.95M');
  });

  it('keeps a Senate refund negative and a blank amount missing', () => {
    const line = (title: string, value_decimal: number | null) => ({
      summary_kind: 'appropriation_summary', row_kind: 'appropriation_funding_period', appropriation_title: title,
      funding_period_literal: 'X', summary_period_start: '2023-10-01', summary_period_end: '2024-03-31', value_name: 'net_expenditures', value_decimal,
    });
    const rows = transformSenateAccountRows([line('REFUNDED ACCOUNT', 441.33), line('BLANK ACCOUNT', null)]);
    assert.deepEqual(rows.map((r) => r.cells.spent), ['-$441.33', 'Not reported']);
  });

  it('lists each House seat budget once a year, from the latest report', () => {
    const budget = (report_period_end: string, label: string) => ({
      label, state_literal: 'CA', district_literal: '11', allowance_year: 2025, report_period_end, value_name: 'allowance_amount', value_decimal: 2019157,
    });
    const rows = transformHouseAllowanceRows([budget('2025-03-31', 'Old, Member'), budget('2025-12-31', 'Pelosi, Nancy')]);
    assert.deepEqual(rows.map((r) => [r.cells.member, r.cells.budget, r.cells.district]), [['Pelosi, Nancy', '$2.02M', 'CA-11']]);
  });

  it('lists a seat once a year, with or without a leading zero, and does not call a caucus a seat', () => {
    const budget = (district_literal: string, state_literal: string, label: string, report_period_end: string, value_decimal: number) => ({
      value_name: 'allowance_amount', allowance_year: 2016, district_literal, state_literal, label, report_period_end, value_decimal,
    });
    const rows = transformHouseAllowanceRows([
      budget('06', 'NY', 'Meng, Grace', '2016-03-31', 1_330_000),
      budget('6', 'NY', 'Meng, Grace', '2016-12-31', 1_310_000),
      budget('0', 'AK', 'Young, Don', '2016-12-31', 1_200_000),
      budget('CM', 'AA', 'Republican Study Committee', '2016-12-31', 90_000),
    ]);
    assert.deepEqual(rows.map((r) => [r.cells.district, r.cells.budget]), [['NY-6', '$1.31M'], ['AK at large', '$1.20M'], ['Not a House seat', '$90K']]);
    assert.equal(rows[2].cellDestinations, undefined);
  });

  it('never calls a missing district a single statewide seat', () => {
    assert.equal(describeHouseSeat('NC', null), 'NC, district not reported');
    assert.equal(describeHouseSeat('NC', ''), 'NC, district not reported');
    assert.equal(describeHouseSeat('AK', 0), 'AK at large');
  });

  it('lists a committee report once, names its chamber, and writes ordinals correctly', () => {
    const report = { package_id: 'CRPT-121srpt151', committee_name: 'Committee on the Budget', committee_system_code: 'ssbu00', covered_congress: '121', title: 'Activities', associated_bill_count: 32, associated_law_count: 0, date_issued: '2030-01-02' };
    const rows = transformCommitteeActivityReportRows([
      { ...report, last_modified: '2029-01-01' },
      { ...report, last_modified: '2030-01-01', associated_bill_count: 33 },
    ]);
    assert.equal(rows.length, 1);
    assert.deepEqual([rows[0].cells.chamber, rows[0].cells.congress, rows[0].cells.bills, rows[0].cells.laws], ['Senate', '121st Congress', '33', '0']);
  });
});
