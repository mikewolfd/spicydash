import type { ExplorerRequest } from '../utils/destinationModel';
import { useEffect, useState } from 'react';
import {
  getStableDashboardKicker,
  getStableDashboardTitle,
} from '../data/dashboardDirectory';
import type { EntityArchetypeId } from '../types/navigation';
import type { LiveDdkIndex } from '../types/catalog';
import type {
  InsightDashboard,
  TopicLens,
} from '../types/entities';
import { buildDashboardAtAGlance } from '../utils/atAGlanceSummary';
import { jumpToSectionById } from '../utils/destinationModel';
import { downloadKeyFigures } from '../utils/downloadFile';
import { formatCatalogUpdatedLabel } from '../utils/formatters';
import { CatalogTablesBlock } from './blocks/CatalogTablesBlock';
import { ComparisonChartBlock } from './blocks/ComparisonChartBlock';
import { ConnectionTracerBlock } from './blocks/ConnectionTracerBlock';
import { DashboardShell } from './blocks/DashboardShell';
import { DataTableBlock } from './blocks/DataTableBlock';
import { ProportionalBarBlock } from './blocks/ProportionalBarBlock';
import { ScorecardListBlock } from './blocks/ScorecardListBlock';
import { UnifiedLiveExplorerBlock } from './blocks/UnifiedLiveExplorerBlock';
import { Button } from './ui/Button';
import { Card } from './ui/Card';
import { GlossaryText } from './ui/TermDef';

interface InsightDashboardViewProps {
  insight: InsightDashboard;
  explorer?: ExplorerRequest;
  onExplore: (request: ExplorerRequest) => void;
  searchQuery: string;
  onSearchQueryChange: (val: string) => void;
  onSubmitSearch: (query: string) => void;
  onOpenInsight: (insight: InsightDashboard, explorer?: ExplorerRequest) => void;
  onOpenTopic: (topic: TopicLens) => void;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string, displayName?: string) => void;
  onBack: () => void;
  backLabel: string;
  onOpenCatalogDrawer: (tableName?: string, trailId?: string) => void;
  liveDdkIndex: LiveDdkIndex | null;
  allInsights?: InsightDashboard[];
  omitShellHeading?: boolean;
}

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

export function InsightDashboardView({
  insight,
  explorer,
  onExplore,
  searchQuery,
  onSearchQueryChange,
  onSubmitSearch,
  onOpenInsight,
  onOpenTopic,
  onOpenArchetype,
  onBack,
  backLabel,
  onOpenCatalogDrawer,
  liveDdkIndex,
  allInsights = [],
  omitShellHeading = false,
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

  const visualTables = insight.tables.filter((section) => Boolean(section.visual));
  const primaryVisualTables = visualTables.slice(0, 2);
  const extraVisualTables = visualTables.slice(2);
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

  const hasScorecards = Boolean(
    insight.scorecards &&
      insight.scorecards.length > 0 &&
      insight.scorecardSectionTitle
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

  function handleChartFilterSelect(filterValue: string) {
    const cleaned = filterValue.trim();
    if (!cleaned) return;
    onExplore({
      query: cleaned,
      filter: 'all',
      tab: explorer?.tab,
      page: 1,
    });
    jumpToSectionById('dashboard-live-explorer');
  }

  const dataDateLabel = formatCatalogUpdatedLabel(insight.updatedDate);
  const primarySourceTable = insight.ddkTables[0]?.tableName;

  return (
    <DashboardShell
      backLabel={backLabel}
      onBack={onBack}
      searchQuery={searchQuery}
      onSearchQueryChange={onSearchQueryChange}
      onSubmitSearch={onSubmitSearch}
      onSelectInsight={onOpenInsight}
      onSelectTopic={onOpenTopic}
      onSelectArchetype={onOpenArchetype}
      insights={allInsights}
      kickerText={stableKicker}
      kickerClassName="text-ink-secondary"
      metaItems={[]}
      dataAsOfLabel={dataDateLabel}
      defaultSourceTable={primarySourceTable}
      layoutMode={hasScorecards ? 'two-column' : 'full-width'}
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
      omitShellHeading={omitShellHeading}
      mainColumn={
        <>
          {insight.id === 'insight-connection-tracer' && (
            <ConnectionTracerBlock
              onOpenArchetype={onOpenArchetype}
              initialFrom="Federal Communications Commission"
              initialTo="AT&T"
              title="Trace public-record connections between any two entities"
              subtitle="Find the shortest documented path linking two federal agencies, companies, committees, or individuals across congressional, lobbying, and oversight records."
            />
          )}

          <ComparisonChartBlock
            key={`${insight.id}-comparison`}
            chart={insight.comparisonChart}
            dataDateLabel={dataDateLabel}
            fallbackSourceTable={primarySourceTable}
            onOpenRecordId={handleOpenRecordId}
            onOpenCatalogTable={(tableName) => onOpenCatalogDrawer(tableName)}
            onFilterSelect={handleChartFilterSelect}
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
          {hasScorecards && insight.scorecards && insight.scorecardSectionTitle && (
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
  );
}
