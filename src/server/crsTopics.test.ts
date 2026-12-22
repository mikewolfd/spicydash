import assert from 'node:assert/strict';
import test from 'node:test';
import type { DashboardExploreResponse } from '../types/entities.ts';
import type { DataTableRow } from '../types/visualizations.ts';
import { CRS_POLICY_CROSSWALK, type PolicyCrosswalk } from './crsTopicCrosswalk.ts';
import {
  addCommitteeReferrals,
  aggregateBills,
  aggregateLobbyingFilings,
  buildConceptSnapshot,
  type OiraReviewRow,
} from './crsTopicData.ts';
import {
  matchTopicReviews,
  summarizeTopicLobbying,
  type CrosswalkEvidence,
} from './crsTopicEvidence.ts';
import {
  buildTopicQuestions,
  formatSponsorInSentence,
  type QuestionTarget,
} from './crsTopicQuestions.ts';
import {
  buildTopicNotes,
  buildTopicStats,
  buildTopicSummary,
  describeBillCoverage,
  type TopicBillFacts,
} from './crsTopicSummary.ts';
import { buildRulesTable } from './crsTopicTables.ts';

type AgencyRecord = Parameters<typeof matchTopicReviews>[1][number];

function agency(id: string, name: string, code: string, parent = ''): AgencyRecord {
  return {
    resource_iri: id,
    fr_id: id,
    slug: id,
    name,
    short_name: code,
    parent,
    regulations_gov_codes: code ? [code] : [],
    current_successors: [],
  };
}

function review(agencyCode: string, agencyName: string, rin: string, title: string): OiraReviewRow {
  return {
    agency_code: agencyCode,
    agency_name: agencyName,
    rin,
    title,
    stage: 'Final Rule',
    review_status: 'Concluded',
    received_date: '2026-11-02',
  };
}

const AGENCIES = [
  agency('epa', 'Environmental Protection Agency', 'EPA'),
  agency('dhs', 'Homeland Security Department', 'DHS'),
  agency('dos', 'State Department', 'DOS'),
];

test('reviews filed under a sub-office code count for the parent agency', () => {
  const evidence = matchTopicReviews(
    [
      review('OAR', 'Office of Air and Radiation', '2060-AV09', 'Power plant emissions'),
      review('OW', 'Office of Water', '2040-AG12', 'Lead and copper'),
    ],
    AGENCIES,
    { agencyCodes: ['EPA'], ldaCodes: [], dashboardSlugs: [] }
  );
  assert.deepEqual(evidence.agencies.map((a) => [a.shortName, a.ruleCount]), [['EPA', 2]]);
});

test('immigration lists immigration rules, not every rule from the State Department', () => {
  const evidence = matchTopicReviews(
    [
      review('STATE', 'Department of State', '1400-AF10', 'International Traffic in Arms: munitions list'),
      review('STATE', 'Department of State', '1400-AF11', 'Visas: diversity visa fee'),
      review('USCIS', 'U.S. Citizenship and Immigration Services', '1615-AC99', 'Fee schedule'),
    ],
    AGENCIES,
    CRS_POLICY_CROSSWALK.immigration
  );
  assert.deepEqual(evidence.rules.map((r) => r.rin), ['1400-AF11', '1615-AC99']);
  assert.equal(evidence.bySubject, true);
});

test('a topic matched by agency alone says its rules are not picked by subject', () => {
  const crosswalk: PolicyCrosswalk = { agencyCodes: ['EPA'], ldaCodes: [], dashboardSlugs: [] };
  const evidence = matchTopicReviews(
    [review('OAR', 'Office of Air and Radiation', '2060-AV09', 'Power plant emissions')],
    AGENCIES,
    crosswalk
  );
  const table = buildRulesTable('Water Resources Development', evidence);
  assert.equal(table.title, 'Recent rule reviews: Environmental Protection Agency');
  assert.match(table.subtitle, /listed by agency, not by subject/);
});

