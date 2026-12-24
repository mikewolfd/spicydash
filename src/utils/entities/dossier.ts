/** One name's page, put together from the build's file of connections and a few rows of the entities tables. */
import { OWNERSHIP_CHILD_TO_PARENT, OWNERSHIP_PARENT_TO_CHILD } from '../../data/spicyEntitiesMeta.ts';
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
import { classifyRelationshipFamily } from './graphCore.ts';
import { openPart, readRowsOfEntity, type TableRow } from './tableReads.ts';
import {
  entityKindFromId,
  isPosSafeInt,
  isTier2ReferenceId,
  isValidEntityId,
  parseEvidenceLocator,
  SpicyEntitiesClientError,
} from './transport.ts';

type Connections = Pick<
  EntityDossier,
  'ownershipTree' | 'leadershipAndRoles' | 'lobbyingAndFara' | 'sanctionsAndExclusions' | 'otherRelationships' | 'totals' | 'hidden'
>;

const LIST_OF_FAMILY: Partial<Record<DossierRelationship['family'], DossierList>> = {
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
  const noneYet = { parents: 0, subsidiaries: 0, leadership: 0, lobbying: 0, sanctions: 0, other: 0 };
  const totals: Connections['totals'] = { ...noneYet };
  const hidden: Connections['hidden'] = { ...noneYet };
  const owners: Record<'parents' | 'subsidiaries', DossierOwnershipEdge[]> = { parents: [], subsidiaries: [] };
  const others: Record<Exclude<DossierList, 'parents' | 'subsidiaries'>, DossierRelationship[]> = {
    leadership: [],
    lobbying: [],
    sanctions: [],
    other: [],
  };
  for (const { type, direction, counts, rows } of entity?.groups ?? []) {
    const family = classifyRelationshipFamily(type);
    const isOwnership = OWNERSHIP_CHILD_TO_PARENT.has(type) || OWNERSHIP_PARENT_TO_CHILD.has(type);
    const isParent = direction === (OWNERSHIP_CHILD_TO_PARENT.has(type) ? 'outgoing' : 'incoming');
    const list: DossierList = isOwnership ? (isParent ? 'parents' : 'subsidiaries') : LIST_OF_FAMILY[family] ?? 'other';
    counts.forEach((count, state) => {
      (isShown(state) ? totals : hidden)[list] += count;
    });
    for (const [id, name, state, validFrom, validThrough, episodeCount, datePrecision, roleDetail, assertedBy] of rows) {
      if (!isShown(state)) continue;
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
      };
      if (list === 'parents' || list === 'subsidiaries') {
        owners[list].push({ ...shared, entityId: id, canonicalName: name ?? id });
      } else {
        others[list].push({
          ...shared,
          family,
          counterpartyId: id,
          counterpartyName: name ?? id,
          counterpartyKind: entityKindFromId(id),
          roleDetail,
          assertedBy,
        });
      }
    }
  }
  return {
    ownershipTree: owners,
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
  /** A part of the page that did not load is named on it, and the rest still shows. */
  const orWarn = async <T,>(what: string, read: Promise<T>, otherwise: T): Promise<T> => {
    try {
      return await read;
    } catch {
      // Expected: a source can be out of reach for a moment.
      options.signal?.throwIfAborted();
      if (!warnings.includes(what)) warnings.push(what);
      return otherwise;
    }
  };
  const readParts = async (id: string) => {
    const kind = entityKindFromId(id);
    const filed = await orWarn('connections', loadFiledEntity(id, options.signal), undefined);
    const name = filed?.entity?.name ?? (await orWarn('its name', readOfficialName(manifest, id, options), undefined));
    return { id, kind, filed, name };
  };

  let resolution = await followMerge(manifest, requestedId, options);
  let parts = await readParts(resolution.resolvedId);
  if (parts.name === undefined) {
    resolution = await lookUpMissingEntity(manifest, resolution, options);
    if (resolution.resolutionStatus === 'redirected') parts = await readParts(resolution.resolvedId);
  }
  const { id, kind, filed, name } = parts;
  const found = name !== undefined;
  const nameOf = (relatedId: string) => loadFiledName(relatedId, options.signal);
  const [crosswalk, lifecycleEvents] = found
    ? await Promise.all([
        orWarn('ID numbers', readCrosswalk(manifest, id, kind, options), []),
        orWarn('its history', readLifecycleEvents(manifest, id, kind, nameOf, options), []),
      ])
    : [[], []];
  const controller = filed?.entity?.controller;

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
    derivedUltimateController: controller ? { subjectEntityId: id, ...controller } : null,
    ...listConnections(filed?.entity, options),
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
    parts.map(async (part) => (await openPart(manifest, 'relationship_episodes', part, options)).find('relationship_key', keys))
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
