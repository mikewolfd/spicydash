import { BookOpen } from 'lucide-react';
import { useCivicNavigation } from '../context/CivicNavigationContext';
import { useTopicBriefing } from '../hooks/useTopicBriefing';
import type { EntityArchetypeId } from '../types/navigation';
import type { LiveDdkIndex } from '../types/catalog';
import type { InsightDashboard, TopicLens } from '../types/entities';
import {
  buildDestinationHref,
  isPlainLeftClick,
  type ExplorerRequest,
} from '../utils/destinationModel';
import { formatCatalogUpdatedLabel } from '../utils/formatters';
import { CatalogTablesBlock } from './blocks/CatalogTablesBlock';
import { DashboardShell } from './blocks/DashboardShell';
import { DataTableBlock } from './blocks/DataTableBlock';
import { LiveErrorPanel } from './blocks/LiveErrorPanel';
import { TopicBriefingOverview } from './topic/TopicBriefingOverview';
import { LoadingSkeleton } from './ui/LoadingSkeleton';

interface TopicLensViewProps {
  topic: TopicLens;
  searchQuery: string;
  onSearchQueryChange: (val: string) => void;
  onSubmitSearch: (query: string) => void;
  onOpenInsight: (insight: InsightDashboard, explorer?: ExplorerRequest) => void;
  onOpenTopic: (topic: TopicLens) => void;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string) => void;
  onBack: () => void;
  backLabel: string;
  onOpenCatalogDrawer: (tableName?: string) => void;
  liveDdkIndex: LiveDdkIndex | null;
  insights: InsightDashboard[];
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
  const { briefing, loading, error, retry } = useTopicBriefing(topic.id);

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
        'Filtered across agencies, rules, bills & lobbying',
        formatCatalogUpdatedLabel(briefing?.updatedDate) ?? '',
      ].filter(Boolean)}
      title={topic.name}
      subtitle={briefing?.plainSummary || topic.subtitle}
      onOpenCatalogDrawer={() => onOpenCatalogDrawer()}
      stats={briefing?.stats ?? []}
      layoutMode="full-width"
      mainColumn={
        <>
          {error && (
            <LiveErrorPanel
              title="Topic briefing is temporarily unavailable"
              detail={error}
              onRetry={retry}
              retryLabel="Retry topic briefing"
              compact
            />
          )}

          {loading && !briefing && (
            <LoadingSkeleton label="Loading topic briefing..." rows={3} />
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

          {briefing && briefing.recentBills.rows.length > 0 && (
            <DataTableBlock
              section={briefing.recentBills}
              onOpenCatalogTable={onOpenCatalogDrawer}
            />
          )}

          {briefing && briefing.lobbyingIssues.rows.length > 0 && (
            <DataTableBlock
              section={briefing.lobbyingIssues}
              onOpenCatalogTable={onOpenCatalogDrawer}
            />
          )}

          {briefing && briefing.policyConcepts.length > 0 && (
            <section className="rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6">
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-[#245c3a]" aria-hidden="true" />
                <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
                  Related Federal Policy Terms
                </h2>
              </div>
              <p className="mt-1 text-xs text-[#4f6055]">
                Official subject classifications used across CRS bills, CFR regulations, and agency indexes.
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
                        onOpenArchetype('atlas-concept', c.label);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#dfe5dc] bg-[#fcfcf7] px-3 py-1.5 text-xs font-medium text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a] transition-colors"
                    >
                      <span>{c.label}</span>
                      <span className="font-mono text-[11px] text-muted">
                        · {c.scheme}
                      </span>
                    </a>
                  );
                })}
              </div>
            </section>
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
