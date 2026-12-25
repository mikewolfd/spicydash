/**
 * What the site needs to know about each record type in `DEFINED_RECORD_TYPES`: its names, its
 * official numbers, and its place in lists and search. Every list of record types takes these from
 * here, so nothing else has to name them. What a page shows is defined by the source tables'
 * columns, in `src/server/dossiers/definedRecords/`.
 */
import { Ban, BookOpenText, Earth, FilePenLine, FileSearch, FileStack, FolderOpen, Gavel, HandCoins, HandHeart, Scale, RadioTower, ScrollText, UserPlus, Vote, type LucideIcon } from 'lucide-react';
import { DEFINED_RECORD_TYPES, type ArchetypeEngineGroup, type DefinedRecordType } from '../types/navigation.ts';
import { CFR_KEY, cfrKeyOf } from './cfrCitations.ts';
import { COUNTRY_KEY, countryKeyOf } from './countries.ts';
import { isRegulationsGovDocket } from './docketNumbers.ts';
import { US_CODE_KEY, usCodeKeyOf } from './usCodeCitations.ts';

export interface RecordDefinition {
  label: string;
  singular: string;
  plural: string;
  /** Stands in for a title too long to repeat inside a question. */
  shortNoun: string;
  engineGroup: ArchetypeEngineGroup;
  Icon: LucideIcon;
  /** Main table of the page. */
  table: string;
  /** The shape of a page key. */
  keyShape: RegExp;
  /** Reads an official number as readers and sources write it. Undefined when it is not one of these. */
  toKey: (value: string) => string | undefined;
  /** For numbers that mean something else elsewhere: words that must be near one, such as a column name. */
  needsHint?: RegExp;
  /** Finds the key in an address of the official site, so a link to it can open our page instead. */
  keyInUrl?: RegExp;
  /** The official page of a record. */
  officialPage: (key: string) => { url: string; publisher: string } | undefined;
  /** Dashboards list these records by their number, so a search there uses it instead of the title. */
  isListedByKey?: boolean;
  /** Place in search results among equal matches, from 0 to 100. */
  searchRank: number;
  /** Offered on pages with little of their own to ask about. */
  question: { question: string; href: string; hint: string };
  /** A real record, opened by the checks that load pages. */
  sample: { key: string; label: string; titleIncludes: string };
}

const inCapitals = (pattern: RegExp) => (value: string): string | undefined => value.trim().match(pattern)?.[1].toUpperCase();
const inLowerCase = (pattern: RegExp) => (value: string): string | undefined => value.trim().match(pattern)?.[1].toLowerCase();

/** Older nominations are not in the source, so links to them go to Congress.gov. */
const FIRST_CONGRESS_WITH_NOMINATIONS = 108;

const ordinal = (n: number): string => {
  const ending = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th');
  return `${n}${ending}`;
};

