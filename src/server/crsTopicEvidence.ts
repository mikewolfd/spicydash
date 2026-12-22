import { asString } from '../utils/civicPrimitives.ts';
import { matchesOiraAgency } from '../utils/federalAgencyMatching.ts';
import {
  REVIEW_CODES_BY_AGENCY_CODE,
  type PolicyCrosswalk,
} from './crsTopicCrosswalk.ts';
import {
  loadFullLobbyingIssueAggregates,
  loadFullOiraReviews,
  type LobbyingAggregateSnapshot,
  type LobbyingIssueTotal,
  type OiraReviewRow,
} from './crsTopicData.ts';
import type { getMultiCatalogData } from './graph/graphStore.ts';
import { logDegradedRead } from './logger.ts';
import type { CatalogManifestCache } from './manifestService.ts';

type AgencyRecord = Awaited<ReturnType<typeof getMultiCatalogData>>['agencies'][number];

export interface TopicAgency {
  key: string;
  name: string;
  shortName: string;
  /** Reviews of this agency's rules on any subject, including its sub-offices. */
  ruleCount: number;
}

export interface TopicReviewEvidence {
  state: 'loaded';
  agencies: TopicAgency[];
  /** Agencies whose reviews were matched, without offices inside another match. */
  sourceNames: string[];
  /** True when rules were chosen by subject and not only by agency. */
  bySubject: boolean;
  rules: OiraReviewRow[];
  leadOffice?: { name: string; label: string };
}

export interface TopicIssueTotal extends LobbyingIssueTotal {
  code: string;
  title: string;
}

export interface TopicLobbyingEvidence {
  state: 'loaded';
  total: LobbyingIssueTotal;
  issues: TopicIssueTotal[];
  periodStart: string;
  periodEnd: string;
}

/**
 * `not_mapped` means nobody has tied this topic to agencies or issue codes, so
 * nothing was looked up. `failed` means the lookup could not be done.
 */
export type TopicEvidence<T> = T | { state: 'not_mapped' } | { state: 'failed' };

interface AgencyIndex {
  byIri: Map<string, AgencyRecord>;
  childrenOf: Map<string, AgencyRecord[]>;
}

function indexAgencies(agencies: AgencyRecord[]): AgencyIndex {
  const childrenOf = new Map<string, AgencyRecord[]>();
  for (const agency of agencies) {
    if (!agency.parent || agency.current_successors.length > 0) continue;
    childrenOf.set(agency.parent, [...(childrenOf.get(agency.parent) ?? []), agency]);
  }
  return { byIri: new Map(agencies.map((a) => [a.resource_iri, a])), childrenOf };
}

function findCrosswalkAgencies(
  agencies: AgencyRecord[],
  index: AgencyIndex,
  crosswalk: PolicyCrosswalk
): AgencyRecord[] {
  const active = agencies.filter((a) => a.current_successors.length === 0);
  const byCode = crosswalk.agencyCodes.flatMap((code) =>
    active.filter((agency) => {
      const parent = agency.parent ? index.byIri.get(agency.parent) : undefined;
      // Some offices are published under their department's code (EERE under DOE).
      if (parent && parent.short_name.toUpperCase() === code) return false;
      return (
        agency.short_name.toUpperCase() === code ||
        agency.regulations_gov_codes.some((c) => c.toUpperCase() === code)
      );
    })
  );
  const byIri = (crosswalk.agencyIris ?? []).flatMap((iri) => {
    const agency = index.byIri.get(iri);
    return agency ? [agency] : [];
  });
  return Array.from(new Set([...byCode, ...byIri]));
}

function buildReviewMatcher(
  agency: AgencyRecord,
  index: AgencyIndex
): (row: OiraReviewRow) => boolean {
  const parent = agency.parent ? index.byIri.get(agency.parent) : undefined;
  const parentCodes = parent
    ? [parent.short_name, ...parent.regulations_gov_codes].filter(Boolean)
    : [];
  const children = index.childrenOf.get(agency.resource_iri) ?? [];
  const extraCodes = new Set(REVIEW_CODES_BY_AGENCY_CODE[agency.short_name.toUpperCase()] ?? []);
  return (row) =>
    extraCodes.has(asString(row.agency_code)) ||
    matchesOiraAgency(
      asString(row.agency_name),
      asString(row.agency_code),
      asString(row.rin),
      agency.name,
      agency.short_name,
      agency.regulations_gov_codes,
      children,
      parentCodes
    );
}

