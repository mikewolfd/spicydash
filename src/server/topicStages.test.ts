import assert from 'node:assert/strict';
import test from 'node:test';
import { checkBillStage, describeDeadBill, findFailedSteps } from './topicStages.ts';

import { isStillMoving } from './topicStages.ts';

const bill = (stage: string, latestActionText: string) => ({ stage, latestActionText, latestActionDate: '2026-07-16' });
const stageOf = (stage: string, text: string, day?: string) => checkBillStage(bill(stage, text), day).stage;

test('a bill that the Senate voted not to take up is not waiting for a vote', () => {
  for (const text of [
    'Motion to proceed to consideration of measure rejected in Senate by Yea-Nay Vote. 46 - 50. Record Vote Number: 199.',
    'Motion to proceed to consideration of measure rejected in Senate by Voice Vote.',
    'Cloture on the motion to proceed to the measure not invoked in Senate by Yea-Nay Vote. 52 - 47.',
    'Upon reconsideration, cloture on the motion to proceed to the measure not invoked in Senate by Yea-Nay Vote. 53 - 43.',
  ]) assert.equal(stageOf('calendared', text), 'held_by_vote', text);
  assert.equal(stageOf('calendared', 'Indefinitely postponed by Senate by Unanimous Consent.'), 'postponed');
  assert.equal(stageOf('calendared', 'Placed on Senate Legislative Calendar.'), 'calendared');
  assert.equal(stageOf('law', 'Cloture not invoked'), 'law');
});

test('a bill that failed, or a resolution that is done, is not still moving', () => {
  const moves = (stage: string, billType = 'hr') => isStillMoving({ stage, billType });
  for (const stage of ['', 'introduced', 'committee', 'law', 'failed', 'vetoed', 'held_by_vote', 'postponed']) assert.ok(!moves(stage), stage);
  assert.ok(moves('calendared') && moves('passed_house') && moves('passed_house', 'hjres'));
  assert.ok(!moves('passed_house', 'hres') && !moves('calendared', 'SRES'));
});

test('the vote table counts when the bill record is behind', () => {
  const vote = (vote_id: string, vote_day: string, result: string, question = 'On Cloture on the Motion to Proceed') =>
    ({ bill_id: '119-s-1', vote_id, vote_day, result, question });
  const failed = findFailedSteps([vote('119-senate-2-9', '2026-12-20', 'Cloture Motion Rejected'), vote('119-senate-2-1', '2026-01-02', 'Cloture Motion Agreed to')]);
  assert.deepEqual([...failed], [['119-s-1', '2026-12-20']]);
  assert.deepEqual(checkBillStage(bill('calendared', 'Placed on calendar.'), failed.get('119-s-1')), { stage: 'held_by_vote', date: '2026-12-20' });
  const later = findFailedSteps([vote('119-senate-2-9', '2026-12-20', 'Cloture Motion Agreed to'), vote('119-senate-2-1', '2026-01-02', 'Cloture Motion Rejected')]);
  assert.equal(later.size, 0);
  assert.equal(findFailedSteps([vote('119-senate-2-9', '2026-12-20', 'Amendment Rejected', 'On the Amendment')]).size, 0);
});

test('a bill that had not passed both chambers ends with its Congress', () => {
  const note = (stage: string, today = '2027-01-03', type = 'hr', congress = 119) => describeDeadBill({ congress, type, stage }, today);
  assert.equal(note('committee'), 'It did not become law in the 119th Congress, which ended on Jan 3, 2027, so it would have to be introduced again.');
  assert.equal(note('committee', '2027-01-02'), '');
  // The President can still sign these, a simple resolution never becomes law, and an unknown stage proves nothing.
  for (const stage of ['passed_both', 'cleared', 'presented', 'law', '']) assert.equal(note(stage), '', stage);
  assert.equal(note('committee', '2027-01-03', 'hres'), '');
  assert.equal(note('committee', '2027-01-03', 'hr', 101), '');
  // Stale stages must fail closed when signed date or latest action text shows passage or enactment.
  assert.equal(describeDeadBill({ congress: 119, type: 'hr', stage: 'committee', signedDate: '2027-01-02' }, '2027-01-03'), '');
  assert.equal(describeDeadBill({ congress: 119, type: 'hr', stage: 'passed_chamber', latestActionText: 'Presented to President.' }, '2027-01-03'), '');
  assert.equal(describeDeadBill({ congress: 119, type: 'hr', stage: 'committee', latestActionText: 'Became Public Law No: 119-50.' }, '2027-01-03'), '');
});
