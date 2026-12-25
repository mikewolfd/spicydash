/** One name's page, put together from the build's file of connections and a few rows of the entities tables. */
import {
  GRANTS_AND_PAYMENTS_PREDICATES,
  OWNERSHIP_CHILD_TO_PARENT,
  OWNERSHIP_PARENT_TO_CHILD,
} from '../../data/spicyEntitiesMeta.ts';
import type {
  ClientRequestOptions,
  DossierLabel,
  DossierList,
  DossierOwnershipEdge,
  DossierRelationship,
  EntityDossier,
  EvidenceReceipt,
  LoadDossierOptions,
  PublicationPartPin,
  PublicationV2Manifest,
} from '../../types/spicyEntities.ts';
import { ASSUMED_OPEN, CONFLICT, CURRENT, loadFiledEntity, loadFiledName, type FiledEntity } from './connectionFiles.ts';
import {
  followMerge,
  lookUpMissingEntity,
  readCrosswalk,
  readEntityLabels,
  readLifecycleEvents,
  trimmedText,
} from './dossierHelpers.ts';
import { loadLiveParquetConnections, type LiveParquetConnectionsResult } from './dossierRelationships.ts';
import { classifyRelationshipFamily } from './graphCore.ts';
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

type Connections = Pick<
  EntityDossier,
  | 'ownershipTree'
  | 'grantsAndPayments'
  | 'leadershipAndRoles'
  | 'lobbyingAndFara'
  | 'sanctionsAndExclusions'
  | 'otherRelationships'
  | 'totals'
  | 'hidden'
>;

const LIST_OF_FAMILY: Partial<Record<DossierRelationship['family'], DossierList>> = {
  grants_payments: 'grants',
  sanctions_exclusions: 'sanctions',
  lobbying_fara: 'lobbying',
  boards_leadership: 'leadership',
  revolving_door_hearings: 'leadership',
};

/** Sorts the filed connections into the lists of the page. */
function listConnections(
  entity: FiledEntity | undefined,
  { includeAssumedOpen, includeHistorical }: Pick<LoadDossierOptions, 'includeAssumedOpen' | 'includeHistorical'>
): Connections {
  const isShown = (state: number): boolean =>
    (includeAssumedOpen || !(state & ASSUMED_OPEN)) && (includeHistorical || Boolean(state & CURRENT));
  const noneYet: Record<DossierList, number> = {
    parents: 0,
    subsidiaries: 0,
    grants: 0,
    leadership: 0,
    lobbying: 0,
    sanctions: 0,
    other: 0,
  };
  const totals: Connections['totals'] = { ...noneYet };
  const hidden: Connections['hidden'] = { ...noneYet };
  const owners: Record<'parents' | 'subsidiaries', DossierOwnershipEdge[]> = { parents: [], subsidiaries: [] };
  const others: Record<Exclude<DossierList, 'parents' | 'subsidiaries'>, DossierRelationship[]> = {
    grants: [],
    leadership: [],
    lobbying: [],
    sanctions: [],
    other: [],
  };
  const groups = (entity?.groups ?? []).map((group) => {
    const { type, direction } = group;
    const low = type.toLowerCase();
    const family = classifyRelationshipFamily(type);
    const isOwnership = OWNERSHIP_CHILD_TO_PARENT.has(low) || OWNERSHIP_PARENT_TO_CHILD.has(low);
    const isParent = direction === (OWNERSHIP_CHILD_TO_PARENT.has(low) ? 'outgoing' : 'incoming');
    const list: DossierList = isOwnership
      ? isParent
        ? 'parents'
        : 'subsidiaries'
      : GRANTS_AND_PAYMENTS_PREDICATES.has(low)
        ? 'grants'
        : LIST_OF_FAMILY[family] ?? 'other';
    return { ...group, family, list };
  });
  for (const { list, counts } of groups) {
    counts.forEach((count, state) => {
      (isShown(state) ? totals : hidden)[list] += count;
    });
  }
  for (const { type, direction, family, list, rows } of groups) {
    // Grants of past years and old subsidiaries are all that many names have. An empty list would hide them.
    const hasOnlyPast = totals[list] === 0;
    for (const { otherId, otherName, state, validFrom, validThrough, episodeCount, datePrecision, detail, assertedBy } of rows) {
      if (!hasOnlyPast && !isShown(state)) continue;
      const shared = {
        relationshipType: type,
        direction,
        validFrom,
        validThrough,
        isCurrent: Boolean(state & CURRENT),
        assumedOpen: Boolean(state & ASSUMED_OPEN),
        conflict: Boolean(state & CONFLICT),
        episodeCount,
        datePrecision,
        roleDetail: detail,
      };
      if (list === 'parents' || list === 'subsidiaries') {
        owners[list].push({ ...shared, entityId: otherId, canonicalName: otherName });
      } else {
        others[list].push({
          ...shared,
          family,
          counterpartyId: otherId,
          counterpartyName: otherName,
          counterpartyKind: entityKindFromId(otherId),
          assertedBy,
        });
      }
    }
  }
  return {
    ownershipTree: owners,
    grantsAndPayments: others.grants,
    leadershipAndRoles: others.leadership,
    lobbyingAndFara: others.lobbying,
    sanctionsAndExclusions: others.sanctions,
    otherRelationships: others.other,
    totals,
    hidden,
  };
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
  const readParts = async (id: string) => {
    const kind = entityKindFromId(id);
    let filed: Awaited<ReturnType<typeof loadFiledEntity>> | undefined;
    let live: LiveParquetConnectionsResult | undefined;
    try {
      filed = await loadFiledEntity(id, options.signal);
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
    const name =
      filed?.entity?.name ??
      live?.entityName ??
      (await orWarn('its name', readOfficialName(manifest, id, options), undefined));
    return { id, kind, filed, live, name };
  };

  let resolution = await followMerge(manifest, requestedId, options);
  let parts = await readParts(resolution.resolvedId);
  if (parts.name === undefined) {
    resolution = await lookUpMissingEntity(manifest, resolution, options);
    if (resolution.resolutionStatus === 'redirected') parts = await readParts(resolution.resolvedId);
  }
  const { id, kind, filed, live, name } = parts;
  const found = name !== undefined;
  const nameOf = async (relatedId: string): Promise<string | undefined> => {
    try {
      return await loadFiledName(relatedId, options.signal);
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
  const connections: Connections = live
    ? {
        ownershipTree: live.ownershipTree,
        grantsAndPayments: live.grantsAndPayments,
        leadershipAndRoles: live.leadershipAndRoles,
        lobbyingAndFara: live.lobbyingAndFara,
        sanctionsAndExclusions: live.sanctionsAndExclusions,
        otherRelationships: live.otherRelationships,
        totals: live.totals,
        hidden: live.hidden,
      }
    : listConnections(filed?.entity, options);

  return {
    found,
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
    ...connections,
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
