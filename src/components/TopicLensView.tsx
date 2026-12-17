import { ArrowRight } from 'lucide-react';
import {
  EntityArchetypeId,
  InsightDashboard,
  LiveDdkIndex,
  TopicLens,
} from '../types/civic';
import {
  buildDestinationHref,
  isPlainLeftClick,
} from '../utils/destinationModel';
import { CatalogTablesBlock } from './blocks/CatalogTablesBlock';
import { DashboardShell } from './blocks/DashboardShell';

interface TopicLensViewProps {
  topic: TopicLens;
  searchQuery: string;
  onSearchQueryChange: (val: string) => void;
  onSubmitSearch: (query: string) => void;
  onOpenInsight: (insight: InsightDashboard) => void;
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
  const linkedInsights = topic.insightIds.flatMap(id => insights.filter(ins => ins.id === id));
  const tables = Array.from(new Map(linkedInsights.filter(i => i.dataSource === 'live').flatMap(i => i.ddkTables).map(t => [t.tableName, t])).values());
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
      kickerText="Dashboard collection"
      metaItems={['Selected dashboards']}
      title={topic.name}
      subtitle={topic.subtitle}
      onOpenCatalogDrawer={() => onOpenCatalogDrawer()}
      stats={[]}
      mainColumn={
        <>
          {linkedInsights.length > 0 && (
            <section className="rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6">
              <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
                Related Dashboards
              </h2>
              <p className="mt-1 text-xs text-[#4f6055]">
                This collection opens each dashboard with its full coverage. Figures are not filtered by the collection name.
              </p>
              <ul className="mt-4 divide-y divide-[#edf1eb]">
                {linkedInsights.map((ins) => {
                  const href = buildDestinationHref({
                    kind: 'dashboard',
                    insightId: ins.id,
                  });
                  return (
                    <li key={ins.id} className="py-3.5 first:pt-1 last:pb-0">
                      <a
                        href={href}
                        onClick={(e) => {
                          if (!isPlainLeftClick(e)) return;
                          e.preventDefault();
                          onOpenInsight(ins);
                        }}
                        className="group flex w-full items-start justify-between gap-3 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] rounded-sm"
                      >
                        <div className="min-w-0">
                          <div
                            className={`text-xs font-semibold ${ins.accentClass}`}
                          >
                            {ins.kicker}
                          </div>
                          <div className="mt-0.5 text-sm font-semibold text-[#1a211d] underline decoration-[#245c3a]/35 underline-offset-2 group-hover:text-[#245c3a] group-hover:decoration-[#245c3a]">
                            {ins.title}
                          </div>
                          <div className="mt-0.5 text-xs text-muted">
                            {ins.cardSummary || ins.cardHeadline}
                          </div>
                        </div>
                        <ArrowRight
                          className="mt-1 h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-[#245c3a]"
                          aria-hidden="true"
                        />
                      </a>
                    </li>
                  );
                })}
              </ul>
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
