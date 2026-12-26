import type { ReactNode } from 'react';
import { RELATIONSHIP_GROUPS } from '../../data/connectionGroups';
import { useLazyResource } from '../../hooks/useLazyResource';
import { loadMoreConnections, type MoreConnectionList } from '../../utils/entities/moreConnections';
import { countOf } from '../../utils/joinNames';
import { LIST_ROW_CLASS } from '../entities/ConnectionRow';
import { ListCard } from '../entities/ListCard';
import { connectionKey, ListedConnectionRow } from '../entities/ListedConnectionRow';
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
  whenNone,
}: {
  entityId: string;
  listsCongressSeats?: boolean;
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
  // Most records have none, so nothing holds a place while the file loads.
  if (lists.data?.length === 0) return whenNone;
  return lists.data?.map((list) => <MoreConnectionsCard key={list.list} {...list} />);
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
          ? `${howMany}. This page holds ${items.length.toLocaleString('en-US')}, the first of each kind by name${hasRepeats ? ', and lists a repeated one once' : ''}.`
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
