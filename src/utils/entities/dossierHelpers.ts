import {
  AUDIENCE_REQUIRED_TABLES,
  CROSSWALK_SYSTEM_META,
  EVIDENCE_GRADE_ORDER,
  MENTION_SOURCE_SYSTEMS,
  ORG_CROSSWALK_COLUMN_SYSTEMS,
  OWNERSHIP_CHILD_TO_PARENT,
  OWNERSHIP_PARENT_TO_CHILD,
  PERSON_CROSSWALK_COLUMN_SYSTEMS,
} from '../../data/spicyEntitiesMeta.ts';
import type {
  ClientRequestOptions,
  CrosswalkChip,
  DerivedUltimateController,
  DossierJudgement,
  DossierLabel,
  DossierLifecycleEvent,
  DossierOwnershipEdge,
  DossierRelationship,
  EvidenceGrade,
  EvidenceReceipt,
  PublicationPartPin,
  PublicationV2Manifest,
  SpicyEntityKind,
} from '../../types/spicyEntities.ts';
import { classifyRelationshipFamily } from './graphCore.ts';
import { parseDerivedUltimateControllerRow } from './manifest.ts';
import {
  ARCHIVE_KEY_RE,
  entityKindFromId,
  isNonNegSafeInt,
  isPosSafeInt,
  isValidEntityId,
  MAX_PARQUET_BYTES,
  parseEvidenceLocator,
  readVerifiedParquet,
  SpicyEntitiesClientError,
} from './transport.ts';

export type CoreEntityMap = Map<string, { name: string; kind: SpicyEntityKind }>;

export interface EpisodeSummary {
  count: number;
  datePrecision: string | null;
  dateBasis: string | null;
  endKind: string | null;
  observedAt: string | null;
}

/** What a page may lack when a file of the table is too large to load in a browser. */
const MISSING_WHEN_SKIPPED: Readonly<Record<string, string>> = {
  organizations: 'basic facts',
  people: 'basic facts',
  entity_labels: 'other names',
  entity_identifiers: 'ID numbers',
  organization_crosswalk: 'ID numbers',
  person_crosswalk: 'ID numbers',
  projected_relationships: 'some connections, including companies owned',
  relationship_episodes: 'some dates and filings',
  entity_judgements: 'how ID numbers were matched',
  entity_redirects: 'news of merged records',
  entity_resolution: 'news of merged records',
};

export async function readPublishableTableRows(
  manifest: PublicationV2Manifest,
  tableName: string,
  options: ClientRequestOptions & {
    columns?: string[];
    partFilter?: (part: PublicationPartPin) => boolean;
    warnings?: string[];
  } = {}
): Promise<Record<string, unknown>[]> {
  const table = manifest.tables[tableName];
  if (!table) return [];
  const maxBytes = Math.min(options.maxParquetBytes ?? MAX_PARQUET_BYTES, MAX_PARQUET_BYTES);
  const selectedParts = options.partFilter ? table.parts.filter(options.partFilter) : table.parts;
  const requireAudienceCol = AUDIENCE_REQUIRED_TABLES.has(tableName);
  const rows: Record<string, unknown>[] = [];

  for (const part of selectedParts) {
    if (part.bytes > maxBytes) {
      const missing = MISSING_WHEN_SKIPPED[tableName] ?? 'other details';
      if (options.warnings && !options.warnings.includes(missing)) options.warnings.push(missing);
      continue;
    }
    const decoded = await readVerifiedParquet(part, manifest.origin, {
      ...options,
      columns: options.columns,
      label: `${tableName}/${part.partId}`,
    });
    for (const row of decoded.rows) {
      if (requireAudienceCol) {
        if (row.audience !== 'publishable') continue;
      } else if (Object.hasOwn(row, 'audience') && row.audience !== 'publishable') {
        continue;
      }
      rows.push(row);
    }
  }
  return rows;
}

export interface ResolutionOutcome {
  resolvedId: string;
  redirectedFrom: Set<string>;
  redirectReason: string | null;
  splitSuccessors: string[];
  resolutionStatus: 'canonical' | 'redirected' | 'split' | 'not_found';
}

