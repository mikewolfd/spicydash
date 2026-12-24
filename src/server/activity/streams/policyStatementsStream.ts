import type { LiveActivityItem } from '../../../types/entities.ts';
import { asString as str, billWithCongress, formatOrdinal } from '../../../utils/civicPrimitives.ts';
import { groupRows } from '../../dossiers/dossierHelpers.ts';
import {
  formatAdministrationTag,
} from '../../../utils/civicLabelFormatters.ts';
import {
  clipActivityText,
  compareDescDate,
  isHttpUrl,
  parseStrictIsoDate,
  type ActivityStreamDefinition,
} from '../activityHelpers.ts';

export function transformPolicyStatementActivityRows(
  rows: Record<string, unknown>[],
  maxIsoDate?: string,
  billLinks: Record<string, unknown>[] = []
): LiveActivityItem[] {
  const billsOf = groupRows(billLinks, (link) => [str(link.statement_id)]);
  const valid = rows
    .map((r) => ({
      statementId: str(r.statement_id),
      title: str(r.document_title),
      admin: str(r.administration),
      congress: str(r.congress),
      date: parseStrictIsoDate(r.date_issued, maxIsoDate),
      pdfUrl: str(r.archived_pdf_url),
    }))
    .filter((r) => r.title && r.date)
    .sort((a, b) => compareDescDate(a.date, b.date));

  const items: LiveActivityItem[] = [];
  const seenSap = new Set<string>();
  let added = 0;
  for (const r of valid) {
    if (added >= 6) break;
    if (r.statementId) {
      if (seenSap.has(r.statementId)) continue;
      seenSap.add(r.statementId);
    }
    const cleanAdmin = formatAdministrationTag(r.admin);
    const cleanTitle = r.title
      .replace(/\s*\([A-Z][a-z]+\s+\d{1,2},\s*\d{4}\)\s*$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    const detailParts = [
      'White House statement on a bill',
      cleanAdmin,
      r.congress ? `${formatOrdinal(r.congress)} Congress` : '',
    ].filter(Boolean);
    // A statement on several bills is about none of them alone
    const bills = new Set(billsOf.get(r.statementId)?.map((link) => str(link.bill_id)).filter(Boolean));
    const [billId] = bills.size === 1 ? bills : [];
    items.push({
      id: `sap-${r.statementId || `${r.date}-${added}`}`,
      date: r.date,
      branch: 'executive',
      stream: 'legislation',
      title: clipActivityText(cleanTitle, 112),
      entityName: cleanAdmin,
      entitySubtitle: 'White House statement on a bill',
      // The source lists the bill and the document, not whether it supports or opposes.
      outcome: '',
      tone: 'neutral',
      plainDetail: detailParts.join(' · '),
      stafferCitation: `SAP | ${cleanAdmin} | ${r.congress ? `${formatOrdinal(r.congress)} Congress` : 'Congress'} | ${r.date}`,
      ddkTable: 'administration_policy_statements',
      targetInsightId: 'executive-orders-and-statements',
      ...(billId ? { relatedRecord: { archetype: 'bill-diff' as const, key: billId, label: billWithCongress(billId) } } : {}),
      externalUrl: isHttpUrl(r.pdfUrl) ? r.pdfUrl : undefined,
      externalLabel: isHttpUrl(r.pdfUrl) ? 'Source PDF' : undefined,
    });
    added++;
  }
  return items;
}

export const policyStatementsStream: ActivityStreamDefinition = {
  id: 'policy-statements',
  sourceName: 'White House statements on bills',
  table: 'administration_policy_statements',
  columns: [
    'statement_id',
    'administration',
    'congress',
    'document_title',
    'date_issued',
    'archived_pdf_url',
  ],
  newestBy: 'date_issued',
  related: { table: 'administration_policy_bill_links', columns: ['statement_id', 'bill_id'] },
  maxRows: 10_000,
  hardCap: 10_000,
  transform: transformPolicyStatementActivityRows,
};
