import type {
  InsightDashboard,
  LiveActivityItem,
  LiveArchetypeDossier,
} from '../../types/entities.ts';
import type { CivicDestination, EntityArchetypeId } from '../../types/navigation.ts';
import type { ComparisonChartSection } from '../../types/visualizations.ts';
import { fromDefinitions } from '../../data/recordDefinitions.ts';
import { parseDistrictCode } from '../../utils/districtParser.ts';
import {
  findAgencyRecord,
  matchesExternalAgencyName,
} from '../../utils/federalAgencyMatching.ts';
import { isPlaceholderEntityKey } from '../../utils/civicPrimitives.ts';
import { archetypeForOrgKind } from '../graph/graphIndexBuilders.ts';
import type {
  MultiCatalogDataCache,
  OrgEntityMeta,
  RefspecAgencyRow,
} from '../graph/graphTypes.ts';
import type { LinkLists } from '../graph/recordDirectory.ts';
import { linkTo } from './dossierHelpers.ts';
import { resolveExactEntityId } from './exactEntityIds.ts';

export type LinkValidationIndex = Pick<
  MultiCatalogDataCache,
  | 'agencies'
  | 'agencyByOrg'
  | 'orgMetaById'
  | 'orgIdByExternalId'
  | 'committees'
  | 'committeeOrgIdByCode'
  | 'topicSlugFor'
> & { atlas: Pick<MultiCatalogDataCache['atlas'], 'exact'> } &
  Partial<
    Pick<
      MultiCatalogDataCache,
      'people' | 'edgeCountByEntityId' | 'externalEntityIdMap'
    >
  > & LinkLists & {
    /** Bioguide IDs of every member in the directory, in lower case. */
    memberIds?: ReadonlySet<string>;
    /** Codes of the courts that have connections, in lower case. */
    courtIds?: ReadonlySet<string>;
  };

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

const NO_LINK: CivicDestination = { kind: 'none' };

/** Same words in any order: "Administration for Children and Families" is one agency's two spellings. */
function hasSameAgencyWords(a: string, b: string): boolean {
  const words = (name: string): string =>
    Array.from(
      new Set(
        name
          .toLowerCase()
          .replace(/\bu\.?s\.?(?=\s|$)|\bunited states\b/g, ' ')
          .split(/[^a-z0-9]+/)
          .filter((word) => word && !['of', 'the', 'for', 'and'].includes(word))
      )
    )
      .sort()
      .join(' ');
  return words(a) !== '' && words(a) === words(b);
}

/** "regulations.gov:FAA", for a code that is known to come from there, where each belongs to one agency. */
const REGULATIONS_GOV_CODE = /^regulations\.gov:(.+)$/i;

/**
 * Finds the agency a key means. An agency code alone is proof only for a top-level agency:
 * offices inside departments reuse codes (OST is the Transportation Secretary's office in
 * rule records and the Special Trustee for American Indians in the directory), so a code
 * for one of those must come with the name the source published beside it.
 */
function findLinkedAgency(
  agencies: LinkValidationIndex['agencies'],
  key: string,
  publishedName?: string
): RefspecAgencyRow | undefined {
  const code = key.match(REGULATIONS_GOV_CODE)?.[1].toUpperCase();
  if (code) {
    const named = agencies.filter((candidate) => candidate.regulations_gov_codes.some((own) => own.toUpperCase() === code));
    return named.length === 1 ? named[0] : undefined;
  }
  const agency = findAgencyRecord(agencies, key);
  if (!agency) return undefined;
  const lower = key.toLowerCase();
  const isBareCode =
    agency.short_name.toLowerCase() === lower ||
    agency.regulations_gov_codes.some((code) => code.toLowerCase() === lower);
  const isUniqueId =
    agency.resource_iri.toLowerCase() === lower || agency.slug.toLowerCase() === lower;
  if (!isBareCode || isUniqueId || !agency.parent) return agency;

  const name = publishedName?.trim() ?? '';
  if (!name || name.toLowerCase() === lower) return undefined;
  if (
    matchesExternalAgencyName(name, '', agency.name) ||
    hasSameAgencyWords(name, agency.name)
  ) {
    return agency;
  }
  const named = findAgencyRecord(agencies, name);
  return named && matchesExternalAgencyName(name, '', named.name) ? named : undefined;
}

const POPULAR_ACT_KEYS = new WeakMap<object, Set<string>>();

const normalizeActKey = (raw: string): string =>
  raw.toLowerCase().replace(/§\s*/g, '').replace(/\s+/g, ' ').trim();

