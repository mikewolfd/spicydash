import type { GraphNodeSummary } from '../../types/graph.ts';
import type { LiveSearchMatch, MultiCatalogSearchResponse } from '../../types/entities.ts';
import { normalizeEntityMatchText } from '../../utils/entityGraphMatching.ts';
import { isIdentifierLikeQuery } from '../../utils/entityLinkResolver.ts';
import { getAgencyNameVariants } from '../../utils/federalAgencyMatching.ts';
import { detectRefspecIdentifier, topicKey } from '../../utils/graphKernel.ts';
import {
  buildUnsupportedQueryMessage,
  computeLawAcronym,
  computeOrgInitials,
  CURATED_MAJOR_LAW_ACRONYMS,
  lookupSearchAlias,
  normalizeAliasKey,
  parseStructuredQuery,
  rankAndDedupeSearchMatches,
  stripIntentModifier,
  suggestTypoCorrection,
  VERIFIED_SEARCH_EXAMPLES,
} from '../../utils/searchIntelligence.ts';
import { DIRECTORY_RESULT_LIMIT, matchesBoundaryAwareQuery } from '../../utils/searchMatching.ts';
import { personMatch, type Name } from '../directory.ts';
import { logDegradedRead } from '../logger.ts';
import { getAgencyActivitySlices } from './agencyActivitySlices.ts';
import { getExecutiveOrderArchive } from './eoArchive.ts';
import {
  archetypeForOrgKind,
  buildOrgSubtitle,
  formatOrgKindLabel,
  formatPopularActSubtitle,
} from './graphIndexBuilders.ts';
import { getMultiCatalogData } from './graphStore.ts';
import type {
  ExecutiveOrderArchiveRow,
  MultiCatalogDataCache,
  RefspecPopularActRow,
} from './graphTypes.ts';

function scoreAgencySearchMatches(
  data: MultiCatalogDataCache,
  q: string,
  lower: string,
  normQ: string,
  idLike: boolean,
  nameHits: Map<string, { score: number; alternative?: Name }>
): { matches: LiveSearchMatch[]; hasHighScoreAgency: boolean } {
  const alias = new Map(
    data.agencyAliases
      .filter((a) => {
        if (!a.fr_resource) return false;
        if (normalizeEntityMatchText(a.name_key) === normQ) return true;
        if (/^[a-z]{3,8}$/.test(lower)) {
          const initials = a.name_key
            .split(/[\s-]+/)
            .filter((w) => w.length > 0 && !/^(?:of|the|and|for|in|on|to|by|at)$/i.test(w))
            .map((w) => w[0].toLowerCase())
            .join('');
          if (initials === lower) return true;
          const quotedAcronymRe = new RegExp(`'${lower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}'`, 'i');
          if (a.reasoning && quotedAcronymRe.test(a.reasoning)) return true;
        }
        return false;
      })
      .map((a) => [a.fr_resource, a])
  );
  const agencyScored = data.agencies
    .flatMap((ag) => {
      const label = alias.get(ag.resource_iri);
      const orgId = data.agencyOrg.get(ag.resource_iri);
      const nameHit = orgId ? nameHits.get(orgId) : undefined;
      const computedInitials = ag.name
        .split(/[\s-]+/)
        .filter((w) => w.length > 0 && !/^(?:of|the|and|for|in|on|to|by|at)$/i.test(w))
        .map((w) => w[0].toLowerCase())
        .join('');
      const exact = [
        ag.name,
        ag.short_name,
        ag.slug,
        ag.resource_iri,
        computedInitials.length >= 2 ? computedInitials : '',
        ...ag.regulations_gov_codes,
        ...getAgencyNameVariants(ag.name),
      ].some((v) => v && v.toLowerCase() === lower);
      const score = exact
        ? 120
        : label
          ? 105
          : nameHit?.score ?? (!idLike && matchesBoundaryAwareQuery(q, { title: ag.name }) ? 30 : 0);
      if (!score) return [];
      const context =
        label?.fr_relation === 'partOf'
          ? 'Contains “' + q + '”'
          : label?.fr_relation === 'same'
            ? 'Alternate name “' + q + '”'
            : !exact && nameHit?.alternative
              ? nameHit.alternative.kind + ' “' + nameHit.alternative.label + '”'
              : '';
      return [{ ag, score, context, exact }];
    })
    .sort((a, b) => b.score - a.score || a.ag.name.length - b.ag.name.length);

  const matches: LiveSearchMatch[] = agencyScored.slice(0, 6).map(({ ag, context, exact, score }) => ({
    key: ag.resource_iri,
    archetype: 'federal-agency',
    archetypeLabel: 'Federal agency',
    engineGroup: 'organizations',
    title: ag.name,
    catalog: 'refspec',
    ...(exact || score >= 105 ? { identifierMatched: q.toUpperCase() } : {}),
    subtitle: [
      ag.short_name,
      context,
      ag.current_successors.length && 'Historical record',
      'Federal Register ' + ag.fr_id,
    ]
      .filter(Boolean)
      .join(' · '),
  }));

  return {
    matches,
    hasHighScoreAgency: agencyScored.some((a) => a.score >= 100),
  };
}

