/**
 * What the build adds to the rows of a lookup from other tables. A page reads the rows of one
 * record, and finding these facts for it would take whole tables or the whole directory.
 */
import { cfrKeyOf } from '../../data/cfrCitations.ts';
import { toUsCodeKey, usCodeKeyOf } from '../../data/usCodeCitations.ts';
import { asNumber, asString as s, formatIsoDate } from '../../utils/civicPrimitives.ts';
import { normalizeDisplayName, normalizeJudgeLookupName } from '../../utils/displayNormalization.ts';
import { readFullTableColumns, scanReleaseTable } from '../core/parquetSlice.ts';
import { createOfficeOwnerLookup } from '../dossiers/archetypes/memberOfficeSpending.ts';
import { cfrPartsOf, hasRulePage } from '../dossiers/archetypes/ruleDocuments.ts';
import { extractLobbyingRuleKeys } from '../dossiers/archetypes/ruleActionCard.ts';
import { partKeyOf, RULES_LISTED } from '../dossiers/definedRecords/cfrPart.ts';
import { isCommentingOrganization } from '../dossiers/definedRecords/docket.ts';
import { isRecentGrant } from '../dossiers/definedRecords/grantOpportunity.ts';
import { lawKeysOfCause } from '../dossiers/definedRecords/agencyLawsuit.ts';
import { createApaDocketLookup } from '../explorers/datasets/loperBrightRiskExplorer.ts';
import type { MultiCatalogDataCache } from '../graph/graphTypes.ts';
import { readRuleKind } from '../topicRules.ts';
import type { CatalogManifestCache } from '../manifestService.ts';
import { joinCountries } from './countryJoins.ts';
import { joinNonprofits } from './nonprofitJoins.ts';

type Row = Record<string, unknown>;
/** The row with what other tables say about it, or undefined to leave it out. */
export type LookupJoin = (row: Row) => Row | undefined;
export type JoinSource = Pick<MultiCatalogDataCache, 'edges' | 'externalEntityIdMap' | 'people' | 'popularActs'>;

const SECTION = /^\/us\/usc\/t0*(\d+a?)\/s(\d+[a-z]*(?:[–-]\d+[a-z]*)*)$/i;

function keyOfSection(identifier: unknown): string | undefined {
  const [, title, section] = s(identifier).match(SECTION) ?? [];
  return title && toUsCodeKey(title, section);
}

/** The newest edition of each title, and the last public law that it includes. */
async function newestEdition(manifest: CatalogManifestCache): Promise<{ through: string; ids: ReadonlySet<string> }> {
  const { rows } = await readFullTableColumns<Row>(manifest, 'uscode_editions', ['edition_id', 'release_point']);
  const place = (release: string) => release.split('-').reduce((sum, part) => sum * 10_000 + Number(part), 0);
  const through = rows.map((row) => s(row.release_point)).reduce((a, b) => (place(b) > place(a) ? b : a), '');
  if (!through) throw new Error('uscode_editions names no current edition of the U.S. Code');
  return { through, ids: new Set(rows.filter((row) => s(row.release_point) === through).map((row) => s(row.edition_id))) };
}

interface Outline {
  headings?: { text?: string }[];
  ancestors?: { tag?: string; attributes?: { identifier?: string } }[];
}

const isChapter = ({ tag }: { tag?: string }): boolean => /\}chapter$/.test(tag ?? '');
/** "CHAPTER 7—" and "JUDICIAL REVIEW" are "Chapter 7, Judicial Review". */
const nameChapter = (label: string, heading: string): string =>
  [normalizeDisplayName(label.replace(/[—–.\s]+$/, '')), normalizeDisplayName(heading)].filter(Boolean).join(', ');

