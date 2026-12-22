import { ALL_ARCHETYPES, type ArchetypeSpec } from '../../data/archetypeRegistry.ts';
import type {
  EntityArchetypeId,
  RollupMode,
} from '../../types/navigation.ts';
import type { LiveArchetypeDossier } from '../../types/entities.ts';
import { isPlaceholderEntityKey } from '../../utils/civicPrimitives.ts';
import { judgeRecordKey } from './exactEntityIds.ts';
import { getMultiCatalogData } from '../graph/graphStore.ts';
import {
  attachGraphConnectionsToDossier,
  buildNotFoundDossier,
  type ArchetypeDossierBuilder,
} from './dossierContext.ts';
import type { SpecializedDossierBuilder } from './dossierHelpers.ts';
import { validateDossierDestinations } from './linkValidator.ts';
import { buildAtlasConceptDossier } from './archetypes/atlasConceptDossier.ts';
import { buildBillDiffDossier } from './archetypes/billDiffDossier.ts';
import { buildCourtCaseDossier } from './archetypes/courtCaseDossier.ts';
import { buildEntityGraphDossier } from './archetypes/entityGraphDossier.ts';
import { buildExecutiveOrderDossier } from './archetypes/executiveOrderDossier.ts';
import { buildFederalAgencyDossier } from './archetypes/federalAgencyDossier.ts';
import { buildFederalJudgeDossier } from './archetypes/federalJudgeDossier.ts';
import { buildFederalRuleDossier } from './archetypes/federalRuleDossier.ts';
import { buildForeignPrincipalDossier } from './archetypes/foreignPrincipalDossier.ts';
import { buildHealthcareProviderDossier } from './archetypes/healthcareProviderDossier.ts';
import { buildHearingVideoDossier } from './archetypes/hearingVideoDossier.ts';
import { buildHospitalResearchDossier } from './archetypes/hospitalResearchDossier.ts';
import { buildMemberOfCongressDossier } from './archetypes/memberOfCongressDossier.ts';
import { buildNonprofit527Dossier } from './archetypes/nonprofit527Dossier.ts';
import { buildPlaceDistrictDossier } from './archetypes/placeDistrictDossier.ts';
import { buildPopularActDossier } from './archetypes/popularActDossier.ts';

function findArchetypeSpec(archetype: EntityArchetypeId): ArchetypeSpec | undefined {
  return ALL_ARCHETYPES.find((spec) => spec.id === archetype);
}

function withSpecializedFallback(
  specializedBuilder: SpecializedDossierBuilder
): ArchetypeDossierBuilder {
  return async (ctx) => {
    const specialized = await specializedBuilder(ctx.spec, ctx.key, ctx.rollupMode);
    if (specialized) {
      return attachGraphConnectionsToDossier(ctx.data, specialized);
    }
    return buildEntityGraphDossier(ctx);
  };
}

/** For record types that never appear in the relationship graph: no match means not found. */
function withNotFound(specializedBuilder: SpecializedDossierBuilder): ArchetypeDossierBuilder {
  return async (ctx) => {
    const specialized = await specializedBuilder(ctx.spec, ctx.key, ctx.rollupMode);
    return specialized
      ? attachGraphConnectionsToDossier(ctx.data, specialized)
      : buildNotFoundDossier(ctx.spec, ctx.key, ctx.rollupMode);
  };
}

export const DOSSIER_REGISTRY: Record<EntityArchetypeId, ArchetypeDossierBuilder> = {
  // Engine A: People (6)
  'member-of-congress': withSpecializedFallback(buildMemberOfCongressDossier),
  'federal-judge': (ctx) => {
    const key = judgeRecordKey(ctx.data, ctx.key) ?? ctx.key;
    return withSpecializedFallback(buildFederalJudgeDossier)({ ...ctx, key });
  },
  'executive-official': buildEntityGraphDossier,
  'lobbyist-witness': buildEntityGraphDossier,
  'corporate-insider': buildEntityGraphDossier,
  'healthcare-provider': withNotFound(buildHealthcareProviderDossier),

  // Engine B: Organizations & Institutions (7)
  'corporate-family': buildEntityGraphDossier,
  'nonprofit-527': withSpecializedFallback(buildNonprofit527Dossier),
  'pac-committee': buildEntityGraphDossier,
  'hospital-research': withSpecializedFallback(buildHospitalResearchDossier),
  'federal-agency': buildFederalAgencyDossier,
  'foreign-principal': withNotFound(buildForeignPrincipalDossier),
  'congressional-committee': buildEntityGraphDossier,

  // Engine C: Legal, Policy & Concepts (8)
  'popular-act': buildPopularActDossier,
  'usc-section': buildPopularActDossier,
  'bill-diff': withNotFound(buildBillDiffDossier),
  'federal-rule': withNotFound(buildFederalRuleDossier),
  'executive-order': buildExecutiveOrderDossier,
  'court-case': withNotFound(buildCourtCaseDossier),
  court: buildEntityGraphDossier,
  'hearing-video': withNotFound(buildHearingVideoDossier),
  'atlas-concept': buildAtlasConceptDossier,

  // Engine D: Geography (1)
  'place-district': withNotFound(buildPlaceDistrictDossier),
};

export async function getArchetypeDossier(
  archetype: EntityArchetypeId,
  rawKey: string,
  rollupMode: RollupMode = 'parent'
): Promise<LiveArchetypeDossier> {
  const spec = findArchetypeSpec(archetype);
  if (!spec) {
    throw new Error(`Unsupported archetype: ${archetype}`);
  }
  const key = rawKey.trim().slice(0, 1024);
  if (!key || isPlaceholderEntityKey(key)) {
    return buildNotFoundDossier(spec, key, rollupMode);
  }
  const data = await getMultiCatalogData();
  const builder = DOSSIER_REGISTRY[archetype];
  const dossier = await builder({ spec, archetype, key, rollupMode, data });
  return validateDossierDestinations(data, dossier);
}
