/**
 * Finds directory records for a search: agencies, people, organizations, named
 * laws, committees and executive orders. Each collector returns the records worth
 * listing plus a key for every record that matched, so totals are real counts.
 */
import { isCommonlyCalled } from '../../data/lawAcronyms.ts';
import { normalizeEntityMatchText } from '../../utils/entityGraphMatching.ts';
import { getAgencyNameVariants } from '../../utils/federalAgencyMatching.ts';
import {
  computeLawAcronym,
  computeOrgInitials,
  normalizeAliasKey,
  parseStructuredQuery,
  surnameOf,
  type ParsedStructuredQuery,
} from '../../utils/searchQuery.ts';
import {
  searchRecordKey,
  type RankableSearchMatch,
  type SearchRankSignals,
} from '../../utils/searchRanking.ts';
import { matchesBoundaryAwareQuery } from '../../utils/searchMatching.ts';
import {
  isServingInCongress,
  personMatch,
  type CommitteeEntry,
  type Name,
  type Person,
} from '../directory.ts';
import {
  archetypeForOrgKind,
  buildOrgSubtitle,
  formatOrgKindLabel,
  formatPopularActSubtitle,
} from './graphIndexBuilders.ts';
import { judgeRecordKey } from '../dossiers/exactEntityIds.ts';
import type { ExplainedMatch } from './matchReasons.ts';
import type {
  ExecutiveOrderArchiveRow,
  MultiCatalogDataCache,
  OrgEntityMeta,
  RefspecAgencyRow,
  RefspecPopularActRow,
} from './graphTypes.ts';

export type NameHits = Map<string, { score: number; alternative?: Name }>;

export interface CollectedMatches {
  matches: RankableSearchMatch[];
  /** Further matches, shown after the ranked ones so short lists can be seen in full. */
  more: RankableSearchMatch[];
  /** Every matching record by key, with its type label. */
  found: Map<string, string>;
}

/** The parts of the shared data that name search needs. */
export type SearchDirectory = Pick<
  MultiCatalogDataCache,
  | 'agencies'
  | 'agencyAliases'
  | 'agencyOrg'
  | 'agencyByOrg'
  | 'people'
  | 'orgMetaById'
  | 'orgIdByExternalId'
  | 'externalEntityIdMap'
  | 'committeeOrgIdByCode'
  | 'committees'
  | 'congressionalCommittees'
  | 'edgeCountByEntityId'
  | 'popularActs'
>;

const AGENCY_LIMIT = 6;
const PEOPLE_LIMIT = 6;
const ORGANIZATION_LIMIT = 16;
/** Exact name matches are listed beyond the limits above, up to this many. */
const EXACT_NAME_LIMIT = 24;
const EXACT_NAME_SCORE = 95;
const INITIALS_LIMIT = 6;
const LAW_LIMIT = 6;
const COMMITTEE_LIMIT = 5;
const MORE_LIMIT = 40;

function collected(matches: RankableSearchMatch[], limit = matches.length): CollectedMatches {
  return {
    matches: matches.slice(0, limit),
    more: matches.slice(limit, limit + MORE_LIMIT),
    found: new Map(matches.map((m) => [searchRecordKey(m), m.archetypeLabel])),
  };
}

// ---- Agencies

export function buildAgencyMatch(
  ag: RefspecAgencyRow,
  agencyNameByIri: ReadonlyMap<string, string>,
  context = '',
  rank: SearchRankSignals = {}
): ExplainedMatch {
  const parentName = ag.parent ? agencyNameByIri.get(ag.parent) : undefined;
  return {
    key: ag.resource_iri,
    archetype: 'federal-agency',
    archetypeLabel: 'Federal agency',
    engineGroup: 'organizations',
    title: ag.name,
    catalog: 'refspec',
    subtitle: [
      ag.short_name,
      context,
      ag.current_successors.length > 0 && 'Historical record',
      parentName && `Part of ${parentName}`,
    ]
      .filter(Boolean)
      .join(' · '),
    rank,
    ...(context ? { matchReason: context } : {}),
  };
}