async function readOutline(manifest: CatalogManifestCache, editions: ReadonlySet<string>) {
  const sections = new Map<string, { heading: string; status: string; chapterId: string }>();
  const chapters = new Map<string, string>();
  await scanReleaseTable(
    manifest,
    'uscode_edition_structure',
    ['edition_id', 'observation_kind', 'native_identifier', 'native_label', 'native_status', 'source_observation_json'],
    (rows) => {
      for (const row of rows) {
        if (!editions.has(s(row.edition_id))) continue;
        const id = s(row.native_identifier);
        const { headings, ancestors } = JSON.parse(s(row.source_observation_json)) as Outline;
        const heading = s(headings?.[0]?.text).replace(/\s+/g, ' ').trim();
        if (s(row.observation_kind) === 'xml-chapter') chapters.set(id, nameChapter(s(row.native_label), heading));
        else if (!sections.has(id)) {
          sections.set(id, { heading, status: s(row.native_status), chapterId: s(ancestors?.filter(isChapter).at(-1)?.attributes?.identifier) });
        }
      }
    }
  );
  return { sections, chapters };
}

function countOfEach(keys: Iterable<string | undefined>): Map<string, number> {
  const counts = new Map<string, number>();
  for (const key of keys) if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  return counts;
}

async function currentSectionKeys(manifest: CatalogManifestCache): Promise<ReadonlySet<string>> {
  const { ids } = await newestEdition(manifest);
  const keys = new Set<string>();
  await scanReleaseTable(manifest, 'uscode_edition_sections', ['edition_id', 'native_identifier'], (rows) => {
    for (const row of rows) {
      const key = ids.has(s(row.edition_id)) && keyOfSection(row.native_identifier);
      if (key) keys.add(key);
    }
  });
  return keys;
}

/** The section that a court recorded as the ground of a case, if the Code has it. */
const citedLaw = (cause: unknown, sections: ReadonlySet<string>): string | undefined => lawKeysOfCause(cause).find((key) => sections.has(key));

async function joinSections(manifest: CatalogManifestCache, { popularActs }: JoinSource): Promise<LookupJoin> {
  const [edition, sectionKeys, causes] = await Promise.all([
    newestEdition(manifest),
    currentSectionKeys(manifest),
    readFullTableColumns<Row>(manifest, 'court_dockets', ['cause']),
  ]);
  const { sections, chapters } = await readOutline(manifest, edition.ids);
  const lawsuits = countOfEach(causes.rows.map(({ cause }) => citedLaw(cause, sectionKeys)));
  const laws = new Map<string, Set<string>>();
  for (const { name, usc_title, usc_section } of popularActs) {
    const key = usCodeKeyOf(`${usc_title} U.S.C. ${usc_section.replace(/[).,;]+$/, '')}`);
    if (key) laws.set(key, (laws.get(key) ?? new Set()).add(name));
  }
  const filed = new Set<string>();
  return (row) => {
    // Quoted bills repeat the numbers of sections, and the source holds a few sections twice.
    if (!edition.ids.has(s(row.edition_id)) || s(row.source_context) !== 'main-body-candidate') return undefined;
    const key = keyOfSection(row.native_identifier);
    if (!key || filed.has(key)) return undefined;
    filed.add(key);
    const { heading, status, chapterId = '' } = sections.get(s(row.native_identifier)) ?? {};
    return { ...row, key, heading, status, chapter: chapters.get(chapterId), edition: edition.through, laws: [...(laws.get(key) ?? [])].sort(), lawsuits: lawsuits.get(key) ?? 0 };
  };
}

/** The judge is named in words only, so one is linked only when a single judge of that court fits. */
async function joinDockets(manifest: CatalogManifestCache, directory: JoinSource): Promise<LookupJoin> {
  const sections = await currentSectionKeys(manifest);
  const { judgeOfCourt } = createApaDocketLookup(directory);
  return (row) => {
    const judge = judgeOfCourt(normalizeJudgeLookupName(normalizeDisplayName(s(row.assigned_to))), s(row.court_id), formatIsoDate(row.date_filed));
    return { ...row, judge_id: judge?.kind === 'archetype' ? judge.key : '', law_key: citedLaw(row.cause, sections) ?? '' };
  };
}

/** For the list of dockets, which starts with those that drew the most comments. */
async function joinCommentCounts(manifest: CatalogManifestCache): Promise<LookupJoin> {
  const counts = new Map<string, number>();
  await scanReleaseTable(manifest, 'comments_index', ['docket_id', 'row_count'], (rows) => {
    for (const row of rows) counts.set(s(row.docket_id), (counts.get(s(row.docket_id)) ?? 0) + asNumber(row.row_count));
  });
  return (row) => ({ ...row, comments: counts.get(s(row.docket_id)) ?? 0 });
}

