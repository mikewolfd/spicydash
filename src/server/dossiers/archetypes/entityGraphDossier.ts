import { ALL_22_ARCHETYPES } from '../../../data/archetypeRegistry.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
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
import {
  buildNotFoundDossier,
  type ArchetypeDossierContext,
} from '../dossierContext.ts';
import { enrichCorporateFamilyDossier } from './corporateFamilyEnricher.ts';
import {
  buildEntityGraphDdkTables,
  buildEntityGraphLinksAndIdentifiers,
  buildEntityGraphRelationshipsTable,
  buildEntityGraphSummaryAndStats,
} from './entityGraphDossierTransforms.ts';
import { resolveEntityGraphRecord } from './entityGraphResolver.ts';
import { buildFederalAgencyDossier } from './federalAgencyDossier.ts';
import { buildMemberOfCongressDossier } from './memberOfCongressDossier.ts';
import {
  buildPacCommitteeDossier,
  enrichPacCommitteeDossier,
} from './pacCommitteeDossier.ts';

export async function buildEntityGraphDossier(
  ctx: ArchetypeDossierContext
): Promise<LiveArchetypeDossier> {
  const { spec, archetype, key, rollupMode, data } = ctx;

  if (archetype === 'federal-agency' && data.agencyByOrg.has(key)) {
    return buildFederalAgencyDossier(ctx);
  }

  const resolved = resolveEntityGraphRecord(data, spec, archetype, key);
  const {
    resolvedOrg,
    exactCommittee,
    committeeOrg,
    person,
    canonicalEntityId,
    matchedEdges,
    parentOrg,
    conflictCount,
    nominationTitle,
    displayTitle,
    resolvedGraphNode,
    notableTwoHopPaths,
    isUnresolvedEntity,
  } = resolved;

  if (resolvedOrg) {
    const isLinkedAgency = data.agencyByOrg.has(resolvedOrg.orgId);
    const expectedOrgArchetype = archetypeForOrgKind(resolvedOrg.orgKind, isLinkedAgency);
    if (archetype !== expectedOrgArchetype) {
      return buildNotFoundDossier(spec, key, rollupMode);
    }
  }

  const { externalLinks, identifiers } = buildEntityGraphLinksAndIdentifiers(data, resolved);
  const { plainSummary, stats } = buildEntityGraphSummaryAndStats(
    data.projectedAsOfDate,
    resolved
  );
  const tables = buildEntityGraphRelationshipsTable(resolved);

  const resolvedSubtitle = exactCommittee
    ? [
        exactCommittee.chamber
          ? `${exactCommittee.chamber.charAt(0).toUpperCase() + exactCommittee.chamber.slice(1)} committee`
          : 'Congressional committee',
        exactCommittee.system_code.toUpperCase(),
        exactCommittee.is_current ? 'Active' : 'Historical',
      ].join(' · ')
    : resolvedOrg
      ? [
          formatOrgKindLabel(resolvedOrg.orgKind),
          resolvedOrg.secCik
            ? `SEC CIK ${resolvedOrg.secCik}`
            : resolvedOrg.fecCommitteeId
              ? `FEC ${resolvedOrg.fecCommitteeId}`
              : resolvedOrg.uei
                ? `UEI ${resolvedOrg.uei}`
                : '',
          resolvedOrg.state,
        ]
          .filter(Boolean)
          .join(' · ')
      : nominationTitle
        ? 'Presidential nomination record'
        : spec.label;

  if (person) {
    if (person.terms.length) tables.unshift(termTable(person));
    if (person.names.length) tables.push(namesTable(person.names, true));
  }
  if (exactCommittee?.names.length) tables.push(committeeNameHistory(exactCommittee));
  const otherNames = data.names.byId.get(canonicalEntityId ?? '');
  if (otherNames?.length) tables.push(namesTable(otherNames));

  if (isUnresolvedEntity && archetype === 'pac-committee') {
    try {
      const pacFallback = await buildPacCommitteeDossier(spec, key, rollupMode);
      if (pacFallback) return pacFallback;
    } catch (err) {
      logDegradedRead('multiCatalog', 'pacFallbackDossier', err);
    }
  }

  const extraEnrichmentTables: LiveArchetypeDossier['tables'] = [];
  const extraEnrichmentStats: LiveArchetypeDossier['stats'] = [];
  const extraEnrichmentDdk: LiveArchetypeDossier['ddkTables'] = [];

  const isLinkedAgencyForOrg = resolvedOrg ? data.agencyByOrg.has(resolvedOrg.orgId) : false;
  const resolvedArchetype = person
    ? personType(person).archetype
    : resolvedOrg
      ? archetypeForOrgKind(resolvedOrg.orgKind, isLinkedAgencyForOrg)
      : archetype;

  const isCorporateEnrichableOrg =
    resolvedOrg?.orgKind === 'sec_registrant' ||
    resolvedOrg?.orgKind === 'sam_registrant' ||
    resolvedOrg?.orgKind === 'fdic_insured_institution' ||
    resolvedOrg?.orgKind === 'lda_client' ||
    resolvedOrg?.orgKind === 'lda_registrant';

  if (
    !isUnresolvedEntity &&
    (isCorporateEnrichableOrg || (!resolvedOrg && resolvedArchetype === 'corporate-family'))
  ) {
    try {
      const corp = await enrichCorporateFamilyDossier({
        name: displayTitle,
        secCik: resolvedOrg?.secCik,
      });
      extraEnrichmentTables.push(...corp.tables);
      extraEnrichmentStats.push(...corp.stats);
      extraEnrichmentDdk.push(...corp.ddkTables);
    } catch (err) {
      logDegradedRead('multiCatalog', 'enrichCorporateFamily', err);
    }
  } else if (
    !isUnresolvedEntity &&
    (resolvedArchetype === 'pac-committee' ||
      resolvedOrg?.orgKind === 'political_committee')
  ) {
    try {
      const pac = await enrichPacCommitteeDossier({
        name: displayTitle,
        fecCommitteeId:
          resolvedOrg?.fecCommitteeId || (/^C\d{8}$/i.test(key) ? key.toUpperCase() : undefined),
      });
      extraEnrichmentTables.push(...pac.tables);
      extraEnrichmentStats.push(...pac.stats);
      extraEnrichmentDdk.push(...pac.ddkTables);
    } catch (err) {
      logDegradedRead('multiCatalog', 'enrichPacCommittee', err);
    }
  } else if (
    !isUnresolvedEntity &&
    person &&
    (resolvedArchetype === 'member-of-congress' || Boolean(person.bioguide))
  ) {
    try {
      const lookupKey = person.bioguide || displayTitle;
      const memberSpec = ALL_22_ARCHETYPES.find((a) => a.id === 'member-of-congress') ?? spec;
      const memberDossier = await buildMemberOfCongressDossier(memberSpec, lookupKey, rollupMode);
      if (memberDossier) {
        extraEnrichmentTables.push(...memberDossier.tables);
        extraEnrichmentStats.push(...memberDossier.stats);
        extraEnrichmentDdk.push(...memberDossier.ddkTables);
        for (const ext of memberDossier.externalLinks ?? []) {
          if (!externalLinks.some((l) => l.url === ext.url)) {
            externalLinks.push(ext);
          }
        }
      }
    } catch (err) {
      logDegradedRead('multiCatalog', 'enrichMemberOfCongress', err);
    }
  }

  const hasMemberTermsTable = extraEnrichmentTables.some((t) => t.id === 'member-terms');
  const dedupedBaseTables = hasMemberTermsTable
    ? tables.filter((t) => t.id !== 'congressional-service')
    : tables;
  const finalTables = [...dedupedBaseTables, ...extraEnrichmentTables];
  const finalStats = [...stats, ...extraEnrichmentStats].slice(0, 6);

  return {
    key: canonicalEntityId || key,
    archetype: resolvedArchetype,
    archetypeLabel: nominationTitle
      ? 'Presidential nomination'
      : resolvedOrg
        ? formatOrgKindLabel(resolvedOrg.orgKind)
        : person
          ? personType(person).archetypeLabel
          : spec.label,
    engineGroup: spec.engineGroup,
    title: normalizeDisplayName(displayTitle),
    subtitle: isUnresolvedEntity
      ? `No matching ${spec.label.toLowerCase()} record found`
      : person
        ? personSummary(person)
        : resolvedSubtitle,
    notFound: isUnresolvedEntity ? true : undefined,
    suggestedSearchQuery: displayTitle,
    catalogSources: exactCommittee
      ? ['congressional-tech', ...(committeeOrg ? ['spicyentities'] : [])]
      : person
        ? ['spicyentities', ...(person.terms.length ? ['congressional-tech'] : [])]
        : spec.catalogs,
    servingTable: exactCommittee
      ? 'congressional-tech.committees'
      : person
        ? 'person_crosswalk'
        : spec.servingTable,
    rollupMode,
    supportsParentRollup: Boolean(parentOrg),
    parentOrg,
    inConnectionGraph: Boolean(resolvedGraphNode),
    graphNodeId: resolvedGraphNode?.id,
    notableTwoHopPaths,
    conflictCount,
    plainSummary,
    whyItMatters: '',
    externalLinks,
    identifiersHeading: exactCommittee
      ? 'Committee record'
      : person
        ? 'Person record'
        : 'Organization record',
    identifiers,
    stats: finalStats,
    relationships: matchedEdges,
    destinations: profileDestinations(data, matchedEdges, notableTwoHopPaths),
    tables: finalTables,
    ddkTables: buildEntityGraphDdkTables(resolved, otherNames, extraEnrichmentDdk),
  };
}
