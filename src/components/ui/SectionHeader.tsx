import type { ReactNode } from 'react';

export interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  headingLevel?: 'h2' | 'h3';
  action?: ReactNode;
  className?: string;
}

export function SectionHeader({
  title,
  subtitle,
  eyebrow,
  headingLevel = 'h2',
  action,
  className = '',
}: SectionHeaderProps) {
  const Heading = headingLevel;
  const headingClass =
    headingLevel === 'h2'
      ? 'font-editorial font-normal text-2xl text-[#1a211d]'
      : 'font-editorial font-normal text-xl text-[#1a211d]';

  return (
    <div
      className={`flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 ${className}`.trim()}
    >
      <div className="min-w-0">
        {eyebrow && (
          <div className="font-mono text-xs uppercase tracking-[0.06em] text-muted mb-1">
            {eyebrow}
          </div>
        )}
        <Heading className={headingClass}>{title}</Heading>
        {subtitle && (
          <p className="mt-1 text-xs sm:text-sm text-[#4f6055]">{subtitle}</p>
        )}
      </div>
      {action && <div className="shrink-0 self-start">{action}</div>}
    </div>
  );
}
