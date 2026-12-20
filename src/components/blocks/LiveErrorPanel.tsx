import { RotateCcw } from 'lucide-react';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';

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
    <Notice
      tone="err"
      role="alert"
      title={title}
      className={compact ? '' : 'p-5 sm:p-6'}
      action={
        onRetry ? (
          <Button variant="secondary" onClick={onRetry}>
            <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{retryLabel}</span>
          </Button>
        ) : undefined
      }
    >
      <p className="text-sm leading-relaxed text-err-ink max-w-2xl">{detail}</p>
      <p className="mt-1 text-xs text-err-ink">
        CivicLedger only displays live verified public records and does not substitute placeholder numbers when the catalog is temporarily unreachable.
      </p>
    </Notice>
  );
}
