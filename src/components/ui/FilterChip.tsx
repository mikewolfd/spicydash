import type { AriaRole, ButtonHTMLAttributes, ReactNode } from 'react';

export interface FilterChipProps extends Pick<ButtonHTMLAttributes<HTMLButtonElement>, 'id' | 'aria-controls' | 'tabIndex'> {
  label: string;
  selected?: boolean;
  active?: boolean;
  onClick: () => void;
  count?: number | string;
  icon?: ReactNode;
  title?: string;
  disabled?: boolean;
  role?: AriaRole;
  variant?: 'solid' | 'tint';
  className?: string;
}

/** Interactive pill/tab button. Never renders glossary triggers or dotted underlines inside (WCAG 4.1.2). */
export function FilterChip({
  label,
  selected,
  active,
  onClick,
  count,
  icon,
  title,
  disabled = false,
  role,
  variant = 'solid',
  className = '',
  ...tabProps
}: FilterChipProps) {
  const isSelected = Boolean(selected ?? active);
  const toneClass = disabled
    ? 'border-line bg-subtle text-ink-muted font-medium cursor-not-allowed'
    : variant === 'tint'
      ? isSelected
        ? 'border-accent-line bg-tint text-link font-semibold cursor-pointer'
        : 'border-line-strong bg-card text-ink hover:border-accent-line hover:bg-subtle font-medium cursor-pointer'
      : isSelected
        ? 'border-accent-line bg-tint text-link font-semibold cursor-pointer'
        : 'border-line-strong bg-card text-ink hover:border-accent-line hover:bg-subtle font-medium cursor-pointer';

  const countClass =
    disabled
      ? 'bg-card text-ink-muted'
      : isSelected
        ? 'bg-card text-link'
        : 'bg-subtle text-ink-secondary';

  return (
    <button
      {...tabProps}
      type="button"
      role={role}
      title={title}
      disabled={disabled}
      aria-selected={role === 'tab' ? isSelected : undefined}
      aria-pressed={role === 'tab' ? undefined : isSelected}
      onClick={onClick}
      className={`inline-flex min-h-11 sm:min-h-0 sm:h-9 items-center gap-1.5 rounded-md border px-3 font-sans text-sm transition-colors ${
        role === 'tab' ? 'max-w-full whitespace-normal text-left' : 'whitespace-nowrap'
      } ${toneClass} ${className}`.trim()}
    >
      {icon}
      <span>{label}</span>
      {count != null && (
        <span
          className={`rounded-sm px-1.5 py-0.5 font-sans text-xs font-medium tabular-nums ${countClass}`}
        >
          {typeof count === 'number' ? count.toLocaleString('en-US') : count}
        </span>
      )}
    </button>
  );
}
