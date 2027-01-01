import assert from 'node:assert/strict';
import test from 'node:test';
import { DASHBOARD_DIRECTORY_BY_ID } from '../../../data/dashboardDirectory.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import { pickStats } from '../insightStats.ts';
import { transformBillDiffs } from './billDiffs.ts';
import { transformExecLegFriction } from './execLegFriction.ts';
import { transformFecFaraEnforcement } from './fecFaraEnforcement.ts';
import { transformForeignFootprint } from './foreignFootprint.ts';
import { transformGaoOversight } from './gaoOversight.ts';
import { transformJudicialRecusal } from './judicialRecusal.ts';
import { transformJudiciaryPrecedent } from './judiciaryPrecedent.ts';
import { transformLoperBrightRisk } from './loperBrightRisk.ts';
import { transformOfficeSpending } from './officeSpending.ts';
import { ClinicianCohort, statePaymentRates, transformProviderIntegrity } from './providerIntegrity.ts';
import { buildExtendedLiveInsight, warnNearCeiling } from './registry.ts';
import { transformTelecomIndependent } from './telecomIndependent.ts';
import { transformThreeBranchTrading } from './threeBranchTrading.ts';

type Row = Record<string, unknown>;

const table = (rows: Row[]) => ({ rows, totalRows: rows.length, sampled: false });

function base(id: string): InsightDashboard {
  const found = DASHBOARD_DIRECTORY_BY_ID.get(id);
  assert.ok(found, `No directory entry for ${id}`);
  return found;
}

const values = (insight: InsightDashboard, keys: string[]) =>
  pickStats(insight, keys).map((stat) => stat.value);

test('House allowances use the newest report of each seat, and show the typical and largest office', () => {
  const allowance = (label: string, state: string, district: string, amount: number, period: string) => ({
    allowance_year: 2026,
    report_period_start: period,
    state_literal: state,
    district_literal: district,
    label,
    value_decimal: amount,
  });
  const out = transformOfficeSpending(
    base('insight-office-spending'),
    'r1',
    'Dec 22, 2026',
    table([]),
    [
      allowance('Nadler, Jerrold', 'NY', '12', 2_000_000, '2026-01-01'),
      // The same seat and year printed again next quarter with a corrected amount.
      allowance('Nadler, Jerrold', 'N.Y.', '12TH', 2_090_000, '2026-04-01'),
      allowance('Keating, William R.', 'MA', '9', 2_020_000, '2026-01-01'),
      allowance('Moore, Riley M.', 'WV', '2', 1_800_000, '2026-01-01'),
    ]
  );
  assert.deepEqual(values(out, ['median-allowance', 'total-allowance', 'highest-allowance']), [
    '$2.02M',
    '$5.91M',
    '$2.09M',
  ]);
  assert.equal(out.comparisonChart.unit, 'usd');
  assert.equal(out.comparisonChart.points[0].primaryValue, 2_020_000);
});

test('foreign clients are grouped by the current country name, and one organization has one row', () => {
  const out = transformForeignFootprint(
    base('insight-foreign-footprint'),
    'r1',
    'Dec 22, 2026',
    table([
      { country: 'GERMANY', registration_date: '1950-02-01', termination_date: '1960-01-01' },
      { country: 'GERMANY FEDERAL REPUBLIC OF', registration_date: '1975-02-01', termination_date: '' },
      { country: 'KOREA SOUTH', registration_date: '2020-02-01', termination_date: null },
    ]),
    7117,
    table([
      { name: 'PMI MGMT. S.A.', country_display: 'Switzerland', contribution: 2_120_000, ownership_percentage: 0 },
      { name: 'PMI MGMT. S.A.', country_display: 'Switzerland', contribution: 2_180_000, ownership_percentage: 0 },
      { name: 'LG ELECTRONICS, INC.', country_display: 'South Korea', contribution: 1_810_000, ownership_percentage: null },
    ])
  );
  assert.deepEqual(
    out.comparisonChart.points.map((p) => [p.label, p.primaryValue]),
    [['Germany', 2], ['South Korea', 1]]
  );
  assert.match(out.cardHeadline, /^Since 1950, more foreign agent registrations have named clients in Germany than in any other country: 2 of 3/);
  assert.doesNotMatch(JSON.stringify([out.cardHeadline, out.comparisonChart.title, out.stats]), /\d foreign clients|registered foreign clients/);
  // An all-capitals name keeps its initials.
  assert.equal(out.tables[0].rows[0].cells.entity, 'PMI Mgmt. S.A.');
  assert.deepEqual(values(out, ['principals', 'without-end-date']), ['3', '2']);
  const [pmi, lg] = out.tables[0].rows;
  assert.deepEqual([pmi.cells.contribution, pmi.cells.filings, pmi.cells.ownership], ['$2.18M', '2', '0%']);
  assert.equal(lg.cells.ownership, 'Not reported');
});

