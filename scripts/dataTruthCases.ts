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
import { DASHBOARD_CATALOG_26 } from '../src/data/dashboardCatalog.ts';
import type { Shown, Truth } from './dataTruth.ts';
import { sampleRecord } from './sampleRecords.ts';
import type { SourceCatalogName, SourceRow } from './sourceTables.ts';

/** The server's answers, one per page however many cases use it. */
export interface SiteView {
  record(archetype: EntityArchetypeId, key: string): Promise<LiveArchetypeDossier | null>;
  dashboard(slug: string): Promise<InsightDashboard>;
  dashboardIds(): Promise<string[]>;
  topicBillsThisCongress(slug: string): Promise<Shown | null>;
  recordTableTotal(slug: string, tab?: string): Promise<Shown>;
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

const text = (v: unknown): string => (v == null ? '' : String(v).trim());
const day = (v: unknown): string => (v instanceof Date ? v.toISOString() : text(v)).slice(0, 10);
const latest = (days: string[]): string => days.filter(Boolean).sort().at(-1) ?? '';
const distinct = (values: string[]): number => new Set(values.filter(Boolean)).size;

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

/** Record keys that one table of a record page links to. */
const linkedKeys = (archetype: EntityArchetypeId, tableId: string, column: string) => async (site: SiteView): Promise<Shown | null> => {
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

const EDGE_COLUMNS = ['relationship_type', 'subject_kind', 'subject_entity_id', 'object_entity_id', 'is_current'];

const INSIDER_LINKS = new Set(['ten_percent_owner_of', 'director_of', 'officer_of']);

/** Types listed as empty in scripts/sampleRecords.ts, with the number of records the source has now. */
export async function countRecordsOfEmptyTypes(source: SourceView): Promise<Map<EntityArchetypeId, number>> {
  const links = await source.rows('projected_relationships', EDGE_COLUMNS, 'spicyentities');
  const insiders = links.filter((r) => r.subject_kind === 'person' && INSIDER_LINKS.has(text(r.relationship_type)));
  return new Map([['corporate-insider', insiders.length]]);
}

/** Relationship records of one person or organization, counted from the source list. */
const edgeCount = (id: string, type?: string, onlyCurrent = false) => async (source: SourceView) =>
  (await source.rows('projected_relationships', EDGE_COLUMNS, 'spicyentities')).filter(
    (r) =>
      (r.subject_entity_id === id || r.object_entity_id === id) &&
      (!type || r.relationship_type === type) &&
      (!onlyCurrent || r.is_current === true)
  ).length;

const edgesOfType = (type: string) => async (source: SourceView) =>
  (await source.rows('projected_relationships', EDGE_COLUMNS, 'spicyentities')).filter((r) => r.relationship_type === type).length;

const rowTotal = (table: string, column: string, catalog?: SourceCatalogName) => async (source: SourceView) =>
  (await source.rows(table, [column], catalog)).length;

const rowsWhere = (table: string, column: string, value: string) => async (source: SourceView) =>
  (await source.rows(table, [column])).filter((r) => text(r[column]) === value).length;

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
    shown: linkedKeys('member-of-congress', 'member-sponsored-bills', 'bill'),
    truth: async (source) =>
      (await source.select('congress_bills', ['bill_id', 'sponsor_bioguide_id'], (r) => r.sponsor_bioguide_id === sampleRecord('member-of-congress').key)).map((r) => text(r.bill_id)),
  },
  {
    covers: 'federal-judge',
    what: 'Travel reimbursements',
    shown: recordFigure('federal-judge', 'Travel reimbursements'),
    truth: async (source) => {
      const people = (await source.rows('court_people', ['person_id', 'fjc_id'])).filter((r) => text(r.fjc_id) === sampleRecord('federal-judge').key);
      const ids = new Set(people.map((r) => text(r.person_id)));
      const filings = (await source.rows('court_financial_disclosures', ['financial_disclosure_id', 'person_id'])).filter((r) => ids.has(text(r.person_id)));
      const filingIds = new Set(filings.map((r) => text(r.financial_disclosure_id)));
      return (await source.rows('court_financial_disclosure_reimbursements', ['financial_disclosure_id'])).filter((r) => filingIds.has(text(r.financial_disclosure_id))).length;
    },
  },
  {
    covers: 'federal-judge',
    what: 'link to the official biography',
    shown: recordLinks('federal-judge', 'https://www.fjc.gov/'),
    truth: async (source) =>
      (await source.rows('fjc_judges', ['nid', 'biography_url'])).filter((r) => text(r.nid) === sampleRecord('federal-judge').key).map((r) => text(r.biography_url)),
  },
  {
    covers: 'executive-official',
    what: 'Linked records',
    shown: recordFigure('executive-official', /linked records|relationship records/i),
    truth: edgeCount(sampleRecord('executive-official').key),
  },
  {
    covers: 'lobbyist-witness',
    what: 'Linked records',
    shown: recordFigure('lobbyist-witness', /linked records|relationship records/i),
    truth: edgeCount(sampleRecord('lobbyist-witness').key),
  },
  {
    covers: 'corporate-insider',
    what: 'rows in the table of owners, directors and officers',
    shown: (site) => site.recordTableTotal('company-ownership-and-boards', 'interlocks'),
    truth: async (source) =>
      (await source.rows('projected_relationships', EDGE_COLUMNS, 'spicyentities')).filter((r) => INSIDER_LINKS.has(text(r.relationship_type))).length,
  },
  {
    covers: 'healthcare-provider',
    what: 'Medicare payment in the latest year',
    shown: recordFigure('healthcare-provider', /medicare.*(?:paid|payment)/i),
    truth: async (source) => {
      const rows = await source.select(
        'cms_medicare_provider',
        ['npi', 'benefit_year', 'medicare_payment_usd'],
        (r) => text(r.npi) === sampleRecord('healthcare-provider').key
      );
      const year = Math.max(...rows.map((r) => Number(r.benefit_year)));
      return rows.filter((r) => Number(r.benefit_year) === year).reduce((sum, r) => sum + Number(r.medicare_payment_usd), 0);
    },
  },
  {
    covers: 'corporate-family',
    what: 'Linked records',
    shown: recordFigure('corporate-family', /linked records|relationship records/i),
    truth: edgeCount(sampleRecord('corporate-family').key),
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
        .filter((r) => r.committee_id === sampleRecord('pac-committee').key && /^DCCC$/i.test(text(r.name)))
        .map((r) => text(r.committee_id)),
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
      const rows = (await source.rows('usc-popular-names', ['name', 'usc_title', 'usc_section', 'see_also'], 'refspec')).filter((r) => text(r.name) === sampleRecord('popular-act').key);
      const target = rows.find((r) => r.usc_title) ??
        (await source.rows('usc-popular-names', ['name', 'usc_title', 'usc_section', 'see_also'], 'refspec')).find((r) => text(r.name) === text(rows[0]?.see_also) && r.usc_title);
      return target ? [`https://www.govinfo.gov/link/uscode/${text(target.usc_title)}/${text(target.usc_section)}?link-type=html`] : [];
    },
  },
  {
    covers: 'usc-section',
    what: 'Acts placed in the section',
    shown: recordFigure('usc-section', 'Distinct statutory placements'),
    truth: async (source) => {
      const [, title, section] = sampleRecord('usc-section').key.match(/^(\d+) U\.S\.C\. (\S+)$/) ?? [];
      const columns = ['name', 'usc_title', 'usc_section', 'table3_key', 'statutes_at_large_volume', 'statutes_at_large_page'];
      const rows = (await source.rows('usc-popular-names', columns, 'refspec')).filter((r) => text(r.usc_title) === title && text(r.usc_section) === section);
      return distinct(rows.map((r) => columns.map((c) => text(r[c])).join('|')));
    },
  },
  {
    covers: 'bill-diff',
    what: 'Recorded actions',
    shown: recordFigure('bill-diff', 'Recorded actions'),
    truth: async (source) => (await source.select('bill_actions', ['bill_id'], (r) => r.bill_id === sampleRecord('bill-diff').key)).length,
  },
  {
    covers: 'bill-diff',
    what: 'Policy subjects',
    shown: recordFigure('bill-diff', 'Policy subjects'),
    truth: async (source) =>
      distinct(
        (await source.select('bill_subjects', ['bill_id', 'subjects'], (r) => r.bill_id === sampleRecord('bill-diff').key)).flatMap((r) => (r.subjects as unknown[]).map(text))
      ),
  },
  {
    covers: 'federal-rule',
    what: 'Stakeholder meetings',
    shown: recordFigure('federal-rule', 'Stakeholder meetings'),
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
        .filter((r) => text(r.executive_order_number) === sampleRecord('executive-order').key)
        .map((r) => `${day(r.publication_date).replaceAll('-', '/')}/${text(r.document_number)}`),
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
      return row ? `${text(row.maj_votes)}-${text(row.min_votes)}` : '';
    },
  },
  {
    covers: 'court',
    what: 'Linked records',
    shown: recordFigure('court', 'Linked records'),
    truth: edgeCount(sampleRecord('court').key),
  },
  {
    covers: 'hearing-video',
    what: 'Held date',
    shown: async (site) => {
      const held = await recordFigure('hearing-video', 'Held date')(site);
      return held?.kind === 'figure' ? { kind: 'text', text: held.text } : null;
    },
    truth: async (source) =>
      day((await source.rows('hearing_transcripts', ['package_id', 'held_date'])).find((r) => r.package_id === sampleRecord('hearing-video').key)?.held_date),
  },
  {
    covers: 'atlas-concept',
    what: 'Classifications',
    shown: recordFigure('atlas-concept', 'Classifications'),
    truth: async (source) =>
      (await source.rows('atlas-concepts', ['pref_label'], 'refspec')).filter((r) => text(r.pref_label).toLowerCase() === sampleRecord('atlas-concept').key.toLowerCase()).length,
  },
  {
    covers: 'place-district',
    what: 'GSA federal leases',
    shown: recordFigure('place-district', 'GSA federal leases'),
    truth: rowsWhere('gsa_iolp_leases', 'congressional_district', '0611'),
  },
];

