import { DIRECTORY_SOURCE_PRIORITY } from '../../data/spicyEntitiesMeta.ts';
import type {
  ClientRequestOptions,
  CsrGraphIndex,
  DerivedUltimateController,
  DirectoryEntityItem,
  DossierOwnershipEdge,
  DossierRelationship,
  EntityDossier,
  EvidenceReceipt,
  GraphNodeRow,
  GraphTopologyRow,
  LoadDirectoryOptions,
  LoadDossierOptions,
  PublicationArtifactPin,
  PublicationPartPin,
  PublicationV2Manifest,
  RelationshipFamily,
  SearchEntityShardsOptions,
} from '../../types/spicyEntities.ts';
import { TtlCache } from '../ttlCache.ts';
import {
  collectCrosswalkChips,
  collectEntityJudgements,
  collectEntityLabels,
  collectEntityRelationships,
  collectLifecycleEvents,
  indexCoreEntities,
  loadDerivedUltimateControllerCore,
  loadEpisodeReceiptsByKey,
  readPublishableTableRows,
  resolveEntityRedirectsAndSplits,
  type EpisodeSummary,
} from './dossierHelpers.ts';
import { buildCsrGraph } from './graphCore.ts';
import {
  entityKindFromId,
  isPosSafeInt,
  isTier2ReferenceId,
  isValidEntityId,
  MAX_PARQUET_BYTES,
  parseEvidenceLocator,
  parseRelTypeVocab,
  readBoundedParquetRows,
  readVerifiedParquet,
  SpicyEntitiesClientError,
} from './transport.ts';

function mergeEpisodeMeta<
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

/**
 * Load an entity profile directly from verified `publication.v2.json` Parquet parts.
 */
