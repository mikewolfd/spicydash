import { Modal } from './Modal';
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  ExternalLink,
  GitBranch,
  Link2,
  X,
} from 'lucide-react';
import type {
  CatalogTablePreviewResponse,
  DdkTableRef,
  FederationGraphPayload,
  LiveCatalogGraph,
  LiveDdkIndex,
  PrecomputedTrail,
} from '../types/civic';
import { fetchApiJson } from '../utils/api';
import { copyTextToClipboard } from '../utils/clipboard';
import { triggerFileDownload } from '../utils/downloadFile';
import { buildCsvDocument } from '../utils/displayNormalization';
import {
  buildCatalogJoinSnippets,
  buildTableSnippets,
  duckDbTableFilter,
  DDK_CATALOG_WEB_URL,
  findConceptsForTable,
  findRelationshipsForTable,
} from '../utils/ddkBridge';
import {
  buildFederationRouteSnippets,
  DDK_FEDERATION_POINTER_URL,
  findDirectFederationLinks,
  resolveFederationNode,
} from '../utils/federationGraph';
import { formatBytesCompact, formatRowCount } from '../utils/formatters';
import { formatHumanSourceTableName } from '../utils/homepageFormatting';

interface DdkEtlDrawerProps {
  title: string;
  tables: DdkTableRef[];
  initialTableName?: string;
  initialTrailId?: string;
  precomputedTrails?: PrecomputedTrail[];
  liveDdkIndex: LiveDdkIndex | null;
  liveCatalogGraph: LiveCatalogGraph | null;
  catalogGraphLoading?: boolean;
  federationGraph?: FederationGraphPayload | null;
  federationLoading?: boolean;
  onExportCsv?: () => void;
  onClose: () => void;
}

type ToolTab = 'preview' | 'duckdb' | 'cte' | 'python' | 'cli';
type QueryMode = 'trails' | 'single' | 'join';

const CATALOG_BADGE_LABELS: Record<string, string> = {
  spicygov: 'Federal Records',
  spicyentities: 'Entity Directory',
  refspec: 'Agency & Legal Reference',
  'congressional-tech': 'Congressional Hearings',
  spicyregs: 'Federal Rulemaking',
};

function catalogLabel(id: string): string {
  return CATALOG_BADGE_LABELS[id] ?? id;
}

