import { creditsOf, safeRecordTree } from '../../../utils/entities/publicRecords.ts';
import { ALL_ARCHETYPES } from '../../../data/archetypeRegistry.ts';
import type { LiveArchetypeDossier, RecordOpening } from '../../../types/entities.ts';
import type { EntityArchetypeId } from '../../../types/navigation.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import {
  committeeNameHistory,
  namesTable,
  personSummary,
  personType,
  termTable,
} from '../../directory.ts';
import {
  archetypeForOrgKind,
  formatOrgKindLabel,
  profileDestinations,
} from '../../graph/graphIndexBuilders.ts';
import { logDegradedRead } from '../../logger.ts';
import { readNonprofitFinances, type NonprofitFinances } from '../definedRecords/nonprofit.ts';
import {
  buildCandidateMatchesDossier,
  buildNotFoundDossier,
  type ArchetypeDossierContext,
} from '../dossierContext.ts';
import { loadCommitteeActivity } from './committeeActivity.ts';
import { COMPANY_KINDS, enrichCorporateFamilyDossier } from './corporateFamilyEnricher.ts';
import { withJudgeStatus } from './courtJudgeStatus.ts';
import {
  buildEntityGraphDdkTables,
  buildEntityGraphLinksAndIdentifiers,
  buildEntityGraphRelationshipsTable,
  buildEntityGraphSummaryAndStats,
} from './entityGraphDossierTransforms.ts';
import {
  resolveEntityGraphRecord,
  type ResolvedEntityGraphRecord,
} from './entityGraphResolver.ts';
import { loadAgencyDossier, resolveAgencyRecordForKey } from './agencyPage.ts';
import { buildMemberOfCongressDossier } from './memberOfCongressDossier.ts';
import {
  buildPacCommitteeDossier,
  enrichPacCommitteeDossier,
} from './pacCommitteeDossier.ts';

const FEC_COMMITTEE_ID = /^C\d{8}$/i;
const MAX_STATS = 6;

type EnrichmentParts = Pick<LiveArchetypeDossier, 'tables' | 'stats' | 'ddkTables'> & {
  externalLinks?: LiveArchetypeDossier['externalLinks'];
  videos?: LiveArchetypeDossier['videos'];
};

const NO_ENRICHMENT: EnrichmentParts = { tables: [], stats: [], ddkTables: [] };

async function enrichCompany(resolved: ResolvedEntityGraphRecord): Promise<EnrichmentParts> {
  const org = resolved.resolvedOrg;
  if (!org || !COMPANY_KINDS.has(org.orgKind)) return NO_ENRICHMENT;
  return enrichCorporateFamilyDossier({
    name: org.canonicalName,
    secCik: org.secCik || undefined,
    uei: org.uei || undefined,
    isLobbyingFirm: org.orgKind === 'lda_registrant',
  });
}

/** Many universities, hospitals and associations also file as nonprofits. A failed read leaves the profile intact. */
async function readFinances(resolved: ResolvedEntityGraphRecord): Promise<NonprofitFinances | undefined> {
  const ein = resolved.resolvedOrg?.ein;
  if (!ein) return undefined;
  try {
    return await readNonprofitFinances(ein);
  } catch (err) {
    logDegradedRead('multiCatalog', 'enrich:nonprofit', err);
    return undefined;
  }
}

/** FEC tables are read by committee ID only; a name could belong to another committee. */
async function enrichPac(resolved: ResolvedEntityGraphRecord): Promise<EnrichmentParts> {
  const fecCommitteeId = resolved.resolvedOrg?.fecCommitteeId;
  return fecCommitteeId
    ? enrichPacCommitteeDossier({ name: resolved.displayTitle, fecCommitteeId })
    : NO_ENRICHMENT;
}

async function enrichMember(
  ctx: ArchetypeDossierContext,
  resolved: ResolvedEntityGraphRecord
): Promise<EnrichmentParts> {
  const bioguide = resolved.person?.bioguide;
  if (!bioguide) return NO_ENRICHMENT;
  const spec = ALL_ARCHETYPES.find((a) => a.id === 'member-of-congress') ?? ctx.spec;
  return (await buildMemberOfCongressDossier(spec, bioguide, ctx.rollupMode)) ?? NO_ENRICHMENT;
}

