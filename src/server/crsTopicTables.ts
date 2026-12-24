import type { TopicAdviceItem, TopicBillItem, TopicReportItem, TopicRuleItem } from '../types/entities.ts';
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
import type { TopicBill } from './crsTopicData.ts';
import type { TopicEvidenceSet, TopicLobbyingEvidence } from './crsTopicEvidence.ts';
import { hasRulePage, rulePageLink } from './dossiers/archetypes/ruleDocuments.ts';
import { formatSponsorName } from './sponsorNames.ts';
import type { GaoRecommendation, GaoReport } from './topicReports.ts';
import { leadAgencyOf, type RegisterRule } from './topicRules.ts';
import { formatBillStage } from './topicStages.ts';

const ROWS_LISTED = 50;

const ruleAgency = ({ agencies }: RegisterRule): string => leadAgencyOf(agencies)?.name ?? 'Agency not reported';

export function toRuleItem(rule: RegisterRule, today: string): TopicRuleItem {
  return {
    id: rule.documentNumber,
    title: rule.title || 'Title not reported',
    kind: rule.kind,
    date: rule.date,
    ...(rule.commentsClose >= today ? { commentsClose: rule.commentsClose } : {}),
    agency: ruleAgency(rule),
    url: rule.url,
    hasPage: hasRulePage(rule.documentNumber, rule.date),
  };
}

export function toBillItem(bill: TopicBill): TopicBillItem {
  const code = formatBillCode(bill.billType, bill.billNumber) || bill.billId;
  return {
    id: bill.billId,
    code,
    title: bill.title || code,
    status: formatBillStage(bill.stage),
    date: bill.latestActionDate,
  };
}

export function toReportItem({ id, title, date, url }: GaoReport): TopicReportItem {
  return { id, title, date, url };
}

export function toAdviceItem(advice: GaoRecommendation): TopicAdviceItem {
  const { id, reportId, text, agency, reportTitle, date, priority } = advice;
  return {
    id,
    text: truncateText(text, 320, '…'),
    agency,
    reportTitle,
    url: reportId ? `https://www.gao.gov/products/${encodeURIComponent(reportId.toLowerCase())}` : '',
    date,
    priority,
  };
}

function describeListed(shown: number, total: number, noun: string): string {
  return total > shown
    ? `The ${shown} newest of ${total.toLocaleString('en-US')} ${noun}.`
    : `All ${total.toLocaleString('en-US')} ${noun}.`;
}

function buildRulesTable(topicName: string, rules: RegisterRule[], today: string): DataTableSection {
  const listed = [...rules].sort((a, b) => b.date.localeCompare(a.date)).slice(0, ROWS_LISTED);
  return {
    id: 'topic-rules',
    title: `${topicName} rules`,
    subtitle: `${describeListed(listed.length, rules.length, 'rules and proposed rules published in the past three years')}`,
    sourceTable: 'federal_register_documents',
    totalMatches: rules.length,
    columns: [
      { key: 'title', label: 'Rule', align: 'left' },
      { key: 'kind', label: 'Type', align: 'left' },
      { key: 'agency', label: 'Agency', align: 'left' },
      { key: 'date', label: 'Published', align: 'right' },
      { key: 'comments', label: 'Comments close', align: 'right' },
    ],
    rows: listed.map((rule) => {
      const page = rulePageLink(rule.documentNumber, rule.date, rule.title);
      return {
        id: rule.documentNumber,
        cells: {
          title: truncateText(rule.title, 140, '…') || 'Title not reported',
          kind: rule.kind === 'proposed' ? 'Proposed' : 'Final',
          agency: ruleAgency(rule),
          date: rule.date,
          comments: rule.commentsClose >= today ? rule.commentsClose : rule.commentsClose ? 'Closed' : 'None listed',
        },
        ...(page ? { cellDestinations: { title: page } } : {}),
        cellHrefs: rule.url && !page
          ? { title: { url: rule.url, label: `Read “${truncateText(rule.title, 60, '…')}” in the Federal Register`, external: true } }
          : undefined,
      };
    }),
  };
}