test('FEC fines omit a total and disclose sample scope on the stat and table', () => {
  const fine = { matter_type: 'administrative_fine', title: 'KEVIN DURAL FOR CONGRESS', report_year: 2024 };
  const out = transformFecFaraEnforcement(
    base('insight-fec-fara-enforcement'),
    'r1',
    'Dec 22, 2026',
    table([
      { ...fine, matter_id: 'a', native_matter_id: '4843', final_determination_amount: 8165 },
      { ...fine, matter_id: 'a', native_matter_id: '4843', final_determination_amount: 8165 },
      { matter_id: 'b', native_matter_id: '7000', matter_type: 'mur' },
    ]),
    table([{ filing_uuid: 'u1' }, { filing_uuid: 'u1' }])
  );
  const [matters, filings] = pickStats(out, ['fec-matters', 'conviction-filings']);
  assert.equal(matters.value, '2');
  assert.match(matters.plainNote ?? '', /small part of all FEC cases/);
  assert.match(out.tables[0].title, /in this data/);
  assert.match(out.tables[0].subtitle, /small part of all FEC cases/);
  // A few recent fines must not be added up as if they were all.
  assert.doesNotMatch(JSON.stringify([out.stats, out.cardHeadline, out.cardSummary]), /\$8,165/);
  assert.equal(filings.value, '1');
});

test('each trade names its filer, covers all three branches and drops impossible dates', () => {
  const out = transformThreeBranchTrading(
    base('insight-three-branch-trading'),
    'r1',
    'Dec 22, 2026',
    table([
      { filing_id: 'x1', description_raw: 'Vanguard fund', transaction_type_raw: 'Purchase', transaction_date: '2023-12-20', amount_raw: '$1,001 - $15,000' },
    ]),
    table([
      { report_id: 's1', transaction_date: '2025-12-17', ticker: 'BITB', asset_name: 'Bitwise Bitcoin ETF', transaction_type: 'Purchase', amount_raw: '$1,001 - $15,000', amount_upper_usd: 15_000 },
      { report_id: 's1', transaction_date: '2025-12-16', ticker: 'BITB', asset_name: 'Bitwise Bitcoin ETF', transaction_type: 'Purchase', amount_raw: '$1,001 - $15,000', amount_upper_usd: 15_000 },
      { report_id: 's1', transaction_date: '2025-12-01', ticker: '--', asset_name: 'Delaware County bonds', transaction_type: 'Purchase', amount_raw: '$250,001 - $500,000', amount_upper_usd: 500_000 },
    ]),
    42254,
    {
      senateReports: [{ report_id: 's1', first_name: 'David', last_name: 'McCormick', source_url: 'https://efdsearch.senate.gov/x' }],
      executiveFilings: [{ filing_id: 'x1', official_name: 'Jane Official', source_url: 'https://oge.example.gov/x1' }],
      houseReports: [{ report_id: 'h1', filer_name_raw: 'Hon. Kevin Hern', source_uri: 'https://disclosures-clerk.house.gov/h1' }],
      houseTrades: [
        { report_id: 'h1', asset_raw: 'Apple Inc. (AAPL)', action_raw: 'S', transaction_date: '2026-11-17', notification_date: '2026-11-20', amount_raw: '$50,001 - $100,000', amount_upper_usd: 100_000 },
        // A mistyped year puts the trade after it was reported, so it has no usable date.
        { report_id: 'h1', asset_raw: 'Typo Corp', action_raw: 'P', transaction_date: '2062-11-17', notification_date: '2026-11-20', amount_raw: '$1,001 - $15,000' },
      ],
    }
  );
  const rows = out.tables[0].rows;
  assert.deepEqual(new Set(rows.map((r) => r.cells.branch)), new Set(['House', 'Senate', 'Executive']));
  assert.deepEqual([rows[0].cells.filer, rows[0].cells.date], ['Kevin Hern', '2026-11-17']);
  assert.ok(rows.every((r) => r.cells.filer !== 'Not reported' && r.cells.asset !== 'Typo Corp'));
  assert.ok(rows[0].cellHrefs?.filer);
  assert.deepEqual(
    out.comparisonChart.points.map((p) => [p.label, p.primaryValue]),
    [['Bitwise Bitcoin ETF (BITB)', 1]]
  );
  assert.match(out.tables[0].subtitle, /House trades are dated Nov 17, 2026; executive branch trades are dated Dec 20, 2023/);
});

