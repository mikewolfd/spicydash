import type { CivicDestination } from '../types/navigation.ts';
import type { DataTableSection } from '../types/visualizations.ts';
import {
  asString,
  formatBillCode,
  formatIsoDate,
  isPlaceholderEntityKey,
  truncateText,
} from '../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../utils/displayNormalization.ts';
import { formatUsdCompact } from '../utils/formatters.ts';
import { joinNamesUpTo } from './joinNames.ts';
import type { PolicyAreaAggregate } from './crsTopicData.ts';
import type {
  TopicEvidence,
  TopicLobbyingEvidence,
  TopicReviewEvidence,
} from './crsTopicEvidence.ts';

const RULES_LISTED = 20;

export function buildTopicBillsTable(
  topicName: string,
  bills: PolicyAreaAggregate['recentBills']
): DataTableSection {
  return {
    id: 'topic-bills',
    title: `Recent ${topicName} bills`,
    subtitle: `The ${bills.length.toLocaleString('en-US')} bills with this official policy area that were acted on most recently.`,
    sourceTable: 'congress_bills',
    columns: [
      { key: 'bill', label: 'Bill', align: 'left' },
      { key: 'title', label: 'Title', align: 'left' },
      { key: 'sponsor', label: 'Sponsor', align: 'left' },
      { key: 'date', label: 'Latest action', align: 'right' },
      { key: 'status', label: 'Action', align: 'left' },
    ],
    rows: bills.map((b) => {
      const code = formatBillCode(b.billType, b.billNumber) || b.billId;
      const cellDestinations: Record<string, CivicDestination> = {};
      if (b.billId && !isPlaceholderEntityKey(b.billId)) {
        cellDestinations.bill = {
          kind: 'archetype',
          archetype: 'bill-diff',
          key: b.billId,
          label: code,
        };
      }
      if (b.sponsorBioguideId) {
        cellDestinations.sponsor = {
          kind: 'archetype',
          archetype: 'member-of-congress',
          key: b.sponsorBioguideId,
          label: b.sponsorName,
        };
      }
      return {
        id: b.billId || code,
        cells: {
          bill: code,
          title: truncateText(b.title, 96, '…') || code,
          sponsor: b.sponsorName || 'Not reported',
          date: b.latestActionDate || 'Not reported',
          status: truncateText(b.latestActionText || b.stage, 64, '…') || 'Not reported',
        },
        cellDestinations,
      };
    }),
  };
}

function describeRules(topicName: string, reviews: TopicReviewEvidence) {
  const total = reviews.rules.length.toLocaleString('en-US');
  const listed = Math.min(RULES_LISTED, reviews.rules.length);
  const agencies = joinNamesUpTo(reviews.sourceNames, 3, 'agencies');
  const whose = reviews.sourceNames.length === 1 ? 'this agency’s rules' : 'these agencies’ rules';
  if (reviews.bySubject) {
    return {
      title: `Recent ${topicName} rule reviews`,
      subtitle: `The ${listed} newest of ${total} White House reviews. Includes every rule from the offices that handle ${topicName}, and rules from the ${agencies} whose titles use related words.`,
    };
  }
  return {
    title: `Recent rule reviews: ${agencies}`,
    subtitle: `The ${listed} newest of ${total} White House reviews of ${whose}. They are listed by agency, not by subject, so some are not about ${topicName}.`,
  };
}

export function buildRulesTable(
  topicName: string,
  reviews: TopicEvidence<TopicReviewEvidence>
): DataTableSection {
  const loaded = reviews.state === 'loaded' ? reviews : null;
  const rules = loaded?.rules ?? [];
  return {
    id: 'topic-rules',
    title: 'Recent White House rule reviews',
    subtitle: '',
    ...(loaded && rules.length > 0 ? describeRules(topicName, loaded) : {}),
    sourceTable: 'oira_reviews',
    ...(reviews.state === 'failed' ? { fetchFailed: true } : { totalMatches: rules.length }),
    columns: [
      { key: 'rin', label: 'RIN', align: 'left' },
      { key: 'agency', label: 'Agency', align: 'left' },
      { key: 'title', label: 'Rule title', align: 'left' },
      { key: 'status', label: 'Status', align: 'left' },
      { key: 'date', label: 'Received', align: 'right' },
    ],
    rows: rules.slice(0, RULES_LISTED).map((r, i) => {
      const rin = asString(r.rin).trim();
      const title = asString(r.title).trim();
      return {
        id: `${rin || title}-${i}`,
        cells: {
          rin: rin || 'Not assigned',
          agency:
            normalizeDisplayName(asString(r.agency_name)) ||
            asString(r.agency_code) ||
            'Not reported',
          title: truncateText(title, 88, '…') || 'Not reported',
          status: asString(r.review_status) || asString(r.stage) || 'Not reported',
          date: formatIsoDate(r.received_date) || 'Not reported',
        },
        cellDestinations: isPlaceholderEntityKey(rin)
          ? undefined
          : { rin: { kind: 'archetype', archetype: 'federal-rule', key: rin, label: rin } },
      };
    }),
  };
}

export function buildLobbyingIssuesTable(
  topicName: string,
  lobbying: TopicEvidence<TopicLobbyingEvidence>
): DataTableSection {
  const issues = lobbying.state === 'loaded' ? lobbying.issues : [];
  return {
    id: 'topic-lobbying',
    title: `Lobbying issues related to ${topicName}`,
    subtitle:
      'Senate lobbying reports by official issue. Each amount is the whole report’s total, so a report that lists several issues counts in full under each one. Do not add the rows, and do not add the two amount columns.',
    sourceTable: 'lobbying_issue_financial_observations',
    ...(lobbying.state === 'failed' ? { fetchFailed: true } : {}),
    columns: [
      { key: 'code', label: 'Code', align: 'left' },
      { key: 'issue', label: 'Issue area', align: 'left' },
      { key: 'filings', label: 'Reports', align: 'right' },
      { key: 'inHouse', label: 'In-house expenses', align: 'right' },
      { key: 'firmIncome', label: 'Firm income', align: 'right' },
    ],
    rows: issues.map((item) => ({
      id: item.code,
      cells: {
        code: item.code,
        issue: item.title,
        filings: item.filings.toLocaleString('en-US'),
        inHouse: formatUsdCompact(item.inHouseExpensesUsd),
        firmIncome: formatUsdCompact(item.firmIncomeUsd),
      },
    })),
  };
}
