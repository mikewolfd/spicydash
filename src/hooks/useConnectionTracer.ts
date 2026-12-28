import { useEffect, useMemo, useRef, useState } from 'react';
import type { EntityArchetypeId } from '../types/navigation';
import type {
  GraphNeighborhoodAnalysis,
  GraphPathResult,
  TraceOptions,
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
/**
 * Names that state what the organization is. "PAC" counts only in capitals and
 * as the last word, so "Pac Rim Inc" and "PAC-12 Conference" stay organizations.
 */
const PAC_NAME_RE = /\bPAC\)?$/;
const POLITICAL_COMMITTEE_NAME_RE =
  /\bPolitical Action Committee\b|\bfor (?:Congress|Senate|President)$/i;

/**
 * Record type for a node. A relationship that only a political committee can
 * have settles it; otherwise only a name that states the type outright counts.
 */
export function archetypeForNodeKind(
  kind: string,
  hint?: { label?: string; rel?: string }
): EntityArchetypeId {
  if (!kind.toLowerCase().includes('org')) return 'lobbyist-witness';
  if (hint?.rel && PAC_OR_CAMPAIGN_REL_RE.test(hint.rel)) return 'pac-committee';
  const label = hint?.label?.trim() ?? '';
  return PAC_NAME_RE.test(label) || POLITICAL_COMMITTEE_NAME_RE.test(label)
    ? 'pac-committee'
    : 'corporate-family';
}

export interface UseConnectionTracerOptions {
  anchorKey?: string;
  anchorLabel?: string;
  initialFrom?: string;
  initialTo?: string;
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

const TRACER_PARAM_KEYS = ['tr_t', 'tr_cl', 'tr_h', 'tr_min', 'tr_year', 'tr_f', 'tr_fi', 'tr_to', 'tr_ti'] as const;

interface TracerUrlState {
  tab: TracerTab | null;
  cluster: NetworkClusterId | 'all';
  hops: number;
  limits: TraceOptions;
  from: string;
  fromId: string | null;
  to: string;
  toId: string | null;
}

/** Tracer state in the address. A missing parameter means the default value. */
function readTracerUrlParams(): TracerUrlState {
  const p = readHashQueryParams();
  const year = Number(p.get('tr_year'));
  const rawHops = Number.parseInt(p.get('tr_h') || '', 10);
  return {
    tab: parseTracerTab(p.get('tr_t')),
    cluster: parseTracerCluster(p.get('tr_cl')) ?? 'all',
    limits: {
      minHops: p.get('tr_min') === '2' ? 2 : 1,
      asOfYear: Number.isInteger(year) && year >= 1900 && year <= new Date().getUTCFullYear() ? year : undefined,
    },
    hops: rawHops >= 2 && rawHops <= 6 ? rawHops : 6,
    from: p.get('tr_f') ?? '',
    fromId: p.get('tr_fi') || null,
    to: p.get('tr_to') ?? '',
    toId: p.get('tr_ti') || null,
  };
}

/** True when the address holds tracer state, so the page should open with the tracer showing. */
export function hasTracerUrlState(): boolean {
  const p = readHashQueryParams();
  return TRACER_PARAM_KEYS.some((key) => Boolean(p.get(key)));
}

/** Forgets the tracer state in the address, for when the reader closes the tracer. */
export function clearTracerUrlState(): void {
  writeHashQueryParams(Object.fromEntries(TRACER_PARAM_KEYS.map((key) => [key, null])));
}

/** Shared connections of the chosen group, with the size of every group. */
function useCorridorGroups(
  analysis: GraphNeighborhoodAnalysis | null,
  selectedCluster: NetworkClusterId | 'all'
) {
  return useMemo(() => {
    const links: WeightedNetworkLink[] = analysis?.strongestLinks ?? [];
    const inCluster = (clusterId: NetworkClusterId) =>
      groupCorridorLinks(links.filter((link) => link.clusterId === clusterId));
    return {
      corridorItems:
        selectedCluster === 'all' ? groupCorridorLinks(links) : inCluster(selectedCluster),
      allGroupedCorridorCount: groupCorridorLinks(links).length,
      groupedCountByCluster: new Map<NetworkClusterId, number>(
        (analysis?.clusters ?? []).map((cluster) => [cluster.id, inCluster(cluster.id).length])
      ),
    };
  }, [analysis, selectedCluster]);
}

/** Runs one path search at a time; a newer search or `cancel` drops the older answer. */
function usePathTrace(maxHops: number, limits: TraceOptions) {
  const controllerRef = useRef<AbortController | null>(null);
  const [loading, setLoading] = useState(false);
  const traceSlow = useSlowLoading(loading);
  const [result, setResult] = useState<GraphPathResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorRetryable, setErrorRetryable] = useState(true);

  useEffect(() => () => controllerRef.current?.abort(), []);

