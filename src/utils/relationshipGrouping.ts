import type { GraphEdgeRecord } from '../types/graph.ts';
import { normalizeEntityMatchText } from './entityGraphMatching.ts';
import {
  formatRelationshipLabel,
  getRelationshipProvenance,
} from './formatters.ts';
import { formatRecordDate, formatRecordDateRange } from './recordDates.ts';

export interface GroupedRoleSummary {
  roleKey: string;
  roleLabel: string;
  sourceLabel?: string;
  reason?: string;
  count: number;
  hasCurrent: boolean;
}

export interface CollapsedRelationshipEntry {
  key: string;
  roleKey: string;
  roleLabel: string;
  dateLabel: string;
  sortDate: string;
  /** Empty when the record gives no role detail. */
  detail: string;
  count: number;
  isCurrent: boolean;
  conflictCount: number;
}

export interface GroupedRelationship {
  groupKey: string;
  counterpartId: string;
  counterpartLabel: string;
  counterpartKind: string;
  totalRecords: number;
  roles: GroupedRoleSummary[];
  dateSummary: string;
  latestDate: string;
  hasCurrent: boolean;
  conflictCount: number;
  /** Empty when no record says more than the role itself. */
  detailSummary: string;
  extraDetailCount: number;
  entries: CollapsedRelationshipEntry[];
}

/**
 * Dated events, not terms of office. The source flags nearly every nomination since
 * 1981 as current, so that flag never means the person still holds the post.
 */
const EVENT_TYPES = new Set(['appointed_to', 'appointed_by', 'testified_representing']);

/** Dates are when the link was filed or listed, not when the role began or ended. */
const FILING_DATE_VERBS: Record<string, string> = {
  former_official_of: 'Filed',
  ten_percent_owner_of: 'Filed',
  director_of: 'Filed',
  officer_of: 'Filed',
  lobbied_for: 'Filed',
  ultimate_parent: 'Listed',
  leadership_pac_sponsor: 'Listed',
};

export type SelfSide = 'subject' | 'object';

export interface RelationshipSelf {
  dossierKey: string;
  graphNodeId?: string;
  canonicalId?: string;
  selfTitle?: string;
}

/** Which end of a link is the profile being read. Null when neither end can be identified. */
export function resolveSelfSide(
  edge: GraphEdgeRecord,
  self: RelationshipSelf
): SelfSide | null {
  const ids = [self.dossierKey, self.graphNodeId, self.canonicalId]
    .map((v) => v?.trim().toLowerCase())
    .filter(Boolean);
  if (ids.includes(edge.objectId.trim().toLowerCase())) return 'object';
  if (ids.includes(edge.subjectId.trim().toLowerCase())) return 'subject';
  // The server matched these links by ID; the title only tells the two ends apart.
  const title = normalizeEntityMatchText(self.selfTitle ?? '');
  if (!title) return null;
  const objectMatches = normalizeEntityMatchText(edge.objectLabel) === title;
  const subjectMatches = normalizeEntityMatchText(edge.subjectLabel) === title;
  if (objectMatches === subjectMatches) return null;
  return objectMatches ? 'object' : 'subject';
}

/** True when the source says the role is held now, which filings and events cannot say. */
export function isCurrentRole(edge: GraphEdgeRecord): boolean {
  return (
    Boolean(edge.isCurrent) &&
    !EVENT_TYPES.has(edge.relationshipType) &&
    edge.relationshipType !== 'former_official_of'
  );
}

function isOpenEnded(edge: GraphEdgeRecord): boolean {
  return (
    isCurrentRole(edge) &&
    !FILING_DATE_VERBS[edge.relationshipType] &&
    (!edge.validThrough || edge.validThrough === edge.validFrom)
  );
}

/** The first day of the committee lists we have. A seat dated that day began then or earlier. */
const FIRST_COMMITTEE_LIST = '2012-11-09';

