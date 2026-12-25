import {
  GRANTS_AND_PAYMENTS_PREDICATES,
  OWNERSHIP_CHILD_TO_PARENT,
  OWNERSHIP_PARENT_TO_CHILD,
} from '../../data/spicyEntitiesMeta.ts';
import type {
  ClientRequestOptions,
  DerivedUltimateController,
  DossierOwnershipEdge,
  DossierRelationship,
  EvidenceReceipt,
  PublicationPartPin,
  PublicationV2Manifest,
} from '../../types/spicyEntities.ts';
import {
  appendPublishableRows,
  readPublishableTableRows,
  type CoreEntityMap,
  type EpisodeSummary,
} from './dossierHelpers.ts';
import { classifyRelationshipFamily } from './graphCore.ts';
import { parseDerivedUltimateControllerRow } from './manifest.ts';
import {
  entityKindFromId,
  isPosSafeInt,
  isRangeFallbackError,
  isValidEntityId,
  MAX_PARQUET_BYTES,
  MAX_TABLE_PARQUET_BYTES,
  parseEvidenceLocator,
  readBoundedMatchingParquetRows,
  readVerifiedParquet,
  SpicyEntitiesClientError,
} from './transport.ts';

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
      `Oversized shard projected_relationships/${part.partId}: loaded outgoing relationships only; incoming relationships exceed the browser shard cap.`
    );
  } else if (!outRes.ok && inRes.ok) {
    warnings.push(
      `Oversized shard projected_relationships/${part.partId}: loaded incoming relationships only; outgoing relationships exceed the browser shard cap.`
    );
  } else if (!outRes.ok && !inRes.ok) {
    warnings.push(
      `Skipped projected_relationships/${part.partId} (${(part.bytes / (1024 * 1024)).toFixed(1)} MiB exceeds browser shard cap).`
    );
  }
}

