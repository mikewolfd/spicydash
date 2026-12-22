import { useId, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { useIsPhone } from '../../hooks/useMediaQuery';
import { Button } from './Button';
import { ControlRow, SelectField } from './ControlRow';
import { GlossaryText } from './TermDef';

export interface ResponsiveTableColumn<T> {
  key: string;
  label: string;
  align?: 'left' | 'right';
  mono?: boolean;
  sortable?: boolean;
  isPrimaryTitle?: boolean;
  isWideText?: boolean;
  renderCell: (row: T, rowIdx: number) => ReactNode;
  hasValue?: (row: T) => boolean;
}

export interface ResponsiveDataTableProps<T> {
  rows: T[];
  rowKey: (row: T, idx: number) => string;
  columns: ResponsiveTableColumn<T>[];
  emptyText: string;
  caption?: string;
  sortCol?: string | null;
  sortDir?: 'asc' | 'desc';
  onSort?: (colKey: string) => void;
  renderRowAction?: (row: T, rowIdx: number) => ReactNode;
  hasRowAction?: boolean;
}

interface PhoneSortControlProps {
  columns: { key: string; label: string }[];
  sortCol?: string | null;
  sortDir: 'asc' | 'desc';
  onSort: (colKey: string) => void;
}

/** Stands in for the sortable column headers, which the phone list does not have. */
function PhoneSortControl({ columns, sortCol, sortDir, onSort }: PhoneSortControlProps) {
  const selectId = useId();
  const activeKey = columns.some((col) => col.key === sortCol) ? (sortCol ?? '') : '';
  const DirectionIcon = sortDir === 'asc' ? ArrowUp : ArrowDown;

  return (
    <ControlRow className="mb-3">
      <label htmlFor={selectId} className="shrink-0 text-xs font-semibold text-ink-secondary">
        Sort by
      </label>
      <SelectField
        id={selectId}
        value={activeKey}
        onChange={(e) => {
          if (e.target.value !== activeKey) onSort(e.target.value);
        }}
        className="min-w-0 flex-1"
      >
        {!activeKey && (
          <option value="" disabled>
            Original order
          </option>
        )}
        {columns.map((col) => (
          <option key={col.key} value={col.key}>
            {col.label}
          </option>
        ))}
      </SelectField>
      {activeKey && (
        <Button
          variant="secondary"
          onClick={() => onSort(activeKey)}
          aria-label={`${sortDir === 'asc' ? 'Ascending' : 'Descending'} order. Reverse the order`}
        >
          <DirectionIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{sortDir === 'asc' ? 'Ascending' : 'Descending'}</span>
        </Button>
      )}
    </ControlRow>
  );
}

export function ResponsiveDataTable<T>({
  rows,
  rowKey,
  columns,
  emptyText,
  caption,
  sortCol,
  sortDir = 'desc',
  onSort,
  renderRowAction,
  hasRowAction = false,
}: ResponsiveDataTableProps<T>) {
  const isPhone = useIsPhone();

  if (rows.length === 0) {
    return (
      <div className="rounded-md bg-subtle px-4 py-6 text-center font-sans text-sm text-ink-secondary">
        {emptyText}
      </div>
    );
  }

  if (isPhone) {
    const titleColIdx = Math.max(
      0,
      columns.findIndex((c) => c.isPrimaryTitle)
    );
    const titleCol = columns[titleColIdx];
    const metaCols = columns.filter((_, idx) => idx !== titleColIdx);
    const sortableCols = columns.filter((c) => c.sortable !== false);

    return (
      <>
        {onSort && sortableCols.length > 0 && (
          <PhoneSortControl
            columns={sortableCols}
            sortCol={sortCol}
            sortDir={sortDir}
            onSort={onSort}
          />
        )}
        <ul
          aria-label={caption}
          className="divide-y divide-line-subtle rounded-lg border border-line bg-card"
        >
          {rows.map((row, rowIdx) => {
            const actionNode = hasRowAction && renderRowAction ? renderRowAction(row, rowIdx) : null;
            return (
              <li
                key={rowKey(row, rowIdx)}
                data-phone-record="true"
                className="px-3.5 py-3"
              >
                {titleCol && (
                  <div
                    data-clamp-cell={titleCol.mono ? undefined : 'true'}
                    className={`font-sans text-sm font-semibold text-ink leading-snug line-clamp-3 ${
                      titleCol.mono ? 'font-mono civic-id-wrap' : ''
                    }`}
                  >
                    {titleCol.renderCell(row, rowIdx)}
                  </div>
                )}

                {metaCols.length > 0 && (
                  <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2">
                    {metaCols.map((col) => {
                      if (col.hasValue && !col.hasValue(row)) return null;
                      return (
                        <div
                          key={col.key}
                          className={col.isWideText ? 'col-span-2 min-w-0' : 'min-w-0'}
                        >
                          <dt className="font-sans text-xs font-medium text-ink-muted">
                            <GlossaryText text={col.label} />
                          </dt>
                          <dd
                            data-clamp-cell={col.mono ? undefined : 'true'}
                            className={`mt-0.5 leading-snug line-clamp-2 ${
                              col.mono
                                ? 'font-mono text-xs tabular-nums civic-id-wrap text-ink'
                                : 'font-sans text-xs text-ink'
                            }`}
                          >
                            {col.renderCell(row, rowIdx)}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                )}

                {actionNode && (
                  <div className="mt-2 pt-2 border-t border-line-subtle flex items-center justify-end">
                    {actionNode}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </>
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-card">
      <table className="w-full border-collapse text-left text-sm">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead className="bg-subtle border-b border-line">
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                aria-sort={
                  sortCol === col.key
                    ? sortDir === 'asc'
                      ? 'ascending'
                      : 'descending'
                    : undefined
                }
                className={`px-3 py-2.5 align-bottom font-sans text-xs font-semibold text-ink-secondary whitespace-nowrap ${
                  col.align === 'right' ? 'text-right' : 'text-left'
                }`}
              >
                {onSort && col.sortable !== false ? (
                  <button
                    type="button"
                    onClick={() => onSort(col.key)}
                    className={`inline-flex min-h-7 items-center gap-1 rounded-sm px-1 hover:text-link cursor-pointer ${
                      col.align === 'right' ? 'justify-end text-right' : 'text-left'
                    }`}
                  >
                    <span>{col.label}</span>
                    {sortCol === col.key ? (
                      <span aria-hidden="true">{sortDir === 'asc' ? '↑' : '↓'}</span>
                    ) : (
                      <ArrowUpDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    )}
                  </button>
                ) : (
                  <GlossaryText text={col.label} />
                )}
              </th>
            ))}
            {hasRowAction && (
              <th scope="col" className="px-3 py-2.5 text-right sr-only">
                Action
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-line-subtle">
          {rows.map((row, rowIdx) => (
            <tr key={rowKey(row, rowIdx)} className="hover:bg-subtle transition-colors">
              {columns.map((col, colIdx) => (
                <td
                  key={col.key}
                  className={`px-3 py-2.5 align-top ${
                    col.align === 'right' ? 'text-right' : 'text-left'
                  } ${
                    col.isPrimaryTitle || (colIdx === 0 && !col.mono)
                      ? 'min-w-52 max-w-lg'
                      : col.isWideText
                        ? 'min-w-44 max-w-md'
                        : ''
                  } ${
                    col.mono
                      ? 'font-mono text-xs tabular-nums whitespace-nowrap civic-id-wrap'
                      : 'font-sans text-sm text-ink'
                  }`}
                >
                  <div
                    data-clamp-cell={col.mono ? undefined : 'true'}
                    className={col.mono ? '' : 'line-clamp-4'}
                  >
                    {col.renderCell(row, rowIdx)}
                  </div>
                </td>
              ))}
              {hasRowAction && (
                <td className="px-3 py-2.5 text-right align-top whitespace-nowrap">
                  {renderRowAction ? renderRowAction(row, rowIdx) : null}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
