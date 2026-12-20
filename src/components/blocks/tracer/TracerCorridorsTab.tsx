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

interface TracerCorridorsTabProps {
  displayAnchor: string;
  analysis: GraphNeighborhoodAnalysis | null;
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
      ) : !analysis || corridorItems.length === 0 ? (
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
          {analysis.clusters.length > 1 && (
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

          <div className="divide-y divide-line-subtle rounded-md border border-line bg-paper">
            {(showAllCorridors ? corridorItems : corridorItems.slice(0, 6)).map(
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
                    isExpanded={expandedTargetId === itemId}
                    onToggleExpand={() => onToggleExpand(itemId)}
                    onOpenInTracer={onOpenInTracer}
                  />
                );
              }
            )}
          </div>

          {corridorItems.length > 6 && (
            <div className="mt-2.5">
              <Button variant="ghost" size="compact" onClick={onToggleShowAll}>
                {showAllCorridors
                  ? 'Show top 6 connections'
                  : `Show all ${corridorItems.length} connections`}
              </Button>
            </div>
          )}

          <p className="mt-2.5 text-xs leading-relaxed text-ink-muted">
            Ranked by how many specific people or organizations connect both sides, giving more weight to focused connectors and skipping broad shared institutions with more than{' '}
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
