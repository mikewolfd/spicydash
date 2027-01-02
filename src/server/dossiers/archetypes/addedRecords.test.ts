import assert from 'node:assert/strict';
import test from 'node:test';
import { buildBillReviewTables, type BillReviewRows } from './billReviews.ts';
import { buildCommitteeActivity, pickCommitteeRecords } from './committeeActivity.ts';
import { buildHearingLinkTables, resolveHearingLinks } from './hearingLinks.ts';
import { buildJusticeVotesTable } from './justiceVotes.ts';
import { justiceSurname } from '../../justiceNames.ts';
import { joinMemberScorecardRatings } from './memberScorecards.ts';
import { describeTranscript, transformHearingVideoDossier } from './hearingVideoDossier.ts';
import { ALL_ARCHETYPES } from '../../../data/archetypeRegistry.ts';
import { stripDossierHtml } from '../dossierHelpers.ts';
import { buildMemberCampaignMoney, principalCommitteeIds } from './memberCampaignMoney.ts';
import { buildPlaceMembersTable, findRepresentative, selectPlaceMembers } from './placeMembers.ts';
import { agendaEditionLabel, buildRuleBackground } from './ruleAgenda.ts';

const EMPTY = { rows: [], coverage: { state: 'confirmed_empty' as const } };
const FAILED = { rows: [], coverage: { state: 'failed' as const, reason: 'Network timeout' } };
const complete = (rows: Record<string, unknown>[]) => ({ rows, coverage: { state: 'complete' as const, count: rows.length } });
const NO_REVIEW: BillReviewRows = { committees: [], costEstimates: EMPTY, policyLinks: EMPTY, policyStatements: EMPTY };

test('a bill lists each cost estimate once and links to the report', () => {
  const estimate = { bill_id: '119-hr-1', publication_id: '61570', pub_date: '2025-07-21', title: 'Effects of Public Law 119-21', description: 'As enacted' };
  const [table] = buildBillReviewTables({ ...NO_REVIEW, costEstimates: complete([estimate, { ...estimate }]) });
  assert.equal(table.id, 'bill-cost-estimates');
  assert.equal(table.rows.length, 1);
  assert.equal(table.rows[0].cellHrefs?.report.url, 'https://www.cbo.gov/publication/61570');
});

test('a White House statement never says whether the president backed the bill, because we do not know', () => {
  const [table] = buildBillReviewTables({
    ...NO_REVIEW,
    policyLinks: complete([{ bill_id: '119-hr-1', statement_id: 'a' }]),
    policyStatements: complete([
      { statement_id: 'a', administration: '47-Trump', document_title: 'H.R. 1', date_issued: '2025-05-21', archived_pdf_url: 'https://example.gov/a.pdf' },
      { statement_id: 'b', administration: '47-Trump', document_title: 'Another bill', date_issued: '2025-05-22' },
    ]),
  });
  assert.deepEqual(table.rows.map((r) => r.cells.statement), ['H.R. 1']);
  assert.match(table.subtitle, /not the position/);
});

test('a bill with no estimate shows no empty table, but a failed read is shown', () => {
  assert.deepEqual(buildBillReviewTables(NO_REVIEW), []);
  const [failed] = buildBillReviewTables({ ...NO_REVIEW, costEstimates: FAILED });
  assert.equal(failed.coverage?.state, 'failed');
});

test('a subcommittee follows its committee and links to its page', () => {
  const [table] = buildBillReviewTables({
    ...NO_REVIEW,
    committees: [
      { system_code: 'hsii13', name: 'Water Subcommittee', parent_system_code: 'hsii00' },
      { system_code: 'hsii00', name: 'Natural Resources Committee', chamber: 'House' },
    ],
  });
  assert.deepEqual(table.rows.map((r) => [r.cells.committee, r.cells.part, r.cells.chamber]), [
    ['Natural Resources Committee', 'Full committee', 'House'],
    ['Water Subcommittee', 'Natural Resources Committee', 'House'],
  ]);
  assert.deepEqual(table.rows[1].cellDestinations?.committee, { kind: 'archetype', archetype: 'congressional-committee', key: 'hsii13' });
});

