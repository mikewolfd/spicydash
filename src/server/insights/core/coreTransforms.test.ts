import assert from 'node:assert/strict';
import test from 'node:test';
import { DASHBOARD_DIRECTORY_BY_ID } from '../../../data/dashboardDirectory.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import { pickStats } from '../insightStats.ts';
import { buildBudgetInsight } from './budgetInsight.ts';
import { candidateNameInOrder, titleCaseOrg, type LiveBuildContext } from './coreTypes.ts';
import { aggregateCombinedDrugs } from './drugSpending.ts';
import { buildHealthcareInsight } from './healthcareInsight.ts';
import { aggregateFecOutsideSpending, aggregateLobbyingMetrics } from './moneyTransforms.ts';
import { trackedSpendersTable } from './moneyTables.ts';
import { aggregateOutsideSpending } from './outsideSpending.ts';
import { kaplanMeier, overdueReviews, ruleCohort } from './ruleTiming.ts';
import { buildRulemakingInsight } from './rulemakingInsight.ts';
import { buildScorecardsInsight } from './scorecardsInsight.ts';

const ctx: LiveBuildContext = {
  releaseId: 'r1',
  releaseShortId: 'r1',
  updatedDate: 'Dec 22, 2026',
  tableRowCounts: {},
};

function base(id: string): InsightDashboard {
  const found = DASHBOARD_DIRECTORY_BY_ID.get(id);
  assert.ok(found, `No directory entry for ${id}`);
  return found;
}

const FINANCE_REPORTS = ['C00669259', 'C00825851'].map((committee_native_id) => ({
  summary_type: 'committee-summary-all',
  source_cycle: 2024,
  committee_native_id,
}));

const expenditure = (overrides: Record<string, unknown>) => ({
  spender_native_id: 'C00825851',
  spender_name: 'MAKE AMERICA GREAT AGAIN INC.',
  candidate_name: 'HARRIS, KAMALA',
  support_oppose_code: 'O',
  amount: 100,
  report_number: '1',
  source_cycle: 2024,
  receipt_date: '2024-10-01',
  ...overrides,
});

test('outside spending drops replaced reports, stray filings and filers with no finance report', () => {
  const summary = aggregateOutsideSpending(
    [
      expenditure({ report_number: '10', amount: 500 }),
      // The amendment restates the payment, so only this version counts.
      expenditure({ report_number: '11', previous_report_number: '10', amount: 450 }),
      expenditure({ report_number: '12', candidate_name: 'Harris, Kamala D.', amount: 50 }),
      expenditure({ report_number: '12', candidate_name: 'TRUMP, DONALD J.', support_oppose_code: 'S', amount: 200 }),
      expenditure({ spender_native_id: 'C00669259', spender_name: 'FF PAC', support_oppose_code: 'S', amount: 1000 }),
      expenditure({ spender_native_id: 'C00999999', spender_name: 'JOKE PAC', amount: 9_000_000_000 }),
      // Groups that are not committees file no finance report, and still count.
      expenditure({ spender_native_id: 'C90018730', spender_name: 'BIG SKY 55+', amount: 30 }),
      expenditure({ source_cycle: null, amount: 777 }),
    ],
    FINANCE_REPORTS
  );
  assert.ok(summary);
  assert.equal(summary.cycle, '2024');
  assert.equal(summary.totalUsd, 1730);
  assert.deepEqual([summary.supportUsd, summary.opposeUsd], [1200, 530]);
  assert.deepEqual([summary.spenderCount, summary.replacedLines, summary.unsupportedFilers], [3, 1, 1]);
  assert.deepEqual(
    summary.topSpenders.map((s) => [s.name, s.total, s.topTarget]),
    [
      ['FF PAC', 1000, 'For Kamala Harris'],
      ['Make America Great Again Inc.', 700, 'Against Kamala Harris'],
      ['Big Sky 55+', 30, 'Against Kamala Harris'],
    ]
  );
});

test('without finance reports to check filers against, no national total is shown', () => {
  assert.equal(aggregateOutsideSpending([expenditure({})], []), null);
});

