import { useEffect, useMemo, useState } from 'react';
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
        plainRole: `Serving dataset for ${title}`,
        filterHint: `SELECT * FROM ${requested.replace(/[^a-zA-Z0-9_]/g, '_')} LIMIT 50`,
      },
      ...tables,
    ];
  }, [tables, initialTableName, title]);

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

  const [selectedTable, setSelectedTable] = useState(defaultTable);
  const [queryMode, setQueryMode] = useState<DrawerQueryMode>(initialMode);
  const [selectedJoinId, setSelectedJoinId] = useState('');
  const [selectedTrailId, setSelectedTrailId] = useState(defaultTrailId);
  const [selectedRecipeId, setSelectedRecipeId] = useState('');
  const [toolTab, setToolTab] = useState<DrawerToolTab>(
    initialMode === 'single' ? 'preview' : 'duckdb'
  );
  const [copyError, setCopyError] = useState(false);
  const [previewData, setPreviewData] =
    useState<CatalogTablePreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const previewSlow = useSlowLoading(previewLoading);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewRetryable, setPreviewRetryable] = useState(true);
  const [previewRetryNonce, setPreviewRetryNonce] = useState(0);

  useEffect(() => {
    setSelectedTable(defaultTable);
    setSelectedTrailId(defaultTrailId);
    setSelectedRecipeId('');
    const nextMode: DrawerQueryMode =
      initialTrailId && precomputedTrails.length > 0 ? 'trails' : 'single';
    setQueryMode(nextMode);
    setToolTab(nextMode === 'single' ? 'preview' : 'duckdb');
    setCopyError(false);
  }, [defaultTable, defaultTrailId, initialTrailId, precomputedTrails.length, title]);

  useEffect(() => {
    if (queryMode !== 'single' || toolTab !== 'preview' || !selectedTable) {
      return;
    }
    const controller = new AbortController();
    setPreviewLoading(true);
    setPreviewError(null);
    fetchApiJson<CatalogTablePreviewResponse>(
      `/api/catalog/preview?table=${encodeURIComponent(selectedTable)}&limit=20`,
      controller.signal
    )
      .then((data) => {
        if (!controller.signal.aborted) {
          setPreviewData(data);
          setPreviewLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const info = classifyFetchError(err, 'this table preview');
        setPreviewData(null);
        setPreviewLoading(false);
        setPreviewError(info.userMessage);
        setPreviewRetryable(info.retryable);
      });
    return () => {
      controller.abort();
    };
  }, [queryMode, toolTab, selectedTable, previewRetryNonce]);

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
    setSelectedTable,
    queryMode,
    setQueryMode,
    selectedRecipeId,
    setSelectedRecipeId,
    setSelectedTrailId,
    setSelectedJoinId,
    setToolTab,
    copyError,
    setCopyError,
    previewData,
    previewLoading,
    previewSlow,
    previewError,
    previewRetryable,
    retryPreview: () => setPreviewRetryNonce((n) => n + 1),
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
