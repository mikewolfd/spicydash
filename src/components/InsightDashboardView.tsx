import type { ExplorerRequest } from '../utils/destinationModel';
import { useEffect, useMemo, useState } from 'react';
import { getCanonicalDashboardSlug } from '../data/dashboardCatalog';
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
import type { DrawerChartSql } from '../utils/drawerSnippetBuilder';
import { citedSourceOfTable } from '../utils/citation';
import { formatCatalogUpdatedLabel } from '../utils/formatters';
import { CatalogTablesBlock } from './blocks/CatalogTablesBlock';
import { ComparisonChartBlock } from './blocks/ComparisonChartBlock';
import { CourtCoalitionsBlock } from './blocks/CourtCoalitionsBlock';
import { DashboardShell } from './blocks/DashboardShell';
import { DataTableBlock } from './blocks/DataTableBlock';
import { ProportionalBarBlock } from './blocks/ProportionalBarBlock';
import { RuleTimingBlock } from './blocks/RuleTimingBlock';
import { ScorecardListBlock } from './blocks/ScorecardListBlock';
import { TakeawaysBlock } from './blocks/TakeawaysBlock';
import { HowWeCountedBlock } from './blocks/HowWeCountedBlock';
import { UnifiedLiveExplorerBlock } from './blocks/UnifiedLiveExplorerBlock';
import { CopyCitation } from './CopyCitation';
import { ShareButton } from './ShareButton';
import { Button } from './ui/Button';
import { CollapsedTableCard } from './ui/CollapsedTableCard';
import { Notice } from './ui/Notice';
import { ShowTheData } from './ui/ShowTheData';
import { StaleDataBanner } from './ui/StaleDataBanner';

interface InsightDashboardViewProps {
  insight: InsightDashboard;
  /** Set when the source could not be reached and an earlier release is shown. */
  staleData?: StaleDataNotice | null;
  /** Names of the sources that could not be loaded, so their figures are not on the page. */
  missingParts?: string[];
  explorer?: ExplorerRequest;
  onExplore: (request: ExplorerRequest) => void;
  onSubmitSearch: (query: string) => void;
  onOpenCatalogDrawer: (tableName?: string, trailId?: string, chartSql?: DrawerChartSql) => void;
  liveDdkIndex: LiveDdkIndex | null;
}

function ExtraDashboardTablesSection({
  extraVisualTables,
  expandedExtraTables,
  allExtrasOpen,
  onToggleAll,
  onExpandOne,
  onOpenRecordId,
  onOpenCatalogDrawer,
  fallbackSourceTable,
}: {
  extraVisualTables: InsightDashboard['tables'];
  expandedExtraTables: Set<string>;
  allExtrasOpen: boolean;
  onToggleAll: () => void;
  onExpandOne: (id: string) => void;
  onOpenRecordId: (id: string) => void;
  onOpenCatalogDrawer: (tableName?: string, trailId?: string, chartSql?: DrawerChartSql) => void;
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
            fallbackSourceTable={fallbackSourceTable}
            onOpenRecordId={onOpenRecordId}
            onOpenCatalogTable={(tableName, chartSql) =>
              onOpenCatalogDrawer(tableName, undefined, chartSql)
            }
            onInspectTrail={(trailId) => onOpenCatalogDrawer(undefined, trailId)}
          />
        ) : (
          <CollapsedTableCard
            key={section.id}
            table={section}
            onOpen={() => onExpandOne(section.id)}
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
  fallbackSourceTable,
}: {
  tables: InsightDashboard['tables'];
  onOpenRecordId: (id: string) => void;
  onOpenCatalogDrawer: (tableName?: string, trailId?: string, chartSql?: DrawerChartSql) => void;
  fallbackSourceTable?: string;
}) {
  if (tables.length === 0) return null;
  return (
    <ShowTheData description={tables.map((section) => section.title).join(' · ')}>
      {tables.map((section) => (
        <DataTableBlock
          key={section.id}
          section={section}
          fallbackSourceTable={fallbackSourceTable}
          onOpenRecordId={onOpenRecordId}
          onOpenCatalogTable={(tableName, chartSql) =>
            onOpenCatalogDrawer(tableName, undefined, chartSql)
          }
          onInspectTrail={(trailId) => onOpenCatalogDrawer(undefined, trailId)}
        />
      ))}
    </ShowTheData>
  );
}

function isAwardsLeasesTarget(insightId: string, targetSectionId: string): boolean {
  return (
    getCanonicalDashboardSlug(insightId) === 'awards-and-leases' &&
    targetSectionId === 'leases-by-state'
  );
}

function normalizeDashboardStats(
  insight: InsightDashboard,
  visualTableIds: ReadonlySet<string>
) {
  return insight.stats.map((stat) =>
    stat.targetSectionId &&
    !visualTableIds.has(stat.targetSectionId) &&
    !isAwardsLeasesTarget(insight.id, stat.targetSectionId)
      ? { ...stat, targetSectionId: 'dashboard-live-explorer' }
      : stat
  );
}