test('a tracked spender with no stated position has no support or oppose share', () => {
  const fec = aggregateFecOutsideSpending(
    [{ spender_id: 'C1', spender_name: 'TEXAS PAC', candidate_name: 'PAXTON, WARREN KENNETH JR.', support_oppose: null, total: 100, source_cycle: 2026 }],
    []
  );
  const visual = trackedSpendersTable(fec, '1 candidate')?.visual;
  assert.ok(visual?.kind === 'stacked-split');
  const [item] = visual.items;
  assert.deepEqual([item.primaryPct, item.secondaryPct, item.secondaryText], [0, 0, 'Not reported']);
  assert.match(item.sublabel ?? '', /Warren Kenneth Paxton Jr\./);
});

test('a few weeks of a new year do not replace the last complete year', () => {
  const filings = (year: number, quarters: string[], expenses: number) =>
    quarters.flatMap((filing_period) =>
      Array.from({ length: 60 }, (_, i) => ({
        registrant_id: String(i),
        registrant_name: `ORG ${i}`,
        filing_year: year,
        filing_period,
        selection_status: 'selected',
        income: 0,
        expenses,
      }))
    );
  const quarters = ['first_quarter', 'second_quarter', 'third_quarter', 'fourth_quarter'];
  const lobby = aggregateLobbyingMetrics(
    [...filings(2026, quarters, 100), ...filings(2027, ['first_quarter'], 100)],
    []
  );
  assert.deepEqual([lobby.latestYear, lobby.quartersReported], [2026, 4]);
  const firstQuarterOnly = aggregateLobbyingMetrics(filings(2027, ['first_quarter'], 100), []);
  assert.deepEqual([firstQuarterOnly.latestYear, firstQuarterOnly.quartersReported], [2027, 1]);
});

test('names keep their initials and candidates read first name first', () => {
  assert.equal(titleCaseOrg('BGR GOVERNMENT AFFAIRS'), 'BGR Government Affairs');
  assert.equal(titleCaseOrg('SLF PAC'), 'SLF PAC');
  assert.equal(titleCaseOrg("UNITED DEMOCRACY PROJECT ('UDP')"), "United Democracy Project ('UDP')");
  assert.equal(titleCaseOrg('WINSENATE'), 'WINSENATE');
  assert.equal(titleCaseOrg('WinSenate'), 'WinSenate');
  assert.equal(candidateNameInOrder('EL-SAYED, ABDUL'), 'Abdul El-Sayed');
});

test('a budget with only totals says nothing about the parts, and never $0', () => {
  const out = buildBudgetInsight(
    base('insight-budget'),
    [],
    [],
    [],
    ctx,
    [
      { vintage: '2026-02', variable: 'outlays', date: 'FY2025', value: 7009.986, unit: 'billions_of_dollars' },
      { vintage: '2026-02', variable: 'revenues', date: 'FY2025', value: 5234.616, unit: 'billions_of_dollars' },
      { vintage: '2026-02', variable: 'deficit_total_gdp_share', date: 'FY2025', value: -5.847, unit: '% of GDP' },
    ]
  );
  assert.match(out.cardHeadline, /a \$1\.78T deficit \(5\.8% of GDP\)/);
  assert.deepEqual(pickStats(out, ['net-interest']), []);
  assert.deepEqual(out.moneyItems, []);
  assert.doesNotMatch(JSON.stringify(out), /\$0\b|\b0% of spending/);
});

