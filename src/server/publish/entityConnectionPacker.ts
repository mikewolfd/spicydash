/**
 * Pure bounded Top-K accumulator, columnar `EntityConnectionFile` packer, and search-file
 * collector shared by in-memory and bucket-spilled `entityConnections` builds.
 */
import { connectionDetail, electionAmountOf } from '../../utils/entities/connectionDetail.ts';
import {
  addressOf,
  ASSUMED_OPEN,
  CONFLICT,
  CURRENT,
  ENTITY_CONNECTION_FILES,
  EXAMPLE_NAMES_FILE,
  FEW_CONNECTIONS,
  MOST_CONNECTIONS_FILED,
  nameFilesOf,
  packNames,
  type EntityConnectionFile,
  type FiledConnectionGroup,
  type FiledController,
  type FiledName,
  type FiledNames,
} from '../../utils/entities/connectionFiles.ts';
import { trimmedText } from '../../utils/entities/dossierHelpers.ts';
import { parseDerivedUltimateControllerRow } from '../../utils/entities/manifest.ts';
import { mayHaveEnded } from '../../utils/entities/standing.ts';
import {
  isPosSafeInt,
  isTier2ReferenceId,
  SpicyEntitiesClientError,
} from '../../utils/entities/transport.ts';
import { shardOf } from '../../utils/siteData.ts';

export type PublishRow = Record<string, unknown>;

export interface KeptRow {
  otherPos: number;
  otherName: string;
  state: number;
  validFrom: string | null;
  validThrough: string | null;
  episodeCount: number | null;
  datePrecision: string | null;
  detail: string | null;
  assertedBy: string | null;
  seq: number;
}

export interface TypeGroupAcc {
  counts: [number, number, number, number];
  standings: [KeptRow[], KeptRow[], KeptRow[], KeptRow[]];
}

export interface EntityAccumulator {
  outgoing: Map<string, TypeGroupAcc>;
  incoming: Map<string, TypeGroupAcc>;
}

export interface FinalizedGroup {
  type: string;
  direction: FiledConnectionGroup['direction'];
  /** 0 when all rows are listed; otherwise counts by standing (state without CONFLICT). */
  counts: number[] | 0;
  rows: KeptRow[];
}

export interface EntityDirectory {
  ids: string[];
  nameTexts: string[];
  positions: Map<string, number>;
  positionsOfFile: number[][];
  addresses: Int32Array;
  shardOfPos: Uint16Array;
}

const NOTHING = -1;
const MOST_NAMES_IN_A_FILE = 1500;
const EXAMPLES = 6;

const compareTexts = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Election amounts come first, the largest on top, so that a list cut short keeps them. The rest go by name. */
function compareKeptRows(a: KeptRow, b: KeptRow): number {
  if (a.detail !== b.detail) {
    const difference = electionAmountOf(b.detail) - electionAmountOf(a.detail);
    if (difference !== 0) return difference;
  }
  if (a.otherName !== b.otherName) return a.otherName < b.otherName ? -1 : 1;
  return a.seq - b.seq;
}

/** Gives each different text in a single output file a number, because the same few repeat. */
function createTextList() {
  const numbers = new Map<string, number>();
  const texts: string[] = [];
  return {
    texts,
    add(value: string | null): number {
      if (value === null || value === '') return NOTHING;
      const existing = numbers.get(value);
      if (existing !== undefined) return existing;
      const id = texts.push(value) - 1;
      numbers.set(value, id);
      return id;
    },
  };
}

/** Assigns each public entity its output shard and alphabetical position inside that shard. */
export function buildEntityDirectory(names: ReadonlyMap<string, string>): EntityDirectory {
  const ids = [...names.keys()];
  const nameTexts = [...names.values()];
  const positions = new Map<string, number>();
  const positionsOfFile: number[][] = Array.from({ length: ENTITY_CONNECTION_FILES }, () => []);
  const shardOfPos = new Uint16Array(ids.length);
  for (let pos = 0; pos < ids.length; pos++) {
    const id = ids[pos];
    positions.set(id, pos);
    const shard = parseInt(shardOf(id, ENTITY_CONNECTION_FILES), 16);
    shardOfPos[pos] = shard;
    positionsOfFile[shard].push(pos);
  }
  const addresses = new Int32Array(ids.length);
  for (let file = 0; file < ENTITY_CONNECTION_FILES; file++) {
    const inFile = positionsOfFile[file];
    // Names in order of the alphabet compress better.
    inFile.sort((a, b) => compareTexts(nameTexts[a], nameTexts[b]));
    for (let i = 0; i < inFile.length; i++) {
      addresses[inFile[i]] = addressOf(file, i, ENTITY_CONNECTION_FILES);
    }
  }
  return { ids, nameTexts, positions, positionsOfFile, addresses, shardOfPos };
}