export async function loadEntityDossier(
  manifest: PublicationV2Manifest,
  requestedEntityId: string,
  options: LoadDossierOptions = {}
): Promise<EntityDossier> {
  const trimmedId = requestedEntityId.trim();
  if (!isValidEntityId(trimmedId)) {
    throw new SpicyEntitiesClientError(
      `Invalid SpicyEntities ID "${requestedEntityId}". Expected org:*, person:*, gov_unit:*, ref_org:*, or ref_person:*.`
    );
  }

  const includeAssumedOpen = Boolean(options.includeAssumedOpen);
  const includeHistorical = Boolean(options.includeHistorical);
  const maxPerBucket = Math.max(1, Math.min(200, options.maxRelationshipsPerBucket ?? 60));
  const warnings: string[] = [];

  const resolution = await resolveEntityRedirectsAndSplits(manifest, trimmedId, options, warnings);
  const resolvedId = resolution.resolvedId;
  const entityKind = entityKindFromId(resolvedId);
  const coreTableName =
    entityKind === 'person'
      ? 'people'
      : entityKind === 'government_unit'
        ? 'government_units'
        : 'organizations';
  const coreIdCol =
    entityKind === 'person'
      ? 'person_id'
      : entityKind === 'government_unit'
        ? 'gov_unit_id'
        : 'org_id';

  const { entityNameMap, entityRow } = await indexCoreEntities(
    manifest,
    coreTableName,
    resolvedId,
    options,
    warnings
  );

  const provenance = {
    releaseId: manifest.releaseId,
    lockSha256: manifest.lockSha256,
    publishedAt: manifest.publishedAt,
    statutoryNotice: manifest.statutoryNotice,
  };

  if (!entityRow) {
    return {
      found: false,
      requestedEntityId: trimmedId,
      resolvedEntityId: resolvedId,
      entityKind,
      isTier2Ref: isTier2ReferenceId(resolvedId),
      canonicalName: resolvedId,
      status: null,
      roleOrKind: null,
      asOf: manifest.publishedAt.slice(0, 10),
      resolution: {
        status: resolution.resolutionStatus === 'split' ? 'split' : 'not_found',
        redirectedFrom: Array.from(resolution.redirectedFrom).sort(),
        redirectReason: resolution.redirectReason,
        splitSuccessors: resolution.splitSuccessors,
      },
      crosswalk: [],
      judgements: [],
      lifecycleEvents: [],
      labels: [],
      ownershipTree: { parents: [], subsidiaries: [] },
      derivedUltimateController: null,
      leadershipAndRoles: [],
      lobbyingAndFara: [],
      sanctionsAndExclusions: [],
      otherRelationships: [],
      allReceipts: [],
      warnings,
      provenance,
    };
  }

  const kindFilter =
    entityKind === 'government_unit'
      ? undefined
      : (part: PublicationPartPin) =>
          !part.partitionValues.entity_kind || part.partitionValues.entity_kind === entityKind;

  const { crosswalk, chipByKey, entityIdentifierKeys } = await collectCrosswalkChips(
    manifest,
    resolvedId,
    entityKind,
    coreIdCol,
    kindFilter,
    options,
    warnings
  );
  const judgements = await collectEntityJudgements(
    manifest,
    resolvedId,
    entityKind,
    kindFilter,
    entityIdentifierKeys,
    chipByKey,
    options,
    warnings
  );
  const lifecycleEvents = await collectLifecycleEvents(
    manifest,
    resolvedId,
    entityKind,
    coreIdCol,
    entityNameMap,
    options,
    warnings
  );
  const labels = await collectEntityLabels(manifest, resolvedId, coreIdCol, kindFilter, options, warnings);

  const { parentsRaw, subsidiariesRaw, otherRelRaw, touchedRelationshipKeys, publishableRelKeys } =
    await collectEntityRelationships(
      manifest,
      resolvedId,
      entityNameMap,
      includeAssumedOpen,
      includeHistorical,
      options,
      warnings
    );

  const derivedCore = await loadDerivedUltimateControllerCore(
    manifest,
    resolvedId,
    entityNameMap,
    publishableRelKeys,
    touchedRelationshipKeys,
    options
  );

  const { receiptsByRkey, episodeSummaryByRkey, allReceipts } = await loadEpisodeReceiptsByKey(
    manifest,
    touchedRelationshipKeys,
    options,
    warnings
  );

  const parents: DossierOwnershipEdge[] = parentsRaw
    .slice(0, maxPerBucket)
    .map((item) => mergeEpisodeMeta(item, episodeSummaryByRkey, receiptsByRkey));
  const subsidiaries: DossierOwnershipEdge[] = subsidiariesRaw
    .slice(0, maxPerBucket)
    .map((item) => mergeEpisodeMeta(item, episodeSummaryByRkey, receiptsByRkey));

  const leadershipAndRoles: DossierRelationship[] = [];
  const lobbyingAndFara: DossierRelationship[] = [];
  const sanctionsAndExclusions: DossierRelationship[] = [];
  const otherRelationships: DossierRelationship[] = [];

  for (const rel of otherRelRaw) {
    const hydrated: DossierRelationship = mergeEpisodeMeta(rel, episodeSummaryByRkey, receiptsByRkey);
    if (rel.family === 'sanctions_exclusions') {
      if (sanctionsAndExclusions.length < maxPerBucket) sanctionsAndExclusions.push(hydrated);
    } else if (rel.family === 'lobbying_fara') {
      if (lobbyingAndFara.length < maxPerBucket) lobbyingAndFara.push(hydrated);
    } else if (rel.family === 'boards_leadership' || rel.family === 'revolving_door_hearings') {
      if (leadershipAndRoles.length < maxPerBucket) leadershipAndRoles.push(hydrated);
    } else if (otherRelationships.length < maxPerBucket) {
      otherRelationships.push(hydrated);
    }
  }

  let derivedUltimateController: DerivedUltimateController | null = null;
  if (derivedCore) {
    const conduitNames: Record<string, string> = {};
    for (const cid of derivedCore.conduitEntityIds) {
      conduitNames[cid] = entityNameMap.get(cid)?.name ?? cid;
    }
    const supportingReceipts: EvidenceReceipt[] = [];
    const seenSupLoc = new Set<string>();
    for (const rk of derivedCore.supportingRelationshipKeys) {
      for (const rec of receiptsByRkey.get(rk) ?? []) {
        if (!seenSupLoc.has(rec.rawLocator)) {
          seenSupLoc.add(rec.rawLocator);
          supportingReceipts.push(rec);
        }
      }
    }
    derivedUltimateController = {
      ...derivedCore,
      ultimateControllerName: derivedCore.ultimateControllerEntityId
        ? entityNameMap.get(derivedCore.ultimateControllerEntityId)?.name ?? derivedCore.ultimateControllerEntityId
        : null,
      conduitNames,
      supportingReceipts,
    };
  }

  return {
    found: true,
    requestedEntityId: trimmedId,
    resolvedEntityId: resolvedId,
    entityKind,
    isTier2Ref: isTier2ReferenceId(resolvedId),
    canonicalName: String(entityRow.canonical_name ?? resolvedId),
    status: entityRow.status == null ? null : String(entityRow.status),
    roleOrKind: entityRow.role_or_kind == null ? null : String(entityRow.role_or_kind),
    asOf: entityRow.as_of == null ? manifest.publishedAt.slice(0, 10) : String(entityRow.as_of),
    resolution: {
      status: resolution.resolutionStatus,
      redirectedFrom: Array.from(resolution.redirectedFrom).sort(),
      redirectReason: resolution.redirectReason,
      splitSuccessors: resolution.splitSuccessors,
    },
    crosswalk,
    judgements,
    lifecycleEvents,
    labels,
    ownershipTree: { parents, subsidiaries },
    derivedUltimateController,
    leadershipAndRoles,
    lobbyingAndFara,
    sanctionsAndExclusions,
    otherRelationships,
    allReceipts,
    warnings,
    provenance,
  };
}

