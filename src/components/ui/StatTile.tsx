import type { MouseEvent } from 'react';
import { ArrowDown } from 'lucide-react';
import type { CoverageState } from '../../types/coverage';
import { formatCoverageStatDisplay } from '../../utils/coverageDisplay';
import { spellOutDates } from '../../utils/readerText';
import { GlossaryText } from './TermDef';

export interface StatTileProps {
  label: string;
  value: string | number;
  unit?: string;
  sublabel?: string;
  scopeNote?: string;
  sourceCaption?: string;
  coverage?: CoverageState;
  href?: string;
  actionLabel?: string;
  ariaLabel?: string;
  tone?: 'default' | 'forest' | 'marigold' | 'crimson' | 'teal';
  onClick?: (e: MouseEvent<HTMLElement>) => void;
  className?: string;
}

const VALUE_TONE_CLASSES: Record<NonNullable<StatTileProps['tone']>, string> = {
  default: 'text-ink',
  forest: 'text-link',
  marigold: 'text-warn-ink',
  crimson: 'text-err-ink',
  teal: 'text-info-ink',
};

/** Longer values, such as the name of a law, wrap instead of widening the page. */
const LONGEST_ONE_LINE_VALUE = 12;

export function StatTile({
  label,
  value,
  unit,
  sublabel,
  scopeNote,
  sourceCaption,
  coverage,
  href,
  actionLabel,
  ariaLabel,
  tone = 'default',
  onClick,
  className = '',
}: StatTileProps) {
  const isInteractive = Boolean(href || onClick);
  const effectiveToneClass = isInteractive ? 'text-link' : VALUE_TONE_CLASSES[tone];
  const formattedCoverage = coverage ? formatCoverageStatDisplay(coverage) : null;
  // The count of a complete source is not always the figure: dollars and dates keep their own value.
  const hasOwnValue = String(value ?? '').trim() !== '';
  const displayedValue =
    formattedCoverage && !(formattedCoverage.isExactCount && hasOwnValue)
      ? formattedCoverage.displayValue
      : value;
  const valueSizeClass =
    String(displayedValue).length > LONGEST_ONE_LINE_VALUE
      ? 'text-base sm:text-lg leading-snug break-words min-w-0'
      : 'text-lg sm:text-xl whitespace-nowrap';
  const note = sublabel && spellOutDates(sublabel);
  const displayedScopeNote = spellOutDates(scopeNote ?? formattedCoverage?.scopeNote ?? '');
  const displayedUnit =
    formattedCoverage && !formattedCoverage.isExactCount ? undefined : unit;

  const content = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="font-sans text-xs font-semibold text-ink-secondary">
          {isInteractive ? label : <GlossaryText text={label} />}
        </span>
        {href && (
          <ArrowDown
            className="h-3.5 w-3.5 shrink-0 text-link"
            aria-hidden="true"
          />
        )}
      </div>
      <div className="mt-1.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 min-w-0">
        <span
          className={`font-mono font-semibold tabular-nums ${valueSizeClass} ${effectiveToneClass}`}
        >
          {displayedValue}
        </span>
        {displayedUnit && (
          <span className="font-sans text-xs font-medium text-ink-muted">
            {displayedUnit}
          </span>
        )}
      </div>
      {note && (
        <p className="mt-1.5 font-sans text-xs leading-snug text-ink-secondary">
          {isInteractive ? note : <GlossaryText text={note} />}
        </p>
      )}
      {displayedScopeNote && (
        <p className="mt-1 font-sans text-xs leading-snug text-ink-muted">
          {isInteractive ? displayedScopeNote : <GlossaryText text={displayedScopeNote} />}
        </p>
      )}
      {sourceCaption && (
        <p className="mt-1 font-sans text-xs leading-snug text-ink-muted">
          {sourceCaption}
        </p>
      )}
      {actionLabel && (
        <span className="mt-2 inline-block font-sans text-xs font-semibold text-link group-hover:underline">
          {actionLabel}
        </span>
      )}
    </>
  );

  if (href) {
    return (
      <a
        href={href}
        aria-label={ariaLabel}
        onClick={onClick}
        className={`group block h-full min-h-11 rounded-lg border border-line bg-card p-4 transition-colors hover:border-accent-line hover:bg-subtle ${className}`.trim()}
      >
        {content}
      </a>
    );
  }

  if (onClick) {
    return (
      <button
        type="button"
        aria-label={ariaLabel}
        onClick={onClick}
        className={`group block h-full w-full min-h-11 rounded-lg border border-line bg-card p-4 text-left transition-colors hover:border-accent-line hover:bg-subtle cursor-pointer ${className}`.trim()}
      >
        {content}
      </button>
    );
  }

  return (
    <div className={`h-full rounded-lg border border-line bg-card p-4 ${className}`.trim()}>
      {content}
    </div>
  );
}
