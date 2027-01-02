import test from 'node:test';
import assert from 'node:assert/strict';
import { DASHBOARD_DIRECTORY } from '../data/dashboardDirectory.ts';
import { buildBudgetInsight } from './insights/core/budgetInsight.ts';
import { CORE_INSIGHT_IDS, type LiveBuildContext } from './insights/core/coreTypes.ts';
import { buildHealthcareInsight } from './insights/core/healthcareInsight.ts';
import { buildMoneyInsight } from './insights/core/moneyInsight.ts';
import { CORE_INSIGHT_REGISTRY } from './insights/core/registry.ts';
import { buildRevolvingDoorInsight } from './insights/core/revolvingDoorInsight.ts';
import { buildRulemakingInsight } from './insights/core/rulemakingInsight.ts';
import { buildScorecardsInsight } from './insights/core/scorecardsInsight.ts';
import { justiceAgreementTable } from './insights/extended/justiceAgreement.ts';
import { assertAllowedCatalogUrl, isValidInsightId } from './liveInsightsService.ts';

const ctx: LiveBuildContext = {
  releaseId: '8e766c67b129bbbf12e0',
  releaseShortId: '8e766c67b129',
  updatedDate: 'Dec 15, 2026',
  tableRowCounts: {
    cms_open_payments_summaries: 999723,
    sam_exclusion_observations: 169188,
    comment_periods: 642056,
  },
};

function baseOf(id: string) {
  const found = DASHBOARD_DIRECTORY.find((i) => i.id === id);
  assert.ok(found, `Missing base insight ${id}`);
  return found;
}

test('URL allowlist and insight ID validation block untrusted hosts and unknown IDs', () => {
  assert.equal(isValidInsightId('federal-budget'), true);
  assert.equal(isValidInsightId('insight-budget'), false);
  assert.equal(isValidInsightId('insight-unknown'), false);
  assert.doesNotThrow(() =>
    assertAllowedCatalogUrl('https://data.spicygov.ai/ddk-catalogs/spicy-regs/current.json')
  );
  assert.throws(() => assertAllowedCatalogUrl('http://data.spicygov.ai/test.parquet'));
  assert.throws(() => assertAllowedCatalogUrl('https://169.254.169.254/latest/meta-data/'));
  assert.throws(() => assertAllowedCatalogUrl('https://evil.example.com/file.parquet'));
});

test('buildBudgetInsight automatically selects latest fiscal year, computes debt and spending shares', () => {
  const result = buildBudgetInsight(
    baseOf('insight-budget'),
    [
      { component: 'outlay', category: 'Total', subcategory: 'Total', fiscal_year: 2024, actual_value_billions: 6750, gdp_billions: 28800 },
      { component: 'revenue', category: 'Total', subcategory: 'Total', fiscal_year: 2024, actual_value_billions: 4920, gdp_billions: 28800 },
      { component: 'outlay', category: 'Total', subcategory: 'Total', fiscal_year: 2025, actual_value_billions: 7016, gdp_billions: 30000 },
      { component: 'outlay', category: 'Mandatory', subcategory: 'Total Mandatory', fiscal_year: 2025, actual_value_billions: 4174, gdp_billions: 30000 },
      { component: 'outlay', category: 'Mandatory', subcategory: 'Social Security', fiscal_year: 2025, actual_value_billions: 1575, gdp_billions: 30000 },
      { component: 'outlay', category: 'Mandatory', subcategory: 'Medicare', fiscal_year: 2025, actual_value_billions: 988, gdp_billions: 30000 },
      { component: 'outlay', category: 'Mandatory', subcategory: 'Medicaid', fiscal_year: 2025, actual_value_billions: 668, gdp_billions: 30000 },
      { component: 'outlay', category: 'Discretionary', subcategory: 'Total Discretionary', fiscal_year: 2025, actual_value_billions: 1872, gdp_billions: 30000 },
      { component: 'outlay', category: 'Net Interest', subcategory: 'Net Interest', fiscal_year: 2025, actual_value_billions: 970, gdp_billions: 30000 },
      { component: 'revenue', category: 'Total', subcategory: 'Total', fiscal_year: 2025, actual_value_billions: 5235, gdp_billions: 30000 },
      { component: 'deficit', category: 'Total', subcategory: 'Total', fiscal_year: 2025, actual_value_billions: -1782, gdp_billions: 30000 },
    ],
    [{ record_date: '2026-10-28', total_debt_usd: 40_551_000_000_000, public_debt_usd: 32_671_000_000_000 }],
    [{ bill_id: '119-hr-8883', congress: '119', pub_date: '2026-12-14T21:29:00Z', title: 'H.R. 8883, Test Act', description: 'Ordered reported', report_citation_count: 2 }],
    ctx
  );

  assert.equal(result.dataSource, 'live');
  assert.equal(result.stats[0].value, '$7.02T');
  assert.equal(result.stats[2].value, '$970B');
  assert.equal(result.stats[3].value, '$32.67T');
  assert.equal(result.stats[3].label, 'Debt held by the public');
  assert.equal(result.comparisonChart.points.length, 2);
  assert.equal(result.tables.length, 0);
});

