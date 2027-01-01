import assert from 'node:assert/strict';
import { transformNewLawActivityRows } from './streams/newLawsStream.ts';
import { transformRollCallActivityRows } from './streams/rollCallVotesStream.ts';
import test from 'node:test';
import type { LiveActivityItem } from '../../types/entities.ts';
import { formatFecMatterType } from '../../utils/civicLabelFormatters.ts';
import { formatFecMatterLabel, formatFecStatusLabel } from '../fecMatters.ts';
import {
  buildHouseActivityReportTitle,
  filterRecentActivityWindow,
  parseStrictIsoDate,
  subtractUtcDays,
} from './activityHelpers.ts';
import {
  ACTIVITY_STREAM_ORDER,
  ACTIVITY_STREAM_REGISTRY,
} from './registry.ts';
import { countDegradedReads } from '../logger.ts';
import { assembleActivityFeed, describeActivityScope, reportQuietSources } from './feedAssembly.ts';
import { transformCommitteeReportActivityRows } from './streams/committeeReportsStream.ts';
import { transformCourtDocketActivityRows } from './streams/courtDocketsStream.ts';
import { transformCrsReportActivityRows } from './streams/crsReportsStream.ts';
import { transformExecutiveOrderActivityRows } from './streams/executiveOrdersStream.ts';
import { transformFaraPrincipalActivityRows } from './streams/faraPrincipalsStream.ts';
import { transformFccActivityRows } from './streams/fccStream.ts';
import { transformGaoRecommendationActivityRows } from './streams/gaoRecommendationsStream.ts';
import { transformOiraActivityRows } from './streams/oiraStream.ts';
import { transformPolicyStatementActivityRows } from './streams/policyStatementsStream.ts';
import { transformScdbCaseActivityRows } from './streams/scdbCasesStream.ts';
import { transformSenateDisclosureActivityRows } from './streams/senateDisclosuresStream.ts';

function makeItem(id: string, date: string): LiveActivityItem {
  return {
    id,
    date,
    branch: 'executive',
    stream: 'rulemaking',
    title: `Record ${id}`,
    entityName: 'EPA',
    entitySubtitle: 'Federal Agency',
    outcome: 'Published',
    tone: 'neutral',
    plainDetail: 'Summary',
    stafferCitation: id,
    ddkTable: 'test_table',
    targetInsightId: 'insight-rulemaking',
  };
}

test('parseStrictIsoDate accepts real calendar ISO dates and rejects year-only, invalid, and future dates', () => {
  const today = '2026-12-17';
  assert.equal(parseStrictIsoDate('2026-12-16', today), '2026-12-16');
  assert.equal(parseStrictIsoDate('2026-12-16T14:22:00Z', today), '2026-12-16');
  assert.equal(parseStrictIsoDate('2024', today), '');
  assert.equal(parseStrictIsoDate('2026-02-30', today), '');
  assert.equal(parseStrictIsoDate('2099-01-01', today), '');
  assert.equal(parseStrictIsoDate('not-a-date', today), '');
  assert.equal(subtractUtcDays('2026-12-16', 365), '2025-12-16');
});

test('filterRecentActivityWindow excludes historical 1942/1981/2013 rows and year-only FEC entries', () => {
  const items: LiveActivityItem[] = [
    makeItem('recent-1', '2026-12-16'),
    makeItem('recent-2', '2026-06-01'),
    makeItem('boundary-in', '2025-12-16'),
    makeItem('fara-1942', '1942-07-01'),
    makeItem('oira-1981', '1981-04-15'),
    makeItem('court-2013', '2013-09-20'),
    makeItem('fec-year-only', '2024'),
  ];

  const result = filterRecentActivityWindow(items, 365, '2026-12-17');

  assert.equal(result.windowEnd, '2026-12-16');
  assert.equal(result.windowStart, '2025-12-16');
  assert.equal(result.windowDays, 365);
  assert.equal(result.excludedOlderCount, 4);
  assert.deepEqual(
    result.items.map((i) => i.id),
    ['recent-1', 'recent-2', 'boundary-in']
  );
});

test('the FEC dashboard and its records table name each matter type the same way', () => {
  for (const type of ['administrative_fine', 'admin_fine', 'mur', 'adr', 'advisory_opinion', '']) {
    assert.equal(formatFecMatterLabel(type), formatFecMatterType(type));
  }
  assert.equal(formatFecStatusLabel('open_under_review'), 'Open under review');
  assert.equal(formatFecStatusLabel('Closed'), 'Closed');
  assert.equal(formatFecStatusLabel(''), '');
});

