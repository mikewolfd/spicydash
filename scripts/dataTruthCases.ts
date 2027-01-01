/**
 * The figures and links that the data gate (scripts/check-data.ts) compares with the
 * source: at least one for every record type and for the main dashboards.
 *
 * `shown` asks the server's own functions, exactly as the pages do. `truth` computes the
 * same thing from the source tables with scripts/sourceTables.ts and never calls the
 * server's code. When a definition changes on the site, change the `truth` here only
 * after checking the new definition against the source.
 */
import type { EntityArchetypeId } from '../src/types/navigation.ts';
import { BOARD_LINK_TYPES, DIRECTORY_LINK_TYPES, isStateCommitteeSeat } from '../src/data/connectionGroups.ts';
import type { Shown } from './dataTruth.ts';
import { buildDashboardTruthCases } from './dataTruthDashboards.ts';
import { findLillyLobbying, readLillyReports } from './dataTruthLobbying.ts';
import { REPAIRED_CASES } from './dataTruthRepairs.ts';
import { sampleRecord } from './sampleRecords.ts';
import type { SourceRow } from './sourceTables.ts';
import {
  asText, day, distinct, figure, latest, printedDay, rowsWhere,
  type SiteView, type SourceView, type TruthCase,
} from './truthCase.ts';

export { latestFullYear, printedDay, type SiteView, type SourceView, type TruthCase } from './truthCase.ts';

const recordFigure = (archetype: EntityArchetypeId, label: string | RegExp) => async (site: SiteView) =>
  figure((await site.record(archetype, sampleRecord(archetype).key))?.stats, label);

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
    // The count stands in the note under the amount spent.
    shown: async (site) => {
      const count = (await findLillyLobbying(site))?.scopeNote?.match(/([\d,]+) lobbying reports? in all/)?.[1];
      return count ? { kind: 'figure', text: count } : null;
    },
    truth: async (source) => (await readLillyReports(source)).reports.length,
  },
  {
    covers: 'corporate-family',
    what: 'Eli Lilly’s own lobbying costs in the last full year',
    shown: async (site) => {
      const stat = await findLillyLobbying(site);
      if (!stat) return null;
      if (stat.asOfDate && stat.periodLabel) {
        const asOfIso = printedDay(stat.asOfDate);
        const periodYear = Number(stat.periodLabel);
        if (!Number.isInteger(periodYear) || asOfIso < `${periodYear + 1}-02-01` || periodYear < Number(asOfIso.slice(0, 4)) - 3) {
          return { kind: 'text', text: `periodLabel ${stat.periodLabel} does not match asOfDate ${stat.asOfDate}` };
        }
      }
      return figure([stat], stat.label);
    },
    truth: async (source) => {
      const { reports } = await readLillyReports(source);
      const asOf = (await source.asOf?.()) ?? '';
      if (!asOf) throw new Error('The catalog release gives no asOf date for lobbying spending');
      // Match companyLobbying.ts: last reports of a year are due in January, and only the last 3 years count.
      const years = [...new Set(reports.map((r) => Number(r.filing_year)).filter((y) => y > 0))].sort((a, b) => b - a);
      const year = years.find((y) => asOf >= `${y + 1}-02-01`);
      if (!year || year < Number(asOf.slice(0, 4)) - 3) return 0;
      return reports.filter((r) => Number(r.filing_year) === year).reduce((sum, r) => sum + Number(r.expenses ?? 0), 0);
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
    what: 'Date held',
    shown: async (site) => {
      const held = await recordFigure('hearing-video', 'Date held')(site);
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
    what: 'periods with aid figures',
    shown: tableLength('country', 'country-aid'),
    truth: async (source) => {
      const code = sampleRecord('country').key.toUpperCase();
      const rows = await source.select('foreign_assistance_observations', ['recipient_code', 'fiscal_period', 'measure'], (r) => asText(r.recipient_code) === code && /^(?:Obligations|Disbursements)$/.test(asText(r.measure)));
      // July to September 1976 ("1976tq") belongs to no fiscal year and has its own row.
      return distinct(rows.map((r) => asText(r.fiscal_period)));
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

const DASHBOARD_CASES: TruthCase[] = buildDashboardTruthCases(distinctSubjects);

export const TRUTH_CASES: TruthCase[] = [...RECORD_CASES, ...DASHBOARD_CASES, ...REPAIRED_CASES];
