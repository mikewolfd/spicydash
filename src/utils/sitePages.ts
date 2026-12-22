import type { SitePageMatch } from '../types/entities.ts';

/** The pages a search named, in its order. An id without a page here is left out. */
export function findSitePages<T extends { id: string }>(
  matches: readonly SitePageMatch[] | undefined,
  pages: readonly T[]
): T[] {
  const byId = new Map(pages.map((page) => [page.id, page]));
  return (matches ?? []).flatMap(({ id }) => byId.get(id) ?? []);
}
