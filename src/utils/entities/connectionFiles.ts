import type { Attribution } from '../../types/recordEvidence.ts';
import { creditsOf, isPublicRecord, safeRecordTree } from './publicRecords.ts';
/**
 * The connections of each name, as the build files them. The source tables are sorted by the owner
 * of a connection only, so a page would have to scan all of them to find what a company owns, and
 * would download a block of names for every name it shows. The build turns the tables around once
 * (src/server/publish/entityConnections.ts); a page then reads one small file.
 */
import type {
  DerivedUltimateController,
  DirectoryEntityItem,
  EntityShardsConfig,
} from '../../types/spicyEntities.ts';
import { isNotFound, loadSiteFile, loadSiteUrl, shardOf } from '../siteData.ts';
import {
  connectionBucketCountOf,
  DEFAULT_CONNECTIONS_PREFIX,
  DEFAULT_NAMES_PREFIX,
  ENTITY_CONNECTION_FILES,
  entityConnectionSubpathAt,
  loadEntityShardsConfig,
  resolveEntityConnectionBucketTarget,
  resolveEntityConnectionTarget,
  resolveEntityNameTarget,
  type EntityShardTarget,
  type LiveManifestShardsSource,
} from './shardConfig.ts';
import { entityKindFromId, isTier2ReferenceId, SpicyEntitiesClientError } from './transport.ts';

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
  credits?: Attribution[];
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
  credits?: Attribution[];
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
export interface EntityConnectionFile extends FiledVisibility {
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

const inFolder = (folder: string, shard: string): string => `${folder}/${shard.slice(0, 2)}/${shard}`;

export const entityConnectionFileAt = (n: number, bucketCount = ENTITY_CONNECTION_FILES): string =>
  `${DEFAULT_CONNECTIONS_PREFIX}/${entityConnectionSubpathAt(n, bucketCount)}`;
export const entityConnectionFileOf = (
  entityId: string,
  bucketCount = ENTITY_CONNECTION_FILES
): string => inFolder(DEFAULT_CONNECTIONS_PREFIX, shardOf(entityId, bucketCount));
export { ENTITY_CONNECTION_FILES };

/** The file of a name and its position there, as one number. */
export const addressOf = (
  file: number,
  position: number,
  bucketCount = ENTITY_CONNECTION_FILES
): number => position * bucketCount + file;

export interface LoadEntityShardOptions {
  /** Live `publication.v2.json` manifest when already loaded, so R2 release cutovers apply immediately. */
  manifest?: LiveManifestShardsSource;
  /** Permit loopback `http://127.0.0.1` / `http://localhost` shard URLs for local test harnesses. */
  allowLocalHttp?: boolean;
}

export interface LoadFiledEntityOptions extends LoadEntityShardOptions {
  /** Kinds to leave out, with the other files that their connections lead to. */
  skips?: (type: string) => boolean;
}

function loadTarget<T>(target: EntityShardTarget, signal?: AbortSignal): Promise<T> {
  return target.kind === 'remote' ? loadSiteUrl<T>(target.url, signal) : loadSiteFile<T>(target.path, signal);
}

const loadConnectionForEntity = (
  entityId: string,
  config: EntityShardsConfig,
  signal?: AbortSignal
): Promise<EntityConnectionFile> =>
  loadTarget<EntityConnectionFile>(resolveEntityConnectionTarget(config, entityId), signal);

const loadConnectionAtBucket = (
  bucket: number,
  config: EntityShardsConfig,
  signal?: AbortSignal
): Promise<EntityConnectionFile> =>
  loadTarget<EntityConnectionFile>(resolveEntityConnectionBucketTarget(config, bucket), signal);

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
export async function loadFiledName(
  entityId: string,
  signal?: AbortSignal,
  options?: LoadEntityShardOptions
): Promise<string | undefined> {
  const config = await loadEntityShardsConfig(signal, options?.manifest, {
    allowLocalHttp: options?.allowLocalHttp,
  });
  const file = await loadConnectionForEntity(entityId, config, signal);
  const position = file.ids.indexOf(entityId);
  if (position < 0) return undefined;
  if (!isPublicRecord(identityAt(file, position))) throw new SpicyEntitiesClientError('Private record refused', 'security');
  return file.names[position];
}

/** How many connections have each standing: the state without its conflict bit. */
export function countByStanding(states: readonly number[]): number[] {
  const counts = [0, 0, 0, 0];
  for (const state of states) counts[state & ~CONFLICT]++;
  return counts;
}

/** Reads the file of the other name for what this name's own file leaves out. */
async function completeConnection(
  found: FoundConnection,
  config: EntityShardsConfig,
  signal?: AbortSignal
): Promise<FiledConnection> {
  if (found.at === undefined) return { otherId: found.id!, otherName: found.name!, ...found.facts! };
  if (!Number.isInteger(found.at) || found.at < 0) {
    throw new SpicyEntitiesClientError(`Invalid connection address ${String(found.at)}`, 'integrity');
  }
  const buckets = connectionBucketCountOf(config);
  const file = await loadConnectionAtBucket(found.at % buckets, config, signal);
  const position = Math.floor(found.at / buckets);
  const identity = identityAt(file, position);
  if (!isPublicRecord(identity)) throw new SpicyEntitiesClientError('Private record refused', 'security');
  const facts = found.facts ?? groupsAt(file, position).flatMap(({ rows }) => rows)[found.place!]?.facts;
  if (!facts) throw new Error(`The file of ${file.ids[position]} leaves out a connection that another file leads to`);
  const credits = file.creditsById?.[file.ids[position]] ?? creditsOf(identity, file.attr_groups);
  return { otherId: file.ids[position], otherName: file.names[position], ...facts, ...(credits.length && { credits }) };
}

export async function loadFiledEntity(
  entityId: string,
  signal?: AbortSignal,
  options?: LoadFiledEntityOptions
): Promise<{ releaseId: string; entity: FiledEntity | undefined }> {
  const config = await loadEntityShardsConfig(signal, options?.manifest, {
    allowLocalHttp: options?.allowLocalHttp,
  });
  const file = await loadConnectionForEntity(entityId, config, signal);
  const { releaseId } = file;
  const position = file.ids.indexOf(entityId);
  if (position < 0) return { releaseId, entity: undefined };
  const identity = identityAt(file, position);
  if (!isPublicRecord(identity)) throw new SpicyEntitiesClientError('Private record refused', 'security');
  const credits = [...(file.creditsById?.[entityId] ?? creditsOf(identity, file.attr_groups))];
  const wanted = groupsAt(file, position).filter(({ type }) => !options?.skips?.(type));
  const groups = await Promise.all(
    wanted.map(async ({ type, direction, counts, rows: found }): Promise<FiledConnectionGroup> => {
      const rows = await Promise.all(found.map((connection) => completeConnection(connection, config, signal)));
      return { type, direction, counts: counts ?? countByStanding(rows.map(({ state }) => state)), rows };
    })
  );
  const controller = file.controllers[entityId];
  if (!safeRecordTree(controller)) throw new SpicyEntitiesClientError('Private record refused', 'security');
  for (const group of groups) for (const row of group.rows) credits.push(...(row.credits ?? file.creditsById?.[row.otherId] ?? []));
  return { releaseId, entity: { ...(credits.length && { credits }), name: file.names[position], groups, ...(controller && { controller }) } };
}

/** A name in the search files, with its number of connections. */
export type FiledName = [entityId: string, name: string, connections: number, credits?: Attribution[]];

/** Names as columns. */
type FiledAudience = string | (string | null)[];
interface FiledVisibility {
  audience?: FiledAudience;
  audienceScope?: FiledAudience;
  audience_scope?: FiledAudience;
  status?: string[];
  withdrawn?: boolean[];
  visibility_rank?: number[];
  attr_group_id?: (number | string)[];
  attr_groups?: Record<string, string[]>;
  creditsById?: Record<string, Attribution[]>;
}

function identityAt(file: FiledVisibility, index: number) {
  const at = (field?: FiledAudience) => Array.isArray(field) ? field[index] : field;
  return {
    audience: at(file.audience), audienceScope: at(file.audienceScope), audience_scope: at(file.audience_scope),
    status: file.status?.[index], withdrawn: file.withdrawn?.[index],
    ...(file.visibility_rank && { visibility_rank: file.visibility_rank[index], attr_group_id: file.attr_group_id?.[index] }) };
}

export interface FiledNames extends FiledVisibility {
  ids: string[];
  names: string[];
  connections: number[];
  credits?: (Attribution[] | null)[];
}

export const packNames = (entries: readonly FiledName[]): FiledNames => ({
  ids: entries.map(([id]) => id),
  names: entries.map(([, name]) => name),
  connections: entries.map(([, , connections]) => connections),
  ...(entries.some((entry) => entry[3]?.length) && { credits: entries.map((entry) => entry[3] ?? null) }),
});

export const unpackNames = (file: FiledNames): FiledName[] =>
  file.ids.flatMap((id, i): FiledName[] => {
    const row = identityAt(file, i);
    if (!isPublicRecord(row)) return [];
    return [[id, file.names[i], file.connections[i], file.creditsById?.[id] ?? file.credits?.[i] ?? creditsOf(row, file.attr_groups)]];
  });

/** The most connected organizations, to start from. */
export const EXAMPLE_NAMES_FILE = `${DEFAULT_NAMES_PREFIX}/examples`;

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

const COMPANY_FORMS = new Set(['the', 'co', 'company', 'corp', 'corporation', 'inc', 'incorporated', 'llc', 'llp', 'lp', 'ltd', 'limited', 'plc']);

/** "The Boeing Company" and "Boeing Co" are what a reader means by "Boeing". */
const withoutCompanyForm = (words: readonly string[]): string => {
  const kept = words.filter((word) => !COMPANY_FORMS.has(word));
  return (kept.length > 0 ? kept : words).join(' ');
};

const nameFileFor = (word: string): string => `${DEFAULT_NAMES_PREFIX}/${word.slice(0, LETTERS_OF_A_NAME_FILE)}`;

const nameShardKeyOf = (file: string): string =>
  file.startsWith(`${DEFAULT_NAMES_PREFIX}/`) ? file.slice(DEFAULT_NAMES_PREFIX.length + 1) : file;

const filedWordsOf = (text: string): string[] =>
  wordsOf(text).filter((word) => word.length >= LETTERS_OF_A_NAME_FILE && !FILLER.has(word));

const nameFilesFor = (words: readonly string[]): string[] => [...new Set(words.map(nameFileFor))];

/** The files that a name is listed in, by the first letters of its first words. */
export const nameFilesOf = (name: string): string[] => nameFilesFor(filedWordsOf(name).slice(0, MOST_WORDS_FILED));

const FILES_READ_FIRST = 2;
const MORE_FILES_READ = 4;

/**
 * The files that can list what a reader typed, in the order to read them. A name typed from its
 * start is filed under its first words only, so those lead. The others find a name typed from its
 * middle. Among each, the longest word leads to the shortest list.
 */
export function searchFilesOf(query: string): { first: string[]; more: string[] } {
  const words = filedWordsOf(query);
  const longestFirst = (some: string[]) => some.sort((a, b) => b.length - a.length);
  const files = nameFilesFor([
    ...longestFirst(words.slice(0, MOST_WORDS_FILED)),
    ...longestFirst(words.slice(MOST_WORDS_FILED)),
  ]);
  return { first: files.slice(0, FILES_READ_FIRST), more: files.slice(FILES_READ_FIRST, FILES_READ_FIRST + MORE_FILES_READ) };
}

function directoryItem([entityId, name, connections, credits]: FiledName): DirectoryEntityItem {
  return {
    entityId,
    canonicalName: name,
    entityKind: entityKindFromId(entityId),
    isTier2Ref: isTier2ReferenceId(entityId),
    ...(credits?.length && { credits }),
    strictDegree: connections,
  };
}

export async function loadExampleNames(
  signal?: AbortSignal,
  options?: LoadEntityShardOptions
): Promise<DirectoryEntityItem[]> {
  const config = await loadEntityShardsConfig(signal, options?.manifest, {
    allowLocalHttp: options?.allowLocalHttp,
  });
  const target = resolveEntityNameTarget(config, nameShardKeyOf(EXAMPLE_NAMES_FILE));
  return unpackNames(await loadTarget<FiledNames>(target, signal)).map(directoryItem);
}

/** Names in which every typed word begins a word. Exact names come first, then the most connected. */
export async function searchEntityNames(
  query: string,
  {
    limit = 8,
    signal,
    manifest,
    allowLocalHttp,
  }: {
    limit?: number;
    signal?: AbortSignal;
    manifest?: LiveManifestShardsSource;
    allowLocalHttp?: boolean;
  } = {}
): Promise<DirectoryEntityItem[]> {
  const typed = wordsOf(query);
  const { first, more } = searchFilesOf(query);
  if (first.length === 0) return [];
  const config = await loadEntityShardsConfig(signal, manifest, { allowLocalHttp });
  const readMatches = async (files: string[]): Promise<FiledName[]> => {
    const lists = await Promise.all(
      files.map((file) =>
        loadTarget<FiledNames>(resolveEntityNameTarget(config, nameShardKeyOf(file)), signal).then(
          unpackNames,
          (err: unknown): FiledName[] => {
            // No name begins with these letters.
            if (isNotFound(err)) return [];
            throw err;
          }
        )
      )
    );
    return lists.flat().filter(([, name]) => {
      const words = wordsOf(name);
      return typed.every((part) => words.some((word) => word.startsWith(part)));
    });
  };
  let matches = await readMatches(first);
  if (matches.length === 0) matches = await readMatches(more);
  const asTyped = withoutCompanyForm(typed);
  const found = new Map<string, { item: DirectoryEntityItem; rank: number }>();
  for (const entry of matches) {
    const [entityId, name] = entry;
    if (found.has(entityId)) continue;
    const whole = withoutCompanyForm(wordsOf(name));
    found.set(entityId, {
      rank: whole === asTyped ? 0 : whole.startsWith(asTyped) ? 1 : 2,
      item: directoryItem(entry),
    });
  }
  return [...found.values()]
    // A registered company comes before the loose names that match it as well.
    .sort((a, b) => a.rank - b.rank || Number(a.item.isTier2Ref) - Number(b.item.isTier2Ref) || b.item.strictDegree - a.item.strictDegree)
    .slice(0, limit)
    .map(({ item }) => item);
}