test('a full outer join keeps unmatched drugs out of combined totals and Part D costs separate', () => {
  const drug = (brand_name: string, total_spending_usd: number) => ({
    benefit_year: 2024,
    brand_name,
    generic_name: `${brand_name} generic`,
    manufacturer_name: 'Overall',
    aggregation_level: 'all_manufacturers',
    total_spending_usd,
    beneficiaries: 1000,
  });
  const out = buildHealthcareInsight(
    base('insight-healthcare'),
    [drug('Medicare Only', 50_000_000_000), drug('Eliquis', 20_770_000_000)],
    [],
    [drug('Eliquis', 1_290_000_000), drug('Medicaid Only', 60_000_000_000)],
    [],
    [],
    1,
    1,
    ctx
  );
  const [matched, medicare, medicaid] = out.tables[0].rows;
  assert.deepEqual([medicare.cells.medicaid, medicare.cells.total], ['Unknown', 'Unknown']);
  assert.deepEqual([medicaid.cells.partD, medicaid.cells.total, medicaid.cells.perPatient],
    ['Unknown', 'Unknown', 'Not reported']);
  assert.equal(medicaid.cells.medicaid, '$60B');
  assert.equal(medicaid.sortValues?.total, undefined);
  assert.equal(matched.cells.total, '$22.06B');
  assert.equal(matched.sortValues?.perPatient, 20_770_000);
  assert.equal(out.stats[0].value, '$70.77B');
  assert.equal(pickStats(out, ['top-drugs-combined'])[0].numericValue, 22_060_000_000);
  assert.deepEqual(out.comparisonChart.points.map((point) => point.label), ['Eliquis (Eliquis generic)']);
  const visual = out.tables[0].visual;
  assert.ok(visual?.kind === 'bubble-scatter');
  assert.deepEqual(visual.points.map((point) => point.sizeValue), [50_000_000_000, 20_770_000_000]);
});

test('a Medicaid-only release can be shown without a fabricated Part D total or patient estimate', () => {
  const drug = { benefit_year: 2024, brand_name: 'A', generic_name: 'B', aggregation_level: 'all_manufacturers', total_spending_usd: 42 };
  const page = buildHealthcareInsight(base('insight-healthcare'), [], [], [drug], [], [], 0, 0, ctx);
  assert.equal(page.comparisonChart.sourceTable, 'cms_medicaid_drug_spending');
  assert.equal(page.comparisonChart.points[0].primaryValue, 42);
  assert.deepEqual(pickStats(page, ['part-d-total', 'top-drugs-combined']), []);
  assert.equal(page.tables[0].rows[0].cells.total, 'Unknown');
  assert.ok(!page.tables[0].visual);
});

test('duplicate manufacturers cannot multiply Medicaid totals and a real zero differs from unknown', () => {
  const drug = { brand_name: 'A', generic_name: 'B', benefit_year: 2024, aggregation_level: 'all_manufacturers' };
  const drugs = aggregateCombinedDrugs(
    [{ ...drug, total_spending_usd: 4 }, { ...drug, total_spending_usd: 9 },
      { ...drug, aggregation_level: 'manufacturer', total_spending_usd: 13, manufacturer_name: 'Maker' }],
    [{ ...drug, total_spending_usd: 0 }, { ...drug, generic_name: '', total_spending_usd: 50 },
      { ...drug, benefit_year: 2023, total_spending_usd: 800 }], 2024);
  assert.deepEqual(drugs.map((d) => [d.partDUsd, d.medicaidUsd, d.totalUsd]), [[13, 0, 13], [null, 50, null]]);
});

test('proposal-to-final time includes unfinished rules and offices have names', () => {
  const out = buildRulemakingInsight(
    base('insight-rulemaking'),
    [
      ...Array.from({ length: 25 }, (_, i) => ({
        rin: `2070-AA${i}`,
        agency_code: 'OCSPP',
        agency_name: 'Office of Chemical Safety and Pollution Prevention',
        title: `Rule ${i}`,
        review_status: 'Concluded',
        received_date: '2025-05-01',
        review_days: 40,
      })),
      { rin: '2070-AL33', agency_code: 'OCSPP', title: 'Sunset Dates', review_status: 'Under Review', received_date: '2025-11-24' },
    ],
    [],
    [
      { proposal_form: 'proposed', proposal_date: '2020-01-01', final_date: '2020-01-31', outcome: 'final' },
      { proposal_form: 'proposed', proposal_date: '2020-01-01', outcome: 'censored' },
    ],
    ctx,
    []
  );
  const median = out.stats.find((s) => s.label === 'Proposal-to-final median');
  assert.equal(median?.numericValue, 30);
  assert.equal(out.ruleTiming?.proposed.federal.count, 2);
  assert.equal(out.ruleTiming?.proposed.federal.p90, null);
  assert.equal(out.tables[0].rows[0].cells.agency, 'Office of Chemical Safety and Pollution Prevention');
});