test('stocks are ranked by how many senators traded them, and an amended report does not count twice', () => {
  const trade = (report_id: string, ticker: string, asset_name: string, transaction_date: string) => ({
    report_id, ticker, asset_name, transaction_date, transaction_type: 'Purchase', amount_raw: '$1,001 - $15,000', owner: 'Self',
  });
  const bitcoin = ['2025-01-02', '2025-01-03', '2025-01-06'].map((day) => trade('m1', 'BITB', 'Bitwise Bitcoin ETF', day));
  const out = transformThreeBranchTrading(
    base('insight-three-branch-trading'), 'r1', 'Dec 22, 2026', table([]),
    table([
      ...bitcoin,
      // The amendment repeats the trades of the first report.
      ...bitcoin.map((t) => ({ ...t, report_id: 'm2' })),
      trade('m1', '--', 'County bonds', '2025-01-07'),
      trade('m1', 'MSFT', 'Microsoft Corporation', '2025-02-01'),
      trade('c1', 'MSFT', 'Microsoft Corporation', '2025-03-01'),
      // Two equal lines in one report are two trades.
      trade('c1', 'MSFT', 'Microsoft Corporation', '2025-03-01'),
    ]),
    0,
    {
      senateReports: [
        { report_id: 'm1', first_name: 'David', last_name: 'McCormick' },
        { report_id: 'm2', first_name: 'David', last_name: 'McCormick' },
        { report_id: 'c1', first_name: 'Susan', last_name: 'Collins' },
      ],
    }
  );
  assert.match(out.cardHeadline, /^2 senators reported trades in Microsoft Corporation \(MSFT\) in 2025, more than any other stock or fund/);
  assert.deepEqual(
    out.comparisonChart.points.map((p) => [p.label, p.primaryLabel, p.meta]),
    [['Microsoft Corporation (MSFT)', '2 senators', '3 trades'], ['Bitwise Bitcoin ETF (BITB)', '1 senator', '3 trades']]
  );
  assert.match(out.comparisonChart.subtitle, /1 of 10 Senate trades give no ticker symbol/);
});

