/**
 * The lists on the pages of whole record types: the newest records of a type, or its best known.
 * Types in `DEFINED_RECORD_TYPES` list themselves by their page description, people, organizations
 * and laws come from the directory, and the rest read the table behind their pages.
 */
import { DEFINED_RECORD_TYPES, type DefinedRecordType, type EntityArchetypeId } from '../../types/navigation.ts';
import type { ListedRecord, RecordList, RecordNames } from '../../types/recordLists.ts';
import { asString as s, billWithCongress, formatIsoDate } from '../../utils/civicPrimitives.ts';
import { normalizeCaseName, normalizeDisplayName, normalizeHearingTitle } from '../../utils/displayNormalization.ts';
import { countOf } from '../../utils/joinNames.ts';
import { US_STATE_BY_ABBR } from '../../utils/districtParser.ts';
import { readHearingDate } from '../../utils/hearingDate.ts';
import { scanReleaseTable } from '../core/parquetSlice.ts';
import { dayOf, readField } from '../dossiers/definedRecords/buildDefinedRecord.ts';
import { DEFINED_LOOKUPS, DEFINED_PAGES } from '../dossiers/definedRecords/index.ts';
import type { PageSpec } from '../dossiers/definedRecords/pageSpec.ts';
import { hasRulePage } from '../dossiers/archetypes/ruleDocuments.ts';
import type { MultiCatalogDataCache } from '../graph/graphTypes.ts';
import { titleCaseOrg } from '../insights/core/coreTypes.ts';
import type { CatalogManifestCache } from '../manifestService.ts';
import { fmtReportedUsd } from '../reportedText.ts';
import { joinTo } from './lookupTables.ts';
import { listedPerson, listSearchNames } from './searchNames.ts';

type Row = Record<string, unknown>;
interface Candidate extends ListedRecord {
  /** Highest first. */
  place: string | number;
}

export const RECORDS_LISTED = 200;
const NEWEST_FIRST = 'Newest first';
/** In dollars, for one year. */
const LARGE_MEDICARE_PAYMENT = 5_000_000;
/** More than any record has links. */
const SEC_COMPANIES_FIRST = 1_000_000;
const CHAMBER_OF_CONGRESS = /^(?:(?:U\.S\.|United States) )?(?:House of Representatives|House|Senate)$/i;
const MOST_CONNECTED = 'Most connections to other records first';

const join = (...parts: string[]): string => parts.filter(Boolean).join(' · ');

export function firstOf(order: string, candidates: Iterable<Candidate>): RecordList {
  const byKey = new Map<string, Candidate>();
  for (const candidate of candidates) {
    if (!candidate.key || !candidate.title) continue;
    const known = byKey.get(candidate.key);
    if (!known || (typeof candidate.place === 'number' && candidate.place > Number(known.place))) byKey.set(candidate.key, candidate);
  }
  const isBefore = (a: Candidate, b: Candidate) =>
    typeof a.place === 'number' && typeof b.place === 'number' ? b.place - a.place : String(b.place).localeCompare(String(a.place));
  const records = [...byKey.values()].sort((a, b) => isBefore(a, b) || a.title.localeCompare(b.title)).slice(0, RECORDS_LISTED);
  return {
    order,
    records: records.map(({ key, title, detail }) => ({ key, title, detail })),
    ...(byKey.size > records.length ? { total: byKey.size } : {}),
  };
}

/** What a list needs of a row. Long texts are dropped at once, so a whole table fits in memory. */
function listedRow({ source, list }: PageSpec, row: Row): Row {
  const short = { ...row };
  for (const column of list.without ?? []) delete short[column];
  return source.shape ? source.shape.of(short) : short;
}

function listDefined({ source, list, newestBy, title, subtitle }: PageSpec, rows: Row[]): RecordList {
  if (newestBy) rows.sort((a, b) => formatIsoDate(b[newestBy]).localeCompare(formatIsoDate(a[newestBy])));
  return firstOf(
    list.order,
    rows.map((row) => {
      const key = s(row[source.keyColumn]);
      const place = row[list.sortBy];
      return {
        key,
        title: title({ key, row }),
        detail: join(...(list.detail ?? subtitle).map((field) => readField(field, row))),
        place: typeof place === 'number' ? place : formatIsoDate(place) || s(place),
      };
    })
  );
}

interface TableList {
  type: EntityArchetypeId;
  /** Newest first when absent. */
  order?: string;
  /** Set when `read` leaves out records that have a page. */
  hasMore?: boolean;
  table: string;
  columns: string[];
  read: (row: Row) => Candidate | undefined;
}

