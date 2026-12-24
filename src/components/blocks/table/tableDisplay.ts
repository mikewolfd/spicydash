import type { DataTableColumn, DataTableRow, DataTableSection } from '../../../types/visualizations';
import { spellOutDates } from '../../../utils/readerText';

/** A list this short is quicker to read than to filter, sort or download, so it shows whole and has no tools. */
const SHORT_LIST_ROWS = 12;

export const isShortList = ({ rows }: Pick<DataTableSection, 'rows'>): boolean => rows.length <= SHORT_LIST_ROWS;

/** True when the page holds every record of a short list, so a count of rows would tell nothing new. */
export const showsWholeList = (tbl: DataTableSection): boolean =>
  tbl.rows.length > 0 && isShortList(tbl) && (tbl.totalMatches ?? 0) <= tbl.rows.length && tbl.coverage?.state !== 'partial_sample';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The words of one cell. Dates read as they do in sentences; downloads keep the source's form. */
export const readCellText = (row: Pick<DataTableRow, 'cells'>, key: string): string => spellOutDates(row.cells[key] ?? '');

/** The type for official numbers and amounts is not for dates in words. */
export function withReadableDates<C extends Pick<DataTableColumn, 'key' | 'mono'>>(columns: C[], rows: Pick<DataTableRow, 'cells'>[]): C[] {
  return columns.map((col) =>
    col.mono && rows.some((row) => ISO_DATE.test(row.cells[col.key] ?? '') || /^[A-Z][a-z]{2} \d{1,2}, \d{4}$/.test(row.cells[col.key] ?? ''))
      ? { ...col, mono: false }
      : col
  );
}

/** Finds a filter's words in a cell, whichever way the reader writes a date. */
export const cellIncludes = (text: string | undefined, query: string): boolean =>
  Boolean(text) && [text!, spellOutDates(text!)].some((form) => form.toLowerCase().includes(query));