test('buildHouseActivityReportTitle preserves real cleaned report title instead of synthesizing generic heading', () => {
  assert.equal(
    buildHouseActivityReportTitle(
      'Activities of the Committee on Energy and Commerce during the 118th Congress',
      'H. Rept. 118-950'
    ),
    'Activities of the Committee on Energy and Commerce during the 118th Congress (H. Rept. 118-950)'
  );
  assert.equal(
    buildHouseActivityReportTitle(
      'Oversight Report (H. Rept. 118-950)',
      'H. Rept. 118-950'
    ),
    'Oversight Report (H. Rept. 118-950)'
  );
  assert.equal(
    buildHouseActivityReportTitle('', 'H. Rept. 118-950'),
    'Congressional committee report (H. Rept. 118-950)'
  );
});

test('ACTIVITY_STREAM_REGISTRY covers all 13 streams in deterministic order', () => {
  assert.equal(ACTIVITY_STREAM_ORDER.length, 13);
  assert.equal(Object.keys(ACTIVITY_STREAM_REGISTRY).length, 13);
  for (const id of ACTIVITY_STREAM_ORDER) {
    assert.equal(ACTIVITY_STREAM_REGISTRY[id].id, id);
  }
});

test('pure activity stream transforms deduplicate and normalize fields accurately', () => {
  const cap = '2026-12-18';

  const oira = transformOiraActivityRows(
    [
      {
        rin: '2060-AV01',
        agency_code: 'epa',
        agency_name: 'Environmental Protection Agency',
        title: 'Clean Air Standard',
        stage: 'Final Rule',
        review_status: 'Concluded',
        received_date: '2026-11-10',
        major: 'Yes',
        economically_significant: 'Yes',
      },
      {
        rin: '2060-AV01',
        agency_code: 'epa',
        agency_name: 'Environmental Protection Agency',
        title: 'Duplicate RIN older',
        stage: 'Proposed Rule',
        review_status: 'Concluded',
        received_date: '2026-10-01',
        major: 'No',
        economically_significant: 'No',
      },
    ],
    cap
  );
  assert.equal(oira.length, 1);
  assert.equal(oira[0].id, 'oira-2060-AV01');
  assert.equal(oira[0].outcome, 'Major rule');
  assert.equal(oira[0].tone, 'caution');
  assert.equal(oira[0].targetArchetype, 'federal-rule');
  assert.equal(oira[0].targetKey, '2060-AV01');

  const fcc = transformFccActivityRows(
    [
      {
        id_submission: '101',
        proceedings: [{ name: '23-108', description: 'Safeguarding Open Internet' }],
        filers: [{ name: 'Wireless Bureau' }],
        bureaus: [{ name: 'Wireless Bureau' }],
        date_received: '2026-11-05',
        submission_type: 'Comment',
      },
    ],
    cap
  );
  assert.equal(fcc.length, 1);
  assert.equal(fcc[0].title, 'Safeguarding Open Internet');
  assert.equal(fcc[0].outcome, 'Docket 23-108');

  const eo = transformExecutiveOrderActivityRows(
    [
      {
        executive_order_number: '14200',
        document_number: '2026-01234',
        signing_date: '2026-11-01',
        title: 'Modernizing Federal Data Systems',
        president_name: 'President Example',
      },
    ],
    cap
  );
  assert.equal(eo.length, 1);
  assert.equal(eo[0].id, 'eo-2026-01234');
  assert.equal(eo[0].targetArchetype, 'executive-order');

  const sap = transformPolicyStatementActivityRows(
    [
      {
        statement_id: 'sap-1',
        administration: 'biden',
        congress: '118',
        document_title: 'H.R. 1234 — Energy Modernization Act (June 4, 2026)',
        date_issued: '2026-06-04',
        archived_pdf_url: 'https://www.whitehouse.gov/sap.pdf',
      },
    ],
    cap
  );
  assert.equal(sap.length, 1);
  assert.equal(sap[0].title, 'H.R. 1234 — Energy Modernization Act');
  assert.equal(sap[0].externalLabel, 'Source PDF');

  const gao = transformGaoRecommendationActivityRows(
    [
      {
        publication_number: 'GAO-26-100100',
        publication_title: 'Federal Cybersecurity Oversight',
        publication_date: '2026-10-15',
        agency: 'Department of Homeland Security',
        listed_open: true,
        priority: false,
      },
    ],
    cap
  );
  assert.equal(gao.length, 1);
  assert.equal(gao[0].tone, 'caution');
  assert.equal(gao[0].externalLabel, 'GAO.gov');

  const reports = transformCommitteeReportActivityRows(
    [
      {
        package_id: 'CRPT-119hrpt12',
        covered_congress: '118',
        date_issued: '2026-08-20',
        committee: 'Committee on Energy and Commerce',
        title: 'Activities of the Committee on Energy and Commerce',
        distinct_bills: 42,
      },
    ],
    cap
  );
  assert.equal(reports.length, 1);
  assert.equal(reports[0].id, 'committee-report-CRPT-119hrpt12');
});

