import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ALL_ARCHETYPES } from '../../../data/archetypeRegistry.ts';
import { findDocketNumbers } from '../../../data/docketNumbers.ts';
import type { DefinedRecordType } from '../../../types/navigation.ts';
import type { KeyedRows } from '../keyedReads.ts';
import { AMENDMENT_VOTES, amendmentIdOf, BILL_AMENDMENTS_TABLE } from './amendment.ts';
import { buildRelatedTable, transformDefinedRecord } from './buildDefinedRecord.ts';
import { isCommentingOrganization } from './docket.ts';
import { isRecentGrant } from './grantOpportunity.ts';
import { DEFINED_PAGES } from './index.ts';
import { pageOfFact } from '../../../utils/officialRecordLinks.ts';
import { describeChange, LAW_CHANGE_LOOKUPS, LAWS_OF_SECTION_TABLE } from './lawChanges.ts';

type Row = Record<string, unknown>;
const complete = (rows: Row[]): KeyedRows => ({ rows, coverage: { state: 'complete', count: rows.length } });
const pageOf = (type: DefinedRecordType, key: string, row: Row, related: Record<string, KeyedRows>) =>
  transformDefinedRecord(type, DEFINED_PAGES[type], ALL_ARCHETYPES.find(({ id }) => id === type)!, { key, row, related }, 'parent');

const DOCKET = { docket_id: 'EPA-HQ-OAR-2023-0072', title: 'Power plants', docket_type: 'Rulemaking', agency_code: 'EPA', rin: null, abstract: 'Limits on emissions.', modify_date: '2026-06-26T12:04:49Z' };
const AMENDMENT = {
  amendment_id: '117-hamdt-71', purpose: null, description: 'An amendment numbered 10 printed in House Report 117-75 to exempt livestock haulers.', submitted_date: '2021-06-30T04:00:00Z',
  latest_action_date: '2021-06-30', latest_action_text: 'The amendment was withdrawn. (consideration: CR H3561)', sponsor_bioguide_id: 'C001039', sponsor_full_name: 'Rep. Cammack, Kat [R-FL-3]', amended_bill_id: '117-hr-3684',
};

