import type { LiveActivityItem } from '../../../types/entities.ts';
import { asOptionalNumber, asString as str, billWithCongress } from '../../../utils/civicPrimitives.ts';
import {
  compareVotesNewestFirst,
  describeVotesNeeded,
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
const DECIDING_VOTE_RE = /\b(?:passage|pass|agreeing to the resolution|concur|concurring|nomination|conference report|veto)\b/i;
/** Votes on whether to go on with a debate, even when they name the deciding vote that would follow. */
const PROCEDURAL_VOTE_RE = /\b(?:cloture|motion to (?:proceed|table|recommit|adjourn))\b/i;
/** Votes whose question changes what the result means: a failed override doesn't mean that the bill failed. */
const SPECIAL_VOTE_RE = /veto|objections of the president|concur|conference report/i;
/** "S. 4668, as amended" and "Motion to Concur ... to S. 1353" name a bill without saying what it does. */
const BARE_BILL_RE = /^(?:(?:motion|house|senate|amendments?|message|to|the|in|and|on|concur|accompany|with|re:?)\s+)*(?:H\.?\s?R|S|[HS]\.?\s?(?:J|Con)?\.?\s?Res)\.?\s?\d+(?:,?\s+as amended)?\.?$/i;

/** Senate votes often give only a bill's number. Another vote on the same bill can hold its name. */
function billNames(rows: Record<string, unknown>[]): Map<string, string> {
  const names = new Map<string, string>();
  for (const row of rows) {
    const billId = str(row.bill_id);
    const name = str(row.vote_desc);
    if (billId && name && !BARE_BILL_RE.test(name) && /\bAct\b|\bresolution\b/i.test(name)) names.set(billId, name);
  }
  return names;
}

/** "of T.X." is how the Senate prints a nominee's home state. */
const withoutQuestionLabel = (text: string): string => text.replace(/^(?:Confirmation|Nomination):\s+/i, '');
const withoutStateInitials = (text: string): string => text.replace(/,? of (?:the )?[A-Z]\.\s?[A-Z]\.(?=,|\s|$)/g, '');

/** The newest votes that decided something, each with its result and count. */
export function transformRollCallActivityRows(
  rows: Record<string, unknown>[],
  maxIsoDate?: string
): LiveActivityItem[] {
  const items: LiveActivityItem[] = [];
  const seen = new Set<string>();
  const names = billNames(rows);
  for (const vote of [...rows].sort(compareVotesNewestFirst)) {
    if (items.length >= VOTES_SHOWN) break;
    const voteId = str(vote.vote_id);
    const ref = parseVoteId(voteId);
    const date = parseStrictIsoDate(vote.vote_day, maxIsoDate);
    const { question, detail } = describeVoteQuestion(vote);
    if (PROCEDURAL_VOTE_RE.test(`${question} ${detail}`)) continue;
    if (!ref || !date || seen.has(voteId) || !DECIDING_VOTE_RE.test(`${question} ${detail}`)) continue;
    const billId = str(vote.bill_id);
    const subject = detail || question;
    const title = BARE_BILL_RE.test(subject) || /^on the motion$/i.test(question) ? names.get(billId) : subject;
    // A number alone tells a reader nothing, so a vote that cannot be named is left out
    if (!title) continue;
    seen.add(voteId);
    const [yes, no] = [asOptionalNumber(vote.yea), asOptionalNumber(vote.nay)];
    const needed = describeVotesNeeded(vote);
    const count = yes !== null && no !== null ? `${yes} to ${no}${needed && ` (${needed})`}` : '';
    const outcome = [str(vote.result), count].filter(Boolean).join(', ');
    const url = officialVoteUrl(voteId, date);
    items.push({
      id: `vote-${voteId}`,
      date,
      branch: 'legislative',
      stream: 'legislation',
      title: clipActivityText(withoutQuestionLabel(withoutStateInitials(title)), 112),
      entityName: ref.chamber,
      entitySubtitle: `${ref.chamber} vote ${ref.roll}`,
      outcome,
      tone: 'neutral',
      plainDetail: [`${ref.chamber} vote`, detail && (!outcome || SPECIAL_VOTE_RE.test(question)) ? question : '', outcome].filter(Boolean).join(' · '),
      stafferCitation: `${ref.chamber} roll call ${ref.roll} | ${date}`,
      ddkTable: 'roll_call_votes',
      targetArchetype: 'roll-call-vote',
      targetKey: voteId,
      ...(billId && !asOptionalNumber(vote.conflict_count) ? { relatedRecord: { archetype: 'bill-diff', key: billId, label: billWithCongress(billId) } } : {}),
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
  columns: [...ROLL_CALL_COLUMNS, 'yea', 'nay', 'majority_requirement'],
  newestBy: 'vote_day',
  // The table is not in date order, so the newest votes are found only by reading all of it
  maxRows: 100_000,
  hardCap: 100_000,
  transform: transformRollCallActivityRows,
};