/** Registry entries whose name is the query, or whose recorded acronym is. */
function findAgencyAliases(data: SearchDirectory, query: string): Map<string, 'same' | 'part'> {
  const lower = query.toLowerCase();
  const normQ = normalizeEntityMatchText(query);
  const isAcronym = /^[a-z]{3,8}$/.test(lower);
  const quotedAcronym = isAcronym ? new RegExp(`'${lower}'`, 'i') : null;
  const found = new Map<string, 'same' | 'part'>();
  for (const alias of data.agencyAliases) {
    if (!alias.fr_resource) continue;
    const isNamed =
      normalizeEntityMatchText(alias.name_key) === normQ ||
      (isAcronym && computeOrgInitials(alias.name_key).includes(lower)) ||
      Boolean(quotedAcronym?.test(alias.reasoning));
    if (!isNamed || found.get(alias.fr_resource) === 'same') continue;
    if (alias.fr_relation === 'same') found.set(alias.fr_resource, 'same');
    else if (alias.fr_relation === 'partOf') found.set(alias.fr_resource, 'part');
  }
  return found;
}

export function collectAgencyMatches(
  data: SearchDirectory,
  query: string,
  idLike: boolean,
  nameHits: NameHits
): CollectedMatches {
  const lower = query.toLowerCase();
  const aliases = findAgencyAliases(data, query);
  const nameByIri = new Map(data.agencies.map((ag) => [ag.resource_iri, ag.name]));
  const shortNameTaken = data.agencies.some((ag) => ag.short_name.toLowerCase() === lower);

  const scored = data.agencies.flatMap((ag) => {
    const alias = aliases.get(ag.resource_iri);
    const nameHit = nameHits.get(data.agencyOrg.get(ag.resource_iri) ?? '');
    const usesCode = ag.regulations_gov_codes.some((code) => code.toLowerCase() === lower);
    const officialCode =
      [ag.short_name, ag.slug, ag.resource_iri].some((id) => id.toLowerCase() === lower) ||
      (usesCode && !shortNameTaken);
    const exactAgencyName =
      alias === 'same' ||
      [ag.name, ...getAgencyNameVariants(ag.name)].some((name) => name.toLowerCase() === lower);
    const hasInitials = !idLike && computeOrgInitials(ag.name).includes(lower);

    const score = officialCode
      ? 120
      : exactAgencyName
        ? 110
        : alias === 'part' || usesCode
          ? 105
          : hasInitials
            ? 60
            : (nameHit?.score ??
              (!idLike && matchesBoundaryAwareQuery(query, { title: ag.name }) ? 30 : 0));
    if (score === 0) return [];

    const context =
      alias === 'part'
        ? `Contains “${query}”`
        : alias === 'same'
          ? `Alternate name “${query}”`
          : !officialCode && !exactAgencyName && nameHit?.alternative
            ? `${nameHit.alternative.kind} “${nameHit.alternative.label}”`
            : '';
    const match = buildAgencyMatch(ag, nameByIri, context, {
      officialCode,
      exactAgencyName: !officialCode && exactAgencyName,
      containsNamedPart: !officialCode && !exactAgencyName && (alias === 'part' || usesCode),
      historical: ag.current_successors.length > 0,
    });
    return [{ score, match: officialCode ? { ...match, identifierMatched: query.toUpperCase() } : match }];
  });

  scored.sort((a, b) => b.score - a.score || a.match.title.length - b.match.title.length);
  return collected(scored.map((s) => s.match), AGENCY_LIMIT);
}

// ---- People and organizations

export function buildCommitteeMatch(
  data: SearchDirectory,
  c: CommitteeEntry,
  alternativeName?: string
): ExplainedMatch {
  const orgId = data.committeeOrgIdByCode.get(c.system_code.toLowerCase());
  const linkedRecords = orgId ? (data.edgeCountByEntityId.get(orgId) ?? 0) : 0;
  const parent = c.parentCode ? data.committees.lookup(c.parentCode) : undefined;
  return {
    key: data.committees.keyFor(c),
    archetype: 'congressional-committee',
    archetypeLabel: 'Congressional committee',
    engineGroup: 'organizations',
    title: c.name,
    subtitle: [
      c.chamber ? c.chamber.charAt(0).toUpperCase() + c.chamber.slice(1) : 'Congressional',
      parent && `Part of ${parent.name}`,
      alternativeName,
      c.is_current ? 'Active committee' : 'Historical committee',
      linkedRecords > 0 && `${linkedRecords.toLocaleString('en-US')} linked ${linkedRecords === 1 ? 'record' : 'records'}`,
    ]
      .filter(Boolean)
      .join(' · '),
    catalog: 'congressional-tech',
    rank: { linkedRecords },
    ...(alternativeName ? { matchReason: alternativeName } : {}),
  };
}

