import { RotateCcw } from 'lucide-react';
import { formatUtcShortDate } from '../../utils/civicPrimitives';
import { Button } from './Button';
import { Notice } from './Notice';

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
    <Notice
      tone="warn"
      className={className}
      action={
        onRefresh ? (
          <Button variant="secondary" size="default" onClick={onRefresh}>
            <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Retry live fetch</span>
          </Button>
        ) : undefined
      }
    >
      {message ? (
        <span>{message}</span>
      ) : (
        <span>
          <span className="font-semibold">
            {formattedDate
              ? `Showing cached catalog data as of ${formattedDate}${utcTime}.`
              : 'Showing cached catalog data.'}
          </span>{' '}
          <span>
            {sources && sources.length > 0
              ? `Live refresh failed for ${sources.join(' and ')}; displayed records reflect the last successful load.`
              : 'Displayed records reflect the last successful load.'}
          </span>
        </span>
      )}
    </Notice>
  );
}
