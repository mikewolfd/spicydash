import {
  BranchKey,
  CivicRecord,
  FeedStream,
  OpenCommentInfo,
  RecordKind,
} from '../types/civic';
import { resolveCrossBranchLinks } from './search';

export interface ActivityFeedItem {
  id: string;
  date: string;
  timestamp: number;
  branch: BranchKey;
  stream: Exclude<FeedStream, 'all'>;
  title: string;
  outcome: string;
  tone: 'positive' | 'negative' | 'caution' | 'neutral';
  plainDetail: string;
  stafferCitation: string;
  ddkTable: string;
  primaryRecord: CivicRecord;
  relatedRecords: CivicRecord[];
  openComment?: OpenCommentInfo & { daysRemaining: number };
}

export const FEED_STREAM_META: Record<
  FeedStream,
  { label: string; description: string }
> = {
  all: { label: 'All activity', description: 'All five civic streams' },
  legislation: { label: 'Legislation', description: 'Votes, bills, laws, CBO scores' },
  rulemaking: {
    label: 'Executive & Rules',
    description: 'Executive orders, agency rules, comments, OIRA',
  },
  courts: { label: 'Courts', description: 'Dockets, arguments, opinions' },
  money: { label: 'Money & Disclosures', description: 'Lobbying, PACs, 990s, trades' },
  oversight: { label: 'Oversight', description: 'Hearings, GAO, CRS, scorecards' },
};

const PREFERRED_KIND_BY_TABLE: Record<string, RecordKind> = {
  court_dockets: 'Court Case',
  court_opinions: 'Court Case',
  court_opinion_clusters: 'Court Case',
  laws: 'Bill',
  bill_actions: 'Bill',
  cbo_estimate_cards: 'Fiscal Outlook',
  cbo_ten_year_budget: 'Fiscal Outlook',
  cbo_long_term_budget: 'Fiscal Outlook',
  rulemaking_lifecycles: 'Federal Rule',
  comment_periods: 'Federal Rule',
  oira_meetings: 'Federal Rule',
  gao_reports: 'Federal Agency',
  hearing_transcripts: 'Committee',
  roll_call_votes: 'Bill',
  lobbying_filings: 'Organization',
  irs990_filings: 'Organization',
  house_disclosure_transactions: 'Lawmaker',
  court_financial_disclosures: 'Judge',
  person_identity_decisions: 'Lobbyist',
  gsa_iolp_leases: 'Place / District',
};

const STREAM_BY_TABLE: Record<string, Exclude<FeedStream, 'all'>> = {
  laws: 'legislation',
  bill_actions: 'legislation',
  roll_call_votes: 'legislation',
  cbo_estimate_cards: 'legislation',
  cbo_ten_year_budget: 'legislation',
  cbo_long_term_budget: 'legislation',
  administration_policy_statements: 'legislation',
  rulemaking_lifecycles: 'rulemaking',
  comment_periods: 'rulemaking',
  comments: 'rulemaking',
  oira_meetings: 'rulemaking',
  oira_reviews: 'rulemaking',
  federal_register: 'rulemaking',
  executive_order_observations: 'rulemaking',
  court_dockets: 'courts',
  court_opinions: 'courts',
  court_opinion_clusters: 'courts',
  fec_legal_events: 'courts',
  sam_exclusion_observations: 'courts',
  lobbying_filings: 'money',
  fec_receipts: 'money',
  fec_independent_expenditures: 'money',
  irs990_filings: 'money',
  fara_filings: 'money',
  house_disclosure_transactions: 'money',
  senate_disclosure_transactions: 'money',
  court_financial_disclosures: 'money',
  person_identity_decisions: 'money',
  gsa_iolp_leases: 'money',
  usaspending_awards: 'money',
  gao_reports: 'oversight',
  crs_reports: 'oversight',
  hearing_transcripts: 'oversight',
  committee_meetings: 'oversight',
  scorecards: 'oversight',
};

