import { escapeRegExp } from '../utils/civicPrimitives.ts';
import type { BillAggregate, BillsSnapshotCache, TopicBill } from './crsTopicData.ts';
import type { TopicTerm } from './topicDirectory.ts';

/** Below this share of labeled bills, a Congress's count for a subject is far too low to compare. */
const RELIABLE_SHARE = 0.5;

/**
 * Congress replaced its list of bill subjects with the 111th Congress. A subject that jumps
 * at that point had another name before it, so its earlier counts are not a trend.
 */
const CURRENT_LIST_FROM = 111;
const RENAMED_SHARE = 0.1;

export interface SubjectBills {
  aggregate?: BillAggregate;
  /** Bills with no detailed subject yet whose title names the subject, newest first. */
  titleMatches: TopicBill[];
  /** Counts of both kinds together. */
  byCongress: Map<number, number>;
  /** First Congress whose bills mostly carry detailed subjects. */
  firstLabeledCongress: number;
  /** Congress used this name on bills only until it replaced its list. */
  isRetired: boolean;
  /** Share of the current Congress's bills with detailed subjects, when it is too low to rely on. */
  weakCurrentShare?: number;
}

/**
 * The bills of one detailed subject. Congress adds these subjects months after a bill is
 * introduced, so newer bills are also matched by title. Only names that Congress itself
 * uses are looked for: "Lead" is a rule subject, and half of all titles hold that word.
 */
export function collectSubjectBills(
  bills: Pick<
    BillsSnapshotCache,
    'bySubject' | 'subjectCoverage' | 'unlabeledRecentBills' | 'currentCongress'
  >,
  term: Pick<TopicTerm, 'billSubjects' | 'subjectTags'>
): SubjectBills {
  // Bills can carry a name that the published list of bill subjects lacks, such as "Income tax".
  const used = [...new Set([...term.billSubjects, ...term.subjectTags])]
    .flatMap((name) => {
      const found = bills.bySubject.get(name.toLowerCase());
      return found ? [{ name, found }] : [];
    })
    .sort((a, b) => b.found.totalBills - a.found.totalBills);
  const aggregate = used[0]?.found;
  const words = [...new Set([...term.billSubjects, ...used.map((u) => u.name)])].map(escapeRegExp);
  const inTitle = words.length > 0 ? new RegExp(`\\b(?:${words.join('|')})\\b`, 'i') : null;
  const titleMatches = inTitle ? bills.unlabeledRecentBills.filter((b) => inTitle.test(b.title)) : [];
  const byCongress = new Map(aggregate?.byCongress);
  for (const { congress } of titleMatches) byCongress.set(congress, (byCongress.get(congress) ?? 0) + 1);

  const shareOf = (congress: number): number => {
    const counts = bills.subjectCoverage.get(congress);
    return counts && counts.total > 0 ? counts.labeled / counts.total : 0;
  };
  const labeled = [...bills.subjectCoverage.keys()].filter((c) => shareOf(c) >= RELIABLE_SHARE);
  const firstLabeled = labeled.length > 0 ? Math.min(...labeled) : bills.currentCongress;
  const before = byCongress.get(CURRENT_LIST_FROM - 1) ?? 0;
  const wasRenamed = before < (byCongress.get(CURRENT_LIST_FROM) ?? 0) * RENAMED_SHARE;
  const labeledIn = [...(aggregate?.byCongress.keys() ?? [])];
  const isRetired = labeledIn.length > 0 && labeledIn.every((c) => c < CURRENT_LIST_FROM);
  const currentShare = shareOf(bills.currentCongress);
  return {
    aggregate,
    titleMatches: titleMatches.sort((a, b) => b.latestActionDate.localeCompare(a.latestActionDate)),
    byCongress,
    firstLabeledCongress: wasRenamed ? Math.max(firstLabeled, CURRENT_LIST_FROM) : firstLabeled,
    isRetired,
    weakCurrentShare: currentShare < RELIABLE_SHARE ? currentShare : undefined,
  };
}
