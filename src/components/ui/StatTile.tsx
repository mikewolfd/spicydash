import type { MouseEvent } from 'react';
import { ArrowDown } from 'lucide-react';
import type { CoverageState } from '../../types/coverage';
import { formatCoverageStatDisplay } from '../../utils/coverageDisplay';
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
  // Coverage counts records. The figure itself can be money or a date, so it only gives way when it isn't exact.
  const displayedValue =
    formattedCoverage && !formattedCoverage.isExactCount ? formattedCoverage.displayValue : value;
  const displayedScopeNote = scopeNote ?? formattedCoverage?.scopeNote;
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
          className={`font-mono text-lg sm:text-xl font-semibold tabular-nums whitespace-nowrap ${effectiveToneClass}`}
        >
          {displayedValue}
        </span>
        {displayedUnit && (
          <span className="font-sans text-xs font-medium text-ink-muted">
            {displayedUnit}
          </span>
        )}
      </div>
      {sublabel && (
        <p className="mt-1.5 font-sans text-xs leading-snug text-ink-secondary">
          {isInteractive ? sublabel : <GlossaryText text={sublabel} />}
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
