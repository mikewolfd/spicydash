import type { DataTableRow } from '../../types/visualizations.ts';
import { asString as s, truncateText as clip } from '../../utils/civicPrimitives.ts';
import type { RawDossierRow } from './dossierHelpers.ts';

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

/** The cells every table of votes shares: date, chamber, question (linked to the official page), result. */
export function sharedVoteCells(vote: RawDossierRow): Pick<DataTableRow, 'cells' | 'cellSubtext' | 'cellHrefs'> {
  const voteId = s(vote.vote_id);
  const ref = parseVoteId(voteId);
  const { question, detail } = describeVoteQuestion(vote);
  const url = officialVoteUrl(voteId, s(vote.vote_day));
  return {
    cells: {
      date: s(vote.vote_day) || 'Not reported',
      chamber: ref?.chamber ?? 'Not reported',
      title: question,
      result: s(vote.result) || 'Not reported',
    },
    ...(detail ? { cellSubtext: { title: detail } } : {}),
    ...(url && ref
      ? {
          cellHrefs: {
            title: { url, label: `Open ${ref.chamber} vote ${ref.roll}`, external: true },
          },
        }
      : {}),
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
