import { ALL_ARCHETYPES, type ArchetypeSpec } from '../../data/archetypeRegistry.ts';
import type {
  EntityArchetypeId,
  RollupMode,
} from '../../types/navigation.ts';
import type { LiveArchetypeDossier } from '../../types/entities.ts';
import { isPlaceholderEntityKey } from '../../utils/civicPrimitives.ts';
import { isDirectoryRecordType, judgeRecordKey } from './exactEntityIds.ts';
import { personPageKey } from '../directory.ts';
import { loadDirectory } from '../graph/directoryReader.ts';
import {
  attachGraphConnectionsToDossier,
  buildNotFoundDossier,
  type ArchetypeDossierBuilder,
  type ArchetypeDossierContext,
} from './dossierContext.ts';
import type { SpecializedDossierBuilder } from './dossierHelpers.ts';
import { isProvenByLists, linkedRecords, validateDossierDestinations } from './linkValidator.ts';
import { buildAtlasConceptDossier } from './archetypes/atlasConceptDossier.ts';
import { buildBillDiffDossier } from './archetypes/billDiffDossier.ts';
import { buildCourtCaseDossier } from './archetypes/courtCaseDossier.ts';
import { buildEntityGraphDossier } from './archetypes/entityGraphDossier.ts';
import { buildExecutiveOrderDossier } from './archetypes/executiveOrderDossier.ts';
import { loadAgencyDossier } from './archetypes/agencyPage.ts';
import { buildFederalJudgeDossier } from './archetypes/federalJudgeDossier.ts';
import { buildFederalRuleDossier } from './archetypes/federalRuleDossier.ts';
import { buildForeignPrincipalDossier } from './archetypes/foreignPrincipalDossier.ts';
import { buildHealthcareProviderDossier } from './archetypes/healthcareProviderDossier.ts';
import { buildHearingVideoDossier } from './archetypes/hearingVideoDossier.ts';
import { buildHospitalResearchDossier } from './archetypes/hospitalResearchDossier.ts';
import { addMemberDirectoryFacts } from './archetypes/memberDirectory.ts';
import { buildMemberOfCongressDossier } from './archetypes/memberOfCongressDossier.ts';
import { buildNonprofit527Dossier } from './archetypes/nonprofit527Dossier.ts';
import { buildPlaceDistrictDossier } from './archetypes/placeDistrictDossier.ts';
import { buildPopularActDossier } from './archetypes/popularActDossier.ts';

function findArchetypeSpec(archetype: EntityArchetypeId): ArchetypeSpec | undefined {
  return ALL_ARCHETYPES.find((spec) => spec.id === archetype);
}

/** The source tables add official numbers that can lead to the record's relationships. */
async function addConnections(
  { spec, key, data }: ArchetypeDossierContext,
  dossier: LiveArchetypeDossier
): Promise<LiveArchetypeDossier> {
  if (!isDirectoryRecordType(dossier.archetype)) return dossier;
  const numbers = dossier.identifiers.map(({ value }) => value).filter(Boolean);
  const known = data.csrIndex.getNodeById(key) ? data : await loadDirectory({ about: [key, dossier.key, ...numbers] });
  const connected = attachGraphConnectionsToDossier(known, dossier);
  return dossier.archetype === 'member-of-congress'
    ? addMemberDirectoryFacts({ spec, data: known }, connected)
    : connected;
}

function withSpecializedFallback(
  specializedBuilder: SpecializedDossierBuilder
): ArchetypeDossierBuilder {
  return async (ctx) => {
    const specialized = await specializedBuilder(ctx.spec, ctx.key, ctx.rollupMode);
    return specialized ? addConnections(ctx, specialized) : buildEntityGraphDossier(ctx);
  };
}

/** For record types that never appear in the relationship graph: no match means not found. */
function withNotFound(specializedBuilder: SpecializedDossierBuilder): ArchetypeDossierBuilder {
  return async (ctx) => {
    const specialized = await specializedBuilder(ctx.spec, ctx.key, ctx.rollupMode);
    return specialized
      ? addConnections(ctx, specialized)
      : buildNotFoundDossier(ctx.spec, ctx.key, ctx.rollupMode);
  };
}

export const DOSSIER_REGISTRY: Record<EntityArchetypeId, ArchetypeDossierBuilder> = {
  // Engine A: People (6)
  'member-of-congress': (ctx) =>
    withSpecializedFallback((spec, key, rollupMode) =>
      buildMemberOfCongressDossier(spec, key, rollupMode, ctx.data.people.byExternal.get(key.toLowerCase())?.terms)
    )(ctx),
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
  'federal-agency': loadAgencyDossier,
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

/**
 * Turns links to records we do not have into plain text. Whole lists prove most links; each of
 * the rest costs two files of about 20 KB, and a bill can name 900 subjects and cosponsors.
 */
async function validateLinks(dossier: LiveArchetypeDossier): Promise<LiveArchetypeDossier> {
  const records = linkedRecords(dossier.tables);
  const withTopicNames = records.some(({ archetype }) => archetype === 'atlas-concept');
  const lists = await loadDirectory({ withTopicNames });
  const linked = records.filter((record) => !isProvenByLists(lists, record)).map(({ key }) => key);
  return validateDossierDestinations(linked.length > 0 ? await loadDirectory({ linked, withTopicNames }) : lists, dossier);
}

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
  const data = await loadDirectory({ about: isDirectoryRecordType(archetype) || archetype === 'atlas-concept' ? [key] : [] });
  const person = data.people.byId.get(key.toLowerCase());
  const pageKey = person && personPageKey(person);
  if (pageKey && pageKey !== person.id) return getArchetypeDossier('member-of-congress', pageKey, rollupMode);
  const dossier = await DOSSIER_REGISTRY[archetype]({ spec, archetype, key, rollupMode, data });
  return validateLinks(dossier);
}
