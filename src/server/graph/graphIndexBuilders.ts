import type {
  CivicDestination,
  EntityArchetypeId,
} from '../../types/navigation.ts';
import type {
  CatalogStatusSummary,
  FederationGraphPayload,
} from '../../types/catalog.ts';
import type { GraphEdgeRecord } from '../../types/graph.ts';
import type { LiveArchetypeDossier } from '../../types/entities.ts';
import { asRawString as str, formatIsoDate } from '../../utils/civicPrimitives.ts';
import { buildCsrGraphIndex, type CsrGraphIndex } from '../../utils/csrGraphIndex.ts';
import { normalizeEntityMatchText } from '../../utils/entityGraphMatching.ts';
import { getAgencyNameVariants } from '../../utils/federalAgencyMatching.ts';
import {
  formatNominationRecordLabel,
  resolveRelationshipEndpointDisplay,
} from '../../utils/federalAgencyProfile.ts';
import {
  personPageKey,
  personType,
  type CommitteeEntry,
  type indexPeople,
} from '../directory.ts';
import type { CatalogManifestCache } from '../manifestService.ts';
import type {
  MultiCatalogDataCache,
  OrgEntityMeta,
  RefspecAgencyRow,
  RefspecPopularActRow,
  WitnessDecisionRow,
} from './graphTypes.ts';
import { createSeatStatus } from './committeeSeats.ts';
import { currentCommitteeTitle, formerCommitteeTitle, type CommitteeTitles } from './committeeTitles.ts';
import { parseGraphBool } from './parquetLoaders.ts';

export function cleanNodeLabel(rawId: string, system: string, kind: string): string {
  const trimmed = rawId.trim();
  if (!trimmed) return `${kind || 'Record'} (${system || 'registry'})`;
  const nomLabel = formatNominationRecordLabel(trimmed);
  if (nomLabel) return nomLabel;
  if (trimmed.includes(':')) {
    const tail = trimmed.split(':').pop() || trimmed;
    const tailNom = formatNominationRecordLabel(tail);
    if (tailNom) return tailNom;
    return tail
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, (ch) => ch.toUpperCase());
  }
  return trimmed;
}

export function uniqueCommitteeByName(committees: CommitteeEntry[], normalized: string) {
  const exact = committees.filter((c) =>
    [c.name, `${c.chamber} ${c.name}`, ...c.names.map((n) => n.name)].some(
      (label) => normalizeEntityMatchText(label) === normalized
    )
  );
  if (exact.length) return exact.length === 1 ? exact[0] : undefined;
  const core = (s: string) =>
    s
      .replace(/\b(senate|house|joint|u s|united states|committee on|committee)\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const key = core(normalized);
  if (key.length < 12) return undefined;
  const chamber = normalized.match(/\b(senate|house|joint)\b/)?.[1];
  const matches = committees.filter(
    (c) =>
      c.is_current &&
      (!chamber || chamber === c.chamber.toLowerCase()) &&
      core(normalizeEntityMatchText(c.name)) === key
  );
  return matches.length === 1 ? matches[0] : undefined;
}

/** "1251", "note" or "App." from a section field that can carry a stray bracket. */
function withoutStrayBracket(raw: string): string {
  const text = raw.trim();
  return text.includes(')') && !text.includes('(') ? text.replace(/\)+$/, '').trim() : text;
}

/** "33 U.S.C. § 1251", "48 U.S.C. note" (a note is not a section), "Title 42", or '' without a title. */
export function citeUsCode(act: Pick<RefspecPopularActRow, 'usc_title' | 'usc_section'>): string {
  if (!act.usc_title) return '';
  const section = withoutStrayBracket(act.usc_section ?? '');
  if (!section) return `Title ${act.usc_title}`;
  return /^\d/.test(section) ? `${act.usc_title} U.S.C. § ${section}` : `${act.usc_title} U.S.C. ${section}`;
}

export function formatUscCitation(act: RefspecPopularActRow | undefined): string {
  if (!act) return 'U.S. Code';
  if (act.usc_title && act.usc_section) return citeUsCode(act);
  if (act.usc_title) return `Title ${act.usc_title} U.S.C.`;
  if (act.table3_key) return `Table III key ${act.table3_key}`;
  return 'U.S. Code cross-reference';
}

