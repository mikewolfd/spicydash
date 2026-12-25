/**
 * Files every connection under both of its names, and lists the names for search
 * (see utils/entities/connectionFiles.ts). Uses bounded per-entity Top-K accumulation
 * and bucket-partitioned disk spill for large releases so tens of millions of edges
 * stay well inside V8 heap limits without holding raw edge arrays in RAM.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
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
import { shardOf } from '../../utils/siteData.ts';
import type { SiteFiles } from './siteFiles.ts';

type Row = Record<string, unknown>;

export interface FileConnectionsOptions extends ClientRequestOptions {
  /** Spill directed edges into bucketed temp files when projected_relationships exceeds this row count. */
  spillThresholdRows?: number;
  /** Number of temp spill buckets dividing ENTITY_CONNECTION_FILES (power of 2 in [1, 64]). */
  spillBuckets?: number;
}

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
const DEFAULT_SPILL_THRESHOLD_ROWS = 200_000;
const DEFAULT_SPILL_BUCKETS = 32;
const WRITE_BUFFER_CHARS = 64 * 1024;

interface KeptRow {
  otherId: string;
  otherName: string;
  state: number;
  validFrom: string | null;
  validThrough: string | null;
  episodeCount: number | null;
  datePrecision: string | null;
  roleDetail: string | null;
  assertedBy: string | null;
  seq: number;
}

interface TypeGroupAcc {
  counts: [number, number, number, number];
  standings: [KeptRow[], KeptRow[], KeptRow[], KeptRow[]];
}

interface EntityAccumulator {
  degree: number;
  outgoing: Map<string, TypeGroupAcc>;
  incoming: Map<string, TypeGroupAcc>;
}

type SpilledRecord = [
  ownerId: string,
  otherId: string,
  dirBit: 0 | 1,
  typeId: number,
  state: number,
  validFrom: string | null,
  validThrough: string | null,
  episodeCount: number | null,
  datePrecision: string | null,
  roleDetail: string | null,
  assertedBy: string | null,
  seq: number,
];

function compareKeptRows(a: KeptRow, b: KeptRow): number {
  if (a.otherName !== b.otherName) return a.otherName < b.otherName ? -1 : 1;
  return a.seq - b.seq;
}

/** Maintains a max-heap of at most `MOST_CONNECTIONS_FILED` smallest rows by `(otherName, seq)`. */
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

function recordDirectedEdge(
  entities: Map<string, EntityAccumulator>,
  ownerId: string,
  direction: 'outgoing' | 'incoming',
  type: string,
  entry: KeptRow
): void {
  let acc = entities.get(ownerId);
  if (!acc) {
    acc = { degree: 0, outgoing: new Map(), incoming: new Map() };
    entities.set(ownerId, acc);
  }
  acc.degree++;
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

function finalizeGroups(
  byType: ReadonlyMap<string, TypeGroupAcc>,
  direction: FiledConnectionGroup['direction'],
  isNamed: boolean
): FiledConnectionGroup[] {
  const out: FiledConnectionGroup[] = [];
  for (const [type, group] of byType) {
    const combined = [...group.standings[0], ...group.standings[1], ...group.standings[2], ...group.standings[3]];
    combined.sort(compareKeptRows);
    out.push({
      type,
      direction,
      counts: [...group.counts],
      rows: combined.map(
        (row): FiledConnection => [
          row.otherId,
          isNamed ? row.otherName : null,
          row.state,
          row.validFrom,
          row.validThrough,
          row.episodeCount,
          row.datePrecision,
          row.roleDetail,
          row.assertedBy,
        ]
      ),
    });
  }
  return out;
}

function finalizeEntity(
  name: string,
  acc: EntityAccumulator | undefined,
  controller: FiledController | undefined
): FiledEntity {
  const isNamed = (acc?.degree ?? 0) > FEW_CONNECTIONS;
  const groups = acc
    ? [...finalizeGroups(acc.outgoing, 'outgoing', isNamed), ...finalizeGroups(acc.incoming, 'incoming', isNamed)]
    : [];
  return { name, groups, ...(controller && { controller }) };
}

function compareFiledNames(a: FiledName, b: FiledName): number {
  const tierDiff = Number(isTier2ReferenceId(a[0])) - Number(isTier2ReferenceId(b[0]));
  if (tierDiff !== 0) return tierDiff;
  if (b[2] !== a[2]) return b[2] - a[2];
  return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;
}

function compareExampleNames(a: FiledName, b: FiledName): number {
  if (b[2] !== a[2]) return b[2] - a[2];
  return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;
}

function createSearchFileCollector() {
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
          entries.sort(compareFiledNames);
          entries.length = MOST_NAMES_IN_A_FILE;
        }
      }
      if (id.startsWith('org:')) {
        examples.push(entry);
        if (examples.length > EXAMPLES * 4) {
          examples.sort(compareExampleNames);
          examples.length = EXAMPLES;
        }
      }
    },
    finish(): Map<string, FiledName[]> {
      for (const [file, entries] of files) {
        entries.sort(compareFiledNames);
        files.set(file, entries.slice(0, MOST_NAMES_IN_A_FILE));
      }
      examples.sort(compareExampleNames);
      files.set(EXAMPLE_NAMES_FILE, examples.slice(0, EXAMPLES));
      return files;
    },
  };
}