const CAP = '2026-12-18';

test('a rule review is called major only when the source says "Yes"', () => {
  const row = {
    agency_name: 'Federal Aviation Administration',
    stage: 'Final Rule',
    review_status: 'Under Review',
    received_date: '2026-12-18',
  };
  const items = transformOiraActivityRows(
    [
      { ...row, rin: '2120-AM52', title: 'Flights over Somalia', major: 'No', economically_significant: 'No' },
      { ...row, rin: '2120-AM53', title: 'Engine rule', major: 'Yes', economically_significant: 'Yes' },
      { ...row, rin: '2120-AM54', title: 'Fee rule', major: 'No', economically_significant: 'Yes' },
    ],
    CAP
  );
  assert.deepEqual(items.map((i) => [i.targetKey, i.outcome]), [
    ['2120-AM52', 'Final Rule'],
    ['2120-AM53', 'Major rule'],
    ['2120-AM54', 'Economically significant'],
  ]);
});

test('court dockets link to the case on CourtListener, not its home page', () => {
  const row = { cl_docket_id: '75546846', court: 'paed', docket_number: '2:26-cv-09574', date_filed: '2026-12-18', nature_of_suit: '899' };
  const items = transformCourtDocketActivityRows(
    [
      { ...row, case_name: 'Sierra Club Foundation v. Zeldin' },
      ...['Roe v. Mullin', 'v. Oz', 'United States v. Roe'].map((case_name, i) => ({ ...row, cl_docket_id: String(i), case_name })),
    ],
    CAP
  );
  assert.equal(items.length, 1, 'only a case that an organization brought');
  const [item] = items;
  assert.equal(item.externalUrl, 'https://www.courtlistener.com/docket/75546846/sierra-club-foundation-v-zeldin/');
  assert.equal(item.sourceBrowse, undefined);
});

test('Supreme Court items open the case, spell out the term and say which side won', () => {
  const row = { term: '2025', date_decision: '2026-06-30', maj_votes: '6', min_votes: '3' };
  const [won, lost, unclear] = transformScdbCaseActivityRows(
    [
      { ...row, case_id: '2025-028', case_name: 'NRSC v. FEC', party_winning: '1' },
      { ...row, case_id: '2025-059', case_name: 'Trump v. Barbara', party_winning: '0' },
      { ...row, case_id: '2025-060', case_name: 'Doe v. Roe', party_winning: '2' },
    ],
    CAP
  );
  assert.equal(won.targetArchetype, 'court-case');
  assert.equal(won.targetKey, '2025-028');
  assert.equal(won.entitySubtitle, '2025 term');
  assert.match(won.plainDetail, /brought the case to the Court won/);
  assert.match(lost.plainDetail, /brought the case to the Court lost/);
  assert.doesNotMatch(unclear.plainDetail, /won|lost/);
});

test('one firm registering for two foreign clients gives two items that name the firm', () => {
  const row = {
    registration_number: '3718',
    registration_date: '2026-12-15',
    relationship_status: 'no_termination_reported',
  };
  const items = transformFaraPrincipalActivityRows(
    [
      { ...row, principal_name: 'Business Leadership South Africa', country: 'SOUTH AFRICA' },
      { ...row, principal_name: 'Embassy of Japan', country: 'JAPAN' },
      { ...row, principal_name: 'Embassy of Japan', country: 'JAPAN' },
    ],
    CAP,
    [{ registration_number: '3718', registrant_name: 'Holland & Knight' }]
  );
  assert.deepEqual(items.map((i) => i.title), ['Business Leadership South Africa', 'Embassy of Japan']);
  assert.match(items[1].plainDetail, /Holland & Knight/);
  assert.equal(items[1].targetKey, '3718::Embassy of Japan');
});