export async function resolveEntityRedirectsAndSplits(
  manifest: PublicationV2Manifest,
  trimmedId: string,
  options: ClientRequestOptions,
  warnings: string[]
): Promise<ResolutionOutcome> {
  let resolvedId = trimmedId;
  const redirectedFrom = new Set<string>();
  let redirectReason: string | null = null;
  let splitSuccessors: string[] = [];
  let resolutionStatus: 'canonical' | 'redirected' | 'split' | 'not_found' = 'canonical';

  if (manifest.tables.entity_redirects) {
    const redirRows = await readPublishableTableRows(manifest, 'entity_redirects', { ...options, warnings });
    for (const r of redirRows) {
      const sup = String(r.superseded_id ?? '').trim();
      const cur = String(r.current_id ?? '').trim();
      if (sup === trimmedId && isValidEntityId(cur) && cur !== trimmedId) {
        resolvedId = cur;
        redirectedFrom.add(trimmedId);
        redirectReason = r.reason ? String(r.reason) : 'superseded';
        resolutionStatus = 'redirected';
        break;
      }
    }
    for (const r of redirRows) {
      const sup = String(r.superseded_id ?? '').trim();
      const cur = String(r.current_id ?? '').trim();
      if (cur === resolvedId && isValidEntityId(sup) && sup !== resolvedId) {
        redirectedFrom.add(sup);
      }
    }
  }

  if (manifest.tables.entity_resolution) {
    const resRows = await readPublishableTableRows(manifest, 'entity_resolution', { ...options, warnings });
    const match = resRows.find(
      (r) => String(r.entity_id ?? '').trim() === trimmedId || String(r.entity_id ?? '').trim() === resolvedId
    );
    if (match) {
      const st = String(match.resolution_status ?? '').toLowerCase();
      if (st === 'redirected' && resolutionStatus !== 'redirected') {
        const cur = String(match.current_entity_id ?? match.current_id ?? '').trim();
        if (isValidEntityId(cur) && cur !== trimmedId) {
          resolvedId = cur;
          redirectedFrom.add(trimmedId);
          redirectReason = match.reason ? String(match.reason) : 'superseded';
          resolutionStatus = 'redirected';
        }
      } else if (st === 'split') {
        resolutionStatus = 'split';
        const rawSplits =
          match.current_successor_entity_ids ?? match.successor_entity_ids ?? match.split_successors;
        if (Array.isArray(rawSplits)) {
          splitSuccessors = rawSplits.map(String).filter(isValidEntityId);
        } else if (typeof rawSplits === 'string' && rawSplits.trim()) {
          splitSuccessors = rawSplits.split(/[\s,|]+/).filter(isValidEntityId);
        }
      }
    }
  }

  return { resolvedId, redirectedFrom, redirectReason, splitSuccessors, resolutionStatus };
}

export async function indexCoreEntities(
  manifest: PublicationV2Manifest,
  coreTableName: 'organizations' | 'people' | 'government_units',
  resolvedId: string,
  options: ClientRequestOptions,
  warnings: string[]
): Promise<{ entityNameMap: CoreEntityMap; entityRow: Record<string, unknown> | undefined }> {
  const entityNameMap: CoreEntityMap = new Map();
  let entityRow: Record<string, unknown> | undefined;
  const specs: Array<['organizations' | 'people' | 'government_units', string, SpicyEntityKind]> = [
    ['organizations', 'org_id', 'organization'],
    ['people', 'person_id', 'person'],
    ['government_units', 'gov_unit_id', 'government_unit'],
  ];

  for (const [tname, idCol, kind] of specs) {
    if (!manifest.tables[tname]) continue;
    const rows = await readPublishableTableRows(manifest, tname, { ...options, warnings });
    for (const r of rows) {
      const id = String(r[idCol] ?? r.entity_id ?? '').trim();
      if (!isValidEntityId(id)) continue;
      entityNameMap.set(id, { name: String(r.canonical_name ?? '').trim() || id, kind });
      if (tname === coreTableName && id === resolvedId) entityRow = r;
    }
  }
  return { entityNameMap, entityRow };
}

function parseEvidenceGrade(raw: unknown): EvidenceGrade | null {
  if (typeof raw !== 'string') return null;
  const norm = raw.trim().toUpperCase();
  if (norm === 'E1' || norm === 'E2' || norm === 'E3' || norm === 'E4' || norm === 'E5') {
    return norm;
  }
  return null;
}

