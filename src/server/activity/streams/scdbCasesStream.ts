import type { LiveActivityItem } from '../../../types/entities.ts';
import {
  asNumber as num,
  asString as str,
} from '../../../utils/civicPrimitives.ts';
import {
  clipActivityText,
  compareDescDate,
  parseStrictIsoDate,
  type ActivityStreamDefinition,
} from '../activityHelpers.ts';

export function transformScdbCaseActivityRows(
  rows: Record<string, unknown>[],
  maxIsoDate?: string
): LiveActivityItem[] {
  const valid = rows
    .map((r) => ({
      caseId: str(r.case_id),
      caseName: str(r.case_name),
      date: parseStrictIsoDate(r.date_decision, maxIsoDate),
      term: str(r.term),
      maj: num(r.maj_votes),
      min: num(r.min_votes),
      usCite: str(r.us_cite),
    }))
    .filter((r) => r.caseName && r.date)
    .sort((a, b) => compareDescDate(a.date, b.date));

  const items: LiveActivityItem[] = [];
  const seenCases = new Set<string>();
  let added = 0;
  for (const r of valid) {
    if (added >= 4) break;
    if (r.caseId) {
      if (seenCases.has(r.caseId)) continue;
      seenCases.add(r.caseId);
    }
    const voteLabel = r.maj > 0 ? `${r.maj}-${r.min} vote` : '';
    const detailParts = [
      'U.S. Supreme Court',
      r.term ? `OT ${r.term}` : '',
      voteLabel,
      r.usCite,
    ].filter(Boolean);
    items.push({
      id: `scdb-${r.caseId || `${r.date}-${added}`}`,
      date: r.date,
      branch: 'judicial',
      stream: 'courts',
      title: clipActivityText(r.caseName, 108),
      entityName: 'U.S. Supreme Court',
      entitySubtitle: r.term ? `OT ${r.term}` : 'Supreme Court',
      outcome: voteLabel,
      tone: r.min >= 3 ? 'caution' : 'neutral',
      plainDetail: detailParts.join(' · '),
      stafferCitation: `SCDB ${r.caseId || ''} | Term ${r.term} | ${voteLabel}`,
      ddkTable: 'scdb_cases',
      targetInsightId: 'insight-judiciary-precedent',
    });
    added++;
  }
  return items;
}

export const scdbCasesStream: ActivityStreamDefinition = {
  id: 'scdb-cases',
  table: 'scdb_cases',
  columns: [
    'case_id',
    'term',
    'case_name',
    'date_decision',
    'maj_votes',
    'min_votes',
    'us_cite',
  ],
  maxRows: 400,
  transform: transformScdbCaseActivityRows,
};
