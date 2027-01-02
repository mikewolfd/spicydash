import { creditsOf } from './publicRecords.ts';
/** One name's page, put together from the build's file of connections and a few rows of the entities tables. */
import type {
  ClientRequestOptions,
  DossierLabel,
  EntityDossier,
  EvidenceReceipt,
  LoadDossierOptions,
  PublicationPartPin,
  PublicationV2Manifest,
} from '../../types/spicyEntities.ts';
import { ASSUMED_OPEN, CONFLICT, CURRENT, loadFiledEntity, loadFiledName, type FiledEntity } from './connectionFiles.ts';
import {
  addConnection,
  countConnections,
  emptyConnectionLists,
  listOfConnection,
  setAsideOwnershipConflicts,
  type ConnectionLists,
} from './connectionLists.ts';
import {
  followMerge,
  lookUpMissingEntity,
  readCrosswalk,
  readEntityLabels,
  readLifecycleEvents,
  trimmedText,
} from './dossierHelpers.ts';
import { loadLiveParquetConnections, type LiveParquetConnectionsResult } from './dossierRelationships.ts';
import { openPart, readRowsOfEntity, type TableRow } from './tableReads.ts';
import {
  entityKindFromId,
  isFailClosedClientError,
  isPosSafeInt,
  isTier2ReferenceId,
  isValidEntityId,
  parseEvidenceLocator,
  SpicyEntitiesClientError,
} from './transport.ts';

/** Sorts the filed connections into the lists of the page. */
function listConnections(
  entity: FiledEntity | undefined,
  { includeAssumedOpen, includeHistorical }: Pick<LoadDossierOptions, 'includeAssumedOpen' | 'includeHistorical'>
): ConnectionLists {
  const isShown = (state: number): boolean =>
    (includeAssumedOpen || !(state & ASSUMED_OPEN)) && (includeHistorical || Boolean(state & CURRENT));
  const lists = emptyConnectionLists();
  const groups = (entity?.groups ?? []).map((group) => ({ ...group, list: listOfConnection(group.type, group.direction) }));
  for (const { list, counts } of groups) {
    counts.forEach((count, state) => countConnections(isShown(state) ? lists.totals : lists.hidden, list, count));
  }
  for (const { type, direction, list, rows } of groups) {
    // Grants of past years and old subsidiaries are all that many names have. An empty list would hide them.
    const hasOnlyPast = !lists.totals[list];
    for (const { otherId, otherName, state, detail, ...said } of rows) {
      if (!hasOnlyPast && !isShown(state)) continue;
      addConnection(lists, list, {
        ...said,
        relationshipType: type,
        direction,
        counterpartyId: otherId,
        counterpartyName: otherName,
        isCurrent: Boolean(state & CURRENT),
        assumedOpen: Boolean(state & ASSUMED_OPEN),
        conflict: Boolean(state & CONFLICT),
        roleDetail: detail,
      });
    }
  }
  setAsideOwnershipConflicts(lists);
  return lists;
}

/** The name in the table of names, for an entity without connections. */
async function readOfficialName(
  manifest: PublicationV2Manifest,
  entityId: string,
  options: ClientRequestOptions
): Promise<string | undefined> {
  const kind = entityKindFromId(entityId);
  if (kind === 'government_unit') {
    const [unit] = await readRowsOfEntity(manifest, 'government_units', entityId, ['gov_unit_id'], options);
    return trimmedText(unit?.canonical_name) ?? undefined;
  }
  const labels = await readEntityLabels(manifest, entityId, kind, options);
  return (labels.find((item) => item.kind === 'canonical') ?? labels[0])?.label;
}

/** Other and former names. They are in a large table, so the page reads them when someone asks. */
export async function loadOtherNames(
  manifest: PublicationV2Manifest,
  entityId: string,
  officialName: string,
  options: ClientRequestOptions = {}
): Promise<DossierLabel[]> {
  const labels = await readEntityLabels(manifest, entityId, entityKindFromId(entityId), options);
  // The page already has the official name as its title.
  return labels.filter(({ kind, label }) => kind !== 'canonical' || label !== officialName);
}