export async function collectCrosswalkChips(
  manifest: PublicationV2Manifest,
  resolvedId: string,
  entityKind: SpicyEntityKind,
  coreIdCol: string,
  kindFilter: ((part: PublicationPartPin) => boolean) | undefined,
  options: ClientRequestOptions,
  warnings: string[]
): Promise<{
  crosswalk: CrosswalkChip[];
  chipByKey: Map<string, CrosswalkChip>;
  entityIdentifierKeys: Set<string>;
}> {
  const crosswalk: CrosswalkChip[] = [];
  const chipByKey = new Map<string, CrosswalkChip>();
  const entityIdentifierKeys = new Set<string>();

  const addChip = (
    systemRaw: string,
    valueRaw: string,
    metaExtra?: { isPrimary?: boolean; validFrom?: string | null; validThrough?: string | null }
  ) => {
    const sys = systemRaw.trim().toLowerCase();
    const val = valueRaw.trim();
    if (!sys || !val) return;
    const key = `${sys}|${val}`;
    entityIdentifierKeys.add(key);
    const existing = chipByKey.get(key);
    if (existing) {
      if (metaExtra?.isPrimary) existing.isPrimary = true;
      if (metaExtra?.validFrom && !existing.validFrom) existing.validFrom = metaExtra.validFrom;
      if (metaExtra?.validThrough && !existing.validThrough) existing.validThrough = metaExtra.validThrough;
      return;
    }
    const meta = CROSSWALK_SYSTEM_META[sys];
    const chip: CrosswalkChip = {
      system: sys,
      label: meta?.label ?? sys.toUpperCase(),
      value: val,
      href: meta?.url ? meta.url(val) : undefined,
      isPrimary: metaExtra?.isPrimary,
      validFrom: metaExtra?.validFrom ?? null,
      validThrough: metaExtra?.validThrough ?? null,
    };
    chipByKey.set(key, chip);
    crosswalk.push(chip);
  };

  if (manifest.tables.entity_identifiers) {
    const idRows = await readPublishableTableRows(manifest, 'entity_identifiers', {
      ...options,
      partFilter: kindFilter,
      warnings,
    });
    for (const r of idRows) {
      const rowEid = String(r.entity_id ?? r.org_id ?? r.person_id ?? '').trim();
      if (rowEid !== resolvedId) continue;
      const rawIdentifier = r.source_identifier ?? r.identifier;
      if (r.source_system && rawIdentifier != null && String(rawIdentifier).trim()) {
        addChip(String(r.source_system), String(rawIdentifier), {
          isPrimary: Boolean(r.is_primary),
          validFrom: r.valid_from == null ? null : String(r.valid_from),
          validThrough: r.valid_through == null ? null : String(r.valid_through),
        });
      }
    }
  }

  const cwTable =
    entityKind === 'person'
      ? 'person_crosswalk'
      : entityKind === 'government_unit'
        ? 'government_unit_codes'
        : 'organization_crosswalk';
  if (manifest.tables[cwTable]) {
    const cwRows = await readPublishableTableRows(manifest, cwTable, { ...options, warnings });
    const colSystemMap =
      cwTable === 'person_crosswalk' ? PERSON_CROSSWALK_COLUMN_SYSTEMS : ORG_CROSSWALK_COLUMN_SYSTEMS;
    for (const r of cwRows) {
      if (String(r[coreIdCol] ?? r.entity_id ?? '').trim() !== resolvedId) continue;
      if (cwTable === 'government_unit_codes') {
        const rawIdentifier = r.source_identifier ?? r.code;
        if (r.source_system && rawIdentifier != null && String(rawIdentifier).trim()) {
          addChip(String(r.source_system), String(rawIdentifier), {
            validFrom: r.valid_from == null ? null : String(r.valid_from),
            validThrough: r.valid_through == null ? null : String(r.valid_through),
          });
        }
        continue;
      }
      for (const [col, val] of Object.entries(r)) {
        if (val == null || val === '') continue;
        const sysKey = colSystemMap[col];
        if (!sysKey) continue;
        if (Array.isArray(val)) {
          for (const item of val) {
            if (item != null && String(item).trim()) addChip(sysKey, String(item));
          }
        } else {
          addChip(sysKey, String(val));
        }
      }
    }
  }

  return { crosswalk, chipByKey, entityIdentifierKeys };
}

