import type { KeyStat } from '../types/visualizations.ts';
import { formatOrdinal as ordinalCongress } from './civicPrimitives.ts';
import { withThe } from './dossierFacts.ts';
import { getAgencyNameVariants } from './federalAgencyMatching.ts';

export interface AgencyProfileMetricsInput {
  agencyName: string;
  shortName?: string;
  parentName?: string;
  isFcc?: boolean;
  subAgencyCount: number;
  aliasCount: number;
  reorgCount: number;
  connectedRecordCount: number;
  atlasConceptCount: number;
  oiraRuleCount: number;
  oiraExactCount?: number | null;
  oiraSampleSize?: number;
  oiraTableTotalRows?: number;
  oiraFailed?: boolean;
  gaoRecommendationCount: number;
  gaoSampleSize?: number;
  gaoTableTotalRows?: number;
  gaoIsExact?: boolean;
  gaoFailed?: boolean;
  recentOrdersCount: number;
  eoArchiveTotal?: number;
  eoFailed?: boolean;
  fccFilingCount?: number;
  fccReleaseTotalRows?: number;
  fccSampleSize?: number;
  fccFailed?: boolean;
}

/**
 * Detect presidential nomination IDs like "111-pn-220", "111 Pn 220", or
 * "urn:...:111-pn-220" and format them accurately as nomination records
 * rather than an official's personal name.
 */
export function formatNominationRecordLabel(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const tail = trimmed.includes(':') ? trimmed.split(':').pop() || trimmed : trimmed;
  const m = tail.match(/^(\d{2,3})[\s_-]+pn[\s_-]+([1-9]\d{0,4}(?:-\d{1,3})?)$/i);
  if (!m) return null;
  const cong = ordinalCongress(m[1]);
  const num = m[2];
  return `Presidential Nomination PN${num} (${cong} Congress)`;
}

/**
 * Extract a concise Senate nomination reference like "PN24-7 (119th Congress)"
 * suitable for appending to role details without replacing the nominee's name.
 */
function formatNominationCitation(raw: string): string | null {
  const full = formatNominationRecordLabel(raw);
  if (!full) return null;
  return full.replace(/^Presidential Nomination\s+/i, '');
}

/**
 * Resolves the display label and kind for a graph edge endpoint, always
 * prioritizing a resolved canonical person/organization name over a Senate
 * nomination identifier while preserving the nomination citation for role details.
 */
export function resolveRelationshipEndpointDisplay(params: {
  canonicalName?: string;
  identifier: string;
  entityId: string;
  rawKind: string;
  fallbackLabel: string;
}): {
  label: string;
  kind: string;
  nominationCitation?: string;
} {
  const canonical = params.canonicalName?.trim();
  const nomLabel =
    formatNominationRecordLabel(params.identifier) ||
    formatNominationRecordLabel(params.entityId);
  const nomCitation =
    formatNominationCitation(params.identifier) ||
    formatNominationCitation(params.entityId) ||
    undefined;

  if (canonical) {
    return {
      label: canonical,
      kind: params.rawKind,
      nominationCitation: nomCitation,
    };
  }
  if (nomLabel) {
    return {
      label: nomLabel,
      kind: 'nomination',
      nominationCitation: nomCitation,
    };
  }
  return {
    label: params.fallbackLabel,
    kind: params.rawKind,
  };
}

/**
 * Primary statutory CFR title & part ranges for major federal agencies so
 * agency profiles surface their core regulations alongside ethics/admin parts.
 */
const PRIMARY_CFR_RANGES_BY_AGENCY: Record<string, { title: number; minPart: number; maxPart: number }> = {
  FCC: { title: 47, minPart: 0, maxPart: 101 },
  EPA: { title: 40, minPart: 1, maxPart: 1099 },
  NRC: { title: 10, minPart: 0, maxPart: 199 },
  FERC: { title: 18, minPart: 1, maxPart: 399 },
  FDA: { title: 21, minPart: 1, maxPart: 1299 },
  DEA: { title: 21, minPart: 1300, maxPart: 1321 },
  ATF: { title: 27, minPart: 447, maxPart: 771 },
  CISA: { title: 6, minPart: 1, maxPart: 299 },
  USCIS: { title: 8, minPart: 1, maxPart: 499 },
  SEC: { title: 17, minPart: 200, maxPart: 300 },
  FTC: { title: 16, minPart: 0, maxPart: 999 },
  FAA: { title: 14, minPart: 1, maxPart: 199 },
  IRS: { title: 26, minPart: 1, maxPart: 602 },
};

