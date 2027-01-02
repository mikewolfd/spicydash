import type { LiveArchetypeDossier } from '../../../types/entities.ts';
import { escapeRegExp, isPlaceholderEntityKey } from '../../../utils/civicPrimitives.ts';
import {
  findAgencyRecord,
  getAgencyNameVariants,
} from '../../../utils/federalAgencyMatching.ts';
import {
  buildFederalAgencyStats,
  buildFederalAgencySummary,
} from '../../../utils/federalAgencyProfile.ts';
import { edgesOfRecord } from '../../../utils/edgeLookup.ts';
import { agencyStanding, buildAgencyHistory } from '../../../utils/agencyChanges.ts';
import { buildAgencyLineageStages, UNLISTED_AGENCY } from '../../../utils/graphKernel.ts';
import {
  agencyOfRecordsFilter,
  agencyRecordMatcher,
  agencyRecordsFilter,
  type AgencyRecordMatcher,
} from '../../agencyRecordRules.ts';
import { namesTable } from '../../directory.ts';
import { getAgencyActivitySlices } from '../../graph/agencyActivitySlices.ts';
import { readAgencyPassage } from '../../graph/agencyDescriptions.ts';
import { getExecutiveOrderArchive } from '../../graph/eoArchive.ts';
import { profileDestinations } from '../../graph/graphIndexBuilders.ts';
import type {
  AgencyActivitySlices,
  ExecutiveOrderArchiveRow,
  RefspecAgencyRow,
  MultiCatalogDataCache,
} from '../../graph/graphTypes.ts';
import { linkTo, withAsOfDate } from '../dossierHelpers.ts';
import { warnEmpty } from '../../logger.ts';
import { getLiveManifest } from '../../manifestService.ts';
import { agencyOpenComments, loadOpenDockets, OPEN_COMMENT_SOURCES } from '../../openCommentPeriods.ts';
import { buildStaleDataNotice } from '../../graph/staleFallback.ts';
import {
  buildNotFoundDossier,
  type ArchetypeDossierContext,
} from '../dossierContext.ts';
import {
  buildAgencyDdkTables,
  buildAgencyHierarchyTable,
  humanizeAgencyRelatedEdges,
  isAbolishedAgency,
  abolishedAgencyNote,
  matchAgencyAtlasConcepts,
} from './federalAgencyMatching.ts';
import { SANCTIONS_SCOPE_NOTICE } from '../../../utils/entities/format.ts';
import {
  buildAgencyBudgetAccountsTable,
  buildAgencyExecutiveOrdersTable,
  buildAgencyFccTable,
  buildAgencyGaoTable,
  buildAgencyLegalConceptsTable,
  buildAgencyOiraTable,
} from './federalAgencyTables.ts';

const STANDING_LABELS = { current: 'Federal agency', changing: 'Recently reorganized agency', historical: 'Historical agency' };

function buildAgencyIdentifiersAndLinks(
  agency: RefspecAgencyRow,
  parentAgency: RefspecAgencyRow | undefined,
  isFcc: boolean
): {
  externalLinks: { label: string; url: string }[];
  identifiers: LiveArchetypeDossier['identifiers'];
} {
  const externalLinks: { label: string; url: string }[] = [];
  const frAgencyUrl = agency.slug
    ? `https://www.federalregister.gov/agencies/${encodeURIComponent(agency.slug)}`
    : undefined;
  if (frAgencyUrl) {
    externalLinks.push({ label: 'FederalRegister.gov agency', url: frAgencyUrl });
  }
  const primaryRegCode = agency.regulations_gov_codes[0];
  const regGovUrl = primaryRegCode
    ? `https://www.regulations.gov/search?filter=${encodeURIComponent(primaryRegCode)}`
    : undefined;
  if (regGovUrl) {
    externalLinks.push({
      label: `Search Regulations.gov for ${primaryRegCode}`,
      url: regGovUrl,
    });
  }
  if (isFcc) {
    externalLinks.push({
      label: 'Search FCC filings',
      url: 'https://www.fcc.gov/ecfs/search/search-filings',
    });
  }

  const identifiers: LiveArchetypeDossier['identifiers'] = [];
  if (agency.regulations_gov_codes.length) {
    identifiers.push({
      label: 'Regulations.gov code',
      value: agency.regulations_gov_codes.join(', '),
      system: 'regulations_gov',
      href: regGovUrl,
    });
  }
  if (parentAgency) {
    identifiers.push({ label: 'Parent department', value: parentAgency.name, destination: linkTo('federal-agency', parentAgency.resource_iri) });
  }
  return { externalLinks, identifiers };
}

