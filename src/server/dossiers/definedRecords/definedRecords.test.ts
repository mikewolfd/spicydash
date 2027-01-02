import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ALL_ARCHETYPES } from '../../../data/archetypeRegistry.ts';
import { RECORD_DEFINITIONS } from '../../../data/recordDefinitions.ts';
import { DEFINED_RECORD_TYPES, type DefinedRecordType } from '../../../types/navigation.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import { findSourceTable } from '../../../utils/sourceTableNames.ts';
import type { KeyedRows } from '../keyedReads.ts';
import { isOrganizationParty } from '../../../utils/organizationNames.ts';
import { lawKeysOfCause } from './agencyLawsuit.ts';
import { transformDefinedRecord } from './buildDefinedRecord.ts';
import { DEFINED_FILED_TABLES, DEFINED_LOOKUPS, DEFINED_PAGES } from './index.ts';
import { splitByParty } from './rollCallVote.ts';
import { splitParts } from './usCodeSection.ts';

type Row = Record<string, unknown>;
const complete = (rows: Row[]): KeyedRows => ({ rows, coverage: { state: 'complete', count: rows.length } });
const FAILED: KeyedRows = { rows: [], coverage: { state: 'failed', reason: 'This source could not be read right now.' } };

/** The page of a source row, shaped as the build shapes it. */
function pageOf(type: DefinedRecordType, key: string, source: Row, related: Record<string, KeyedRows> = {}): LiveArchetypeDossier {
  const page = DEFINED_PAGES[type];
  const row = page.source.shape?.of(source) ?? source;
  return transformDefinedRecord(type, page, ALL_ARCHETYPES.find(({ id }) => id === type)!, { key, row, related }, 'parent');
}
const factsOf = (page: LiveArchetypeDossier) => Object.fromEntries(page.identifiers.map(({ label, value }) => [label, value]));
const tableOf = (page: LiveArchetypeDossier, id: string) => page.tables.find((table) => table.id === id);

const REPORT = {
  report_id: 'gao-26-1', report_number: 'GAO-26-1', title: 'Audit of a Program', report_type: 'Report', page_count: 1200n,
  published_date: new Date('2026-05-21'), abstract: '<p>What GAO found.</p>', agencies: ['Department of Defense'], topics: ['Taxation'], major_rule_rins: ['2060-AV09'],
  url: 'https://www.gao.gov/products/gao-26-1',
};
const VOTE = {
  vote_id: '119-house-1-145', bill_id: '119-hr-1', vote_day: '2025-05-22', question: 'On Passage', result: 'Passed',
  yea: 215n, nay: 214n, not_voting: 2n, conflict_count: 0n, tally_kind: 'yea_nay', majority_requirement: '1/2',
};
const cast = (party: string, position: string, member_name = 'Doe', bioguide_id: string | null = 'D000001') =>
  ({ party, position, position_normalized: position, member_name, bioguide_id, state: 'NC' });

