import type { DataTableRow } from '../../../types/visualizations';

const collator = new Intl.Collator('en-US', { numeric: true, sensitivity: 'base' });

const MISSING_CELL_RE =
  /^(?:[-—–]+|n\/a|none listed|not (?:reported|listed|stated|available|disclosed|applicable)|unknown|undated)$/i;
const NUMBER_CELL_RE =
  /^([-−(]?)\s*\$?\s*([-−]?)(\d[\d,]*(?:\.\d+)?)\s*(K|M|B|T)?\)?\s*%?(?:\s+[a-z][a-z -]*)?$/i;
const NAMED_DATE_RE = /^[A-Z][a-z]{2,8}\.? \d{1,2}, \d{4}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SCALE: Record<string, number> = { k: 1e3, m: 1e6, b: 1e9, t: 1e12 };

type SortKey = number | string | null;
type CellReader = (text: string) => number | null;

export function readNumberCell(text: string): number | null {
  const m = text.match(NUMBER_CELL_RE);
  if (!m) return null;
  const magnitude = Number(m[3].replace(/,/g, '')) * (m[4] ? SCALE[m[4].toLowerCase()] : 1);
  return m[1] || m[2] ? -magnitude : magnitude;
}

function readDateCell(text: string): number | null {
  if (!NAMED_DATE_RE.test(text) && !ISO_DATE_RE.test(text)) return null;
  const ms = Date.parse(text);
  return Number.isNaN(ms) ? null : ms;
}

function cellText(row: DataTableRow, colKey: string): string {
  const text = (row.cells[colKey] ?? '').trim();
  return MISSING_CELL_RE.test(text) ? '' : text;
}

/**
 * A column without server sort values is ordered as numbers or dates only when
 * every filled cell reads that way, so names and codes keep text order. The
 * reading is used for order alone and is never shown or exported.
 */
function pickCellReader(rows: DataTableRow[], colKey: string): CellReader | null {
  const texts = rows.map((row) => cellText(row, colKey)).filter(Boolean);
  if (texts.length === 0) return null;
  return (
    [readDateCell, readNumberCell].find((read) =>
      texts.every((text) => read(text) !== null)
    ) ?? null
  );
}

function buildSortKeys(rows: DataTableRow[], colKey: string): Map<DataTableRow, SortKey> {
  const serverValues = rows
    .map((row) => row.sortValues?.[colKey])
    .filter((value) => value != null && value !== '');
  const readCell =
    serverValues.length === 0
      ? pickCellReader(rows, colKey)
      : typeof serverValues[0] === 'number'
        ? readNumberCell
        : null;
  return new Map(
    rows.map((row): [DataTableRow, SortKey] => {
      const serverValue = row.sortValues?.[colKey];
      if (serverValue != null && serverValue !== '') return [row, serverValue];
      const text = cellText(row, colKey);
      if (!text) return [row, null];
      return [row, readCell ? readCell(text) : text];
    })
  );
}

/** Sorts rows by one column. Rows with no value stay last in both directions. */
export function sortTableRows(
  rows: DataTableRow[],
  colKey: string,
  dir: 'asc' | 'desc'
): DataTableRow[] {
  const keys = buildSortKeys(rows, colKey);
  const sign = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const av = keys.get(a) ?? null;
    const bv = keys.get(b) ?? null;
    if (av === null || bv === null) {
      return av === bv ? 0 : av === null ? 1 : -1;
    }
    if (typeof av === 'number' && typeof bv === 'number') return sign * (av - bv);
    return sign * collator.compare(String(av), String(bv));
  });
}
