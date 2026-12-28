import { safeRecordTree } from './publicRecords.ts';
/** The parts of a name's page that come straight from the entities tables. */
import {
  AUDIENCE_REQUIRED_TABLES,
  CROSSWALK_SYSTEM_META,
  EVIDENCE_GRADE_ORDER,
  MENTION_SOURCE_SYSTEMS,
  ORG_CROSSWALK_COLUMN_SYSTEMS,
  PERSON_CROSSWALK_COLUMN_SYSTEMS,
} from '../../data/spicyEntitiesMeta.ts';
import type {
  ClientRequestOptions,
  CrosswalkChip,
  DossierJudgement,
  DossierLabel,
  DossierLifecycleEvent,
  EvidenceGrade,
  PublicationPartPin,
  PublicationV2Manifest,
  SpicyEntityKind,
} from '../../types/spicyEntities.ts';
import {
  isSmallPart,
  keepPublishable,
  openPart,
  readBoundedMatchingParquetRows,
  readRowsOfEntity,
  type KeyLookupSpec,
  type TableRow,
} from './tableReads.ts';
import {
  ARCHIVE_KEY_RE,
  entityKindFromId,
  isNonNegSafeInt,
  isRangeFallbackError,
  isValidEntityId,
  MAX_PARQUET_BYTES,
  MAX_TABLE_PARQUET_BYTES,
  openRangeParquet,
  parseEvidenceLocator,
  readVerifiedParquet,
} from './transport.ts';

const ID_COLUMNS: Record<SpicyEntityKind, readonly string[]> = {
  organization: ['entity_id', 'org_id'],
  person: ['entity_id', 'person_id'],
  government_unit: ['entity_id', 'gov_unit_id'],
};

export const trimmedText = (value: unknown): string | null => (value == null ? null : String(value).trim() || null);

const ofKind = (kind: SpicyEntityKind) => ({ partitionValues }: PublicationPartPin): boolean =>
  !partitionValues.entity_kind || partitionValues.entity_kind === kind;

export function appendPublishableRows(
  rows: readonly TableRow[],
  requireAudience: boolean,
  out: TableRow[]
): void {
  for (const row of rows) {
    if (!safeRecordTree(row)) continue;
    if (requireAudience || Object.hasOwn(row, 'audience')) {
      if (row.audience !== 'publishable') continue;
    }
    out.push(row);
  }
}

export async function readPublishableTableRows(
  manifest: PublicationV2Manifest,
  tableName: string,
  options: ClientRequestOptions & {
    columns?: string[];
    partFilter?: (part: PublicationPartPin) => boolean;
    keyLookup?: KeyLookupSpec;
    maxMatchingRowGroups?: number;
    maxRangeBudgetBytes?: number;
    warnings?: string[];
  } = {}
): Promise<TableRow[]> {
  const table = manifest.tables[tableName];
  if (!table) return [];
  const maxBytes = Math.min(options.maxParquetBytes ?? MAX_PARQUET_BYTES, MAX_PARQUET_BYTES);
  const requireAudience = AUDIENCE_REQUIRED_TABLES.has(tableName);
  const out: TableRow[] = [];
  const requestedColumns = options.columns
    ? Array.from(new Set([...options.columns, 'audience', 'status', 'withdrawn', 'visibility_rank', 'attr_group_id', ...(options.keyLookup?.columns ?? [])]))
    : undefined;

  for (const part of table.parts) {
    if (options.partFilter && !options.partFilter(part)) continue;
    if (part.bytes > maxBytes) {
      if (options.keyLookup && part.bytes <= MAX_TABLE_PARQUET_BYTES) {
        try {
          const rangeRes = await readBoundedMatchingParquetRows(part, manifest.origin, {
            ...options,
            columns: requestedColumns,
            keyLookup: options.keyLookup,
            maxMatchingRowGroups: options.maxMatchingRowGroups,
            maxRangeBudgetBytes: options.maxRangeBudgetBytes,
            label: `${tableName}/${part.partId}(range)`,
          });
          if (rangeRes.status === 'ok') {
            appendPublishableRows(rangeRes.rows, requireAudience, out);
            continue;
          }
        } catch (err) {
          if (!isRangeFallbackError(err, options.signal)) throw err;
          // Expected: Range unavailable (200/416), budget cap reached, or transient Range fetch failure.
        }
      }
      options.warnings?.push(
        `Skipped ${tableName}/${part.partId} (${(part.bytes / (1024 * 1024)).toFixed(1)} MiB exceeds browser shard cap).`
      );
      continue;
    }
    const decoded = await readVerifiedParquet(part, manifest.origin, {
      ...options,
      columns: requestedColumns,
      label: `${tableName}/${part.partId}`,
    });
    appendPublishableRows(decoded.rows, requireAudience, out);
  }
  return out;
}

