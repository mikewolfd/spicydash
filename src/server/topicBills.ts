import { escapeRegExp } from '../utils/civicPrimitives.ts';
import type { BillAggregate, BillsSnapshotCache, TopicBill } from './crsTopicData.ts';
import type { TopicTerm } from './topicDirectory.ts';

/** Below this share of labeled bills, a Congress's count for a subject is far too low to compare. */
const RELIABLE_SHARE = 0.5;

export interface SubjectBills {
  aggregate?: BillAggregate;
  /** Bills with no detailed subject yet whose title names the subject, newest first. */
  titleMatches: TopicBill[];
  /** Counts of both kinds together. */
  byCongress: Map<number, number>;
  /** First Congress whose bills mostly carry detailed subjects. */
  firstLabeledCongress: number;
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
  const aggregate = [...new Set([...term.billSubjects, ...term.subjectTags])]
    .map((s) => bills.bySubject.get(s.toLowerCase()))
    .filter((a) => a !== undefined)
    .sort((a, b) => b.totalBills - a.totalBills)[0];
  const words = [...new Set(term.billSubjects)].map(escapeRegExp);
  const inTitle = words.length > 0 ? new RegExp(`\\b(?:${words.join('|')})\\b`, 'i') : null;
  const titleMatches = inTitle ? bills.unlabeledRecentBills.filter((b) => inTitle.test(b.title)) : [];
  const byCongress = new Map(aggregate?.byCongress);
  for (const { congress } of titleMatches) byCongress.set(congress, (byCongress.get(congress) ?? 0) + 1);

  const shareOf = (congress: number): number => {
    const counts = bills.subjectCoverage.get(congress);
    return counts && counts.total > 0 ? counts.labeled / counts.total : 0;
  };
  const labeled = [...bills.subjectCoverage.keys()].filter((c) => shareOf(c) >= RELIABLE_SHARE);
  const currentShare = shareOf(bills.currentCongress);
  return {
    aggregate,
    titleMatches: titleMatches.sort((a, b) => b.latestActionDate.localeCompare(a.latestActionDate)),
    byCongress,
    firstLabeledCongress: labeled.length > 0 ? Math.min(...labeled) : bills.currentCongress,
    weakCurrentShare: currentShare < RELIABLE_SHARE ? currentShare : undefined,
  };
}
