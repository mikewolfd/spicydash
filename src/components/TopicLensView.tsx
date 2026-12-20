import { useEffect, useState } from 'react';
import { BookOpen } from 'lucide-react';
import { useCivicNavigation } from '../context/CivicNavigationContext';
import { useTopicBriefing } from '../hooks/useTopicBriefing';
import type { EntityArchetypeId } from '../types/navigation';
import type { LiveDdkIndex } from '../types/catalog';
import type { InsightDashboard, TopicLens } from '../types/entities';
import { buildTopicAtAGlance } from '../utils/atAGlanceSummary';
import {
  buildDestinationHref,
  isPlainLeftClick,
  type ExplorerRequest,
} from '../utils/destinationModel';
import { formatCatalogUpdatedLabel } from '../utils/formatters';
import { CatalogTablesBlock } from './blocks/CatalogTablesBlock';
import { DashboardShell } from './blocks/DashboardShell';
import { DataTableBlock } from './blocks/DataTableBlock';
import { TopicBriefingOverview } from './topic/TopicBriefingOverview';
import { AsyncState } from './ui/AsyncState';
import { Button } from './ui/Button';
import { Card } from './ui/Card';
import { GlossaryText } from './ui/TermDef';

interface TopicLensViewProps {
  topic: TopicLens;
  searchQuery: string;
  onSearchQueryChange: (val: string) => void;
  onSubmitSearch: (query: string) => void;
  onOpenInsight: (insight: InsightDashboard, explorer?: ExplorerRequest) => void;
  onOpenTopic: (topic: TopicLens) => void;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string, displayName?: string) => void;
  onBack: () => void;
  backLabel: string;
  onOpenCatalogDrawer: (tableName?: string) => void;
  liveDdkIndex: LiveDdkIndex | null;
  insights: InsightDashboard[];
}

interface CollapsibleTopicTableProps {
  section: NonNullable<ReturnType<typeof useTopicBriefing>['briefing']>['recentBills'];
  open: boolean;
  showLabel: string;
  onExpand: () => void;
  onOpenCatalogTable: (tableName?: string) => void;
}

function CollapsibleTopicTable({
  section,
  open,
  showLabel,
  onExpand,
  onOpenCatalogTable,
}: CollapsibleTopicTableProps) {
  if (section.rows.length === 0) return null;
  if (open) {
    return (
      <DataTableBlock
        section={section}
        onOpenCatalogTable={onOpenCatalogTable}
      />
    );
  }
  return (
    <Card id={section.id} className="scroll-mt-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-editorial font-semibold text-xl text-ink">
            <GlossaryText text={section.title} />
          </h2>
          <p className="mt-0.5 text-xs text-ink-secondary">
            {section.rows.length} rows available
          </p>
        </div>
        <Button variant="secondary" onClick={onExpand}>
          {showLabel}
        </Button>
      </div>
    </Card>
  );
}

