import { asOptionalNumber, asString as s } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { directoryDestination } from '../../graph/graphIndexBuilders.ts';
import {
  fmtReportedUsd,
  NOT_REPORTED,
  reportedSortValues,
  type ExplorerMultiCatalogData,
  type ExplorerRow,
} from '../explorerCore.ts';

/**
 * USAspending's recipient levels. A parent's total already includes its subsidiaries
 * (level "C"), so those are left out: listing or adding both would count money twice.
 */
const RECIPIENT_LEVELS: Record<string, string> = {
  P: 'Parent, subsidiaries included',
  R: 'No parent on record',
};

const ROW_ID_PREFIX = 'recipient-';

/** One row per parent organization and per recipient without a parent, largest total first. */
export function transformAwardRecipientRows(raw: Record<string, unknown>[]): ExplorerRow[] {
  return raw
    .filter((r) => RECIPIENT_LEVELS[s(r.recipient_level)])
    .map((r) => ({ r, total: asOptionalNumber(r.total_award_amount) }))
    .sort((a, b) => (b.total ?? -Infinity) - (a.total ?? -Infinity))
    .map(({ r, total }) => {
      const level = RECIPIENT_LEVELS[s(r.recipient_level)];
      return {
        id: `${ROW_ID_PREFIX}${s(r.recipient_id)}`,
        _filterVal: level,
        cells: {
          recipient: s(r.name) ? normalizeDisplayName(s(r.name)) : 'Name not reported',
          level,
          uei: s(r.uei) || NOT_REPORTED,
          total: fmtReportedUsd(total),
        },
        sortValues: reportedSortValues({ total }),
      };
    });
}

/** Links a recipient to its organization record by exact UEI, and its total to USAspending. */
export function linkAwardRecipientRow(
  row: ExplorerRow,
  data: ExplorerMultiCatalogData
): ExplorerRow {
  const { uei, recipient } = row.cells;
  const orgId = data.orgIdByExternalId.get(uei.toLowerCase());
  const org = orgId ? data.orgMetaById.get(orgId) : undefined;
  const isSameUei = org?.uei?.toLowerCase() === uei.toLowerCase();
  const recipientId = row.id.slice(ROW_ID_PREFIX.length);
  return {
    ...row,
    ...(org && isSameUei
      ? { cellDestinations: { recipient: directoryDestination(data, org.orgId) } }
      : {}),
    ...(recipientId
      ? {
          cellHrefs: {
            total: {
              url: `https://www.usaspending.gov/recipient/${encodeURIComponent(recipientId)}/latest`,
              label: `See awards to ${recipient} on USAspending.gov`,
              external: true,
            },
          },
        }
      : {}),
  };
}

/** Says what the list covers and what it adds up to, without counting any award twice. */
export function describeAwardRecipients(rows: ExplorerRow[]): string {
  const total = rows.reduce((sum, r) => sum + (asOptionalNumber(r.sortValues?.total) ?? 0), 0);
  return `Who received the most federal award money over the trailing 12 months, from all agencies. The list adds up to ${formatUsdCompact(total)} in contracts, grants, loans and other assistance.`;
}

export function describeRecipientScope(catalogDate: string): string {
  return `USAspending totals for the trailing 12 months, as listed in our ${catalogDate} data. Subsidiaries are counted under their parent and are not listed on their own. An organization can have two rows: one as a parent, and one for awards that name no parent.`;
}
