import type { ExplorerRequest } from '../utils/destinationModel';
import { useState } from 'react';
import {
  getStableDashboardKicker,
  getStableDashboardTitle,
} from '../data/dashboardDirectory';
import {
  EntityArchetypeId,
  InsightDashboard,
  LiveDdkIndex,
  TopicLens,
} from '../types/civic';
import { downloadKeyFigures } from '../utils/downloadFile';
import { CatalogTablesBlock } from './blocks/CatalogTablesBlock';
import { ComparisonChartBlock } from './blocks/ComparisonChartBlock';
import {
  DashboardLiveExplorerBlock,
  hasLiveExplorerForInsight,
} from './blocks/DashboardLiveExplorerBlock';
import { DashboardShell } from './blocks/DashboardShell';
import { DataTableBlock } from './blocks/DataTableBlock';
import { ProportionalBarBlock } from './blocks/ProportionalBarBlock';
import { ScorecardListBlock } from './blocks/ScorecardListBlock';

interface InsightDashboardViewProps {
  insight: InsightDashboard;
  explorer?: ExplorerRequest;
  onExplore: (request: ExplorerRequest) => void;
  searchQuery: string;
  onSearchQueryChange: (val: string) => void;
  onSubmitSearch: (query: string) => void;
  onOpenInsight: (insight: InsightDashboard) => void;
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

  function handleOpenRecordId(queryOrId: string) {
    onSubmitSearch(queryOrId);
  }

  function handleExportCsv() {
    downloadKeyFigures(insight);
    setCsvSaved(true);
    setTimeout(() => setCsvSaved(false), 1800);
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
      kickerClassName={insight.accentClass}
      metaItems={[]}
      title={stableTitle}
      subtitle={resolvedSubtitle}
      onOpenCatalogDrawer={() => onOpenCatalogDrawer()}
      csvLabel="Key figures CSV"
      onExportCsv={insight.stats.length > 0 ? handleExportCsv : undefined}
      csvSaved={csvSaved}
      stats={insight.stats}
      mainColumn={
        <>
          <ComparisonChartBlock
            chart={insight.comparisonChart}
            onOpenRecordId={handleOpenRecordId}
            onOpenCatalogTable={(tableName) => onOpenCatalogDrawer(tableName)}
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

          {hasLiveExplorerForInsight(insight.id) ? (
            <DashboardLiveExplorerBlock
              key={insight.id}
              insightId={insight.id}
              submitted={explorer}
              onExplore={onExplore}
              onOpenArchetype={onOpenArchetype}
            />
          ) : (
            insight.tables.map((section) => (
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
            ))
          )}
        </>
      }
      sideRail={
        <>
          {insight.scorecards &&
            insight.scorecards.length > 0 &&
            insight.scorecardSectionTitle && (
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
