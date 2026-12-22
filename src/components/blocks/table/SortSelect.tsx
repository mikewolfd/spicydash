import type { DataTableColumn } from '../../../types/visualizations';
import { SelectField } from '../../ui/ControlRow';

export interface SortSelectProps {
  tableTitle: string;
  columns: Pick<DataTableColumn, 'key' | 'label' | 'sortable'>[];
  sortCol: string | null;
  sortDir: 'asc' | 'desc';
  onSelectSort: (col: string | null, dir: 'asc' | 'desc') => void;
}

/** Sort menu for layouts that have no clickable column headers (phones, record lists). */
export function SortSelect({
  tableTitle,
  columns,
  sortCol,
  sortDir,
  onSelectSort,
}: SortSelectProps) {
  const sortable = columns.filter((c) => c.sortable !== false);
  if (sortable.length === 0) return null;
  return (
    <SelectField
      aria-label={`Sort ${tableTitle}`}
      value={sortCol ? `${sortCol}:${sortDir}` : ''}
      onChange={(e) => {
        const splitAt = e.target.value.lastIndexOf(':');
        const column = e.target.value.slice(0, Math.max(0, splitAt));
        const direction = e.target.value.slice(splitAt + 1);
        onSelectSort(column || null, direction === 'asc' ? 'asc' : 'desc');
      }}
      className="max-w-full"
    >
      <option value="">Default order</option>
      {sortable.flatMap((c) =>
        (['asc', 'desc'] as const).map((dir) => (
          <option key={`${c.key}:${dir}`} value={`${c.key}:${dir}`}>
            {c.label} · {dir === 'asc' ? 'ascending' : 'descending'}
          </option>
        ))
      )}
    </SelectField>
  );
}
