import type { ReactNode } from 'react';
import { ArrowUpDown } from 'lucide-react';
import { useIsPhone } from '../../hooks/useMediaQuery';
import { ClampedCell } from './ClampedCell';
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
  /** ID for the element whose children are the rows, which ShowMore needs. */
  rowsId?: string;
  rows: T[];
  rowKey: (row: T, idx: number) => string;
  columns: ResponsiveTableColumn<T>[];
  emptyText: string;
  caption?: string;
  sortCol?: string | null;
  sortDir?: 'asc' | 'desc';
  /** Makes the column headers sort. On phones there are none, so the caller shows a SortSelect. */
  onSort?: (colKey: string) => void;
  renderRowAction?: (row: T, rowIdx: number) => ReactNode;
  hasRowAction?: boolean;
}

export function ResponsiveDataTable<T>({
  rowsId,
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

    return (
      <>
        <ul
          id={rowsId}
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
                  <ClampedCell
                    clampClass="line-clamp-4"
                    className={`font-sans text-sm font-semibold text-ink leading-snug ${
                      titleCol.mono ? 'font-mono civic-id-wrap' : ''
                    }`}
                  >
                    {titleCol.renderCell(row, rowIdx)}
                  </ClampedCell>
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
                            <GlossaryText text={col.label} as={rowIdx === 0 ? 'label' : 'prose'} />
                          </dt>
                          <dd className="mt-0.5">
                            <ClampedCell
                              clampClass="line-clamp-4"
                              className={`leading-snug ${
                                col.mono
                                  ? 'font-mono text-xs tabular-nums civic-id-wrap text-ink'
                                  : 'font-sans text-xs text-ink'
                              }`}
                            >
                              {col.renderCell(row, rowIdx)}
                            </ClampedCell>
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
                    <span><GlossaryText text={col.label} inControl /></span>
                    {sortCol === col.key ? (
                      <span aria-hidden="true">{sortDir === 'asc' ? '↑' : '↓'}</span>
                    ) : (
                      <ArrowUpDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    )}
                  </button>
                ) : (
                  <GlossaryText text={col.label} as="label" />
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
        <tbody id={rowsId} className="divide-y divide-line-subtle">
          {rows.map((row, rowIdx) => (
            <tr key={rowKey(row, rowIdx)} className="hover:bg-subtle transition-colors">
              {columns.map((col, colIdx) => (
                <td
                  key={col.key}
                  className={`px-3 py-2.5 align-top ${
                    col.align === 'right' ? 'text-right' : 'text-left'
                  } ${
                    col.isPrimaryTitle || (colIdx === 0 && !col.mono)
                      ? 'min-w-40 max-w-lg lg:min-w-52'
                      : col.isWideText
                        ? 'min-w-72 max-w-md'
                        : ''
                  } ${
                    col.mono
                      ? 'font-mono text-xs tabular-nums whitespace-nowrap civic-id-wrap text-ink'
                      : 'font-sans text-sm text-ink'
                  }`}
                >
                  {col.mono ? (
                    <div>{col.renderCell(row, rowIdx)}</div>
                  ) : (
                    <ClampedCell clampClass="line-clamp-4">{col.renderCell(row, rowIdx)}</ClampedCell>
                  )}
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
