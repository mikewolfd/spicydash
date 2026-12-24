import { getStableDashboardTitle } from '../data/dashboardDirectory.ts';
import { isDefinedRecordType } from '../data/recordDefinitions.ts';
import type {
  CrsTopicsIndexPayload,
  InsightDashboard,
  LiveActivityItem,
  NextQuestionLink,
  TopicLens,
} from '../types/entities.ts';
import { formatOrdinal, truncateText } from './civicPrimitives.ts';
import { getDashboardNextQuestions } from './dashboardNextQuestions.ts';
import { buildDestinationHref } from './destinationModel.ts';
import { normalizeSearchText } from './searchMatching.ts';

const QUESTION_COUNT = 3;

/** Questions for any page, used only to fill up to three when a page has too few of its own. */
const GENERAL_QUESTIONS: readonly NextQuestionLink[] = [
  {
    question: 'Which policy areas have the most bills this Congress?',
    href: '#/topics',
    hint: 'Compare bill counts for every official policy area.',
  },
  {
    question: 'What federal rules, orders, or filings happened recently?',
    href: '#/activity',
    hint: 'Read the latest dated records.',
  },
  {
    question: 'Who lobbied Congress or paid for outside election ads?',
    href: '#/dashboard/lobbying-and-outside-spending',
    hint: 'See lobbying reports and outside spending.',
  },
  {
    question: 'How much does the federal government spend and borrow?',
    href: '#/dashboard/federal-budget',
    hint: 'See spending, revenue and debt.',
  },
];

/** Keeps a page's own questions first and fills the rest, never linking to the page itself. */
export function withGeneralQuestions(
  own: NextQuestionLink[],
  currentHref?: string
): NextQuestionLink[] {
  const seen = new Set<string>(currentHref ? [currentHref] : []);
  const out: NextQuestionLink[] = [];
  for (const item of [...own, ...GENERAL_QUESTIONS]) {
    if (out.length >= QUESTION_COUNT) break;
    if (seen.has(item.href)) continue;
    seen.add(item.href);
    out.push(item);
  }
  return out;
}

function topicQuestion(topic: { id: string; name: string }): NextQuestionLink {
  return {
    question: `What is happening in ${topic.name}?`,
    href: `#/topic/${encodeURIComponent(topic.id)}`,
    hint: 'See bill trends, busiest committees and lobbying.',
  };
}

/** Follow-ups from what a search found. */
export function buildSearchNextQuestions(
  matchingTopics: TopicLens[],
  matchingInsights: InsightDashboard[]
): NextQuestionLink[] {
  return withGeneralQuestions([
    ...matchingTopics.slice(0, 2).map(topicQuestion),
    ...(matchingInsights[0] ? getDashboardNextQuestions(matchingInsights[0].id) : []),
  ]);
}

const HOME_QUESTIONS: readonly { insightId: string; question: string }[] = [
  { insightId: 'federal-budget', question: 'How much does the federal government spend and borrow?' },
  { insightId: 'federal-rulemaking', question: 'Which federal rules are under review right now?' },
  { insightId: 'lobbying-and-outside-spending', question: 'Who lobbied Congress or paid for outside election ads?' },
];

/** Home questions, each answered in part by the current figure from its dashboard. */
export function buildHomeNextQuestions(
  insights: InsightDashboard[],
  topicsIndex: CrsTopicsIndexPayload | null
): NextQuestionLink[] {
  const own: NextQuestionLink[] = [];
  const busiest = topicsIndex?.topCurrentCongress[0];
  if (busiest) {
    own.push({
      question: 'Which policy areas have the most bills this Congress?',
      href: '#/topics',
      hint: `${busiest.name} leads so far, with ${busiest.currentCongressBills.toLocaleString('en-US')} bills in the ${formatOrdinal(busiest.currentCongress)} Congress.`,
    });
  }
  for (const { insightId, question } of HOME_QUESTIONS) {
    const headline = insights
      .find((i) => i.id === insightId && i.dataSource === 'live')
      ?.cardHeadline.trim();
    if (headline) {
      own.push({ question, href: `#/dashboard/${encodeURIComponent(insightId)}`, hint: headline });
    }
  }
  return withGeneralQuestions(own, '#/');
}