export function formatEdgeDates(
  edge: GraphEdgeRecord,
  undatedFallback = 'Undated'
): string {
  const { validFrom: from, validThrough: through, datePrecision: precision, lastConfirmed } = edge;
  const isFirstList = edge.relationshipType === 'committee_member' && from?.slice(0, 10) === FIRST_COMMITTEE_LIST;
  if (lastConfirmed && isCurrentRole(edge)) {
    const start = isFirstList ? 'Since at least 2012, last' : from ? `Since ${formatRecordDate(from, precision)}, last` : 'Last';
    return `${start} confirmed ${formatRecordDate(lastConfirmed, 'exact_day')}`;
  }
  if (isFirstList && isOpenEnded(edge)) return 'Since at least 2012';
  if (isFirstList && through && through !== from) return `At least 2012 to ${formatRecordDate(through, precision)}`;
  const verb = FILING_DATE_VERBS[edge.relationshipType];
  const prefix = verb ? `${verb} ` : '';
  if (from && through && from !== through) {
    return prefix + formatRecordDateRange(from, through, precision);
  }
  if (from) {
    return isOpenEnded(edge)
      ? `${formatRecordDate(from, precision)} to present`
      : prefix + formatRecordDate(from, precision);
  }
  if (through) return `${verb ? prefix : 'Through '}${formatRecordDate(through, precision)}`;
  return isCurrentRole(edge) ? 'Current' : undatedFallback;
}

function getEdgeRole(
  edge: GraphEdgeRecord,
  selfSide: SelfSide | null
): { roleKey: string; roleLabel: string } {
  if (edge.relationshipType === 'committee_member') {
    return edge.isCurrent
      ? { roleKey: 'committee_member:current', roleLabel: 'Current committee membership' }
      : { roleKey: 'committee_member:former', roleLabel: 'Former committee membership' };
  }
  const type = edge.relationshipType;
  return {
    roleKey: type === 'ultimate_parent' && selfSide === 'object' ? 'subsidiary_of' : type,
    roleLabel: formatRelationshipLabel(type, selfSide ?? undefined),
  };
}

function hasMixedCase(value: string): boolean {
  return /[a-z]/.test(value) && /[A-Z]/.test(value);
}

function isPlaceholderLabel(value: string): boolean {
  const t = value.trim();
  return (
    /^presidential nomination\b/i.test(t) ||
    /^connected record\b/i.test(t) ||
    /^former (?:official|agency official)\b/i.test(t) ||
    /^congressional witness\b/i.test(t) ||
    /^unnamed (?:witness|former official|record)\b/i.test(t) ||
    /^(?:person|org):[0-9a-f]{8,}$/i.test(t)
  );
}

function pickPreferredCasing(a: string, b: string): string {
  const aPlaceholder = isPlaceholderLabel(a);
  const bPlaceholder = isPlaceholderLabel(b);
  if (aPlaceholder && !bPlaceholder) return b;
  if (bPlaceholder && !aPlaceholder) return a;
  const aMixed = hasMixedCase(a);
  const bMixed = hasMixedCase(b);
  if (aMixed && !bMixed) return a;
  if (bMixed && !aMixed) return b;
  return a.length >= b.length ? a : b;
}

function extractYear(iso?: string): number | null {
  const m = iso?.match(/^(\d{4})/);
  return m ? Number(m[1]) : null;
}

function isWordBoundarySubstring(shorterNorm: string, longerNorm: string): boolean {
  if (!shorterNorm || shorterNorm.length >= longerNorm.length) return false;
  return ` ${longerNorm} `.includes(` ${shorterNorm} `);
}

function deduplicateDetails(rawDetails: string[]): {
  summary: string;
  extraCount: number;
} {
  const byNorm = new Map<string, string>();
  for (const raw of rawDetails) {
    const cleaned = raw.trim().replace(/[.;,\s]+$/, '').trim();
    if (!cleaned) continue;
    const norm = normalizeEntityMatchText(cleaned);
    if (!norm) continue;
    const prev = byNorm.get(norm);
    byNorm.set(norm, prev ? pickPreferredCasing(prev, cleaned) : cleaned);
  }

  const entries = Array.from(byNorm.entries()).sort(
    (a, b) => b[0].length - a[0].length
  );

  // Drop shorter details that are already contained verbatim inside a richer detail
  const kept: string[] = [];
  const keptNorms: string[] = [];
  for (const [norm, label] of entries) {
    if (keptNorms.some((longer) => isWordBoundarySubstring(norm, longer))) {
      continue;
    }
    kept.push(label);
    keptNorms.push(norm);
  }

  if (kept.length === 0) {
    return { summary: '', extraCount: 0 };
  }
  const MAX_VISIBLE = 2;
  const visible = kept.slice(0, MAX_VISIBLE);
  const extraCount = Math.max(0, kept.length - MAX_VISIBLE);
  return {
    summary: visible.join(' · '),
    extraCount,
  };
}

interface YearSpan {
  start: number;
  end: number;
}

const MAX_LISTED_SPANS = 4;

function formatYearSpan(span: YearSpan): string {
  return span.start === span.end ? `${span.start}` : `${span.start}–${span.end}`;
}

