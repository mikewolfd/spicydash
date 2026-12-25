/** Files every connection under both of its names, and lists the names for search (see utils/entities/connectionFiles.ts). */
import type { ClientRequestOptions, PublicationArtifactPin, PublicationV2Manifest } from '../../types/spicyEntities.ts';
import {
  addressOf,
  ASSUMED_OPEN,
  CONFLICT,
  countByStanding,
  CURRENT,
  ENTITY_CONNECTION_FILES,
  EXAMPLE_NAMES_FILE,
  FEW_CONNECTIONS,
  entityConnectionFileAt,
  entityConnectionFileOf,
  MOST_CONNECTIONS_FILED,
  nameFilesOf,
  type EntityConnectionFile,
  type FiledConnectionGroup,
  type FiledController,
  packNames,
  type FiledName,
  type FiledNames,
} from '../../utils/entities/connectionFiles.ts';
import { connectionDetail } from '../../utils/entities/connectionDetail.ts';
import { trimmedText } from '../../utils/entities/dossierHelpers.ts';
import { fetchPublicationV2, parseDerivedUltimateControllerRow } from '../../utils/entities/manifest.ts';
import {
  isPosSafeInt,
  isTier2ReferenceId,
  isValidEntityId,
  openRangeParquet,
  SpicyEntitiesClientError,
} from '../../utils/entities/transport.ts';
import type { SiteFiles } from './siteFiles.ts';

type Row = Record<string, unknown>;

const CONNECTION_COLUMNS = [
  'relationship_key',
  'relationship_type',
  'subject_entity_id',
  'object_entity_id',
  'role_detail',
  'valid_from',
  'valid_through',
  'is_current',
  'assumed_open',
  'asserted_by',
  'episode_count',
  'date_precision',
  'conflict',
  'audience',
];
const MOST_NAMES_IN_A_FILE = 1500;
const EXAMPLES = 6;
const NOTHING = -1;

const compareTexts = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Gives each different text a number, because the same few repeat in millions of rows. */
function createTextList() {
  const numbers = new Map<string, number>();
  const texts: string[] = [];
  return {
    texts,
    add(value: unknown): number {
      const text = trimmedText(value);
      if (text === null) return NOTHING;
      let number = numbers.get(text);
      if (number === undefined) {
        number = texts.push(text) - 1;
        numbers.set(text, number);
      }
      return number;
    },
  };
}

/** Connections of one kind that a file lists, as row numbers. `counts` is 0 when none are left out. */
interface ListedGroup extends Pick<FiledConnectionGroup, 'type' | 'direction'> {
  counts: number[] | 0;
  rows: number[];
}

