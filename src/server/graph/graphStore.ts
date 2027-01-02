import { creditsOf, isPublicRecord, VISIBILITY_COLUMNS } from '../../utils/entities/publicRecords.ts';
import {
  CONGRESSIONAL_TECH_CATALOG_URL as CONGRESSIONAL_TECH_URL,
  REFSPEC_POINTER_URL,
  SPICYENTITIES_POINTER_URL,
  SPICYGOV_POINTER_URL,
} from '../../config/catalogUrls.ts';
import { BOARD_LINK_TYPES } from '../../data/connectionGroups.ts';
import type { FederationGraphPayload } from '../../types/catalog.ts';
import {
  asRawString as str,
  formatUtcShortDate,
} from '../../utils/civicPrimitives.ts';
import {
  DDK_FEDERATION_POINTER_URL,
  parseFederationRecordGraph,
} from '../../utils/federationGraph.ts';
import { oneRowPerSuccessor } from '../../utils/agencyChanges.ts';
import { createAtlas, schemeLabel } from '../../utils/graphKernel.ts';
import { isChamberOfCongress } from '../../utils/organizationNames.ts';
import {
  committeeIndex,
  DirectoryNames,
  indexPeople,
  isoDate,
  type CommitteeEntry,
} from '../directory.ts';
import { scanReleaseTable } from '../core/parquetSlice.ts';
import { logDegradedRead, warnNull } from '../logger.ts';
import { getTopicDirectory } from '../topicDirectory.ts';
import { loadCommitteeRoster, readCommitteeTitles } from './committeeTitles.ts';
import { congressionalDay } from '../../utils/congressCalendar.ts';
import { loadCongressRoster, mergeRoster, rosterDay } from './congressRoster.ts';
import { getCatalogManifest, type CatalogManifestCache } from '../manifestService.ts';
import {
  buildAgencyAndCommitteeNameMaps,
  buildCatalogStatuses,
  buildCompiledCsrGraphIndex,
  buildEnrichedWitnessDecisions,
  buildProjectedGraphEdges,
} from './graphIndexBuilders.ts';
import type {
  CongressionalChannelRow,
  MultiCatalogDataCache,
  OrgEntityMeta,
  RefspecAgencyRow,
  WitnessDecisionRow,
} from './graphTypes.ts';
import {
  GRAPH_CACHE_TTL_MS,
  GRAPH_RETRY_MS,
  parseGraphBool,
  parseGraphStringArray,
  readDefinitionExamples,
  readManifestParquet,
  readParquetFromUrl,
  readPublicRecords,
  safeFetchGraphJson,
} from './parquetLoaders.ts';
import {
  isRecordOrganization,
  readRecordConnections,
  type RecordConnections,
} from './recordScope.ts';
import { numbersOf, splitExternalId } from './recordDirectory.ts';
import { RefreshingSnapshot } from './refreshingSnapshot.ts';

async function fetchLiveFederationGraph(): Promise<FederationGraphPayload | null> {
  try {
    const pointer = (await safeFetchGraphJson(DDK_FEDERATION_POINTER_URL)) as {
      release_id?: string;
      federation?: { url?: string };
    };
    const fedUrl = pointer.federation?.url;
    if (!fedUrl) return null;

    const fedManifest = (await safeFetchGraphJson(fedUrl)) as {
      graph?: { url?: string };
    };
    const graphUrl = fedManifest.graph?.url;
    if (!graphUrl) return null;

    const recordGraph = await safeFetchGraphJson(graphUrl);
    return parseFederationRecordGraph(
      fedManifest,
      recordGraph,
      pointer.release_id || 'live'
    );
  } catch (err) {
    console.warn('[multi-catalog] Failed fetching DDK federation graph:', err);
    return null;
  }
}

