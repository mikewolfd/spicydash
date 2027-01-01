import { GitBranch, Link2, X } from 'lucide-react';
import { SITE_NAME } from '../data/siteName';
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
import { ExternalLink } from './ui/ExternalLink';
import { FilterChip } from './ui/FilterChip';
import { TitleText } from './ui/TitleText';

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
      <div className="flex h-full w-full max-w-2xl flex-col bg-paper shadow-sm border-l border-line">
        <div className="flex items-start justify-between gap-4 border-b border-line bg-card px-5 py-4 sm:px-6">
          <div>
            <div className="text-xs font-semibold text-link">Data catalog</div>
            <h2
              id="catalog-drawer-title"
              className="mt-0.5 font-editorial font-normal text-2xl text-ink"
            >
              <TitleText text={title} />
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted tabular-nums">
              {federationGraph
                ? `${federationGraph.catalogs.length} connected catalogs · ${federationGraph.nodeCount.toLocaleString('en-US')} tables · ${federationGraph.edgeCount.toLocaleString('en-US')} links between tables`
                : liveDdkIndex
                  ? `${SITE_NAME} catalog · ${liveDdkIndex.tableCount.toLocaleString('en-US')} tables`
                  : 'Public data files behind this page'}
              {!federationGraph && (catalogGraphLoading || federationLoading)
                ? ' · Loading related tables…'
                : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close data catalog drawer"
            className="inline-flex min-h-11 min-w-11 sm:min-h-0 sm:min-w-0 sm:h-9 sm:w-9 items-center justify-center rounded-md text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6 space-y-5">
          {(precomputedTrails.length > 0 || state.unifiedJoins.length > 0) && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-ink-secondary">
                Choose what to inspect
              </div>
              <div
                role="group"
                aria-label="Inspection mode"
                className="flex flex-wrap items-center gap-1.5"
              >
                {precomputedTrails.length > 0 && (
                  <FilterChip
                    label="Multi-table guides"
                    count={precomputedTrails.length}
                    selected={state.queryMode === 'trails'}
                    icon={<GitBranch className="h-3.5 w-3.5" aria-hidden="true" />}
                    onClick={() => {
                      state.setQueryMode('trails');
                      state.setSelectedRecipeId('');
                      state.setCopyError(false);
                    }}
                  />
                )}
                <FilterChip
                  label="Single table"
                  selected={state.queryMode === 'single'}
                  onClick={() => {
                    state.setQueryMode('single');
                    state.setSelectedRecipeId('');
                    state.setCopyError(false);
                  }}
                />
                {state.unifiedJoins.length > 0 && (
                  <FilterChip
                    label="Connected tables"
                    count={state.unifiedJoins.length}
                    selected={state.queryMode === 'join'}
                    icon={<Link2 className="h-3.5 w-3.5" aria-hidden="true" />}
                    onClick={() => {
                      state.setQueryMode('join');
                      state.setSelectedRecipeId('');
                      state.setCopyError(false);
                    }}
                  />
                )}
              </div>
            </div>
          )}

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
            previewSlow={state.previewSlow}
            previewError={state.previewError}
            previewRetryable={state.previewRetryable}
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

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-card px-5 py-4 sm:px-6">
          <span className="text-xs text-ink-secondary">
            {federationGraph
              ? `Explore all ${federationGraph.catalogs.length} connected catalogs in the public data catalog.`
              : 'Explore every table in the public data catalog.'}
          </span>
          <ExternalLink
            href={DDK_CATALOG_WEB_URL}
            variant="secondary"
            label="Open data catalog"
          />
        </div>
      </div>
    </Modal>
  );
}
