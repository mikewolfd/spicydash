/**
 * The one rule for official numbers: a number of a record that has a page here opens that page,
 * and any other opens the publisher's (see officialUrlComposer.ts). Tables, headers, search and
 * links to official sites all follow it, so no page decides this by itself.
 */
import { findDefinedRecord, findDefinedRecordAtUrl } from '../data/recordDefinitions.ts';
import type { CivicDestination, EntityArchetypeId } from '../types/navigation.ts';
import type { DataTableColumn, DataTableRow } from '../types/visualizations.ts';
import { composeOfficialSourceLink } from './officialUrlComposer.ts';

export type RecordPage = Extract<CivicDestination, { kind: 'archetype' }>;

/** The source lists laws from this Congress on. Its pages for them are the pages of their bills. */
const FIRST_CONGRESS_WITH_LAWS = 113;

const openPage = (archetype: EntityArchetypeId, key: string): RecordPage => ({ kind: 'archetype', archetype, key });

/** "119-21" for a public law with a page. A bare number needs a hint, since dockets look the same. */
function publicLawNumber(value: string, hint: string): string | undefined {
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
  const law = publicLawNumber(value, hint);
  if (law) return openPage('bill-diff', `pl-${law}`);
  const defined = findDefinedRecord(value, hint);
  return defined && openPage(defined.archetype, defined.key);
}

/** Our page for the record that an address on an official site shows. */
export function findRecordPageAtUrl(url: string): RecordPage | undefined {
  const defined = findDefinedRecordAtUrl(url);
  return defined && openPage(defined.archetype, defined.key);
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
