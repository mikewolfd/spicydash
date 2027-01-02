import type { DashboardCatalogEntry } from '../../data/dashboardCatalog';
import { Notice } from './Notice';
import { StatusBadge } from './StatusBadge';

export function CoverageNote({ note, compact = false }: { note?: DashboardCatalogEntry['coverageNote']; compact?: boolean }) {
  if (!note) return null;
  if (note.kind === 'warning') {
    if (compact) return <StatusBadge inControl tone="warn" className="mt-3 whitespace-normal">{note.label}</StatusBadge>;
    return <Notice role="note" tone="warn" className="mt-3" title={note.label}>{note.scopeText}</Notice>;
  }
  return (
    <p className="mt-3 text-xs leading-relaxed text-ink-secondary">
      <StatusBadge inControl tone={note.kind === 'scope' ? 'info' : 'warn'} className="whitespace-normal">{note.label}</StatusBadge>{' '}
      {note.scopeText}
    </p>
  );
}
