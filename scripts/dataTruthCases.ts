/**
 * The figures and links that the data gate (scripts/check-data.ts) compares with the
 * source: at least one for every record type and for the main dashboards.
 *
 * `shown` asks the server's own functions, exactly as the pages do. `truth` computes the
 * same thing from the source tables with scripts/sourceTables.ts and never calls the
 * server's code. When a definition changes on the site, change the `truth` here only
 * after checking the new definition against the source.
 */
import type { InsightDashboard, LiveArchetypeDossier } from '../src/types/entities.ts';
import type { EntityArchetypeId } from '../src/types/navigation.ts';
import type { KeyStat } from '../src/types/visualizations.ts';
import { BOARD_LINK_TYPES, DIRECTORY_LINK_TYPES, isStateCommitteeSeat } from '../src/data/connectionGroups.ts';
import { DASHBOARD_CATALOG } from '../src/data/dashboardCatalog.ts';
import { TOPIC_SUBJECTS } from '../src/server/topicSubjects.ts';
import { isChamberOfCongress } from '../src/utils/organizationNames.ts';
import type { Shown, Truth } from './dataTruth.ts';
import { sampleRecord } from './sampleRecords.ts';
import type { SourceCatalogName, SourceRow } from './sourceTables.ts';

/** The server's answers, one per page however many cases use it. */
export interface SiteView {
  record(archetype: EntityArchetypeId, key: string): Promise<LiveArchetypeDossier | null>;
  dashboard(slug: string): Promise<InsightDashboard>;
  /** Every dashboard of the combined list, and those that failed to build. */
  allDashboards(): Promise<string[]>;
  billSummary(key: string): Promise<string>;
  topicFigure(slug: string, label: RegExp): Promise<Shown | null>;
  recordTableTotal(slug: string, tab?: string): Promise<Shown | null>;
}

/** The source, read without the server's helpers. */
export interface SourceView {
  rows(table: string, columns: string[], catalog?: SourceCatalogName): Promise<SourceRow[]>;
  /** For tables too long to keep: only the rows that `keep` accepts. */
  select(table: string, columns: string[], keep: (row: SourceRow) => boolean, catalog?: SourceCatalogName): Promise<SourceRow[]>;
}

export interface TruthCase {
  /** A record type, or a dashboard slug. */
  covers: string;
  what: string;
  shown(site: SiteView): Promise<Shown | null>;
  truth(source: SourceView): Promise<Truth>;
}

const asText = (v: unknown): string => (v == null ? '' : String(v).trim());
const day = (v: unknown): string => (v instanceof Date ? v.toISOString() : asText(v)).slice(0, 10);
/** A date as the site prints it ("Dec 21, 2026" or "2026-12-21"), as YYYY-MM-DD; other text stays as it is. */
export function printedDay(shown: string): string {
  const time = Date.parse(`${shown} UTC`);
  return Number.isNaN(time) ? shown : new Date(time).toISOString().slice(0, 10);
}
const latest = (days: string[]): string => days.filter(Boolean).sort().at(-1) ?? '';
const distinct = (values: string[]): number => new Set(values.filter(Boolean)).size;

/** A list column in lower case; the files store plain values or `{ element }` items. */
const listed = (v: unknown): string[] =>
  (Array.isArray(v) ? v : []).map((item: unknown) =>
    asText(item && typeof item === 'object' && 'element' in item ? item.element : item).toLowerCase()
  );
/** The subjects named in topicSubjects.ts, in lower case. */
const chosenSubjects = (list: 'register' | 'gao'): string[] => [
  ...new Set(Object.values(TOPIC_SUBJECTS).flatMap((s) => s[list].map((name) => name.toLowerCase()))),
];

/** Those of `subjects` that at least one row carries. */
async function findUsedSubjects(source: SourceView, table: string, columns: string[], subjects: string[]): Promise<string[]> {
  const used = new Set<string>();
  await source.select(table, columns, (row) => {
    for (const column of columns) for (const subject of listed(row[column])) used.add(subject);
    return false;
  });
  return subjects.filter((s) => used.has(s));
}

function figure(stats: KeyStat[] | undefined, label: string | RegExp): Shown | null {
  const stat = stats?.find((s) => (typeof label === 'string' ? s.label === label : label.test(s.label)));
  return stat ? { kind: 'figure', text: stat.value, numericValue: stat.numericValue } : null;
}

const recordFigure = (archetype: EntityArchetypeId, label: string | RegExp) => async (site: SiteView) =>
  figure((await site.record(archetype, sampleRecord(archetype).key))?.stats, label);

const dashboardFigure = (slug: string, label: string | RegExp) => async (site: SiteView) =>
  figure((await site.dashboard(slug)).stats, label);

/** The outside links of a record page that start with `prefix`. */
const recordLinks = (archetype: EntityArchetypeId, prefix: string) => async (site: SiteView): Promise<Shown | null> => {
  const record = await site.record(archetype, sampleRecord(archetype).key);
  return record ? { kind: 'list', items: (record.externalLinks ?? []).map((l) => l.url).filter((url) => url.startsWith(prefix)) } : null;
};