  async function trace(start: string, target: string) {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchGraphPath(start, target, maxHops, { ...limits, signal: controller.signal });
      if (!controller.signal.aborted) setResult(res);
    } catch (err) {
      if (controller.signal.aborted) return;
      const info = classifyFetchError(err, 'this connection path');
      setResult(null);
      setError(info.userMessage);
      setErrorRetryable(info.retryable);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  function clear() {
    controllerRef.current?.abort();
    setLoading(false);
    setResult(null);
    setError(null);
  }

  return { trace, clear, state: { loading, traceSlow, result, error, errorRetryable } };
}

export function useConnectionTracer({
  anchorKey,
  anchorLabel,
  initialFrom,
  initialTo,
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
  const [fromNodeId, setFromNodeIdState] = useState<string | null>(
    anchorKey ?? initialUrl.fromId
  );
  const [toValue, setToValueState] = useState(initialUrl.to || initialTo || '');
  const [toNodeId, setToNodeIdState] = useState<string | null>(initialUrl.toId);
  const [maxHops, setMaxHopsState] = useState(initialUrl.hops);
  const [limits, setLimits] = useState<TraceOptions>(initialUrl.limits);
  const path = usePathTrace(maxHops, limits);
  const fromEditedRef = useRef(false);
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
    fromEditedRef.current = true;
    setFromValueState(next);
    if (!isAnchored) writeHashQueryParams({ tr_f: next.trim() || null });
  };
  const setFromNodeId = (nodeId: string | null) => {
    setFromNodeIdState(nodeId);
    if (!isAnchored) writeHashQueryParams({ tr_fi: nodeId });
  };
  const setToValue = (next: string) => {
    setToValueState(next);
    writeHashQueryParams({ tr_to: next.trim() || null });
  };
  const setToNodeId = (nodeId: string | null) => {
    setToNodeIdState(nodeId);
    writeHashQueryParams({ tr_ti: nodeId });
  };
  const setMaxHops = (hops: number) => {
    path.clear();
    setMaxHopsState(hops);
    writeHashQueryParams({ tr_h: hops === 6 ? null : String(hops) });
  };

  useEffect(() => {
    const syncFromPop = () => {
      const url = readTracerUrlParams();
      setActiveTabState(url.tab ?? (isAnchored ? 'corridors' : 'trace'));
      setSelectedClusterState(url.cluster);
      setMaxHopsState(url.hops);
      setLimits(url.limits);
      path.clear();
      if (!isAnchored) {
        setFromValueState(url.from);
        setFromNodeIdState(url.fromId);
      }
      setToValueState(url.to);
      setToNodeIdState(url.toId);
    };
    window.addEventListener('popstate', syncFromPop);
    return () => window.removeEventListener('popstate', syncFromPop);
  }, [isAnchored]);

  const previousAnchorKeyRef = useRef(anchorKey);
  useEffect(() => {
    if (!anchorKey) return;
    setFromValueState(anchorLabel || anchorKey);
    setFromNodeIdState(anchorKey);
    if (previousAnchorKeyRef.current === anchorKey) return;
    previousAnchorKeyRef.current = anchorKey;
    path.clear();
    setExpandedTargetId(null);
    setShowAllCorridors(false);
  }, [anchorKey, anchorLabel]);

  useEffect(() => {
    // A suggested first name fills an empty, untouched box once; it never replaces what is there
    if (anchorKey || !initialFrom || fromEditedRef.current) return;
    setFromValueState((current) => current || initialFrom);
  }, [anchorKey, initialFrom]);

  useEffect(() => {
    if (!anchorKey) {
      setAnalysis(null);
      setAnalysisError(null);
      return;
    }
    const controller = new AbortController();
    setAnalysisLoading(true);
    setAnalysisError(null);
    fetchGraphNeighborhood(anchorKey)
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
        const info = classifyFetchError(err, 'shared connections');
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
    await path.trace(start, target);
  }

  // A shared or reloaded address with both names shows their connection straight away
  useEffect(() => {
    const hasStart = isAnchored || Boolean(initialUrl.fromId || initialUrl.from);
    if (hasStart && (initialUrl.toId || initialUrl.to)) void runTrace();
  }, []);

  function openTargetInPathTracer(targetId: string, targetLabel: string) {
    setToValue(targetLabel);
    setToNodeId(targetId);
    setActiveTab('trace');
    void runTrace(anchorKey, targetId);
  }

  const corridors = useCorridorGroups(analysis, selectedCluster);

  const quickTargets = useMemo(() => (analysis?.strongestLinks ?? []).slice(0, 4).map((l) => l.target), [analysis]);

  return {
    isAnchored,
    displayAnchor: anchorLabel || anchorKey || 'this record',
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
    limits,
    onLimitsChange: (next: TraceOptions) => {
      path.clear();
      setLimits(next);
      writeHashQueryParams({ tr_min: next.minHops === 2 ? '2' : null, tr_year: next.asOfYear?.toString() ?? null });
    },
    ...path.state,
    summary,
    summaryError,
    runTrace,
    openTargetInPathTracer,
    ...corridors,
    quickTargets,
  };
}
