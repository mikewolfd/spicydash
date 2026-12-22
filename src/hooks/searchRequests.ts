import type { MultiCatalogSearchResponse } from '../types/entities';
import { fetchMultiCatalogSearch } from '../utils/multiCatalogClient';
import { TtlCache } from '../utils/ttlCache';

/** One store for the search box suggestions and the results page, so the same words are asked once. */
const searchResponses = new TtlCache<MultiCatalogSearchResponse>({
  ttlMs: 5 * 60 * 1000,
  maxEntries: 40,
});

function searchKey(query: string, exact: boolean): string {
  return `${query.trim().toLowerCase()}|${exact ? 'exact' : 'corrected'}`;
}

export function readLoadedSearch(
  query: string,
  exact = false
): MultiCatalogSearchResponse | undefined {
  return searchResponses.get(searchKey(query, exact));
}

/** Loads a search once for all callers. Failures are not kept, so a retry asks again. */
export function loadSearch(query: string, exact = false): Promise<MultiCatalogSearchResponse> {
  return searchResponses.getOrLoad(searchKey(query, exact), () =>
    fetchMultiCatalogSearch(query, undefined, { exact })
  );
}
