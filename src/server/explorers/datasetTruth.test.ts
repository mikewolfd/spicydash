import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ExplorerMultiCatalogData } from './explorerCore.ts';
import { filterSortPaginateExplorerRows } from './explorerCore.ts';
import { FORMER_OFFICIALS_TABS } from './canonicalExplorerRegistry.ts';
import { describeBudgetYears, transformBudgetEstimateRows, transformBudgetHistoryRows } from './datasets/budgetExplorer.ts';
import {
  describeAwardRecipients,
  linkAwardRecipientRow,
  transformAwardRecipientRows,
} from './datasets/awardRecipients.ts';
import {
  CONTRACTING_TABS,
  describeAwardCoverage,
  linkSamExclusionRow,
  transformGsaLeaseRows,
  transformSamExclusionRows,
  transformSamOpportunityRows,
  transformUsaspendingAwardRows,
} from './datasets/contractingAtlasExplorer.ts';
import {
  collectNewestYears,
  describeSecCompanies,
  isCompanyDebtor,
  transformBankruptcyDocketRows,
  transformSecYearExplorerRows,
} from './datasets/corporateDistressExplorer.ts';
import {
  describeExecutiveOrderCoverage,
  transformExecutiveOrderExplorerRows,
  transformPolicyStatementExplorerRows,
} from './datasets/execLegFrictionExplorer.ts';
import { transformFecLegalMatterRows, transformLd203ConvictionRows } from './datasets/fecFaraEnforcementExplorer.ts';
import { transformFaraPrincipalExplorerRows, transformLdaForeignEntityRows } from './datasets/foreignFootprintExplorer.ts';
import { transformGaoRecommendationExplorerRows } from './datasets/gaoOversightExplorer.ts';
import { transformMedicaidDrugExplorerRows, transformPartBExplorerRows, transformPartDExplorerRows } from './datasets/healthcareExplorer.ts';
import { transformHearingTranscriptRows } from './datasets/hearingIntelligenceExplorer.ts';
import { transformHospitalCostReportRows } from './datasets/hospitalCostReports.ts';
import {
  buildLifecycleExplorerDataset,
  collectAgencyChanges,
  collectEntityChanges,
} from './lifecycleExplorer.ts';
import { exactCsvCell } from '../../utils/tableCsv.ts';

const NO_ORGS = { orgIdByExternalId: new Map<string, string>(), orgMetaById: new Map() } as Pick<
  ExplorerMultiCatalogData,
  'orgIdByExternalId' | 'orgMetaById'
>;

describe('budget', () => {
  // FY 2022 and FY 1962 as published in CBO's 2026-02 historical budget data.
  const rows = transformBudgetHistoryRows([
    { vintage: '2025-01', date: 'FY2022', variable: 'outlays', value: 1, unit: 'billions_of_dollars' },
    { vintage: '2026-02', date: 'FY2022', variable: 'outlays', value: 6273.261, unit: 'billions_of_dollars' },
    { vintage: '2026-02', date: 'FY2022', variable: 'deficit_total', value: -1375.922, unit: 'billions_of_dollars' },
    { vintage: '2026-02', date: 'FY1962', variable: 'outlays', value: 106.821, unit: 'billions_of_dollars' },
    { vintage: '2026-02', date: 'FY1962', variable: 'outlays', value: 18.2, unit: '% of GDP' },
  ]);

  it('shows the published totals, and "Not reported" for a missing one', () => {
    assert.equal(rows[0].cells.outlays, '$6,273.3B');
    assert.equal(rows[0].cells.deficit, '-$1,375.9B');
    assert.equal(rows[0].cells.revenues, 'Not reported');
    assert.equal(exactCsvCell(rows[0].cells.outlays, rows[0].sortValues?.outlays), 6_273_261_000_000);
  });

  it('names the years that are in the data', () => {
    assert.equal(describeBudgetYears(rows), 'fiscal years 1962 to 2022');
  });

  it('uses correct ordinals for cost estimates', () => {
    const [row] = transformBudgetEstimateRows([{ title: 'H.R. 1', congress: '103', bill_type: 'hr', bill_number: '1' }]);
    assert.equal(row.cells.congress, '103rd');
    assert.equal(row._filterVal, '103rd Congress');
  });
});