export async function collectEntityRelationships(
  manifest: PublicationV2Manifest,
  resolvedId: string,
  entityNameMap: CoreEntityMap,
  includeAssumedOpen: boolean,
  includeHistorical: boolean,
  options: ClientRequestOptions,
  warnings: string[],
  hasOversizedOrgParts = false
): Promise<{
  parentsRaw: Omit<DossierOwnershipEdge, 'receipts'>[];
  subsidiariesRaw: Omit<DossierOwnershipEdge, 'receipts'>[];
  otherRelRaw: Omit<DossierRelationship, 'receipts'>[];
  touchedRelationshipKeys: Set<string>;
  touchedRelationshipTypes: Set<string>;
  touchedKeysByType: Map<string, Set<string>>;
  publishableRelKeys: Set<string>;
  publishableRelTypeByKey: Map<string, string>;
}> {
  const parentsRaw: Omit<DossierOwnershipEdge, 'receipts'>[] = [];
  const subsidiariesRaw: Omit<DossierOwnershipEdge, 'receipts'>[] = [];
  const otherRelRaw: Omit<DossierRelationship, 'receipts'>[] = [];
  const touchedRelationshipKeys = new Set<string>();
  const touchedRelationshipTypes = new Set<string>();
  const touchedKeysByType = new Map<string, Set<string>>();
  const publishableRelKeys = new Set<string>();
  const publishableRelTypeByKey = new Map<string, string>();

  const relTable = manifest.tables.projected_relationships;
  if (!relTable) {
    return {
      parentsRaw,
      subsidiariesRaw,
      otherRelRaw,
      touchedRelationshipKeys,
      touchedRelationshipTypes,
      touchedKeysByType,
      publishableRelKeys,
      publishableRelTypeByKey,
    };
  }

  const maxBytes = Math.min(options.maxParquetBytes ?? MAX_PARQUET_BYTES, MAX_PARQUET_BYTES);
  const relRows = await readPublishableTableRows(manifest, 'projected_relationships', {
    ...options,
    partFilter: (p) => p.bytes <= maxBytes,
    warnings,
  });
  for (const part of relTable.parts) {
    if (part.bytes > maxBytes) {
      await readOversizedProjectedPart(part, manifest.origin, resolvedId, options, warnings, relRows);
    }
  }

  const matchedRows: Array<{
    r: Record<string, unknown>;
    direction: 'outgoing' | 'incoming';
    counterpartyId: string;
    rkey: string;
    rtype: string;
  }> = [];
  const missingOrgIds = new Set<string>();
  let cappedMissingOrgIds = 0;

  for (const r of relRows) {
    const allRowKey = String(r.relationship_key ?? '').trim();
    const rtype = String(r.relationship_type ?? '').trim();
    if (allRowKey) {
      publishableRelKeys.add(allRowKey);
      if (rtype) publishableRelTypeByKey.set(allRowKey, rtype);
    }

    const subjId = String(r.subject_entity_id ?? '').trim();
    const objId = String(r.object_entity_id ?? '').trim();
    if (subjId !== resolvedId && objId !== resolvedId) continue;
    if (!includeAssumedOpen && Boolean(r.assumed_open)) continue;
    if (!includeHistorical && !Boolean(r.is_current)) continue;

    const direction: 'outgoing' | 'incoming' = subjId === resolvedId ? 'outgoing' : 'incoming';
    const counterpartyId = direction === 'outgoing' ? objId : subjId;
    if (!isValidEntityId(counterpartyId)) continue;
    if (
      hasOversizedOrgParts &&
      !entityNameMap.has(counterpartyId) &&
      entityKindFromId(counterpartyId) === 'organization'
    ) {
      if (missingOrgIds.size < 80) missingOrgIds.add(counterpartyId);
      else if (!missingOrgIds.has(counterpartyId)) cappedMissingOrgIds++;
    }
    matchedRows.push({ r, direction, counterpartyId, rkey: allRowKey, rtype });
  }

  if (missingOrgIds.size > 0) {
    const { hadGap } = await hydrateMissingOrgNames(manifest, missingOrgIds, entityNameMap, options);
    const unresolvedCount =
      Array.from(missingOrgIds).filter((id) => !entityNameMap.has(id)).length + cappedMissingOrgIds;
    if ((hadGap || cappedMissingOrgIds > 0) && unresolvedCount > 0) {
      warnings.push(
        `Omitted ${unresolvedCount} related organization${unresolvedCount === 1 ? '' : 's'} whose oversized organization shard could not be verified in-browser.`
      );
    }
  }

  for (const { r, direction, counterpartyId, rkey, rtype } of matchedRows) {
    const cpMeta = entityNameMap.get(counterpartyId);
    if (entityNameMap.size > 0 && !cpMeta) continue;

    const epCntRaw = typeof r.episode_count === 'bigint' ? Number(r.episode_count) : r.episode_count;
    const episodeCount = isPosSafeInt(epCntRaw) ? epCntRaw : null;
    const datePrecision =
      r.date_precision == null || !String(r.date_precision).trim() ? null : String(r.date_precision).trim();
    const validFrom = r.valid_from == null ? null : String(r.valid_from);
    const validThrough = r.valid_through == null ? null : String(r.valid_through);
    const isCurrent = Boolean(r.is_current);
    const assumedOpen = Boolean(r.assumed_open);
    const conflict = Boolean(r.conflict);

    if (rkey) {
      touchedRelationshipKeys.add(rkey);
      if (rtype) {
        let bucket = touchedKeysByType.get(rtype);
        if (!bucket) {
          bucket = new Set();
          touchedKeysByType.set(rtype, bucket);
        }
        bucket.add(rkey);
      }
    }
    if (rtype) touchedRelationshipTypes.add(rtype);

    if (OWNERSHIP_CHILD_TO_PARENT.has(rtype) || OWNERSHIP_PARENT_TO_CHILD.has(rtype)) {
      const edge: Omit<DossierOwnershipEdge, 'receipts'> = {
        entityId: counterpartyId,
        canonicalName: cpMeta?.name ?? counterpartyId,
        relationshipKey: rkey,
        relationshipType: rtype,
        validFrom,
        validThrough,
        isCurrent,
        assumedOpen,
        conflict,
        episodeCount,
        datePrecision,
        dateBasis: null,
        endKind: null,
        observedAt: null,
      };
      const isParent =
        (OWNERSHIP_CHILD_TO_PARENT.has(rtype) && direction === 'outgoing') ||
        (OWNERSHIP_PARENT_TO_CHILD.has(rtype) && direction === 'incoming');
      if (isParent) parentsRaw.push(edge);
      else subsidiariesRaw.push(edge);
      continue;
    }

    otherRelRaw.push({
      direction,
      relationshipKey: rkey,
      relationshipType: rtype,
      family: classifyRelationshipFamily(rtype),
      counterpartyId,
      counterpartyName: cpMeta?.name ?? counterpartyId,
      counterpartyKind: cpMeta?.kind ?? entityKindFromId(counterpartyId),
      roleDetail: r.role_detail == null ? null : String(r.role_detail),
      validFrom,
      validThrough,
      isCurrent,
      assumedOpen,
      conflict,
      assertedBy: r.asserted_by == null ? null : String(r.asserted_by),
      episodeCount,
      datePrecision,
      dateBasis: null,
      endKind: null,
      observedAt: null,
    });
  }

  return {
    parentsRaw,
    subsidiariesRaw,
    otherRelRaw,
    touchedRelationshipKeys,
    touchedRelationshipTypes,
    touchedKeysByType,
    publishableRelKeys,
    publishableRelTypeByKey,
  };
}

