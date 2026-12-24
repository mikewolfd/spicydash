import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ALL_ARCHETYPES } from '../../../data/archetypeRegistry.ts';
import { findDocketNumbers } from '../../../data/docketNumbers.ts';
import type { DefinedRecordType } from '../../../types/navigation.ts';
import type { KeyedRows } from '../keyedReads.ts';
import { AMENDMENT_VOTES, amendmentIdOf, BILL_AMENDMENTS_TABLE } from './amendment.ts';
import { buildRelatedTable, transformDefinedRecord } from './buildDefinedRecord.ts';
import { isCommentingOrganization } from './docket.ts';
import { DEFINED_PAGES } from './index.ts';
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
    assert.match(page.plainSummary ?? '', /You can comment on it until Jan 4, 2027\. Our data has 1,234 public comments on it\./);
    const documents = page.tables.find(({ id }) => id === 'docket-documents')!;
    assert.deepEqual(documents.rows.map((row) => [row.cells.title, Boolean(row.cellDestinations?.title), Boolean(row.cellHrefs?.title)]), [
      ['Final', true, false], ['Notice', false, true], ['Proposal', true, false],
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
    assert.equal(page.plainSummary, 'A member of the House proposed this change to H.R. 3684 on Jun 30, 2021. Latest action, Jun 30, 2021: The amendment was withdrawn.');
    assert.deepEqual(page.identifiers.find(({ label }) => label === 'Bill it would change')?.destination, { kind: 'archetype', archetype: 'bill-diff', key: '117-hr-3684' });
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
