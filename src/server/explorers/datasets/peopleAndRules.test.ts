import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { GraphEdgeRecord } from '../../../types/graph.ts';
import type { Person } from '../../directory.ts';
import type { RefspecAgencyRow } from '../../graph/graphTypes.ts';
import { filterSortPaginateExplorerRows } from '../explorerCore.ts';
import { createMemberSeatLookup } from '../../memberSeatLookup.ts';
import { transformInsiderLinkRows } from './ownershipInterlocksExplorer.ts';
import { groupSourceStatements, transformSourceConflictRows } from './preFlaggedConflictsExplorer.ts';
import { transformRevolvingDoorExplorerRows } from './revolvingDoorExplorer.ts';
import { resolveOiraAgency } from '../../oiraAgencies.ts';
import { transformOiraReviewExplorerRows } from './rulemakingExplorer.ts';
import {
  transformExecutiveTradeExplorerRows,
  transformHouseTradeExplorerRows,
  transformSenateTradeExplorerRows,
} from './threeBranchTradingExplorer.ts';

function member(bioguide: string, name: string, chamber: string, state: string, district: number | null, start: string, end: string): Person {
  return { id: `person:${bioguide}`, bioguide, name, role: 'legislator', candidate: '', asOf: '', names: [], terms: [{ chamber, state, district, party: '', start, end }] };
}

const PEOPLE = {
  byId: new Map(
    [
      member('W000238', 'Daniel Webster', 'Senate', 'MA', null, '1845-03-04', '1850-07-22'),
      member('W000806', 'Daniel Webster', 'House', 'FL', 11, '2023-01-03', '2027-01-03'),
      member('C000640', 'Mac Collins', 'House', 'GA', 8, '1993-01-05', '2005-01-03'),
      member('C001129', 'Mike Collins', 'House', 'GA', 10, '2023-01-03', '2027-01-03'),
      member('B001327', 'Rob Bresnahan', 'House', 'PA', 8, '2025-01-03', '2027-01-03'),
      member('M001208', 'Lucy McBath', 'House', 'GA', 6, '2025-01-03', '2027-01-03'),
      member('P000197', 'Nancy Pelosi', 'House', 'CA', 12, '2021-01-03', '2023-01-03'),
      member('L000551', 'Barbara Lee', 'House', 'CA', 12, '2023-01-03', '2025-01-03'),
      member('S001217', 'Rick Scott', 'Senate', 'FL', null, '2019-01-08', '2031-01-03'),
      member('S001184', 'Tim Scott', 'Senate', 'SC', null, '2013-01-02', '2029-01-03'),
      member('T000278', 'Tommy Tuberville', 'Senate', 'AL', null, '2021-01-03', '2027-01-03'),
      member('H001079', 'Cindy Hyde-Smith', 'Senate', 'MS', null, '2018-04-09', '2027-01-03'),
    ].map((p) => [p.id, p])
  ),
};

