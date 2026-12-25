import type { LiveActivityItem } from '../../../types/entities.ts';
import { asString as str } from '../../../utils/civicPrimitives.ts';
import {
  formatCourtName,
  formatNatureOfSuit,
} from '../../../utils/civicLabelFormatters.ts';
import { normalizeCaseName } from '../../../utils/displayNormalization.ts';
import { isOrganizationParty } from '../../../utils/organizationNames.ts';
import {
  clipActivityText,
  compareDescDate,
  parseStrictIsoDate,
  type ActivityStreamDefinition,
} from '../activityHelpers.ts';

/** CourtListener finds a docket by its number; the last part is a readable name. */
function composeDocketUrl(docketId: string, caseName: string): string {
  const slug =
    caseName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 75) || 'case';
  return `https://www.courtlistener.com/docket/${encodeURIComponent(docketId)}/${slug}/`;
}

/**
 * Many who sue an agency are private people, often over their own immigration or benefits case.
 * The feed puts names in front of every visitor, so it names only cases that an organization brought.
 */
function isBroughtByOrganization(caseName: string): boolean {
  const [plaintiff, ...defendants] = caseName.split(' v. ');
  if (!isOrganizationParty(plaintiff)) return false;
  return !/^united states\b/i.test(plaintiff) || defendants.every(isOrganizationParty);
}

export function transformCourtDocketActivityRows(
  rows: Record<string, unknown>[],
  maxIsoDate?: string
): LiveActivityItem[] {
  const valid = rows
    .map((r) => ({
      docketId: str(r.cl_docket_id),
      caseName: normalizeCaseName(str(r.case_name)),
      court: formatCourtName(str(r.court)),
      docket: str(r.docket_number),
      date: parseStrictIsoDate(r.date_filed, maxIsoDate),
      suit: str(r.nature_of_suit),
    }))
    .filter((r) => r.date && isBroughtByOrganization(r.caseName))
    .sort((a, b) => compareDescDate(a.date, b.date));

  const items: LiveActivityItem[] = [];
  const seenDockets = new Set<string>();
  for (const r of valid) {
    if (items.length >= 6) break;
    const stableId = r.docketId || `${r.date}-${r.court}-${r.docket || r.caseName}`;
    if (seenDockets.has(stableId)) continue;
    seenDockets.add(stableId);
    const suitLabel = r.suit ? formatNatureOfSuit(r.suit) : '';
    const detailParts = [
      r.court,
      r.docket ? `Docket ${r.docket}` : '',
      suitLabel,
    ].filter(Boolean);
    items.push({
      id: `docket-${stableId}`,
      date: r.date,
      branch: 'judicial',
      stream: 'courts',
      title: clipActivityText(r.caseName, 108),
      entityName: r.court,
      entitySubtitle: suitLabel || 'Federal court docket',
      outcome: '',
      tone: 'neutral',
      plainDetail: detailParts.join(' · '),
      stafferCitation: `Court: ${r.court} | Docket ${r.docket || 'N/A'} | Filed ${r.date}`,
      ddkTable: 'court_dockets',
      targetInsightId: 'agency-court-challenges',
      targetArchetype: r.docketId ? 'agency-lawsuit' : undefined,
      targetKey: r.docketId || undefined,
      externalUrl: r.docketId ? composeDocketUrl(r.docketId, r.caseName) : undefined,
      externalLabel: r.docketId ? 'CourtListener' : undefined,
    });
  }
  return items;
}

export const courtDocketsStream: ActivityStreamDefinition = {
  id: 'court-dockets',
  sourceName: 'court cases about agency decisions',
  table: 'court_dockets',
  columns: [
    'cl_docket_id',
    'case_name',
    'court',
    'docket_number',
    'date_filed',
    'nature_of_suit',
  ],
  newestBy: 'date_filed',
  maxRows: 500,
  transform: transformCourtDocketActivityRows,
};
