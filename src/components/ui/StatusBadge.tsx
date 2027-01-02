import type { ReactNode } from 'react';
import { GlossaryText } from './TermDef';

/**
 * Semantic badge tiers:
 * - `neutral`: slate entity types ("Government body", "Federal agency") — never amber
 * - `warn`: amber coverage limits, staleness, and uncertainty ("2024 archive only", "Less certain")
 * - `err`: crimson/rust hard errors and legal invalidity ("Vacated", "Repealed", "Service unavailable")
 * - `live`: forest live workflow/enacted status ("Under OIRA Review · 201d", "Confirmed 51-47", "Passed 331-0")
 * - `closing`: ochre urgent deadline status ("Closes in 18d")
 * - `ok` / `info`: preserved semantic tones
 */
export type StatusTone = 'ok' | 'live' | 'closing' | 'warn' | 'err' | 'info' | 'neutral';

export interface StatusBadgeProps {
  tone?: StatusTone;
  icon?: ReactNode;
  title?: string;
  /** Set when the badge is part of a link, button, or tab. */
  inControl?: boolean;
  children: ReactNode;
  className?: string;
}

const TONE_CLASSES: Record<StatusTone, string> = {
  ok: 'border-ok-line bg-ok-bg text-ok-ink',
  live: 'border-live-line bg-live-bg text-live-ink',
  closing: 'border-closing-line bg-closing-bg text-closing-ink',
  warn: 'border-warn-line bg-warn-bg text-warn-ink',
  err: 'border-err-line bg-err-bg text-err-ink',
  info: 'border-info-line bg-info-bg text-info-ink',
  neutral: 'border-neutral-line bg-neutral-bg text-neutral-ink',
};

export function StatusBadge({
  tone = 'neutral',
  icon,
  title,
  inControl = true,
  children,
  className = '',
}: StatusBadgeProps) {
  const wrapClass = /\bwhitespace-/.test(className) ? '' : 'whitespace-nowrap';
  return (
    <span
      title={title}
      data-status-tone={tone}
      className={`inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 font-sans text-xs font-semibold leading-tight ${wrapClass} ${TONE_CLASSES[tone]} ${className}`.trim()}
    >
      {icon}
      <span>
        {typeof children === 'string' && !inControl ? (
          <GlossaryText text={children} as="label" />
        ) : (
          children
        )}
      </span>
    </span>
  );
}