function isKnownPopularAct(
  acts: NonNullable<LinkValidationIndex['popularActs']>,
  key: string
): boolean {
  let keys = POPULAR_ACT_KEYS.get(acts);
  if (!keys) {
    keys = new Set(
      acts.flatMap((act) => [
        normalizeActKey(act.name),
        normalizeActKey(act.name_key),
        normalizeActKey(act.table3_key),
        act.usc_title ? normalizeActKey(`${act.usc_title} u.s.c. ${act.usc_section}`) : '',
      ])
    );
    keys.delete('');
    POPULAR_ACT_KEYS.set(acts, keys);
  }
  return keys.has(normalizeActKey(key));
}

/**
 * Record types whose tables are not in memory here. Their links are checked for the shape
 * of a real identifier only; a well-formed ID can still lead to a "not found" page.
 */
const ID_SHAPES: Partial<Record<EntityArchetypeId, RegExp>> = {
  'bill-diff': /^(?:pl-\d{3}-\d{1,3}|\d{1,3}-(?:hr|s|[hs]jres|[hs]conres|[hs]res)-\d+|(?:hr|s|[hs]jres|[hs]conres|[hs]res)\d+-\d{1,3})$/i,
  'federal-rule': /^(?:\d{4}-[a-z0-9]{2,4}|(?:[a-z]\d-)?\d{4}-\d{1,5})$/i,
  'court-case': /^\d{4}-\d{3}(?:-\d{2})?$/,
  'healthcare-provider': /^\d{10}$/,
  'executive-order': /^(?:(?:eo|executive order)[\s-]*)?(?:\d{4,5}|[a-z0-9]{1,2}-\d{4}-\d+|[a-z]?\d{1,4}-\d+)$/i,
  'hearing-video': /^\S+$/,
  'foreign-principal': /^\d{1,6}(?:::.+)?$/,
  'pac-committee': /^C\d{8}$/i,
  'nonprofit-527': /^\d{2}-?\d{7}$/,
  'hospital-research': /^\d{2}[0-9a-z]\d{3}$/i,
  ...fromDefinitions(({ keyShape }) => keyShape),
};

const ORGANIZATION_ARCHETYPES: ReadonlySet<EntityArchetypeId> = new Set([
  'court',
  'corporate-family',
  'pac-committee',
  'hospital-research',
  'nonprofit-527',
]);

const PERSON_ARCHETYPES: ReadonlySet<EntityArchetypeId> = new Set([
  'lobbyist-witness',
  'executive-official',
  'corporate-insider',
  'member-of-congress',
  'federal-judge',
]);

function validateOrganizationLink(
  data: LinkValidationIndex,
  archetype: EntityArchetypeId,
  key: string,
  label?: string
): CivicDestination {
  // Tax and hospital numbers open their own source tables, not the directory entry.
  const opensDirectory = archetype === 'court' || archetype === 'corporate-family';
  const org =
    data.orgMetaById.get(key) ??
    data.orgMetaById.get(data.orgIdByExternalId.get(key.toLowerCase()) ?? '') ??
    (opensDirectory
      ? data.orgMetaById.get(resolveExactEntityId(data, archetype, key) ?? '')
      : undefined);
  if (org) return resolveValidatedOrg(data, org, label);
  if (archetype === 'court' && data.courtIds?.has(key.toLowerCase())) return linkTo(archetype, key, label);
  return ID_SHAPES[archetype]?.test(key) ? linkTo(archetype, key, label) : NO_LINK;
}

function validatePersonLink(
  data: LinkValidationIndex,
  archetype: EntityArchetypeId,
  key: string,
  label?: string
): CivicDestination {
  const lower = key.toLowerCase();
  if (lower.startsWith('person:')) {
    const exists =
      !data.people ||
      data.people.byId.has(lower) ||
      (data.edgeCountByEntityId?.get(key) ?? 0) > 0 ||
      (data.edgeCountByEntityId?.get(lower) ?? 0) > 0;
    return exists ? linkTo(archetype, lower, label) : NO_LINK;
  }
  if (archetype === 'federal-judge') {
    // Court-history numbers come in two series and only one is in the directory. Judges
    // without one are linked by CourtListener number or address name ("john-l-kane-jr").
    return /^(?:courtlistener:)?\d+$|^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(lower) ? linkTo(archetype, key, label) : NO_LINK;
  }
  const isListedMember = archetype === 'member-of-congress' && data.memberIds?.has(lower);
  return isListedMember || resolveExactEntityId(data, archetype, key) ? linkTo(archetype, key, label) : NO_LINK;
}

/**
 * Central server-side link validator (CL-IA-1 IA-14). Turns a link into plain text
 * (`{ kind: 'none' }`) unless its key is an exact identifier:
 *   - Agencies, committees, organizations, people, topics and laws must exist in the loaded
 *     directory. Known `org:*` IDs filed under the wrong record type are rerouted.
 *   - Other record types are checked for the shape of their official ID (see `ID_SHAPES`).
 *   - Names are never accepted as identifiers for people or organizations.
 *
 * `publishedName` is the name the source printed next to an agency code; see `findLinkedAgency`.
 */