test("judges' trips name the judge, and repeated, blank and exempt lines are not counted", () => {
  const trip = { source: 'New York University', location: 'Edinburgh, Scotland', purpose: 'Conference', date_raw: 'July 17-22, 2022' };
  const out = transformJudicialRecusal(
    base('insight-judicial-recusal'),
    'r1',
    'Dec 22, 2026',
    table([
      { financial_disclosure_id: 'd1', person_id: 'p1', year: 2022 },
      { financial_disclosure_id: 'd2', person_id: 'p2', year: 2022 },
    ]),
    table([
      { ...trip, reimbursement_id: '1', financial_disclosure_id: 'd1' },
      { ...trip, reimbursement_id: '2', financial_disclosure_id: 'd1' },
      // A second judge at the same event is a separate trip.
      { ...trip, reimbursement_id: '3', financial_disclosure_id: 'd2' },
      // A trip whose payer is hidden still counts, but nobody is ranked for it.
      { ...trip, reimbursement_id: '4', financial_disclosure_id: 'd2', source: '', redacted: true },
      { reimbursement_id: '5', financial_disclosure_id: 'd2', source: 'EXEMPT' },
    ]),
    table([
      { financial_disclosure_id: 'd1', source: 'Friend', description: 'Painting', value: '$500' },
      { financial_disclosure_id: 'd1', source: 'Friend', description: 'Painting', value: '$500' },
      { financial_disclosure_id: 'd2', source: '', description: 'EXEMPT', value: '' },
      { financial_disclosure_id: 'd2', source: '5.', description: 'None', value: 'N/A' },
    ]),
    [
      { person_id: 'p1', fjc_id: '1381281', name_first: 'Sonia', name_last: 'Sotomayor' },
      { person_id: 'p2', fjc_id: '', name_first: 'Ketanji', name_middle: 'Brown', name_last: 'Jackson' },
    ]
  );
  assert.deepEqual(values(out, ['judge-reimbursements', 'judge-gifts']), ['3', '1']);
  assert.match(out.cardHeadline, /New York University paid .*: 2 of 3 reported reimbursements/);
  const rows = out.tables[0].rows;
  const linked = rows.find((r) => r.cells.judge === 'Sonia Sotomayor');
  assert.deepEqual(linked?.cellDestinations?.judge, { kind: 'archetype', archetype: 'federal-judge', key: '1381281' });
  assert.ok(rows.some((r) => r.cells.judge === 'Ketanji Brown Jackson'));
  assert.match(out.tables[0].subtitle, /1 repeated lines and 1 blank ones\. 1 entries do not say who paid/);
});

test('court cases open their own page, and other suits are not counted as agency review', () => {
  const out = transformLoperBrightRisk(
    base('insight-loper-bright-risk'),
    'r1',
    'Dec 22, 2026',
    table([
      { title: '14', publication_date: '1994-01-03' },
      { title: '14', publication_date: '2026-12-21' },
      { title: '40', publication_date: '2026-12-21' },
    ]),
    table([
      { cl_docket_id: 71234567, case_name: 'City of Rochester v. Trump', docket_number: '6:26-cv-07359', date_filed: '2026-12-18', nature_of_suit: '899 Other Statutes: Administrative Procedures Act/Review or Appeal of Agency Decision' },
      { cl_docket_id: 71234568, case_name: 'Doe v. Roe', docket_number: '1:26-cv-1', date_filed: '2026-12-19', nature_of_suit: '442 Civil Rights: Jobs' },
    ])
  );
  assert.match(out.cardHeadline, /^GovData Atlas has 1 court case that asks a judge to review a federal agency’s decision/);
  assert.deepEqual(values(out, ['agency-review-cases']), ['1']);
  const [row] = out.tables[0].rows;
  assert.deepEqual(row.cellDestinations?.caseName, { kind: 'archetype', archetype: 'agency-lawsuit', key: '71234567', label: 'Open City of Rochester v. Trump' });
});