const TABLE_LISTS: readonly TableList[] = [
  {
    type: 'bill-diff',
    table: 'congress_bills',
    columns: ['bill_id', 'title', 'latest_action_date', 'latest_action_text'],
    read: (row) => ({
      key: s(row.bill_id),
      title: s(row.title),
      detail: join(billWithCongress(s(row.bill_id)), dayOf(row.latest_action_date), s(row.latest_action_text)),
      place: formatIsoDate(row.latest_action_date),
    }),
  },
  {
    type: 'federal-rule',
    table: 'federal_register_documents',
    columns: ['document_number', 'type', 'publication_date', 'title'],
    read: (row) => {
      const [number, day] = [s(row.document_number).trim(), formatIsoDate(row.publication_date)];
      if (!/rule/i.test(s(row.type)) || !hasRulePage(number, day)) return undefined;
      return { key: number, title: s(row.title).trim(), detail: join(s(row.type), dayOf(day)), place: day };
    },
  },
  {
    type: 'executive-order',
    table: 'executive_order_observations',
    columns: ['executive_order_number', 'document_number', 'signing_date', 'title', 'president_name'],
    read: (row) => {
      const number = s(row.executive_order_number);
      return {
        key: number || s(row.document_number),
        title: `${number ? `Executive Order ${number}: ` : ''}${s(row.title)}`,
        detail: join(s(row.president_name), dayOf(row.signing_date)),
        place: formatIsoDate(row.signing_date),
      };
    },
  },
  {
    type: 'nonprofit-527',
    table: 'irs527_form8871',
    columns: ['ein', 'organization_name', 'mailing_address_state', 'established_date'],
    read: (row) => {
      const [key, day] = [s(row.ein).replace(/\D/g, ''), formatIsoDate(row.established_date)];
      // Some notices give a date that has not come yet.
      if (key.length !== 9 || day > new Date().toISOString()) return undefined;
      return { key, title: normalizeDisplayName(s(row.organization_name)), detail: join(s(row.mailing_address_state), dayOf(day) && `Established ${dayOf(day)}`), place: day };
    },
  },
  {
    type: 'healthcare-provider',
    order: 'Highest Medicare payments in one year first',
    hasMore: true,
    table: 'cms_medicare_provider',
    columns: ['npi', 'last_or_organization_name', 'first_name', 'specialty', 'state', 'medicare_payment_usd', 'benefit_year'],
    read: (row) => {
      const paid = Number(row.medicare_payment_usd);
      // Over a million clinicians are paid less, which is too many to hold.
      if (!(paid >= LARGE_MEDICARE_PAYMENT)) return undefined;
      return {
        key: s(row.npi),
        title: normalizeDisplayName([s(row.first_name), s(row.last_or_organization_name)].filter(Boolean).join(' ')),
        detail: join(s(row.specialty), s(row.state), `${fmtReportedUsd(paid)} from Medicare in ${s(row.benefit_year)}`),
        place: paid,
      };
    },
  },
  {
    type: 'court-case',
    table: 'scdb_cases',
    columns: ['case_id', 'case_name', 'date_decision', 'maj_votes', 'min_votes'],
    read: (row) => ({
      key: s(row.case_id),
      title: normalizeCaseName(s(row.case_name)),
      detail: join(
        dayOf(row.date_decision) && `Decided ${dayOf(row.date_decision)}`,
        Number(s(row.maj_votes)) > 0 ? `${s(row.maj_votes)} to ${s(row.min_votes)}` : ''
      ),
      place: formatIsoDate(row.date_decision),
    }),
  },
  {
    type: 'hearing-video',
    table: 'hearing_transcripts',
    columns: ['package_id', 'title', 'held_date', 'congress'],
    read: (row) => {
      const day = readHearingDate(row.held_date, row.congress);
      return { key: s(row.package_id), title: normalizeHearingTitle(s(row.title)), detail: day ? `Held ${dayOf(day) || day}` : '', place: day };
    },
  },
  {
    type: 'foreign-principal',
    table: 'fara_foreign_principals',
    columns: ['registration_number', 'principal_name', 'country', 'registration_date'],
    read: (row) => ({
      key: `${s(row.registration_number)}::${s(row.principal_name)}`,
      title: titleCaseOrg(s(row.principal_name)),
      detail: join(normalizeDisplayName(s(row.country)), dayOf(row.registration_date) && `Registered ${dayOf(row.registration_date)}`),
      place: formatIsoDate(row.registration_date),
    }),
  },
];