describe('trades link to the member who held the seat', () => {
  const house = createMemberSeatLookup({ people: PEOPLE }, 'House');
  const houseLink = (filer_name_raw: string, state_district_raw: string, signed_date_raw: string, traded = '12/15/2025') => {
    const [row] = transformHouseTradeExplorerRows(
      [{ transaction_id: 't', report_id: 'r', transaction_date_raw: traded, action_raw: 'P' }],
      [{ report_id: 'r', filer_name_raw, state_district_raw, signed_date_raw }],
      house
    );
    const dest = row.cellDestinations?.filer;
    return dest?.kind === 'archetype' ? dest.key : undefined;
  };

  it('House: uses state, district and date, so namesakes and nicknames resolve correctly', () => {
    assert.equal(houseLink('Hon. Daniel Webster', 'FL11', '01/10/2026'), 'W000806');
    assert.equal(houseLink('Hon. Michael A. Collins', 'GA10', '01/10/2026'), 'C001129');
    assert.equal(houseLink('Hon. Robert P. Bresnahan', 'PA08', '01/10/2026'), 'B001327');
  });

  it('House: gives no link when the seat holder has another name, and falls back to the trade date', () => {
    assert.equal(houseLink('Hon. Richard Dean Dr McCormick', 'GA06', '09/17/2025'), undefined);
    assert.equal(houseLink('Hon. Nancy Pelosi', 'CA12', '01/12/2023', '12/20/2022'), 'P000197');
  });

  it('Senate: matches the surname among serving senators and lets the first name split a tie', () => {
    const senate = createMemberSeatLookup({ people: PEOPLE }, 'Senate');
    const link = (first_name: string, last_name: string) => {
      const [row] = transformSenateTradeExplorerRows(
        [{ report_id: 'r', row_number: 1, transaction_date: '2025-06-01', asset_name: 'X', transaction_type: 'Purchase' }],
        [{ report_id: 'r', first_name, last_name, report_date: '2025-07-01' }],
        senate
      );
      const dest = row.cellDestinations?.senator;
      return dest?.kind === 'archetype' ? dest.key : undefined;
    };
    assert.equal(link('Thomas H', 'Tuberville'), 'T000278');
    assert.equal(link('Rick', 'Scott'), 'S001217');
    assert.equal(link('Tina', 'Smith'), undefined);
  });

  it('sorts trades by real date and puts impossible dates last', () => {
    const trade = (transaction_id: string, transaction_date_raw: string) => ({ transaction_id, transaction_date_raw, action_raw: 'S', amount_raw: '$1,001 - $15,000', amount_lower_usd: 1001 });
    const signedLate = { ...trade('late', '08/26/2026'), report_id: 'r' };
    const reports = [{ report_id: 'r', signed_date_raw: '08/20/2026' }];
    const rows = transformHouseTradeExplorerRows([trade('dec', '12/31/2025'), trade('typo', '04/07/2220'), signedLate, trade('jan', '01/15/2026')], reports);
    const order = ['h-tx-jan', 'h-tx-dec', 'h-tx-typo', 'h-tx-late'];
    assert.deepEqual(rows.map((r) => r.id), order);
    assert.deepEqual(filterSortPaginateExplorerRows(rows, { sort: 'date', dir: 'desc' }).pageRows.map((r) => r.id), order);
    assert.equal(rows[2].cells.date, '04/07/2220 (as filed)');
    // Dated after the day the report was signed, so it cannot be right.
    assert.equal(rows[3].cells.date, '08/26/2026 (as filed)');
  });

  it('does not guess the agency of an executive official', () => {
    const [row] = transformExecutiveTradeExplorerRows(
      [{ transaction_id: 't', filing_id: 'f', form_type: '278e', description_raw: 'Bond fund', transaction_type_raw: 'sale', transaction_date_raw: '02/23/2023', source_url: 'https://example.gov/a.pdf' }],
      [{ filing_id: 'f', official_name: 'Pat Harris', position_raw: 'President of the Board', agency_raw: '' }]
    );
    assert.equal(row.cells.agency, 'Not reported');
    assert.equal(row.cellHrefs?.official.label, 'Open the filed disclosure (OGE Form 278e)');
  });
});