test('buildBudgetInsight prefers latest cbo_historical_budget vintage and preserves FY2025 actuals separately from Treasury daily debt', () => {
  const result = buildBudgetInsight(
    baseOf('insight-budget'),
    [],
    [{ record_date: '2026-10-28', total_debt_usd: 40_551_000_000_000, public_debt_usd: 32_671_000_000_000 }],
    [{ bill_id: '119-hr-8883', congress: '119', pub_date: '2026-12-14T21:29:00Z', title: 'H.R. 8883, Test Act', description: 'Ordered reported', report_citation_count: 2 }],
    ctx,
    [
      { vintage: '2025-01', variable: 'outlays', date: 'FY2025', value: 6800, unit: 'billions_of_dollars' },
      { vintage: '2026-02', variable: 'outlays', date: 'FY2025', value: 7009.986, unit: 'billions_of_dollars' },
      { vintage: '2026-02', variable: 'revenues', date: 'FY2025', value: 5234.616, unit: 'billions_of_dollars' },
      { vintage: '2026-02', variable: 'deficit_total', date: 'FY2025', value: -1775.37, unit: 'billions_of_dollars' },
      { vintage: '2026-02', variable: 'deficit_total', date: 'FY2025', value: -5.8, unit: 'percent_of_gdp' },
      { vintage: '2026-02', variable: 'mand_total', date: 'FY2025', value: 4168.0, unit: 'billions_of_dollars' },
      { vintage: '2026-02', variable: 'disc_total', date: 'FY2025', value: 1872.0, unit: 'billions_of_dollars' },
      { vintage: '2026-02', variable: 'outlays_net_interest', date: 'FY2025', value: 969.938, unit: 'billions_of_dollars' },
    ]
  );

  assert.equal(result.dataSource, 'live');
  assert.equal(result.stats[0].value, '$7.01T');
  assert.equal(result.stats[1].value, '$5.23T');
  assert.equal(result.stats[2].value, '$969.94B');
  assert.equal(result.stats[3].value, '$32.67T');
  assert.equal(result.comparisonChart.sourceTable, 'cbo_historical_budget');
  assert.ok(result.cardSummary.includes('$1.78T'));
});

test('buildBudgetInsight leads with the newest fiscal year Treasury has closed, and dates the CBO breakdown', () => {
  const cbo = (variable: string, value: number) => ({ vintage: '2026-02', variable, date: 'FY2025', value, unit: 'billions_of_dollars' });
  const treasury = (fields: Record<string, unknown>) => ({
    report_date: '2026-09-30', economic_fiscal_year: 2026, period_kind: 'fiscal_year_to_date', period_end: '2026-09-30',
    budget_receipts_usd: 5_403_000_000_000, budget_outlays_usd: 7_396_000_000_000, ...fields,
  });
  const build = (statements: ReturnType<typeof treasury>[]) =>
    buildBudgetInsight(
      baseOf('insight-budget'), [], [], [], ctx,
      [cbo('outlays', 7009.986), cbo('revenues', 5234.616), cbo('disc_total', 1872), cbo('outlays_net_interest', 969.938), cbo('rev_individual_income', 2656)],
      statements
    );

  const newer = build([
    treasury({}),
    treasury({ period_kind: 'month', budget_outlays_usd: 1 }),
    treasury({ economic_fiscal_year: 2025, period_end: '2025-09-30', budget_outlays_usd: 2 }),
  ]);
  assert.equal(newer.cardHeadline, 'The federal government spent $7.40T and collected $5.40T in fiscal year 2026, a $1.99T deficit');
  assert.deepEqual(newer.stats.map((s) => [s.label, s.value]), [
    ['FY 2026 outlays', '$7.40T'], ['FY 2026 revenue', '$5.40T'], ['FY 2025 net interest', '$969.94B'],
  ]);
  assert.deepEqual(newer.comparisonChart.points.map((p) => p.label), ['FY 2025', 'FY 2026*']);
  assert.equal(newer.comparisonChart.points[1].isAlternateSource, true);
  assert.equal(newer.moneySectionTitle, 'Where FY 2025 spending went ($7.01T)');
  assert.ok(newer.takeaways.every((line) => line.includes('fiscal year 2025')));

  // A fiscal year still under way, and one that CBO already has, change nothing.
  const running = build([treasury({ report_date: '2026-11-30', economic_fiscal_year: 2027, period_end: '2026-11-30' })]);
  assert.match(running.cardHeadline, /\$7\.01T .* fiscal year 2025/);
});

