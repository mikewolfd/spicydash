/** The names that the search box knows, each with the result it gives. */
import { listCountries, type Country } from '../../data/countries.ts';
import { RECORD_DEFINITIONS } from '../../data/recordDefinitions.ts';
import type { SearchName } from '../../utils/siteSearch.ts';
import type { RankableSearchMatch } from '../../utils/searchRanking.ts';
import { getAgencyNameVariants } from '../../utils/federalAgencyMatching.ts';
import { personMatch, type CommitteeEntry, type Name, type Person } from '../directory.ts';
import { judgeRecordKey } from '../dossiers/exactEntityIds.ts';
import {
  archetypeForOrgKind,
  buildOrgSubtitle,
  formatOrgKindLabel,
  formatPopularActSubtitle,
} from '../graph/graphIndexBuilders.ts';
import type {
  MultiCatalogDataCache,
  OrgEntityMeta,
  RefspecAgencyRow,
  RefspecPopularActRow,
} from '../graph/graphTypes.ts';

/** The list travels to the reader's browser, so it holds only organizations with several links. */
const MIN_ORGANIZATION_LINKS = 5;

const LISTED_ROLES = new Set(['legislator', 'judge', 'non_article_iii_judge']);

const labelsOf = (names: Name[] | undefined, title: string): string[] | undefined => {
  const labels = [...new Set((names ?? []).map((n) => n.label))].filter((label) => label !== title);
  return labels.length > 0 ? labels : undefined;
};

function agencyName(ag: RefspecAgencyRow, nameByIri: ReadonlyMap<string, string>): SearchName {
  const parentName = ag.parent ? nameByIri.get(ag.parent) : undefined;
  const historical = ag.current_successors.length > 0;
  return {
    match: {
      key: ag.resource_iri,
      archetype: 'federal-agency',
      archetypeLabel: 'Federal agency',
      engineGroup: 'organizations',
      title: ag.name,
      catalog: 'refspec',
      subtitle: [ag.short_name, historical && 'Historical record', parentName && `Part of ${parentName}`]
        .filter(Boolean)
        .join(' · '),
      rank: { historical },
    },
    also: getAgencyNameVariants(ag.name).filter((name) => name !== ag.name),
    codes: ag.short_name ? [ag.short_name] : ag.regulations_gov_codes,
  };
}

function committeeMatch(
  data: MultiCatalogDataCache,
  c: CommitteeEntry
): RankableSearchMatch {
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
      c.is_current ? 'Active committee' : 'Historical committee',
      linkedRecords > 0 && `${linkedRecords.toLocaleString('en-US')} linked ${linkedRecords === 1 ? 'record' : 'records'}`,
    ]
      .filter(Boolean)
      .join(' · '),
    catalog: 'congressional-tech',
    rank: { linkedRecords },
  };
}

/** "House Energy and Commerce Committee", as people write it. The official name has no chamber. */
function chamberName({ chamber, name }: CommitteeEntry): string[] | undefined {
  const prefix = chamber === 'house' ? 'House' : chamber === 'senate' ? 'Senate' : '';
  return prefix && !name.toLowerCase().includes(chamber) ? [`${prefix} ${name}`] : undefined;
}

function organizationMatch(org: OrgEntityMeta): RankableSearchMatch {
  const archetype = archetypeForOrgKind(org.orgKind);
  const registry = org.secCik ? 'sec' : org.uei && archetype === 'corporate-family' ? 'sam' : undefined;
  return {
    key: org.orgId,
    archetype,
    archetypeLabel: formatOrgKindLabel(org.orgKind),
    engineGroup: 'organizations',
    title: org.canonicalName,
    subtitle: buildOrgSubtitle(org),
    catalog: 'spicyentities',
    rank: { linkedRecords: org.edgeCount, ...(registry ? { registry } : {}) },
  };
}

export function listedPerson(data: MultiCatalogDataCache, person: Person): SearchName {
  const match = personMatch(person);
  // A judge with a number in the official court history opens that page.
  const judgeKey = match.archetype === 'federal-judge' ? judgeRecordKey(data, person.id) : undefined;
  return {
    match: { ...match, ...(judgeKey ? { key: judgeKey } : {}) },
    also: labelsOf(person.names, person.name),
    ...(person.bioguide ? { codes: [person.bioguide] } : {}),
  };
}

// ---- Named laws

const PUBLIC_LAW_NUMBER = /^\d{2,3}-\d+$/;

/**
 * The names with one public law. The index lists a law in several rows, one with the law number and others
 * with its places in the U.S. Code, so the number is taken from any of them. An entry that only says "see ..."
 * is listed without a number when it points to such a name, because that can be a later law that replaced its own.
 */
function lawNames(acts: RefspecPopularActRow[]): SearchName[] {
  const laws = new Map<string, Set<string>>();
  const pointsTo = new Map<string, string>();
  const byName = new Map<string, RefspecPopularActRow>();
  for (const act of acts) {
    const { name, table3_key, usc_title, see_also } = act;
    if (!byName.has(name)) byName.set(name, act);
    if (PUBLIC_LAW_NUMBER.test(table3_key)) laws.set(name, (laws.get(name) ?? new Set()).add(table3_key));
    if (!usc_title && see_also) pointsTo.set(name, see_also);
  }
  const lawOf = (name = ''): string | undefined => {
    const [law, ...others] = laws.get(name) ?? [];
    return others.length === 0 ? law : undefined;
  };
  return [...byName.values()].flatMap((act) => {
    const publicLaw = lawOf(act.name);
    if (!publicLaw && (laws.has(act.name) || !lawOf(pointsTo.get(act.name)))) return [];
    return [{
      match: {
        key: act.name,
        archetype: 'popular-act',
        archetypeLabel: 'Federal law',
        engineGroup: 'legal-policy',
        title: act.name,
        subtitle: formatPopularActSubtitle(act),
        catalog: 'refspec',
        rank: { hasCitation: true, ...(publicLaw ? { publicLaw } : {}) },
      },
    }];
  });
}

function countryMatch({ key, name, also }: Country): SearchName {
  const { label, engineGroup } = RECORD_DEFINITIONS.country;
  return {
    match: { key, archetype: 'country', archetypeLabel: label, engineGroup, title: name, catalog: 'spicygov', subtitle: 'U.S. aid by year, and who lobbies here for it' },
    ...(also.length > 0 ? { also } : {}),
  };
}

export function listSearchNames(data: MultiCatalogDataCache): SearchName[] {
  const nameByIri = new Map(data.agencies.map((ag) => [ag.resource_iri, ag.name]));
  const organizations = [...data.orgMetaById.values()].filter(
    (org) =>
      org.edgeCount >= MIN_ORGANIZATION_LINKS &&
      org.orgKind !== 'congressional_committee' &&
      !data.agencyByOrg.has(org.orgId)
  );
  return [
    ...data.agencies.map((ag) => agencyName(ag, nameByIri)),
    ...data.congressionalCommittees.map((c) => ({ match: committeeMatch(data, c), also: chamberName(c) })),
    ...[...data.people.byId.values()].filter((p) => LISTED_ROLES.has(p.role)).map((p) => listedPerson(data, p)),
    ...organizations.map((org) => ({
      match: organizationMatch(org),
      also: labelsOf(data.names.byId.get(org.orgId), org.canonicalName),
    })),
    ...lawNames(data.popularActs),
    ...listCountries().map(countryMatch),
  ];
}
