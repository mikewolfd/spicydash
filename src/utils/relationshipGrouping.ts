import type { GraphEdgeRecord } from '../types/graph.ts';
import {
  formatRelationshipLabel,
  getRelationshipProvenance,
} from './formatters.ts';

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
  detailSummary: string;
  extraDetailCount: number;
  entries: CollapsedRelationshipEntry[];
}

export function formatEdgeDates(
  edge: GraphEdgeRecord,
  undatedFallback = 'Undated'
): string {
  if (edge.validFrom && edge.validThrough && edge.validFrom !== edge.validThrough) {
    return `${edge.validFrom} to ${edge.validThrough}`;
  }
  if (edge.validFrom && edge.isCurrent) {
    return `${edge.validFrom} to present`;
  }
  if (edge.validFrom) return edge.validFrom;
  if (edge.validThrough) return `Through ${edge.validThrough}`;
  return edge.isCurrent ? 'Current' : undatedFallback;
}

function getEdgeRole(
  edge: GraphEdgeRecord,
  objectIsSelf: boolean
): { roleKey: string; roleLabel: string } {
  if (edge.relationshipType === 'committee_member') {
    return edge.isCurrent
      ? { roleKey: 'committee_member:current', roleLabel: 'Current committee membership' }
      : { roleKey: 'committee_member:former', roleLabel: 'Former committee membership' };
  }
  if (edge.relationshipType === 'ultimate_parent' && objectIsSelf) {
    return { roleKey: 'subsidiary_of', roleLabel: 'Subsidiary' };
  }
  return {
    roleKey: edge.relationshipType,
    roleLabel: formatRelationshipLabel(edge.relationshipType),
  };
}

function normalizeToken(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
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

function extractYear(iso?: string): string | null {
  if (!iso) return null;
  const m = iso.match(/^(\d{4})/);
  return m ? m[1] : null;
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
    const norm = normalizeToken(cleaned);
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
    return { summary: 'Recorded', extraCount: 0 };
  }
  const MAX_VISIBLE = 2;
  const visible = kept.slice(0, MAX_VISIBLE);
  const extraCount = Math.max(0, kept.length - MAX_VISIBLE);
  return {
    summary: visible.join(' · '),
    extraCount,
  };
}

function buildGroupDateSummary(
  edges: GraphEdgeRecord[],
  hasCurrent: boolean
): string {
  if (edges.length === 1) {
    return formatEdgeDates(edges[0]);
  }

  const exactDates = new Set<string>();
  const intervals: Array<{ start: number; end: number; open: boolean }> = [];
  const currentYear = new Date().getUTCFullYear();

  for (const e of edges) {
    const yf = extractYear(e.validFrom);
    const yt = extractYear(e.validThrough);
    if (e.validFrom) exactDates.add(e.validFrom);
    if (e.validThrough) exactDates.add(e.validThrough);
    if (yf && yt) {
      const a = Number(yf);
      const b = Number(yt);
      intervals.push({ start: Math.min(a, b), end: Math.max(a, b), open: Boolean(e.isCurrent && !e.validThrough) });
    } else if (yf) {
      const a = Number(yf);
      intervals.push({ start: a, end: e.isCurrent ? Math.max(currentYear, a) : a, open: Boolean(e.isCurrent) });
    } else if (yt) {
      const b = Number(yt);
      intervals.push({ start: b, end: b, open: false });
    }
  }

  if (intervals.length > 0) {
    intervals.sort((a, b) => a.start - b.start || a.end - b.end);
    const merged: Array<{ start: number; end: number; open: boolean }> = [intervals[0]];
    for (let i = 1; i < intervals.length; i++) {
      const prev = merged[merged.length - 1];
      const cur = intervals[i];
      if (cur.start <= prev.end + 1) {
        prev.end = Math.max(prev.end, cur.end);
        prev.open = prev.open || cur.open;
      } else {
        merged.push({ ...cur });
      }
    }
    if (merged.length > 1) {
      return merged
        .map((m) =>
          m.open
            ? `${m.start} to present`
            : m.start === m.end
              ? `${m.start}`
              : `${m.start}–${m.end}`
        )
        .join('; ');
    }
    const only = merged[0];
    if (only.open) return `${only.start} to present`;
    if (only.start !== only.end) return `${only.start} to ${only.end}`;
    if (exactDates.size === 1) {
      const onlyDate = Array.from(exactDates)[0];
      if (/^\d{4}-01-01$/.test(onlyDate)) return onlyDate.slice(0, 4);
      return onlyDate;
    }
    return `${only.start}`;
  }

  return hasCurrent ? 'Current' : 'Undated';
}

/**
 * Groups raw relationship edges by connected person or organization so repeated
 * filings, multi-year testimonies, or overlapping roles appear as one scannable
 * row with an expandable chronological breakdown.
 */