export function buildOrganizationMatch(
  data: SearchDirectory,
  org: OrgEntityMeta,
  query: string,
  alternative?: Name
): ExplainedMatch {
  const committee =
    org.orgKind === 'congressional_committee' ? data.committees.lookup(org.committeeSystemCode ?? org.orgId) : undefined;
  const alternativeText = alternative && `${alternative.kind} “${alternative.label}”`;
  if (committee) return buildCommitteeMatch(data, committee, alternativeText);

  const archetype = archetypeForOrgKind(org.orgKind);
  const isAgency = org.orgKind === 'federal_agency';
  const isOfficialCode = isAgency && Boolean(org.agencyCode) && org.agencyCode.toLowerCase() === query.toLowerCase();
  const registry = org.secCik ? 'sec' : org.uei && archetype === 'corporate-family' && !isAgency ? 'sam' : undefined;
  return {
    key: org.committeeSystemCode || org.orgId,
    archetype,
    archetypeLabel: formatOrgKindLabel(org.orgKind),
    engineGroup: 'organizations',
    title: org.canonicalName,
    subtitle: [isOfficialCode ? org.agencyCode : alternativeText, buildOrgSubtitle(org)].filter(Boolean).join(' · '),
    catalog: 'spicyentities',
    ...(isOfficialCode ? { identifierMatched: query.toUpperCase() } : {}),
    ...(alternativeText ? { matchReason: alternativeText } : {}),
    rank: {
      officialCode: isOfficialCode,
      linkedRecords: org.edgeCount,
      ...(registry ? { registry } : {}),
      exactAlternateName: Boolean(alternative) && normalizeAliasKey(alternative!.label) === normalizeAliasKey(query),
    },
  };
}

function buildPersonResult(data: SearchDirectory, person: Person, alternative?: Name): ExplainedMatch {
  const match = personMatch(person);
  // A judge with a number in the official court history is one record with it, and opens that page.
  const officialJudgeId = match.archetype === 'federal-judge' ? judgeRecordKey(data, person.id) : undefined;
  if (officialJudgeId) match.key = officialJudgeId;
  if (!alternative) return match;
  const otherName = `${alternative.kind} “${alternative.label}”`;
  return { ...match, subtitle: `${otherName} · ${match.subtitle}`, matchReason: otherName };
}

/**
 * Chooses which name matches to list. Exact names always come first; the link
 * count only orders names that match equally well. For a single word, last names
 * and serving members come before people who merely have it as a first name.
 */
export function collectDirectoryNameMatches(
  data: SearchDirectory,
  query: string,
  nameHits: NameHits
): CollectedMatches {
  const normQ = normalizeAliasKey(query);
  const people: { match: RankableSearchMatch; exact: boolean; weight: number }[] = [];
  const organizations: typeof people = [];

  for (const [id, { score, alternative }] of nameHits) {
    if (data.agencyByOrg.has(id)) continue; // listed by the agency collector
    const person = data.people.byId.get(id);
    const org = person ? undefined : data.orgMetaById.get(id);
    const linkWeight = Math.min(data.edgeCountByEntityId.get(id) ?? 0, 50) * 2;
    const exact = score >= EXACT_NAME_SCORE;
    if (person) {
      const surnameWeight = !normQ.includes(' ') && surnameOf(person.name) === normQ ? 60 : 0;
      const servingWeight = isServingInCongress(person) ? 60 : 0;
      people.push({
        match: buildPersonResult(data, person, alternative),
        exact,
        weight: score + linkWeight + surnameWeight + servingWeight,
      });
    } else if (org) {
      const isUnlinkedContractor = org.orgKind === 'sam_registrant' && org.edgeCount <= 1;
      organizations.push({
        match: buildOrganizationMatch(data, org, query, alternative),
        exact,
        weight: score + linkWeight - (isUnlinkedContractor ? 18 : 0),
      });
    }
  }

  const pick = (candidates: typeof people, limit: number): CollectedMatches => {
    candidates.sort((a, b) => Number(b.exact) - Number(a.exact) || b.weight - a.weight);
    const exactCount = candidates.findIndex((c) => !c.exact);
    const exact = exactCount === -1 ? candidates.length : exactCount;
    return collected(candidates.map((c) => c.match), Math.max(limit, Math.min(exact, EXACT_NAME_LIMIT)));
  };
  const listedPeople = pick(people, PEOPLE_LIMIT);
  const listedOrganizations = pick(organizations, ORGANIZATION_LIMIT);
  return {
    matches: [...listedPeople.matches, ...listedOrganizations.matches],
    more: [...listedPeople.more, ...listedOrganizations.more],
    found: new Map([...listedPeople.found, ...listedOrganizations.found]),
  };
}