export async function collectEntityJudgements(
  manifest: PublicationV2Manifest,
  resolvedId: string,
  entityKind: SpicyEntityKind,
  kindFilter: ((part: PublicationPartPin) => boolean) | undefined,
  entityIdentifierKeys: Set<string>,
  chipByKey: Map<string, CrosswalkChip>,
  options: ClientRequestOptions,
  warnings: string[]
): Promise<DossierJudgement[]> {
  if (!manifest.tables.entity_judgements || entityKind === 'government_unit') return [];
  const jRows = await readPublishableTableRows(manifest, 'entity_judgements', {
    ...options,
    partFilter: kindFilter,
    warnings,
  });
  const judgements: DossierJudgement[] = [];
  const seenJudgements = new Set<string>();

  for (const r of jRows) {
    if (String(r.judgement ?? '').trim().toLowerCase() !== 'positive') continue;
    if (r.retracted_at != null && String(r.retracted_at).trim() !== '') continue;
    if (String(r.entity_kind ?? '').trim().toLowerCase() !== entityKind) continue;
    const grade = parseEvidenceGrade(r.evidence_grade);
    if (!grade) continue;

    const lSys = String(r.left_source_system ?? '').trim().toLowerCase();
    const lVal = String(r.left_source_identifier ?? '').trim();
    const rSys = String(r.right_source_system ?? '').trim().toLowerCase();
    const rVal = String(r.right_source_identifier ?? '').trim();
    if (MENTION_SOURCE_SYSTEMS.has(lSys) || MENTION_SOURCE_SYSTEMS.has(rSys)) continue;

    const leftKey = lSys && lVal ? `${lSys}|${lVal}` : '';
    const rightKey = rSys && rVal ? `${rSys}|${rVal}` : '';
    const leftEid = r.left_entity_id == null ? '' : String(r.left_entity_id).trim();
    const rightEid = r.right_entity_id == null ? '' : String(r.right_entity_id).trim();
    const matchesEntity =
      (leftKey !== '' && entityIdentifierKeys.has(leftKey)) ||
      (rightKey !== '' && entityIdentifierKeys.has(rightKey)) ||
      leftEid === resolvedId ||
      rightEid === resolvedId;
    if (!matchesEntity) continue;

    const jid = String(r.judgement_id ?? '').trim() || `${lSys}:${lVal}<->${rSys}:${rVal}:${grade}`;
    if (seenJudgements.has(jid)) continue;
    seenJudgements.add(jid);

    const methodVersion = String(r.method_version ?? '').trim() || 'unspecified';
    const rationale = r.rationale == null || !String(r.rationale).trim() ? null : String(r.rationale).trim();
    judgements.push({
      judgementId: jid,
      entityKind: String(r.entity_kind ?? entityKind),
      leftSourceSystem: lSys,
      leftSourceIdentifier: lVal,
      rightSourceSystem: rSys,
      rightSourceIdentifier: rVal,
      evidenceGrade: grade,
      methodVersion,
      rationale,
      actor: r.actor == null || !String(r.actor).trim() ? null : String(r.actor).trim(),
      createdAt: r.created_at == null || !String(r.created_at).trim() ? null : String(r.created_at).trim(),
    });

    for (const sideKey of [leftKey, rightKey]) {
      if (!sideKey) continue;
      const chip = chipByKey.get(sideKey);
      if (!chip) continue;
      if (!chip.evidenceGrade || EVIDENCE_GRADE_ORDER[grade] < EVIDENCE_GRADE_ORDER[chip.evidenceGrade]) {
        chip.evidenceGrade = grade;
        chip.methodVersion = methodVersion;
        chip.rationale = rationale;
      }
    }
  }

  judgements.sort(
    (a, b) =>
      EVIDENCE_GRADE_ORDER[a.evidenceGrade] - EVIDENCE_GRADE_ORDER[b.evidenceGrade] ||
      a.judgementId.localeCompare(b.judgementId)
  );
  return judgements;
}