test('buildHealthcareInsight strictly uses all_manufacturers for Part D + Medicaid, preserves Humira(Cf) Pen, separates Part B, and surfaces hospital cohort_year', () => {
  const result = buildHealthcareInsight(
    baseOf('insight-healthcare'),
    [
      { benefit_year: 2024, brand_name: 'Part D only', generic_name: 'Absent', manufacturer_name: 'Overall', aggregation_level: 'all_manufacturers', total_spending_usd: 50_000_000_000 },
      { benefit_year: 2024, brand_name: 'Eliquis', generic_name: 'Apixaban', manufacturer_name: 'Overall', aggregation_level: 'all_manufacturers', total_spending_usd: 20_770_000_000, beneficiaries: 4_424_796, spending_per_beneficiary_usd: 4694 },
      { benefit_year: 2024, brand_name: 'Eliquis', generic_name: 'Apixaban', manufacturer_name: 'BMS Primarycare', aggregation_level: 'single_manufacturer', total_spending_usd: 20_770_000_000, beneficiaries: 4_424_796, spending_per_beneficiary_usd: 4694 },
      { benefit_year: 2024, brand_name: 'Humira(Cf) Pen', generic_name: 'Adalimumab', manufacturer_name: 'Overall', aggregation_level: 'all_manufacturers', total_spending_usd: 6_200_000_000, beneficiaries: 92_000, spending_per_beneficiary_usd: 67391 },
      { benefit_year: 2024, brand_name: 'Humira(Cf) Pen', generic_name: 'Adalimumab', manufacturer_name: 'Abbvie Us Llc', aggregation_level: 'single_manufacturer', total_spending_usd: 6_200_000_000, beneficiaries: 92_000, spending_per_beneficiary_usd: 67391 },
    ],
    [
      { benefit_year: 2024, brand_name: 'Keytruda', generic_name: 'Pembrolizumab', hcpcs_code: 'J9271', total_spending_usd: 5_990_000_000, beneficiaries: 75_361, spending_per_beneficiary_usd: 79484 },
    ],
    [
      { benefit_year: 2024, brand_name: 'Eliquis', generic_name: 'Apixaban', aggregation_level: 'all_manufacturers', total_spending_usd: 1_290_000_000 },
      { benefit_year: 2024, brand_name: 'Humira(Cf) Pen', generic_name: 'Adalimumab', aggregation_level: 'all_manufacturers', total_spending_usd: 2_300_000_000 },
      { benefit_year: 2024, brand_name: 'Humira(Cf) Pen', generic_name: 'Adalimumab', aggregation_level: 'single_manufacturer', total_spending_usd: 99_000_000_000 },
    ],
    [{ ccn: '100001', cohort_year: 2010 }],
    [{ ccn: '100001', measure: 'hospital_beds', value: 450 }],
    999723,
    169188,
    ctx
  );

  assert.equal(result.dataSource, 'live');
  // An unmatched drug has no combined amount and sits outside the matched ranking.
  assert.equal(result.comparisonChart.points[0].meta, 'BMS Primarycare');
  assert.match(result.cardSummary, /1 drug has only a Part D amount/);
  assert.equal(result.tables[0].rows.length, result.comparisonChart.points.length + 1);
  assert.equal(result.tables[0].rows[2].cells.medicaid, 'Unknown');
  assert.ok(result.tables[0].rows[0].cells.drug.startsWith('Eliquis'));
  assert.equal(result.tables[0].rows[0].cells.total, '$22.06B');
  assert.ok(result.tables[0].rows[1].cells.drug.startsWith('Humira(Cf) Pen'));
  assert.equal(result.tables[0].rows[1].cells.total, '$8.50B');
  // Part B must be in its own separate table, never merged into Part D + Medicaid
  assert.equal(result.tables[1].id, 'cms-part-b-biologics-live');
  assert.ok(result.tables[1].rows[0].cells.drug.startsWith('Keytruda'));
  assert.equal(result.tables[1].rows[0].cells.hcpcs, 'J9271');
  // Dataset sizes are in the coverage table. The headline figures are findings.
  assert.equal(result.stats[0].value, '$76.97B');
  assert.ok(result.tables[2].rows[2].cells.cohort.includes('2010'));
  assert.ok(result.tables[2].rows[3].cells.records.includes('999,723 summaries'));
});

