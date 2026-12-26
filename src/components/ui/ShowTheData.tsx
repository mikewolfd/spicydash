import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

interface ShowTheDataProps {
  label?: string;
  description?: string;
  defaultOpen?: boolean;
  children: ReactNode;
  className?: string;
}

export function ShowTheData({
  label = 'Show the data',
  description = 'Tables, subject vocabularies, identifiers, and source records.',
  defaultOpen = false,
  children,
  className = '',
}: ShowTheDataProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section
      aria-label={label}
      className={`rounded-lg border border-line bg-card ${className}`.trim()}
    >
      <button
        type="button"
        aria-expanded={open}
        data-opens-section={open ? undefined : 'true'}
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full min-h-12 items-center justify-between gap-3 px-4 sm:px-5 py-3 text-left cursor-pointer hover:bg-subtle transition-colors rounded-lg"
      >
        <span className="min-w-0">
          <span data-page-section="true" className="block text-sm font-semibold text-ink">{label}</span>
          {description && (
            <span className="block text-xs text-ink-secondary mt-0.5">{description}</span>
          )}
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-link">
          <span>{open ? 'Hide' : 'Open'}</span>
          {open ? (
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          )}
        </span>
      </button>
      {open && (
        <div className="border-t border-line px-4 sm:px-5 py-5 space-y-6">
          {children}
        </div>
      )}
    </section>
  );
}
