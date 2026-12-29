import type { Attribution } from '../../types/recordEvidence.ts';
import { attributionOf, isPublicRecord, VISIBILITY_COLUMNS } from '../../utils/entities/publicRecords.ts';
import { readEntityBlocks } from '../core/entityBlocks.ts';
/**
 * Files every connection under both of its names, and lists the names for search
 * (see utils/entities/connectionFiles.ts). Uses bounded per-entity Top-K accumulation
 * and bucket-partitioned disk spill for large releases so tens of millions of edges
 * stay well inside V8 heap limits while preserving the exact columnar `EntityConnectionFile`
 * layout and cross-file `places` deduplication.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import type {
  ClientRequestOptions,
  EntityShardsMode,
  PublicationV2Manifest,
} from '../../types/spicyEntities.ts';
import {
  ENTITY_CONNECTION_FILES,
  entityConnectionFileAt,
  type EntityConnectionFile,
  type FiledController,
  type FiledNames,
} from '../../utils/entities/connectionFiles.ts';
import { CONNECTION_COUNT_FILE, countConnectionsIn } from '../../utils/entities/connectionCount.ts';
import { trimmedText } from '../../utils/entities/dossierHelpers.ts';
import { fetchPublicationV2 } from '../../utils/entities/manifest.ts';
import {
  DEFAULT_CONNECTIONS_PREFIX,
  DEFAULT_NAMES_PREFIX,
  ENTITY_SHARDS_CONFIG_FILE,
} from '../../utils/entities/shardConfig.ts';
import {
  isValidEntityId,
  SpicyEntitiesClientError,
} from '../../utils/entities/transport.ts';
import {
  buildEntityDirectory,
  collectPlacesProvidedByEntity,
  createSearchFileCollector,
  finalizeEntityGroups,
  normalizeRowFields,
  packConnectionFile,
  recordDirectedEdge,
  validateAndStoreController,
  type EntityAccumulator,
  type FinalizedGroup,
  type PublishRow,
} from './entityConnectionPacker.ts';
import { resolvePublishedEntityShards } from './entityShardResolver.ts';
import type { SiteFiles } from './siteFiles.ts';

export interface FileConnectionsOptions extends ClientRequestOptions {
  /** Preserve credit for licensed relationships before converting them to compact columns. */
  recordCredit?: (row: PublishRow) => void;
  /** Spill directed edges into bucketed temp files when projected_relationships exceeds this row count. */
  spillThresholdRows?: number;
  /** Number of temp spill buckets dividing ENTITY_CONNECTION_FILES (power of 2 in [1, 64]). */
  spillBuckets?: number;
  /** Override `SPICYGOV_ENTITY_SHARDS_MODE` (`auto` | `remote` | `local`). */
  shardsMode?: EntityShardsMode | string;
  /** Override `VITE_ENTITY_SHARDS_BASE_URL` for build-time R2 shard resolution. */
  shardsBaseUrl?: string;
}

const CONNECTION_COLUMNS = [
  ...VISIBILITY_COLUMNS, 'subject_status', 'object_status', 'subject_withdrawn', 'object_withdrawn',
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
  'as_of',
];
const DEFAULT_SPILL_THRESHOLD_ROWS = 200_000;
const DEFAULT_SPILL_BUCKETS = 32;
const WRITE_BUFFER_CHARS = 64 * 1024;

type SpilledEdgeRecord = [
  ownerPos: number,
  otherPos: number,
  dirBit: 0 | 1,
  typeId: number,
  state: number,
  validFrom: string | null,
  validThrough: string | null,
  episodeCount: number | null,
  datePrecision: string | null,
  detail: string | null,
  assertedBy: string | null,
  seq: number,
];

type SpilledTopRow = [
  otherPos: number,
  state: number,
  validFrom: string | null,
  validThrough: string | null,
  episodeCount: number | null,
  datePrecision: string | null,
  detail: string | null,
  assertedBy: string | null,
  seq: number,
];

type SpilledTopGroup = [
  typeId: number,
  dirBit: 0 | 1,
  counts: number[] | 0,
  rows: SpilledTopRow[],
];

type SpilledTopEntity = [ownerPos: number, groups: SpilledTopGroup[]];
type SpilledPlaceRecord = [seq: number, place: number];

/**
 * Bounded per-entity Top-K connection table: keeps exact standing counts and at most
 * `MOST_CONNECTIONS_FILED` rows per `(entity, direction, type, standing)` without allocating
 * full-release edge arrays in RAM.
 */