/** Follow-ups from the newest items on the Recent activity page. */
export function buildActivityNextQuestions(items: LiveActivityItem[]): NextQuestionLink[] {
  const records: NextQuestionLink[] = [];
  const dashboards: NextQuestionLink[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    // Only for items that name a person, company or agency; an order or bill is its own page already
    const isActor =
      item.targetArchetype !== undefined &&
      !isDefinedRecordType(item.targetArchetype) &&
      !['executive-order', 'bill-diff', 'federal-rule', 'court-case', 'hearing-video'].includes(item.targetArchetype);
    if (isActor && item.targetArchetype && item.targetKey && item.entityName.trim()) {
      const href = buildDestinationHref({
        kind: 'archetype',
        archetype: item.targetArchetype,
        key: item.targetKey,
      });
      if (href && !seen.has(href)) {
        seen.add(href);
        records.push({
          question: `What else is on record for ${item.entityName.trim()}?`,
          href,
          hint: 'Open the full public record.',
        });
      }
    }
    if (item.targetInsightId && !seen.has(item.targetInsightId)) {
      seen.add(item.targetInsightId);
      dashboards.push({
        question: `What is the bigger picture behind “${truncateText(item.title, 70)}”?`,
        href: `#/dashboard/${encodeURIComponent(item.targetInsightId)}`,
        hint: `See ${getStableDashboardTitle(item.targetInsightId)}.`,
      });
    }
  }
  return withGeneralQuestions(
    [...dashboards.slice(0, 1), ...records.slice(0, 1), ...dashboards.slice(1, 2)],
    '#/activity'
  );
}

const IGNORED_NAME_WORDS = new Set([
  'and', 'the', 'for', 'of', 'in', 'to', 'insight', 'dashboard', 'dashboards', 'topic', 'topics', 'entity', 'page', 'federal',
]);

function nameWords(text: string): string[] {
  return normalizeSearchText(text)
    .split(' ')
    .filter((word) => word.length >= 3 && !IGNORED_NAME_WORDS.has(word));
}

/** Two words that differ only in their ending, such as "drug" and "drugs". */
function sameStem(a: string, b: string): boolean {
  if (a === b) return true;
  const shared = Math.min(a.length, b.length);
  return shared >= 4 && a.slice(0, shared) === b.slice(0, shared);
}

/** Dashboards and topics whose names share words with a missing address, closest first. */
export function findCloseMatches(
  missingName: string,
  insights: InsightDashboard[],
  topics: TopicLens[]
): NextQuestionLink[] {
  const wanted = nameWords(missingName);
  if (wanted.length === 0) return [];
  const score = (title: string, keywords: string[]) => {
    const titleWords = nameWords(title);
    const keywordWords = nameWords(keywords.join(' '));
    return wanted.reduce((sum, word) => {
      if (titleWords.some((t) => sameStem(t, word))) return sum + 2;
      return keywordWords.some((k) => sameStem(k, word)) ? sum + 1 : sum;
    }, 0);
  };
  return [
    ...topics.map((topic) => ({
      score: score(topic.name, topic.keywords),
      link: { question: topic.name, href: `#/topic/${encodeURIComponent(topic.id)}`, hint: 'Policy topic' },
    })),
    ...insights.map((insight) => ({
      score: score(insight.title, insight.searchKeywords),
      link: {
        question: insight.title,
        href: `#/dashboard/${encodeURIComponent(insight.id)}`,
        hint: insight.cardSummary,
      },
    })),
  ]
    .filter((candidate) => candidate.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, QUESTION_COUNT)
    .map((candidate) => candidate.link);
}
