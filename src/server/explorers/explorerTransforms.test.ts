import assert from 'node:assert/strict';
import test from 'node:test';
import { DASHBOARD_DIRECTORY_26 } from '../../data/dashboardDirectory.ts';
import type { DataTableRow } from '../../types/visualizations.ts';
import { formatCourtName } from '../../utils/civicLabelFormatters.ts';
import { buildCsvDocument } from '../../utils/displayNormalization.ts';
import { resolveLdaIssueTopicSlug } from '../crsTopicData.ts';
import { buildDossierAppearsIn, buildDossierPolicyTopics } from '../../utils/dossierAppearsIn.ts';
import { buildRecordNextQuestions } from '../../utils/recordNextQuestions.ts';
import { CANONICAL_EXPLORER_REGISTRY } from './canonicalExplorerRegistry.ts';
import { transformCongressBillsCatalog } from './datasets/billDiffsExplorer.ts';
import { transformBudgetHistoryRows } from './datasets/budgetExplorer.ts';
import { transformUsaspendingAwardRows } from './datasets/contractingAtlasExplorer.ts';
import { transformPartDExplorerRows } from './datasets/healthcareExplorer.ts';
import {
  transformFecOutsideSpenderExplorerRows,
  transformLobbyingIssueExplorerRows,
} from './datasets/moneyInfluenceExplorer.ts';
import { transformFccFilingExplorerRows } from './datasets/telecomIndependentExplorer.ts';
import {
  filterSortPaginateExplorerRows,
  topFilterOptions,
} from './explorerCore.ts';

type TestRow = DataTableRow & { _filterVal?: string; _searchBlob?: string };

const SAMPLE_ROWS: TestRow[] = [
  {
    id: 'r1',
    _filterVal: 'Health',
    cells: { title: 'Medicare Drug Pricing Rule', agency: 'CMS', amount: '$4.2B' },
    cellSubtext: { title: 'RIN 0938-AU01' },
    sortValues: { amount: 4_200_000_000 },
  },
  {
    id: 'r2',
    _filterVal: 'Energy',
    cells: { title: 'Clean Grid Interconnection Standard', agency: 'FERC', amount: '$1.8B' },
    cellSubtext: { title: 'Docket RM22-14' },
    sortValues: { amount: 1_800_000_000 },
  },
  {
    id: 'r3',
    _filterVal: 'Health',
    cells: { title: 'Hospital Price Transparency Update', agency: 'HHS', amount: '$950M' },
    cellSubtext: { title: 'Final Rule' },
    sortValues: { amount: 950_000_000 },
  },
  {
    id: 'r4',
    _filterVal: 'Finance',
    cells: { title: 'Treasury Auction Settlement Notice', agency: 'Treasury', amount: '$12.5B' },
    cellSubtext: { title: 'Public debt' },
    sortValues: { amount: 12_500_000_000 },
  },
  {
    id: 'r5',
    _filterVal: 'Energy',
    cells: { title: 'Offshore Wind Leasing Framework', agency: 'Interior', amount: '$620M' },
    sortValues: { amount: 620_000_000 },
  },
  {
    id: 'r6',
    _filterVal: 'Health',
    cells: { title: 'Medicaid Managed Care Access', agency: 'CMS', amount: '$3.1B' },
    sortValues: { amount: 3_100_000_000 },
  },
];

test('CANONICAL_EXPLORER_REGISTRY covers all 26 canonical dashboards 1-to-1 with loader functions', () => {
  const dirIds = DASHBOARD_DIRECTORY_26.map((d) => d.id).sort();
  assert.equal(dirIds.length, 26);
  assert.deepEqual(Object.keys(CANONICAL_EXPLORER_REGISTRY).sort(), dirIds);
  for (const id of dirIds) {
    assert.equal(typeof CANONICAL_EXPLORER_REGISTRY[id], 'function');
  }
});

