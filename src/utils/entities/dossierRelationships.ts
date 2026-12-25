/**
 * Live-Parquet connection & derived-controller loader used as a fallback when prebuilt
 * static `entity-connections/` files are unavailable. Supports bounded row-group Range
 * lookups on 20–64 MiB v2 shards with explicit warnings and fail-closed verification.
 */
import { connectionDetail } from './connectionDetail.ts';
import {
  GRANTS_AND_PAYMENTS_PREDICATES,
  OWNERSHIP_CHILD_TO_PARENT,
  OWNERSHIP_PARENT_TO_CHILD,
} from '../../data/spicyEntitiesMeta.ts';
import type {
  ClientRequestOptions,
  DerivedUltimateController,
  DossierList,
  DossierOwnershipEdge,
  DossierRelationship,
  EntityDossier,
  LoadDossierOptions,
  PublicationPartPin,
  PublicationV2Manifest,
  SpicyEntityKind,
} from '../../types/spicyEntities.ts';
import { appendPublishableRows, readPublishableTableRows } from './dossierHelpers.ts';
import { classifyRelationshipFamily } from './graphCore.ts';
import { parseDerivedUltimateControllerRow } from './manifest.ts';
import { readBoundedMatchingParquetRows } from './tableReads.ts';
import {
  entityKindFromId,
  isPosSafeInt,
  isRangeFallbackError,
  isValidEntityId,
  MAX_PARQUET_BYTES,
  MAX_TABLE_PARQUET_BYTES,
  readVerifiedParquet,
  SpicyEntitiesClientError,
} from './transport.ts';

type CoreEntityMap = Map<string, { name: string; kind: SpicyEntityKind }>;

export type LiveParquetConnectionsResult = Pick<
  EntityDossier,
  | 'ownershipTree'
  | 'grantsAndPayments'
  | 'leadershipAndRoles'
  | 'lobbyingAndFara'
  | 'sanctionsAndExclusions'
  | 'otherRelationships'
  | 'totals'
  | 'hidden'
  | 'derivedUltimateController'
> & {
  entityName?: string;
};

const LIST_OF_FAMILY: Partial<Record<DossierRelationship['family'], DossierList>> = {
  grants_payments: 'grants',
  sanctions_exclusions: 'sanctions',
  lobbying_fara: 'lobbying',
  boards_leadership: 'leadership',
  revolving_door_hearings: 'leadership',
};

const MAX_PER_LIST = 60;

async function hydrateMissingOrgNames(
  manifest: PublicationV2Manifest,
  missingIds: ReadonlySet<string>,
  entityNameMap: CoreEntityMap,
  options: ClientRequestOptions
): Promise<{ hadGap: boolean; hydrateWarnings: string[] }> {
  const hydrateWarnings: string[] = [];
  if (missingIds.size === 0 || !manifest.tables.organizations) {
    return { hadGap: false, hydrateWarnings };
  }
  const maxBytes = Math.min(options.maxParquetBytes ?? MAX_PARQUET_BYTES, MAX_PARQUET_BYTES);
  const rows = await readPublishableTableRows(manifest, 'organizations', {
    ...options,
    partFilter: (p) => p.bytes > maxBytes,
    keyLookup: { columns: ['org_id'], values: missingIds },
    maxMatchingRowGroups: 6,
    maxRangeBudgetBytes: 6 * 1024 * 1024,
    warnings: hydrateWarnings,
  });
  for (const r of rows) {
    const id = String(r.org_id ?? r.entity_id ?? '').trim();
    if (!isValidEntityId(id)) continue;
    entityNameMap.set(id, {
      name: String(r.canonical_name ?? '').trim() || id,
      kind: 'organization',
    });
  }
  return { hadGap: hydrateWarnings.length > 0, hydrateWarnings };
}

