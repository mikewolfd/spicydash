import { asString } from '../utils/civicPrimitives.ts';
import { describeEndedCongress, hasCongressEnded } from '../utils/congressCalendar.ts';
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

/** A bill in one of these stages has not passed both chambers. Later ones can still be signed after the Congress ends. */
const DIES_WITH_CONGRESS = new Set(['introduced', 'committee', 'calendared', 'passed_chamber', 'other_chamber', 'conference', 'failed']);
/** Other kinds of resolution never become law. */
const CAN_BECOME_LAW = new Set(['hr', 's', 'hjres', 'sjres']);
/** Stages are not reliable in the records of earlier Congresses. */
const FIRST_WITH_STAGES = 108;

/** Action wording showing a bill already reached or passed both chambers, even if `stage` lags. */
const BEYOND_CHAMBERS_TEXT =
  /\b(?:became (?:public|private) law|signed by (?:the )?president|presented to (?:the )?president|cleared for (?:the )?white house|enacted|vetoed)\b/i;

/** Says that a bill can no longer pass, once its Congress is over. Empty when that isn't certain. */
export function describeDeadBill(
  bill: { congress: number; type: string; stage: string; signedDate?: string; latestActionText?: string },
  today?: string
): string {
  const { congress, type, stage, signedDate, latestActionText } = bill;
  if (congress < FIRST_WITH_STAGES || !hasCongressEnded(congress, today)) return '';
  if (!CAN_BECOME_LAW.has(type) || !DIES_WITH_CONGRESS.has(stage)) return '';
  if (signedDate?.trim() || (latestActionText && BEYOND_CHAMBERS_TEXT.test(latestActionText))) return '';
  return `It did not become law in ${describeEndedCongress(congress)}, so it would have to be introduced again.`;
}
