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

/**
 * A name with this many connections or fewer lists them without names, and without what the file
 * of the other name says already. Most names are like that, and it halves the files.
 */
export const FEW_CONNECTIONS = 12;

export interface FiledConnection {
  otherId: string;
  otherName: string;
  state: number;
  validFrom: string | null;
  validThrough: string | null;
  episodeCount: number | null;
  datePrecision: string | null;
  /** In words (see connectionDetail.ts). */
  detail: string | null;
  assertedBy: string | null;
}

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

/** What a connection says, by column. Values that repeat in a file are positions in its `texts`; -1 is none. */
export interface PackedDetails {
  states: number[];
  froms: number[];
  throughs: number[];
  episodes: number[];
  precisions: number[];
  details: number[];
  sources: number[];
}

/**
 * The names whose IDs lead to this file, as columns, because equal things next to each other
 * compress better. The lists follow each other: groups by name, then connections by group.
 */
export interface EntityConnectionFile {
  releaseId: string;
  ids: string[];
  names: string[];
  /** Groups of each name. */
  groupsPerName: number[];
  /** Each group: position in `kinds`, connections listed, and counts by standing, or 0 when all are listed. */
  groupKinds: number[];
  groupRows: number[];
  groupCounts: (number[] | 0)[];
  kinds: [type: string, direction: FiledConnectionGroup['direction']][];
  /** The other name of each connection: its ID, or its address (see addressOf). */
  others: (string | number)[];
  /** For each ID in `others`. */
  otherNames: string[];
  /** For each address in `others`: the position among that name's connections that says the rest, or -1 when `details` does. */
  places: number[];
  /** For each connection that does not lead to a place elsewhere. */
  packed: PackedDetails;
  texts: string[];
  controllers: Record<string, FiledController>;
}

const CONNECTION_FILES = 8192;

const inFolder = (folder: string, shard: string): string => `${folder}/${shard.slice(0, 2)}/${shard}`;

export const entityConnectionFileAt = (n: number): string =>
  inFolder('entity-connections', n.toString(16).padStart(4, '0'));
export const entityConnectionFileOf = (entityId: string): string =>
  inFolder('entity-connections', shardOf(entityId, CONNECTION_FILES));
export const ENTITY_CONNECTION_FILES = CONNECTION_FILES;

/** The file of a name and its position there, as one number. */
export const addressOf = (file: number, position: number): number => position * CONNECTION_FILES + file;

const loadFile = (name: string, signal?: AbortSignal): Promise<EntityConnectionFile> =>
  loadSiteFile<EntityConnectionFile>(name, signal);

type ConnectionFacts = Omit<FiledConnection, 'otherId' | 'otherName'>;
/** A connection as filed: `at` and `place` lead to the other name when the file does not say it. */
interface FoundConnection {
  id?: string;
  name?: string;
  at?: number;
  place?: number;
  facts?: ConnectionFacts;
}

interface FoundGroup extends Pick<FiledConnectionGroup, 'type' | 'direction'> {
  /** Null when all are listed. */
  counts: number[] | null;
  rows: FoundConnection[];
}

/** The connections of the name at a position. */
function groupsAt(file: EntityConnectionFile, position: number): FoundGroup[] {
  const textAt = (n: number): string | null => file.texts[n] ?? null;
  const firstGroup = file.groupsPerName.slice(0, position).reduce((sum, n) => sum + n, 0);
  const endGroup = firstGroup + file.groupsPerName[position];
  const { packed } = file;
  const groups: FoundGroup[] = [];
  let row = 0;
  let named = 0;
  let addressed = 0;
  let said = 0;
  for (let g = 0; g < endGroup; g++) {
    const rows: FoundConnection[] = [];
    for (const end = row + file.groupRows[g]; row < end; row++) {
      const other = file.others[row];
      const found: FoundConnection =
        typeof other === 'string' ? { id: other, name: file.otherNames[named++] } : { at: other, place: file.places[addressed++] };
      if (found.place === undefined || found.place < 0) {
        const n = said++;
        if (g < firstGroup) continue;
        const episodes = packed.episodes[n];
        found.facts = {
          state: packed.states[n],
          validFrom: textAt(packed.froms[n]),
          validThrough: textAt(packed.throughs[n]),
          episodeCount: episodes < 0 ? null : episodes,
          datePrecision: textAt(packed.precisions[n]),
          detail: textAt(packed.details[n]),
          assertedBy: textAt(packed.sources[n]),
        };
      }
      if (g >= firstGroup) rows.push(found);
    }
    if (g < firstGroup) continue;
    const [type, direction] = file.kinds[file.groupKinds[g]];
    groups.push({ type, direction, counts: file.groupCounts[g] || null, rows });
  }
  return groups;
}

/** Undefined for a name that is not in the public data. */
export async function loadFiledName(entityId: string, signal?: AbortSignal): Promise<string | undefined> {
  const file = await loadFile(entityConnectionFileOf(entityId), signal);
  return file.names[file.ids.indexOf(entityId)];
}

/** How many connections have each standing: the state without its conflict bit. */
export function countByStanding(states: readonly number[]): number[] {
  const counts = [0, 0, 0, 0];
  for (const state of states) counts[state & ~CONFLICT]++;
  return counts;
}

/** Reads the file of the other name for what this name's own file leaves out. */
async function completeConnection(found: FoundConnection, signal?: AbortSignal): Promise<FiledConnection> {
  if (found.at === undefined) return { otherId: found.id!, otherName: found.name!, ...found.facts! };
  const file = await loadFile(entityConnectionFileAt(found.at % CONNECTION_FILES), signal);
  const position = Math.floor(found.at / CONNECTION_FILES);
  const facts = found.facts ?? groupsAt(file, position).flatMap(({ rows }) => rows)[found.place!]?.facts;
  if (!facts) throw new Error(`The file of ${file.ids[position]} leaves out a connection that another file leads to`);
  return { otherId: file.ids[position], otherName: file.names[position], ...facts };
}

export async function loadFiledEntity(
  entityId: string,
  signal?: AbortSignal
): Promise<{ releaseId: string; entity: FiledEntity | undefined }> {
  const file = await loadFile(entityConnectionFileOf(entityId), signal);
  const { releaseId } = file;
  const position = file.ids.indexOf(entityId);
  if (position < 0) return { releaseId, entity: undefined };
  const groups = await Promise.all(
    groupsAt(file, position).map(async ({ type, direction, counts, rows: found }): Promise<FiledConnectionGroup> => {
      const rows = await Promise.all(found.map((connection) => completeConnection(connection, signal)));
      return { type, direction, counts: counts ?? countByStanding(rows.map(({ state }) => state)), rows };
    })
  );
  const controller = file.controllers[entityId];
  return { releaseId, entity: { name: file.names[position], groups, ...(controller && { controller }) } };
}

/** A name in the search files, with its number of connections. */
export type FiledName = [entityId: string, name: string, connections: number];

/** Names as columns. */
export interface FiledNames {
  ids: string[];
  names: string[];
  connections: number[];
}

export const packNames = (entries: readonly FiledName[]): FiledNames => ({
  ids: entries.map(([id]) => id),
  names: entries.map(([, name]) => name),
  connections: entries.map(([, , connections]) => connections),
});

const unpackNames = ({ ids, names, connections }: FiledNames): FiledName[] =>
  ids.map((id, i) => [id, names[i], connections[i]]);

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
  return unpackNames(await loadSiteFile<FiledNames>(EXAMPLE_NAMES_FILE, signal)).map(directoryItem);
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
      loadSiteFile<FiledNames>(file, signal).then(unpackNames, (err: unknown): FiledName[] => {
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