async function scanOrganizationDirectoryTables(
  entitiesMan: CatalogManifestCache,
  agencies: RefspecAgencyRow[],
  asOf: string,
  edgeCountByEntityId: Map<string, number>,
  people: ReturnType<typeof indexPeople>,
  names: DirectoryNames,
  connections: RecordConnections,
  withheld: Set<string>
): Promise<{
  committeeOrgIdByCode: Map<string, string>;
  inactiveNames: Map<string, string>;
  orgMetaById: Map<string, OrgEntityMeta>;
  orgIdByExternalId: Map<string, string>;
  externalEntityIdMap: Map<string, string>;
  agencyOrg: Map<string, string>;
  agencyByOrg: Map<string, RefspecAgencyRow>;
}> {
  const committeeOrgIdByCode = new Map<string, string>();
  const committeeCodeByOrgId = new Map<string, string>();
  const inactiveNames = new Map<string, string>();
  const orgMetaById = new Map<string, OrgEntityMeta>();
  const orgIdByExternalId = new Map<string, string>();
  const externalEntityIdMap = new Map<string, string>();
  const agencyOrg = new Map<string, string>();
  const agencyByOrg = new Map<string, RefspecAgencyRow>();
  const bySlug = new Map(agencies.map((agency) => [agency.slug, agency]));

  const CROSSWALK_PERSON_SYSTEMS = new Set([
    'bioguide',
    'fjc',
    'fec_candidate',
    'courtlistener_person',
    'lda_lobbyist',
    'senate_nomination',
  ]);
  const CROSSWALK_ORG_SYSTEMS = new Set([
    'sam',
    'fec_committee',
    'ein',
    'sec',
    'fdic_cert',
    'house_committee',
    'federal_agencies',
    'federal_register_agency',
    'courtlistener_court',
    'pacer_pcl_court',
    'ipeds_unitid',
    'opeid',
  ]);

  await scanReleaseTable(
    entitiesMan,
    'organization_crosswalk',
    [
      'org_id',
      'canonical_name',
      'org_kind',
      'parent_org_id',
      'sec_cik',
      'uei',
      'ein',
      'fec_committee_id',
      'lda_registrant_id',
      'lda_client_id',
      'agency_code',
      'agency_id',
      'state',
      'status',
      'audience',
    ],
    (rows) => {
      for (const o of rows) {
        if (!isPublicRecord(o)) {
          withheld.add(str(o.org_id));
          continue;
        }
        if (o.audience !== 'publishable' || !isRecordOrganization(o, connections)) continue;
        const orgId = str(o.org_id);
        // One source adds the word to names that already end in it
        const canonicalName = str(o.canonical_name).replace(/\bSubcommittee Subcommittee\b/i, 'Subcommittee');
        const orgKind = str(o.org_kind);
        if (!orgId || !canonicalName) continue;
        if (o.status !== 'active') {
          inactiveNames.set(orgId, canonicalName);
          continue;
        }
        const agency = bySlug.get(str(o.agency_id));
        if (agency) {
          agencyOrg.set(agency.resource_iri, orgId);
          agencyByOrg.set(orgId, agency);
        }
        names.add(orgId, canonicalName);
        const secCik = str(o.sec_cik).trim();
        const uei = str(o.uei).trim();
        const ein = str(o.ein).trim();
        const fecCommitteeId = str(o.fec_committee_id).trim();
        const credits = creditsOf(o);
        orgMetaById.set(orgId, {
          ...(credits.length && { credits }),
          orgId,
          canonicalName: canonicalName || orgId,
          orgKind,
          parentOrgId: str(o.parent_org_id).trim(),
          secCik,
          uei,
          ein,
          fecCommitteeId,
          ldaRegistrantId: str(o.lda_registrant_id).trim(),
          ldaClientId: str(o.lda_client_id).trim(),
          agencyCode: str(o.agency_code).trim(),
          state: str(o.state).trim(),
          edgeCount: edgeCountByEntityId.get(orgId) ?? 0,
        });
      }
    },
    undefined, VISIBILITY_COLUMNS
  );

  await scanReleaseTable(
    entitiesMan,
    'entity_identifiers',
    ['entity_kind', 'source_system', 'source_identifier', 'person_id', 'org_id', 'valid_from', 'valid_through'],
    (rows) => {
      for (const row of rows) {
        if (!isPublicRecord(row)) continue;
        const kind = str(row.entity_kind);
        const sys = str(row.scheme ?? row.source_system).toLowerCase();
        const rawId = str(row.identifier_value ?? row.source_identifier).trim().toLowerCase();
        if (!rawId) continue;
        if (row.valid_from && isoDate(row.valid_from) > asOf) continue;
        if (row.valid_through && isoDate(row.valid_through) < asOf) continue;
        if (kind === 'person' && CROSSWALK_PERSON_SYSTEMS.has(sys)) {
          const pid = str(row.person_id).trim();
          if (people.byId.has(pid)) externalEntityIdMap.set(`${sys}:${rawId}`, pid);
          continue;
        }
        if (kind === 'organization') {
          const oid = str(row.org_id).trim();
          if (!orgMetaById.has(oid) && !inactiveNames.has(oid)) continue;
          if (CROSSWALK_ORG_SYSTEMS.has(sys)) {
            externalEntityIdMap.set(`${sys}:${rawId}`, oid);
          }
          if (sys === 'sam' || sys === 'sam_uei' || sys === 'uei') {
            const org = orgMetaById.get(oid);
            if (org && !org.uei) {
              org.uei = str(row.identifier_value ?? row.source_identifier).trim().toUpperCase();
            }
          }
          if (sys === 'house_committee') {
            committeeOrgIdByCode.set(rawId, oid);
            committeeCodeByOrgId.set(oid, rawId);
          }
        }
      }
    },
    undefined, [...VISIBILITY_COLUMNS, 'scheme', 'identifier_value']
  );

  for (const org of orgMetaById.values()) {
    org.committeeSystemCode = committeeCodeByOrgId.get(org.orgId);
    for (const externalId of numbersOf(org)) {
      const [system, value] = splitExternalId(externalId);
      if (system) externalEntityIdMap.set(externalId, org.orgId);
      else orgIdByExternalId.set(value, org.orgId);
    }
  }

  for (const person of people.byId.values()) {
    if (person.bioguide) {
      externalEntityIdMap.set(`bioguide:${person.bioguide.toLowerCase()}`, person.id);
    }
    if (person.candidate) {
      externalEntityIdMap.set(`fec_candidate:${person.candidate.toLowerCase()}`, person.id);
    }
  }

  await scanReleaseTable(
    entitiesMan,
    'entity_labels',
    ['entity_id', 'label', 'label_kind', 'valid_from', 'valid_through'],
    (rows) => names.addLabels(rows, asOf, (id) => orgMetaById.has(id) || people.byId.has(id))
  );

  return {
    committeeOrgIdByCode,
    inactiveNames,
    orgMetaById,
    orgIdByExternalId,
    externalEntityIdMap,
    agencyOrg,
    agencyByOrg,
  };
}

