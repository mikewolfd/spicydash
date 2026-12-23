import { useEffect, useRef, useState } from 'react';
import { Clock, RotateCcw, WifiOff } from 'lucide-react';
import { readDownloadProgress } from '../../utils/downloadProgress';
import { Button } from './Button';
import { LoadingSkeleton } from './LoadingSkeleton';
import { Notice } from './Notice';

export const SLOW_LOAD_MESSAGE =
  'Still loading. This page is built from large public files, which can take a few minutes on a slow connection.';

/** Longer than a server's usual pause, and shorter than most people's patience. */
export const STALLED_AFTER_MS = 30_000;
const CHECK_EVERY_MS = 1000;
const MIN_SHOWN_BYTES = 100_000;

interface LoadWatch {
  /** Bytes that arrived since this message appeared. */
  bytes: number;
  isStalled: boolean;
}

/** Follows the downloads behind a loading message while it says that loading is slow. */
function useLoadWatch(isSlow: boolean): LoadWatch {
  const start = useRef({ bytes: readDownloadProgress().receivedBytes, at: Date.now() });
  const [watch, setWatch] = useState<LoadWatch>({ bytes: 0, isStalled: false });
  useEffect(() => {
    if (!isSlow) return;
    const check = () => {
      const { receivedBytes, lastArrival } = readDownloadProgress();
      setWatch({
        bytes: receivedBytes - start.current.bytes,
        isStalled: Date.now() - Math.max(lastArrival, start.current.at) > STALLED_AFTER_MS,
      });
    };
    check();
    const timer = setInterval(check, CHECK_EVERY_MS);
    return () => clearInterval(timer);
  }, [isSlow]);
  return watch;
}

/** A placeholder while something loads. When it takes long, it says whether data still arrives. */
export function LoadingState({
  label,
  isSlow,
  detail,
  variant,
  rows,
  className,
  onRetry,
}: {
  label: string;
  isSlow: boolean;
  detail?: string;
  variant: 'card' | 'cards' | 'table' | 'rows' | 'list';
  rows: number;
  className: string;
  onRetry?: () => void;
}) {
  const { bytes, isStalled } = useLoadWatch(isSlow);
  const firstLabel = useRef(label).current;
  if (isSlow && isStalled) {
    return (
      <Notice
        tone="warn"
        role="alert"
        title="Loading has stopped"
        className={className}
        action={
          <Button variant="secondary" onClick={onRetry ?? (() => window.location.reload())}>
            <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Try again</span>
          </Button>
        }
      >
        <p className="flex items-start gap-2 text-sm leading-relaxed">
          <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>No data has arrived for a while. Check your connection, then try again.</span>
        </p>
      </Notice>
    );
  }
  // A new label can come with a new place on the page. Then this is a new placeholder, because moving
  // the old one is a layout jump. The slow message is read out once, not again for each label.
  return (
    <div key={label} className={className}>
      <LoadingSkeleton label={label} variant={variant} rows={rows} />
      {isSlow && (
        <div className="mt-3 flex items-start gap-1.5 text-sm text-ink-muted">
          <Clock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
            <p role={label === firstLabel ? 'status' : undefined}>{detail ?? SLOW_LOAD_MESSAGE}</p>
            {bytes >= MIN_SHOWN_BYTES && <p>{(bytes / 1e6).toFixed(1)} MB downloaded so far.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