export function DdkEtlDrawer({
  title,
  tables,
  initialTableName,
  initialTrailId,
  precomputedTrails = [],
  liveDdkIndex,
  liveCatalogGraph,
  catalogGraphLoading = false,
  federationGraph = null,
  federationLoading = false,
  onExportCsv,
  onClose,
}: DdkEtlDrawerProps) {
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

  const initialMode: QueryMode =
    initialTrailId && precomputedTrails.length > 0 ? 'trails' : 'single';

  const [selectedTable, setSelectedTable] = useState(defaultTable);
  const [queryMode, setQueryMode] = useState<QueryMode>(initialMode);
  const [selectedJoinId, setSelectedJoinId] = useState<string>('');
  const [selectedTrailId, setSelectedTrailId] = useState<string>(defaultTrailId);
  const [selectedRecipeId, setSelectedRecipeId] = useState<string>('');
  const [toolTab, setToolTab] = useState<ToolTab>(
    initialMode === 'single' ? 'preview' : 'duckdb'
  );
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [previewData, setPreviewData] = useState<CatalogTablePreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewRetryNonce, setPreviewRetryNonce] = useState(0);

  useEffect(() => {
    setSelectedTable(defaultTable);
    setSelectedTrailId(defaultTrailId);
    setSelectedRecipeId('');
    const nextMode: QueryMode =
      initialTrailId && precomputedTrails.length > 0 ? 'trails' : 'single';
    setQueryMode(nextMode);
    setToolTab(nextMode === 'single' ? 'preview' : 'duckdb');
    setCopied(false);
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
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Unable to load live table preview.';
        setPreviewData(null);
        setPreviewLoading(false);
        setPreviewError(message);
      });
    return () => {
      controller.abort();
    };
  }, [queryMode, toolTab, selectedTable, previewRetryNonce]);

  const peerTableNames = useMemo(
    () => effectiveTables.map((t) => t.tableName),
    [effectiveTables]
  );

  // Single-catalog relationships from spicy-regs catalog.ddk.json
  const catalogRelationships = useMemo(
    () =>
      findRelationshipsForTable(
        selectedTable,
        liveCatalogGraph,
        peerTableNames
      ).slice(0, 12),
    [selectedTable, liveCatalogGraph, peerTableNames]
  );

  // Cross-catalog & federated direct links from ddk-record-graph-v1
  const federationLinks = useMemo(
    () => findDirectFederationLinks(federationGraph, selectedTable).slice(0, 12),
    [federationGraph, selectedTable]
  );

  // Unified list of 1-hop joins
  const unifiedJoins = useMemo(() => {
    const items: {
      id: string;
      kind: 'federation' | 'catalog';
      isCrossCatalog: boolean;
      peerLabel: string;
      peerCatalog?: string;
      joinKeysLabel: string;
      meaning?: string;
      fedLinkIndex?: number;
      catalogRelIndex?: number;
    }[] = [];

    const seenPairs = new Set<string>();

    federationLinks.forEach((link, idx) => {
      const pairKey = `${link.peerNode.key}:${link.localFields.join(',')}=${link.peerFields.join(',')}`;
      if (seenPairs.has(pairKey)) return;
      seenPairs.add(pairKey);
      items.push({
        id: `fed:${link.edge.id}:${link.direction}`,
        kind: 'federation',
        isCrossCatalog: link.edge.isCrossCatalog,
        peerLabel: link.edge.isCrossCatalog
          ? `${link.peerNode.catalogId}.${link.peerNode.alias}`
          : link.peerNode.alias,
        peerCatalog: link.peerNode.catalogId,
        joinKeysLabel: `${link.localFields.join(', ')} = ${link.peerFields.join(', ')}`,
        meaning: link.edge.isCrossCatalog
          ? `Cross-catalog bridge to ${catalogLabel(link.peerNode.catalogId)} (${link.peerNode.datasetTitle})`
          : link.peerNode.datasetTitle,
        fedLinkIndex: idx,
      });
    });

    catalogRelationships.forEach((rel, idx) => {
      const peer =
        rel.sourceTable === selectedTable ? rel.targetTable : rel.sourceTable;
      const normPeer = `spicygov.${peer.replace(/_/g, '-')}`;
      const pairKey = `${normPeer}:${rel.sourceFields.join(',')}=${rel.targetFields.join(',')}`;
      if (seenPairs.has(pairKey)) return;
      seenPairs.add(pairKey);
      items.push({
        id: `cat:${rel.id}`,
        kind: 'catalog',
        isCrossCatalog: false,
        peerLabel: peer,
        peerCatalog: 'spicygov',
        joinKeysLabel: `${rel.sourceFields.join(', ')} = ${rel.targetFields.join(', ')}`,
        meaning: rel.meaning,
        catalogRelIndex: idx,
      });
    });

    return items.slice(0, 12);
  }, [federationLinks, catalogRelationships, selectedTable]);

  useEffect(() => {
    if (unifiedJoins.length > 0) {
      if (!unifiedJoins.some((j) => j.id === selectedJoinId)) {
        setSelectedJoinId(unifiedJoins[0].id);
      }
    } else {
      setSelectedJoinId('');
    }
  }, [unifiedJoins, selectedJoinId]);

  const activeJoin = useMemo(
    () =>
      unifiedJoins.find((j) => j.id === selectedJoinId) ??
      unifiedJoins[0] ??
      null,
    [unifiedJoins, selectedJoinId]
  );

  const activeTrail = useMemo(
    () =>
      precomputedTrails.find((t) => t.id === selectedTrailId) ??
      precomputedTrails[0] ??
      null,
    [precomputedTrails, selectedTrailId]
  );

  const activeRecipe = useMemo(() => {
    if (!selectedRecipeId || !activeTrail?.entityRecipes) return null;
    return (
      activeTrail.entityRecipes.find((r) => r.id === selectedRecipeId) ?? null
    );
  }, [activeTrail, selectedRecipeId]);

  const concepts = useMemo(
    () => findConceptsForTable(selectedTable, liveCatalogGraph),
    [selectedTable, liveCatalogGraph]
  );

  const snippets = useMemo(() => {
    if (queryMode === 'trails' && activeTrail) {
      if (activeRecipe) {
        const compactRecipe = activeRecipe.sql
          .split('\n')
          .filter((l) => !l.trim().startsWith('--'))
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        return {
          duckdb: activeRecipe.sql,
          cte: activeTrail.duckdbRecursiveCteSql,
          python: `import duckdb\n\ncon = duckdb.connect()\ndf = con.execute("""\n${activeRecipe.sql}\n""").pl()\nprint(df.head())`,
          cli: `duckdb -c "${compactRecipe.replace(/"/g, '\\"')}"`,
          parquetUrl: activeTrail.hops[0]?.fromLocation || undefined,
          icebergMetadataUrl: undefined,
        };
      }
      return {
        duckdb: activeTrail.duckdbTraverseSql,
        cte: activeTrail.duckdbRecursiveCteSql,
        python: activeTrail.pythonPolars,
        cli: activeTrail.cliCommand,
        parquetUrl: activeTrail.hops[0]?.fromLocation || undefined,
        icebergMetadataUrl: undefined,
      };
    }

    if (queryMode === 'join' && activeJoin) {
      if (
        activeJoin.kind === 'federation' &&
        activeJoin.fedLinkIndex !== undefined
      ) {
        const link = federationLinks[activeJoin.fedLinkIndex];
        if (link) {
          const hop = {
            edgeId: link.edge.id,
            direction: link.direction,
            origin: link.edge.origin,
            isCrossCatalog: link.edge.isCrossCatalog,
            nulls: link.edge.nulls,
            fromKey: link.localNode.key,
            fromCatalogId: link.localNode.catalogId,
            fromCatalogTitle: link.localNode.catalogTitle,
            fromAlias: link.localNode.alias,
            fromTitle: link.localNode.datasetTitle,
            fromLocation: link.localNode.location,
            fromFields: link.localFields,
            toKey: link.peerNode.key,
            toCatalogId: link.peerNode.catalogId,
            toCatalogTitle: link.peerNode.catalogTitle,
            toAlias: link.peerNode.alias,
            toTitle: link.peerNode.datasetTitle,
            toLocation: link.peerNode.location,
            toFields: link.peerFields,
            fromWhen:
              link.direction === 'forward'
                ? link.edge.sourceWhen
                : link.edge.targetWhen,
            toWhen:
              link.direction === 'forward'
                ? link.edge.targetWhen
                : link.edge.sourceWhen,
          };
          const built = buildFederationRouteSnippets(link.localNode, [hop]);
          return {
            duckdb: built.duckdbSql,
            cte: activeTrail?.duckdbRecursiveCteSql ?? '',
            python: built.pythonPolars,
            cli: built.cliCommand,
            parquetUrl: link.localNode.location || undefined,
            icebergMetadataUrl: undefined,
          };
        }
      }
      if (
        activeJoin.kind === 'catalog' &&
        activeJoin.catalogRelIndex !== undefined
      ) {
        const rel = catalogRelationships[activeJoin.catalogRelIndex];
        if (rel) {
          const built = buildCatalogJoinSnippets(rel, liveDdkIndex);
          return {
            ...built,
            cte: activeTrail?.duckdbRecursiveCteSql ?? '',
          };
        }
      }
    }

    const resolvedFedNode = federationGraph
      ? resolveFederationNode(federationGraph, selectedTable)
      : null;
    const single = buildTableSnippets(effectiveTables, selectedTable, liveDdkIndex);
    if (!single.isLiveUrl && resolvedFedNode?.location) {
      const loc = resolvedFedNode.location;
      const tblRef =
        effectiveTables.find((t) => t.tableName === selectedTable) ??
        effectiveTables[0];
      return {
        tableName: selectedTable,
        duckdb: `-- Pull "${resolvedFedNode.key}" (${resolvedFedNode.catalogTitle}) over HTTPS\nINSTALL httpfs; LOAD httpfs;\n\nSELECT *\nFROM read_parquet(\n  '${loc}'\n)\n${tblRef ? duckDbTableFilter(tblRef) + '\n' : ''}LIMIT 100;`,
        python: `import polars as pl\n\n# Stream public Parquet from ${resolvedFedNode.catalogTitle}\ndf = pl.scan_parquet("${loc}").limit(500).collect()\nprint(df.head())`,
        cli: `# Download the immutable Parquet file directly via curl\ncurl -L -o ${resolvedFedNode.alias}.parquet \\\n  "${loc}"`,
        isLiveUrl: true,
        parquetUrl: loc,
        icebergMetadataUrl: undefined,
        cte: activeTrail?.duckdbRecursiveCteSql ?? '',
      };
    }
    return {
      ...single,
      cte: activeTrail?.duckdbRecursiveCteSql ?? '',
    };
  }, [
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
  ]);

  const liveInfo = liveDdkIndex?.byTableName[selectedTable];
  const activeFedNode = useMemo(
    () =>
      federationGraph
        ? resolveFederationNode(federationGraph, selectedTable)
        : null,
    [federationGraph, selectedTable]
  );
  const activeCatalogId = useMemo(() => {
    if (queryMode === 'trails' && activeTrail?.hops[0]?.fromCatalogId) {
      return activeTrail.hops[0].fromCatalogId;
    }
    if (selectedTable.includes('.')) {
      return selectedTable.split('.')[0].toLowerCase();
    }
    if (liveInfo) return 'spicygov';
    if (activeFedNode?.catalogId) return activeFedNode.catalogId;
    return 'spicygov';
  }, [queryMode, activeTrail, selectedTable, liveInfo, activeFedNode]);

  const activeCatalogJsonUrl = useMemo(() => {
    if (activeCatalogId === 'spicygov' && liveDdkIndex?.catalogDdkUrl) {
      return liveDdkIndex.catalogDdkUrl;
    }
    const fedCat = federationGraph?.catalogs.find(
      (c) => c.id === activeCatalogId
    );
    if (fedCat?.url) return fedCat.url;
    if (activeCatalogId === 'spicygov') {
      return liveDdkIndex?.catalogDdkUrl;
    }
    return undefined;
  }, [activeCatalogId, liveDdkIndex?.catalogDdkUrl, federationGraph]);

  const tableRef =
    effectiveTables.find((t) => t.tableName === selectedTable) ??
    effectiveTables[0];

  const showCteTab = queryMode === 'trails' && Boolean(snippets.cte);
  const showPreviewTab = queryMode === 'single';
  const effectiveToolTab: ToolTab =
    toolTab === 'cte' && !showCteTab
      ? 'duckdb'
      : toolTab === 'preview' && !showPreviewTab
        ? 'duckdb'
        : toolTab;

  const activeCode =
    effectiveToolTab === 'duckdb'
      ? snippets.duckdb
      : effectiveToolTab === 'cte'
        ? snippets.cte
        : effectiveToolTab === 'python'
          ? snippets.python
          : snippets.cli;

  const availableTabs: { id: ToolTab; label: string }[] = showCteTab
    ? [
        { id: 'duckdb', label: 'DuckDB SQL' },
        { id: 'cte', label: 'Recursive CTE' },
        { id: 'python', label: 'Python (Polars)' },
        { id: 'cli', label: 'curl / CLI' },
      ]
    : showPreviewTab
      ? [
          { id: 'preview', label: 'Preview & CSV' },
          { id: 'duckdb', label: 'DuckDB SQL' },
          { id: 'python', label: 'Python (Polars)' },
          { id: 'cli', label: 'curl / CLI' },
        ]
      : [
          { id: 'duckdb', label: 'DuckDB SQL' },
          { id: 'python', label: 'Python (Polars)' },
          { id: 'cli', label: 'curl / CLI' },
        ];

  async function handleCopy() {
    setCopyError(false);
    const ok = await copyTextToClipboard(activeCode);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } else {
      setCopied(false);
      setCopyError(true);
    }
  }

  return (
    <Modal titleId="catalog-drawer-title" onClose={onClose} side>
      <div
        className="flex h-full w-full max-w-2xl flex-col bg-[#fcfcf7] shadow-2xl border-l border-[#dfe5dc]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#dfe5dc] bg-white px-6 py-4">
          <div>
            <div className="text-xs font-semibold text-[#245c3a]">
              Data catalog
            </div>
            <h2
              id="catalog-drawer-title"
              className="mt-0.5 font-editorial font-normal text-2xl text-[#1a211d]"
            >
              {title}
            </h2>
            <p className="mt-0.5 font-mono text-xs text-muted">
              {federationGraph
                ? `${federationGraph.catalogs.length} federated catalogs · ${federationGraph.nodeCount} datasets · ${federationGraph.edgeCount} declared relationships`
                : liveDdkIndex
                  ? `SpicyGov release ${liveDdkIndex.releaseShortId} · ${liveDdkIndex.tableCount} tables`
                  : 'Open Parquet & Iceberg warehouse'}
              {!federationGraph && (catalogGraphLoading || federationLoading)
                ? ' · Syncing live federation manifest...'
                : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Data Catalog drawer"
            className="rounded-md p-1.5 text-muted hover:bg-[#f3f6f1] hover:text-[#1a211d] cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Mode Selector: Verified Trails vs Single Table vs Direct Joins */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-[#4f6055]">
              1. Choose what to inspect
            </div>
            <div
              role="group"
              aria-label="Query mode"
              className="inline-flex flex-wrap rounded-md bg-[#f3f6f1] p-1 border border-[#dfe5dc]"
            >
              <button
                type="button"
                aria-pressed={queryMode === 'trails'}
                disabled={precomputedTrails.length === 0}
                onClick={() => {
                  setQueryMode('trails');
                  setSelectedRecipeId('');
                  setCopied(false);
                }}
                className={`inline-flex items-center gap-1 rounded-sm px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  precomputedTrails.length === 0
                    ? 'text-[#9fb0a3] cursor-not-allowed'
                    : queryMode === 'trails'
                      ? 'bg-white text-[#1a211d] shadow-2xs cursor-pointer'
                      : 'text-[#4f6055] hover:text-[#1a211d] cursor-pointer'
                }`}
              >
                <GitBranch className="h-3 w-3" aria-hidden="true" />
                <span>Verified Trails ({precomputedTrails.length})</span>
              </button>
              <button
                type="button"
                aria-pressed={queryMode === 'single'}
                onClick={() => {
                  setQueryMode('single');
                  setSelectedRecipeId('');
                  setCopied(false);
                }}
                className={`rounded-sm px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  queryMode === 'single'
                    ? 'bg-white text-[#1a211d] shadow-2xs'
                    : 'text-[#4f6055] hover:text-[#1a211d]'
                }`}
              >
                Single Table
              </button>
              <button
                type="button"
                aria-pressed={queryMode === 'join'}
                disabled={unifiedJoins.length === 0}
                onClick={() => {
                  setQueryMode('join');
                  setSelectedRecipeId('');
                  setCopied(false);
                }}
                className={`inline-flex items-center gap-1 rounded-sm px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  unifiedJoins.length === 0
                    ? 'text-[#9fb0a3] cursor-not-allowed'
                    : queryMode === 'join'
                      ? 'bg-white text-[#1a211d] shadow-2xs cursor-pointer'
                      : 'text-[#4f6055] hover:text-[#1a211d] cursor-pointer'
                }`}
              >
                <Link2 className="h-3 w-3" aria-hidden="true" />
                <span>Direct Joins ({unifiedJoins.length})</span>
              </button>
            </div>
          </div>

          {/* Verified Precomputed Trails Panel (Zero manual hop picking!) */}
          {queryMode === 'trails' && activeTrail && (
            <div className="space-y-3.5">
              {precomputedTrails.length > 1 && (
                <div className="space-y-2">
                  {precomputedTrails.map((trail) => {
                    const active = trail.id === activeTrail.id;
                    return (
                      <button
                        key={trail.id}
                        type="button"
                        onClick={() => {
                          setSelectedTrailId(trail.id);
                          setSelectedRecipeId('');
                          setCopied(false);
                        }}
                        className={`w-full rounded-lg border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-[#245c3a] bg-[#e9f1ea]/70'
                            : 'border-[#dfe5dc] bg-white hover:border-[#9eb3a1]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#1a211d]">
                            {trail.title}
                          </span>
                          <span className="font-mono text-xs text-[#245c3a] tabular-nums">
                            {trail.hopCount}{' '}
                            {trail.hopCount === 1 ? 'hop' : 'hops'} ·{' '}
                            {trail.catalogCount}{' '}
                            {trail.catalogCount === 1 ? 'archive' : 'archives'}
                          </span>
                        </div>
                        <div className="mt-0.5 text-xs text-[#4f6055]">
                          {trail.question}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Active Trail Provenance & Verified Hop Chain */}
              <div className="rounded-lg border border-[#dfe5dc] bg-white p-4 space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-[#1a211d]">
                      {activeTrail.title}
                    </div>
                    <p className="mt-0.5 text-xs text-[#4f6055]">
                      {activeTrail.question}
                    </p>
                  </div>
                  <span className="font-mono text-xs text-muted tabular-nums">
                    {activeTrail.catalogsTouched.map(catalogLabel).join(' -> ')}
                  </span>
                </div>

                {activeTrail.hops.length > 0 ? (
                  <ol className="space-y-1.5 border-t border-[#edf1eb] pt-3">
                    {activeTrail.hops.map((hop, idx) => (
                      <li
                        key={`${hop.edgeId}-${idx}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-[#f3f6f1] px-3 py-1.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center gap-1.5 text-[#1a211d]">
                          <span className="font-mono font-semibold text-muted">
                            {idx + 1}.
                          </span>
                          <span>{formatHumanSourceTableName(hop.fromKey)}</span>
                          <ArrowRight
                            className="h-3 w-3 text-[#245c3a]"
                            aria-hidden="true"
                          />
                          <span className="font-semibold">
                            {formatHumanSourceTableName(hop.toKey)}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 font-mono text-[#245c3a]">
                          <span>
                            {hop.fromFields.join(', ')} ={' '}
                            {hop.toFields.join(', ')}
                          </span>
                          {hop.isCrossCatalog && (
                            <span className="font-sans text-xs font-semibold text-[#1d4c30]">
                              · Cross-archive
                            </span>
                          )}
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <div className="border-t border-[#edf1eb] pt-2.5 text-xs text-[#4f6055]">
                    Route endpoints:{' '}
                    <span className="font-medium text-[#1a211d]">
                      {formatHumanSourceTableName(activeTrail.fromDataset)} -&gt;{' '}
                      {formatHumanSourceTableName(activeTrail.toDataset)}
                    </span>
                    . Switch to the <strong>Recursive CTE</strong> tab to run
                    live path discovery directly in DuckDB.
                  </div>
                )}

                {/* Entity SQL Recipes */}
                {activeTrail.entityRecipes &&
                  activeTrail.entityRecipes.length > 0 && (
                    <div className="border-t border-[#edf1eb] pt-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#4f6055]">
                          Entity &amp; relationship SQL recipes:
                        </span>
                        {activeRecipe && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedRecipeId('');
                              setCopied(false);
                            }}
                            className="font-semibold text-[#245c3a] hover:underline cursor-pointer"
                          >
                            Back to multi-hop trail SQL
                          </button>
                        )}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {activeTrail.entityRecipes.map((recipe) => {
                          const selected = recipe.id === selectedRecipeId;
                          return (
                            <button
                              key={recipe.id}
                              type="button"
                              onClick={() => {
                                setSelectedRecipeId(
                                  selected ? '' : recipe.id
                                );
                                setToolTab('duckdb');
                                setCopied(false);
                              }}
                              className={`rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                                selected
                                  ? 'border-[#245c3a] bg-[#e9f1ea] text-[#1d4c30]'
                                  : 'border-[#dfe5dc] bg-[#fcfcf7] text-[#3a4a40] hover:border-[#9eb3a1]'
                              }`}
                            >
                              {recipe.title}
                            </button>
                          );
                        })}
                      </div>
                      {activeRecipe && (
                        <p className="mt-1.5 text-xs text-[#4f6055]">
                          {activeRecipe.description}
                        </p>
                      )}
                    </div>
                  )}
              </div>
            </div>
          )}

          {/* Table Picker for Single Table & Direct Joins */}
          {(queryMode === 'single' || queryMode === 'join') && (
            <div>
              <div className="text-xs font-semibold text-[#4f6055]">
                Source tables powering this view
              </div>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {effectiveTables.map((t) => {
                  const active = t.tableName === selectedTable;
                  return (
                    <button
                      key={t.tableName}
                      type="button"
                      onClick={() => {
                        setSelectedTable(t.tableName);
                        setCopied(false);
                      }}
                      className={`rounded-md border px-3 py-1.5 text-xs font-medium min-w-0 text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-[#245c3a] bg-[#e9f1ea] text-[#1d4c30]'
                          : 'border-[#dfe5dc] bg-white text-[#3a4a40] hover:border-[#9eb3a1]'
                      }`}
                    >
                      {formatHumanSourceTableName(t.tableName)}
                    </button>
                  );
                })}
              </div>

              {tableRef && (
                <div className="mt-3 rounded-lg border border-[#dfe5dc] bg-white px-4 py-3 text-xs text-[#3a4a40]">
                  <div className="font-medium text-[#1a211d]">
                    {tableRef.plainRole}
                  </div>
                  {liveInfo ? (
                    <div className="mt-1 font-mono text-xs text-[#4f6055] tabular-nums">
                      SpicyGov · {formatRowCount(liveInfo.rowCount)} rows ·{' '}
                      {formatBytesCompact(liveInfo.sizeBytes)} ·{' '}
                      {liveInfo.fileCount}{' '}
                      {liveInfo.fileCount === 1
                        ? 'Parquet file'
                        : 'Parquet files (Iceberg)'}
                    </div>
                  ) : activeFedNode ? (
                    <div className="mt-1 text-xs text-[#4f6055]">
                      {catalogLabel(activeFedNode.catalogId)} ·{' '}
                      {formatHumanSourceTableName(activeFedNode.key)}
                    </div>
                  ) : (
                    <div className="mt-1 font-mono text-xs text-muted">
                      Federation Index: {DDK_FEDERATION_POINTER_URL}
                    </div>
                  )}

                  {concepts.length > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-[#edf1eb] pt-2 text-xs text-[#4f6055]">
                      <span className="font-semibold text-muted">
                        Shared fields:
                      </span>
                      {concepts.map((c) => (
                        <span
                          key={c.concept}
                          className="font-mono text-[#245c3a]"
                        >
                          {c.shortName}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {queryMode === 'join' && unifiedJoins.length > 0 && (
            <div className="space-y-2">
              {unifiedJoins.slice(0, 6).map((item) => {
                const isActive = item.id === activeJoin?.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSelectedJoinId(item.id);
                      setCopied(false);
                    }}
                    className={`w-full rounded-lg border px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                      isActive
                        ? 'border-[#245c3a] bg-[#e9f1ea]/70'
                        : 'border-[#dfe5dc] bg-white hover:border-[#9eb3a1]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[#1a211d]">
                        <span>
                          {selectedTable} + {item.peerLabel}
                        </span>
                        {item.isCrossCatalog && item.peerCatalog && (
                          <span className="font-sans text-xs font-semibold text-[#1d4c30]">
                            · {catalogLabel(item.peerCatalog)}
                          </span>
                        )}
                      </span>
                      <span className="font-mono text-xs text-[#245c3a]">
                        {item.joinKeysLabel}
                      </span>
                    </div>
                    {item.meaning && (
                      <div className="mt-1 text-xs text-[#4f6055]">
                        {item.meaning}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Code Tabs & Snippet */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                role="group"
                aria-label="Query format"
                className="inline-flex flex-wrap rounded-md bg-[#f3f6f1] p-1 border border-[#dfe5dc]"
              >
                {availableTabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={effectiveToolTab === tab.id}
                    onClick={() => {
                      setToolTab(tab.id);
                      setCopied(false);
                    }}
                    className={`rounded-sm px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      effectiveToolTab === tab.id
                        ? 'bg-white text-[#1a211d] shadow-2xs'
                        : 'text-[#4f6055] hover:text-[#1a211d]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {effectiveToolTab === 'preview' ? (
                previewData && previewData.rows.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const csv = buildCsvDocument(
                        previewData.columns.map((c) => ({ key: c, label: c })),
                        previewData.rows
                      );
                      triggerFileDownload(
                        csv,
                        `${previewData.tableName}-sample.csv`,
                        'text/csv;charset=utf-8'
                      );
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-white px-3 py-1.5 text-xs font-semibold text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Download sample CSV</span>
                  </button>
                )
              ) : (
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-white px-3 py-1.5 text-xs font-semibold text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#245c3a]" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy Query</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {effectiveToolTab === 'preview' ? (
              <div className="mt-3 rounded-lg border border-[#dfe5dc] bg-white overflow-hidden">
                {previewLoading ? (
                  <div className="p-5 text-xs text-muted">
                    Loading first 20 live rows from {formatHumanSourceTableName(selectedTable)}...
                  </div>
                ) : previewData && previewData.rows.length > 0 ? (
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#edf1eb] bg-[#f8faf7] px-3.5 py-2 text-xs text-[#4f6055]">
                      <span>
                        Showing first <strong className="font-mono text-[#1a211d]">{previewData.rows.length}</strong> of{' '}
                        <strong className="font-mono text-[#1a211d]">{previewData.rowCount.toLocaleString('en-US')}</strong> rows ({previewData.columns.length} key columns)
                      </span>
                    </div>
                    <div className="overflow-x-auto max-h-80">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead className="sticky top-0 bg-[#fcfcf7] border-b border-[#dfe5dc]">
                          <tr>
                            {previewData.columns.map((col) => (
                              <th
                                key={col}
                                className="px-3 py-2 font-mono text-[11px] font-semibold text-muted whitespace-nowrap"
                              >
                                {col}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#edf1eb]">
                          {previewData.rows.map((row, idx) => (
                            <tr key={`prev-${idx}`} className="hover:bg-[#fcfcf7]">
                              {previewData.columns.map((col) => (
                                <td
                                  key={`${idx}-${col}`}
                                  className="px-3 py-2 text-[#1a211d] max-w-[220px] truncate"
                                  title={row[col]}
                                >
                                  {row[col] || '—'}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : previewError ? (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs text-[#6e2c18] bg-[#fdf5f3]"
                  >
                    <div className="min-w-0 flex-1 leading-relaxed">
                      <p className="font-semibold">Live row preview failed to load.</p>
                      <p className="mt-1 text-[#6e2c18]/90">{previewError}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPreviewRetryNonce((n) => n + 1)}
                      className="rounded-md border border-[#8c3b23]/40 bg-white px-3 py-1.5 font-semibold text-[#6e2c18] hover:border-[#8c3b23] cursor-pointer shrink-0"
                    >
                      Retry
                    </button>
                  </div>
                ) : (
                  <div className="p-4 text-xs text-[#4f6055] leading-relaxed">
                    No preview rows returned for this catalog table. Switch to DuckDB SQL or download the direct Parquet file below.
                  </div>
                )}
              </div>
            ) : (
              <>
                {copyError && (
                  <p role="alert" className="mt-2 text-xs text-[#8c3b23]">
                    Clipboard access is unavailable in this browser context. Select the code below to copy it manually.
                  </p>
                )}
                <pre className="mt-3 overflow-x-auto rounded-lg bg-[#152019] p-4 font-mono text-xs leading-relaxed text-[#f2f6f2] whitespace-pre-wrap break-all">
                  <code>{activeCode}</code>
                </pre>
              </>
            )}
          </div>

          {/* Direct File & Catalog Links */}
          <div className="flex flex-wrap items-center gap-2.5 border-t border-[#dfe5dc] pt-4">
            {activeCatalogJsonUrl && (
              <a
                href={activeCatalogJsonUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md border border-[#245c3a] bg-[#e9f1ea] px-3 py-2 text-xs font-semibold text-[#1d4c30] hover:bg-[#dce9de] whitespace-nowrap shrink-0"
              >
                <span>{catalogLabel(activeCatalogId)} Catalog JSON</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            )}
            {snippets.parquetUrl && (
              <a
                href={snippets.parquetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-white px-3 py-2 text-xs font-semibold text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a] whitespace-nowrap shrink-0"
              >
                <span>Direct Parquet File</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            )}
            {federationGraph?.graphUrl && (
              <a
                href={federationGraph.graphUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-white px-3 py-2 text-xs font-semibold text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a] whitespace-nowrap shrink-0"
              >
                <span>Record Graph JSON</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            )}
            {federationGraph?.routesSqlUrl && (
              <a
                href={federationGraph.routesSqlUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-white px-3 py-2 text-xs font-semibold text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a] whitespace-nowrap shrink-0"
              >
                <span>DDK routes.sql</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            )}
            {snippets.icebergMetadataUrl && (
              <a
                href={snippets.icebergMetadataUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-white px-3 py-2 text-xs font-semibold text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a] whitespace-nowrap shrink-0"
              >
                <span>Iceberg Metadata JSON</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            )}
            {onExportCsv && (
              <button
                type="button"
                onClick={onExportCsv}
                className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-white px-3 py-2 text-xs font-semibold text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Key figures CSV</span>
              </button>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#dfe5dc] bg-white px-6 py-4">
          <span className="text-xs text-[#4f6055]">
            Explore all 5 federated catalogs and schemas in the DDK Data Catalog.
          </span>
          <a
            href={DDK_CATALOG_WEB_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md bg-[#245c3a] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1b472c] whitespace-nowrap shrink-0"
          >
            <span>Open Data Catalog</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>
    </Modal>
  );
}
