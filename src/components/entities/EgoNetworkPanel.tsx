import { Fragment, useEffect, useRef, useState } from 'react';
import { Network } from 'lucide-react';
import type {
  EgoNeighborItem,
  EgoNetworkResult,
  PublicationV2Manifest,
  RelationshipFamily,
  RelationshipGroup,
} from '../../types/spicyEntities.ts';
import {
  formatEntitiesErrorForReader,
  formatEntityName,
  formatEntityRelLabel,
} from '../../utils/entities/format.ts';
import {
  fitsInBrowser,
  hasBrowserLoadableGraphShard,
  loadableGroups,
  openGraphSession,
  type GraphSession,
} from '../../utils/entities/graphSession.ts';
import { countOf } from '../../utils/joinNames.ts';
import { createEntitiesWorkerClient, type EntitiesWorkerClient } from '../../utils/entities/workerBridge.ts';
import { AsyncState } from '../ui/AsyncState.tsx';
import { Button } from '../ui/Button.tsx';
import { ChipRow } from '../ui/ChipRow.tsx';
import { FilterChip } from '../ui/FilterChip.tsx';
import { Notice } from '../ui/Notice.tsx';
import { ConnectionBadges, ConnectionRow, LIST_ROW_CLASS } from './ConnectionRow.tsx';
import { EntityLink } from './EntityLink.tsx';
import { ListCard } from './ListCard.tsx';

export interface EgoNetworkPanelProps {
  manifest: PublicationV2Manifest | null;
  entityId: string;
  includeAssumedOpen: boolean;
  /** Kinds of connection this name is known to have, the largest first, to open with the one that shows most. */
  knownGroups?: readonly string[];
  initialEgoNetwork?: EgoNetworkResult | null;
  onOpenSixDegreesPair?: (srcEntityId: string, dstEntityId: string) => void;
}

const FIRST_NAMES = 5;

const perspectiveOf = (direction: 'outgoing' | 'incoming' | 'both') =>
  direction === 'both' ? undefined : direction === 'outgoing' ? 'subject' : 'object';

function formatNeighborRelTypes(nb: EgoNeighborItem): string {
  return nb.relationshipTypes
    .map((type) => formatEntityRelLabel(type, perspectiveOf(nb.relationshipDirections?.[type] ?? nb.direction)))
    .join(', ');
}

type DirectRow = EgoNeighborItem & { group: string };

function DirectNamesCard({ ego, emptyText }: { ego: EgoNetworkResult; emptyText: string }) {
  const rows: DirectRow[] = ego.clusters.flatMap(({ group, neighbors }) =>
    neighbors.map((neighbor) => ({ ...neighbor, group }))
  );
  return (
    <ListCard
      title="Directly connected"
      headingLevel="h3"
      note={
        rows.length < ego.totalDirectNeighbors
          ? `${countOf(ego.totalDirectNeighbors, 'name')}. This list holds the ${rows.length} with the most connections of each kind.`
          : countOf(ego.totalDirectNeighbors, 'name')
      }
      items={rows}
      initial={FIRST_NAMES}
      noun={['name', 'names']}
      emptyText={emptyText}
      renderItem={(row) => (
        <li key={`${row.group}-${row.entityId}`} className={LIST_ROW_CLASS}>
          <ConnectionRow
            entityId={row.entityId}
            name={row.canonicalName}
            relation={formatNeighborRelTypes(row)}
            badges={<ConnectionBadges assumedOpen={row.assumedOpenOnly} lessCertain={row.isTier2Ref} />}
            meta={[`${countOf(row.degree, 'connection')} in all`]}
          />
        </li>
      )}
    />
  );
}