function normalizeCatalogReferenceRows(raw: {
  idDefRows: Record<string, unknown>[];
  aliasRows: Record<string, unknown>[];
  successorRows: Record<string, unknown>[];
  agencyEventRows: Record<string, unknown>[];
  popularActRows: Record<string, unknown>[];
  atlasSchemeRows: Record<string, unknown>[];
  atlasConceptRows: Record<string, unknown>[];
  atlasRelRows: Record<string, unknown>[];
  lifecycleRows: Record<string, unknown>[];
  redirectRows: Record<string, unknown>[];
  ctChannelRows: Record<string, unknown>[];
}) {
  const atlasSchemes = raw.atlasSchemeRows.map((r) => ({
    scheme: str(r.scheme),
    name: str(r.name).trim() || schemeLabel(str(r.scheme)),
  }));
  const atlasConcepts = raw.atlasConceptRows.map((r) => ({
    resource: str(r.resource),
    pref_label: str(r.pref_label),
    definition: str(r.definition),
    scheme: str(r.scheme),
    notations_json: str(r.notations_json),
  }));
  const atlasRelations = raw.atlasRelRows.map((r) => ({
    statement_id: str(r.statement_id),
    subject: str(r.subject),
    predicate: str(r.predicate),
    object: str(r.object),
  }));
  const congressionalChannels: CongressionalChannelRow[] = raw.ctChannelRows.map((r) => ({
    handle: str(r.handle),
    channel_id: str(r.channel_id),
    system_code: str(r.system_code),
    committee_label: str(r.committee_label),
    role: str(r.role),
    title: str(r.title),
  }));
  return {
    identifierDefinitions: raw.idDefRows.map((r) => ({
      name: str(r.name),
      concept: str(r.concept),
      description: str(r.description),
      pattern: r.pattern ? str(r.pattern) : null,
      multiplicity: str(r.multiplicity),
      examples: readDefinitionExamples(str(r.definition_json)),
    })),
    agencyAliases: raw.aliasRows.map((r) => ({
      alias_id: str(r.alias_id),
      name_key: str(r.name_key),
      fr_resource: str(r.fr_resource),
      fr_publisher_name: str(r.fr_publisher_name),
      fr_relation: str(r.fr_relation),
      reasoning: str(r.reasoning),
    })),
    agencySuccessors: raw.successorRows.map((r) => ({
      original: str(r.original),
      successor: str(r.successor),
    })),
    agencyEvents: oneRowPerSuccessor(raw.agencyEventRows.map((r) => ({
      event_id: str(r.event_id),
      effective_date: isoDate(r.effective_date),
      date_basis: str(r.date_basis),
      originals: parseGraphStringArray(r.originals),
      result: str(r.result),
      records: readPublicRecords(r.public_records),
    }))),
    popularActs: raw.popularActRows.map((r) => ({
      // The U.S. Code index still has typewriter quotes: ``Six Triple Eight''
      name: str(r.name).replace(/``(.+?)''/g, '“$1”'),
      name_key: str(r.name_key),
      content_type: str(r.content_type),
      table3_key: str(r.table3_key),
      usc_title: str(r.usc_title),
      usc_section: str(r.usc_section),
      see_also: str(r.see_also),
      see_also_key: str(r.see_also_key),
      release_point: str(r.release_point),
      statutes_at_large_volume: str(r.statutes_at_large_volume),
      statutes_at_large_page: str(r.statutes_at_large_page),
    })),
    atlasSchemes,
    atlas: createAtlas(
      atlasConcepts,
      atlasRelations,
      new Map(atlasSchemes.map((s) => [s.scheme, s.name]))
    ),
    atlasConcepts,
    atlasRelations,
    lifecycleEvents: raw.lifecycleRows.map((r) => ({
      event_id: str(r.event_id),
      entity_id: str(r.entity_id),
      entity_kind: str(r.entity_kind),
      event_kind: str(r.event_kind),
      effective_on: isoDate(r.effective_on),
      related_entity_id: str(r.related_entity_id),
      evidence: str(r.evidence),
    })),
    entityRedirects: raw.redirectRows.map((r) => ({
      superseded_id: str(r.superseded_id),
      entity_kind: str(r.entity_kind),
      current_id: str(r.current_id),
      reason: str(r.reason),
      since: str(r.since),
    })),
    congressionalChannels,
  };
}