const orgInitialsCache = new WeakMap<object, Map<string, string[]>>();

function getOrgInitialsIndex(data: SearchDirectory): Map<string, string[]> {
  let index = orgInitialsCache.get(data.orgMetaById);
  if (index) return index;
  index = new Map<string, string[]>();
  for (const [orgId, org] of data.orgMetaById) {
    if (data.agencyByOrg.has(orgId)) continue;
    for (const initials of computeOrgInitials(org.canonicalName)) {
      const bucket = index.get(initials);
      if (bucket) bucket.push(orgId);
      else index.set(initials, [orgId]);
    }
  }
  orgInitialsCache.set(data.orgMetaById, index);
  return index;
}

/**
 * The best-linked organizations whose initials spell the query. Shared initials are
 * a hint, not an identifier, so only the few listed here count toward the total.
 */
export function collectOrgInitialsMatches(data: SearchDirectory, query: string): CollectedMatches {
  const compact = query.toLowerCase().replace(/[^a-z0-9]/g, '');
  const ids = /^[a-z]{2,8}$/.test(compact) ? (getOrgInitialsIndex(data).get(compact) ?? []) : [];
  const matches = ids
    .map((id) => data.orgMetaById.get(id))
    .filter((org): org is OrgEntityMeta => org !== undefined)
    .sort((a, b) => b.edgeCount - a.edgeCount)
    .slice(0, INITIALS_LIMIT)
    .map((org) => buildOrganizationMatch(data, org, query));
  return collected(matches);
}

/** Directory records whose own official ID is the query. */
export function findRecordsByOfficialId(
  data: SearchDirectory,
  parsed: ParsedStructuredQuery
): { people: Person[]; orgs: OrgEntityMeta[] } {
  const lower = parsed.raw.toLowerCase();
  const person = data.people.byId.get(lower) ?? data.people.byExternal.get(lower);
  const cik = lower.match(/^(?:cik\s*)?(\d{1,10})$/)?.[1];
  const ein = parsed.kind === 'ein' ? parsed.canonical.replace(/\D/g, '') : lower.match(/^\d{9}$/)?.[0];
  const orgIds = [
    data.orgMetaById.has(lower) ? lower : undefined,
    data.orgIdByExternalId.get(lower),
    cik && data.orgIdByExternalId.get(`cik:${cik.padStart(10, '0')}`),
    ein && data.externalEntityIdMap.get(`ein:${ein}`),
    data.committeeOrgIdByCode.get(lower),
  ];
  const orgs = new Set(orgIds.map((id) => (id ? data.orgMetaById.get(id) : undefined)));
  return {
    people: person ? [person] : [],
    orgs: [...orgs].filter((org): org is OrgEntityMeta => org !== undefined),
  };
}

export function collectOfficialIdMatches(
  data: SearchDirectory,
  parsed: ParsedStructuredQuery
): CollectedMatches {
  const { people, orgs } = findRecordsByOfficialId(data, parsed);
  const matches = [
    ...people.map((person) => buildPersonResult(data, person)),
    ...orgs
      .filter((org) => !data.agencyByOrg.has(org.orgId))
      .map((org) => buildOrganizationMatch(data, org, parsed.raw)),
  ];
  return collected(
    matches.map((m) => ({
      ...m,
      identifierMatched: parsed.raw.toUpperCase(),
      rank: { ...m.rank, officialCode: true },
    }))
  );
}

// ---- Named laws

const PUBLIC_LAW_NUMBER = /^\d{2,3}-\d+$/;

/**
 * The public law number of each name. The index lists a law in several rows, one with the law
 * number and others with its places in the U.S. Code, so the number is taken from any of them.
 * An entry that only says "see ..." takes the number of the law it points to.
 * A name that more than one public law uses gets none.
 */
