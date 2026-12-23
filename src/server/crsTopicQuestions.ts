import type { DashboardExploreResponse, NextQuestionLink } from '../types/entities.ts';
import type { DataTableRow } from '../types/visualizations.ts';
import { buildDestinationHref } from '../utils/destinationModel.ts';
import type { TopicIssueTotal } from './crsTopicEvidence.ts';
import { logDegradedRead } from './logger.ts';
import { formatSponsorInSentence } from './sponsorNames.ts';

export interface QuestionTarget {
  insightId: string;
  tab?: string;
  query?: string;
  filter?: string;
}

/** Opens a dashboard table exactly as the reader's link would. */
export type QuestionProbe = (target: QuestionTarget) => Promise<DashboardExploreResponse>;

interface TableQuestion {
  question: string;
  hint: string;
  target: QuestionTarget;
  /** True when a row the reader would see is about what the question asks. */
  answers: (row: DataTableRow) => boolean;
}

export interface TopicQuestionFacts {
  topicName: string;
  issues: readonly Pick<TopicIssueTotal, 'code' | 'title'>[];
  leadOffice?: { name: string; label: string };
  topSponsor?: { key: string; name: string };
  topCommittee?: { key: string; name: string };
  topAgency?: { key: string; name: string };
  parentTopic?: { slug: string; name: string };
  /** True when federal awards are the first dashboard linked to this topic. */
  leadsWithAwards?: boolean;
}

const QUESTIONS_SHOWN = 3;

function buildTableQuestions(facts: TopicQuestionFacts): TableQuestion[] {
  const questions: TableQuestion[] = [];
  const issue = facts.issues[0];
  if (issue) {
    questions.push({
      question: `How much do groups that lobby on “${issue.title}” report spending?`,
      hint: 'Totals from Senate lobbying reports that list this issue.',
      target: { insightId: 'lobbying-and-outside-spending', tab: 'issues', query: issue.code },
      answers: (row) => row.cells.code === issue.code,
    });
  }
  const office = facts.leadOffice;
  if (office) {
    questions.push({
      question: `Which rules has ${office.label} sent to the White House for review?`,
      hint: 'Every review on file, newest first.',
      target: { insightId: 'federal-rulemaking', tab: 'reviews', filter: office.name },
      answers: (row) => row.cells.agency === office.name,
    });
  }
  if (facts.leadsWithAwards) {
    questions.push({
      question: 'Who receives the most federal award money?',
      hint: 'Contracts, grants, and loans from all agencies over the past 12 months, not only this topic.',
      target: { insightId: 'awards-and-leases', tab: 'recipients' },
      answers: (row) => typeof row.sortValues?.total === 'number',
    });
  }
  questions.push({
    question: `How have “${facts.topicName}” bills changed between versions?`,
    hint: 'Sections added, changed, and removed, with the largest changes first.',
    target: { insightId: 'bill-version-changes', tab: 'diffs', filter: facts.topicName },
    answers: (row) => Boolean(row.cellDestinations?.bill),
  });
  return questions;
}

/** These open one record by its published ID, so there is no table to check. */
function buildRecordQuestions(facts: TopicQuestionFacts): NextQuestionLink[] {
  const links: NextQuestionLink[] = [];
  if (facts.topSponsor) {
    links.push({
      question: `What else has ${formatSponsorInSentence(facts.topSponsor.name)} introduced?`,
      href: `#/entity/member-of-congress/${encodeURIComponent(facts.topSponsor.key)}`,
      hint: `The lawmaker who has sponsored the most “${facts.topicName}” bills since the last Congress began.`,
    });
  }
  if (facts.topCommittee) {
    links.push({
      question: `What does the ${facts.topCommittee.name} work on?`,
      href: `#/entity/congressional-committee/${encodeURIComponent(facts.topCommittee.key)}`,
      hint: `The committee that has received the most “${facts.topicName}” bills since the last Congress began.`,
    });
  }
  if (facts.topAgency) {
    links.push({
      question: `What else does the ${facts.topAgency.name} do?`,
      href: `#/entity/federal-agency/${encodeURIComponent(facts.topAgency.key)}`,
      hint: `The agency with the most “${facts.topicName}” rules in the past three years.`,
    });
  }
  if (facts.parentTopic) {
    links.push({
      question: `What is happening in ${facts.parentTopic.name} as a whole?`,
      href: `#/topic/${encodeURIComponent(facts.parentTopic.slug)}`,
      hint: 'The broader policy area.',
    });
  }
  return links;
}

/**
 * Opens each question's target and keeps the question only when the rows a
 * reader would land on answer it. Record links fill any gap.
 */
export async function buildTopicQuestions(
  facts: TopicQuestionFacts,
  probe: QuestionProbe
): Promise<{ questions: NextQuestionLink[]; checkFailed: boolean }> {
  let checkFailed = false;
  const checked = await Promise.all(
    buildTableQuestions(facts).map(async (q): Promise<NextQuestionLink[]> => {
      try {
        const page = await probe(q.target);
        if (page.rows.length === 0 || !page.rows.every(q.answers)) return [];
      } catch (err) {
        logDegradedRead('crsTopicService', `question:${q.target.insightId}`, err);
        checkFailed = true;
        return [];
      }
      const { insightId, ...explorer } = q.target;
      const href = buildDestinationHref({ kind: 'dashboard', insightId, explorer });
      return href ? [{ question: q.question, href, hint: q.hint }] : [];
    })
  );
  return {
    questions: [...checked.flat(), ...buildRecordQuestions(facts)].slice(0, QUESTIONS_SHOWN),
    checkFailed,
  };
}
