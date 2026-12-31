import type { ReactNode } from 'react';

/**
 * A group of filter chips. On phones they stay in one row that scrolls inside its own box,
 * so a long list of filters never pushes the results off the first screen.
 */
export function ChipRow({
  label,
  className = '',
  singleLine = false,
  children,
}: {
  label: string;
  className?: string;
  /** Keep dynamically arriving filters from adding rows above visible results. */
  singleLine?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      data-chip-row="true"
      className={`-mx-1 flex items-center gap-2 overflow-x-auto px-1 py-1 *:shrink-0 ${singleLine ? '' : 'sm:flex-wrap sm:overflow-visible'} ${className}`.trim()}
    >
      {children}
    </div>
  );
}