function validateAndStoreController(
  controllers: Map<string, FiledController>,
  row: Row,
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

function normalizeRowFields(row: Row) {
  const episodeNum = Number(row.episode_count);
  return {
    state: (row.is_current ? CURRENT : 0) | (row.assumed_open ? ASSUMED_OPEN : 0) | (row.conflict ? CONFLICT : 0),
    validFrom: trimmedText(row.valid_from),
    validThrough: trimmedText(row.valid_through),
    episodeCount: isPosSafeInt(episodeNum) ? episodeNum : null,
    datePrecision: trimmedText(row.date_precision),
    roleDetail: trimmedText(row.role_detail),
    assertedBy: trimmedText(row.asserted_by),
  };
}

/**
 * Bounded per-entity Top-K connection table: keeps exact standing counts and at most
 * `MOST_CONNECTIONS_FILED` rows per `(entity, direction, type, standing)` without allocating
 * full-release edge arrays in RAM.
 */
export function createConnectionTable(names: ReadonlyMap<string, string>, _mostRows?: number) {
  const entities = new Map<string, EntityAccumulator>();
  const controllers = new Map<string, FiledController>();
  let seq = 0;

  return {
    /** Leaves out a connection to a name that is not in the public data. */
    addConnection(row: Row): boolean {
      if (row.audience !== 'publishable') return false;
      const subjectId = String(row.subject_entity_id ?? '').trim();
      const objectId = String(row.object_entity_id ?? '').trim();
      const type = trimmedText(row.relationship_type);
      const subjectName = names.get(subjectId);
      const objectName = names.get(objectId);
      if (subjectName === undefined || objectName === undefined || type === null) return false;
      const fields = normalizeRowFields(row);
      const rowSeq = seq++;
      recordDirectedEdge(entities, subjectId, 'outgoing', type, {
        otherId: objectId,
        otherName: objectName,
        ...fields,
        seq: rowSeq,
      });
      recordDirectedEdge(entities, objectId, 'incoming', type, {
        otherId: subjectId,
        otherName: subjectName,
        ...fields,
        seq: rowSeq,
      });
      return true;
    },
    /** `publicKeys` are the connections that readers may see. A result that rests on another one is refused. */
    addController(row: Row, publicKeys: ReadonlySet<string>): void {
      validateAndStoreController(controllers, row, names, publicKeys);
    },
    entityOf(id: string): FiledEntity | undefined {
      const name = names.get(id);
      if (name === undefined) return undefined;
      return finalizeEntity(name, entities.get(id), controllers.get(id));
    },
    /** Names by search file. A crowded file keeps the names that are certain and have the most connections. */
    searchFiles(): Map<string, FiledName[]> {
      const collector = createSearchFileCollector();
      for (const [id, name] of names) {
        const degree = entities.get(id)?.degree ?? 0;
        if (degree > 0) collector.add(id, name, degree);
      }
      return collector.finish();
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

function resolveBucketCount(requested?: number): number {
  if (requested === undefined) return DEFAULT_SPILL_BUCKETS;
  const clamped = Math.max(1, Math.min(64, Math.trunc(requested)));
  let pow = 1;
  while (pow * 2 <= clamped) pow *= 2;
  return pow;
}

class SpillBucketWriter {
  private buffer = '';
  private handle: fs.promises.FileHandle | null = null;
  hasData = false;

  constructor(readonly filePath: string) {}

  async append(record: SpilledRecord): Promise<void> {
    this.hasData = true;
    this.buffer += `${JSON.stringify(record)}\n`;
    if (this.buffer.length >= WRITE_BUFFER_CHARS) await this.flush();
  }

  async flush(): Promise<void> {
    if (!this.buffer) return;
    if (!this.handle) this.handle = await fs.promises.open(this.filePath, 'a');
    const chunk = this.buffer;
    this.buffer = '';
    await this.handle.write(chunk, undefined, 'utf8');
  }

  async close(flushPending = true): Promise<void> {
    try {
      if (flushPending) await this.flush();
    } finally {
      if (this.handle) {
        const h = this.handle;
        this.handle = null;
        await h.close();
      }
    }
  }
}

async function loadSpilledBucket(
  filePath: string,
  names: ReadonlyMap<string, string>,
  typeTexts: readonly string[]
): Promise<Map<string, EntityAccumulator>> {
  const entities = new Map<string, EntityAccumulator>();
  const stream = fs.createReadStream(filePath, { encoding: 'utf8' });
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  try {
    for await (const line of rl) {
      if (!line) continue;
      const rec = JSON.parse(line) as SpilledRecord;
      const [ownerId, otherId, dirBit, typeId, state, validFrom, validThrough, episodeCount, datePrecision, roleDetail, assertedBy, seq] =
        rec;
      const otherName = names.get(otherId);
      const type = typeTexts[typeId];
      if (otherName === undefined || type === undefined) {
        throw new SpicyEntitiesClientError(
          `Corrupt connection spill record in ${path.basename(filePath)}: unknown ${otherName === undefined ? `entity "${otherId}"` : `typeId ${typeId}`}`,
          'integrity'
        );
      }
      recordDirectedEdge(entities, ownerId, dirBit === 0 ? 'outgoing' : 'incoming', type, {
        otherId,
        otherName,
        state,
        validFrom,
        validThrough,
        episodeCount,
        datePrecision,
        roleDetail,
        assertedBy,
        seq,
      });
    }
  } finally {
    rl.close();
    stream.destroy();
  }
  return entities;
}

async function fileConnectionsSpilled(
  files: Pick<SiteFiles, 'addPage'>,
  manifest: PublicationV2Manifest,
  names: ReadonlyMap<string, string>,
  controllers: readonly Row[],
  neededKeys: ReadonlySet<string>,
  options: FileConnectionsOptions
): Promise<number> {
  const connections = manifest.tables.projected_relationships!;
  const numBuckets = resolveBucketCount(options.spillBuckets);
  const shardsPerBucket = ENTITY_CONNECTION_FILES / numBuckets;
  const bucketOf = (entityId: string): number =>
    Math.floor(parseInt(shardOf(entityId, ENTITY_CONNECTION_FILES), 16) / shardsPerBucket);

  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'spicydash-entity-conn-'));
  const writers = Array.from({ length: numBuckets }, (_, b) => new SpillBucketWriter(path.join(tmpDir, `b-${b}.ndjson`)));
  const typeIds = new Map<string, number>();
  const typeTexts: string[] = [];
  const publicKeys = new Set<string>();
  let filed = 0;
  let seq = 0;

  try {
    try {
      for (const part of connections.parts) {
        for await (const rows of readBlocks(part, manifest.origin, CONNECTION_COLUMNS, options)) {
          for (const row of rows) {
            if (row.audience !== 'publishable') continue;
            const key = String(row.relationship_key ?? '');
            if (neededKeys.has(key)) publicKeys.add(key);
            const subjectId = String(row.subject_entity_id ?? '').trim();
            const objectId = String(row.object_entity_id ?? '').trim();
            const type = trimmedText(row.relationship_type);
            if (type === null || !names.has(subjectId) || !names.has(objectId)) continue;
            let typeId = typeIds.get(type);
            if (typeId === undefined) {
              typeId = typeTexts.push(type) - 1;
              typeIds.set(type, typeId);
            }
            const f = normalizeRowFields(row);
            const rowSeq = seq++;
            await writers[bucketOf(subjectId)].append([
              subjectId, objectId, 0, typeId, f.state, f.validFrom, f.validThrough, f.episodeCount, f.datePrecision, f.roleDetail, f.assertedBy, rowSeq,
            ]);
            await writers[bucketOf(objectId)].append([
              objectId, subjectId, 1, typeId, f.state, f.validFrom, f.validThrough, f.episodeCount, f.datePrecision, f.roleDetail, f.assertedBy, rowSeq,
            ]);
            filed++;
          }
        }
      }
      for (const w of writers) await w.flush();
    } finally {
      await Promise.all(writers.map((w) => w.close(false)));
    }

    if (filed === 0) throw new Error('None of the connections could be filed');
    const controllerMap = new Map<string, FiledController>();
    for (const row of controllers) validateAndStoreController(controllerMap, row, names, publicKeys);

    const idsByShard: string[][] = Array.from({ length: ENTITY_CONNECTION_FILES }, () => []);
    for (const id of names.keys()) {
      idsByShard[parseInt(shardOf(id, ENTITY_CONNECTION_FILES), 16)].push(id);
    }

    const searchCollector = createSearchFileCollector();
    for (let b = 0; b < numBuckets; b++) {
      const writer = writers[b];
      const bucketEntities = writer.hasData
        ? await loadSpilledBucket(writer.filePath, names, typeTexts)
        : new Map<string, EntityAccumulator>();
      if (writer.hasData) await fs.promises.unlink(writer.filePath);

      const startShard = b * shardsPerBucket;
      const endShard = startShard + shardsPerBucket;
      for (let s = startShard; s < endShard; s++) {
        const shardIds = idsByShard[s];
        const entities: Record<string, FiledEntity> = {};
        for (const id of shardIds) {
          const name = names.get(id)!;
          const acc = bucketEntities.get(id);
          const degree = acc?.degree ?? 0;
          if (degree > 0) searchCollector.add(id, name, degree);
          entities[id] = finalizeEntity(name, acc, controllerMap.get(id));
        }
        idsByShard[s] = [];
        await files.addPage(entityConnectionFileAt(s), { releaseId: manifest.releaseId, entities } satisfies EntityConnectionFile);
      }
      bucketEntities.clear();
    }

    for (const [name, entries] of searchCollector.finish()) await files.addPage(name, entries);
    return filed;
  } finally {
    await fs.promises.rm(tmpDir, { recursive: true, force: true });
  }
}

/** `names` are the names that readers may see. */
export async function fileConnections(
  files: Pick<SiteFiles, 'addPage'>,
  manifest: PublicationV2Manifest,
  names: ReadonlyMap<string, string>,
  options: FileConnectionsOptions = {}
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

  const spillThreshold = options.spillThresholdRows ?? DEFAULT_SPILL_THRESHOLD_ROWS;
  if (connections.rows > spillThreshold) {
    const filed = await fileConnectionsSpilled(files, manifest, names, controllers, neededKeys, options);
    console.log(`[publish] entities: ${filed} of ${connections.rows} connections between ${names.size} names (bucket-streamed)`);
    return;
  }

  const publicKeys = new Set<string>();
  const table = createConnectionTable(names);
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

/** Reads full `graphArtifacts.nodes` (never active-only) so historical-only dossier names are preserved. */
export async function buildEntityConnectionFiles(
  files: Pick<SiteFiles, 'addPage'>,
  manifestUrl?: string,
  options: FileConnectionsOptions = {}
): Promise<void> {
  const manifest = await fetchPublicationV2(manifestUrl, options);
  const nodes = manifest.graphArtifacts?.nodes;
  if (!nodes) throw new Error('The entities data has no list of names');
  const names = new Map<string, string>();
  for await (const rows of readBlocks(nodes, manifest.origin, ['entity_id', 'canonical_name'], options)) {
    for (const row of rows) {
      const id = String(row.entity_id ?? '').trim();
      if (isValidEntityId(id)) names.set(id, trimmedText(row.canonical_name) ?? id);
    }
  }
  await fileConnections(files, manifest, names, options);
}
