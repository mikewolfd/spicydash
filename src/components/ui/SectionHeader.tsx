import type { ReactNode } from 'react';
import { GlossaryText } from './TermDef';

export interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  headingLevel?: 'h2' | 'h3';
  action?: ReactNode;
  className?: string;
}

function isRedundantEyebrow(eyebrow: string, title: string): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const a = norm(eyebrow);
  const b = norm(title);
  if (!a || !b) return true;
  return a === b || b.includes(a) || a.includes(b);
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
      ? 'font-editorial font-semibold text-xl text-ink'
      : 'font-sans font-semibold text-lg text-ink';

  const showEyebrow = eyebrow && !isRedundantEyebrow(eyebrow, title);

  return (
    <div
      className={`flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 ${className}`.trim()}
    >
      <div className="min-w-0">
        {showEyebrow && (
          <div className="font-sans text-xs font-semibold text-ink-secondary mb-1">
            {eyebrow}
          </div>
        )}
        <Heading className={headingClass}>
          <GlossaryText text={title} as="label" />
        </Heading>
        {subtitle && (
          <p className="mt-1 font-sans text-sm text-ink-secondary max-w-prose">
            <GlossaryText text={subtitle} />
          </p>
        )}
      </div>
      {action && <div className="shrink-0 self-start">{action}</div>}
    </div>
  );
}
