import { useEffect, useMemo, useRef, useState } from 'react';
import type { DdkTableRef } from '../types/navigation';
import type {
  CatalogTablePreviewResponse,
  FederationGraphPayload,
  LiveCatalogGraph,
  LiveDdkIndex,
  PrecomputedTrail,
} from '../types/catalog';
import { fetchApiJson } from '../utils/api';
import {
  findConceptsForTable,
  findRelationshipsForTable,
} from '../utils/ddkBridge';
import {
  buildDrawerSnippets,
  buildUnifiedDrawerJoins,
  resolveDrawerCatalogMeta,
  resolveDrawerTabState,
  type DrawerToolTabId,
} from '../utils/drawerSnippetBuilder';
import {
  findDirectFederationLinks,
  resolveFederationNode,
} from '../utils/federationGraph';
import { formatHumanSourceTableName } from '../utils/homepageFormatting';
import { classifyFetchError } from '../utils/userSafeError';
import { useSlowLoading } from './useSlowLoading';

export type DrawerToolTab = DrawerToolTabId;
export type DrawerQueryMode = 'trails' | 'single' | 'join';

export interface UseDdkDrawerStateOptions {
  title: string;
  tables: DdkTableRef[];
  initialTableName?: string;
  initialTrailId?: string;
  precomputedTrails: PrecomputedTrail[];
  liveDdkIndex: LiveDdkIndex | null;
  liveCatalogGraph: LiveCatalogGraph | null;
  federationGraph: FederationGraphPayload | null;
}

/** The first rows of `tableName`; loads nothing while it is empty. */
function useTablePreview(tableName: string) {
  const [previewData, setPreviewData] = useState<CatalogTablePreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const previewSlow = useSlowLoading(previewLoading);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewRetryable, setPreviewRetryable] = useState(true);
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    if (!tableName) return;
    const controller = new AbortController();
    setPreviewLoading(true);
    setPreviewError(null);
    fetchApiJson<CatalogTablePreviewResponse>(
      `/api/catalog/preview?table=${encodeURIComponent(tableName)}&limit=20`,
      controller.signal
    )
      .then((data) => {
        if (controller.signal.aborted) return;
        setPreviewData(data);
        setPreviewLoading(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const info = classifyFetchError(err, 'this table preview');
        setPreviewData(null);
        setPreviewLoading(false);
        setPreviewError(info.userMessage);
        setPreviewRetryable(info.retryable);
      });
    return () => controller.abort();
  }, [tableName, retryNonce]);

  return {
    previewData,
    previewLoading,
    previewSlow,
    previewError,
    previewRetryable,
    retryPreview: () => setRetryNonce((n) => n + 1),
  };
}