/** "91 Stat. 1566", or '' when the source gives no volume. */
export function formatStatutesAtLarge(act: RefspecPopularActRow | undefined): string {
  return act?.statutes_at_large_volume
    ? `${act.statutes_at_large_volume} Stat. ${act.statutes_at_large_page}`
    : '';
}

export function formatPopularActSubtitle(act: RefspecPopularActRow): string {
  const parts: string[] = [];
  if (act.usc_title && act.usc_section) {
    parts.push(citeUsCode(act));
  } else if (act.usc_title) {
    parts.push(`Title ${act.usc_title} U.S.C.`);
  }
  if (act.statutes_at_large_volume) {
    parts.push(
      act.statutes_at_large_page
        ? `${act.statutes_at_large_volume} Stat. ${act.statutes_at_large_page}`
        : `Statutes at Large volume ${act.statutes_at_large_volume}`
    );
  }
  if (/^\d{2,3}-\d+$/.test(act.table3_key)) {
    parts.push(`Public Law ${act.table3_key}`);
  }
  return parts.join(' · ') || 'Federal popular act name';
}

export function formatOrgKindLabel(orgKind: string, isLinkedFederalAgency = false): string {
  switch (orgKind.toLowerCase()) {
    case 'court':
      return 'Court';
    case 'federal_agency':
      return 'Federal agency';
    case 'congressional_committee':
      return 'Congressional committee';
    case 'political_committee':
      return 'Political committee (FEC)';
    case 'fec_noncommittee_filer':
      return 'FEC non-committee filer';
    case 'irs_exempt_organization':
      return 'Tax-exempt organization (IRS)';
    case 'postsecondary_institution':
      return 'College or university';
    case 'postsecondary_system':
      return 'University system';
    case 'education_organization':
      return 'Education organization';
    case 'healthcare_organization':
      return 'Healthcare organization';
    case 'federal_agency_unit':
    case 'federal_agency_registration':
    case 'federal_government_registration':
      return isLinkedFederalAgency ? 'Federal agency' : 'Federal office';
    case 'sec_registrant':
      return 'SEC registrant';
    case 'fdic_insured_institution':
      return 'FDIC insured institution';
    case 'sam_registrant':
      return 'SAM.gov registrant';
    case 'lda_registrant':
      return 'Lobbying firm (LDA)';
    case 'lda_client':
      return 'Lobbying client (LDA)';
    case 'nonprofit':
      return 'Nonprofit organization';
    default:
      return orgKind.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()) || 'Organization';
  }
}

export function archetypeForOrgKind(
  orgKind: string,
  isLinkedFederalAgency = false
): EntityArchetypeId {
  switch (orgKind.toLowerCase()) {
    case 'court':
      return 'court';
    case 'congressional_committee':
      return 'congressional-committee';
    case 'political_committee':
    case 'fec_noncommittee_filer':
      return 'pac-committee';
    case 'irs_exempt_organization':
      return 'nonprofit-527';
    case 'postsecondary_institution':
    case 'postsecondary_system':
    case 'education_organization':
    case 'healthcare_organization':
      return 'hospital-research';
    // The agency profile needs a Federal Register directory entry. Agencies without
    // one, such as CISA, use the general organization profile.
    case 'federal_agency':
    case 'federal_agency_unit':
    case 'federal_agency_registration':
    case 'federal_government_registration':
      return isLinkedFederalAgency ? 'federal-agency' : 'corporate-family';
    default:
      return 'corporate-family';
  }
}

/** The lookups that decide which page a directory record has. */
export type DestinationDirectory = Pick<MultiCatalogDataCache, 'people' | 'orgMetaById' | 'agencyByOrg'>;

export function directoryDestination(
  data: DestinationDirectory,
  key: string
): CivicDestination {
  const person = data.people.byId.get(key);
  const org = data.orgMetaById.get(key);
  const agency = data.agencyByOrg.get(key);
  if (agency) return { kind: 'archetype', archetype: 'federal-agency', key: agency.resource_iri };
  if (person) return { kind: 'archetype', archetype: personType(person).archetype, key: personPageKey(person) };
  if (org) {
    if (org.orgKind === 'congressional_committee') {
      return { kind: 'archetype', archetype: 'congressional-committee', key: org.committeeSystemCode || key };
    }
    return { kind: 'archetype', archetype: archetypeForOrgKind(org.orgKind, false), key };
  }
  return { kind: 'none' };
}