export function matchesAgencyPrimaryCfr(
  resource: string,
  shortName?: string,
  regGovCodes: string[] = []
): boolean {
  const m = resource.match(/^urn:ref:cfr-part:(\d+):(\d+)$/i);
  if (!m) return false;
  const title = Number(m[1]);
  const part = Number(m[2]);
  const keys = [shortName?.toUpperCase() || '', ...regGovCodes.map((c) => c.toUpperCase())].filter(Boolean);
  for (const k of keys) {
    const range = PRIMARY_CFR_RANGES_BY_AGENCY[k];
    if (range && title === range.title && part >= range.minPart && part <= range.maxPart) {
      return true;
    }
  }
  return false;
}

/**
 * Parse a Treasury Account Symbol URN like "urn:ref:treasury-account:027%200100"
 * or "urn:ref:treasury-account:027X0100" into a clean account symbol and fund type.
 */
export function extractTreasuryAccountSymbol(
  resource?: string
): { symbol: string; availability: string } | null {
  if (!resource) return null;
  const m = resource.match(/^urn:ref:treasury-account:(.+)$/i);
  if (!m) return null;
  let raw = m[1].trim();
  try {
    raw = decodeURIComponent(raw).trim();
  } catch {
    // Expected: preserve raw URN token if malformed percent-encoding appears
  }
  const noYear = raw.match(/^(\d{3})X(\d{4})$/i);
  if (noYear) {
    return { symbol: `${noYear[1]}-X-${noYear[2]}`, availability: 'No-year appropriation' };
  }
  const annual = raw.match(/^(\d{3})\s+(\d{4})$/);
  if (annual) {
    return { symbol: `${annual[1]}-${annual[2]}`, availability: 'Annual or multi-year' };
  }
  return { symbol: raw.replace(/\s+/g, '-'), availability: 'Treasury account' };
}

/**
 * Strip redundant agency prefixes/suffixes from Treasury Account Symbol labels
 * such as "Federal Communication Commission — Salaries and Expenses, Federal Communications Commission".
 */
export function cleanTreasuryAccountLabel(label: string, agencyName: string): string {
  let clean = label.trim();
  // Remove leading "<Agency Name> — " (allowing minor singular/plural typo like Communication vs Communications)
  const dashIdx = clean.indexOf(' — ');
  if (dashIdx > 0) {
    clean = clean.slice(dashIdx + 3).trim();
  }
  const variants = getAgencyNameVariants(agencyName);
  for (const v of variants) {
    if (v.length < 6) continue;
    const escaped = v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    clean = clean.replace(new RegExp(`,\\s*${escaped}\\s*$`, 'i'), '').trim();
  }
  // Also strip trailing ", <short stem>" like ", Agriculture" or ", Commerce"
  const deptStem = agencyName.match(/^(?:Department\s+of\s+(?:the\s+)?)?(.+?)(?:\s+Department)?$/i)?.[1]?.trim();
  if (deptStem && deptStem.length >= 5) {
    const escaped = deptStem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    clean = clean.replace(new RegExp(`,\\s*${escaped}\\s*$`, 'i'), '').trim();
  }
  return clean || label.trim();
}

/**
 * Extract a human-readable CFR / code notation (e.g. "5 CFR Part 3901") from
 * RefSpec atlas-concepts notations_json or resource URN.
 */
export function extractCfrNotation(
  notationsJson?: string,
  resource?: string
): string | undefined {
  if (notationsJson && notationsJson.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(notationsJson) as unknown;
      if (Array.isArray(parsed)) {
        const first = parsed.find(
          (v): v is string => typeof v === 'string' && v.trim().length > 0
        );
        if (first) return first.trim();
      }
    } catch {
      // Expected: fall through to URN extraction
    }
  }

  if (resource) {
    const cfrPart = resource.match(/^urn:ref:cfr-part:(\d+):(\d+)$/i);
    if (cfrPart) {
      return `${cfrPart[1]} CFR Part ${cfrPart[2]}`;
    }
    const court = resource.match(/^urn:ref:courtlistener-jurisdiction:([a-z0-9_-]+)$/i);
    if (court) {
      return court[1].toUpperCase();
    }
  }

  return undefined;
}

function fmtCount(n: number): string {
  return n.toLocaleString('en-US');
}

const UNAVAILABLE_NOTE = 'Source unavailable right now';

/** How the figure relates to its source: a share of every agency's records, or of the ones checked. */
function describeScope(noun: string, isExact: boolean, checked?: number, total?: number): string {
  if (isExact) return total ? `of ${fmtCount(total)} ${noun} across all agencies` : 'All records on file';
  if (checked && total) return `Found in the ${fmtCount(checked)} ${noun} checked, of ${fmtCount(total)}`;
  return checked ? `Found in the ${fmtCount(checked)} ${noun} checked` : `Not all ${noun} were checked`;
}