export const RECORD_DEFINITIONS: Record<DefinedRecordType, RecordDefinition> = {
  'gao-report': {
    label: 'GAO report',
    singular: 'GAO report',
    plural: 'GAO reports',
    shortNoun: 'this report',
    engineGroup: 'legal-policy',
    Icon: FileSearch,
    table: 'gao_reports',
    keyShape: /^(?:[a-z]+(?:-[a-z]+)*-)?[a-z]?\d+(?:-\d+)*[a-z]{0,4}$/i,
    toKey: inLowerCase(/^((?:T-)?(?:GAO|AFMD|AIMD|GGD|HEHS|HRD|IMTEC|NSIAD|OCG|OGC|OSI|PEMD|RCED)-\d{2}-\d{1,7}[A-Z]{0,4})$/i),
    keyInUrl: /^https:\/\/www\.gao\.gov\/products\/((?!b-\d)[a-z0-9-]+)\/?$/i,
    officialPage: (key) => ({ url: `https://www.gao.gov/products/${encodeURIComponent(key.toLowerCase())}`, publisher: 'GAO.gov' }),
    isListedByKey: true,
    searchRank: 74,
    question: {
      question: 'What has the GAO told agencies to fix?',
      href: '#/dashboard/gao-recommendations',
      hint: 'Browse recommendations that agencies have not carried out.',
    },
    sample: { key: 'gao-26-107738', label: 'GAO report on research publishing costs', titleIncludes: 'Publishing Cost Increases' },
  },
  'roll-call-vote': {
    label: 'Roll-call vote',
    singular: 'roll-call vote',
    plural: 'roll-call votes',
    shortNoun: 'this vote',
    engineGroup: 'legal-policy',
    Icon: Vote,
    table: 'roll_call_votes',
    keyShape: /^\d{1,3}-(?:house|senate)-\d-\d{1,4}$/i,
    toKey: inLowerCase(/^(\d{1,3}-(?:house|senate)-\d-\d{1,4})$/i),
    // The address of a House vote needs its year, which the page adds.
    officialPage: () => undefined,
    searchRank: 58,
    question: {
      question: 'How do advocacy groups rate members of Congress?',
      href: '#/dashboard/scorecards-and-votes',
      hint: 'Browse published scorecards.',
    },
    sample: { key: '119-house-1-145', label: 'House vote on H.R. 1', titleIncludes: 'House vote 145' },
  },
  'agency-lawsuit': {
    label: 'Agency lawsuit',
    singular: 'agency lawsuit',
    plural: 'agency lawsuits',
    shortNoun: 'this lawsuit',
    engineGroup: 'legal-policy',
    Icon: Gavel,
    table: 'court_dockets',
    keyShape: /^\d{1,10}$/,
    toKey: inLowerCase(/^(\d{1,10})$/),
    needsHint: /courtlistener|cl_docket/i,
    officialPage: (key) => ({ url: `https://www.courtlistener.com/docket/${encodeURIComponent(key)}/case/`, publisher: 'CourtListener' }),
    searchRank: 56,
    question: {
      question: 'Which agency rules have been challenged in federal court?',
      href: '#/dashboard/agency-court-challenges',
      hint: 'Browse court cases that challenge federal agencies.',
    },
    sample: { key: '71669995', label: 'Arizona v. EPA', titleIncludes: 'Arizona v. Environmental Protection Agency' },
  },
  nomination: {
    label: 'Presidential nomination',
    singular: 'presidential nomination',
    plural: 'presidential nominations',
    shortNoun: 'this nomination',
    engineGroup: 'legal-policy',
    Icon: UserPlus,
    table: 'nominations',
    keyShape: /^\d{2,3}-pn-\d{1,5}(?:-\d{1,3})?$/i,
    toKey: (value) => {
      const text = value.trim();
      const spelled = text.match(/^(?:Presidential\s+Nomination\s+)?PN\s?(\d{1,5}(?:-\d{1,3})?)\s*\((\d{2,3})(?:st|nd|rd|th)(?:\s+Congress)?\)$/i);
      const [, congress, number] = spelled ? [spelled[0], spelled[2], spelled[1]] : (text.match(/^(\d{2,3})-pn-([1-9]\d{0,4}(?:-\d{1,3})?)$/i) ?? []);
      return Number(congress) >= FIRST_CONGRESS_WITH_NOMINATIONS ? `${congress}-pn-${number}` : undefined;
    },
    officialPage: (key) => {
      const [congress, , number] = key.split('-');
      return { url: `https://www.congress.gov/nomination/${ordinal(Number(congress))}-congress/${number}`, publisher: 'Congress.gov' };
    },
    searchRank: 54,
    question: {
      question: 'What has the Senate voted on lately?',
      href: '#/records/roll-call-vote',
      hint: 'Browse roll-call votes, including votes on nominees.',
    },
    sample: { key: '119-pn-129-10', label: 'Presidential nomination', titleIncludes: 'PN129-10' },
  },
  'fcc-proceeding': {
    label: 'FCC proceeding',
    singular: 'FCC proceeding',
    plural: 'FCC proceedings',
    shortNoun: 'this proceeding',
    engineGroup: 'legal-policy',
    Icon: RadioTower,
    table: 'fcc_proceedings',
    keyShape: /^[a-z0-9]+(?:[-._ ][a-z0-9]+)*$/i,
    // "FCC 17-166" numbers a document of the Commission, not a proceeding.
    toKey: inCapitals(/^(?:FCC\s+(?=docket|proceeding|RM-))?(?:(?:WC|WT|GN|MB|MM|CG|CC|PS|ET|IB|EB|MD|CS)\s+)?(?:(?:docket|proceeding)\s+(?:no\.?\s*)?)?(\d{2}-\d{1,5}|RM-\d{4,6})$/i),
    needsHint: /\bfcc|ecfs|^(?:WC|WT|GN|MB|MM|CG)\s+docket/i,
    keyInUrl: /^https:\/\/www\.fcc\.gov\/ecfs\/search\/search-filings\/results\?q=\(proceedings\.name:\(%22([a-z0-9-]+)%22\)\)$/i,
    officialPage: (key) => ({
      url: `https://www.fcc.gov/ecfs/search/search-filings/results?q=(proceedings.name:(%22${encodeURIComponent(key)}%22))`,
      publisher: 'FCC.gov',
    }),
    isListedByKey: true,
    searchRank: 53,
    question: {
      question: 'Which rules are federal agencies working on now?',
      href: '#/dashboard/federal-rulemaking',
      hint: 'Browse rules under White House review.',
    },
    sample: { key: '26-133', label: 'FCC proceeding on children’s screens', titleIncludes: 'E-Rate-Funded Services' },
  },
  'crs-report': {
    label: 'Congressional Research Service report',
    singular: 'Congressional Research Service report',
    plural: 'Congressional Research Service reports',
    shortNoun: 'this report',
    engineGroup: 'legal-policy',
    Icon: FileStack,
    table: 'crs_reports',
    keyShape: /^(?:[a-z]{1,4}\d{3,6}|\d{2}-\d{3,4})[a-z]?$/i,
    toKey: (value) => {
      const text = value.trim();
      return inCapitals(/^CRS[-\s]([A-Z]{1,4}\d{3,6})$/i)(text) ?? inCapitals(/^((?:R|RL|RS|IF|IN|LSB|IG|TE)\d{5})$/i)(text);
    },
    keyInUrl: /^https:\/\/www\.congress\.gov\/crs-product\/([a-z0-9-]+)\/?$/i,
    officialPage: (key) => ({ url: `https://www.congress.gov/crs-product/${encodeURIComponent(key.toUpperCase())}`, publisher: 'Congress.gov' }),
    searchRank: 73,
    question: {
      question: 'Which topics does Congress sort its bills into?',
      href: '#/topics',
      hint: 'Browse topics with their bills, rules and reports.',
    },
    sample: { key: 'IF10590', label: 'Congressional Research Service report on child welfare', titleIncludes: 'Child Welfare' },
  },
  'usc-section': {
    label: 'U.S. Code section',
    singular: 'U.S. Code section',
    plural: 'U.S. Code sections',
    shortNoun: 'this section',
    engineGroup: 'legal-policy',
    Icon: ScrollText,
    table: 'uscode_edition_sections',
    keyShape: US_CODE_KEY,
    toKey: usCodeKeyOf,
    officialPage: (key) => {
      const [, title, section] = key.match(/^(\d{1,2}a?)-usc-(.+)$/i) ?? [];
      return title
        ? { url: `https://uscode.house.gov/view.xhtml?req=granuleid:USC-prelim-title${title.toLowerCase()}-section${encodeURIComponent(section)}&num=0&edition=prelim`, publisher: 'uscode.house.gov' }
        : undefined;
    },
    searchRank: 70,
    question: {
      question: 'Where do other named laws appear in the U.S. Code?',
      href: '#/dashboard/popular-acts-and-us-code',
      hint: 'Browse named laws and their citations.',
    },
    sample: { key: '5-usc-702', label: '5 U.S.C. 702', titleIncludes: 'Right of review' },
  },
  'cfr-part': {
    label: 'Part of the federal rule book',
    singular: 'part of the federal rule book',
    plural: 'parts of the federal rule book',
    shortNoun: 'this part',
    engineGroup: 'legal-policy',
    Icon: BookOpenText,
    table: 'cfr_sections',
    keyShape: CFR_KEY,
    toKey: cfrKeyOf,
    officialPage: (key) => {
      const [, title, part] = key.match(/^(\d{1,2})-cfr-(.+)$/i) ?? [];
      return title ? { url: `https://www.ecfr.gov/current/title-${title}/part-${encodeURIComponent(part)}`, publisher: 'eCFR.gov' } : undefined;
    },
    searchRank: 68,
    question: {
      question: 'Which rules can you comment on now?',
      href: '#/dashboard/federal-rulemaking',
      hint: 'Browse open comment periods and rules under review.',
    },
    sample: { key: '49-cfr-232', label: '49 CFR Part 232', titleIncludes: 'Brake System Safety' },
  },
  docket: {
    label: 'Regulation docket',
    singular: 'regulation docket',
    plural: 'regulation dockets',
    shortNoun: 'this docket',
    engineGroup: 'legal-policy',
    Icon: FolderOpen,
    table: 'dockets',
    keyShape: /^[A-Z][A-Z0-9]*(?:[-_][A-Z0-9]+)+$/i,
    toKey: (value) => (isRegulationsGovDocket(value.trim()) ? value.trim().toUpperCase() : undefined),
    keyInUrl: /^https:\/\/www\.regulations\.gov\/docket\/([A-Z0-9_-]+)\/?$/i,
    officialPage: (key) => ({ url: `https://www.regulations.gov/docket/${encodeURIComponent(key)}`, publisher: 'Regulations.gov' }),
    isListedByKey: true,
    searchRank: 64,
    question: {
      question: 'Which rules can you comment on now?',
      href: '#/dashboard/federal-rulemaking',
      hint: 'Browse open comment periods and rules under review.',
    },
    sample: { key: 'EPA-HQ-OAR-2023-0072', label: 'Docket of the power plant emissions rule', titleIncludes: 'Affordable Clean Energy' },
  },
  amendment: {
    label: 'Amendment',
    singular: 'amendment',
    plural: 'amendments',
    shortNoun: 'this amendment',
    engineGroup: 'legal-policy',
    Icon: FilePenLine,
    table: 'amendments',
    keyShape: /^\d{2,3}-(?:hamdt|samdt)-\d{1,5}$/i,
    toKey: inLowerCase(/^(\d{2,3}-(?:hamdt|samdt)-\d{1,5})$/i),
    officialPage: (key) => {
      const [congress, type, number] = key.split('-');
      return {
        url: `https://www.congress.gov/amendment/${ordinal(Number(congress))}-congress/${type === 'hamdt' ? 'house' : 'senate'}-amendment/${number}`,
        publisher: 'Congress.gov',
      };
    },
    searchRank: 52,
    question: {
      question: 'What changed between versions of a bill?',
      href: '#/dashboard/bill-version-changes',
      hint: 'Browse bills by how many sections changed.',
    },
    sample: { key: '117-hamdt-71', label: 'House amendment on livestock haulers', titleIncludes: 'livestock haulers' },
  },
  'gao-decision': {
    label: 'GAO legal decision',
    singular: 'GAO legal decision',
    plural: 'GAO legal decisions',
    shortNoun: 'this decision',
    engineGroup: 'legal-policy',
    Icon: Scale,
    table: 'gao_decisions',
    keyShape: /^[A-Z0-9]+(?:[-.][A-Z0-9]+)*$/i,
    toKey: inCapitals(/^(B-\d{6}(?:\.\d{1,3})?)$/i),
    keyInUrl: /^https:\/\/www\.gao\.gov\/products\/(b-\d{6}(?:\.\d{1,3})?)\/?$/i,
    officialPage: (key) => ({ url: `https://www.gao.gov/products/${encodeURIComponent(key.toLowerCase())}`, publisher: 'GAO.gov' }),
    searchRank: 50,
    question: {
      question: 'What has the GAO told agencies to fix?',
      href: '#/dashboard/gao-recommendations',
      hint: 'Browse recommendations that agencies have not carried out.',
    },
    sample: { key: 'B-424464', label: 'GAO decision on a bid protest', titleIncludes: 'DAS Federal' },
  },
  'grant-opportunity': {
    label: 'Federal grant notice',
    singular: 'federal grant notice',
    plural: 'federal grant notices',
    shortNoun: 'this grant',
    engineGroup: 'legal-policy',
    Icon: HandCoins,
    table: 'grants_opportunity_observations',
    keyShape: /^\d{4,7}$/,
    toKey: inLowerCase(/^(\d{4,7})$/),
    needsHint: /opportunity_id|grants\.gov/i,
    keyInUrl: /^https:\/\/www\.grants\.gov\/search-results-detail\/(\d+)$/i,
    officialPage: (key) => ({ url: `https://www.grants.gov/search-results-detail/${encodeURIComponent(key)}`, publisher: 'Grants.gov' }),
    searchRank: 48,
    question: {
      question: 'Who gets federal awards?',
      href: '#/dashboard/awards-and-leases',
      hint: 'Browse the largest recipients of federal money.',
    },
    sample: { key: '112354', label: 'Science of Organizations grant', titleIncludes: 'Science of Organizations' },
  },
  sanction: {
    label: 'U.S. sanctions entry',
    singular: 'U.S. sanctions entry',
    plural: 'U.S. sanctions entries',
    shortNoun: 'this entry',
    engineGroup: 'legal-policy',
    Icon: Ban,
    table: 'ofac_entity_observations',
    keyShape: /^\d{1,7}$/,
    toKey: inLowerCase(/^(\d{1,7})$/),
    needsHint: /ofac|sanction/i,
    keyInUrl: /^https:\/\/sanctionssearch\.ofac\.treas\.gov\/Details\.aspx\?id=(\d+)$/i,
    officialPage: (key) => ({ url: `https://sanctionssearch.ofac.treas.gov/Details.aspx?id=${encodeURIComponent(key)}`, publisher: 'Treasury.gov' }),
    searchRank: 46,
    question: {
      question: 'Who lobbies here for foreign governments?',
      href: '#/dashboard/foreign-agent-registrations',
      hint: 'Browse registered foreign agents and their clients.',
    },
    sample: { key: '4633', label: 'Bank Maskan', titleIncludes: 'Bank Maskan' },
  },
  nonprofit: {
    label: 'Nonprofit',
    singular: 'nonprofit',
    plural: 'nonprofits',
    shortNoun: 'this nonprofit',
    engineGroup: 'organizations',
    Icon: HandHeart,
    table: 'irs990_filings',
    keyShape: /^\d{2}-?\d{7}$/,
    toKey: (value) => value.trim().match(/^(\d{2}-?\d{7})$/)?.[1].replace('-', ''),
    // Most tax numbers belong to groups without a page here, so a column of them does not link.
    needsHint: /^nonprofit$/i,
    officialPage: (key) => ({ url: `https://projects.propublica.org/nonprofits/organizations/${key.replace('-', '')}`, publisher: 'ProPublica, with the full returns' }),
    searchRank: 60,
    question: {
      question: 'Which political groups report to the IRS?',
      href: '#/dashboard/campaign-committees-and-groups',
      hint: 'Browse political groups and their money.',
    },
    sample: { key: '131788491', label: 'American Cancer Society', titleIncludes: 'American Cancer Society' },
  },
  country: {
    label: 'Country',
    singular: 'country',
    plural: 'countries',
    shortNoun: 'this country',
    engineGroup: 'geography',
    Icon: Earth,
    table: 'foreign_assistance_observations',
    keyShape: COUNTRY_KEY,
    toKey: countryKeyOf,
    needsHint: /^country$/i,
    officialPage: () => ({ url: 'https://foreignassistance.gov/', publisher: 'ForeignAssistance.gov' }),
    searchRank: 74,
    question: {
      question: 'Who lobbies here for foreign governments?',
      href: '#/dashboard/foreign-agent-registrations',
      hint: 'Browse registered foreign agents and their clients.',
    },
    sample: { key: 'egy', label: 'Egypt', titleIncludes: 'Egypt' },
  },
};

