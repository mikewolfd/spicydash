import { asString as s } from './civicPrimitives.ts';

/**
 * The source keeps every saved copy of a hearing transcript. This returns the latest copy of each
 * hearing, with the title of an earlier copy when the latest one has none.
 */
export function latestCopyPerHearing<Row extends Record<string, unknown>>(copies: readonly Row[]): Row[] {
  const latest = new Map<string, Row>();
  for (const copy of copies) {
    const id = s(copy.package_id);
    if (!id) continue;
    const kept = latest.get(id);
    const copyIsNewer = !kept || s(copy.last_modified) > s(kept.last_modified);
    const [newer, older] = copyIsNewer ? [copy, kept] : [kept, copy];
    latest.set(id, older && !s(newer.title) && s(older.title) ? { ...newer, title: older.title } : newer);
  }
  return [...latest.values()];
}