describe('contracting', () => {
  it('includes barred people as well as firms, in name order, linked to SAM.gov', () => {
    const rows = transformSamExclusionRows([
      { native_id: '1', classification_raw: 'Firm', name_raw: 'ZWOLLE MEDICAL CLINIC', uei: 'UL2GXZKZASF4', excluding_agency_raw: 'HHS', active_date_raw: '2019-04-18' },
      { native_id: '2', classification_raw: 'Individual', name_raw: '', first_name_raw: 'JANE', middle_name_raw: 'Q', last_name_raw: 'PUBLIC', suffix_raw: 'JR', uei: '', active_date_raw: '2099-12-30', snapshot_date: '2026-11-12' },
    ]);
    assert.deepEqual(rows.map((r) => [r.cells.name, r.cells.agency, r.cells.since, r.cells.uei]), [
      ['Jane Q Public Jr.', 'Not reported', 'Unclear in source', 'Not reported'],
      ['Zwolle Medical Clinic', 'HHS', '2019-04-18', 'UL2GXZKZASF4'],
    ]);
    assert.match(linkSamExclusionRow(rows[0]).cellHrefs?.name.url ?? '', /q=Jane%20Q%20Public%20Jr\./);
    assert.match(linkSamExclusionRow(rows[1]).cellHrefs?.uei.url ?? '', /q=UL2GXZKZASF4/);
  });

  it('lists the newest contract notice first and undated ones last', () => {
    const rows = transformSamOpportunityRows([
      { title_raw: 'Old', posted_date_raw: '2008-03-05 00:00:00' },
      { title_raw: 'Undated', posted_date_raw: '' },
      { title_raw: 'New', posted_date_raw: '2026-11-12 09:00:00' },
    ]);
    assert.deepEqual(rows.map((r) => r.cells.title), ['New', 'Old', 'Undated']);
  });

  it('says which agency and year the awards come from, and keeps $0 apart from a missing amount', () => {
    const raw = [
      { recipient_name: 'NEW STUYAHOK VILLAGE', awarding_agency_code: '513', fiscal_year: 2025, federal_action_obligation: 321_082 },
      { recipient_name: 'MENTASTA TRADITIONAL COUNCIL', awarding_agency_code: '513', fiscal_year: 2025, federal_action_obligation: 0 },
      { recipient_name: '', awarding_agency_code: '513', fiscal_year: 2025, federal_action_obligation: null },
    ];
    const rows = transformUsaspendingAwardRows(raw);
    assert.deepEqual(rows.map((r) => r.cells.amount), ['$321K', '$0', 'Not reported']);
    assert.equal(rows[2].cellDestinations?.recipient, undefined);
    assert.equal(
      describeAwardCoverage(rows, raw),
      'Awards and changes from the Denali Commission in fiscal year 2025. Awards from other agencies are not included.'
    );
  });
});

describe('award recipients', () => {
  // Rows as published in USAspending's recipient list. Sikorsky is a Lockheed Martin subsidiary.
  const recipient = (recipient_id: string, uei: string | null, name: string | null, total_award_amount: number) => ({
    recipient_id, uei, name, recipient_level: recipient_id.slice(-1), total_award_amount,
  });
  const rows = transformAwardRecipientRows([
    recipient('sikorsky-C', 'SIKORSKY0001', 'SIKORSKY AIRCRAFT CORPORATION', 7_000_000_000),
    recipient('rtx-P', 'PPLZG8J3N9D4', 'RTX CORPORATION', 36_667_252_468.06),
    recipient('lockheed-P', 'ZFN2JJXBLZT3', 'LOCKHEED MARTIN CORP', 50_595_762_148.03),
    recipient('lockheed-C', 'ZFN2JJXBLZT3', 'LOCKHEED MARTIN CORP', 30_000_000_000),
    recipient('dhcs-R', 'JE73CDQUAPA7', 'HEALTH CARE SERVICES, CALIFORNIA DEPARTMENT OF', 119_145_576_445.83),
    recipient('unnamed-P', 'U2H7U6AVDAM8', null, 18_292_757_778.62),
    recipient('dairyland-R', null, 'DAIRYLAND POWER COOP', 76_935_611.8),
  ]);

  it('ranks and adds up parents and unaffiliated recipients only, so that no award counts twice', () => {
    assert.deepEqual(rows.map((r) => [r.id, r.cells.total]), [
      ['recipient-dhcs-R', '$119.15B'],
      ['recipient-lockheed-P', '$50.60B'],
      ['recipient-rtx-P', '$36.67B'],
      ['recipient-unnamed-P', '$18.29B'],
      ['recipient-dairyland-R', '$76.94M'],
    ]);
    assert.equal(rows[3].cells.recipient, 'Name not reported');
    assert.match(describeAwardRecipients(rows), /adds up to \$224\.78B/);
  });

  it('links by exact UEI only, and every total to its USAspending page', () => {
    const lockheed = { orgId: 'org:face', canonicalName: 'LOCKHEED MARTIN CORP', orgKind: 'sam_registrant', uei: 'ZFN2JJXBLZT3' };
    const data = {
      orgIdByExternalId: new Map([['zfn2jjxblzt3', 'org:face']]),
      orgMetaById: new Map([['org:face', lockheed]]),
      agencyByOrg: new Map(),
      people: { byId: new Map() },
    } as unknown as ExplorerMultiCatalogData;
    const linked = linkAwardRecipientRow(rows[1], data);
    assert.deepEqual(linked.cellDestinations?.recipient, { kind: 'archetype', archetype: 'corporate-family', key: 'org:face' });
    assert.equal(linked.cellHrefs?.total.url, 'https://www.usaspending.gov/recipient/lockheed-P/latest');
    for (const row of [rows[2], rows[4]]) assert.equal(linkAwardRecipientRow(row, data).cellDestinations, undefined);
  });

  it('opens first, ahead of the payments from 7 of 112 agencies', () => {
    assert.deepEqual(CONTRACTING_TABS.slice(0, 2).map((t) => t.id), ['recipients', 'awards']);
  });
});