export async function collectLifecycleEvents(
  manifest: PublicationV2Manifest,
  resolvedId: string,
  entityKind: SpicyEntityKind,
  coreIdCol: string,
  entityNameMap: CoreEntityMap,
  options: ClientRequestOptions,
  warnings: string[]
): Promise<DossierLifecycleEvent[]> {
  const lifecycleTable =
    entityKind === 'government_unit' ? 'government_unit_events' : 'entity_lifecycle_events';
  if (!manifest.tables[lifecycleTable]) return [];

  const evRows = await readPublishableTableRows(manifest, lifecycleTable, { ...options, warnings });
  const lifecycleEvents: DossierLifecycleEvent[] = [];
  const seenEvents = new Set<string>();

  for (let idx = 0; idx < evRows.length; idx++) {
    const r = evRows[idx];
    const rowEid =
      entityKind === 'government_unit'
        ? String(r.gov_unit_id ?? r.entity_id ?? '').trim()
        : String(r.entity_id ?? r[coreIdCol] ?? '').trim();
    if (rowEid !== resolvedId) continue;

    const eventKind = String(r.event_kind ?? '').trim();
    if (!eventKind) continue;
    const effectiveOn =
      r.effective_on == null || !String(r.effective_on).trim() ? null : String(r.effective_on).trim();
    const eventId = String(r.event_id ?? '').trim() || `${resolvedId}:${eventKind}:${effectiveOn ?? idx}`;
    if (seenEvents.has(eventId)) continue;
    seenEvents.add(eventId);

    const rawRelated =
      entityKind === 'government_unit'
        ? r.successor_id ?? r.related_entity_id
        : r.related_entity_id ?? r.successor_id;
    const candRelated = rawRelated == null ? '' : String(rawRelated).trim();
    let relatedEntityId: string | null = null;
    let relatedEntityName: string | null = null;
    if (candRelated && isValidEntityId(candRelated)) {
      const relMeta = entityNameMap.get(candRelated);
      if (entityNameMap.size === 0 || relMeta) {
        relatedEntityId = candRelated;
        relatedEntityName = relMeta?.name ?? candRelated;
      }
    }

    const rawEvidence = r.evidence_locator ?? r.evidence;
    const evidence = rawEvidence == null || !String(rawEvidence).trim() ? null : String(rawEvidence).trim();
    const looksLikeLocator =
      evidence !== null &&
      (/^https:\/\//i.test(evidence) ||
        ARCHIVE_KEY_RE.test(evidence) ||
        /^[a-z0-9_-]{2,24}:[^\s]+/i.test(evidence));

    lifecycleEvents.push({
      eventId,
      eventKind,
      effectiveOn,
      relatedEntityId,
      relatedEntityName,
      evidence,
      receipt: looksLikeLocator && evidence ? parseEvidenceLocator(evidence) : null,
    });
  }

  lifecycleEvents.sort(
    (a, b) =>
      (a.effectiveOn ?? '').localeCompare(b.effectiveOn ?? '') ||
      a.eventKind.localeCompare(b.eventKind) ||
      a.eventId.localeCompare(b.eventId)
  );
  return lifecycleEvents;
}

export async function collectEntityLabels(
  manifest: PublicationV2Manifest,
  resolvedId: string,
  coreIdCol: string,
  kindFilter: ((part: PublicationPartPin) => boolean) | undefined,
  options: ClientRequestOptions,
  warnings: string[]
): Promise<DossierLabel[]> {
  if (!manifest.tables.entity_labels) return [];
  const labelRows = await readPublishableTableRows(manifest, 'entity_labels', {
    ...options,
    partFilter: kindFilter,
    warnings,
  });
  const labels: DossierLabel[] = [];
  const seenLabels = new Set<string>();
  const kindOrder: Record<string, number> = { former: 0, dba: 1, short: 2, alias: 3, canonical: 4 };

  for (const r of labelRows) {
    if (String(r.entity_id ?? r[coreIdCol] ?? '').trim() !== resolvedId) continue;
    const kind =
      r.label_kind == null || !String(r.label_kind).trim() ? null : String(r.label_kind).trim().toLowerCase();
    if (kind === 'matching_alias') continue;
    const lbl = String(r.label ?? r.name ?? '').trim();
    if (!lbl) continue;
    const tenureRaw = typeof r.tenure === 'bigint' ? Number(r.tenure) : r.tenure;
    const tenure = isNonNegSafeInt(tenureRaw) ? tenureRaw : null;
    const validFrom = r.valid_from == null || !String(r.valid_from).trim() ? null : String(r.valid_from).trim();
    const validThrough =
      r.valid_through == null || !String(r.valid_through).trim() ? null : String(r.valid_through).trim();
    const dedupeKey = `${kind ?? ''}|${lbl}|${tenure ?? ''}|${validFrom ?? ''}|${validThrough ?? ''}`;
    if (seenLabels.has(dedupeKey)) continue;
    seenLabels.add(dedupeKey);
    labels.push({ label: lbl, kind, tenure, validFrom, validThrough });
  }

  labels.sort(
    (a, b) =>
      (kindOrder[a.kind ?? ''] ?? 9) - (kindOrder[b.kind ?? ''] ?? 9) ||
      (a.validFrom ?? '').localeCompare(b.validFrom ?? '') ||
      a.label.localeCompare(b.label)
  );
  return labels;
}

