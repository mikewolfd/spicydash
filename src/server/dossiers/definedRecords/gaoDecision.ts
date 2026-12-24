import { asString as s, formatIsoDate } from '../../../utils/civicPrimitives.ts';
import type { LookupTable } from '../../core/lookupFiles.ts';
import { readTextList } from '../../topicRules.ts';
import { stripDossierHtml, type RawDossierRow } from '../dossierHelpers.ts';
import { readKeyedRows } from '../keyedReads.ts';
import { dayOf } from './buildDefinedRecord.ts';
import type { PageSpec } from './pageSpec.ts';

/** One decision can settle several protests. Each number leads to it, and the first names its page. */
const DECISIONS: LookupTable = {
  table: 'gao_decisions',
  keyColumn: 'decision_number',
  columns: ['decision_number', 'b_numbers', 'decision_type', 'title', 'url', 'released_date', 'decided_date', 'decision_status', 'outcome'],
  keysOf: (row) => [...readTextList(row.b_numbers), s(row.decision_number)],
  shape: {
    columns: ['decision_number', 'numbers', 'type', 'title', 'url', 'released', 'decided', 'status', 'outcome'],
    of: (row) => ({
      decision_number: readTextList(row.b_numbers)[0] ?? s(row.decision_number),
      numbers: readTextList(row.b_numbers),
      type: s(row.decision_type),
      title: stripDossierHtml(s(row.title)).replace(/\s*(?:--|—)\s*/g, ': '),
      url: s(row.url),
      released: formatIsoDate(row.released_date),
      decided: formatIsoDate(row.decided_date),
      status: s(row.decision_status),
      outcome: s(row.outcome),
    }),
  },
  onlyFromLookup: true,
};

export const GAO_DECISION_LOOKUPS = [DECISIONS];

const TYPES: Record<string, string> = {
  'Bid Protest Decision': 'Bid protest',
  'Appropriations Decision': 'Decision on federal spending law',
  'Federal Vacancies Violation Letter': 'Letter on an acting official',
  'Antideficiency Act Report': 'Report of overspending',
};
const typeOfDecision = (row: RawDossierRow): string => TYPES[s(row.type)] ?? 'Other legal decision';
const isProtest = (row: RawDossierRow): boolean => s(row.type) === 'Bid Protest Decision';

const OUTCOMES: Record<string, string> = {
  denied: 'GAO sided with the agency',
  sustained: 'GAO sided with the company',
  sustained_in_part: 'GAO sided with the company in part',
  dismissed: 'Dismissed without a ruling',
  denied_in_part_dismissed_in_part: 'GAO sided with the agency, and dismissed part of it',
};
const outcomeOf = (row: RawDossierRow): string => (isProtest(row) ? (OUTCOMES[s(row.outcome)] ?? '') : '');

export const GAO_DECISION: PageSpec = {
  source: DECISIONS,
  read: (key) => readKeyedRows(DECISIONS, [key]),
  role: 'Legal decisions of the Government Accountability Office',
  newestBy: 'released',
  title: ({ key, row }) => (s(row.title) ? `${isProtest(row) ? 'Bid protest: ' : ''}${s(row.title)}` : `GAO decision ${key}`),
  subtitle: [
    { label: 'Number', value: 'decision_number' },
    { label: 'Decided', value: 'decided', as: 'date' },
    { label: 'Outcome', value: outcomeOf },
  ],
  summary: ({ row }) => {
    const [day, status] = [dayOf(row.decided), s(row.status)];
    const about = isProtest(row)
      ? 'A company that loses a federal contract can ask the Government Accountability Office (GAO) to review the award.'
      : 'The Government Accountability Office (GAO) rules on how agencies spend money and follow certain laws.';
    return `${about} ${status ? `Its decision${day ? ` of ${day}` : ''}: “${status}”` : `It decided this one${day ? ` on ${day}` : ''}, and its list does not say how.`}`;
  },
  factsHeading: 'Decision facts',
  facts: [
    { label: 'Type', value: typeOfDecision },
    { label: 'Outcome', value: outcomeOf },
    { label: 'Decided', value: 'decided', as: 'date' },
    { label: 'Released', value: 'released', as: 'date' },
    { label: 'Numbers', value: (row) => readTextList(row.numbers).join(', ') },
  ],
  links: ({ row }) => (s(row.url) ? [{ label: 'Read the decision on GAO.gov', url: s(row.url) }] : []),
  tables: [],
  list: { order: 'Newest decision first', sortBy: 'decided', detail: [{ label: 'Decided', value: 'decided', as: 'date' }, { label: 'Outcome', value: (row) => outcomeOf(row) || typeOfDecision(row) }] },
};