function collectDirectoryNameMatches(
  data: MultiCatalogDataCache,
  nameHits: Map<string, { score: number; alternative?: Name }>,
  seenMatchKeys: Set<string>
): LiveSearchMatch[] {
  const rankedNames = Array.from(nameHits, ([id, hit]) => {
    const org = data.orgMetaById.get(id);
    const degree = data.edgeCountByEntityId.get(id) ?? 0;
    const isLowEdgeSam = org?.orgKind === 'sam_registrant' && degree <= 1;
    const effectiveScore = hit.score + Math.min(degree, 50) * 2 - (isLowEdgeSam ? 18 : 0);
    return { id, ...hit, degree, effectiveScore };
  }).sort((a, b) => b.effectiveScore - a.effectiveScore || b.degree - a.degree);

  const matches: LiveSearchMatch[] = [];
  let peopleCount = 0;
  let orgCount = 0;

  for (const { id, alternative } of rankedNames) {
    const person = data.people.byId.get(id);
    const org = data.orgMetaById.get(id);
    if (data.agencyByOrg.has(id)) continue;
    if (org?.orgKind === 'federal_agency') continue;
    if ((person && peopleCount >= 6) || (org && orgCount >= 16)) continue;
    const match: LiveSearchMatch | undefined = person
      ? personMatch(person)
      : org
        ? {
            key: org.orgKind === 'congressional_committee' ? org.committeeSystemCode || org.orgId : org.orgId,
            archetype: archetypeForOrgKind(org.orgKind, false),
            archetypeLabel: formatOrgKindLabel(org.orgKind, false),
            engineGroup: 'organizations',
            title: org.canonicalName,
            subtitle: buildOrgSubtitle(org),
            catalog: 'spicyentities',
          }
        : undefined;
    if (!match) continue;
    if (alternative) {
      match.subtitle = alternative.kind + ' “' + alternative.label + '” · ' + match.subtitle;
    }
    if (person) peopleCount++;
    else orgCount++;
    matches.push(match);
    if (org?.committeeSystemCode) seenMatchKeys.add('committee-code:' + org.committeeSystemCode);
    if (peopleCount === 6 && orgCount === 16) break;
  }

  return matches;
}

const orgInitialsCache = new WeakMap<MultiCatalogDataCache, Map<string, string[]>>();

function getOrgInitialsIndex(data: MultiCatalogDataCache): Map<string, string[]> {
  let index = orgInitialsCache.get(data);
  if (index) return index;
  index = new Map<string, string[]>();
  for (const [orgId, org] of data.orgMetaById) {
    if (data.agencyByOrg.has(orgId)) continue;
    for (const init of computeOrgInitials(org.canonicalName)) {
      let bucket = index.get(init);
      if (!bucket) {
        bucket = [];
        index.set(init, bucket);
      }
      bucket.push(orgId);
    }
  }
  orgInitialsCache.set(data, index);
  return index;
}

