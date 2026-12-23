import { RotateCcw } from 'lucide-react';
import { findSourceGuideForTable } from '../../data/sourceRegistry';
import { joinNames } from '../../utils/joinNames';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';

/** Says that a part of the page is missing because its source failed to load. */
export function UnreadSourcesNotice({ tables, onRetry }: { tables?: readonly string[]; onRetry: () => void }) {
  if (!tables || tables.length === 0) return null;
  const guides = tables.map((table) => findSourceGuideForTable(table)?.name);
  const names = [...new Set(guides.filter((name): name is string => name !== undefined))];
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
        {names.length > 0 && !guides.includes(undefined)
          ? `We couldn’t load this source: ${joinNames(names)}.`
          : 'We couldn’t load one or more sources.'}{' '}
        A section may be missing or incomplete, so don’t read a gap here as “none”.
      </p>
    </Notice>
  );
}