/** A fact at the top of a record page. */
const recordFact = (archetype: EntityArchetypeId, label: string, read = (value: string) => value) => async (site: SiteView): Promise<Shown | null> => {
  const fact = (await site.record(archetype, sampleRecord(archetype).key))?.identifiers.find((i) => i.label === label);
  return fact ? { kind: 'text', text: read(fact.value) } : null;
};

/** The record types that named facts link to. */
const linkedFacts = (archetype: EntityArchetypeId, labels: readonly string[]) => async (site: SiteView): Promise<Shown | null> => {
  const record = await site.record(archetype, sampleRecord(archetype).key);
  if (!record) return null;
  const facts = labels.map((label) => record.identifiers.find((i) => i.label === label)?.destination);
  return { kind: 'list', items: facts.flatMap((link) => (link?.kind === 'archetype' ? [link.archetype] : [])) };
};

const tableLength = (archetype: EntityArchetypeId, tableId: string) => async (site: SiteView): Promise<Shown | null> => {
  const table = (await site.record(archetype, sampleRecord(archetype).key))?.tables.find((t) => t.id === tableId);
  return table ? { kind: 'figure', text: String(table.rows.length), numericValue: table.rows.length } : null;
};

/** Record keys that one table of a record page links to. */
const tableLinkKeys = (archetype: EntityArchetypeId, tableId: string, column: string) => async (site: SiteView): Promise<Shown | null> => {
  const table = (await site.record(archetype, sampleRecord(archetype).key))?.tables.find((t) => t.id === tableId);
  if (!table) return null;
  return {
    kind: 'list',
    items: table.rows.flatMap((r) => {
      const dest = r.cellDestinations?.[column];
      return dest?.kind === 'archetype' ? [dest.key] : [];
    }),
  };
};

const LINK_COLUMNS = ['relationship_type', 'subject_kind', 'subject_entity_id', 'object_entity_id', 'is_current', 'asserted_by'];

const linksBySource = new WeakMap<SourceView, Promise<SourceRow[]>>();

/** The kinds of connection that the site loads whole. The source has millions of other rows, so one read serves every case. */
function loadedLinks(source: SourceView): Promise<SourceRow[]> {
  const links =
    linksBySource.get(source) ??
    source.select(
      'projected_relationships',
      LINK_COLUMNS,
      (r) => {
        const type = asText(r.relationship_type);
        return (DIRECTORY_LINK_TYPES.has(type) || BOARD_LINK_TYPES.has(type)) && !isStateCommitteeSeat(type, r.asserted_by);
      },
      'spicyentities'
    );
  linksBySource.set(source, links);
  return links;
}

const INSIDER_LINKS = new Set(['ten_percent_owner_of', 'director_of', 'officer_of']);

/** Types listed as empty in scripts/sampleRecords.ts, with the number of records the source has now. */
export async function countRecordsOfEmptyTypes(source: SourceView): Promise<Map<EntityArchetypeId, number>> {
  const links = await loadedLinks(source);
  const insiders = links.filter((r) => r.subject_kind === 'person' && INSIDER_LINKS.has(asText(r.relationship_type)));
  return new Map([['corporate-insider', insiders.length]]);
}

/** Relationship records in the main list of one person or organization, which leaves out directors and officers. */
const edgeCount = (id: string, type?: string, onlyCurrent = false) => async (source: SourceView) =>
  (await loadedLinks(source)).filter(
    (r) =>
      (r.subject_entity_id === id || r.object_entity_id === id) &&
      (type ? r.relationship_type === type : DIRECTORY_LINK_TYPES.has(asText(r.relationship_type))) &&
      (!onlyCurrent || r.is_current === true)
  ).length;

/** Different people or organizations that have a relationship of this type. */
const distinctSubjects = (type: string) => async (source: SourceView) =>
  distinct(
    (await loadedLinks(source)).filter((r) => r.relationship_type === type).map((r) => asText(r.subject_entity_id))
  );

/** The newest year in which each of the four quarters has at least half as many reports as the busiest one. */
export function latestFullYear(rows: SourceRow[]): number {
  const quarters = new Map<number, Map<string, number>>();
  for (const r of rows) {
    const ofYear = quarters.get(Number(r.filing_year)) ?? new Map<string, number>();
    ofYear.set(asText(r.filing_period), (ofYear.get(asText(r.filing_period)) ?? 0) + 1);
    quarters.set(Number(r.filing_year), ofYear);
  }
  const full = [...quarters].filter(([, counts]) => {
    const busiest = Math.max(...counts.values());
    return [...counts.values()].filter((n) => n * 2 >= busiest).length === 4;
  });
  return Math.max(...full.map(([year]) => year));
}

/** Counted without keeping the rows, so a table can outgrow the limit on kept ones. */
const rowTotal = (table: string, column: string, catalog?: SourceCatalogName) => async (source: SourceView) => {
  let total = 0;
  await source.select(
    table,
    [column],
    () => {
      total++;
      return false;
    },
    catalog
  );
  return total;
};

const rowsWhere = (table: string, column: string, value: string) => async (source: SourceView) =>
  (await source.rows(table, [column])).filter((r) => asText(r[column]) === value).length;

const SUMMARY_START = 60;
const startOf = (html: string) => html.replace(/<[^>]*>|&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, SUMMARY_START);

