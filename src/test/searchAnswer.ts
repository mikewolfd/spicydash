import type { MultiCatalogSearchResponse } from '../types/entities.ts';

/** What `/api/search` answers when it finds nothing, with the given parts filled in. */
export function searchAnswer(
  parts: Partial<MultiCatalogSearchResponse> = {}
): MultiCatalogSearchResponse {
  return { query: '', matches: [], topics: [], dashboards: [], ...parts };
}
