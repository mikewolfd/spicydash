import assert from 'node:assert/strict';
import { AGENCY_REVIEW_CASE_TYPE, describeCaseType } from '../../courtCaseTypes.ts';
import { describe, it } from 'node:test';
import type { GraphEdgeRecord } from '../../../types/graph.ts';
import type { Person } from '../../directory.ts';
import { filterSortPaginateExplorerRows } from '../explorerCore.ts';
import {
  parseJudicialGiftValue,
  transformJudicialGiftRows,
  transformJudicialReimbursementRows,
} from './judicialRecusalExplorer.ts';
import { transformScdbCaseExplorerRows } from './judiciaryPrecedentExplorer.ts';
import {
  createApaDocketLookup,
  transformApaCourtDocketRows,
} from './loperBrightRiskExplorer.ts';

const FILINGS = [
  { financial_disclosure_id: 'd1', person_id: '2362', year: 2022, download_filepath: 'https://storage.courtlistener.com/financial-disclosures/2022/a.pdf' },
  { financial_disclosure_id: 'd2', person_id: '9001', year: 2018, download_filepath: '' },
  { financial_disclosure_id: 'd3', person_id: '9002', year: 2017, download_filepath: '' },
];
const PEOPLE = [
  { person_id: '2362', fjc_id: '2362', slug: 'mark-browning', name_first: 'Mark', name_middle: 'A.', name_last: 'Browning' },
  { person_id: '9001', fjc_id: null, slug: 'barbara-mcauliffe', name_first: 'Barbara', name_last: 'McAuliffe' },
  { person_id: '9002', fjc_id: null, slug: 'mark-a-brown', name_first: 'Mark', name_middle: 'A.', name_last: 'Brown' },
];

describe('judge gifts and travel', () => {
  it('reads only real amounts from scanned gift values', () => {
    assert.equal(parseJudicialGiftValue('$1,200.00'), 1200);
    assert.equal(parseJudicialGiftValue('$9328.00'), 9328);
    assert.equal(parseJudicialGiftValue('4600.00'), 4600);
    for (const junk of ['Yo NSA', 'S5.000.00', 'trip to Morro Bay', '$74,12.00', '$2.000.00', '$491700', '', 'None']) {
      assert.equal(parseJudicialGiftValue(junk), null, junk);
    }
  });

  it('sorts gifts by amount, with unreadable values last, and leaves out rows that report nothing', () => {
    const gift = (gift_id: string, source: string, description: string, value: string) => ({
      gift_id, source, description, value, redacted: false, financial_disclosure_id: 'd1',
    });
    const rows = transformJudicialGiftRows(
      [
        gift('nsa', 'Host A', 'Dinner', 'Yo NSA'),
        gift('small', 'Host B', 'Book', '$75.00'),
        gift('large', 'Host C', 'Travel to a conference', '$19,236.00'),
        gift('none', 'None', '', 'None'),
        gift('exempt', 'EXEMPT', 'Exempt', ''),
        gift('blank', '', '', ''),
      ],
      FILINGS,
      PEOPLE
    );
    assert.equal(rows.length, 3);
    const sorted = filterSortPaginateExplorerRows(rows, { sort: 'value', dir: 'desc' });
    assert.deepEqual(sorted.pageRows.map((r) => r.id), ['j-gift-large', 'j-gift-small', 'j-gift-nsa']);
    assert.equal(sorted.pageRows[2].cells.value, 'Unreadable in source');
    assert.equal(sorted.pageRows[0].cellHrefs?.year.url, FILINGS[0].download_filepath);
  });

  it('counts a gift once when the scan reader repeats it within a filing', () => {
    const flowers = { source: 'Oprah Winfrey', description: 'Congratulatory floral arrangement', value: '$1,200.00', financial_disclosure_id: 'd1' };
    const rows = transformJudicialGiftRows(
      [{ gift_id: '5536', ...flowers }, { gift_id: '5539', ...flowers }, { gift_id: '9', ...flowers, financial_disclosure_id: 'd2' }],
      FILINGS,
      PEOPLE
    );
    assert.equal(rows.length, 2);
  });

  it('says when a travel source is redacted or missing, and never invents one', () => {
    const trip = { location: 'Norwalk, CT', purpose: 'Attend Board of Trustees meeting', financial_disclosure_id: 'd2' };
    const rows = transformJudicialReimbursementRows(
      [
        { reimbursement_id: '1', source: '', redacted: true, ...trip },
        { reimbursement_id: '2', source: '', redacted: false, ...trip, date_raw: 'March 8, 2013' },
        { reimbursement_id: '3', source: '', location: '', purpose: '', redacted: false, financial_disclosure_id: 'd2' },
      ],
      FILINGS,
      PEOPLE
    );
    assert.deepEqual(rows.map((r) => r.cells.source), ['Redacted', 'Not reported']);
  });

  it('links a judge without an FJC number by CourtListener number, so a namesake never opens', () => {
    const trip = (id: string, filing: string) => ({
      reimbursement_id: id, source: 'American Bar Association', location: 'Chicago', purpose: 'Speaker', financial_disclosure_id: filing,
    });
    const rows = transformJudicialReimbursementRows([trip('a', 'd1'), trip('b', 'd2'), trip('c', 'd3')], FILINGS, PEOPLE);
    const key = (id: string) => {
      const dest = rows.find((r) => r.id === `j-reimb-${id}`)?.cellDestinations?.judge;
      return dest?.kind === 'archetype' ? dest.key : undefined;
    };
    assert.equal(key('a'), '2362');
    assert.equal(key('b'), 'courtlistener:9001');
    // "mark a brown" is part of "mark a browning"; the number cannot open Judge Browning.
    assert.equal(key('c'), 'courtlistener:9002');
  });
});