test('buildMoneyInsight, buildRulemakingInsight, buildRevolvingDoorInsight, and buildScorecardsInsight compute live outputs', () => {
  const money = buildMoneyInsight(
    baseOf('insight-money-influence'),
    Array.from({ length: 55 }, (_, i) => ({
      client_name: i < 5 ? 'CHAMBER OF COMMERCE OF THE U.S.A.' : `CORP ${i}`,
      filing_year: 2025,
      income: 0,
      expenses: 1_000_000,
    })),
    [{ issue_code: 'TAX', income: 2_000_000, expenses: 5_000_000, period_start: '2025-01-01' }],
    [{ spender_name: 'SENATE LEADERSHIP FUND', candidate_name: 'BROWN, SHERROD', support_oppose: 'O', total: 100_000_000, source_cycle: 2024 }],
    18331,
    15004,
    ctx
  );
  assert.equal(money.dataSource, 'live');
  assert.equal(money.stats.find(stat => stat.label === 'Possible committee matches')?.value, '15,004');
  assert.equal(money.tables[0].rows[0].cells.org, 'Chamber of Commerce of the U.S.A.');

  const rules = buildRulemakingInsight(
    baseOf('insight-rulemaking'),
    [
      ...Array.from({ length: 30 }, (_, i) => ({
        rin: `2040-AA${i}`,
        agency_code: 'EPA',
        agency_name: 'Environmental Protection Agency',
        title: `Rule ${i}`,
        stage: 'Final Rule',
        review_status: 'Concluded',
        received_date: '2025-05-01',
        review_days: i < 15 ? 91 : 93,
        major: i === 0 ? 'Yes' : 'No',
        economically_significant: 'No',
      })),
      {
        rin: '1557-AF63',
        agency_code: 'OCC',
        agency_name: 'OCC',
        title: 'Active Bank Rule',
        stage: 'Proposed Rule',
        review_status: 'Under Review',
        received_date: '2026-12-11',
      },
    ],
    [
      { rin: '1557-AF63', meeting_date: '2024-01-01', meeting_status: 'Completed' },
      { rin: '1557-AF63', meeting_date: '2024-03-01', meeting_status: 'Cancelled' },
    ],
    [{ proposal_form: 'proposed', proposal_date: '2020-01-01', final_date: '2020-09-16', outcome: 'final' }],
    ctx,
    [{ resource_iri: 'urn:agency:145', fr_id: '145', short_name: 'EPA', parent: '',
       regulations_gov_codes: ['EPA'], name: 'Environmental Protection Agency', slug: 'environmental-protection-agency' }]
  );
  assert.deepEqual(rules.comparisonChart.points[0].destination, { kind: 'archetype', archetype: 'federal-agency', key: 'urn:agency:145' });
  assert.deepEqual(rules.tables[0].rows[0].cellDestinations?.agency, { kind: 'none' });
  assert.equal(rules.dataSource, 'live');
  assert.equal(rules.stats[0].value, '1');
  assert.equal(rules.stats[1].value, '91 days');
  assert.equal(rules.stats[3].value, '1');
  assert.ok(!('meetings' in rules.tables[0].rows[0].cells));
  assert.equal(rules.comparisonChart.points[0].primaryValue, 91);
  assert.deepEqual(rules.comparisonChart.points[0].quantiles, { median: 91, q1: 91, q3: 93, p90: 93 });

  const revolving = buildRevolvingDoorInsight(
    baseOf('insight-revolving-door'),
    [{ decision: 'accepted', stated_name: 'Mark Wagner', stated_org: 'Johnson Controls, Inc.', role: 'witness_appearance_lobbyist', decided_at: '2026-11-28' }],
    [
      { filing_year: 2025, transaction_date: '2025-10-10', owner: 'Self', ticker: 'NVDA', asset_name: 'NVIDIA Corp', transaction_type: 'Purchase', amount_raw: '$100,001 - $250,000', amount_lower_usd: 100001, amount_upper_usd: 250000 },
      { filing_year: 2025, transaction_date: '2025-10-12', owner: 'Self', ticker: '--', asset_name: 'Business Entity Company: Sweetgrass Land Co. LLC (Cheyenne, Wyoming) Description: Residential lots.', transaction_type: 'Sale', amount_raw: '$1,000,001 - $5,000,000', amount_lower_usd: 1000001, amount_upper_usd: 5000000 },
    ],
    ctx
  );
  assert.equal(revolving.dataSource, 'live');
  assert.equal(revolving.stats[0].value, '1');
  assert.equal(revolving.tables[1].rows[1].cells.asset, 'NVIDIA Corp (NVDA)');
  assert.equal(
    revolving.tables[1].visual?.kind === 'ranked-bar' ? revolving.tables[1].visual.items[0].label : '',
    'Sweetgrass Land Co. LLC (Cheyenne…'
  );

  const sc = buildScorecardsInsight(
    baseOf('insight-scorecards'),
    [{ publisher_id: 'lcv', name: 'LCV' }, { publisher_id: 'heritage_action', name: 'Heritage Action' }],
    [
      { scorecard_id: 'lcv:2025', publisher_id: 'lcv', publisher_name_text: 'LCV', year_text: '2025' },
      { scorecard_id: 'heritage_action:119', publisher_id: 'heritage_action', publisher_name_text: 'Heritage Action', congress_text: '119' },
    ],
    [
      { scorecard_id: 'lcv:2025', metric_id: 'annual', publisher_member_key: 'sen-1', value_number: 65 },
      { scorecard_id: 'heritage_action:119', metric_id: 'overall', publisher_member_key: 'M000001', value_number: 45 },
    ],
    [
      { scorecard_id: 'lcv:2025', publisher_member_key: 'sen-1', bioguide_id: 'M000001', resolution_status: 'resolved' },
      { scorecard_id: 'heritage_action:119', publisher_member_key: 'M000001', bioguide_id: 'M000001', resolution_status: 'resolved' },
    ],
    Array.from({ length: 120 }, () => ({ scorecard_id: 'lcv:2025', comparison_status: 'matched' })),
    [{ bioguide_id: 'M000001', roster: 'current', name_official_full: 'Jane Doe', current_term_type: 'sen', current_term_state: 'ME', current_term_party: 'Republican' }],
    ctx
  );
  assert.equal(sc.dataSource, 'live');
  assert.equal(sc.tables[0].rows[0].cells.lawmaker, 'Sen. Jane Doe');
  assert.equal(sc.tables[0].rows[0].cells.lcv, '65%');
  assert.equal(sc.tables[0].rows[0].cells.heritage, '45%');
});

