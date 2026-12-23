import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MemberVoteIndexBuilder } from './memberVoteIndex.ts';

const row = (bioguide_id: string | null, vote_id: string, position: string | null, position_normalized: string | null) => ({
  bioguide_id, vote_id, position, position_normalized,
});

describe('index of votes by member', () => {
  const builder = new MemberVoteIndexBuilder(6);
  const first = [
    row('P000197', '118-house-1-20', 'Aye', 'yea'),
    row('J000294', '118-house-1-20', 'No', 'nay'),
    row(null, '118-house-1-20', 'No', 'nay'),
  ];
  const second = [
    row('J000294', '119-house-1-2', 'Jeffries', null),
    row('P000197', '119-house-1-2', null, null),
    row('P000197', '119-house-1-145', 'Aye', 'yea'),
  ];
  builder.add(first);
  builder.add(second);
  const index = builder.build();

  it('returns every row of one member unchanged, across row groups', () => {
    assert.deepEqual(index.votesOf('P000197'), [first[0], second[1], second[2]]);
    assert.deepEqual(index.votesOf('J000294'), [first[1], second[0]]);
  });

  it('finds a member whatever the case of the ID, and nothing for an unknown one', () => {
    assert.equal(index.votesOf(' p000197 ').length, 3);
    assert.deepEqual(index.votesOf('X000000'), []);
  });
});
