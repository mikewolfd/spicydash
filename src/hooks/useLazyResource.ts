import { useCallback, useEffect, useState } from 'react';
import { classifyFetchError, type SafeErrorInfo } from '../utils/userSafeError';
import { useSlowLoading } from './useSlowLoading';

export interface LazyResource<T> {
  data: T | null;
  loading: boolean;
  slow: boolean;
  error: string | null;
  retryable: boolean;
  retry: () => void;
}

/**
 * Loads `subject` the first time a page needs it and keeps it afterwards.
 * A failed load is tried again when the reader comes back to a page that needs
 * it, or presses Retry (which also asks the server for a fresh copy).
 */
export function useLazyResource<T>(
  isNeeded: boolean,
  load: (refresh: boolean, signal: AbortSignal) => Promise<T>,
  subject: string
): LazyResource<T> {
  const [request, setRequest] = useState<{ attempt: number; refresh: boolean } | null>(null);
  const [data, setData] = useState<T | null>(null);
  const [settled, setSettled] = useState<{ attempt: number; error: SafeErrorInfo | null } | null>(null);
  const [wasNeeded, setWasNeeded] = useState(false);

  if (isNeeded !== wasNeeded) {
    setWasNeeded(isNeeded);
    if (isNeeded && (request === null || settled?.error)) {
      setRequest({ attempt: (request?.attempt ?? 0) + 1, refresh: false });
    }
  }

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    load(request.refresh, controller.signal)
      .then((payload) => {
        if (controller.signal.aborted) return;
        setData(payload);
        setSettled({ attempt: request.attempt, error: null });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        console.warn(`[useLazyResource] could not load ${subject}:`, err);
        setSettled({ attempt: request.attempt, error: classifyFetchError(err, subject) });
      });
    return () => controller.abort();
    // One load per request; `load` and `subject` are fixed for each caller
  }, [request]);

  const retry = useCallback(
    () => setRequest((prev) => ({ attempt: (prev?.attempt ?? 0) + 1, refresh: true })),
    []
  );

  const loading = request !== null && settled?.attempt !== request.attempt;
  const error = loading ? null : settled?.error ?? null;
  return {
    data,
    loading,
    slow: useSlowLoading(loading),
    error: error?.userMessage ?? null,
    retryable: error?.retryable ?? true,
    retry,
  };
}
