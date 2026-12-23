import assert from 'node:assert/strict';
import test from 'node:test';
import { DASHBOARD_DIRECTORY_BY_ID } from '../../../data/dashboardDirectory.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import { pickStats } from '../insightStats.ts';
import { buildBudgetInsight } from './budgetInsight.ts';
import { candidateNameInOrder, titleCaseOrg, type LiveBuildContext } from './coreTypes.ts';
import { buildHealthcareInsight } from './healthcareInsight.ts';
import { aggregateFecOutsideSpending, aggregateLobbyingMetrics } from './moneyTransforms.ts';
import { trackedSpendersTable } from './moneyTables.ts';
import { aggregateOutsideSpending } from './outsideSpending.ts';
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

test('a costly Medicare drug that Medicaid does not list stays in the ranking', () => {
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
    [{ ...drug('Eliquis', 1_290_000_000) }],
    [],
    [],
    1,
    1,
    ctx
  );
  const [first, second] = out.tables[0].rows;
  assert.deepEqual([first.cells.drug, first.cells.medicaid], ['Medicare Only (Medicare Only generic)', 'Not matched']);
  assert.equal(second.cells.total, '$22.06B');
  assert.equal(out.stats[0].value, '$70.77B');
  assert.match(out.comparisonChart.subtitle, /Medicaid spending is not available for Medicare Only/);
});

test('the proposal-to-final time is attributed to finished rules only, and offices have names', () => {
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
    [{ agency_code: null, stratum: 'all', rules: 35515, finals: 26074, median_days: 259 }],
    1,
    ctx,
    []
  );
  const median = out.stats.find((s) => s.label === 'Proposal-to-final median');
  assert.match(median?.plainNote ?? '', /^Half of 26,074 finished rules/);
  assert.match(median?.scopeNote ?? '', /^9,441 rules without a final version are not counted/);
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
    [], [], 1, ctx,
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
  assert.deepEqual(out.comparisonChart.points.map((p) => p.label), ['Senate Democrats', 'Senate Republicans']);
  assert.match(out.comparisonChart.subtitle, /Senate Independents \(1\)/);
  const atLarge = out.tables[0].rows.find((r) => r.cells.lawmaker === 'Rep. Member A000001');
  assert.equal(atLarge?.cells.seat, 'R · AK at large (House)');
});