describe('dockets, amendments and changes to the U.S. Code', () => {
  it('counts the comments on a docket, says when it closes, and lists what was published in it', () => {
    const page = pageOf('docket', DOCKET.docket_id, DOCKET, {
      counts: complete([{ year: 2023, month: 8, row_count: 1200n }, { year: 2023, month: 12, row_count: 34n }]),
      open: complete([{ closes: '2027-01-04' }]),
      commenters: complete([{ comment_id: 'EPA-HQ-OAR-2023-0072-1', organization: 'Sierra Club Foundation', posted_date: '2023-08-08' }]),
      documents: complete([
        { document_number: '2023-10141', title: 'Proposal', document_type: 'Proposed Rule', publication_date: '2023-05-23' },
        { document_number: '2024-09233', title: 'Final', document_type: 'Rule', publication_date: '2024-05-09' },
        { document_number: '2024-1', title: 'Notice', document_type: 'Notice', publication_date: '2024-01-01' },
      ]),
    });
    assert.equal(page.stats[0].value, '1,234');
    assert.match(page.stats[0].plainNote ?? '', /Most in August 2023\./);
    assert.match(page.plainSummary ?? '', /^The agency proposed a rule in this docket on May 23, 2023 and published a final one on May 9, 2024\./);
    assert.match(page.plainSummary ?? '', /You can comment on it until Jan 4, 2027\. GovData Atlas has 1,234 public comments on it\./);
    const documents = page.tables.find(({ id }) => id === 'docket-documents')!;
    assert.deepEqual(documents.rows.map((row) => [row.cells.title, Boolean(row.cellDestinations?.title), Boolean(row.cellHrefs?.title)]), [
      ['Final', true, false], ['Notice', false, true], ['Proposal', true, false],
    ]);
  });

  it('opens a rule number only when it has a page', () => {
    const linkOf = (related: Record<string, KeyedRows>) =>
      pageOf('docket', DOCKET.docket_id, { ...DOCKET, rin: '1625-AA00' }, { counts: complete([]), open: complete([]), commenters: complete([]), documents: complete([]), ...related })
        .identifiers.find(({ label }) => label === 'Rule number (RIN)');
    assert.deepEqual([linkOf({ rule: complete([]), reviews: complete([]) })?.value, linkOf({})?.destination], ['1625-AA00', { kind: 'none' }]);
    assert.deepEqual(pageOfFact(linkOf({})!, 'docket'), { kind: 'none' }, 'the page must not guess a link from the number');
    for (const name of ['rule', 'reviews']) assert.deepEqual(linkOf({ [name]: complete([{}]) })?.destination, { kind: 'archetype', archetype: 'federal-rule', key: '1625-AA00' });
  });

  it('joins the lines of a summary that was pasted from a printed page', () => {
    const abstract = 'The Department proposes to\namend its rules to set a standard\nthat applies to all.\n\n(a) It covers schools.\nSchools must report:\nyearly totals.';
    const page = pageOf('docket', DOCKET.docket_id, { ...DOCKET, abstract }, { counts: complete([]), open: complete([]), commenters: complete([]), documents: complete([]) });
    assert.deepEqual(page.passage?.paragraphs, [
      'The Department proposes to amend its rules to set a standard that applies to all.', '(a) It covers schools.', 'Schools must report:', 'yearly totals.',
    ]);
  });

  it('names no person among those who commented', () => {
    assert.deepEqual(['Blue Origin Florida, LLC', 'Jane Roe', 'N/A', 'Citizen'].map(isCommentingOrganization), [true, false, false, false]);
  });

  it('finds the dockets that a document names', () => {
    assert.deepEqual(findDocketNumbers('Docket No. FAA-2026-4008; Airspace Docket No. 26-ASO-12'), ['FAA-2026-4008']);
    assert.deepEqual(findDocketNumbers('RIN 2120-AA66, File No. S7-26-10'), []);
  });

  it('shows what an amendment would do, and to which bill', () => {
    const page = pageOf('amendment', AMENDMENT.amendment_id, AMENDMENT, { votes: complete([]) });
    assert.equal(page.title, 'House Amendment 71: To exempt livestock haulers.');
    assert.equal(page.plainSummary, 'Rep. Kat Cammack proposed this change to H.R. 3684 on Jun 30, 2021. Latest action, Jun 30, 2021: The amendment was withdrawn.');
    assert.deepEqual(page.identifiers.find(({ label }) => label === 'Bill it would change')?.destination, { kind: 'archetype', archetype: 'bill-diff', key: '117-hr-3684' });
    assert.equal(page.identifiers.find(({ label }) => label === 'Sponsor')?.value, 'Rep. Kat Cammack (R-FL-3)');
    const [table] = buildRelatedTable(BILL_AMENDMENTS_TABLE, 'amendments', complete([AMENDMENT]));
    assert.deepEqual(table.rows[0].cellDestinations?.amendment, { kind: 'archetype', archetype: 'amendment', key: '117-hamdt-71' });
  });

  it('ties a Senate vote to its amendment', () => {
    assert.equal(amendmentIdOf('108', 'S.Amdt. 750'), '108-samdt-750');
    assert.deepEqual(AMENDMENT_VOTES.keysOf({ vote_id: '108-senate-1-189', amendments: [{ number: 'S.Amdt. 750' }, { number: null }] }), ['108-samdt-750', '']);
  });

  it('files a law under the section it changed, in plain words', () => {
    assert.deepEqual([['nt new', 'note'], [null, 'section'], ['Rep.', 'section'], ['gen amd', 'section']].map(([action, place]) => describeChange(action, place)), ['Added, in a note', 'Changed', 'Repealed', 'Rewritten']);
    const bySection = LAW_CHANGE_LOOKUPS.filter(({ keyColumn }) => keyColumn === 'usc_section_key');
    const row = { act_key: '113-287', law_number: '119-60', law_title: 'A law', usc_title: '16', usc_section_key: '470cc', usc_place: 'section' };
    assert.deepEqual(bySection.map(({ keysOf }) => keysOf!(row)), [['16-usc-470cc'], ['16-usc-470cc']]);
    assert.deepEqual(bySection[0].keysOf!({ usc_title: '5 App.', usc_section_key: null }), ['']);
    const [table] = buildRelatedTable(LAWS_OF_SECTION_TABLE, 'table3_records', complete([bySection[0].shape!.of(row)]));
    assert.deepEqual([table.rows[0].cells.law, table.rows[0].cellSubtext?.law], ['A law', 'Public Law 113-287']);
  });
});

