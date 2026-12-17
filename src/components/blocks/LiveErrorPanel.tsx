import { AlertTriangle, RotateCcw } from 'lucide-react';

interface LiveErrorPanelProps {
  title: string;
  detail: string;
  onRetry?: () => void;
  retryLabel?: string;
  compact?: boolean;
}

export function LiveErrorPanel({
  title,
  detail,
  onRetry,
  retryLabel = 'Retry live fetch',
  compact = false,
}: LiveErrorPanelProps) {
  return (
    <div
      role="alert"
      className={`rounded-xl border border-[#f0c7c2] bg-[#fff9f8] ${
        compact ? 'p-4' : 'p-6 sm:p-7'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <AlertTriangle
            className="mt-0.5 h-5 w-5 shrink-0 text-[#8c3b23]"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <h3
              className={`font-editorial font-normal text-[#1a211d] ${
                compact ? 'text-lg' : 'text-xl sm:text-2xl'
              }`}
            >
              {title}
            </h3>
            <p className="mt-1 text-xs sm:text-sm leading-relaxed text-[#5c362c] max-w-2xl">
              {detail}
            </p>
            <p className="mt-1.5 text-[11px] text-[#7a4b3f]">
              CivicLedger only displays live verified public records and does not
              substitute placeholder numbers when the catalog is temporarily
              unreachable.
            </p>
          </div>
        </div>

        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md bg-[#245c3a] px-4 py-2 text-xs sm:text-sm font-semibold text-white transition-colors hover:bg-[#1b472c] cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{retryLabel}</span>
          </button>
        )}
      </div>
    </div>
  );
}
