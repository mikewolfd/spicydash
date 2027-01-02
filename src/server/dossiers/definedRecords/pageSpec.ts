/**
 * How the page of a defined record type (`DEFINED_RECORD_TYPES`) is described: which source tables
 * it reads and what each column means to a reader. `buildDefinedRecord.ts` turns a description and
 * the rows of one record into a page, so no type has a page of its own in code.
 */
import type { RecordPassage } from '../../../types/entities.ts';
import type { CivicDestination } from '../../../types/navigation.ts';
import type { DataTableColumn, KeyStat } from '../../../types/visualizations.ts';
import type { LookupTable, FiledTable } from '../../core/lookupFiles.ts';
import type { RawDossierRow } from '../dossierHelpers.ts';
import type { KeyedRows } from '../keyedReads.ts';

/** One value of a row. */
export interface Field {
  label: string;
  /** The column that holds it, or how to work it out. Empty means that the source does not say. */
  value: string | ((row: RawDossierRow) => string);
  as?: 'date' | 'count';
  /**
   * Our page for the value. Give none for a record that we may not have: only the shape of a link is
   * checked later. A fact can ask the related rows, which are missing while only the heading shows.
   */
  page?: (row: RawDossierRow, related?: PageRecord['related']) => CivicDestination | undefined;
  /** The page for the value on an official site. */
  url?: (row: RawDossierRow) => string | undefined;
}

export interface TableField extends Field, Pick<DataTableColumn, 'mono' | 'align' | 'fullWidth'> {
  key: string;
  /** A second line under the value. */
  note?: (row: RawDossierRow) => string;
}

export interface PageRecord {
  /** The key as the source writes it. */
  key: string;
  row: RawDossierRow;
  /** Rows of other tables, by the names in `PageSpec.related`. */
  related: Record<string, KeyedRows>;
}

export interface TableSpec {
  id: string;
  title: string;
  subtitle: string | ((record: PageRecord) => string);
  /** Where the rows come from: a name in `PageSpec.related`, or lists inside the record itself. */
  rows: string | ((record: Pick<PageRecord, 'key' | 'row'>) => RawDossierRow[]);
  /** Puts related rows in order, or keeps the first of them. They still count as their own source's. */
  arrange?: (rows: RawDossierRow[]) => RawDossierRow[];
  fields: TableField[];
  /** Said about the rows as a whole, such as what the list leaves out. */
  scopeNote?: (record: PageRecord) => string | undefined;
}

export interface RelatedRows {
  /** The catalog table, and what it holds. */
  table: string;
  role: string;
  read: (key: string, row: RawDossierRow) => Promise<KeyedRows>;
}

export interface PassageSpec extends Omit<RecordPassage, 'paragraphs' | 'isCut'> {
  /** As the source has it. */
  text: string;
}

/** How the page of the whole type lists its records. */
export interface ListSpec {
  order: string;
  /** The column that orders the list, highest first. */
  sortBy: string;
  /** Said about each record under its title. Without this, the subtitle of its page. */
  detail?: Field[];
  /** Source columns that no title or detail needs and that are large to read. */
  without?: string[];
  /** The records that search finds by name. Each adds about 60 bytes to a file that every search loads. */
  inSearch?: (row: RawDossierRow) => boolean;
}

export interface PageSpec {
  source: LookupTable;
  /** Reads the record's rows. It stands beside the columns, where the schema check can see both. */
  read: (key: string) => Promise<KeyedRows>;
  /** What the main table holds, for the list of sources. */
  role: string;
  /** Finds the record in the source table, where its number there is not the key of the page. */
  filterHint?: (key: string) => string;
  /** For a source that keeps older copies of a record: the date column that tells the newest. */
  newestBy?: string;
  related?: Record<string, RelatedRows>;
  title: (record: Pick<PageRecord, 'key' | 'row'>) => string;
  /** Shown under the title. Empty values are left out. */
  subtitle: Field[];
  summary: (record: PageRecord) => string;
  factsHeading: string;
  facts: Field[];
  stats?: (record: PageRecord) => KeyStat[];
  /** Official pages. Without this, the page in the record's definition. */
  links?: (record: PageRecord) => { label: string; url: string; primary?: boolean }[];
  /** A text that the source wrote about the record. It is shown as text, above the tables. */
  passage?: (record: Pick<PageRecord, 'key' | 'row'>) => PassageSpec | undefined;
  tables: TableSpec[];
  list: ListSpec;
}

/** Every table that the build has to file for a page. */
export interface PageLookups {
  lookups: LookupTable[];
  filed?: FiledTable<unknown>[];
}