test('filterSortPaginateExplorerRows filters by category and multi-term query across cells and subtext', () => {
  const byCategory = filterSortPaginateExplorerRows(SAMPLE_ROWS, { filter: 'Health' });
  assert.equal(byCategory.totalRows, 3);
  assert.deepEqual(
    byCategory.pageRows.map((r) => r.id),
    ['r1', 'r3', 'r6']
  );

  const bySubtext = filterSortPaginateExplorerRows(SAMPLE_ROWS, {
    filter: 'Health',
    query: '0938 medicare',
  });
  assert.equal(bySubtext.totalRows, 1);
  assert.equal(bySubtext.pageRows[0].id, 'r1');

  const noMatch = filterSortPaginateExplorerRows(SAMPLE_ROWS, { query: 'nonexistent-token' });
  assert.equal(noMatch.totalRows, 0);
  assert.equal(noMatch.totalPages, 1);
  assert.equal(noMatch.page, 1);
  assert.deepEqual(noMatch.pageRows, []);
});

test('filterSortPaginateExplorerRows sorts numerically via sortValues and alphabetically via cells', () => {
  const descAmount = filterSortPaginateExplorerRows(SAMPLE_ROWS, {
    sort: 'amount',
    dir: 'desc',
  });
  assert.deepEqual(
    descAmount.pageRows.map((r) => r.id),
    ['r4', 'r1', 'r6', 'r2', 'r3', 'r5']
  );

  const ascAmount = filterSortPaginateExplorerRows(SAMPLE_ROWS, {
    sort: 'amount',
    dir: 'asc',
  });
  assert.deepEqual(
    ascAmount.pageRows.map((r) => r.id),
    ['r5', 'r3', 'r2', 'r6', 'r1', 'r4']
  );

  const ascTitle = filterSortPaginateExplorerRows(SAMPLE_ROWS, {
    sort: 'title',
    dir: 'asc',
  });
  assert.equal(ascTitle.pageRows[0].id, 'r2');
  assert.equal(ascTitle.pageRows[5].id, 'r4');
});

test('filterSortPaginateExplorerRows enforces pageSize floor (5) and clamps out-of-range page numbers', () => {
  const p1 = filterSortPaginateExplorerRows(SAMPLE_ROWS, { page: 1, pageSize: 5 });
  assert.equal(p1.page, 1);
  assert.equal(p1.totalPages, 2);
  assert.equal(p1.pageRows.length, 5);

  const p2 = filterSortPaginateExplorerRows(SAMPLE_ROWS, { page: 2, pageSize: 5 });
  assert.equal(p2.page, 2);
  assert.equal(p2.pageRows.length, 1);
  assert.equal(p2.pageRows[0].id, 'r6');

  const clampedHigh = filterSortPaginateExplorerRows(SAMPLE_ROWS, { page: 99, pageSize: 5 });
  assert.equal(clampedHigh.page, 2);

  const clampedLow = filterSortPaginateExplorerRows(SAMPLE_ROWS, { page: 0, pageSize: 2 });
  assert.equal(clampedLow.page, 1);
  assert.equal(clampedLow.pageSize, 5);
});

test('buildCsvDocument properly escapes quotes, commas, and newlines', () => {
  const csv = buildCsvDocument(
    [
      { key: 'name', label: 'Entity Name' },
      { key: 'note', label: 'Details' },
    ],
    [
      { name: 'Acme, Inc.', note: 'Said "hello"\nworld' },
      { name: 'Plain Corp', note: 'Clean text' },
    ]
  );
  assert.equal(
    csv,
    'Entity Name,Details\n"Acme, Inc.","Said ""hello""\nworld"\nPlain Corp,Clean text'
  );
});

