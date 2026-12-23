import type { AtlasConceptHit } from '../types/graph.ts';
import { isExcludedPolicyAreaLabel, toPolicyAreaSlug } from '../utils/topicSlug.ts';
import { CRS_POLICY_CROSSWALK } from './crsTopicCrosswalk.ts';
import type { MultiCatalogDataCache } from './graph/graphTypes.ts';
import { TOPIC_SUBJECTS } from './topicSubjects.ts';

const SCHEME = 'urn:ref:atlas-resource-scheme:';
const AREA_SCHEME = `${SCHEME}crs-policy-areas`;
const BILL_SUBJECT_SCHEME = `${SCHEME}crs-legislative-subject-terms`;
const REGISTER_SCHEMES = new Set([`${SCHEME}federal-register-api-topics`, `${SCHEME}federal-register-thesaurus-2025`]);
const GAO_SCHEME = `${SCHEME}gao-topics`;
const LOBBYING_SCHEME = `${SCHEME}lda-general-issue-codes`;

/**
 * Different lists' names for one subject. The first name titles the page, and every name
 * collects its records. Only true equivalents belong here: "Coal" is not "Energy".
 */
const SAME_SUBJECT: readonly (readonly string[])[] = [
  ['Small business', 'Small businesses'],
  ['Visas and passports', 'Passports and visas'],
  ['Refugees, asylum, displaced persons', 'Refugees'],
  ['Low- and moderate-income housing', 'Low and moderate income housing'],
  [
    'Social security', 'Social security and elderly assistance', 'Old-age, Survivors and Disability Insurance',
    'Old-age, Survivors, and Disability Insurance', 'Social security benefits', 'Federal social security programs',
    'Social Security Program', 'Social Security Disability Insurance Program', 'Social Security Disability Insurance',
    'Social Security Trust Fund', 'Social security trust funds', 'Social security beneficiaries',
    'Social security disability', 'Social security programs', 'Social security reform',
  ],
  ['Food stamps (SNAP)', 'Food stamps', 'Supplemental Nutrition Assistance Program'],
  ['Nuclear power', 'Nuclear energy', 'Nuclear power plants and reactors'],
  ['Worker safety and health', 'Occupational safety and health'],
  ['Employee benefits and pensions', 'Employee benefit plans', 'Pensions'],
  ['Labor-management relations', 'Labor management relations'],
  ['Climate change and greenhouse gases', 'Greenhouse gases', 'Climate change'],
  ['Air quality', 'Air pollution control'],
  ['Water quality', 'Water pollution control'],
  ['Hazardous wastes and toxic substances', 'Hazardous waste', 'Hazardous substances'],
  ['Solid waste and recycling', 'Recycling', 'Waste treatment and disposal'],
  ['Oil and gas', 'Petroleum', 'Natural gas', 'Oil and gas exploration'],
  ['Alternative and renewable resources', 'Renewable energy'],
  ['Energy efficiency and conservation', 'Energy conservation'],
  ['Income tax', 'Income taxes'],
  ['Sales and excise taxes', 'Excise taxes'],
  ['Banking and financial institutions regulation', 'Banks, banking'],
  ['Consumer credit', 'Credit', 'Truth-in-lending'],
  ['Competition and antitrust', 'Antitrust'],
  ['Homelessness and emergency shelter', 'Homeless'],
  ['Housing discrimination', 'Fair housing'],
  ['Employment discrimination and employee rights', 'Equal employment opportunity'],
  ['Student aid and college costs', 'Student aid', 'Scholarships and fellowships'],
  ['Higher education', 'Colleges and universities'],
  ['Special education', 'Education of individuals with disabilities'],
  ['Vocational and technical education', 'Vocational education'],
  ['Child care and development', 'Day care', 'Child care programs'],
  ['Food supply, safety, and labeling', 'Food labeling', 'Food safety'],
  ['Agricultural insurance', 'Crop insurance'],
  ['Mental health', 'Mental health programs'],
  ['Telephone and wireless communication', 'Telephone'],
  ['Broadcasting, cable, digital technologies', 'Television', 'Cable television', 'Radio'],
  ['Computer security and identity theft', 'Cybersecurity', 'Computer security'],
  ['Right of privacy', 'Privacy'],
  ['Elections, voting, political campaign regulation', 'Elections'],
  ['Public contracts and procurement', 'Government procurement', 'Government contracts'],
  ['Aviation and airports', 'Airports', 'Aviation safety'],
  ['Roads and highways', 'Highways and roads'],
  ['Public transit', 'Mass transportation'],
  ['Disaster relief and insurance', 'Disaster assistance'],
  ['Floods and storm protection', 'Flood control', 'Flood plains'],
  ['Wildlife conservation and habitat protection', 'Wildlife', 'Wildlife conservation'],
  ['Forests, forestry, trees', 'Forests and forest products', 'National forests'],
  ['Hunting and fishing', 'Hunting', 'Fishing'],
  ['Foreign aid and international relief', 'Foreign aid', 'Humanitarian aid'],
  ['Trade agreements and negotiations', 'Trade agreements'],
];

