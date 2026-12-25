import type { ReactNode } from 'react';
import { ClampedCell } from '../ui/ClampedCell';
import { GlossaryText } from '../ui/TermDef';

interface RecordField<T> {
  label: string;
  fullWidth?: boolean;
  mono?: boolean;
  render: (row: T) => ReactNode;
}

export function RecordList<T extends { id: string }>({
  rowsId,
  rows,
  fields,
  emptyText,
}: {
  rowsId?: string;
  rows: T[];
  fields: RecordField<T>[];
  emptyText: string;
}) {
  if (!rows.length) {
    return (
      <p className="rounded-md bg-subtle px-4 py-6 text-center font-sans text-sm text-ink-secondary">
        {emptyText}
      </p>
    );
  }
  return (
    <ul id={rowsId} className="divide-y divide-line-subtle rounded-lg border border-line bg-card">
      {rows.map((row) => (
        <li key={row.id} data-phone-record="true" className="px-4 py-4">
          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-2.5">
            {fields.map((field) => {
              const content = field.render(row);
              if (content == null) return null;
              return (
                <div
                  key={field.label}
                  className={field.fullWidth ? 'col-span-full min-w-0' : 'min-w-0'}
                >
                  <dt className="font-sans text-xs font-semibold text-ink-muted">
                    <GlossaryText text={field.label} />
                  </dt>
                  <dd
                    className={`mt-0.5 leading-snug ${
                      field.mono
                        ? 'font-mono text-xs tabular-nums civic-id-wrap text-ink'
                        : 'font-sans text-sm text-ink'
                    }`}
                  >
                    <ClampedCell clampClass="line-clamp-4">{content}</ClampedCell>
                  </dd>
                </div>
              );
            })}
          </dl>
        </li>
      ))}
    </ul>
  );
}