it('a leased building is listed once with its number of leases, not once per lease with its full size each time', () => {
  const lease = { location_code: 'CT3360', asset_name: 'LAFAYETTE BLVD.', city: 'BRIDGEPORT', state: 'CT', rentable_square_feet_raw: '37060' };
  const rows = transformGsaLeaseRows([
    { ...lease, location_code: 'CT0001', rentable_square_feet_raw: null },
    lease, lease, lease,
  ]);
  assert.deepEqual(rows.map((r) => [r.cells.leases, r.cells.sqft]), [['3', '37,060 sq ft'], ['1', 'Not reported']]);
});

describe('SEC facts and bankruptcy', () => {
  it('shows the newest full year of each company, as last reported', () => {
    const fact = (concept: string, value_text: string, more: Record<string, unknown> = {}) => ({
      cik: '0000320193', concept, value_text, unit: 'USD', form: '10-K', filed_date: '2024-11-01',
      period_start: '2023-10-01', period_end: '2024-09-28', filing_url: 'https://www.sec.gov/a', ...more,
    });
    const years = new Map();
    collectNewestYears(years, [
      fact('Revenues', '900000000', { period_start: '2022-10-01', period_end: '2023-09-30' }),
      fact('RevenueFromContractWithCustomerExcludingAssessedTax', '1200000000'),
      // One quarter, another currency and a quarterly report are not the year's figure.
      fact('Revenues', '300000000', { period_start: '2024-07-01' }),
      fact('NetIncomeLoss', '7', { unit: 'CNY' }),
      fact('NetIncomeLoss', '8', { form: '10-Q' }),
      fact('NetIncomeLoss', '90000000'),
      fact('NetIncomeLoss', '80000000', { form: '10-K/A', filed_date: '2025-01-10' }),
      fact('Assets', '3000000000', { period_start: null }),
      fact('EarningsPerShareDiluted', '6.08', { unit: 'USD/shares' }),
    ]);
    const rows = transformSecYearExplorerRows(years, NO_ORGS, new Map([['0000320193', 'Apple Inc.']]));
    assert.equal(rows.length, 1);
    const { issuer, end, revenue, netIncome, assets, perShare, form } = rows[0].cells;
    assert.deepEqual(
      [issuer, end, revenue, netIncome, assets, form],
      ['Apple Inc.', '2024-09-28', '$1.20B', '$80M', '$3B', '10-K/A']
    );
    assert.match(perShare, /6\.08/);
    assert.equal(describeSecCompanies(rows), 'Covers only Apple Inc.');
  });

  it('reads the label each company uses, and says "Not available" when there is none', () => {
    const fact = (cik: string, concept: string, value_text: string) => ({
      cik, concept, value_text, unit: 'USD', form: '10-K', filed_date: '2026-02-20',
      period_start: '2025-01-01', period_end: '2025-12-31', filing_url: 'https://www.sec.gov/a',
    });
    const shown = (...facts: [string, string][]) => {
      const years = new Map();
      collectNewestYears(years, facts.map(([concept, value]) => fact('0000000001', concept, value)));
      const { revenue, netIncome } = transformSecYearExplorerRows(years, NO_ORGS)[0].cells;
      return [revenue, netIncome];
    };
    // A bank, a utility whose sales to customers are only part of the total, and a food company.
    assert.deepEqual(shown(['RevenuesNetOfInterestExpense', '83699000000'], ['NetIncomeLoss', '21338000000'], ['ProfitLoss', '21358000000']), ['$83.70B', '$21.34B']);
    assert.deepEqual(shown(['RevenueFromContractWithCustomerIncludingAssessedTax', '20000000000'], ['RegulatedAndUnregulatedOperatingRevenue', '27000000000']), ['$27B', 'Not available']);
    assert.deepEqual(shown(['RevenueFromContractWithCustomerIncludingAssessedTax', '24942000000'], ['ProfitLoss', '-5848000000']), ['$24.94B', '-$5.85B']);
    // "Revenues" that hold only $0 or a small part give way to the real total; a somewhat smaller total stays.
    assert.equal(shown(['Revenues', '0'], ['RevenueFromContractWithCustomerExcludingAssessedTax', '4729260000'])[0], '$4.73B');
    assert.equal(shown(['Revenues', '11950000000'], ['RevenueFromContractWithCustomerExcludingAssessedTax', '14899000000'])[0], '$11.95B');
  });

  it('finds a case by court code and does not call a case open because the archive has no end date', () => {
    const rows = transformBankruptcyDocketRows([
      { cl_docket_id: '1', court_id: 'nysb', case_name: 'Example Debtor, Inc.', date_filed: '2021-09-19' },
      { cl_docket_id: '2', court_id: 'deb', case_name: 'Other Debtor LLC', date_filed: '2020-01-02', date_terminated: '2021-01-02' },
    ]);
    const found = filterSortPaginateExplorerRows(rows, { query: 'nysb' }).pageRows;
    assert.deepEqual(found.map((r) => r.cells.caseName), ['Example Debtor, Inc.']);
    assert.equal(found[0].cells.terminated, 'No end date in archive');
  });
});