describe('pages that come from a definition', () => {
  it('every type names its own main table, has a sample its links accept, and files its tables', () => {
    const filed = new Set(DEFINED_LOOKUPS.map(({ table }) => table));
    for (const type of DEFINED_RECORD_TYPES) {
      const { table, sample, keyShape, officialPage, toKey } = RECORD_DEFINITIONS[type];
      assert.equal(DEFINED_PAGES[type].source.table, table, type);
      assert.ok(filed.has(table), `${table} is filed by the build`);
      for (const shown of [table, ...Object.values(DEFINED_PAGES[type].related ?? {}).map((related) => related.table)]) assert.ok(findSourceTable(shown), `${shown} has a name for readers`);
      assert.match(sample.key, keyShape);
      assert.equal(toKey(sample.key), sample.key);
      if (type !== 'roll-call-vote') assert.match(officialPage(sample.key)?.url ?? '', /^https:\/\//);
    }
  });

  it('lists a report’s open advice, links what it names, and leaves out what is empty', () => {
    const advice = complete([{ agency: 'Department of Defense', recommendation: 'Fix it.', status: 'Open--Partially Addressed', priority: true, comments: null }]);
    const page = pageOf('gao-report', 'gao-26-1', REPORT, { advice });
    assert.equal(page.plainSummary, 'The Government Accountability Office, which audits the government for Congress, published this report on May 21, 2026. It still lists 1 open recommendation from it.');
    assert.equal(factsOf(page).Pages, '1,200');
    const [row] = tableOf(page, 'gao-report-recommendations')!.rows;
    assert.deepEqual([row.cells.status, row.cellSubtext?.status, row.cells.progress], ['Open, partly addressed', 'GAO calls this a priority', 'Not reported']);
    assert.deepEqual(tableOf(page, 'gao-report-scope')!.rows.map((r) => (r.cellDestinations?.name as { archetype: string }).archetype), ['federal-agency', 'atlas-concept', 'federal-rule']);

    const without = pageOf('gao-report', 'gao-26-1', REPORT, { advice: complete([]) });
    assert.equal(tableOf(without, 'gao-report-recommendations'), undefined);
    assert.match(without.plainSummary ?? '', /It lists no open recommendations from it\.$/);
  });

  it('says that a list could not be read, and claims nothing about it', () => {
    const page = pageOf('gao-report', 'gao-26-1', REPORT, { advice: FAILED });
    assert.equal(tableOf(page, 'gao-report-recommendations')?.coverage?.state, 'failed');
    assert.doesNotMatch(page.plainSummary ?? '', /recommendation/);
  });

  it('names the source each list comes from, not only the main one, and says when a list did not load', () => {
    const country = (clients: KeyedRows) => pageOf('country', 'eth', { recipient_code: 'ETH', region: 'Sub-Saharan Africa', year: 2025, paid: 5, years: [[2025, 4, 5, 5]] }, { clients });
    const client = { principal_name: 'Ministry of Trade', registration_number: '1', registration_date: '2024-01-01', active: true };
    const page = country(complete([client]));
    assert.equal(tableOf(page, 'country-aid')!.sourceTable, 'foreign_assistance_observations');
    assert.equal(tableOf(page, 'country-clients')!.sourceTable, 'fara_foreign_principals');
    assert.equal(tableOf(country(complete([])), 'country-clients'), undefined);
    assert.equal(tableOf(country(FAILED), 'country-clients')!.coverage?.state, 'failed');
  });

  it('shows a vote with its split by party, its bill and every member', () => {
    const positions = complete([cast('R', 'yea', 'Moore (NC)'), cast('R', 'nay'), cast('D', 'nay', 'Roe', null), cast('D', 'not_voting')]);
    const page = pageOf('roll-call-vote', VOTE.vote_id, VOTE, { positions });
    assert.equal(page.title, 'House vote 145: On Passage, H.R. 1');
    assert.equal(page.plainSummary, 'The House voted 215 to 214 on May 22, 2025. The result: passed. By party, yes to no: Republicans 1 to 1 and Democrats 0 to 1.');
    assert.deepEqual(page.identifiers.find(({ label }) => label === 'Bill')?.destination, { kind: 'archetype', archetype: 'bill-diff', key: '119-hr-1' });
    const [moore, , roe] = tableOf(page, 'vote-members')!.rows;
    assert.deepEqual([moore.cells.member, moore.cells.state], ['Moore', 'North Carolina']);
    assert.equal(roe.cellDestinations?.member, undefined, 'a member without an ID is plain text');
  });

  it('names the nominee of a vote and says what the vote was on', () => {
    const documents = [{ nomination_id: '119-pn-1272-6', name: 'PN1272-6', title: 'Jane Roe, of Ohio, to be Under Secretary of State' }];
    const page = pageOf('roll-call-vote', '119-senate-2-9', { ...VOTE, vote_id: '119-senate-2-9', bill_id: null, question: 'On the Nomination PN1272-6', documents }, { positions: complete([]) });
    assert.equal(page.title, 'Senate vote 9: On the Nomination, Jane Roe');
    assert.match(page.plainSummary ?? '', /The vote was on the nomination of Jane Roe, of Ohio, to be Under Secretary of State\./);
  });

  it('says so when the source does not name who is nominated', () => {
    const page = pageOf('nomination', '119-pn-1525', { nomination_id: '119-pn-1525', citation: 'PN1525', description: '', organization: 'Army', is_military: true, received_date: '2026-12-01' }, { votes: complete([]) });
    assert.match(page.plainSummary ?? '', /^The record does not say who the officers are, but Congress\.gov does\. /);
  });

  it('names no bill when the sources disagree on it, and no yes or no when members chose a person', () => {
    assert.equal(factsOf(pageOf('roll-call-vote', VOTE.vote_id, { ...VOTE, conflict_count: 1n }, { positions: complete([]) })).Bill, undefined);
    const speaker = { ...VOTE, bill_id: null, question: 'Election of the Speaker', result: 'McCarthy', tally_kind: 'candidates', tallies: [{ choice: 'Jeffries', count: 212n }, { choice: 'McCarthy', count: 216n }] };
    const page = pageOf('roll-call-vote', '118-house-1-20', speaker, { positions: complete([]) });
    assert.deepEqual(page.stats, []);
    assert.deepEqual(tableOf(page, 'vote-candidates')!.rows.map((r) => r.cells.choice), ['McCarthy', 'Jeffries']);
    assert.equal(splitByParty([]), '');
  });

  it('lists the organizations in a lawsuit and only counts the people', () => {
    const page = pageOf('agency-lawsuit', '1', {
      cl_docket_id: 1n, case_name: 'Doe v. Environmental Protection Agency', court: 'cand', docket_number: '4:12-cv-1', date_filed: '2012-02-08', date_terminated: null,
      cause: '05:702 Administrative Procedure Act', parties: ['Jane Doe', 'State of Maine', 'Environmental Protection Agency', 'John Smith, in his capacity as Director of an Agency'],
    });
    const parties = tableOf(page, 'lawsuit-parties')!;
    assert.deepEqual(parties.rows.map((r) => [r.cells.name, Boolean(r.cellDestinations?.name)]), [['State of Maine', false], ['Environmental Protection Agency', true]]);
    assert.equal(parties.scopeNote, '2 other names, mostly of people, are left out.');
    assert.ok(!JSON.stringify(parties).includes('Smith'));
    assert.equal(factsOf(page)['Law cited'], 'Administrative Procedure Act (5 U.S.C. 702)');
    assert.match(page.plainSummary ?? '', /filed on Feb 8, 2012\. Doe brought it against Environmental Protection Agency\. The data has no closing date for it\.$/);
    // On appeal the names can swap places
    const appeal = pageOf('agency-lawsuit', '2', { cl_docket_id: 2n, case_name: 'Doe v. EPA', court: 'ca9', parties: [] });
    assert.doesNotMatch(appeal.plainSummary ?? '', /brought/);
  });

  it('takes a party for an organization only when its name says so and names no person', () => {
    for (const name of ['Sierra Club Foundation', 'UNITED STATES DEPARTMENT OF STATE', 'Acme Inc.', 'State of Maine']) assert.ok(isOrganizationParty(name), name);
    for (const name of [
      'Jane Doe', 'Heidi Roe, personally and in her capacity as a member of the United States Air Force Academy Board of Visitors',
      'Estate of J. Roe, National City', 'Unknown Officers and Employees of the Department of the Army', 'John Roe, President of the University',
    ]) assert.ok(!isOrganizationParty(name), name);
  });

  it('reads a nomination without the person it replaces, and an FCC proceeding without a stand-in closing date', () => {
    const nomination = pageOf('nomination', '119-pn-1', {
      nomination_id: '119-pn-1', citation: 'PN1', description: 'Jane Roe, of Ohio, to be Under Secretary of State, vice John Doe, resigned.', organization: 'Department of State',
      received_date: '2025-01-20', latest_action_date: '2025-03-25', latest_action_text: 'Confirmed by the Senate by Voice Vote.',
    }, { votes: complete([]) });
    assert.equal(nomination.title, 'PN1: Jane Roe, of Ohio, to be Under Secretary of State');
    assert.equal(nomination.plainSummary, 'The Senate received this nomination on Jan 20, 2025. Latest action, Mar 25, 2025: Confirmed by the Senate by Voice Vote.');

    const proceeding = (date_closed: string) => pageOf('fcc-proceeding', '26-133', { name: '26-133', description: 'Screens', rulemaking_or_docket: 'D', date_created: '2026-06-04', date_closed }, { filings: complete([]) });
    assert.equal(factsOf(proceeding('2099-12-31')).Closed, undefined);
    assert.equal(proceeding('2026-07-01').plainSummary, 'The Federal Communications Commission opened this docket on Jun 4, 2026 and closed it on Jul 1, 2026.');
  });

  it('shows a report’s summary as text, ends a cut one at a sentence, and leaves out an empty one', () => {
    const passageOf = (abstract: string) => pageOf('gao-report', 'gao-26-1', { ...REPORT, abstract }, { advice: complete([]) }).passage;
    assert.deepEqual(passageOf('What GAO Found\n\nCosts rose by <b>5%</b>.')?.paragraphs, ['What GAO Found', 'Costs rose by 5%.']);
    const cut = passageOf('Costs rose. The U.S. Army did not say why. It plans to...');
    assert.deepEqual([cut?.isCut, cut?.paragraphs], [true, ['Costs rose. The U.S. Army did not say why.']]);
    assert.equal(cut?.more?.url, REPORT.url);
    assert.equal(passageOf(''), undefined);
  });

  it('shows in full what a title or a fact had to cut', () => {
    const long = 'Word '.repeat(60).trim();
    const proceeding = (description: string) => pageOf('fcc-proceeding', '26-133', { name: '26-133', description }, { filings: complete([]) });
    assert.deepEqual(proceeding(long).passage?.paragraphs, [long]);
    assert.equal(proceeding('Screens').passage, undefined);
    const vote = pageOf('roll-call-vote', VOTE.vote_id, { ...VOTE, amendments: [{ number: 'S.Amdt. 1', purpose: long }] }, { positions: complete([]) });
    assert.deepEqual(vote.passage?.paragraphs, [long]);
  });

  it('links the court, the judge and the law of a lawsuit when the build found them', () => {
    const source = { cl_docket_id: 1n, case_name: 'Doe v. EPA', court: 'cand', court_id: 'cand', cause: '05:702 Administrative Procedure Act', assigned_to: 'Jane Roe', parties: [] };
    const links = (row: Row) => Object.fromEntries(pageOf('agency-lawsuit', '1', row).identifiers.flatMap(({ label, destination }) => (destination?.kind === 'archetype' ? [[label, destination.key]] : [])));
    assert.deepEqual(links({ ...source, judge_id: 'person:1', law_key: '5-usc-702' }), { Court: 'cand', 'Law cited': '5-usc-702', Judge: 'person:1' });
    assert.deepEqual(links({ ...source, judge_id: '', law_key: '' }), { Court: 'cand' });
    assert.equal(factsOf(pageOf('agency-lawsuit', '1', { ...source, assigned_to: 'Unassigned' })).Judge, undefined);
  });

  it('reads the section of the U.S. Code from a court’s code for the ground of a case', () => {
    assert.deepEqual(lawKeysOfCause('05:0702 Administrative Procedure Act'), ['5-usc-702']);
    assert.deepEqual(lawKeysOfCause('28:2201dj Declaratory Judgment'), ['28-usc-2201dj', '28-usc-2201']);
    assert.deepEqual(lawKeysOfCause('Civil Miscellaneous Case'), []);
  });

  it('shows the text of a law, the laws in it and the lawsuits that cite it', () => {
    const section = { key: '5-usc-702', body_text: '\nA person suffering legal wrong is entitled to review.\n', heading: 'Right of review', chapter: 'Chapter 7, Judicial Review', edition: '119-138', laws: ['Example Act'], lawsuits: 2534 };
    const lawsuits = complete([{ cl_docket_id: 9n, case_name: 'Doe v. EPA', court: 'wawd', court_id: 'wawd', date_filed: '2025-10-16' }]);
    const page = pageOf('usc-section', '5-usc-702', section, { lawsuits });
    assert.equal(page.title, '5 U.S.C. § 702: Right of review');
    assert.equal(factsOf(page).Section, '5 U.S.C. § 702');
    assert.equal(page.passage?.statutory?.notesOmitted, true);
    assert.equal(page.passage?.statutory?.edition, '119-138');
    assert.deepEqual(page.passage?.paragraphs, ['A person suffering legal wrong is entitled to review.']);
    assert.equal(factsOf(page).Title, 'Title 5, Government Organization and Employees');
    assert.match(page.plainSummary ?? '', /GovData Atlas has 2,534 lawsuits about a federal agency’s decision that cite it\.$/);
    assert.equal(tableOf(page, 'us-code-lawsuits')?.subtitle, 'The newest 1 of 2,534 federal court cases about agency decisions.');
    assert.equal(page.ddkTables?.[0].filterHint, "native_identifier = '/us/usc/t5/s702'");
    const ended = pageOf('usc-section', '22-usc-175', { key: '22-usc-175', body_text: '', heading: 'Omitted', status: 'omitted' }, { lawsuits: complete([]) });
    assert.equal(ended.passage, undefined);
    assert.match(ended.plainSummary ?? '', /leaves this section out/);
  });

  it('puts each part of a law on its own line, and leaves citations whole', () => {
    assert.equal(
      splitParts('(a) Restoration of waters; achievement of objectiveThe objective is clear. To do so—(1) it is the goal;(2) it is the policy; and(3) no more.(b) StatesUnder section 1395f(b) and 1395ww(d)(5), the U.S. Army of McDonald (as defined in paragraph (4)) acts.'),
      '(a) Restoration of waters; achievement of objective\nThe objective is clear. To do so—\n(1) it is the goal;\n(2) it is the policy; and\n(3) no more.\n(b) States\nUnder section 1395f(b) and 1395ww(d)(5), the U.S. Army of McDonald (as defined in paragraph (4)) acts.'
    );
    assert.equal(
      splitParts('(i) In generalIf—(I) something.'),
      '(i) In general\nIf—\n(I) something.'
    );
  });

  it('files a Senate vote under each nomination it decided', () => {
    const [votes] = DEFINED_FILED_TABLES;
    assert.deepEqual(votes.keysOf?.({ documents: [{ nomination_id: '119-pn-1' }, { nomination_id: '119-pn-2' }] })?.filter(Boolean), ['119-pn-1', '119-pn-2']);
  });

  it('reads live Parquet formats structs on CRS reports for primary PDF links, Congress.gov CTA, and paragraph summaries', () => {
    const page = pageOf('crs-report', 'R47682', {
      report_id: 'R47682',
      title: 'Medicare Drug Price Negotiation',
      report_type: 'Reports',
      status: 'Active',
      published_date: '2025-05-01',
      update_date: '2025-05-02',
      version: 9,
      summary: '<p>Congress created the <b>negotiation</b> program.</p><p>CMS selected ten drugs.</p>',
      formats: [
        { format: 'PDF', url: 'https://www.congress.gov/crs_external_products/R/PDF/R47682/R47682.9.pdf' },
        { format: 'HTML', url: 'https://www.congress.gov/crs_external_products/R/HTML/R47682.html' },
      ],
    });
    assert.equal(page.plainSummary, 'Congress created the negotiation program.\n\nCMS selected ten drugs.');
    assert.equal(page.externalLinks?.[0]?.label, 'Download official CRS PDF');
    assert.equal(page.externalLinks?.[0]?.primary, true);
    assert.equal(page.externalLinks?.[1]?.label, 'Read on Congress.gov');
    assert.equal(
      page.externalLinks?.[0]?.url,
      'https://www.congress.gov/crs_external_products/R/PDF/R47682/R47682.9.pdf'
    );
  });
});