export async function loadEntityDossier(
  manifest: PublicationV2Manifest,
  requestedEntityId: string,
  options: LoadDossierOptions = {}
): Promise<EntityDossier> {
  const requestedId = requestedEntityId.trim();
  if (!isValidEntityId(requestedId)) {
    throw new SpicyEntitiesClientError(
      `Invalid SpicyEntities ID "${requestedEntityId}". Expected org:*, person:*, gov_unit:*, ref_org:*, or ref_person:*.`
    );
  }
  const warnings: string[] = [];
  /** A part of the page that did not load is named on it, while security/integrity errors fail closed. */
  const orWarn = async <T,>(what: string, read: Promise<T>, otherwise: T): Promise<T> => {
    try {
      return await read;
    } catch (err) {
      if (isFailClosedClientError(err, options.signal)) throw err;
      // Expected: a source can be out of reach for a moment.
      if (!warnings.includes(what)) warnings.push(what);
      return otherwise;
    }
  };
  // Resolve the public identity before using a name cached in a relationship file.
  const readIdentity = async (entityId: string) => {
    if (!manifest.tables.entities) {
      if (!manifest.tables.entity_resolution) return undefined;
      const kind = entityKindFromId(entityId) === 'government_unit' ? 'gov_unit' : entityKindFromId(entityId);
      // For a current name, current_entity_id repeats entity_id, and a page of IDs is about 200 KB.
      // Every other column is read, so a new column that marks a record as withdrawn still counts.
      const [status] = await readRowsOfEntity(manifest, 'entity_resolution', entityId, ['entity_id'], options,
        ({ partitionValues }) => !partitionValues.entity_kind || partitionValues.entity_kind === kind, ['current_entity_id']);
      return status;
    }
    const [identity] = await readRowsOfEntity(manifest, 'entities', entityId, ['entity_id'], options);
    return identity;
  };
  const requestedIdentity = await readIdentity(requestedId);
  const readParts = async (id: string) => {
    const kind = entityKindFromId(id);
    const identity = id === requestedId ? requestedIdentity : await readIdentity(id);
    // A missing active ID can still redirect. Never consult stale connection files for it.
    if (manifest.tables.entities && !identity) return { id, kind };
    let filed: Awaited<ReturnType<typeof loadFiledEntity>> | undefined;
    let live: LiveParquetConnectionsResult | undefined;
    try {
      filed = await loadFiledEntity(id, options.signal, { manifest, allowLocalHttp: options.allowLocalHttp });
    } catch (err) {
      if (isFailClosedClientError(err, options.signal)) throw err;
      // Expected: prebuilt entity-connections files may be absent; fall back to bounded live Parquet reads.
      if (manifest.tables.projected_relationships) {
        live = await orWarn(
          'connections',
          loadLiveParquetConnections(manifest, id, options, warnings),
          undefined
        );
      } else if (!warnings.includes('connections')) {
        warnings.push('connections');
      }
    }
    const name = trimmedText(identity?.canonical_name) ??
      filed?.entity?.name ??
      live?.entityName ??
      (await orWarn('its name', readOfficialName(manifest, id, options), undefined));
    return { id, kind, filed, live, name, identity };
  };

  let resolution = await followMerge(manifest, requestedId, options);
  let parts = await readParts(resolution.resolvedId);
  if (parts.name === undefined) {
    resolution = await lookUpMissingEntity(manifest, resolution, options);
    if (resolution.resolutionStatus === 'redirected') parts = await readParts(resolution.resolvedId);
  }
  const { id, kind, filed, live, name, identity } = parts;
  const credits = [...creditsOf(identity, manifest.attrGroups), ...(filed?.entity?.credits ?? []), ...(live?.credits ?? [])];
  const found = name !== undefined;
  const nameOf = async (relatedId: string): Promise<string | undefined> => {
    try {
      return await loadFiledName(relatedId, options.signal, { manifest, allowLocalHttp: options.allowLocalHttp });
    } catch (err) {
      if (isFailClosedClientError(err, options.signal)) throw err;
      // Expected: fall back to official name lookup when static connection files are unavailable.
      return readOfficialName(manifest, relatedId, options);
    }
  };
  const [crosswalk, lifecycleEvents] = found
    ? await Promise.all([
        orWarn('ID numbers', readCrosswalk(manifest, id, kind, options), []),
        orWarn('its history', readLifecycleEvents(manifest, id, kind, nameOf, options), []),
      ])
    : [[], []];
  const controller = filed?.entity?.controller;
  const { ownershipTree, relationships, totals, hidden, undated, ended, hasDisputedOwnership } = live ?? listConnections(filed?.entity, options);

  return {
    found,
    ...(credits.length && { credits }),
    requestedEntityId: requestedId,
    resolvedEntityId: id,
    entityKind: kind,
    isTier2Ref: isTier2ReferenceId(id),
    canonicalName: name ?? id,
    resolution: {
      status: resolution.resolutionStatus,
      redirectedFrom: [...resolution.redirectedFrom].sort(),
      redirectReason: resolution.redirectReason,
      splitSuccessors: resolution.splitSuccessors,
    },
    crosswalk,
    lifecycleEvents,
    derivedUltimateController: live
      ? live.derivedUltimateController
      : controller
        ? { subjectEntityId: id, ...controller }
        : null,
    ownershipTree,
    relationships,
    totals,
    hidden,
    ...(undated ? { undated } : {}),
    ...(ended ? { ended } : {}),
    ...(hasDisputedOwnership ? { hasDisputedOwnership } : {}),
    connectionsReleaseId: filed && filed.releaseId !== manifest.releaseId ? filed.releaseId : null,
    warnings,
    provenance: {
      releaseId: manifest.releaseId,
      lockSha256: manifest.lockSha256,
      publishedAt: manifest.publishedAt,
      statutoryNotice: manifest.statutoryNotice,
    },
  };
}