export function groupProfileRelationships(
  edges: GraphEdgeRecord[],
  selfIds: {
    dossierKey: string;
    graphNodeId?: string;
    canonicalId?: string;
    selfTitle?: string;
  }
): GroupedRelationship[] {
  if (edges.length === 0) return [];

  const selfIdSet = new Set(
    [selfIds.dossierKey, selfIds.graphNodeId, selfIds.canonicalId]
      .map((v) => v?.trim().toLowerCase())
      .filter((v): v is string => Boolean(v))
  );
  const selfTitleNorm = selfIds.selfTitle ? normalizeToken(selfIds.selfTitle) : '';

  type Bucket = {
    groupKey: string;
    counterpartId: string;
    counterpartLabel: string;
    counterpartKind: string;
    edges: Array<{ edge: GraphEdgeRecord; objectIsSelf: boolean }>;
  };

  const buckets = new Map<string, Bucket>();

  for (const edge of edges) {
    const objIdLower = edge.objectId.trim().toLowerCase();
    const subjIdLower = edge.subjectId.trim().toLowerCase();
    let objectIsSelf = selfIdSet.has(objIdLower);
    const subjectIsSelf = selfIdSet.has(subjIdLower);
    if (!objectIsSelf && !subjectIsSelf && selfTitleNorm) {
      const objTitleMatches = normalizeToken(edge.objectLabel) === selfTitleNorm;
      const subjTitleMatches = normalizeToken(edge.subjectLabel) === selfTitleNorm;
      if (objTitleMatches && !subjTitleMatches) {
        objectIsSelf = true;
      }
    }
    const counterpartId = (objectIsSelf ? edge.subjectId : edge.objectId).trim();
    const counterpartLabel = (
      objectIsSelf ? edge.subjectLabel : edge.objectLabel
    ).trim();
    const counterpartKind = (
      objectIsSelf ? edge.subjectKind : edge.objectKind
    ).toLowerCase();

    const groupKey =
      counterpartId || `${counterpartKind}:${normalizeToken(counterpartLabel)}`;

    const existing = buckets.get(groupKey);
    if (existing) {
      existing.counterpartLabel = pickPreferredCasing(
        existing.counterpartLabel,
        counterpartLabel
      );
      if (existing.counterpartKind === 'nomination' && counterpartKind !== 'nomination') {
        existing.counterpartKind = counterpartKind;
      }
      existing.edges.push({ edge, objectIsSelf });
    } else {
      buckets.set(groupKey, {
        groupKey,
        counterpartId,
        counterpartLabel,
        counterpartKind,
        edges: [{ edge, objectIsSelf }],
      });
    }
  }

  const grouped: GroupedRelationship[] = [];

  for (const bucket of buckets.values()) {
    const roleMap = new Map<string, GroupedRoleSummary>();
    const collapsedMap = new Map<string, CollapsedRelationshipEntry>();
    let hasCurrent = false;
    let conflictCount = 0;
    let latestDate = '';
    const allDetails: string[] = [];

    for (const { edge, objectIsSelf } of bucket.edges) {
      if (edge.isCurrent) hasCurrent = true;
      if (edge.conflict) conflictCount += 1;

      const { roleKey, roleLabel } = getEdgeRole(edge, objectIsSelf);
      const provenance = getRelationshipProvenance(edge.relationshipType);
      const roleEntry = roleMap.get(roleKey);
      if (roleEntry) {
        roleEntry.count += 1;
        if (edge.isCurrent) roleEntry.hasCurrent = true;
      } else {
        roleMap.set(roleKey, {
          roleKey,
          roleLabel,
          sourceLabel: provenance?.sourceLabel,
          reason: provenance?.reason,
          count: 1,
          hasCurrent: Boolean(edge.isCurrent),
        });
      }

      const sortDate = edge.validThrough || edge.validFrom || '';
      if (sortDate > latestDate) latestDate = sortDate;

      const rawDetail = (edge.roleDetail ?? '').trim();
      if (rawDetail) allDetails.push(rawDetail);

      const dateLabel = formatEdgeDates(edge);
      const detailNorm = normalizeToken(rawDetail);
      const entryKey = `${roleKey}|${dateLabel}|${detailNorm}`;
      const prevEntry = collapsedMap.get(entryKey);
      if (prevEntry) {
        prevEntry.count += 1;
        if (edge.isCurrent) prevEntry.isCurrent = true;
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
          detail: rawDetail || 'Recorded',
          count: 1,
          isCurrent: Boolean(edge.isCurrent),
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

    grouped.push({
      groupKey: bucket.groupKey,
      counterpartId: bucket.counterpartId,
      counterpartLabel: bucket.counterpartLabel,
      counterpartKind: bucket.counterpartKind,
      totalRecords: bucket.edges.length,
      roles,
      dateSummary: buildGroupDateSummary(bucket.edges.map((x) => x.edge), hasCurrent),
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
    if (b.latestDate !== a.latestDate) return b.latestDate.localeCompare(a.latestDate);
    if (b.totalRecords !== a.totalRecords) return b.totalRecords - a.totalRecords;
    return a.counterpartLabel.localeCompare(b.counterpartLabel);
  });
}