function buildOiraStat(input: AgencyProfileMetricsInput): KeyStat | null {
  const base = { label: 'OIRA rule reviews', unit: 'rule reviews' };
  if (input.oiraFailed) {
    return {
      ...base,
      value: 'Couldn’t load',
      scopeNote: UNAVAILABLE_NOTE,
      plainNote: 'White House rule reviews could not be loaded for this request.',
      stafferNote: 'oira_reviews fetch failed; omitted zero fallback.',
    };
  }
  const exactCount = input.oiraExactCount ?? 0;
  const isExact = exactCount > 0;
  const count = isExact ? exactCount : input.oiraRuleCount;
  if (count <= 0) return null;

  const total = input.oiraTableTotalRows;
  const checked = input.oiraSampleSize;
  const readWholeTable = !checked || !total || checked >= total;
  const ruleCount = isExact && readWholeTable ? input.oiraRuleCount : 0;
  return {
    ...base,
    value: fmtCount(count),
    scopeNote: describeScope('reviews', isExact, checked, total),
    plainNote:
      ruleCount > 0 && ruleCount < count
        ? `White House reviews of this agency's rules, covering ${fmtCount(ruleCount)} different ${ruleCount === 1 ? 'rule' : 'rules'}.`
        : "White House reviews of this agency's rules.",
    stafferNote: isExact
      ? 'Exact agency count across oira_reviews.'
      : 'Bounded sample count from oira_reviews.',
    targetSectionId: input.oiraRuleCount > 0 ? 'agency-oira-rules' : undefined,
  };
}

function buildGaoStat(input: AgencyProfileMetricsInput): KeyStat | null {
  const base = { label: 'GAO recommendations', unit: 'recommendations' };
  if (input.gaoFailed) {
    return {
      ...base,
      value: 'Couldn’t load',
      scopeNote: UNAVAILABLE_NOTE,
      plainNote: 'GAO recommendations could not be loaded for this request.',
      stafferNote: 'gao_recommendations fetch failed; omitted zero fallback.',
    };
  }
  if (input.gaoRecommendationCount <= 0) return null;
  const isExact = Boolean(input.gaoIsExact);
  return {
    ...base,
    value: fmtCount(input.gaoRecommendationCount),
    scopeNote: describeScope('open or recently closed recommendations', isExact, input.gaoSampleSize, input.gaoTableTotalRows),
    plainNote: 'Changes that the Government Accountability Office asked this agency to make.',
    stafferNote: isExact
      ? 'Exact row count across gao_recommendations.'
      : 'Bounded sample count from gao_recommendations.',
    targetSectionId: 'agency-gao-recommendations',
  };
}

function buildFccStat(input: AgencyProfileMetricsInput): KeyStat | null {
  if (!input.isFcc) return null;
  const base = { label: 'FCC ECFS filings', unit: 'filings' };
  const total = input.fccReleaseTotalRows ?? 0;
  const listed = input.fccFilingCount ?? 0;
  if (total <= 0 && input.fccFailed) {
    return {
      ...base,
      value: 'Couldn’t load',
      scopeNote: UNAVAILABLE_NOTE,
      plainNote: 'FCC filings could not be loaded for this request.',
      stafferNote: 'fcc_filings fetch failed; omitted zero fallback.',
    };
  }
  if (total <= 0 && listed <= 0) return null;
  return {
    ...base,
    value: fmtCount(total > 0 ? total : listed),
    scopeNote:
      total > 0
        ? 'All filings collected here'
        : describeScope('filings', false, input.fccSampleSize),
    plainNote: `Comments and other filings sent to the FCC${total > 0 && listed > 0 ? `. The table below lists ${fmtCount(listed)} recent ones` : ''}.`,
    stafferNote:
      total > 0
        ? 'Exact fcc_filings row count from release manifest; table displays bounded recent slice.'
        : 'Bounded slice from fcc_filings.',
    targetSectionId: listed > 0 ? 'agency-fcc-filings' : undefined,
  };
}

function buildExecutiveOrderStat(input: AgencyProfileMetricsInput): KeyStat | null {
  const base = { label: 'Executive orders', unit: 'orders' };
  if (input.eoFailed) {
    return {
      ...base,
      value: 'Couldn’t load',
      scopeNote: UNAVAILABLE_NOTE,
      plainNote: 'Executive orders could not be loaded for this request.',
      stafferNote: 'executive_order_observations fetch failed.',
    };
  }
  if (input.recentOrdersCount <= 0) return null;
  return {
    ...base,
    value: fmtCount(input.recentOrdersCount),
    scopeNote: input.eoArchiveTotal
      ? `of ${fmtCount(input.eoArchiveTotal)} orders since the end of 1993`
      : 'All orders since the end of 1993',
    plainNote: 'Executive orders that name this agency.',
    stafferNote: 'Uncapped matches across executive_order_observations.',
    targetSectionId: 'agency-executive-orders',
  };
}