export function validateArchetypeDestination(
  data: LinkValidationIndex,
  archetype: EntityArchetypeId,
  rawKey: string,
  label?: string,
  publishedName?: string
): CivicDestination {
  const key = rawKey.trim();
  if (!key || isPlaceholderEntityKey(key)) return NO_LINK;

  if (archetype === 'federal-agency') {
    const org = data.orgMetaById.get(key);
    const agency =
      data.agencyByOrg.get(key) ??
      (org ? undefined : findLinkedAgency(data.agencies, key, publishedName));
    if (agency) return linkTo('federal-agency', agency.resource_iri, label);
    return org ? resolveValidatedOrg(data, org, label) : NO_LINK;
  }
  if (archetype === 'atlas-concept') {
    const listed = data.topicNames?.get(key.toLowerCase());
    if (listed === null || (listed === undefined && data.atlas.exact(key).length === 0)) return NO_LINK;
    const topicId = listed ?? data.topicSlugFor(key);
    return topicId ? { kind: 'topic', topicId, ...(label ? { label } : {}) } : linkTo(archetype, key, label);
  }
  if (archetype === 'congressional-committee') {
    const committee = data.committees.lookup(key);
    if (committee) return linkTo(archetype, data.committees.keyFor(committee), label);
    if (data.committeeOrgIdByCode.has(key.toLowerCase())) {
      return linkTo(archetype, key.toLowerCase(), label);
    }
    const org = data.orgMetaById.get(key);
    return org ? resolveValidatedOrg(data, org, label) : NO_LINK;
  }
  if (archetype === 'place-district') {
    const parsed = parseDistrictCode(key);
    if (!parsed) return NO_LINK;
    return linkTo(
      archetype,
      parsed.districtPadded ? `${parsed.stateAbbr}-${parsed.districtPadded}` : parsed.stateAbbr,
      label
    );
  }
  if (archetype === 'popular-act') {
    return data.popularActs && isKnownPopularAct(data.popularActs, key) ? linkTo(archetype, key, label) : NO_LINK;
  }
  if (ORGANIZATION_ARCHETYPES.has(archetype)) {
    return validateOrganizationLink(data, archetype, key, label);
  }
  if (PERSON_ARCHETYPES.has(archetype)) {
    return validatePersonLink(data, archetype, key, label);
  }
  return ID_SHAPES[archetype]?.test(key) ? linkTo(archetype, key, label) : NO_LINK;
}

export function validateCivicDestination(
  data: LinkValidationIndex,
  dest: CivicDestination | undefined,
  publishedName?: string
): CivicDestination | undefined {
  if (!dest || dest.kind !== 'archetype') return dest;
  return validateArchetypeDestination(data, dest.archetype, dest.key, dest.label, publishedName);
}

/** A record that a table links to. */
export interface LinkedRecord {
  archetype: EntityArchetypeId;
  key: string;
}

