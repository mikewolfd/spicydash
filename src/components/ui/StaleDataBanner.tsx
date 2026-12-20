import { AlertTriangle, RotateCcw } from 'lucide-react';
import { formatUtcShortDate } from '../../utils/civicPrimitives';

export interface StaleDataBannerProps {
  asOf?: string | null;
  sources?: string[];
  message?: string;
  onRefresh?: () => void;
  className?: string;
}

export function StaleDataBanner({
  asOf,
  sources,
  message,
  onRefresh,
  className = '',
}: StaleDataBannerProps) {
  const formattedDate = asOf ? formatUtcShortDate(asOf) || asOf : null;
  const utcTime = asOf && asOf.includes('T') ? ` (${asOf.slice(11, 16)} UTC)` : '';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#c9b484]/60 bg-[#fbf8ee] px-4 py-3 text-xs text-[#5d4a1f] ${className}`.trim()}
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <AlertTriangle
          className="h-4 w-4 shrink-0 text-[#8a6a1f]"
          aria-hidden="true"
        />
        {message ? (
          <span>{message}</span>
        ) : (
          <>
            <span className="font-semibold">
              {formattedDate
                ? `Showing cached catalog data as of ${formattedDate}${utcTime}.`
                : 'Showing cached catalog data.'}
            </span>
            <span className="text-[#5d4a1f]/90">
              {sources && sources.length > 0
                ? `Live refresh failed for ${sources.join(' and ')}; displayed records reflect the last successful load.`
                : 'Displayed records reflect the last successful load.'}
            </span>
          </>
        )}
      </div>
      {onRefresh && (
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1 rounded-md border border-[#c9b484] bg-white px-2.5 py-1 text-xs font-semibold text-[#5d4a1f] hover:bg-[#f7f1dd] cursor-pointer whitespace-nowrap"
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          <span>Retry live fetch</span>
        </button>
      )}
    </div>
  );
}