function matchAgencyOperationalRecords(
  agency: RefspecAgencyRow,
  matcher: AgencyRecordMatcher,
  agencyVariants: string[],
  activitySlices: AgencyActivitySlices,
  eoOrders: ExecutiveOrderArchiveRow[]
) {
  const matchedOira = activitySlices.oiraRules.filter((r) =>
    matcher.ownsReview({ name: r.agencyName, code: r.agencyCode, rin: r.rin })
  );
  const seenOiraRin = new Set<string>();
  const uniqueOira = matchedOira.filter((r) => {
    // Thousands of old reviews carry "Unknown" as their rule number; those are not one rule.
    const k = isPlaceholderEntityKey(r.rin) ? `title:${r.title.toLowerCase()}` : r.rin;
    if (seenOiraRin.has(k)) return false;
    seenOiraRin.add(k);
    return true;
  });

  const oiraExactCount = activitySlices.oiraAgencyPairs
    ? activitySlices.oiraAgencyPairs.filter((p) =>
        matcher.ownsReview({ name: p.agencyName, code: p.agencyCode, rin: p.rin })
      ).length
    : null;

  const matchedGao = activitySlices.gaoRecs.filter((r) => matcher.ownsRecommendation(r.agency));

  const isFcc =
    agency.short_name?.toUpperCase() === 'FCC' ||
    agency.slug === 'federal-communications-commission';
  const matchedFccFilings = isFcc ? activitySlices.fccFilings : [];

  const longVariants = agencyVariants.filter((v) => v.length >= 12);
  const eoRegexes = longVariants.map(
    (v) => new RegExp(`\\b${escapeRegExp(v)}\\b`, 'i')
  );
  const allMatchedOrders =
    eoRegexes.length > 0
      ? eoOrders.filter(
          (o) =>
            o.bodyText &&
            eoRegexes.some((re) => re.test(o.title) || re.test(o.bodyText))
        )
      : [];

  return {
    matchedOira,
    uniqueOira,
    oiraExactCount,
    matchedGao,
    isFcc,
    matchedFccFilings,
    allMatchedOrders,
  };
}

function buildAgencyScopeNotes(
  agency: RefspecAgencyRow,
  agencies: RefspecAgencyRow[]
): string[] {
  const isOfac =
    agency.short_name?.toUpperCase() === 'OFAC' ||
    /foreign-assets-control|ofac/i.test(agency.slug);
  const isIrs =
    agency.short_name?.toUpperCase() === 'IRS' ||
    /internal-revenue-service/i.test(agency.slug);
  const isEac =
    agency.short_name?.toUpperCase() === 'EAC' ||
    /election-assistance-commission/i.test(agency.slug);
  const isUsps =
    agency.short_name?.toUpperCase() === 'USPS' ||
    /postal-service/i.test(agency.slug);
  const notes: string[] = [];
  if (isAbolishedAgency(agency)) notes.push(abolishedAgencyNote(agency, agencies));
  if (isOfac) notes.push(SANCTIONS_SCOPE_NOTICE);
  if (isIrs) {
    notes.push(
      'Most tax regulations were exempt from OIRA review under the 1983–2018 Treasury-OMB Memorandum of Agreement (MOA); newer major tax rules resumed OIRA review after 2018.'
    );
  }
  if (isEac) {
    notes.push(
      'EAC administers the National Mail Voter Registration Form regulations (11 CFR Part 9428); small federal record counts reflect the commission’s narrow statutory mandate.'
    );
  }
  if (isUsps) {
    notes.push(
      'Postal rate and service-change dockets are filed primarily before the Postal Regulatory Commission (PRC), not Regulations.gov.'
    );
  }
  return notes;
}

