import { GitBranch, Layers, Network } from 'lucide-react';
import { useConnectionTracer } from '../../hooks/useConnectionTracer';
import type { EntityArchetypeId } from '../../types/navigation';
import type { GraphNodeSummary } from '../../types/graph';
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
  suggestedTargets?: GraphNodeSummary[];
  onOpenArchetype: (archetype: EntityArchetypeId, key: string) => void;
  sectionId?: string;
}

export function ConnectionTracerBlock({
  anchorKey,
  anchorLabel,
  initialFrom,
  initialTo,
  title,
  subtitle,
  suggestedTargets = [],
  onOpenArchetype: _onOpenArchetype,
  sectionId,
}: ConnectionTracerBlockProps) {
  const state = useConnectionTracer({
    anchorKey,
    anchorLabel,
    initialFrom,
    initialTo,
    suggestedTargets,
  });

  return (
    <section
      id={sectionId}
      className="rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-[#edf1eb]">
        <div className="min-w-0 flex-1">
          <h2 className="font-editorial font-normal text-xl sm:text-2xl text-[#1a211d]">
            {title
              ? title
              : state.isAnchored
                ? `Key linkages & network clusters around ${state.displayAnchor}`
                : 'Trace how two people or organizations connect'}
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-[#4f6055] leading-relaxed">
            {subtitle
              ? subtitle
              : state.isAnchored
                ? state.analysis?.found
                  ? state.analysis.narrativeHighlight
                  : state.analysisLoading
                    ? 'Scoring shared bridges, institutional corridors, and keystone connectors across the public-record graph...'
                    : 'Explore weighted multi-bridge ties, keystone connectors, or trace any custom path.'
                : 'Instant search across documented relationships connecting federal agencies, companies, committees, and individuals.'}
          </p>
        </div>

        {state.isAnchored && state.analysis?.found ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-muted tabular-nums">
            <span>
              {state.analysis.summary.directConnections.toLocaleString('en-US')}{' '}
              direct ties
            </span>
            {state.analysis.summary.multiBridgePartnersCount > 0 && (
              <span>
                ·{' '}
                {state.analysis.summary.multiBridgePartnersCount.toLocaleString(
                  'en-US'
                )}{' '}
                {state.analysis.summary.multiBridgePartnersCount === 1
                  ? 'multi-bridge corridor'
                  : 'multi-bridge corridors'}
              </span>
            )}
            {state.analysis.summary.closedTrianglesCount > 0 && (
              <span>
                · {state.analysis.summary.closedTrianglesCount} direct + indirect{' '}
                {state.analysis.summary.closedTrianglesCount === 1
                  ? 'overlap'
                  : 'overlaps'}
              </span>
            )}
          </div>
        ) : state.summary ? (
          <span className="font-mono text-xs text-muted tabular-nums">
            {state.summary.nodeCount
              ? `${state.summary.nodeCount.toLocaleString('en-US')} indexed entities · `
              : ''}
            {state.summary.totalEdges.toLocaleString('en-US')} verified links
          </span>
        ) : state.summaryError ? (
          <span className="font-mono text-xs text-muted">
            Graph index unavailable
          </span>
        ) : null}
      </div>

      {state.isAnchored && (
        <div
          role="tablist"
          aria-label="Network analysis views"
          className="mt-4 flex flex-wrap items-center gap-1.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={state.activeTab === 'corridors'}
            onClick={() => state.setActiveTab('corridors')}
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              state.activeTab === 'corridors'
                ? 'border-[#245c3a] bg-[#245c3a] text-white'
                : 'border-[#dfe5dc] bg-[#fcfcf7] text-[#3a4a40] hover:border-[#245c3a] hover:text-[#245c3a]'
            }`}
          >
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Strongest corridors</span>
            {state.allGroupedCorridorCount > 0 && (
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  state.activeTab === 'corridors'
                    ? 'text-white/85'
                    : 'text-muted'
                }`}
              >
                ({state.allGroupedCorridorCount})
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={state.activeTab === 'keystones'}
            onClick={() => state.setActiveTab('keystones')}
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              state.activeTab === 'keystones'
                ? 'border-[#245c3a] bg-[#245c3a] text-white'
                : 'border-[#dfe5dc] bg-[#fcfcf7] text-[#3a4a40] hover:border-[#245c3a] hover:text-[#245c3a]'
            }`}
          >
            <Network className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Keystone connectors</span>
            {state.analysis?.keystoneBridges &&
              state.analysis.keystoneBridges.length > 0 && (
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    state.activeTab === 'keystones'
                      ? 'text-white/85'
                      : 'text-muted'
                  }`}
                >
                  ({state.analysis.keystoneBridges.length})
                </span>
              )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={state.activeTab === 'trace'}
            onClick={() => state.setActiveTab('trace')}
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              state.activeTab === 'trace'
                ? 'border-[#245c3a] bg-[#245c3a] text-white'
                : 'border-[#dfe5dc] bg-[#fcfcf7] text-[#3a4a40] hover:border-[#245c3a] hover:text-[#245c3a]'
            }`}
          >
            <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Trace any path</span>
          </button>
        </div>
      )}

      {state.isAnchored && state.activeTab === 'corridors' && (
        <TracerCorridorsTab
          displayAnchor={state.displayAnchor}
          analysis={state.analysis}
          analysisLoading={state.analysisLoading}
          analysisError={state.analysisError}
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
        />
      )}

      {(!state.isAnchored || state.activeTab === 'trace') && (
        <TracerPathTab
          isAnchored={state.isAnchored}
          anchorKey={anchorKey}
          fromValue={state.fromValue}
          toValue={state.toValue}
          maxHops={state.maxHops}
          loading={state.loading}
          result={state.result}
          error={state.error}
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
    </section>
  );
}