function collectOrgInitialsMatches(
  data: MultiCatalogDataCache,
  q: string,
  lower: string,
  seenMatchKeys: Set<string>
): LiveSearchMatch[] {
  const compact = lower.replace(/[^a-z0-9]/g, '');
  if (!/^[a-z]{2,8}$/.test(compact)) return [];
  const ids = getOrgInitialsIndex(data).get(compact);
  if (!ids || ids.length === 0) return [];
  const ranked = ids
    .map((id) => ({ id, degree: data.edgeCountByEntityId.get(id) ?? 0 }))
    .sort((a, b) => b.degree - a.degree)
    .slice(0, 6);

  const out: LiveSearchMatch[] = [];
  for (const { id } of ranked) {
    const org = data.orgMetaById.get(id);
    if (!org || org.orgKind === 'federal_agency') continue;
    const arch = archetypeForOrgKind(org.orgKind, false);
    const outKey = org.orgKind === 'congressional_committee' ? org.committeeSystemCode || org.orgId : org.orgId;
    const dedupeKey = `${arch}:${outKey.toLowerCase()}`;
    if (seenMatchKeys.has(dedupeKey)) continue;
    seenMatchKeys.add(dedupeKey);
    out.push({
      key: outKey,
      archetype: arch,
      archetypeLabel: formatOrgKindLabel(org.orgKind, false),
      engineGroup: 'organizations',
      title: org.canonicalName,
      subtitle: buildOrgSubtitle(org),
      catalog: 'spicyentities',
      identifierMatched: q.toUpperCase(),
    });
  }
  return out;
}

export function matchPopularActSearchRows(
  popularActs: RefspecPopularActRow[],
  q: string,
  lower: string,
  idLike: boolean
): LiveSearchMatch[] {
  const normalizedQuery = lower.replace(/§\s*/g, '').replace(/\s+/g, ' ').trim();
  const compactQuery = lower.replace(/[^a-z0-9]/g, '');
  const isAcronymQuery = /^[a-z]{3,8}$/.test(compactQuery);
  const isCuratedMajor = isAcronymQuery && CURATED_MAJOR_LAW_ACRONYMS.has(compactQuery);
  const bestActByName = new Map<string, { act: RefspecPopularActRow; acronymMatch: boolean; priority: number }>();

  for (const act of popularActs) {
    const uscStr = act.usc_title ? `${act.usc_title} u.s.c. ${act.usc_section}`.toLowerCase() : '';
    const statStr = act.statutes_at_large_volume
      ? `${act.statutes_at_large_volume} stat. ${act.statutes_at_large_page}`.toLowerCase()
      : '';
    const statNoDot = act.statutes_at_large_volume
      ? `${act.statutes_at_large_volume} stat ${act.statutes_at_large_page}`.toLowerCase()
      : '';
    const actLower = act.name.toLowerCase();
    const computedAcronym = isAcronymQuery ? computeLawAcronym(act.name) : '';
    const explicitAcronym =
      isAcronymQuery &&
      (actLower === compactQuery || actLower.includes(`(${compactQuery})`));
    const computedMatch = isAcronymQuery && computedAcronym === compactQuery;
    const exactAcronym = explicitAcronym || computedMatch;
    const wordAcronym =
      isAcronymQuery && !exactAcronym && new RegExp(`(?:^|[^a-z0-9])${compactQuery}(?:[^a-z0-9]|$)`).test(actLower);

    const isHit = idLike
      ? Boolean(
          (act.table3_key && act.table3_key.toLowerCase() === normalizedQuery) ||
            (uscStr && uscStr === normalizedQuery) ||
            (statStr && (statStr === normalizedQuery || statNoDot === normalizedQuery))
        )
      : Boolean(
          exactAcronym ||
            wordAcronym ||
            matchesBoundaryAwareQuery(q, { title: act.name }) ||
            (uscStr && (uscStr.includes(normalizedQuery) || normalizedQuery.includes(uscStr))) ||
            (statStr && (statStr.includes(normalizedQuery) || statNoDot.includes(normalizedQuery))) ||
            (act.table3_key && act.table3_key.toLowerCase() === normalizedQuery)
        );
    if (isHit) {
      const promoteAsMajor = explicitAcronym || (computedMatch && isCuratedMajor);
      const priority = promoteAsMajor ? 3 : computedMatch ? 2 : wordAcronym ? 1.5 : 1;
      const existing = bestActByName.get(act.name);
      if (
        !existing ||
        priority > existing.priority ||
        (priority === existing.priority &&
          ((!existing.act.usc_title && act.usc_title) ||
            (!existing.act.usc_section && act.usc_section)))
      ) {
        bestActByName.set(act.name, { act, acronymMatch: promoteAsMajor, priority });
      }
    }
  }

  return Array.from(bestActByName.values())
    .sort((a, b) => b.priority - a.priority || a.act.name.length - b.act.name.length)
    .slice(0, 6)
    .map(({ act, acronymMatch }) => ({
      key: act.name,
      archetype: 'popular-act',
      archetypeLabel: 'Major federal law',
      engineGroup: 'legal-policy',
      title: act.name,
      subtitle: formatPopularActSubtitle(act),
      catalog: 'refspec',
      ...(acronymMatch ? { identifierMatched: q.toUpperCase() } : {}),
    }));
}