/** Subjects covered by a lobbying issue whose official name puts them in other words. */
const LOBBYING_ISSUE_SUBJECTS: Readonly<Record<string, readonly string[]>> = {
  MMM: ['Medicare', 'Medicaid'],
  AVI: ['Aviation and airports'],
  BNK: ['Bankruptcy'],
  CPT: ['Intellectual property'],
  FIR: ['Firearms and explosives'],
  GAM: ['Gambling'],
  INS: ['Insurance industry and regulation'],
  PHA: ['Prescription drugs'],
  POS: ['Postal service'],
  RET: ['Employee benefits and pensions'],
  ROD: ['Roads and highways'],
  RRR: ['Railroads'],
  SMB: ['Small business'],
  TRU: ['Motor carriers'],
  UNM: ['Unemployment'],
};

export interface TopicTerm {
  slug: string;
  name: string;
  definition?: string;
  /** Names Congress uses on bills. */
  billSubjects: string[];
  /** Names that can appear as subject tags in the Federal Register and on GAO reports. */
  subjectTags: string[];
  lobbyingCodes: string[];
  /** Slugs of terms the published lists call related or narrower. */
  related: string[];
}

export interface TopicDirectory {
  bySlug: ReadonlyMap<string, TopicTerm>;
  /** The page for a name or an official identifier: an official policy area or one term. */
  slugFor: (nameOrResource: string) => string | undefined;
}

function isTopicScheme(scheme: string): boolean {
  return scheme === BILL_SUBJECT_SCHEME || scheme === GAO_SCHEME || REGISTER_SCHEMES.has(scheme);
}

const toLookupKey = (name: string): string => name.trim().toLowerCase();

/** Prefers the spelling with lower-case words: "Health care" over "Health Care" or "medicare". */
function pickName(entries: readonly AtlasConceptHit[]): string {
  const congress = entries.find((e) => e.scheme === BILL_SUBJECT_SCHEME);
  return (congress ?? entries.find((e) => /^[A-Z]/.test(e.label)) ?? entries[0]).label;
}