/** Joins spans that share a year. Neighbouring years stay apart: a gap may lie between them. */
function mergeYearSpans(spans: YearSpan[]): YearSpan[] {
  const merged: YearSpan[] = [];
  for (const span of [...spans].sort((a, b) => a.start - b.start || a.end - b.end)) {
    const prev = merged[merged.length - 1];
    if (prev && span.start <= prev.end) prev.end = Math.max(prev.end, span.end);
    else merged.push({ ...span });
  }
  return merged;
}

function describeYearSpans(spans: YearSpan[]): string[] {
  const merged = mergeYearSpans(spans);
  if (merged.length <= MAX_LISTED_SPANS) return merged.map(formatYearSpan);
  return [`${merged.length} periods between ${merged[0].start} and ${merged[merged.length - 1].end}`];
}

/**
 * Summarises the dates of several links to one person or organization. Ended spans,
 * filing dates and roles still held are reported apart, so an old role never reads as
 * the start of the present one.
 */
function buildGroupDateSummary(edges: GraphEdgeRecord[]): string {
  const labels = new Set(edges.map((e) => formatEdgeDates(e)));
  if (labels.size === 1) return Array.from(labels)[0];

  const recorded: YearSpan[] = [];
  const filed: YearSpan[] = [];
  let openSince: number | null = null;

  for (const e of edges) {
    const from = extractYear(e.validFrom);
    const through = extractYear(e.validThrough);
    const start = from ?? through;
    if (start === null) continue;
    if (isOpenEnded(e) && from !== null) {
      openSince = openSince === null ? from : Math.min(openSince, from);
      continue;
    }
    const end = through ?? start;
    const span = { start: Math.min(start, end), end: Math.max(start, end) };
    (FILING_DATE_VERBS[e.relationshipType] ? filed : recorded).push(span);
  }

  const parts = describeYearSpans(
    recorded.filter((s) => openSince === null || s.start < openSince)
  );
  const isFirstList = edges.some((e) => e.relationshipType === 'committee_member' && e.validFrom?.slice(0, 10) === FIRST_COMMITTEE_LIST);
  if (openSince !== null) parts.push(isFirstList && openSince === 2012 ? 'Since at least 2012' : `${openSince} to present`);
  if (filed.length > 0) {
    const text = `filed ${describeYearSpans(filed).join(', ')}`;
    parts.push(parts.length === 0 ? text.charAt(0).toUpperCase() + text.slice(1) : text);
  }
  if (parts.length > 0) return parts.join('; ');
  return edges.some(isCurrentRole) ? 'Current' : 'Undated';
}

/** On a committee's own page, 0 for its current chair, 1 for its ranking member and 2 for everyone else. */
export function leaderRank(edge: GraphEdgeRecord, isCommitteePage: boolean): number {
  if (!isCommitteePage || edge.relationshipType !== 'committee_member' || !edge.isCurrent) return 2;
  if (/^chair/i.test(edge.roleDetail ?? '')) return 0;
  return /^ranking member/i.test(edge.roleDetail ?? '') ? 1 : 2;
}

/**
 * Groups raw relationship edges by connected person or organization so repeated
 * filings, multi-year testimonies, or overlapping roles appear as one scannable
 * row with an expandable chronological breakdown.
 */
