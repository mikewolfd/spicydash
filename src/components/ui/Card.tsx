import type { ReactNode } from 'react';

export interface CardProps {
  children: ReactNode;
  className?: string;
  id?: string;
  as?: 'section' | 'div' | 'article';
  ariaLabel?: string;
  padding?: 'none' | 'compact' | 'default';
}

const PADDING_CLASSES: Record<NonNullable<CardProps['padding']>, string> = {
  none: '',
  compact: 'p-3 sm:p-4',
  default: 'p-4 sm:p-5 lg:p-6',
};

export function Card({
  children,
  className = '',
  id,
  as = 'section',
  ariaLabel,
  padding = 'default',
}: CardProps) {
  const Tag = as;
  return (
    <Tag
      id={id}
      aria-label={ariaLabel}
      className={`rounded-lg border border-line bg-card ${PADDING_CLASSES[padding]} ${className}`.trim()}
    >
      {children}
    </Tag>
  );
}

export interface CardWellProps {
  children: ReactNode;
  className?: string;
}

/**
 * Inner sub-section surface inside a Card. Never draws a nested card border or shadow.
 */
export function CardWell({ children, className = '' }: CardWellProps) {
  return (
    <div className={`rounded-md bg-subtle p-3 sm:p-4 ${className}`.trim()}>
      {children}
    </div>
  );
}
