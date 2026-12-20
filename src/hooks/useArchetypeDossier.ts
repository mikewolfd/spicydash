import { useEffect, useMemo, useState } from 'react';
import type { EntityArchetypeId } from '../types/navigation';
import type { EntityRelationshipsPageResponse } from '../types/graph';
import type { LiveArchetypeDossier } from '../types/entities';
import { formatRelationshipLabel } from '../utils/formatters';
import {
  fetchArchetypeDossier,
  fetchBillPublisherSummary,
  fetchEntityRelationshipsPage,
} from '../utils/multiCatalogClient';
import { groupProfileRelationships } from '../utils/relationshipGrouping';

export interface RoleFilterOption {
  id: string;
  label: string;
  count: number;
}

function computeRoleFilterOptions(
  relPageData: EntityRelationshipsPageResponse | null,
  dossier: LiveArchetypeDossier | null
): RoleFilterOption[] {
  if (relPageData && relPageData.totalRelationships > 0) {
    return [
      { id: 'all', label: 'All', count: relPageData.totalRelationships },
      ...relPageData.roleCounts.map((rc) => ({
        id: rc.role,
        label: rc.label,
        count: rc.count,
      })),
    ];
  }
  const rels = dossier?.relationships ?? [];
  if (rels.length === 0) return [];
  const counts = new Map<string, RoleFilterOption>();
  const bump = (id: string, label: string) => {
    const prev = counts.get(id);
    if (prev) prev.count += 1;
    else counts.set(id, { id, label, count: 1 });
  };
  let conflictRows = 0;
  for (const edge of rels) {
    if (edge.conflict) conflictRows += 1;
    if (edge.relationshipType === 'committee_member') {
      if (edge.isCurrent) bump('committee_member:current', 'Current membership');
      else bump('committee_member:former', 'Former membership');
    } else {
      bump(edge.relationshipType, formatRelationshipLabel(edge.relationshipType));
    }
  }
  const items = Array.from(counts.values()).sort((a, b) => b.count - a.count);
  if (conflictRows > 0) {
    items.push({ id: 'conflict', label: 'Data conflict flag', count: conflictRows });
  }
  return [{ id: 'all', label: 'All', count: rels.length }, ...items];
}

