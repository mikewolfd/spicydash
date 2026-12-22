import type {
  InsightDashboard,
  LiveActivityItem,
  LiveArchetypeDossier,
} from '../../types/entities.ts';
import type { CivicDestination, EntityArchetypeId } from '../../types/navigation.ts';
import type { ComparisonChartSection } from '../../types/visualizations.ts';
import { parseDistrictCode } from '../../utils/districtParser.ts';
import { findAgencyRecord } from '../../utils/federalAgencyMatching.ts';
import { isPlaceholderEntityKey } from '../../utils/civicPrimitives.ts';
import { archetypeForOrgKind } from '../graph/graphIndexBuilders.ts';
import type { MultiCatalogDataCache, OrgEntityMeta } from '../graph/graphTypes.ts';

export type LinkValidationIndex = Pick<
  MultiCatalogDataCache,
  | 'agencies'
  | 'agencyByOrg'
  | 'orgMetaById'
  | 'orgIdByExternalId'
  | 'committees'
  | 'committeeOrgIdByCode'
  | 'atlas'
> &
  Partial<Pick<MultiCatalogDataCache, 'people' | 'edgeCountByEntityId'>>;

function resolveValidatedOrg(
  data: LinkValidationIndex,
  org: OrgEntityMeta,
  label?: string
): CivicDestination {
  const linkedAgency = data.agencyByOrg.get(org.orgId);
  if (linkedAgency) {
    return {
      kind: 'archetype',
      archetype: 'federal-agency',
      key: linkedAgency.resource_iri,
      ...(label ? { label } : {}),
    };
  }
  if (org.orgKind === 'federal_agency') {
    // Unmapped federal_agency rows (CISA, MMA) without a data.agencies record have no valid profile URL.
    return { kind: 'none' };
  }
  if (org.orgKind === 'congressional_committee') {
    return {
      kind: 'archetype',
      archetype: 'congressional-committee',
      key: org.committeeSystemCode || org.orgId,
      ...(label ? { label } : {}),
    };
  }
  const canonicalArchetype = archetypeForOrgKind(org.orgKind, false);
  return {
    kind: 'archetype',
    archetype: canonicalArchetype,
    key: org.orgId,
    ...(label ? { label } : {}),
  };
}

/**
 * Central server-side link validator (CL-IA-1 IA-14).
 * Ensures no emitted `{ kind: 'archetype', ... }` link points to a missing record or wrong class:
 *   - Reroutes known org:* records (e.g. committee/court IDs mistakenly tagged as federal-agency).
 *   - Returns { kind: 'none' } (plain text) for unindexed agency codes (e.g. DO, OAR) or
 *     unmapped atlas labels (e.g. Trade, Budget and appropriations).
 */