test('pure explorer transforms produce expected rows, sort order, and filter keys', () => {
  assert.deepEqual(
    topFilterOptions(['EPA', 'HHS', 'EPA', '—', ''], 2).map((o) => o.value),
    ['EPA', 'HHS']
  );

  const budgetRows = transformBudgetHistoryRows([
    { component: 'outlay', category: 'Total', subcategory: 'Total', fiscal_year: 2025, actual_value_billions: 7000, gdp_billions: 30000 },
    { component: 'revenue', category: 'Total', subcategory: 'Total', fiscal_year: 2025, actual_value_billions: 5200, gdp_billions: 30000 },
  ]);
  assert.equal(budgetRows.length, 1);
  assert.equal(budgetRows[0].cells.year, 'FY 2025');
  assert.equal(budgetRows[0].cells.deficit, '-$1,800B');

  const fecRows = transformFecOutsideSpenderExplorerRows([
    { spender_id: 'C00571703', spender_name: 'SENATE LEADERSHIP FUND', candidate_name: 'DOE, JANE', support_oppose: 'O', total: 5_000_000, source_cycle: '2026' },
    { spender_id: 'C00571703', spender_name: 'SENATE LEADERSHIP FUND', candidate_name: 'SMITH, BOB', support_oppose: 'S', total: 2_000_000, source_cycle: '2026' },
  ]);
  assert.equal(fecRows.length, 1);
  assert.equal(fecRows[0].cells.total, '$7M');
  assert.equal(fecRows[0].cells.oppose, '$5M');
  assert.equal(fecRows[0].cellDestinations?.committee?.kind, 'archetype');

  const awardRows = transformUsaspendingAwardRows([
    { award_key: 'A1', recipient_name: 'ACME LABS', awarding_agency_code: '075', federal_action_obligation: 12_000_000, action_date: '2026-04-01' },
  ]);
  assert.equal(awardRows[0].cells.agency, 'Department of Health and Human Services');
  assert.equal(awardRows[0].cells.amount, '$12M');

  const partDRows = transformPartDExplorerRows([
    { brand_name: 'ELIQUIS', generic_name: 'APIXABAN', manufacturer_name: 'BMS', benefit_year: 2024, total_spending_usd: 20_000_000_000, beneficiaries: 4_000_000, spending_per_beneficiary_usd: 5000 },
  ]);
  assert.equal(partDRows[0].cells.spending, '$20B');

  const billsCatalog = transformCongressBillsCatalog(
    [{ bill_id: '119-hr-1', subjects: ['Medicare', 'Taxation'] }],
    [{ bill_id: '119-hr-1', congress: 119, bill_type: 'hr', bill_number: 1, title: 'Medicare Act', sponsor_full_name: 'JANE DOE', latest_action_date: '2026-05-01', policy_area: 'Health' }],
    'medicare',
    '119th Congress'
  );
  assert.equal(billsCatalog.matchedTotal, 1);
  assert.equal(billsCatalog.rows[0].cells.bill, 'H.R. 1');
});

