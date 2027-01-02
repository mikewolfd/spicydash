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

export interface LobbyistFirmLink {
  id: string;
  name: string;
}

/**
 * Lobbying firms linked to each person via `lobbyist_at` (2.34 MB shard, not loaded globally
 * in `DIRECTORY_LINK_TYPES`). Resolves firm names from the in-memory `orgMetaById` map.
 */
export async function readLobbyistFirms(
  orgNameById: ReadonlyMap<string, string>
): Promise<Map<string, LobbyistFirmLink[]>> {
  const manifest = await getCatalogManifest(SPICYENTITIES_POINTER_URL);
  const { rows } = await readRowsByRowGroupKey<Record<string, unknown>>(
    manifest,
    'projected_relationships',
    'relationship_type',
    ['lobbyist_at'],
    ['relationship_type', 'subject_entity_id', 'object_entity_id', 'is_current']
  );
  const byPerson = new Map<string, Map<string, { name: string; current: boolean }>>();
  for (const r of rows) {
    const personId = s(r.subject_entity_id);
    const firmId = s(r.object_entity_id);
    const name = orgNameById.get(firmId);
    if (!personId || !firmId || !name) continue;
    const firms = byPerson.get(personId) ?? new Map<string, { name: string; current: boolean }>();
    const prev = firms.get(firmId);
    const current = Boolean(r.is_current);
    firms.set(firmId, { name, current: current || Boolean(prev?.current) });
    byPerson.set(personId, firms);
  }
  const result = new Map<string, LobbyistFirmLink[]>();
  for (const [personId, firms] of byPerson) {
    const sorted = [...firms.entries()]
      .sort((a, b) => Number(b[1].current) - Number(a[1].current) || a[1].name.localeCompare(b[1].name))
      .map(([id, info]) => ({ id, name: info.name }));
    result.set(personId, sorted);
  }
  return result;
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
