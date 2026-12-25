import { useEffect, useRef, useState } from 'react';
import { Clock, GitFork, Network, Users } from 'lucide-react';
import { RELATIONSHIP_FAMILIES } from '../../data/spicyEntitiesMeta.ts';
import type {
  EgoNeighborItem,
  EgoNetworkResult,
  PublicationV2Manifest,
  RelationshipFamily,
} from '../../types/spicyEntities.ts';
import { isPlainLeftClick } from '../../utils/destinationModel.ts';
import {
  entitiesRouteHref,
  formatEntitiesErrorForReader,
  formatEntityRelLabel,
} from '../../utils/entities/format.ts';
import {
  chooseBrowserLoadableFamily,
  fitsInBrowser,
  hasBrowserLoadableGraphShard,
  openGraphSession,
  type GraphSession,
} from '../../utils/entities/graphSession.ts';
import { countOf } from '../../utils/joinNames.ts';
import { createEntitiesWorkerClient, type EntitiesWorkerClient } from '../../utils/entities/workerBridge.ts';
import { AsyncState } from '../ui/AsyncState.tsx';
import { Button } from '../ui/Button.tsx';
import { Card } from '../ui/Card.tsx';
import { FilterChip } from '../ui/FilterChip.tsx';
import { Notice } from '../ui/Notice.tsx';
import { GlossaryText } from '../ui/TermDef.tsx';
import { StatusBadge } from '../ui/StatusBadge.tsx';

export interface EgoNetworkPanelProps {
  manifest: PublicationV2Manifest | null;
  entityId: string;
  includeAssumedOpen: boolean;
  initialEgoNetwork?: EgoNetworkResult | null;
  onNavigateEntity: (entityId: string) => void;
  onOpenSixDegreesPair?: (srcEntityId: string, dstEntityId: string) => void;
}

const perspectiveOf = (direction: 'outgoing' | 'incoming' | 'both') =>
  direction === 'both' ? undefined : direction === 'outgoing' ? 'subject' : 'object';

function formatNeighborRelTypes(nb: EgoNeighborItem): string {
  return nb.relationshipTypes
    .map((type) => formatEntityRelLabel(type, perspectiveOf(nb.relationshipDirections?.[type] ?? nb.direction)))
    .join(', ');
}