export function useDdkDrawerState({
  title,
  tables,
  initialTableName,
  initialTrailId,
  precomputedTrails,
  liveDdkIndex,
  liveCatalogGraph,
  federationGraph,
}: UseDdkDrawerStateOptions) {
  const effectiveTables = useMemo(() => {
    const requested = initialTableName?.trim();
    if (!requested || tables.some((t) => t.tableName === requested)) {
      return tables;
    }
    return [
      {
        tableName: requested,
        plainRole: formatHumanSourceTableName(requested),
        filterHint: `SELECT * FROM ${requested.replace(/[^a-zA-Z0-9_]/g, '_')} LIMIT 50`,
      },
      ...tables,
    ];
  }, [tables, initialTableName]);

  const defaultTable =
    initialTableName &&
    effectiveTables.some((t) => t.tableName === initialTableName)
      ? initialTableName
      : effectiveTables[0]?.tableName ?? '';

  const defaultTrailId =
    initialTrailId && precomputedTrails.some((t) => t.id === initialTrailId)
      ? initialTrailId
      : precomputedTrails[0]?.id ?? '';

  const initialMode: DrawerQueryMode =
    initialTrailId && precomputedTrails.length > 0 ? 'trails' : 'single';

  // Tables and guides can finish loading after the drawer opens. Their defaults
  // apply only until the reader makes a choice.
  const readerChoseRef = useRef(false);
  const [selectedTable, setSelectedTable] = useState(defaultTable);
  const [queryMode, setQueryMode] = useState<DrawerQueryMode>(initialMode);
  const [selectedJoinId, setSelectedJoinId] = useState('');
  const [selectedTrailId, setSelectedTrailId] = useState(defaultTrailId);
  const [selectedRecipeId, setSelectedRecipeId] = useState('');
  const [toolTab, setToolTab] = useState<DrawerToolTab>(
    initialMode === 'single' ? 'preview' : 'duckdb'
  );
  const [copyError, setCopyError] = useState(false);
  const recordKey = [title, initialTableName ?? '', initialTrailId ?? ''].join('|');
  const appliedRecordKeyRef = useRef(recordKey);
  useEffect(() => {
    if (appliedRecordKeyRef.current !== recordKey) {
      appliedRecordKeyRef.current = recordKey;
      readerChoseRef.current = false;
    }
    if (readerChoseRef.current) return;
    setSelectedTable(defaultTable);
    setSelectedTrailId(defaultTrailId);
    setSelectedRecipeId('');
    setQueryMode(initialMode);
    setToolTab(initialMode === 'single' ? 'preview' : 'duckdb');
    setCopyError(false);
  }, [recordKey, defaultTable, defaultTrailId, initialMode]);

  /** Wraps a setter so the reader's own choice is never overwritten by late defaults. */
  function chosenByReader<T>(set: (value: T) => void) {
    return (value: T) => {
      readerChoseRef.current = true;
      set(value);
    };
  }

  const preview = useTablePreview(
    queryMode === 'single' && toolTab === 'preview' ? selectedTable : ''
  );

  const peerTableNames = useMemo(
    () => effectiveTables.map((t) => t.tableName),
    [effectiveTables]
  );

  const catalogRelationships = useMemo(
    () =>
      findRelationshipsForTable(
        selectedTable,
        liveCatalogGraph,
        peerTableNames
      ).slice(0, 12),
    [selectedTable, liveCatalogGraph, peerTableNames]
  );

  const federationLinks = useMemo(
    () => findDirectFederationLinks(federationGraph, selectedTable).slice(0, 12),
    [federationGraph, selectedTable]
  );

  const unifiedJoins = useMemo(
    () =>
      buildUnifiedDrawerJoins(
        federationLinks,
        catalogRelationships,
        selectedTable
      ),
    [federationLinks, catalogRelationships, selectedTable]
  );

  useEffect(() => {
    if (unifiedJoins.length > 0) {
      if (!unifiedJoins.some((j) => j.id === selectedJoinId)) {
        setSelectedJoinId(unifiedJoins[0].id);
      }
    } else {
      setSelectedJoinId('');
    }
  }, [unifiedJoins, selectedJoinId]);

  const activeJoin =
    unifiedJoins.find((j) => j.id === selectedJoinId) ?? unifiedJoins[0] ?? null;
  const activeTrail =
    precomputedTrails.find((t) => t.id === selectedTrailId) ??
    precomputedTrails[0] ??
    null;
  const activeRecipe =
    selectedRecipeId && activeTrail?.entityRecipes
      ? activeTrail.entityRecipes.find((r) => r.id === selectedRecipeId) ?? null
      : null;

  const concepts = useMemo(
    () => findConceptsForTable(selectedTable, liveCatalogGraph),
    [selectedTable, liveCatalogGraph]
  );

  const snippets = useMemo(
    () =>
      buildDrawerSnippets({
        queryMode,
        activeTrail,
        activeRecipe,
        activeJoin,
        federationLinks,
        catalogRelationships,
        effectiveTables,
        selectedTable,
        liveDdkIndex,
        federationGraph,
      }),
    [
      queryMode,
      activeTrail,
      activeRecipe,
      activeJoin,
      federationLinks,
      catalogRelationships,
      effectiveTables,
      selectedTable,
      liveDdkIndex,
      federationGraph,
    ]
  );

  const liveInfo = liveDdkIndex?.byTableName[selectedTable];
  const activeFedNode = useMemo(
    () =>
      federationGraph ? resolveFederationNode(federationGraph, selectedTable) : null,
    [federationGraph, selectedTable]
  );
  const { activeCatalogId, activeCatalogJsonUrl } = useMemo(
    () =>
      resolveDrawerCatalogMeta({
        queryMode,
        activeTrail,
        selectedTable,
        liveDdkIndex,
        federationGraph,
      }),
    [queryMode, activeTrail, selectedTable, liveDdkIndex, federationGraph]
  );
  const { effectiveToolTab, activeCode, availableTabs } = resolveDrawerTabState(
    queryMode,
    toolTab,
    snippets
  );
  const tableRef =
    effectiveTables.find((t) => t.tableName === selectedTable) ??
    effectiveTables[0];

  return {
    effectiveTables,
    selectedTable,
    setSelectedTable: chosenByReader(setSelectedTable),
    queryMode,
    setQueryMode: chosenByReader(setQueryMode),
    selectedRecipeId,
    setSelectedRecipeId: chosenByReader(setSelectedRecipeId),
    setSelectedTrailId: chosenByReader(setSelectedTrailId),
    setSelectedJoinId: chosenByReader(setSelectedJoinId),
    setToolTab: chosenByReader(setToolTab),
    copyError,
    setCopyError,
    ...preview,
    unifiedJoins,
    activeJoin,
    activeTrail,
    activeRecipe,
    concepts,
    snippets,
    liveInfo,
    activeFedNode,
    activeCatalogId,
    activeCatalogJsonUrl,
    tableRef,
    effectiveToolTab,
    activeCode,
    availableTabs,
  };
}