test('FCC filings count once for each bureau of their cases', () => {
  const filing = (id: string, bureau: string, received: string, caseBureau = bureau) => ({
    id_submission: id,
    proceedings: [{ name: '18-89', bureau_name: caseBureau }],
    filers: [{ name: 'Qwest Corporation' }],
    bureaus: [{ name: bureau }],
    date_received: received,
    submission_type: 'LETTER',
  });
  const out = transformTelecomIndependent(
    base('insight-telecom-independent'),
    'r1',
    'Dec 22, 2026',
    table([
      filing('1', 'Wireline Competition Bureau', '2026-08-24'),
      filing('2', 'Wireline Competition Bureau', '2026-12-21'),
      // Filed with the Media Bureau in a case of the Wireline Bureau.
      filing('3', 'Media Bureau', '2026-12-20', 'Wireline Competition Bureau'),
    ])
  );
  assert.deepEqual(
    out.comparisonChart.points.map((p) => [p.label, p.primaryValue]),
    [['Wireline Competition Bureau', 3], ['Media Bureau', 1]]
  );
  assert.match(out.cardHeadline, /^Cases of the Wireline Competition Bureau, which covers .*, drew the most FCC filings: 3 of 3/);
  assert.deepEqual(values(out, ['proceedings']), ['1']);
  assert.equal(out.tables[0].rows[0].cells.date, '2026-12-21');
});

test('clinician payments show state names, largest first', () => {
  const recipients = ['Covered Recipient Physician', 'Covered Recipient Non-Physician Practitioner'];
  const summary = (category: string, amount: string, state?: string) =>
    recipients.map((recipient_type) => ({
      program_year: 2024,
      payment_category: category,
      recipient_type,
      country_code: 'US',
      aggregation_level: state ? 'states' : 'national',
      state,
      category_amount_usd: amount,
      category_payment_count: 10,
    }));
  const { dashboard } = transformProviderIntegrity(base('insight-provider-integrity'), 'r1', 'Dec 22, 2026', [
    ...summary('General', '150'),
    ...summary('Research', '40'),
    ...summary('General', '50', 'PR'),
    ...summary('General', '100', 'FL'),
  ]);
  assert.deepEqual(values(dashboard, ['general-amount', 'research-amount']), ['$300', '$80']);
  assert.deepEqual(dashboard.tables[0].rows.map((r) => r.cells.state), ['Florida', 'Puerto Rico']);
});

test('a Supreme Court case without recorded votes has no split, and bars open exactly their decisions', () => {
  const out = transformJudiciaryPrecedent(
    base('insight-judiciary-precedent'),
    'r1',
    'Dec 22, 2026',
    table([
      { term: 2025, chief: 'Roberts', case_name: 'TRUMP v. SLAUGHTER', date_decision: '2026-06-29', maj_votes: 6, min_votes: 3, precedent_alteration: 1 },
      { term: 2025, chief: 'Roberts', case_name: 'A v. B', date_decision: '2026-06-28', maj_votes: null, min_votes: null, precedent_alteration: 0 },
      { term: 2025, chief: 'Roberts', case_name: 'C v. D', date_decision: '2026-06-27', maj_votes: 9, min_votes: 0, precedent_alteration: null },
    ]),
    27
  );
  assert.deepEqual(out.tables[0].rows.map((r) => r.cells.vote), ['6–3', 'Not reported', '9–0']);
  assert.deepEqual(out.tables[0].rows.map((r) => r.cells.precedent), ['Yes', 'No', 'Not reported']);
  const [bar] = out.comparisonChart.points;
  assert.equal(bar.primaryValue, 1);
  assert.deepEqual('tableFilter' in bar && bar.tableFilter, { tab: 'altered', filter: 'Roberts Court' });
  // Without decisions of earlier terms there is nothing to compare 6–3 splits with.
  assert.match(out.cardHeadline ?? '', /^The Supreme Court changed its own precedent/);
});