/** Holds the connections as numbers: as objects, two million of them would fill the memory of the build. */
export function createConnectionTable(names: ReadonlyMap<string, string>, mostRows: number) {
  const ids = [...names.keys()];
  const nameTexts = [...names.values()];
  const positions = new Map(ids.map((id, i) => [id, i]));
  const texts = createTextList();
  const types = createTextList();
  const column = () => new Int32Array(mostRows);
  const subjects = column();
  const objects = column();
  const kinds = column();
  const states = column();
  const froms = column();
  const throughs = column();
  const episodes = column();
  const precisions = column();
  const details = column();
  const sources = column();
  // Each name's connections form a chain, so that no list per name is needed.
  const nextOfSubject = column();
  const nextOfObject = column();
  const lastOfSubject = new Int32Array(ids.length).fill(NOTHING);
  const lastOfObject = new Int32Array(ids.length).fill(NOTHING);
  const degrees = new Int32Array(ids.length);
  const controllers = new Map<string, FiledController>();
  let count = 0;

  const textAt = (number: number): string | null => (number === NOTHING ? null : texts.texts[number]);

  /** The connections that a name's file lists. The rows of a kind are in order of the other name. */
  function groupsOf(position: number): ListedGroup[] {
    const groups: ListedGroup[] = [];
    for (const direction of ['outgoing', 'incoming'] as const) {
      const [last, next, others] =
        direction === 'outgoing' ? [lastOfSubject, nextOfSubject, objects] : [lastOfObject, nextOfObject, subjects];
      const rowsByKind = new Map<number, number[]>();
      for (let row = last[position]; row !== NOTHING; row = next[row]) {
        const rows = rowsByKind.get(kinds[row]);
        if (rows) rows.push(row);
        else rowsByKind.set(kinds[row], [row]);
      }
      for (const [kind, rows] of rowsByKind) {
        const kept = [0, 0, 0, 0];
        const listed = rows
          .map((row) => ({ row, name: nameTexts[others[row]] }))
          .sort((a, b) => compareTexts(a.name, b.name) || a.row - b.row)
          .filter(({ row }) => ++kept[states[row] & ~CONFLICT] <= MOST_CONNECTIONS_FILED);
        groups.push({
          type: types.texts[kind],
          direction,
          counts: listed.length === rows.length ? 0 : countByStanding(rows.map((row) => states[row])),
          rows: listed.map(({ row }) => row),
        });
      }
    }
    return groups;
  }

  /** Finds where each name and each of its listed connections will be, so that other files can lead there. */
  function placeConnections() {
    const positionsOfFile: number[][] = Array.from({ length: ENTITY_CONNECTION_FILES }, () => []);
    const fileNumbers = new Map(positionsOfFile.map((_, n) => [entityConnectionFileAt(n), n]));
    ids.forEach((id, position) => positionsOfFile[fileNumbers.get(entityConnectionFileOf(id))!].push(position));
    const addresses = new Int32Array(ids.length);
    positionsOfFile.forEach((positions, file) => {
      // Names in order of the alphabet compress better.
      positions.sort((a, b) => compareTexts(nameTexts[a], nameTexts[b]));
      positions.forEach((position, i) => (addresses[position] = addressOf(file, i)));
    });
    const placeOfSubject = column().fill(NOTHING);
    const placeOfObject = column().fill(NOTHING);
    ids.forEach((_, position) => {
      let place = 0;
      for (const { direction, rows } of groupsOf(position)) {
        const places = direction === 'outgoing' ? placeOfSubject : placeOfObject;
        for (const row of rows) places[row] = place++;
      }
    });
    return { positionsOfFile, addresses, placeOfSubject, placeOfObject };
  }

  const hasFew = (position: number): boolean => degrees[position] <= FEW_CONNECTIONS;

  function packFile(releaseId: string, positionsInFile: number[], placed: ReturnType<typeof placeConnections>): EntityConnectionFile {
    const fileTexts = createTextList();
    const kindNumbers = new Map<string, number>();
    const file: EntityConnectionFile = {
      releaseId,
      ids: positionsInFile.map((position) => ids[position]),
      names: positionsInFile.map((position) => nameTexts[position]),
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
      const groups = groupsOf(position);
      file.groupsPerName.push(groups.length);
      const controller = controllers.get(ids[position]);
      if (controller) file.controllers[ids[position]] = controller;
      for (const { type, direction, counts, rows } of groups) {
        const isOutgoing = direction === 'outgoing';
        const kind = `${type} ${direction}`;
        if (!kindNumbers.has(kind)) kindNumbers.set(kind, file.kinds.push([type, direction]) - 1);
        file.groupKinds.push(kindNumbers.get(kind)!);
        file.groupRows.push(rows.length);
        file.groupCounts.push(counts);
        for (const row of rows) {
          const other = isOutgoing ? objects[row] : subjects[row];
          if (hasFew(position)) {
            // When both names have few, the file of the first one says it.
            const isSaidThere = !hasFew(other) || !isOutgoing;
            const place = isSaidThere ? (isOutgoing ? placed.placeOfObject : placed.placeOfSubject)[row] : NOTHING;
            file.others.push(placed.addresses[other]);
            file.places.push(place);
            if (place !== NOTHING) continue;
          } else {
            file.others.push(ids[other]);
            file.otherNames.push(nameTexts[other]);
          }
          packed.states.push(states[row]);
          packed.froms.push(fileTexts.add(textAt(froms[row])));
          packed.throughs.push(fileTexts.add(textAt(throughs[row])));
          packed.episodes.push(episodes[row]);
          packed.precisions.push(fileTexts.add(textAt(precisions[row])));
          packed.details.push(fileTexts.add(textAt(details[row])));
          packed.sources.push(fileTexts.add(textAt(sources[row])));
        }
      }
    }
    return file;
  }

  return {
    /** Leaves out a connection to a name that is not in the public data. */
    addConnection(row: Row): boolean {
      if (row.audience !== 'publishable') return false;
      const subject = positions.get(String(row.subject_entity_id ?? '').trim());
      const object = positions.get(String(row.object_entity_id ?? '').trim());
      const type = types.add(row.relationship_type);
      if (subject === undefined || object === undefined || type === NOTHING) return false;
      const at = count++;
      const episodeCount = Number(row.episode_count);
      subjects[at] = subject;
      objects[at] = object;
      kinds[at] = type;
      states[at] = (row.is_current ? CURRENT : 0) | (row.assumed_open ? ASSUMED_OPEN : 0) | (row.conflict ? CONFLICT : 0);
      froms[at] = texts.add(row.valid_from);
      throughs[at] = texts.add(row.valid_through);
      episodes[at] = isPosSafeInt(episodeCount) ? episodeCount : NOTHING;
      precisions[at] = texts.add(row.date_precision);
      details[at] = texts.add(connectionDetail(row.role_detail));
      sources[at] = texts.add(row.asserted_by);
      nextOfSubject[at] = lastOfSubject[subject];
      lastOfSubject[subject] = at;
      nextOfObject[at] = lastOfObject[object];
      lastOfObject[object] = at;
      degrees[subject]++;
      degrees[object]++;
      return true;
    },
    /** `publicKeys` are the connections that readers may see. A result that rests on another one is refused. */
    addController(row: Row, publicKeys: ReadonlySet<string>): void {
      const subjectId = String(row.subject_entity_id ?? '').trim();
      if (!positions.has(subjectId)) return;
      const { subjectEntityId: _subject, ...core } = parseDerivedUltimateControllerRow(row, subjectId);
      for (const id of [core.ultimateControllerEntityId, ...core.conduitEntityIds]) {
        if (id !== null && !names.has(id)) {
          throw new SpicyEntitiesClientError(`Fail-closed privacy refusal: "${id}" controls "${subjectId}" but is not a public name`);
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
    },
    /** Every file of connections, one at a time. */
    *connectionFiles(releaseId: string): Generator<[name: string, file: EntityConnectionFile]> {
      const placed = placeConnections();
      for (const [n, positionsInFile] of placed.positionsOfFile.entries()) {
        yield [entityConnectionFileAt(n), packFile(releaseId, positionsInFile, placed)];
      }
    },
    /** Names by search file. A crowded file keeps the names with the most connections, certain ones first among equals. */
    searchFiles(): Map<string, FiledNames> {
      const files = new Map<string, FiledName[]>();
      ids.forEach((id, i) => {
        if (degrees[i] === 0) return;
        const entry: FiledName = [id, nameTexts[i], degrees[i]];
        for (const file of nameFilesOf(nameTexts[i])) {
          const entries = files.get(file);
          if (entries) entries.push(entry);
          else files.set(file, [entry]);
        }
      });
      for (const [file, entries] of files) {
        entries.sort((a, b) => b[2] - a[2] || Number(isTier2ReferenceId(a[0])) - Number(isTier2ReferenceId(b[0])));
        files.set(file, entries.slice(0, MOST_NAMES_IN_A_FILE).sort((a, b) => compareTexts(a[1], b[1])));
      }
      const examples = ids.flatMap((id, i): FiledName[] => (id.startsWith('org:') && degrees[i] > 0 ? [[id, nameTexts[i], degrees[i]]] : []));
      files.set(EXAMPLE_NAMES_FILE, examples.sort((a, b) => b[2] - a[2]).slice(0, EXAMPLES));
      return new Map([...files].map(([file, entries]) => [file, packNames(entries)]));
    },
  };
}

/** Rows of a file, one block at a time. Each block has its own limit on bytes. */
async function* readBlocks(
  pin: PublicationArtifactPin,
  origin: string,
  columns: string[],
  options: ClientRequestOptions
): AsyncGenerator<Row[]> {
  const { metadata } = await openRangeParquet(pin, origin, options);
  let rowStart = 0;
  for (const group of metadata.row_groups) {
    const rowEnd = rowStart + Number(group.num_rows);
    const file = await openRangeParquet(pin, origin, { ...options, metadata });
    yield await file.readRows(columns, { rowStart, rowEnd });
    rowStart = rowEnd;
  }
}

async function collectRows(blocks: AsyncGenerator<Row[]>): Promise<Row[]> {
  const rows: Row[] = [];
  for await (const block of blocks) rows.push(...block);
  return rows;
}

/** `names` are the names that readers may see. */
export async function fileConnections(
  files: Pick<SiteFiles, 'addPage'>,
  manifest: PublicationV2Manifest,
  names: ReadonlyMap<string, string>,
  options: ClientRequestOptions = {}
): Promise<void> {
  const connections = manifest.tables.projected_relationships;
  if (!connections) throw new Error('The entities data has no connections');
  const controlPin = manifest.derivedTables?.ultimate_controllers;
  const controllers = controlPin ? await collectRows(readBlocks(controlPin, manifest.origin, [], options)) : [];
  const neededKeys = new Set(
    controllers.flatMap((row) =>
      Array.isArray(row.supporting_relationship_keys) ? (row.supporting_relationship_keys as string[]) : []
    )
  );
  const publicKeys = new Set<string>();
  const table = createConnectionTable(names, connections.rows);
  let filed = 0;
  for (const part of connections.parts) {
    for await (const rows of readBlocks(part, manifest.origin, CONNECTION_COLUMNS, options)) {
      for (const row of rows) {
        const key = String(row.relationship_key ?? '');
        if (row.audience === 'publishable' && neededKeys.has(key)) publicKeys.add(key);
        if (table.addConnection(row)) filed++;
      }
    }
  }
  if (filed === 0) throw new Error('None of the connections could be filed');
  for (const row of controllers) table.addController(row, publicKeys);

  for (const [name, file] of table.connectionFiles(manifest.releaseId)) await files.addPage(name, file);
  for (const [name, entries] of table.searchFiles()) await files.addPage(name, entries);
  console.log(`[publish] entities: ${filed} of ${connections.rows} connections between ${names.size} names`);
}

export async function buildEntityConnectionFiles(files: SiteFiles): Promise<void> {
  const manifest = await fetchPublicationV2();
  const nodes = manifest.graphArtifacts?.nodes;
  if (!nodes) throw new Error('The entities data has no list of names');
  const names = new Map<string, string>();
  for await (const rows of readBlocks(nodes, manifest.origin, ['entity_id', 'canonical_name'], {})) {
    for (const row of rows) {
      const id = String(row.entity_id ?? '').trim();
      if (isValidEntityId(id)) names.set(id, trimmedText(row.canonical_name) ?? id);
    }
  }
  await fileConnections(files, manifest, names);
}