function SharedNamesCard({
  ego,
  onOpenSixDegreesPair,
}: {
  ego: EgoNetworkResult;
  onOpenSixDegreesPair?: (srcEntityId: string, dstEntityId: string) => void;
}) {
  return (
    <ListCard
      title="Connected through someone else"
      headingLevel="h3"
      note={`Names that share a connection with this one, not counting shared names with over ${ego.hubCap.toLocaleString('en-US')} connections.${
        ego.sharedPeersTruncated ? ' Not every link was checked.' : ''
      }`}
      items={ego.sharedPeers}
      initial={FIRST_NAMES}
      noun={['name', 'names']}
      emptyText="No other name shares a connection with this one."
      renderItem={(peer) => (
        <li key={peer.entityId} className={LIST_ROW_CLASS}>
          <div className="flex items-start justify-between gap-3">
            <ConnectionRow
              entityId={peer.entityId}
              name={peer.canonicalName}
              relation={`${peer.sharedCount} in common${peer.isDirectNeighbor ? ', and connected directly' : ''}`}
            />
            {onOpenSixDegreesPair && (
              <Button
                size="compact"
                className="shrink-0"
                aria-label={`See how ${formatEntityName(ego.centerName)} and ${formatEntityName(peer.canonicalName)} are connected`}
                onClick={() => onOpenSixDegreesPair(ego.centerEntityId, peer.entityId)}
              >
                See how
              </Button>
            )}
          </div>
          <p className="text-xs leading-relaxed text-ink-secondary">
            Through{' '}
            {peer.sharedConnectors.map((shared, idx) => (
              <Fragment key={shared.entityId}>
                {idx > 0 && ', '}
                <EntityLink entityId={shared.entityId} name={shared.canonicalName} className="font-medium" />
              </Fragment>
            ))}
          </p>
        </li>
      )}
    />
  );
}