const DASHBOARD_CASES: TruthCase[] = [
  {
    covers: 'all dashboards',
    what: 'every dashboard loads',
    shown: async (site) => ({ kind: 'list', items: await site.dashboardIds() }),
    truth: async () => DASHBOARD_CATALOG_26.map((d) => d.slug),
  },
  {
    covers: 'federal-budget',
    what: 'outlays in the latest fiscal year',
    shown: dashboardFigure('federal-budget', /^FY \d{4} outlays$/),
    truth: async (source) => {
      const rows = (await source.rows('cbo_historical_budget', ['vintage', 'file_type', 'date', 'variable', 'value', 'unit'])).filter(
        (r) => r.variable === 'outlays' && r.file_type === 'annual_fy' && r.unit === 'billions_of_dollars' && r.value != null
      );
      const vintage = latest(rows.map((r) => text(r.vintage)));
      const inVintage = rows.filter((r) => text(r.vintage) === vintage);
      const year = latest(inVintage.map((r) => text(r.date)));
      return Number(inVintage.find((r) => text(r.date) === year)?.value) * 1e9;
    },
  },
  {
    covers: 'awards-and-leases',
    what: 'net obligations of the extract',
    shown: dashboardFigure('awards-and-leases', /^Net obligations/),
    truth: async (source) =>
      (await source.rows('usaspending_transactions', ['federal_action_obligation'])).reduce((sum, r) => sum + Number(r.federal_action_obligation), 0),
  },
  { covers: 'awards-and-leases', what: 'GSA federal leases', shown: dashboardFigure('awards-and-leases', 'GSA federal leases'), truth: rowTotal('gsa_iolp_leases', 'source_record_id') },
  { covers: 'house-office-spending', what: 'House disclosures', shown: dashboardFigure('house-office-spending', 'House disclosures'), truth: rowTotal('house_disclosure_filings', 'filing_id') },
  {
    covers: 'foreign-agent-registrations',
    what: 'registrants without a reported end',
    shown: dashboardFigure('foreign-agent-registrations', 'No termination reported'),
    truth: rowsWhere('fara_registrants', 'registration_status', 'no_termination_reported'),
  },
  { covers: 'company-ownership-and-boards', what: '10% owner links', shown: dashboardFigure('company-ownership-and-boards', '10% owner links'), truth: edgesOfType('ten_percent_owner_of') },
  { covers: 'sec-corporate-reports', what: 'SEC filings', shown: dashboardFigure('sec-corporate-reports', 'SEC filings'), truth: rowTotal('sec_filings', 'accession') },
  { covers: 'official-financial-disclosures', what: 'Senate transactions', shown: dashboardFigure('official-financial-disclosures', 'Senate transactions'), truth: rowTotal('senate_disclosure_transactions', 'report_id') },
  {
    covers: 'executive-orders-and-statements',
    what: 'Distinct order numbers',
    shown: dashboardFigure('executive-orders-and-statements', 'Distinct order numbers'),
    truth: async (source) => distinct((await source.rows('executive_order_observations', ['executive_order_number'])).map((r) => text(r.executive_order_number))),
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
      return shown?.kind === 'figure' ? { kind: 'text', text: shown.text } : null;
    },
    truth: async (source) => latest((await source.rows('fcc_filings', ['date_received'])).map((r) => day(r.date_received))),
  },
  { covers: 'gao-recommendations', what: 'Open recommendations', shown: dashboardFigure('gao-recommendations', 'Open recommendations'), truth: rowsWhere('gao_recommendations', 'status', 'Open') },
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
  { covers: 'agency-history', what: 'Agency records', shown: dashboardFigure('agency-history', 'Agency records'), truth: rowTotal('agency-registry-organizations', 'fr_id', 'refspec') },
  { covers: 'policy-topic-vocabularies', what: 'Relationships', shown: dashboardFigure('policy-topic-vocabularies', 'Relationships'), truth: rowTotal('atlas-relations', 'statement_id', 'refspec') },
  {
    covers: 'topic health',
    what: 'bills in the current Congress',
    shown: (site) => site.topicBillsThisCongress('health'),
    truth: async (source) => {
      const rows = await source.select('congress_bills', ['policy_area', 'congress'], (r) => text(r.policy_area) === 'Health');
      const current = Math.max(...rows.map((r) => Number(r.congress)));
      return rows.filter((r) => Number(r.congress) === current).length;
    },
  },
];

export const TRUTH_CASES: TruthCase[] = [...RECORD_CASES, ...DASHBOARD_CASES];