/** Records of the directory, by type. */
export function listDirectory(data: MultiCatalogDataCache): Map<EntityArchetypeId, RecordList> {
  const byType = new Map<EntityArchetypeId, Candidate[]>();
  const add = (archetype: EntityArchetypeId, candidate: Candidate): void => {
    const list = byType.get(archetype);
    if (list) list.push(candidate);
    else byType.set(archetype, [candidate]);
  };
  const linksOf = (id: string | undefined): number => data.edgeCountByEntityId.get(id ?? '') ?? 0;
  const orders = new Map<EntityArchetypeId, string>([
    ['member-of-congress', 'Members serving now first, by name'],
    ['popular-act', NEWEST_FIRST],
    ['corporate-family', 'Companies that report to the SEC first, then the most connected'],
  ]);
  for (const { match } of listSearchNames(data)) {
    const { archetype, key, subtitle, rank } = match;
    if (match.engineGroup === 'people' || rank?.historical) continue;
    // The registry of agencies also holds the two chambers of Congress.
    if (archetype === 'federal-agency' && CHAMBER_OF_CONGRESS.test(match.title)) continue;
    const isLaw = archetype === 'popular-act';
    const title = isLaw ? match.title : normalizeDisplayName(match.title);
    const [congress, number] = (rank?.publicLaw ?? '').split('-').map(Number);
    const links = rank?.linkedRecords ?? linksOf(data.agencyOrg.get(key));
    const place = isLaw ? congress * 10_000 + (number || 0) : links + (rank?.registry === 'sec' ? SEC_COMPANIES_FIRST : 0);
    add(archetype, { key, title, detail: isLaw ? (subtitle ?? '') : directoryDetail(subtitle ?? '', match.archetypeLabel, links), place });
  }
  const people = [...data.people.byId.values()].map((person) => ({ person, links: linksOf(person.id) }));
  for (const { person, links } of people) {
    if (links === 0 && !person.bioguide) continue;
    const { key, archetype, archetypeLabel, title, subtitle, rank } = listedPerson(data, person).match;
    add(archetype, { key, title: normalizeDisplayName(title), detail: directoryDetail(subtitle ?? '', archetype === 'lobbyist-witness' ? '' : archetypeLabel, links), place: archetype === 'member-of-congress' ? Number(rank?.currentlyServing ?? false) : links });
  }
  return new Map(
    [...byType].map(([type, candidates]): [EntityArchetypeId, RecordList] => {
      const order = orders.get(type);
      if (order && type !== 'corporate-family') return [type, firstOf(order, candidates)];
      // The directory names only some records of a type, so its count would read as the count of all.
      const { total: _, ...list } = firstOf(order ?? MOST_CONNECTED, candidates);
      return [type, { ...list, hasMore: true }];
    })
  );
}

const LIST_ID = /^(?:SEC CIK|FEC C?\d|UEI|EIN) ?/;

/** What tells one listed record from the next. The heading of the list already names their type. */
function directoryDetail(subtitle: string, archetypeLabel: string, links: number): string {
  const parts = subtitle.split(' · ').filter((part) => part && !LIST_ID.test(part) && part !== archetypeLabel);
  return parts.length > 0 ? parts.join(' · ') : links > 0 ? countOf(links, 'connection', 'connections') : '';
}

const listStates = (): RecordList => ({
  order: 'By name',
  records: Object.entries(US_STATE_BY_ABBR)
    .map(([key, { name }]) => ({ key, title: name, detail: 'Elections, federal leases and Census figures' }))
    .sort((a, b) => a.title.localeCompare(b.title)),
});

export interface BuiltRecordLists {
  /** One list for each record type that has records to list. */
  lists: Map<EntityArchetypeId, RecordList>;
  names: RecordNames;
}

/** The records of a type that search finds by name, as its page description picks them. */
export function nameRecords({ source, list, title, subtitle }: PageSpec, rows: Row[]): RecordNames[DefinedRecordType] {
  return rows.filter((row) => list.inSearch?.(row)).map((row) => {
    const key = s(row[source.keyColumn]);
    return [key, title({ key, row }), join(...subtitle.map((field) => readField(field, row)))];
  });
}

export async function buildRecordLists(manifest: CatalogManifestCache, data: MultiCatalogDataCache): Promise<BuiltRecordLists> {
  const names: RecordNames = {};
  const lists = listDirectory(data);
  lists.set('place-district', listStates());
  for (const list of TABLE_LISTS) {
    const found: Candidate[] = [];
    await scanReleaseTable(manifest, list.table, list.columns, (rows) => {
      for (const row of rows) found.push(...[list.read(row)].filter((candidate) => candidate !== undefined));
    });
    const { total, ...first } = firstOf(list.order ?? NEWEST_FIRST, found);
    lists.set(list.type, { ...first, ...(list.hasMore ? { hasMore: true } : { total }) });
  }
  for (const lookup of DEFINED_LOOKUPS) {
    const type = DEFINED_RECORD_TYPES.find((defined) => DEFINED_PAGES[defined].source === lookup);
    if (!type) continue;
    const joined = await joinTo(lookup.table, manifest, data);
    const rows: Row[] = [];
    await scanReleaseTable(manifest, lookup.table, lookup.columns, (read) => {
      // A row without keys belongs to another list of the same table.
      for (const row of joined(read)) if (lookup.keysOf?.(row).length !== 0) rows.push(listedRow(DEFINED_PAGES[type], row));
    });
    lists.set(type, listDefined(DEFINED_PAGES[type], rows));
    if (DEFINED_PAGES[type].list.inSearch) names[type] = nameRecords(DEFINED_PAGES[type], rows);
  }
  return { lists, names };
}
