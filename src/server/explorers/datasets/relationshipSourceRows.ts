import { SPICYENTITIES_POINTER_URL } from '../../../config/catalogUrls.ts';
import { asString as s } from '../../../utils/civicPrimitives.ts';
import { readRowsByRowGroupKey } from '../../core/parquetSlice.ts';
import { getCatalogManifest } from '../../manifestService.ts';

/** How exactly each date of one kind of relationship is known, which the in-memory link index leaves out. */
export async function readDatePrecisions(relationshipType: string): Promise<Map<string, string>> {
  const manifest = await getCatalogManifest(SPICYENTITIES_POINTER_URL);
  const { rows } = await readRowsByRowGroupKey<Record<string, unknown>>(
    manifest,
    'projected_relationships',
    'relationship_type',
    [relationshipType],
    ['relationship_key', 'relationship_type', 'date_precision']
  );
  return new Map(rows.map((r) => [s(r.relationship_key), s(r.date_precision)]));
}

/** What each source says about some relationships: one row per relationship, source and period. */
export async function readSourcePeriods(relationshipKeys: string[]): Promise<Record<string, unknown>[]> {
  const manifest = await getCatalogManifest(SPICYENTITIES_POINTER_URL);
  const { rows } = await readRowsByRowGroupKey<Record<string, unknown>>(
    manifest,
    'relationship_episodes',
    'relationship_key',
    relationshipKeys,
    ['relationship_key', 'asserted_by', 'episode_ordinal', 'valid_from', 'valid_through', 'date_precision']
  );
  return rows;
}