test('justices are named and grouped by side, and one who took no part is not a dissenter', () => {
  assert.equal(justiceSurname('KBJackson'), 'Jackson');
  assert.equal(justiceSurname('JHarlan2'), 'Harlan');
  assert.equal(justiceSurname('JCMcReynolds'), 'McReynolds');
  assert.equal(justiceSurname('SDOConnor'), 'O’Connor');
  const [table] = buildJusticeVotesTable(
    [
      { justice: 117, justice_name: 'KBJackson', vote: null, opinion: null, majority: null },
      { justice: 114, justice_name: 'EKagan', vote: 2, opinion: 2, majority: 1 },
      { justice: 111, justice_name: 'JGRoberts', vote: 1, opinion: 2, majority: 2 },
    ],
    { state: 'complete', count: 3 }
  );
  assert.deepEqual(table.rows.map((r) => [r.cells.justice, r.cells.vote, r.cells.opinion]), [
    ['Roberts', 'With the majority', 'Opinion of the Court'],
    ['Kagan', 'Dissented', 'Dissenting opinion'],
    ['Jackson', 'No vote recorded', '—'],
  ]);
});

test('a rule shows the newest description from the agency, without its markup', () => {
  assert.equal(agendaEditionLabel('202404'), 'spring 2024');
  assert.equal(agendaEditionLabel('202310'), 'fall 2023');
  const { passage, last } = buildRuleBackground('2060-AV09', {
    agenda: complete([
      { rin: '2060-AV09', agenda_edition: '202404', abstract: '<p>EPA has issued final &amp; binding standards.</p>' },
      { rin: '2060-AV09', agenda_edition: '202310', abstract: 'Older text' },
    ]),
    gaoReports: complete([
      { report_id: 'b-336348', title: 'Major Rule Report', published_date: '2024-05-24', url: 'https://www.gao.gov/products/b-336348', major_rule_rins: ['1111-AA11', '2060-AV09'] },
      { report_id: 'x', title: 'Other', major_rule_rins: null },
    ]),
  });
  assert.deepEqual(passage?.paragraphs, ['EPA has issued final & binding standards.']);
  assert.match(passage?.credit ?? '', /spring 2024 agenda/);
  assert.deepEqual(last[0].rows.map((r) => r.cells.report), ['Major Rule Report']);
});

test('a past meeting is never called scheduled or held, and only current subcommittees are listed', () => {
  const meeting = { congress: 119, chamber: 'House', committee_system_code: 'hsif00', meeting_status: 'Scheduled' };
  const letter = { congress: '119', communication_type: 'ec', referral_system_code: 'hsif00', is_rulemaking: false };
  const records = pickCommitteeRecords(
    ['hsif00', 'hsif14'],
    [
      { system_code: 'hsif00', name: 'Energy and Commerce Committee', parent_system_code: null, is_current: true },
      { system_code: 'hsif14', name: 'Health Subcommittee', parent_system_code: 'hsif00', is_current: true },
      { system_code: 'hsif01', name: 'Old Subcommittee', parent_system_code: 'hsif00', is_current: false },
    ],
    [
      { ...meeting, event_id: '1', title: 'Markup', meeting_date: '2026-09-16', bill_ids: ['119-hr-1', '119-hr-2'] },
      { ...meeting, event_id: '2', title: 'Hearing', meeting_date: '2027-01-10' },
      { ...meeting, event_id: '3', title: 'Dropped', meeting_date: '2026-07-01', meeting_status: 'Postponed' },
      { ...meeting, event_id: '4', title: 'Elsewhere', meeting_date: '2026-07-01', committee_system_code: 'hsvr00' },
      { ...meeting, event_id: '5', title: 'Joint hearing', meeting_date: '2026-06-01', committee_system_code: 'hsvr00', committees: [{ systemCode: 'hsif14' }] },
    ],
    [
      { ...letter, number: '7', submitting_agency: 'Department of Energy', report_nature: 'A report on the grid', referral_date: '2026-12-01' },
      { ...letter, number: '8', submitting_agency: 'Department of Energy', report_nature: 'A final rule', is_rulemaking: true },
      { ...letter, number: '9', communication_type: 'pt', submitting_agency: null, report_nature: 'A petition' },
    ],
    '2026-12-23'
  );
  const { tables, stats } = buildCommitteeActivity(records.get('hsif00')!, '2026-12-23');
  assert.deepEqual(tables[0].rows.map((r) => [r.cells.title, r.cells.bills, r.cells.status]), [
    ['Hearing', '—', 'Upcoming'],
    ['Markup', 'H.R. 1 (+1)', 'Date has passed'],
    ['Dropped', '—', 'Postponed'],
  ]);
  assert.equal(tables[0].rows[1].cellHrefs?.title.url, 'https://www.congress.gov/event/119th-congress/house-event/1');
  assert.deepEqual(tables[1].rows.map((r) => r.cells.name), ['Health Subcommittee']);
  assert.deepEqual(tables[2].rows.map((r) => [r.cells.date, r.cells.agency, r.cells.report]), [['Dec 1, 2026', 'Department of Energy', 'A report on the grid']]);
  assert.equal(tables[2].rows[0].cellHrefs?.report.url, 'https://www.congress.gov/house-communication/119th-congress/executive-communication/7');
  assert.equal(stats[0].value, '3');
  assert.deepEqual(records.get('hsif14')?.meetings.map((r) => r.title), ['Joint hearing'], 'a meeting counts for every committee that holds it');
});