const CONGRESSIONAL_CATALOG = 'congressional-tech';

export function readCongressionalTable(
  federationGraph: FederationGraphPayload | null,
  alias: string,
  columns: string[],
  readTable: typeof readParquetFromUrl = readParquetFromUrl
): Promise<Record<string, unknown>[]> {
  const location = federationGraph?.nodes.find((n) => n.catalogId === CONGRESSIONAL_CATALOG && n.alias === alias)?.location;
  return readTable(location ?? '', columns, `${CONGRESSIONAL_CATALOG}.${alias}`);
}

/**
 * Reads the congressional tables, which add committees, terms and recordings to the
 * core directory. Without them people, agencies and companies still work, so a
 * failure is reported in `available` instead of stopping the whole load.
 */
export async function readCongressionalTables(
  federationGraph: FederationGraphPayload | null,
  readTable: typeof readParquetFromUrl = readParquetFromUrl
) {
  const read = (alias: string, columns: string[]) => readCongressionalTable(federationGraph, alias, columns, readTable);
  try {
    const [members, committees, channels, recordings, witnesses] = await Promise.all([
      read('members', ['bioguide_id', 'name', 'terms']),
      read('committees', ['system_code', 'name', 'chamber', 'committee_type', 'website', 'is_current', 'names', 'parent_system_code']),
      read('channels', ['handle', 'channel_id', 'system_code', 'committee_label', 'role', 'title']),
      read('recordings', ['video_key', 'recording_scope']),
      read('witnesses', ['witness_key', 'name', 'organization', 'position', 'package_id']),
    ]);
    return { available: true, members, committees, channels, recordings, witnesses };
  } catch (err) {
    logDegradedRead('multiCatalogGraphService', 'congressionalTables', err);
    return { available: false, members: [], committees: [], channels: [], recordings: [], witnesses: [] };
  }
}

