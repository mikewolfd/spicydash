import {
  BranchFilter,
  BranchKey,
  CivicRecord,
  CrossBranchLink,
  SearchHit,
  TimelineEvent,
} from '../types/civic';

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s.-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function searchCivicRecords(
  rawQuery: string,
  records: CivicRecord[],
  branch: BranchFilter = 'all'
): SearchHit[] {
  const scoped =
    branch === 'all' ? records : records.filter((r) => r.branch === branch);

  const normalized = normalize(rawQuery);
  if (!normalized) {
    return scoped.map((record) => ({ record, score: 1, matchedIn: [] }));
  }

  const tokens = normalized.split(' ').filter((t) => t.length >= 2);
  const effectiveTokens = tokens.length > 0 ? tokens : [normalized];

  const hits: SearchHit[] = [];

  for (const record of scoped) {
    let score = 0;
    const matched = new Set<string>();

    const name = normalize(record.name);
    const subtitle = normalize(record.subtitle);
    const uid = normalize(record.entityUid);
    const jurisdiction = normalize(record.jurisdiction);
    const plain = normalize(`${record.plainSummary} ${record.whyItMatters}`);
    const aliases = normalize(
      [
        ...record.searchAliases,
        ...(record.zipCodes || []),
        ...(record.topics || []),
      ].join(' ')
    );
    const idText = normalize(
      record.identifiers.map((i) => `${i.label} ${i.value}`).join(' ')
    );
    const ddkText = normalize(
      record.ddkTables.map((t) => `${t.tableName} ${t.plainRole}`).join(' ')
    );
    const eventsText = normalize(
      record.events.map((e) => `${e.title} ${e.plainDetail} ${e.stafferCitation}`).join(' ')
    );

    if (name === normalized || uid === normalized) {
      score += 140;
      matched.add('Name');
    } else if (name.includes(normalized)) {
      score += 90;
      matched.add('Name');
    }

    if (record.zipCodes?.some((z) => z === normalized)) {
      score += 150;
      matched.add('ZIP / District');
    }

    if (idText.includes(normalized) && normalized.length >= 3) {
      score += 80;
      matched.add('Official ID');
    }

    let matchedTokenCount = 0;
    for (const token of effectiveTokens) {
      let tokenHit = false;
      if (name.includes(token)) {
        score += 36;
        matched.add('Name');
        tokenHit = true;
      }
      if (idText.includes(token) || uid.includes(token)) {
        score += 30;
        matched.add('Official ID');
        tokenHit = true;
      }
      if (aliases.includes(token)) {
        score += 24;
        matched.add('Topic');
        tokenHit = true;
      }
      if (subtitle.includes(token) || jurisdiction.includes(token)) {
        score += 16;
        matched.add('Role');
        tokenHit = true;
      }
      if (ddkText.includes(token)) {
        score += 14;
        matched.add('Data Catalog');
        tokenHit = true;
      }
      if (plain.includes(token)) {
        score += 12;
        matched.add('Summary');
        tokenHit = true;
      }
      if (eventsText.includes(token)) {
        score += 8;
        matched.add('Public Actions');
        tokenHit = true;
      }
      if (tokenHit) matchedTokenCount += 1;
    }

    if (effectiveTokens.length > 1 && matchedTokenCount === effectiveTokens.length) {
      score += 25;
    }

    if (score > 0) {
      hits.push({
        record,
        score,
        matchedIn: Array.from(matched).slice(0, 3),
      });
    }
  }

  return hits.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.record.name.localeCompare(b.record.name);
  });
}

export function getAutocompleteSuggestions(
  rawQuery: string,
  records: CivicRecord[],
  limit = 5
): CivicRecord[] {
  if (!rawQuery.trim()) return [];
  return searchCivicRecords(rawQuery, records, 'all')
    .slice(0, limit)
    .map((h) => h.record);
}

export function countByBranch(records: CivicRecord[]): Record<BranchFilter, number> {
  const counts: Record<BranchFilter, number> = {
    all: records.length,
    legislative: 0,
    executive: 0,
    judicial: 0,
    money: 0,
  };
  for (const r of records) {
    counts[r.branch] += 1;
  }
  return counts;
}

export interface ResolvedCrossLink {
  link: CrossBranchLink;
  target: CivicRecord;
}

export function resolveCrossBranchLinks(
  record: CivicRecord,
  allRecords: CivicRecord[]
): ResolvedCrossLink[] {
  const byId = new Map(allRecords.map((r) => [r.id, r]));
  const out: ResolvedCrossLink[] = [];
  for (const link of record.links) {
    const target = byId.get(link.targetId);
    if (target) {
      out.push({ link, target });
    }
  }
  return out;
}

export function filterTimelineEvents(
  events: TimelineEvent[],
  branch: BranchFilter
): TimelineEvent[] {
  if (branch === 'all') return events;
  return events.filter((e) => e.branch === branch);
}

export function countLinksByBranch(
  record: CivicRecord
): Record<BranchKey, number> {
  const counts: Record<BranchKey, number> = {
    legislative: 0,
    executive: 0,
    judicial: 0,
    money: 0,
  };
  for (const link of record.links) {
    counts[link.branch] += 1;
  }
  return counts;
}