/** "1 order", "1 sub-agency". */
function singularUnit(unit?: string): string | undefined {
  return unit?.replace(/ies$/, 'y').replace(/s$/, '');
}

/** Cards that show a plain count and disappear when there is nothing to count. */
function buildDirectoryStats(input: AgencyProfileMetricsInput): KeyStat[] {
  const cards: Array<{ count: number } & Omit<KeyStat, 'value'>> = [
    {
      count: input.connectedRecordCount,
      label: 'Relationship records',
      unit: 'records',
      scopeNote: 'Jobs, nominations and testimony only',
      plainNote:
        'Relationship records linking former officials, witnesses, nominations, and organizations across public filings.',
      stafferNote: 'Uncapped node degree in compiled projected_relationships graph.',
      targetSectionId: 'agency-connected-records',
    },
    {
      count: input.atlasConceptCount,
      label: 'CFR and legal concepts',
      unit: 'concepts',
      scopeNote: 'Official legal and regulatory index',
      plainNote: 'Code of Federal Regulations parts and legal subject terms mapped to this agency.',
      stafferNote: 'Matched rows in refspec.atlas-concepts.',
      targetSectionId: 'agency-cfr-concepts',
    },
    {
      count: input.subAgencyCount,
      label: 'Sub-agencies',
      unit: 'sub-agencies',
      scopeNote: 'From the federal agency directory',
      plainNote: 'Child bureaus and offices reporting under this department.',
      stafferNote: 'Count of agency-registry-organizations where parent = resource_iri.',
      targetSectionId: 'agency-subagencies',
    },
    {
      count: input.aliasCount,
      label: 'Alternate names',
      unit: 'names',
      scopeNote: 'From the federal agency directory',
      plainNote: 'Alternate historical and publisher names mapped to this agency.',
      stafferNote: 'Matched rows in agency-registry-aliases.',
      targetSectionId: 'agency-subagencies',
    },
    {
      count: input.reorgCount,
      label: 'Reorganizations',
      unit: 'events',
      scopeNote: 'From the federal agency directory',
      plainNote: 'Recorded mergers, splits, or renames in agency history.',
      stafferNote: 'agency-registry-events + current_successors.',
      targetSectionId: 'agency-history',
    },
  ];
  return cards.flatMap(({ count, ...card }) => (count > 0 ? [{ ...card, value: fmtCount(count) }] : []));
}

/**
 * Up to 6 figures for a federal agency profile. Each one links to its section of the page, says
 * what it is a share of, and reads "Unavailable" when its source failed; none ever shows "0".
 */
export function buildFederalAgencyStats(input: AgencyProfileMetricsInput): KeyStat[] {
  return [
    buildOiraStat(input),
    buildGaoStat(input),
    buildFccStat(input),
    buildExecutiveOrderStat(input),
    ...buildDirectoryStats(input),
  ]
    .filter((stat): stat is KeyStat => stat !== null)
    .slice(0, 6)
    .map((stat) => (stat.value === '1' ? { ...stat, unit: singularUnit(stat.unit) } : stat));
}

/** What public records say about the agency, in one sentence, from complete counts only. */
export function buildFederalAgencySummary(input: AgencyProfileMetricsInput): string {
  const count = (n: number, one: string, many: string) => `${fmtCount(n)} ${n === 1 ? one : many}`;
  const facts: string[] = [];
  const reviews = input.oiraFailed ? 0 : input.oiraExactCount ?? 0;
  if (reviews > 0) {
    facts.push(count(reviews, 'White House review of its rules', 'White House reviews of its rules'));
  }
  if (!input.gaoFailed && input.gaoIsExact && input.gaoRecommendationCount > 0) {
    facts.push(count(input.gaoRecommendationCount, 'GAO recommendation to it', 'GAO recommendations to it'));
  }
  if (!input.eoFailed && input.recentOrdersCount > 0) {
    facts.push(count(input.recentOrdersCount, 'executive order that names it', 'executive orders that name it'));
  }

  const place = input.parentName ? `, part of the ${input.parentName},` : '';
  const agency = withThe(input.agencyName.replace(/^the\s+/i, ''));
  if (facts.length === 0) {
    return `${agency.charAt(0).toUpperCase()}${agency.slice(1)}${place} is listed in the federal agency directory.`;
  }
  const list = facts.length > 2 ? `${facts.slice(0, -1).join(', ')}, and ${facts[facts.length - 1]}` : facts.join(' and ');
  return `Public records on ${agency}${place} include ${list}.`;
}
