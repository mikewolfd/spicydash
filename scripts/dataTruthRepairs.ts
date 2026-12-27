/**
 * Cases on the very records where a page once disagreed with the source. The sample records of
 * dataTruthCases.ts did not have these faults, so only these records can show that they came back.
 */
import { asText, day, distinct, listed, type SourceView, type TruthCase } from './truthCase.ts';
import type { SourceRow } from './sourceTables.ts';
import { pageOfFact } from '../src/utils/officialRecordLinks.ts';

/** A Coast Guard docket that once linked to a missing page. Its rule number, 1625-AA00, stands for thousands of safety zones. */
const SHARED_NUMBER_DOCKET = 'USCG-2024-0318';

/** Peoria Citizens Committee for Economic Opportunity, which corrected a return that said $0. */
const AMENDING_NONPROFIT = '376058636';

/** The judges in active service on each court, by the name of the court, from the history of their service. */
export async function listJudgesInService(source: SourceView): Promise<Map<string, Set<string>>> {
  // The entities release is older than the court history, so it can lack the newest judge.
  const listedJudges = await source.select(
    'projected_relationships',
    ['relationship_key', 'relationship_type', 'is_current'],
    (r) => r.relationship_type === 'judge_of' && r.is_current === true,
    'spicyentities'
  );
  const benches = new Set(listedJudges.map((r) => asText(r.relationship_key)));
  const last = new Map<string, SourceRow>();
  for (const r of await source.rows('fjc_service_terms', ['nid', 'service_ordinal', 'court_label_id', 'senior_status_date', 'termination_date'])) {
    const seat = `fjc:${asText(r.nid)}|judge_of|fjc_court_label:${asText(r.court_label_id).split(':').at(-1)}`;
    const known = last.get(seat);
    if (benches.has(seat) && (!known || Number(r.service_ordinal) >= Number(known.service_ordinal))) last.set(seat, r);
  }
  const names = new Map((await source.rows('fjc_courts', ['court_label_id', 'court_name_raw'])).map((r) => [asText(r.court_label_id), asText(r.court_name_raw)]));
  const inService = new Map<string, Set<string>>();
  for (const r of last.values()) {
    if (r.senior_status_date || r.termination_date) continue;
    const court = names.get(asText(r.court_label_id)) ?? '';
    inService.set(court, (inService.get(court) ?? new Set()).add(asText(r.nid)));
  }
  return inService;
}

export const REPAIRED_CASES: TruthCase[] = [
  {
    covers: 'court',
    what: 'Ninth Circuit judges in active service',
    shown: async (site) => {
      const judges = await site.connections('court', 'ca9', 'judge_of');
      return judges && { kind: 'figure', text: String(distinct(judges.filter((e) => e.isCurrent).map((e) => e.subjectId))) };
    },
    truth: async (source) => {
      const judges = await listJudgesInService(source);
      return [...judges].find(([court]) => /court of appeals.*\bninth circuit/i.test(court))?.[1].size ?? NaN;
    },
  },
  {
    covers: 'docket',
    what: 'a rule number that many rules share is not a link',
    shown: async (site) => {
      const fact = (await site.record('docket', SHARED_NUMBER_DOCKET))?.identifiers.find((i) => i.label === 'Rule number (RIN)');
      return fact ? { kind: 'text', text: `${fact.value} ${(pageOfFact(fact, 'docket')?.kind ?? 'none') === 'none' ? 'not linked' : 'linked'}` } : null;
    },
    truth: async (source) => {
      const [docket] = await source.select('dockets', ['docket_id', 'rin'], (r) => r.docket_id === SHARED_NUMBER_DOCKET);
      const rin = asText(docket?.rin);
      const documents = await source.select('federal_register_documents', ['regulation_id_numbers'], (r) => listed(r.regulation_id_numbers).includes(rin.toLowerCase()));
      return `${rin} ${documents.length >= 60 ? 'not linked' : 'linked'}`;
    },
  },
  {
    covers: 'nonprofit',
    what: 'years with no income, after amended returns',
    shown: async (site) => {
      const years = (await site.record('nonprofit', AMENDING_NONPROFIT))?.tables.find((t) => t.id === 'nonprofit-years');
      return years ? { kind: 'text', text: `${years.rows.length} years, ${years.rows.filter((r) => /^\$0$/.test(asText(r.cells.revenue))).length} with $0` } : null;
    },
    truth: async (source) => {
      const rows = await source.select('irs990_filings', ['ein', 'filing_id', 'amended_raw', 'tax_period_end', 'revenue_usd'], (r) => asText(r.ein) === AMENDING_NONPROFIT);
      // The IRS writes the year in digits 1 to 4 and the day of the year in digits 6 to 8.
      const rank = (r: SourceRow) => `${/^(?:x|1|true)$/i.test(asText(r.amended_raw)) ? 1 : 0}${asText(r.filing_id).replace(/^(\d{4})\d/, '$1')}`;
      const best = new Map<string, SourceRow>();
      for (const r of rows) {
        const known = best.get(day(r.tax_period_end));
        if (!known || rank(r) > rank(known)) best.set(day(r.tax_period_end), r);
      }
      return `${best.size} years, ${[...best.values()].filter((r) => Number(r.revenue_usd) === 0).length} with $0`;
    },
  },
];