describe('OIRA agencies', () => {
  const agency = (slug: string, name: string, short_name: string): RefspecAgencyRow => ({
    resource_iri: `urn:${slug}`, fr_id: slug, slug, name, short_name, parent: '', regulations_gov_codes: [short_name], current_successors: [],
  });
  const agencies = [
    agency('farm-service-agency', 'Farm Service Agency', 'FSA'),
    agency('special-trustee', 'Special Trustee for American Indians Office', 'OST'),
    agency('transportation-statistics', 'Transportation Statistics Bureau', 'BTS'),
    agency('fish-and-wildlife', 'Fish and Wildlife Service', 'FWS'),
    agency('forest-service', 'Forest Service', ''),
  ];
  const key = (code: string, name: string) => {
    const dest = resolveOiraAgency(agencies, code, name);
    return dest?.kind === 'archetype' ? dest.key : undefined;
  };

  it('links only when the code and the name lead to the same agency', () => {
    assert.equal(key('FSA', 'Farm Service Agency'), 'urn:farm-service-agency');
    assert.equal(key('FWS', 'United States Fish and Wildlife Service'), 'urn:fish-and-wildlife');
    assert.equal(key('FS', 'Forest Service'), 'urn:forest-service');
    assert.equal(key('FSA', 'Office of Federal Student Aid'), undefined);
    assert.equal(key('OST', 'Office of the Secretary'), undefined);
    assert.equal(key('BTS', 'Directorate of Border and Transportation Security'), undefined);
  });

  it('shows the review status, computes elapsed open days with numeric sort, and filters by status and stage', () => {
    const review = (
      title: string,
      review_status: string,
      review_days: number | null,
      received_date: string,
      stage = 'Final Rule'
    ) => ({
      title, review_status, review_days, stage, agency_name: 'Forest Service', received_date,
    });
    const rows = transformOiraReviewExplorerRows(
      [
        review('Open 14d', 'Under Review', null, '2026-12-01', 'Proposed Rule'),
        review('Open 120d', 'Under Review', null, '2026-08-17', 'Final Rule'),
        review('Open undated', 'Under Review', null, '', 'Final Rule'),
        review('Same day', 'Concluded', 0, '2026-12-10', 'Final Rule'),
        review('Finished 9d', 'Concluded', 9, '2026-11-20', 'Final Rule'),
      ],
      agencies,
      '2026-12-15'
    );
    const byTitle = new Map(rows.map((r) => [r.cells.title, r]));
    assert.deepEqual(
      [byTitle.get('Open 14d')?.cells.days, byTitle.get('Open 14d')?.sortValues?.days],
      ['14 (open)', 14]
    );
    assert.deepEqual(
      [byTitle.get('Open 120d')?.cells.days, byTitle.get('Open 120d')?.sortValues?.days],
      ['120 (open)', 120]
    );
    assert.deepEqual(
      [byTitle.get('Open undated')?.cells.days, byTitle.get('Open undated')?.sortValues?.days],
      ['Still open', '']
    );
    assert.deepEqual(
      [byTitle.get('Same day')?.cells.days, byTitle.get('Same day')?.sortValues?.days],
      ['0', 0]
    );
    assert.deepEqual(
      filterSortPaginateExplorerRows(rows, { sort: 'days', dir: 'desc' }).pageRows.map((r) => r.cells.title),
      ['Open 120d', 'Open 14d', 'Finished 9d', 'Same day', 'Open undated']
    );
    assert.deepEqual(
      filterSortPaginateExplorerRows(rows, { sort: 'days', dir: 'asc' }).pageRows.map((r) => r.cells.title),
      ['Same day', 'Finished 9d', 'Open 14d', 'Open 120d', 'Open undated']
    );
    assert.deepEqual(
      filterSortPaginateExplorerRows(rows, { filter: 'Status: Under Review' }).pageRows.map((r) => r.cells.title),
      ['Open 14d', 'Open 120d', 'Open undated']
    );
    assert.deepEqual(
      filterSortPaginateExplorerRows(rows, { filter: 'Stage: Proposed Rule' }).pageRows.map((r) => r.cells.title),
      ['Open 14d']
    );
  });
});