export function InsightDashboardView({
  insight,
  staleData = null,
  missingParts = [],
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
  const leadInsight = cleanHeadline.toLowerCase() === stableTitle.toLowerCase() ? '' : cleanHeadline;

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
  const normalizedStats = normalizeDashboardStats(insight, visualTableIds);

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
  function handleExploreFilter(filter: Partial<ExplorerRequest>) {
    onExplore({ query: '', filter: 'all', page: 1, ...filter });
    jumpToSectionById('dashboard-live-explorer');
  }
  const openCatalogTable = (tableName: string, chartSql?: DrawerChartSql) =>
    onOpenCatalogDrawer(tableName, undefined, chartSql);
  const inspectTrail = (trailId: string) => onOpenCatalogDrawer(undefined, trailId);

  const dataDateLabel = formatCatalogUpdatedLabel(insight.updatedDate);
  const primarySourceTable = insight.ddkTables[0]?.tableName;
  const pageSummary = buildDashboardAtAGlance({
    id: insight.id,
    title: stableTitle,
    stats: normalizedStats,
    headline: leadInsight,
    fallbackSummary: resolvedSubtitle,
  });

  return (
    <>
      {staleData && (
        <StaleDataBanner asOf={staleData.asOf} sources={staleData.sources} className="mt-4" />
      )}
      {missingParts.length > 0 && (
        <Notice tone="warn" className="mt-4">
          {missingParts.map((name) => `“${name}”`).join(' and ')} could not be loaded right now, so{' '}
          {missingParts.length === 1 ? 'its' : 'their'} figures and tables are missing from this page.
        </Notice>
      )}
      {insight.sampleCoverage?.map((sample) => (
        <Notice key={`${sample.tableName}-${sample.reason}`} tone="warn" title="Some figures use a sample" className="mt-4">
          {sample.title} · {sample.reason}
        </Notice>
      ))}
      <DashboardShell
        dashboardId={insight.id}
        kickerText={stableKicker}
        kickerClassName="text-ink-secondary"
        metaItems={[]}
        dataAsOfLabel={dataDateLabel}
        defaultSourceTable={primarySourceTable}
        layoutMode="full-width"
        subtitle={resolvedSubtitle}
        leadInsight={leadInsight}
        atAGlance={[pageSummary, insight.reviewNote].filter(Boolean).join(' ')}
        onExploreTab={(tab) => handleExploreFilter({ tab })}
        onStatNavigate={(targetSectionId) => {
          if (!isAwardsLeasesTarget(insight.id, targetSectionId)) return false;
          handleExploreFilter({ tab: 'leases' });
          return true;
        }}
        primaryActionLabel="Explore records"
        primaryActionTargetId="dashboard-live-explorer"
        onOpenCatalogDrawer={() => onOpenCatalogDrawer()}
        csvLabel="Download key figures"
        onExportCsv={insight.stats.length > 0 ? handleExportCsv : undefined}
        csvSaved={csvSaved}
        csvStatus={csvStatus}
        shareAction={<ShareButton page={{ kind: 'dashboard', id: getCanonicalDashboardSlug(insight.id) }} title={stableTitle} />}
        extraActions={
          <CopyCitation
            source={citedSourceOfTable(insight.comparisonChart.sourceTable ?? primarySourceTable)}
            coverage={insight.updatedDate ? `site data refreshed ${insight.updatedDate}` : undefined}
            title={stableTitle}
          />
        }
        stats={normalizedStats}
        mainColumn={
          <>
            {insight.courtCoalitions && <CourtCoalitionsBlock data={insight.courtCoalitions} />}
            {insight.ruleTiming && <RuleTimingBlock timing={insight.ruleTiming} />}
            {!insight.pending && [insight.comparisonChart, ...(insight.supportingCharts ?? [])].map((chart) => (
              <ComparisonChartBlock
                key={`${insight.id}-${chart.id}`}
                chart={chart}
                fallbackSourceTable={primarySourceTable}
                onOpenRecordId={onSubmitSearch}
                onOpenCatalogTable={openCatalogTable}
                onExploreFilter={handleExploreFilter}
              />
            ))}

            <TakeawaysBlock takeaways={insight.takeaways} />

            {insight.moneyItems &&
              insight.moneyItems.length > 0 &&
              insight.moneySectionTitle && (
                <ProportionalBarBlock
                  key={`${insight.id}-money`}
                  title={insight.moneySectionTitle}
                  note={insight.moneySectionNote ?? ''}
                  items={insight.moneyItems}
                />
              )}

            {primaryVisualTables.map((section) => (
              <DataTableBlock
                key={`${insight.id}-${section.id}`}
                section={section}
                fallbackSourceTable={primarySourceTable}
                onOpenRecordId={onSubmitSearch}
                onOpenCatalogTable={openCatalogTable}
                onInspectTrail={inspectTrail}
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
              onOpenRecordId={onSubmitSearch}
              onOpenCatalogDrawer={onOpenCatalogDrawer}
              fallbackSourceTable={primarySourceTable}
            />

            <PlainTablesSection
              key={`${insight.id}-plain-tables`}
              tables={plainTables}
              onOpenRecordId={onSubmitSearch}
              onOpenCatalogDrawer={onOpenCatalogDrawer}
              fallbackSourceTable={primarySourceTable}
            />

            <UnifiedLiveExplorerBlock
              key={insight.id}
              insightId={insight.id}
              submitted={explorer}
              onExplore={onExplore}
              onOpenCatalogTable={openCatalogTable}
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

            <HowWeCountedBlock
              dashboardSlug={getCanonicalDashboardSlug(insight.id)}
              tableNames={[
                insight.comparisonChart.sourceTable,
                ...(insight.supportingCharts ?? []).map((chart) => chart.sourceTable),
                ...insight.ddkTables.map((table) => table.tableName),
              ]}
            />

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