export function EgoNetworkPanel({
  manifest,
  entityId,
  includeAssumedOpen,
  knownGroups,
  initialEgoNetwork = null,
  onOpenSixDegreesPair,
}: EgoNetworkPanelProps) {
  const [userSelectedGroup, setUserSelectedGroup] = useState<RelationshipGroup | 'all' | null>(null);
  const groups = loadableGroups(manifest);
  const canLoadAll = !manifest?.graphArtifacts || fitsInBrowser(manifest, 'all');
  const largestKnown = knownGroups?.find((known) => groups.some(({ id }) => id === known));
  const defaultGroup = canLoadAll
    ? 'all'
    : (groups.find(({ id }) => id === largestKnown)?.id ?? groups[0]?.id ?? 'all');
  const selectedGroup: RelationshipGroup | 'all' = userSelectedGroup ?? defaultGroup;
  const { family: groupFamily, label: kindLabel } = groups.find(({ id }) => id === selectedGroup) ?? {};
  const [ego, setEgo] = useState<EgoNetworkResult | null>(initialEgoNetwork);
  /** This reads several times more data than the rest of the page, so it waits until the reader asks. */
  const [isAsked, setIsAsked] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const browserCanLoad = manifest ? hasBrowserLoadableGraphShard(manifest) : true;

  const workerClientRef = useRef<EntitiesWorkerClient | null>(null);
  const fallbackSessionRef = useRef<{ key: string; session: GraphSession } | null>(null);
  const reqSeqRef = useRef(0);
  const querySeqRef = useRef(0);

  useEffect(() => {
    setUserSelectedGroup(null);
  }, [manifest?.releaseId]);

  useEffect(() => {
    if (initialEgoNetwork !== null) setEgo(initialEgoNetwork);
  }, [initialEgoNetwork]);

  useEffect(() => {
    return () => {
      workerClientRef.current?.reset('EgoNetworkPanel unmounted');
      workerClientRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!isAsked || !manifest?.graphArtifacts || !entityId || !browserCanLoad) return;
    const seq = ++querySeqRef.current;
    const useActiveAll = Boolean(manifest.graphArtifacts.active) && fitsInBrowser(manifest, 'all');
    const shardFamily: RelationshipFamily | 'all' =
      !useActiveAll &&
      groupFamily &&
      manifest.graphArtifacts.familyShards[groupFamily] &&
      fitsInBrowser(manifest, groupFamily)
        ? groupFamily
        : 'all';
    const shardKey = `ego:${manifest.releaseId}:${shardFamily}`;
    const egoOptions = {
      entityId,
      includeAssumedOpen,
      relationshipGroups: selectedGroup === 'all' ? undefined : [selectedGroup],
      maxNeighborsPerCluster: 10,
      maxSharedPeers: 10,
    };

    setLoading(true);
    setErrorMsg(null);

    const run = async () => {
      try {
        if (typeof Worker !== 'undefined') {
          if (!workerClientRef.current) workerClientRef.current = createEntitiesWorkerClient();
          const client = workerClientRef.current;
          if (client.getLoadedShardKey() !== shardKey) {
            const loadRes = await client.call({
              type: 'load-manifest-shard',
              requestId: `ego-load-${++reqSeqRef.current}`,
              shardKey,
              manifest,
              family: shardFamily,
            });
            if (seq !== querySeqRef.current) return;
            if (loadRes.type === 'error') throw new Error(loadRes.message);
            client.setLoadedShardKey(shardKey);
          }
          const egoRes = await client.call({
            type: 'ego-network',
            requestId: `ego-query-${++reqSeqRef.current}`,
            shardKey,
            options: egoOptions,
          });
          if (seq !== querySeqRef.current) return;
          if (egoRes.type === 'error') throw new Error(egoRes.message);
          if (egoRes.type === 'ego-network-result') {
            setEgo(egoRes.result);
            setLoading(false);
            return;
          }
        }

        let session: GraphSession;
        if (fallbackSessionRef.current?.key === shardKey) {
          session = fallbackSessionRef.current.session;
        } else {
          session = await openGraphSession(manifest, shardFamily);
          if (seq !== querySeqRef.current) return;
          fallbackSessionRef.current = { key: shardKey, session };
        }
        if (seq !== querySeqRef.current) return;
        const found = await session.egoNetwork(egoOptions);
        if (seq !== querySeqRef.current) return;
        setEgo(found);
      } catch (err) {
        if (seq !== querySeqRef.current) return;
        workerClientRef.current?.setLoadedShardKey(null);
        setEgo(null);
        setErrorMsg(formatEntitiesErrorForReader(err, 'these connections'));
      } finally {
        if (seq === querySeqRef.current) setLoading(false);
      }
    };

    void run();
  }, [isAsked, manifest, entityId, selectedGroup, groupFamily, includeAssumedOpen, browserCanLoad]);

  if (!manifest?.graphArtifacts && !ego) return null;

  return (
    <section className="space-y-4 border-t border-line pt-6" aria-labelledby="se-ego-heading">
      <div className="space-y-1">
        <h2 id="se-ego-heading" className="font-editorial text-xl font-semibold text-ink">
          Who this name is connected to
        </h2>
        <p className="max-w-prose text-sm text-ink-secondary">
          See which names share an owner, a director or a client with this one.
        </p>
      </div>

      {!browserCanLoad && !ego && (
        <Notice tone="info" role="note">
          <p>
            This version of the data is too large to search shared connections inside a browser. Direct connections for this name are listed above.
          </p>
        </Notice>
      )}

      {browserCanLoad && !isAsked && !ego && (
        <Button onClick={() => setIsAsked(true)}>
          <Network className="h-4 w-4" aria-hidden="true" />
          <span>Find shared connections</span>
        </Button>
      )}

      {browserCanLoad && manifest?.graphArtifacts && (isAsked || ego) && (
        <ChipRow label="Filter by kind of connection">
          {canLoadAll && (
            <FilterChip
              label="All kinds"
              selected={selectedGroup === 'all'}
              onClick={() => { setIsAsked(true); setUserSelectedGroup('all'); }}
            />
          )}
          {groups.map((group) => (
            <FilterChip
              key={group.id}
              label={group.label}
              title={group.description}
              selected={selectedGroup === group.id}
              onClick={() => { setIsAsked(true); setUserSelectedGroup(group.id); }}
            />
          ))}
        </ChipRow>
      )}

      {loading && <AsyncState kind="loading" subject="connections" variant="cards" rows={2} />}

      {errorMsg && (
        <Notice tone="warn" title="The connections did not load">
          <p>{errorMsg}</p>
        </Notice>
      )}

      {ego && !loading && (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          <DirectNamesCard
            ego={ego}
            emptyText={
              kindLabel
                ? `This name has no current connections under “${kindLabel}”.`
                : 'This name has no current connections.'
            }
          />
          <SharedNamesCard ego={ego} onOpenSixDegreesPair={onOpenSixDegreesPair} />
        </div>
      )}
    </section>
  );
}
