/**
 * The connections of each name, as the build files them. The source tables are sorted by the owner
 * of a connection only, so a page would have to scan all of them to find what a company owns, and
 * would download a block of names for every name it shows. The build turns the tables around once
 * (src/server/publish/entityConnections.ts); a page then reads one small file.
 */
import type { DerivedUltimateController, DirectoryEntityItem } from '../../types/spicyEntities.ts';
import { isNotFound, loadSiteFile, shardOf } from '../siteData.ts';
import { entityKindFromId, isTier2ReferenceId } from './transport.ts';

/** Bits of a connection's state. */
export const CURRENT = 1;
export const ASSUMED_OPEN = 2;
export const CONFLICT = 4;

/** Connections kept for each name, kind, direction and standing. The counts say how many there are. */
export const MOST_CONNECTIONS_FILED = 60;

/** A name with this many connections or fewer lists them without names. Most names are like that, and it saves space. */
export const FEW_CONNECTIONS = 3;

export type FiledConnection = [
  otherId: string,
  /** Null for a name with few connections: the other name is then read from its own file. */
  otherName: string | null,
  state: number,
  validFrom: string | null,
  validThrough: string | null,
  episodeCount: number | null,
  datePrecision: string | null,
  roleDetail: string | null,
  assertedBy: string | null,
];

/** Connections of one kind in one direction. */
export interface FiledConnectionGroup {
  type: string;
  direction: 'outgoing' | 'incoming';
  /** How many there are by standing: the state without its conflict bit is the position. */
  counts: number[];
  rows: FiledConnection[];
}

export type FiledController = Omit<DerivedUltimateController, 'subjectEntityId'>;

export interface FiledEntity {
  name: string;
  groups: FiledConnectionGroup[];
  controller?: FiledController;
}

export interface EntityConnectionFile {
  releaseId: string;
  entities: Record<string, FiledEntity>;
}

const CONNECTION_FILES = 4096;

const inFolder = (folder: string, shard: string): string => `${folder}/${shard.slice(0, 2)}/${shard}`;

export const entityConnectionFileAt = (n: number): string =>
  inFolder('entity-connections', n.toString(16).padStart(4, '0'));
export const entityConnectionFileOf = (entityId: string): string =>
  inFolder('entity-connections', shardOf(entityId, CONNECTION_FILES));
export const ENTITY_CONNECTION_FILES = CONNECTION_FILES;

const loadFileOf = (entityId: string, signal?: AbortSignal): Promise<EntityConnectionFile> =>
  loadSiteFile<EntityConnectionFile>(entityConnectionFileOf(entityId), signal);

/** Undefined for a name that is not in the public data. */
export async function loadFiledName(entityId: string, signal?: AbortSignal): Promise<string | undefined> {
  return (await loadFileOf(entityId, signal)).entities[entityId]?.name;
}

export async function loadFiledEntity(
  entityId: string,
  signal?: AbortSignal
): Promise<{ releaseId: string; entity: FiledEntity | undefined }> {
  const { releaseId, entities } = await loadFileOf(entityId, signal);
  const entity = entities[entityId];
  const unnamed = new Set(entity?.groups.flatMap(({ rows }) => rows.flatMap(([id, name]) => (name === null ? [id] : []))));
  if (!entity || unnamed.size === 0) return { releaseId, entity };
  const names = new Map(await Promise.all([...unnamed].map(async (id) => [id, await loadFiledName(id, signal)] as const)));
  const groups = entity.groups.map((group) => ({
    ...group,
    rows: group.rows.map(([id, name, ...rest]): FiledConnection => [id, name ?? names.get(id) ?? null, ...rest]),
  }));
  return { releaseId, entity: { ...entity, groups } };
}

/** A name in the search files, with its number of connections. */
export type FiledName = [entityId: string, name: string, connections: number];

/** The most connected organizations, to start from. */
export const EXAMPLE_NAMES_FILE = 'entity-names/examples';

const LETTERS_OF_A_NAME_FILE = 3;
const MOST_WORDS_FILED = 3;
/** Words that begin so many names that they lead nowhere. */
const FILLER = new Set(['the', 'and', 'for', 'inc', 'llc', 'ltd', 'corp', 'company']);

const wordsOf = (text: string): string[] =>
  text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[̀-ͯ'’.]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

const nameFileFor = (word: string): string => `entity-names/${word.slice(0, LETTERS_OF_A_NAME_FILE)}`;

/** The files that a name is listed in, by the first letters of its first words. */
export function nameFilesOf(name: string): string[] {
  const words = wordsOf(name).filter((word) => word.length >= LETTERS_OF_A_NAME_FILE && !FILLER.has(word));
  return [...new Set(words.slice(0, MOST_WORDS_FILED).map(nameFileFor))];
}

function directoryItem([entityId, name, connections]: FiledName): DirectoryEntityItem {
  return {
    entityId,
    canonicalName: name,
    entityKind: entityKindFromId(entityId),
    isTier2Ref: isTier2ReferenceId(entityId),
    strictDegree: connections,
  };
}

export async function loadExampleNames(signal?: AbortSignal): Promise<DirectoryEntityItem[]> {
  return (await loadSiteFile<FiledName[]>(EXAMPLE_NAMES_FILE, signal)).map(directoryItem);
}

/** Names in which every typed word begins a word. Exact names come first, then the most connected. */
export async function searchEntityNames(
  query: string,
  { limit = 8, signal }: { limit?: number; signal?: AbortSignal } = {}
): Promise<DirectoryEntityItem[]> {
  const typed = wordsOf(query);
  // Any one of the words finds the name. The longest leads to the shortest list.
  const files = nameFilesOf([...typed].sort((a, b) => b.length - a.length).join(' ')).slice(0, 2);
  const lists = await Promise.all(
    files.map((file) =>
      loadSiteFile<FiledName[]>(file, signal).catch((err: unknown): FiledName[] => {
        // No name begins with these letters.
        if (isNotFound(err)) return [];
        throw err;
      })
    )
  );
  const asTyped = typed.join(' ');
  const found = new Map<string, { item: DirectoryEntityItem; rank: number }>();
  for (const entry of lists.flat()) {
    const [entityId, name] = entry;
    if (found.has(entityId)) continue;
    const words = wordsOf(name);
    if (!typed.every((part) => words.some((word) => word.startsWith(part)))) continue;
    const whole = words.join(' ');
    found.set(entityId, {
      rank: whole === asTyped ? 0 : whole.startsWith(asTyped) ? 1 : 2,
      item: directoryItem(entry),
    });
  }
  return [...found.values()]
    .sort((a, b) => a.rank - b.rank || b.item.strictDegree - a.item.strictDegree)
    .slice(0, limit)
    .map(({ item }) => item);
}
