import type {
  GraphNeighborhoodAnalysis,
  NetworkClusterId,
} from '../../../types/graph';
import type { CorridorDisplayItem } from '../../../utils/corridorGrouping';
import { AsyncState } from '../../ui/AsyncState';
import { Button } from '../../ui/Button';
import { CardWell } from '../../ui/Card';
import { FilterChip } from '../../ui/FilterChip';
import { TracerCorridorCard } from './TracerCorridorCard';
import type { WithNodeDestinations } from './TracerNodeLink';

const INITIAL_ROWS = 6;

interface TracerCorridorsTabProps {
  displayAnchor: string;
  analysis: (GraphNeighborhoodAnalysis & WithNodeDestinations) | null;
  analysisLoading: boolean;
  analysisSlow?: boolean;
  analysisError?: string | null;
  analysisRetryable?: boolean;
  onRetryAnalysis?: () => void;
  corridorItems: CorridorDisplayItem[];
  allGroupedCorridorCount: number;
  groupedCountByCluster: Map<NetworkClusterId, number>;
  selectedCluster: NetworkClusterId | 'all';
  expandedTargetId: string | null;
  showAllCorridors: boolean;
  onSelectCluster: (cluster: NetworkClusterId | 'all') => void;
  onToggleExpand: (id: string) => void;
  onToggleShowAll: () => void;
  onSwitchToTrace: () => void;
  onOpenInTracer: (targetId: string, targetLabel: string) => void;
}

export function TracerCorridorsTab({
  displayAnchor,
  analysis,
  analysisLoading,
  analysisSlow = false,
  analysisError = null,
  analysisRetryable = true,
  onRetryAnalysis,
  corridorItems,
  allGroupedCorridorCount,
  groupedCountByCluster,
  selectedCluster,
  expandedTargetId,
  showAllCorridors,
  onSelectCluster,
  onToggleExpand,
  onToggleShowAll,
  onSwitchToTrace,
  onOpenInTracer,
}: TracerCorridorsTabProps) {
  const listedCount = analysis?.strongestLinks.length ?? 0;
  const partnerCount = Math.max(analysis?.summary.weightedPartnersCount ?? 0, listedCount);
  const isTopSlice = partnerCount > listedCount;
  const maxConnectorCount = Math.max(
    1,
    ...(analysis?.strongestLinks.map((link) => link.sharedBridgeCount) ?? [])
  );

  return (
    <div className="mt-4">
      {analysisLoading && !analysis ? (
        <AsyncState
          kind={analysisSlow ? 'slow' : 'loading'}
          subject="shared connections"
          variant="rows"
          rows={3}
        />
      ) : analysisError ? (
        <AsyncState
          kind="failed"
          subject="shared connections"
          title="Could not load shared connections"
          detail={analysisError}
          retryable={analysisRetryable}
          onRetry={onRetryAnalysis}
          retryLabel="Retry"
          compact
        />
      ) : !analysis || listedCount === 0 ? (
        <CardWell className="text-sm text-ink-secondary">
          No notable two-step connections were found for {displayAnchor}. Try{' '}
          <button
            type="button"
            onClick={onSwitchToTrace}
            className="font-semibold text-link underline underline-offset-2 cursor-pointer"
          >
            Trace a path
          </button>{' '}
          to check a specific pair.
        </CardWell>
      ) : (
        <>
          <p className="mb-3 text-xs text-ink-secondary">
            {isTopSlice
              ? `Showing the ${listedCount.toLocaleString('en-US')} strongest of ${partnerCount.toLocaleString('en-US')} shared connections. Group counts cover those ${listedCount.toLocaleString('en-US')}.`
              : `${partnerCount.toLocaleString('en-US')} shared ${partnerCount === 1 ? 'connection' : 'connections'}.`}{' '}
            Rows that share one connector are combined.
          </p>
          {(analysis.clusters.length > 1 || selectedCluster !== 'all') && (
            <div
              role="group"
              aria-label="Filter shared connections by relationship group"
              className="mb-3 flex flex-wrap items-center gap-2"
            >
              <FilterChip
                label="All groups"
                count={allGroupedCorridorCount}
                selected={selectedCluster === 'all'}
                onClick={() => onSelectCluster('all')}
              />
              {analysis.clusters.map((cluster) => (
                <FilterChip
                  key={cluster.id}
                  label={cluster.label}
                  count={groupedCountByCluster.get(cluster.id) ?? cluster.count}
                  title={cluster.description}
                  selected={selectedCluster === cluster.id}
                  onClick={() => onSelectCluster(cluster.id)}
                />
              ))}
            </div>
          )}

          {corridorItems.length === 0 ? (
            <CardWell className="text-sm text-ink-secondary">
              None of the shared connections listed for {displayAnchor} are in this group. Choose “All groups” to see them.
            </CardWell>
          ) : (
            <div className="divide-y divide-line-subtle rounded-md border border-line bg-paper">
              {(showAllCorridors ? corridorItems : corridorItems.slice(0, INITIAL_ROWS)).map(
                (item) => {
                  const itemId =
                    item.kind === 'shared-connector'
                      ? item.id
                      : item.link.target.id;
                  return (
                    <TracerCorridorCard
                      key={itemId}
                      item={item}
                      displayAnchor={displayAnchor}
                      destinations={analysis.destinations}
                      maxConnectorCount={maxConnectorCount}
                      isExpanded={expandedTargetId === itemId}
                      onToggleExpand={() => onToggleExpand(itemId)}
                      onOpenInTracer={onOpenInTracer}
                    />
                  );
                }
              )}
            </div>
          )}

          {corridorItems.length > INITIAL_ROWS && (
            <div className="mt-2.5">
              <Button variant="ghost" size="compact" onClick={onToggleShowAll}>
                {showAllCorridors
                  ? `Show first ${INITIAL_ROWS} rows`
                  : `Show ${corridorItems.length - INITIAL_ROWS} more ${corridorItems.length - INITIAL_ROWS === 1 ? 'row' : 'rows'}`}
              </Button>
            </div>
          )}

          <p className="mt-2.5 text-xs leading-relaxed text-ink-muted">
            Bar length is the number of shared connectors. Ranked by how many specific people or organizations connect both sides, giving more weight to focused connectors and skipping broad shared institutions with more than{' '}
            {analysis.summary.hubDegreeThreshold} links.
            {analysis.summary.scannedNeighbors <
              analysis.summary.directConnections &&
              ` Scanned top ${analysis.summary.scannedNeighbors} of ${analysis.summary.directConnections} direct ties.`}
          </p>
        </>
      )}
    </div>
  );
}