/**
 * Load a browser-safe CSR graph shard (either a specific family shard or the full topology if <= 20 MiB).
 */
export async function loadCsrGraphShard(
  manifest: PublicationV2Manifest,
  family: RelationshipFamily | 'all',
  options: ClientRequestOptions = {}
): Promise<CsrGraphIndex> {
  const ga = manifest.graphArtifacts;
  if (!ga) {
    throw new SpicyEntitiesClientError('This publication does not include CSR graphArtifacts.');
  }
  let topoPin: PublicationArtifactPin;
  let nodesPin: PublicationArtifactPin;
  if (family !== 'all' && ga.familyShards[family]) {
    const shard = ga.familyShards[family]!;
    topoPin = shard.topology;
    nodesPin = shard.nodes ?? ga.nodes;
  } else {
    topoPin = ga.topology;
    nodesPin = ga.nodes;
  }

  const [nodesDecoded, topoDecoded] = await Promise.all([
    readVerifiedParquet(nodesPin, manifest.origin, {
      ...options,
      columns: ['node_idx', 'entity_id', 'entity_kind', 'canonical_name', 'strict_degree', 'link_degree'],
      label: `graph_nodes(${family})`,
    }),
    readVerifiedParquet(topoPin, manifest.origin, {
      ...options,
      columns: ['edge_idx', 'src_idx', 'dst_idx', 'rel_type_id', 'flags'],
      label: `graph_topology(${family})`,
    }),
  ]);

  const vocab = parseRelTypeVocab(topoDecoded.keyValueMetadata);
  return buildCsrGraph(
    nodesDecoded.rows as unknown as GraphNodeRow[],
    topoDecoded.rows as unknown as GraphTopologyRow[],
    vocab,
    { strictValidation: true }
  );
}

/**
 * Load primary-source filing receipts for a specific hop between two entities in Six Degrees.
 */
