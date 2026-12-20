import type {
  GraphNeighborhoodAnalysis,
  NetworkClusterId,
} from '../../../types/graph';
import type { CorridorDisplayItem } from '../../../utils/corridorGrouping';
import { FilterChip } from '../../ui/FilterChip';
import { TracerCorridorCard } from './TracerCorridorCard';

interface TracerCorridorsTabProps {
  displayAnchor: string;
  analysis: GraphNeighborhoodAnalysis | null;
  analysisLoading: boolean;
  analysisError?: string | null;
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
  analysisError = null,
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
        <div className="space-y-2.5 py-2" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-16 rounded-lg border border-[#edf1eb] bg-[#f8faf7] animate-pulse"
            />
          ))}
        </div>
      ) : analysisError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#e6cbc6] bg-[#fdf5f3] px-4 py-3.5 text-xs text-[#6e2c18]"
        >
          <span>
            Connection corridor analysis failed to load: {analysisError}
          </span>
          {onRetryAnalysis && (
            <button
              type="button"
              onClick={onRetryAnalysis}
              className="rounded-md border border-[#8c3b23]/40 bg-white px-3 py-1.5 font-semibold text-[#6e2c18] hover:border-[#8c3b23] cursor-pointer shrink-0"
            >
              Retry
            </button>
          )}
        </div>
      ) : !analysis || corridorItems.length === 0 ? (
        <div className="rounded-lg border border-[#e4eae1] bg-[#fcfcf7] px-4 py-4 text-xs text-[#4f6055]">
          No notable two-step connections were detected for {displayAnchor}. Try{' '}
          <button
            type="button"
            onClick={onSwitchToTrace}
            className="font-semibold text-[#245c3a] underline underline-offset-2 cursor-pointer"
          >
            Trace any path
          </button>{' '}
          to check a specific pair.
        </div>
      ) : (
        <>
          {analysis.clusters.length > 1 && (
            <div
              role="group"
              aria-label="Filter corridors by relationship cluster"
              className="mb-3 flex flex-wrap items-center gap-1.5"
            >
              <FilterChip
                label="All groups"
                count={allGroupedCorridorCount}
                selected={selectedCluster === 'all'}
                variant="tint"
                onClick={() => onSelectCluster('all')}
                className="py-1 font-medium"
              />
              {analysis.clusters.map((cluster) => (
                <FilterChip
                  key={cluster.id}
                  label={cluster.label}
                  count={groupedCountByCluster.get(cluster.id) ?? cluster.count}
                  title={cluster.description}
                  selected={selectedCluster === cluster.id}
                  variant="tint"
                  onClick={() => onSelectCluster(cluster.id)}
                  className="py-1 font-medium"
                />
              ))}
            </div>
          )}

          <div className="divide-y divide-[#edf1eb] rounded-lg border border-[#e4eae1] bg-[#fcfcf7]">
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
              <button
                type="button"
                onClick={onToggleShowAll}
                className="text-xs font-semibold text-[#245c3a] underline decoration-[#245c3a]/40 underline-offset-2 hover:decoration-[#245c3a] cursor-pointer"
              >
                {showAllCorridors
                  ? 'Show top 6 corridors'
                  : `Show all ${corridorItems.length} corridors`}
              </button>
            </div>
          )}

          <p className="mt-2.5 text-[11px] leading-relaxed text-muted">
            Ranked by how many specific people or organizations connect both
            sides, giving more weight to focused connectors and skipping broad
            catch-all hubs with more than {analysis.summary.hubDegreeThreshold}{' '}
            links.
            {analysis.summary.scannedNeighbors <
              analysis.summary.directConnections &&
              ` Scanned top ${analysis.summary.scannedNeighbors} of ${analysis.summary.directConnections} direct ties.`}
          </p>
        </>
      )}
    </div>
  );
}