export function createConnectionTable(names: ReadonlyMap<string, string>, _mostRows?: number) {
  const dir = buildEntityDirectory(names);
  const degrees = new Int32Array(dir.ids.length);
  const entities = new Map<number, EntityAccumulator>();
  const controllers = new Map<string, FiledController>();
  let seq = 0;

  return {
    /** Leaves out a connection to a name that is not in the public data. */
    addConnection(row: PublishRow): boolean {
      if (row.audience !== 'publishable' || !isPublicRecord(row)) return false;
      const subjectPos = dir.positions.get(String(row.subject_entity_id ?? '').trim());
      const objectPos = dir.positions.get(String(row.object_entity_id ?? '').trim());
      const type = trimmedText(row.relationship_type);
      if (subjectPos === undefined || objectPos === undefined || type === null) return false;
      const fields = normalizeRowFields(row);
      const rowSeq = seq++;
      degrees[subjectPos]++;
      degrees[objectPos]++;
      recordDirectedEdge(entities, subjectPos, 'outgoing', type, {
        otherPos: objectPos,
        otherName: dir.nameTexts[objectPos],
        ...fields,
        seq: rowSeq,
      });
      recordDirectedEdge(entities, objectPos, 'incoming', type, {
        otherPos: subjectPos,
        otherName: dir.nameTexts[subjectPos],
        ...fields,
        seq: rowSeq,
      });
      return true;
    },
    /** `publicKeys` are the connections that readers may see. A result that rests on another one is refused. */
    addController(row: PublishRow, publicKeys: ReadonlySet<string>): void {
      validateAndStoreController(controllers, row, names, publicKeys);
    },
    /** Every file of connections, one at a time. */
    *connectionFiles(releaseId: string): Generator<[name: string, file: EntityConnectionFile]> {
      const groupsByPos = new Map<number, FinalizedGroup[]>();
      const placeBySeq = new Map<number, number>();
      for (const [pos, acc] of entities) {
        const groups = finalizeEntityGroups(acc);
        groupsByPos.set(pos, groups);
        for (const [, rowSeq, place] of collectPlacesProvidedByEntity(pos, groups, degrees)) {
          placeBySeq.set(rowSeq, place);
        }
      }
      for (let shard = 0; shard < ENTITY_CONNECTION_FILES; shard++) {
        yield [
          entityConnectionFileAt(shard),
          packConnectionFile(
            releaseId,
            dir.positionsOfFile[shard],
            dir,
            degrees,
            groupsByPos,
            placeBySeq,
            controllers
          ),
        ];
      }
    },
    /** Names by search file. A crowded file keeps the names with the most connections, certain ones first among equals. */
    searchFiles(): Map<string, FiledNames> {
      const collector = createSearchFileCollector();
      for (let pos = 0; pos < dir.ids.length; pos++) {
        if (degrees[pos] > 0) collector.add(dir.ids[pos], dir.nameTexts[pos], degrees[pos]);
      }
      return collector.finish();
    },
  };
}