export async function loadEdgeReceipts(
  manifest: PublicationV2Manifest,
  entityA: string,
  entityB: string,
  relationshipType: string,
  options: ClientRequestOptions = {}
): Promise<EvidenceReceipt[]> {
  if (!isValidEntityId(entityA) || !isValidEntityId(entityB)) return [];
  if (!manifest.tables.projected_relationships || !manifest.tables.relationship_episodes) return [];

  const relFilter = (part: PublicationPartPin) => {
    const rt = part.partitionValues.relationship_type;
    return !rt || rt === relationshipType;
  };
  const relRows = await readPublishableTableRows(manifest, 'projected_relationships', {
    ...options,
    partFilter: relFilter,
  });

  const matchedKeys = new Set<string>();
  for (const r of relRows) {
    const rtype = String(r.relationship_type ?? '').trim();
    if (relationshipType && rtype !== relationshipType) continue;
    const s = String(r.subject_entity_id ?? '').trim();
    const o = String(r.object_entity_id ?? '').trim();
    if ((s === entityA && o === entityB) || (s === entityB && o === entityA)) {
      const rk = String(r.relationship_key ?? '').trim();
      if (rk) matchedKeys.add(rk);
    }
  }
  if (matchedKeys.size === 0) return [];

  const epRows = await readPublishableTableRows(manifest, 'relationship_episodes', {
    ...options,
    partFilter: relFilter,
  });
  const receipts = new Map<string, EvidenceReceipt>();
  for (const r of epRows) {
    const rk = String(r.relationship_key ?? '').trim();
    if (!matchedKeys.has(rk)) continue;
    const loc = String(r.evidence_locator ?? '').trim();
    if (!loc) continue;
    const ordRaw = typeof r.episode_ordinal === 'bigint' ? Number(r.episode_ordinal) : r.episode_ordinal;
    receipts.set(loc, {
      ...parseEvidenceLocator(loc),
      assertedBy: r.asserted_by == null || !String(r.asserted_by).trim() ? null : String(r.asserted_by).trim(),
      episodeOrdinal: isPosSafeInt(ordRaw) ? ordRaw : null,
      validFrom: r.valid_from == null || !String(r.valid_from).trim() ? null : String(r.valid_from).trim(),
      validThrough:
        r.valid_through == null || !String(r.valid_through).trim() ? null : String(r.valid_through).trim(),
      endKind: r.end_kind == null || !String(r.end_kind).trim() ? null : String(r.end_kind).trim(),
      datePrecision:
        r.date_precision == null || !String(r.date_precision).trim() ? null : String(r.date_precision).trim(),
      dateBasis: r.date_basis == null || !String(r.date_basis).trim() ? null : String(r.date_basis).trim(),
      observedAt: r.observed_at == null || !String(r.observed_at).trim() ? null : String(r.observed_at).trim(),
    });
  }
  return Array.from(receipts.values()).sort((a, b) => a.rawLocator.localeCompare(b.rawLocator));
}

const searchShardRowCache = new TtlCache<Record<string, unknown>[]>({
  ttlMs: 10 * 60 * 1000,
  maxEntries: 16,
});

function isMatchingAliasRow(r: Record<string, unknown>): boolean {
  return String(r.label_kind ?? '').trim().toLowerCase() === 'matching_alias';
}

function orderSearchParts(
  parts: readonly PublicationPartPin[],
  preferredSources?: ReadonlySet<string>
): PublicationPartPin[] {
  return [...parts].sort((a, b) => {
    const sa = a.partitionValues.source_id ?? '';
    const sb = b.partitionValues.source_id ?? '';
    if (preferredSources) {
      const pa = preferredSources.has(sa) ? 0 : 1;
      const pb = preferredSources.has(sb) ? 0 : 1;
      if (pa !== pb) return pa - pb;
    }
    const ra = DIRECTORY_SOURCE_PRIORITY[sa] ?? 5;
    const rb = DIRECTORY_SOURCE_PRIORITY[sb] ?? 5;
    return ra !== rb ? ra - rb : a.partId.localeCompare(b.partId);
  });
}