/** Adds the source tables that go with this record type. A failed read leaves the profile intact. */
async function loadEnrichment(
  ctx: ArchetypeDossierContext,
  resolved: ResolvedEntityGraphRecord,
  archetype: EntityArchetypeId
): Promise<EnrichmentParts> {
  try {
    if (resolved.person) return await enrichMember(ctx, resolved);
    if (resolved.exactCommittee) return (await loadCommitteeActivity(resolved.exactCommittee.system_code)) ?? NO_ENRICHMENT;
    if (archetype === 'pac-committee') return await enrichPac(resolved);
    return await enrichCompany(resolved);
  } catch (err) {
    logDegradedRead('multiCatalog', `enrich:${archetype}`, err);
    return NO_ENRICHMENT;
  }
}

function describeSubtitle(resolved: ResolvedEntityGraphRecord, fallback: string): string {
  const { exactCommittee, resolvedOrg, person, nominationTitle } = resolved;
  if (person) {
    return nominationTitle
      ? `Nominee: ${normalizeDisplayName(person.name)}`
      : personSummary(person);
  }
  if (exactCommittee) {
    const { chamber } = exactCommittee;
    return [
      chamber
        ? `${chamber.charAt(0).toUpperCase()}${chamber.slice(1)} committee`
        : 'Congressional committee',
      exactCommittee.system_code.toUpperCase(),
      exactCommittee.is_current ? 'Active' : 'Historical',
    ].join(' · ');
  }
  if (resolvedOrg) {
    const officialId = resolvedOrg.secCik
      ? `SEC CIK ${resolvedOrg.secCik}`
      : resolvedOrg.fecCommitteeId
        ? `FEC ${resolvedOrg.fecCommitteeId}`
        : resolvedOrg.uei
          ? `UEI ${resolvedOrg.uei}`
          : '';
    return [formatOrgKindLabel(resolvedOrg.orgKind), officialId, resolvedOrg.state]
      .filter(Boolean)
      .join(' · ');
  }
  return nominationTitle ? 'Presidential nomination record' : fallback;
}

function buildDirectoryTables(resolved: ResolvedEntityGraphRecord): LiveArchetypeDossier['tables'] {
  const { person } = resolved;
  return [
    ...(person?.terms.length ? [termTable(person)] : []),
    ...buildEntityGraphRelationshipsTable(resolved),
  ];
}

/** Other names of the record, which come after everything that says something about it. */
function buildNameTables(
  ctx: ArchetypeDossierContext,
  resolved: ResolvedEntityGraphRecord
): LiveArchetypeDossier['tables'] {
  const { person, exactCommittee, canonicalEntityId } = resolved;
  const otherNames = ctx.data.names.byId.get(canonicalEntityId ?? '');
  return [
    ...(person?.names.length ? [namesTable(person.names, true)] : []),
    ...(exactCommittee?.names.length ? [committeeNameHistory(exactCommittee)] : []),
    ...(otherNames?.length ? [namesTable(otherNames)] : []),
  ];
}

function recordTypeLabel(resolved: ResolvedEntityGraphRecord, fallback: string): string {
  if (resolved.nominationTitle) return 'Presidential nomination';
  if (resolved.resolvedOrg) return formatOrgKindLabel(resolved.resolvedOrg.orgKind);
  return resolved.person ? personType(resolved.person).archetypeLabel : fallback;
}

/** No directory record answers the key: offer same-name records, FEC data, or nothing. */
async function buildUnresolvedDossier(
  ctx: ArchetypeDossierContext,
  resolved: ResolvedEntityGraphRecord
): Promise<LiveArchetypeDossier> {
  const { spec, archetype, key, rollupMode } = ctx;
  if (resolved.nameCandidates.length > 1) {
    return buildCandidateMatchesDossier(
      spec,
      key,
      rollupMode,
      resolved.nameCandidates,
      'Type and place'
    );
  }
  if (archetype === 'pac-committee' && FEC_COMMITTEE_ID.test(key)) {
    const committee = await buildPacCommitteeDossier(spec, key, rollupMode);
    if (committee) return committee;
  }
  return buildNotFoundDossier(spec, key, rollupMode);
}

