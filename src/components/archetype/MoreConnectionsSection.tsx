import type { ReactNode } from 'react';
import { RELATIONSHIP_GROUPS } from '../../data/connectionGroups';
import { useLazyResource } from '../../hooks/useLazyResource';
import type { RelationshipList } from '../../types/spicyEntities';
import { loadMoreConnections, type MoreConnectionList } from '../../utils/entities/moreConnections';
import { countOf } from '../../utils/joinNames';
import { LIST_ROW_CLASS } from '../entities/ConnectionRow';
import { ListCard } from '../entities/ListCard';
import { connectionKey, describeCutList, ListedConnectionRow } from '../entities/ListedConnectionRow';
import { AsyncState } from '../ui/AsyncState';

const OTHER = { title: 'Other connections', source: 'other official records' };

const SUBJECT = 'grants, lobbying and other connections';

/**
 * Grants, lobbying, subsidiaries and other kinds that the list of connected people and organizations
 * leaves out. `whenNone` stands in when there are none. Mount with the entity's ID as `key`, so
 * another record starts a new load.
 */
export function MoreConnectionsSection({
  entityId,
  listsCongressSeats = false,
  excludeLists,
  includeOnlyLists,
  whenNone,
}: {
  entityId: string;
  listsCongressSeats?: boolean;
  excludeLists?: readonly RelationshipList[];
  includeOnlyLists?: readonly RelationshipList[];
  whenNone?: ReactNode;
}) {
  const lists = useLazyResource(true, (_refresh, signal) => loadMoreConnections(entityId, listsCongressSeats, signal), SUBJECT);
  if (lists.error) {
    return (
      <AsyncState
        kind="failed"
        subject={SUBJECT}
        detail={lists.error}
        retryable={lists.retryable}
        onRetry={lists.retry}
        compact
      />
    );
  }
  const excluded = excludeLists?.length ? new Set(excludeLists) : null;
  const visible = lists.data?.filter((item) => {
    if (includeOnlyLists && !includeOnlyLists.includes(item.list)) return false;
    if (excluded?.has(item.list)) return false;
    return true;
  });
  // Most records have none, so nothing holds a place while the file loads.
  if (visible?.length === 0) return whenNone;
  return visible?.map((list) => <MoreConnectionsCard key={list.list} {...list} />);
}

function MoreConnectionsCard({ list, total, items, hasRepeats }: MoreConnectionList) {
  const { title, source } = RELATIONSHIP_GROUPS.find(({ id }) => id === list) ?? OTHER;
  const howMany = countOf(total, 'record');
  return (
    <ListCard
      id={`more-${list}`}
      title={title}
      source={source}
      note={
        items.length < total
          ? `${howMany}. ${describeCutList(items)}${hasRepeats ? ' Repeats are listed once.' : ''}`
          : howMany
      }
      items={items}
      noun={['connection', 'connections']}
      renderItem={(item) => (
        <li key={connectionKey(item)} className={LIST_ROW_CLASS}>
          <ListedConnectionRow item={item} />
        </li>
      )}
    />
  );
}
