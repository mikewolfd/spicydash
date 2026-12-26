import { SPICYENTITIES_POINTER_URL } from '../../../config/catalogUrls.ts';
import { asString as s, formatIsoDate } from '../../../utils/civicPrimitives.ts';
import { readRowsByRowGroupKey } from '../../core/parquetSlice.ts';
import { getCatalogManifest } from '../../manifestService.ts';

/** Reads one source field per relationship, for facts that the in-memory link index leaves out. */
export async function readRelationshipField(
  match: { column: 'conflict' | 'relationship_type'; value: string },
  field: 'date_precision'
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

/** What one source says about a relationship for one period. A date that the source leaves out is ''. */
export interface RelationshipEpisode {
  source: string;
  from: string;
  through: string;
  precision: string;
}

/** The episodes of each relationship: one source's together, and the source with the earliest start first. */
export function groupEpisodes(rows: readonly Record<string, unknown>[]): Map<string, RelationshipEpisode[]> {
  const bySource = new Map<string, Map<string, RelationshipEpisode[]>>();
  const inOrder = [...rows].sort((a, b) => Number(a.episode_ordinal) - Number(b.episode_ordinal));
  for (const row of inOrder) {
    const key = s(row.relationship_key);
    const source = s(row.asserted_by);
    if (!source) continue;
    const sources = bySource.get(key) ?? new Map<string, RelationshipEpisode[]>();
    const episodes = sources.get(source) ?? [];
    episodes.push({ source, from: formatIsoDate(row.valid_from), through: formatIsoDate(row.valid_through), precision: s(row.date_precision) });
    bySource.set(key, sources.set(source, episodes));
  }
  const placeOf = (episodes: RelationshipEpisode[]): string =>
    episodes.map(({ from, through, precision, source }) => [from, through, precision, source].join('\x1f')).sort()[0];
  return new Map(
    [...bySource].map(([key, sources]) => [
      key,
      [...sources.values()].sort((a, b) => (placeOf(a) < placeOf(b) ? -1 : 1)).flat(),
    ])
  );
}

export async function readRelationshipEpisodes(relationshipKeys: string[]): Promise<Map<string, RelationshipEpisode[]>> {
  const manifest = await getCatalogManifest(SPICYENTITIES_POINTER_URL);
  const { rows } = await readRowsByRowGroupKey<Record<string, unknown>>(
    manifest,
    'relationship_episodes',
    'relationship_key',
    relationshipKeys,
    ['relationship_key', 'episode_ordinal', 'valid_from', 'valid_through', 'date_precision', 'asserted_by']
  );
  return groupEpisodes(rows);
}
