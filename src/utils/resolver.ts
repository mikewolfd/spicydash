import {
  CivicRecord,
  InsightDashboard,
  TopicLens,
} from '../types/civic';
import { searchCivicRecords } from './search';

export interface QueryIntent {
  kind:
    | 'zip'
    | 'district'
    | 'bioguide'
    | 'fec_committee'
    | 'fec_candidate'
    | 'rin'
    | 'docket'
    | 'ein'
    | 'npi'
    | 'bill'
    | 'uei'
    | 'cik'
    | 'general';
  label: string;
  normalized: string;
}

export type UniversalSuggestion =
  | {
      kind: 'record';
      id: string;
      title: string;
      subtitle: string;
      categoryLabel: string;
      matchHint: string;
      score: number;
      record: CivicRecord;
    }
  | {
      kind: 'insight';
      id: string;
      title: string;
      subtitle: string;
      categoryLabel: string;
      matchHint: string;
      score: number;
      insight: InsightDashboard;
    }
  | {
      kind: 'topic';
      id: string;
      title: string;
      subtitle: string;
      categoryLabel: string;
      matchHint: string;
      score: number;
      topic: TopicLens;
    };

export function detectQueryIntent(rawQuery: string): QueryIntent {
  const q = rawQuery.trim();
  const upper = q.toUpperCase();

  if (/^\d{5}(-\d{4})?$/.test(q)) {
    return { kind: 'zip', label: 'ZIP Code', normalized: q.slice(0, 5) };
  }
  if (/^[A-Z]{2}-\d{1,2}$/.test(upper)) {
    return { kind: 'district', label: 'Congressional District', normalized: upper };
  }
  if (/^(RIN\s*)?\d{4}-[A-Z]{2}\d{2}$/.test(upper)) {
    return {
      kind: 'rin',
      label: 'Official ID (RIN)',
      normalized: upper.replace(/^RIN\s*/, ''),
    };
  }
  if (/^[A-Z]{2,6}(-[A-Z0-9]{1,8}){0,3}-\d{4}-\d{3,6}$/.test(upper)) {
    return { kind: 'docket', label: 'Agency Docket ID', normalized: upper };
  }
  if (/^C\d{8}$/.test(upper)) {
    return { kind: 'fec_committee', label: 'FEC Committee ID', normalized: upper };
  }
  if (/^[HSP]\d[A-Z]{2}\d{5}$/.test(upper)) {
    return { kind: 'fec_candidate', label: 'FEC Candidate ID', normalized: upper };
  }
  if (/^[A-Z]\d{6}$/.test(upper)) {
    return { kind: 'bioguide', label: 'Bioguide ID', normalized: upper };
  }
  if (/^\d{2}-\d{7}$/.test(q)) {
    return { kind: 'ein', label: 'IRS EIN', normalized: q };
  }
  if (/^\d{10}$/.test(q)) {
    return { kind: 'npi', label: 'Medicare NPI', normalized: q };
  }
  if (/^(H\.?R\.?|S\.?|H\.?J\.?RES\.?|S\.?J\.?RES\.?)\s*\d+$/i.test(q)) {
    return { kind: 'bill', label: 'Bill Number', normalized: upper };
  }
  if (/^CIK\s*\d{4,10}$/i.test(q)) {
    return { kind: 'cik', label: 'SEC CIK', normalized: upper };
  }
  if (/^[A-Z0-9]{12}$/.test(upper) && /[A-Z]/.test(upper) && /\d/.test(upper)) {
    return { kind: 'uei', label: 'SAM UEI', normalized: upper };
  }

  return { kind: 'general', label: 'Search', normalized: q.toLowerCase() };
}

export function getUniversalSuggestions(
  rawQuery: string,
  records: CivicRecord[],
  insights: InsightDashboard[],
  topics: TopicLens[],
  limit = 7
): UniversalSuggestion[] {
  const q = rawQuery.trim();
  if (!q) return [];

  const lower = q.toLowerCase();
  const intent = detectQueryIntent(q);
  const out: UniversalSuggestion[] = [];

  // 1. Entity records (including ZIP codes, official IDs, names, aliases)
  const recordHits = searchCivicRecords(q, records, 'all');
  for (const hit of recordHits) {
    let score = hit.score;
    let matchHint = hit.matchedIn[0] || hit.record.kind;

    if (
      intent.kind === 'zip' &&
      hit.record.zipCodes?.includes(intent.normalized)
    ) {
      score += 180;
      matchHint = `ZIP ${intent.normalized}`;
    } else if (intent.kind !== 'general' && hit.matchedIn.includes('Official ID')) {
      score += 40;
      matchHint = intent.label;
    }

    out.push({
      kind: 'record',
      id: `rec:${hit.record.id}`,
      title: hit.record.name,
      subtitle: hit.record.subtitle,
      categoryLabel: hit.record.kind,
      matchHint,
      score,
      record: hit.record,
    });
  }

  // 2. Topic Lenses (attribute concepts)
  for (const topic of topics) {
    let score = 0;
    const tName = topic.name.toLowerCase();
    if (tName === lower) score = 155;
    else if (topic.keywords.some((k) => k.toLowerCase() === lower)) score = 145;
    else if (tName.includes(lower)) score = 95;
    else if (topic.keywords.some((k) => k.toLowerCase().includes(lower) || lower.includes(k.toLowerCase()))) {
      score = 72;
    }

    if (score > 0) {
      out.push({
        kind: 'topic',
        id: `topic:${topic.id}`,
        title: `Topic: ${topic.name}`,
        subtitle: topic.subtitle,
        categoryLabel: 'Policy Topic',
        matchHint: 'Cross-Branch Topic',
        score,
        topic,
      });
    }
  }

  // 3. Insight Dashboards
  for (const ins of insights) {
    let score = 0;
    const iTitle = ins.title.toLowerCase();
    const iHead = ins.cardHeadline.toLowerCase();
    if (iTitle.includes(lower) || iHead.includes(lower)) {
      score = 88;
    } else if (
      ins.searchKeywords.some(
        (kw) => kw.toLowerCase().includes(lower) || lower.includes(kw.toLowerCase())
      )
    ) {
      score = 64;
    }

    if (score > 0) {
      out.push({
        kind: 'insight',
        id: `insight:${ins.id}`,
        title: ins.title,
        subtitle: ins.cardHeadline,
        categoryLabel: 'High-Level Insight',
        matchHint: 'Insight Dashboard',
        score,
        insight: ins,
      });
    }
  }

  return out
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.title.localeCompare(b.title);
    })
    .slice(0, limit);
}
