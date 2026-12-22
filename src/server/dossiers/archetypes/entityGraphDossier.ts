import { ALL_22_ARCHETYPES } from '../../../data/archetypeRegistry.ts';
import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import { asNumber as n, asString as s } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { TtlCache } from '../../../utils/ttlCache.ts';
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
import { readCachedDossierSlice } from '../dossierHelpers.ts';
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

interface FjcJudgeTermStatus {
  isCurrentlyActive: boolean;
  seniorStatusDate?: string;
  terminationDate?: string;
  terminationReason?: string;
  latestServiceOrdinal: number;
}

interface FjcStatusIndex {
  byNormalizedName: Map<string, FjcJudgeTermStatus>;
  byLastAndFirstInitial: Map<string, FjcJudgeTermStatus[]>;
}

const FJC_STATUS_CACHE = new TtlCache<FjcStatusIndex>({
  ttlMs: 10 * 60 * 1000,
  maxEntries: 2,
});

function normFjcJudgeName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\b(?:jr|sr|ii|iii|iv|v)\b\.?/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseFjcIsoDate(raw: unknown): string {
  if (!raw) return '';
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  const str = String(raw).trim();
  const m = str.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

async function buildFjcStatusIndex(): Promise<FjcStatusIndex> {
  const [judgesSlice, termsSlice] = await Promise.all([
    readCachedDossierSlice(
      'fjc_judges',
      ['nid', 'first_name', 'middle_name_raw', 'last_name'],
      5500
    ),
    readCachedDossierSlice(
      'fjc_service_terms',
      ['nid', 'service_ordinal', 'senior_status_date', 'termination_date', 'termination_reason_raw'],
      5500
    ),
  ]);

  if (
    judgesSlice.coverage?.state === 'partial_sample' ||
    termsSlice.coverage?.state === 'partial_sample'
  ) {
    logDegradedRead(
      'multiCatalog',
      'fjcStatusIndexCoverage',
      new Error(
        `Truncated FJC slice: judges=${judgesSlice.rows.length}, terms=${termsSlice.rows.length}`
      )
    );
  }

  const latestByNid = new Map<string, FjcJudgeTermStatus>();
  for (const row of termsSlice.rows) {
    const nid = s(row.nid).trim();
    if (!nid) continue;
    const ord = n(row.service_ordinal);
    const seniorDate = parseFjcIsoDate(row.senior_status_date);
    const termDate = parseFjcIsoDate(row.termination_date);
    const termReason = s(row.termination_reason_raw).trim();
    const isActiveTerm = !seniorDate && !termDate;

    const prev = latestByNid.get(nid);
    if (!prev || ord >= prev.latestServiceOrdinal) {
      latestByNid.set(nid, {
        isCurrentlyActive: isActiveTerm,
        seniorStatusDate: seniorDate || undefined,
        terminationDate: termDate || undefined,
        terminationReason: termReason || undefined,
        latestServiceOrdinal: ord,
      });
    }
  }

  const byNormalizedName = new Map<string, FjcJudgeTermStatus>();
  const byLastAndFirstInitial = new Map<string, FjcJudgeTermStatus[]>();

  for (const j of judgesSlice.rows) {
    const nid = s(j.nid).trim();
    const status = latestByNid.get(nid);
    if (!status) continue;
    const first = s(j.first_name).trim();
    const middle = s(j.middle_name_raw).trim();
    const last = s(j.last_name).trim();
    if (!first || !last) continue;

    const shortKey = normFjcJudgeName(`${first} ${last}`);
    const fullKey = normFjcJudgeName(`${first} ${middle} ${last}`);
    if (shortKey && !byNormalizedName.has(shortKey)) {
      byNormalizedName.set(shortKey, status);
    }
    if (fullKey && !byNormalizedName.has(fullKey)) {
      byNormalizedName.set(fullKey, status);
    }
    const fi = `${normFjcJudgeName(last)}:${normFjcJudgeName(first).charAt(0)}`;
    const bucket = byLastAndFirstInitial.get(fi);
    if (bucket) bucket.push(status);
    else byLastAndFirstInitial.set(fi, [status]);
  }

  return { byNormalizedName, byLastAndFirstInitial };
}

function lookupFjcJudgeStatus(
  index: FjcStatusIndex,
  judgeName: string
): FjcJudgeTermStatus | undefined {
  const exact = index.byNormalizedName.get(normFjcJudgeName(judgeName));
  if (exact) return exact;
  const parts = normFjcJudgeName(judgeName).split(' ').filter(Boolean);
  if (parts.length < 2) return undefined;
  const first = parts[0];
  const last = parts[parts.length - 1];
  const candidates = index.byLastAndFirstInitial.get(`${last}:${first.charAt(0)}`);
  if (candidates && candidates.length === 1) return candidates[0];
  return undefined;
}

async function reconcileCourtJudgeEdges(
  edges: LiveArchetypeDossier['relationships']
): Promise<LiveArchetypeDossier['relationships']> {
  const hasJudgeEdges = edges.some(
    (e) => e.relationshipType === 'judge_of' || e.relationshipType === 'appointed_to'
  );
  if (!hasJudgeEdges) return edges;

  const index = await FJC_STATUS_CACHE.getOrLoad('fjc-status', buildFjcStatusIndex);
  return edges.map((edge) => {
    if (edge.relationshipType !== 'judge_of' && edge.relationshipType !== 'appointed_to') {
      return edge;
    }
    const status = lookupFjcJudgeStatus(index, edge.subjectLabel);
    if (!status || status.isCurrentlyActive) return edge;

    const endDate = status.terminationDate || status.seniorStatusDate || edge.validThrough;
    const statusTag = status.seniorStatusDate
      ? `Senior/retired status ${status.seniorStatusDate}`
      : status.terminationDate
        ? `Service ended ${status.terminationDate}${status.terminationReason ? ` (${status.terminationReason})` : ''}`
        : '';
    const nextDetail =
      statusTag &&
      !(edge.roleDetail ?? '').toLowerCase().includes('senior') &&
      !(edge.roleDetail ?? '').toLowerCase().includes('retired')
        ? edge.roleDetail
          ? `${edge.roleDetail} · ${statusTag}`
          : statusTag
        : edge.roleDetail;
    return {
      ...edge,
      isCurrent: false,
      ...(endDate ? { validThrough: endDate } : {}),
      ...(nextDetail ? { roleDetail: nextDetail } : {}),
    };
  });
}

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

  const finalRelationships =
    !isUnresolvedEntity && resolvedArchetype === 'court'
      ? await reconcileCourtJudgeEdges(matchedEdges).catch((err) => {
          logDegradedRead('multiCatalog', 'reconcileCourtJudgeEdges', err);
          return matchedEdges;
        })
      : matchedEdges;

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
    ...(data.projectedAsOfDate ? { asOfDate: data.projectedAsOfDate } : {}),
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
    relationships: finalRelationships,
    destinations: profileDestinations(data, finalRelationships, notableTwoHopPaths),
    tables: finalTables,
    ddkTables: buildEntityGraphDdkTables(resolved, otherNames, extraEnrichmentDdk),
  };
}
