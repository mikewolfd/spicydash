import { asString } from '../utils/civicPrimitives.ts';
import { compareVotesNewestFirst } from './dossiers/rollCallVotes.ts';

/** Plain words for the stages the bill records use. */
const STAGE_LABELS: Readonly<Record<string, string>> = {
  introduced: 'Introduced',
  committee: 'In committee',
  calendared: 'Waiting for a floor vote',
  passed_chamber: 'Passed one chamber',
  other_chamber: 'Before the second chamber',
  passed_both: 'Passed both chambers',
  conference: 'In conference',
  cleared: 'Finished in Congress',
  presented: 'Sent to the President',
  law: 'Became law',
  vetoed: 'Vetoed',
  failed: 'Failed a vote',
  // The two below are worked out here, not in the bill records.
  held_by_vote: 'A vote to take it up failed',
  postponed: 'Postponed indefinitely',
};

export function formatBillStage(stage: string): string {
  return STAGE_LABELS[stage] ?? 'Stage not reported';
}

const NOT_MOVING = new Set(['', 'introduced', 'committee', 'law', 'failed', 'vetoed', 'held_by_vote', 'postponed']);

/** Past committee and still able to go on. A simple resolution is finished once its own chamber agrees to it. */
export const isStillMoving = ({ stage, billType }: { stage: string; billType: string }): boolean =>
  !NOT_MOVING.has(stage) && !/^[hs]res$/i.test(billType);

/** Stages in which a bill waits for the floor. The records keep them after a vote to go on has failed. */
const WAITING_STAGES = new Set(['calendared', 'other_chamber']);

const FAILED_STEP =
  /\bmotion to (?:proceed|discharge)\b.*\brejected\b|\bcloture\b.*\bnot invoked\b/i;
const POSTPONED = /^indefinitely postponed\b/i;
/** Votes on whether to go on with a bill, not on the bill itself. */
const STEP_QUESTION = /\b(?:motion to proceed|motion to discharge|cloture)\b/i;
const NOT_AGREED = /\b(?:rejected|not agreed to|failed|not invoked)\b/i;

/** The day of a failed vote to go on with each bill, when no later vote of that kind succeeded. */
export function findFailedSteps(voteRows: Iterable<Record<string, unknown>>): Map<string, string> {
  const newest = new Map<string, Record<string, unknown>>();
  for (const vote of voteRows) {
    const billId = asString(vote.bill_id).trim();
    if (!billId || !STEP_QUESTION.test(asString(vote.question))) continue;
    const known = newest.get(billId);
    if (!known || compareVotesNewestFirst(vote, known) < 0) newest.set(billId, vote);
  }
  return new Map(
    [...newest].flatMap(([billId, vote]): [string, string][] =>
      NOT_AGREED.test(asString(vote.result)) ? [[billId, asString(vote.vote_day).slice(0, 10)]] : []
    )
  );
}

/**
 * The stage after checking it against newer evidence. A bill stays "on the calendar" in the
 * records after the chamber votes not to take it up, which would read as still waiting.
 */
export function checkBillStage(
  bill: { stage: string; latestActionText: string; latestActionDate: string },
  failedStepDay = ''
): { stage: string; date: string } {
  const { stage, latestActionText: text, latestActionDate: date } = bill;
  if (!WAITING_STAGES.has(stage)) return { stage, date };
  if (POSTPONED.test(text)) return { stage: 'postponed', date };
  if (FAILED_STEP.test(text) || failedStepDay) {
    return { stage: 'held_by_vote', date: failedStepDay > date ? failedStepDay : date };
  }
  return { stage, date };
}
