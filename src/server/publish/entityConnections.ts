/** Files every connection under both of its names, and lists the names for search (see utils/entities/connectionFiles.ts). */
import type { ClientRequestOptions, PublicationArtifactPin, PublicationV2Manifest } from '../../types/spicyEntities.ts';
import {
  ASSUMED_OPEN,
  CONFLICT,
  CURRENT,
  ENTITY_CONNECTION_FILES,
  EXAMPLE_NAMES_FILE,
  FEW_CONNECTIONS,
  entityConnectionFileAt,
  entityConnectionFileOf,
  MOST_CONNECTIONS_FILED,
  nameFilesOf,
  type EntityConnectionFile,
  type FiledConnection,
  type FiledConnectionGroup,
  type FiledController,
  type FiledEntity,
  type FiledName,
} from '../../utils/entities/connectionFiles.ts';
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

/** Holds the connections as numbers: as objects, two million of them would fill the memory of the build. */
export function createConnectionTable(names: ReadonlyMap<string, string>, mostRows: number) {
  const ids = [...names.keys()];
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
  const roles = column();
  const sources = column();
  // Each name's connections form a chain, so that no list per name is needed.
  const nextOfSubject = column();
  const nextOfObject = column();
  const lastOfSubject = new Int32Array(ids.length).fill(NOTHING);
  const lastOfObject = new Int32Array(ids.length).fill(NOTHING);
  const degrees = new Int32Array(ids.length);
  const controllers = new Map<string, FiledController>();
  let count = 0;

  const nameAt = (position: number): string => names.get(ids[position])!;
  const textAt = (number: number): string | null => (number === NOTHING ? null : texts.texts[number]);

  function connectionAt(row: number, other: number, isNamed: boolean): FiledConnection {
    return [
      ids[other],
      isNamed ? nameAt(other) : null,
      states[row],
      textAt(froms[row]),
      textAt(throughs[row]),
      episodes[row] === NOTHING ? null : episodes[row],
      textAt(precisions[row]),
      textAt(roles[row]),
      textAt(sources[row]),
    ];
  }

  function groupsOf(position: number, direction: FiledConnectionGroup['direction']): FiledConnectionGroup[] {
    const [last, next, others] =
      direction === 'outgoing' ? [lastOfSubject, nextOfSubject, objects] : [lastOfObject, nextOfObject, subjects];
    const rowsByKind = new Map<number, number[]>();
    for (let row = last[position]; row !== NOTHING; row = next[row]) {
      const rows = rowsByKind.get(kinds[row]);
      if (rows) rows.push(row);
      else rowsByKind.set(kinds[row], [row]);
    }
    return [...rowsByKind].map(([kind, rows]) => {
      const counts = [0, 0, 0, 0];
      const byName = rows
        .map((row) => ({ row, other: others[row], name: nameAt(others[row]) }))
        .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.row - b.row));
      const kept = byName.filter(({ row }) => ++counts[states[row] & ~CONFLICT] <= MOST_CONNECTIONS_FILED);
      return {
        type: types.texts[kind],
        direction,
        counts,
        rows: kept.map(({ row, other }) => connectionAt(row, other, degrees[position] > FEW_CONNECTIONS)),
      };
    });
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
      roles[at] = texts.add(row.role_detail);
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
    entityOf(id: string): FiledEntity | undefined {
      const position = positions.get(id);
      if (position === undefined) return undefined;
      const controller = controllers.get(id);
      return {
        name: nameAt(position),
        groups: [...groupsOf(position, 'outgoing'), ...groupsOf(position, 'incoming')],
        ...(controller && { controller }),
      };
    },
    /** Names by search file. A crowded file keeps the names that are certain and have the most connections. */
    searchFiles(): Map<string, FiledName[]> {
      const files = new Map<string, FiledName[]>();
      ids.forEach((id, i) => {
        if (degrees[i] === 0) return;
        const entry: FiledName = [id, nameAt(i), degrees[i]];
        for (const file of nameFilesOf(nameAt(i))) {
          const entries = files.get(file);
          if (entries) entries.push(entry);
          else files.set(file, [entry]);
        }
      });
      for (const [file, entries] of files) {
        entries.sort((a, b) => Number(isTier2ReferenceId(a[0])) - Number(isTier2ReferenceId(b[0])) || b[2] - a[2]);
        files.set(file, entries.slice(0, MOST_NAMES_IN_A_FILE));
      }
      const examples = ids.flatMap((id, i): FiledName[] => (id.startsWith('org:') && degrees[i] > 0 ? [[id, nameAt(i), degrees[i]]] : []));
      files.set(EXAMPLE_NAMES_FILE, examples.sort((a, b) => b[2] - a[2]).slice(0, EXAMPLES));
      return files;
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

  const idsByFile = new Map<string, string[]>();
  for (let n = 0; n < ENTITY_CONNECTION_FILES; n++) idsByFile.set(entityConnectionFileAt(n), []);
  for (const id of names.keys()) idsByFile.get(entityConnectionFileOf(id))!.push(id);
  for (const [name, ids] of idsByFile) {
    const entities = Object.fromEntries(ids.map((id) => [id, table.entityOf(id)!]));
    await files.addPage(name, { releaseId: manifest.releaseId, entities } satisfies EntityConnectionFile);
  }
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