/** Maintains a max-heap of at most `MOST_CONNECTIONS_FILED` first rows in the order of `compareKeptRows`. */
function pushBoundedRow(heap: KeptRow[], entry: KeptRow): void {
  if (heap.length < MOST_CONNECTIONS_FILED) {
    heap.push(entry);
    let idx = heap.length - 1;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (compareKeptRows(heap[idx], heap[parent]) <= 0) break;
      [heap[idx], heap[parent]] = [heap[parent], heap[idx]];
      idx = parent;
    }
    return;
  }
  if (compareKeptRows(entry, heap[0]) >= 0) return;
  heap[0] = entry;
  let idx = 0;
  const n = heap.length;
  for (;;) {
    const left = idx * 2 + 1;
    const right = left + 1;
    let largest = idx;
    if (left < n && compareKeptRows(heap[left], heap[largest]) > 0) largest = left;
    if (right < n && compareKeptRows(heap[right], heap[largest]) > 0) largest = right;
    if (largest === idx) break;
    [heap[idx], heap[largest]] = [heap[largest], heap[idx]];
    idx = largest;
  }
}

export function recordDirectedEdge(
  entities: Map<number, EntityAccumulator>,
  ownerPos: number,
  direction: FiledConnectionGroup['direction'],
  type: string,
  entry: KeptRow
): void {
  let acc = entities.get(ownerPos);
  if (!acc) {
    acc = { outgoing: new Map(), incoming: new Map() };
    entities.set(ownerPos, acc);
  }
  const byType = direction === 'outgoing' ? acc.outgoing : acc.incoming;
  let group = byType.get(type);
  if (!group) {
    group = { counts: [0, 0, 0, 0], standings: [[], [], [], []] };
    byType.set(type, group);
  }
  const standing = entry.state & ~CONFLICT;
  group.counts[standing]++;
  pushBoundedRow(group.standings[standing], entry);
}

export function finalizeEntityGroups(acc: EntityAccumulator | undefined): FinalizedGroup[] {
  if (!acc) return [];
  const groups: FinalizedGroup[] = [];
  for (const [direction, byType] of [
    ['outgoing', acc.outgoing],
    ['incoming', acc.incoming],
  ] as const) {
    for (const [type, group] of byType) {
      const combined = [
        ...group.standings[0],
        ...group.standings[1],
        ...group.standings[2],
        ...group.standings[3],
      ];
      combined.sort(compareKeptRows);
      const total = group.counts[0] + group.counts[1] + group.counts[2] + group.counts[3];
      groups.push({
        type,
        direction,
        counts: combined.length === total ? 0 : [...group.counts],
        rows: combined,
      });
    }
  }
  return groups;
}

/**
 * Emits cross-file `place` pointers for every kept connection whose opposite endpoint will read
 * its facts from this owner's file. The condition `otherFew && (!ownerFew || isOutgoing)` is
 * mutually exclusive across the two ends of every edge, so each `seq` has at most one writer.
 */
export function collectPlacesProvidedByEntity(
  ownerPos: number,
  groups: readonly FinalizedGroup[],
  degrees: Int32Array
): Array<[otherPos: number, seq: number, place: number]> {
  const ownerFew = degrees[ownerPos] <= FEW_CONNECTIONS;
  const out: Array<[number, number, number]> = [];
  let place = 0;
  for (const { direction, rows } of groups) {
    const isOutgoing = direction === 'outgoing';
    for (const row of rows) {
      if (degrees[row.otherPos] <= FEW_CONNECTIONS && (!ownerFew || isOutgoing)) {
        out.push([row.otherPos, row.seq, place]);
      }
      place++;
    }
  }
  return out;
}

export function packConnectionFile(
  releaseId: string,
  positionsInFile: readonly number[],
  dir: EntityDirectory,
  degrees: Int32Array,
  groupsByPos: ReadonlyMap<number, readonly FinalizedGroup[]>,
  placeBySeq: ReadonlyMap<number, number>,
  controllers: ReadonlyMap<string, FiledController>
): EntityConnectionFile {
  const fileTexts = createTextList();
  const kindNumbers = new Map<string, number>();
  const file: EntityConnectionFile = {
    releaseId,
    ids: positionsInFile.map((position) => dir.ids[position]),
    names: positionsInFile.map((position) => dir.nameTexts[position]),
    groupsPerName: [],
    groupKinds: [],
    groupRows: [],
    groupCounts: [],
    kinds: [],
    others: [],
    otherNames: [],
    places: [],
    packed: { states: [], froms: [], throughs: [], episodes: [], precisions: [], details: [], sources: [] },
    texts: fileTexts.texts,
    controllers: {},
  };
  const { packed } = file;
  for (const position of positionsInFile) {
    const groups = groupsByPos.get(position) ?? [];
    file.groupsPerName.push(groups.length);
    const id = dir.ids[position];
    const controller = controllers.get(id);
    if (controller) file.controllers[id] = controller;
    const ownerFew = degrees[position] <= FEW_CONNECTIONS;
    for (const { type, direction, counts, rows } of groups) {
      const isOutgoing = direction === 'outgoing';
      const kind = `${type} ${direction}`;
      if (!kindNumbers.has(kind)) kindNumbers.set(kind, file.kinds.push([type, direction]) - 1);
      file.groupKinds.push(kindNumbers.get(kind)!);
      file.groupRows.push(rows.length);
      file.groupCounts.push(counts);
      for (const row of rows) {
        const other = row.otherPos;
        if (ownerFew) {
          // When both names have few, the file of the first one says it.
          const isSaidThere = degrees[other] > FEW_CONNECTIONS || !isOutgoing;
          const place = isSaidThere ? (placeBySeq.get(row.seq) ?? NOTHING) : NOTHING;
          file.others.push(dir.addresses[other]);
          file.places.push(place);
          if (place !== NOTHING) continue;
        } else {
          file.others.push(dir.ids[other]);
          file.otherNames.push(dir.nameTexts[other]);
        }
        packed.states.push(row.state);
        packed.froms.push(fileTexts.add(row.validFrom));
        packed.throughs.push(fileTexts.add(row.validThrough));
        packed.episodes.push(row.episodeCount ?? NOTHING);
        packed.precisions.push(fileTexts.add(row.datePrecision));
        packed.details.push(fileTexts.add(row.detail));
        packed.sources.push(fileTexts.add(row.assertedBy));
      }
    }
  }
  return file;
}