async function indexCoreEntities(
  manifest: PublicationV2Manifest,
  resolvedId: string,
  options: ClientRequestOptions
): Promise<{ entityNameMap: CoreEntityMap; hasOversizedOrgParts: boolean }> {
  const entityNameMap: CoreEntityMap = new Map();
  const maxBytes = Math.min(options.maxParquetBytes ?? MAX_PARQUET_BYTES, MAX_PARQUET_BYTES);
  const orgParts = manifest.tables.organizations?.parts ?? [];
  const hasOversizedOrgParts = orgParts.some((p) => p.bytes > maxBytes);

  const [orgRows, peopleRows, govRows] = await Promise.all([
    readPublishableTableRows(manifest, 'organizations', {
      ...options,
      columns: ['org_id', 'entity_id', 'canonical_name'],
      partFilter: (p) => p.bytes <= maxBytes,
    }),
    readPublishableTableRows(manifest, 'people', {
      ...options,
      columns: ['person_id', 'entity_id', 'canonical_name'],
      keyLookup:
        entityKindFromId(resolvedId) === 'person'
          ? { columns: ['person_id'], values: new Set([resolvedId]) }
          : undefined,
    }),
    readPublishableTableRows(manifest, 'government_units', {
      ...options,
      columns: ['gov_unit_id', 'entity_id', 'canonical_name'],
    }),
  ]);

  for (const r of orgRows) {
    const id = String(r.org_id ?? r.entity_id ?? '').trim();
    if (isValidEntityId(id)) {
      entityNameMap.set(id, { name: String(r.canonical_name ?? '').trim() || id, kind: 'organization' });
    }
  }
  for (const r of peopleRows) {
    const id = String(r.person_id ?? r.entity_id ?? '').trim();
    if (isValidEntityId(id)) {
      entityNameMap.set(id, { name: String(r.canonical_name ?? '').trim() || id, kind: 'person' });
    }
  }
  for (const r of govRows) {
    const id = String(r.gov_unit_id ?? r.entity_id ?? '').trim();
    if (isValidEntityId(id)) {
      entityNameMap.set(id, { name: String(r.canonical_name ?? '').trim() || id, kind: 'government_unit' });
    }
  }

  if (
    hasOversizedOrgParts &&
    !entityNameMap.has(resolvedId) &&
    entityKindFromId(resolvedId) === 'organization'
  ) {
    await hydrateMissingOrgNames(manifest, new Set([resolvedId]), entityNameMap, options);
  }
  return { entityNameMap, hasOversizedOrgParts };
}

async function tryRangeColumnLookup(
  part: PublicationPartPin,
  origin: string,
  column: string,
  values: ReadonlySet<string>,
  options: ClientRequestOptions,
  label: string
): Promise<{ ok: boolean; rows: Record<string, unknown>[] }> {
  try {
    const res = await readBoundedMatchingParquetRows(part, origin, {
      ...options,
      keyLookup: { columns: [column], values },
      label,
    });
    return res.status === 'ok' ? { ok: true, rows: res.rows } : { ok: false, rows: [] };
  } catch (err) {
    if (!isRangeFallbackError(err, options.signal)) throw err;
    // Expected: Range unavailable (200/416), budget cap reached, or transient Range fetch failure.
    return { ok: false, rows: [] };
  }
}

