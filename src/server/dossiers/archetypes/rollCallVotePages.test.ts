import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { officialVoteUrl } from '../rollCallVotes.ts';
import { buildBillVotes } from './billVotes.ts';
import { transformMemberVotes } from './memberVotes.ts';

const roll = (vote_id: string, vote_day: string, row: Record<string, unknown> = {}) => ({
  vote_id, vote_day, question: 'On Passage', result: 'Passed', bill_id: '119-hr-1', conflict_count: 0n, yea: 218n, nay: 214n, not_voting: 0n, ...row,
});

describe('roll-call votes on a bill page', () => {
  const rows = [
    roll('119-house-1-145', '2025-05-22', {
      party_totals: [
        { party: 'Republican', 'yea-total': 215n, 'nay-total': 2n },
        { party: 'Democratic', 'yea-total': 0n, 'nay-total': 212n },
        { party: 'Independent', 'yea-total': 0n, 'nay-total': 0n },
      ],
    }),
    roll('119-senate-1-372', '2025-07-01', { question: 'On Passage of the Bill', vote_title: 'H.R. 1, As Amended', result: 'Bill Passed', yea: null, tie_breaker_by_whom: 'Vice President', tie_breaker_vote: 'Yea' }),
    roll('119-senate-1-371', '2025-07-01'),
  ];

  it('lists votes newest first and links each to its chamber', () => {
    const { table, stat } = buildBillVotes(rows, { state: 'complete', count: 3 });
    assert.deepEqual(table?.rows.map((r) => r.id), ['119-senate-1-372', '119-senate-1-371', '119-house-1-145']);
    assert.equal(stat.value, '3');
    assert.equal(table?.rows[0].cellSubtext?.title, 'H.R. 1, As Amended');
    assert.equal(table?.rows[0].cellSubtext?.result, 'Vice President broke the tie, voting yes');
    assert.equal(table?.rows[2].cellSubtext?.result, 'Republicans 215 to 2 · Democrats 0 to 212');
    assert.equal(officialVoteUrl('119-house-1-145', '2025-05-22'), 'https://clerk.house.gov/Votes/2025145');
    assert.equal(
      officialVoteUrl('119-senate-1-7', '2025-01-20'),
      'https://www.senate.gov/legislative/LIS/roll_call_votes/vote1191/vote_119_1_00007.htm'
    );
  });

  it('never shows a missing count as zero', () => {
    const { table } = buildBillVotes(rows, { state: 'complete', count: 3 });
    assert.equal(table?.rows[0].cells.yes, 'Not reported');
  });

  it('tells no votes from votes that are not covered or could not be read', () => {
    assert.equal(buildBillVotes([], { state: 'confirmed_empty' }).stat.value, 'None');
    assert.equal(buildBillVotes([], { state: 'not_covered', reason: 'Too old' }).stat.value, 'Not covered');
    assert.equal(buildBillVotes([], { state: 'failed', reason: 'Down' }).stat.value, 'Couldn’t load');
  });

  it('says when sources disagree on the bill', () => {
    const disputed = buildBillVotes([roll('108-senate-1-225', '2003-06-12', { conflict_count: 1n })], { state: 'complete', count: 1 });
    assert.match(disputed.table?.scopeNote ?? '', /disagree/);
  });
});

describe('voting record of a member', () => {
  const position = (vote_id: string, position_normalized: string | null, printed: string) => ({
    bioguide_id: 'P000197', vote_id, position_normalized, position: printed,
  });
  const rolls = [
    roll('118-house-1-20', '2023-01-09'),
    roll('119-house-1-2', '2025-01-03', { question: 'Election of the Speaker', bill_id: null, result: 'Johnson' }),
    roll('119-house-1-145', '2025-05-22'),
    roll('119-house-1-146', '2025-05-22', { conflict_count: 1n }),
  ];
  const { stats, table, positions } = transformMemberVotes(
    [
      position('118-house-1-20', 'yea', 'Aye'),
      position('119-house-1-145', 'nay', 'Nay'),
      position('119-house-1-2', null, 'Jeffries'),
      position('119-house-1-146', 'not_voting', 'Not Voting'),
    ],
    rolls
  );
  const stat = (label: string) => stats.find((x) => x.label === label);

  it('counts yes, no and missed votes', () => {
    // The vote for Speaker names a person, so it is neither a yes nor a no
    assert.deepEqual(positions, { yes: 1, no: 1, missed: 1 });
  });

  it('orders by the day of the vote and puts positions in plain words', () => {
    assert.deepEqual(table.rows.map((r) => r.cells.position), ['Did not vote', 'No', 'Voted for Jeffries', 'Yes']);
    assert.equal(table.rows[1].cells.date, '2025-05-22');
  });

  it('waits for enough votes before it gives a share for a new Congress', () => {
    const old = Array.from({ length: 50 }, (_, i) => position(`119-house-1-${200 + i}`, i < 5 ? 'not_voting' : 'yea', 'Yea'));
    const { stats: shown } = transformMemberVotes([...old, position('120-house-1-2', 'not_voting', 'Not Voting')], rolls);
    const missed = shown.find((x) => x.label.startsWith('Missed in'));
    assert.deepEqual([missed?.label, missed?.value], ['Missed in the 119th Congress', '10.0%']);
    assert.match(missed?.plainNote ?? '', /too few votes in the 120th Congress/);
  });

  it('counts missed votes over all votes and over the latest Congress', () => {
    assert.equal(stat('Roll calls')?.scopeNote, '2023–2025');
    assert.equal(stat('Missed votes')?.value, '25.0%');
    assert.equal(stat('Missed in the 119th Congress')?.value, '33.3%');
  });

  it('links a vote to its bill only when the sources agree', () => {
    assert.deepEqual(table.rows[1].cellDestinations?.bill, { kind: 'archetype', archetype: 'bill-diff', key: '119-hr-1' });
    assert.deepEqual(table.rows[0].cellDestinations, { title: { kind: 'archetype', archetype: 'roll-call-vote', key: '119-house-1-146' } });
  });

  it('says where the record starts when a member has no votes in it', () => {
    const none = transformMemberVotes([], rolls);
    assert.deepEqual(none.stats, []);
    assert.match(none.table.coverage?.state === 'confirmed_empty' ? none.table.coverage.reason ?? '' : '', /House votes since 2023/);
  });
});
