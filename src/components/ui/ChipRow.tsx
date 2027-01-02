import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

/**
 * A group of filter chips with an overflow cue on phones and optional wrapping/collapse
 * so long filter strips never clip mid-word or bury results off-screen.
 */
export function ChipRow({
  label,
  className = '',
  singleLine = false,
  wrapMobile = false,
  collapsibleLabel,
  children,
}: {
  label: string;
  className?: string;
  /** Keep dynamically arriving filters from adding rows above visible results. */
  singleLine?: boolean;
  /** Wrap chips cleanly onto multiple rows on 390px mobile (e.g. 2-tab bars or compact filters). */
  wrapMobile?: boolean;
  /** Optional mobile toggle label (e.g. "Filters (16)") to collapse long chip strips on narrow screens. */
  collapsibleLabel?: string;
  children: ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const rowClasses = wrapMobile
    ? 'flex flex-wrap items-center gap-2 py-1'
    : singleLine
      ? 'chip-row-scroll -mx-1 flex items-center gap-2 overflow-x-auto px-1 py-1 *:shrink-0'
      : 'chip-row-scroll sm:shadow-none -mx-1 flex items-center gap-2 overflow-x-auto px-1 py-1 *:shrink-0 sm:flex-wrap sm:overflow-visible';

  if (collapsibleLabel) {
    return (
      <div className={className}>
        <button
          type="button"
          aria-expanded={mobileOpen}
          onClick={() => setMobileOpen((open) => !open)}
          className="sm:hidden inline-flex min-h-11 items-center gap-1.5 rounded-md border border-line-strong bg-card px-3 text-sm font-semibold text-ink cursor-pointer hover:border-accent-line hover:bg-subtle"
        >
          <span>{collapsibleLabel}</span>
          {mobileOpen ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-link" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-link" aria-hidden="true" />
          )}
        </button>
        <div
          role="group"
          aria-label={label}
          data-chip-row="true"
          className={`${mobileOpen ? 'mt-2 flex flex-wrap items-center gap-2 py-1' : 'hidden sm:flex sm:flex-wrap items-center gap-2 py-1'}`}
        >
          {children}
        </div>
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label={label}
      data-chip-row="true"
      className={`${rowClasses} ${className}`.trim()}
    >
      {children}
    </div>
  );
}