const FILINGS = [
  // One in-house report listing two health issues: its $100,000 is the whole report's total.
  { filing_uuid: 'f1', issue_code: 'HCR', income: null, expenses: 100_000, period_start: '2025-01-01', period_end: '2025-03-31' },
  { filing_uuid: 'f1', issue_code: 'MMM', income: null, expenses: 100_000, period_start: '2025-01-01', period_end: '2025-03-31' },
  // A firm's report of income from one client.
  { filing_uuid: 'f2', issue_code: 'HCR', income: 40_000, expenses: null, period_start: '2025-10-01', period_end: '2025-12-31' },
];

test('a lobbying report that lists two issues counts once, and the two measures stay apart', () => {
  const crosswalk: PolicyCrosswalk = { agencyCodes: [], ldaCodes: ['HCR', 'MMM'], dashboardSlugs: [] };
  const totals = aggregateLobbyingFilings(FILINGS, { health: crosswalk.ldaCodes });
  const evidence = summarizeTopicLobbying('health', crosswalk, totals, new Map([['HCR', 'Health Issues']]));
  assert.deepEqual(evidence.total, {
    inHouseExpensesUsd: 100_000,
    firmIncomeUsd: 40_000,
    filings: 2,
  });
  assert.deepEqual(evidence.issues.map((i) => [i.code, i.title, i.filings]), [
    ['HCR', 'Health Issues', 2],
    ['MMM', 'MMM', 1],
  ]);
  assert.equal(evidence.periodEnd, '2025-12-31');
});

test('Animals, Arts and Sports use their own official lobbying issues', () => {
  assert.deepEqual(CRS_POLICY_CROSSWALK.animals.ldaCodes, ['ANI']);
  assert.deepEqual(CRS_POLICY_CROSSWALK['arts-culture-religion'].ldaCodes, ['ART', 'REL']);
  assert.deepEqual(CRS_POLICY_CROSSWALK['sports-and-recreation'].ldaCodes, ['SPO']);
});

test('lobbying issue names come from the published list', () => {
  const { ldaIssueTitles, conceptsBySlug } = buildConceptSnapshot([
    {
      resource: 'urn:x:ani',
      pref_label: 'Animals',
      scheme: 'urn:ref:atlas-resource-scheme:lda-general-issue-codes',
      notations_json: '["ANI"]',
    },
    {
      resource: 'urn:x:animals',
      pref_label: 'Animals',
      scheme: 'urn:ref:atlas-resource-scheme:crs-policy-areas',
      notations_json: null,
    },
  ]);
  assert.equal(ldaIssueTitles.get('ANI'), 'Animals');
  assert.equal(conceptsBySlug.get('animals')?.resourceIri, 'urn:x:animals');
});

function bill(congress: number, number: number, policyArea: string | null, action: string) {
  return {
    bill_id: `${congress}-hr-${number}`,
    congress,
    bill_type: 'hr',
    bill_number: String(number),
    title: `Bill ${number}`,
    policy_area: policyArea,
    latest_action_date: action,
    latest_action_text: 'Referred',
    stage: 'introduced',
    sponsor_bioguide_id: 'M001153',
    sponsor_full_name: 'Sen. Murkowski, Lisa [R-AK]',
    subjects: ['Fuel'],
  };
}

const AREAS = new Map([['energy', true]]);

test('the newest bills are listed whatever order the file is in', () => {
  const rows = Array.from({ length: 900 }, (_, i) => bill(118, i + 1, 'Energy', '2023-02-01'));
  rows.push(bill(119, 7, 'Energy', '2026-12-18'));
  const recent = aggregateBills(rows, AREAS).byPolicyArea.get('energy')!.recentBills;
  assert.equal(recent.length, 30);
  assert.equal(recent[0].billId, '119-hr-7');
});

