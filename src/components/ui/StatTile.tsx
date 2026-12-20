import type { MouseEvent } from 'react';
import { ArrowDown } from 'lucide-react';

export interface StatTileProps {
  label: string;
  value: string | number;
  unit?: string;
  sublabel?: string;
  scopeNote?: string;
  href?: string;
  actionLabel?: string;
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
  href,
  actionLabel,
  tone = 'default',
  onClick,
  className = '',
}: StatTileProps) {
  const isInteractive = Boolean(href || onClick);
  const effectiveToneClass = isInteractive ? 'text-link' : VALUE_TONE_CLASSES[tone];

  const content = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="font-sans text-xs font-semibold text-ink-secondary">{label}</span>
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
          {value}
        </span>
        {unit && (
          <span className="font-sans text-xs font-medium text-ink-muted">
            {unit}
          </span>
        )}
      </div>
      {sublabel && (
        <p className="mt-1.5 font-sans text-xs leading-snug text-ink-secondary">{sublabel}</p>
      )}
      {scopeNote && (
        <p className="mt-1 font-sans text-xs leading-snug text-ink-muted">{scopeNote}</p>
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
