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
  readPublishableTableRows,
  type CoreEntityMap,
  type EpisodeSummary,
} from './dossierHelpers.ts';
import { classifyRelationshipFamily } from './graphCore.ts';
import { parseDerivedUltimateControllerRow } from './manifest.ts';
import {
  entityKindFromId,
  isPosSafeInt,
  isValidEntityId,
  MAX_PARQUET_BYTES,
  parseEvidenceLocator,
  readVerifiedParquet,
  SpicyEntitiesClientError,
} from './transport.ts';

async function hydrateMissingOrgNames(
  manifest: PublicationV2Manifest,
  missingIds: ReadonlySet<string>,
  entityNameMap: CoreEntityMap,
  options: ClientRequestOptions
): Promise<void> {
  if (missingIds.size === 0 || !manifest.tables.organizations) return;
  const maxBytes = Math.min(options.maxParquetBytes ?? MAX_PARQUET_BYTES, MAX_PARQUET_BYTES);
  const rows = await readPublishableTableRows(manifest, 'organizations', {
    ...options,
    partFilter: (p) => p.bytes > maxBytes,
    keyLookup: { columns: ['org_id'], values: missingIds },
    maxMatchingRowGroups: 6,
    maxRangeBudgetBytes: 6 * 1024 * 1024,
  });
  for (const r of rows) {
    const id = String(r.org_id ?? r.entity_id ?? '').trim();
    if (!isValidEntityId(id)) continue;
    entityNameMap.set(id, {
      name: String(r.canonical_name ?? '').trim() || id,
      kind: 'organization',
    });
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
  publishableRelKeys: Set<string>;
  publishableRelTypeByKey: Map<string, string>;
}> {
  const parentsRaw: Omit<DossierOwnershipEdge, 'receipts'>[] = [];
  const subsidiariesRaw: Omit<DossierOwnershipEdge, 'receipts'>[] = [];
  const otherRelRaw: Omit<DossierRelationship, 'receipts'>[] = [];
  const touchedRelationshipKeys = new Set<string>();
  const touchedRelationshipTypes = new Set<string>();
  const publishableRelKeys = new Set<string>();
  const publishableRelTypeByKey = new Map<string, string>();

  if (!manifest.tables.projected_relationships) {
    return {
      parentsRaw,
      subsidiariesRaw,
      otherRelRaw,
      touchedRelationshipKeys,
      touchedRelationshipTypes,
      publishableRelKeys,
      publishableRelTypeByKey,
    };
  }

  const relRows = await readPublishableTableRows(manifest, 'projected_relationships', {
    ...options,
    keyLookup: { columns: ['subject_entity_id'], values: new Set([resolvedId]) },
    warnings,
  });

  const matchedRows: Array<{
    r: Record<string, unknown>;
    direction: 'outgoing' | 'incoming';
    counterpartyId: string;
    rkey: string;
    rtype: string;
  }> = [];
  const missingOrgIds = new Set<string>();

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
      entityKindFromId(counterpartyId) === 'organization' &&
      missingOrgIds.size < 80
    ) {
      missingOrgIds.add(counterpartyId);
    }
    matchedRows.push({ r, direction, counterpartyId, rkey: allRowKey, rtype });
  }

  if (missingOrgIds.size > 0) {
    await hydrateMissingOrgNames(manifest, missingOrgIds, entityNameMap, options);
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

    if (rkey) touchedRelationshipKeys.add(rkey);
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
    publishableRelKeys,
    publishableRelTypeByKey,
  };
}

export async function loadDerivedUltimateControllerCore(
  manifest: PublicationV2Manifest,
  resolvedId: string,
  entityNameMap: CoreEntityMap,
  publishableRelKeys: Set<string>,
  touchedRelationshipKeys: Set<string>,
  options: ClientRequestOptions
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
  if (derivedCore.ultimateControllerEntityId !== null && !entityNameMap.has(derivedCore.ultimateControllerEntityId)) {
    throw new SpicyEntitiesClientError(
      `Fail-closed privacy refusal: derived ultimate_controller_entity_id "${derivedCore.ultimateControllerEntityId}" is absent from publishable entities`
    );
  }
  for (const cid of derivedCore.conduitEntityIds) {
    if (!entityNameMap.has(cid)) {
      throw new SpicyEntitiesClientError(
        `Fail-closed privacy refusal: derived conduit_entity_id "${cid}" is absent from publishable entities`
      );
    }
  }
  if (derivedCore.supportingRelationshipKeys.length > 0 && !manifest.tables.projected_relationships) {
    throw new SpicyEntitiesClientError(
      'Fail-closed integrity refusal: derived_ultimate_controllers references supporting_relationship_keys without projected_relationships'
    );
  }
  for (const rk of derivedCore.supportingRelationshipKeys) {
    if (!publishableRelKeys.has(rk)) {
      throw new SpicyEntitiesClientError(
        `Fail-closed integrity refusal: derived supporting_relationship_key "${rk}" is absent from publishable projected_relationships`
      );
    }
    touchedRelationshipKeys.add(rk);
  }
  return derivedCore;
}

export async function loadEpisodeReceiptsByKey(
  manifest: PublicationV2Manifest,
  touchedRelationshipKeys: Set<string>,
  options: ClientRequestOptions,
  warnings: string[],
  touchedRelationshipTypes?: ReadonlySet<string>
): Promise<{
  receiptsByRkey: Map<string, EvidenceReceipt[]>;
  episodeSummaryByRkey: Map<string, EpisodeSummary>;
  allReceipts: EvidenceReceipt[];
}> {
  const receiptsByRkey = new Map<string, EvidenceReceipt[]>();
  const episodeSummaryByRkey = new Map<string, EpisodeSummary>();
  const allReceiptMap = new Map<string, EvidenceReceipt>();

  if (touchedRelationshipKeys.size === 0 || !manifest.tables.relationship_episodes) {
    return { receiptsByRkey, episodeSummaryByRkey, allReceipts: [] };
  }

  const epPartFilter =
    touchedRelationshipTypes && touchedRelationshipTypes.size > 0
      ? (part: PublicationPartPin) => {
          const rt = part.partitionValues.relationship_type;
          return !rt || touchedRelationshipTypes.has(rt);
        }
      : undefined;
  const epRows = await readPublishableTableRows(manifest, 'relationship_episodes', {
    ...options,
    partFilter: epPartFilter,
    keyLookup: { columns: ['relationship_key'], values: touchedRelationshipKeys },
    maxRangeBudgetBytes: 8 * 1024 * 1024,
    maxMatchingRowGroups: 6,
    warnings,
  });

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