describe('bankruptcy cases', () => {
  it('lists companies and never a private person', () => {
    for (const name of ['Acme Holdings, LLC', 'Doe & Sons, Inc.', 'Smith and Sons Co.', 'ACME CORP', 'Lakeside Partners, L.P.'])
      assert.ok(isCompanyDebtor(name), name);
    for (const name of [
      'Jane Roe', 'Jane Mary Roe and John Roe', 'Jane Church', 'Jane Roe dba Roe Plumbing LLC', 'Jane Roe d/b/a Roe Plumbing, Inc.',
      'Roe Plumbing LLC and Jane Roe', 'Jane Roe and Roe Plumbing LLC', 'Jane Roe a/k/a Jane Doe Co', 'Marco', 'Jane Banco',
      'Jane Roe v. Acme Holdings, LLC', 'ROE V. ACME CORP', 'Jane Roe, Trustee vs. Acme Inc.', 'v. Acme Inc.',
      // A lawsuit inside a bankruptcy names two companies, and nothing says which one is bankrupt.
      'Acme Holdings, LLC v. Lakeside Corp.',
    ]) assert.ok(!isCompanyDebtor(name), name);
    assert.equal(transformBankruptcyDocketRows([{ cl_docket_id: '1', court_id: 'deb', case_name: 'Jane Roe', date_filed: '2021-01-01' }]).length, 0);
  });
});