test('two offices that share a code keep their own names, and an ambiguous code gets no link', () => {
  const concluded = Array.from({ length: 25 }, (_, i) => ({
    rin: `0560-AA${i}`, agency_code: 'FSA', agency_name: 'Farm Service Agency', title: `Rule ${i}`,
    review_status: 'Concluded', received_date: '2025-05-01', review_days: 40,
  }));
  const pending = (rin: string, agency_code: string, agency_name: string) => ({
    rin, agency_code, agency_name, title: 'A rule', review_status: 'Under Review', received_date: '2025-11-24',
  });
  const agency = (id: string, name: string, short_name: string) => ({
    resource_iri: id, name, short_name, slug: name.toLowerCase().replaceAll(' ', '-'), regulations_gov_codes: [short_name], current_successors: [], parent: '', fr_id: id,
  });
  const out = buildRulemakingInsight(
    base('insight-rulemaking'),
    [...concluded, pending('1845-AA01', 'FSA', 'Office of Federal Student Aid'), pending('2105-AA02', 'OST', 'Office of the Secretary')],
    [], [], ctx,
    [agency('urn:fsa', 'Farm Service Agency', 'FSA'), agency('urn:ost', 'Special Trustee for American Indians Office', 'OST')]
  );
  const rows = out.tables[0].rows;
  assert.deepEqual(rows.map((r) => r.cells.agency), ['Office of Federal Student Aid', 'Office of the Secretary']);
  assert.deepEqual(rows.map((r) => r.cellDestinations?.agency?.kind), ['none', 'none']);
  assert.deepEqual(out.comparisonChart.points.map((p) => p.label), ['Farm Service Agency']);
});

test('scorecards lead with the party gap, and one member is never a group average', () => {
  const member = (id: string, party: string, type: string, lcv: number, heritage: number) => ({ id, party, type, lcv, heritage });
  const people = [
    ...Array.from({ length: 5 }, (_, i) => member(`D00000${i}`, 'Democrat', 'sen', 95, 0)),
    ...Array.from({ length: 5 }, (_, i) => member(`R00000${i}`, 'Republican', 'sen', 3, 87)),
    member('I000001', 'Independent', 'sen', 90, 10),
    member('A000001', 'Republican', 'rep', 10, 12),
  ];
  const cards = [
    { scorecard_id: 'lcv:2025', publisher_id: 'lcv', year_text: '2025' },
    { scorecard_id: 'heritage_action:119', publisher_id: 'heritage_action', congress_text: '119' },
  ];
  const out = buildScorecardsInsight(
    base('insight-scorecards'),
    [],
    cards,
    people.flatMap((p) => [
      { scorecard_id: 'lcv:2025', metric_id: 'annual', publisher_member_key: p.id, value_number: p.lcv },
      { scorecard_id: 'heritage_action:119', metric_id: 'overall', publisher_member_key: p.id, value_number: p.heritage },
    ]),
    people.flatMap((p) =>
      cards.map(({ scorecard_id }) => ({
        scorecard_id,
        publisher_member_key: p.id,
        bioguide_id: p.id,
        resolution_status: 'resolved',
      }))
    ),
    [],
    people.map((p) => ({
      bioguide_id: p.id,
      roster: 'current',
      name_official_full: `Member ${p.id}`,
      current_term_type: p.type,
      current_term_state: 'AK',
      current_term_party: p.party,
      current_term_district: 0,
    })),
    ctx
  );
  assert.match(out.cardHeadline, /^The League of Conservation Voters gave Senate Democrats an average of 95% for 2025 and Republicans 3%/);
  assert.doesNotMatch(JSON.stringify(out), /conservative group|environmental score|conservative score/);
  for (const text of [out.plainSummary, out.comparisonChart.subtitle, out.tables[0].subtitle]) {
    assert.match(text ?? '', /LCV.*2025.*Heritage Action.*119th Congress \(2025–2026\)/);
  }
  assert.deepEqual(out.comparisonChart.points.map((p) => p.label), ['Senate Democrats', 'Senate Republicans']);
  assert.match(out.comparisonChart.subtitle, /Senate Independents \(1\)/);
  const atLarge = out.tables[0].rows.find((r) => r.cells.lawmaker === 'Rep. Member A000001');
  assert.equal(atLarge?.cells.seat, 'R · AK at large (House)');
});

