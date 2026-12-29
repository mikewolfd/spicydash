import type { LiveActivityItem } from '../../../types/entities.ts';
import {
  asNumber as num,
  asString as str,
} from '../../../utils/civicPrimitives.ts';
import { normalizeCaseName } from '../../../utils/displayNormalization.ts';
import {
  clipActivityText,
  compareDescDate,
  parseStrictIsoDate,
  type ActivityStreamDefinition,
} from '../activityHelpers.ts';

/** SCDB party_winning: 1 = the petitioning side won, 0 = it lost, 2 = unclear. */
function describeWinner(raw: unknown): string {
  const code = str(raw);
  if (code === '1') return 'The side that brought the case to the Court won';
  if (code === '0') return 'The side that brought the case to the Court lost';
  return '';
}

export function transformScdbCaseActivityRows(
  rows: Record<string, unknown>[],
  maxIsoDate?: string
): LiveActivityItem[] {
  const valid = rows
    .map((r) => ({
      caseId: str(r.case_id),
      caseName: normalizeCaseName(str(r.case_name), 'people'),
      date: parseStrictIsoDate(r.date_decision, maxIsoDate),
      term: str(r.term),
      maj: num(r.maj_votes),
      min: num(r.min_votes),
      usCite: str(r.us_cite),
      winner: describeWinner(r.party_winning),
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
    const termLabel = r.term ? `${r.term} term` : '';
    const detailParts = [
      'U.S. Supreme Court',
      termLabel,
      voteLabel,
      r.winner,
      r.usCite,
    ].filter(Boolean);
    items.push({
      id: `scdb-${r.caseId || `${r.date}-${added}`}`,
      date: r.date,
      branch: 'judicial',
      stream: 'courts',
      title: clipActivityText(r.caseName, 108),
      entityName: 'U.S. Supreme Court',
      entitySubtitle: termLabel || 'Supreme Court',
      outcome: voteLabel,
      tone: r.min >= 3 ? 'caution' : 'neutral',
      plainDetail: detailParts.join(' · '),
      stafferCitation: `SCDB ${r.caseId || ''} | Term ${r.term} | ${voteLabel}`,
      ddkTable: 'scdb_cases',
      targetInsightId: 'supreme-court-cases',
      targetArchetype: r.caseId ? 'court-case' : undefined,
      targetKey: r.caseId || undefined,
    });
    added++;
  }
  return items;
}

export const scdbCasesStream: ActivityStreamDefinition = {
  id: 'scdb-cases',
  sourceName: 'Supreme Court decisions',
  table: 'scdb_cases',
  columns: [
    'case_id',
    'term',
    'case_name',
    'date_decision',
    'maj_votes',
    'min_votes',
    'us_cite',
    'party_winning',
  ],
  newestBy: 'date_decision',
  maxRows: 400,
  transform: transformScdbCaseActivityRows,
};