function selectBalancedSearchParts(
  parts: readonly PublicationPartPin[],
  preferredOrder: readonly string[],
  maxParts: number
): PublicationPartPin[] {
  const bySource = new Map<string, PublicationPartPin[]>();
  for (const part of parts) {
    const src = part.partitionValues.source_id ?? '';
    let bucket = bySource.get(src);
    if (!bucket) {
      bucket = [];
      bySource.set(src, bucket);
    }
    bucket.push(part);
  }
  for (const bucket of bySource.values()) bucket.sort((a, b) => a.partId.localeCompare(b.partId));
  const sourceOrder = [
    ...preferredOrder.filter((s) => bySource.has(s)),
    ...Array.from(bySource.keys())
      .filter((s) => !preferredOrder.includes(s))
      .sort(
        (a, b) =>
          (DIRECTORY_SOURCE_PRIORITY[a] ?? 5) - (DIRECTORY_SOURCE_PRIORITY[b] ?? 5) ||
          a.localeCompare(b)
      ),
  ];

  const selected: PublicationPartPin[] = [];
  const cursors = new Map<string, number>();
  while (selected.length < maxParts) {
    let progressed = false;
    for (const src of sourceOrder) {
      if (selected.length >= maxParts) break;
      const bucket = bySource.get(src)!;
      const idx = cursors.get(src) ?? 0;
      if (idx < bucket.length) {
        selected.push(bucket[idx]);
        cursors.set(src, idx + 1);
        progressed = true;
      }
    }
    if (!progressed) break;
  }
  return selected;
}

function appendDirectoryRow(
  r: Record<string, unknown>,
  seen: Set<string>,
  out: DirectoryEntityItem[],
  maxItems: number
): void {
  if (out.length >= maxItems) return;
  if (Object.hasOwn(r, 'audience') && r.audience !== 'publishable') return;
  if (isMatchingAliasRow(r)) return;
  const eid = String(r.entity_id ?? '').trim();
  if (!isValidEntityId(eid) || seen.has(eid)) return;
  const rawName = String(r.canonical_name ?? r.title ?? r.label ?? eid).trim() || eid;
  seen.add(eid);
  out.push({
    entityId: eid,
    canonicalName: rawName,
    entityKind: entityKindFromId(eid),
    isTier2Ref: isTier2ReferenceId(eid),
    strictDegree: typeof r.strict_degree === 'number' ? r.strict_degree : Number(r.strict_degree ?? 0),
  });
}

/**
 * Load compact searchable entity entries for entity autocomplete pickers.
 */
export async function loadEntityDirectory(
  manifest: PublicationV2Manifest,
  options: LoadDirectoryOptions = {}
): Promise<DirectoryEntityItem[]> {
  const maxBytes = Math.min(options.maxParquetBytes ?? MAX_PARQUET_BYTES, MAX_PARQUET_BYTES);
  const maxItems = Math.max(10, Math.min(50_000, Math.trunc(options.maxItems ?? 15_000)));
  const maxTotalBytes = Math.max(
    256 * 1024,
    Math.min(options.maxTotalBytes ?? 12 * 1024 * 1024, MAX_PARQUET_BYTES)
  );
  const seen = new Set<string>();
  const out: DirectoryEntityItem[] = [];

  if (manifest.graphArtifacts) {
    const nodesPin = manifest.graphArtifacts.nodes;
    const nodeCols = ['entity_id', 'entity_kind', 'canonical_name', 'strict_degree'];
    if (nodesPin.bytes <= maxBytes) {
      const decoded = await readVerifiedParquet(nodesPin, manifest.origin, {
        ...options,
        columns: nodeCols,
        label: 'graph_nodes(directory)',
      });
      for (const r of decoded.rows) {
        appendDirectoryRow(r, seen, out, maxItems);
        if (out.length >= maxItems) break;
      }
      return out;
    }
    try {
      const decoded = await readBoundedParquetRows(nodesPin, manifest.origin, {
        ...options,
        columns: nodeCols,
        rowStart: 0,
        rowEnd: maxItems,
        maxRangeBudgetBytes: maxTotalBytes,
        label: 'graph_nodes(directory:range)',
      });
      for (const r of decoded.rows) {
        appendDirectoryRow(r, seen, out, maxItems);
        if (out.length >= maxItems) break;
      }
      if (out.length > 0) return out;
    } catch {
      // Expected: fall through to sharded searchEntities when Range reads are unavailable on graph_nodes.
    }
  }

  if (!manifest.searchEntities) return [];
  const primarySources = new Set(['organizations', 'people', '']);
  const orderedParts = orderSearchParts(manifest.searchEntities.parts, primarySources);
  const searchCols = ['entity_id', 'canonical_name', 'title', 'entity_kind', 'label_kind', 'audience'];
  let bytesBudgetRemaining = maxTotalBytes;

  for (const part of orderedParts) {
    if (out.length >= maxItems || bytesBudgetRemaining <= 64 * 1024) break;
    const partSource = part.partitionValues.source_id ?? '';
    if (partSource && !primarySources.has(partSource) && out.length > 0) continue;

    if (part.bytes <= maxBytes && part.bytes <= bytesBudgetRemaining) {
      const decoded = await readVerifiedParquet(part, manifest.origin, {
        ...options,
        columns: searchCols,
        label: `searchEntities/${part.partId}`,
      });
      bytesBudgetRemaining = Math.max(0, bytesBudgetRemaining - part.bytes);
      for (const r of decoded.rows) {
        appendDirectoryRow(r, seen, out, maxItems);
        if (out.length >= maxItems) break;
      }
    } else {
      try {
        const decoded = await readBoundedParquetRows(part, manifest.origin, {
          ...options,
          columns: searchCols,
          rowStart: 0,
          rowEnd: Math.min(maxItems - out.length, 4000),
          maxRangeBudgetBytes: Math.min(bytesBudgetRemaining, 4 * 1024 * 1024),
          label: `searchEntities/${part.partId}(range)`,
        });
        bytesBudgetRemaining = Math.max(0, bytesBudgetRemaining - decoded.bytesRead);
        for (const r of decoded.rows) {
          appendDirectoryRow(r, seen, out, maxItems);
          if (out.length >= maxItems) break;
        }
      } catch {
        // Expected: skip an oversized shard if Range reads fail and continue to sibling shards.
      }
    }
  }
  return out;
}

