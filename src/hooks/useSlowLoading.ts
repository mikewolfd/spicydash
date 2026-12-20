import { useEffect, useState } from 'react';

export const SLOW_LOAD_THRESHOLD_MS = 4000;

/**
 * Flips to true after an async load remains pending longer than thresholdMs
 * (default 4 seconds per CL-UX-1 UX-22 Slow state).
 */
export function useSlowLoading(
  isLoading: boolean,
  thresholdMs = SLOW_LOAD_THRESHOLD_MS
): boolean {
  const [isSlow, setIsSlow] = useState(false);

  useEffect(() => {
    if (!isLoading) {
      setIsSlow(false);
      return;
    }
    setIsSlow(false);
    const timer = window.setTimeout(() => setIsSlow(true), thresholdMs);
    return () => window.clearTimeout(timer);
  }, [isLoading, thresholdMs]);

  return isLoading && isSlow;
}