test('the Supreme Court page leads with how often it splits 6–3, against the same chief justice’s earlier terms', () => {
  const decided = (term: number, maj_votes: number, min_votes: number) => ({ term, chief: 'Roberts', case_name: 'A v. B', maj_votes, min_votes, precedent_alteration: 0 });
  const out = transformJudiciaryPrecedent(
    base('insight-judiciary-precedent'), 'r1', 'Dec 22, 2026',
    table([decided(2021, 6, 3), decided(2022, 9, 0), decided(2010, 6, 3), decided(2011, 9, 0), decided(2012, 9, 0), decided(2013, 5, 4)]),
    9
  );
  assert.equal(out.cardHeadline, 'Since the 2020 term, 50.0% of Supreme Court decisions split 6–3, up from 25.0% in Chief Justice Roberts’s earlier terms');
  assert.equal(out.stats[0].plainNote, 'Of 2 decisions in those terms');
  const zeroRecent = transformJudiciaryPrecedent(
    base('insight-judiciary-precedent'), 'r1', 'Dec 22, 2026',
    table([decided(2021, 9, 0), decided(2010, 6, 3), decided(2011, 9, 0)]),
    3
  );
  assert.equal(zeroRecent.cardHeadline, 'Since the 2020 term, 0.0% of Supreme Court decisions split 6–3, down from 50.0% in Chief Justice Roberts’s earlier terms');
});

test('amendment documents are ranked apart from full bill texts, and a bill has one bar', () => {
  const diff = (bill_id: string, from: string, to: string, added_count: number) => ({
    bill_id,
    from_version_code: from,
    to_version_code: to,
    from_version_date: '2020-12-01',
    to_version_date: '2020-12-21',
    added_count,
    removed_count: 0,
    modified_count: 0,
  });
  const out = transformBillDiffs(
    base('insight-bill-diffs'),
    'r1',
    'Dec 22, 2026',
    table([
      diff('116-hr-133', 'eas', 'eah', 6246),
      diff('116-hr-6395', 'rh', 'eh', 2638),
      diff('116-hr-6395', 'eh', 'enr', 2000),
      diff('117-hr-4521', 'rh', 'eh', 3684),
    ]),
    5663,
    new Map([['117-hr-4521', 'America COMPETES Act of 2022']])
  );
  assert.match(out.cardHeadline, /^H\.R\. 4521 \(117th Congress\), the America COMPETES Act of 2022, changed more than any other bill we compared/);
  assert.deepEqual(
    out.comparisonChart.points.map((p) => p.label),
    ['H.R. 4521 (117th Congress)', 'H.R. 6395 (116th Congress)']
  );
  assert.equal(out.tables[0].rows.at(-1)?.cells.compared, 'An amendment and a bill text');
  assert.match(out.comparisonChart.subtitle, /1 comparisons with an amendment document are ranked separately/);
});

test('presidents are compared by distinct order numbers, with the first date covered', () => {
  const order = (number: string, president: string, signed: string) => ({
    executive_order_number: number,
    document_number: `d-${number || signed}`,
    signing_date: signed,
    publication_date: signed,
    title: `Order ${number}`,
    president_name: president,
  });
  const out = transformExecLegFriction(
    base('insight-exec-leg-friction'),
    'r1',
    'Dec 22, 2026',
    table([
      order('12890', 'William J. Clinton', '1993-12-30'),
      order('14010', 'Joseph R. Biden Jr.', '2021-02-02'),
      order('14010', 'Joseph R. Biden Jr.', '2021-02-02'),
      order('', 'Joseph R. Biden Jr.', '2021-02-03'),
    ]),
    5663
  );
  assert.deepEqual(values(out, ['orders']), ['2']);
  assert.ok(out.comparisonChart.points.every((p) => p.primaryValue === 1));
  assert.match(out.comparisonChart.subtitle, /Records start on Dec 30, 1993, so earlier orders by William J\. Clinton are missing/);
  assert.match(out.comparisonChart.subtitle, /1 related documents without an order number are not counted/);
});

test('open recommendations are never presented as a share of all GAO advice', () => {
  const rec = { publication_number: 'GAO-26-1', agency: 'Department of Defense', status: 'Open', last_seen: '2026-12-21' };
  const out = transformGaoOversight(
    base('insight-gao-oversight'),
    'r1',
    'Dec 22, 2026',
    table([{ ...rec, listed_open: true, priority: 'Yes' }, { ...rec, listed_open: false }]),
    53773
  );
  const [open, dropped] = pickStats(out, ['open', 'dropped']);
  assert.deepEqual([open.value, dropped.value], ['1', '1']);
  assert.match(open.scopeNote ?? '', /Closed ones are not in this data/);
  assert.doesNotMatch(JSON.stringify(out), /tracked recommendations/);
});