export function publicLawByName(acts: RefspecPopularActRow[], names: ReadonlySet<string>): Map<string, string> {
  const pointsTo = new Map<string, string>();
  for (const act of acts) {
    if (names.has(act.name) && !act.usc_title && act.see_also) pointsTo.set(act.name, act.see_also);
  }
  const wanted = new Set([...names, ...pointsTo.values()]);
  const numbers = new Map<string, Set<string>>();
  for (const { name, table3_key } of acts) {
    if (!wanted.has(name) || !PUBLIC_LAW_NUMBER.test(table3_key)) continue;
    numbers.set(name, (numbers.get(name) ?? new Set()).add(table3_key));
  }
  return new Map(
    [...names].flatMap((name) => {
      const laws = numbers.get(name) ?? numbers.get(pointsTo.get(name) ?? '');
      return laws?.size === 1 ? [[name, [...laws][0]] as const] : [];
    })
  );
}

export function buildPopularActMatch(
  act: RefspecPopularActRow,
  publicLaw: string | undefined,
  signals: Pick<SearchRankSignals, 'statedAcronym' | 'isWholeLaw'> = {}
): RankableSearchMatch {
  return {
    key: act.name,
    archetype: 'popular-act',
    archetypeLabel: 'Federal law',
    engineGroup: 'legal-policy',
    title: act.name,
    subtitle: formatPopularActSubtitle(act),
    catalog: 'refspec',
    rank: {
      ...signals,
      hasCitation: Boolean(act.usc_title || act.statutes_at_large_volume || act.table3_key),
      ...(publicLaw ? { publicLaw } : {}),
    },
  };
}

/** Section as cited, without the stray closing bracket some source rows carry ("247b-9a)"). */
function citedSection(act: RefspecPopularActRow): string {
  return act.usc_section.includes('(') ? act.usc_section : act.usc_section.replace(/\)+$/, '');
}

interface LawHit {
  priority: number;
  statedAcronym?: boolean;
}

type LawTest = (act: RefspecPopularActRow) => LawHit | null;

function lawCitationTest(query: string): LawTest {
  const parsed = parseStructuredQuery(query);
  const citation = (parsed.kind === 'public_law' ? parsed.canonical : query)
    .toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ').trim();
  return (act) => {
    const statute = `${act.statutes_at_large_volume} stat ${act.statutes_at_large_page}`;
    const isHit =
      (act.table3_key && act.table3_key.toLowerCase() === citation) ||
      (act.statutes_at_large_volume && statute === citation);
    return isHit ? { priority: 1 } : null;
  };
}

function lawNameTest(query: string): LawTest {
  const compact = query.toLowerCase().replace(/[^a-z0-9]/g, '');
  const isAcronym = /^[a-z]{3,8}$/.test(compact);
  const asWord = isAcronym ? new RegExp(`(?:^|[^a-z0-9])${compact}(?:[^a-z0-9]|$)`) : null;
  const byCitation = lawCitationTest(query);
  return (act) => {
    if (isAcronym) {
      // "(HIPAA)" states an acronym. "(Texas)" is an ordinary word in brackets.
      const stated =
        act.name.toLowerCase() === compact || act.name.includes(`(${compact.toUpperCase()})`);
      if (stated) return { priority: 3, statedAcronym: true };
      if (isCommonlyCalled(act.name, compact)) return { priority: 4 };
      if (computeLawAcronym(act.name) === compact) return { priority: 2 };
      if (asWord?.test(act.name.toLowerCase())) return { priority: 1.5 };
    }
    return matchesBoundaryAwareQuery(query, { title: act.name }) ? { priority: 1 } : byCitation(act);
  };
}

