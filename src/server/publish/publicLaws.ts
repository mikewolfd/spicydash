/** The bill behind each public law number, so that a search for "P.L. 119-21" finds it. */
import { asString } from '../../utils/civicPrimitives.ts';
import type { PublicLawFile } from '../../utils/siteSearch.ts';
import { readFullTableColumns } from '../core/parquetSlice.ts';
import type { CatalogManifestCache } from '../manifestService.ts';

const PUBLIC_LAW_NUMBER = /^\d{2,3}-\d+$/;

export function listPublicLaws(rows: readonly Record<string, unknown>[]): PublicLawFile {
  const laws: PublicLawFile = {};
  for (const row of rows) {
    const number = asString(row.law_number).trim();
    const billId = asString(row.bill_id).trim();
    // Private laws have numbers of their own, which look the same.
    if (!billId || !PUBLIC_LAW_NUMBER.test(number) || /priv/i.test(asString(row.law_type))) continue;
    laws[number] = { billId, title: asString(row.title).trim() };
  }
  return laws;
}

export async function loadPublicLaws(manifest: CatalogManifestCache): Promise<PublicLawFile> {
  const { rows } = await readFullTableColumns(manifest, 'laws', ['law_number', 'law_type', 'bill_id', 'title']);
  return listPublicLaws(rows);
}