export function parseCivicDate(dateLabel: string): number {
  const parsed = Date.parse(dateLabel);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function computeDaysRemaining(
  closesDate: string,
  referenceDate = 'Dec 15, 2026'
): number {
  const targetTs = parseCivicDate(closesDate);
  const refTs = parseCivicDate(referenceDate);
  if (!targetTs || !refTs) return 0;
  return Math.max(0, Math.ceil((targetTs - refTs) / (1000 * 60 * 60 * 24)));
}

export function inferFeedStream(
  ddkTable: string,
  branch: BranchKey,
  explicitStream?: Exclude<FeedStream, 'all'>
): Exclude<FeedStream, 'all'> {
  if (explicitStream) return explicitStream;
  if (STREAM_BY_TABLE[ddkTable]) return STREAM_BY_TABLE[ddkTable];
  if (branch === 'legislative') return 'legislation';
  if (branch === 'executive') return 'rulemaking';
  if (branch === 'judicial') return 'courts';
  return 'money';
}

export function formatFeedHeadline(recordName: string, eventTitle: string): string {
  const lowerTitle = eventTitle.toLowerCase();
  const baseName = recordName.replace(/\s*\([^)]*\)\s*/g, '').trim();
  const shortTokens = baseName
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !['corp', 'united', 'states', 'federal', 'act'].includes(w));

  const alreadyNamed =
    lowerTitle.includes(baseName.toLowerCase()) ||
    (shortTokens.length > 0 && shortTokens.every((t) => lowerTitle.includes(t)));

  return alreadyNamed ? eventTitle : `${recordName}: ${eventTitle}`;
}

function getMilestoneGroupKey(date: string, ddkTable: string): string {
  if (ddkTable === 'bill_actions' || ddkTable === 'roll_call_votes') {
    return `${date}::chamber_vote`;
  }
  return `${date}::${ddkTable}`;
}

export function buildActivityFeed(
  records: CivicRecord[],
  referenceDate = 'Dec 15, 2026'
): ActivityFeedItem[] {
  interface RawEntry {
    record: CivicRecord;
    event: CivicRecord['events'][number];
    timestamp: number;
  }

  const grouped = new Map<string, RawEntry[]>();

  for (const record of records) {
    for (const event of record.events) {
      const key = getMilestoneGroupKey(event.date, event.ddkTable);
      const list = grouped.get(key) ?? [];
      list.push({
        record,
        event,
        timestamp: parseCivicDate(event.date),
      });
      grouped.set(key, list);
    }
  }

  const items: ActivityFeedItem[] = [];

  for (const entries of grouped.values()) {
    const preferredKind = PREFERRED_KIND_BY_TABLE[entries[0].event.ddkTable];
    const sortedEntries = [...entries].sort((a, b) => {
      const aPref = a.record.kind === preferredKind ? 1 : 0;
      const bPref = b.record.kind === preferredKind ? 1 : 0;
      if (bPref !== aPref) return bPref - aPref;
      return b.event.title.length - a.event.title.length;
    });

    const lead = sortedEntries[0];
    const relatedMap = new Map<string, CivicRecord>();

    for (const entry of sortedEntries.slice(1)) {
      if (entry.record.id !== lead.record.id) {
        relatedMap.set(entry.record.id, entry.record);
      }
    }

    for (const { target } of resolveCrossBranchLinks(lead.record, records)) {
      if (target.id !== lead.record.id && !relatedMap.has(target.id)) {
        relatedMap.set(target.id, target);
      }
      if (relatedMap.size >= 3) break;
    }

    const openComment = lead.event.openComment
      ? {
          ...lead.event.openComment,
          daysRemaining: computeDaysRemaining(
            lead.event.openComment.closesDate,
            referenceDate
          ),
        }
      : undefined;

    items.push({
      id: `${lead.record.id}-${lead.event.id}`,
      date: lead.event.date,
      timestamp: lead.timestamp,
      branch: lead.event.branch,
      stream: inferFeedStream(
        lead.event.ddkTable,
        lead.event.branch,
        lead.event.stream
      ),
      title: formatFeedHeadline(lead.record.name, lead.event.title),
      outcome: lead.event.outcome,
      tone: lead.event.tone,
      plainDetail: lead.event.plainDetail,
      stafferCitation: lead.event.stafferCitation,
      ddkTable: lead.event.ddkTable,
      primaryRecord: lead.record,
      relatedRecords: Array.from(relatedMap.values()).slice(0, 3),
      openComment,
    });
  }

  return items.sort((a, b) => {
    if (b.timestamp !== a.timestamp) return b.timestamp - a.timestamp;
    return a.title.localeCompare(b.title);
  });
}

export function filterFeedByStream(
  items: ActivityFeedItem[],
  stream: FeedStream
): ActivityFeedItem[] {
  if (stream === 'all') return items;
  return items.filter((item) => item.stream === stream);
}

export function countFeedByStream(
  items: ActivityFeedItem[]
): Record<FeedStream, number> {
  const counts: Record<FeedStream, number> = {
    all: items.length,
    legislation: 0,
    rulemaking: 0,
    courts: 0,
    money: 0,
    oversight: 0,
  };
  for (const item of items) {
    counts[item.stream] += 1;
  }
  return counts;
}
