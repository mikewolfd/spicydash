import { useCallback, useEffect, useMemo, useRef } from 'react';
import { nextEntryId, readSavedHistoryMeta, writeHistoryState } from './routeHistory';

const RESTORE_TIMEOUT_MS = 8000;

/**
 * Remembers how far down each history entry was scrolled and puts the reader
 * back there after Back or Forward, waiting for a long page to finish loading.
 * Any sign that the reader has moved on (a new page, a press, a key, the wheel)
 * stops the restoration at once.
 */
export function useScrollRestoration() {
  const entryIdRef = useRef<string>('');
  if (!entryIdRef.current) {
    entryIdRef.current = readSavedHistoryMeta()?.civicEntryId ?? nextEntryId();
  }
  const scrollByEntryRef = useRef<Map<string, number>>(new Map());
  const stopRestoreRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
    const saved = readSavedHistoryMeta();
    if (typeof saved?.civicScrollY === 'number') {
      scrollByEntryRef.current.set(saved.civicEntryId, saved.civicScrollY);
    }
    writeHistoryState(
      saved ?? { civicEntryId: entryIdRef.current, civicTrail: [] },
      undefined,
      true
    );
  }, []);

  const persistCurrentScroll = useCallback(() => {
    if (typeof window === 'undefined' || stopRestoreRef.current) return;
    scrollByEntryRef.current.set(entryIdRef.current, window.scrollY);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        persistCurrentScroll();
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (raf) window.cancelAnimationFrame(raf);
      stopRestoreRef.current?.();
    };
  }, [persistCurrentScroll]);

  /** Call before moving to another page. Returns the position saved for the page being left. */
  const leaveEntry = useCallback((): number => {
    persistCurrentScroll();
    stopRestoreRef.current?.();
    return scrollByEntryRef.current.get(entryIdRef.current) ?? window.scrollY;
  }, [persistCurrentScroll]);

  const startRestoration = useCallback((targetY: number) => {
    if (typeof window === 'undefined') return;
    stopRestoreRef.current?.();
    let stopped = false;
    const startedAt = Date.now();
    const stop = () => {
      if (stopped) return;
      stopped = true;
      stopRestoreRef.current = null;
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      window.clearInterval(intervalId);
      window.removeEventListener('wheel', stop);
      window.removeEventListener('touchstart', stop);
      window.removeEventListener('pointerdown', stop);
      window.removeEventListener('keydown', stop);
    };
    const apply = () => {
      if (stopped) return;
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      window.scrollTo({ top: Math.min(targetY, maxScroll), behavior: 'auto' });
      const reached = Math.abs(window.scrollY - targetY) <= 4 && maxScroll >= targetY - 4;
      if (reached || Date.now() - startedAt > RESTORE_TIMEOUT_MS) stop();
    };
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' && document.body ? new ResizeObserver(apply) : null;
    resizeObserver?.observe(document.body);
    const mutationObserver =
      typeof MutationObserver !== 'undefined' && document.body
        ? new MutationObserver(apply)
        : null;
    mutationObserver?.observe(document.body, { childList: true, subtree: true });
    const intervalId = window.setInterval(apply, 100);
    window.addEventListener('wheel', stop, { passive: true });
    window.addEventListener('touchstart', stop, { passive: true });
    window.addEventListener('pointerdown', stop, { passive: true });
    window.addEventListener('keydown', stop);
    stopRestoreRef.current = stop;
    window.requestAnimationFrame(apply);
  }, []);

  /** Moves tracking to another history entry; returns the scroll position saved for it. */
  const enterEntry = useCallback((entryId: string, initialY?: number): number | null => {
    entryIdRef.current = entryId;
    if (initialY !== undefined) scrollByEntryRef.current.set(entryId, initialY);
    return scrollByEntryRef.current.get(entryId) ?? null;
  }, []);

  return useMemo(
    () => ({ entryIdRef, enterEntry, leaveEntry, startRestoration }),
    [enterEntry, leaveEntry, startRestoration]
  );
}
