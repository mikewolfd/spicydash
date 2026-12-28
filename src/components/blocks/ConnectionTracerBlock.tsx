import { StressTestDrawer } from '../entities/StressTestDrawer';
import { GitBranch, Layers, Network } from 'lucide-react';
import { useConnectionTracer } from '../../hooks/useConnectionTracer';
import { Card } from '../ui/Card';
import { FilterChip } from '../ui/FilterChip';
import { TracerCorridorsTab } from './tracer/TracerCorridorsTab';
import { TracerKeystonesTab } from './tracer/TracerKeystonesTab';
import { TracerPathTab } from './tracer/TracerPathTab';

interface ConnectionTracerBlockProps {
  anchorKey?: string;
  anchorLabel?: string;
  initialFrom?: string;
  initialTo?: string;
  title?: string;
  subtitle?: string;
  sectionId?: string;
}

export function ConnectionTracerBlock({
  anchorKey,
  anchorLabel,
  initialFrom,
  initialTo,
  title,
  subtitle,
  sectionId,
}: ConnectionTracerBlockProps) {
  const state = useConnectionTracer({
    anchorKey,
    anchorLabel,
    initialFrom,
    initialTo,
  });

  // The server's full count; the list below it holds only the strongest few.
  const sharedConnectionCount = Math.max(
    state.analysis?.summary.weightedPartnersCount ?? 0,
    state.analysis?.strongestLinks.length ?? 0
  );

  return (
    <Card as="section" id={sectionId}>
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 pb-4 border-b border-line-subtle">
        <div className="min-w-0 flex-1">
          <h2 className="font-editorial font-normal text-xl sm:text-2xl text-ink">
            {title
              ? title
              : state.isAnchored
                ? `Shared connections around ${state.displayAnchor}`
                : 'Trace how two people or organizations connect'}
          </h2>
          <p className="mt-1 text-sm text-ink-secondary leading-relaxed">
            {subtitle
              ? subtitle
              : state.isAnchored
                ? state.analysis?.found
                  ? state.analysis.narrativeHighlight
                  : state.analysisLoading
                    ? 'Checking shared connections and outside links across public records…'
                    : 'See shared connections, key people and groups linking to outside institutions, or trace a path between any two records.'
                : 'Search documented relationships connecting federal agencies, companies, committees, and individuals.'}
          </p>
        </div>

        {state.isAnchored && state.analysis?.found ? (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
            <span>
              <span className="font-mono tabular-nums text-ink-secondary">
                {state.analysis.summary.directConnections.toLocaleString('en-US')}
              </span>{' '}
              direct ties
            </span>
            {state.analysis.summary.multiBridgePartnersCount > 0 && (
              <span>
                ·{' '}
                <span className="font-mono tabular-nums text-ink-secondary">
                  {state.analysis.summary.multiBridgePartnersCount.toLocaleString(
                    'en-US'
                  )}
                </span>{' '}
                {state.analysis.summary.multiBridgePartnersCount === 1
                  ? 'multi-connector link'
                  : 'multi-connector links'}
              </span>
            )}
            {state.analysis.summary.closedTrianglesCount > 0 && (
              <span>
                ·{' '}
                <span className="font-mono tabular-nums text-ink-secondary">
                  {state.analysis.summary.closedTrianglesCount}
                </span>{' '}
                direct + indirect{' '}
                {state.analysis.summary.closedTrianglesCount === 1
                  ? 'overlap'
                  : 'overlaps'}
              </span>
            )}
          </div>
        ) : state.summary ? (
          <span className="text-xs text-ink-muted">
            {state.summary.nodeCount ? (
              <>
                <span className="font-mono tabular-nums text-ink-secondary">
                  {state.summary.nodeCount.toLocaleString('en-US')}
                </span>{' '}
                people and organizations ·{' '}
              </>
            ) : null}
            <span className="font-mono tabular-nums text-ink-secondary">
              {state.summary.totalEdges.toLocaleString('en-US')}
            </span>{' '}
            connections between them
          </span>
        ) : state.summaryError ? (
          <span className="text-xs text-ink-muted">
            Connection index unavailable
          </span>
        ) : null}
      </div>

      {anchorKey && state.analysis?.found &&
        (state.analysis.summary.closedTrianglesCount > 0 || state.analysis.keystoneBridges.length > 0) && (
          <StressTestDrawer recordId={anchorKey} />
        )}
      {state.isAnchored && (
        <div
          role="group"
          aria-label="Connection views"
          className="mt-4 flex flex-wrap items-center gap-2"
        >
          <FilterChip
            selected={state.activeTab === 'corridors'}
            label="Shared connections"
            count={sharedConnectionCount > 0 ? sharedConnectionCount.toLocaleString('en-US') : undefined}
            icon={<Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
            onClick={() => state.setActiveTab('corridors')}
          />

          <FilterChip
            selected={state.activeTab === 'keystones'}
            label="Key connectors"
            count={
              state.analysis?.keystoneBridges &&
              state.analysis.keystoneBridges.length > 0
                ? state.analysis.keystoneBridges.length
                : undefined
            }
            icon={<Network className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
            onClick={() => state.setActiveTab('keystones')}
          />

          <FilterChip
            selected={state.activeTab === 'trace'}
            label="Trace a path"
            icon={<GitBranch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
            onClick={() => state.setActiveTab('trace')}
          />
        </div>
      )}

      {state.isAnchored && state.activeTab === 'corridors' && (
        <TracerCorridorsTab
          displayAnchor={state.displayAnchor}
          analysis={state.analysis}
          analysisLoading={state.analysisLoading}
          analysisSlow={state.analysisSlow}
          analysisError={state.analysisError}
          analysisRetryable={state.analysisRetryable}
          onRetryAnalysis={state.retryAnalysis}
          corridorItems={state.corridorItems}
          allGroupedCorridorCount={state.allGroupedCorridorCount}
          groupedCountByCluster={state.groupedCountByCluster}
          selectedCluster={state.selectedCluster}
          expandedTargetId={state.expandedTargetId}
          showAllCorridors={state.showAllCorridors}
          onSelectCluster={state.setSelectedCluster}
          onToggleExpand={(id) =>
            state.setExpandedTargetId(state.expandedTargetId === id ? null : id)
          }
          onToggleShowAll={() => state.setShowAllCorridors((v) => !v)}
          onSwitchToTrace={() => state.setActiveTab('trace')}
          onOpenInTracer={state.openTargetInPathTracer}
        />
      )}

      {state.isAnchored && state.activeTab === 'keystones' && (
        <TracerKeystonesTab
          displayAnchor={state.displayAnchor}
          analysis={state.analysis}
          analysisLoading={state.analysisLoading}
          analysisSlow={state.analysisSlow}
          analysisError={state.analysisError}
          analysisRetryable={state.analysisRetryable}
          onRetryAnalysis={state.retryAnalysis}
        />
      )}

      {(!state.isAnchored || state.activeTab === 'trace') && (
        <TracerPathTab
          isAnchored={state.isAnchored}
          anchorKey={anchorKey}
          fromValue={state.fromValue}
          toValue={state.toValue}
          maxHops={state.maxHops}
          limits={state.limits}
          onLimitsChange={state.onLimitsChange}
          loading={state.loading}
          slow={state.traceSlow}
          result={state.result}
          error={state.error}
          errorRetryable={state.errorRetryable}
          summary={state.summary}
          quickTargets={state.quickTargets}
          onFromTextChange={(text) => {
            state.setFromValue(text);
            state.setFromNodeId(null);
          }}
          onSelectFromNode={(node) => {
            state.setFromValue(node.label);
            state.setFromNodeId(node.id);
          }}
          onToTextChange={(text) => {
            state.setToValue(text);
            state.setToNodeId(null);
          }}
          onSelectToNode={(node) => {
            state.setToValue(node.label);
            state.setToNodeId(node.id);
            if (state.isAnchored && anchorKey) {
              void state.runTrace(anchorKey, node.id);
            }
          }}
          onMaxHopsChange={state.setMaxHops}
          onRunTrace={(from, to) => {
            void state.runTrace(from, to);
          }}
          onPickQuickTarget={(target) => {
            state.setToValue(target.label);
            state.setToNodeId(target.id);
            void state.runTrace(anchorKey, target.id);
          }}
          onPickDemoPair={() => {
            if (!state.summary?.demoPathPair) return;
            const f = state.summary.demoPathPair.from.id;
            const t = state.summary.demoPathPair.to.id;
            state.setFromValue(state.summary.demoPathPair.from.label);
            state.setFromNodeId(f);
            state.setToValue(state.summary.demoPathPair.to.label);
            state.setToNodeId(t);
            void state.runTrace(f, t);
          }}
        />
      )}
    </Card>
  );
}