describe('GAO decisions, grants and sanctions', () => {
  const shaped = (type: DefinedRecordType, source: Row): Row => DEFINED_PAGES[type].source.shape?.of(source) ?? source;
  const node = (name: string, content: unknown[], attributes: string[][] = []) => ({ name: `{https://example.org}${name}`, attributes, content });
  const nameNode = (full: string, isPrimary: string) =>
    node('name', [node('isPrimary', [isPrimary]), node('translations', [node('translation', [node('isPrimary', ['true']), node('formattedFullName', [full])])])]);

  it('says in plain words who won a bid protest, and opens it by any of its numbers', () => {
    const source = {
      decision_number: 'B-424464,B-424464.2', b_numbers: ['B-424464', 'B-424464.2'], decision_type: 'Bid Protest Decision', title: 'DAS Federal, LLC', url: 'https://www.gao.gov/products/b-424464%2Cb-424464.2',
      decided_date: '2026-07-31', released_date: '2026-08-27', decision_status: 'We sustain the protest.', outcome: 'sustained',
    };
    const page = pageOf('gao-decision', 'B-424464', shaped('gao-decision', source), {});
    assert.equal(page.title, 'Bid protest: DAS Federal, LLC');
    assert.match(page.plainSummary ?? '', /Its decision of Jul 31, 2026: “We sustain the protest\.”$/);
    assert.deepEqual(DEFINED_PAGES['gao-decision'].source.keysOf!(source), ['B-424464', 'B-424464.2', 'B-424464,B-424464.2']);
  });

  it('keeps grants of the past year and those still open', () => {
    const kept = [['2026-06-01', null], ['2011-01-01', '2027-02-01'], ['2011-01-01', '2011-02-01']].map(([post_date, close_date]) => isRecentGrant({ post_date, close_date }, '2026-12-24'));
    assert.deepEqual(kept, [true, true, false]);
  });

  it('reads a sanctions entry without what identifies a private person', () => {
    const source = {
      entity_id: '22811', entity_type_raw: 'Individual', primary_names_json: '["ESCARRA MALAVE, Hermann Eduardo"]',
      names_json: JSON.stringify([node('names', [nameNode('ESCARRA MALAVE, Hermann Eduardo', 'true'), nameNode('ESCARRA, Hermann', 'false')])]),
      programs_json: JSON.stringify([node('sanctionsPrograms', [node('sanctionsProgram', ['VENEZUELA'])])]),
      addresses_json: JSON.stringify([node('addresses', [node('address', [node('country', ['Venezuela']), node('addressPart', [node('type', ['CITY']), node('value', ['Caracas'])])])])]),
      relationships_json: JSON.stringify([node('relationship', [node('type', ['Acting for']), node('relatedEntity', ['BANK MASKAN'], [['entityId', '4633']])])]),
      features_json: JSON.stringify([node('feature', [node('type', ['Birthdate']), node('value', ['08 Apr 1952'])])]),
      list_memberships_json: JSON.stringify([node('sanctionsList', ['SDN List'], [['datePublished', '2017-08-09']])]),
      legal_authorities_json: JSON.stringify([node('legalAuthority', ['Executive Order 13692 (Venezuela)'])]),
    };
    const page = pageOf('sanction', '22811', shaped('sanction', source), {});
    assert.deepEqual([page.title, page.subtitle], ['Hermann Eduardo Escarra Malave', 'Person · Caracas, Venezuela · Listed Aug 9, 2017']);
    const links = page.tables.flatMap(({ rows }) => rows.map((row) => row.cellDestinations?.name));
    assert.deepEqual(links.map((link) => link && 'key' in link && link.key), ['13692', '4633', undefined]);
    assert.ok(!JSON.stringify(page).includes('1952'));
  });

  it('writes out the short forms of the sanctions list', () => {
    const row = {
      entity_id: '59391', kind: 'Entity', name: 'Aacen Shipping', programs: ['IRAN-EO13846', 'SDGT'], lists: ['SDN List'], listed_on: '2026-12-18', ties: [],
      details: [{ type: 'Organization Established Date', value: '27 Mar 2024' }],
    };
    const page = pageOf('sanction', '59391', row, {});
    assert.equal(page.identifiers.find(({ label }) => label === 'Program')?.value, 'Iran, Executive Order 13846; SDGT');
    assert.deepEqual(page.tables.find(({ id }) => id === 'sanction-details')?.rows[0].cells, { type: 'Established', value: 'Mar 27, 2024' });
  });
});

describe('parts of the federal rule book', () => {
  it('lists the rules that change a part and its sections', () => {
    const { source } = DEFINED_PAGES['cfr-part'];
    const row = { title: '49', part: '232', part_granule: true, heading: 'BRAKE SYSTEM SAFETY STANDARDS', edition_year: '2025', sections: 60, rules: 1, latest: '2026-12-11' };
    assert.deepEqual(source.keysOf!(row), ['49-cfr-232']);
    assert.deepEqual(source.keysOf!({ ...row, part_granule: false, section: '5' }), []);
    const page = pageOf('cfr-part', '49-cfr-232', source.shape!.of(row), {
      rules: complete([{ key: '49-cfr-232', number: '2026-25227', date: '2026-12-11', name: 'Brake rule', kind: 'Rule' }]),
      sections: complete([{ key: '49-cfr-232', number: '232.5', heading: 'Definitions' }]),
    });
    assert.equal(page.title, '49 CFR Part 232: Brake System Safety Standards');
    const [rules, sections] = page.tables;
    assert.deepEqual([rules.rows[0].cells.kind, rules.rows[0].cellDestinations?.name], ['Final rule', { kind: 'archetype', archetype: 'federal-rule', key: '2026-25227' }]);
    assert.equal(sections.rows[0].cellHrefs?.number.url, 'https://www.ecfr.gov/current/title-49/section-232.5');
  });
});
