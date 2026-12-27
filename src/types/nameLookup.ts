/** The answer above the search results: what a name, a code or a citation stands for. */
import type { CivicDestination } from './navigation.ts';

/** How a statement came about. Every answer says which. */
export type EvidenceBasis = 'publisher' | 'reviewed';

interface AnswerBase {
  /** The name of the thing itself. */
  name: string;
  evidence: { basis: EvidenceBasis; detail: string; sourceTable: string };
}

export interface LawAnswer extends AnswerBase {
  kind: 'law';
  /** Other names, as the publisher lists them. */
  otherNames: string[];
  /** Names with another year that the publisher sends here. It does not say whether they are the same law. */
  listedUnder?: string[];
  publicLaw?: string;
  usCode?: string;
  statutesAtLarge?: string;
  page: CivicDestination;
}

export interface AgencyChange {
  /** ISO date. */
  date: string;
  from: string[];
  to: string[];
}

export interface AgencyAnswer extends AnswerBase {
  kind: 'agency';
  shortName?: string;
  /** Oldest first. */
  changes: AgencyChange[];
  page: CivicDestination;
}

export interface RegulationAnswer extends AnswerBase {
  kind: 'regulation';
  citation: string;
  subjects: { label: string; topicId?: string; parts: number }[];
  page: CivicDestination;
}

export interface CodeAnswer extends AnswerBase {
  kind: 'code';
  meanings: { title: string; detail: string }[];
}

export type NameAnswer = LawAnswer | AgencyAnswer | RegulationAnswer | CodeAnswer;

/** One published file: answers by ID, and the IDs for each way to write a name. */
export interface NameAnswerFile {
  answers: Record<string, NameAnswer>;
  ids: Record<string, string[]>;
}
