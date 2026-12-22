import { useCallback, useEffect, useMemo, useState } from 'react';
import type { DashboardExploreResponse } from '../types/entities';
import type { ExplorerRequest } from '../utils/destinationModel';
import { fetchDashboardExplore } from '../utils/multiCatalogClient';
import { classifyFetchError } from '../utils/userSafeError';
import { useSlowLoading } from './useSlowLoading';

/**
 * Text reads best from A, while amounts, counts and dates are usually wanted
 * highest or newest first.
 */
function firstSortDirection(
  data: DashboardExploreResponse | null,
  colKey: string
): 'asc' | 'desc' {
  const column = data?.columns.find((col) => col.key === colKey);
  const isNumber =
    column?.align === 'right' ||
    data?.rows.some((row) => typeof row.sortValues?.[colKey] === 'number');
  const isDate = /\b(?:date|year|cycle|issued|filed|published|updated)\b/i.test(
    `${colKey} ${column?.label ?? ''}`
  );
  return isNumber || isDate ? 'desc' : 'asc';
}

export function useLiveExplorer(
  insightId: string,
  submitted: ExplorerRequest | undefined,
  onExplore: (request: ExplorerRequest) => void
) {
  const activeQuery = submitted?.query ?? '';
  const activeFilter = submitted?.filter ?? 'all';
  const activeTab = submitted?.tab ?? '';
  const activeSort = submitted?.sort ?? '';
  const activeDir: 'asc' | 'desc' = submitted?.dir === 'asc' ? 'asc' : 'desc';
  const activePage = submitted?.page ?? 1;

  const [draftQuery, setDraftQuery] = useState(activeQuery);
  const requestKey = JSON.stringify([
    insightId, activeQuery, activeFilter, activeTab, activeSort, activeDir, activePage,
  ]);
  const [loaded, setLoaded] = useState<{ key: string; data: DashboardExploreResponse } | null>(null);
  const [loading, setLoading] = useState(true);
  const slow = useSlowLoading(loading);
  const [error, setError] = useState<string | null>(null);
  const [errorRetryable, setErrorRetryable] = useState(true);
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    setDraftQuery(activeQuery);
  }, [activeQuery]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    fetchDashboardExplore(
      insightId,
      {
        q: activeQuery,
        filter: activeFilter,
        tab: activeTab || undefined,
        sort: activeSort || undefined,
        dir: activeSort ? activeDir : undefined,
        page: activePage,
        pageSize: 10,
      },
      controller.signal
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        setLoaded({ key: requestKey, data: res });
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        const info = classifyFetchError(err, 'searchable records');
        setError(info.userMessage);
        setErrorRetryable(info.retryable);
        setLoading(false);
      });

    return () => controller.abort();
  }, [
    insightId,
    activeQuery,
    activeFilter,
    activeTab,
    activeSort,
    activeDir,
    activePage,
    retryNonce,
    requestKey,
  ]);

  // While a new request runs the old rows stay on screen, dimmed. If it fails they
  // go, because they belong to other words or another filter than the page now shows.
  const rowsAreOutdated = Boolean(error) && loaded?.key !== requestKey;
  const data = useMemo<DashboardExploreResponse | null>(() => {
    if (!loaded) return null;
    return rowsAreOutdated
      ? { ...loaded.data, rows: [], totalRows: 0, totalPages: 0, page: 1 }
      : loaded.data;
  }, [loaded, rowsAreOutdated]);

  const pushUpdate = useCallback(
    (patch: Partial<ExplorerRequest>) => {
      // A sort column belongs to one tab; another tab may not have it
      const changesTab = patch.tab !== undefined && patch.tab !== activeTab;
      const keptSort = changesTab ? undefined : activeSort || undefined;
      onExplore({
        query: patch.query !== undefined ? patch.query : activeQuery,
        filter: patch.filter !== undefined ? patch.filter : activeFilter,
        tab: patch.tab !== undefined ? patch.tab : activeTab || undefined,
        sort: patch.sort !== undefined ? patch.sort : keptSort,
        dir: patch.dir !== undefined ? patch.dir : keptSort ? activeDir : undefined,
        page: patch.page !== undefined ? patch.page : 1,
      });
    },
    [onExplore, activeQuery, activeFilter, activeTab, activeSort, activeDir]
  );

  const handleSort = useCallback(
    (colKey: string) => {
      if (activeSort === colKey) {
        pushUpdate({
          sort: colKey,
          dir: activeDir === 'desc' ? 'asc' : 'desc',
          page: 1,
        });
      } else {
        pushUpdate({ sort: colKey, dir: firstSortDirection(data, colKey), page: 1 });
      }
    },
    [activeSort, activeDir, data, pushUpdate]
  );

  const buildCsvHref = useCallback(() => {
    const qs = new URLSearchParams({ format: 'csv' });
    if (activeQuery) qs.set('q', activeQuery);
    if (activeFilter && activeFilter !== 'all') qs.set('filter', activeFilter);
    const tab = activeTab || data?.activeTab;
    if (tab) qs.set('tab', tab);
    if (activeSort) {
      qs.set('sort', activeSort);
      qs.set('dir', activeDir);
    }
    return `/api/insights/${encodeURIComponent(insightId)}/explore?${qs.toString()}`;
  }, [insightId, activeQuery, activeFilter, data?.activeTab, activeTab, activeSort, activeDir]);

  const retry = useCallback(() => setRetryNonce((n) => n + 1), []);

  const startIdx =
    data && data.totalRows > 0 ? (data.page - 1) * data.pageSize + 1 : 0;
  const endIdx = data ? Math.min(data.page * data.pageSize, data.totalRows) : 0;
  const hasFiltersActive =
    Boolean(activeQuery.trim()) || (activeFilter !== '' && activeFilter !== 'all');

  return {
    activeFilter,
    activeSort,
    activeDir,
    draftQuery,
    setDraftQuery,
    data,
    /** False when the last request failed and there are no rows for it; not the same as "nothing matched". */
    hasRowsForRequest: data !== null && !rowsAreOutdated,
    loading,
    slow,
    error,
    errorRetryable,
    retry,
    pushUpdate,
    handleSort,
    buildCsvHref,
    startIdx,
    endIdx,
    hasFiltersActive,
  };
}
