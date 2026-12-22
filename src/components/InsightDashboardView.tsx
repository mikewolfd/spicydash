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
import type { ChartExplorerFilter } from '../types/visualizations';
import { buildDashboardAtAGlance } from '../utils/atAGlanceSummary';
import { formatMissingSourcesNote } from '../utils/coverageDisplay';
import { jumpToSectionById } from '../utils/destinationModel';
import { downloadKeyFigures } from '../utils/downloadFile';
import { formatCatalogUpdatedLabel } from '../utils/formatters';
import { CatalogTablesBlock } from './blocks/CatalogTablesBlock';
import { ComparisonChartBlock } from './blocks/ComparisonChartBlock';
import { DashboardShell } from './blocks/DashboardShell';
import { DataTableBlock } from './blocks/DataTableBlock';
import { KeyFindingsBlock } from './blocks/KeyFindingsBlock';
import { ProportionalBarBlock } from './blocks/ProportionalBarBlock';
import { ScorecardListBlock } from './blocks/ScorecardListBlock';
import { UnifiedLiveExplorerBlock } from './blocks/UnifiedLiveExplorerBlock';
import { AsyncState } from './ui/AsyncState';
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
  onRetryMissing?: () => void;
  retryingMissing?: boolean;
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
  extraTables,
  expandedExtraTables,
  allExtrasOpen,
  onToggleAll,
  onExpandOne,
  onOpenRecordId,
  onOpenCatalogDrawer,
  dataDateLabel,
  fallbackSourceTable,
}: {
  extraTables: InsightDashboard['tables'];
  expandedExtraTables: Set<string>;
  allExtrasOpen: boolean;
  onToggleAll: () => void;
  onExpandOne: (id: string) => void;
  onOpenRecordId: (id: string) => void;
  onOpenCatalogDrawer: (tableName?: string, trailId?: string) => void;
  dataDateLabel?: string;
  fallbackSourceTable?: string;
}) {
  if (extraTables.length === 0) return null;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-ink-secondary">
          More tables ({extraTables.length})
        </span>
        <Button variant="secondary" size="compact" onClick={onToggleAll}>
          {allExtrasOpen ? 'Collapse tables' : 'Open all tables'}
        </Button>
      </div>
      {extraTables.map((section) =>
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

function MissingSourcesNotice({
  sources,
  retrying,
  onRetry,
}: {
  sources?: string[];
  retrying: boolean;
  onRetry?: () => void;
}) {
  const note = formatMissingSourcesNote('figures, tables or links', sources);
  if (!note) return null;
  return (
    <AsyncState
      kind="partial"
      title="Part of this dashboard is missing"
      detail={note}
      action={
        onRetry && (
          <Button variant="secondary" size="compact" disabled={retrying} onClick={onRetry}>
            {retrying ? 'Loading…' : 'Try again'}
          </Button>
        )
      }
    />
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
  onRetryMissing,
  retryingMissing = false,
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

  // Two charted tables open on arrival. Every other table waits behind its row count.
  const primaryTables = insight.tables.filter((section) => section.visual).slice(0, 2);
  const extraTables = insight.tables.filter(
    (section) => section.rows.length > 0 && !primaryTables.includes(section)
  );
  const allExtrasOpen =
    extraTables.length > 0 &&
    extraTables.every((s) => expandedExtraTables.has(s.id));

  useEffect(() => {
    const onBeforePrint = () => {
      setExpandedExtraTables(new Set(extraTables.map((s) => s.id)));
    };
    window.addEventListener('beforeprint', onBeforePrint);
    return () => window.removeEventListener('beforeprint', onBeforePrint);
  }, [extraTables]);

  const shownTableIds = new Set([...primaryTables, ...extraTables].map((t) => t.id));
  const normalizedStats = insight.stats.map((stat) =>
    stat.targetSectionId && !shownTableIds.has(stat.targetSectionId)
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

  function handleChartFilterSelect(target: ChartExplorerFilter) {
    onExplore({
      query: target.query ?? '',
      filter: target.filter ?? 'all',
      tab: target.tab,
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
          <MissingSourcesNotice
            sources={insight.missingSources}
            retrying={retryingMissing}
            onRetry={onRetryMissing}
          />

          <KeyFindingsBlock
            findings={insight.takeaways}
            sources={insight.ddkTables}
            dataDateLabel={dataDateLabel}
          />

          {[insight.comparisonChart, ...(insight.supportingCharts ?? [])].map((chart) => (
            <ComparisonChartBlock
              key={`${insight.id}-${chart.id}`}
              chart={chart}
              dataDateLabel={dataDateLabel}
              fallbackSourceTable={primarySourceTable}
              onOpenRecordId={handleOpenRecordId}
              onOpenCatalogTable={(tableName) => onOpenCatalogDrawer(tableName)}
              onFilterSelect={handleChartFilterSelect}
            />
          ))}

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

          {primaryTables.map((section) => (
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
            extraTables={extraTables}
            expandedExtraTables={expandedExtraTables}
            allExtrasOpen={allExtrasOpen}
            onToggleAll={() =>
              setExpandedExtraTables(
                allExtrasOpen ? new Set() : new Set(extraTables.map((s) => s.id))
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
