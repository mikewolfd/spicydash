import type { EvidenceReceipt } from '../../types/spicyEntities.ts';
import { electionAmountOf } from '../../utils/entities/connectionDetail.ts';
import {
  formatEntityDateSpan,
  formatEntityEpisodeMeta,
  formatEntityRelLabel,
  formatEntitySource,
} from '../../utils/entities/format.ts';
import { StatusBadge } from '../ui/StatusBadge.tsx';
import { ConnectionBadges, ConnectionRow } from './ConnectionRow.tsx';

const EXCLUSION_TYPES = new Set(['excluded_by_agency', 'sam_exclusion', 'excluded_by', 'debarred_by']);

/** One connection, whichever list it is in. */
export interface ListedConnection {
  otherId: string;
  otherName: string;
  relationshipType: string;
  direction: 'outgoing' | 'incoming';
  validFrom: string | null;
  validThrough: string | null;
  isCurrent: boolean;
  assumedOpen: boolean;
  conflict: boolean;
  episodeCount: number | null;
  datePrecision: string | null;
  roleDetail?: string | null;
  assertedBy?: string | null;
}

export const connectionKey = (item: ListedConnection): string =>
  [item.relationshipType, item.direction, item.otherId, item.validFrom, item.validThrough, item.roleDetail].join('|');

/** Which records a list keeps when it does not have them all. Older files keep election amounts by name, so a larger one can be left out. */
export function describeCutList(items: readonly Pick<ListedConnection, 'roleDetail'>[]): string {
  const has = `This page has ${items.length.toLocaleString('en-US')} of them`;
  return items.some(({ roleDetail }) => electionAmountOf(roleDetail) >= 0)
    ? `${has}. Election amounts go from the largest to the smallest, and some large ones may be missing.`
    : `${has}, the first of each kind by name.`;
}

/** A connection in a list, with its dates and source. */
export function ListedConnectionRow({
  item,
  loadReceipts,
}: {
  item: ListedConnection;
  loadReceipts?: () => Promise<readonly EvidenceReceipt[]>;
}) {
  const isExpiredExclusion =
    EXCLUSION_TYPES.has(item.relationshipType.trim().toLowerCase()) &&
    !item.isCurrent &&
    Boolean(item.validThrough);
  const latestYear = Number((item.validThrough ?? item.validFrom ?? '').slice(0, 4));
  const isStaleEx21 =
    item.relationshipType === 'pudl_ex21_subsidiary_of' &&
    Number.isFinite(latestYear) &&
    latestYear > 0 &&
    latestYear < 2020;
  return (
    <ConnectionRow
      entityId={item.otherId}
      name={item.otherName}
      relation={formatEntityRelLabel(
        item.relationshipType,
        item.direction === 'outgoing' ? 'subject' : 'object',
        item.otherName
      )}
      // With a last date, the row says "Last reported", which is all that the records show.
      badges={
        <>
          {isExpiredExclusion && (
            <StatusBadge tone="neutral">Expired {item.validThrough}</StatusBadge>
          )}
          {isStaleEx21 && (
            <StatusBadge tone="warn">Pre-2020 Exhibit 21 ({latestYear})</StatusBadge>
          )}
          <ConnectionBadges assumedOpen={item.assumedOpen && !item.validThrough} conflict={item.conflict} />
        </>
      }
      meta={[
        // The periods are folded into one row, which keeps the role of one: a chair then would read as the chair now.
        !(item.relationshipType === 'committee_member' && (item.episodeCount ?? 1) > 1) && item.roleDetail,
        formatEntityDateSpan(item.validFrom, item.validThrough, item.isCurrent, item.datePrecision, item.assertedBy, item.assumedOpen),
        ...formatEntityEpisodeMeta({ episodeCount: item.episodeCount }),
        item.assertedBy && formatEntitySource(item.assertedBy),
      ]}
      loadReceipts={loadReceipts}
    />
  );
}