async function collectRows(blocks: AsyncGenerator<PublishRow[]>): Promise<PublishRow[]> {
  const rows: PublishRow[] = [];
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

class NdjsonSpillWriter<T> {
  private buffer = '';
  private handle: fs.promises.FileHandle | null = null;
  hasData = false;

  constructor(readonly filePath: string) {}

  async append(record: T): Promise<void> {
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

async function readNdjsonLines<T>(filePath: string, onRecord: (record: T) => void): Promise<void> {
  const stream = fs.createReadStream(filePath, { encoding: 'utf8' });
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  try {
    for await (const line of rl) {
      if (!line) continue;
      onRecord(JSON.parse(line) as T);
    }
  } finally {
    rl.close();
    stream.destroy();
  }
}

async function loadSpilledBucket(
  filePath: string,
  nameTexts: readonly string[],
  typeTexts: readonly string[]
): Promise<Map<number, EntityAccumulator>> {
  const entities = new Map<number, EntityAccumulator>();
  const numEntities = nameTexts.length;
  await readNdjsonLines<SpilledEdgeRecord>(filePath, (rec) => {
    const [ownerPos, otherPos, dirBit, typeId, state, validFrom, validThrough, episodeCount, datePrecision, detail, assertedBy, seq] =
      rec;
    const otherName = otherPos >= 0 && otherPos < numEntities ? nameTexts[otherPos] : undefined;
    const type = typeTexts[typeId];
    if (
      !Number.isInteger(ownerPos) ||
      ownerPos < 0 ||
      ownerPos >= numEntities ||
      otherName === undefined ||
      type === undefined
    ) {
      throw new SpicyEntitiesClientError(
        `Corrupt connection spill record in ${path.basename(filePath)}: invalid ownerPos=${String(ownerPos)}, otherPos=${String(otherPos)}, or typeId=${String(typeId)}`,
        'integrity'
      );
    }
    recordDirectedEdge(entities, ownerPos, dirBit === 0 ? 'outgoing' : 'incoming', type, {
      otherPos,
      otherName,
      state,
      validFrom,
      validThrough,
      episodeCount,
      datePrecision,
      detail,
      assertedBy,
      seq,
    });
  });
  return entities;
}

async function loadSpilledTopBucket(
  filePath: string,
  nameTexts: readonly string[],
  typeTexts: readonly string[]
): Promise<Map<number, FinalizedGroup[]>> {
  const groupsByPos = new Map<number, FinalizedGroup[]>();
  const numEntities = nameTexts.length;
  await readNdjsonLines<SpilledTopEntity>(filePath, ([ownerPos, rawGroups]) => {
    if (!Number.isInteger(ownerPos) || ownerPos < 0 || ownerPos >= numEntities) {
      throw new SpicyEntitiesClientError(
        `Corrupt finalized spill record in ${path.basename(filePath)}: invalid ownerPos=${String(ownerPos)}`,
        'integrity'
      );
    }
    const groups: FinalizedGroup[] = rawGroups.map(([typeId, dirBit, counts, rawRows]) => {
      const type = typeTexts[typeId];
      if (type === undefined) {
        throw new SpicyEntitiesClientError(
          `Corrupt finalized spill record in ${path.basename(filePath)}: invalid typeId=${String(typeId)}`,
          'integrity'
        );
      }
      return {
        type,
        direction: dirBit === 0 ? 'outgoing' : 'incoming',
        counts,
        rows: rawRows.map(([otherPos, state, validFrom, validThrough, episodeCount, datePrecision, detail, assertedBy, seq]) => {
          const otherName = otherPos >= 0 && otherPos < numEntities ? nameTexts[otherPos] : undefined;
          if (otherName === undefined) {
            throw new SpicyEntitiesClientError(
              `Corrupt finalized spill record in ${path.basename(filePath)}: invalid otherPos=${String(otherPos)}`,
              'integrity'
            );
          }
          return {
            otherPos,
            otherName,
            state,
            validFrom,
            validThrough,
            episodeCount,
            datePrecision,
            detail,
            assertedBy,
            seq,
          };
        }),
      };
    });
    groupsByPos.set(ownerPos, groups);
  });
  return groupsByPos;
}

async function fileConnectionsSpilled(
  files: Pick<SiteFiles, 'addPage'>,
  manifest: PublicationV2Manifest,
  names: ReadonlyMap<string, string>,
  controllers: readonly PublishRow[],
  neededKeys: ReadonlySet<string>,
  options: FileConnectionsOptions
): Promise<number> {
  const connections = manifest.tables.projected_relationships!;
  const dir = buildEntityDirectory(names);
  const degrees = new Int32Array(dir.ids.length);
  const numBuckets = resolveBucketCount(options.spillBuckets);
  const shardsPerBucket = ENTITY_CONNECTION_FILES / numBuckets;
  const bucketOfPos = (pos: number): number => Math.floor(dir.shardOfPos[pos] / shardsPerBucket);

  const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'spicydash-entity-conn-'));
  const edgeWriters = Array.from(
    { length: numBuckets },
    (_, b) => new NdjsonSpillWriter<SpilledEdgeRecord>(path.join(tmpDir, `b-${b}.ndjson`))
  );
  const topWriters = Array.from(
    { length: numBuckets },
    (_, b) => new NdjsonSpillWriter<SpilledTopEntity>(path.join(tmpDir, `top-${b}.ndjson`))
  );
  const placeWriters = Array.from(
    { length: numBuckets },
    (_, b) => new NdjsonSpillWriter<SpilledPlaceRecord>(path.join(tmpDir, `places-${b}.ndjson`))
  );
  const typeIds = new Map<string, number>();
  const typeTexts: string[] = [];
  const publicKeys = new Set<string>();
  let filed = 0;
  let seq = 0;

  try {
    // Pass 1: stream all projected_relationships into bucketed temp edge files, tracking only degrees + needed keys.
    try {
      for (const part of connections.parts) {
        for await (const rows of readEntityBlocks(part, manifest.origin, CONNECTION_COLUMNS, options)) {
          for (const row of rows) {
            if (row.audience !== 'publishable' || !isPublicRecord(row)) continue;
            const key = String(row.relationship_key ?? '');
            const subjectPos = dir.positions.get(String(row.subject_entity_id ?? '').trim());
            const objectPos = dir.positions.get(String(row.object_entity_id ?? '').trim());
            const type = trimmedText(row.relationship_type);
            if (subjectPos === undefined || objectPos === undefined || type === null) continue;
            if (neededKeys.has(key)) publicKeys.add(key);
            options.recordCredit?.(row);
            let typeId = typeIds.get(type);
            if (typeId === undefined) {
              typeId = typeTexts.push(type) - 1;
              typeIds.set(type, typeId);
            }
            const f = normalizeRowFields(row);
            const rowSeq = seq++;
            degrees[subjectPos]++;
            degrees[objectPos]++;
            await edgeWriters[bucketOfPos(subjectPos)].append([
              subjectPos, objectPos, 0, typeId, f.state, f.validFrom, f.validThrough, f.episodeCount, f.datePrecision, f.detail, f.assertedBy, rowSeq,
            ]);
            await edgeWriters[bucketOfPos(objectPos)].append([
              objectPos, subjectPos, 1, typeId, f.state, f.validFrom, f.validThrough, f.episodeCount, f.datePrecision, f.detail, f.assertedBy, rowSeq,
            ]);
            filed++;
          }
        }
      }
      for (const w of edgeWriters) await w.flush();
    } finally {
      await Promise.all(edgeWriters.map((w) => w.close(false)));
    }

    if (filed === 0) throw new Error('None of the connections could be filed');
    const controllerMap = new Map<string, FiledController>();
    for (const row of controllers) validateAndStoreController(controllerMap, row, names, publicKeys);

    // Pass 2a: reduce each bucket to bounded Top-K groups and route cross-file `places` pointers by target bucket.
    try {
      for (let b = 0; b < numBuckets; b++) {
        const edgeWriter = edgeWriters[b];
        if (!edgeWriter.hasData) continue;
        const bucketEntities = await loadSpilledBucket(edgeWriter.filePath, dir.nameTexts, typeTexts);
        await fs.promises.unlink(edgeWriter.filePath);

        const startShard = b * shardsPerBucket;
        const endShard = startShard + shardsPerBucket;
        for (let shard = startShard; shard < endShard; shard++) {
          for (const pos of dir.positionsOfFile[shard]) {
            const acc = bucketEntities.get(pos);
            if (!acc) continue;
            const groups = finalizeEntityGroups(acc);
            for (const [otherPos, rowSeq, place] of collectPlacesProvidedByEntity(pos, groups, degrees)) {
              await placeWriters[bucketOfPos(otherPos)].append([rowSeq, place]);
            }
            const encodedGroups: SpilledTopGroup[] = groups.map((g) => [
              typeIds.get(g.type)!,
              g.direction === 'outgoing' ? 0 : 1,
              g.counts,
              g.rows.map((r) => [
                r.otherPos,
                r.state,
                r.validFrom,
                r.validThrough,
                r.episodeCount,
                r.datePrecision,
                r.detail,
                r.assertedBy,
                r.seq,
              ]),
            ]);
            await topWriters[b].append([pos, encodedGroups]);
          }
        }
        await topWriters[b].close(true);
        bucketEntities.clear();
      }
      for (const w of placeWriters) await w.flush();
    } finally {
      await Promise.all([
        ...topWriters.map((w) => w.close(false)),
        ...placeWriters.map((w) => w.close(false)),
      ]);
    }

    // Pass 2b: emit exact columnar EntityConnectionFiles per bucket using its local Top-K groups and received places.
    const searchCollector = createSearchFileCollector();
    for (let b = 0; b < numBuckets; b++) {
      const placeBySeq = new Map<number, number>();
      if (placeWriters[b].hasData) {
        await readNdjsonLines<SpilledPlaceRecord>(placeWriters[b].filePath, ([rowSeq, place]) => {
          placeBySeq.set(rowSeq, place);
        });
        await fs.promises.unlink(placeWriters[b].filePath);
      }
      const groupsByPos = topWriters[b].hasData
        ? await loadSpilledTopBucket(topWriters[b].filePath, dir.nameTexts, typeTexts)
        : new Map<number, FinalizedGroup[]>();
      if (topWriters[b].hasData) await fs.promises.unlink(topWriters[b].filePath);

      const startShard = b * shardsPerBucket;
      const endShard = startShard + shardsPerBucket;
      for (let shard = startShard; shard < endShard; shard++) {
        const positionsInFile = dir.positionsOfFile[shard];
        for (const pos of positionsInFile) {
          if (degrees[pos] > 0) searchCollector.add(dir.ids[pos], dir.nameTexts[pos], degrees[pos]);
        }
        const file = packConnectionFile(
          manifest.releaseId,
          positionsInFile,
          dir,
          degrees,
          groupsByPos,
          placeBySeq,
          controllerMap
        );
        dir.positionsOfFile[shard] = [];
        await files.addPage(entityConnectionFileAt(shard), file);
      }
      groupsByPos.clear();
      placeBySeq.clear();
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
  const controllers = controlPin ? (await collectRows(readEntityBlocks(controlPin, manifest.origin, [], options))).filter(isPublicRecord) : [];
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
    for await (const rows of readEntityBlocks(part, manifest.origin, CONNECTION_COLUMNS, options)) {
      for (const row of rows) {
        const key = String(row.relationship_key ?? '');
        if (!table.addConnection(row)) continue;
        if (neededKeys.has(key)) publicKeys.add(key);
        options.recordCredit?.(row);
        filed++;
      }
    }
  }
  if (filed === 0) throw new Error('None of the connections could be filed');
  for (const row of controllers) table.addController(row, publicKeys);

  for (const [name, file] of table.connectionFiles(manifest.releaseId)) await files.addPage(name, file);
  for (const [name, entries] of table.searchFiles()) await files.addPage(name, entries);
  console.log(`[publish] entities: ${filed} of ${connections.rows} connections between ${names.size} names`);
}

/**
 * Publishes entity connection and search shards, or offloads them to verified remote R2 shards
 * by writing only a tiny `entity-shards-config` pointer when `siteShards` is live.
 * When bundling locally, reads full `graphArtifacts.nodes` (never active-only) so historical names stay intact.
 */
export async function buildEntityConnectionFiles(
  files: Pick<SiteFiles, 'addPage'> & Partial<Pick<SiteFiles, 'removeFolder'>>,
  manifestUrl?: string,
  options: FileConnectionsOptions = {}
): Promise<void> {
  const effectiveManifestUrl =
    manifestUrl ?? (process.env.VITE_SPICYENTITIES_PUBLICATION_URL?.trim() || undefined);
  const manifest = await fetchPublicationV2(effectiveManifestUrl, options);
  const shardsConfig = await resolvePublishedEntityShards(manifest, options);
  const addSmallFiles = async () => {
    await files.addPage(ENTITY_SHARDS_CONFIG_FILE, shardsConfig);
    await files.addPage(CONNECTION_COUNT_FILE, countConnectionsIn(manifest));
  };
  if (shardsConfig.mode === 'remote') {
    await files.removeFolder?.(DEFAULT_CONNECTIONS_PREFIX);
    await files.removeFolder?.(DEFAULT_NAMES_PREFIX);
    await addSmallFiles();
    console.log(
      `[publish] entities: offloaded to remote R2 site-shards at ${shardsConfig.baseUrl} (release ${manifest.releaseId}; skipped local entity-connections/ and entity-names/)`
    );
    return;
  }

  const nodes = manifest.graphArtifacts?.nodes;
  if (!nodes) throw new Error('The entities data has no list of names');
  const names = new Map<string, string>();
  const credits = new Map<string, Attribution[]>();
  const withheld = new Set<string>();
  const addCredit = (id: string, credit: Attribution) => {
    const list = credits.get(id);
    if (!list) credits.set(id, [credit]);
    else if (!list.some((c) => c.group === credit.group)) list.push(credit);
  };
  for await (const rows of readEntityBlocks(nodes, manifest.origin, ['entity_id', 'canonical_name', ...VISIBILITY_COLUMNS], options)) {
    for (const row of rows) {
      const id = String(row.entity_id ?? '').trim();
      if (!isValidEntityId(id) || withheld.has(id)) continue;
      if (!isPublicRecord(row)) {
        withheld.add(id);
        names.delete(id);
        credits.delete(id);
        continue;
      }
      names.set(id, trimmedText(row.canonical_name) ?? id);
      const credit = attributionOf(row, manifest.attrGroups);
      if (credit) addCredit(id, credit);
    }
  }
  await fileConnections({
    async addPage(name, content) {
      if (!credits.size) return files.addPage(name, content);
      const { ids, others } = content as { ids: string[]; others?: (number | string)[] };
      const creditsById = Object.fromEntries([...ids, ...(others ?? [])].flatMap((id) => {
        const credit = typeof id === 'string' && credits.get(id);
        return credit ? [[id, credit]] : [];
      }));
      await files.addPage(name, { ...content as object, creditsById });
    },
  }, manifest, names, {
    ...options,
    recordCredit(row) {
      const credit = attributionOf(row, manifest.attrGroups);
      if (!credit) return;
      addCredit(String(row.subject_entity_id).trim(), credit);
      addCredit(String(row.object_entity_id).trim(), credit);
    },
  });
  await addSmallFiles();
}
