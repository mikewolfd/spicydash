import assert from 'node:assert/strict';
import test from 'node:test';
import type { AtlasConceptHit } from '../types/graph.ts';
import { aggregateBills } from './crsTopicData.ts';
import { buildTopicLimits } from './crsTopicSummary.ts';
import { collectSubjectBills } from './topicBills.ts';
import { composeBriefing, describeAreaTopic, describeTermTopic, type TopicContext } from './topicBriefing.ts';
import { buildTopicDirectory } from './topicDirectory.ts';
import { buildGaoIndex, selectTopicReports } from './topicReports.ts';
import { createRuleIndexBuilder, selectTopicRules } from './topicRules.ts';
import { TOPIC_SUBJECTS } from './topicSubjects.ts';

const TODAY = '2026-12-23';
const SCHEME = 'urn:ref:atlas-resource-scheme:';

function concept(label: string, list: string, extra: Partial<AtlasConceptHit> = {}): AtlasConceptHit {
  return { resource: `urn:${list}:${label}`, label, scheme: `${SCHEME}${list}`, schemeShortName: list, codes: [], related: [], ...extra };
}

const CONCEPTS = [
  concept('Health', 'crs-policy-areas'),
  concept('Health', 'federal-register-api-topics'),
  concept('Medicare', 'crs-legislative-subject-terms'),
  concept('Medicare', 'federal-register-api-topics'),
  concept('Medicare/Medicaid', 'lda-general-issue-codes', { codes: ['MMM'] }),
  concept('Pharmacy', 'lda-general-issue-codes', { codes: ['PHA'] }),
  concept('Private Legislation', 'crs-legislative-subject-terms'),
  concept('Medicare', 'fjc-nature-of-suit', { codes: ['151'], definition: 'Recovery of overpayments' }),
  concept('Income tax', 'crs-legislative-subject-terms'),
  concept('Income taxes', 'federal-register-api-topics'),
  concept('Lead', 'federal-register-api-topics'),
  concept('Treasury account 0520', 'fjc-nature-of-suit'),
];

const directory = buildTopicDirectory(CONCEPTS);

test('lists that name one subject differently share one page, and court codes are not topics', () => {
  assert.equal(directory.slugFor('Income taxes'), 'income-tax');
  assert.deepEqual(directory.bySlug.get('income-tax')?.subjectTags.sort(), ['Income tax', 'Income taxes']);
  assert.equal(directory.slugFor('Treasury account 0520'), undefined);
  const medicare = directory.bySlug.get('medicare');
  assert.equal(medicare?.definition, undefined);
  assert.deepEqual(medicare?.lobbyingCodes, ['MMM']);
});

test('a lobbying issue belongs to the subjects it covers, and opens one of them or its policy area', () => {
  assert.equal(directory.slugFor('Medicare/Medicaid'), 'medicare');
  assert.equal(directory.bySlug.has('medicare-medicaid'), false);
  assert.equal(directory.slugFor('Pharmacy'), 'health');
});

test('labels that stand for kinds of bills are not topics', () => {
  assert.equal(directory.slugFor('Private Legislation'), undefined);
});

test('a real number of rules does not overflow the year count', () => {
  const builder = createRuleIndexBuilder('2023-12-23');
  for (let i = 0; i < 200_000; i += 1) builder.add({ type: 'Rule', publication_date: '2010-05-01', topics: ['Medicare'] });
  assert.equal(selectTopicRules(builder.build(), ['Medicare'], TODAY).total, 200_000);
});

test('a term that is also a policy area opens the policy area', () => {
  assert.equal(directory.slugFor('urn:federal-register-api-topics:Health'), 'health');
  assert.equal(directory.bySlug.has('health'), false);
});

const CMS = JSON.stringify({ id: 45, name: 'Centers for Medicare & Medicaid Services', parent_id: 221 });
const HHS = JSON.stringify({ id: 221, name: 'Health and Human Services Department', parent_id: null });

function buildRules() {
  const builder = createRuleIndexBuilder('2023-12-23');
  const row = (type: string, date: string, topics: string[], closes = '') => ({
    type, publication_date: date, topics, comments_close_on: closes, document_number: `${type}-${date}`,
    title: 'A rule', html_url: 'https://www.federalregister.gov/d/1', regulation_id_numbers: ['0938-AV00'], agencies: [HHS, CMS],
  });
  builder.add(row('Proposed Rule', '2026-12-01', ['Medicare', 'Health facilities'], '2027-01-30'));
  builder.add(row('Proposed Rule', '2026-10-01', ['medicare'], '2026-11-30'));
  builder.add(row('Rule', '2026-06-01', ['Health facilities']));
  builder.add(row('Rule', '2026-05-01', []));
  builder.add(row('Notice', '2026-05-01', ['Medicare']));
  builder.add(row('Rule', '2010-05-01', ['Medicare']));
  return builder.build();
}