export function profileDestinations(
  data: DestinationDirectory,
  edges: GraphEdgeRecord[],
  paths: LiveArchetypeDossier['notableTwoHopPaths']
): NonNullable<LiveArchetypeDossier['destinations']> {
  const result: NonNullable<LiveArchetypeDossier['destinations']> = {};
  const ids = new Set(edges.flatMap((edge) => [edge.subjectId, edge.objectId]));
  for (const path of paths ?? []) {
    ids.add(path.via.id);
    ids.add(path.target.id);
  }
  for (const key of ids) result[key] = directoryDestination(data, key);
  return result;
}

export function buildOrgSubtitle(org: OrgEntityMeta): string {
  const parts: string[] = [];
  if (org.secCik) parts.push(`SEC CIK ${org.secCik}`);
  else if (org.fecCommitteeId) parts.push(`FEC ${org.fecCommitteeId}`);
  else if (org.uei) parts.push(`UEI ${org.uei}`);
  else if (org.ein) parts.push(`EIN ${org.ein}`);
  if (org.state) parts.push(org.state);
  if (org.edgeCount > 0) {
    parts.push(
      `${org.edgeCount.toLocaleString('en-US')} ${org.edgeCount === 1 ? 'connection' : 'connections'} on record`
    );
  } else {
    parts.push('No connections on record');
  }
  return parts.join(' · ');
}

export function buildAgencyAndCommitteeNameMaps(
  agencies: RefspecAgencyRow[],
  congressionalCommittees: CommitteeEntry[]
): {
  agencyNameByIri: Map<string, string>;
  committeeNameByCode: Map<string, string>;
} {
  const agencyNameByIri = new Map<string, string>();
  for (const ag of agencies) {
    agencyNameByIri.set(ag.resource_iri, ag.name);
    if (ag.slug) agencyNameByIri.set(ag.slug, ag.name);
  }

  const committeeNameByCode = new Map<string, string>();
  for (const cmte of congressionalCommittees) {
    if (!cmte.system_code || !cmte.name) continue;
    const alreadyHasChamber = /^(House|Senate|Joint)\b/i.test(cmte.name);
    const chamberLabel = cmte.chamber
      ? cmte.chamber.charAt(0).toUpperCase() + cmte.chamber.slice(1).toLowerCase()
      : '';
    const pretty =
      !alreadyHasChamber && chamberLabel ? `${chamberLabel} ${cmte.name}` : cmte.name;
    committeeNameByCode.set(cmte.system_code.toLowerCase(), pretty);
  }

  return { agencyNameByIri, committeeNameByCode };
}

function isOpaqueGraphId(val: string): boolean {
  const t = val.trim();
  if (!t) return true;
  return (
    /^(?:org|person):[0-9a-f]{8,}$/i.test(t) ||
    /^(?:house-committee-code|fec-connected-org|org_mention|person_mention):/i.test(t) ||
    /^[0-9a-f]{12,}$/i.test(t)
  );
}

/** A relationship with how exact its dates are ("year", "exact_day" and so on), as the source states. */
/**
 * `validFrom` and `validThrough` are ISO dates; `datePrecision` says how much of them the
 * source knew ("year", "exact_day"). An end that is still ahead is `scheduledEnd`, never
 * `validThrough`, so no page can show the link as already over.
 */
export type DatedGraphEdge = GraphEdgeRecord & { datePrecision?: string; scheduledEnd?: string };

/**
 * The source sometimes takes a witness's former employer for the one they spoke for: "President,
 * Example Institute; Former Assistant Secretary" was linked to the department. Nothing in the
 * record tells these from the right ones, so none of the few such links is shown.
 */
const NAMES_FORMER_JOB = /\b(?:former|formerly|retired)\b/i;

