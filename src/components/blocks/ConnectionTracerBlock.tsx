import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  ChevronDown,
  ChevronUp,
  GitBranch,
  Layers,
  Network,
  UserCheck,
} from 'lucide-react';
import {
  EntityArchetypeId,
  GraphNeighborhoodAnalysis,
  GraphNodeSummary,
  GraphPathResult,
  NetworkClusterId,
  WeightedNetworkLink,
} from '../../types/civic';
import {
  formatAnchorRolePhrase,
  groupCorridorLinks,
} from '../../utils/corridorGrouping';
import { normalizeDisplayName } from '../../utils/displayNormalization';
import { formatRelationshipLabel } from '../../utils/formatters';
import { buildOrderedPathChain } from '../../utils/graphKernel';
import {
  fetchGraphNeighborhood,
  fetchGraphNodes,
  fetchGraphPath,
  fetchGraphSummary,
  GraphSummaryResponse,
} from '../../utils/multiCatalogClient';
import { CivicLink } from '../CivicLink';

type TracerTab = 'corridors' | 'keystones' | 'trace';

const CLUSTER_BADGE_STYLES: Record<NetworkClusterId, string> = {
  revolving_door: 'border-[#bdd9dc] bg-[#edf6f7] text-[#1d5c66]',
  cross_sector: 'border-[#e4cda5] bg-[#fdf6ea] text-[#7a4b12]',
  ownership_governance: 'border-[#e7c8b7] bg-[#fbf0ea] text-[#8c3b23]',
  political_network: 'border-[#d2d9ec] bg-[#f1f4fb] text-[#2c4478]',
  testimony: 'border-[#cde0d3] bg-[#edf5ef] text-[#245c3a]',
};

function archetypeForNodeKind(kind: string): EntityArchetypeId {
  return kind.toLowerCase().includes('org')
    ? 'corporate-family'
    : 'lobbyist-witness';
}

interface ConnectionTracerBlockProps {
  /** Optional locked or pre-filled starting entity key (used in entity dossiers). */
  anchorKey?: string;
  /** Optional display title for the anchored entity. */
  anchorLabel?: string;
  /** Optional initial query to prefill the Start box in Search or dashboard. */
  initialFrom?: string;
  /** Optional initial query to prefill the End box in dashboard. */
  initialTo?: string;
  /** Optional heading override. */
  title?: string;
  /** Optional subtitle override. */
  subtitle?: string;
  /** Pre-computed verified nearby targets for one-click path inspection. */
  suggestedTargets?: GraphNodeSummary[];
  onOpenArchetype: (archetype: EntityArchetypeId, key: string) => void;
  /** Optional id so a top button in a dossier can scroll smoothly to this block. */
  sectionId?: string;
}

interface NodeAutocompleteInputProps {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  onChangeText: (text: string) => void;
  onSelectNode: (node: GraphNodeSummary) => void;
}