export function TopicLensView({
  topic,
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
  insights,
}: TopicLensViewProps) {
  const civicNav = useCivicNavigation();
  const [openAllTables, setOpenAllTables] = useState(false);
  const { briefing, loading, slow, error, errorRetryable, retry } = useTopicBriefing(topic.id);

  useEffect(() => {
    setOpenAllTables(false);
  }, [topic.id]);

  useEffect(() => {
    const onBeforePrint = () => setOpenAllTables(true);
    window.addEventListener('beforeprint', onBeforePrint);
    return () => window.removeEventListener('beforeprint', onBeforePrint);
  }, []);

  const linkedInsights = topic.insightIds.flatMap((id) =>
    insights.filter((ins) => ins.id === id)
  );
  const tables = briefing?.ddkTables?.length
    ? briefing.ddkTables
    : Array.from(
        new Map(
          linkedInsights
            .filter((i) => i.dataSource === 'live')
            .flatMap((i) => i.ddkTables)
            .map((t) => [t.tableName, t])
        ).values()
      );

  const openFilteredDashboard = (
    insightId: string,
    explorer?: { query?: string; filter?: string; tab?: string }
  ) => {
    const dest = {
      kind: 'dashboard' as const,
      insightId,
      explorer: explorer
        ? {
            query: explorer.query ?? '',
            filter: explorer.filter ?? 'all',
            tab: explorer.tab,
          }
        : undefined,
    };
    if (civicNav) {
      civicNav.navigateToDestination(dest);
      return;
    }
    const ins = insights.find((i) => i.id === insightId);
    if (ins) {
      onOpenInsight(
        ins,
        explorer
          ? { query: explorer.query ?? '', filter: explorer.filter ?? 'all', tab: explorer.tab }
          : undefined
      );
    }
  };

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
      insights={insights}
      kickerText="Cross-government topic briefing"
      metaItems={[
        'Filtered across agencies, rules, bills and lobbying',
        formatCatalogUpdatedLabel(briefing?.updatedDate) ?? '',
      ].filter(Boolean)}
      title={topic.name}
      subtitle={topic.subtitle}
      atAGlance={
        briefing
          ? buildTopicAtAGlance({
              topicId: topic.id,
              topicName: topic.name,
              stats: briefing.stats,
              updatedDate: briefing.updatedDate,
            })
          : undefined
      }
      primaryActionLabel={
        briefing && briefing.pendingRules.rows.length > 0
          ? 'Explore pending rules'
          : briefing && briefing.recentBills.rows.length > 0
            ? 'Explore recent bills'
            : undefined
      }
      primaryActionTargetId={
        briefing && briefing.pendingRules.rows.length > 0
          ? briefing.pendingRules.id
          : briefing && briefing.recentBills.rows.length > 0
            ? briefing.recentBills.id
            : undefined
      }
      onOpenCatalogDrawer={() => onOpenCatalogDrawer()}
      stats={briefing?.stats ?? []}
      layoutMode="full-width"
      mainColumn={
        <>
          {error && (
            <AsyncState
              kind="failed"
              subject="this topic briefing"
              title="Topic briefing is temporarily unavailable"
              detail={error}
              retryable={errorRetryable}
              onRetry={retry}
              retryLabel="Retry topic briefing"
              compact
            />
          )}

          {loading && !briefing && (
            <AsyncState
              kind={slow ? 'slow' : 'loading'}
              subject="this topic briefing"
              variant="card"
              rows={3}
            />
          )}

          {briefing && (
            <TopicBriefingOverview
              topicName={topic.name}
              briefing={briefing}
              onOpenArchetype={onOpenArchetype}
              onOpenFilteredDashboard={openFilteredDashboard}
            />
          )}

          {briefing && briefing.pendingRules.rows.length > 0 && (
            <DataTableBlock
              section={briefing.pendingRules}
              onOpenCatalogTable={onOpenCatalogDrawer}
            />
          )}

          {briefing &&
            (briefing.recentBills.rows.length > 0 ||
              briefing.lobbyingIssues.rows.length > 0) && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink-secondary">
                  More topic tables
                </span>
                <Button
                  variant="secondary"
                  size="compact"
                  onClick={() => setOpenAllTables((v) => !v)}
                >
                  {openAllTables ? 'Collapse extra tables' : 'Open all sections'}
                </Button>
              </div>
            )}

          {briefing && (
            <>
              <CollapsibleTopicTable
                section={briefing.recentBills}
                open={openAllTables}
                showLabel={`Show ${briefing.recentBills.rows.length} bills`}
                onExpand={() => setOpenAllTables(true)}
                onOpenCatalogTable={onOpenCatalogDrawer}
              />
              <CollapsibleTopicTable
                section={briefing.lobbyingIssues}
                open={openAllTables}
                showLabel={`Show ${briefing.lobbyingIssues.rows.length} lobbying filings`}
                onExpand={() => setOpenAllTables(true)}
                onOpenCatalogTable={onOpenCatalogDrawer}
              />
            </>
          )}

          {briefing && briefing.policyConcepts.length > 0 && (
            <Card as="section">
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-link shrink-0" aria-hidden="true" />
                <h2 className="font-editorial font-normal text-xl sm:text-2xl text-ink">
                  Related federal policy terms
                </h2>
              </div>
              <p className="mt-1 text-xs text-ink-secondary">
                <GlossaryText text="Official subject classifications used across CRS bills, CFR regulations, and agency indexes." />
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {briefing.policyConcepts.map((c) => {
                  const href = buildDestinationHref({
                    kind: 'archetype',
                    archetype: 'atlas-concept',
                    key: c.label,
                  });
                  return (
                    <a
                      key={`${c.scheme}-${c.label}`}
                      href={href}
                      onClick={(e) => {
                        if (!isPlainLeftClick(e)) return;
                        e.preventDefault();
                        onOpenArchetype('atlas-concept', c.label, c.label);
                      }}
                      className="inline-flex min-h-11 sm:min-h-8 items-center gap-1.5 rounded-md border border-line bg-paper px-3 py-1.5 text-xs font-medium text-ink hover:border-accent-line hover:text-link transition-colors"
                    >
                      <span>{c.label}</span>
                      <span className="font-mono text-xs text-ink-muted">
                        · {c.scheme}
                      </span>
                    </a>
                  );
                })}
              </div>
            </Card>
          )}
        </>
      }
      sideRail={
        <CatalogTablesBlock
          tables={tables}
          liveDdkIndex={liveDdkIndex}
          onOpenCatalogDrawer={onOpenCatalogDrawer}
        />
      }
    />
  );
}