const ofType = (relationshipType: string) => ({ partitionValues }: PublicationPartPin): boolean =>
  !partitionValues.relationship_type || partitionValues.relationship_type === relationshipType;

function receiptOf(row: TableRow): EvidenceReceipt | undefined {
  const locator = trimmedText(row.evidence_locator);
  if (!locator) return undefined;
  const ordinal = typeof row.episode_ordinal === 'bigint' ? Number(row.episode_ordinal) : row.episode_ordinal;
  return {
    ...parseEvidenceLocator(locator),
    assertedBy: trimmedText(row.asserted_by),
    episodeOrdinal: isPosSafeInt(ordinal) ? ordinal : null,
    validFrom: trimmedText(row.valid_from),
    validThrough: trimmedText(row.valid_through),
    endKind: trimmedText(row.end_kind),
    datePrecision: trimmedText(row.date_precision),
    dateBasis: trimmedText(row.date_basis),
    observedAt: trimmedText(row.observed_at),
  };
}

async function readReceipts(
  manifest: PublicationV2Manifest,
  keys: readonly string[],
  isWanted: (part: PublicationPartPin) => boolean,
  options: ClientRequestOptions
): Promise<EvidenceReceipt[]> {
  if (keys.length === 0) return [];
  const parts = (manifest.tables.relationship_episodes?.parts ?? []).filter(isWanted);
  const rows = await Promise.all(
    parts.map(async (part) => {
      const partType = part.partitionValues.relationship_type;
      const scoped = partType ? keys.filter((k) => k.split('|').includes(partType)) : keys;
      const lookupKeys = scoped.length > 0 ? scoped : keys;
      return (await openPart(manifest, 'relationship_episodes', part, options)).find('relationship_key', lookupKeys);
    })
  );
  const receipts = new Map<string, EvidenceReceipt>();
  for (const row of rows.flat()) {
    const receipt = receiptOf(row);
    if (receipt && !receipts.has(receipt.rawLocator)) receipts.set(receipt.rawLocator, receipt);
  }
  return [...receipts.values()].sort((a, b) => a.rawLocator.localeCompare(b.rawLocator));
}

/** The filings behind the connections of one kind between two names, in either direction. */
export async function loadEdgeReceipts(
  manifest: PublicationV2Manifest,
  entityA: string,
  entityB: string,
  relationshipType: string,
  options: ClientRequestOptions = {}
): Promise<EvidenceReceipt[]> {
  if (!isValidEntityId(entityA) || !isValidEntityId(entityB)) return [];
  const isWanted = ofType(relationshipType);
  const parts = (manifest.tables.projected_relationships?.parts ?? []).filter(isWanted);
  const rows = await Promise.all(
    parts.map(async (part) =>
      (await openPart(manifest, 'projected_relationships', part, options)).find('subject_entity_id', [entityA, entityB])
    )
  );
  const keys = rows.flat().flatMap((row) => {
    const object = trimmedText(row.object_entity_id);
    const isPair = object === (trimmedText(row.subject_entity_id) === entityA ? entityB : entityA);
    const key = trimmedText(row.relationship_key);
    return isPair && key && row.relationship_type === relationshipType ? [key] : [];
  });
  return readReceipts(manifest, keys, isWanted, options);
}

/** The filings behind connections that are known by their keys. A key names the kind of connection between bars. */
export async function loadReceiptsByKeys(
  manifest: PublicationV2Manifest,
  keys: readonly string[],
  options: ClientRequestOptions = {}
): Promise<EvidenceReceipt[]> {
  const segments = new Set(keys.flatMap((key) => key.split('|')));
  const isNamed = ({ partitionValues: { relationship_type: type } }: PublicationPartPin) => !type || segments.has(type);
  return readReceipts(manifest, keys, isNamed, options);
}
