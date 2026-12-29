import type { DataTableRow } from '../../types/visualizations.ts';
import { asOptionalNumber, asString as s, truncateText as clip } from '../../utils/civicPrimitives.ts';
import { linkTo, type RawDossierRow } from './dossierHelpers.ts';

const VOTE_ID_RE = /^(\d+)-(house|senate)-(\d+)-(\d+)$/;

export interface VoteReference {
  congress: number;
  chamber: 'House' | 'Senate';
  session: number;
  roll: number;
}

/** Reads "119-house-1-145": Congress, chamber, session of that Congress, and vote number. */
export function parseVoteId(voteId: string): VoteReference | null {
  const m = voteId.match(VOTE_ID_RE);
  return m
    ? {
        congress: Number(m[1]),
        chamber: m[2] === 'house' ? 'House' : 'Senate',
        session: Number(m[3]),
        roll: Number(m[4]),
      }
    : null;
}

/** The chamber's own page for a vote. The House files votes by year, the Senate by session. */
export function officialVoteUrl(voteId: string, voteDay: string): string | null {
  const ref = parseVoteId(voteId);
  if (!ref) return null;
  if (ref.chamber === 'House') {
    const year = voteDay.match(/^\d{4}/)?.[0];
    return year ? `https://clerk.house.gov/Votes/${year}${ref.roll}` : null;
  }
  const { congress, session } = ref;
  return `https://www.senate.gov/legislative/LIS/roll_call_votes/vote${congress}${session}/vote_${congress}_${session}_${String(ref.roll).padStart(5, '0')}.htm`;
}

/** Newest first. Votes on the same day follow their vote number, which rises through a session. */
export function compareVotesNewestFirst(a: RawDossierRow, b: RawDossierRow): number {
  return (
    s(b.vote_day).localeCompare(s(a.vote_day)) ||
    (parseVoteId(s(b.vote_id))?.roll ?? 0) - (parseVoteId(s(a.vote_id))?.roll ?? 0)
  );
}

/** What was put to the vote, with the wording that tells it from other votes on the same bill. */
export function describeVoteQuestion(vote: RawDossierRow): { question: string; detail: string } {
  const question = s(vote.question) || s(vote.vote_question_text) || 'Question not reported';
  const detail = [s(vote.vote_desc), s(vote.vote_title)].find(
    (text) => text && !question.toLowerCase().includes(text.toLowerCase())
  );
  return { question: clip(question, 160), detail: clip(detail ?? '', 220) };
}

/** What the source says that a vote needed. The House's votes often leave it out. */
const LARGER_MAJORITIES: Record<string, string> = { '2/3': 'two-thirds', '3/5': 'three-fifths' };
const TWO_THIRDS_RE = /\bsuspend(?:ing)? the rules\b|\bveto\b|\bobjections of the president\b/i;
/** Votes about a veto message or a rule that a plain majority settles. */
const SIDE_STEP_RE = /\b(?:refer|table|postpone|recommit|adjourn|ordering the previous question|second|cloture|waive|motion to proceed)\b/i;
const LOST_RE = /\b(?:failed|rejected|defeated|veto sustained|not (?:passed|agreed to|invoked|confirmed|ratified))\b/i;

/** "needed two-thirds". Without this a vote of 250 to 160 that failed would look like a mistake. */
export function describeVotesNeeded(vote: RawDossierRow): string {
  const [yes, no] = [asOptionalNumber(vote.yea), asOptionalNumber(vote.nay)];
  if (yes === null || no === null || yes <= no || !LOST_RE.test(s(vote.result))) return '';
  const question = `${s(vote.question)} ${s(vote.vote_question_text)}`;
  const stated = s(vote.majority_requirement);
  const needed = stated ? LARGER_MAJORITIES[stated] : TWO_THIRDS_RE.test(question) && !SIDE_STEP_RE.test(question) ? 'two-thirds' : '';
  return needed ? `needed ${needed}` : '';
}

/** The same, as a line of its own under a result. */
export const votesNeededNote = (vote: RawDossierRow): string => describeVotesNeeded(vote).replace(/^n/, 'N');

/** The cells every table of votes shares: date, chamber, question (linked to the page of the vote), result. */
export function sharedVoteCells(vote: RawDossierRow): Pick<DataTableRow, 'cells' | 'cellSubtext' | 'cellDestinations'> {
  const voteId = s(vote.vote_id);
  const ref = parseVoteId(voteId);
  const { question, detail } = describeVoteQuestion(vote);
  return {
    cells: {
      date: s(vote.vote_day) || 'Not reported',
      chamber: ref?.chamber ?? 'Not reported',
      title: question,
      result: s(vote.result) || 'Not reported',
    },
    ...(detail ? { cellSubtext: { title: detail } } : {}),
    ...(ref ? { cellDestinations: { title: linkTo('roll-call-vote', voteId) } } : {}),
  };
}

/** Columns of roll_call_votes that the pages for bills and members both need. */
export const ROLL_CALL_COLUMNS = [
  'vote_id',
  'vote_day',
  'question',
  'vote_question_text',
  'vote_desc',
  'vote_title',
  'result',
  'bill_id',
  'conflict_count',
];
