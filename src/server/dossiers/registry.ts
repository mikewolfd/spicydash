import { ALL_ARCHETYPES, type ArchetypeSpec } from '../../data/archetypeRegistry.ts';
import type {
  EntityArchetypeId,
  RollupMode,
} from '../../types/navigation.ts';
import type { LiveArchetypeDossier, ShowOpening } from '../../types/entities.ts';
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
import { DEFINED_BUILDERS } from './definedRecords/index.ts';
import type { SpecializedDossierBuilder } from './dossierHelpers.ts';
import { isSettledByLists, linkedRecords, listsForLinks, validateDossierDestinations } from './linkValidator.ts';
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
    const specialized = await specializedBuilder(ctx.spec, ctx.key, ctx.rollupMode, ctx.showOpening);
    return specialized ? addConnections(ctx, specialized) : buildEntityGraphDossier(ctx);
  };
}

/**
 * Records outside the directory of people and organizations. Their pages have no relationships and
 * need the directory's lists only to check links, so they are read without waiting for those lists.
 */
export const STANDALONE_RECORDS = {
  'healthcare-provider': buildHealthcareProviderDossier,
  'foreign-principal': buildForeignPrincipalDossier,
  'bill-diff': buildBillDiffDossier,
  'federal-rule': buildFederalRuleDossier,
  'court-case': buildCourtCaseDossier,
  'hearing-video': buildHearingVideoDossier,
  'place-district': buildPlaceDistrictDossier,
  ...DEFINED_BUILDERS,
} satisfies Partial<Record<EntityArchetypeId, SpecializedDossierBuilder>>;

type StandaloneRecordType = keyof typeof STANDALONE_RECORDS;

function isStandaloneRecordType(archetype: EntityArchetypeId): archetype is StandaloneRecordType {
  return archetype in STANDALONE_RECORDS;
}

export const DIRECTORY_RECORDS: Record<Exclude<EntityArchetypeId, StandaloneRecordType>, ArchetypeDossierBuilder> = {
  // Engine A: People
  'member-of-congress': (ctx) =>
    withSpecializedFallback((spec, key, rollupMode, showOpening) =>
      buildMemberOfCongressDossier(
        spec,
        key,
        rollupMode,
        showOpening,
        ctx.data.people.byExternal.get(key.toLowerCase()),
        async (bioguideId) => {
          const id = bioguideId.toLowerCase();
          return ctx.data.people.byExternal.get(id) ?? (await loadDirectory({ about: [bioguideId] })).people.byExternal.get(id);
        }
      )
    )(ctx),
  'federal-judge': (ctx) => {
    const key = judgeRecordKey(ctx.data, ctx.key) ?? ctx.key;
    return withSpecializedFallback(buildFederalJudgeDossier)({ ...ctx, key });
  },
  'executive-official': buildEntityGraphDossier,
  'lobbyist-witness': buildEntityGraphDossier,
  'corporate-insider': buildEntityGraphDossier,

  // Engine B: Organizations & Institutions
  'corporate-family': buildEntityGraphDossier,
  'nonprofit-527': withSpecializedFallback(buildNonprofit527Dossier),
  'pac-committee': buildEntityGraphDossier,
  'hospital-research': withSpecializedFallback(buildHospitalResearchDossier),
  'federal-agency': (ctx) => loadAgencyDossier(ctx, buildEntityGraphDossier),
  'congressional-committee': buildEntityGraphDossier,

  // Engine C: Legal, Policy & Concepts
  'popular-act': buildPopularActDossier,
  'executive-order': buildExecutiveOrderDossier,
  court: buildEntityGraphDossier,
  'atlas-concept': buildAtlasConceptDossier,
};

/**
 * Turns links to records we do not have into plain text. Whole lists settle most links; each of
 * the rest costs two files of about 20 KB, and a bill can name 900 subjects and cosponsors.
 */
async function validateLinks(dossier: LiveArchetypeDossier): Promise<LiveArchetypeDossier> {
  const records = linkedRecords(dossier);
  const needed = listsForLinks(records);
  const lists = await loadDirectory(needed);
  const linked = records.filter((record) => !isSettledByLists(lists, record)).map(({ key }) => key);
  return validateDossierDestinations(linked.length > 0 ? await loadDirectory({ ...needed, linked }) : lists, dossier);
}

export async function getArchetypeDossier(
  archetype: EntityArchetypeId,
  rawKey: string,
  rollupMode: RollupMode = 'parent',
  showOpening?: ShowOpening
): Promise<LiveArchetypeDossier> {
  const spec = findArchetypeSpec(archetype);
  if (!spec) {
    throw new Error(`Unsupported archetype: ${archetype}`);
  }
  const key = rawKey.trim().slice(0, 1024);
  if (!key || isPlaceholderEntityKey(key)) {
    return buildNotFoundDossier(spec, key, rollupMode);
  }
  let dossier: LiveArchetypeDossier;
  if (isStandaloneRecordType(archetype)) {
    const build: SpecializedDossierBuilder = STANDALONE_RECORDS[archetype];
    dossier = (await build(spec, key, rollupMode, showOpening)) ?? buildNotFoundDossier(spec, key, rollupMode);
  } else {
    const data = await loadDirectory({ about: isDirectoryRecordType(archetype) || archetype === 'atlas-concept' ? [key] : [] });
    const person = data.people.byId.get(key.toLowerCase());
    const pageKey = person && personPageKey(person);
    if (pageKey && pageKey !== person.id) {
      return getArchetypeDossier('member-of-congress', pageKey, rollupMode, showOpening);
    }
    dossier = await DIRECTORY_RECORDS[archetype]({ spec, archetype, key, rollupMode, data, showOpening });
  }
  // Every record can show its heading while the links are checked. A topic opens another page.
  if (!dossier.notFound && !dossier.topicSlug) showOpening?.(dossier);
  // The build has checked the links of the profiles that it writes, with the whole directory at hand.
  if (archetype === 'federal-agency' && dossier.key.startsWith('urn:ref:federal-register-agency:')) {
    return dossier;
  }
  return validateLinks(dossier);
}