export async function collectEntityRelationships(
  manifest: PublicationV2Manifest,
  resolvedId: string,
  entityNameMap: CoreEntityMap,
  includeAssumedOpen: boolean,
  includeHistorical: boolean,
  options: ClientRequestOptions,
  warnings: string[]
): Promise<{
  parentsRaw: Omit<DossierOwnershipEdge, 'receipts'>[];
  subsidiariesRaw: Omit<DossierOwnershipEdge, 'receipts'>[];
  otherRelRaw: Omit<DossierRelationship, 'receipts'>[];
  touchedRelationshipKeys: Set<string>;
  publishableRelKeys: Set<string>;
}> {
  const parentsRaw: Omit<DossierOwnershipEdge, 'receipts'>[] = [];
  const subsidiariesRaw: Omit<DossierOwnershipEdge, 'receipts'>[] = [];
  const otherRelRaw: Omit<DossierRelationship, 'receipts'>[] = [];
  const touchedRelationshipKeys = new Set<string>();
  const publishableRelKeys = new Set<string>();

  if (!manifest.tables.projected_relationships) {
    return { parentsRaw, subsidiariesRaw, otherRelRaw, touchedRelationshipKeys, publishableRelKeys };
  }

  const relRows = await readPublishableTableRows(manifest, 'projected_relationships', { ...options, warnings });
  for (const r of relRows) {
    const allRowKey = String(r.relationship_key ?? '').trim();
    if (allRowKey) publishableRelKeys.add(allRowKey);

    const subjId = String(r.subject_entity_id ?? '').trim();
    const objId = String(r.object_entity_id ?? '').trim();
    if (subjId !== resolvedId && objId !== resolvedId) continue;

    const assumedOpen = Boolean(r.assumed_open);
    const isCurrent = Boolean(r.is_current);
    if (!includeAssumedOpen && assumedOpen) continue;
    if (!includeHistorical && !isCurrent) continue;

    const direction: 'outgoing' | 'incoming' = subjId === resolvedId ? 'outgoing' : 'incoming';
    const counterpartyId = direction === 'outgoing' ? objId : subjId;
    if (!isValidEntityId(counterpartyId)) continue;
    const cpMeta = entityNameMap.get(counterpartyId);
    if (entityNameMap.size > 0 && !cpMeta) continue;

    const rkey = allRowKey;
    const rtype = String(r.relationship_type ?? '').trim();
    const epCntRaw = typeof r.episode_count === 'bigint' ? Number(r.episode_count) : r.episode_count;
    const episodeCount = isPosSafeInt(epCntRaw) ? epCntRaw : null;
    const datePrecision =
      r.date_precision == null || !String(r.date_precision).trim() ? null : String(r.date_precision).trim();
    const validFrom = r.valid_from == null ? null : String(r.valid_from);
    const validThrough = r.valid_through == null ? null : String(r.valid_through);
    const conflict = Boolean(r.conflict);

    if (rkey) touchedRelationshipKeys.add(rkey);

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

  return { parentsRaw, subsidiariesRaw, otherRelRaw, touchedRelationshipKeys, publishableRelKeys };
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
  warnings: string[]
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

  const epRows = await readPublishableTableRows(manifest, 'relationship_episodes', { ...options, warnings });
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