async function loadMultiCatalogFresh(
  previous: MultiCatalogDataCache | null,
  forceRefresh: boolean
): Promise<MultiCatalogDataCache> {
  const today = congressionalDay();
  const [refspecMan, entitiesMan, spicygovMan, ctCatalogRaw, liveFederationGraph] = await Promise.all([
    getCatalogManifest(REFSPEC_POINTER_URL, forceRefresh),
    getCatalogManifest(SPICYENTITIES_POINTER_URL, forceRefresh),
    getCatalogManifest(SPICYGOV_POINTER_URL, forceRefresh).catch(warnNull('multiCatalogGraphService', 'spicygovManifest')),
    safeFetchGraphJson(CONGRESSIONAL_TECH_URL).catch(warnNull('multiCatalogGraphService', 'congressionalTechCatalog')),
    fetchLiveFederationGraph(),
  ]);

  // The last known table locations still work when only the federation index is down.
  const federationGraph = liveFederationGraph ?? previous?.federationGraph ?? null;
  const releaseSignature = [refspecMan, entitiesMan, spicygovMan, federationGraph]
    .map((source) => source?.releaseId ?? 'none')
    .join('|');
  // Release tables never change, so the same releases mean the same data.
  if (previous && !previous.unavailableCatalogs?.length && previous.releaseSignature === releaseSignature) {
    return previous;
  }

  const [
    idDefRows,
    agencyRows,
    aliasRows,
    successorRows,
    agencyEventRows,
    popularActRows,
    atlasSchemeRows,
    atlasConceptRows,
    atlasRelRows,
    connections,
    peopleRows,
    memberNames,
    witnessRows,
    lifecycleRows,
    redirectRows,
    congressional,
    roster,
    committeeRoster,
  ] = await Promise.all([
    readManifestParquet(refspecMan, 'identifier-definitions', ['name', 'concept', 'description', 'pattern', 'multiplicity', 'definition_json']),
    readManifestParquet(refspecMan, 'agency-registry-organizations', ['resource_iri', 'fr_id', 'slug', 'name', 'short_name', 'parent', 'regulations_gov_codes', 'current_successors']),
    readManifestParquet(refspecMan, 'agency-registry-aliases', ['alias_id', 'name_key', 'fr_resource', 'fr_publisher_name', 'fr_relation', 'reasoning']),
    readManifestParquet(refspecMan, 'agency-registry-current-successors', ['original', 'successor']),
    readManifestParquet(refspecMan, 'agency-registry-events', ['event_id', 'effective_date', 'date_basis', 'originals', 'result', 'public_records']),
    readManifestParquet(refspecMan, 'usc-popular-names', ['name', 'name_key', 'content_type', 'table3_key', 'usc_title', 'usc_section', 'see_also', 'see_also_key', 'release_point', 'statutes_at_large_volume', 'statutes_at_large_page']),
    readManifestParquet(refspecMan, 'atlas-schemes', ['scheme', 'name']),
    readManifestParquet(refspecMan, 'atlas-concepts', ['resource', 'pref_label', 'definition', 'scheme', 'notations_json']),
    readManifestParquet(refspecMan, 'atlas-relations', ['statement_id', 'subject', 'predicate', 'object']),
    readRecordConnections(entitiesMan),
    readManifestParquet(entitiesMan, 'person_crosswalk', ['person_id', 'canonical_name', 'primary_role', 'bioguide_id', 'fec_candidate_id', 'as_of', 'status', 'audience']),
    spicygovMan ? readManifestParquet(spicygovMan, 'members', ['bioguide_id', 'name_first', 'name_last', 'name_nickname', 'name_official_full', 'other_names']) : [],
    readManifestParquet(entitiesMan, 'witness_appearance_decisions', ['decision_event_id', 'as_of', 'decision', 'rule', 'witness_key', 'witness_key_current', 'lda_lobbyist_id', 'occasion', 'chamber']),
    readManifestParquet(entitiesMan, 'entity_lifecycle_events', ['event_id', 'entity_id', 'entity_kind', 'event_kind', 'effective_on', 'related_entity_id', 'evidence']),
    readManifestParquet(entitiesMan, 'entity_redirects', ['superseded_id', 'entity_kind', 'current_id', 'reason', 'since']),
    readCongressionalTables(federationGraph),
    loadCongressRoster(),
    loadCommitteeRoster(today),
  ]);
  const {
    members: memberRows,
    committees: ctCommitteeRows,
    channels: ctChannelRows,
    recordings: ctRecordingRows,
    witnesses: ctWitnessRows,
  } = congressional;

  const withheld = new Set(peopleRows.filter((person) => !isPublicRecord(person)).map((person) => str(person.person_id)));
  const relRows = connections.rows;
  if (!agencyRows.length || !peopleRows.length || !atlasConceptRows.length || !relRows.length) {
    throw new Error('An essential catalog table could not be read. Please retry.');
  }
  const unavailableCatalogs = [
    ...(congressional.available ? [] : [CONGRESSIONAL_CATALOG]),
    ...(spicygovMan ? [] : ['spicygov']),
  ];
  if (previous && unavailableCatalogs.length > (previous.unavailableCatalogs?.length ?? 0)) {
    throw new Error(`Kept the last complete copy: ${unavailableCatalogs.join(', ')} unavailable`);
  }

  // The registry of agencies also holds the two chambers of Congress.
  const agencies: RefspecAgencyRow[] = agencyRows.filter((r) => !isChamberOfCongress(str(r.name))).map((r) => ({
    resource_iri: str(r.resource_iri),
    fr_id: str(r.fr_id),
    slug: str(r.slug),
    name: str(r.name),
    short_name: str(r.short_name),
    parent: str(r.parent),
    regulations_gov_codes: parseGraphStringArray(r.regulations_gov_codes),
    current_successors: parseGraphStringArray(r.current_successors),
  }));

  const congressionalCommittees: CommitteeEntry[] = ctCommitteeRows.map((r) => ({
    system_code: str(r.system_code),
    name: str(r.name),
    chamber: str(r.chamber),
    committee_type: str(r.committee_type),
    parentCode: str(r.parent_system_code),
    names: Array.isArray(r.names)
      ? r.names
          .filter((n: { name?: unknown }) => n?.name)
          .map((n: { name?: unknown; start?: unknown; end?: unknown }) => ({
            name: str(n.name),
            start: isoDate(n.start),
            end: isoDate(n.end),
          }))
      : [],
    website: str(r.website),
    is_current: parseGraphBool(r.is_current),
  }));

  const { agencyNameByIri, committeeNameByCode } = buildAgencyAndCommitteeNameMaps(
    agencies,
    congressionalCommittees
  );

  const edgeCountByEntityId = new Map<string, number>();
  for (const row of relRows) {
    for (const id of [row.subject_entity_id, row.object_entity_id]) {
      if (id) edgeCountByEntityId.set(String(id), (edgeCountByEntityId.get(String(id)) ?? 0) + 1);
    }
  }

  const names = new DirectoryNames();
  const people = indexPeople(peopleRows, mergeRoster(memberRows, roster), names, memberNames, rosterDay(roster, today));
  const asOf = isoDate(peopleRows[0].as_of);

  const {
    committeeOrgIdByCode,
    inactiveNames,
    orgMetaById,
    orgIdByExternalId,
    externalEntityIdMap,
    agencyOrg,
    agencyByOrg,
  } = await scanOrganizationDirectoryTables(
    entitiesMan,
    agencies,
    asOf,
    edgeCountByEntityId,
    people,
    names,
    connections,
    withheld
  );
  const visibleRows = withheld.size ? relRows.filter((row) =>
    !withheld.has(str(row.subject_entity_id)) && !withheld.has(str(row.object_entity_id))) : relRows;

  const { edges: loadedEdges, unlinkedWitnessIds, relationshipCounts, conflictEdgeCount, maxProjectedAsOfIso } =
    buildProjectedGraphEdges(visibleRows, people, orgMetaById, agencyNameByIri, committeeNameByCode, inactiveNames, readCommitteeTitles(committeeRoster, roster, today));

  const boardEdges = loadedEdges.filter((edge) => BOARD_LINK_TYPES.has(edge.relationshipType));
  const edges = loadedEdges.filter((edge) => !BOARD_LINK_TYPES.has(edge.relationshipType));

  const { witnessDecisions, maxWitnessAsOfIso } = buildEnrichedWitnessDecisions(
    witnessRows,
    ctWitnessRows
  );

  const projectedAsOfDate =
    formatUtcShortDate(maxProjectedAsOfIso ? `${maxProjectedAsOfIso}T12:00:00Z` : '') ||
    entitiesMan.updatedDate;
  const witnessAsOfDate =
    formatUtcShortDate(maxWitnessAsOfIso ? `${maxWitnessAsOfIso}T12:00:00Z` : '') ||
    entitiesMan.updatedDate;

  const normalizedRef = normalizeCatalogReferenceRows({
    idDefRows,
    aliasRows,
    successorRows,
    agencyEventRows,
    popularActRows,
    atlasSchemeRows,
    atlasConceptRows,
    atlasRelRows,
    lifecycleRows,
    redirectRows,
    ctChannelRows,
  });

  return {
    loadedAt: Date.now(),
    topicSlugFor: (key) => getTopicDirectory(normalizedRef).slugFor(key),
    statuses: buildCatalogStatuses({
      spicygovMan,
      entitiesMan,
      refspecMan,
      federationGraph,
      ctCatalogRaw,
      ctCommitteeCount: ctCommitteeRows.length,
    }),
    federationGraph,
    refspecRelease: refspecMan.releaseShortId,
    entitiesRelease: entitiesMan.releaseShortId,
    refspecUpdatedDate: refspecMan.updatedDate,
    entitiesUpdatedDate: entitiesMan.updatedDate || projectedAsOfDate || witnessAsOfDate,
    projectedAsOfDate,
    witnessAsOfDate,
    identifierDefinitionsUrl: refspecMan.byTableName['identifier-definitions'].url,
    agencies,
    ...normalizedRef,
    edges,
    boardEdges,
    csrIndex: buildCompiledCsrGraphIndex(edges, agencies, committeeNameByCode, people, orgMetaById, {
      agencies: agencyOrg,
      committees: committeeOrgIdByCode,
    }),
    unlinkedWitnessIds,
    relationshipCounts,
    conflictEdgeCount,
    witnessDecisions,
    congressionalCommittees,
    committees: committeeIndex(congressionalCommittees, committeeOrgIdByCode),
    congressionalRecordingCount: ctRecordingRows.length,
    people,
    names,
    agencyOrg,
    agencyByOrg,
    inactiveNames,
    orgMetaById,
    orgIdByExternalId,
    externalEntityIdMap,
    committeeOrgIdByCode,
    edgeCountByEntityId,
    releaseSignature,
    unavailableCatalogs,
  };
}

