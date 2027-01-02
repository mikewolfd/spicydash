/** The connections of a record that its main list leaves out, such as grants, lobbying and subsidiaries. */
import { DIRECTORY_LINK_TYPES, isStateCommitteeSeat, RELATIONSHIP_LISTS, relationshipGroupOf } from '../../data/connectionGroups.ts';
import type { DossierList, RelationshipList } from '../../types/spicyEntities.ts';
import { electionAmountOf } from './connectionDetail.ts';
import { listOfConnection } from './connectionLists.ts';
import {
  ASSUMED_OPEN,
  CONFLICT,
  CURRENT,
  loadFiledEntity,
  type FiledConnection,
  type FiledConnectionGroup,
  type FiledEntity,
} from './connectionFiles.ts';

export interface MoreConnection extends Omit<FiledConnection, 'state' | 'detail'> {
  relationshipType: string;
  direction: FiledConnectionGroup['direction'];
  isCurrent: boolean;
  assumedOpen: boolean;
  conflict: boolean;
  roleDetail: string | null;
}

export interface MoreConnectionList {
  list: RelationshipList;
  /** All records there are. `items` holds only the first ones of each kind, and a repeated one once. */
  total: number;
  items: MoreConnection[];
  /** The records that were read hold the same words more than once. */
  hasRepeats: boolean;
}

/** Dollar spend extracted from lobbying summary notes ("3 lobbying filings in 2025 reporting $1,200,000 in all"). */
export function lobbyingAmountOf(detail: string | null | undefined): number {
  if (!detail) return -1;
  const match = /\breporting \$([\d,]+)/i.exec(detail);
  return match ? Number(match[1].replaceAll(',', '')) : -1;
}

/** Current ties first, then election/lobbying amounts, then what has ended. */
export const standingRank = ({ roleDetail, isCurrent }: { roleDetail?: string | null; isCurrent: boolean }): number =>
  electionAmountOf(roleDetail) >= 0 ? 1 : isCurrent ? 0 : 2;

/** The same company as both owner and subsidiary: one of the two is wrong, and the records do not say which. */
function markDisputedOwners(items: MoreConnection[]): void {
  const period = ({ otherId, isCurrent }: MoreConnection): string => `${otherId}|${isCurrent}`;
  const tiesIn = (list: DossierList) => items.filter((item) => listOfConnection(item.relationshipType, item.direction) === list);
  const owners = tiesIn('parents');
  const owned = tiesIn('subsidiaries');
  const inBoth = new Set(owned.map(period).filter((key) => owners.some((item) => period(item) === key)));
  for (const item of [...owners, ...owned]) if (inBoth.has(period(item))) item.conflict = true;
}

export function listMoreConnections(entity: FiledEntity | undefined): MoreConnectionList[] {
  const lists = new Map<RelationshipList, MoreConnectionList>();
  for (const { type, direction, counts, rows: filed } of entity?.groups ?? []) {
    const rows = DIRECTORY_LINK_TYPES.has(type) ? filed.filter((row) => isStateCommitteeSeat(type, row.assertedBy)) : filed;
    if (rows.length === 0) continue;
    const list = relationshipGroupOf(type)?.id ?? 'other';
    const known = lists.get(list) ?? { list, total: 0, items: [], hasRepeats: false };
    // The file counts a kind as a whole, so where seats in Congress are taken out, the rest are counted here.
    known.total += rows.length < filed.length ? rows.length : counts.reduce((sum, count) => sum + count, 0);
    for (const { state, detail, ...said } of rows) {
      known.items.push({
        ...said,
        relationshipType: type,
        direction,
        isCurrent: Boolean(state & CURRENT),
        assumedOpen: Boolean(state & ASSUMED_OPEN),
        conflict: Boolean(state & CONFLICT),
        roleDetail: detail,
      });
    }
    lists.set(list, known);
  }
  const latest = ({ validThrough, validFrom }: MoreConnection): string => validThrough ?? validFrom ?? '';
  for (const known of lists.values()) {
    const { items } = known;
    if (known.list === 'ownership') markDisputedOwners(items);
    // Sort largest election or lobbying spend first so FERC/agency lobbying is not buried alphabetically.
    items.sort((a, b) =>
      standingRank(a) - standingRank(b) ||
      electionAmountOf(b.roleDetail) - electionAmountOf(a.roleDetail) ||
      lobbyingAmountOf(b.roleDetail) - lobbyingAmountOf(a.roleDetail) ||
      latest(b).localeCompare(latest(a)));
    // A group that lobbies for itself is filed twice, as the client and as the firm, with the same words.
    known.items = [...new Map(items.map((item) => [JSON.stringify(item), item])).values()];
    known.hasRepeats = known.items.length < items.length;
    // Repeats among the records that the file leaves out cannot be told, so then every record counts.
    if (known.total === items.length) known.total = known.items.length;
  }
  return RELATIONSHIP_LISTS.flatMap((list) => lists.get(list) ?? []);
}

/** `listsCongressSeats` says that the main list has committee seats. A name has them in Congress or in a state, not both. */
export async function loadMoreConnections(
  entityId: string,
  listsCongressSeats: boolean,
  signal?: AbortSignal
): Promise<MoreConnectionList[]> {
  const skips = (type: string) => DIRECTORY_LINK_TYPES.has(type) && (type !== 'committee_member' || listsCongressSeats);
  return listMoreConnections((await loadFiledEntity(entityId, signal, { skips })).entity);
}