export interface ResolutionOutcome {
  resolvedId: string;
  redirectedFrom: Set<string>;
  redirectReason: string | null;
  splitSuccessors: string[];
  resolutionStatus: 'canonical' | 'redirected' | 'split' | 'not_found';
}

export async function followMerge(
  manifest: PublicationV2Manifest,
  requestedId: string,
  options: ClientRequestOptions
): Promise<ResolutionOutcome> {
  const parts = manifest.tables.entity_redirects?.parts ?? [];
  const files = await Promise.all(parts.map((part) => openPart(manifest, 'entity_redirects', part, options)));
  const find = async (column: string, id: string) =>
    (await Promise.all(files.map((file) => file.find(column, [id])))).flat();
  const merged = (await find('superseded_id', requestedId)).find((row) => {
    const current = trimmedText(row.current_id);
    return current !== null && isValidEntityId(current) && current !== requestedId;
  });
  const resolvedId = trimmedText(merged?.current_id) ?? requestedId;
  const redirectedFrom = new Set(merged ? [requestedId] : []);
  for (const row of await find('current_id', resolvedId)) {
    const earlier = trimmedText(row.superseded_id);
    if (earlier && isValidEntityId(earlier) && earlier !== resolvedId) redirectedFrom.add(earlier);
  }
  return {
    resolvedId,
    redirectedFrom,
    redirectReason: merged ? trimmedText(merged.reason) ?? 'superseded' : null,
    splitSuccessors: [],
    resolutionStatus: merged ? 'redirected' : 'canonical',
  };
}

/** What became of an ID that has no page of its own, for IDs that the short list of merges does not have. */
export async function lookUpMissingEntity(
  manifest: PublicationV2Manifest,
  earlier: ResolutionOutcome,
  options: ClientRequestOptions
): Promise<ResolutionOutcome> {
  const { resolvedId } = earlier;
  const kind = entityKindFromId(resolvedId) === 'government_unit' ? 'gov_unit' : entityKindFromId(resolvedId);
  const [row] = await readRowsOfEntity(
    manifest,
    'entity_resolution',
    resolvedId,
    ['entity_id'],
    options,
    ({ partitionValues }) => !partitionValues.entity_kind || partitionValues.entity_kind === kind
  );
  const status = String(row?.resolution_status ?? '').toLowerCase();
  if (status === 'redirected') {
    const current = trimmedText(row.current_entity_id ?? row.current_id);
    if (current && isValidEntityId(current) && current !== resolvedId) {
      return {
        ...earlier,
        resolvedId: current,
        redirectedFrom: new Set([...earlier.redirectedFrom, resolvedId]),
        redirectReason: trimmedText(row.reason) ?? 'superseded',
        resolutionStatus: 'redirected',
      };
    }
  }
  if (status === 'split') {
    const raw = row.current_successor_entity_ids ?? row.successor_entity_ids ?? row.split_successors;
    const successors = Array.isArray(raw) ? raw.map(String) : String(raw ?? '').split(/[\s,|]+/);
    return { ...earlier, splitSuccessors: successors.filter(isValidEntityId), resolutionStatus: 'split' };
  }
  return { ...earlier, resolutionStatus: 'not_found' };
}

function parseEvidenceGrade(raw: unknown): EvidenceGrade | null {
  if (typeof raw !== 'string') return null;
  const norm = raw.trim().toUpperCase();
  if (norm === 'E1' || norm === 'E2' || norm === 'E3' || norm === 'E4' || norm === 'E5') {
    return norm;
  }
  return null;
}

const chipKeyOf = (system: string, idValue: string): string => [system, idValue].join('|');

function addCrosswalkChip(
  chips: Map<string, CrosswalkChip>,
  system: string,
  value: string,
  extra: { isPrimary?: boolean; validFrom?: string | null; validThrough?: string | null } = {}
): void {
  const cleanSystem = system.trim().toLowerCase();
  const cleanValue = value.trim();
  if (!cleanSystem || !cleanValue) return;
  const key = chipKeyOf(cleanSystem, cleanValue);
  const known = chips.get(key);
  const meta = CROSSWALK_SYSTEM_META[cleanSystem];
  chips.set(key, {
    system: cleanSystem,
    label: meta?.label ?? cleanSystem.toUpperCase(),
    value: cleanValue,
    href: meta?.url ? meta.url(cleanValue) : undefined,
    isPrimary: known?.isPrimary || extra.isPrimary,
    validFrom: known?.validFrom ?? extra.validFrom,
    validThrough: known?.validThrough ?? extra.validThrough,
  });
}