/** One page per subject, whichever of the official lists name it. */
export function buildTopicDirectory(concepts: Iterable<AtlasConceptHit>): TopicDirectory {
  const groupOf = new Map<string, readonly string[]>();
  for (const group of SAME_SUBJECT) for (const name of group) groupOf.set(toPolicyAreaSlug(name), group);

  // Grouped by address, so "Hazardous waste" and "Hazardous-waste" cannot fight over one page.
  const issues: AtlasConceptHit[] = [];
  const entriesBySlug = new Map<string, AtlasConceptHit[]>();
  const areaSlugs = new Set<string>();
  const areaSlugByKey = new Map<string, string>();
  const slugByKey = new Map<string, string>();
  for (const concept of concepts) {
    if (concept.scheme === AREA_SCHEME) {
      const slug = toPolicyAreaSlug(concept.label);
      areaSlugs.add(slug);
      areaSlugByKey.set(toLookupKey(concept.label), slug);
      areaSlugByKey.set(concept.resource, slug);
      continue;
    }
    if (concept.scheme === LOBBYING_SCHEME) issues.push(concept);
    if (!isTopicScheme(concept.scheme) || isExcludedPolicyAreaLabel(concept.label)) continue;
    const ownSlug = toPolicyAreaSlug(concept.label);
    const slug = toPolicyAreaSlug(groupOf.get(ownSlug)?.[0] ?? concept.label);
    if (slug) entriesBySlug.set(slug, [...(entriesBySlug.get(slug) ?? []), concept]);
  }

  const bySlug = new Map<string, TopicTerm>();
  const relatedResources = new Map<string, string[]>();
  for (const [slug, entries] of entriesBySlug) {
    const group = groupOf.get(slug);
    for (const e of entries) {
      slugByKey.set(toLookupKey(e.label), slug);
      slugByKey.set(e.resource, slug);
    }
    for (const alias of group ?? []) slugByKey.set(toLookupKey(alias), slug);
    // Energy, Health and a few others are policy areas, which have a page with more on it.
    if (areaSlugs.has(slug)) continue;
    const labels = (match: (scheme: string) => boolean): string[] => [
      ...new Set(entries.filter((e) => match(e.scheme)).map((e) => e.label)),
    ];
    const tags = new Map([...labels(() => true), ...(group ?? [])].map((label) => [toLookupKey(label), label]));
    bySlug.set(slug, {
      slug,
      name: group?.[0] ?? pickName(entries),
      definition: entries.find((e) => e.definition)?.definition,
      billSubjects: labels((s) => s === BILL_SUBJECT_SCHEME),
      subjectTags: [...tags.values()],
      lobbyingCodes: [],
      related: [],
    });
    relatedResources.set(slug, entries.flatMap((e) => e.related.map((r) => r.targetResource)));
  }

  for (const issue of issues) {
    const code = issue.codes[0] ?? '';
    const terms = (LOBBYING_ISSUE_SUBJECTS[code] ?? [issue.label]).flatMap((name) => bySlug.get(toPolicyAreaSlug(name)) ?? []);
    for (const term of terms) term.lobbyingCodes.push(code);
    const area = Object.keys(CRS_POLICY_CROSSWALK).find((slug) => areaSlugs.has(slug) && CRS_POLICY_CROSSWALK[slug].ldaCodes.includes(code));
    const page = terms[0]?.slug ?? area;
    if (!page) continue;
    slugByKey.set(issue.resource, page);
    if (!slugByKey.has(toLookupKey(issue.label))) slugByKey.set(toLookupKey(issue.label), page);
  }

  const slugFor = (key: string): string | undefined => {
    const name = toLookupKey(key);
    return areaSlugByKey.get(key) ?? areaSlugByKey.get(name) ?? slugByKey.get(key) ?? slugByKey.get(name);
  };
  for (const [slug, resources] of relatedResources) {
    const term = bySlug.get(slug);
    if (!term) continue;
    // "Income tax credits" is a narrower "Income tax", though no published list links the two.
    const narrower = [...bySlug.values()].filter(
      (t) => t.billSubjects.length > 0 && t.slug.startsWith(`${slug}-`)
    );
    const linked = resources.flatMap((r) => slugFor(r) ?? []);
    term.related = [...new Set([...narrower.map((t) => t.slug), ...linked])].filter((s) => s !== slug);
  }
  return { bySlug, slugFor };
}

const DIRECTORY_CACHE = new WeakMap<object, TopicDirectory>();

/** The directory for one loaded copy of the official lists, built on first use. */
export function getTopicDirectory({ atlas }: Pick<MultiCatalogDataCache, 'atlas'>): TopicDirectory {
  const known = DIRECTORY_CACHE.get(atlas);
  if (known) return known;
  const directory = buildTopicDirectory(atlas.search('', 'all', Number.MAX_SAFE_INTEGER));
  DIRECTORY_CACHE.set(atlas, directory);
  return directory;
}

/** Policy areas whose hand-kept list of tags names this term. */
export function areasTaggedWith(term: TopicTerm): string[] {
  const tags = new Set(term.subjectTags.map(toLookupKey));
  return Object.entries(TOPIC_SUBJECTS)
    .filter(([, { register, gao }]) => [...register, ...gao].some((s) => tags.has(toLookupKey(s))))
    .map(([slug]) => slug);
}