describe('executive orders and White House statements', () => {
  it('lists each order once, and says how many other documents are left out', () => {
    const rows = transformExecutiveOrderExplorerRows([
      { executive_order_number: '12890', document_number: '94-1', title: 'Amendment', president_name: 'William J. Clinton', signing_date: '1993-12-30T00:00:00.000Z' },
      { executive_order_number: null, document_number: 'C1-2010-27668', title: 'Correction', president_name: 'Barack Obama', signing_date: null },
      { executive_order_number: '12890', document_number: 'R1-94-1', title: 'Correction to the amendment', president_name: 'William J. Clinton', signing_date: '1993-12-30' },
    ]);
    assert.deepEqual(rows.map((r) => [r.cells.eo, r.cells.title]), [['EO 12890', 'Amendment']]);
    assert.match(
      describeExecutiveOrderCoverage(rows, 3),
      /signed since Dec 30, 1993, each listed once\. The list leaves out corrections, reprints and documents without an order number \(2 in all\)\./
    );
  });

  it('uses correct ordinals', () => {
    const rows = transformPolicyStatementExplorerRows(
      [101n, 102n, 103n, 111n].map((congress) => ({ document_title: 'S. 1', administration: '41-bush', congress }))
    );
    assert.deepEqual(rows.map((r) => r.cells.congress), ['101st', '102nd', '103rd', '111th']);
  });
});

describe('FEC matters and conviction disclosures', () => {
  it('shows each fine once, with its amount, year and payment status, largest first', () => {
    const fine = { matter_id: 'm:4342', native_matter_id: '4342', matter_type: 'administrative_fine', title: 'MAKING A DIFFERENCE PAC', report_year: 2022, civil_penalty_payment_status: 'Paid In Full', source_url: 'https://www.fec.gov/data/legal/administrative-fine/4342/' };
    const rows = transformFecLegalMatterRows([
      { matter_id: 'm:3051', native_matter_id: '3051', matter_type: 'enforcement', title: null },
      { matter_id: 'm:4750', native_matter_id: '4750', matter_type: 'administrative_fine', title: 'FRIENDS', final_determination_amount: 0 },
      { ...fine, final_determination_amount: null },
      { ...fine, final_determination_amount: 17458 },
    ]);
    assert.deepEqual(rows.map((r) => [r.cells.matter, r.cells.fine, r.cells.year]), [
      ['4342', '$17.5K', '2022'], ['4750', '$0', 'Not reported'], ['3051', 'Not reported', 'Not reported'],
    ]);
    assert.equal(rows[0].cells.status, 'Paid In Full');
    assert.equal(rows[0].cellHrefs?.matter.url, fine.source_url);
    assert.equal(rows[2].cells.title, 'Not reported');
  });

  it('does not write a description the filer did not give', () => {
    const [row] = transformLd203ConvictionRows([{ filing_uuid: 'u', first_name: 'A', last_name: 'B', description: null }]);
    assert.equal(row.cells.description, 'No description reported');
  });
});

describe('foreign entities', () => {
  it('keeps 0% ownership and $0 apart from missing values', () => {
    const rows = transformLdaForeignEntityRows([
      { name: 'ZERO SA', country_display: 'Switzerland', contribution: 0, ownership_percentage: 0 },
      { name: 'BLANK SA', country_display: null, contribution: null, ownership_percentage: null },
    ]);
    assert.deepEqual([rows[0].cells.ownership, rows[0].cells.contribution], ['0%', '$0']);
    assert.deepEqual([rows[1].cells.ownership, rows[1].cells.contribution, rows[1].cells.country], [
      'Not reported', 'Not reported', 'Not reported',
    ]);
  });

  it('does not call a registration active because no end date is recorded', () => {
    const [row] = transformFaraPrincipalExplorerRows(
      [{ registration_number: '6492', principal_name: 'China National Tourist Office', registration_date: '2018-01-01', termination_date: null }],
      []
    );
    assert.equal(row.cells.status, 'No end date reported');
  });
});

it('GAO priority recommendations are marked, searchable and filterable', () => {
  const rows = transformGaoRecommendationExplorerRows([
    { recommendation_id: 'a', publication_title: 'Open Data', agency: 'Department of State', status: 'Open--Partially Addressed', priority: true },
    { recommendation_id: 'b', publication_title: 'Fleet Costs', agency: '', status: 'Open', priority: false },
  ]);
  assert.equal(rows[0].cells.status, 'Open, partially addressed (priority)');
  for (const params of [{ query: 'priority' }, { filter: 'Priority, open or not' }]) {
    assert.deepEqual(filterSortPaginateExplorerRows(rows, params).pageRows.map((r) => r.id), ['gao-r-a']);
  }
  assert.equal(filterSortPaginateExplorerRows(rows, { filter: 'Open' }).totalRows, 1);
  assert.equal(rows[1].cellDestinations, undefined);
});

