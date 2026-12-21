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

export function formatUscCitation(act: RefspecPopularActRow | undefined): string {
  if (!act) return 'U.S. Code';
  if (act.usc_title && act.usc_section) {
    return `${act.usc_title} U.S.C. § ${act.usc_section}`;
  }
  if (act.usc_title) return `Title ${act.usc_title} U.S.C.`;
  if (act.table3_key) return `Table III key ${act.table3_key}`;
  return 'U.S. Code cross-reference';
}

export function formatPopularActSubtitle(act: RefspecPopularActRow): string {
  const parts: string[] = [];
  if (act.usc_title && act.usc_section) {
    parts.push(`${act.usc_title} U.S.C. § ${act.usc_section}`);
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
    case 'federal_agency':
      return 'federal-agency';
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
    case 'federal_agency_unit':
    case 'federal_agency_registration':
    case 'federal_government_registration':
      return isLinkedFederalAgency ? 'federal-agency' : 'corporate-family';
    default:
      return 'corporate-family';
  }
}

export function directoryDestination(
  data: MultiCatalogDataCache,
  key: string
): CivicDestination {
  const person = data.people.byId.get(key);
  const org = data.orgMetaById.get(key);
  const agency = data.agencyByOrg.get(key);
  if (agency) return { kind: 'archetype', archetype: 'federal-agency', key: agency.resource_iri };
  if (person) return { kind: 'archetype', archetype: personType(person).archetype, key };
  if (org) {
    if (org.orgKind === 'federal_agency') {
      // Unmapped federal_agency rows (CISA, MMA) without a data.agencies entry cannot resolve at federal-agency/*
      return { kind: 'none' };
    }
    if (org.orgKind === 'congressional_committee') {
      return { kind: 'archetype', archetype: 'congressional-committee', key: org.committeeSystemCode || key };
    }
    return { kind: 'archetype', archetype: archetypeForOrgKind(org.orgKind, false), key };
  }
  return { kind: 'none' };
}

export function profileDestinations(
  data: MultiCatalogDataCache,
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
  else if (org.committeeSystemCode) parts.push(`Code ${org.committeeSystemCode.toUpperCase()}`);
  else if (org.uei) parts.push(`UEI ${org.uei}`);
  else if (org.ein) parts.push(`EIN ${org.ein}`);
  if (org.state) parts.push(org.state);
  if (org.edgeCount > 0) {
    parts.push(
      `${org.edgeCount.toLocaleString('en-US')} linked ${org.edgeCount === 1 ? 'record' : 'records'}`
    );
  } else {
    parts.push('No linked public records found');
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

export function buildProjectedGraphEdges(
  relRows: Record<string, unknown>[],
  people: ReturnType<typeof indexPeople>,
  orgMetaById: Map<string, OrgEntityMeta>,
  agencyNameByIri: Map<string, string>,
  committeeNameByCode: Map<string, string>
): {
  edges: GraphEdgeRecord[];
  relationshipCounts: Record<string, number>;
  conflictEdgeCount: number;
  maxProjectedAsOfIso: string;
} {
  const relationshipCounts: Record<string, number> = {};
  let conflictEdgeCount = 0;
  let maxProjectedAsOfIso = '';
  const edges: GraphEdgeRecord[] = [];

  for (const r of relRows) {
    const relType = str(r.relationship_type);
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
      agencyNameByIri.get(subjectIdentifier) ||
      agencyNameByIri.get(subjectId) ||
      committeeNameByCode.get(subjectIdentifier.toLowerCase());
    const objectCanonical =
      people.byId.get(objectId)?.name ||
      orgMetaById.get(objectId)?.canonicalName ||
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
      validFrom: formatIsoDate(r.valid_from) || undefined,
      validThrough: formatIsoDate(r.valid_through) || undefined,
      isCurrent: parseGraphBool(r.is_current),
      conflict: isConflict,
      sourceCatalog: 'spicyentities',
    });
  }

  return { edges, relationshipCounts, conflictEdgeCount, maxProjectedAsOfIso };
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

export function buildCompiledCsrGraphIndex(
  edges: GraphEdgeRecord[],
  agencies: RefspecAgencyRow[],
  committeeNameByCode: Map<string, string>,
  people: ReturnType<typeof indexPeople>,
  orgMetaById: Map<string, OrgEntityMeta>
): CsrGraphIndex {
  const graphAliases = new Map<string, string>();
  for (const ag of agencies) {
    if (ag.short_name) graphAliases.set(ag.short_name.toLowerCase(), ag.name.toLowerCase());
    if (ag.slug) graphAliases.set(ag.slug.toLowerCase(), ag.name.toLowerCase());
    if (ag.resource_iri) graphAliases.set(ag.resource_iri.toLowerCase(), ag.name.toLowerCase());
    for (const v of getAgencyNameVariants(ag.name)) {
      graphAliases.set(v.toLowerCase(), ag.name.toLowerCase());
    }
    for (const code of ag.regulations_gov_codes) {
      if (code) graphAliases.set(code.toLowerCase(), ag.name.toLowerCase());
    }
  }
  for (const [code, prettyName] of committeeNameByCode.entries()) {
    graphAliases.set(code, prettyName.toLowerCase());
  }
  const idx = buildCsrGraphIndex(edges, {
    aliases: graphAliases,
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
      status: ctCommitteeCount > 0 || ctCatalogRaw ? 'live' : 'fallback',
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