export function matchPopularActSearchRows(
  popularActs: RefspecPopularActRow[],
  query: string,
  idLike: boolean
): CollectedMatches {
  const { kind, uscTitle, uscSection } = parseStructuredQuery(query);
  const sameSection = (section: string) => (act: RefspecPopularActRow) =>
    act.usc_title === uscTitle && citedSection(act) === section;
  // Section letters matter: 1396a and 1396A differ, so case is ignored only as a last resort.
  const hasExactSection = kind === 'usc' && popularActs.some(sameSection(uscSection!));
  const test: LawTest =
    kind === 'usc'
      ? (act) => {
          const isHit = hasExactSection
            ? sameSection(uscSection!)(act)
            : act.usc_title === uscTitle && citedSection(act).toLowerCase() === uscSection!.toLowerCase();
          return isHit ? { priority: 1 } : null;
        }
      : idLike
        ? lawCitationTest(query)
        : lawNameTest(query);

  const completeness = (act: RefspecPopularActRow) => Number(Boolean(act.usc_title)) + Number(Boolean(act.usc_section));
  const bestByName = new Map<string, LawHit & { act: RefspecPopularActRow }>();
  for (const act of popularActs) {
    const hit = test(act);
    if (!hit) continue;
    const known = bestByName.get(act.name);
    const isBetter =
      !known ||
      hit.priority > known.priority ||
      (hit.priority === known.priority && completeness(act) > completeness(known.act));
    if (isBetter) bestByName.set(act.name, { act, ...hit });
  }
  const laws = publicLawByName(popularActs, new Set(bestByName.keys()));
  // One public law can hold dozens of named acts. The name that starts on its first page is the law itself.
  const pageOf = (act: RefspecPopularActRow) => Number.parseInt(act.statutes_at_large_page, 10) || Infinity;
  const hits = Array.from(bestByName.values());
  const firstPage = Math.min(...hits.map(({ act }) => pageOf(act)));
  const isWholeLaw = (act: RefspecPopularActRow) =>
    kind === 'public_law' && firstPage < Infinity && pageOf(act) === firstPage;
  const ranked = hits.sort(
    (a, b) =>
      Number(isWholeLaw(b.act)) - Number(isWholeLaw(a.act)) ||
      b.priority - a.priority ||
      a.act.name.length - b.act.name.length
  );
  return collected(
    ranked.map(({ act, statedAcronym }) =>
      buildPopularActMatch(act, laws.get(act.name), {
        statedAcronym: Boolean(statedAcronym),
        isWholeLaw: isWholeLaw(act),
      })
    ),
    LAW_LIMIT
  );
}

// ---- Committees

export function collectCommitteeMatches(
  data: SearchDirectory,
  query: string,
  idLike: boolean
): CollectedMatches {
  const byCode = data.committees.lookup(query);
  const matchesName = (title: string) => matchesBoundaryAwareQuery(query, { title });
  const matched = byCode
    ? [byCode]
    : idLike
      ? []
      : data.congressionalCommittees
          .filter((c) => matchesName(`${c.chamber} ${c.name}`) || c.names.some((n) => matchesName(n.name)))
          .sort((a, b) => Number(b.is_current) - Number(a.is_current));
  return collected(
    matched.map((c) => {
      const formerName = matchesName(`${c.chamber} ${c.name}`)
        ? undefined
        : c.names.find((n) => matchesName(n.name))?.name;
      return buildCommitteeMatch(data, c, formerName);
    }),
    COMMITTEE_LIMIT
  );
}

// ---- Executive orders

const FR_DOCUMENT_QUERY = /^(?:FR\s+)?((?:[CR]\d+-)?\d{2,4}-\d{4,6}|E\d-\d{3,6})$/i;

export function isExecutiveOrderQuery(query: string): boolean {
  return parseStructuredQuery(query).kind === 'executive_order' || FR_DOCUMENT_QUERY.test(query);
}

export function matchDirectExecutiveOrderSearch(
  q: string,
  orders: ExecutiveOrderArchiveRow[]
): RankableSearchMatch | null {
  const { eoNumber } = parseStructuredQuery(q);
  const documentNumber = q.match(FR_DOCUMENT_QUERY)?.[1].toLowerCase();
  const hit = orders.find((o) =>
    eoNumber
      ? o.eoNumber === eoNumber
      : [o, ...(o.corrections ?? [])].some((d) => d.documentNumber.toLowerCase() === documentNumber)
  );
  if (!hit) return null;
  const title = [hit.eoNumber && `Executive Order ${hit.eoNumber}`, hit.title].filter(Boolean).join(': ');
  return {
    key: hit.eoNumber || hit.documentNumber,
    archetype: 'executive-order',
    archetypeLabel: 'Executive order',
    engineGroup: 'legal-policy',
    title,
    subtitle: [
      hit.president,
      hit.signingDate && `Signed ${hit.signingDate}`,
      hit.documentNumber && `FR Doc ${hit.documentNumber}`,
      hit.corrections?.length && `Corrected ${hit.corrections[hit.corrections.length - 1].publicationDate}`,
    ]
      .filter(Boolean)
      .join(' · '),
    catalog: 'spicygov',
    identifierMatched: q.toUpperCase(),
  };
}
