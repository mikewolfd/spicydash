import { useEffect, useRef, useState } from 'react';
import { Clock, GitFork, Network, Users } from 'lucide-react';
import { RELATIONSHIP_FAMILIES } from '../../data/spicyEntitiesMeta.ts';
import type {
  CsrGraphIndex,
  EgoNeighborItem,
  EgoNetworkResult,
  PublicationV2Manifest,
  RelationshipFamily,
} from '../../types/spicyEntities.ts';
import { isPlainLeftClick } from '../../utils/destinationModel.ts';
import { loadCsrGraphShard } from '../../utils/entities/dossier.ts';
import {
  entitiesRouteHref,
  formatEntitiesErrorForReader,
  formatEntityRelLabel,
} from '../../utils/entities/format.ts';
import { extractEgoNetwork } from '../../utils/entities/graphEgo.ts';
import { hasBrowserLoadableCsrShard } from '../../utils/entities/manifest.ts';
import { MAX_PARQUET_BYTES } from '../../utils/entities/transport.ts';
import { createEntitiesWorkerClient, type EntitiesWorkerClient } from '../../utils/entities/workerBridge.ts';
import { AsyncState } from '../ui/AsyncState.tsx';
import { Button } from '../ui/Button.tsx';
import { Card } from '../ui/Card.tsx';
import { FilterChip } from '../ui/FilterChip.tsx';
import { Notice } from '../ui/Notice.tsx';
import { StatusBadge } from '../ui/StatusBadge.tsx';

export interface EgoNetworkPanelProps {
  manifest: PublicationV2Manifest | null;
  entityId: string;
  includeAssumedOpen: boolean;
  initialEgoNetwork?: EgoNetworkResult | null;
  onNavigateEntity: (entityId: string) => void;
  onOpenSixDegreesPair?: (srcEntityId: string, dstEntityId: string) => void;
}

function chooseDefaultShardFamily(manifest: PublicationV2Manifest): RelationshipFamily | 'all' {
  const ga = manifest.graphArtifacts;
  if (!ga) return 'all';
  if (ga.topology.bytes <= MAX_PARQUET_BYTES && ga.nodes.bytes <= MAX_PARQUET_BYTES) {
    return 'all';
  }
  for (const fam of RELATIONSHIP_FAMILIES) {
    const shard = ga.familyShards[fam.id];
    const nodesBytes = (shard?.nodes ?? ga.nodes).bytes;
    if (shard && shard.topology.bytes <= MAX_PARQUET_BYTES && nodesBytes <= MAX_PARQUET_BYTES) {
      return fam.id;
    }
  }
  return 'all';
}