function collectCommitteeSearchMatches(
  data: MultiCatalogDataCache,
  q: string,
  lower: string,
  idLike: boolean,
  seenMatchKeys: Set<string>
): LiveSearchMatch[] {
  if (!data.congressionalCommittees.length) return [];
  const exact = data.committees.lookup(lower);
  const matchedCommittees = data.congressionalCommittees
    .filter((c) => {
      if (exact) return exact === c;
      if (idLike) return false;
      return (
        matchesBoundaryAwareQuery(q, { title: `${c.chamber} ${c.name}` }) ||
        c.names.some((n) => matchesBoundaryAwareQuery(q, { title: n.name }))
      );
    })
    .sort((a, b) => Number(b.is_current) - Number(a.is_current))
    .slice(0, 5);

  const matches: LiveSearchMatch[] = [];
  for (const c of matchedCommittees) {
    const codeLower = c.system_code.toLowerCase();
    if (seenMatchKeys.has(`committee-code:${codeLower}`)) continue;
    const canonicalOrgId = data.committeeOrgIdByCode.get(codeLower);
    if (canonicalOrgId && seenMatchKeys.has(`congressional-committee:${canonicalOrgId.toLowerCase()}`)) {
      continue;
    }
    const linkedCount = canonicalOrgId ? data.edgeCountByEntityId.get(canonicalOrgId) ?? 0 : 0;
    const chamberLabel = c.chamber
      ? c.chamber.charAt(0).toUpperCase() + c.chamber.slice(1)
      : 'Congressional';
    matches.push({
      key: data.committees.keyFor(c),
      archetype: 'congressional-committee',
      archetypeLabel: 'Congressional committee',
      engineGroup: 'organizations',
      title: c.name,
      subtitle: [
        chamberLabel,
        !matchesBoundaryAwareQuery(q, { title: `${c.chamber} ${c.name}` })
          ? c.names.find((n) => matchesBoundaryAwareQuery(q, { title: n.name }))?.name
          : '',
        c.is_current ? 'Active committee' : 'Historical committee',
        `Code ${c.system_code.toUpperCase()}`,
        linkedCount > 0 ? `${linkedCount.toLocaleString('en-US')} linked records` : '',
      ]
        .filter(Boolean)
        .join(' · '),
      catalog: 'congressional-tech',
    });
    if (canonicalOrgId && data.committees.lookup(canonicalOrgId) === c) {
      seenMatchKeys.add(`congressional-committee:${canonicalOrgId.toLowerCase()}`);
    }
    seenMatchKeys.add(`committee-code:${codeLower}`);
  }
  return matches;
}

export function matchDirectExecutiveOrderSearch(
  q: string,
  orders: ExecutiveOrderArchiveRow[]
): LiveSearchMatch | null {
  const eoQueryMatch = q.match(/^(?:Executive\s+Order|E\.?O\.?)\s*(?:No\.?\s*)?(\d{4,5})$/i);
  if (eoQueryMatch) {
    const eoNum = eoQueryMatch[1];
    const hit = orders.find((o) => o.eoNumber === eoNum);
    if (!hit) return null;
    return {
      key: eoNum,
      archetype: 'executive-order',
      archetypeLabel: 'Executive order and White House action',
      engineGroup: 'legal-policy',
      title: hit.title ? `Executive Order ${eoNum}: ${hit.title}` : `Executive Order ${eoNum}`,
      subtitle: `${hit.president}${hit.signingDate ? ` · Signed ${hit.signingDate}` : ''}${hit.documentNumber ? ` · FR Doc ${hit.documentNumber}` : ''}`,
      catalog: 'spicygov',
    };
  }

  const frDocQueryMatch = q.match(/^(?:FR\s+)?(\d{2,4}-\d{4,6})$/i);
  if (frDocQueryMatch) {
    const docNum = frDocQueryMatch[1];
    const hit = orders.find((o) => o.documentNumber.toLowerCase() === docNum.toLowerCase());
    if (!hit) return null;
    return {
      key: hit.eoNumber || hit.documentNumber,
      archetype: 'executive-order',
      archetypeLabel: 'Executive order and White House action',
      engineGroup: 'legal-policy',
      title: hit.eoNumber ? `Executive Order ${hit.eoNumber}: ${hit.title}` : hit.title,
      subtitle: `${hit.president}${hit.signingDate ? ` · Signed ${hit.signingDate}` : ''} · FR Doc ${hit.documentNumber}`,
      catalog: 'spicygov',
    };
  }
  return null;
}