it("a bar's filter lists only that agency's open recommendations", () => {
  const rec = (id: string, agency: string, listed_open: boolean, title = 'Fleet Costs') => ({
    recommendation_id: id, publication_title: title, agency, status: listed_open ? 'Open' : 'Closed', listed_open,
  });
  const rows = transformGaoRecommendationExplorerRows([
    rec('a', 'Department of Energy', true),
    rec('b', 'Department of Energy', false),
    rec('c', 'Department of State', true, 'Department of Energy Contracts'),
  ]);
  const open = filterSortPaginateExplorerRows(rows, { filter: 'Open: Department of Energy' });
  assert.deepEqual(open.pageRows.map((r) => r.id), ['gao-r-a']);
});

describe('health spending', () => {
  it('shows withheld patient and claim counts as "Not reported" and sorts them last', () => {
    const partD = transformPartDExplorerRows([
      { brand_name: 'REVCOVI', manufacturer_name: 'Chiesi', benefit_year: 2024, total_spending_usd: 39_970_000, beneficiaries: null, spending_per_beneficiary_usd: null },
      { brand_name: 'ELIQUIS', manufacturer_name: 'BMS', benefit_year: 2024, total_spending_usd: 20_000_000, beneficiaries: 15 },
    ]);
    assert.equal(partD[0].cells.beneficiaries, 'Not reported');
    const ascending = filterSortPaginateExplorerRows(partD, { sort: 'beneficiaries', dir: 'asc' }).pageRows;
    assert.deepEqual(ascending.map((r) => r.cells.brand), ['Eliquis', 'Revcovi']);

    const [partB] = transformPartBExplorerRows([{ brand_name: 'X', total_spending_usd: 5, beneficiaries: null }]);
    assert.equal(partB.cells.beneficiaries, 'Not reported');
    const [medicaid] = transformMedicaidDrugExplorerRows([{ brand_name: 'X', manufacturer_name: null, total_spending_usd: 5, claims: null }]);
    assert.equal(medicaid.cells.claims, 'Not reported');
    assert.equal(medicaid.cells.manufacturer, 'Not reported');
  });

  it('gives hospitals a state, a cost and a readable status', () => {
    const rows = transformHospitalCostReportRows(
      [
        { report_id: '2', ccn: '010046', report_status_raw: '1' },
        { report_id: '844885', ccn: '390256', report_status_raw: '4', fiscal_begin: '2010-07-01T00:00:00.000Z', fiscal_end: '2011-06-30T00:00:00.000Z' },
      ],
      [
        { report_id: '844885', measure: 'total_costs', value: 709_408_029 },
        { report_id: '844885', measure: 'net_patient_revenue', value: 913_709_028 },
        { report_id: '2', measure: 'total_costs', value: null },
      ]
    );
    assert.deepEqual(
      [rows[0].cells.state, rows[0].cells.costs, rows[0].cells.revenue, rows[0].cells.beds, rows[0].cells.status],
      ['Pennsylvania', '$709.41M', '$913.71M', 'Not reported', 'Reopened']
    );
    assert.deepEqual([rows[1].cells.state, rows[1].cells.costs], ['Alabama', 'Not reported']);
  });
});

it('hearings can be found by committee and link to it by its code', () => {
  const names: Record<string, string> = { hsag00: 'Agriculture Committee' };
  const rows = transformHearingTranscriptRows(
    [
      { package_id: 'CHRG-103hhrg1', title: 'Crop insurance', congress: '103', chamber: 'house', held_date: '1994-02-01', committee_system_codes: ['hsag00'] },
      { package_id: 'CHRG-111shrg2', title: 'Nominations', congress: '111', chamber: 'senate', held_date: null, date_issued: '2010-01-20', committee_system_codes: ['zzzz00'] },
    ],
    (code) => names[code]
  );
  const [hit] = filterSortPaginateExplorerRows(rows, { query: 'agriculture' }).pageRows;
  assert.equal(hit.cells.congress, '103rd');
  assert.deepEqual(hit.cellDestinations?.committee, { kind: 'archetype', archetype: 'congressional-committee', key: 'hsag00' });
  assert.equal(rows[0].cells.committee, 'Not reported');
  assert.equal(rows[0].cells.date, 'Published 2010-01-20');
});