test('the chart, its span and the total agree, and stray early bills are named', () => {
  const bills = aggregateBills(
    [
      bill(101, 1, 'Energy', '1990-01-01'),
      ...Array.from({ length: 5 }, (_, i) => bill(101, i + 2, null, '1990-01-01')),
      bill(118, 1, 'Energy', '2023-02-01'),
      bill(119, 1, 'Energy', '2026-02-01'),
      bill(119, 2, 'Energy', '2026-02-02'),
    ],
    AREAS
  );
  assert.equal(bills.firstLabeledCongress, 118);
  const agg = bills.byPolicyArea.get('energy')!;
  const coverage = describeBillCoverage(agg.byCongress, bills.firstLabeledCongress, bills.currentCongress);
  assert.equal(coverage.span, '118th–119th Congress');
  assert.equal(coverage.fullSpan, '118th–119th Congress, plus 1 earlier bill');
  const charted = coverage.trend.reduce((sum, p) => sum + p.billCount, 0);
  assert.equal(charted + coverage.earlierBills, agg.totalBills);
});

test('Congress numbers read 101st, 102nd and 103rd', () => {
  const { trend } = describeBillCoverage(new Map([[101, 1]]), 101, 103);
  assert.deepEqual(trend.map((p) => p.label), ['101st', '102nd', '103rd']);
});

test('a bill sent twice to one committee counts once', () => {
  const bills = aggregateBills([bill(119, 1, 'Energy', '2026-02-01')], AREAS);
  const referral = { bill_id: '119-hr-1', system_code: 'hsif00', name: 'Energy and Commerce Committee', chamber: 'House', is_subcommittee: false };
  addCommitteeReferrals(bills, [referral, referral, { ...referral, system_code: 'hsif03', is_subcommittee: true }]);
  const counts = bills.byPolicyArea.get('energy')!.committeeCounts;
  assert.deepEqual([...counts].map(([code, c]) => [code, c.name, c.count]), [
    ['hsif00', 'House Energy and Commerce Committee', 1],
  ]);
});

const FACTS: TopicBillFacts = {
  topicName: 'Health',
  totalBills: 200,
  currentCongress: 119,
  currentCongressBills: 40,
  priorCongress: 118,
  priorCongressBills: 50,
  coverage: describeBillCoverage(new Map([[118, 50], [119, 40], [105, 1]]), 118, 119),
  committees: [{ key: 'hsif00', name: 'House Energy and Commerce Committee', count: 118, archetype: 'congressional-committee' }],
  sponsors: [{ key: 'X000001', name: 'Rep. Doe, Pat [D-CA-1]', count: 9, archetype: 'member-of-congress' }],
  subjectTermCount: 12,
};
const NOTHING_MAPPED: CrosswalkEvidence = {
  reviews: { state: 'not_mapped' },
  lobbying: { state: 'not_mapped' },
};

test('the committee tile names the leading committee and its share, not the length of the list', () => {
  const tile = buildTopicStats(FACTS, NOTHING_MAPPED)[2];
  assert.equal(tile.value, 'House Energy and Commerce Committee');
  assert.equal(tile.unit, 'received 118 of 200 bills (59%)');
});

test('one matched lobbying issue is written in the singular', () => {
  const total = { firmIncomeUsd: 1, inHouseExpensesUsd: 2, filings: 1 };
  const stats = buildTopicStats(FACTS, {
    ...NOTHING_MAPPED,
    lobbying: { state: 'loaded', total, issues: [{ code: 'HCR', title: 'Health Issues', ...total }], periodStart: '2025-01-01', periodEnd: '2025-12-31' },
  });
  assert.equal(stats[3].unit, '1 lobbying issue matched');
});

test('an unfinished Congress is not called a drop', () => {
  assert.equal(
    buildTopicSummary(FACTS),
    '200 bills carry the official policy area “Health”, including 1 from before the 118th Congress. 40 are from the 119th Congress so far, compared with 50 in all of the 118th.'
  );
});

