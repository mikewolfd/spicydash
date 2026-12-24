import { useState } from 'react';

export interface LoadedOnOpen<T> {
  open: boolean;
  /** Null until it has loaded. */
  loaded: T | null;
  /** While nothing has loaded: whether it is on its way or did not arrive. */
  status: 'idle' | 'loading' | 'failed';
  toggle: () => Promise<void>;
}

/** Part of a page that is read when the reader opens it. Opening it again retries a failed read. */
export function useLoadOnOpen<T>(load: (() => Promise<T>) | undefined, initial: T | null = null, defaultOpen = initial !== null): LoadedOnOpen<T> {
  const [open, setOpen] = useState(defaultOpen);
  const [loaded, setLoaded] = useState<T | null>(initial);
  const [status, setStatus] = useState<LoadedOnOpen<T>['status']>('idle');

  async function toggle() {
    setOpen(!open);
    if (open || loaded !== null || status === 'loading' || !load) return;
    setStatus('loading');
    try {
      setLoaded(await load());
      setStatus('idle');
    } catch {
      // Expected: the source can be out of reach. The page says so.
      setStatus('failed');
    }
  }

  return { open, loaded, status, toggle };
}