describe('relationship tables', () => {
  const edge = (over: Partial<GraphEdgeRecord>): GraphEdgeRecord => ({
    key: `${over.subjectId}|${over.relationshipType}|${over.objectId}`, relationshipType: 'director_of', subjectId: 'person:1', subjectLabel: 'Jane Roe', subjectKind: 'person',
    objectId: 'org:1', objectLabel: 'Alpha Corp', objectKind: 'organization', isCurrent: true, conflict: false, sourceCatalog: 'spicyentities', ...over,
  });

  it('keeps every insider link and puts those on more than one board first', () => {
    const many = Array.from({ length: 2600 }, (_, i) => edge({ relationshipType: 'ten_percent_owner_of', subjectId: `org:f${i % 3}`, subjectLabel: `Fund ${i % 3}`, objectId: `org:x${i}`, objectLabel: `Company ${i}` }));
    const rows = transformInsiderLinkRows([...many, edge({}), edge({ objectId: 'org:2', objectLabel: 'Beta Inc.' }), edge({ subjectId: 'person:2', subjectLabel: 'One Seat' })]);
    assert.equal(rows.length, 2603);
    assert.deepEqual(rows.slice(0, 2).map((r) => [r.cells.subject, r.cells.object, r.cells.others]), [
      ['Jane Roe', 'Alpha Corp', 'Beta Inc.'],
      ['Jane Roe', 'Beta Inc.', 'Alpha Corp'],
    ]);
  });

  it('keeps every witness and does not pass off a stand-in date as a hearing date', () => {
    const witness = (n: number, validFrom: string) => edge({ relationshipType: 'testified_representing', subjectId: `person:w${n}`, validFrom });
    const edges = [witness(1, '2007-01-01'), witness(2, '2026-11-22'), witness(3, '2026-11-20'), ...Array.from({ length: 2600 }, (_, i) => witness(i + 10, '1999-05-04'))];
    const precision = new Map([[edges[0].key, 'unknown'], [edges[1].key, 'unknown']]);
    const rows = transformRevolvingDoorExplorerRows(edges, 'witnesses', undefined, precision);
    assert.equal(rows.length, 2603);
    assert.equal(rows[0].cells.date, '2026-11-20');
    assert.equal(rows[1].cells.date, 'Around 2007');
    assert.equal(rows[rows.length - 1].cells.date, 'Not reported');
    assert.equal(rows[0].cells.role, 'Not reported');
  });

  it('joins registered lobbying firm names and links onto former federal officials', () => {
    const former = edge({ relationshipType: 'former_official_of', subjectId: 'person:f1', objectId: 'org:hhs', objectLabel: 'HHS', validFrom: '2024-01-15' });
    const firmsByPerson = new Map([
      ['person:f1', [{ id: 'org:firm1', name: 'Acme Lobbying LLP' }, { id: 'org:firm2', name: 'Beacon Advisors' }, { id: 'org:firm3', name: 'Third Firm' }]],
    ]);
    const rows = transformRevolvingDoorExplorerRows([former], 'former', undefined, new Map(), firmsByPerson);
    assert.equal(rows[0].cells.firm, 'Acme Lobbying LLP; Beacon Advisors (+1 more)');
    assert.deepEqual(rows[0].cellDestinations?.firm, { kind: 'archetype', archetype: 'corporate-family', key: 'org:firm1' });
  });

  it('shows what each source says about a disputed link, and only disputed links', () => {
    const disputed = edge({ relationshipType: 'principal_campaign_committee', conflict: true });
    const period = (asserted_by: string, through: string) => ({
      relationship_key: disputed.key, asserted_by, episode_ordinal: 0n, date_precision: 'year',
      valid_from: new Date('2009-01-01'), valid_through: new Date(through),
    });
    const statements = groupSourceStatements([period('fec:committee-master', '2020-12-31'), period('fec:candidate-master', '2024-12-31')]);
    const rows = transformSourceConflictRows([disputed, edge({ relationshipType: 'former_official_of', subjectId: 'person:9' })], statements);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].cells.sourceA, 'FEC candidate file: 2009 to 2024');
    assert.equal(rows[0].cells.sourceB, 'FEC committee file: 2009 to 2020');
    assert.equal(rows[0].cells.diff, 'End date differs (2024 vs 2020)');
  });
});
