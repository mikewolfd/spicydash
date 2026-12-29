import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { listPublicLaws } from '../server/publish/publicLaws.ts';
import { parseStructuredQuery } from './searchQuery.ts';
import type { SeatHeld } from './searchRanking.ts';
import { answer, type SearchName } from './siteSearch.ts';
import { parseStateSearch } from './stateSearch.ts';

const member = (title: string, seat?: SeatHeld): SearchName => ({
  match: {
    archetype: 'member-of-congress', archetypeLabel: 'Member of Congress', engineGroup: 'people', catalog: 'spicyentities',
    key: title, title, subtitle: '', rank: { currentlyServing: Boolean(seat), seat },
  },
});

const NAMES: SearchName[] = [
  member('Ann Senator', { chamber: 'Senate', state: 'TX', district: null }),
  member('Bo Second', { chamber: 'House', state: 'TX', district: 2 }),
  member('Cy First', { chamber: 'House', state: 'TX', district: 1 }),
  member('Di Elsewhere', { chamber: 'Senate', state: 'OH', district: null }),
  member('Ed Former'),
  {
    match: {
      archetype: 'corporate-family', archetypeLabel: 'Company', engineGroup: 'organizations', catalog: 'spicyentities',
      key: 'org:ti', title: 'Texas Instruments', subtitle: '',
    },
  },
];
const titles = (query: string) => answer(query, NAMES).map((m) => m.title);

describe('search by state', () => {
  it('leads with the state and its senators, and still lists everything with that name', () => {
    assert.deepEqual(titles('Texas'), ['Texas', 'Ann Senator', 'Texas Instruments', 'Cy First', 'Bo Second']);
  });

  it('lists the lawmakers asked for', () => {
    for (const query of ['Ohio senator', 'senators from Ohio', 'OH senators', 'U.S. senators for Ohio']) {
      assert.deepEqual(titles(query), ['Di Elsewhere', 'Ohio'], query);
    }
    assert.deepEqual(titles('Texas representatives'), ['Cy First', 'Bo Second', 'Texas']);
  });

  it('finds who represents a district', () => {
    assert.deepEqual(titles('TX-02').slice(1, 2), ['Bo Second']);
  });

  it('qualifies seats from an ended Congress while the new member list is missing', () => {
    const oldNames: SearchName[] = [
      member('Ann Senator', { chamber: 'Senate', state: 'TX', district: null, fromEndedCongress: 119 }),
      member('Bo Second', { chamber: 'House', state: 'TX', district: 2, fromEndedCongress: 119 }),
    ];
    assert.equal(answer('TX-02', oldNames)[1]?.matchReason, 'Represented the 2nd district of Texas in the 119th Congress');
    assert.equal(answer('Texas senators', oldNames)[0]?.matchReason, 'Senator from Texas in the 119th Congress');
  });

  it('leaves other names alone', () => {
    for (const query of ['Texas Instruments', 'ok', 'in', 'senator', 'house', 'Kansas City']) {
      assert.equal(parseStateSearch(query), null, query);
    }
  });
});

describe('bill numbers as people write them', () => {
  it('reads a Congress before or after the number', () => {
    for (const query of ['119-hr-1', '119 hr 1', '119th Congress H.R. 1', 'H.R. 1 (119th Congress)', 'hr 1 119th']) {
      const { kind, canonical } = parseStructuredQuery(query);
      assert.deepEqual([kind, canonical], ['bill_key', '119-hr-1'], query);
    }
    assert.equal(parseStructuredQuery('119 S.J.Res. 197').canonical, '119-sjres-197');
  });

  it('keeps other numbers apart', () => {
    assert.equal(parseStructuredQuery('HR 1119').kind, 'bill_number');
    assert.equal(parseStructuredQuery('S000148').kind, 'bioguide');
    assert.equal(parseStructuredQuery('42 USC 1395').kind, 'usc');
    assert.equal(parseStructuredQuery('P.L. 119-21').kind, 'public_law');
  });
});

it('keeps private laws out of the public law numbers', () => {
  const laws = listPublicLaws([
    { law_number: '119-21', law_type: 'Public Law', bill_id: '119-hr-1', title: 'An Act' },
    { law_number: '119-1', law_type: 'Private Law', bill_id: '119-hr-9', title: 'Relief' },
  ]);
  assert.deepEqual(laws, { '119-21': { billId: '119-hr-1', title: 'An Act' } });
});
