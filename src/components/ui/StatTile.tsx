import type { MouseEvent } from 'react';
import { ArrowDownRight } from 'lucide-react';
import type { CoverageState } from '../../types/coverage';
import { formatCoverageStatDisplay } from '../../utils/coverageDisplay';
import { formatTypographicMinus } from '../../utils/formatters';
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
  const hasOwnValue = String(value ?? '').trim() !== '';
  const rawDisplayedValue =
    formattedCoverage && !(formattedCoverage.isExactCount && hasOwnValue)
      ? formattedCoverage.displayValue
      : value;
  const displayedValue = formatTypographicMinus(rawDisplayedValue);
  const valueSizeClass =
    displayedValue.length > LONGEST_ONE_LINE_VALUE
      ? 'text-base sm:text-lg leading-snug break-words min-w-0'
      : 'text-lg sm:text-xl whitespace-nowrap';
  const note = sublabel && spellOutDates(sublabel);
  const displayedScopeNote = spellOutDates(scopeNote ?? formattedCoverage?.scopeNote ?? '');
  const displayedUnit =
    formattedCoverage && !formattedCoverage.isExactCount ? undefined : unit;
  const showJumpFooter = Boolean(href || actionLabel);

  const content = (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-2">
        <span className="font-sans text-xs font-semibold text-ink-secondary leading-snug">
          {label}
        </span>
      </div>
      <div className="mt-1.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 min-w-0">
        <span
          className={`num-tabular font-semibold ${valueSizeClass} ${effectiveToneClass}`}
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
          <GlossaryText text={note} />
        </p>
      )}
      {displayedScopeNote && (
        <p className="mt-1 font-sans text-xs leading-snug text-ink-muted">
          <GlossaryText text={displayedScopeNote} />
        </p>
      )}
      {(sourceCaption || showJumpFooter) && (
        <div className="mt-auto pt-2.5 flex flex-col gap-1.5">
          {sourceCaption && (
            <p className="border-t border-line-subtle pt-2 font-sans text-xs leading-snug text-ink-muted">
              {sourceCaption}
            </p>
          )}
          {showJumpFooter && (
            <span className="inline-flex items-center justify-end gap-0.5 font-sans text-xs font-semibold text-link group-hover:underline">
              <span>{actionLabel ?? 'See breakdown'}</span>
              <ArrowDownRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </span>
          )}
        </div>
      )}
    </div>
  );

  if (!isInteractive) {
    return (
      <div className={`h-full rounded-lg border border-line bg-card p-4 ${className}`.trim()}>
        {content}
      </div>
    );
  }

  const cover = {
    'aria-label': ariaLabel ?? [`${label}:`, displayedValue, displayedUnit].filter(Boolean).join(' '),
    onClick,
    className: 'absolute inset-0 h-full w-full rounded-lg cursor-pointer',
  };
  return (
    <div
      className={`group relative h-full min-h-11 rounded-lg border border-line bg-card p-4 transition-colors hover:border-accent-line hover:bg-subtle ${className}`.trim()}
    >
      {href ? <a href={href} {...cover} /> : <button type="button" {...cover} />}
      {content}
    </div>
  );
}