test('buildBudgetInsight attaches exact Congress.gov bill URL on H.R. 8883 and reports no debt figure when treasury rows are missing', () => {
  const result = buildBudgetInsight(
    baseOf('insight-budget'),
    [
      { component: 'outlay', category: 'Total', subcategory: 'Total', fiscal_year: 2025, actual_value_billions: 7016, gdp_billions: 30000 },
      { component: 'revenue', category: 'Total', subcategory: 'Total', fiscal_year: 2025, actual_value_billions: 5235, gdp_billions: 30000 },
      { component: 'outlay', category: 'Net Interest', subcategory: 'Net Interest', fiscal_year: 2025, actual_value_billions: 970, gdp_billions: 30000 },
      { component: 'outlay', category: 'Discretionary', subcategory: 'Total Discretionary', fiscal_year: 2025, actual_value_billions: 1872, gdp_billions: 30000 },
    ],
    [],
    [{ bill_id: '119-hr-8883', congress: '119', pub_date: '2026-12-14T21:29:00Z', title: 'H.R. 8883, Test Act', description: 'Ordered reported', report_citation_count: 2 }],
    ctx
  );

  assert.equal(result.tables.length, 0);
  assert.ok(!result.stats.some((s) => /debt/i.test(s.label)));
  // Every amount shown must come from the CBO rows above (the deficit is outlays less revenue).
  const shown = [
    ...result.stats.map((s) => s.value),
    ...[result.cardHeadline, result.cardSummary, result.plainSummary, ...result.takeaways].flatMap(
      (text) => text.match(/\$[\d.,]+[TBMK]?/g) ?? []
    ),
  ];
  assert.deepEqual([...new Set(shown)].sort(), ['$1.78T', '$1.87T', '$5.24T', '$7.02T', '$970B']);
});