test('E2/E3 transforms: bankruptcy court labels, FCC casing, Part D scope split, LDA topic links, and Appears in', () => {
  assert.equal(formatCourtName('innb'), 'Bankr. N.D. Indiana');
  assert.equal(formatCourtName('orb'), 'Bankr. D. Or.');
  assert.equal(formatCourtName('gamb'), 'Bankr. M.D. Ga.');
  assert.equal(formatCourtName('vaed'), 'E.D. Va.');

  const fccRows = transformFccFilingExplorerRows([
    {
      id_submission: '12345',
      date_received: '2026-10-01',
      bureaus: [{ name: 'Office of Economics And Analytics' }],
      filers: [{ name: 'Coalition For The Open Internet' }],
      proceedings: [{ name: '25-100', description_display: 'Broadband test' }],
    },
  ]);
  assert.equal(fccRows[0].cells.bureau, 'Office of Economics and Analytics');
  assert.equal(fccRows[0].cells.filer, 'Coalition for the Open Internet');

  const partDSample = [
    { brand_name: 'ELIQUIS', generic_name: 'APIXABAN', manufacturer_name: 'Overall', benefit_year: 2024, total_spending_usd: 20_000_000_000, beneficiaries: 4_000_000, spending_per_beneficiary_usd: 5000 },
    { brand_name: 'ELIQUIS', generic_name: 'APIXABAN', manufacturer_name: 'BMS Primarycare', benefit_year: 2024, total_spending_usd: 20_000_000_000, beneficiaries: 4_000_000, spending_per_beneficiary_usd: 5000 },
  ];
  const byManufacturer = transformPartDExplorerRows(partDSample, { scope: 'manufacturer' });
  assert.equal(byManufacturer.length, 1);
  assert.equal(byManufacturer[0].cells.manufacturer, 'BMS Primarycare');
  assert.equal(byManufacturer[0].cellDestinations?.manufacturer, undefined);

  const totalsOnly = transformPartDExplorerRows(partDSample, { scope: 'totals' });
  assert.equal(totalsOnly.length, 1);
  assert.equal(totalsOnly[0].cells.manufacturer, 'All manufacturers combined');

  const issueRows = transformLobbyingIssueExplorerRows([
    { issue_code: 'TAX', income: 1000, expenses: 2000, period_start: '2026-01-01', period_end: '2026-03-31' },
  ]);
  assert.deepEqual(issueRows[0].cellDestinations?.issue, {
    kind: 'topic',
    topicId: 'taxation',
    label: 'Taxation and the Internal Revenue Code',
  });
  assert.equal(resolveLdaIssueTopicSlug('was'), 'environmental-protection');
  assert.equal(resolveLdaIssueTopicSlug('GOV'), 'government-operations-and-politics');
  assert.equal(resolveLdaIssueTopicSlug('ZZZ'), undefined);

  const scotusBase = {
    archetype: 'court' as const,
    archetypeLabel: 'Court',
    engineGroup: 'organizations' as const,
    key: 'org:scotus',
    title: 'Supreme Court of the United States',
    subtitle: 'Federal court',
    plainSummary: 'The Supreme Court decides federal constitutional and statutory law cases.',
    whyItMatters: '',
    catalogSources: ['spicyentities'],
    servingTable: 'projected_entities',
    rollupMode: 'parent' as const,
    supportsParentRollup: false,
    conflictCount: 0,
    identifiers: [],
    stats: [],
    ddkTables: [],
  };

  const appearsIn = buildDossierAppearsIn({
    ...scotusBase,
    relationships: [
      {
        key: 'r1',
        relationshipType: 'judge_of',
        subjectId: 'person:1',
        subjectLabel: 'Justice One',
        subjectKind: 'person',
        objectId: 'org:scotus',
        objectLabel: 'Supreme Court of the United States',
        objectKind: 'organization',
        isCurrent: true,
        conflict: false,
        sourceCatalog: 'spicyentities',
      },
    ],
    tables: [
      {
        id: 't1',
        title: 'Cases',
        subtitle: 'SCDB Supreme Court decisions',
        sourceTable: 'scdb_cases',
        totalMatches: 42,
        columns: [],
        rows: [],
      },
    ],
  });
  assert.ok(appearsIn.some((item) => item.slug === 'supreme-court-cases' && item.count === 42));
  assert.ok(!appearsIn.some((item) => item.slug === 'agency-court-challenges'));

  const topics = buildDossierPolicyTopics({
    ...scotusBase,
    relationships: [],
    tables: [],
  });
  assert.ok(topics.some((t) => t.slug === 'law' && t.href === '#/topic/law'));

  // F1: member scorecard ratings must never be labeled as disclosure rows
  const memberQs = buildRecordNextQuestions({
    ...scotusBase,
    archetype: 'member-of-congress',
    archetypeLabel: 'Member of Congress',
    title: 'David McCormick',
    relationships: [],
    tables: [
      { id: 'member-sponsored-bills', title: 'Sponsored legislation', subtitle: '', sourceTable: 'congress_bills', totalMatches: 49, columns: [], rows: [{ id: '1', cells: {} }] },
      { id: 'member-financial-disclosures', title: 'Senate stock trades', subtitle: '', sourceTable: 'senate_disclosure_transactions', totalMatches: 213, columns: [], rows: [{ id: '2', cells: {} }] },
      { id: 'member-scorecards', title: 'Advocacy scorecards', subtitle: '', sourceTable: 'scorecard_member_ratings', totalMatches: 140, columns: [], rows: [{ id: '3', cells: {} }] },
    ],
  });
  assert.ok(memberQs.some((q) => /stock trades/i.test(q.question) && /213 reported trades/i.test(q.hint ?? '')));
  assert.ok(memberQs.some((q) => /advocacy groups rate/i.test(q.question) && /140 scorecard ratings/i.test(q.hint ?? '')));
  assert.ok(!memberQs.some((q) => /disclosure row/i.test(q.hint ?? '')));

  // F2: SCOTUS next question counts distinct judges (1, not 2 when judge_of + appointed_to share subjectId)
  const scQs = buildRecordNextQuestions({
    ...scotusBase,
    relationships: [
      { key: 'a', relationshipType: 'judge_of', subjectId: 'p1', subjectLabel: 'Justice A', subjectKind: 'person', objectId: 'org:scotus', objectLabel: 'SCOTUS', objectKind: 'organization', isCurrent: true, conflict: false, sourceCatalog: 'spicyentities' },
      { key: 'b', relationshipType: 'appointed_to', subjectId: 'p1', subjectLabel: 'Justice A', subjectKind: 'person', objectId: 'org:scotus', objectLabel: 'SCOTUS', objectKind: 'organization', isCurrent: false, conflict: false, sourceCatalog: 'spicyentities' },
    ],
    tables: [],
  });
  assert.ok(scQs.some((q) => /1 federal judge/i.test(q.hint ?? '')));

  // F3 + G1: Georgetown org questions avoid templates and attribute total appearances to the university
  const guQs = buildRecordNextQuestions({
    ...scotusBase,
    archetype: 'hospital-research',
    archetypeLabel: 'College or university',
    title: 'Georgetown University',
    relationships: [
      { key: 't1', relationshipType: 'testified_representing', subjectId: 'pw1', subjectLabel: 'Jeffrey Huther', subjectKind: 'person', objectId: 'org:gu', objectLabel: 'Georgetown University', objectKind: 'organization', validFrom: '2026-03-18', isCurrent: false, conflict: false, sourceCatalog: 'spicyentities' },
      { key: 't2', relationshipType: 'testified_representing', subjectId: 'pw2', subjectLabel: 'Laura K. Cooper', subjectKind: 'person', objectId: 'org:gu', objectLabel: 'Georgetown University', objectKind: 'organization', validFrom: '2025-12-16', isCurrent: false, conflict: false, sourceCatalog: 'spicyentities' },
    ],
    tables: [
      { id: 'archetype-edges', title: 'Public-record relationships', subtitle: '', sourceTable: 'spicyentities.projected_relationships', columns: [], rows: [{ id: '1', cells: {} }] },
      { id: 'directory-names', title: 'Other names on record', subtitle: '', sourceTable: 'spicyentities.entity_labels', columns: [], rows: [{ id: '2', cells: {} }] },
    ],
  });
  assert.ok(guQs.some((q) => /who testified for georgetown university most recently/i.test(q.question)));
  assert.ok(guQs.some((q) => /2 total appearances for georgetown university/i.test(q.hint ?? '')));
  assert.ok(!guQs.some((q) => /public-record relationships|other names appear/i.test(q.question)));

  // F4 + G2: Low-link SAM.gov company still produces >= 2 real questions and spells out Oklahoma
  const tepQs = buildRecordNextQuestions({
    ...scotusBase,
    archetype: 'corporate-family',
    archetypeLabel: 'SAM.gov registrant',
    title: 'Tep Flint Bankruptcy Court LLC',
    subtitle: 'SAM.gov registrant · OK',
    identifiers: [{ label: 'State', value: 'OK', system: 'plain' }],
    relationships: [],
    tables: [],
  });
  assert.ok(tepQs.length >= 2);
  assert.ok(tepQs.some((q) => /in Oklahoma\?$/i.test(q.question) && /in Oklahoma\.$/i.test(q.hint ?? '')));
  assert.ok(!tepQs.some((q) => /in OK[?.]/.test(q.question) || /in OK[?.]/.test(q.hint ?? '')));
});