async function runCoreCatalogSearch(
  data: MultiCatalogDataCache,
  q: string,
  allowExtended: boolean
): Promise<{
  matches: LiveSearchMatch[];
  detectedIdentifiers: { name: string; concept: string; description: string }[];
  coverageGuidance?: string;
}> {
  const lower = q.toLowerCase();
  const parsed = parseStructuredQuery(q);
  const idLike =
    isIdentifierLikeQuery(q) ||
    parsed.kind === 'bill_key' ||
    parsed.kind === 'bill_number' ||
    parsed.kind === 'rin' ||
    parsed.kind === 'executive_order';
  const normQ = normalizeEntityMatchText(q);
  const detected = detectRefspecIdentifier(q, data.identifierDefinitions).map((d) => ({
    name: d.name,
    concept: d.concept,
    description: d.description,
  }));

  const matches: LiveSearchMatch[] = [];
  const seenMatchKeys = new Set<string>();

  if (parsed.kind === 'bill_key' || parsed.kind === 'bill_number' || parsed.kind === 'rin' || parsed.kind === 'cfr') {
    try {
      const { searchExtendedCivicRecords } = await import('../extendedSearchService.ts');
      const structuredHits = await searchExtendedCivicRecords(q);
      matches.push(...structuredHits);
    } catch (err) {
      logDegradedRead('multiCatalog', 'extendedSearchStructured', err);
    }
    if (parsed.kind === 'bill_key' || parsed.kind === 'bill_number' || parsed.kind === 'rin') {
      return { matches, detectedIdentifiers: detected };
    }
  }

  const nameHits = idLike ? new Map<string, { score: number; alternative?: Name }>() : data.names.search(q);
  if (!idLike && (/\band\b/i.test(q) || q.includes('&'))) {
    const altQ = q.includes('&')
      ? q.replace(/\s*&\s*/g, ' and ').replace(/\s+/g, ' ').trim()
      : q.replace(/\band\b/gi, '&').replace(/\s+/g, ' ').trim();
    if (altQ && altQ.toLowerCase() !== lower) {
      for (const [id, hit] of data.names.search(altQ)) {
        const prev = nameHits.get(id);
        if (!prev || hit.score > prev.score) nameHits.set(id, hit);
      }
    }
  }
  const directPerson = data.people.byId.get(lower) ?? data.people.byExternal.get(lower);
  const directOrgId =
    (data.orgMetaById.has(lower) ? lower : data.orgIdByExternalId.get(lower)) ??
    (/^(?:cik\s+)?\d{1,10}$/.test(lower)
      ? data.orgIdByExternalId.get('cik:' + lower.replace(/^cik\s+/, '').padStart(10, '0'))
      : undefined) ??
    data.committeeOrgIdByCode.get(lower);
  if (directPerson) nameHits.set(directPerson.id, { score: 200 });
  if (directOrgId) nameHits.set(directOrgId, { score: 200 });

  const agencyResults = scoreAgencySearchMatches(data, q, lower, normQ, idLike, nameHits);
  matches.push(...agencyResults.matches);
  matches.push(...collectDirectoryNameMatches(data, nameHits, seenMatchKeys));
  if (!idLike) {
    matches.push(...collectOrgInitialsMatches(data, q, lower, seenMatchKeys));
  }
  matches.push(...matchPopularActSearchRows(data.popularActs, q, lower, idLike));
  matches.push(...collectCommitteeSearchMatches(data, q, lower, idLike, seenMatchKeys));

  for (const hit of data.atlas.search(q, 'all', 5, true)) {
    const entries = data.atlas.exact(hit.label);
    const schemes = new Set(entries.map((e) => e.scheme)).size;
    const exact = topicKey(q) === topicKey(hit.label) || hit.codes.some((c) => c.toLowerCase() === lower);
    const match: LiveSearchMatch = {
      key: hit.label,
      archetype: 'atlas-concept',
      archetypeLabel: 'Policy topic',
      engineGroup: 'legal-policy',
      title: hit.label,
      subtitle:
        schemes === 1
          ? hit.schemeShortName
          : entries.length + ' entries across ' + schemes + ' vocabularies',
      catalog: 'refspec',
    };
    if (exact && !agencyResults.hasHighScoreAgency && !directPerson && !directOrgId) {
      matches.unshift(match);
    } else {
      matches.push(match);
    }
  }

  let coverageGuidance: string | undefined;
  const isEoOrFrQuery =
    parsed.kind === 'executive_order' ||
    /^(?:FR\s+)?(\d{2,4}-\d{4,6})$/i.test(q);
  if (isEoOrFrQuery) {
    const { rows: orders } = await getExecutiveOrderArchive();
    const eoHit = matchDirectExecutiveOrderSearch(q, orders);
    if (eoHit) {
      matches.unshift(eoHit);
    } else if (parsed.kind === 'executive_order' && orders.length > 0) {
      const eoNums = orders
        .map((o) => Number(o.eoNumber))
        .filter((n) => Number.isFinite(n) && n > 0)
        .sort((a, b) => a - b);
      const years = orders
        .map((o) => (o.signingDate || o.publicationDate).slice(0, 4))
        .filter((y) => /^\d{4}$/.test(y))
        .sort();
      if (eoNums.length > 0 && years.length > 0) {
        coverageGuidance = `Executive Order ${parsed.eoNumber ?? q} is not in the indexed archive. The archive currently covers Executive Orders ${eoNums[0]}–${eoNums[eoNums.length - 1]} (${years[0]}–${years[years.length - 1]}).`;
      }
    }
  }

  if (allowExtended && !idLike && q.length >= 2) {
    try {
      const { searchExtendedCivicRecords } = await import('../extendedSearchService.ts');
      const extendedHits = await searchExtendedCivicRecords(q);
      for (const hit of extendedHits) {
        const dedupeKey = `${hit.archetype}:${hit.key.toLowerCase()}`;
        if (seenMatchKeys.has(dedupeKey)) continue;
        seenMatchKeys.add(dedupeKey);
        matches.push(hit);
      }
    } catch (err) {
      logDegradedRead('multiCatalog', 'extendedSearch', err);
    }
  }

  const validDetected = detected.filter((d) => {
    const nm = d.name.toLowerCase();
    if (nm.includes('regulations-gov-agency') || nm.includes('agency_code') || nm.includes('agency-code')) {
      return data.agencies.some(
        (ag) =>
          ag.short_name.toLowerCase() === lower ||
          ag.regulations_gov_codes.some((c) => c.toLowerCase() === lower)
      );
    }
    return true;
  });

  return { matches, detectedIdentifiers: validDetected, coverageGuidance };
}