function NodeAutocompleteInput({
  id,
  label,
  value,
  placeholder,
  onChangeText,
  onSelectNode,
}: NodeAutocompleteInputProps) {
  const [open, setOpen] = useState(false);
  const [nodes, setNodes] = useState<GraphNodeSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const timer = setTimeout(() => {
      setLoading(true);
      fetchGraphNodes(value, 7)
        .then((res) => {
          if (active) setNodes(res);
        })
        .catch((err) => {
          console.warn('[ConnectionTracerBlock] node lookup failed:', err);
          if (active) setNodes([]);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 140);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [value, open]);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          document.getElementById(id)?.focus();
          setOpen(false);
        }
      }}
      onBlur={(event) => {
        if (
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget)
        ) {
          setOpen(false);
        }
      }}
    >
      <label
        htmlFor={id}
        className="block text-xs font-semibold text-[#3a4a40] mb-1"
      >
        {label}
      </label>
      <input
        id={id}
        type="text"
        value={value}
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          onChangeText(e.target.value);
          setOpen(true);
        }}
        placeholder={placeholder}
        className="w-full rounded-md border border-input-border bg-[#fcfcf7] px-3 py-2 text-sm text-[#1a211d] focus:border-[#245c3a] focus:outline-none"
      />
      {open && (nodes.length > 0 || loading) && (
        <div
          role="group"
          aria-label={`${label} suggestions`}
          className="absolute left-0 right-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-lg border border-[#dfe5dc] bg-white shadow-lg"
        >
          {loading && nodes.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-muted">
              Searching indexed people &amp; organizations...
            </div>
          ) : (
            nodes.map((node) => {
              const isOrg = node.kind.toLowerCase().includes('org');
              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => {
                    onSelectNode(node);
                    setOpen(false);
                  }}
                  className="flex w-full items-center justify-between gap-2 border-b border-[#edf1eb] px-3 py-2 text-left text-xs transition-colors last:border-b-0 hover:bg-[#f3f6f1] cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                        isOrg
                          ? 'border-[#e7c8b7] bg-[#fbf0ea] text-[#964724]'
                          : 'border-[#bdd9dc] bg-[#e8f4f5] text-[#1d5c66]'
                      }`}
                      aria-hidden="true"
                    >
                      {isOrg ? (
                        <Building2 className="h-3 w-3" />
                      ) : (
                        <UserCheck className="h-3 w-3" />
                      )}
                    </span>
                    <span className="font-medium text-[#1a211d] truncate">
                      {node.label}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-xs text-muted tabular-nums">
                    {node.degree} {node.degree === 1 ? 'link' : 'links'}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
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
  const isAnchored = Boolean(anchorKey);
  const [activeTab, setActiveTab] = useState<TracerTab>(
    isAnchored ? 'corridors' : 'trace'
  );
  const [selectedCluster, setSelectedCluster] = useState<
    NetworkClusterId | 'all'
  >('all');
  const [expandedTargetId, setExpandedTargetId] = useState<string | null>(null);
  const [showAllCorridors, setShowAllCorridors] = useState(false);
  const [analysis, setAnalysis] = useState<GraphNeighborhoodAnalysis | null>(
    null
  );
  const [analysisLoading, setAnalysisLoading] = useState(false);

  const [fromValue, setFromValue] = useState(
    anchorLabel || anchorKey || initialFrom || ''
  );
  const [fromNodeId, setFromNodeId] = useState<string | null>(
    anchorKey ?? null
  );
  const [toValue, setToValue] = useState(initialTo || '');
  const [toNodeId, setToNodeId] = useState<string | null>(null);
  const [maxHops, setMaxHops] = useState(4);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<GraphPathResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<GraphSummaryResponse | null>(null);
  const [summaryError, setSummaryError] = useState(false);

  useEffect(() => {
    if (anchorKey) {
      setFromValue(anchorLabel || anchorKey);
      setFromNodeId(anchorKey);
      setToValue('');
      setToNodeId(null);
      setResult(null);
      setError(null);
      setSelectedCluster('all');
      setExpandedTargetId(null);
      setShowAllCorridors(false);
      setActiveTab('corridors');
    } else if (initialFrom !== undefined || initialTo !== undefined) {
      if (initialFrom !== undefined) setFromValue(initialFrom);
      if (initialTo !== undefined) setToValue(initialTo);
      setFromNodeId(null);
      setActiveTab('trace');
    }
  }, [anchorKey, anchorLabel, initialFrom, initialTo]);

  useEffect(() => {
    if (!anchorKey) {
      setAnalysis(null);
      return;
    }
    let active = true;
    setAnalysisLoading(true);
    fetchGraphNeighborhood(anchorKey, 12, 6)
      .then((res) => {
        if (!active) return;
        setAnalysis(res);
        // Auto-expand the strongest multi-bridge corridor so users immediately see real shared connectors
        const firstStrong = res.strongestLinks.find(
          (l) => l.sharedBridgeCount >= 2
        );
        if (firstStrong) {
          setExpandedTargetId(firstStrong.target.id);
        } else if (res.keystoneBridges.length > 0) {
          setActiveTab('keystones');
        } else if (res.strongestLinks.length === 0) {
          setActiveTab('trace');
        }
      })
      .catch((err) => {
        console.warn('[ConnectionTracerBlock] neighborhood analysis failed:', err);
        if (active) setAnalysis(null);
      })
      .finally(() => { if (active) setAnalysisLoading(false); });
    return () => { active = false; };
  }, [anchorKey]);

  useEffect(() => {
    let active = true;
    fetchGraphSummary()
      .then((res) => { if (active) { setSummary(res); setSummaryError(false); } })
      .catch((err) => {
        console.warn('[ConnectionTracerBlock] graph summary unavailable:', err);
        if (active) setSummaryError(true);
      });
    return () => { active = false; };
  }, []);

  async function runTrace(overrideFrom?: string, overrideTo?: string) {
    const start = (
      overrideFrom ??
      (isAnchored ? anchorKey : fromNodeId || fromValue) ??
      ''
    ).trim();
    const target = (overrideTo ?? toNodeId ?? toValue).trim();
    if (!start || !target) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchGraphPath(start, target, maxHops);
      setResult(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to trace connection'
      );
    } finally {
      setLoading(false);
    }
  }

  const visibleLinks: WeightedNetworkLink[] = useMemo(() => {
    if (!analysis?.strongestLinks) return [];
    if (selectedCluster === 'all') return analysis.strongestLinks;
    return analysis.strongestLinks.filter(
      (link) => link.clusterId === selectedCluster
    );
  }, [analysis, selectedCluster]);

  const corridorItems = useMemo(
    () => groupCorridorLinks(visibleLinks),
    [visibleLinks]
  );

  const allGroupedCorridorCount = useMemo(
    () => groupCorridorLinks(analysis?.strongestLinks ?? []).length,
    [analysis?.strongestLinks]
  );

  const groupedCountByCluster = useMemo(() => {
    const counts = new Map<NetworkClusterId, number>();
    if (!analysis?.strongestLinks || !analysis.clusters) return counts;
    for (const cluster of analysis.clusters) {
      const clusterLinks = analysis.strongestLinks.filter(
        (l) => l.clusterId === cluster.id
      );
      counts.set(cluster.id, groupCorridorLinks(clusterLinks).length);
    }
    return counts;
  }, [analysis]);

  const displayAnchor = anchorLabel || anchorKey || 'this entity';

  const quickTargets = useMemo(() => {
    if (analysis?.strongestLinks && analysis.strongestLinks.length > 0) {
      return analysis.strongestLinks.slice(0, 4).map((l) => l.target);
    }
    return suggestedTargets.slice(0, 4);
  }, [analysis, suggestedTargets]);

  return (
    <section
      id={sectionId}
      className="rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6"
    >
      {/* Header + Plain-English Graph Insight */}
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-[#edf1eb]">
        <div className="min-w-0 flex-1">
          <h2 className="font-editorial font-normal text-xl sm:text-2xl text-[#1a211d]">
            {title
              ? title
              : isAnchored
                ? `Key linkages & network clusters around ${displayAnchor}`
                : 'Trace how two people or organizations connect'}
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-[#4f6055] leading-relaxed">
            {subtitle
              ? subtitle
              : isAnchored
                ? analysis?.found
                  ? analysis.narrativeHighlight
                  : analysisLoading
                    ? 'Scoring shared bridges, institutional corridors, and keystone connectors across the public-record graph...'
                    : 'Explore weighted multi-bridge ties, keystone connectors, or trace any custom path.'
                : 'Instant search across documented relationships connecting federal agencies, companies, committees, and individuals.'}
          </p>
        </div>

        {isAnchored && analysis?.found ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-muted tabular-nums">
            <span>
              {analysis.summary.directConnections.toLocaleString('en-US')} direct
              ties
            </span>
            {analysis.summary.multiBridgePartnersCount > 0 && (
              <span>
                ·{' '}
                {analysis.summary.multiBridgePartnersCount.toLocaleString(
                  'en-US'
                )}{' '}
                {analysis.summary.multiBridgePartnersCount === 1
                  ? 'multi-bridge corridor'
                  : 'multi-bridge corridors'}
              </span>
            )}
            {analysis.summary.closedTrianglesCount > 0 && (
              <span>
                · {analysis.summary.closedTrianglesCount} direct + indirect{' '}
                {analysis.summary.closedTrianglesCount === 1
                  ? 'overlap'
                  : 'overlaps'}
              </span>
            )}
          </div>
        ) : summary ? (
          <span className="font-mono text-xs text-muted tabular-nums">
            {summary.nodeCount
              ? `${summary.nodeCount.toLocaleString('en-US')} indexed entities · `
              : ''}
            {summary.totalEdges.toLocaleString('en-US')} verified links
          </span>
        ) : summaryError ? (
          <span className="font-mono text-xs text-muted">Graph index unavailable</span>
        ) : null}
      </div>

      {/* Mode Switcher Tabs when anchored to an entity */}
      {isAnchored && (
        <div
          role="tablist"
          aria-label="Network analysis views"
          className="mt-4 flex flex-wrap items-center gap-1.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'corridors'}
            onClick={() => setActiveTab('corridors')}
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'corridors'
                ? 'border-[#245c3a] bg-[#245c3a] text-white'
                : 'border-[#dfe5dc] bg-[#fcfcf7] text-[#3a4a40] hover:border-[#245c3a] hover:text-[#245c3a]'
            }`}
          >
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Strongest corridors</span>
            {allGroupedCorridorCount > 0 && (
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  activeTab === 'corridors' ? 'text-white/85' : 'text-muted'
                }`}
              >
                ({allGroupedCorridorCount})
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'keystones'}
            onClick={() => setActiveTab('keystones')}
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'keystones'
                ? 'border-[#245c3a] bg-[#245c3a] text-white'
                : 'border-[#dfe5dc] bg-[#fcfcf7] text-[#3a4a40] hover:border-[#245c3a] hover:text-[#245c3a]'
            }`}
          >
            <Network className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Keystone connectors</span>
            {analysis?.keystoneBridges && analysis.keystoneBridges.length > 0 && (
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  activeTab === 'keystones' ? 'text-white/85' : 'text-muted'
                }`}
              >
                ({analysis.keystoneBridges.length})
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'trace'}
            onClick={() => setActiveTab('trace')}
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'trace'
                ? 'border-[#245c3a] bg-[#245c3a] text-white'
                : 'border-[#dfe5dc] bg-[#fcfcf7] text-[#3a4a40] hover:border-[#245c3a] hover:text-[#245c3a]'
            }`}
          >
            <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Trace any path</span>
          </button>
        </div>
      )}

      {/* TAB 1: WEIGHTED MULTI-BRIDGE CORRIDORS & CLUSTERS */}
      {isAnchored && activeTab === 'corridors' && (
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
          ) : !analysis || corridorItems.length === 0 ? (
            <div className="rounded-lg border border-[#e4eae1] bg-[#fcfcf7] px-4 py-4 text-xs text-[#4f6055]">
              No notable two-step connections were detected for {displayAnchor}. Try{' '}
              <button
                type="button"
                onClick={() => setActiveTab('trace')}
                className="font-semibold text-[#245c3a] underline underline-offset-2 cursor-pointer"
              >
                Trace any path
              </button>{' '}
              to check a specific pair.
            </div>
          ) : (
            <>
              {/* Structural Cluster Filter Chips */}
              {analysis.clusters.length > 1 && (
                <div
                  role="group"
                  aria-label="Filter corridors by relationship cluster"
                  className="mb-3 flex flex-wrap items-center gap-1.5"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedCluster('all')}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      selectedCluster === 'all'
                        ? 'border-[#245c3a] bg-[#e9f1ea] text-[#1d4c30]'
                        : 'border-[#dfe5dc] bg-white text-[#4f6055] hover:border-[#245c3a]'
                    }`}
                  >
                    All groups ({allGroupedCorridorCount})
                  </button>
                  {analysis.clusters.map((cluster) => (
                    <button
                      key={cluster.id}
                      type="button"
                      title={cluster.description}
                      onClick={() => setSelectedCluster(cluster.id)}
                      className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                        selectedCluster === cluster.id
                          ? 'border-[#245c3a] bg-[#e9f1ea] text-[#1d4c30]'
                          : 'border-[#dfe5dc] bg-white text-[#4f6055] hover:border-[#245c3a]'
                      }`}
                    >
                      {cluster.label} (
                      {groupedCountByCluster.get(cluster.id) ?? cluster.count})
                    </button>
                  ))}
                </div>
              )}

              {/* Weighted Corridor List */}
              <div className="divide-y divide-[#edf1eb] rounded-lg border border-[#e4eae1] bg-[#fcfcf7]">
                {(showAllCorridors
                  ? corridorItems
                  : corridorItems.slice(0, 6)
                ).map((item) => {
                  const isExpanded = expandedTargetId === item.id;

                  if (item.kind === 'shared-connector') {
                    const clusterStyle = CLUSTER_BADGE_STYLES[item.clusterId];
                    const shownTargets = item.targets.slice(0, 3);
                    const hiddenTargetCount = Math.max(
                      0,
                      item.targets.length - shownTargets.length
                    );

                    return (
                      <div key={item.id} className="px-3.5 py-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-sm font-semibold text-[#1a211d]">
                                {shownTargets.map((t, idx) => (
                                  <Fragment key={t.target.id}>
                                    <CivicLink
                                      text={t.target.label}
                                      explicitArchetype={archetypeForNodeKind(
                                        t.target.kind
                                      )}
                                      explicitKey={t.target.id}
                                      className="text-sm font-semibold text-[#1a211d]"
                                    />
                                    {idx < shownTargets.length - 1 && (
                                      <span
                                        className="font-normal text-muted"
                                        aria-hidden="true"
                                      >
                                        &amp;
                                      </span>
                                    )}
                                  </Fragment>
                                ))}
                                {hiddenTargetCount > 0 && (
                                  <span className="font-mono text-xs font-normal text-muted">
                                    +{hiddenTargetCount} more
                                  </span>
                                )}
                              </div>
                              <span
                                className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-medium ${clusterStyle}`}
                              >
                                {item.clusterLabel}
                              </span>
                              {item.isClosedTriangle && (
                                <span
                                  title={`Also directly connected with ${displayAnchor}`}
                                  className="inline-flex items-center rounded border border-[#d6e0d4] bg-white px-1.5 py-0.5 text-[11px] font-medium text-[#3a4a40]"
                                >
                                  Direct + indirect
                                </span>
                              )}
                              {item.hasConflict && (
                                <span className="text-[11px] font-semibold text-[#8c3b23]">
                                  · Data conflict flag
                                </span>
                              )}
                            </div>

                            {/* Proportional Tie-Strength Bar */}
                            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                              <div
                                className="h-1.5 flex-1 max-w-[260px] overflow-hidden rounded-full bg-[#e4eae1]"
                                aria-hidden="true"
                              >
                                <div
                                  className="h-full rounded-full bg-[#245c3a] transition-all"
                                  style={{ width: `${item.relativeStrength}%` }}
                                />
                              </div>
                              <span className="font-mono text-xs font-semibold text-[#1d4c30] tabular-nums">
                                1 shared connector · {item.targets.length}{' '}
                                {item.targets.every((t) =>
                                  t.target.kind.toLowerCase().includes('org')
                                )
                                  ? 'linked institutions'
                                  : item.targets.every(
                                        (t) =>
                                          !t.target.kind
                                            .toLowerCase()
                                            .includes('org')
                                      )
                                    ? 'linked people'
                                    : 'linked entities'}
                              </span>
                            </div>

                            {/* Single Bridge Preview */}
                            {!isExpanded && (
                              <p className="mt-1.5 text-xs text-[#4f6055] truncate">
                                via {normalizeDisplayName(item.bridge.label)}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              aria-expanded={isExpanded}
                              aria-label={`${isExpanded ? 'Hide details' : 'Inspect'} for ${normalizeDisplayName(item.bridge.label)}`}
                              onClick={() =>
                                setExpandedTargetId(isExpanded ? null : item.id)
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-[#d6e0d4] bg-white px-2.5 py-1 text-xs font-medium text-[#245c3a] transition-colors hover:border-[#245c3a] hover:bg-[#f3f7f2] cursor-pointer"
                            >
                              <span>
                                {isExpanded ? 'Hide details' : 'Inspect'}
                              </span>
                              {isExpanded ? (
                                <ChevronUp
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              ) : (
                                <ChevronDown
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              )}
                            </button>
                          </div>
                        </div>

                        {/* Expanded Single Connector Linking Multiple Institutions */}
                        {isExpanded && (
                          <div className="mt-3 rounded-md border border-[#e4eae1] bg-white px-3 py-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#edf1eb] text-xs">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[11px] text-muted">
                                  Shared connector:
                                </span>
                                <CivicLink
                                  text={normalizeDisplayName(item.bridge.label)}
                                  explicitArchetype={archetypeForNodeKind(
                                    item.bridge.kind
                                  )}
                                  explicitKey={item.bridge.id}
                                  className="font-semibold text-[#1a211d]"
                                />
                                <span className="rounded bg-[#e9f1ea] px-1.5 py-0.5 text-[11px] font-medium text-[#245c3a]">
                                  {formatAnchorRolePhrase(
                                    item.bridge.relToAnchor,
                                    displayAnchor
                                  )}
                                </span>
                              </div>
                              <span
                                title="Total public-record relationships recorded for this person or organization across federal disclosures"
                                className="font-mono text-[11px] text-muted tabular-nums"
                              >
                                {item.bridge.degree}{' '}
                                {item.bridge.degree === 1 ? 'public-record tie' : 'public-record ties'}
                              </span>
                            </div>
                            {item.bridge.roleDetail && (
                              <p className="mt-1.5 text-[11px] leading-relaxed text-[#4f6055]">
                                {item.bridge.roleDetail}
                              </p>
                            )}
                            <ul className="mt-2 divide-y divide-[#f1f4ef]">
                              {item.targets.map((t) => {
                                const b = t.bridges[0];
                                return (
                                  <li
                                    key={t.target.id}
                                    className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-1 last:pb-0 text-xs"
                                  >
                                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                      <span
                                        className="text-muted"
                                        aria-hidden="true"
                                      >
                                        →
                                      </span>
                                      <CivicLink
                                        text={t.target.label}
                                        explicitArchetype={archetypeForNodeKind(
                                          t.target.kind
                                        )}
                                        explicitKey={t.target.id}
                                        className="font-semibold text-[#1a211d]"
                                      />
                                      {b?.relToTarget && (
                                        <span className="rounded bg-[#eaf2f8] px-1.5 py-0.5 text-[11px] font-medium text-[#235070]">
                                          {b.relToTarget}
                                        </span>
                                      )}
                                      {t.hasConflict && (
                                        <span className="text-[11px] font-semibold text-[#8c3b23]">
                                          · Data conflict flag
                                        </span>
                                      )}
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setToValue(t.target.label);
                                        setToNodeId(t.target.id);
                                        setActiveTab('trace');
                                        runTrace(anchorKey, t.target.id);
                                      }}
                                      className="text-[11px] font-semibold text-[#245c3a] underline underline-offset-2 cursor-pointer shrink-0"
                                    >
                                      Open in path tracer
                                    </button>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        )}
                      </div>
                    );
                  }

                  const link = item.link;
                  const previewNames = link.bridges
                    .slice(0, 3)
                    .map((b) => normalizeDisplayName(b.label));
                  const remainingCount = Math.max(
                    0,
                    link.sharedBridgeCount - previewNames.length
                  );
                  const clusterStyle = CLUSTER_BADGE_STYLES[link.clusterId];

                  return (
                    <div key={link.target.id} className="px-3.5 py-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <CivicLink
                              text={link.target.label}
                              explicitArchetype={archetypeForNodeKind(
                                link.target.kind
                              )}
                              explicitKey={link.target.id}
                              className="text-sm font-semibold text-[#1a211d]"
                            />
                            <span
                              className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-medium ${clusterStyle}`}
                            >
                              {link.clusterLabel}
                            </span>
                            {link.isClosedTriangle && (
                              <span
                                title={`${link.target.label} also has a direct connection with ${displayAnchor}`}
                                className="inline-flex items-center rounded border border-[#d6e0d4] bg-white px-1.5 py-0.5 text-[11px] font-medium text-[#3a4a40]"
                              >
                                Direct + indirect
                              </span>
                            )}
                            {link.hasConflict && (
                              <span className="text-[11px] font-semibold text-[#8c3b23]">
                                · Data conflict flag
                              </span>
                            )}
                          </div>

                          {/* Proportional Tie-Strength Bar */}
                          <div className="mt-2 flex items-center gap-3">
                            <div
                              className="h-1.5 flex-1 max-w-[260px] overflow-hidden rounded-full bg-[#e4eae1]"
                              aria-hidden="true"
                            >
                              <div
                                className="h-full rounded-full bg-[#245c3a] transition-all"
                                style={{ width: `${link.relativeStrength}%` }}
                              />
                            </div>
                            <span className="font-mono text-xs font-semibold text-[#1d4c30] tabular-nums">
                              {link.sharedBridgeCount}{' '}
                              {link.sharedBridgeCount === 1
                                ? 'shared connector'
                                : 'shared connectors'}
                            </span>
                          </div>

                          {/* Concise Bridge Preview */}
                          {!isExpanded && previewNames.length > 0 && (
                            <p className="mt-1.5 text-xs text-[#4f6055] truncate">
                              via {previewNames.join(', ')}
                              {remainingCount > 0
                                ? ` +${remainingCount} more`
                                : ''}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            onClick={() =>
                              setExpandedTargetId(
                                isExpanded ? null : link.target.id
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-[#d6e0d4] bg-white px-2.5 py-1 text-xs font-medium text-[#245c3a] transition-colors hover:border-[#245c3a] hover:bg-[#f3f7f2] cursor-pointer"
                          >
                            <span>
                              {isExpanded ? 'Hide connectors' : 'Inspect'}
                            </span>
                            {isExpanded ? (
                              <ChevronUp
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                            ) : (
                              <ChevronDown
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        </div>
                      </div>

                      {/* Expanded Shared-Bridge Evidence (each connector listed once) */}
                      {isExpanded && link.bridges.length > 0 && (
                        <div className="mt-3 rounded-md border border-[#e4eae1] bg-white px-3 py-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[#edf1eb] text-[11px] text-muted">
                            <span>
                              {link.sharedBridgeCount > link.bridges.length
                                ? `Showing top ${link.bridges.length} most specific connectors of ${link.sharedBridgeCount}`
                                : `All ${link.bridges.length} shared ${
                                    link.bridges.length === 1
                                      ? 'connector'
                                      : 'connectors'
                                  } linking ${displayAnchor} and ${link.target.label}`}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setToValue(link.target.label);
                                setToNodeId(link.target.id);
                                setActiveTab('trace');
                                runTrace(anchorKey, link.target.id);
                              }}
                              className="font-semibold text-[#245c3a] underline underline-offset-2 cursor-pointer"
                            >
                              Open in path tracer
                            </button>
                          </div>

                          <ul className="mt-2 divide-y divide-[#f1f4ef]">
                            {link.bridges.map((bridge) => (
                              <li
                                key={bridge.id}
                                className="py-2 first:pt-0 last:pb-0 text-xs"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <CivicLink
                                      text={normalizeDisplayName(bridge.label)}
                                      explicitArchetype={archetypeForNodeKind(
                                        bridge.kind
                                      )}
                                      explicitKey={bridge.id}
                                      className="font-semibold text-[#1a211d]"
                                    />
                                    <span className="rounded bg-[#e9f1ea] px-1.5 py-0.5 text-[11px] font-medium text-[#245c3a]">
                                      {bridge.relToAnchor}
                                    </span>
                                    {bridge.relToTarget !==
                                      bridge.relToAnchor && (
                                      <>
                                        <span
                                          className="text-muted"
                                          aria-hidden="true"
                                        >
                                          →
                                        </span>
                                        <span className="rounded bg-[#eaf2f8] px-1.5 py-0.5 text-[11px] font-medium text-[#235070]">
                                          {bridge.relToTarget}
                                        </span>
                                      </>
                                    )}
                                    {bridge.conflict && (
                                      <span className="text-[11px] font-semibold text-[#8c3b23]">
                                        · Data conflict flag
                                      </span>
                                    )}
                                  </div>
                                  <span
                                    title="Total public-record relationships recorded for this person or organization across federal disclosures"
                                    className="font-mono text-[11px] text-muted tabular-nums"
                                  >
                                    {bridge.degree}{' '}
                                    {bridge.degree === 1 ? 'public-record tie' : 'public-record ties'}
                                  </span>
                                </div>
                                {bridge.roleDetail && (
                                  <p className="mt-0.5 text-[11px] leading-relaxed text-[#4f6055] line-clamp-1">
                                    {bridge.roleDetail}
                                  </p>
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {corridorItems.length > 6 && (
                <div className="mt-2.5">
                  <button
                    type="button"
                    onClick={() => setShowAllCorridors((v) => !v)}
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
                sides, giving more weight to focused connectors and skipping
                broad catch-all hubs with more than{' '}
                {analysis.summary.hubDegreeThreshold} links.
                {analysis.summary.scannedNeighbors <
                  analysis.summary.directConnections &&
                  ` Scanned top ${analysis.summary.scannedNeighbors} of ${analysis.summary.directConnections} direct ties.`}
              </p>
            </>
          )}
        </div>
      )}

      {/* TAB 2: KEYSTONE CONNECTORS (HIGH LOCAL BROKERAGE) */}
      {isAnchored && activeTab === 'keystones' && (
        <div className="mt-4">
          {analysisLoading && !analysis ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {[0, 1].map((i) => (
                <div
                  key={i}
                  className="h-28 rounded-lg border border-[#edf1eb] bg-[#f8faf7] animate-pulse"
                />
              ))}
            </div>
          ) : !analysis || analysis.keystoneBridges.length === 0 ? (
            <div className="rounded-lg border border-[#e4eae1] bg-[#fcfcf7] px-4 py-4 text-xs text-[#4f6055]">
              No multi-institution keystone connectors were found in direct
              public-record connections for {displayAnchor}.
            </div>
          ) : (
            <>
              <p className="mb-3 text-xs text-[#4f6055]">
                Direct ties of {displayAnchor} that bridge into the widest set
                of outside institutions.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {analysis.keystoneBridges.map((kb) => {
                  const isOrg = kb.node.kind.toLowerCase().includes('org');
                  return (
                    <div
                      key={kb.node.id}
                      className="rounded-lg border border-[#e4eae1] bg-[#fcfcf7] p-3.5 flex flex-col justify-between gap-2.5"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded border ${
                                isOrg
                                  ? 'border-[#e7c8b7] bg-[#fbf0ea] text-[#964724]'
                                  : 'border-[#bdd9dc] bg-[#e8f4f5] text-[#1d5c66]'
                              }`}
                              aria-hidden="true"
                            >
                              {isOrg ? (
                                <Building2 className="h-3.5 w-3.5" />
                              ) : (
                                <UserCheck className="h-3.5 w-3.5" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <CivicLink
                                text={kb.node.label}
                                explicitArchetype={archetypeForNodeKind(
                                  kb.node.kind
                                )}
                                explicitKey={kb.node.id}
                                className="text-sm font-semibold text-[#1a211d] truncate block"
                              />
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#4f6055]">
                                <span>{kb.roleAtAnchor}</span>
                                {kb.crossDomain && (
                                  <span className="rounded border border-[#e4cda5] bg-[#fdf6ea] px-1.5 py-0.2 text-[10px] font-medium text-[#7a4b12]">
                                    Cross-sector
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <span className="shrink-0 rounded-md border border-[#cde0d3] bg-[#edf5ef] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#1d4c30] tabular-nums">
                            +{kb.outsideReachCount} outside
                          </span>
                        </div>

                        {kb.topConnections.length > 0 && (
                          <div className="mt-2.5 border-t border-[#e8eee5] pt-2">
                            <div className="text-[11px] font-medium text-muted mb-1">
                              Also linked to:
                            </div>
                            <ul className="space-y-1">
                              {kb.topConnections.map((conn) => (
                                <li
                                  key={conn.id}
                                  className="flex items-baseline justify-between gap-2 text-xs"
                                >
                                  <CivicLink
                                    text={conn.label}
                                    explicitArchetype={archetypeForNodeKind(
                                      conn.kind
                                    )}
                                    explicitKey={conn.id}
                                    className="font-medium text-[#1a211d] truncate"
                                  />
                                  <span className="shrink-0 text-[11px] text-[#596a5f]">
                                    {conn.relationshipLabel}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 3 (or default on Search page): INTERACTIVE SHORTEST-PATH TRACER */}
      {(!isAnchored || activeTab === 'trace') && (
        <div className="mt-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runTrace();
            }}
            className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
          >
            {!isAnchored && (
              <div className="md:col-span-4">
                <NodeAutocompleteInput
                  id="conn-from-input"
                  label="First Person or Organization"
                  value={fromValue}
                  placeholder="Pick or type a person, agency, or org..."
                  onChangeText={(text) => {
                    setFromValue(text);
                    setFromNodeId(null);
                  }}
                  onSelectNode={(node) => {
                    setFromValue(node.label);
                    setFromNodeId(node.id);
                  }}
                />
              </div>
            )}

            <div className={isAnchored ? 'md:col-span-7' : 'md:col-span-4'}>
              <NodeAutocompleteInput
                id="conn-to-input"
                label={
                  isAnchored
                    ? 'Target Person, Company, Agency, or Committee'
                    : 'Second Person or Organization'
                }
                value={toValue}
                placeholder="Type to pick from indexed entities..."
                onChangeText={(text) => {
                  setToValue(text);
                  setToNodeId(null);
                }}
                onSelectNode={(node) => {
                  setToValue(node.label);
                  setToNodeId(node.id);
                  if (isAnchored && anchorKey) {
                    runTrace(anchorKey, node.id);
                  }
                }}
              />
            </div>

            <div className="md:col-span-2">
              <label
                htmlFor="conn-hops-select"
                className="block text-xs font-semibold text-[#3a4a40] mb-1"
              >
                Max Steps
              </label>
              <select
                id="conn-hops-select"
                value={maxHops}
                onChange={(e) => setMaxHops(Number(e.target.value))}
                className="w-full rounded-md border border-input-border bg-[#fcfcf7] px-3 py-2 text-sm text-[#1a211d] focus:border-[#245c3a] focus:outline-none"
              >
                <option value={2}>Up to 2 steps</option>
                <option value={3}>Up to 3 steps</option>
                <option value={4}>Up to 4 steps</option>
              </select>
            </div>

            <div className={isAnchored ? 'md:col-span-3' : 'md:col-span-2'}>
              <button
                type="submit"
                disabled={
                  loading ||
                  !toValue.trim() ||
                  (!isAnchored && !fromValue.trim())
                }
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-[#245c3a] px-4 py-2 text-sm font-semibold text-white whitespace-nowrap hover:bg-[#1b472c] disabled:opacity-55 cursor-pointer"
              >
                <GitBranch className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{loading ? 'Tracing...' : 'Find Connection'}</span>
              </button>
            </div>
          </form>

          {isAnchored && quickTargets.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[#4f6055]">
              <span className="text-muted">Top targets:</span>
              {quickTargets.map((target) => (
                <button
                  key={target.id}
                  type="button"
                  onClick={() => {
                    setToValue(target.label);
                    setToNodeId(target.id);
                    runTrace(anchorKey, target.id);
                  }}
                  className="rounded-md border border-[#dfe5dc] bg-[#f3f6f1] px-2.5 py-1 text-xs font-medium text-[#1d4c30] transition-colors hover:border-[#245c3a] hover:bg-[#e9f1ea] cursor-pointer"
                >
                  {target.label}
                </button>
              ))}
            </div>
          )}

          {!isAnchored && summary?.demoPathPair && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[#4f6055]">
              <span>Try a verified live pair:</span>
              <button
                type="button"
                onClick={() => {
                  const f = summary.demoPathPair.from.id;
                  const t = summary.demoPathPair.to.id;
                  setFromValue(summary.demoPathPair.from.label);
                  setFromNodeId(f);
                  setToValue(summary.demoPathPair.to.label);
                  setToNodeId(t);
                  runTrace(f, t);
                }}
                className="font-semibold text-[#245c3a] hover:underline cursor-pointer"
              >
                {summary.demoPathPair.from.label} →{' '}
                {summary.demoPathPair.to.label}
              </button>
            </div>
          )}

          {error && (
            <p className="mt-3 text-xs font-medium text-[#8c3b23]">{error}</p>
          )}

          {result &&
            (() => {
              const chain = buildOrderedPathChain(result);
              const roleDetails = chain
                ? chain.hops
                    .map((h) => h.edge.roleDetail?.trim())
                    .filter((d): d is string => Boolean(d))
                : [];
              const uniqueRoleDetails = roleDetails.filter((detail, i) => {
                const lower = detail.toLowerCase();
                return !roleDetails.some(
                  (other, j) =>
                    i !== j &&
                    other.length >= detail.length &&
                    other.toLowerCase().includes(lower) &&
                    (other.length > detail.length || j < i)
                );
              });

              const renderChainNode = (
                node: { id: string; label: string; kind: string },
                isCurrentAnchor: boolean
              ) => {
                if (isCurrentAnchor) {
                  return (
                    <span className="font-semibold text-[#1a211d]">
                      {node.label}
                    </span>
                  );
                }
                return (
                  <CivicLink
                    text={node.label}
                    explicitArchetype={archetypeForNodeKind(node.kind)}
                    explicitKey={node.id}
                    className="font-semibold"
                  />
                );
              };

              return (
                <div className="mt-4 border-t border-[#edf1eb] pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span
                      className={`font-semibold ${
                        result.found ? 'text-[#245c3a]' : 'text-[#8c3b23]'
                      }`}
                    >
                      {result.found
                        ? `Connected in ${result.hopCount} step${result.hopCount === 1 ? '' : 's'}`
                        : 'No connection found within the step limit'}
                    </span>
                    <span className="text-[#4f6055]">{result.note}</span>
                  </div>

                  {chain && (
                    <div className="mt-3 rounded-lg border border-[#e4eae1] bg-[#fcfcf7] px-3.5 py-3">
                      <div
                        role="list"
                        aria-label="Connection chain"
                        className="flex flex-wrap items-center gap-x-2 gap-y-2 text-xs sm:text-sm"
                      >
                        <span role="listitem">
                          {renderChainNode(
                            chain.startNode,
                            Boolean(
                              isAnchored &&
                                anchorKey &&
                                chain.startNode.id.toLowerCase() ===
                                  anchorKey.toLowerCase()
                            )
                          )}
                        </span>

                        {chain.hops.map((hop, idx) => {
                          const relLabel = formatRelationshipLabel(
                            hop.edge.relationshipType
                          );
                          const isForward = hop.direction === 'forward';
                          const relationTitle = `${hop.edge.subjectLabel} · ${relLabel} · ${hop.edge.objectLabel}`;
                          return (
                            <Fragment key={`${hop.edge.key}-${idx}`}>
                              <span
                                title={relationTitle}
                                className="inline-flex items-center gap-1 rounded bg-[#e9f1ea] px-2 py-0.5 text-xs font-medium text-[#245c3a]"
                              >
                                {!isForward && (
                                  <span aria-hidden="true">←</span>
                                )}
                                <span>{relLabel}</span>
                                {isForward && <span aria-hidden="true">→</span>}
                              </span>
                              {hop.edge.conflict && (
                                <span className="text-xs font-semibold text-[#8c3b23]">
                                  (Conflict flagged)
                                </span>
                              )}
                              <span role="listitem">
                                {renderChainNode(
                                  hop.nextNode,
                                  Boolean(
                                    isAnchored &&
                                      anchorKey &&
                                      hop.nextNode.id.toLowerCase() ===
                                        anchorKey.toLowerCase()
                                  )
                                )}
                              </span>
                            </Fragment>
                          );
                        })}
                      </div>

                      {uniqueRoleDetails.length > 0 && (
                        <p className="mt-2 text-xs leading-relaxed text-[#4f6055] line-clamp-2">
                          {uniqueRoleDetails.join(' · ')}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}
        </div>
      )}
    </section>
  );
}