test('Kaplan–Meier uses tied censors in the risk set and never invents an unreached percentile', () => {
  const curve = kaplanMeier([{ days: 2, event: true }, { days: 2, event: false },
    { days: 3, event: true }, { days: 4, event: false }]);
  assert.deepEqual(curve.steps, [[2, 0.25], [3, 0.625]]);
  assert.deepEqual([curve.q1, curve.median, curve.q3, curve.p90], [2, 3, null, null]);
  assert.equal(kaplanMeier([{ days: 50, event: false }]).median, null);
});

test('a withdrawal before a final rule keeps the three-year incidence at one in three, not one in two', () => {
  const row = { agency_code: 'DOT', proposal_form: 'proposed', proposal_date: '2021-03-01', censor_date: '2024-03-01' };
  const rows = [
    { ...row, outcome: 'final', final_date: '2021-03-11' },
    { ...row, outcome: 'censored' },
    { ...row, outcome: 'withdrawn', withdrawal_date: '2021-03-05' },
    { ...row, outcome: 'withdrawn', withdrawal_date: '2021-02-27' },
    { ...row, outcome: 'final', proposal_date: '2021-03-02', final_date: '2021-03-03' },
    { ...row, proposal_form: 'advance_proposed', outcome: 'censored' },
    { ...row, proposal_form: 'correction', outcome: 'censored' },
  ];
  const cohort = ruleCohort(rows, 'proposed', '2026-01-01', String);
  assert.equal(cohort.federal.count, 3);
  assert.equal(cohort.withdrawn, 1);
  assert.equal(cohort.excluded, 1);
  for (const curve of [cohort.federal, cohort.agencies[0]]) {
    assert.equal(curve.steps.length, 1);
    assert.equal(curve.steps[0][0], 10);
    assert.ok(Math.abs(curve.steps[0][1] - 1 / 3) < 1e-12);
    assert.equal(curve.median, null);
  }
  assert.equal(ruleCohort(rows, 'advance_proposed', '2026-01-01', String).federal.count, 1);
});

test('withdrawals survive to the cutoff and late finalizations cannot establish a three-year median', () => {
  const row = { proposal_form: 'proposed', proposal_date: '2020-01-01', censor_date: '2026-01-01' };
  const cohort = ruleCohort([
    { ...row, outcome: 'withdrawn', withdrawal_date: '2020-01-02' },
    { ...row, outcome: 'final', final_date: '2024-01-02' },
  ], 'proposed', '2025-01-01', String);
  assert.equal(cohort.federal.observedDays, 1827);
  assert.deepEqual(cohort.federal.steps, []);
  assert.equal(cohort.federal.median, null);
});

test('OIRA age counts use strict nested thresholds and only pending reviews', () => {
  const asOf = '2026-12-31';
  const rows = [90, 91, 120, 121, 365, 366].map((days) => ({
    received_date: new Date(Date.parse(asOf) - days * 86_400_000), review_status: 'Under Review',
  }));
  const strip = overdueReviews([...rows, { ...rows[5], review_status: 'Concluded', review_days: 60 }], asOf);
  assert.deepEqual([strip.over90, strip.over120, strip.overYear], [5, 3, 1]);
});