export function buildProjectedGraphEdges(
  relRows: Record<string, unknown>[],
  people: ReturnType<typeof indexPeople>,
  orgMetaById: Map<string, OrgEntityMeta>,
  agencyNameByIri: Map<string, string>,
  committeeNameByCode: Map<string, string>,
  /** Names of merged or closed organizations, by the same directory ID. */
  inactiveNames: ReadonlyMap<string, string> = new Map(),
  committeeTitles: CommitteeTitles = new Map()
): {
  edges: DatedGraphEdge[];
  /** Witnesses with a link that was left out. They testified all the same, so totals count them. */
  unlinkedWitnessIds: string[];
  relationshipCounts: Record<string, number>;
  conflictEdgeCount: number;
  maxProjectedAsOfIso: string;
} {
  const relationshipCounts: Record<string, number> = {};
  const unlinkedWitnessIds: string[] = [];
  let conflictEdgeCount = 0;
  let maxProjectedAsOfIso = '';
  const today = new Date().toISOString().slice(0, 10);
  const edges: DatedGraphEdge[] = [];
  const seatStatus = createSeatStatus(relRows, people);

  for (const r of relRows) {
    const relType = str(r.relationship_type);
    if (relType === 'testified_representing' && NAMES_FORMER_JOB.test(str(r.role_detail))) {
      unlinkedWitnessIds.push(str(r.subject_entity_id).trim() || str(r.subject_identifier).trim());
      continue;
    }
    relationshipCounts[relType] = (relationshipCounts[relType] ?? 0) + 1;
    const isConflict = parseGraphBool(r.conflict);
    if (isConflict) conflictEdgeCount += 1;
    const rowAsOf = formatIsoDate(r.as_of);
    if (rowAsOf && rowAsOf > maxProjectedAsOfIso) maxProjectedAsOfIso = rowAsOf;

    const subjectId = str(r.subject_entity_id).trim() || str(r.subject_identifier).trim();
    const objectId = str(r.object_entity_id).trim() || str(r.object_identifier).trim();
    const subjectSystem = str(r.subject_system);
    const objectSystem = str(r.object_system);
    const rawSubjectKind = str(r.subject_kind);
    const rawObjectKind = str(r.object_kind);
    const subjectIdentifier = str(r.subject_identifier).trim();
    const objectIdentifier = str(r.object_identifier).trim();

    const subjectCanonical =
      people.byId.get(subjectId)?.name ||
      orgMetaById.get(subjectId)?.canonicalName ||
      inactiveNames.get(subjectId) ||
      agencyNameByIri.get(subjectIdentifier) ||
      agencyNameByIri.get(subjectId) ||
      committeeNameByCode.get(subjectIdentifier.toLowerCase());
    const objectCanonical =
      people.byId.get(objectId)?.name ||
      orgMetaById.get(objectId)?.canonicalName ||
      inactiveNames.get(objectId) ||
      agencyNameByIri.get(objectIdentifier) ||
      agencyNameByIri.get(objectId) ||
      committeeNameByCode.get(objectIdentifier.toLowerCase());

    const subjectResolved = resolveRelationshipEndpointDisplay({
      canonicalName: subjectCanonical,
      identifier: subjectIdentifier,
      entityId: subjectId,
      rawKind: rawSubjectKind,
      fallbackLabel: isOpaqueGraphId(subjectIdentifier || subjectId)
        ? subjectId || subjectIdentifier
        : cleanNodeLabel(subjectIdentifier || subjectId, subjectSystem, rawSubjectKind),
    });
    const objectResolved = resolveRelationshipEndpointDisplay({
      canonicalName: objectCanonical,
      identifier: objectIdentifier,
      entityId: objectId,
      rawKind: rawObjectKind,
      fallbackLabel: isOpaqueGraphId(objectIdentifier || objectId)
        ? objectId || objectIdentifier
        : cleanNodeLabel(objectIdentifier || objectId, objectSystem, rawObjectKind),
    });

    const rawRoleDetail = str(r.role_detail);
    let roleDetail = rawRoleDetail
      ? rawRoleDetail.replace(/&amp;/g, '&').replace(/&quot;/g, '"').trim()
      : undefined;

    const preservedCitation =
      (subjectCanonical ? subjectResolved.nominationCitation : undefined) ||
      (objectCanonical ? objectResolved.nominationCitation : undefined);
    if (preservedCitation) {
      const baseClean = roleDetail ? roleDetail.replace(/[.;,\s]+$/, '').trim() : '';
      if (!baseClean) {
        roleDetail = preservedCitation;
      } else if (!baseClean.toLowerCase().includes(preservedCitation.toLowerCase())) {
        roleDetail = `${baseClean} · ${preservedCitation}`;
      }
    }

    // An "unknown" date is a stand-in (1 January of some year), so the record is shown undated.
    const datePrecision = str(r.date_precision);
    const hasDates = datePrecision !== 'unknown';
    const seat = relType === 'committee_member' ? seatStatus(r) : undefined;
    if (seat) {
      const member = people.byId.get(subjectId) ?? people.byExternal.get(subjectIdentifier.toLowerCase());
      roleDetail = seat.isCurrent
        ? currentCommitteeTitle(committeeTitles, objectIdentifier, member?.bioguide ?? subjectIdentifier)
        : formerCommitteeTitle(r.role_detail);
    }
    const end = hasDates && !seat?.lastConfirmed ? seat?.endedOn || formatIsoDate(r.valid_through) : '';
    const isAhead = end > today;
    edges.push({
      key: str(r.relationship_key),
      relationshipType: relType,
      subjectId,
      subjectLabel: subjectResolved.label,
      subjectKind: subjectResolved.kind,
      objectId,
      objectLabel: objectResolved.label,
      objectKind: objectResolved.kind,
      roleDetail,
      validFrom: (hasDates && formatIsoDate(r.valid_from)) || undefined,
      validThrough: (!isAhead && end) || undefined,
      ...(isAhead ? { scheduledEnd: end } : {}),
      ...(datePrecision ? { datePrecision } : {}),
      ...(seat?.lastConfirmed ? { lastConfirmed: seat.lastConfirmed } : {}),
      isCurrent: seat ? seat.isCurrent : parseGraphBool(r.is_current),
      conflict: isConflict,
      sourceCatalog: 'spicyentities',
    });
  }

  return { edges, unlinkedWitnessIds, relationshipCounts, conflictEdgeCount, maxProjectedAsOfIso };
}