export async function searchMultiCatalog(
  rawQuery: string,
  options: { exact?: boolean } = {}
): Promise<MultiCatalogSearchResponse> {
  const q = rawQuery.trim().slice(0, 120);
  const data = await getMultiCatalogData();
  const parsed = parseStructuredQuery(q);

  if (parsed.kind === 'empty') {
    return {
      query: '',
      detectedIdentifiers: [],
      totalMatches: 0,
      matches: [],
      suggestedExamples: [...VERIFIED_SEARCH_EXAMPLES],
    };
  }

  const unsupportedMessage = buildUnsupportedQueryMessage(parsed);
  if (unsupportedMessage) {
    return {
      query: q,
      detectedIdentifiers: [],
      totalMatches: 0,
      matches: [],
      guidanceMessage: unsupportedMessage,
      suggestedExamples: [...VERIFIED_SEARCH_EXAMPLES],
    };
  }

  const gaoQueryMatch = q.match(/^(GAO-\d{2}-\d{2,7}[A-Z0-9-]*)$/i);
  if (gaoQueryMatch) {
    const gaoNum = gaoQueryMatch[1].toUpperCase();
    const activitySlices = await getAgencyActivitySlices();
    const gaoRep = activitySlices.gaoReportsByNumber.get(gaoNum);
    const gaoUrl = gaoRep?.url;
    if (!gaoUrl) {
      return {
        query: q,
        detectedIdentifiers: [],
        totalMatches: 0,
        matches: [],
        suggestedExamples: [...VERIFIED_SEARCH_EXAMPLES],
      };
    }
    return {
      query: q,
      totalMatches: 1,
      detectedIdentifiers: [
        {
          name: 'gao_report_number',
          concept: 'urn:ref:concept:gao-report',
          description: 'U.S. Government Accountability Office report publication number',
        },
      ],
      matches: [
        {
          key: gaoNum,
          archetype: 'federal-rule',
          archetypeLabel: 'GAO oversight report',
          engineGroup: 'legal-policy',
          title: gaoRep?.title ? `${gaoNum}: ${gaoRep.title}` : gaoNum,
          subtitle: gaoRep?.publishedDate
            ? `U.S. Government Accountability Office · Published ${gaoRep.publishedDate}`
            : 'U.S. Government Accountability Office · GAO.gov',
          catalog: 'spicygov',
          externalUrl: gaoUrl,
          externalLabel: 'Read on GAO.gov',
        },
      ],
    };
  }

  const aliasEntry = lookupSearchAlias(q);
  const intentMod = !aliasEntry ? stripIntentModifier(q) : null;

  let effectiveMatches: LiveSearchMatch[] = [];
  let detectedIdentifiers: { name: string; concept: string; description: string }[] = [];
  let aliasNote: string | undefined;
  let missingCaseNote: string | undefined;
  let intentNote: MultiCatalogSearchResponse['intentNote'];
  let correction: MultiCatalogSearchResponse['correction'];

  // Step 1: Resolve neutral alias targets in explicit priority order (Amendments 2 & 3)
  if (aliasEntry) {
    aliasNote = aliasEntry.sourceNote;
    for (const target of aliasEntry.targets) {
      if (target.archetype === 'bill-diff' && target.entityKey) {
        effectiveMatches.push({
          key: target.entityKey,
          archetype: 'bill-diff',
          archetypeLabel: 'Congressional bill',
          engineGroup: 'legal-policy',
          title: target.preferredTitle,
          subtitle: target.sourceNote,
          catalog: 'spicygov',
          aliasNote: target.sourceNote,
        });
        continue;
      }
      if (target.topicId || target.insightId) {
        // Topics/dashboards are also matched client-side; include flag so caller gets aliasNote
        continue;
      }
      const sub = await runCoreCatalogSearch(data, target.query, true);
      const rankedSub = rankAndDedupeSearchMatches(target.query, sub.matches);
      const preferred = rankedSub.find(
        (m) =>
          (!target.archetype || m.archetype === target.archetype) &&
          normalizeAliasKey(m.title).includes(normalizeAliasKey(target.preferredTitle))
      ) ?? (!target.archetype ? rankedSub[0] : undefined);
      if (preferred) {
        effectiveMatches.push({ ...preferred, aliasNote: target.sourceNote });
      }
    }
    if (aliasEntry.missingNote && effectiveMatches.length === 0) {
      missingCaseNote = aliasEntry.missingNote;
      return {
        query: q,
        detectedIdentifiers: [],
        totalMatches: 0,
        matches: [],
        aliasNote,
        missingCaseNote,
        suggestedExamples: [...VERIFIED_SEARCH_EXAMPLES],
      };
    }
  }

  // Step 2: Run core search for the query (or stripped intent query, e.g. "boeing contracts" -> "boeing")
  const primaryQuery = intentMod ? intentMod.strippedQuery : q;
  const primary = await runCoreCatalogSearch(data, primaryQuery, true);
  detectedIdentifiers = primary.detectedIdentifiers;
  if (intentMod && primary.matches.length > 0) {
    intentNote = {
      modifier: intentMod.modifier,
      label: intentMod.actionLabel,
      href: `#/dashboard/${encodeURIComponent(intentMod.insightId)}?q=${encodeURIComponent(intentMod.strippedQuery)}`,
    };
    const tagged = primary.matches.map((m, i) =>
      i === 0 ? { ...m, intentAction: { label: intentMod.actionLabel, href: intentNote!.href } } : m
    );
    effectiveMatches.push(...tagged);
  } else {
    effectiveMatches.push(...primary.matches);
  }

  // Step 3: Deduplicate, title-case, disambiguate, link law pairs, and rank
  let ranked = rankAndDedupeSearchMatches(primaryQuery, effectiveMatches);

  // Preserve explicit alias target ordering at top (e.g., AOC -> Rep. Ocasio-Cortez #1, Architect of the Capitol #2)
  if (aliasEntry && aliasEntry.targets.length > 0) {
    const promoted: LiveSearchMatch[] = [];
    const rest: LiveSearchMatch[] = [];
    for (const target of aliasEntry.targets) {
      const idx = ranked.findIndex(
        (m) =>
          (!target.archetype || m.archetype === target.archetype) &&
          ((target.entityKey && m.key.toLowerCase() === target.entityKey.toLowerCase()) ||
            normalizeAliasKey(m.title).includes(normalizeAliasKey(target.preferredTitle)))
      );
      if (idx >= 0) {
        const [item] = ranked.splice(idx, 1);
        promoted.push({ ...item, aliasNote: target.sourceNote });
      }
    }
    rest.push(...ranked);
    ranked = [...promoted, ...rest];
  }

  // Step 4: Typo auto-correction ONLY when there is no good match (Amendment 1 & A5)
  if (!options.exact && !aliasEntry && !missingCaseNote && !primary.coverageGuidance) {
    const normQ = normalizeAliasKey(q);
    const hasStrongMatch = ranked.some((m) => {
      const tn = normalizeAliasKey(m.title);
      const base = tn.replace(/^the\s+/, '').replace(/\s+(?:inc|corp|corporation|llc|co|company|ltd)$/, '');
      return (
        Boolean(m.identifierMatched) ||
        Boolean(m.aliasNote) ||
        tn === normQ ||
        base === normQ ||
        m.archetype === 'federal-agency' ||
        m.archetype === 'popular-act' ||
        m.archetype === 'member-of-congress' ||
        m.archetype === 'atlas-concept'
      );
    });
    if (!hasStrongMatch) {
      const agencyVocab = data.agencies.slice(0, 60).map((a) => a.name);
      const suggestion = suggestTypoCorrection(q, false, agencyVocab);
      if (suggestion) {
        const correctedAlias = lookupSearchAlias(suggestion.corrected);
        const correctedTarget = correctedAlias?.targets[0]?.query ?? suggestion.corrected;
        const correctedRes = await runCoreCatalogSearch(data, correctedTarget, true);
        let correctedRanked = rankAndDedupeSearchMatches(correctedTarget, correctedRes.matches);
        if (correctedAlias?.targets[0]) {
          const t = correctedAlias.targets[0];
          const idx = correctedRanked.findIndex(
            (m) =>
              (!t.archetype || m.archetype === t.archetype) &&
              normalizeAliasKey(m.title).includes(normalizeAliasKey(t.preferredTitle))
          );
          if (idx > 0) {
            const [item] = correctedRanked.splice(idx, 1);
            correctedRanked = [{ ...item, aliasNote: t.sourceNote }, ...correctedRanked];
          }
        }
        if (correctedRanked.length > 0) {
          ranked = correctedRanked;
          correction = {
            originalQuery: q,
            correctedQuery: suggestion.corrected,
            reason: `Showing results for “${suggestion.corrected}” instead of “${q}”.`,
          };
        }
      }
    }
  }

  const totalMatches = ranked.length;
  return {
    query: q,
    detectedIdentifiers,
    totalMatches,
    matches: ranked.slice(0, Math.max(DIRECTORY_RESULT_LIMIT, 48)),
    ...(correction ? { correction } : {}),
    ...(aliasNote ? { aliasNote } : {}),
    ...(missingCaseNote ? { missingCaseNote } : {}),
    ...(primary.coverageGuidance ? { guidanceMessage: primary.coverageGuidance } : {}),
    ...(intentNote ? { intentNote } : {}),
    ...(ranked.length === 0 ? { suggestedExamples: [...VERIFIED_SEARCH_EXAMPLES] } : {}),
  };
}

export async function searchGraphNodes(
  rawQuery: string,
  limit = 10
): Promise<GraphNodeSummary[]> {
  const data = await getMultiCatalogData();
  return data.csrIndex.searchNodes(rawQuery.trim().slice(0, 120), limit);
}