test('a failed read, a missing mapping and an empty result are three different statements', () => {
  const failed = buildTopicNotes(FACTS, { reviews: { state: 'failed' }, lobbying: { state: 'failed' } }, 1);
  assert.match(failed.rules!, /could not be loaded/);
  assert.match(failed.lobbying!, /could not be loaded/);

  const notMapped = buildTopicNotes(FACTS, NOTHING_MAPPED, 1);
  assert.match(notMapped.lobbying!, /not linked .* so no lobbying reports were looked up/);

  const empty = buildTopicNotes(
    FACTS,
    {
      reviews: { state: 'loaded', agencies: [], sourceNames: [], bySubject: false, rules: [] },
      lobbying: { state: 'loaded', total: { firmIncomeUsd: 0, inHouseExpensesUsd: 0, filings: 0 }, issues: [], periodStart: '', periodEnd: '' },
    },
    1
  );
  assert.match(empty.rules!, /No White House rule reviews were found/);
  assert.match(empty.lobbying!, /No lobbying reports in our data/);
  assert.equal(buildRulesTable('Health', { state: 'failed' }).fetchFailed, true);
});

function page(rows: DataTableRow[]): DashboardExploreResponse {
  return {
    insightId: 'x', title: '', subtitle: '', searchPlaceholder: '', sourceTable: '', activeTab: '',
    activeFilter: 'all', query: '', dir: 'desc', page: 1, pageSize: 25, totalRows: rows.length,
    totalPages: 1, columns: [], rows,
  };
}

const QUESTION_FACTS = {
  topicName: 'International Affairs',
  issues: [{ code: 'FOR', title: 'Foreign Relations' }],
  leadOffice: { name: 'Department of State', label: 'the Department of State' },
  topSponsor: { key: 'M001153', name: 'Sen. Murkowski, Lisa [R-AK]' },
  topCommittee: { key: 'hsfa00', name: 'House Foreign Affairs Committee' },
};

test('the lobbying question links by issue code, and questions with no answering rows are dropped', async () => {
  const opened: QuestionTarget[] = [];
  const { questions } = await buildTopicQuestions(QUESTION_FACTS, async (target) => {
    opened.push(target);
    if (target.tab === 'issues') return page([{ id: '1', cells: { code: 'FOR' } }]);
    if (target.tab === 'reviews') return page([]);
    return page([{ id: '2', cells: {}, cellDestinations: { bill: { kind: 'archetype', archetype: 'bill-diff', key: '119-hr-1' } } }]);
  });
  assert.equal(opened[0].query, 'FOR');
  assert.deepEqual(questions.map((q) => q.href.split('?')[0]), [
    '#/dashboard/lobbying-and-outside-spending',
    '#/dashboard/bill-version-changes',
    '#/entity/member-of-congress/M001153',
  ]);
  assert.match(questions[0].question, /Foreign Relations/);
  assert.equal(questions[2].question, 'What else has Sen. Lisa Murkowski introduced?');
});

test('a topic about federal spending asks who receives the most award money, from all agencies', async () => {
  const facts = { ...QUESTION_FACTS, leadsWithAwards: true };
  const { questions } = await buildTopicQuestions(facts, async (target) =>
    target.tab === 'recipients'
      ? page([{ id: 'recipient-1', cells: { recipient: 'McKesson Corp', total: '$45.7B' }, sortValues: { total: 45_700_000_000 } }])
      : page([])
  );
  const award = questions.find((q) => /award money/.test(q.question));
  assert.equal(award?.href, '#/dashboard/awards-and-leases?tab=recipients');
  assert.match(award?.hint ?? '', /all agencies.*not only this topic/);
});

test('rows about something else do not count as an answer, and a failed check is reported', async () => {
  const wrong = await buildTopicQuestions(QUESTION_FACTS, async () => page([{ id: '1', cells: { code: 'DEF', agency: 'Navy' } }]));
  assert.ok(wrong.questions.every((q) => q.href.startsWith('#/entity/')));
  assert.equal(wrong.checkFailed, false);

  const failed = await buildTopicQuestions(QUESTION_FACTS, async () => {
    throw new Error('source unavailable');
  });
  assert.equal(failed.checkFailed, true);
  assert.equal(failed.questions.length, 2);
});

test('a sponsor name in an unexpected form is left as published', () => {
  assert.equal(formatSponsorInSentence('Rep. Johnson, Henry C. "Hank" [D-GA-4]'), 'Rep. Henry C. "Hank" Johnson');
  assert.equal(formatSponsorInSentence('Committee on Rules'), 'Committee on Rules');
});