test('a committee file keeps the newest meetings and all that are to come, and counts the rest', () => {
  const on = (event_id: number, meeting_date: string) => ({ congress: 119, committee_system_code: 'ssap00', event_id, meeting_date });
  const past = Array.from({ length: 40 }, (_, i) => on(i, `2026-01-${String((i % 28) + 1).padStart(2, '0')}`));
  const ahead = Array.from({ length: 30 }, (_, i) => on(100 + i, `2027-01-${String(i + 1).padStart(2, '0')}`));
  const committee = [{ system_code: 'ssap00', name: 'Appropriations', is_current: true }];
  const record = pickCommitteeRecords(['ssap00'], committee, [...past, ...ahead], [], '2026-12-23').get('ssap00')!;
  assert.deepEqual([record.meetings.length, record.totalMeetings], [30, 70]);
  const { tables, stats } = buildCommitteeActivity(record, '2026-12-23');
  assert.equal(tables[0].scopeNote, 'Showing the newest 25 of 70.');
  assert.match(stats[0].plainNote ?? '', /^30 are still to come/);
});

test('a district shows who serves it now, not a past member with the same seat', () => {
  const member = { current_term_state: 'CA', current_term_type: 'rep', current_term_district: '12', roster: 'current' };
  const members = selectPlaceMembers(
    [
      { ...member, bioguide_id: 'S001231', name_official_full: 'Lateefah Simon', current_term_party: 'Democrat' },
      { ...member, bioguide_id: 'L000551', name_official_full: 'Barbara Lee', roster: 'historical' },
      { ...member, bioguide_id: 'P000197', name_official_full: 'Nancy Pelosi', current_term_district: '11' },
      { ...member, bioguide_id: 'S1', name_official_full: 'A Senator', current_term_type: 'sen', current_term_district: '' },
    ],
    'CA',
    (district) => district === '12'
  );
  assert.deepEqual(buildPlaceMembersTable(members, '2026-12-23')[0].rows.map((r) => [r.cells.name, r.cells.seat]), [
    ['A Senator', 'Senate'],
    ['Lateefah Simon', 'House, District 12'],
  ]);
  assert.equal(findRepresentative(members)?.bioguide_id, 'S001231');

  // Until the list of the new Congress arrives, its members can't be named.
  const old = members.map((row) => ({ ...row, last_term_end: '2027-01-03' }));
  assert.equal(buildPlaceMembersTable(old, '2027-01-02')[0].title, 'Who represents it in Congress now');
  assert.equal(buildPlaceMembersTable(old, '2027-01-03')[0].title, 'Who represented it when the 119th Congress ended');
  assert.match(buildPlaceMembersTable(old, '2027-01-03')[0].subtitle ?? '', /does not have the new Congress’s list/);
});