test('Senate trades name the senator from the report with the same ID and drop repeated rows', () => {
  const trade = {
    report_id: 'r1',
    row_number: null,
    transaction_date: '2026-11-26',
    owner: 'Spouse',
    ticker: 'AAPL',
    asset_name: 'Apple Inc.',
    transaction_type: 'Purchase',
    amount_raw: '$1,001 - $15,000',
    amount_lower_usd: 1001,
  };
  const items = transformSenateDisclosureActivityRows(
    [
      trade,
      { ...trade },
      { ...trade, asset_name: 'Boeing', ticker: 'BA', amount_raw: '$50,001 - $100,000', amount_lower_usd: 50001 },
      { ...trade, report_id: 'no-report-record' },
    ],
    CAP,
    [
      {
        report_id: 'r1',
        first_name: 'David',
        last_name: 'McCormick',
        filer_label: 'McCormick, David (Senator)',
        submitted_date: '2026-12-10',
        amendment_status: 'none',
        source_url: 'https://efdsearch.senate.gov/search/view/ptr/r1/',
      },
    ]
  );
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'Sen. David McCormick reported 2 trades');
  assert.equal(items[0].date, '2026-12-10');
  assert.match(items[0].plainDetail, /Largest: Purchase, Boeing \(BA\)/);
});

test('a GAO report addressed to several agencies names them and counts its recommendations', () => {
  const row = {
    publication_number: 'GAO-27-109418',
    publication_title: 'Navy Submarine Construction Programs',
    publication_date: '2026-12-17',
  };
  const [item] = transformGaoRecommendationActivityRows(
    [
      { ...row, agency: 'Department of the Navy', listed_open: true, priority: true },
      { ...row, agency: 'Department of Defense', listed_open: true, priority: false },
      { ...row, agency: 'Department of the Navy', listed_open: false, priority: true },
    ],
    CAP
  );
  assert.equal(item.entityName, 'Department of Defense and Department of the Navy');
  assert.equal(item.outcome, '3 recommendations, 2 open');
  assert.match(item.plainDetail, /1 marked priority by GAO/);
});

test('FCC filings keep an outside filer whose name contains "commission", and need a receipt date', () => {
  const proceedings = [
    { name: '26-309', description: 'Spectrum Sharing', date_proceeding_created: '2026-12-01' },
  ];
  const items = transformFccActivityRows(
    [
      {
        id_submission: '1',
        proceedings,
        filers: [{ name: 'California Public Utilities Commission' }],
        bureaus: [{ name: 'Wireline Competition Bureau' }],
        date_received: '2026-12-17',
        submission_type: 'COMMENT',
      },
      {
        id_submission: '2',
        proceedings,
        filers: [{ name: 'Undated Filer' }],
        bureaus: [{ name: 'Wireline Competition Bureau' }],
        date_received: null,
        submission_type: 'COMMENT',
      },
    ],
    CAP
  );
  assert.deepEqual(items.map((i) => i.title), ['California Public Utilities Commission: Spectrum Sharing']);
});

test('White House bill statements are filed under the executive branch', () => {
  const [item] = transformPolicyStatementActivityRows(
    [{ statement_id: 's', administration: 'trump', congress: '119', document_title: 'H.R. 1 – A bill', date_issued: '2026-11-09' }],
    CAP
  );
  assert.equal(item.branch, 'executive');
  assert.equal(item.stream, 'legislation');
  assert.equal(item.entitySubtitle, 'White House statement on a bill');
});

test('the feed names sources that contributed nothing or could not be read', () => {
  const feed = assembleActivityFeed(
    [
      { id: 'oira', sourceName: 'White House rule reviews', items: [makeItem('a', '2026-12-16'), makeItem('b', '1981-04-15')], readWholeTable: true },
      { id: 'court-dockets', sourceName: 'court cases', items: [makeItem('c', '2013-09-20')], readWholeTable: true },
      { id: 'fcc', sourceName: 'FCC filings', items: [makeItem('d', '2024-01-02')], readWholeTable: false },
      { id: 'fara-principals', sourceName: 'foreign agent registrations', items: null, readWholeTable: false },
    ],
    CAP
  );
  assert.deepEqual(feed.sources.map((s) => [s.id, s.state, s.itemCount, s.excludedCount]), [
    ['oira', 'included', 1, 1],
    ['court-dockets', 'none_recent', 0, 1],
    ['fcc', 'none_recent', 0, 1],
    ['fara-principals', 'failed', 0, 0],
  ]);
  const note = describeActivityScope(feed.sources, feed.windowDays);
  assert.match(note, /not a full list/);
  assert.doesNotMatch(note, /White House rule reviews/);
  assert.match(note, /GovData Atlas has nothing from the latest 365 days for court cases\./);
  // Only part of this table was read, so nothing is claimed about the rest.
  assert.match(note, /The newest rows we read have nothing from the latest 365 days for FCC filings\./);
  assert.match(note, /Could not be loaded just now: foreign agent registrations\./);
});