test('rules are picked by subject, one with two matching subjects counts once, and notices are left out', () => {
  const index = buildRules();
  const rules = selectTopicRules(index, ['Medicare', 'Health facilities'], TODAY);
  assert.equal(rules.total, 4);
  assert.deepEqual([rules.proposed.length, rules.final.length], [2, 1]);
  assert.deepEqual(rules.openForComment.map((r) => r.date), ['2026-12-01']);
  assert.deepEqual(rules.agencies.map((a) => [a.name, a.count]), [['Centers for Medicare & Medicaid Services', 3]]);
  assert.deepEqual(index.recentCoverage, { tagged: 3, total: 4 });
  assert.equal(rules.byYear.length, 17);
  assert.equal(selectTopicRules(index, ['Aviation'], TODAY).total, 0);
});

test('a rule that names the subject only among many others is left out of a broad area', () => {
  const builder = createRuleIndexBuilder('2023-12-23');
  const others = Array.from({ length: 10 }, (_, i) => `Other ${i}`);
  builder.add({ type: 'Rule', publication_date: '2026-05-01', topics: ['Health facilities', ...others] });
  builder.add({ type: 'Rule', publication_date: '2026-05-02', topics: ['Health facilities', 'Other 1'] });
  const index = builder.build();
  const strict = selectTopicRules(index, ['Health facilities'], TODAY, 1 / 8);
  assert.deepEqual([strict.total, strict.final.map((r) => r.date)], [1, ['2026-05-02']]);
  assert.equal(selectTopicRules(index, ['Health facilities'], TODAY).total, 2);
});

test('a subject that Congress renamed is charted from the renaming on', () => {
  const subjectCoverage = new Map([109, 110, 111, 112].map((c) => [c, { labeled: 9, total: 10 }]));
  const chartStart = (counts: [number, number][]) => {
    const found = { ...context.bills.bySubject.get('medicare')!, byCongress: new Map(counts) };
    const bills = { ...context.bills, subjectCoverage, bySubject: new Map([['medicare', found]]) };
    return collectSubjectBills(bills, { billSubjects: ['Medicare'], subjectTags: [] }).firstLabeledCongress;
  };
  assert.equal(chartStart([[110, 7], [111, 190]]), 111);
  assert.equal(chartStart([[109, 80], [110, 90], [111, 95]]), 109);
});

test('a name Congress no longer uses gets a note in place of a chart that falls to zero', () => {
  const found = { ...context.bills.bySubject.get('medicare')!, byCongress: new Map([[110, 90]]) };
  const bills = { ...context.bills, bySubject: new Map([['medicare', found]]) };
  const { facts } = describeTermTopic(directory.bySlug.get('medicare')!, { ...context, bills });
  assert.equal(facts.isRetired, true);
  assert.match(buildTopicLimits(facts, { rules: { state: 'failed' }, reports: { state: 'failed' }, reviews: { state: 'failed' }, lobbying: { state: 'failed' } }).bills!, /has not used Medicare .* since 2008/);
});

test('reports match on either GAO list, and only open advice is kept', () => {
  const index = buildGaoIndex(
    [
      { report_id: 'GAO-1', title: 'Old', published_date: '2020-01-01', topics: ['Health Care'], subject_terms: ['Medicare'] },
      { report_id: 'GAO-2', title: 'New', published_date: '2026-01-01', topics: ['Medicare'], subject_terms: [] },
      { report_id: 'GAO-3', title: 'Other', published_date: '2026-01-01', topics: ['Defense'], subject_terms: [] },
    ],
    [
      { recommendation_id: '1', report_id: 'GAO-1', listed_open: true, topics: 'Health Care' },
      { recommendation_id: '4', report_id: 'GAO-1', listed_open: true, topics: '' },
      { recommendation_id: '2', report_id: 'GAO-2', listed_open: false, topics: 'Medicare' },
      { recommendation_id: '3', report_id: 'GAO-3', listed_open: true, topics: 'Defense' },
    ]
  );
  const { reports, openRecommendations } = selectTopicReports(index, ['Medicare']);
  assert.deepEqual(reports.map((r) => r.id), ['GAO-2', 'GAO-1']);
  // Recommendations explicitly tagged under another topic do not bleed in; untagged ones on a matching report do.
  assert.deepEqual(openRecommendations.map((r) => r.id), ['4']);
});