const DATA_STORE = new RefreshingSnapshot<MultiCatalogDataCache>({
  ttlMs: GRAPH_CACHE_TTL_MS,
  retryMs: GRAPH_RETRY_MS,
  load: ({ previous, force }) => loadMultiCatalogFresh(previous, force),
  isPartial: (data) => Boolean(data.unavailableCatalogs?.length),
  onError: (err) => console.error('[multi-catalog] Could not load the selected release', err),
});

/**
 * The shared directory and relationship data. After the first load readers never
 * wait: an expired copy is served while a new release loads in the background.
 */
export async function getMultiCatalogData(forceRefresh = false): Promise<MultiCatalogDataCache> {
  const { value, stale, asOf } = await DATA_STORE.get(forceRefresh);
  value.stale = stale;
  value.staleAsOf = stale ? asOf : null;
  return value;
}

export async function getWitnessAppearanceDecisions(): Promise<{
  rows: WitnessDecisionRow[];
  asOfDate: string;
  entitiesRelease: string;
}> {
  const data = await getMultiCatalogData();
  return {
    rows: data.witnessDecisions,
    asOfDate: data.witnessAsOfDate || data.entitiesUpdatedDate,
    entitiesRelease: data.entitiesRelease,
  };
}

export async function getFederationGraphPayload(): Promise<FederationGraphPayload | null> {
  const data = await getMultiCatalogData();
  return data.federationGraph;
}