export function validateArchetypeDestination(
  data: LinkValidationIndex,
  archetype: EntityArchetypeId,
  rawKey: string,
  label?: string
): CivicDestination {
  const key = rawKey.trim();
  if (!key || isPlaceholderEntityKey(key)) {
    return { kind: 'none' };
  }
  const lower = key.toLowerCase();
  const isOrgId = lower.startsWith('org:');

  if (archetype === 'federal-agency') {
    const byOrg = data.agencyByOrg.get(key);
    if (byOrg) {
      return {
        kind: 'archetype',
        archetype: 'federal-agency',
        key: byOrg.resource_iri,
        ...(label ? { label } : {}),
      };
    }
    const org = data.orgMetaById.get(key);
    if (org) {
      return resolveValidatedOrg(data, org, label);
    }
    const agency = findAgencyRecord(data.agencies, key);
    if (agency) {
      return {
        kind: 'archetype',
        archetype: 'federal-agency',
        key: agency.resource_iri,
        ...(label ? { label } : {}),
      };
    }
    return { kind: 'none' };
  }

  if (archetype === 'atlas-concept') {
    const hits = data.atlas.exact(key);
    if (hits.length > 0) {
      return {
        kind: 'archetype',
        archetype: 'atlas-concept',
        key,
        ...(label ? { label } : {}),
      };
    }
    return { kind: 'none' };
  }

  if (archetype === 'congressional-committee') {
    const cmte = data.committees.lookup(key);
    if (cmte) {
      return {
        kind: 'archetype',
        archetype: 'congressional-committee',
        key: data.committees.keyFor(cmte),
        ...(label ? { label } : {}),
      };
    }
    const mappedOrgId = data.committeeOrgIdByCode.get(lower);
    if (mappedOrgId) {
      return {
        kind: 'archetype',
        archetype: 'congressional-committee',
        key: lower,
        ...(label ? { label } : {}),
      };
    }
    const org = data.orgMetaById.get(key);
    if (org) {
      return resolveValidatedOrg(data, org, label);
    }
    return { kind: 'none' };
  }

  if (
    archetype === 'court' ||
    archetype === 'corporate-family' ||
    archetype === 'pac-committee' ||
    archetype === 'hospital-research' ||
    archetype === 'nonprofit-527'
  ) {
    const org =
      data.orgMetaById.get(key) ??
      (() => {
        const ext = data.orgIdByExternalId.get(lower);
        return ext ? data.orgMetaById.get(ext) : undefined;
      })();
    if (org) {
      return resolveValidatedOrg(data, org, label);
    }
    if (isOrgId) {
      return { kind: 'none' };
    }
    return {
      kind: 'archetype',
      archetype,
      key,
      ...(label ? { label } : {}),
    };
  }

  if (archetype === 'place-district') {
    const parsed = parseDistrictCode(key);
    if (!parsed) {
      return { kind: 'none' };
    }
    const normalizedKey = parsed.districtPadded
      ? `${parsed.stateAbbr}-${parsed.districtPadded}`
      : parsed.stateAbbr;
    return {
      kind: 'archetype',
      archetype: 'place-district',
      key: normalizedKey,
      ...(label ? { label } : {}),
    };
  }

  if (
    (archetype === 'lobbyist-witness' ||
      archetype === 'executive-official' ||
      archetype === 'corporate-insider' ||
      archetype === 'member-of-congress' ||
      archetype === 'federal-judge') &&
    lower.startsWith('person:')
  ) {
    if (data.people) {
      const exists =
        data.people.byId.has(lower) ||
        data.people.byExternal.has(lower) ||
        (data.edgeCountByEntityId?.get(key) ?? 0) > 0 ||
        (data.edgeCountByEntityId?.get(lower) ?? 0) > 0;
      if (!exists) {
        return { kind: 'none' };
      }
    }
    return {
      kind: 'archetype',
      archetype,
      key: lower,
      ...(label ? { label } : {}),
    };
  }

  return {
    kind: 'archetype',
    archetype,
    key,
    ...(label ? { label } : {}),
  };
}

export function validateCivicDestination(
  data: LinkValidationIndex,
  dest: CivicDestination | undefined
): CivicDestination | undefined {
  if (!dest || dest.kind !== 'archetype') return dest;
  return validateArchetypeDestination(data, dest.archetype, dest.key, dest.label);
}

