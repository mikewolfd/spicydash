import type { LiveActivityItem } from '../../../types/entities.ts';
import { asString as str } from '../../../utils/civicPrimitives.ts';
import { parseExecutiveOrderRenditions } from '../../../utils/officialUrlComposer.ts';
import {
  clipActivityText,
  compareDescDate,
  parseStrictIsoDate,
  type ActivityStreamDefinition,
} from '../activityHelpers.ts';

export function transformExecutiveOrderActivityRows(
  rows: Record<string, unknown>[],
  maxIsoDate?: string
): LiveActivityItem[] {
  const valid = rows
    .map((r) => ({
      num: str(r.executive_order_number),
      docNum: str(r.document_number),
      title: str(r.title),
      date: parseStrictIsoDate(r.signing_date, maxIsoDate),
      president: str(r.president_name),
      renditionsJson: r.offered_renditions_json,
    }))
    .filter((r) => r.title && r.date)
    .sort((a, b) => compareDescDate(a.date, b.date));

  const items: LiveActivityItem[] = [];
  const seenEo = new Set<string>();
  let added = 0;
  for (const r of valid) {
    if (added >= 5) break;
    const stableId = r.docNum || r.num;
    if (stableId) {
      if (seenEo.has(stableId)) continue;
      seenEo.add(stableId);
    }
    const links = parseExecutiveOrderRenditions(
      r.renditionsJson,
      r.docNum,
      r.num
    );
    const detailParts = [
      r.president,
      r.docNum ? `Federal Register document ${r.docNum}` : '',
    ].filter(Boolean);
    items.push({
      id: `eo-${stableId || `${r.date}-${added}`}`,
      date: r.date,
      branch: 'executive',
      stream: 'rulemaking',
      title: r.num
        ? `Executive Order ${r.num}: ${clipActivityText(r.title, 90)}`
        : clipActivityText(r.title, 108),
      entityName: r.num
        ? `Executive Order ${r.num}`
        : r.president || 'Executive Office of the President',
      entitySubtitle: r.president || 'Presidential directive',
      outcome: 'Signed order',
      tone: 'neutral',
      plainDetail: detailParts.join(' · '),
      stafferCitation: `EO ${r.num || 'N/A'} | FR Doc ${r.docNum || 'N/A'} | Signed ${r.date}`,
      ddkTable: 'executive_order_observations',
      targetInsightId: 'executive-orders-and-statements',
      targetArchetype: 'executive-order',
      targetKey: r.num || r.docNum || r.title,
      externalUrl: links.htmlUrl,
      externalLabel: 'FederalRegister.gov',
    });
    added++;
  }
  return items;
}

export const executiveOrdersStream: ActivityStreamDefinition = {
  id: 'executive-orders',
  sourceName: 'executive orders',
  table: 'executive_order_observations',
  columns: [
    'executive_order_number',
    'document_number',
    'signing_date',
    'title',
    'president_name',
    'offered_renditions_json',
  ],
  newestBy: 'signing_date',
  maxRows: 2000,
  hardCap: 2000,
  transform: transformExecutiveOrderActivityRows,
};
