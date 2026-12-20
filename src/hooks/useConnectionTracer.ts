import { useEffect, useMemo, useState } from 'react';
import type { EntityArchetypeId } from '../types/navigation';
import type {
  GraphNeighborhoodAnalysis,
  GraphNodeSummary,
  GraphPathResult,
  NetworkClusterId,
  WeightedNetworkLink,
} from '../types/graph';
import { groupCorridorLinks } from '../utils/corridorGrouping';
import {
  fetchGraphNeighborhood,
  fetchGraphPath,
  fetchGraphSummary,
  type GraphSummaryResponse,
} from '../utils/multiCatalogClient';

export type TracerTab = 'corridors' | 'keystones' | 'trace';

export const CLUSTER_BADGE_STYLES: Record<NetworkClusterId, string> = {
  revolving_door: 'border-[#bdd9dc] bg-[#edf6f7] text-[#1d5c66]',
  cross_sector: 'border-[#e4cda5] bg-[#fdf6ea] text-[#7a4b12]',
  ownership_governance: 'border-[#e7c8b7] bg-[#fbf0ea] text-[#8c3b23]',
  political_network: 'border-[#d2d9ec] bg-[#f1f4fb] text-[#2c4478]',
  testimony: 'border-[#cde0d3] bg-[#edf5ef] text-[#245c3a]',
};

export function archetypeForNodeKind(kind: string): EntityArchetypeId {
  return kind.toLowerCase().includes('org')
    ? 'corporate-family'
    : 'lobbyist-witness';
}

export interface UseConnectionTracerOptions {
  anchorKey?: string;
  anchorLabel?: string;
  initialFrom?: string;
  initialTo?: string;
  suggestedTargets: GraphNodeSummary[];
}

export function useConnectionTracer({
  anchorKey,
  anchorLabel,
  initialFrom,
  initialTo,
  suggestedTargets,
}: UseConnectionTracerOptions) {
  const isAnchored = Boolean(anchorKey);
  const [activeTab, setActiveTab] = useState<TracerTab>(
    isAnchored ? 'corridors' : 'trace'
  );
  const [selectedCluster, setSelectedCluster] = useState<
    NetworkClusterId | 'all'
  >('all');
  const [expandedTargetId, setExpandedTargetId] = useState<string | null>(null);
  const [showAllCorridors, setShowAllCorridors] = useState(false);
  const [analysis, setAnalysis] = useState<GraphNeighborhoodAnalysis | null>(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysisRetryNonce, setAnalysisRetryNonce] = useState(0);

  const [fromValue, setFromValue] = useState(anchorLabel || anchorKey || initialFrom || '');
  const [fromNodeId, setFromNodeId] = useState<string | null>(anchorKey ?? null);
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
      setAnalysisError(null);
      return;
    }
    const controller = new AbortController();
    setAnalysisLoading(true);
    setAnalysisError(null);
    fetchGraphNeighborhood(anchorKey, 12, 6, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setAnalysis(res);
        const firstStrong = res.strongestLinks.find((l) => l.sharedBridgeCount >= 2);
        if (firstStrong) setExpandedTargetId(firstStrong.target.id);
        else if (res.keystoneBridges.length > 0) setActiveTab('keystones');
        else if (res.strongestLinks.length === 0) setActiveTab('trace');
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        console.warn('[useConnectionTracer] neighborhood analysis failed:', err);
        setAnalysis(null);
        setAnalysisError(
          err instanceof Error ? err.message : 'Unable to load two-step connection corridors.'
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setAnalysisLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [anchorKey, analysisRetryNonce]);

  useEffect(() => {
    const controller = new AbortController();
    fetchGraphSummary(controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setSummary(res);
          setSummaryError(false);
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        console.warn('[useConnectionTracer] graph summary unavailable:', err);
        setSummaryError(true);
      });
    return () => {
      controller.abort();
    };
  }, []);

  async function runTrace(overrideFrom?: string, overrideTo?: string) {
    const start = (overrideFrom ?? (isAnchored ? anchorKey : fromNodeId || fromValue) ?? '').trim();
    const target = (overrideTo ?? toNodeId ?? toValue).trim();
    if (!start || !target) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchGraphPath(start, target, maxHops);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to trace connection');
    } finally {
      setLoading(false);
    }
  }

  function openTargetInPathTracer(targetId: string, targetLabel: string) {
    setToValue(targetLabel);
    setToNodeId(targetId);
    setActiveTab('trace');
    void runTrace(anchorKey, targetId);
  }

  const visibleLinks: WeightedNetworkLink[] = useMemo(() => {
    if (!analysis?.strongestLinks) return [];
    if (selectedCluster === 'all') return analysis.strongestLinks;
    return analysis.strongestLinks.filter((link) => link.clusterId === selectedCluster);
  }, [analysis, selectedCluster]);

  const corridorItems = useMemo(() => groupCorridorLinks(visibleLinks), [visibleLinks]);

  const allGroupedCorridorCount = useMemo(
    () => groupCorridorLinks(analysis?.strongestLinks ?? []).length,
    [analysis?.strongestLinks]
  );

  const groupedCountByCluster = useMemo(() => {
    const counts = new Map<NetworkClusterId, number>();
    if (!analysis?.strongestLinks || !analysis.clusters) return counts;
    for (const cluster of analysis.clusters) {
      const clusterLinks = analysis.strongestLinks.filter((l) => l.clusterId === cluster.id);
      counts.set(cluster.id, groupCorridorLinks(clusterLinks).length);
    }
    return counts;
  }, [analysis]);

  const quickTargets = useMemo(() => {
    if (analysis?.strongestLinks && analysis.strongestLinks.length > 0) {
      return analysis.strongestLinks.slice(0, 4).map((l) => l.target);
    }
    return suggestedTargets.slice(0, 4);
  }, [analysis, suggestedTargets]);

  return {
    isAnchored,
    displayAnchor: anchorLabel || anchorKey || 'this entity',
    activeTab,
    setActiveTab,
    selectedCluster,
    setSelectedCluster,
    expandedTargetId,
    setExpandedTargetId,
    showAllCorridors,
    setShowAllCorridors,
    analysis,
    analysisLoading,
    analysisError,
    retryAnalysis: () => setAnalysisRetryNonce((n) => n + 1),
    fromValue,
    setFromValue,
    setFromNodeId,
    toValue,
    setToValue,
    setToNodeId,
    maxHops,
    setMaxHops,
    loading,
    result,
    error,
    summary,
    summaryError,
    runTrace,
    openTargetInPathTracer,
    corridorItems,
    allGroupedCorridorCount,
    groupedCountByCluster,
    quickTargets,
  };
}
