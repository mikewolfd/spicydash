import type { LiveActivityItem } from '../../../types/entities.ts';
import { asOptionalNumber, asString as str } from '../../../utils/civicPrimitives.ts';
import {
  compareVotesNewestFirst,
  describeVoteQuestion,
  officialVoteUrl,
  parseVoteId,
  ROLL_CALL_COLUMNS,
} from '../../dossiers/rollCallVotes.ts';
import {
  clipActivityText,
  parseStrictIsoDate,
  type ActivityStreamDefinition,
} from '../activityHelpers.ts';

const VOTES_SHOWN = 8;
/** Votes that decide a bill or a nomination. Most others settle procedure. */
const DECIDING_VOTE_RE = /\b(?:passage|pass|agreeing to the resolution|concurring|nomination|conference report|veto)\b/i;

/** The newest votes that decided something, each with its result and count. */
export function transformRollCallActivityRows(
  rows: Record<string, unknown>[],
  maxIsoDate?: string
): LiveActivityItem[] {
  const items: LiveActivityItem[] = [];
  const seen = new Set<string>();
  for (const vote of [...rows].sort(compareVotesNewestFirst)) {
    if (items.length >= VOTES_SHOWN) break;
    const voteId = str(vote.vote_id);
    const ref = parseVoteId(voteId);
    const date = parseStrictIsoDate(vote.vote_day, maxIsoDate);
    const { question, detail } = describeVoteQuestion(vote);
    if (!ref || !date || seen.has(voteId) || !DECIDING_VOTE_RE.test(question)) continue;
    seen.add(voteId);
    const [yes, no] = [asOptionalNumber(vote.yea), asOptionalNumber(vote.nay)];
    const count = yes !== null && no !== null ? `${yes} to ${no}` : '';
    const billId = str(vote.bill_id);
    const url = officialVoteUrl(voteId, date);
    items.push({
      id: `vote-${voteId}`,
      date,
      branch: 'legislative',
      stream: 'legislation',
      title: clipActivityText(detail || question, 112),
      entityName: ref.chamber,
      entitySubtitle: `${ref.chamber} vote ${ref.roll}`,
      outcome: [str(vote.result), count].filter(Boolean).join(', '),
      tone: 'neutral',
      plainDetail: [`${ref.chamber} vote`, detail ? question : ''].filter(Boolean).join(' · '),
      stafferCitation: `${ref.chamber} roll call ${ref.roll} | ${date}`,
      ddkTable: 'roll_call_votes',
      targetArchetype: billId ? 'bill-diff' : undefined,
      targetKey: billId || undefined,
      externalUrl: url ?? undefined,
      externalLabel: url ? `${ref.chamber} vote record` : undefined,
    });
  }
  return items;
}

export const rollCallVotesStream: ActivityStreamDefinition = {
  id: 'roll-call-votes',
  sourceName: 'House and Senate votes',
  table: 'roll_call_votes',
  columns: [...ROLL_CALL_COLUMNS, 'yea', 'nay'],
  newestBy: 'vote_day',
  maxRows: 1_000,
  transform: transformRollCallActivityRows,
};