test('buildMoneyInsight keeps lobbying income and expenses strictly separate, enforces selection_status, scopes FEC profiles per cycle, and omits hardcoded fallbacks', () => {
  const money = buildMoneyInsight(
    baseOf('insight-money-influence'),
    [
      // Selected in-house expenses: $3.3B ($2.0B + $1.3B)
      {
        client_name: 'NATIONAL ASSOCIATION OF REALTORS',
        registrant_name: 'NATIONAL ASSOCIATION OF REALTORS',
        filing_year: 2025,
        selection_status: 'selected',
        income: 0,
        expenses: 2_000_000_000,
      },
      {
        client_name: 'PHRMA',
        registrant_name: 'PHRMA',
        filing_year: 2025,
        selection_status: 'selected',
        income: 0,
        expenses: 1_300_000_000,
      },
      // Selected outside firm income: $2.8B
      {
        client_name: 'ACME CORP',
        registrant_name: 'BROWNSTEIN HYATT FARBER SCHRECK',
        filing_year: 2025,
        selection_status: 'selected',
        income: 2_800_000_000,
        expenses: 0,
      },
      // Unresolved row MUST NOT be included in selected totals
      {
        client_name: 'UNRESOLVED CLIENT',
        registrant_name: 'UNRESOLVED FIRM',
        filing_year: 2025,
        selection_status: 'unresolved',
        income: 900_000_000,
        expenses: 900_000_000,
      },
    ],
    [{ issue_code: 'HCR', income: 1_000_000, expenses: 9_000_000, period_start: '2025-01-01' }],
    [
      { spender_name: 'SENATE LEADERSHIP FUND', candidate_name: 'CANDIDATE A', support_oppose: 'O', total: 40_000_000, source_cycle: 2024 },
      { spender_name: 'SENATE LEADERSHIP FUND', candidate_name: 'CANDIDATE B', support_oppose: 'S', total: 100_000_000, source_cycle: 2026 },
      { spender_name: 'CONGRESSIONAL LEADERSHIP FUND', candidate_name: 'CANDIDATE C', support_oppose: 'O', total: 80_000_000, source_cycle: 2026 },
    ],
    18331,
    15004,
    ctx,
    [
      { candidate_id: 'S001', candidate_name: 'CANDIDATE B', support_oppose: 'S', total: 100_000_000, source_cycle: '2026' },
      { candidate_id: 'S001', candidate_name: 'CANDIDATE B', support_oppose: 'O', total: 20_000_000, source_cycle: '2026' },
      { candidate_id: 'H002', candidate_name: 'CANDIDATE C', support_oppose: 'O', total: 60_000_000, source_cycle: '2026' },
      { candidate_id: 'S999', candidate_name: 'OLD CAND', support_oppose: 'O', total: 40_000_000, source_cycle: '2024' },
    ]
  );

  // NEVER sum income ($2.80B) + expenses ($3.30B) into $6.10B anywhere!
  const serialized = JSON.stringify(money);
  assert.ok(!serialized.includes('$6.10B'), 'Income and expenses must never be summed');
  assert.ok(!serialized.includes('$6.1B'), 'Income and expenses must never be summed');

  // Unresolved rows must be excluded from selected totals ($3.30B expenses, $2.80B firm income)
  assert.equal(money.stats[0].label, '2025 in-house lobbying expenses');
  assert.equal(money.stats[0].value, '$3.30B');
  assert.equal(money.stats[1].label, '2025 lobbying firm income');
  assert.equal(money.stats[1].value, '$2.80B');
  assert.ok(money.stats[0].plainNote.includes('Left out: 1 report'));
  assert.ok(money.cardHeadline.includes('$3.30B'));
  assert.ok(money.cardSummary.includes('separate'));
  assert.ok(money.cardSummary.includes('2 candidates (3 profiles)'));

  // Separate tables for in-house expenses, outside firm income, and FEC outside spenders
  assert.equal(money.tables[0].id, 'live-top-inhouse-lobbying');
  assert.equal(money.tables[1].id, 'live-top-lobbying-firms');
  const fecTable = money.tables[2];
  assert.ok(fecTable);
  assert.equal(fecTable.id, 'live-fec-outside-spenders');
  assert.equal(fecTable.rows[0].cells.cycle, '2026');
  assert.equal(fecTable.rows[0].cells.total, '$100M');
  assert.ok(!fecTable.rows.some((r) => r.cells.total === '$140M'));
  assert.ok(!fecTable.title.includes('Super PAC'));
  assert.ok(!fecTable.columns.some((c) => c.label.includes('Super PAC')));
  assert.ok(!JSON.stringify(money.stats).includes('Super PAC'));
  assert.ok(!money.cardHeadline.includes('Super PAC'));
  assert.ok(!money.cardSummary.includes('Super PAC'));

  // FEC 2026 profile stat shows exact candidate & profile scope ($180M across 2 candidates, 3 profiles)
  const fecStat = money.stats.find((s) => s.label.includes('2026 FEC'));
  assert.ok(fecStat);
  assert.equal(fecStat.value, '$180M');
  assert.ok(fecStat.scopeNote?.includes('2 candidates (3 profiles)'));

  // With no rows there is nothing to report: the result is the plain directory entry,
  // so no name or amount of any kind can appear.
  const emptyMoney = buildMoneyInsight(
    baseOf('insight-money-influence'),
    [],
    [],
    [],
    0,
    0,
    ctx,
    []
  );
  assert.deepEqual(emptyMoney, baseOf('insight-money-influence'));
});