export function useArchetypeDossier(
  archetype: EntityArchetypeId,
  entityKey: string
) {
  const [dossier, setDossier] = useState<LiveArchetypeDossier | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [activeRoleFilter, setActiveRoleFilter] = useState<string>('all');
  const [relSearchText, setRelSearchText] = useState('');
  const [relSubmittedQuery, setRelSubmittedQuery] = useState('');
  const [relPage, setRelPage] = useState(1);
  const [relPageData, setRelPageData] =
    useState<EntityRelationshipsPageResponse | null>(null);
  const [relLoading, setRelLoading] = useState(false);
  const [relError, setRelError] = useState<string | null>(null);
  const [relRetryNonce, setRelRetryNonce] = useState(0);
  const [expandedRelGroups, setExpandedRelGroups] = useState<
    Record<string, boolean>
  >({});
  const [deferredSummaryText, setDeferredSummaryText] = useState<string | null>(null);
  const [deferredSummaryLoading, setDeferredSummaryLoading] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setDossier(null);
    setError(null);
    setActiveRoleFilter('all');
    setRelSearchText('');
    setRelSubmittedQuery('');
    setRelPage(1);
    setRelPageData(null);
    setRelError(null);
    setExpandedRelGroups({});
    setDeferredSummaryText(null);
    setDeferredSummaryLoading(false);
    fetchArchetypeDossier(archetype, entityKey, 'legal', controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setDossier(res);
          document.title = res.title + ' · CivicLedger';
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error ? err.message : 'Unable to load record profile'
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [archetype, entityKey, retryNonce]);

  useEffect(() => {
    if (!dossier) return;
    if (dossier.relationships.length === 0 && !dossier.inConnectionGraph) {
      setRelPageData(null);
      setRelError(null);
      return;
    }
    const controller = new AbortController();
    setRelLoading(true);
    setRelError(null);
    fetchEntityRelationshipsPage(
      dossier.archetype,
      dossier.key,
      {
        q: relSubmittedQuery,
        role: activeRoleFilter,
        page: relPage,
        pageSize: 25,
      },
      controller.signal
    )
      .then((pageRes) => {
        if (!controller.signal.aborted) {
          setRelPageData(pageRes);
          setExpandedRelGroups({});
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        console.warn('[useArchetypeDossier] relationship page load failed:', err);
        setRelError(
          err instanceof Error
            ? err.message
            : 'Unable to load filtered relationship records.'
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setRelLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [dossier, activeRoleFilter, relSubmittedQuery, relPage, relRetryNonce]);

  useEffect(() => {
    if (!dossier || dossier.archetype !== 'bill-diff') {
      setDeferredSummaryText(null);
      setDeferredSummaryLoading(false);
      return;
    }
    const controller = new AbortController();
    setDeferredSummaryLoading(true);
    setDeferredSummaryText(null);
    fetchBillPublisherSummary(dossier.key, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted && res.summaryText) {
          setDeferredSummaryText(res.summaryText);
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        console.warn('[useArchetypeDossier] deferred bill summary load failed:', err);
      })
      .finally(() => {
        if (!controller.signal.aborted) setDeferredSummaryLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [dossier?.archetype, dossier?.key]);

  const roleFilterOptions = useMemo(
    () => computeRoleFilterOptions(relPageData, dossier),
    [relPageData, dossier]
  );

  const activeRelationships = useMemo(
    () => (relPageData ? relPageData.relationships : dossier?.relationships ?? []),
    [relPageData, dossier?.relationships]
  );

  const mergedDestinations = useMemo(
    () => ({
      ...(dossier?.destinations ?? {}),
      ...(relPageData?.destinations ?? {}),
    }),
    [dossier?.destinations, relPageData?.destinations]
  );

  const groupedRelationships = useMemo(() => {
    if (!dossier) return [];
    return groupProfileRelationships(activeRelationships, {
      dossierKey: dossier.key,
      graphNodeId: dossier.graphNodeId,
      canonicalId: relPageData?.key,
      selfTitle: dossier.title,
    });
  }, [dossier, activeRelationships, relPageData?.key]);

  const secondaryTables = useMemo(() => {
    if (!dossier) return [];
    if (dossier.relationships.length > 0) {
      return dossier.tables.filter((t) => t.id !== 'archetype-edges');
    }
    return dossier.tables;
  }, [dossier]);

  const hasSupportingEvidence = Boolean(
    dossier &&
      (dossier.tables.length > 0 ||
        dossier.relationships.length > 0 ||
        Boolean(dossier.documentContent) ||
        (dossier.lineageStages && dossier.lineageStages.length > 0) ||
        (dossier.notableTwoHopPaths && dossier.notableTwoHopPaths.length > 0))
  );

  const toggleRelGroup = (groupKey: string) => {
    setExpandedRelGroups((prev) => ({
      ...prev,
      [groupKey]: !prev[groupKey],
    }));
  };

  const resetRelationshipFilters = (role = 'all') => {
    setActiveRoleFilter(role);
    setRelSearchText('');
    setRelSubmittedQuery('');
    setRelPage(1);
  };

  return {
    dossier,
    loading,
    error,
    retry: () => setRetryNonce((n) => n + 1),
    activeRoleFilter,
    setActiveRoleFilter,
    relSearchText,
    setRelSearchText,
    relSubmittedQuery,
    setRelSubmittedQuery,
    relPage,
    setRelPage,
    relPageData,
    relLoading,
    relError,
    retryRelationships: () => setRelRetryNonce((n) => n + 1),
    expandedRelGroups,
    toggleRelGroup,
    resetRelationshipFilters,
    roleFilterOptions,
    activeRelationships,
    mergedDestinations,
    groupedRelationships,
    secondaryTables,
    hasSupportingEvidence,
    deferredSummaryText,
    deferredSummaryLoading,
  };
}
