import { SPICYENTITIES_POINTER_URL } from '../../../config/catalogUrls.ts';
import { asString as s } from '../../../utils/civicPrimitives.ts';
import { readRowsByRowGroupKey } from '../../core/parquetSlice.ts';
import { getCatalogManifest } from '../../manifestService.ts';

/**
 * Reads one source field per relationship, for facts that the in-memory link index leaves
 * out. Values are returned as stored: some hold control characters as separators.
 */
export async function readRelationshipField(
  match: { column: 'conflict' | 'relationship_type'; value: string },
  field: 'episode_evidence' | 'date_precision'
): Promise<Map<string, string>> {
  const manifest = await getCatalogManifest(SPICYENTITIES_POINTER_URL);
  const { rows } = await readRowsByRowGroupKey<Record<string, unknown>>(
    manifest,
    'projected_relationships',
    match.column,
    [match.value],
    ['relationship_key', match.column, field]
  );
  return new Map(rows.map((r) => [s(r.relationship_key), String(r[field] ?? '')]));
}