function appendWideCrosswalkRows(
  rows: readonly TableRow[],
  columnMap: Readonly<Record<string, string>>,
  chips: Map<string, CrosswalkChip>
): void {
  for (const row of rows) {
    for (const [col, system] of Object.entries(columnMap)) {
      const raw = row[col];
      if (raw == null) continue;
      if (Array.isArray(raw)) {
        for (const item of raw) {
          const text = trimmedText(item);
          if (text) addCrosswalkChip(chips, system, text);
        }
      } else {
        const text = trimmedText(raw);
        if (text) addCrosswalkChip(chips, system, text);
      }
    }
  }
}

export async function readCrosswalk(
  manifest: PublicationV2Manifest,
  entityId: string,
  kind: SpicyEntityKind,
  options: ClientRequestOptions
): Promise<CrosswalkChip[]> {
  const chips = new Map<string, CrosswalkChip>();
  const table = kind === 'government_unit' ? 'government_unit_codes' : 'entity_identifiers';
  const rows = await readRowsOfEntity(manifest, table, entityId, ID_COLUMNS[kind], options, ofKind(kind));
  for (const row of rows) {
    const system = trimmedText(row.scheme ?? row.source_system)?.toLowerCase();
    const value = trimmedText(row.identifier_value ?? row.source_identifier ?? row.identifier ?? row.code);
    if (!system || !value) continue;
    addCrosswalkChip(chips, system, value, {
      isPrimary: Boolean(row.is_primary),
      validFrom: trimmedText(row.valid_from),
      validThrough: trimmedText(row.valid_through),
    });
  }
  if (!manifest.tables.entities && chips.size === 0 && kind !== 'government_unit') {
    const wideTable = kind === 'person' ? 'person_crosswalk' : 'organization_crosswalk';
    if (manifest.tables[wideTable]) {
      const wideRows = await readRowsOfEntity(manifest, wideTable, entityId, ID_COLUMNS[kind], options);
      appendWideCrosswalkRows(
        wideRows,
        kind === 'person' ? PERSON_CROSSWALK_COLUMN_SYSTEMS : ORG_CROSSWALK_COLUMN_SYSTEMS,
        chips
      );
    }
  }
  return [...chips.values()];
}

const JUDGEMENT_SIDES = [
  ['left_source_system', 'left_source_identifier'],
  ['right_source_system', 'right_source_identifier'],
] as const;

/** Rows that match any of these ID numbers. The table is sorted by the left one only, so this scans both columns of IDs. */
async function readJudgementRows(
  manifest: PublicationV2Manifest,
  keys: ReadonlySet<string>,
  kind: SpicyEntityKind,
  options: ClientRequestOptions
): Promise<TableRow[]> {
  const isMatch = (system: unknown, value: unknown) =>
    keys.has(chipKeyOf(String(system ?? '').trim().toLowerCase(), String(value ?? '').trim()));
  const parts = (manifest.tables.entity_judgements?.parts ?? []).filter(ofKind(kind));
  const found = await Promise.all(
    parts.map(async (part): Promise<TableRow[]> => {
      const label = `entity_judgements/${part.partId}`;
      if (isSmallPart(part, options)) {
        const { rows } = await readVerifiedParquet(part, manifest.origin, { ...options, label });
        return rows.filter((row) => JUDGEMENT_SIDES.some(([system, value]) => isMatch(row[system], row[value])));
      }
      const file = await openRangeParquet(part, manifest.origin, { ...options, label });
      const columns = new Map<string, unknown[]>(JUDGEMENT_SIDES.flat().map((name) => [name, new Array(part.rows)]));
      await file.readRuns([...columns.keys()], { rowStart: 0, rowEnd: part.rows }, (name, values, rowStart) => {
        const column = columns.get(name)!;
        for (let i = 0; i < values.length; i++) column[rowStart + i] = values[i];
      });
      const matches: Promise<TableRow | undefined>[] = [];
      for (let row = 0; row < part.rows; row++) {
        if (JUDGEMENT_SIDES.some(([system, value]) => isMatch(columns.get(system)![row], columns.get(value)![row]))) {
          matches.push(file.readRow(row));
        }
      }
      return (await Promise.all(matches)).filter((row) => row !== undefined);
    })
  );
  return keepPublishable('entity_judgements', found.flat());
}

