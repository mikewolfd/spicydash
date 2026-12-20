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
  default: 'text-[#1a211d]',
  forest: 'text-[#245c3a]',
  marigold: 'text-[#824e09]',
  crimson: 'text-[#b84434]',
  teal: 'text-[#2f6f8f]',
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
  const content = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#4f6055]">{label}</span>
        {href && (
          <ArrowDown
            className="h-3.5 w-3.5 shrink-0 text-[#245c3a] opacity-70 group-hover:opacity-100 transition-opacity"
            aria-hidden="true"
          />
        )}
      </div>
      <div className="mt-1 flex items-baseline gap-1.5 min-w-0">
        <span
          className={`font-mono text-xl font-semibold tabular-nums truncate ${VALUE_TONE_CLASSES[tone]}`}
        >
          {value}
        </span>
        {unit && (
          <span className="text-xs font-medium text-muted truncate">
            {unit}
          </span>
        )}
      </div>
      {sublabel && (
        <p className="mt-1.5 text-xs leading-snug text-[#4f6055]">{sublabel}</p>
      )}
      {scopeNote && (
        <p className="mt-1.5 text-xs leading-snug text-muted">{scopeNote}</p>
      )}
      {actionLabel && (
        <span className="mt-2 inline-block text-xs font-semibold text-[#245c3a] group-hover:underline">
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
        className={`group block rounded-xl border border-[#dfe5dc] bg-white p-4 transition-colors hover:border-[#245c3a] hover:bg-[#fcfcf7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] focus-visible:ring-offset-2 ${className}`.trim()}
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
        className={`group block w-full rounded-xl border border-[#dfe5dc] bg-white p-4 text-left transition-colors hover:border-[#245c3a] hover:bg-[#fcfcf7] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] focus-visible:ring-offset-2 ${className}`.trim()}
      >
        {content}
      </button>
    );
  }

  return (
    <div className={`rounded-xl border border-[#dfe5dc] bg-white p-4 ${className}`.trim()}>
      {content}
    </div>
  );
}
