import { useEffect, useMemo, useRef, useState } from 'react';
import { SITE_NAME } from '../data/siteName';
import type { EntityArchetypeId } from '../types/navigation';
import type { EntityRelationshipsPageResponse } from '../types/graph';
import type { LiveArchetypeDossier, RecordOpening } from '../types/entities';
import { formatDisplayRecordTitle } from '../utils/dataTypeVisuals';
import type { ArchetypeRelState } from '../utils/destinationModel';
import { formatRelationshipLabel } from '../utils/formatters';
import {
  fetchArchetypeDossier,
  fetchBillPublisherSummary,
  fetchEntityRelationshipsPage,
} from '../utils/multiCatalogClient';
import { groupProfileRelationships, resolveSelfSide } from '../utils/relationshipGrouping';
import { classifyFetchError } from '../utils/userSafeError';
import { useSlowLoading } from './useSlowLoading';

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
  // Without the connections service only the first few ties are here, so every label says "loaded"
  const rels = dossier?.relationships ?? [];
  if (rels.length === 0) return [];
  const counts = new Map<string, RoleFilterOption>();
  const bump = (id: string, label: string) => {
    const prev = counts.get(id);
    if (prev) prev.count += 1;
    else counts.set(id, { id, label: `${label}, loaded`, count: 1 });
  };
  let conflictRows = 0;
  for (const edge of rels) {
    if (edge.conflict) conflictRows += 1;
    const selfSide = resolveSelfSide(edge, {
      dossierKey: dossier?.key ?? '',
      graphNodeId: dossier?.graphNodeId,
      selfTitle: dossier?.title,
    });
    if (edge.relationshipType === 'committee_member') {
      if (edge.isCurrent) bump('committee_member:current', 'Current membership');
      else bump('committee_member:former', 'Former membership');
    } else if (edge.relationshipType === 'ultimate_parent' && selfSide === 'object') {
      bump('subsidiary_of', 'Subsidiary');
    } else {
      bump(edge.relationshipType, formatRelationshipLabel(edge.relationshipType, selfSide ?? undefined));
    }
  }
  const items = Array.from(counts.values()).sort((a, b) => b.count - a.count);
  if (conflictRows > 0) {
    items.push({ id: 'conflict', label: 'Source disagreement, loaded', count: conflictRows });
  }
  return [{ id: 'all', label: 'All loaded', count: rels.length }, ...items];
}

function deriveDossierView(
  dossier: LiveArchetypeDossier | null,
  relPageData: EntityRelationshipsPageResponse | null
) {
  const roleFilterOptions = computeRoleFilterOptions(relPageData, dossier);
  const activeRelationships = relPageData ? relPageData.relationships : dossier?.relationships ?? [];
  const mergedDestinations = {
    ...(dossier?.destinations ?? {}),
    ...(relPageData?.destinations ?? {}),
  };
  const groupedRelationships = dossier
    ? groupProfileRelationships(activeRelationships, {
        dossierKey: dossier.key,
        graphNodeId: dossier.graphNodeId,
        canonicalId: relPageData?.key,
        selfTitle: dossier.title,
      })
    : [];
  const secondaryTables = !dossier
    ? []
    : dossier.relationships.length > 0
      ? dossier.tables.filter((t) => t.id !== 'archetype-edges')
      : dossier.tables;
  const hasSupportingEvidence = Boolean(
    dossier &&
      (dossier.tables.length > 0 ||
        dossier.relationships.length > 0 ||
        Boolean(dossier.documentContent) ||
        Boolean(dossier.passage) ||
        (dossier.lineageStages && dossier.lineageStages.length > 0) ||
        (dossier.notableTwoHopPaths && dossier.notableTwoHopPaths.length > 0))
  );
  return {
    roleFilterOptions,
    activeRelationships,
    mergedDestinations,
    groupedRelationships,
    secondaryTables,
    hasSupportingEvidence,
  };
}

export interface UseArchetypeDossierOptions {
  /** Connection filter, search and page. With onRelStateChange the caller owns these values. */
  relState?: ArchetypeRelState;
  onRelStateChange?: (state: ArchetypeRelState) => void;
  onTitleResolved?: (title: string) => void;
}

interface RelationshipFilters {
  role: string;
  rq: string;
  page: number;
}

function normalizeRelState(state: ArchetypeRelState | undefined): RelationshipFilters {
  return { role: state?.role || 'all', rq: state?.rq ?? '', page: state?.page ?? 1 };
}

/**
 * Role, search words and page of the connections list as one value with one
 * setter, so changing one part never puts an old value of another part back.
 */
function useRelationshipFilters(
  controlled: ArchetypeRelState | undefined,
  onChange: ((state: ArchetypeRelState) => void) | undefined
) {
  const [local, setLocal] = useState<RelationshipFilters>(() => normalizeRelState(controlled));
  const relState = onChange ? normalizeRelState(controlled) : local;
  const latestRef = useRef(relState);
  latestRef.current = relState;

  const [draft, setDraft] = useState({ forQuery: relState.rq, text: relState.rq });
  if (draft.forQuery !== relState.rq) setDraft({ forQuery: relState.rq, text: relState.rq });

  const updateRelState = (patch: Partial<RelationshipFilters>) => {
    const next = { ...latestRef.current, ...patch };
    latestRef.current = next;
    if (patch.rq !== undefined) setDraft({ forQuery: next.rq, text: next.rq });
    if (onChange) onChange(next);
    else setLocal(next);
  };

  return {
    relState,
    updateRelState,
    relSearchText: draft.text,
    setRelSearchText: (text: string) => setDraft({ forQuery: relState.rq, text }),
  };
}

