import type { ExplorerRequest } from '../utils/destinationModel';
import { useEffect, useMemo, useState } from 'react';
import {
  getStableDashboardKicker,
  getStableDashboardTitle,
} from '../data/dashboardDirectory';
import type { StaleDataNotice } from '../types/navigation';
import type { LiveDdkIndex } from '../types/catalog';
import type { InsightDashboard } from '../types/entities';
import { buildDashboardAtAGlance } from '../utils/atAGlanceSummary';
import { jumpToSectionById } from '../utils/destinationModel';
import { downloadKeyFigures } from '../utils/downloadFile';
import { formatCatalogUpdatedLabel } from '../utils/formatters';
import { CatalogTablesBlock } from './blocks/CatalogTablesBlock';
import { ComparisonChartBlock } from './blocks/ComparisonChartBlock';
import { DashboardShell } from './blocks/DashboardShell';
import { DataTableBlock } from './blocks/DataTableBlock';
import { ProportionalBarBlock } from './blocks/ProportionalBarBlock';
import { ScorecardListBlock } from './blocks/ScorecardListBlock';
import { UnifiedLiveExplorerBlock } from './blocks/UnifiedLiveExplorerBlock';
import { Button } from './ui/Button';
import { Card } from './ui/Card';
import { ShowTheData } from './ui/ShowTheData';
import { StaleDataBanner } from './ui/StaleDataBanner';
import { GlossaryText } from './ui/TermDef';

interface InsightDashboardViewProps {
  insight: InsightDashboard;
  /** Set when the source could not be reached and an earlier release is shown. */
  staleData?: StaleDataNotice | null;
  explorer?: ExplorerRequest;
  onExplore: (request: ExplorerRequest) => void;
  onSubmitSearch: (query: string) => void;
  onOpenCatalogDrawer: (tableName?: string, trailId?: string) => void;
  liveDdkIndex: LiveDdkIndex | null;
}

/**
 * The router draws the top bar, search box and heading, so the shell uses none
 * of these; its type still asks for them. Delete once the shell stops asking.
 */
const ROUTER_OWNED_SHELL_PROPS = {
  omitShellHeading: true,
  backLabel: '',
  onBack: () => undefined,
  searchQuery: '',
  onSearchQueryChange: () => undefined,
  onSubmitSearch: () => undefined,
  onSelectInsight: () => undefined,
  onSelectTopic: () => undefined,
};

function CollapsedDashboardTableCard({
  id,
  title,
  rowCount,
  onExpand,
}: {
  id: string;
  title: string;
  rowCount: number;
  onExpand: () => void;
}) {
  const formattedCount = rowCount.toLocaleString('en-US');
  const noun = rowCount === 1 ? 'row' : 'rows';
  return (
    <Card id={id} className="scroll-mt-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-editorial font-semibold text-xl text-ink">
            <GlossaryText text={title} />
          </h2>
          <p className="mt-0.5 text-xs text-ink-secondary">
            {formattedCount} {noun} available
          </p>
        </div>
        <Button variant="secondary" onClick={onExpand}>
          Show {formattedCount} {noun}
        </Button>
      </div>
    </Card>
  );
}

function ExtraDashboardTablesSection({
  extraVisualTables,
  expandedExtraTables,
  allExtrasOpen,
  onToggleAll,
  onExpandOne,
  onOpenRecordId,
  onOpenCatalogDrawer,
  dataDateLabel,
  fallbackSourceTable,
}: {
  extraVisualTables: InsightDashboard['tables'];
  expandedExtraTables: Set<string>;
  allExtrasOpen: boolean;
  onToggleAll: () => void;
  onExpandOne: (id: string) => void;
  onOpenRecordId: (id: string) => void;
  onOpenCatalogDrawer: (tableName?: string, trailId?: string) => void;
  dataDateLabel?: string;
  fallbackSourceTable?: string;
}) {
  if (extraVisualTables.length === 0) return null;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-ink-secondary">
          More dashboard sections ({extraVisualTables.length})
        </span>
        <Button variant="secondary" size="compact" onClick={onToggleAll}>
          {allExtrasOpen ? 'Collapse extra sections' : 'Open all sections'}
        </Button>
      </div>
      {extraVisualTables.map((section) =>
        expandedExtraTables.has(section.id) ? (
          <DataTableBlock
            key={section.id}
            section={section}
            dataDateLabel={dataDateLabel}
            fallbackSourceTable={fallbackSourceTable}
            onOpenRecordId={onOpenRecordId}
            onOpenCatalogTable={(tableName) => onOpenCatalogDrawer(tableName)}
            onInspectTrail={(trailId) => onOpenCatalogDrawer(undefined, trailId)}
          />
        ) : (
          <CollapsedDashboardTableCard
            key={section.id}
            id={section.id}
            title={section.title}
            rowCount={section.rows.length}
            onExpand={() => onExpandOne(section.id)}
          />
        )
      )}
    </>
  );
}

