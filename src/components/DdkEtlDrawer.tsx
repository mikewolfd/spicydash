import { ExternalLink, GitBranch, Link2, X } from 'lucide-react';
import { useDdkDrawerState } from '../hooks/useDdkDrawerState';
import type { DdkTableRef } from '../types/navigation';
import type {
  FederationGraphPayload,
  LiveCatalogGraph,
  LiveDdkIndex,
  PrecomputedTrail,
} from '../types/catalog';
import { DDK_CATALOG_WEB_URL } from '../utils/ddkBridge';
import { DrawerCatalogLinksBar } from './drawer/DrawerCatalogLinksBar';
import { DrawerOutputPanel } from './drawer/DrawerOutputPanel';
import { DrawerTablesAndJoinsPanel } from './drawer/DrawerTablesAndJoinsPanel';
import { DrawerTrailsPanel } from './drawer/DrawerTrailsPanel';
import { Modal } from './Modal';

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
  const state = useDdkDrawerState({
    title,
    tables,
    initialTableName,
    initialTrailId,
    precomputedTrails,
    liveDdkIndex,
    liveCatalogGraph,
    federationGraph,
  });

  return (
    <Modal titleId="catalog-drawer-title" onClose={onClose} side>
      <div className="flex h-full w-full max-w-2xl flex-col bg-[#fcfcf7] shadow-2xl border-l border-[#dfe5dc]">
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

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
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
                aria-pressed={state.queryMode === 'trails'}
                disabled={precomputedTrails.length === 0}
                onClick={() => {
                  state.setQueryMode('trails');
                  state.setSelectedRecipeId('');
                  state.setCopyError(false);
                }}
                className={`inline-flex items-center gap-1 rounded-sm px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  precomputedTrails.length === 0
                    ? 'text-[#9fb0a3] cursor-not-allowed'
                    : state.queryMode === 'trails'
                      ? 'bg-white text-[#1a211d] shadow-2xs cursor-pointer'
                      : 'text-[#4f6055] hover:text-[#1a211d] cursor-pointer'
                }`}
              >
                <GitBranch className="h-3 w-3" aria-hidden="true" />
                <span>Verified Trails ({precomputedTrails.length})</span>
              </button>
              <button
                type="button"
                aria-pressed={state.queryMode === 'single'}
                onClick={() => {
                  state.setQueryMode('single');
                  state.setSelectedRecipeId('');
                  state.setCopyError(false);
                }}
                className={`rounded-sm px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  state.queryMode === 'single'
                    ? 'bg-white text-[#1a211d] shadow-2xs'
                    : 'text-[#4f6055] hover:text-[#1a211d]'
                }`}
              >
                Single Table
              </button>
              <button
                type="button"
                aria-pressed={state.queryMode === 'join'}
                disabled={state.unifiedJoins.length === 0}
                onClick={() => {
                  state.setQueryMode('join');
                  state.setSelectedRecipeId('');
                  state.setCopyError(false);
                }}
                className={`inline-flex items-center gap-1 rounded-sm px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  state.unifiedJoins.length === 0
                    ? 'text-[#9fb0a3] cursor-not-allowed'
                    : state.queryMode === 'join'
                      ? 'bg-white text-[#1a211d] shadow-2xs cursor-pointer'
                      : 'text-[#4f6055] hover:text-[#1a211d] cursor-pointer'
                }`}
              >
                <Link2 className="h-3 w-3" aria-hidden="true" />
                <span>Direct Joins ({state.unifiedJoins.length})</span>
              </button>
            </div>
          </div>

          {state.queryMode === 'trails' && state.activeTrail && (
            <DrawerTrailsPanel
              precomputedTrails={precomputedTrails}
              activeTrail={state.activeTrail}
              selectedRecipeId={state.selectedRecipeId}
              activeRecipe={state.activeRecipe}
              onSelectTrail={(trailId) => {
                state.setSelectedTrailId(trailId);
                state.setSelectedRecipeId('');
                state.setCopyError(false);
              }}
              onSelectRecipe={(recipeId) => {
                state.setSelectedRecipeId(recipeId);
                if (recipeId) state.setToolTab('duckdb');
                state.setCopyError(false);
              }}
            />
          )}

          {(state.queryMode === 'single' || state.queryMode === 'join') && (
            <DrawerTablesAndJoinsPanel
              queryMode={state.queryMode}
              effectiveTables={state.effectiveTables}
              selectedTable={state.selectedTable}
              tableRef={state.tableRef}
              liveInfo={state.liveInfo}
              activeFedNode={state.activeFedNode}
              concepts={state.concepts}
              unifiedJoins={state.unifiedJoins}
              activeJoin={state.activeJoin}
              onSelectTable={(tbl) => {
                state.setSelectedTable(tbl);
                state.setCopyError(false);
              }}
              onSelectJoin={(joinId) => {
                state.setSelectedJoinId(joinId);
                state.setCopyError(false);
              }}
            />
          )}

          <DrawerOutputPanel
            selectedTable={state.selectedTable}
            availableTabs={state.availableTabs}
            effectiveToolTab={state.effectiveToolTab}
            activeCode={state.activeCode}
            copyError={state.copyError}
            previewData={state.previewData}
            previewLoading={state.previewLoading}
            previewError={state.previewError}
            onSelectTab={(tab) => {
              state.setToolTab(tab);
              state.setCopyError(false);
            }}
            onCopyResult={(ok) => state.setCopyError(!ok)}
            onRetryPreview={state.retryPreview}
          />

          <DrawerCatalogLinksBar
            activeCatalogId={state.activeCatalogId}
            activeCatalogJsonUrl={state.activeCatalogJsonUrl}
            snippets={state.snippets}
            federationGraph={federationGraph}
            onExportCsv={onExportCsv}
          />
        </div>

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
