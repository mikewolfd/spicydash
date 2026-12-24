import { asString as s } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { countOf, joinNames, joinNamesUpTo } from '../../../utils/joinNames.ts';
import type { LookupTable } from '../../core/lookupFiles.ts';
import { readJsonTexts, readTextList } from '../../topicRules.ts';
import { linkTo, type RawDossierRow } from '../dossierHelpers.ts';
import { readKeyedRows } from '../keyedReads.ts';
import { dayOf } from './buildDefinedRecord.ts';
import type { PageSpec } from './pageSpec.ts';

/** The Treasury's file is XML, and the source keeps each part of it as a tree in JSON. */
interface XmlNode {
  name: string;
  attributes: [name: string, value: string][];
  content: (string | XmlNode)[];
}

function readTree(json: unknown): XmlNode {
  try {
    const content: unknown = JSON.parse(s(json) || '[]');
    return { name: '', attributes: [], content: Array.isArray(content) ? content : [] };
  } catch {
    // Expected: a cell without a tree says nothing.
    return { name: '', attributes: [], content: [] };
  }
}

const childrenOf = (node: XmlNode): XmlNode[] => node.content.filter((child) => typeof child !== 'string');
/** Names stand behind the address of the format: "{https://…}address". */
const isNamed = (node: XmlNode, name: string): boolean => node.name.replace(/^\{.*\}/, '') === name;
const findAll = (node: XmlNode, name: string): XmlNode[] =>
  childrenOf(node).flatMap((child) => (isNamed(child, name) ? [child] : findAll(child, name)));
const ownText = (node: XmlNode | undefined): string => (node ? node.content.filter((child) => typeof child === 'string').join('').trim() : '');
const textIn = (node: XmlNode, name: string): string => ownText(findAll(node, name)[0]);
const attributeOf = (node: XmlNode | undefined, name: string): string => node?.attributes.find(([key]) => key === name)?.[1] ?? '';

/** "BANK MASKAN" and "ESCARRA MALAVE, Hermann Eduardo", as people write them. */
export function nameOfSanctioned(name: string, kind: string): string {
  const [last, first] = kind === 'Individual' ? name.split(/,\s*(?=[^,]*$)/) : [name];
  return first ? `${first} ${normalizeDisplayName(last)}` : normalizeDisplayName(last);
}

function placesOf(json: unknown): string[] {
  const places = findAll(readTree(json), 'address').map((address) => {
    const city = findAll(address, 'addressPart').find((part) => textIn(part, 'type') === 'CITY');
    return [city && textIn(city, 'value'), textIn(address, 'country')].filter(Boolean).join(', ');
  });
  return [...new Set(places.filter(Boolean))];
}

function otherNamesOf(json: unknown, kind: string): string[] {
  const names = findAll(readTree(json), 'name').filter((name) => textIn(name, 'isPrimary') !== 'true');
  return [...new Set(names.map((name) => nameOfSanctioned(textIn(name, 'formattedFullName'), kind)).filter(Boolean))];
}

/** Only what describes a ship, an aircraft or an organization. What the source says of a person's birth and papers stays out. */
const detailsOf = (json: unknown, kind: string): RawDossierRow[] =>
  kind === 'Individual'
    ? []
    : findAll(readTree(json), 'feature').map((feature) => ({ type: textIn(feature, 'type').replace(/\s*[-:]\s*$/, ''), value: textIn(feature, 'value') })).filter(({ value }) => value);

const SANCTIONS: LookupTable = {
  table: 'ofac_entity_observations',
  keyColumn: 'entity_id',
  columns: [
    'entity_id', 'entity_type_raw', 'primary_names_json', 'names_json', 'programs_json', 'addresses_json', 'relationships_json',
    'features_json', 'list_memberships_json', 'legal_authorities_json',
  ],
  shape: {
    columns: ['entity_id', 'kind', 'name', 'other_names', 'programs', 'places', 'authorities', 'lists', 'listed_on', 'ties', 'details'],
    of: (row) => {
      const kind = s(row.entity_type_raw);
      const lists = findAll(readTree(row.list_memberships_json), 'sanctionsList');
      return {
        entity_id: s(row.entity_id),
        kind,
        name: nameOfSanctioned(readJsonTexts(row.primary_names_json)[0] ?? '', kind),
        other_names: otherNamesOf(row.names_json, kind),
        programs: findAll(readTree(row.programs_json), 'sanctionsProgram').map(ownText),
        places: placesOf(row.addresses_json),
        authorities: findAll(readTree(row.legal_authorities_json), 'legalAuthority').map(ownText),
        lists: lists.map(ownText),
        listed_on: lists.map((list) => attributeOf(list, 'datePublished')).filter(Boolean).sort()[0] ?? '',
        ties: findAll(readTree(row.relationships_json), 'relationship').map((tie) => {
          const other = findAll(tie, 'relatedEntity')[0];
          return { type: textIn(tie, 'type'), id: attributeOf(other, 'entityId'), name: ownText(other) };
        }),
        details: detailsOf(row.features_json, kind),
      };
    },
  },
  onlyFromLookup: true,
};

