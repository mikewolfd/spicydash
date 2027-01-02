/**
 * Manages query-conditioned DDK dataset facets and server-side facet filtering
 * for `SearchResultsView`. Aborts stale requests on rapid typing, type-filter
 * switches, filter toggles, and unmount, and never breaks search results when
 * facets are unavailable (`409`/`501`/`404`/`403`).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { LiveSearchMatch } from '../types/entities';
import type {
  DdkFacetField,
  DdkFacetsClient,
  DdkFacetsResult,
  DdkFilteredSearchResult,
} from '../utils/ddkFacetsClient';
import { recheckSearchResponse } from '../utils/multiCatalogClient';
import { findSourceTable } from '../utils/sourceTableNames';

const FILTERED_SEARCH_LIMIT = 48;

export interface FacetTarget {
  catalogId: string;
  dataset: string;
  sourceLabel: string;
}

interface FilterState {
  baseKey: string;
  filters: Record<string, string[]>;
}

interface FacetOutcome {
  baseKey: string;
  requestKey: string;
  target: FacetTarget;
  facets: DdkFacetField[];
  totalMatching?: number;
  countsTruncated: boolean;
  unavailableShards?: number;
}

interface FilteredOutcome {
  requestKey: string;
  result: DdkFilteredSearchResult;
}

function hasVisibleFacetValue(facets: readonly DdkFacetField[]): boolean {
  return facets.some((field) => field.values.some((entry) => entry.count > 0));
}

function resolveCandidateTargets(
  matches: readonly LiveSearchMatch[],
  maxCandidates: number
): FacetTarget[] {
  const counts = new Map<string, { target: FacetTarget; count: number; firstIndex: number }>();
  for (let i = 0; i < matches.length; i++) {
    const match = matches[i];
    if (!match.dataset || match.catalog === 'curated') continue;
    const key = JSON.stringify([match.catalog, match.dataset]);
    const existing = counts.get(key);
    if (existing) {
      existing.count += 1;
      continue;
    }
    const sourceLabel = findSourceTable(match.dataset)?.title ?? match.archetypeLabel;
    counts.set(key, {
      target: { catalogId: match.catalog, dataset: match.dataset, sourceLabel },
      count: 1,
      firstIndex: i,
    });
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || a.firstIndex - b.firstIndex)
    .slice(0, maxCandidates)
    .map((item) => item.target);
}

function serializeFilters(filters: Readonly<Record<string, readonly string[]>>): string {
  const ordered = Object.keys(filters)
    .sort()
    .map((key) => [key, [...filters[key]].sort()] as const);
  return ordered.length > 0 ? JSON.stringify(ordered) : '';
}

function recheckMatches(query: string, matches: LiveSearchMatch[]): LiveSearchMatch[] {
  return recheckSearchResponse({ query, matches, topics: [], dashboards: [] }).matches;
}

export interface UseSearchFacetsOptions {
  query: string;
  exactOnly: boolean;
  collapseGroups?: boolean;
  activeTypeFilter: string;
  liveMatches: readonly LiveSearchMatch[];
  filteredLiveMatches: readonly LiveSearchMatch[];
  enabled: boolean;
  facetsClient?: DdkFacetsClient;
}

export function useSearchFacets({
  query,
  exactOnly,
  collapseGroups = true,
  activeTypeFilter,
  liveMatches: _liveMatches,
  filteredLiveMatches,
  enabled,
  facetsClient,
}: UseSearchFacetsOptions) {
  const trimmedQuery = query.trim();
  const scopeKey = JSON.stringify([trimmedQuery.toLowerCase(), exactOnly, activeTypeFilter]);

  const candidates = useMemo(() => {
    // Gate source-specific sub-facets strictly behind an active record-type pill
    // so "All types" never injects a random drawer above Result #1.
    if (!enabled || trimmedQuery.length < 2 || activeTypeFilter === 'all') return [];
    return resolveCandidateTargets(filteredLiveMatches, 1);
  }, [enabled, trimmedQuery, activeTypeFilter, filteredLiveMatches]);

  const candidatesKey = JSON.stringify(
    candidates.map((c) => [c.catalogId, c.dataset, c.sourceLabel] as const)
  );
  const stableCandidates = useMemo<FacetTarget[]>(() => {
    const parsed = JSON.parse(candidatesKey) as Array<[string, string, string]>;
    return parsed.map(([catalogId, dataset, sourceLabel]) => ({ catalogId, dataset, sourceLabel }));
  }, [candidatesKey]);
  const baseKey = JSON.stringify([scopeKey, candidatesKey]);

  const [filterState, setFilterState] = useState<FilterState>({ baseKey, filters: {} });
  const selectedFilters = useMemo(
    () => (filterState.baseKey === baseKey ? filterState.filters : {}),
    [filterState, baseKey]
  );
  const filtersSignature = useMemo(() => serializeFilters(selectedFilters), [selectedFilters]);
  const hasActiveFilters = filtersSignature.length > 0;
  const requestKey = JSON.stringify([baseKey, filtersSignature, collapseGroups]);

  const [facetOutcome, setFacetOutcome] = useState<FacetOutcome | null>(null);
  const [filteredOutcome, setFilteredOutcome] = useState<FilteredOutcome | null>(null);
  const [facetsRefreshErrorKey, setFacetsRefreshErrorKey] = useState<string | null>(null);
  const [loadingFacetsKey, setLoadingFacetsKey] = useState<string | null>(null);
  const [loadingFilteredKey, setLoadingFilteredKey] = useState<string | null>(null);

  const candidateTargetIds = useMemo(
    () => new Set(stableCandidates.map((c) => JSON.stringify([c.catalogId, c.dataset]))),
    [stableCandidates]
  );
  const lockedTarget =
    hasActiveFilters &&
    facetOutcome?.baseKey === baseKey &&
    candidateTargetIds.has(JSON.stringify([facetOutcome.target.catalogId, facetOutcome.target.dataset]))
      ? facetOutcome.target
      : null;

  useEffect(() => {
    if (!enabled || stableCandidates.length === 0) return;
    const controller = new AbortController();
    const { signal } = controller;

    setLoadingFacetsKey(requestKey);
    const resolveClient = async (): Promise<DdkFacetsClient> =>
      facetsClient ?? (await import('../utils/ddkFacetsClient')).ddkFacetsClient;
    const loadFacets = async () => {
      const client = await resolveClient();
      if (signal.aborted) return;
      const targets = lockedTarget ? [lockedTarget] : stableCandidates;
      for (const target of targets) {
        const result: DdkFacetsResult = await client.fetchFacets(
          {
            catalogId: target.catalogId,
            dataset: target.dataset,
            query: trimmedQuery,
            ...(hasActiveFilters ? { filters: selectedFilters } : {}),
          },
          { signal }
        );
        if (signal.aborted) return;
        if (result.status !== 'ok') continue;
        if (hasActiveFilters || hasVisibleFacetValue(result.facets) || targets.length === 1) {
          setFacetOutcome({
            baseKey,
            requestKey,
            target,
            facets: result.facets,
            totalMatching: result.totalMatching,
            countsTruncated: result.countsTruncated,
            unavailableShards: result.unavailableShards,
          });
          setFacetsRefreshErrorKey((prev) => (prev === requestKey ? null : prev));
          setLoadingFacetsKey(null);
          return;
        }
      }
      if (!signal.aborted) {
        if (hasActiveFilters) setFacetsRefreshErrorKey(requestKey);
        setLoadingFacetsKey(null);
      }
    };

    loadFacets().catch((err: unknown) => {
      if (signal.aborted) return;
      console.warn('[useSearchFacets] facet load aborted unexpectedly:', err);
      if (hasActiveFilters) setFacetsRefreshErrorKey(requestKey);
      setLoadingFacetsKey(null);
    });

    let activeFiltered = false;
    if (hasActiveFilters && lockedTarget) {
      activeFiltered = true;
      setLoadingFilteredKey(requestKey);
      resolveClient()
        .then((client) => {
          if (signal.aborted) return null;
          return client.fetchFilteredMatches(
            {
              catalogId: lockedTarget.catalogId,
              dataset: lockedTarget.dataset,
              query: trimmedQuery,
              exact: exactOnly,
              collapseGroups,
              filters: selectedFilters,
              limit: FILTERED_SEARCH_LIMIT,
            },
            { signal }
          );
        })
        .then((result) => {
          if (signal.aborted || !result) return;
          const checked =
            result.status === 'ok'
              ? { ...result, matches: recheckMatches(trimmedQuery, result.matches) }
              : result;
          setFilteredOutcome({ requestKey, result: checked });
          setLoadingFilteredKey(null);
        })
        .catch((err: unknown) => {
          if (signal.aborted) return;
          console.warn('[useSearchFacets] filtered search aborted unexpectedly:', err);
          setLoadingFilteredKey(null);
        });
    }

    return () => {
      controller.abort();
      setLoadingFacetsKey((prev) => (prev === requestKey ? null : prev));
      if (activeFiltered) setLoadingFilteredKey((prev) => (prev === requestKey ? null : prev));
    };
  }, [
    enabled,
    baseKey,
    requestKey,
    trimmedQuery,
    exactOnly,
    collapseGroups,
    stableCandidates,
    lockedTarget,
    hasActiveFilters,
    selectedFilters,
    facetsClient,
  ]);

  const toggleFilter = useCallback(
    (field: string, value: string) => {
      setFilterState((prev) => {
        const base = prev.baseKey === baseKey ? prev.filters : {};
        const current = base[field] ?? [];
        const exists = current.includes(value);
        const nextValues = exists ? current.filter((item) => item !== value) : [...current, value];
        const nextFilters = { ...base };
        if (nextValues.length > 0) nextFilters[field] = nextValues;
        else delete nextFilters[field];
        return { baseKey, filters: nextFilters };
      });
    },
    [baseKey]
  );

  const clearFilters = useCallback(() => {
    setFilterState({ baseKey, filters: {} });
  }, [baseKey]);

  const currentOutcome = facetOutcome?.baseKey === baseKey ? facetOutcome : null;
  const activeFilteredResult =
    hasActiveFilters && filteredOutcome?.requestKey === requestKey ? filteredOutcome.result : null;
  const filterError =
    activeFilteredResult?.status === 'unavailable'
      ? 'Could not apply this filter right now. Showing all matches instead.'
      : null;

  return {
    target: currentOutcome?.target ?? null,
    facets: currentOutcome?.facets ?? [],
    totalMatching: currentOutcome?.totalMatching,
    countsTruncated: currentOutcome?.countsTruncated ?? false,
    unavailableShards: currentOutcome?.unavailableShards,
    facetsStale: hasActiveFilters && facetsRefreshErrorKey === requestKey,
    selectedFilters,
    hasActiveFilters,
    loadingFacets: loadingFacetsKey === requestKey,
    loadingFiltered: hasActiveFilters && loadingFilteredKey === requestKey,
    filteredMatches: activeFilteredResult?.status === 'ok' ? activeFilteredResult.matches : null,
    filteredDegraded: activeFilteredResult?.status === 'ok' ? activeFilteredResult.degraded : false,
    filterError,
    toggleFilter,
    clearFilters,
  };
}
