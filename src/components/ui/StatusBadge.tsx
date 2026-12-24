import type { ReactNode } from 'react';
import { GlossaryText } from './TermDef';

export type StatusTone = 'ok' | 'warn' | 'err' | 'info' | 'neutral';

export interface StatusBadgeProps {
  tone?: StatusTone;
  icon?: ReactNode;
  title?: string;
  /** Set when the badge is part of a link or button. */
  inControl?: boolean;
  children: ReactNode;
  className?: string;
}

const TONE_CLASSES: Record<StatusTone, string> = {
  ok: 'border-ok-line bg-ok-bg text-ok-ink',
  warn: 'border-warn-line bg-warn-bg text-warn-ink',
  err: 'border-err-line bg-err-bg text-err-ink',
  info: 'border-info-line bg-info-bg text-info-ink',
  neutral: 'border-line bg-subtle text-ink-secondary',
};

export function StatusBadge({
  tone = 'neutral',
  icon,
  title,
  inControl = false,
  children,
  className = '',
}: StatusBadgeProps) {
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 font-sans text-xs font-semibold leading-tight ${TONE_CLASSES[tone]} ${className}`.trim()}
    >
      {icon}
      <span>
        {typeof children === 'string' ? (
          <GlossaryText text={children} as="label" inControl={inControl} />
        ) : (
          children
        )}
      </span>
    </span>
  );
}
