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
import { classifyFetchError } from '../utils/userSafeError';
import { useSlowLoading } from './useSlowLoading';
import { readHashQueryParams, writeHashQueryParams } from './useUrlWidgetParams';

export type TracerTab = 'corridors' | 'keystones' | 'trace';

export const CLUSTER_BADGE_STYLES: Record<NetworkClusterId, string> = {
  revolving_door: 'border-line bg-subtle text-ink-secondary',
  cross_sector: 'border-line bg-subtle text-ink-secondary',
  ownership_governance: 'border-line bg-subtle text-ink-secondary',
  political_network: 'border-line bg-subtle text-ink-secondary',
  testimony: 'border-line bg-subtle text-ink-secondary',
};

const PAC_OR_CAMPAIGN_REL_RE =
  /(?:principal_campaign|leadership_pac|connected_pac|authorized_committee|joint_fundraising|campaign_committee|\bpac\b)/i;
const PAC_OR_CAMPAIGN_LABEL_RE =
  /\bPAC\b|Political Action Committee|\bfor Congress\b|\bfor Senate\b|\bfor President\b|\bVictory Fund\b|\bCampaign Committee\b|\bCommittee to Re-?Elect\b/i;

export function archetypeForNodeKind(
  kind: string,
  hint?: { label?: string; rel?: string }
): EntityArchetypeId {
  if (kind.toLowerCase().includes('org')) {
    if (
      (hint?.rel && PAC_OR_CAMPAIGN_REL_RE.test(hint.rel)) ||
      (hint?.label && PAC_OR_CAMPAIGN_LABEL_RE.test(hint.label))
    ) {
      return 'pac-committee';
    }
    return 'corporate-family';
  }
  return 'lobbyist-witness';
}

export interface UseConnectionTracerOptions {
  anchorKey?: string;
  anchorLabel?: string;
  initialFrom?: string;
  initialTo?: string;
  suggestedTargets: GraphNodeSummary[];
}

const VALID_CLUSTERS = new Set<string>([
  'revolving_door',
  'cross_sector',
  'ownership_governance',
  'political_network',
  'testimony',
]);

function parseTracerTab(raw: string | null | undefined): TracerTab | null {
  return raw === 'corridors' || raw === 'keystones' || raw === 'trace' ? raw : null;
}

function parseTracerCluster(raw: string | null | undefined): NetworkClusterId | 'all' | null {
  if (raw === 'all') return 'all';
  return raw && VALID_CLUSTERS.has(raw) ? (raw as NetworkClusterId) : null;
}

function readTracerUrlParams() {
  const p = readHashQueryParams();
  const rawHops = Number.parseInt(p.get('tr_h') || '', 10);
  return {
    tab: parseTracerTab(p.get('tr_t')),
    cluster: parseTracerCluster(p.get('tr_cl')) ?? 'all',
    hops: rawHops >= 2 && rawHops <= 4 ? rawHops : 4,
    from: p.get('tr_f') ?? '',
    to: p.get('tr_to') ?? '',
  };
}