export function isDefinedRecordType(type: string): type is DefinedRecordType {
  return DEFINED_RECORD_TYPES.some((defined) => defined === type);
}

/** One entry per defined type, for a list that covers every record type. */
export function fromDefinitions<T>(pick: (definition: RecordDefinition, type: DefinedRecordType) => T): Record<DefinedRecordType, T> {
  return Object.fromEntries(DEFINED_RECORD_TYPES.map((type) => [type, pick(RECORD_DEFINITIONS[type], type)])) as Record<DefinedRecordType, T>;
}

export interface DefinedRecordKey {
  archetype: DefinedRecordType;
  key: string;
}

/** The record that an official number names. `hint` is what stands near it, such as a column name. */
export function findDefinedRecord(value: string, hint = ''): DefinedRecordKey | undefined {
  for (const archetype of DEFINED_RECORD_TYPES) {
    const { toKey, needsHint } = RECORD_DEFINITIONS[archetype];
    if (needsHint && !needsHint.test(hint)) continue;
    const key = toKey(value);
    if (key) return { archetype, key };
  }
  return undefined;
}

/** The record that an address on an official site shows. */
export function findDefinedRecordAtUrl(url: string): DefinedRecordKey | undefined {
  for (const archetype of DEFINED_RECORD_TYPES) {
    const key = url.match(RECORD_DEFINITIONS[archetype].keyInUrl ?? /$^/)?.[1];
    if (key) return { archetype, key };
  }
  return undefined;
}