test('buildRevolvingDoorInsight counts accepted decisions, distinct witness_key_current, and distinct lda_lobbyist_id separately', () => {
  const result = buildRevolvingDoorInsight(
    baseOf('insight-revolving-door'),
    [
      {
        decision: 'accepted',
        witness_key_current: 'w:1',
        lda_lobbyist_id: 'lda:100',
        witness_name: 'Jane Smith',
        witness_org: 'Acme Energy',
        as_of: '2026-11-22',
      },
      {
        // Same witness_key_current after redirect, same lobbyist -> 2 decisions, 1 witness, 1 lobbyist
        decision: 'accepted',
        witness_key_current: 'w:1',
        lda_lobbyist_id: 'lda:100',
        witness_name: 'Jane Smith',
        witness_org: 'Acme Energy',
        as_of: '2026-11-22',
      },
      {
        // Different witness_key_current, same lda_lobbyist_id -> 3 decisions, 2 witnesses, 1 lobbyist
        decision: 'accepted',
        witness_key_current: 'w:2',
        lda_lobbyist_id: 'lda:100',
        witness_name: 'Jane Q. Smith',
        witness_org: 'Acme Energy',
        as_of: '2026-11-20',
      },
      {
        // Rejected decision MUST be excluded
        decision: 'rejected',
        witness_key_current: 'w:99',
        lda_lobbyist_id: 'lda:999',
        witness_name: 'Excluded Person',
        witness_org: 'Excluded Org',
        as_of: '2026-11-22',
      },
    ],
    [],
    ctx
  );

  assert.equal(result.stats[0].value, '3');
  assert.ok(result.stats[0].plainNote.includes('2 witness appearances'));
  assert.ok(result.stats[0].plainNote.includes('1 distinct LDA lobbyists'));
  assert.equal(result.updatedDate, 'Nov 22, 2026');
  assert.ok(result.cardSummary.includes('3 accepted matches'));
  assert.ok(result.cardSummary.includes('2 hearing appearances'));
  assert.ok(result.cardSummary.includes('1 registered lobbyist'));
  assert.ok(result.takeaways[0].includes('Nov 22, 2026'));
  assert.ok(!JSON.stringify(result).includes('Excluded Person'));
});