/** Keeps the first comment of each organization on a docket. The source has the comments of a docket together. */
async function joinCommenters(): Promise<LookupJoin> {
  let docket = '';
  let known = new Set<string>();
  return (row) => {
    if (s(row.docket_id) !== docket) [docket, known] = [s(row.docket_id), new Set()];
    const name = s(row.organization).replace(/\s+/g, ' ').trim();
    if (!name || known.has(name.toLowerCase()) || !isCommentingOrganization(name)) return undefined;
    known.add(name.toLowerCase());
    return { ...row, organization: name, posted_date: formatIsoDate(row.posted_date) };
  };
}

/** Adds the name that another table gives to an ID. */
const joinName = (idColumn: string, table: string, nameColumn: string, as: string) => async (manifest: CatalogManifestCache): Promise<LookupJoin> => {
  const { rows } = await readFullTableColumns<Row>(manifest, table, [idColumn, nameColumn]);
  const names = new Map(rows.map((row) => [s(row[idColumn]), s(row[nameColumn])]));
  return (row) => ({ ...row, [as]: names.get(s(row[idColumn])) ?? '' });
};

interface PartRule {
  number: string;
  date: string;
  name: string;
  kind: string;
}

const rulesByRelease = new WeakMap<CatalogManifestCache, Promise<Map<string, PartRule[]>>>();

/** The rules with a page here that name each part of the federal rule book, newest first. */
function readRulesByPart(manifest: CatalogManifestCache): Promise<Map<string, PartRule[]>> {
  const known = rulesByRelease.get(manifest);
  if (known) return known;
  const reading = (async () => {
    const rules = new Map<string, PartRule>();
    await scanReleaseTable(manifest, 'federal_register_documents', ['document_number', 'type', 'publication_date', 'title'], (rows) => {
      for (const row of rows) {
        const [number, date, kind] = [s(row.document_number).trim(), formatIsoDate(row.publication_date), s(row.type).trim()];
        if (readRuleKind(kind) && hasRulePage(number, date)) rules.set(number, { number, date, name: s(row.title).trim(), kind });
      }
    });
    const byPart = new Map<string, Map<string, PartRule>>();
    await scanReleaseTable(manifest, 'federal_register_cfr_references', ['document_number', 'title', 'part'], (rows) => {
      for (const row of rows) {
        const [rule, part] = [rules.get(s(row.document_number).trim()), partKeyOf(row)];
        if (rule && part) byPart.set(part, (byPart.get(part) ?? new Map<string, PartRule>()).set(rule.number, rule));
      }
    });
    return new Map([...byPart].map(([part, own]) => [part, [...own.values()].sort((a, b) => b.date.localeCompare(a.date))]));
  })();
  rulesByRelease.set(manifest, reading);
  return reading;
}

/** Keeps the newest edition of each part, since the table holds two. */
async function joinRuleBook(manifest: CatalogManifestCache): Promise<LookupJoin> {
  const rules = await readRulesByPart(manifest);
  const editions = new Map<string, { edition: string; sections: number }>();
  const { rows } = await readFullTableColumns<Row>(manifest, 'cfr_sections', ['title', 'part', 'section', 'edition_year']);
  for (const row of rows) {
    const [key, edition] = [partKeyOf(row), s(row.edition_year)];
    const known = editions.get(key);
    const newest = known && known.edition >= edition ? known : { edition, sections: 0 };
    if (newest.edition === edition && s(row.section)) newest.sections += 1;
    editions.set(key, newest);
  }
  return (row) => {
    const own = editions.get(partKeyOf(row));
    if (own?.edition !== s(row.edition_year)) return undefined;
    const changes = rules.get(partKeyOf(row)) ?? [];
    return { ...row, sections: own.sections, rules: changes.length, latest: changes[0]?.date ?? '' };
  };
}

