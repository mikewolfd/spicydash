import type { EvidenceReceipt } from '../../types/spicyEntities.ts';
import {
  formatEntityDateSpan,
  formatEntityEpisodeMeta,
  formatEntityRelLabel,
  formatEntitySource,
} from '../../utils/entities/format.ts';
import { ConnectionBadges, ConnectionRow } from './ConnectionRow.tsx';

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

/** A connection in a list, with its dates and source. */
export function ListedConnectionRow({
  item,
  loadReceipts,
}: {
  item: ListedConnection;
  loadReceipts?: () => Promise<readonly EvidenceReceipt[]>;
}) {
  return (
    <ConnectionRow
      entityId={item.otherId}
      name={item.otherName}
      relation={formatEntityRelLabel(item.relationshipType, item.direction === 'outgoing' ? 'subject' : 'object')}
      // With a last date, the row says "Last reported", which is all that the records show.
      badges={<ConnectionBadges assumedOpen={item.assumedOpen && !item.validThrough} conflict={item.conflict} />}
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
