import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mapMemberSearchRows } from './extendedSearchMappers.ts';

describe('mapMemberSearchRows', () => {
  it('reads real spicygov.members top-level name columns', () => {
    const rows = [
      {
        bioguide_id: 'S000148',
        name_official_full: 'Charles E. Schumer',
        name_first: 'Charles',
        name_last: 'Schumer',
        first_term_start: '1981-01-03',
        last_term_end: '2029-01-03',
      },
      {
        bioguide_id: 'P000197',
        name_official_full: '',
        name_first: 'Nancy',
        name_last: 'Pelosi',
        first_term_start: '1987-06-02',
        last_term_end: '2027-01-03',
      },
    ];

    const mapped = mapMemberSearchRows(rows);
    assert.equal(mapped.length, 2);
    assert.deepEqual(mapped[0], {
      bioguideId: 'S000148',
      name: 'Charles E. Schumer',
      start: '1981',
      end: '2029',
      searchText: 's000148 charles e. schumer',
    });
    assert.deepEqual(mapped[1], {
      bioguideId: 'P000197',
      name: 'Nancy Pelosi',
      start: '1987',
      end: '2027',
      searchText: 'p000197 nancy pelosi',
    });
  });

  it('ignores legacy nonexistent official_full/first/last keys', () => {
    const rows = [
      {
        bioguide_id: 'X000001',
        official_full: 'Legacy Name',
        first: 'Legacy',
        last: 'Name',
        first_term_start: '2001-01-03',
        last_term_end: '2003-01-03',
      },
    ];

    const mapped = mapMemberSearchRows(rows);
    assert.equal(mapped.length, 0);
  });
});