async function joinRulesOfParts(manifest: CatalogManifestCache): Promise<LookupJoin> {
  const rules = await readRulesByPart(manifest);
  const listed = new Map([...rules].map(([part, own]) => [part, new Map(own.slice(0, RULES_LISTED).map((rule) => [rule.number, rule]))]));
  return (row) => {
    const own = listed.get(partKeyOf(row));
    const rule = own?.get(s(row.document_number).trim());
    if (!rule) return undefined;
    // A document can name the same part twice.
    own?.delete(rule.number);
    return { ...row, name: rule.name, kind: rule.kind };
  };
}

/** Which of the parts that a rule names are in the rule book, so that only those open a page. */
async function joinKnownParts(manifest: CatalogManifestCache): Promise<LookupJoin> {
  const { rows } = await readFullTableColumns<Row>(manifest, 'cfr_sections', ['title', 'part', 'part_granule']);
  const known = new Set(rows.filter((row) => row.part_granule === true).map(partKeyOf));
  return (row) => ({ ...row, known_parts: cfrPartsOf(row).flatMap((part) => cfrKeyOf(part) ?? []).filter((key) => known.has(key)) });
}

/** The member whose House office an account belongs to. Accounts without one, such as committees, are left out. */
async function joinOfficeOwners(manifest: CatalogManifestCache): Promise<LookupJoin> {
  const [members, terms] = await Promise.all([
    readFullTableColumns<Row>(manifest, 'members', ['bioguide_id', 'name_official_full', 'name_first', 'name_last', 'name_nickname']),
    readFullTableColumns<Row>(manifest, 'member_terms', ['bioguide_id', 'term_type', 'term_start', 'term_end']),
  ]);
  const ownerOf = createOfficeOwnerLookup(members.rows, terms.rows);
  return (row) => {
    const owner = s(row.row_kind) === 'summary' && ownerOf(s(row.organization));
    return owner ? { ...row, bioguide_id: owner } : undefined;
  };
}

async function joinLawTitles(manifest: CatalogManifestCache): Promise<LookupJoin> {
  const { rows } = await readFullTableColumns<Row>(manifest, 'laws', ['law_number', 'law_type', 'title', 'approved_date']);
  const laws = new Map(rows.filter((row) => !/priv/i.test(s(row.law_type))).map((row) => [s(row.law_number), row]));
  return (row) => {
    const law = laws.get(s(row.act_key) || s(row.law_number));
    return { ...row, law_title: s(law?.title), law_date: formatIsoDate(law?.approved_date) };
  };
}

async function joinRuleLobbying(manifest: CatalogManifestCache): Promise<LookupJoin> {
  const { rows } = await readFullTableColumns<Row>(manifest, 'lobbying_filings', [
    'filing_uuid', 'registrant_name', 'client_name', 'income', 'expenses', 'dt_posted', 'url',
  ]);
  const byUuid = new Map(rows.map((row) => [s(row.filing_uuid), row]));
  return (row) => {
    if (extractLobbyingRuleKeys(row.description).length === 0) return undefined;
    const filing = byUuid.get(s(row.filing_uuid));
    if (!filing) return row;
    return {
      ...row,
      registrant_name: s(filing.registrant_name),
      client_name: s(filing.client_name),
      income: filing.income,
      expenses: filing.expenses,
      dt_posted: filing.dt_posted,
      filing_url: s(filing.url),
    };
  };
}

export const LOOKUP_JOINS: Readonly<Record<string, (manifest: CatalogManifestCache, directory: JoinSource) => Promise<LookupJoin>>> = {
  uscode_edition_sections: joinSections,
  court_dockets: joinDockets,
  dockets: joinCommentCounts,
  comments: joinCommenters,
  grants_opportunity_observations: async () => (row) => (isRecentGrant(row) ? row : undefined),
  cfr_sections: joinRuleBook,
  federal_register_cfr_references: joinRulesOfParts,
  federal_register_documents: joinKnownParts,
  house_disbursements_summary: joinOfficeOwners,
  irs990_filings: joinNonprofits,
  foreign_assistance_observations: joinCountries,
  court_people_positions: joinName('court_id', 'court_courts', 'full_name', 'court_name'),
  court_people_educations: joinName('school_id', 'court_people_schools', 'name', 'school_name'),
  table3_records: joinLawTitles,
  law_code_sections: joinLawTitles,
  lobbying_activities: joinRuleLobbying,
};
