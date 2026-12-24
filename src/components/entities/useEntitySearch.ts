import { useEffect, useState } from 'react';
import type { DirectoryEntityItem } from '../../types/spicyEntities.ts';
import { searchEntityNames } from '../../utils/entities/connectionFiles.ts';

const TYPING_PAUSE_MS = 200;

/** Names that match what the reader types. `failed` means that the list of names did not load. */
export function useEntitySearch(typed: string): { hits: DirectoryEntityItem[]; status: 'idle' | 'searching' | 'done' | 'failed' } {
  const query = typed.trim();
  const [result, setResult] = useState<{ query: string; hits: DirectoryEntityItem[]; failed: boolean } | null>(null);

  useEffect(() => {
    if (query.length < 3) return;
    const controller = new AbortController();
    const finish = (hits: DirectoryEntityItem[], failed: boolean) => {
      if (!controller.signal.aborted) setResult({ query, hits, failed });
    };
    const timer = window.setTimeout(() => {
      searchEntityNames(query, { signal: controller.signal }).then(
        (hits) => finish(hits, false),
        // Expected: the page can still open a pasted ID, and says that the names did not load.
        () => finish([], true)
      );
    }, TYPING_PAUSE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  if (query.length < 3) return { hits: [], status: 'idle' };
  if (result?.query !== query) return { hits: result?.hits ?? [], status: 'searching' };
  return { hits: result.hits, status: result.failed ? 'failed' : 'done' };
}
