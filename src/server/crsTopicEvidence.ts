import { asString } from '../utils/civicPrimitives.ts';
import type { PolicyCrosswalk } from './crsTopicCrosswalk.ts';
import {
  loadFullLobbyingIssueAggregates,
  loadFullOiraReviews,
  type LobbyingAggregateSnapshot,
  type LobbyingIssueTotal,
  type OiraReviewRow,
} from './crsTopicData.ts';
import { logDegradedRead } from './logger.ts';
import type { CatalogManifestCache } from './manifestService.ts';
import { loadGaoIndex, selectTopicReports, type TopicReports } from './topicReports.ts';
import { loadRegisterRules, selectTopicRules, type TopicRules } from './topicRules.ts';
import type { TopicSubjects } from './topicSubjects.ts';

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

export interface TopicRulesEvidence extends TopicRules {
  state: 'loaded';
  /** Of all recent rules on any subject, how many carry a tag that could be matched. */
  coverage: { tagged: number; total: number };
}

export interface TopicReportsEvidence extends TopicReports {
  state: 'loaded';
}

export interface TopicReviewsEvidence {
  state: 'loaded';
  /** Drafts now at the White House whose rule number appears on a rule with this subject. */
  underReview: OiraReviewRow[];
  leadOffice?: { name: string; label: string };
}

/**
 * `not_mapped` means no published name ties this topic to that source, so nothing was
 * looked up. `failed` means the lookup could not be done.
 */
export type TopicEvidence<T> = T | { state: 'not_mapped' } | { state: 'failed' };

export interface TopicEvidenceSet {
  rules: TopicEvidence<TopicRulesEvidence>;
  reports: TopicEvidence<TopicReportsEvidence>;
  reviews: TopicEvidence<TopicReviewsEvidence>;
  lobbying: TopicEvidence<TopicLobbyingEvidence>;
}

function describeLeadOffice(
  reviews: readonly OiraReviewRow[],
  lead: PolicyCrosswalk['leadReviewOffice']
): TopicReviewsEvidence['leadOffice'] {
  if (!lead) return undefined;
  const row = reviews.find((r) => asString(r.agency_code).trim() === lead.code);
  const name = asString(row?.agency_name).trim();
  if (!name) return undefined;
  return { name, label: lead.label ?? (lead.within ? `the ${name} at ${lead.within}` : `the ${name}`) };
}

/** A draft has no subject tag yet, but it keeps the rule number of the proposal before it. */
export function matchDraftsUnderReview(
  reviews: readonly OiraReviewRow[],
  rules: Pick<TopicRules, 'proposed' | 'final'>
): OiraReviewRow[] {
  const numbers = new Set([...rules.proposed, ...rules.final].map((r) => r.rin).filter(Boolean));
  return reviews.filter(
    (r) => asString(r.review_status) === 'Under Review' && numbers.has(asString(r.rin).trim())
  );
}

export function summarizeTopicLobbying(
  slug: string,
  crosswalk: Pick<PolicyCrosswalk, 'ldaCodes'>,
  lobbying: LobbyingAggregateSnapshot,
  issueTitles: ReadonlyMap<string, string>
): TopicLobbyingEvidence {
  const issues = crosswalk.ldaCodes
    .flatMap((code): TopicIssueTotal[] => {
      const total = lobbying.byCode.get(code);
      return total ? [{ code, title: issueTitles.get(code) ?? code, ...total }] : [];
    })
    .sort((a, b) => b.filings - a.filings);
  const single = crosswalk.ldaCodes.length === 1 ? lobbying.byCode.get(crosswalk.ldaCodes[0]) : undefined;
  return {
    state: 'loaded',
    total: single ?? lobbying.byTopic.get(slug) ?? { firmIncomeUsd: 0, inHouseExpensesUsd: 0, filings: 0 },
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

/** For a broad policy area, one matching tag among more than eight is a side note. */
const AREA_MIN_SHARE = 1 / 8;

const NOT_MAPPED = { state: 'not_mapped' } as const;

export interface EvidenceRequest {
  slug: string;
  kind: 'area' | 'subject';
  subjects: TopicSubjects;
  crosswalk: PolicyCrosswalk;
  issueTitles: ReadonlyMap<string, string>;
  today: string;
}

export async function loadTopicEvidence(
  manifest: CatalogManifestCache,
  { slug, kind, subjects, crosswalk, issueTitles, today }: EvidenceRequest
): Promise<TopicEvidenceSet> {
  const [rules, reports, allReviews, lobbying] = await Promise.all([
    subjects.register.length > 0
      ? orFailed('federal_register_documents', async (): Promise<TopicRulesEvidence> => {
          const index = await loadRegisterRules(manifest, today);
          return {
            state: 'loaded',
            coverage: index.recentCoverage,
            ...selectTopicRules(index, subjects.register, today, kind === 'area' ? AREA_MIN_SHARE : 0),
          };
        })
      : NOT_MAPPED,
    subjects.gao.length > 0
      ? orFailed('gao_reports', async (): Promise<TopicReportsEvidence> => ({
          state: 'loaded',
          ...selectTopicReports(await loadGaoIndex(manifest), subjects.gao),
        }))
      : NOT_MAPPED,
    orFailed('oira_reviews', async () => ({
      state: 'loaded' as const,
      rows: await loadFullOiraReviews(manifest),
    })),
    crosswalk.ldaCodes.length > 0
      ? orFailed('lobbying_issue_financial_observations', async () =>
          summarizeTopicLobbying(slug, crosswalk, await loadFullLobbyingIssueAggregates(manifest), issueTitles)
        )
      : NOT_MAPPED,
  ]);
  const reviews: TopicEvidenceSet['reviews'] =
    allReviews.state === 'failed'
      ? allReviews
      : {
          state: 'loaded',
          underReview: rules.state === 'loaded' ? matchDraftsUnderReview(allReviews.rows, rules) : [],
          leadOffice: describeLeadOffice(allReviews.rows, crosswalk.leadReviewOffice),
        };
  return { rules, reports, reviews, lobbying };
}