export function useArchetypeDossier(
  archetype: EntityArchetypeId,
  entityKey: string,
  options: UseArchetypeDossierOptions = {}
) {
  const {
    relState,
    updateRelState,
    relSearchText,
    setRelSearchText,
  } = useRelationshipFilters(options.relState, options.onRelStateChange);
  const { role: activeRoleFilter, rq: relSubmittedQuery, page: relPage } = relState;

  const recordId = `${archetype}:${entityKey}`;
  const [dossier, setDossier] = useState<LiveArchetypeDossier | null>(null);
  /** Kept with its record's ID: it outlasts a new try, but never heads another record. */
  const [shownOpening, setShownOpening] = useState<{ recordId: string; opening: RecordOpening } | null>(null);
  const opening = shownOpening?.recordId === recordId ? shownOpening.opening : null;
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);
  const slow = useSlowLoading(loading);
  const [error, setError] = useState<string | null>(null);
  const [errorRetryable, setErrorRetryable] = useState(true);
  const [retryNonce, setRetryNonce] = useState(0);
  const [relPageData, setRelPageData] =
    useState<EntityRelationshipsPageResponse | null>(null);
  const [relLoading, setRelLoading] = useState(false);
  const relSlow = useSlowLoading(relLoading);
  const [relError, setRelError] = useState<string | null>(null);
  const [relRetryable, setRelRetryable] = useState(true);
  const [relRetryNonce, setRelRetryNonce] = useState(0);
  const [expandedRelGroups, setExpandedRelGroups] = useState<
    Record<string, boolean>
  >({});
  const [deferredSummaryText, setDeferredSummaryText] = useState<string | null>(null);
  const [deferredSummaryLoading, setDeferredSummaryLoading] = useState(false);

  const onTitleResolved = options.onTitleResolved;
  useEffect(() => {
    const controller = new AbortController();
    let hasOpening = opening !== null;
    const showTitle = (title: string) => {
      if (onTitleResolved) onTitleResolved(title);
      else document.title = `${title} · ${SITE_NAME}`;
    };
    setLoading(true);
    setDossier(null);
    setNotFound(false);
    setError(null);
    setRelPageData(null);
    setRelError(null);
    setExpandedRelGroups({});
    setDeferredSummaryText(null);
    setDeferredSummaryLoading(false);
    fetchArchetypeDossier(archetype, entityKey, controller.signal, (early) => {
      hasOpening = true;
      setShownOpening({ recordId, opening: early });
      showTitle(formatDisplayRecordTitle(early.title));
    })
      .then((res) => {
        if (!controller.signal.aborted) {
          setDossier(res);
          setNotFound(Boolean(res.notFound));
          showTitle(res.notFound ? 'Record not found' : formatDisplayRecordTitle(res.title));
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          const info = classifyFetchError(err, hasOpening ? 'the rest of this page' : 'this public record');
          if (info.kind === 'not-found' && !hasOpening) {
            setNotFound(true);
            setErrorRetryable(false);
            setError(null);
            showTitle('Record not found');
            return;
          }
          // A record with a heading exists, so the rest of its page is always worth another try.
          setError(info.userMessage);
          setErrorRetryable(hasOpening || info.retryable);
          if (!hasOpening) onTitleResolved?.('Could not load record');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [archetype, entityKey, retryNonce, onTitleResolved]);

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
        const info = classifyFetchError(err, 'connected records');
        setRelError(info.userMessage);
        setRelRetryable(info.retryable);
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
    fetchBillPublisherSummary(dossier.key)
      .then((summary) => {
        if (!controller.signal.aborted && summary) {
          setDeferredSummaryText(summary);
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

  const {
    roleFilterOptions,
    activeRelationships,
    mergedDestinations,
    groupedRelationships,
    secondaryTables,
    hasSupportingEvidence,
  } = useMemo(() => deriveDossierView(dossier, relPageData), [dossier, relPageData]);

  const toggleRelGroup = (groupKey: string) => {
    setExpandedRelGroups((prev) => ({
      ...prev,
      [groupKey]: !prev[groupKey],
    }));
  };

  return {
    dossier,
    opening,
    notFound,
    loading,
    slow,
    error,
    errorRetryable,
    retry: () => setRetryNonce((n) => n + 1),
    activeRoleFilter,
    setActiveRoleFilter: (role: string) => updateRelState({ role, page: 1 }),
    relSearchText,
    setRelSearchText,
    relSubmittedQuery,
    setRelSubmittedQuery: (rq: string) => updateRelState({ rq, page: 1 }),
    relPage,
    setRelPage: (page: number) => updateRelState({ page }),
    relPageData,
    relLoading,
    relSlow,
    relError,
    relRetryable,
    retryRelationships: () => setRelRetryNonce((n) => n + 1),
    expandedRelGroups,
    toggleRelGroup,
    resetRelationshipFilters: (role = 'all') => updateRelState({ role, rq: '', page: 1 }),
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
