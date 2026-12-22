import type { LiveActivityItem } from '../../../types/entities.ts';
import { asString as str } from '../../../utils/civicPrimitives.ts';
import {
  clipActivityText,
  compareDescDate,
  isHttpUrl,
  parseStrictIsoDate,
  type ActivityStreamDefinition,
} from '../activityHelpers.ts';

export function transformSenateDisclosureActivityRows(
  rows: Record<string, unknown>[],
  maxIsoDate?: string
): LiveActivityItem[] {
  const valid = rows
    .map((r) => ({
      reportId: str(r.report_id),
      rowNum: str(r.row_number),
      sourceUrl: str(r.source_url),
      date: parseStrictIsoDate(r.transaction_date, maxIsoDate),
      asset: str(r.asset_name),
      ticker: str(r.ticker),
      txType: str(r.transaction_type, 'Transaction'),
      amount: str(r.amount_raw),
      owner: str(r.owner),
    }))
    .filter((r) => r.asset && r.date)
    .sort((a, b) => compareDescDate(a.date, b.date));

  const items: LiveActivityItem[] = [];
  const seenTx = new Set<string>();
  let added = 0;
  for (const r of valid) {
    if (added >= 5) break;
    const stableId = r.reportId ? `${r.reportId}:${r.rowNum || added}` : '';
    if (stableId) {
      if (seenTx.has(stableId)) continue;
      seenTx.add(stableId);
    }
    const tickerLabel = r.ticker && r.ticker !== '--' ? ` (${r.ticker})` : '';
    const detailParts = [
      r.txType,
      r.amount,
      r.owner ? `Owner: ${r.owner}` : '',
    ].filter(Boolean);
    items.push({
      id: `senate-tx-${stableId || `${r.date}-${added}`}`,
      date: r.date,
      branch: 'money',
      stream: 'money',
      title: `${clipActivityText(r.asset, 84)}${tickerLabel}`,
      entityName: 'Senate financial disclosures',
      entitySubtitle: r.txType,
      outcome: r.amount,
      tone: 'neutral',
      plainDetail: detailParts.join(' · '),
      stafferCitation: `STOCK Act PTR | ${r.txType} | ${r.amount}`,
      ddkTable: 'senate_disclosure_transactions',
      targetInsightId: 'official-financial-disclosures',
      externalUrl: isHttpUrl(r.sourceUrl) ? r.sourceUrl : undefined,
      externalLabel: isHttpUrl(r.sourceUrl)
        ? 'Senate eFD · access notice first'
        : undefined,
    });
    added++;
  }
  return items;
}

export const senateDisclosuresStream: ActivityStreamDefinition = {
  id: 'senate-disclosures',
  table: 'senate_disclosure_transactions',
  columns: [
    'report_id',
    'row_number',
    'source_url',
    'transaction_date',
    'owner',
    'ticker',
    'asset_name',
    'transaction_type',
    'amount_raw',
  ],
  maxRows: 1500,
  fromHead: true,
  transform: transformSenateDisclosureActivityRows,
};