it('a hearing is listed once, from the latest saved copy of its transcript', () => {
  const hearing = { package_id: 'CHRG-117shrg56864', congress: '117', chamber: 'senate', held_date: '2022-06-15' };
  const rows = transformHearingTranscriptRows([
    { ...hearing, title: 'Gun violence', last_modified: '2026-12-09T23:54:08Z' },
    { ...hearing, title: "Protecting America's children from gun violence", last_modified: '2026-12-10T11:14:52Z' },
    { ...hearing, title: 'Gun violence', last_modified: '2026-11-20T19:18:51Z' },
  ]);
  assert.equal(rows.length, 1);
  assert.match(rows[0].cells.title, /^Protecting America/);
});

it('a hearing whose latest copy has no title takes an earlier one, or says it has no name', () => {
  const titleOf = (...copies: Record<string, unknown>[]) =>
    transformHearingTranscriptRows(copies.map((copy) => ({ package_id: 'CHRG-119hhrg64429', ...copy }))).map((r) => r.cells.title);
  const untitled = { title: '', last_modified: '2026-12-10' };
  const titled = { title: 'Crop Insurance', last_modified: '2026-12-09' };
  assert.deepEqual(titleOf(untitled, titled), ['Crop Insurance']);
  assert.deepEqual(titleOf(titled, untitled), ['Crop Insurance']);
  assert.deepEqual(titleOf(untitled), ['Unnamed hearing CHRG-119hhrg64429']);
});

describe('lifecycle changes', () => {
  const colleges = Array.from({ length: 300 }, (_, i) => ({
    event_id: `e${i}`,
    entity_id: `org:${i}`,
    entity_kind: 'organization',
    event_kind: 'deactivated',
    effective_on: `${2002 + Math.floor(i / 15)}-01-01`,
    related_entity_id: '',
    evidence: 'IPEDS HD2007 Last-Modified Mon, 22 May 2017 16:02:08 GMT hd2007.csv:line 6707 (ACT=M;HD2007)',
  }));
  const data = {
    lifecycleEvents: colleges,
    orgMetaById: new Map(colleges.map((c, i) => [c.entity_id, { orgId: c.entity_id, canonicalName: `COLLEGE ${i}`, orgKind: 'postsecondary_institution' }])),
    inactiveNames: new Map(),
    people: { byId: new Map() },
    agencyByOrg: new Map(),
  } as unknown as ExplorerMultiCatalogData;

  it('keeps every change, so that the oldest one can be found', () => {
    const dataset = buildLifecycleExplorerDataset(collectEntityChanges(data), 'entities');
    assert.equal(dataset.rows.length, 300);
    assert.equal(dataset.scannedRows, dataset.sourceTotalRows);
    const [oldest] = filterSortPaginateExplorerRows(dataset.rows, { sort: 'date', dir: 'asc' }).pageRows;
    assert.equal(oldest.cells.date, '2002-01-01');
    assert.equal(oldest.cells.evidence, 'U.S. Department of Education college directory, 2007');
  });

  it('counts agency history in the same unit as its rows', () => {
    const names = ['Commerce', 'Energy', 'Transportation'];
    const dataset = buildLifecycleExplorerDataset(
      collectAgencyChanges({
        agencies: names.map((name) => ({ resource_iri: `urn:${name}`, name })),
        agencyEvents: names.map((name) => ({ event_id: 'same-event', effective_date: '2002-04-18', date_basis: 'the one public record in hand; eCFR refused the fetch', originals: [`urn:${name}`], result: 'urn:Commerce' })),
      } as unknown as ExplorerMultiCatalogData),
      'agencies'
    );
    assert.equal(dataset.rows.length, 3);
    assert.equal(dataset.sourceTotalRows, 3);
    assert.doesNotMatch(JSON.stringify(dataset), /in hand|refused/);
  });
});

it('former officials appear in one tab, and the other tab holds only records that disagree', () => {
  assert.deepEqual(FORMER_OFFICIALS_TABS.map((t) => t.label), ['Former officials', 'Records that disagree']);
});

it('a recommendation that left GAO’s open list is not shown as open', () => {
  const rec = (id: string, listed_open: boolean) => ({ recommendation_id: id, publication_title: 'Fleet Costs', agency: 'NASA', status: 'Open', listed_open });
  const rows = transformGaoRecommendationExplorerRows([rec('a', true), rec('b', false)]);
  assert.deepEqual(rows.map((r) => r.cells.status), ['Open', 'No longer on GAO’s open list']);
  assert.equal(filterSortPaginateExplorerRows(rows, { filter: 'Open' }).totalRows, 1);
});