function scoreSearchRow(
  r: Record<string, unknown>,
  qLower: string
): { item: DirectoryEntityItem; score: number } | null {
  if (Object.hasOwn(r, 'audience') && r.audience !== 'publishable') return null;
  if (isMatchingAliasRow(r)) return null;
  const eid = String(r.entity_id ?? '').trim();
  if (!isValidEntityId(eid)) return null;
  const cname = String(r.canonical_name ?? r.title ?? eid).trim() || eid;
  const labelText = r.label == null ? '' : String(r.label).trim();
  const identText = r.source_identifier == null ? '' : String(r.source_identifier).trim();

  const eidLow = eid.toLowerCase();
  const nameLow = cname.toLowerCase();
  const labelLow = labelText.toLowerCase();
  const identLow = identText.toLowerCase();

  let score = 0;
  let matchedLabel: string | undefined;
  if (eidLow === qLower || identLow === qLower) {
    score = 1000;
    if (identText && identLow === qLower) matchedLabel = identText;
  } else if (nameLow === qLower) {
    score = 900;
  } else if (nameLow.startsWith(qLower)) {
    score = 700;
  } else if (eidLow.startsWith(qLower) || (identLow && identLow.startsWith(qLower))) {
    score = 650;
    if (identText && identLow.startsWith(qLower)) matchedLabel = identText;
  } else if (labelLow && labelLow.includes(qLower)) {
    score = labelLow.startsWith(qLower) ? 580 : 420;
    matchedLabel = labelText;
  } else if (nameLow.includes(qLower)) {
    score = 450;
  } else if (eidLow.includes(qLower)) {
    score = 350;
  } else {
    return null;
  }

  return {
    score,
    item: {
      entityId: eid,
      canonicalName: cname,
      entityKind: entityKindFromId(eid),
      isTier2Ref: isTier2ReferenceId(eid),
      strictDegree: 0,
      matchedLabel,
    },
  };
}

/**
 * Bounded on-demand prefix/substring lookup across `publication.v2.json` sharded `searchEntities`.
 * Uses a 16-entry bounded LRU cache keyed by `(releaseId, partId, sha256, mode)`.
 */