/** The record behind a cell whose text is an internal ID. */
function recordNamedBy(text: string): LinkedRecord | undefined {
  const key = text.trim();
  if (/^person:[0-9a-f]{8,}$/i.test(key)) return { archetype: 'lobbyist-witness', key };
  if (/^org:[0-9a-f]{8,}$/i.test(key)) return { archetype: 'corporate-family', key };
  if (key.startsWith('urn:ref:federal-register-agency:')) return { archetype: 'federal-agency', key };
  if (key.startsWith('urn:ref:atlas-')) return { archetype: 'atlas-concept', key };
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
      // The linked cell shows the name the source published for this code.
      const validated = validateCivicDestination(data, dest, cells?.[colKey]);
      if (validated && validated.kind !== 'none') {
        out[colKey] = validated;
      }
    }
  }
  if (cells) {
    for (const [colKey, rawVal] of Object.entries(cells)) {
      if (out[colKey]) continue;
      const named = recordNamedBy(rawVal);
      if (named) out[colKey] = validateArchetypeDestination(data, named.archetype, named.key);
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** The links to all other record types are checked by the shape of their number alone. */
const needsDirectory = (archetype: EntityArchetypeId): boolean =>
  ORGANIZATION_ARCHETYPES.has(archetype) || PERSON_ARCHETYPES.has(archetype) || archetype === 'popular-act' ||
  archetype === 'atlas-concept' || archetype === 'federal-agency' || archetype === 'congressional-committee';

/** Every record that a page names and that must exist before it can be a link. */
export function linkedRecords({ tables, identifiers }: Pick<LiveArchetypeDossier, 'tables' | 'identifiers'>): LinkedRecord[] {
  const records = new Map<string, LinkedRecord>();
  const add = ({ archetype, key }: LinkedRecord) => {
    if (needsDirectory(archetype)) records.set(`${archetype}/${key}`, { archetype, key });
  };
  for (const { destination } of identifiers) if (destination?.kind === 'archetype') add(destination);
  for (const row of tables.flatMap((table) => table.rows)) {
    for (const link of [row.rowDestination, ...Object.values(row.cellDestinations ?? {})]) {
      if (link?.kind === 'archetype') add(link);
    }
    for (const named of Object.values(row.cells).map(recordNamedBy)) if (named) add(named);
  }
  return [...records.values()];
}

/** The lists that settle the links to these records. */
export function listsForLinks(records: readonly LinkedRecord[]) {
  return {
    withTopicNames: records.some(({ archetype }) => archetype === 'atlas-concept'),
    withPopularActs: records.some(({ archetype }) => archetype === 'popular-act'),
  };
}

/**
 * Whether `lists`, a directory without any record's own entry, already tells if a link has a page.
 * An organization's number never settles it, because the directory can file that number under
 * another record type. Courts are the exception, since only courts have court codes.
 */
export function isSettledByLists(lists: LinkValidationIndex, { archetype, key }: LinkedRecord): boolean {
  if (archetype === 'court' && lists.courtIds?.has(key.toLowerCase())) return true;
  if (ORGANIZATION_ARCHETYPES.has(archetype)) return false;
  // No other file knows more laws, or more about a listed term.
  if (archetype === 'popular-act') return true;
  // The list of members is whole, and one old vote can name hundreds who are not on it.
  if (archetype === 'member-of-congress' && lists.memberIds && /^[a-z]\d{6}$/i.test(key)) return true;
  if (archetype === 'atlas-concept' && lists.topicNames?.has(key.toLowerCase())) return true;
  return validateArchetypeDestination(lists, archetype, key).kind !== 'none';
}

/** "ED" says little, so a code that leads to one agency is shown with its name: "Education Department (ED)". */
function nameAgencyCode(data: LinkValidationIndex, destination: CivicDestination, text: string): string {
  if (destination.kind !== 'archetype' || destination.key.toUpperCase() !== `REGULATIONS.GOV:${text.toUpperCase()}`) return text;
  const agency = findLinkedAgency(data.agencies, destination.key);
  return agency ? `${agency.name} (${text})` : text;
}

export function validateDossierDestinations(
  data: LinkValidationIndex,
  dossier: LiveArchetypeDossier
): LiveArchetypeDossier {
  if (dossier.notFound) return dossier;

  const identifiers = dossier.identifiers.map((identifier) => {
    const { destination, value } = identifier;
    // A page's own "none" stays, as in tables. Without it, the page would guess a link from the number.
    if (!destination || destination.kind === 'none') return identifier;
    return { ...identifier, value: nameAgencyCode(data, destination, value), destination: stripDeadDest(data, destination, value) };
  });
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

  return { ...dossier, identifiers, ...(tablesChanged ? { tables } : {}) };
}

function stripDeadDest(
  data: LinkValidationIndex,
  dest: CivicDestination | undefined,
  publishedName?: string
): CivicDestination | undefined {
  if (!dest) return undefined;
  const validated = validateCivicDestination(data, dest, publishedName);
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

  const validateChart = (chart: ComparisonChartSection): ComparisonChartSection => ({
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
    comparisonChart: validateChart(insight.comparisonChart),
    ...(insight.supportingCharts ? { supportingCharts: insight.supportingCharts.map(validateChart) } : {}),
    ...(moneyItems ? { moneyItems } : {}),
  };
}

export function validateActivityDestinations(
  data: LinkValidationIndex,
  items: LiveActivityItem[]
): LiveActivityItem[] {
  return items.map((rawItem) => {
    const { relatedRecord, ...rest } = rawItem;
    const related = relatedRecord && validateArchetypeDestination(data, relatedRecord.archetype, relatedRecord.key);
    const item: LiveActivityItem =
      relatedRecord && related?.kind === 'archetype'
        ? { ...rest, relatedRecord: { archetype: related.archetype, key: related.key, label: relatedRecord.label } }
        : rest;
    if (!item.targetArchetype || !item.targetKey) return item;
    const validated = validateArchetypeDestination(
      data,
      item.targetArchetype,
      item.targetKey,
      undefined,
      item.entityName
    );
    if (!validated || validated.kind !== 'archetype') {
      return { ...item, targetArchetype: undefined, targetKey: undefined };
    }
    if (validated.archetype === item.targetArchetype && validated.key === item.targetKey) {
      return item;
    }
    return { ...item, targetArchetype: validated.archetype, targetKey: validated.key };
  });
}

