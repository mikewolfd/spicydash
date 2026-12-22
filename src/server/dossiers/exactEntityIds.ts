import type { EntityArchetypeId } from '../../types/navigation.ts';
import type { MultiCatalogDataCache } from '../graph/graphTypes.ts';

/** The identifier maps needed to turn an official ID into one directory record. */
export type ExactIdIndex = Partial<
  Pick<
    MultiCatalogDataCache,
    'externalEntityIdMap' | 'orgIdByExternalId' | 'committeeOrgIdByCode' | 'people'
  >
>;

/**
 * Record types that are people or organizations of the relationship directory. The others (bills,
 * rules, cases, places) only mention people and organizations: an ID on such a page belongs to
 * someone else, so it must never bring in that party's relationships.
 */
const DIRECTORY_ARCHETYPES: ReadonlySet<EntityArchetypeId> = new Set([
  'member-of-congress',
  'federal-judge',
  'executive-official',
  'lobbyist-witness',
  'corporate-insider',
  'corporate-family',
  'nonprofit-527',
  'pac-committee',
  'hospital-research',
  'federal-agency',
  'congressional-committee',
  'court',
]);

export function isDirectoryRecordType(archetype: EntityArchetypeId): boolean {
  return DIRECTORY_ARCHETYPES.has(archetype);
}

const JUDGE_KEYS = new WeakMap<object, Map<string, string>>();

/**
 * The court-history key of a directory person: the Federal Judicial Center number, else the
 * CourtListener number. The judge page opens by these keys; a `person:` ID holds much less.
 */
export function judgeRecordKey(index: ExactIdIndex, personId: string): string | undefined {
  const crosswalk = index.externalEntityIdMap;
  if (!crosswalk) return undefined;
  let keys = JUDGE_KEYS.get(crosswalk);
  if (!keys) {
    keys = new Map();
    for (const [external, id] of crosswalk) {
      const fjc = external.match(/^fjc:(.+)$/)?.[1];
      const courtListener = external.match(/^courtlistener_person:(.+)$/)?.[1];
      if (fjc) keys.set(id, fjc);
      else if (courtListener && !keys.has(id)) keys.set(id, `courtlistener:${courtListener}`);
    }
    JUDGE_KEYS.set(crosswalk, keys);
  }
  return keys.get(personId.toLowerCase());
}

function lookupSystems(index: ExactIdIndex, systems: string[], value: string): string | null {
  if (!value) return null;
  for (const system of systems) {
    const hit = index.externalEntityIdMap?.get(`${system}:${value}`);
    if (hit) return hit;
  }
  return null;
}

function lookupSecCik(index: ExactIdIndex, value: string): string | null {
  if (!/^\d{1,10}$/.test(value)) return null;
  return (
    lookupSystems(index, ['sec'], value) ?? lookupSystems(index, ['sec'], value.padStart(10, '0'))
  );
}

function lookupEin(index: ExactIdIndex, value: string): string | null {
  return /^\d{2}-?\d{7}$/.test(value)
    ? lookupSystems(index, ['ein'], value.replace('-', ''))
    : null;
}

/**
 * Resolves an official identifier to a directory ID (`person:...` or `org:...`).
 * The record type decides which numbering systems apply, because the same digits can
 * be a hospital number in one system and a company number in another. Names never match.
 */
export function resolveExactEntityId(
  index: ExactIdIndex,
  archetype: EntityArchetypeId,
  rawKey: string
): string | null {
  const key = rawKey.trim().toLowerCase();
  if (!key) return null;
  switch (archetype) {
    case 'member-of-congress':
      return (
        lookupSystems(index, ['bioguide'], key) ?? index.people?.byExternal?.get(key)?.id ?? null
      );
    case 'federal-judge': {
      const courtListenerId = key.match(/^courtlistener:(\d+)$/)?.[1];
      return courtListenerId
        ? lookupSystems(index, ['courtlistener_person'], courtListenerId)
        : lookupSystems(index, ['fjc'], key);
    }
    case 'lobbyist-witness':
    case 'executive-official':
    case 'corporate-insider':
      return index.people?.byExternal?.get(key)?.id ?? null;
    case 'pac-committee':
      return lookupSystems(index, ['fec_committee'], key) ?? index.orgIdByExternalId?.get(key) ?? null;
    case 'corporate-family':
      return (
        lookupSecCik(index, key) ??
        lookupSystems(index, ['sam'], key) ??
        lookupEin(index, key) ??
        index.orgIdByExternalId?.get(key) ??
        null
      );
    case 'hospital-research':
    case 'nonprofit-527':
      return lookupEin(index, key);
    case 'federal-agency':
      return lookupSystems(index, ['federal_agencies', 'federal_register_agency'], key);
    case 'court':
      return lookupSystems(index, ['courtlistener_court', 'pacer_pcl_court'], key);
    case 'congressional-committee':
      return (
        lookupSystems(index, ['house_committee'], key) ??
        index.committeeOrgIdByCode?.get(key) ??
        null
      );
    default:
      return null;
  }
}