function describeLeadOffice(
  reviews: OiraReviewRow[],
  crosswalk: PolicyCrosswalk
): TopicReviewEvidence['leadOffice'] {
  const lead = crosswalk.leadReviewOffice;
  if (!lead) return undefined;
  const row = reviews.find((r) => asString(r.agency_code).trim() === lead.code);
  const name = asString(row?.agency_name).trim();
  if (!name) return undefined;
  return { name, label: lead.label ?? (lead.within ? `the ${name} at ${lead.within}` : `the ${name}`) };
}

export function matchTopicReviews(
  reviews: OiraReviewRow[],
  agencies: AgencyRecord[],
  crosswalk: PolicyCrosswalk
): TopicReviewEvidence {
  const index = indexAgencies(agencies);
  const matched = findCrosswalkAgencies(agencies, index, crosswalk).map((agency) => ({
    agency,
    reviews: new Set(reviews.filter(buildReviewMatcher(agency, index))),
  }));
  // An agency outside White House review has no count to show, so it is left out
  // rather than listed as if it wrote no rules.
  const reviewed = matched.filter((m) => m.reviews.size > 0);
  const matchedIris = new Set(reviewed.map((m) => m.agency.resource_iri));

  const dedicated = new Set(crosswalk.dedicatedRuleCodes ?? []);
  const words = crosswalk.ruleKeywords;
  const rules = reviews.filter((row) => {
    if (dedicated.has(asString(row.agency_code).trim())) return true;
    if (!reviewed.some((m) => m.reviews.has(row))) return false;
    return words ? words.test(asString(row.title)) : true;
  });

  return {
    state: 'loaded',
    agencies: reviewed.map(({ agency, reviews: own }) => ({
      key: agency.resource_iri,
      name: agency.name,
      shortName: agency.short_name || agency.regulations_gov_codes[0] || '',
      ruleCount: own.size,
    })),
    sourceNames: reviewed
      .filter((m) => !matchedIris.has(m.agency.parent))
      .map(({ agency }) =>
        agency.name.includes(',') && agency.short_name ? agency.short_name : agency.name
      ),
    bySubject: Boolean(words),
    rules,
    leadOffice: describeLeadOffice(reviews, crosswalk),
  };
}

export function summarizeTopicLobbying(
  slug: string,
  crosswalk: PolicyCrosswalk,
  lobbying: LobbyingAggregateSnapshot,
  issueTitles: ReadonlyMap<string, string>
): TopicLobbyingEvidence {
  const issues = crosswalk.ldaCodes
    .flatMap((code): TopicIssueTotal[] => {
      const total = lobbying.byCode.get(code);
      return total ? [{ code, title: issueTitles.get(code) ?? code, ...total }] : [];
    })
    .sort((a, b) => b.filings - a.filings);
  return {
    state: 'loaded',
    total: lobbying.byTopic.get(slug) ?? {
      firmIncomeUsd: 0,
      inHouseExpensesUsd: 0,
      filings: 0,
    },
    issues,
    periodStart: lobbying.periodStart,
    periodEnd: lobbying.periodEnd,
  };
}

async function orFailed<T>(op: string, load: () => Promise<T>): Promise<T | { state: 'failed' }> {
  try {
    return await load();
  } catch (err) {
    logDegradedRead('crsTopicService', op, err);
    return { state: 'failed' };
  }
}

export interface CrosswalkEvidence {
  reviews: TopicEvidence<TopicReviewEvidence>;
  lobbying: TopicEvidence<TopicLobbyingEvidence>;
}

export async function loadTopicEvidence(
  slug: string,
  manifest: CatalogManifestCache,
  agencies: AgencyRecord[],
  crosswalk: PolicyCrosswalk,
  issueTitles: ReadonlyMap<string, string>
): Promise<CrosswalkEvidence> {
  const mapsAgencies = crosswalk.agencyCodes.length > 0 || (crosswalk.agencyIris ?? []).length > 0;
  const [reviews, lobbying] = await Promise.all([
    mapsAgencies
      ? orFailed('oira_reviews', async () =>
          matchTopicReviews(await loadFullOiraReviews(manifest), agencies, crosswalk)
        )
      : Promise.resolve({ state: 'not_mapped' as const }),
    crosswalk.ldaCodes.length > 0
      ? orFailed('lobbying_issue_financial_observations', async () =>
          summarizeTopicLobbying(
            slug,
            crosswalk,
            await loadFullLobbyingIssueAggregates(manifest),
            issueTitles
          )
        )
      : Promise.resolve({ state: 'not_mapped' as const }),
  ]);
  return { reviews, lobbying };
}