export async function buildEntityGraphDossier(
  ctx: ArchetypeDossierContext
): Promise<LiveArchetypeDossier> {
  const { spec, archetype, key, rollupMode, data } = ctx;
  if (archetype === 'federal-agency' && resolveAgencyRecordForKey(data, key)) {
    return loadAgencyDossier(ctx);
  }

  const resolved = resolveEntityGraphRecord(data, spec, archetype, key);
  if (!safeRecordTree(resolved)) return buildNotFoundDossier(spec, key, rollupMode);
  if (resolved.isUnresolvedEntity) return buildUnresolvedDossier(ctx, resolved);

  const { resolvedOrg, exactCommittee, person, canonicalEntityId } = resolved;
  const orgArchetype = resolvedOrg
    ? archetypeForOrgKind(resolvedOrg.orgKind, data.agencyByOrg.has(resolvedOrg.orgId))
    : undefined;
  if (orgArchetype && orgArchetype !== archetype) {
    return buildNotFoundDossier(spec, key, rollupMode);
  }
  const resolvedArchetype = person ? personType(person).archetype : orgArchetype ?? archetype;

  const { externalLinks, identifiers } = buildEntityGraphLinksAndIdentifiers(data, resolved);
  const { plainSummary, stats } = buildEntityGraphSummaryAndStats(data.projectedAsOfDate, resolved);
  const opening: RecordOpening = {
    archetype: resolvedArchetype,
    archetypeLabel: recordTypeLabel(resolved, spec.label),
    title: normalizeDisplayName(resolved.displayTitle),
    subtitle: describeSubtitle(resolved, spec.label),
    identifiersHeading: exactCommittee
      ? 'Committee record'
      : person
        ? 'Person record'
        : resolvedArchetype === 'federal-agency'
          ? 'Agency record'
          : 'Organization record',
    identifiers,
  };
  ctx.showOpening?.(opening);
  const [enrichment, relationships, finances] = await Promise.all([
    loadEnrichment(ctx, resolved, resolvedArchetype),
    withJudgeStatus(resolved.matchedEdges),
    readFinances(resolved),
  ]);
  const extraLinks = (enrichment.externalLinks ?? []).filter(
    (extra) => !externalLinks.some((link) => link.url === extra.url)
  );
  // The member profile brings its own, fuller list of terms.
  const hasMemberTerms = enrichment.tables.some((t) => t.id === 'member-terms');
  const baseTables = buildDirectoryTables(resolved).filter(
    (t) => !(hasMemberTerms && t.id === 'congressional-service')
  );

  // A company can have one more figure than the rest: that no meeting was found, which a reader would else not know.
  const mostStats = resolvedArchetype === 'corporate-family' ? Math.max(MAX_STATS, 1 + enrichment.stats.length) : MAX_STATS;
  const credits = [...creditsOf(resolved), ...(person?.credits ?? []), ...(resolvedOrg?.credits ?? [])];
  return {
    ...opening,
    ...(credits.length && { credits }),
    identifiers: identifiers.map((fact) => (finances && fact.system === 'ein' ? { ...fact, destination: finances.page } : fact)),
    key: canonicalEntityId || key,
    engineGroup: spec.engineGroup,
    suggestedSearchQuery: resolved.displayTitle,
    catalogSources: exactCommittee
      ? ['congressional-tech', ...(resolved.committeeOrg ? ['spicyentities'] : [])]
      : person
        ? ['spicyentities', ...(person.terms.length ? ['congressional-tech'] : [])]
        : spec.catalogs,
    servingTable: exactCommittee
      ? 'congressional-tech.committees'
      : person
        ? 'person_crosswalk'
        : spec.servingTable,
    rollupMode,
    supportsParentRollup: Boolean(resolved.parentOrg),
    parentOrg: resolved.parentOrg,
    ...(data.projectedAsOfDate ? { asOfDate: data.projectedAsOfDate } : {}),
    inConnectionGraph: Boolean(resolved.resolvedGraphNode),
    graphNodeId: resolved.resolvedGraphNode?.id,
    conflictCount: resolved.conflictCount,
    plainSummary,
    whyItMatters: '',
    externalLinks: [...externalLinks, ...extraLinks],
    // Source figures (awards, filings) follow the record count, ahead of the link counts.
    stats: [...stats.slice(0, 1), ...enrichment.stats, ...stats.slice(1)].slice(0, mostStats),
    relationships,
    videos: enrichment.videos,
    destinations: profileDestinations(data, relationships),
    tables: [...baseTables, ...enrichment.tables, ...(finances?.tables ?? []), ...buildNameTables(ctx, resolved)],
    ddkTables: buildEntityGraphDdkTables(
      resolved,
      data.names.byId.get(canonicalEntityId ?? ''),
      [...enrichment.ddkTables, ...(finances?.ddkTables ?? [])]
    ),
  };
}
