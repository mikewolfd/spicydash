import type { LiveArchetypeDossier } from '../types/entities.ts';
import { truncateText } from './civicPrimitives.ts';

/** A question written for the reader, with what heads the window and what the records leave out. */
export interface AskAiStarter {
  heading: string;
  question: string;
  note: string;
}

export const ASK_COMMENTS_LABEL = 'Ask AI who commented';

const HEADING = 'Ask AI about public comments';
const LIMITS =
  'Most comments include the text typed in the comment box, but few include the text of attached files. Some agencies, such as the FCC and the SEC, take comments on their own sites.';
const WHAT_TO_FIND = 'Which organizations commented, what did they ask for, and what were the main reasons for and against?';
const MOST_TITLE = 160;

const RIN = /^\d{4}-[A-Z]{2}\d{2}$/i;

/** For a policy topic, where the reader may not have a rule in mind yet. */
export function commentStarterOfTopic(name: string): AskAiStarter {
  return {
    heading: HEADING,
    question: `Which federal rules on the subject “${name}” drew the most public comments in the past 12 months? Take the one with the most. ${WHAT_TO_FIND}`,
    note: `Have one rule in mind? Put its name in the question instead. ${LIMITS}`,
  };
}

type CommentedRecord = Pick<LiveArchetypeDossier, 'archetype' | 'key' | 'title' | 'stats'>;

/** For the page of a rule or a docket. Undefined on other pages, and where we know of no comments. */
export function commentStarterOfRecord({ archetype, key, title, stats }: CommentedRecord): AskAiStarter | undefined {
  const name = `“${truncateText(title, MOST_TITLE, '…')}”`;
  let record: string;
  if (archetype === 'docket') {
    if (!stats.some(({ label }) => label === 'Public comments')) return undefined;
    record = `docket ${key}, ${name}`;
  } else if (archetype === 'federal-rule') {
    record = `the federal rule ${name} (${RIN.test(key) ? 'RIN' : 'Federal Register document'} ${key})`;
  } else {
    return undefined;
  }
  return { heading: HEADING, question: `Who commented on ${record}? ${WHAT_TO_FIND}`, note: LIMITS };
}
