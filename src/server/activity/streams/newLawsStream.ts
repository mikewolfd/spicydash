import type { LiveActivityItem } from '../../../types/entities.ts';
import { asString as str } from '../../../utils/civicPrimitives.ts';
import {
  clipActivityText,
  compareDescDate,
  parseStrictIsoDate,
  type ActivityStreamDefinition,
} from '../activityHelpers.ts';

const LAWS_SHOWN = 6;

/** Laws by the day they were approved. */
export function transformNewLawActivityRows(
  rows: Record<string, unknown>[],
  maxIsoDate?: string
): LiveActivityItem[] {
  const seen = new Set<string>();
  return rows
    .map((r) => ({
      billId: str(r.bill_id),
      title: str(r.title),
      number: str(r.law_number),
      kind: /priv/i.test(str(r.law_type)) ? 'Private law' : 'Public law',
      // The last step of an enacted bill is becoming law, so its date stands in for a missing one
      date: parseStrictIsoDate(r.approved_date, maxIsoDate) || parseStrictIsoDate(r.latest_action_date, maxIsoDate),
    }))
    .filter((r) => {
      if (!r.title || !r.date || !r.number || seen.has(r.number)) return false;
      seen.add(r.number);
      return true;
    })
    .sort((a, b) => compareDescDate(a.date, b.date))
    .slice(0, LAWS_SHOWN)
    .map((r) => ({
      id: `law-${r.number}`,
      date: r.date,
      branch: 'legislative' as const,
      stream: 'legislation' as const,
      title: clipActivityText(r.title, 112),
      entityName: `${r.kind} ${r.number}`,
      entitySubtitle: 'New law',
      outcome: 'Became law',
      tone: 'neutral' as const,
      plainDetail: `${r.kind} ${r.number}`,
      stafferCitation: `Pub. L. ${r.number} | ${r.date}`,
      ddkTable: 'laws',
      targetArchetype: r.billId ? ('bill-diff' as const) : undefined,
      targetKey: r.billId || undefined,
    }));
}

export const newLawsStream: ActivityStreamDefinition = {
  id: 'new-laws',
  sourceName: 'new laws',
  table: 'laws',
  columns: ['bill_id', 'title', 'law_number', 'law_type', 'approved_date', 'latest_action_date'],
  newestBy: 'latest_action_date',
  maxRows: 400,
  transform: transformNewLawActivityRows,
};