export const SANCTION_LOOKUPS = [SANCTIONS];

/** "IRAN-EO13846" is the Treasury's short form of a country and an order. */
const programOf = (code: string): string => {
  const [, place, order] = code.match(/^([A-Z]+)-EO(\d{5})$/) ?? [];
  return order ? `${normalizeDisplayName(place)}, Executive Order ${order}` : code;
};

const DETAIL_NAMES: Record<string, string> = { 'Organization Established Date': 'Established', 'Organization Type': 'Kind of organization', 'Target Type': 'Kind of target' };
/** The Treasury writes days as "27 Mar 2024". */
const detailText = (value: string): string => (/^\d{1,2} [A-Z][a-z]{2} \d{4}$/.test(value) ? dayOf(new Date(`${value} UTC`).toISOString()) : value);

const KINDS: Record<string, string> = { Entity: 'Organization', Individual: 'Person', Vessel: 'Ship', Aircraft: 'Aircraft' };
const kindOf = (row: RawDossierRow): string => KINDS[s(row.kind)] ?? s(row.kind);
/** The main list blocks property. The others forbid only some kinds of business. */
const isBlocked = (row: RawDossierRow): boolean => readTextList(row.lists).includes('SDN List');

export const SANCTION: PageSpec = {
  source: SANCTIONS,
  read: (key) => readKeyedRows(SANCTIONS, [key]),
  role: 'People, organizations, ships and aircraft under U.S. sanctions',
  title: ({ row }) => s(row.name) || `Sanctions entry ${s(row.entity_id)}`,
  subtitle: [
    { label: 'Kind', value: kindOf },
    { label: 'Place', value: (row) => readTextList(row.places)[0] ?? '' },
    { label: 'Listed', value: (row) => (dayOf(row.listed_on) ? `Listed ${dayOf(row.listed_on)}` : '') },
  ],
  summary: ({ row }) =>
    [
      `This ${kindOf(row).toLowerCase()} is under U.S. sanctions${dayOf(row.listed_on) ? `, on a Treasury list since ${dayOf(row.listed_on)}` : ''}.`,
      isBlocked(row) ? 'Americans generally may not do business with those on the main list, and what they own in the United States is frozen.' : 'It is not on the main list, so only some kinds of business with it are forbidden.',
    ].join(' '),
  factsHeading: 'Sanctions facts',
  facts: [
    { label: 'Kind', value: kindOf },
    { label: 'List', value: (row) => (isBlocked(row) ? 'Specially Designated Nationals (SDN), the main list' : joinNames(readTextList(row.lists))) },
    { label: 'Listed', value: 'listed_on', as: 'date' },
    { label: 'Program', value: (row) => readTextList(row.programs).map(programOf).join('; ') },
    { label: 'Places', value: (row) => joinNamesUpTo(readTextList(row.places), 4, 'places') },
    { label: 'Treasury ID', value: 'entity_id' },
  ],
  tables: [
    {
      id: 'sanction-authorities',
      title: 'Why it is listed',
      subtitle: 'The orders and laws that the Treasury names for this entry.',
      rows: ({ row }) => readTextList(row.authorities).map((name) => ({ name })),
      fields: [
        {
          key: 'name',
          label: 'Order or law',
          value: 'name',
          page: (row) => {
            const order = s(row.name).match(/^Executive Order (\d{5})\b/)?.[1];
            return order ? linkTo('executive-order', order) : undefined;
          },
        },
      ],
    },
    {
      id: 'sanction-ties',
      title: 'Tied to',
      subtitle: 'Others under sanctions that the Treasury connects with this one.',
      rows: ({ row }) => row.ties as RawDossierRow[],
      fields: [
        { key: 'name', label: 'Name', value: (row) => (/^[^a-z]+, .*[a-z]/.test(s(row.name)) ? nameOfSanctioned(s(row.name), 'Individual') : normalizeDisplayName(s(row.name))), page: (row) => (s(row.id) ? linkTo('sanction', s(row.id)) : undefined) },
        { key: 'type', label: 'Connection', value: 'type' },
      ],
    },
    {
      id: 'sanction-names',
      title: 'Other names',
      subtitle: ({ row }) => `The Treasury lists ${countOf(readTextList(row.other_names).length, 'other name')}.`,
      rows: ({ row }) => readTextList(row.other_names).map((name) => ({ name })),
      fields: [{ key: 'name', label: 'Name', value: 'name' }],
    },
    {
      id: 'sanction-details',
      title: 'Details on the list',
      subtitle: 'What the Treasury publishes to tell this one apart.',
      rows: ({ row }) => row.details as RawDossierRow[],
      fields: [
        { key: 'type', label: 'Detail', value: (row) => DETAIL_NAMES[s(row.type)] ?? s(row.type) },
        { key: 'value', label: 'Value', value: (row) => detailText(s(row.value)) },
      ],
    },
  ],
  list: { order: 'Newest first', sortBy: 'listed_on' },
};
