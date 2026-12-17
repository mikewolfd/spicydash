import type { ReactNode } from 'react';

interface RecordField<T> {
  label: string;
  fullWidth?: boolean;
  mono?: boolean;
  render: (row: T) => ReactNode;
}

// Use labeled fields for long text so source notes and recommendations can wrap across the record.
export function RecordList<T extends { id: string }>({ rows, fields, emptyText }: {
  rows: T[];
  fields: RecordField<T>[];
  emptyText: string;
}) {
  if (!rows.length) return <p className="py-6 text-center text-sm text-muted">{emptyText}</p>;
  return (
    <ul className="divide-y divide-[#dfe5dc]">
      {rows.map(row => (
        <li key={row.id} className="py-5 last:pb-0">
          <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(9rem,100%),1fr))] gap-x-4 gap-y-3">
            {fields.map(field => {
              const content = field.render(row);
              if (content == null) return null;
              return (
                <div key={field.label} className={field.fullWidth ? 'col-span-full' : ''}>
                  <dt className="text-xs font-semibold text-muted">{field.label}</dt>
                  <dd className={`mt-1 leading-relaxed [overflow-wrap:anywhere] ${field.mono ? 'font-mono text-xs' : 'text-sm'}`}>
                    {content}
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