describe('Supreme Court cases', () => {
  const rows = transformScdbCaseExplorerRows([
    { case_id: '1953-069', term: 1953, chief: 'Warren', case_name: 'BROWN v. BOARD OF EDUCATION', date_decision: '1954-05-17', us_cite: '347 U.S. 483', maj_votes: 9, min_votes: 0, precedent_alteration: 1 },
    { case_id: '1965-122', term: 1965, chief: 'Warren', case_name: 'MIRANDA v. ARIZONA', date_decision: '1966-06-13', us_cite: '384 U.S. 436', maj_votes: 5, min_votes: 4, precedent_alteration: 0 },
    { case_id: '1938-001', term: 1938, chief: 'Hughes', case_name: 'A v. B', date_decision: '1938-10-10', us_cite: '305 U.S. 1', maj_votes: 8, min_votes: 0, precedent_alteration: null },
  ]);

  it('keeps precedent-altering rulings in their Chief Justice filter', () => {
    const warren = filterSortPaginateExplorerRows(rows, { filter: 'Warren Court' });
    assert.deepEqual(warren.pageRows.map((r) => r.id), ['scdb-1965-122', 'scdb-1953-069']);
  });

  it('keeps a missing precedent flag as "Not reported" and writes the term in words', () => {
    assert.deepEqual(rows.map((r) => r.cells.precedent), ['No change to precedent', 'Altered precedent', 'Not reported']);
    assert.equal(rows[0].cells.term, '1965 term');
  });

  it('lists a case that has no name, so the list matches the number of cases', () => {
    const [row] = transformScdbCaseExplorerRows([{ case_id: '1950-010', term: 1950, case_name: '' }]);
    assert.equal(row.cells.caseName, 'Unnamed case 1950-010');
  });
});

describe('agency court challenges', () => {
  it('gives every spelling of an agency-review case one label and keeps other types', () => {
    for (const spelling of [
      '899 Other Statutes: Administrative Procedures Act/Review or Appeal of Agency Decision',
      'Other Statutes:  Administrative Procedures Act/Review or Appeal of Agency Decision',
      '2899 Other Statutes APA/Review Agency',
      '899 Admin Proc Act/Rvw Ag Dec (Fed Qst.)',
      '3899 Adminstrative Review Act',
    ]) {
      assert.equal(describeCaseType(spelling), AGENCY_REVIEW_CASE_TYPE, spelling);
    }
    assert.equal(describeCaseType('530 Prisoner petitions - habeas corpus'), 'Prisoner petitions - habeas corpus');
    assert.equal(describeCaseType(''), 'Not reported');
  });

  it('links a judge only when one judge of that court has the name and was still serving', () => {
    const judgeOf = (subjectId: string, objectId: string, validThrough?: string) =>
      ({ relationshipType: 'judge_of', subjectId, subjectLabel: '', objectId, validThrough }) as GraphEdgeRecord;
    const person = (id: string, name: string) => [id, { id, name } as Person] as const;
    const lookup = createApaDocketLookup({
      edges: [judgeOf('person:1', 'org:paed'), judgeOf('person:2', 'org:ca11'), judgeOf('person:3', 'org:ca11'), judgeOf('person:4', 'org:cand', '2003-08-14'), judgeOf('person:5', 'org:cand')],
      externalEntityIdMap: new Map([['courtlistener_court:paed', 'org:paed'], ['courtlistener_court:ca11', 'org:ca11'], ['courtlistener_court:cand', 'org:cand']]),
      people: {
        byId: new Map([person('person:1', 'Karen S. Marston'), person('person:2', 'John Smith Jr.'), person('person:3', 'John Smith Sr.'), person('person:4', 'William Horsley Orrick'), person('person:5', 'Edward M. Chen')]),
        byExternal: new Map(),
      },
    });
    const docket = (court_id: string, assigned_to: string) => ({
      cl_docket_id: '1', case_name: 'Miller v. Catalano', court_id, court: 'District Court', assigned_to, date_filed: '2026-12-20', nature_of_suit: '', cause: '',
    });
    const [ownCourt, otherCourt, twoJudges, fatherOfTheJudge, otherMiddleName] = [
      docket('paed', 'Karen Spencer Marston'),
      docket('ca11', 'Karen Spencer Marston'),
      docket('ca11', 'John Smith'),
      docket('cand', 'William Horsley Orrick III'),
      docket('cand', 'Edward Paul Chen'),
    ].map((d) => transformApaCourtDocketRows([d], lookup)[0]);
    assert.deepEqual(ownCourt.cellDestinations?.judge, { kind: 'archetype', archetype: 'federal-judge', key: 'person:1' });
    assert.equal(otherCourt.cellDestinations?.judge, undefined);
    assert.equal(twoJudges.cellDestinations?.judge, undefined);
    // Judge Orrick III now sits where his father, who left in 2003, once did.
    assert.equal(fatherOfTheJudge.cellDestinations?.judge, undefined);
    assert.equal(otherMiddleName.cellDestinations?.judge, undefined);
    assert.equal(ownCourt.cells.suit, 'Not reported');
  });
});