export function buildEnrichedWitnessDecisions(
  witnessRows: Record<string, unknown>[],
  ctWitnessRows: Record<string, unknown>[]
): {
  witnessDecisions: WitnessDecisionRow[];
  maxWitnessAsOfIso: string;
} {
  const matchedWitnessKeys = new Set<string>();
  for (const r of witnessRows) {
    const wkCur = str(r.witness_key_current).trim();
    const wkRaw = str(r.witness_key).trim();
    if (wkCur) matchedWitnessKeys.add(wkCur);
    if (wkRaw) matchedWitnessKeys.add(wkRaw);
  }
  const witnessMetaByKey = new Map<
    string,
    { name: string; org: string; position: string; packageId: string }
  >();
  for (const w of ctWitnessRows) {
    const key = str(w.witness_key).trim();
    if (!key || !matchedWitnessKeys.has(key)) continue;
    if (!witnessMetaByKey.has(key)) {
      witnessMetaByKey.set(key, {
        name: str(w.name).trim(),
        org: str(w.organization).replace(/:\s*$/, '').trim(),
        position: str(w.position).trim(),
        packageId: str(w.package_id).trim(),
      });
    }
  }

  let maxWitnessAsOfIso = '';
  const witnessDecisions: WitnessDecisionRow[] = witnessRows.map((r) => {
    const asOfStr = r.as_of instanceof Date ? r.as_of.toISOString() : str(r.as_of).trim();
    if (asOfStr && asOfStr.slice(0, 10) > maxWitnessAsOfIso) {
      maxWitnessAsOfIso = asOfStr.slice(0, 10);
    }
    const wk = str(r.witness_key).trim();
    const wkCur = str(r.witness_key_current).trim() || wk;
    const meta = witnessMetaByKey.get(wkCur) ?? witnessMetaByKey.get(wk);
    return {
      decision_event_id: str(r.decision_event_id),
      as_of: asOfStr,
      decision: str(r.decision),
      rule: str(r.rule),
      witness_key: wk,
      witness_key_current: wkCur,
      lda_lobbyist_id: str(r.lda_lobbyist_id).trim(),
      occasion: str(r.occasion).trim(),
      chamber: str(r.chamber).trim(),
      witness_name: meta?.name || undefined,
      witness_org: meta?.org || undefined,
      witness_position: meta?.position || undefined,
      witness_package_id: meta?.packageId || undefined,
    };
  });

  return { witnessDecisions, maxWitnessAsOfIso };
}

/**
 * Maps official agency IDs, acronyms and name variants to the agency's directory ID
 * (or its name when it has none). An acronym used by two agencies goes to the one
 * whose own short name it is; when two agencies share a short name, it maps to neither.
 */
