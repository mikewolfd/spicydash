import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ExplorerMultiCatalogData } from './explorerCore.ts';
import { filterSortPaginateExplorerRows } from './explorerCore.ts';
import { FORMER_OFFICIALS_TABS } from './canonicalExplorerRegistry.ts';
import { describeBudgetYears, transformBudgetEstimateRows, transformBudgetHistoryRows } from './datasets/budgetExplorer.ts';
import {
  describeAwardCoverage,
  linkSamExclusionRow,
  transformSamExclusionRows,
  transformSamOpportunityRows,
  transformUsaspendingAwardRows,
} from './datasets/contractingAtlasExplorer.ts';
import {
  describeSecCompanies,
  transformBankruptcyDocketRows,
  transformSecFactExplorerRows,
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
      { native_id: '1', classification_raw: 'Firm', name_raw: 'ZWOLLE MEDICAL CLINIC', uei: 'UL2GXZKZASF4', snapshot_date: '2026-11-12' },
      { native_id: '2', classification_raw: 'Individual', name_raw: '', first_name_raw: 'JANE', middle_name_raw: 'Q', last_name_raw: 'PUBLIC', uei: '', snapshot_date: '2026-11-12' },
    ]);
    assert.deepEqual(rows.map((r) => [r.cells.name, r.cells.uei]), [
      ['Jane Q Public', 'Not reported'],
      ['Zwolle Medical Clinic', 'UL2GXZKZASF4'],
    ]);
    assert.match(linkSamExclusionRow(rows[0]).cellHrefs?.name.url ?? '', /q=Jane%20Q%20Public/);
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
      'Award payments and changes from the Denali Commission in fiscal year 2025. Awards from other agencies are not included.'
    );
  });
});

describe('SEC facts and bankruptcy', () => {
  it('sorts reported figures by amount', () => {
    const fact = (value_text: string, label: string) => ({ cik: '0000320193', label, value_text, unit: 'USD', fiscal_year: 2023 });
    const rows = transformSecFactExplorerRows([fact('900000000', 'mid'), fact('1200000000', 'top'), fact('', 'none')], NO_ORGS);
    const order = filterSortPaginateExplorerRows(rows, { sort: 'value', dir: 'desc' }).pageRows;
    assert.deepEqual(order.map((r) => [r.cells.metric, r.cells.value]), [
      ['top', '$1.20B'], ['mid', '$900M'], ['none', 'Not reported'],
    ]);
    assert.equal(describeSecCompanies(rows), 'Covers only Company name not listed (CIK 0000320193).');
  });

  it('finds a case by court code and does not call a case open because the archive has no end date', () => {
    const rows = transformBankruptcyDocketRows([
      { cl_docket_id: '1', court_id: 'nysb', case_name: 'Example Debtor', date_filed: '2021-09-19' },
      { cl_docket_id: '2', court_id: 'deb', case_name: 'Other Debtor', date_filed: '2020-01-02', date_terminated: '2021-01-02' },
    ]);
    const found = filterSortPaginateExplorerRows(rows, { query: 'nysb' }).pageRows;
    assert.deepEqual(found.map((r) => r.cells.caseName), ['Example Debtor']);
    assert.equal(found[0].cells.terminated, 'No end date in archive');
  });
});

describe('executive orders and White House statements', () => {
  it('states the first date covered and how many documents have no order number', () => {
    const rows = transformExecutiveOrderExplorerRows([
      { executive_order_number: '12890', document_number: '94-1', title: 'Amendment', president_name: 'William J. Clinton', signing_date: '1993-12-30T00:00:00.000Z' },
      { executive_order_number: null, document_number: 'C1-2010-27668', title: 'Correction', president_name: 'Barack Obama', signing_date: null },
    ]);
    assert.match(describeExecutiveOrderCoverage(rows), /signed since Dec 30, 1993, plus 1 related document without an order number/);
    assert.deepEqual([rows[1].cells.eo, rows[1].cells.signed], ['Not numbered', 'Not reported']);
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
      ['4342', '$17K', '2022'], ['4750', '$0', 'Not reported'], ['3051', 'Not reported', 'Not reported'],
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
  for (const params of [{ query: 'priority' }, { filter: 'Priority recommendations' }]) {
    assert.deepEqual(filterSortPaginateExplorerRows(rows, params).pageRows.map((r) => r.id), ['gao-r-a']);
  }
  assert.equal(filterSortPaginateExplorerRows(rows, { filter: 'Open' }).totalRows, 1);
  assert.equal(rows[1].cellDestinations, undefined);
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
        agencyEvents: names.map((name) => ({ event_id: 'same-event', effective_date: '2002-04-18', date_basis: 'the order', originals: [`urn:${name}`], result: 'urn:Commerce' })),
      } as unknown as ExplorerMultiCatalogData),
      'agencies'
    );
    assert.equal(dataset.rows.length, 3);
    assert.equal(dataset.sourceTotalRows, 3);
  });
});

it('former officials appear in one tab, and the other tab holds only records that disagree', () => {
  assert.deepEqual(FORMER_OFFICIALS_TABS.map((t) => t.label), ['Former officials', 'Records that disagree']);
});
