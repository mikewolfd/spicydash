/**
 * The one rule for official numbers: a number of a record that has a page here opens that page,
 * and any other opens the publisher's (see officialUrlComposer.ts). Tables, headers, search and
 * links to official sites all follow it, so no page decides this by itself.
 */
import { findDefinedRecord, findDefinedRecordAtUrl, isDefinedRecordType, RECORD_DEFINITIONS } from '../data/recordDefinitions.ts';
import type { CivicDestination, EntityArchetypeId } from '../types/navigation.ts';
import type { RecordOpening } from '../types/entities.ts';
import type { DataTableColumn, DataTableRow } from '../types/visualizations.ts';
import { US_STATE_BY_ABBR } from './districtParser.ts';
import { composeOfficialSourceLink } from './officialUrlComposer.ts';

export type RecordPage = Extract<CivicDestination, { kind: 'archetype' }>;

/** The source lists laws from this Congress on. Its pages for them are the pages of their bills. */
const FIRST_CONGRESS_WITH_LAWS = 113;

const openPage = (archetype: EntityArchetypeId, key: string): RecordPage => ({ kind: 'archetype', archetype, key });

/** "119-21" for a public law with a page. A bare number needs a hint, since dockets look the same. */
function readPublicLaw(value: string, hint: string): string | undefined {
  const [, congress, number] =
    value.match(/^(?:Public Law|Pub\.?\s*L\.?|P\.?\s*L\.?)\s*(?:No\.?\s*)?(\d{2,3})-(\d{1,3})$/i) ??
    value.match(/^PLAW-(\d{2,3})publ(\d{1,3})$/i) ??
    (/public law|plaw|table3/i.test(hint) ? value.match(/^(\d{2,3})-(\d{1,3})$/) : null) ??
    [];
  return Number(congress) >= FIRST_CONGRESS_WITH_LAWS ? `${congress}-${number}` : undefined;
}

/** The key that the page of a bill also opens with: the number of the law it became. */
const LAW_KEY = /^pl-(\d{3}-\d{1,3})$/i;

export const publicLawOfKey = (key: string): string | undefined => key.trim().match(LAW_KEY)?.[1];

/** Our page for the record that an official number names. `hint` is what stands near it, such as a column name. */
export function findRecordPage(rawValue: string, hint = ''): RecordPage | undefined {
  const value = rawValue.trim();
  if (/^[A-Z]\d{6}$/.test(value)) return openPage('member-of-congress', value);
  if (/^C\d{8}$/.test(value)) return openPage('pac-committee', value);
  if (/^\d{2,3}-(?:hr|s|hjres|sjres|hconres|sconres|hres|sres)-[1-9]\d{0,4}$/i.test(value)) {
    return openPage('bill-diff', value.toLowerCase());
  }
  const order = value.match(/^(?:Executive\s+Order|E\.?O\.?)\s*(?:No\.?\s*)?(\d{4,5})$/i);
  if (order) return openPage('executive-order', order[1]);
  const rule = value.match(/^(?:RIN\s+)?(\d{4}-[A-Z]{2}\d{2})$/i);
  if (rule) return openPage('federal-rule', rule[1].toUpperCase());
  // Two letters name a state only where the label says so.
  if (/^state$/i.test(hint) && US_STATE_BY_ABBR[value]) return openPage('place-district', value);
  const law = readPublicLaw(value, hint);
  if (law) return openPage('bill-diff', `pl-${law}`);
  const defined = findDefinedRecord(value, hint);
  return defined && openPage(defined.archetype, defined.key);
}

/** Our page for a fact at the top of a record. A number of the record itself keeps its official link. */
export function pageOfFact(fact: RecordOpening['identifiers'][number], archetype: EntityArchetypeId): CivicDestination | undefined {
  if (fact.destination) return fact.destination;
  const page = findRecordPage(fact.value, fact.label);
  return page?.archetype === archetype ? undefined : page;
}

const BILL_TYPES_AT_CONGRESS: Record<string, string> = {
  'house-bill': 'hr',
  'senate-bill': 's',
  'house-joint-resolution': 'hjres',
  'senate-joint-resolution': 'sjres',
  'house-concurrent-resolution': 'hconres',
  'senate-concurrent-resolution': 'sconres',
  'house-resolution': 'hres',
  'senate-resolution': 'sres',
};

/** Our page for the record that an address on an official site shows. Addresses of its parts, such as a text, have none. */
export function findRecordPageAtUrl(url: string): RecordPage | undefined {
  const [, congress, billType, number] = url.match(/^https:\/\/www\.congress\.gov\/bill\/(\d{2,3})[a-z]{2}-congress\/([a-z-]+)\/(\d+)\/?$/) ?? [];
  const type = BILL_TYPES_AT_CONGRESS[billType];
  if (type) return openPage('bill-diff', `${congress}-${type}-${number}`);
  const [, lawCongress, lawNumber] = url.match(/^https:\/\/www\.govinfo\.gov\/link\/plaw\/(\d+)\/public\/(\d+)/) ?? [];
  if (lawCongress) return findRecordPage(`Public Law ${lawCongress}-${lawNumber}`);
  const defined = findDefinedRecordAtUrl(url);
  return defined && openPage(defined.archetype, defined.key);
}

/** The official page of a record, for a reader who finds that we do not have it. */
export function findOfficialPage(archetype: EntityArchetypeId, key: string): { url: string; label: string } | undefined {
  if (isDefinedRecordType(archetype)) {
    const { keyShape, officialPage } = RECORD_DEFINITIONS[archetype];
    const page = keyShape.test(key) ? officialPage(key) : undefined;
    return page && { url: page.url, label: `Look for ${key.toUpperCase()} on ${page.publisher}` };
  }
  const law = publicLawOfKey(key);
  const official = composeOfficialSourceLink(law ? `Public Law ${law}` : archetype === 'executive-order' && /^\d+$/.test(key) ? `EO ${key}` : key);
  return official ? { url: official.url, label: official.label } : undefined;
}

type CellHref = NonNullable<DataTableRow['cellHrefs']>[string];

export interface CellLink {
  /** Our own page, or another place that the source of the table chose. */
  destination?: CivicDestination;
  /** A page on an official site. */
  official?: Pick<CellHref, 'url' | 'label' | 'isAction'>;
}

/** Where one table cell leads. `isIdColumn` says that the column holds official numbers. */
export function linkOfCell(row: DataTableRow, col: DataTableColumn, isIdColumn: boolean): CellLink {
  const chosen = row.cellDestinations?.[col.key];
  if (chosen?.kind === 'external') return { official: { url: chosen.url, label: chosen.label } };
  if (chosen) return { destination: chosen };

  const value = row.cells[col.key] ?? '';
  const idType = col.officialIdType ?? col.label;
  const hint = row.cells.congress ? `${idType} ${row.cells.congress}` : idType;
  const href = row.cellHrefs?.[col.key];
  if (href?.isAction) return { official: href };
  if (href?.url) {
    const page = findRecordPage(value, hint) ?? findRecordPageAtUrl(href.url);
    return page ? { destination: page } : { official: href };
  }
  if (!isIdColumn || !value) return {};
  const page = findRecordPage(value, hint);
  return page ? { destination: page } : { official: composeOfficialSourceLink(value, hint) ?? undefined };
}