export async function searchEntityShards(
  manifest: PublicationV2Manifest,
  query: string,
  options: SearchEntityShardsOptions = {}
): Promise<DirectoryEntityItem[]> {
  const trimmed = query.trim();
  if (!trimmed || !manifest.searchEntities) return [];
  const qLower = trimmed.toLowerCase();
  const limit = Math.max(1, Math.min(50, Math.trunc(options.limit ?? 12)));
  const maxBytes = Math.min(options.maxParquetBytes ?? MAX_PARQUET_BYTES, MAX_PARQUET_BYTES);
  const maxParts = Math.max(1, Math.min(12, Math.trunc(options.maxPartsToScan ?? 6)));
  let bytesBudgetRemaining = Math.max(
    128 * 1024,
    Math.min(options.maxRangeBudgetBytes ?? 6 * 1024 * 1024, MAX_PARQUET_BYTES)
  );
  const maxRowsPerOversizedPart = Math.max(
    250,
    Math.min(20_000, Math.trunc(options.maxRowsPerOversizedPart ?? 4000))
  );

  const looksLikeEntityId = /^(?:org|person|gov_unit|ref_org|ref_person):/i.test(trimmed);
  const looksLikeCode = /^[A-Z0-9_-]{4,24}$/i.test(trimmed) && /\d/.test(trimmed);
  const preferredOrder = looksLikeEntityId
    ? ['organizations', 'people', 'entity_redirects', '']
    : looksLikeCode
      ? ['entity_identifiers', 'organizations', 'people', '']
      : ['organizations', 'people', 'entity_labels', ''];

  const parts = selectBalancedSearchParts(manifest.searchEntities.parts, preferredOrder, maxParts);
  const cols = ['entity_id', 'canonical_name', 'title', 'label', 'label_kind', 'source_identifier', 'audience'];
  const scored = new Map<string, { item: DirectoryEntityItem; score: number }>();

  for (const part of parts) {
    if (options.signal?.aborted) break;
    const isFullEligible = part.bytes <= maxBytes && part.bytes <= bytesBudgetRemaining;
    const modeTag = isFullEligible ? 'full' : `range:${maxRowsPerOversizedPart}`;
    const cacheKey = `${manifest.releaseId}\0${part.partId}\0${part.sha256}\0${modeTag}`;

    let rows: Record<string, unknown>[] | undefined = options.bypassCache
      ? undefined
      : searchShardRowCache.get(cacheKey);
    if (!rows) {
      if (bytesBudgetRemaining < 64 * 1024) break;
      try {
        if (isFullEligible) {
          const decoded = await readVerifiedParquet(part, manifest.origin, {
            ...options,
            columns: cols,
            label: `searchEntities/${part.partId}`,
          });
          bytesBudgetRemaining = Math.max(0, bytesBudgetRemaining - part.bytes);
          rows = decoded.rows;
        } else {
          const decoded = await readBoundedParquetRows(part, manifest.origin, {
            ...options,
            columns: cols,
            rowStart: 0,
            rowEnd: maxRowsPerOversizedPart,
            maxRangeBudgetBytes: bytesBudgetRemaining,
            label: `searchEntities/${part.partId}(range)`,
          });
          bytesBudgetRemaining = Math.max(0, bytesBudgetRemaining - decoded.bytesRead);
          rows = decoded.rows;
        }
        if (!options.bypassCache) searchShardRowCache.set(cacheKey, rows);
      } catch {
        // Expected: skip unreadable shard and continue searching remaining shards.
        continue;
      }
    }

    for (const r of rows) {
      const hit = scoreSearchRow(r, qLower);
      if (!hit) continue;
      const prev = scored.get(hit.item.entityId);
      if (!prev || hit.score > prev.score) scored.set(hit.item.entityId, hit);
    }
    if (scored.size >= limit * 3) break;
  }

  return Array.from(scored.values())
    .sort((a, b) => b.score - a.score || a.item.canonicalName.localeCompare(b.item.canonicalName))
    .slice(0, limit)
    .map((entry) => entry.item);
}
