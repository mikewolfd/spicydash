import type { ReactNode } from 'react';

export interface FilterChipProps {
  label: string;
  selected: boolean;
  onClick: () => void;
  count?: number | string;
  icon?: ReactNode;
  title?: string;
  variant?: 'solid' | 'tint';
  className?: string;
}

export function FilterChip({
  label,
  selected,
  onClick,
  count,
  icon,
  title,
  variant = 'solid',
  className = '',
}: FilterChipProps) {
  const toneClass =
    variant === 'tint'
      ? selected
        ? 'border-[#245c3a] bg-[#e9f1ea] text-[#1d4c30]'
        : 'border-[#dfe5dc] bg-white text-[#4f6055] hover:border-[#245c3a]'
      : selected
        ? 'border-[#245c3a] bg-[#245c3a] text-white'
        : 'border-[#dfe5dc] bg-white text-[#3a4a40] hover:border-[#245c3a]/60 hover:text-[#1a211d]';

  return (
    <button
      type="button"
      title={title}
      aria-pressed={selected}
      onClick={onClick}
      className={`inline-flex items-center gap-1 lg:gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] focus-visible:ring-offset-1 cursor-pointer ${toneClass} ${className}`.trim()}
    >
      {icon}
      <span>{label}</span>
      {count != null && (
        <span
          className={`font-mono text-xs tabular-nums ${
            selected && variant === 'solid' ? 'text-white/85' : 'text-muted'
          }`}
        >
          ({count})
        </span>
      )}
    </button>
  );
}
