import { RotateCcw } from 'lucide-react';
import { findSourceGuideForTable } from '../../data/sourceRegistry';
import { findSourceTable } from '../../utils/sourceTableNames';
import { joinNames } from '../../utils/joinNames';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';

/** Says that a part of the page is missing because its source failed to load. */
export function UnreadSourcesNotice({ tables, onRetry }: { tables?: readonly string[]; onRetry: () => void }) {
  if (!tables || tables.length === 0) return null;
  const found = tables.map((table) => findSourceGuideForTable(table)?.name ?? findSourceTable(table)?.title);
  const known = [...new Set(found.filter((name): name is string => name !== undefined))];
  const names = found.includes(undefined) ? [...known, 'other sources'] : known;
  return (
    <Notice
      tone="warn"
      title="Part of this page couldn’t load"
      action={
        <Button variant="secondary" onClick={onRetry}>
          <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Try again</span>
        </Button>
      }
    >
      <p className="text-sm leading-relaxed">
        {known.length > 0
          ? `We couldn’t load ${joinNames(names)}.`
          : 'We couldn’t load one or more sources.'}{' '}
        A section may be missing or incomplete, so don’t read a gap here as “none”.
      </p>
    </Notice>
  );
}
