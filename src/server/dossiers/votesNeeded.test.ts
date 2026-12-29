import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeVotesNeeded } from './rollCallVotes.ts';

test('a majority that lost gets its reason, and no other vote does', () => {
  const vote = (question: string, result: string, yea: number, nay: number, majority_requirement = '') =>
    describeVotesNeeded({ question, result, yea, nay, majority_requirement });
  assert.equal(vote('On Motion to Suspend the Rules and Pass', 'Failed', 250, 160), 'needed two-thirds');
  assert.equal(vote('Passage, Objections of the President to the Contrary Notwithstanding', 'Failed', 247, 178), 'needed two-thirds');
  assert.equal(vote('On Motion to Suspend the Rules and Pass', 'Passed', 390, 10), '');
  assert.equal(vote('On Motion to Suspend the Rules and Pass', 'Failed', 150, 260), '');
  assert.equal(vote('On Overriding the Veto', 'Veto Sustained', 57, 43), 'needed two-thirds');
  assert.equal(vote('On the Resolution of Ratification', 'Resolution of Ratification Rejected', 61, 38, '2/3'), 'needed two-thirds');
  assert.equal(vote('On the Cloture Motion', 'Cloture Motion Rejected', 52, 47, '3/5'), 'needed three-fifths');
  assert.equal(vote('On Motion to Refer the Veto Message', 'Failed', 210, 200), '');
  assert.equal(vote('On Cloture on the Veto Override', 'Cloture Motion Rejected', 55, 45), '');
  assert.equal(vote('On Motion to Waive Budget Act Re: Veto Message', 'Failed', 55, 45), '');
  assert.equal(vote('On the Motion to Proceed to Override the Veto', 'Failed', 55, 45), '');
  assert.equal(vote('On Passage', 'Failed', 214, 212), '');
});