export function buildAgencyAliases(
  agencies: RefspecAgencyRow[],
  orgIdByIri: ReadonlyMap<string, string>
): Map<string, string> {
  const aliases = new Map<string, string>();
  const ambiguous = new Set<string>();
  const byPrecedence: ((ag: RefspecAgencyRow) => string[])[] = [
    (ag) => [ag.resource_iri, ag.slug],
    (ag) => [ag.short_name],
    (ag) => getAgencyNameVariants(ag.name),
    (ag) => ag.regulations_gov_codes,
  ];
  for (const aliasesOf of byPrecedence) {
    const level = new Map<string, Set<string>>();
    for (const ag of agencies) {
      const target = orgIdByIri.get(ag.resource_iri) ?? ag.name.toLowerCase();
      for (const alias of aliasesOf(ag)) {
        const key = alias.trim().toLowerCase();
        if (key && !aliases.has(key) && !ambiguous.has(key)) level.set(key, (level.get(key) ?? new Set()).add(target));
      }
    }
    for (const [key, targets] of level) {
      if (targets.size === 1) aliases.set(key, [...targets][0]);
      else ambiguous.add(key);
    }
  }
  return aliases;
}

export function buildCompiledCsrGraphIndex(
  edges: GraphEdgeRecord[],
  agencies: RefspecAgencyRow[],
  committeeNameByCode: Map<string, string>,
  people: ReturnType<typeof indexPeople>,
  orgMetaById: Map<string, OrgEntityMeta>,
  orgIds: { agencies: ReadonlyMap<string, string>; committees: ReadonlyMap<string, string> } = {
    agencies: new Map(),
    committees: new Map(),
  }
): CsrGraphIndex {
  const idx = buildCsrGraphIndex(edges, {
    aliases: new Map([
      ...buildAgencyAliases(agencies, orgIds.agencies),
      ...Array.from(committeeNameByCode, ([code, name]): [string, string] => [
        code,
        orgIds.committees.get(code) ?? name.toLowerCase(),
      ]),
    ]),
    identity: (id) => {
      const person = people.byId.get(id);
      if (person) return { label: person.name, kind: 'person' };
      const org = orgMetaById.get(id);
      if (org) return { label: org.canonicalName, kind: 'organization' };
    },
  });
  console.log(
    `[multi-catalog] Compiled CSR graph index: ${idx.nodeCount.toLocaleString()} nodes, ${idx.edgeCount.toLocaleString()} edges in ${idx.buildTimeMs}ms`
  );
  return idx;
}

export function buildCatalogStatuses(params: {
  spicygovMan: CatalogManifestCache | null;
  entitiesMan: CatalogManifestCache;
  refspecMan: CatalogManifestCache;
  federationGraph: FederationGraphPayload | null;
  ctCatalogRaw: unknown;
  ctCommitteeCount: number;
}): CatalogStatusSummary[] {
  const { spicygovMan, entitiesMan, refspecMan, federationGraph, ctCatalogRaw, ctCommitteeCount } = params;
  const ctFedCat = federationGraph?.catalogs.find((c) => c.id === 'congressional-tech');
  const srFedCat = federationGraph?.catalogs.find((c) => c.id === 'spicyregs');
  const ctDatasetsCount =
    ctFedCat?.nodeCount ||
    (Array.isArray((ctCatalogRaw as { datasets?: unknown[] } | null)?.datasets)
      ? (ctCatalogRaw as { datasets: unknown[] }).datasets.length
      : 0);

  return [
    {
      id: 'spicygov',
      title: 'SpicyGov core',
      releaseShortId: spicygovMan?.releaseShortId || 'live',
      tableCount: spicygovMan?.tableCount ?? 0,
      totalRows: spicygovMan?.totalRows ?? 0,
      status: spicygovMan ? 'live' : 'fallback',
    },
    {
      id: 'spicyentities',
      title: 'Public entity directory',
      releaseShortId: entitiesMan.releaseShortId || 'live',
      tableCount: entitiesMan.tableCount,
      totalRows: entitiesMan.totalRows,
      status: 'live',
    },
    {
      id: 'refspec',
      title: 'Federal reference registry',
      releaseShortId: refspecMan.releaseShortId || 'live',
      tableCount: refspecMan.tableCount,
      totalRows: refspecMan.totalRows,
      status: 'live',
    },
    {
      id: 'congressional-tech',
      title: 'Congressional records archive',
      releaseShortId: federationGraph?.releaseShortId || 'live',
      tableCount: ctDatasetsCount,
      status: ctCommitteeCount > 0 ? 'live' : 'fallback',
    },
    {
      id: 'spicyregs',
      title: 'SpicyRegs rulemaking',
      releaseShortId: federationGraph?.releaseShortId || 'live',
      tableCount: srFedCat?.nodeCount ?? 0,
      status: srFedCat ? 'live' : 'fallback',
    },
  ];
}