export function validateCellDestinations(
  data: LinkValidationIndex,
  cellDestinations: Record<string, CivicDestination> | undefined
): Record<string, CivicDestination> | undefined {
  if (!cellDestinations) return undefined;
  const out: Record<string, CivicDestination> = {};
  for (const [colKey, dest] of Object.entries(cellDestinations)) {
    const validated = validateCivicDestination(data, dest);
    if (validated && validated.kind !== 'none') {
      out[colKey] = validated;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function validateImplicitCellTextDestination(
  data: LinkValidationIndex,
  rawVal: string
): CivicDestination | undefined {
  const val = rawVal.trim();
  if (!val) return undefined;
  if (/^person:[0-9a-f]{8,}$/i.test(val)) {
    return validateArchetypeDestination(data, 'lobbyist-witness', val);
  }
  if (/^org:[0-9a-f]{8,}$/i.test(val)) {
    return validateArchetypeDestination(data, 'corporate-family', val);
  }
  if (val.startsWith('urn:ref:federal-register-agency:')) {
    return validateArchetypeDestination(data, 'federal-agency', val);
  }
  if (val.startsWith('urn:ref:atlas-')) {
    return validateArchetypeDestination(data, 'atlas-concept', val);
  }
  return undefined;
}

/**
 * Validates explicit cellDestinations AND ensures any cell whose raw text looks like an
 * internal entity ID (`person:...`, `org:...`, `urn:ref:...`) cannot be auto-linked on the
 * client when that record does not exist in the directory (emitting `{ kind: 'none' }`).
 */
export function validateRowCellDestinations(
  data: LinkValidationIndex,
  cells: Record<string, string> | undefined,
  cellDestinations: Record<string, CivicDestination> | undefined
): Record<string, CivicDestination> | undefined {
  const out: Record<string, CivicDestination> = {};
  if (cellDestinations) {
    for (const [colKey, dest] of Object.entries(cellDestinations)) {
      if (dest.kind === 'none') {
        out[colKey] = dest;
        continue;
      }
      const validated = validateCivicDestination(data, dest);
      if (validated && validated.kind !== 'none') {
        out[colKey] = validated;
      }
    }
  }
  if (cells) {
    for (const [colKey, rawVal] of Object.entries(cells)) {
      if (out[colKey]) continue;
      const implicit = validateImplicitCellTextDestination(data, rawVal);
      if (implicit) {
        out[colKey] = implicit;
      }
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function validateDossierDestinations(
  data: LinkValidationIndex,
  dossier: LiveArchetypeDossier
): LiveArchetypeDossier {
  if (dossier.notFound) return dossier;

  let tablesChanged = false;
  const tables = dossier.tables.map((table) => {
    let rowsChanged = false;
    const rows = table.rows.map((row) => {
      const nextCells = validateRowCellDestinations(data, row.cells, row.cellDestinations);
      const nextRowDest = row.rowDestination
        ? validateCivicDestination(data, row.rowDestination)
        : undefined;
      const cellChanged =
        (row.cellDestinations !== undefined || nextCells !== undefined) &&
        JSON.stringify(row.cellDestinations) !== JSON.stringify(nextCells);
      const rowDestChanged =
        row.rowDestination !== undefined &&
        JSON.stringify(row.rowDestination) !== JSON.stringify(nextRowDest);
      if (!cellChanged && !rowDestChanged) return row;
      rowsChanged = true;
      return {
        ...row,
        cellDestinations: nextCells,
        ...(row.rowDestination !== undefined
          ? { rowDestination: nextRowDest && nextRowDest.kind !== 'none' ? nextRowDest : undefined }
          : {}),
      };
    });
    if (!rowsChanged) return table;
    tablesChanged = true;
    return { ...table, rows };
  });

  if (!tablesChanged) return dossier;
  return { ...dossier, tables };
}

function stripDeadDest(
  data: LinkValidationIndex,
  dest: CivicDestination | undefined
): CivicDestination | undefined {
  if (!dest) return undefined;
  const validated = validateCivicDestination(data, dest);
  return validated && validated.kind !== 'none' ? validated : undefined;
}

export function validateInsightDestinations(
  data: LinkValidationIndex,
  insight: InsightDashboard
): InsightDashboard {
  const tables = insight.tables.map((table) => ({
    ...table,
    rows: table.rows.map((row) => ({
      ...row,
      cellDestinations: validateRowCellDestinations(data, row.cells, row.cellDestinations),
      rowDestination: stripDeadDest(data, row.rowDestination),
    })),
  }));

  const withLivePoints = (chart: ComparisonChartSection): ComparisonChartSection => ({
    ...chart,
    points: chart.points.map((pt) =>
      pt.destination ? { ...pt, destination: stripDeadDest(data, pt.destination) } : pt
    ),
  });

  const moneyItems = insight.moneyItems?.map((item) =>
    item.destination ? { ...item, destination: stripDeadDest(data, item.destination) } : item
  );

  return {
    ...insight,
    tables,
    comparisonChart: withLivePoints(insight.comparisonChart),
    ...(insight.supportingCharts
      ? { supportingCharts: insight.supportingCharts.map(withLivePoints) }
      : {}),
    ...(moneyItems ? { moneyItems } : {}),
  };
}

export function validateActivityDestinations(
  data: LinkValidationIndex,
  items: LiveActivityItem[]
): LiveActivityItem[] {
  return items.map((item) => {
    if (!item.targetArchetype || !item.targetKey) return item;
    const validated = validateArchetypeDestination(data, item.targetArchetype, item.targetKey);
    if (!validated || validated.kind !== 'archetype') {
      return { ...item, targetArchetype: undefined, targetKey: undefined };
    }
    if (validated.archetype === item.targetArchetype && validated.key === item.targetKey) {
      return item;
    }
    return { ...item, targetArchetype: validated.archetype, targetKey: validated.key };
  });
}