function formatNeighborRelTypes(nb: EgoNeighborItem): string {
  const labels: string[] = [];
  for (const rt of nb.relationshipTypes) {
    const dir = nb.relationshipDirections?.[rt] ?? nb.direction;
    if (dir === 'both') {
      const outLabel = formatEntityRelLabel(rt, 'outgoing');
      const inLabel = formatEntityRelLabel(rt, 'incoming');
      labels.push(outLabel === inLabel ? outLabel : `${outLabel} / ${inLabel}`);
    } else {
      labels.push(formatEntityRelLabel(rt, dir));
    }
  }
  return labels.join(', ');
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
          <span>1-Hop Neighborhood Clusters</span>
        </h3>
        <span className="text-xs text-ink-muted tabular-nums">
          {ego.totalDirectNeighbors} verified neighbors
        </span>
      </div>

      {ego.clusters.length === 0 ? (
        <p className="text-sm text-ink-secondary">
          No {ego.mode === 'strict_links' ? 'strict' : 'current'} 1-hop neighbors in this shard.
        </p>
      ) : (
        <div className="space-y-4">
          {ego.clusters.map((cluster) => (
            <div key={cluster.family} className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <strong className="text-xs font-semibold text-ink-secondary">{cluster.label}</strong>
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
                      {nb.isTier2Ref && <StatusBadge tone="warn">Tier-2</StatusBadge>}
                      {nb.assumedOpenOnly && <StatusBadge tone="warn">Assumed open</StatusBadge>}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-secondary">
                      <span>{formatNeighborRelTypes(nb)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">deg {nb.degree}</span>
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
          <span>Top Shared Connections</span>
        </h3>
        <span className="text-xs text-ink-muted">
          Hub cap ≤ {ego.hubCap}
          {ego.hubNeighborsSkippedForShared > 0
            ? ` (${ego.hubNeighborsSkippedForShared} hub${ego.hubNeighborsSkippedForShared === 1 ? '' : 's'} skipped)`
            : ''}
          {ego.sharedPeersTruncated ? ' · Bounded 2-hop scan' : ''}
        </span>
      </div>

      {ego.sharedPeers.length === 0 ? (
        <p className="text-sm text-ink-secondary">
          No shared 2-hop institutional peers found through non-hub connections in this shard.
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
                  {peer.isDirectNeighbor && <StatusBadge tone="ok">Direct</StatusBadge>}
                </div>
                <div className="flex items-center gap-1.5">
                  <StatusBadge tone="neutral">{peer.sharedCount} shared</StatusBadge>
                  {onOpenSixDegreesPair && (
                    <Button
                      variant="secondary"
                      size="compact"
                      onClick={() => onOpenSixDegreesPair(ego.centerEntityId, peer.entityId)}
                      title={`Trace shortest paths between ${ego.centerName} and ${peer.canonicalName}`}
                    >
                      <Network className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Paths</span>
                    </Button>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-secondary">
                <span className="font-medium text-ink-muted">Via:</span>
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
    userSelectedFamily ?? (manifest ? chooseDefaultShardFamily(manifest) : 'all');
  const [ego, setEgo] = useState<EgoNetworkResult | null>(initialEgoNetwork);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const workerClientRef = useRef<EntitiesWorkerClient | null>(null);
  const fallbackGraphRef = useRef<{ key: string; graph: CsrGraphIndex } | null>(null);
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

  const canLoadInBrowser = hasBrowserLoadableCsrShard(manifest);

  useEffect(() => {
    if (!manifest?.graphArtifacts || !entityId) return;
    if (!canLoadInBrowser) {
      setLoading(false);
      setErrorMsg(null);
      return;
    }
    const seq = ++querySeqRef.current;
    const shardFamily: RelationshipFamily | 'all' =
      selectedFamily !== 'all' && manifest.graphArtifacts.familyShards[selectedFamily]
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

        let graph: CsrGraphIndex;
        if (fallbackGraphRef.current?.key === shardKey) {
          graph = fallbackGraphRef.current.graph;
        } else {
          graph = await loadCsrGraphShard(manifest, shardFamily);
          if (seq !== querySeqRef.current) return;
          fallbackGraphRef.current = { key: shardKey, graph };
        }
        if (seq !== querySeqRef.current) return;
        setEgo(extractEgoNetwork(graph, egoOptions));
      } catch (err) {
        if (seq !== querySeqRef.current) return;
        workerClientRef.current?.setLoadedShardKey(null);
        setEgo(null);
        setErrorMsg(formatEntitiesErrorForReader(err, 'this network neighborhood'));
      } finally {
        if (seq === querySeqRef.current) setLoading(false);
      }
    };

    void run();
  }, [manifest, entityId, selectedFamily, includeAssumedOpen, canLoadInBrowser]);

  if (!manifest?.graphArtifacts && !ego) return null;

  return (
    <section className="space-y-4 border-t border-line pt-6" aria-labelledby="se-ego-heading">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-ink-muted">Browser connection shard</p>
          <h2 id="se-ego-heading" className="font-editorial font-normal text-xl sm:text-2xl text-ink">
            Ego Network &amp; Shared Neighbors
          </h2>
        </div>
        {ego && (
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone="neutral">{ego.totalDirectNeighbors} 1-hop</StatusBadge>
            <StatusBadge tone="neutral">{ego.sharedPeers.length} shared peers</StatusBadge>
            <StatusBadge tone="info" icon={<Clock className="h-3 w-3" aria-hidden="true" />}>
              <span className="tabular-nums">{ego.elapsedMs.toFixed(1)} ms</span>
            </StatusBadge>
          </div>
        )}
      </header>

      {manifest?.graphArtifacts && canLoadInBrowser && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter ego network by relationship family">
          <FilterChip
            label="All families"
            selected={selectedFamily === 'all'}
            onClick={() => setUserSelectedFamily('all')}
          />
          {RELATIONSHIP_FAMILIES.map((fam) => (
            <FilterChip
              key={fam.id}
              label={fam.shortLabel}
              selected={selectedFamily === fam.id}
              onClick={() => setUserSelectedFamily(fam.id)}
            />
          ))}
        </div>
      )}

      {manifest?.graphArtifacts && !canLoadInBrowser && !ego && (
        <Notice tone="info" title="In-browser neighborhood preview unavailable for this release">
          <p className="text-sm">
            This release’s shared network index is larger than the 20 MB in-browser limit. Direct
            relationships, ownership trees, grants, and primary filing receipts remain available in
            the sections above.
          </p>
        </Notice>
      )}

      {loading && (
        <AsyncState
          kind="loading"
          subject="1-hop clusters and shared connections"
          variant="cards"
          rows={2}
        />
      )}

      {errorMsg && (
        <Notice tone="warn" title="Neighborhood shard unavailable">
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