/** The summary shown for an enacted bill is the one written for the public law. */
const billSummaryCase = (key: string): TruthCase => ({
  covers: 'bill-diff',
  what: `summary of ${key}`,
  shown: async (site) => ({ kind: 'text', text: startOf(await site.billSummary(key)) }),
  truth: async (source) => {
    const rows = await source.select('bill_publisher_summaries', ['bill_id', 'action_desc', 'summary_html'], (r) => r.bill_id === key);
    return startOf(asText(rows.find((r) => /public law/i.test(asText(r.action_desc)))?.summary_html));
  },
});

const RECORD_CASES: TruthCase[] = [
  {
    covers: 'member-of-congress',
    what: 'Terms served',
    shown: recordFigure('member-of-congress', 'Terms served'),
    truth: rowsWhere('member_terms', 'bioguide_id', sampleRecord('member-of-congress').key),
  },
  {
    covers: 'member-of-congress',
    what: 'every sponsored bill, linked to its page',
    shown: tableLinkKeys('member-of-congress', 'member-sponsored-bills', 'bill'),
    truth: async (source) =>
      (await source.select('congress_bills', ['bill_id', 'sponsor_bioguide_id'], (r) => r.sponsor_bioguide_id === sampleRecord('member-of-congress').key)).map((r) => asText(r.bill_id)),
  },
  {
    covers: 'federal-judge',
    what: 'Travel reimbursements',
    shown: recordFigure('federal-judge', 'Travel reimbursements'),
    truth: async (source) => {
      const people = (await source.rows('court_people', ['person_id', 'fjc_id'])).filter((r) => asText(r.fjc_id) === sampleRecord('federal-judge').key);
      const ids = new Set(people.map((r) => asText(r.person_id)));
      const filings = (await source.rows('court_financial_disclosures', ['financial_disclosure_id', 'person_id'])).filter((r) => ids.has(asText(r.person_id)));
      const filingIds = new Set(filings.map((r) => asText(r.financial_disclosure_id)));
      return (await source.rows('court_financial_disclosure_reimbursements', ['financial_disclosure_id'])).filter((r) => filingIds.has(asText(r.financial_disclosure_id))).length;
    },
  },
  {
    covers: 'federal-judge',
    what: 'schools',
    shown: tableLength('federal-judge', 'judge-education'),
    truth: async (source) => {
      const person = (await source.rows('court_people', ['person_id', 'fjc_id'])).find((r) => asText(r.fjc_id) === sampleRecord('federal-judge').key);
      return (await source.rows('court_people_educations', ['person_id', 'school_id'])).filter((r) => r.school_id && asText(r.person_id) === asText(person?.person_id)).length;
    },
  },
  {
    covers: 'federal-judge',
    what: 'link to the official biography',
    shown: recordLinks('federal-judge', 'https://www.fjc.gov/'),
    truth: async (source) =>
      (await source.rows('fjc_judges', ['nid', 'biography_url'])).filter((r) => asText(r.nid) === sampleRecord('federal-judge').key).map((r) => asText(r.biography_url)),
  },
  {
    covers: 'executive-official',
    what: 'Main connections',
    shown: recordFigure('executive-official', 'Main connections'),
    truth: edgeCount(sampleRecord('executive-official').key),
  },
  {
    covers: 'lobbyist-witness',
    what: 'Main connections',
    shown: recordFigure('lobbyist-witness', 'Main connections'),
    truth: edgeCount(sampleRecord('lobbyist-witness').key),
  },
  {
    covers: 'corporate-insider',
    what: 'rows in the table of owners, directors and officers',
    shown: (site) => site.recordTableTotal('company-ownership-and-boards', 'interlocks'),
    truth: async (source) =>
      (await loadedLinks(source)).filter((r) => INSIDER_LINKS.has(asText(r.relationship_type))).length,
  },
  {
    covers: 'healthcare-provider',
    what: 'Medicare payment in the latest year',
    shown: recordFigure('healthcare-provider', /medicare.*(?:paid|payment)/i),
    truth: async (source) => {
      const rows = await source.select(
        'cms_medicare_provider',
        ['npi', 'benefit_year', 'medicare_payment_usd'],
        (r) => asText(r.npi) === sampleRecord('healthcare-provider').key
      );
      const year = Math.max(...rows.map((r) => Number(r.benefit_year)));
      return rows.filter((r) => Number(r.benefit_year) === year).reduce((sum, r) => sum + Number(r.medicare_payment_usd), 0);
    },
  },
  {
    covers: 'corporate-family',
    what: 'Main connections',
    shown: recordFigure('corporate-family', 'Main connections'),
    truth: edgeCount(sampleRecord('corporate-family').key),
  },
  {
    covers: 'corporate-family',
    what: 'Eli Lilly’s lobbying reports, with each corrected one counted once',
    shown: async (site) => figure((await site.record('corporate-family', 'org:24d2f6d5d536fbb2'))?.stats, 'Lobbying reports'),
    truth: async (source) => {
      const columns = ['client_name', 'client_id', 'registrant_id', 'filing_type', 'filing_year', 'filing_period'];
      const isLilly = (r: SourceRow) => /^eli\s+lilly(?:\s*(?:and|&)\s*co(?:mpany)?)?\W*$/i.test(asText(r.client_name));
      const rows = await source.select('lobbying_filings', columns, (r) => isLilly(r) && !/^R/i.test(asText(r.filing_type)));
      return distinct(rows.map((r) => [r.registrant_id, r.client_id, r.filing_year, r.filing_period].map(asText).join('|')));
    },
  },
  {
    covers: 'nonprofit-527',
    what: 'Form 8872 reports filed with the IRS',
    shown: recordFigure('nonprofit-527', /8872/),
    truth: rowsWhere('irs527_form8872', 'ein', sampleRecord('nonprofit-527').key),
  },
  {
    covers: 'pac-committee',
    what: 'link to the committee at the FEC',
    shown: async (site) => {
      const links = await recordLinks('pac-committee', 'https://www.fec.gov/data/')(site);
      return links?.kind === 'list' ? { kind: 'list', items: links.items.map((url) => url.match(/C\d{8}/)?.[0] ?? url) } : null;
    },
    truth: async (source) =>
      (await source.rows('fec_committees', ['committee_id', 'name']))
        .filter((r) => r.committee_id === sampleRecord('pac-committee').key && /^DCCC$/i.test(asText(r.name)))
        .map((r) => asText(r.committee_id)),
  },
  {
    covers: 'hospital-research',
    what: 'Congressional testimony',
    shown: recordFigure('hospital-research', 'Congressional testimony'),
    truth: edgeCount(sampleRecord('hospital-research').key, 'testified_representing'),
  },
  {
    covers: 'federal-agency',
    what: 'GAO recommendations',
    shown: recordFigure('federal-agency', 'GAO recommendations'),
    truth: rowsWhere('gao_recommendations', 'agency', 'Environmental Protection Agency'),
  },
  {
    covers: 'foreign-principal',
    what: 'FARA registrations of one registrant',
    shown: recordFigure('foreign-principal', 'FARA registrations'),
    truth: rowsWhere('fara_foreign_principals', 'registration_number', sampleRecord('foreign-principal').key),
  },
  {
    covers: 'congressional-committee',
    what: 'Current members',
    shown: recordFigure('congressional-committee', 'Current members'),
    truth: edgeCount(sampleRecord('congressional-committee').key, 'committee_member', true),
  },
  {
    covers: 'popular-act',
    what: 'link to the U.S. Code section',
    shown: recordLinks('popular-act', 'https://www.govinfo.gov/link/uscode/'),
    truth: async (source) => {
      const rows = (await source.rows('usc-popular-names', ['name', 'usc_title', 'usc_section', 'see_also'], 'refspec')).filter((r) => asText(r.name) === sampleRecord('popular-act').key);
      const target = rows.find((r) => r.usc_title) ??
        (await source.rows('usc-popular-names', ['name', 'usc_title', 'usc_section', 'see_also'], 'refspec')).find((r) => asText(r.name) === asText(rows[0]?.see_also) && r.usc_title);
      return target ? [`https://www.govinfo.gov/link/uscode/${asText(target.usc_title)}/${asText(target.usc_section)}?link-type=html`] : [];
    },
  },
  {
    covers: 'usc-section',
    what: 'lawsuits that cite the section',
    shown: recordFigure('usc-section', 'Lawsuits that cite it'),
    truth: async (source) => {
      const [title, section] = sampleRecord('usc-section').key.split('-usc-');
      // Some courts add letters of their own to the number, and no section 702 has a letter.
      const cited = new RegExp(`^0?${title}:\\s*0*${section}(?!\\d)`);
      return (await source.rows('court_dockets', ['cause'])).filter((r) => cited.test(asText(r.cause))).length;
    },
  },
  {
    covers: 'agency-lawsuit',
    what: 'law, judge and court, linked to their pages',
    shown: linkedFacts('agency-lawsuit', ['Law cited', 'Judge', 'Court']),
    truth: async () => ['usc-section', 'federal-judge', 'court'],
  },
  // Both bills changed subject between their first and their final version.
  billSummaryCase('117-hr-5376'),
  billSummaryCase('118-hr-815'),
  {
    covers: 'bill-diff',
    what: 'Recorded actions',
    shown: recordFigure('bill-diff', 'Recorded actions'),
    truth: async (source) => (await source.select('bill_actions', ['bill_id'], (r) => r.bill_id === sampleRecord('bill-diff').key)).length,
  },
  {
    covers: 'bill-diff',
    what: 'committee reports on 119-hr-3978',
    shown: async (site) => {
      const table = (await site.record('bill-diff', '119-hr-3978'))?.tables.find((t) => t.id === 'bill-reports');
      return table ? { kind: 'list', items: table.rows.map((r) => r.cellHrefs?.report.url.split('/').at(-1) ?? '') } : null;
    },
    truth: async (source) => (await source.rows('committee_reports', ['bill_id', 'package_id'])).filter((r) => r.bill_id === '119-hr-3978').map((r) => asText(r.package_id)),
  },
  {
    covers: 'congressional-committee',
    what: 'newest report from an agency',
    shown: async (site) => {
      const table = (await site.record('congressional-committee', sampleRecord('congressional-committee').key))?.tables.find((t) => t.id === 'committee-letters');
      return table ? { kind: 'text', text: table.rows[0].cells.agency } : null;
    },
    truth: async (source) => {
      const columns = ['submitting_agency', 'is_rulemaking', 'committees', 'congressional_record_date'];
      const sent = (await source.rows('house_communications', columns)).filter(
        (r) => asText(r.submitting_agency) && r.is_rulemaking !== true && JSON.stringify(r.committees ?? '').includes('hsif00')
      );
      const newest = latest(sent.map((r) => day(r.congressional_record_date)));
      return asText(sent.find((r) => day(r.congressional_record_date) === newest)?.submitting_agency);
    },
  },
  {
    covers: 'bill-diff',
    what: 'Policy subjects',
    shown: recordFigure('bill-diff', 'Policy subjects'),
    truth: async (source) =>
      distinct(
        (await source.select('bill_subjects', ['bill_id', 'subjects'], (r) => r.bill_id === sampleRecord('bill-diff').key)).flatMap((r) => (r.subjects as unknown[]).map(asText))
      ),
  },
  {
    covers: 'federal-rule',
    what: 'Meetings with outside groups',
    shown: recordFigure('federal-rule', 'Meetings with outside groups'),
    truth: rowsWhere('oira_meetings', 'rin', sampleRecord('federal-rule').key),
  },
  {
    covers: 'executive-order',
    what: 'link to the published order',
    shown: async (site) => {
      const links = await recordLinks('executive-order', 'https://www.federalregister.gov/documents/')(site);
      return links?.kind === 'list' ? { kind: 'list', items: links.items.map((url) => url.split('/').slice(4, 8).join('/')) } : null;
    },
    truth: async (source) =>
      (await source.rows('executive_order_observations', ['executive_order_number', 'document_number', 'publication_date']))
        .filter((r) => asText(r.executive_order_number) === sampleRecord('executive-order').key)
        .map((r) => `${day(r.publication_date).replaceAll('-', '/')}/${asText(r.document_number)}`),
  },
  {
    covers: 'court-case',
    what: 'Vote split',
    shown: async (site) => {
      const split = await recordFigure('court-case', 'Vote split')(site);
      return split?.kind === 'figure' ? { kind: 'text', text: split.text.replace('–', '-') } : null;
    },
    truth: async (source) => {
      const row = (await source.rows('scdb_cases', ['case_id', 'maj_votes', 'min_votes'])).find((r) => r.case_id === sampleRecord('court-case').key);
      return row ? `${asText(row.maj_votes)}-${asText(row.min_votes)}` : '';
    },
  },
  {
    covers: 'court',
    what: 'Main connections',
    shown: recordFigure('court', 'Main connections'),
    truth: edgeCount(sampleRecord('court').key),
  },
  {
    covers: 'hearing-video',
    what: 'Held date',
    shown: async (site) => {
      const held = await recordFigure('hearing-video', 'Held date')(site);
      return held?.kind === 'figure' ? { kind: 'text', text: printedDay(held.text) } : null;
    },
    truth: async (source) =>
      day((await source.rows('hearing_transcripts', ['package_id', 'held_date'])).find((r) => r.package_id === sampleRecord('hearing-video').key)?.held_date),
  },
  {
    covers: 'atlas-concept',
    what: 'Classifications',
    shown: recordFigure('atlas-concept', 'Classifications'),
    truth: async (source) =>
      (await source.rows('atlas-concepts', ['pref_label'], 'refspec')).filter((r) => asText(r.pref_label).toLowerCase() === sampleRecord('atlas-concept').key.toLowerCase()).length,
  },
  {
    covers: 'place-district',
    what: 'GSA federal leases',
    shown: recordFigure('place-district', 'GSA federal leases'),
    truth: rowsWhere('gsa_iolp_leases', 'congressional_district', '0611'),
  },
  {
    covers: 'gao-report',
    what: 'open recommendations',
    shown: tableLength('gao-report', 'gao-report-recommendations'),
    truth: async (source) =>
      (await source.rows('gao_recommendations', ['report_id', 'listed_open'])).filter((r) => r.report_id === sampleRecord('gao-report').key && r.listed_open === true).length,
  },
  {
    covers: 'roll-call-vote',
    what: 'members who voted yes',
    shown: recordFigure('roll-call-vote', 'Yes'),
    truth: async (source) => Number((await source.rows('roll_call_votes', ['vote_id', 'yea'])).find((r) => r.vote_id === sampleRecord('roll-call-vote').key)?.yea),
  },
  {
    covers: 'roll-call-vote',
    what: 'every member’s vote',
    shown: tableLength('roll-call-vote', 'vote-members'),
    truth: async (source) => (await source.select('member_votes', ['vote_id'], (r) => r.vote_id === sampleRecord('roll-call-vote').key)).length,
  },
  {
    covers: 'agency-lawsuit',
    what: 'Filed',
    shown: recordFact('agency-lawsuit', 'Filed', printedDay),
    truth: async (source) =>
      day((await source.rows('court_dockets', ['cl_docket_id', 'date_filed'])).find((r) => asText(r.cl_docket_id) === sampleRecord('agency-lawsuit').key)?.date_filed),
  },
  {
    covers: 'nomination',
    what: 'Senate votes, linked to their pages',
    shown: tableLinkKeys('nomination', 'nomination-votes', 'question'),
    truth: async (source) =>
      (await source.rows('roll_call_votes', ['vote_id', 'documents']))
        .filter((r) => Array.isArray(r.documents) && r.documents.some((d: SourceRow) => d.nomination_id === sampleRecord('nomination').key))
        .map((r) => asText(r.vote_id)),
  },
  {
    covers: 'fcc-proceeding',
    what: 'Opened',
    shown: recordFact('fcc-proceeding', 'Opened', printedDay),
    truth: async (source) =>
      day((await source.rows('fcc_proceedings', ['name', 'date_created'])).find((r) => asText(r.name) === sampleRecord('fcc-proceeding').key)?.date_created),
  },
  {
    covers: 'docket',
    what: 'public comments',
    shown: recordFigure('docket', 'Public comments'),
    truth: async (source) =>
      (await source.rows('comments_index', ['docket_id', 'row_count'])).filter((r) => r.docket_id === sampleRecord('docket').key).reduce((sum, r) => sum + Number(r.row_count), 0),
  },
  {
    covers: 'docket',
    what: 'documents in the Federal Register',
    shown: tableLength('docket', 'docket-documents'),
    truth: async (source) => (await source.select('fr_docket_links', ['docket_id'], (r) => r.docket_id === sampleRecord('docket').key)).length,
  },
  {
    covers: 'amendment',
    what: 'Submitted',
    shown: recordFact('amendment', 'Submitted', printedDay),
    truth: async (source) => day((await source.rows('amendments', ['amendment_id', 'submitted_date'])).find((r) => r.amendment_id === sampleRecord('amendment').key)?.submitted_date),
  },
  {
    covers: 'gao-decision',
    what: 'Decided',
    shown: recordFact('gao-decision', 'Decided', printedDay),
    truth: async (source) => day((await source.rows('gao_decisions', ['b_numbers', 'decided_date'])).find((r) => Array.isArray(r.b_numbers) && r.b_numbers[0] === sampleRecord('gao-decision').key)?.decided_date),
  },
  {
    covers: 'grant-opportunity',
    what: 'Posted',
    shown: recordFact('grant-opportunity', 'Posted', printedDay),
    truth: async (source) => day((await source.rows('grants_opportunity_observations', ['opportunity_id', 'post_date'])).find((r) => asText(r.opportunity_id) === sampleRecord('grant-opportunity').key)?.post_date),
  },
  {
    covers: 'cfr-part',
    what: 'sections in the part',
    shown: tableLength('cfr-part', 'cfr-sections'),
    truth: async (source) => {
      const [title, part] = sampleRecord('cfr-part').key.split('-cfr-');
      const rows = await source.select('cfr_sections', ['title', 'part', 'section', 'edition_year'], (r) => asText(r.title) === title && asText(r.part) === part);
      const newest = rows.map((r) => asText(r.edition_year)).sort().at(-1);
      return rows.filter((r) => asText(r.edition_year) === newest && asText(r.section)).length;
    },
  },
  {
    covers: 'country',
    what: 'years with aid figures',
    shown: tableLength('country', 'country-aid'),
    truth: async (source) => {
      const code = sampleRecord('country').key.toUpperCase();
      const rows = await source.select('foreign_assistance_observations', ['recipient_code', 'fiscal_period', 'measure'], (r) => asText(r.recipient_code) === code && /^(?:Obligations|Disbursements)$/.test(asText(r.measure)));
      return new Set(rows.map((r) => asText(r.fiscal_period).slice(0, 4))).size;
    },
  },
  {
    covers: 'nonprofit',
    what: 'years with a return',
    shown: tableLength('nonprofit', 'nonprofit-years'),
    truth: async (source) => {
      const rows = await source.select('irs990_filings', ['ein', 'tax_period_end'], (r) => asText(r.ein) === sampleRecord('nonprofit').key);
      return new Set(rows.map((r) => day(r.tax_period_end))).size;
    },
  },
  {
    covers: 'sanction',
    what: 'orders and laws',
    shown: tableLength('sanction', 'sanction-authorities'),
    truth: async (source) => {
      const row = (await source.rows('ofac_entity_observations', ['entity_id', 'legal_authorities_json'])).find((r) => asText(r.entity_id) === sampleRecord('sanction').key);
      return asText(row?.legal_authorities_json).match(/legalAuthority"/g)?.length ?? 0;
    },
  },
  {
    covers: 'crs-report',
    what: 'Version',
    shown: recordFact('crs-report', 'Version'),
    truth: async (source) => {
      const versions = (await source.rows('crs_reports', ['report_id', 'version'])).filter((r) => asText(r.report_id) === sampleRecord('crs-report').key);
      return String(Math.max(...versions.map((r) => Number(r.version))));
    },
  },
];

const DASHBOARD_CASES: TruthCase[] = [
  {
    covers: 'all dashboards',
    what: 'the combined list holds each dashboard of the catalog once and none failed',
    shown: async (site) => ({ kind: 'list', items: await site.allDashboards() }),
    truth: async () => DASHBOARD_CATALOG.map((d) => d.slug),
  },
  {
    covers: 'federal-budget',
    what: 'outlays in the latest fiscal year',
    shown: dashboardFigure('federal-budget', /^FY \d{4} outlays$/),
    truth: async (source) => {
      const rows = (await source.rows('cbo_historical_budget', ['vintage', 'file_type', 'date', 'variable', 'value', 'unit'])).filter(
        (r) => r.variable === 'outlays' && r.file_type === 'annual_fy' && r.unit === 'billions_of_dollars' && r.value != null
      );
      const vintage = latest(rows.map((r) => asText(r.vintage)));
      const inVintage = rows.filter((r) => asText(r.vintage) === vintage);
      const year = latest(inVintage.map((r) => asText(r.date)));
      // Treasury's statement for September totals a fiscal year months before CBO adds it.
      const final = (await source.rows('treasury_statement_periods', ['report_date', 'economic_fiscal_year', 'period_kind', 'budget_outlays_usd'])).filter(
        (r) => r.period_kind === 'fiscal_year_to_date' && day(r.report_date) === `${r.economic_fiscal_year}-09-30` && `FY${r.economic_fiscal_year}` > year
      );
      const newest = final.sort((a, b) => Number(b.economic_fiscal_year) - Number(a.economic_fiscal_year))[0];
      return newest ? Number(newest.budget_outlays_usd) : Number(inVintage.find((r) => asText(r.date) === year)?.value) * 1e9;
    },
  },
  {
    covers: 'awards-and-leases',
    what: 'federal awards of the past 12 months',
    shown: dashboardFigure('awards-and-leases', 'Federal awards, past 12 months'),
    // P is a parent company with its subsidiaries, R a recipient that has neither. C repeats part of a P.
    truth: async (source) =>
      (
        await source.select('usaspending_recipients', ['recipient_level', 'total_award_amount'], (r) =>
          ['P', 'R'].includes(asText(r.recipient_level))
        )
      ).reduce((sum, r) => sum + Number(r.total_award_amount), 0),
  },
  { covers: 'awards-and-leases', what: 'GSA federal leases', shown: dashboardFigure('awards-and-leases', 'GSA federal leases'), truth: rowTotal('gsa_iolp_leases', 'source_record_id') },
  {
    covers: 'foreign-agent-registrations',
    what: 'foreign clients without an end date on file',
    shown: dashboardFigure('foreign-agent-registrations', 'No termination reported'),
    truth: async (source) => (await source.rows('fara_foreign_principals', ['termination_date'])).filter((r) => !day(r.termination_date)).length,
  },
  {
    covers: 'company-ownership-and-boards',
    what: 'different 10% owners',
    shown: dashboardFigure('company-ownership-and-boards', '10% owners'),
    truth: distinctSubjects('ten_percent_owner_of'),
  },
  {
    covers: 'former-officials-and-data-flags',
    what: 'different former officials',
    shown: dashboardFigure('former-officials-and-data-flags', 'Former officials'),
    truth: distinctSubjects('former_official_of'),
  },
  {
    covers: 'hearings-and-witnesses',
    what: 'different people who testified',
    shown: dashboardFigure('hearings-and-witnesses', 'People who testified'),
    truth: distinctSubjects('testified_representing'),
  },
  {
    covers: 'lobbying-and-outside-spending',
    what: 'in-house lobbying expenses in the latest full year',
    shown: dashboardFigure('lobbying-and-outside-spending', /^\d{4} in-house lobbying expenses$/),
    truth: async (source) => {
      const rows = (await source.rows('lobbying_quarterly_profiles', ['filing_year', 'filing_period', 'selection_status', 'expenses'])).filter((r) => r.selection_status === 'selected');
      const year = latestFullYear(rows);
      return rows.filter((r) => Number(r.filing_year) === year).reduce((sum, r) => sum + Number(r.expenses ?? 0), 0);
    },
  },
  {
    covers: 'medicare-medicaid-drugs',
    what: 'Medicare Part D spending in the latest year',
    shown: dashboardFigure('medicare-medicaid-drugs', /^Medicare Part D drugs \(\d{4}\)$/),
    truth: async (source) => {
      const rows = (await source.rows('cms_part_d_drug_spending', ['benefit_year', 'aggregation_level', 'total_spending_usd'])).filter((r) => r.aggregation_level === 'all_manufacturers');
      const year = Math.max(...rows.map((r) => Number(r.benefit_year)));
      return rows.filter((r) => Number(r.benefit_year) === year).reduce((sum, r) => sum + Number(r.total_spending_usd ?? 0), 0);
    },
  },
  {
    covers: 'popular-acts-and-us-code',
    what: 'index entries with a U.S. Code section',
    shown: dashboardFigure('popular-acts-and-us-code', 'Entries with a U.S. Code section'),
    truth: async (source) => (await source.rows('usc-popular-names', ['usc_title', 'usc_section'], 'refspec')).filter((r) => asText(r.usc_title) && asText(r.usc_section)).length,
  },
  { covers: 'bill-version-changes', what: 'Version comparisons', shown: dashboardFigure('bill-version-changes', 'Version comparisons'), truth: rowTotal('section_diffs', 'bill_id') },
  { covers: 'sec-corporate-reports', what: 'SEC filings', shown: dashboardFigure('sec-corporate-reports', 'SEC filings'), truth: rowTotal('sec_filings', 'accession') },
  {
    covers: 'sec-corporate-reports',
    what: 'reports of insiders buying in the newest 12 months',
    shown: dashboardFigure('sec-corporate-reports', 'Reports of insiders buying'),
    truth: async (source) => {
      const dayByReport = new Map<string, string>();
      let newest = '';
      await source.select('sec_insider_trades', ['accession', 'filing_date', 'trade_code', 'is_restated'], (row) => {
        const day = asText(row.filing_date);
        if (day > newest) newest = day;
        if (row.trade_code === 'P' && row.is_restated !== true) dayByReport.set(asText(row.accession), day);
        return false;
      });
      const sameDayLastYear = `${Number(newest.slice(0, 4)) - 1}${newest.slice(4)}`;
      return [...dayByReport.values()].filter((day) => day > sameDayLastYear).length;
    },
  },
  { covers: 'sec-enforcement-actions', what: 'Trading suspensions', shown: dashboardFigure('sec-enforcement-actions', 'Trading suspensions'), truth: async (source) => (await source.rows('sec_enforcement_actions', ['kind'])).filter((row) => row.kind === 'trading_suspension').length },
  { covers: 'official-financial-disclosures', what: 'Senate transactions', shown: dashboardFigure('official-financial-disclosures', 'Senate transactions'), truth: rowTotal('senate_disclosure_transactions', 'report_id') },
  {
    covers: 'executive-orders-and-statements',
    what: 'Distinct order numbers',
    shown: dashboardFigure('executive-orders-and-statements', /^(?:Executive orders|Distinct order numbers)$/),
    truth: async (source) => distinct((await source.rows('executive_order_observations', ['executive_order_number'])).map((r) => asText(r.executive_order_number))),
  },
  {
    covers: 'federal-rulemaking',
    what: 'Pending OIRA reviews',
    shown: dashboardFigure('federal-rulemaking', 'Pending OIRA reviews'),
    truth: rowsWhere('oira_reviews', 'review_status', 'Under Review'),
  },
  {
    covers: 'fcc-filings',
    what: 'Latest filing',
    shown: async (site) => {
      const shown = await dashboardFigure('fcc-filings', 'Latest filing')(site);
      return shown?.kind === 'figure' ? { kind: 'text', text: printedDay(shown.text) } : null;
    },
    truth: async (source) => latest((await source.rows('fcc_filings', ['date_received'])).map((r) => day(r.date_received))),
  },
  { covers: 'gao-recommendations', what: 'Open recommendations', shown: dashboardFigure('gao-recommendations', 'Open recommendations'), truth: async (source) => (await source.rows('gao_recommendations', ['listed_open'])).filter((r) => r.listed_open === true).length },
  {
    covers: 'gao-recommendations',
    what: 'rows in the record table',
    shown: (site) => site.recordTableTotal('gao-recommendations'),
    truth: rowTotal('gao_recommendations', 'status'),
  },
  {
    covers: 'supreme-court-cases',
    what: 'Altered precedent',
    shown: dashboardFigure('supreme-court-cases', 'Altered precedent'),
    truth: async (source) => (await source.rows('scdb_cases', ['precedent_alteration'])).filter((r) => Number(r.precedent_alteration) === 1).length,
  },
  {
    covers: 'agency-history',
    what: 'Agency records',
    shown: dashboardFigure('agency-history', 'Agency records'),
    // The Federal Register's list also has the House, which is not an agency.
    truth: async (source) =>
      (await source.rows('agency-registry-organizations', ['name'], 'refspec')).filter((r) => !isChamberOfCongress(asText(r.name))).length,
  },
  { covers: 'policy-topic-vocabularies', what: 'Relationships', shown: dashboardFigure('policy-topic-vocabularies', 'Relationships'), truth: rowTotal('atlas-relations', 'statement_id', 'refspec') },
  {
    covers: 'topic health',
    what: 'bills in the current Congress',
    shown: (site) => site.topicFigure('health', /Congress bills$/),
    truth: async (source) => {
      const rows = await source.select('congress_bills', ['policy_area', 'congress'], (r) => asText(r.policy_area) === 'Health');
      const current = Math.max(...rows.map((r) => Number(r.congress)));
      return rows.filter((r) => Number(r.congress) === current).length;
    },
  },
  {
    covers: 'topic medicare',
    what: 'rules open for comment',
    shown: (site) => site.topicFigure('medicare', /^Open for comment$/),
    truth: async (source) => {
      const today = new Date().toISOString().slice(0, 10);
      const rows = await source.select(
        'federal_register_documents',
        ['type', 'topics', 'comments_close_on'],
        (r) => /^(?:Proposed )?Rule$/.test(asText(r.type)) && day(r.comments_close_on) >= today && listed(r.topics).includes('medicare')
      );
      return rows.length;
    },
  },
  {
    covers: 'topic subjects',
    what: 'every Federal Register subject chosen for a policy area is in use',
    shown: async () => ({ kind: 'list', items: chosenSubjects('register') }),
    truth: (source) => findUsedSubjects(source, 'federal_register_documents', ['topics'], chosenSubjects('register')),
  },
  {
    covers: 'topic subjects',
    what: 'every GAO subject chosen for a policy area is in use',
    shown: async () => ({ kind: 'list', items: chosenSubjects('gao') }),
    truth: (source) => findUsedSubjects(source, 'gao_reports', ['topics', 'subject_terms'], chosenSubjects('gao')),
  },
];

export const TRUTH_CASES: TruthCase[] = [...RECORD_CASES, ...DASHBOARD_CASES];