/** How the ID numbers of a name were matched, and the numbers with the grade of their best match. */
export async function loadEntityJudgements(
  manifest: PublicationV2Manifest,
  entityId: string,
  crosswalk: readonly CrosswalkChip[],
  options: ClientRequestOptions = {}
): Promise<{ judgements: DossierJudgement[]; crosswalk: CrosswalkChip[] }> {
  const entityKind = entityKindFromId(entityId);
  const chipByKey = new Map(crosswalk.map((chip) => [chipKeyOf(chip.system, chip.value), { ...chip }]));
  const rows = entityKind === 'government_unit' ? [] : await readJudgementRows(manifest, new Set(chipByKey.keys()), entityKind, options);
  const judgements: DossierJudgement[] = [];
  const seenJudgements = new Set<string>();

  for (const r of rows) {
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

    for (const key of [chipKeyOf(lSys, lVal), chipKeyOf(rSys, rVal)]) {
      const chip = chipByKey.get(key);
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
  return { judgements, crosswalk: [...chipByKey.values()] };
}

export async function readLifecycleEvents(
  manifest: PublicationV2Manifest,
  entityId: string,
  entityKind: SpicyEntityKind,
  /** Undefined for a name that is not in the public data, which is then left out. */
  nameOf: (relatedId: string) => Promise<string | undefined>,
  options: ClientRequestOptions
): Promise<DossierLifecycleEvent[]> {
  const table = entityKind === 'government_unit' ? 'government_unit_events' : 'entity_lifecycle_events';
  const evRows = await readRowsOfEntity(manifest, table, entityId, ID_COLUMNS[entityKind], options);
  const lifecycleEvents: DossierLifecycleEvent[] = [];
  const seenEvents = new Set<string>();

  for (let idx = 0; idx < evRows.length; idx++) {
    const r = evRows[idx];
    const eventKind = String(r.event_kind ?? '').trim();
    if (!eventKind) continue;
    const effectiveOn =
      r.effective_on == null || !String(r.effective_on).trim() ? null : String(r.effective_on).trim();
    const eventId = String(r.event_id ?? '').trim() || `${entityId}:${eventKind}:${effectiveOn ?? idx}`;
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
      const name = await nameOf(candRelated);
      if (name !== undefined) {
        relatedEntityId = candRelated;
        relatedEntityName = name;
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

/** Every name that the records use for one entity, the official one last. */
export async function readEntityLabels(
  manifest: PublicationV2Manifest,
  entityId: string,
  kind: SpicyEntityKind,
  options: ClientRequestOptions
): Promise<DossierLabel[]> {
  const labelRows = await readRowsOfEntity(manifest, 'entity_labels', entityId, ID_COLUMNS[kind], options, ofKind(kind));
  const labels: DossierLabel[] = [];
  const seenLabels = new Set<string>();
  const kindOrder: Record<string, number> = { former: 0, dba: 1, short: 2, alias: 3, canonical: 4 };

  for (const r of labelRows) {
    const labelKind =
      r.label_kind == null || !String(r.label_kind).trim() ? null : String(r.label_kind).trim().toLowerCase();
    if (labelKind === 'matching_alias') continue;
    const lbl = String(r.label ?? r.name ?? '').trim();
    if (!lbl) continue;
    const tenureRaw = typeof r.tenure === 'bigint' ? Number(r.tenure) : r.tenure;
    const tenure = isNonNegSafeInt(tenureRaw) ? tenureRaw : null;
    const validFrom = r.valid_from == null || !String(r.valid_from).trim() ? null : String(r.valid_from).trim();
    const validThrough =
      r.valid_through == null || !String(r.valid_through).trim() ? null : String(r.valid_through).trim();
    const dedupeKey = `${labelKind ?? ''}|${lbl}|${tenure ?? ''}|${validFrom ?? ''}|${validThrough ?? ''}`;
    if (seenLabels.has(dedupeKey)) continue;
    seenLabels.add(dedupeKey);
    labels.push({ label: lbl, kind: labelKind, tenure, validFrom, validThrough });
  }

  labels.sort(
    (a, b) =>
      (kindOrder[a.kind ?? ''] ?? 9) - (kindOrder[b.kind ?? ''] ?? 9) ||
      (a.validFrom ?? '').localeCompare(b.validFrom ?? '') ||
      a.label.localeCompare(b.label)
  );
  return labels;
}
