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
} from './crsTopicData.ts';
import { matchDraftsUnderReview, summarizeTopicLobbying, type TopicEvidenceSet } from './crsTopicEvidence.ts';
import { buildTopicQuestions, type QuestionTarget } from './crsTopicQuestions.ts';
import {
  buildTopicLimits,
  buildTopicNotes,
  buildTopicStats,
  buildTopicSummary,
  describeBillCoverage,
  type TopicBillFacts,
} from './crsTopicSummary.ts';
import { formatSponsorInSentence, formatSponsorName } from './sponsorNames.ts';
import type { RegisterRule } from './topicRules.ts';

const FILINGS = [
  // One in-house report listing two health issues: its $100,000 is the whole report's total.
  { filing_uuid: 'f1', issue_code: 'HCR', income: null, expenses: 100_000, period_start: '2025-01-01', period_end: '2025-03-31' },
  { filing_uuid: 'f1', issue_code: 'MMM', income: null, expenses: 100_000, period_start: '2025-01-01', period_end: '2025-03-31' },
  // A firm's report of income from one client.
  { filing_uuid: 'f2', issue_code: 'HCR', income: 40_000, expenses: null, period_start: '2025-10-01', period_end: '2025-12-31' },
];

test('a lobbying report that lists two issues counts once, and the two measures stay apart', () => {
  const crosswalk: PolicyCrosswalk = { ldaCodes: ['HCR', 'MMM'], dashboardSlugs: [] };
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

test('early unlabeled bills of a new Congress do not collapse the trend chart', () => {
  const rows = [];
  for (let c = 93; c <= 119; c += 1) {
    for (let i = 1; i <= 20; i += 1) rows.push(bill(c, i, 'Energy', `${1789 + (c - 1) * 2}-02-01`));
  }
  for (let i = 1; i <= 10; i += 1) rows.push(bill(120, i, null, '2027-01-05'));
  const bills = aggregateBills(rows, AREAS);
  assert.equal(bills.newestCongress, 120);
  assert.equal(bills.currentCongress, 119);
  assert.equal(bills.firstLabeledCongress, 93);
  const agg = bills.byPolicyArea.get('energy')!;
  const coverage = describeBillCoverage(agg.byCongress, bills.firstLabeledCongress, bills.currentCongress);
  assert.equal(coverage.span, '93rd–119th Congress');
  assert.equal(coverage.trend.length, 27);
});

test('a leading new Congress still below 50% labeled does not collapse the trend chart', () => {
  const rows = [];
  for (let c = 93; c <= 119; c += 1) {
    for (let i = 1; i <= 20; i += 1) rows.push(bill(c, i, 'Energy', `${1789 + (c - 1) * 2}-02-01`));
  }
  // 2 labeled out of 5 = 40% labeled, while meeting the >=5% lead threshold vs 119th's 20 labeled bills.
  for (let i = 1; i <= 2; i += 1) rows.push(bill(120, i, 'Energy', '2027-02-01'));
  for (let i = 3; i <= 5; i += 1) rows.push(bill(120, i, null, '2027-02-01'));
  const bills = aggregateBills(rows, AREAS);
  assert.equal(bills.newestCongress, 120);
  assert.equal(bills.currentCongress, 120);
  assert.equal(bills.firstLabeledCongress, 93);
  const agg = bills.byPolicyArea.get('energy')!;
  const coverage = describeBillCoverage(agg.byCongress, bills.firstLabeledCongress, bills.currentCongress);
  assert.equal(coverage.span, '93rd–120th Congress');
  assert.equal(coverage.trend.length, 28);
});

test('ended Congress summaries use past tense for laws enacted', () => {
  assert.match(buildTopicSummary({ ...FACTS, newLawCount: 1 }, NOTHING_MAPPED, '2027-01-05'), /1 bill became law\./);
  assert.match(buildTopicSummary({ ...FACTS, newLawCount: 12 }, NOTHING_MAPPED, '2027-01-05'), /12 bills became law\./);
  assert.match(buildTopicSummary({ ...FACTS, newLawCount: 12 }, NOTHING_MAPPED, '2027-01-02'), /12 bills have become law\./);
});

test('a new Congress leads the topics only once it has enough bills', () => {
  const old = [118, 119].flatMap((congress) => Array.from({ length: 100 }, (_, i) => bill(congress, i + 1, 'Energy', '2026-02-01')));
  const withNew = (count: number) =>
    aggregateBills([...old, ...Array.from({ length: count }, (_, i) => bill(120, i + 1, 'Energy', '2027-01-09'))], AREAS);
  const first = withNew(4);
  assert.deepEqual([first.currentCongress, first.priorCongress, first.newestCongress], [119, 118, 120]);
  assert.equal(first.byPolicyArea.get('energy')!.totalBills, 204, 'the new bills still count');
  const later = withNew(5);
  assert.deepEqual([later.currentCongress, later.priorCongress, later.newestCongress], [120, 119, 120]);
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

const TODAY = '2026-12-23';
const FACTS: TopicBillFacts = {
  topicName: 'Health',
  kind: 'area',
  isBillSubject: true,
  totalBills: 200,
  currentCongress: 119,
  currentCongressBills: 40,
  priorCongress: 118,
  priorCongressBills: 50,
  newLawCount: 1,
  coverage: describeBillCoverage(new Map([[118, 50], [119, 40], [105, 1]]), 118, 119),
  committees: [{ key: 'hsif00', name: 'House Energy and Commerce Committee', count: 118, archetype: 'congressional-committee' }],
  sponsors: [{ key: 'X000001', name: 'Rep. Doe, Pat [D-CA-1]', count: 9, archetype: 'member-of-congress' }],
};
const NOTHING_MAPPED: TopicEvidenceSet = {
  rules: { state: 'not_mapped' },
  reports: { state: 'not_mapped' },
  reviews: { state: 'not_mapped' },
  lobbying: { state: 'not_mapped' },
};

function rule(kind: RegisterRule['kind'], date: string, commentsClose = '', rin = ''): RegisterRule {
  return { documentNumber: `${kind}-${date}`, title: 'A rule', kind, date, commentsClose, url: '', rin, agencies: [], subjects: ['Health'] };
}

const OPEN_RULE = rule('proposed', '2026-12-01', '2027-01-30', '0938-AV00');
const WITH_RULES: TopicEvidenceSet = {
  ...NOTHING_MAPPED,
  rules: {
    state: 'loaded',
    openForComment: [OPEN_RULE],
    proposed: [OPEN_RULE],
    final: [rule('final', '2026-06-01'), rule('final', '2024-06-01')],
    byYear: [{ year: 2026, count: 2 }],
    total: 3,
    agencies: [],
    coverage: { tagged: 75, total: 100 },
  },
};

test('the opening says what agencies and Congress did lately, and calls an unfinished Congress no drop', () => {
  assert.equal(
    buildTopicSummary(FACTS, WITH_RULES, TODAY),
    'Agencies published 1 proposed rule and 1 final rule on this in the past 12 months. One was open for public comment on Dec 23, 2026. The 119th Congress has seen 40 bills on it so far, compared with 50 in all of the 118th. 1 bill has become law.'
  );
});

test('a bill count known to be too low is not compared with a complete one', () => {
  const facts: TopicBillFacts = { ...FACTS, kind: 'subject', topicName: 'Medicare', weakCurrentShare: 0.25 };
  assert.match(buildTopicSummary(facts, NOTHING_MAPPED, TODAY), /at least 40 bills on it so far\. /);
  assert.match(buildTopicLimits(facts, NOTHING_MAPPED).bills!, /only 25% of 119th Congress bills/);
});

test('the page says how many rules carry no subject', () => {
  assert.match(buildTopicLimits(FACTS, WITH_RULES).rules!, /left the subject off 25% of rules/);
  assert.equal(buildTopicLimits(FACTS, NOTHING_MAPPED).rules, undefined);
});

test('figures cover now, and a source that was not read has none', () => {
  assert.deepEqual(buildTopicStats(FACTS, WITH_RULES, TODAY).map((s) => [s.label, s.value]), [
    ['Open for comment', '1'],
    ['Rules in the past 12 months', '2'],
    ['119th Congress bills', '40'],
  ]);
  const total = { firmIncomeUsd: 1, inHouseExpensesUsd: 2, filings: 1 };
  const lobbied = buildTopicStats(FACTS, {
    ...NOTHING_MAPPED,
    lobbying: { state: 'loaded', total, issues: [{ code: 'HCR', title: 'Health Issues', ...total }], periodStart: '2025-01-01', periodEnd: '2025-12-31' },
  }, TODAY);
  assert.equal(lobbied.at(-1)?.unit, '1 lobbying issue matched');
});

test('a draft at the White House is matched by the rule number of its proposal', () => {
  const drafts = matchDraftsUnderReview(
    [
      { rin: '0938-AV00', review_status: 'Under Review', title: 'Final version' },
      { rin: '0938-AV00', review_status: 'Concluded', title: 'The proposal' },
      { rin: '2060-AV09', review_status: 'Under Review', title: 'Power plants' },
      { rin: '', review_status: 'Under Review', title: 'No number' },
    ],
    { proposed: [OPEN_RULE], final: [rule('final', '2026-06-01')] }
  );
  assert.deepEqual(drafts.map((d) => d.title), ['Final version']);
});

test('a failed read, a missing mapping and an empty result are three different statements', () => {
  const failed = buildTopicNotes(FACTS, {
    rules: { state: 'failed' }, reports: { state: 'failed' }, reviews: { state: 'failed' }, lobbying: { state: 'failed' },
  });
  for (const note of [failed.rules, failed.reports, failed.lobbying, failed.agencies]) assert.match(note!, /could not be loaded/);

  const notMapped = buildTopicNotes(FACTS, NOTHING_MAPPED);
  assert.match(notMapped.lobbying!, /not linked .* so no lobbying reports were looked up/);
  assert.match(notMapped.rules!, /no subject tag .* so no rules were looked up/);

  const empty = buildTopicNotes(FACTS, {
    ...NOTHING_MAPPED,
    rules: { ...WITH_RULES.rules, state: 'loaded', openForComment: [], proposed: [], final: [], byYear: [], total: 0, agencies: [], coverage: { tagged: 1, total: 1 } },
    reports: { state: 'loaded', reports: [], openRecommendations: [] },
    lobbying: { state: 'loaded', total: { firmIncomeUsd: 0, inHouseExpensesUsd: 0, filings: 0 }, issues: [], periodStart: '', periodEnd: '' },
  });
  assert.match(empty.rules!, /No rules in the Federal Register are tagged/);
  assert.match(empty.reports!, /No GAO reports on GovData Atlas/);
  assert.match(empty.lobbying!, /No lobbying reports on GovData Atlas/);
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
  assert.equal(formatSponsorName('Sen. Casey, Robert P., Jr. [D-PA]'), 'Sen. Robert P. Casey Jr. (D-PA)');
  assert.equal(formatSponsorInSentence('Committee on Rules'), 'Committee on Rules');
  assert.equal(formatSponsorName('Sen. Murkowski, Lisa [R-AK]'), 'Sen. Lisa Murkowski (R-AK)');
});