export function useConnectionTracer({
  anchorKey,
  anchorLabel,
  initialFrom,
  initialTo,
  suggestedTargets,
}: UseConnectionTracerOptions) {
  const isAnchored = Boolean(anchorKey);
  const initialUrl = useMemo(() => readTracerUrlParams(), []);

  const [activeTab, setActiveTabState] = useState<TracerTab>(
    initialUrl.tab ?? (isAnchored ? 'corridors' : 'trace')
  );
  const [selectedCluster, setSelectedClusterState] = useState<
    NetworkClusterId | 'all'
  >(initialUrl.cluster);
  const [expandedTargetId, setExpandedTargetId] = useState<string | null>(null);
  const [showAllCorridors, setShowAllCorridors] = useState(false);
  const [analysis, setAnalysis] = useState<GraphNeighborhoodAnalysis | null>(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const analysisSlow = useSlowLoading(analysisLoading);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysisRetryable, setAnalysisRetryable] = useState(true);
  const [analysisRetryNonce, setAnalysisRetryNonce] = useState(0);

  const [fromValue, setFromValueState] = useState(
    anchorLabel || anchorKey || initialUrl.from || initialFrom || ''
  );
  const [fromNodeId, setFromNodeId] = useState<string | null>(anchorKey ?? null);
  const [toValue, setToValueState] = useState(initialUrl.to || initialTo || '');
  const [toNodeId, setToNodeId] = useState<string | null>(null);
  const [maxHops, setMaxHopsState] = useState(initialUrl.hops);
  const [loading, setLoading] = useState(false);
  const traceSlow = useSlowLoading(loading);
  const [result, setResult] = useState<GraphPathResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorRetryable, setErrorRetryable] = useState(true);
  const [summary, setSummary] = useState<GraphSummaryResponse | null>(null);
  const [summaryError, setSummaryError] = useState(false);

  const setActiveTab = (tab: TracerTab) => {
    setActiveTabState(tab);
    writeHashQueryParams({ tr_t: tab === (isAnchored ? 'corridors' : 'trace') ? null : tab });
  };
  const setSelectedCluster = (cluster: NetworkClusterId | 'all') => {
    setSelectedClusterState(cluster);
    writeHashQueryParams({ tr_cl: cluster === 'all' ? null : cluster });
  };
  const setFromValue = (next: string) => {
    setFromValueState(next);
    if (!isAnchored) writeHashQueryParams({ tr_f: next.trim() || null });
  };
  const setToValue = (next: string) => {
    setToValueState(next);
    writeHashQueryParams({ tr_to: next.trim() || null });
  };
  const setMaxHops = (hops: number) => {
    setMaxHopsState(hops);
    writeHashQueryParams({ tr_h: hops === 4 ? null : String(hops) });
  };

  useEffect(() => {
    const syncFromPop = () => {
      const p = readHashQueryParams();
      const t = parseTracerTab(p.get('tr_t'));
      if (t) setActiveTabState(t);
      const cl = parseTracerCluster(p.get('tr_cl'));
      if (cl) setSelectedClusterState(cl);
      const h = Number.parseInt(p.get('tr_h') || '', 10);
      if (h >= 2 && h <= 4) setMaxHopsState(h);
      if (!isAnchored && p.has('tr_f')) setFromValueState(p.get('tr_f') || '');
      if (p.has('tr_to')) setToValueState(p.get('tr_to') || '');
    };
    window.addEventListener('popstate', syncFromPop);
    return () => window.removeEventListener('popstate', syncFromPop);
  }, [isAnchored]);

  useEffect(() => {
    if (anchorKey) {
      setFromValueState(anchorLabel || anchorKey);
      setFromNodeId(anchorKey);
      setResult(null);
      setError(null);
      setExpandedTargetId(null);
      setShowAllCorridors(false);
    } else if (initialFrom !== undefined || initialTo !== undefined) {
      if (initialFrom !== undefined && !initialUrl.from) setFromValueState(initialFrom);
      if (initialTo !== undefined && !initialUrl.to) setToValueState(initialTo);
      setFromNodeId(null);
    }
  }, [anchorKey, anchorLabel, initialFrom, initialTo, initialUrl.from, initialUrl.to]);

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
        const currentUrlTab = readHashQueryParams().get('tr_t');
        if (!currentUrlTab) {
          if (firstStrong) setExpandedTargetId(firstStrong.target.id);
          else if (res.keystoneBridges.length > 0) setActiveTabState('keystones');
          else if (res.strongestLinks.length === 0) setActiveTabState('trace');
        } else if (firstStrong) {
          setExpandedTargetId(firstStrong.target.id);
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        const info = classifyFetchError(err, 'connection corridors');
        setAnalysis(null);
        setAnalysisError(info.userMessage);
        setAnalysisRetryable(info.retryable);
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
      const info = classifyFetchError(err, 'this connection path');
      setError(info.userMessage);
      setErrorRetryable(info.retryable);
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
    analysisSlow,
    analysisError,
    analysisRetryable,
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
    traceSlow,
    result,
    error,
    errorRetryable,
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
