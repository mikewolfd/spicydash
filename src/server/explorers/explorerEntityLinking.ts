import type { CivicDestination, EntityArchetypeId } from '../../types/navigation.ts';
import { formatCourtName } from '../../utils/civicLabelFormatters.ts';
import { validateArchetypeDestination } from '../dossiers/linkValidator.ts';
import { archetypeForOrgKind } from '../graph/graphIndexBuilders.ts';
import type { MultiCatalogDataCache, OrgEntityMeta } from '../graph/graphTypes.ts';
import { normalizeCourtKey } from './courtKeys.ts';
import {
  isCompatibleName,
  isSameNameWithInitials,
  parsePersonName,
  type PersonNameKey,
} from './personNameKeys.ts';

export { normalizeCourtKey };

export interface ExplorerEntityLookup {
  resolveCourt: (rawCourt: string) => CivicDestination | undefined;
  resolveJudge: (rawJudge: string) => CivicDestination | undefined;
  resolveCompany: (rawName: string) => CivicDestination | undefined;
}

/** Spelling variants of the same legal form. Different legal forms stay different names. */
const LEGAL_FORM_SPELLINGS: Record<string, string> = {
  incorporated: 'inc',
  corporation: 'corp',
  company: 'co',
  limited: 'ltd',
};

/** Registries that hold businesses. A school or court with the same name is not the company. */
const COMPANY_ORG_KINDS = new Set(['sec_registrant', 'sam_registrant', 'fdic_insured_institution']);

/** The full name in one spelling: case, punctuation and legal-form variants removed. */
function fullOrgNameKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\bco[-\s]+op(?:erative)?\b/g, 'cooperative')
    .replace(/&/g, ' and ')
    .replace(/['’.]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .map((word) => LEGAL_FORM_SPELLINGS[word] ?? word)
    .join(' ');
}

interface IndexedPerson {
  targetKey: string;
  name: PersonNameKey;
}

function pushToIndex<T>(map: Map<string, T[]>, key: string, value: T): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

function indexJudgesByName(multi: MultiCatalogDataCache) {
  const judges = new Map<string, IndexedPerson[]>();
  for (const person of multi.people.byId.values()) {
    const name = parsePersonName(person.name);
    if (!name) continue;
    if (person.role === 'judge' || person.role === 'non_article_iii_judge') {
      pushToIndex(judges, name.firstLast, { targetKey: person.id, name });
    }
  }
  return judges;
}

/** Records keyed by name; `null` marks a name that more than one record uses. */
function indexOrgs(multi: MultiCatalogDataCache) {
  const companiesByName = new Map<string, OrgEntityMeta | null>();
  const courtsByKey = new Map<string, OrgEntityMeta | null>();
  const add = (map: Map<string, OrgEntityMeta | null>, key: string, org: OrgEntityMeta) => {
    if (key) map.set(key, map.has(key) ? null : org);
  };
  for (const org of multi.orgMetaById.values()) {
    const key = fullOrgNameKey(org.canonicalName);
    if (COMPANY_ORG_KINDS.has(org.orgKind)) add(companiesByName, key, org);
    if (org.orgKind === 'court') add(courtsByKey, normalizeCourtKey(org.canonicalName), org);
  }
  return { companiesByName, courtsByKey };
}

/** The one person whose name fits, or undefined when none or several fit. */
function findOnlyPerson(
  index: Map<string, IndexedPerson[]>,
  rawName: string
): IndexedPerson | undefined {
  const name = parsePersonName(rawName);
  if (!name) return undefined;
  const fits = (index.get(name.firstLast) ?? []).filter((c) => isCompatibleName(name, c.name));
  // Nothing else confirms the person, so the whole name must agree.
  return fits.length === 1 && isSameNameWithInitials(name, fits[0].name) ? fits[0] : undefined;
}

const EXPLORER_LOOKUP_CACHE = new WeakMap<MultiCatalogDataCache, ExplorerEntityLookup>();

export function getExplorerEntityLookup(multi: MultiCatalogDataCache): ExplorerEntityLookup {
  const cached = EXPLORER_LOOKUP_CACHE.get(multi);
  if (cached) return cached;

  const { companiesByName, courtsByKey } = indexOrgs(multi);
  const judges = indexJudgesByName(multi);

  const linkTo = (archetype: EntityArchetypeId, key: string): CivicDestination | undefined => {
    const dest = validateArchetypeDestination(multi, archetype, key);
    return dest.kind === 'archetype' ? dest : undefined;
  };

  /** Links only on the full name, and only when one record in the directory has it. */
  const linkByFullName = (
    index: Map<string, OrgEntityMeta | null>,
    rawName: string
  ): CivicDestination | undefined => {
    const key = fullOrgNameKey(rawName);
    // One word ("Sherwood") is too little to identify an organization.
    if (!key.includes(' ')) return undefined;
    const org = index.get(key);
    if (!org) return undefined;
    return linkTo(archetypeForOrgKind(org.orgKind, multi.agencyByOrg.has(org.orgId)), org.orgId);
  };

  const lookup: ExplorerEntityLookup = {
    resolveCourt: (rawCourt) => {
      const trimmed = rawCourt.trim();
      if (!trimmed) return undefined;
      const org =
        courtsByKey.get(normalizeCourtKey(trimmed)) ??
        courtsByKey.get(normalizeCourtKey(formatCourtName(trimmed)));
      return org ? linkTo('court', org.orgId) : undefined;
    },
    resolveJudge: (rawJudge) => {
      const judge = findOnlyPerson(judges, rawJudge);
      return judge ? linkTo('federal-judge', judge.targetKey) : undefined;
    },
    resolveCompany: (rawName) => linkByFullName(companiesByName, rawName),
  };
  EXPLORER_LOOKUP_CACHE.set(multi, lookup);
  return lookup;
}

const LDA_ISSUE_TO_CRS_TOPIC_SLUG: Record<string, string> = {
  HCR: 'health',
  MMM: 'health',
  PHA: 'health',
  TAX: 'taxation',
  BUD: 'economics-and-public-finance',
  ENG: 'energy',
  FUE: 'energy',
  UTI: 'energy',
  ENV: 'environmental-protection',
  DEF: 'armed-forces-and-national-security',
  FIN: 'finance-and-financial-sector',
  BAN: 'finance-and-financial-sector',
  TEC: 'science-technology-communications',
  CPI: 'science-technology-communications',
  TRD: 'foreign-trade-and-international-finance',
  TRA: 'transportation-and-public-works',
  EDU: 'education',
  AGR: 'agriculture-and-food',
  HOU: 'housing-and-community-development',
  IMM: 'immigration',
  LAW: 'crime-and-law-enforcement',
  LBR: 'labor-and-employment',
  RET: 'social-welfare',
  VET: 'armed-forces-and-national-security',
};

export function resolveLdaIssueTopicSlug(issueCode: string): string | undefined {
  return LDA_ISSUE_TO_CRS_TOPIC_SLUG[issueCode.trim().toUpperCase()];
}

export function resolveLdaIssueTopicHref(issueCode: string): string | undefined {
  const slug = resolveLdaIssueTopicSlug(issueCode);
  return slug ? `#/topic/${slug}` : undefined;
}