function bill(id: string, title: string, subjects: string[], stage = 'committee', date = '2026-02-01') {
  const [congress, type, number] = id.split('-');
  return {
    bill_id: id, congress: Number(congress), bill_type: type, bill_number: number, title, policy_area: 'Health',
    latest_action_date: date, stage, sponsor_bioguide_id: 'M001153', sponsor_full_name: 'Sen. Murkowski, Lisa [R-AK]', subjects,
  };
}

const BILL_ROWS = [
  bill('118-hr-1', 'Card Act', ['Medicare'], 'law', '2024-01-01'),
  bill('118-hr-2', 'Other Act', ['Income tax'], 'committee', '2024-01-01'),
  bill('119-hr-1', 'Medicare Payment Act', [], 'passed_chamber'),
  bill('119-hr-2', 'MedicareX Act', []),
  bill('119-hr-3', 'Leading the Way Act', []),
  bill('119-hr-4', 'Coverage Act', ['Medicare'], 'law', '2026-03-01'),
];
const { aggregatesByBill: _unused, ...aggregated } = aggregateBills(BILL_ROWS, new Map([['health', true]]));
const context: TopicContext = {
  bills: { releaseId: 'r', releaseShortId: 'r', updatedDate: 'Dec 22, 2026', ...aggregated },
  directory,
  areas: new Map([['health', { slug: 'health', name: 'Health', resourceIri: 'urn:h' }]]),
};

test('bills without subjects yet are found by title, by whole words, and the gap is reported', () => {
  const found = collectSubjectBills(context.bills, { billSubjects: ['Medicare'], subjectTags: [] });
  assert.deepEqual(found.titleMatches.map((b) => b.billId), ['119-hr-1']);
  assert.equal(found.byCongress.get(119), 2);
  assert.equal(found.weakCurrentShare, 0.25);
  // "Lead" is a rule subject only, so titles are not searched for it
  assert.equal(collectSubjectBills(context.bills, { billSubjects: [], subjectTags: ['Lead'] }).titleMatches.length, 0);
});

test('a narrow topic gathers its bills, laws and rules and names the policy area above it', async () => {
  const topic = describeTermTopic(directory.bySlug.get('medicare')!, context);
  assert.deepEqual(topic.parentTopics, [{ slug: 'health', name: 'Health' }]);
  const { payload, degraded } = await composeBriefing(
    topic,
    {
      rules: { state: 'loaded', coverage: { tagged: 3, total: 4 }, ...selectTopicRules(buildRules(), topic.subjects.register, TODAY) },
      reports: { state: 'failed' },
      reviews: { state: 'loaded', underReview: [] },
      lobbying: { state: 'not_mapped' },
    },
    context.bills,
    TODAY,
    async () => { throw new Error('not reached in this test'); }
  );
  assert.equal(degraded, true);
  assert.deepEqual(payload.newLaws.map((b) => b.id), ['119-hr-4']);
  assert.deepEqual(payload.movingBills.map((b) => [b.id, b.status]), [['119-hr-1', 'Passed one chamber']]);
  assert.equal(payload.topSponsors[0].name, 'Sen. Lisa Murkowski (R-AK)');
  assert.equal(payload.agencies[0].key, 'urn:ref:federal-register-agency:45');
  assert.equal(payload.allBillsHref, '#/dashboard/bill-version-changes?q=subject%3A%22Medicare%22&tab=bills');
  assert.match(payload.missingNotes.reports!, /could not be loaded/);
  assert.deepEqual(payload.tables.map((t) => t.id), ['topic-rules', 'topic-bills']);
});

test('a policy area lists the narrower topics its bills carry', () => {
  const area = describeAreaTopic(context.areas.get('health')!, context);
  assert.deepEqual(area.relatedTopics.map((t) => t.slug), ['medicare', 'income-tax']);
  assert.equal(area.facts.newLawCount, 1);
});

test('every policy area has its tags chosen on purpose', () => {
  assert.equal(Object.keys(TOPIC_SUBJECTS).length, 32);
  for (const [slug, { register, gao }] of Object.entries(TOPIC_SUBJECTS)) {
    assert.equal(new Set(register).size, register.length, slug);
    assert.equal(new Set(gao).size, gao.length, slug);
  }
});