function EgoClustersCard({
  ego,
  onNavigateEntity,
}: {
  ego: EgoNetworkResult;
  onNavigateEntity: (entityId: string) => void;
}) {
  return (
    <Card padding="compact" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle pb-2.5">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
          <GitFork className="h-4 w-4 text-ink-secondary" aria-hidden="true" />
          <span>Directly connected</span>
        </h3>
        <span className="text-xs text-ink-muted tabular-nums">
          {countOf(ego.totalDirectNeighbors, 'name')}
        </span>
      </div>

      {ego.clusters.length === 0 ? (
        <p className="text-sm text-ink-secondary">
          No current connections of this kind.
        </p>
      ) : (
        <div className="space-y-4">
          {ego.clusters.map((cluster) => (
            <div key={cluster.family} className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-xs font-semibold text-ink-secondary"><GlossaryText text={cluster.label} as="label" /></strong>
                <StatusBadge tone="neutral">{cluster.totalCount}</StatusBadge>
              </div>
              <ul className="space-y-1.5">
                {cluster.neighbors.map((nb) => (
                  <li
                    key={`${cluster.family}-${nb.entityId}`}
                    className="rounded-md bg-subtle px-3 py-2 text-sm"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={entitiesRouteHref({ entityId: nb.entityId })}
                        className="font-semibold text-link hover:underline underline-offset-2"
                        onClick={(e) => {
                          if (!isPlainLeftClick(e)) return;
                          e.preventDefault();
                          onNavigateEntity(nb.entityId);
                        }}
                      >
                        {nb.canonicalName}
                      </a>
                      {nb.isTier2Ref && <StatusBadge tone="warn">Less certain</StatusBadge>}
                      {nb.assumedOpenOnly && <StatusBadge tone="warn">May have ended</StatusBadge>}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-secondary">
                      <span><GlossaryText text={formatNeighborRelTypes(nb)} /></span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{countOf(nb.degree, 'connection')} in all</span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function EgoSharedPeersCard({
  ego,
  onNavigateEntity,
  onOpenSixDegreesPair,
}: {
  ego: EgoNetworkResult;
  onNavigateEntity: (entityId: string) => void;
  onOpenSixDegreesPair?: (srcEntityId: string, dstEntityId: string) => void;
}) {
  return (
    <Card padding="compact" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle pb-2.5">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink">
          <Users className="h-4 w-4 text-ink-secondary" aria-hidden="true" />
          <span>Linked through someone else</span>
        </h3>
        <span className="text-xs text-ink-muted">
          {`Skips names with over ${ego.hubCap.toLocaleString('en-US')} connections`}
          {ego.hubNeighborsSkippedForShared > 0
            ? ` (${ego.hubNeighborsSkippedForShared.toLocaleString('en-US')} skipped)`
            : ''}
          {ego.sharedPeersTruncated ? ' · Not every link was checked' : ''}
        </span>
      </div>

      {ego.sharedPeers.length === 0 ? (
        <p className="text-sm text-ink-secondary">
          No other names share a connection with this one, apart from very widely connected ones.
        </p>
      ) : (
        <ul className="space-y-2">
          {ego.sharedPeers.map((peer) => (
            <li key={peer.entityId} className="rounded-md bg-subtle p-3 text-sm space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={entitiesRouteHref({ entityId: peer.entityId })}
                    className="font-semibold text-link hover:underline underline-offset-2"
                    onClick={(e) => {
                      if (!isPlainLeftClick(e)) return;
                      e.preventDefault();
                      onNavigateEntity(peer.entityId);
                    }}
                  >
                    {peer.canonicalName}
                  </a>
                  {peer.isDirectNeighbor && <StatusBadge tone="ok">Also connected directly</StatusBadge>}
                </div>
                <div className="flex items-center gap-1.5">
                  <StatusBadge tone="neutral">{peer.sharedCount} in common</StatusBadge>
                  {onOpenSixDegreesPair && (
                    <Button
                      variant="secondary"
                      size="compact"
                      onClick={() => onOpenSixDegreesPair(ego.centerEntityId, peer.entityId)}
                      title={`See how ${ego.centerName} and ${peer.canonicalName} are connected`}
                    >
                      <Network className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>See how</span>
                    </Button>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-secondary">
                <span className="font-medium text-ink-muted">Through:</span>
                {peer.sharedConnectors.map((conn) => (
                  <a
                    key={conn.entityId}
                    href={entitiesRouteHref({ entityId: conn.entityId })}
                    className="rounded-sm border border-line bg-card px-2 py-0.5 font-medium text-link hover:border-accent-line hover:underline underline-offset-2"
                    onClick={(e) => {
                      if (!isPlainLeftClick(e)) return;
                      e.preventDefault();
                      onNavigateEntity(conn.entityId);
                    }}
                  >
                    {conn.canonicalName}
                  </a>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function EgoNetworkPanel({
  manifest,
  entityId,
  includeAssumedOpen,
  initialEgoNetwork = null,
  onNavigateEntity,
  onOpenSixDegreesPair,
}: EgoNetworkPanelProps) {
  const [userSelectedFamily, setUserSelectedFamily] = useState<RelationshipFamily | 'all' | null>(null);
  const selectedFamily: RelationshipFamily | 'all' =
    userSelectedFamily ?? (manifest ? chooseBrowserLoadableFamily(manifest) : 'all');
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
    setUserSelectedFamily(null);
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
      selectedFamily !== 'all' &&
      manifest.graphArtifacts.familyShards[selectedFamily] &&
      fitsInBrowser(manifest, selectedFamily)
        ? selectedFamily
        : 'all';
    const shardKey = `ego:${manifest.releaseId}:${shardFamily}`;
    const egoOptions = {
      entityId,
      includeAssumedOpen,
      relationshipFamilies: selectedFamily === 'all' ? undefined : [selectedFamily],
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
  }, [isAsked, manifest, entityId, selectedFamily, includeAssumedOpen, browserCanLoad]);

  if (!manifest?.graphArtifacts && !ego) return null;

  return (
    <section className="space-y-4 border-t border-line pt-6" aria-labelledby="se-ego-heading">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-ink-muted">From all the records we connect</p>
          <h2 id="se-ego-heading" className="font-editorial font-normal text-xl sm:text-2xl text-ink">
            Who this name is connected to
          </h2>
        </div>
        {ego && (
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone="neutral">{ego.totalDirectNeighbors.toLocaleString('en-US')} direct</StatusBadge>
            <StatusBadge tone="neutral">{ego.sharedPeers.length} through others</StatusBadge>
            <StatusBadge tone="info" icon={<Clock className="h-3 w-3" aria-hidden="true" />}>
              <span className="tabular-nums">{ego.elapsedMs.toFixed(1)} ms</span>
            </StatusBadge>
          </div>
        )}
      </header>

      {!browserCanLoad && !ego && (
        <Notice tone="info" role="note">
          <p className="text-sm">
            This version of the data is too large to search shared connections inside a browser. Direct connections for this name are listed above.
          </p>
        </Notice>
      )}

      {browserCanLoad && !isAsked && !ego && (
        <div className="space-y-3">
          <p className="text-sm text-ink-secondary">
            See which names share an owner, a director or a client with this one.
          </p>
          <Button variant="secondary" onClick={() => setIsAsked(true)}>
            <Network className="h-4 w-4" aria-hidden="true" />
            <span>Find shared connections</span>
          </Button>
        </div>
      )}

      {browserCanLoad && manifest?.graphArtifacts && (isAsked || ego) && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by kind of connection">
          <FilterChip
            label="All kinds"
            selected={selectedFamily === 'all'}
            onClick={() => { setIsAsked(true); setUserSelectedFamily('all'); }}
          />
          {RELATIONSHIP_FAMILIES.map((fam) => (
            <FilterChip
              key={fam.id}
              label={fam.shortLabel}
              selected={selectedFamily === fam.id}
              onClick={() => { setIsAsked(true); setUserSelectedFamily(fam.id); }}
            />
          ))}
        </div>
      )}

      {loading && (
        <AsyncState
          kind="loading"
          subject="connections"
          variant="cards"
          rows={2}
        />
      )}

      {errorMsg && (
        <Notice tone="warn" title="The connections did not load">
          <p className="text-sm">{errorMsg}</p>
        </Notice>
      )}

      {ego && !loading && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <EgoClustersCard ego={ego} onNavigateEntity={onNavigateEntity} />
          <EgoSharedPeersCard
            ego={ego}
            onNavigateEntity={onNavigateEntity}
            onOpenSixDegreesPair={onOpenSixDegreesPair}
          />
        </div>
      )}
    </section>
  );
}