test('campaign money covers the newest cycle, and a gap never reads as $0', () => {
  assert.deepEqual(principalCommitteeIds([{ principal_committee_id: 'C00213512' }, { principal_committee_id: 'C00213512' }, { principal_committee_id: '' }]), ['C00213512']);
  const profile = { entity_id: 'C00213512', entity_kind: 'committee', entity_name: 'NANCY PELOSI FOR CONGRESS', source_cycle: 2026, period_end: '2026-09-30' };
  const { tables, stats } = buildMemberCampaignMoney([{ ...profile, receipts: '2467978.640000000', disbursements: null }], { state: 'complete', count: 1 });
  assert.equal(stats[0].value, '$2.47M');
  assert.equal(tables[0].rows[0].cells.spent, 'Not reported');
  assert.deepEqual(buildMemberCampaignMoney([], { state: 'confirmed_empty' }), { tables: [], stats: [] });
});

test('a hearing names its committee and bills from its own codes', () => {
  const links = resolveHearingLinks(
    { package_id: 'CHRG-1', committee_system_codes: ['hsif14'] },
    [{ system_code: 'hsif14', name: 'Health Subcommittee', parent_name: 'Energy and Commerce Committee' }],
    [{ package_id: 'CHRG-1', bill_id: '119-hr-5342' }, { package_id: 'CHRG-2', bill_id: '119-hr-1' }]
  );
  const [committees, bills] = buildHearingLinkTables(links);
  assert.equal(committees.rows[0].cells.committee, 'Health Subcommittee, part of the Energy and Commerce Committee');
  assert.deepEqual(bills.rows.map((r) => r.cellDestinations?.bill), [{ kind: 'archetype', archetype: 'bill-diff', key: '119-hr-5342' }]);
});

const hearingSpec = ALL_ARCHETYPES.find((a) => a.id === 'hearing-video')!;
const hearing = { package_id: 'CHRG-119shrg60252', congress: 119, chamber: 'Senate', title: 'Appropriations', witnesses: [], held_date: '2026-09-30', date_issued: '2026-09-30' };

test('a hearing dated the last day of the fiscal year shows no date', () => {
  const d = transformHearingVideoDossier(hearingSpec, hearing.package_id, 'legal', [hearing])!;
  assert.match(d.plainSummary, /no reliable date/);
  assert.doesNotMatch(JSON.stringify(d), /2026-09-30|Sep 30/);
});

test('a hearing that a subcommittee opened is not credited to the full committee', () => {
  const row = { ...hearing, held_date: '2026-02-24', date_issued: '2026-02-24', ...describeTranscript({ body_text: 'The subcommittee met, pursuant to call, at 10 a.m.' }), package_id: hearing.package_id };
  const links = { committees: [{ code: 'hsif00', name: 'Energy and Commerce Committee' }], billIds: [] };
  const d = transformHearingVideoDossier(hearingSpec, hearing.package_id, 'legal', [row], undefined, links)!;
  assert.match(d.plainSummary, /^On Feb 24, 2026, a subcommittee of the Senate Energy and Commerce Committee held this hearing\./);
});

test('text from the source shows characters, not their codes', () => {
  assert.equal(stripDossierHtml('CBO&#039;s and EPA&rsquo;s, &amp;#039;x&amp;rsquo; &amp;lt;'), 'CBO\'s and EPA’s, \'x’ &lt;');
});

test('a vote with no known justice is left out', () => {
  assert.deepEqual(buildJusticeVotesTable([{ justice_name: '-99' }], { state: 'complete', count: 1 }), []);
});

test('a scorecard read from a data feed links to the publisher’s page or to nothing', () => {
  const link = [{ scorecard_id: 'a', publisher_member_key: 'k', bioguide_id: 'P000197' }];
  const rating = { scorecard_id: 'a', publisher_member_key: 'k', metric_id: 'score', value_number: 5, source_url: 'https://example.org/wp-json/x/v1/legislators' };
  const urlWith = (source_url: string) =>
    joinMemberScorecardRatings('P000197', link, [{ scorecard_id: 'a', source_url }], [rating])[0].url;
  assert.equal(urlWith('https://example.org/scorecard'), 'https://example.org/scorecard');
  assert.equal(urlWith('https://analysis.example.org/api/scores'), '');
});