test('a table close to its row limit is reported before it stops the page from loading', () => {
  assert.equal(warnNearCeiling('gao_recommendations', 8_100, 10_000), true);
  assert.equal(warnNearCeiling('gao_recommendations', 7_900, 10_000), false);
});

test('a table missing from the release rejects the build before any file is read', async () => {
  let reads = 0;
  const manifest = {
    releaseId: 'r1',
    updatedDate: 'Dec 22, 2026',
    tableRowCounts: { gao_recommendations: 10 },
    get byTableName(): Record<string, never> {
      reads += 1;
      return {};
    },
  } as unknown as Parameters<typeof buildExtendedLiveInsight>[1];
  await assert.rejects(
    buildExtendedLiveInsight(base('insight-gao-oversight'), manifest),
    /Missing catalog count for gao_reports/
  );
  assert.equal(reads, 0);
});

test('payment rates use distinct active individuals in the same year and intersect paid NPIs', () => {
  const cohort = new ClinicianCohort(2024);
  const provider = { benefit_year: 2024, state: 'OH', entity_type: 'I', services: 2, npi: '1234567890' };
  cohort.providers([provider, provider, { ...provider, npi: '1234567891' },
    { ...provider, npi: '1234567892', entity_type: 'O' }, { ...provider, npi: '1234567893', services: 0 },
    { ...provider, npi: '1234567894', benefit_year: 2023 }]);
  const paid = { aggregation_level: 'recipients', program_year: 2024, npi: provider.npi, general_amount_usd: 4 };
  cohort.recipients([paid, paid, { ...paid, npi: '9876543210' }, { ...paid, npi: '1234567891', program_year: 2023 }]);
  assert.deepEqual(statePaymentRates(cohort.counts().get('OH')), { active: 2, perClinician: 2, paidShare: 50, medianPaid: 4 });
  assert.deepEqual(statePaymentRates(cohort.counts().get('NY')), { active: null, perClinician: null, paidShare: null, medianPaid: null });
});

test('a reported zero is distinct from missing, suppressed or conflicting annual payments', () => {
  const npi = '0000000001';
  const rates = (values: (number | null)[]) => {
    const cohort = new ClinicianCohort(2024);
    cohort.providers([{ npi, benefit_year: 2024, state: 'OH', entity_type: 'I', services: 1 }]);
    for (const general_amount_usd of values) {
      cohort.recipients([{ npi, program_year: 2024, aggregation_level: 'recipients', general_amount_usd }]);
    }
    return statePaymentRates(cohort.counts().get('OH'));
  };
  assert.deepEqual(rates([0]), { active: 1, paidShare: 0, perClinician: 0, medianPaid: null });
  for (const values of [[null], [10, -77], [10, 12], [12, 10]]) {
    assert.deepEqual(rates(values), { active: 1, paidShare: null, perClinician: null, medianPaid: null });
  }
});