async function readOversizedProjectedPart(
  part: PublicationPartPin,
  origin: string,
  resolvedId: string,
  options: ClientRequestOptions,
  warnings: string[],
  out: Record<string, unknown>[]
): Promise<void> {
  if (part.bytes > MAX_TABLE_PARQUET_BYTES) {
    warnings.push(
      `Skipped projected_relationships/${part.partId} (${(part.bytes / (1024 * 1024)).toFixed(1)} MiB exceeds browser shard cap).`
    );
    return;
  }
  const target = new Set([resolvedId]);
  const outRes = await tryRangeColumnLookup(
    part,
    origin,
    'subject_entity_id',
    target,
    options,
    `projected_relationships/${part.partId}(out:range)`
  );
  const inRes = await tryRangeColumnLookup(
    part,
    origin,
    'object_entity_id',
    target,
    options,
    `projected_relationships/${part.partId}(in:range)`
  );

  const combined: Record<string, unknown>[] = [];
  const seen = new Set<string>();
  for (const row of [...outRes.rows, ...inRes.rows]) {
    const dedupe = `${String(row.relationship_key ?? '')}\0${String(row.subject_entity_id ?? '')}\0${String(row.object_entity_id ?? '')}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    combined.push(row);
  }
  appendPublishableRows(combined, true, out);

  if (outRes.ok && !inRes.ok) {
    warnings.push(
      `Oversized shard projected_relationships/${part.partId}: loaded outgoing connections only; incoming connections exceed the browser shard cap.`
    );
  } else if (!outRes.ok && inRes.ok) {
    warnings.push(
      `Oversized shard projected_relationships/${part.partId}: loaded incoming connections only; outgoing connections exceed the browser shard cap.`
    );
  } else if (!outRes.ok && !inRes.ok) {
    warnings.push(
      `Skipped projected_relationships/${part.partId} (${(part.bytes / (1024 * 1024)).toFixed(1)} MiB exceeds browser shard cap).`
    );
  }
}

function classifyList(type: string, direction: 'outgoing' | 'incoming'): DossierList {
  const low = type.toLowerCase();
  if (OWNERSHIP_CHILD_TO_PARENT.has(low) || OWNERSHIP_PARENT_TO_CHILD.has(low)) {
    const isParent = direction === (OWNERSHIP_CHILD_TO_PARENT.has(low) ? 'outgoing' : 'incoming');
    return isParent ? 'parents' : 'subsidiaries';
  }
  if (GRANTS_AND_PAYMENTS_PREDICATES.has(low)) return 'grants';
  return LIST_OF_FAMILY[classifyRelationshipFamily(type)] ?? 'other';
}

async function verifyDerivedEntities(
  manifest: PublicationV2Manifest,
  derivedCore: Omit<DerivedUltimateController, 'ultimateControllerName' | 'conduitNames'>,
  entityNameMap: CoreEntityMap,
  hasOversizedOrgParts: boolean,
  options: ClientRequestOptions,
  warnings: string[]
): Promise<boolean> {
  const missingOrgIds = new Set<string>();
  const ucId = derivedCore.ultimateControllerEntityId;
  if (ucId !== null && !entityNameMap.has(ucId) && entityKindFromId(ucId) === 'organization') {
    missingOrgIds.add(ucId);
  }
  for (const cid of derivedCore.conduitEntityIds) {
    if (!entityNameMap.has(cid) && entityKindFromId(cid) === 'organization') {
      missingOrgIds.add(cid);
    }
  }

  let hadHydrationGap = false;
  if (hasOversizedOrgParts && missingOrgIds.size > 0) {
    const res = await hydrateMissingOrgNames(manifest, missingOrgIds, entityNameMap, options);
    hadHydrationGap = res.hadGap;
  }

  if (ucId !== null && !entityNameMap.has(ucId)) {
    if (hadHydrationGap && entityKindFromId(ucId) === 'organization') {
      warnings.push(
        'Computed ultimate controller omitted: controller organization lives in an oversized shard that could not be verified in-browser.'
      );
      return false;
    }
    throw new SpicyEntitiesClientError(
      `Fail-closed privacy refusal: derived ultimate_controller_entity_id "${ucId}" is absent from publishable entities`,
      'security'
    );
  }
  for (const cid of derivedCore.conduitEntityIds) {
    if (!entityNameMap.has(cid)) {
      if (hadHydrationGap && entityKindFromId(cid) === 'organization') {
        warnings.push(
          'Computed ultimate controller omitted: an intermediate holding organization lives in an oversized shard that could not be verified in-browser.'
        );
        return false;
      }
      throw new SpicyEntitiesClientError(
        `Fail-closed privacy refusal: derived conduit_entity_id "${cid}" is absent from publishable entities`,
        'security'
      );
    }
  }
  return true;
}

const isOwnershipPart = (part: PublicationPartPin): boolean => {
  const rt = part.partitionValues.relationship_type;
  return !rt || OWNERSHIP_CHILD_TO_PARENT.has(rt) || OWNERSHIP_PARENT_TO_CHILD.has(rt);
};

async function verifyDerivedSupportingKeys(
  manifest: PublicationV2Manifest,
  resolvedId: string,
  derivedCore: Omit<DerivedUltimateController, 'ultimateControllerName' | 'conduitNames'>,
  publishableRelKeys: Set<string>,
  options: ClientRequestOptions,
  warnings: string[]
): Promise<boolean> {
  if (derivedCore.supportingRelationshipKeys.length === 0) return true;
  const relTable = manifest.tables.projected_relationships;
  if (!relTable) {
    throw new SpicyEntitiesClientError(
      'Fail-closed integrity refusal: derived_ultimate_controllers references supporting_relationship_keys without projected_relationships',
      'integrity'
    );
  }
  const missingKeys = derivedCore.supportingRelationshipKeys.filter((rk) => !publishableRelKeys.has(rk));
  if (missingKeys.length === 0) return true;

  const maxBytes = Math.min(options.maxParquetBytes ?? MAX_PARQUET_BYTES, MAX_PARQUET_BYTES);
  const oversizedOwnershipParts = relTable.parts.filter((p) => p.bytes > maxBytes && isOwnershipPart(p));
  let hadRelGap = false;

  if (oversizedOwnershipParts.length > 0) {
    const chainSubjects = new Set<string>([resolvedId, ...derivedCore.conduitEntityIds]);
    if (derivedCore.ultimateControllerEntityId) chainSubjects.add(derivedCore.ultimateControllerEntityId);
    const relWarnings: string[] = [];
    const extraRows = await readPublishableTableRows(manifest, 'projected_relationships', {
      ...options,
      partFilter: (p) => p.bytes > maxBytes && isOwnershipPart(p),
      keyLookup: { columns: ['subject_entity_id'], values: chainSubjects },
      maxMatchingRowGroups: 6,
      maxRangeBudgetBytes: 6 * 1024 * 1024,
      warnings: relWarnings,
    });
    hadRelGap = relWarnings.length > 0;
    for (const r of extraRows) {
      const rk = String(r.relationship_key ?? '').trim();
      if (rk) publishableRelKeys.add(rk);
    }
  }

  for (const rk of derivedCore.supportingRelationshipKeys) {
    if (!publishableRelKeys.has(rk)) {
      if (hadRelGap) {
        warnings.push(
          'Computed ultimate controller omitted: supporting multi-hop ownership filings live in an oversized shard that could not be verified in-browser.'
        );
        return false;
      }
      throw new SpicyEntitiesClientError(
        `Fail-closed integrity refusal: derived supporting_relationship_key "${rk}" is absent from publishable projected_relationships`,
        'integrity'
      );
    }
  }
  return true;
}

async function loadDerivedControllerLive(
  manifest: PublicationV2Manifest,
  resolvedId: string,
  entityNameMap: CoreEntityMap,
  publishableRelKeys: Set<string>,
  hasOversizedOrgParts: boolean,
  options: ClientRequestOptions,
  warnings: string[]
): Promise<DerivedUltimateController | null> {
  const ucPin = manifest.derivedTables?.ultimate_controllers;
  if (!ucPin) return null;

  const decodedUc = await readVerifiedParquet(ucPin, manifest.origin, {
    ...options,
    label: 'derivedTables.ultimate_controllers',
  });
  const matchRow = decodedUc.rows.find((r) => String(r.subject_entity_id ?? '').trim() === resolvedId);
  if (!matchRow) return null;

  const derivedCore = parseDerivedUltimateControllerRow(matchRow, resolvedId);
  const entitiesOk = await verifyDerivedEntities(
    manifest,
    derivedCore,
    entityNameMap,
    hasOversizedOrgParts,
    options,
    warnings
  );
  if (!entitiesOk) return null;

  const keysOk = await verifyDerivedSupportingKeys(
    manifest,
    resolvedId,
    derivedCore,
    publishableRelKeys,
    options,
    warnings
  );
  if (!keysOk) return null;

  const conduitNames: Record<string, string> = {};
  for (const cid of derivedCore.conduitEntityIds) {
    conduitNames[cid] = entityNameMap.get(cid)?.name ?? cid;
  }
  const ucId = derivedCore.ultimateControllerEntityId;
  return {
    ...derivedCore,
    ultimateControllerName: ucId ? (entityNameMap.get(ucId)?.name ?? ucId) : null,
    conduitNames,
  };
}

export function partitionMissingOrgIds(
  missingIds: Iterable<string>,
  maxHydrate = 80
): { toHydrate: Set<string>; capped: Set<string> } {
  const toHydrate = new Set<string>();
  const capped = new Set<string>();
  for (const id of missingIds) {
    if (toHydrate.has(id)) continue;
    if (toHydrate.size < maxHydrate) toHydrate.add(id);
    else capped.add(id);
  }
  return { toHydrate, capped };
}

/**
 * Fallback loader that reads connections and derived controllers directly from pinned v2
 * Parquet shards when prebuilt `entity-connections/` files are unavailable.
 */
export async function loadLiveParquetConnections(
  manifest: PublicationV2Manifest,
  resolvedId: string,
  options: LoadDossierOptions,
  warnings: string[]
): Promise<LiveParquetConnectionsResult> {
  const includeAssumedOpen = Boolean(options.includeAssumedOpen);
  const includeHistorical = Boolean(options.includeHistorical);
  const noneYet: Record<DossierList, number> = {
    parents: 0,
    subsidiaries: 0,
    grants: 0,
    leadership: 0,
    lobbying: 0,
    sanctions: 0,
    other: 0,
  };
  const totals = { ...noneYet };
  const hidden = { ...noneYet };
  const owners: Record<'parents' | 'subsidiaries', DossierOwnershipEdge[]> = { parents: [], subsidiaries: [] };
  const others: Record<Exclude<DossierList, 'parents' | 'subsidiaries'>, DossierRelationship[]> = {
    grants: [],
    leadership: [],
    lobbying: [],
    sanctions: [],
    other: [],
  };

  const { entityNameMap, hasOversizedOrgParts } = await indexCoreEntities(manifest, resolvedId, options);
  const relTable = manifest.tables.projected_relationships;
  const maxBytes = Math.min(options.maxParquetBytes ?? MAX_PARQUET_BYTES, MAX_PARQUET_BYTES);
  const relRows = await readPublishableTableRows(manifest, 'projected_relationships', {
    ...options,
    partFilter: (p) => p.bytes <= maxBytes,
    warnings,
  });
  for (const part of relTable?.parts ?? []) {
    if (part.bytes > maxBytes) {
      await readOversizedProjectedPart(part, manifest.origin, resolvedId, options, warnings, relRows);
    }
  }

  const publishableRelKeys = new Set<string>();
  const candidateRows: Array<{
    r: Record<string, unknown>;
    direction: 'outgoing' | 'incoming';
    counterpartyId: string;
    rtype: string;
    shown: boolean;
  }> = [];
  const missingOrgList: string[] = [];

  for (const r of relRows) {
    const rkey = String(r.relationship_key ?? '').trim();
    if (rkey) publishableRelKeys.add(rkey);

    const subjId = String(r.subject_entity_id ?? '').trim();
    const objId = String(r.object_entity_id ?? '').trim();
    if (subjId !== resolvedId && objId !== resolvedId) continue;
    const rtype = String(r.relationship_type ?? '').trim();
    if (!rtype) continue;

    const direction: 'outgoing' | 'incoming' = subjId === resolvedId ? 'outgoing' : 'incoming';
    const counterpartyId = direction === 'outgoing' ? objId : subjId;
    if (!isValidEntityId(counterpartyId)) continue;
    const shown = (includeAssumedOpen || !Boolean(r.assumed_open)) && (includeHistorical || Boolean(r.is_current));

    if (
      shown &&
      hasOversizedOrgParts &&
      !entityNameMap.has(counterpartyId) &&
      entityKindFromId(counterpartyId) === 'organization'
    ) {
      missingOrgList.push(counterpartyId);
    }
    candidateRows.push({ r, direction, counterpartyId, rtype, shown });
  }

  const { toHydrate: missingOrgIds, capped: cappedMissingOrgIds } = partitionMissingOrgIds(missingOrgList);
  if (missingOrgIds.size > 0) {
    const { hadGap } = await hydrateMissingOrgNames(manifest, missingOrgIds, entityNameMap, options);
    const unresolvedCount =
      Array.from(missingOrgIds).filter((id) => !entityNameMap.has(id)).length + cappedMissingOrgIds.size;
    if ((hadGap || cappedMissingOrgIds.size > 0) && unresolvedCount > 0) {
      warnings.push(
        `Omitted ${unresolvedCount} related organization${unresolvedCount === 1 ? '' : 's'} whose oversized organization shard could not be verified in-browser.`
      );
    }
  }

  for (const { r, direction, counterpartyId, rtype, shown } of candidateRows) {
    const cpMeta = entityNameMap.get(counterpartyId);
    if (entityNameMap.size > 0 && !cpMeta) continue;
    const list = classifyList(rtype, direction);
    if (!shown) {
      hidden[list] += 1;
      continue;
    }
    totals[list] += 1;
    const epCntRaw = typeof r.episode_count === 'bigint' ? Number(r.episode_count) : r.episode_count;
    const shared = {
      relationshipType: rtype,
      direction,
      validFrom: r.valid_from == null ? null : String(r.valid_from),
      validThrough: r.valid_through == null ? null : String(r.valid_through),
      isCurrent: Boolean(r.is_current),
      assumedOpen: Boolean(r.assumed_open),
      conflict: Boolean(r.conflict),
      episodeCount: isPosSafeInt(epCntRaw) ? epCntRaw : null,
      datePrecision:
        r.date_precision == null || !String(r.date_precision).trim() ? null : String(r.date_precision).trim(),
      roleDetail: connectionDetail(r.role_detail),
    };
    if (list === 'parents' || list === 'subsidiaries') {
      if (owners[list].length < MAX_PER_LIST) {
        owners[list].push({ ...shared, entityId: counterpartyId, canonicalName: cpMeta?.name ?? counterpartyId });
      }
    } else if (others[list].length < MAX_PER_LIST) {
      others[list].push({
        ...shared,
        family: classifyRelationshipFamily(rtype),
        counterpartyId,
        counterpartyName: cpMeta?.name ?? counterpartyId,
        counterpartyKind: cpMeta?.kind ?? entityKindFromId(counterpartyId),
        assertedBy: r.asserted_by == null ? null : String(r.asserted_by),
      });
    }
  }

  const derivedUltimateController = await loadDerivedControllerLive(
    manifest,
    resolvedId,
    entityNameMap,
    publishableRelKeys,
    hasOversizedOrgParts,
    options,
    warnings
  );

  return {
    entityName: entityNameMap.get(resolvedId)?.name,
    ownershipTree: owners,
    grantsAndPayments: others.grants,
    leadershipAndRoles: others.leadership,
    lobbyingAndFara: others.lobbying,
    sanctionsAndExclusions: others.sanctions,
    otherRelationships: others.other,
    totals,
    hidden,
    derivedUltimateController,
  };
}
