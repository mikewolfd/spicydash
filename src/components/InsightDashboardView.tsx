import type { ExplorerRequest } from '../utils/destinationModel';
import { useState } from 'react';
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

interface InsightDashboardViewProps {
  insight: InsightDashboard;
  explorer?: ExplorerRequest;
  onExplore: (request: ExplorerRequest) => void;
  searchQuery: string;
  onSearchQueryChange: (val: string) => void;
  onSubmitSearch: (query: string) => void;
  onOpenInsight: (insight: InsightDashboard, explorer?: ExplorerRequest) => void;
  onOpenTopic: (topic: TopicLens) => void;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string) => void;
  onBack: () => void;
  backLabel: string;
  onOpenCatalogDrawer: (tableName?: string, trailId?: string) => void;
  liveDdkIndex: LiveDdkIndex | null;
  allInsights?: InsightDashboard[];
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
}: InsightDashboardViewProps) {
  const [csvSaved, setCsvSaved] = useState(false);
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
    downloadKeyFigures(insight);
    setCsvSaved(true);
    setTimeout(() => setCsvSaved(false), 1800);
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
      dataAsOfLabel={formatCatalogUpdatedLabel(insight.updatedDate)}
      layoutMode={hasScorecards ? 'two-column' : 'full-width'}
      title={stableTitle}
      subtitle={resolvedSubtitle}
      atAGlance={buildDashboardAtAGlance({
        title: stableTitle,
        stats: normalizedStats,
        updatedDate: insight.updatedDate,
      })}
      primaryActionLabel="Explore records"
      primaryActionTargetId="dashboard-live-explorer"
      onOpenCatalogDrawer={() => onOpenCatalogDrawer()}
      csvLabel="Download CSV"
      onExportCsv={insight.stats.length > 0 ? handleExportCsv : undefined}
      csvSaved={csvSaved}
      stats={normalizedStats}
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
            chart={insight.comparisonChart}
            onOpenRecordId={handleOpenRecordId}
            onOpenCatalogTable={(tableName) => onOpenCatalogDrawer(tableName)}
            onFilterSelect={handleChartFilterSelect}
          />

          {insight.moneyItems &&
            insight.moneyItems.length > 0 &&
            insight.moneySectionTitle && (
              <ProportionalBarBlock
                title={insight.moneySectionTitle}
                note={insight.moneySectionNote ?? ''}
                items={insight.moneyItems}
              />
            )}

          {visualTables.map((section) => (
            <DataTableBlock
              key={section.id}
              section={section}
              onOpenRecordId={handleOpenRecordId}
              onOpenCatalogTable={(tableName) =>
                onOpenCatalogDrawer(tableName)
              }
              onInspectTrail={(trailId) =>
                onOpenCatalogDrawer(undefined, trailId)
              }
            />
          ))}

          <UnifiedLiveExplorerBlock
            key={insight.id}
            insightId={insight.id}
            submitted={explorer}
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