export function groupProfileRelationships(
  edges: GraphEdgeRecord[],
  selfIds: RelationshipSelf
): GroupedRelationship[] {
  if (edges.length === 0) return [];

  type Bucket = {
    groupKey: string;
    counterpartId: string;
    counterpartLabel: string;
    counterpartKind: string;
    edges: Array<{ edge: GraphEdgeRecord; selfSide: SelfSide | null }>;
  };

  const buckets = new Map<string, Bucket>();

  for (const edge of edges) {
    const selfSide = resolveSelfSide(edge, selfIds);
    const objectIsSelf = selfSide === 'object';
    const counterpartId = (objectIsSelf ? edge.subjectId : edge.objectId).trim();
    const counterpartLabel = (
      objectIsSelf ? edge.subjectLabel : edge.objectLabel
    ).trim();
    const counterpartKind = (
      objectIsSelf ? edge.subjectKind : edge.objectKind
    ).toLowerCase();

    const groupKey =
      counterpartId || `${counterpartKind}:${normalizeEntityMatchText(counterpartLabel)}`;

    const existing = buckets.get(groupKey);
    if (existing) {
      existing.counterpartLabel = pickPreferredCasing(
        existing.counterpartLabel,
        counterpartLabel
      );
      if (existing.counterpartKind === 'nomination' && counterpartKind !== 'nomination') {
        existing.counterpartKind = counterpartKind;
      }
      existing.edges.push({ edge, selfSide });
    } else {
      buckets.set(groupKey, {
        groupKey,
        counterpartId,
        counterpartLabel,
        counterpartKind,
        edges: [{ edge, selfSide }],
      });
    }
  }

  const grouped: GroupedRelationship[] = [];
  const ranks = new Map<string, number>();

  for (const bucket of buckets.values()) {
    const roleMap = new Map<string, GroupedRoleSummary>();
    const collapsedMap = new Map<string, CollapsedRelationshipEntry>();
    let hasCurrent = false;
    let conflictCount = 0;
    let latestDate = '';
    const allDetails: string[] = [];

    for (const { edge, selfSide } of bucket.edges) {
      const isCurrent = isCurrentRole(edge);
      if (isCurrent) hasCurrent = true;
      if (edge.conflict) conflictCount += 1;

      const { roleKey, roleLabel } = getEdgeRole(edge, selfSide);
      const provenance = getRelationshipProvenance(edge.relationshipType, edge.postCode);
      const roleEntry = roleMap.get(roleKey);
      if (roleEntry) {
        roleEntry.count += 1;
        if (isCurrent) roleEntry.hasCurrent = true;
      } else {
        roleMap.set(roleKey, {
          roleKey,
          roleLabel,
          sourceLabel: provenance?.sourceLabel,
          reason: provenance?.reason,
          count: 1,
          hasCurrent: isCurrent,
        });
      }

      const sortDate = edge.validThrough || edge.validFrom || '';
      if (sortDate > latestDate) latestDate = sortDate;

      const rawDetail = (edge.roleDetail ?? '').trim();
      if (rawDetail) allDetails.push(rawDetail);

      const dateLabel = formatEdgeDates(edge);
      const detailNorm = normalizeEntityMatchText(rawDetail);
      const entryKey = `${roleKey}|${dateLabel}|${detailNorm}`;
      const prevEntry = collapsedMap.get(entryKey);
      if (prevEntry) {
        prevEntry.count += 1;
        if (isCurrent) prevEntry.isCurrent = true;
        if (edge.conflict) prevEntry.conflictCount += 1;
        if (rawDetail) {
          prevEntry.detail = pickPreferredCasing(prevEntry.detail, rawDetail);
        }
      } else {
        collapsedMap.set(entryKey, {
          key: entryKey,
          roleKey,
          roleLabel,
          dateLabel,
          sortDate,
          detail: rawDetail,
          count: 1,
          isCurrent,
          conflictCount: edge.conflict ? 1 : 0,
        });
      }
    }

    const roles = Array.from(roleMap.values()).sort((a, b) => {
      if (a.hasCurrent !== b.hasCurrent) return a.hasCurrent ? -1 : 1;
      if (b.count !== a.count) return b.count - a.count;
      return a.roleLabel.localeCompare(b.roleLabel);
    });

    const entries = Array.from(collapsedMap.values()).sort((a, b) => {
      if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
      if (b.sortDate !== a.sortDate) return b.sortDate.localeCompare(a.sortDate);
      if (b.count !== a.count) return b.count - a.count;
      return a.roleLabel.localeCompare(b.roleLabel);
    });

    const { summary: detailSummary, extraCount: extraDetailCount } =
      deduplicateDetails(allDetails);

    ranks.set(bucket.groupKey, Math.min(...bucket.edges.map((x) => leaderRank(x.edge, x.selfSide === 'object'))));
    grouped.push({
      groupKey: bucket.groupKey,
      counterpartId: bucket.counterpartId,
      counterpartLabel: bucket.counterpartLabel,
      counterpartKind: bucket.counterpartKind,
      totalRecords: bucket.edges.length,
      roles,
      dateSummary: buildGroupDateSummary(bucket.edges.map((x) => x.edge)),
      latestDate,
      hasCurrent,
      conflictCount,
      detailSummary,
      extraDetailCount,
      entries,
    });
  }

  return grouped.sort((a, b) => {
    if (a.hasCurrent !== b.hasCurrent) return a.hasCurrent ? -1 : 1;
    const byRank = ranks.get(a.groupKey)! - ranks.get(b.groupKey)!;
    if (byRank !== 0) return byRank;
    if (b.latestDate !== a.latestDate) return b.latestDate.localeCompare(a.latestDate);
    if (b.totalRecords !== a.totalRecords) return b.totalRecords - a.totalRecords;
    return a.counterpartLabel.localeCompare(b.counterpartLabel);
  });
}