test('OIRA separates both withdrawal encodings and preserves IDs without guessing a review URL', () => {
  const review = { agency_code: 'AAA', agency_name: 'Example office', received_date: '2025-01-01',
    rin: '1234-AB01', stage: 'Proposal', title: 'Example rule', economically_significant: 'Yes' };
  const pending = { ...review, rin: 'RIN 1234-ab01', review_status: 'Under Review' };
  const closed = { ...review, review_status: 'Concluded', concluded_date: '2025-07-20', review_days: 200 };
  const out = buildRulemakingInsight(base('insight-rulemaking'), [
    pending, { ...pending, rin: '1234-AB01&x=1', economically_significant: null },
    closed, { ...closed, review_outcome: 'Withdrawn by agency' },
    { ...closed, review_status: 'Withdrawn', review_days: null },
    { ...review, review_status: 'Withdrawn' },
  ], [], [], ctx);
  const log = out.ruleTiming!.reviews;
  assert.deepEqual([log.concluded, log.withdrawn, log.pending, log.over90], [1, 3, 2, 2]);
  assert.deepEqual(log.overdue[0], {
    days: 200, title: review.title, agencyCode: 'AAA', agencyName: 'Example office', rin: '1234-AB01',
    stage: 'Proposal', receivedDate: '2025-01-01', economicallySignificant: true,
  });
  assert.equal(log.overdue[1].rin, '1234-AB01&X=1');
  assert.ok(log.overdue.every(row => !('reginfoUrl' in row)));
  assert.equal(log.overdue[1].economicallySignificant, null);
  assert.deepEqual(out.comparisonChart.points.map(p => [p.label, p.primaryValue]),
    [['Concluded', 1], ['Withdrawn', 2], ['Pending', 2]]);
  assert.match(pickStats(out, ['review-median'])[0].plainNote, /2 withdrawn/);
});

test('hospital beds use the newest report per facility before deciding which values conflict', () => {
  const drug = { benefit_year: 2024, brand_name: 'A', generic_name: 'B', aggregation_level: 'all_manufacturers', total_spending_usd: 20 };
  const report = (ccn: string, report_id: string, cohort_year: number, fiscal_end = `${cohort_year}-12-31`) =>
    ({ ccn, report_id, cohort_year, fiscal_end });
  const bed = (ccn: string, report_id: string, value: number | null) => ({ ccn, report_id, measure: 'hospital_beds', value });
  const reports = [report('A', 'new', 2024), report('A', 'prior', 2024, '2024-02-28'), report('A', 'old', 2023),
    report('B', 'only', 2022), report('C', 'conflict', 2024), report('C', 'stale', 2022),
    report('D', 'missing', 2024), report('D', 'superseded', 2023)];
  const beds = [bed('A', 'new', 50), bed('A', 'prior', 51), bed('A', 'old', 20), bed('A', 'new', 50),
    bed('B', 'only', 80), bed('C', 'conflict', 5), bed('C', 'conflict', 6), bed('C', 'stale', 20),
    bed('D', 'missing', null), bed('D', 'superseded', 35), bed('D', '', 99), bed('Z', 'new', 10_000)];
  for (const order of [beds, [...beds].reverse()]) {
    const out = buildHealthcareInsight(base('insight-healthcare'), [drug], [], [], reports, order, 0, 0, ctx);
    const cells = out.tables.at(-1)!.rows[2].cells;
    assert.equal(cells.keyFigure, '130 beds');
    assert.match(cells.context, /2 of 4 unique hospitals/);
  }
});

test('Part B reports unknown for a missing component in the latest year, and keeps real zero', () => {
  const drug = { benefit_year: 2024, brand_name: 'A', generic_name: 'B', aggregation_level: 'all_manufacturers', total_spending_usd: 20 };
  const page = (values: (number | null)[]) => buildHealthcareInsight(base('insight-healthcare'), [drug],
    [{ ...drug, benefit_year: 2023 }, ...values.map(total_spending_usd => ({ ...drug, total_spending_usd }))],
    [], [], [], 0, 0, ctx);
  for (const values of [[2, null], [null], [200, -66], [-77], [-88], [-99]]) {
    const result = page(values);
    assert.equal(result.tables.at(-1)!.rows[1].cells.keyFigure, 'Unknown');
    assert.deepEqual(pickStats(result, ['part-b-total']), []);
  }
  assert.equal(page([0]).tables.at(-1)!.rows[1].cells.keyFigure, '$0');
  assert.equal(pickStats(page([2, 3]), ['part-b-total'])[0].numericValue, 5);
});