test('Scorecards require a current verified pair, preserve zero and distinguish roll calls from comparisons', () => {
  const cards = [
    { scorecard_id: 'lcv:2025', publisher_id: 'lcv', year_text: '2025' },
    { scorecard_id: 'heritage_action:119', publisher_id: 'heritage_action', congress_text: '119' },
  ];
  const members = ['A', 'B', 'C', 'D', 'E'].map(letter => ({
    bioguide_id: letter + '000001', roster: letter === 'B' ? 'historical' : 'current',
    name_official_full: letter + ' Smith', current_term_type: 'rep', current_term_party: 'Independent',
  }));
  const links = members.flatMap((m, i) => cards.map(({ scorecard_id }, j) => ({
    scorecard_id, bioguide_id: m.bioguide_id,
    publisher_member_key: i === 2 && j === 1 ? 'Z000001' : m.bioguide_id,
    resolution_status: i === 3 ? 'unresolved' : 'resolved',
  })));
  const ratings = links.map(link => ({
    ...link, metric_id: link.scorecard_id === 'lcv:2025' ? 'annual' : 'overall',
    value_number: link.bioguide_id === 'E000001' ? null : 0,
  }));
  const comparisons = ['same', 'different', 'present', 'unresolved'].map((comparison_status, i) => ({
    scorecard_id: cards[0].scorecard_id, comparison_status, vote_id: i < 2 ? 'vote1' : 'vote' + i,
  }));
  const sc = buildScorecardsInsight(baseOf('insight-scorecards'), [], cards, ratings, links, comparisons, members, ctx);
  assert.equal(sc.stats[2].value, '1');
  assert.equal(sc.tables[0].rows[0].cells.lcv, '0%');
  assert.equal(sc.stats[3].value, '2');
  assert.match(sc.stats[3].plainNote, /3 matched comparisons/);
});

test('CORE_INSIGHT_REGISTRY covers every CoreInsightId with a loader function', () => {
  assert.deepEqual(Object.keys(CORE_INSIGHT_REGISTRY).sort(), [...CORE_INSIGHT_IDS].sort());
  for (const id of CORE_INSIGHT_IDS) {
    assert.equal(typeof CORE_INSIGHT_REGISTRY[id], 'function');
  }
});

test('justiceAgreementTable emits 28-middle-pairs divider and symmetric 9x9 matrix for 9 justices', () => {
  const justices = ['Alito', 'Barrett', 'Gorsuch', 'Jackson', 'Kagan', 'Kavanaugh', 'Roberts', 'Sotomayor', 'Thomas'];
  const cases = Array.from({ length: 12 }, (_, i) => ({ case_id: `2025-${i}`, term: 2025 }));
  const votes = cases.flatMap((c, caseIdx) =>
    justices.map((justice_name, jIdx) => ({
      case_id: c.case_id,
      justice_name,
      // Split votes so every pair shares 12 non-unanimous cases (above MIN_SHARED_CASES = 10)
      majority: (jIdx < 6 ? (caseIdx % 3 !== 0 ? 2 : 1) : (caseIdx % 3 === 0 ? 2 : 1)),
    }))
  );
  const [table] = justiceAgreementTable(cases, votes);
  assert.ok(table);
  assert.equal(table.totalMatches, 36);
  assert.equal(table.rows.length, 36);
  assert.equal(table.visual?.kind, 'ranked-bar');
  if (table.visual?.kind === 'ranked-bar') {
    assert.equal(table.visual.items.length, 8);
    assert.equal(table.visual.dividerAfterIndex, 3);
    assert.match(table.visual.dividerLabel ?? '', /28 middle pairs omitted/);
    assert.ok(table.visual.matrix);
    assert.equal(table.visual.matrix.labels.length, 9);
    for (let r = 0; r < 9; r++) {
      assert.equal(table.visual.matrix.cells[r][r], null);
      for (let c = 0; c < 9; c++) {
        assert.equal(table.visual.matrix.cells[r][c], table.visual.matrix.cells[c][r]);
      }
    }
  }
});
