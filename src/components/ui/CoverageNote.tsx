import type { DashboardCatalogEntry } from '../../data/dashboardCatalog';
import { StatusBadge } from './StatusBadge';

export function CoverageNote({ note }: { note?: DashboardCatalogEntry['coverageNote'] }) {
  if (!note) return null;
  return (
    <p className="mt-3 text-xs leading-relaxed text-ink-secondary">
      <StatusBadge inControl tone={note.kind === 'scope' ? 'info' : 'warn'}>{note.label}</StatusBadge>{' '}
      {note.scopeText}
    </p>
  );
}