/** Keeps the most connected names in each search file, certain ones first among equal counts. */
const compareSearchRank = (a: FiledName, b: FiledName): number =>
  b[2] - a[2] || Number(isTier2ReferenceId(a[0])) - Number(isTier2ReferenceId(b[0])) || compareTexts(a[0], b[0]);

const compareExampleRank = (a: FiledName, b: FiledName): number =>
  b[2] - a[2] || compareTexts(a[0], b[0]);

export function createSearchFileCollector() {
  const files = new Map<string, FiledName[]>();
  const examples: FiledName[] = [];

  return {
    add(id: string, name: string, degree: number): void {
      if (degree <= 0) return;
      const entry: FiledName = [id, name, degree];
      for (const file of nameFilesOf(name)) {
        let entries = files.get(file);
        if (!entries) {
          entries = [];
          files.set(file, entries);
        }
        entries.push(entry);
        if (entries.length > MOST_NAMES_IN_A_FILE * 2) {
          entries.sort(compareSearchRank);
          entries.length = MOST_NAMES_IN_A_FILE;
        }
      }
      if (id.startsWith('org:')) {
        examples.push(entry);
        if (examples.length > EXAMPLES * 4) {
          examples.sort(compareExampleRank);
          examples.length = EXAMPLES;
        }
      }
    },
    finish(): Map<string, FiledNames> {
      const packed = new Map<string, FiledNames>();
      for (const [file, entries] of files) {
        entries.sort(compareSearchRank);
        const kept = entries.slice(0, MOST_NAMES_IN_A_FILE);
        kept.sort((a, b) => compareTexts(a[1], b[1]) || compareTexts(a[0], b[0]));
        packed.set(file, packNames(kept));
      }
      examples.sort(compareExampleRank);
      packed.set(EXAMPLE_NAMES_FILE, packNames(examples.slice(0, EXAMPLES)));
      return packed;
    },
  };
}

export function validateAndStoreController(
  controllers: Map<string, FiledController>,
  row: PublishRow,
  names: ReadonlyMap<string, string>,
  publicKeys: ReadonlySet<string>
): void {
  const subjectId = String(row.subject_entity_id ?? '').trim();
  if (!names.has(subjectId)) return;
  const { subjectEntityId: _subject, ...core } = parseDerivedUltimateControllerRow(row, subjectId);
  for (const id of [core.ultimateControllerEntityId, ...core.conduitEntityIds]) {
    if (id !== null && !names.has(id)) {
      throw new SpicyEntitiesClientError(
        `Fail-closed privacy refusal: "${id}" controls "${subjectId}" but is not a public name`
      );
    }
  }
  const hiddenKey = core.supportingRelationshipKeys.find((key) => !publicKeys.has(key));
  if (hiddenKey !== undefined) {
    throw new SpicyEntitiesClientError(`Fail-closed integrity refusal: "${hiddenKey}" is not a public connection`);
  }
  controllers.set(subjectId, {
    ...core,
    ultimateControllerName: core.ultimateControllerEntityId && names.get(core.ultimateControllerEntityId)!,
    conduitNames: Object.fromEntries(core.conduitEntityIds.map((id) => [id, names.get(id)!])),
  });
}

export function normalizeRowFields(row: PublishRow) {
  const episodeNum = Number(row.episode_count);
  return {
    state: (row.is_current ? CURRENT : 0) | (mayHaveEnded(row) ? ASSUMED_OPEN : 0) | (row.conflict ? CONFLICT : 0),
    validFrom: trimmedText(row.valid_from),
    validThrough: trimmedText(row.valid_through),
    episodeCount: isPosSafeInt(episodeNum) ? episodeNum : null,
    datePrecision: trimmedText(row.date_precision),
    detail: connectionDetail(row.role_detail),
    assertedBy: trimmedText(row.asserted_by),
  };
}