async function verifyDerivedEntities(
  manifest: PublicationV2Manifest,
  derivedCore: Omit<DerivedUltimateController, 'ultimateControllerName' | 'conduitNames' | 'supportingReceipts'>,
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
        'Computed ultimate controller omitted: controller entity lives in an oversized organization shard that could not be verified in-browser.'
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
          'Computed ultimate controller omitted: an intermediate holding entity lives in an oversized organization shard that could not be verified in-browser.'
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

async function verifyDerivedSupportingKeys(
  manifest: PublicationV2Manifest,
  resolvedId: string,
  derivedCore: Omit<DerivedUltimateController, 'ultimateControllerName' | 'conduitNames' | 'supportingReceipts'>,
  publishableRelKeys: Set<string>,
  publishableRelTypeByKey: Map<string, string>,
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
  const oversizedParts = relTable.parts.filter((p) => p.bytes > maxBytes);
  let hadRelGap = false;

  if (oversizedParts.length > 0) {
    const chainSubjects = new Set<string>([resolvedId, ...derivedCore.conduitEntityIds]);
    if (derivedCore.ultimateControllerEntityId) chainSubjects.add(derivedCore.ultimateControllerEntityId);
    const relWarnings: string[] = [];
    const extraRows = await readPublishableTableRows(manifest, 'projected_relationships', {
      ...options,
      partFilter: (p) => p.bytes > maxBytes,
      keyLookup: { columns: ['subject_entity_id'], values: chainSubjects },
      maxMatchingRowGroups: 6,
      maxRangeBudgetBytes: 6 * 1024 * 1024,
      warnings: relWarnings,
    });
    hadRelGap = relWarnings.length > 0;
    for (const r of extraRows) {
      const rk = String(r.relationship_key ?? '').trim();
      const rt = String(r.relationship_type ?? '').trim();
      if (rk) {
        publishableRelKeys.add(rk);
        if (rt) publishableRelTypeByKey.set(rk, rt);
      }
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

export async function loadDerivedUltimateControllerCore(
  manifest: PublicationV2Manifest,
  resolvedId: string,
  entityNameMap: CoreEntityMap,
  publishableRelKeys: Set<string>,
  publishableRelTypeByKey: Map<string, string>,
  touchedRelationshipKeys: Set<string>,
  options: ClientRequestOptions,
  hasOversizedOrgParts = false,
  warnings: string[] = []
): Promise<Omit<DerivedUltimateController, 'ultimateControllerName' | 'conduitNames' | 'supportingReceipts'> | null> {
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
    publishableRelTypeByKey,
    options,
    warnings
  );
  if (!keysOk) return null;

  for (const rk of derivedCore.supportingRelationshipKeys) {
    touchedRelationshipKeys.add(rk);
  }
  return derivedCore;
}

export async function loadEpisodeReceiptsByKey(
  manifest: PublicationV2Manifest,
  touchedRelationshipKeys: Set<string>,
  options: ClientRequestOptions,
  warnings: string[],
  touchedRelationshipTypes?: ReadonlySet<string>,
  touchedKeysByType?: ReadonlyMap<string, ReadonlySet<string>>
): Promise<{
  receiptsByRkey: Map<string, EvidenceReceipt[]>;
  episodeSummaryByRkey: Map<string, EpisodeSummary>;
  allReceipts: EvidenceReceipt[];
}> {
  const receiptsByRkey = new Map<string, EvidenceReceipt[]>();
  const episodeSummaryByRkey = new Map<string, EpisodeSummary>();
  const allReceiptMap = new Map<string, EvidenceReceipt>();

  const epTable = manifest.tables.relationship_episodes;
  if (touchedRelationshipKeys.size === 0 || !epTable) {
    return { receiptsByRkey, episodeSummaryByRkey, allReceipts: [] };
  }

  const epRows: Record<string, unknown>[] = [];
  const partsByType = new Map<string, PublicationPartPin[]>();
  for (const part of epTable.parts) {
    const rt = part.partitionValues.relationship_type ?? '';
    if (rt && touchedRelationshipTypes && touchedRelationshipTypes.size > 0 && !touchedRelationshipTypes.has(rt)) {
      continue;
    }
    let list = partsByType.get(rt);
    if (!list) {
      list = [];
      partsByType.set(rt, list);
    }
    list.push(part);
  }

  for (const [rt, parts] of partsByType.entries()) {
    const partSet = new Set(parts);
    const scopedKeys = rt && touchedKeysByType?.get(rt) ? touchedKeysByType.get(rt)! : touchedRelationshipKeys;
    if (scopedKeys.size === 0) continue;
    const batch = await readPublishableTableRows(manifest, 'relationship_episodes', {
      ...options,
      partFilter: (part) => partSet.has(part),
      keyLookup: { columns: ['relationship_key'], values: scopedKeys },
      maxRangeBudgetBytes: 8 * 1024 * 1024,
      maxMatchingRowGroups: 6,
      warnings,
    });
    for (const row of batch) epRows.push(row);
  }

  for (const r of epRows) {
    const rk = String(r.relationship_key ?? '').trim();
    if (!touchedRelationshipKeys.has(rk)) continue;
    const assertedBy = r.asserted_by == null || !String(r.asserted_by).trim() ? null : String(r.asserted_by).trim();
    const ordRaw = typeof r.episode_ordinal === 'bigint' ? Number(r.episode_ordinal) : r.episode_ordinal;
    const episodeOrdinal = isPosSafeInt(ordRaw) ? ordRaw : null;
    const validFrom = r.valid_from == null || !String(r.valid_from).trim() ? null : String(r.valid_from).trim();
    const validThrough =
      r.valid_through == null || !String(r.valid_through).trim() ? null : String(r.valid_through).trim();
    const endKind = r.end_kind == null || !String(r.end_kind).trim() ? null : String(r.end_kind).trim();
    const datePrecision =
      r.date_precision == null || !String(r.date_precision).trim() ? null : String(r.date_precision).trim();
    const dateBasis = r.date_basis == null || !String(r.date_basis).trim() ? null : String(r.date_basis).trim();
    const observedAt = r.observed_at == null || !String(r.observed_at).trim() ? null : String(r.observed_at).trim();

    let summary = episodeSummaryByRkey.get(rk);
    if (!summary) {
      summary = { count: 0, datePrecision, dateBasis, endKind, observedAt };
      episodeSummaryByRkey.set(rk, summary);
    }
    summary.count += 1;
    if (!summary.datePrecision && datePrecision) summary.datePrecision = datePrecision;
    if (!summary.dateBasis && dateBasis) summary.dateBasis = dateBasis;
    if (!summary.endKind && endKind) summary.endKind = endKind;
    if (observedAt && (!summary.observedAt || observedAt > summary.observedAt)) summary.observedAt = observedAt;

    const loc = String(r.evidence_locator ?? '').trim();
    if (!loc) continue;
    const receipt: EvidenceReceipt = {
      ...parseEvidenceLocator(loc),
      assertedBy,
      episodeOrdinal,
      validFrom,
      validThrough,
      endKind,
      datePrecision,
      dateBasis,
      observedAt,
    };
    let list = receiptsByRkey.get(rk);
    if (!list) {
      list = [];
      receiptsByRkey.set(rk, list);
    }
    if (!list.some((x) => x.rawLocator === receipt.rawLocator)) list.push(receipt);
    if (!allReceiptMap.has(receipt.rawLocator)) allReceiptMap.set(receipt.rawLocator, receipt);
  }

  const allReceipts = Array.from(allReceiptMap.values()).sort((a, b) =>
    a.rawLocator.localeCompare(b.rawLocator)
  );
  return { receiptsByRkey, episodeSummaryByRkey, allReceipts };
}

export function mergeEpisodeMeta<
  T extends {
    relationshipKey: string;
    episodeCount: number | null;
    datePrecision: string | null;
    dateBasis: string | null;
    endKind: string | null;
    observedAt: string | null;
  },
>(
  item: T,
  episodeSummaryByRkey: Map<string, EpisodeSummary>,
  receiptsByRkey: Map<string, EvidenceReceipt[]>
) {
  const ep = episodeSummaryByRkey.get(item.relationshipKey);
  return {
    ...item,
    episodeCount: item.episodeCount ?? ep?.count ?? null,
    datePrecision: item.datePrecision ?? ep?.datePrecision ?? null,
    dateBasis: item.dateBasis ?? ep?.dateBasis ?? null,
    endKind: item.endKind ?? ep?.endKind ?? null,
    observedAt: item.observedAt ?? ep?.observedAt ?? null,
    receipts: receiptsByRkey.get(item.relationshipKey) ?? [],
  };
}

export function bucketDossierRelationships(
  otherRelRaw: readonly Omit<DossierRelationship, 'receipts'>[],
  episodeSummaryByRkey: Map<string, EpisodeSummary>,
  receiptsByRkey: Map<string, EvidenceReceipt[]>,
  maxPerBucket: number
): {
  grantsAndPayments: DossierRelationship[];
  leadershipAndRoles: DossierRelationship[];
  lobbyingAndFara: DossierRelationship[];
  sanctionsAndExclusions: DossierRelationship[];
  otherRelationships: DossierRelationship[];
} {
  const grantsAndPayments: DossierRelationship[] = [];
  const leadershipAndRoles: DossierRelationship[] = [];
  const lobbyingAndFara: DossierRelationship[] = [];
  const sanctionsAndExclusions: DossierRelationship[] = [];
  const otherRelationships: DossierRelationship[] = [];

  for (const rel of otherRelRaw) {
    const hydrated: DossierRelationship = mergeEpisodeMeta(rel, episodeSummaryByRkey, receiptsByRkey);
    if (GRANTS_AND_PAYMENTS_PREDICATES.has(rel.relationshipType.toLowerCase())) {
      if (grantsAndPayments.length < maxPerBucket) grantsAndPayments.push(hydrated);
    } else if (rel.family === 'sanctions_exclusions') {
      if (sanctionsAndExclusions.length < maxPerBucket) sanctionsAndExclusions.push(hydrated);
    } else if (rel.family === 'lobbying_fara') {
      if (lobbyingAndFara.length < maxPerBucket) lobbyingAndFara.push(hydrated);
    } else if (rel.family === 'boards_leadership' || rel.family === 'revolving_door_hearings') {
      if (leadershipAndRoles.length < maxPerBucket) leadershipAndRoles.push(hydrated);
    } else if (otherRelationships.length < maxPerBucket) {
      otherRelationships.push(hydrated);
    }
  }
  return {
    grantsAndPayments,
    leadershipAndRoles,
    lobbyingAndFara,
    sanctionsAndExclusions,
    otherRelationships,
  };
}