test('a source with nothing recent is logged but does not count as a failed read, which stops the site from publishing', (t) => {
  const warn = t.mock.method(console, 'warn', () => undefined);
  const feed = assembleActivityFeed(
    [
      { id: 'oira', sourceName: 'White House rule reviews', items: [makeItem('a', '2026-12-16')], readWholeTable: true },
      { id: 'senate-disclosures', sourceName: 'Senate stock trade reports', items: [makeItem('b', '2025-12-10')], readWholeTable: true },
    ],
    CAP
  );
  const before = { ...countDegradedReads() };
  reportQuietSources(feed);
  assert.deepEqual({ ...countDegradedReads() }, before);
  assert.equal(warn.mock.callCount(), 1);
  assert.match(String(warn.mock.calls[0].arguments[0]), /senate-disclosures: no item from .*, 1 older or undated/);
});

test('every stream finds its newest rows by a date column that it reads', () => {
  for (const stream of Object.values(ACTIVITY_STREAM_REGISTRY)) {
    assert.ok(stream.columns.includes(stream.newestBy), stream.id);
  }
});

test('new laws and deciding votes reach the feed, and procedural votes do not', () => {
  const [law, ...otherLaws] = transformNewLawActivityRows(
    [
      { bill_id: '119-hr-1', title: 'A big act', law_number: '119-21', law_type: 'Public', approved_date: '2026-07-04' },
      { bill_id: '119-hr-1', title: 'A big act', law_number: '119-21', law_type: 'Public', approved_date: '2026-07-04' },
    ],
    '2026-12-23'
  );
  assert.equal(otherLaws.length, 0);
  assert.deepEqual([law.entityName, law.date, law.targetKey], ['Public law 119-21', '2026-07-04', '119-hr-1']);

  const vote = (vote_id: string, question: string, vote_desc: string) => ({
    vote_id, question, vote_desc, vote_day: '2026-12-10', result: 'Passed', bill_id: '119-hr-2', yea: 218, nay: 210,
  });
  const votes = transformRollCallActivityRows(
    [
      vote('119-house-2-9', 'On Motion to Adjourn', ''),
      vote('119-house-2-8', 'On Passage', 'Farm Act'),
      vote('119-senate-2-9', 'On the Cloture Motion', 'Motion to Invoke Cloture: Motion to Concur in the House Amendments to S. 4668'),
      // Named after the House vote on the same bill
      vote('119-senate-2-7', 'On Passage of the Bill', 'S. 4668, as amended'),
      { ...vote('119-senate-2-6', 'On Passage of the Bill', 'S. 99, as amended'), bill_id: '119-s-99' },
      vote('119-senate-2-5', 'On the Nomination', 'Matthew R. Byrne, of T.X., to be a District Judge'),
    ],
    '2026-12-23'
  );
  assert.deepEqual(votes.map((v) => [v.title, v.outcome, v.entityName]), [
    ['Farm Act', 'Passed, 218 to 210', 'House'],
    ['Farm Act', 'Passed, 218 to 210', 'Senate'],
    ['Matthew R. Byrne, to be a District Judge', 'Passed, 218 to 210', 'Senate'],
  ]);
});

test('new research reports are first versions, once each, and open their own page', () => {
  const report = (report_id: string, version: string, published_date: string) => ({ report_id, version, published_date, title: `About ${report_id}` });
  const items = transformCrsReportActivityRows([
    report('R1', '1', '2026-12-01'), report('IF10590', '49', '2026-12-18'), report('R2', '1', '2026-12-10'), report('R2', '1', '2026-12-10'), report('R3', '1', '2027-01-01'),
  ], '2026-12-23');
  assert.deepEqual(items.map((item) => [item.targetArchetype, item.targetKey]), [['crs-report', 'R2'], ['crs-report', 'R1']]);
});

test('a White House statement links to its bill only when it is about one bill', () => {
  const statement = (statement_id: string) => ({ statement_id, administration: 'trump_2', document_title: `Statement ${statement_id}`, date_issued: '2026-12-01', archived_pdf_url: null });
  const items = transformPolicyStatementActivityRows([statement('a'), statement('b')], '2026-12-23', [
    { statement_id: 'a', bill_id: '119-hr-1' }, { statement_id: 'b', bill_id: '119-hr-2' }, { statement_id: 'b', bill_id: '119-s-3' },
  ]);
  assert.deepEqual(items.map((item) => item.relatedRecord?.key), ['119-hr-1', undefined]);
});