/** Tables with no chart of their own, one click away so they never lead the page. */
function PlainTablesSection({
  tables,
  onOpenRecordId,
  onOpenCatalogDrawer,
  dataDateLabel,
  fallbackSourceTable,
}: {
  tables: InsightDashboard['tables'];
  onOpenRecordId: (id: string) => void;
  onOpenCatalogDrawer: (tableName?: string, trailId?: string) => void;
  dataDateLabel?: string;
  fallbackSourceTable?: string;
}) {
  if (tables.length === 0) return null;
  return (
    <ShowTheData description={tables.map((section) => section.title).join(' · ')}>
      {tables.map((section) => (
        <DataTableBlock
          key={section.id}
          section={section}
          dataDateLabel={dataDateLabel}
          fallbackSourceTable={fallbackSourceTable}
          onOpenRecordId={onOpenRecordId}
          onOpenCatalogTable={(tableName) => onOpenCatalogDrawer(tableName)}
          onInspectTrail={(trailId) => onOpenCatalogDrawer(undefined, trailId)}
        />
      ))}
    </ShowTheData>
  );
}

export function InsightDashboardView({
  insight,
  staleData = null,
  explorer,
  onExplore,
  onSubmitSearch,
  onOpenCatalogDrawer,
  liveDdkIndex,
}: InsightDashboardViewProps) {
  const [csvSaved, setCsvSaved] = useState(false);
  const [csvStatus, setCsvStatus] = useState<{ kind: 'ok' | 'error'; message: string } | null>(null);
  const [expandedExtraTables, setExpandedExtraTables] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    setExpandedExtraTables(new Set());
    setCsvStatus(null);
    setCsvSaved(false);
  }, [insight.id]);

  const stableTitle = getStableDashboardTitle(insight.id, insight.title);
  const stableKicker = getStableDashboardKicker(insight.id, insight.kicker);
  const cleanSummary = (insight.cardSummary ?? '').trim();
  const cleanHeadline = (insight.cardHeadline ?? '').trim();
  const resolvedSubtitle =
    cleanSummary && cleanSummary.toLowerCase() !== stableTitle.toLowerCase()
      ? cleanSummary
      : cleanHeadline && cleanHeadline.toLowerCase() !== stableTitle.toLowerCase()
        ? cleanHeadline
        : '';

  const { visualTables, primaryVisualTables, extraVisualTables, plainTables } = useMemo(() => {
    const visual = insight.tables.filter((section) => section.visual);
    return {
      visualTables: visual,
      primaryVisualTables: visual.slice(0, 2),
      extraVisualTables: visual.slice(2),
      plainTables: insight.tables.filter((section) => !section.visual && section.rows.length > 0),
    };
  }, [insight.tables]);
  const allExtrasOpen =
    extraVisualTables.length > 0 &&
    extraVisualTables.every((s) => expandedExtraTables.has(s.id));

  useEffect(() => {
    const onBeforePrint = () => {
      setExpandedExtraTables(new Set(extraVisualTables.map((s) => s.id)));
    };
    window.addEventListener('beforeprint', onBeforePrint);
    return () => window.removeEventListener('beforeprint', onBeforePrint);
  }, [extraVisualTables]);

  const visualTableIds = new Set(visualTables.map((t) => t.id));
  const normalizedStats = insight.stats.map((stat) =>
    stat.targetSectionId && !visualTableIds.has(stat.targetSectionId)
      ? { ...stat, targetSectionId: 'dashboard-live-explorer' }
      : stat
  );

  function handleOpenRecordId(queryOrId: string) {
    onSubmitSearch(queryOrId);
  }

  function handleExportCsv() {
    try {
      const { filename, rowCount } = downloadKeyFigures(insight);
      setCsvSaved(true);
      setCsvStatus({
        kind: 'ok',
        message: `Downloaded ${rowCount.toLocaleString('en-US')} key ${rowCount === 1 ? 'figure' : 'figures'} to ${filename}.`,
      });
      setTimeout(() => setCsvSaved(false), 1800);
    } catch (err) {
      console.error('Key figures CSV download failed:', err);
      setCsvSaved(false);
      setCsvStatus({
        kind: 'error',
        message: 'Could not download key figures CSV.',
      });
    }
  }

  // A bar filters the records only when the server says exactly which ones it stands for
  const chartActions = {
    onExploreFilter: (filter: Partial<ExplorerRequest>) => {
      onExplore({ query: '', filter: 'all', page: 1, ...filter });
      jumpToSectionById('dashboard-live-explorer');
    },
  };

  const dataDateLabel = formatCatalogUpdatedLabel(insight.updatedDate);
  const primarySourceTable = insight.ddkTables[0]?.tableName;

  return (
    <>
      {staleData && (
        <StaleDataBanner asOf={staleData.asOf} sources={staleData.sources} className="mt-4" />
      )}
      <DashboardShell
        {...ROUTER_OWNED_SHELL_PROPS}
        kickerText={stableKicker}
        kickerClassName="text-ink-secondary"
        metaItems={[]}
        dataAsOfLabel={dataDateLabel}
        defaultSourceTable={primarySourceTable}
        layoutMode="full-width"
        title={stableTitle}
        subtitle={resolvedSubtitle}
        atAGlance={buildDashboardAtAGlance({
          id: insight.id,
          title: stableTitle,
          stats: normalizedStats,
          updatedDate: insight.updatedDate,
          fallbackSummary: resolvedSubtitle,
        })}
        primaryActionLabel="Explore records"
        primaryActionTargetId="dashboard-live-explorer"
        onOpenCatalogDrawer={() => onOpenCatalogDrawer()}
        csvLabel="Download key figures"
        onExportCsv={insight.stats.length > 0 ? handleExportCsv : undefined}
        csvSaved={csvSaved}
        csvStatus={csvStatus}
        stats={normalizedStats}
        mainColumn={
          <>
            <ComparisonChartBlock
              key={`${insight.id}-comparison`}
              chart={insight.comparisonChart}
              dataDateLabel={dataDateLabel}
              fallbackSourceTable={primarySourceTable}
              onOpenRecordId={handleOpenRecordId}
              onOpenCatalogTable={(tableName) => onOpenCatalogDrawer(tableName)}
              {...chartActions}
            />

            {insight.moneyItems &&
              insight.moneyItems.length > 0 &&
              insight.moneySectionTitle && (
                <ProportionalBarBlock
                  key={`${insight.id}-money`}
                  title={insight.moneySectionTitle}
                  note={insight.moneySectionNote ?? ''}
                  items={insight.moneyItems}
                  dataDateLabel={dataDateLabel}
                />
              )}

            {primaryVisualTables.map((section) => (
              <DataTableBlock
                key={`${insight.id}-${section.id}`}
                section={section}
                dataDateLabel={dataDateLabel}
                fallbackSourceTable={primarySourceTable}
                onOpenRecordId={handleOpenRecordId}
                onOpenCatalogTable={(tableName) =>
                  onOpenCatalogDrawer(tableName)
                }
                onInspectTrail={(trailId) =>
                  onOpenCatalogDrawer(undefined, trailId)
                }
              />
            ))}

            <ExtraDashboardTablesSection
              extraVisualTables={extraVisualTables}
              expandedExtraTables={expandedExtraTables}
              allExtrasOpen={allExtrasOpen}
              onToggleAll={() =>
                setExpandedExtraTables(
                  allExtrasOpen ? new Set() : new Set(extraVisualTables.map((s) => s.id))
                )
              }
              onExpandOne={(id) =>
                setExpandedExtraTables((prev) => {
                  const next = new Set(prev);
                  next.add(id);
                  return next;
                })
              }
              onOpenRecordId={handleOpenRecordId}
              onOpenCatalogDrawer={onOpenCatalogDrawer}
              dataDateLabel={dataDateLabel}
              fallbackSourceTable={primarySourceTable}
            />

            <PlainTablesSection
              key={`${insight.id}-plain-tables`}
              tables={plainTables}
              onOpenRecordId={handleOpenRecordId}
              onOpenCatalogDrawer={onOpenCatalogDrawer}
              dataDateLabel={dataDateLabel}
              fallbackSourceTable={primarySourceTable}
            />

            <UnifiedLiveExplorerBlock
              key={insight.id}
              insightId={insight.id}
              submitted={explorer}
              dataDateLabel={dataDateLabel}
              onExplore={onExplore}
              onOpenCatalogTable={(tableName) => onOpenCatalogDrawer(tableName)}
            />
          </>
        }
        sideRail={
          <>
            {insight.scorecards && insight.scorecards.length > 0 && insight.scorecardSectionTitle && (
              <ScorecardListBlock
                title={insight.scorecardSectionTitle}
                scorecards={insight.scorecards}
              />
            )}

            <CatalogTablesBlock
              tables={insight.ddkTables}
              liveDdkIndex={liveDdkIndex}
              onOpenCatalogDrawer={(tableName) => onOpenCatalogDrawer(tableName)}
            />
          </>
        }
      />
    </>
  );
}
