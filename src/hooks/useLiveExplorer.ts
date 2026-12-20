import { useCallback, useEffect, useRef, useState } from 'react';
import type { DashboardExploreResponse } from '../types/entities';
import type { ExplorerRequest } from '../utils/destinationModel';
import { fetchDashboardExplore } from '../utils/multiCatalogClient';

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
  const [data, setData] = useState<DashboardExploreResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const reqIdRef = useRef(0);

  useEffect(() => {
    setDraftQuery(activeQuery);
  }, [activeQuery]);

  useEffect(() => {
    const reqId = ++reqIdRef.current;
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
        pageSize: 25,
      },
      controller.signal
    )
      .then((res) => {
        if (reqIdRef.current !== reqId) return;
        setData(res);
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted || reqIdRef.current !== reqId) return;
        setError(
          err instanceof Error ? err.message : 'Unable to load searchable records.'
        );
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
  ]);

  const pushUpdate = useCallback(
    (patch: Partial<ExplorerRequest>) => {
      onExplore({
        query: patch.query !== undefined ? patch.query : activeQuery,
        filter: patch.filter !== undefined ? patch.filter : activeFilter,
        tab: patch.tab !== undefined ? patch.tab : activeTab || undefined,
        sort: patch.sort !== undefined ? patch.sort : activeSort || undefined,
        dir: patch.dir !== undefined ? patch.dir : activeSort ? activeDir : undefined,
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
        pushUpdate({ sort: colKey, dir: 'desc', page: 1 });
      }
    },
    [activeSort, activeDir, pushUpdate]
  );

  const buildCsvHref = useCallback(() => {
    const qs = new URLSearchParams({ format: 'csv' });
    if (activeQuery) qs.set('q', activeQuery);
    if (activeFilter && activeFilter !== 'all') qs.set('filter', activeFilter);
    if (data?.activeTab || activeTab) qs.set('tab', data?.activeTab || activeTab);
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
    loading,
    error,
    retry,
    pushUpdate,
    handleSort,
    buildCsvHref,
    startIdx,
    endIdx,
    hasFiltersActive,
  };
}