test('state rates pair only same-year Medicare clinicians, exclude ambiguous states and keep small areas out of rankings', () => {
  const cohort = new ClinicianCohort(2024);
  const provider = (n: number, state: string) => ({ benefit_year: 2024, entity_type: 'I', services: 1,
    state, npi: String(n).padStart(10, '0') });
  const people = (n: number, offset: number, state: string) => Array.from({ length: n }, (_, i) => provider(i + offset, state));
  const payment = ({ npi }: { npi: string }, general_amount_usd: number) =>
    ({ npi, program_year: 2024, aggregation_level: 'recipients', general_amount_usd });
  const eligible = people(100, 1, 'OH');
  const small = people(99, 101, 'GU');
  const ambiguous = people(11, 200, 'OH');
  const tiny = people(5, 300, 'AA');
  const fewPaid = people(100, 400, 'KY');
  cohort.providers([...eligible, ...small, ...tiny, ...ambiguous, ...fewPaid]);
  cohort.providers([...people(11, 200, 'NY'), ...ambiguous]);
  assert.equal(statePaymentRates(cohort.counts().get('OH')).perClinician, null);
  // One huge payment lifts the average for the state and leaves the typical total where it was
  cohort.recipients(eligible.slice(0, 50).map((p, i) => payment(p, i === 49 ? 100_020 : 20)));
  cohort.recipients(fewPaid.slice(0, 10).map(p => payment(p, 50_000)));
  cohort.recipients([payment(eligible[0], 20), ...[...small, ...tiny, ...ambiguous, provider(999, 'OH')].map(p => payment(p, 5000))]);
  const summary = (payment_category: string, state?: string) =>
    ['Covered Recipient Physician', 'Covered Recipient Non-Physician Practitioner'].map(recipient_type => ({
      program_year: 2024, payment_category, state, country_code: 'US', recipient_type,
      aggregation_level: state ? 'states' : 'national', category_amount_usd: 800_000, category_payment_count: 1000,
    }));
  const dashboard = (states: string[]) => transformProviderIntegrity(base('insight-provider-integrity'), 'r', '2026-12-28',
    [...summary('General'), ...summary('Research'), ...states.flatMap(s => summary('General', s))], cohort).dashboard;
  const { comparisonChart, tables } = dashboard(['OH', 'GU', 'AA', 'KY']);
  assert.deepEqual(comparisonChart.points.map(p => [p.label, p.primaryValue]), [['Ohio', 1010]]);
  assert.match(comparisonChart.points[0].meta ?? '', /50\.0% paid · typical total for those paid: \$20$/);
  assert.match(comparisonChart.subtitle, /at least 100/);
  assert.match(comparisonChart.subtitle, /11 .*more than one state/);
  assert.deepEqual(tables[0].rows.find(r => r.id === 'OH')?.sortValues, {
    payments: 2000, amount: 1_600_000, active: 100, perClinician: 1010, paidShare: 50, medianPaid: 20,
  });
  assert.equal(tables[0].rows.find(r => r.id === 'GU')?.sortValues?.perClinician, 5000);
  assert.equal(tables[0].rows.find(r => r.id === 'AA')?.sortValues?.perClinician, undefined);
  const withheld = tables[0].rows.find(r => r.id === 'KY')!;
  assert.equal(withheld.cells.active, '100');
  assert.equal(withheld.sortValues?.perClinician, undefined);
  assert.equal(withheld.sortValues?.paidShare, undefined);
  assert.equal(withheld.sortValues?.medianPaid, undefined);
  assert.equal(dashboard(['GU', 'AA']).comparisonChart.points.length, 0);
});

test('Congress stays separate even when the matter flag is blank, with exact five-year and missing-date handling', () => {
  const rec = { listed_open: true, last_seen: '2026-12-27', agency: 'Congress' };
  const out = transformGaoOversight(base('insight-gao-oversight'), 'r', '2026-12-28', table([
    { ...rec, publication_date: '2021-12-26', recommendation_kind: 'matter' },
    { ...rec, publication_date: '2021-12-27' }, rec,
    { ...rec, agency: 'Younger', publication_date: '2025-01-01' },
    { ...rec, agency: 'Older', publication_date: '2010-01-01' },
    { ...rec, listed_open: false, publication_date: '2000-01-01' },
  ]), 5);
  const [congress, older, younger] = out.comparisonChart.points;
  assert.deepEqual(congress.backlog, { congress: true, open: 3, dated: 2, olderShare: 50 });
  assert.equal(congress.primaryValue, 1826.5);
  assert.deepEqual([older.label, younger.label, younger.backlog?.olderShare], ['Older', 'Younger', 0]);
});