function buildDraftsTable(topicName: string, drafts: readonly Record<string, unknown>[]): DataTableSection {
  return {
    id: 'topic-drafts',
    title: 'Drafts at the White House',
    subtitle: `Rules now under White House review that share a rule number with a published rule on ${topicName}. Drafts of brand-new rules are not matched.`,
    sourceTable: 'oira_reviews',
    totalMatches: drafts.length,
    columns: [
      { key: 'title', label: 'Rule title', align: 'left' },
      { key: 'agency', label: 'Agency', align: 'left' },
      { key: 'rin', label: 'RIN', align: 'left' },
      { key: 'date', label: 'Received', align: 'right' },
    ],
    rows: drafts.slice(0, ROWS_LISTED).map((r, i) => {
      const rin = asString(r.rin);
      return {
        id: `${rin}-${i}`,
        cells: {
          title: truncateText(asString(r.title), 140, '…') || 'Not reported',
          agency: normalizeDisplayName(asString(r.agency_name)) || asString(r.agency_code) || 'Not reported',
          rin,
          date: formatIsoDate(r.received_date) || 'Not reported',
        },
        cellDestinations: isPlaceholderEntityKey(rin)
          ? undefined
          : { rin: { kind: 'archetype', archetype: 'federal-rule', key: rin, label: rin } },
      };
    }),
  };
}

export function buildTopicBillsTable(topicName: string, bills: TopicBill[]): DataTableSection {
  return {
    id: 'topic-bills',
    title: `Recent ${topicName} bills`,
    subtitle: `The ${bills.length.toLocaleString('en-US')} bills on this topic that were acted on most recently.`,
    sourceTable: 'congress_bills',
    columns: [
      { key: 'bill', label: 'Bill', align: 'left' },
      { key: 'title', label: 'Title', align: 'left' },
      { key: 'sponsor', label: 'Sponsor', align: 'left' },
      { key: 'date', label: 'Latest action', align: 'right' },
      { key: 'status', label: 'Stage', align: 'left' },
    ],
    rows: bills.map((b) => {
      const code = formatBillCode(b.billType, b.billNumber) || b.billId;
      const cellDestinations: Record<string, CivicDestination> = {};
      if (b.billId && !isPlaceholderEntityKey(b.billId)) {
        cellDestinations.bill = { kind: 'archetype', archetype: 'bill-diff', key: b.billId, label: code };
      }
      if (b.sponsorBioguideId) {
        cellDestinations.sponsor = {
          kind: 'archetype',
          archetype: 'member-of-congress',
          key: b.sponsorBioguideId,
          label: formatSponsorName(b.sponsorName),
        };
      }
      return {
        id: b.billId || code,
        cells: {
          bill: code,
          title: truncateText(b.title, 140, '…') || code,
          sponsor: formatSponsorName(b.sponsorName) || 'Not reported',
          date: b.latestActionDate || 'Not reported',
          status: formatBillStage(b.stage),
        },
        cellDestinations,
      };
    }),
  };
}

function buildReportsTable(topicName: string, reports: GaoReport[]): DataTableSection {
  const listed = reports.slice(0, ROWS_LISTED);
  return {
    id: 'topic-reports',
    title: `GAO reports on ${topicName}`,
    subtitle: describeListed(listed.length, reports.length, 'reports that GAO lists under this subject'),
    sourceTable: 'gao_reports',
    totalMatches: reports.length,
    columns: [
      { key: 'title', label: 'Report', align: 'left' },
      { key: 'date', label: 'Published', align: 'right' },
    ],
    rows: listed.map((r) => ({
      id: r.id,
      cells: { title: r.title || 'Title not reported', date: r.date || 'Not reported' },
      cellHrefs: r.url
        ? { title: { url: r.url, label: `Read “${truncateText(r.title, 60, '…')}” at GAO`, external: true } }
        : undefined,
    })),
  };
}

function buildLobbyingIssuesTable(topicName: string, { issues }: TopicLobbyingEvidence): DataTableSection {
  return {
    id: 'topic-lobbying',
    title: `Lobbying issues related to ${topicName}`,
    subtitle:
      'Senate lobbying reports by official issue. Each amount is the whole report’s total, so a report that lists several issues counts in full under each one. Do not add the rows, and do not add the two amount columns.',
    sourceTable: 'lobbying_issue_financial_observations',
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
      sortValues: { inHouse: item.inHouseExpensesUsd, firmIncome: item.firmIncomeUsd },
    })),
  };
}

/** Every list with rows, in the order of the page. */
export function buildTopicTables(
  topicName: string,
  evidence: TopicEvidenceSet,
  bills: TopicBill[],
  today: string
): DataTableSection[] {
  const { rules, reviews, reports, lobbying } = evidence;
  const tables = [
    ...(rules.state === 'loaded' ? [buildRulesTable(topicName, [...rules.proposed, ...rules.final], today)] : []),
    ...(reviews.state === 'loaded' ? [buildDraftsTable(topicName, reviews.underReview)] : []),
    buildTopicBillsTable(topicName, bills),
    ...(reports.state === 'loaded' ? [buildReportsTable(topicName, reports.reports)] : []),
    ...(lobbying.state === 'loaded' ? [buildLobbyingIssuesTable(topicName, lobbying)] : []),
  ];
  return tables.filter((t) => t.rows.length > 0);
}
