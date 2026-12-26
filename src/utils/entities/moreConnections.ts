/** The connections of a record that its main list leaves out, such as grants, lobbying and subsidiaries. */
import { DIRECTORY_LINK_TYPES, RELATIONSHIP_LISTS, relationshipGroupOf } from '../../data/connectionGroups.ts';
import type { RelationshipList } from '../../types/spicyEntities.ts';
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
  /** All there are. `items` holds only the first ones of each kind. */
  total: number;
  items: MoreConnection[];
}

export function listMoreConnections(entity: FiledEntity | undefined): MoreConnectionList[] {
  const lists = new Map<RelationshipList, MoreConnectionList>();
  for (const { type, direction, counts, rows } of entity?.groups ?? []) {
    if (DIRECTORY_LINK_TYPES.has(type)) continue;
    const list = relationshipGroupOf(type)?.id ?? 'other';
    const known = lists.get(list) ?? { list, total: 0, items: [] };
    known.total += counts.reduce((sum, count) => sum + count, 0);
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
  for (const { items } of lists.values()) {
    items.sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent) || latest(b).localeCompare(latest(a)));
  }
  return RELATIONSHIP_LISTS.flatMap((list) => lists.get(list) ?? []);
}

export const loadMoreConnections = async (entityId: string, signal?: AbortSignal): Promise<MoreConnectionList[]> =>
  listMoreConnections((await loadFiledEntity(entityId, signal)).entity);