/** Reads the whole archives of rules, reports and orders, so the build does it once for all agencies. */
export async function buildFederalAgencyDossier(
  ctx: Omit<ArchetypeDossierContext, 'data'> & { data: MultiCatalogDataCache }
): Promise<LiveArchetypeDossier> {
  const { spec, key, rollupMode, data } = ctx;
  const agency = data.agencyByOrg.get(key) ?? findAgencyRecord(data.agencies, key);
  if (!agency) {
    return buildNotFoundDossier(spec, key, rollupMode);
  }

  const agencyName = agency.name;
  const agencyVariants = getAgencyNameVariants(agencyName, agency.short_name);
  const parentAgency = agency.parent
    ? data.agencies.find((a) => a.resource_iri === agency.parent)
    : undefined;

  const agencyNameMap = new Map(data.agencies.map((a) => [a.resource_iri, a.name]));
  const schemeNameMap = new Map(data.atlasSchemes.map((s) => [s.scheme, s.name]));

  const lineageStages = buildAgencyLineageStages(
    agency.resource_iri,
    agencyNameMap,
    data.agencySuccessors,
    data.agencyEvents
  );

  const agencyHistory = buildAgencyHistory(agency.resource_iri, data.agencyEvents, (iri) => {
    const listed = data.agencies.find((a) => a.resource_iri === iri);
    if (!listed) return { name: UNLISTED_AGENCY };
    return { name: listed.name, key: iri, ...(listed.short_name ? { shortName: listed.short_name } : {}) };
  });

  const registryNames = data.agencyAliases.filter((a) => a.fr_resource === agency.resource_iri);
  const aliases = registryNames.filter((a) => a.fr_relation === 'same');
  const orgId = data.agencyOrg.get(agency.resource_iri);
  const agencyNames = data.names.byId.get(orgId ?? '') ?? [];
  // Exclude abolished sub-agencies (e.g., OFHEO dissolved into FHFA in 2008) from active sub-agency counts.
  const subAgencies = data.agencies.filter((a) => a.parent === agency.resource_iri && !isAbolishedAgency(a));

  const [activitySlices, eoArchive, passage, openDockets] = await Promise.all([
    getAgencyActivitySlices(),
    getExecutiveOrderArchive(),
    readAgencyPassage(agency.slug),
    getLiveManifest().then((manifest) => loadOpenDockets(manifest)).catch(warnEmpty('federalAgencyDossier', 'comment_periods')),
  ]);
  // Corrections without an order number are not orders, so they are not counted as such.
  const eoOrders = eoArchive.rows.filter((r) => r.eoNumber);

  const allMatchedEdges = orgId
    ? edgesOfRecord(data.edges, orgId)
    : [];
  const relatedEdges = humanizeAgencyRelatedEdges(allMatchedEdges);

  const resolvedAgencyNode = orgId ? data.csrIndex.getNodeById(orgId) : null;
  const connectedRecordCount = Math.max(
    resolvedAgencyNode?.degree ?? 0,
    allMatchedEdges.length
  );

  const { matchedLegalConcepts, matchedBudgetAccounts } = matchAgencyAtlasConcepts(
    data.atlasConcepts,
    agency,
    agencyName
  );

  const {
    matchedOira,
    uniqueOira,
    oiraExactCount,
    matchedGao,
    isFcc,
    matchedFccFilings,
    allMatchedOrders,
  } = matchAgencyOperationalRecords(
    agency,
    agencyRecordMatcher(data.agencies, agency),
    agencyVariants,
    activitySlices,
    eoOrders
  );

  const { externalLinks, identifiers } = buildAgencyIdentifiersAndLinks(
    agency,
    parentAgency,
    isFcc
  );

  const metricsInput = {
    agencyName,
    shortName: agency.short_name,
    parentName: parentAgency?.name,
    isFcc,
    subAgencyCount: subAgencies.length,
    aliasCount: aliases.length,
    reorgCount: lineageStages.length,
    connectedRecordCount,
    atlasConceptCount: matchedLegalConcepts.length,
    oiraRuleCount: uniqueOira.length,
    oiraExactCount,
    // Only a partly read table counts as a sample.
    oiraSampleSize:
      activitySlices.oiraSampleSize < activitySlices.oiraTableTotalRows
        ? activitySlices.oiraSampleSize
        : undefined,
    oiraTableTotalRows: activitySlices.oiraTableTotalRows,
    oiraFailed: activitySlices.oiraFailed,
    gaoRecommendationCount: matchedGao.length,
    gaoSampleSize: activitySlices.gaoSampleSize,
    gaoTableTotalRows: activitySlices.gaoTableTotalRows,
    gaoIsExact: activitySlices.gaoIsExact,
    gaoFailed: activitySlices.gaoFailed,
    recentOrdersCount: allMatchedOrders.length,
    eoArchiveTotal: eoOrders.length,
    eoFailed: eoArchive.failed,
    fccFilingCount: matchedFccFilings.length,
    fccReleaseTotalRows: isFcc ? activitySlices.fccReleaseTotalRows : 0,
    fccSampleSize: isFcc ? activitySlices.fccSampleSize : 0,
    fccFailed: isFcc ? activitySlices.fccFailed : false,
  };

  const stats = buildFederalAgencyStats(metricsInput);
  const plainSummary = buildFederalAgencySummary(metricsInput);

  const tables: LiveArchetypeDossier['tables'] = [];
  const filter = agencyRecordsFilter(agency);
  // Two agencies can share a name; then the filter could list the records of the other one.
  const recordsFilter = agencyOfRecordsFilter(data.agencies, filter) === agency ? filter : undefined;
  if (uniqueOira.length > 0) {
    tables.push(buildAgencyOiraTable(uniqueOira, oiraExactCount, activitySlices, recordsFilter));
  }
  if (matchedGao.length > 0) {
    const statusDate = matchedGao.reduce((latest, r) => (r.statusAsOf > latest ? r.statusAsOf : latest), '');
    tables.push(withAsOfDate(buildAgencyGaoTable(matchedGao, activitySlices, recordsFilter), statusDate));
  }
  if (matchedFccFilings.length > 0) {
    tables.push(buildAgencyFccTable(matchedFccFilings, activitySlices));
  }
  if (matchedLegalConcepts.length > 0) {
    tables.push(buildAgencyLegalConceptsTable(matchedLegalConcepts, schemeNameMap));
  }
  if (matchedBudgetAccounts.length > 0) {
    tables.push(buildAgencyBudgetAccountsTable(matchedBudgetAccounts));
  }
  if (allMatchedOrders.length > 0) {
    tables.push(buildAgencyExecutiveOrdersTable(allMatchedOrders, eoOrders.length));
  }
  const openComments = agencyOpenComments(openDockets, agency.regulations_gov_codes);
  if (openComments) {
    tables.unshift(openComments);
    stats.unshift({
      label: 'Open for public comment',
      value: (openComments.totalMatches ?? 0).toLocaleString('en-US'),
      numericValue: openComments.totalMatches,
      unitKind: 'count',
      targetSectionId: openComments.id,
      plainNote: 'Rules and notices from this agency that anyone can comment on now.',
      stafferNote: 'comment_periods · open today, distinct dockets',
    });
  }
  const hierarchyTable = buildAgencyHierarchyTable(data.agencies, agency, registryNames);
  if (hierarchyTable) {
    tables.unshift(hierarchyTable);
  }
  const otherNames = agencyNames.filter((n) => n.label !== agency.short_name);
  if (otherNames.length) tables.push(namesTable(otherNames));

  const ddkTables = buildAgencyDdkTables({
    agency,
    key,
    agencyName,
    orgId,
    registryNamesCount: registryNames.length,
    otherNamesCount: otherNames.length,
    matchedConceptsCount: matchedLegalConcepts.length,
    matchedOiraCount: matchedOira.length,
    matchedGaoCount: matchedGao.length,
    matchedFccCount: matchedFccFilings.length,
  });

  const subtitleParts = [
    agency.short_name || '',
    parentAgency ? `Component of ${parentAgency.name}` : 'Federal agency profile',
  ].filter(Boolean);

  const agencyStaleData = buildStaleDataNotice([
    {
      label: 'agency regulatory, audit, and filing tables',
      stale: activitySlices.stale,
      asOf: activitySlices.staleAsOf,
    },
    {
      label: 'Executive Orders archive',
      stale: eoArchive.stale,
      asOf: eoArchive.asOf,
    },
  ]);

  const agencyScopeNotes = buildAgencyScopeNotes(agency, data.agencies);

  const standing = agencyStanding(agency, data.agencyEvents);
  const archetypeLabel =
    standing === 'historical'
      ? abolishedAgencyNote(agency, data.agencies)
      : STANDING_LABELS[standing];

  return {
    key: agency.resource_iri,
    archetype: 'federal-agency',
    archetypeLabel,
    engineGroup: spec.engineGroup,
    title: agencyName,
    subtitle: subtitleParts.join(' · '),
    catalogSources: ['refspec', 'spicyentities', 'spicygov'],
    servingTable: spec.servingTable,
    rollupMode,
    supportsParentRollup: false,
    inConnectionGraph: Boolean(resolvedAgencyNode),
    graphNodeId: resolvedAgencyNode?.id,
    entityId: orgId,
    conflictCount: allMatchedEdges.filter((e) => e.conflict).length,
    plainSummary: agencyScopeNotes.length > 0 ? `${plainSummary} ${agencyScopeNotes.join(' ')}` : plainSummary,
    whyItMatters: '',
    ...(passage ? { passage } : {}),
    externalLinks,
    identifiersHeading: 'Agency record',
    identifiers,
    stats,
    lineageStages,
    ...(agencyHistory ? { agencyHistory } : {}),
    relationships: relatedEdges,
    destinations: profileDestinations(data, relatedEdges),
    tables,
    ddkTables: openComments ? [...ddkTables, ...OPEN_COMMENT_SOURCES] : ddkTables,
    ...(agencyStaleData ? { staleData: agencyStaleData } : {}),
  };
}
