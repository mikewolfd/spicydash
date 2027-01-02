import type { DataTableColumn, DataTableRow } from '../types/visualizations.ts';
import { escapeCsvCell } from './civicPrimitives.ts';
import { formatRowCount, formatUsdBillions, formatUsdCompact } from './formatters.ts';

/** Every CSV file on the site is written here, one array of cells for each line. */
export function writeCsv(lines: readonly (readonly unknown[])[]): string {
  return lines.map((cells) => cells.map((cell) => escapeCsvCell(cell)).join(',')).join('\n');
}

function dollarsWithDigits(digits: number): (amount: number) => string {
  const format = new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD', minimumFractionDigits: digits, maximumFractionDigits: digits,
  });
  return (amount) => format.format(amount);
}

/** Every way that the site writes an amount or a count in a cell. */
const NUMBER_STYLES: ((value: number) => string)[] = [
  formatUsdCompact,
  formatUsdBillions,
  dollarsWithDigits(0),
  dollarsWithDigits(2),
  formatRowCount,
  (value) => value.toLocaleString('en-US'),
];

const SHORTENED_RE = /^[-+]?\$?[\d,.]+[KMBT]$/;

const UNIT_SUFFIX_RE =
  /\s*(?:Part D|Medicaid|combined|spending|revenue|expenses|firm income|in-house expenses|outside firm income|a year|\/yr)$/i;

/**
 * The full number behind a shown amount or count: 3295959973.22 for "$3.30B". Any other text stays
 * as shown. That covers a year, a range or a rank, whose sort value is not what the cell says.
 * The number comes from the source and is never read back from the text.
 */
export function exactCsvCell(shown: string, raw: unknown): string | number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return shown;
  const unsigned = shown.replace(/^\+/, '').replace(UNIT_SUFFIX_RE, '').trim();
  // Fifteen digits drop the noise that adding amounts leaves behind, as in 378413271.84000003.
  return NUMBER_STYLES.some((write) => write(raw) === unsigned) ? Number(raw.toPrecision(15)) : shown;
}

/** What a column heading must add once its cells are plain numbers, or when they are still short. */
function headingNote(shown: string[], exported: (string | number)[]): string {
  const exact = shown.filter((_, i) => typeof exported[i] === 'number');
  if (exact.length > 0 && exact.every((text) => text.includes('$'))) return ' (US dollars)';
  return exported.some((cell) => typeof cell === 'string' && SHORTENED_RE.test(cell)) ? ' (rounded)' : '';
}

/** A table's headings and cells for a CSV file, with the full number wherever the page shortens it. */
export function tableForCsv(
  columns: Pick<DataTableColumn, 'key' | 'label'>[],
  rows: Pick<DataTableRow, 'cells' | 'sortValues'>[]
): { headings: string[]; lines: (string | number)[][] } {
  const byColumn = columns.map(({ key, label }) => {
    const shown = rows.map((row) => row.cells[key] ?? '');
    const exported = shown.map((text, i) => exactCsvCell(text, rows[i].sortValues?.[key]));
    return { heading: `${label}${headingNote(shown, exported)}`, exported };
  });
  return {
    headings: byColumn.map((column) => column.heading),
    lines: rows.map((_, i) => byColumn.map((column) => column.exported[i])),
  };
}
