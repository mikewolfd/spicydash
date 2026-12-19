import { useEffect, useState } from 'react';
import { ArrowRight, Building2, BookOpen } from 'lucide-react';
import type {
  EntityArchetypeId,
  InsightDashboard,
  LiveDdkIndex,
  TopicBriefingPayload,
  TopicLens,
} from '../types/civic';
import {
  buildDestinationHref,
  isPlainLeftClick,
  type ExplorerRequest,
} from '../utils/destinationModel';
import { fetchTopicBriefing } from '../utils/multiCatalogClient';
import { useCivicNavigation } from '../context/CivicNavigationContext';
import { CatalogTablesBlock } from './blocks/CatalogTablesBlock';
import { DashboardShell } from './blocks/DashboardShell';
import { DataTableBlock } from './blocks/DataTableBlock';
import { LiveErrorPanel } from './blocks/LiveErrorPanel';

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
  const [briefing, setBriefing] = useState<TopicBriefingPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchTopicBriefing(topic.id)
      .then((data) => {
        if (!cancelled) {
          setBriefing(data);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Unable to load live topic briefing.'
          );
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [topic.id, retryNonce]);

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
        briefing?.updatedDate ? `Data through ${briefing.updatedDate}` : '',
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
              onRetry={() => setRetryNonce((n) => n + 1)}
              retryLabel="Retry topic briefing"
              compact
            />
          )}

          {loading && !briefing && (
            <div className="rounded-xl border border-[#dfe5dc] bg-white p-6 space-y-3 animate-pulse">
              <div className="h-5 w-48 rounded bg-[#e8ede6]" />
              <div className="h-4 w-full rounded bg-[#f1f4ef]" />
              <div className="h-4 w-5/6 rounded bg-[#f1f4ef]" />
            </div>
          )}

          {/* Scoped Agencies & Pre-Filtered Dashboards */}
          {briefing && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Scoped Federal Agencies */}
              <section
                id="topic-agencies"
                className="lg:col-span-5 scroll-mt-24 rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6"
              >
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-[#245c3a]" aria-hidden="true" />
                  <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
                    Key Federal Agencies
                  </h2>
                </div>
                <p className="mt-1 text-xs text-[#4f6055]">
                  Federal agencies overseeing {topic.name.toLowerCase()}, with sampled OIRA rulemaking and GAO oversight counts.
                </p>
                <ul className="mt-4 divide-y divide-[#edf1eb]">
                  {briefing.agencies.map((ag) => {
                    const href = buildDestinationHref({
                      kind: 'archetype',
                      archetype: 'federal-agency',
                      key: ag.key,
                    });
                    return (
                      <li key={ag.key} className="py-2.5 first:pt-0 last:pb-0">
                        <a
                          href={href}
                          onClick={(e) => {
                            if (!isPlainLeftClick(e)) return;
                            e.preventDefault();
                            onOpenArchetype('federal-agency', ag.key);
                          }}
                          className="group flex items-center justify-between gap-3 text-left"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[#1a211d] group-hover:text-[#245c3a] group-hover:underline truncate">
                              {ag.name}
                            </div>
                            <div className="mt-0.5 font-mono text-xs text-muted tabular-nums">
                              {ag.shortName ? `${ag.shortName} · ` : ''}
                              {ag.ruleCount} rules · {ag.gaoCount} GAO recs
                            </div>
                          </div>
                          <ArrowRight
                            className="h-4 w-4 shrink-0 text-muted group-hover:text-[#245c3a]"
                            aria-hidden="true"
                          />
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </section>

              {/* Pre-Filtered Dashboard Deep Links */}
              <section className="lg:col-span-7 rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6">
                <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
                  Explore Topic-Filtered Dashboards
                </h2>
                <p className="mt-1 text-xs text-[#4f6055]">
                  Open full interactive dashboards pre-filtered to {topic.name.toLowerCase()} agencies, rules, and disclosures.
                </p>
                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {briefing.dashboardLinks.map((dl) => {
                    const href = buildDestinationHref({
                      kind: 'dashboard',
                      insightId: dl.insightId,
                      explorer: dl.explorer,
                    });
                    return (
                      <a
                        key={dl.insightId}
                        href={href}
                        onClick={(e) => {
                          if (!isPlainLeftClick(e)) return;
                          e.preventDefault();
                          openFilteredDashboard(dl.insightId, dl.explorer);
                        }}
                        className="group flex flex-col justify-between rounded-lg border border-[#dfe5dc] bg-[#fcfcf7] p-4 transition-colors hover:border-[#245c3a] hover:bg-white"
                      >
                        <div>
                          <div className="text-xs font-semibold text-[#245c3a]">
                            {dl.kicker}
                          </div>
                          <div className="mt-1 font-editorial text-lg leading-snug text-[#1a211d] group-hover:text-[#245c3a] group-hover:underline">
                            {dl.title}
                          </div>
                          <div className="mt-1 text-xs text-[#4f6055] line-clamp-2">
                            {dl.summary}
                          </div>
                        </div>
                        <div className="mt-3 pt-2 border-t border-[#e8eee6] flex items-center justify-between gap-2 text-xs font-medium text-[#245c3a]">
                          <span className="truncate">{dl.filterHint}</span>
                          <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        </div>
                      </a>
                    );
                  })}
                </div>
              </section>
            </div>
          )}

          {/* Scoped OIRA Rules Table */}
          {briefing && briefing.pendingRules.rows.length > 0 && (
            <DataTableBlock
              section={briefing.pendingRules}
              onOpenCatalogTable={onOpenCatalogDrawer}
            />
          )}

          {/* Scoped Congressional Bills Table */}
          {briefing && briefing.recentBills.rows.length > 0 && (
            <DataTableBlock
              section={briefing.recentBills}
              onOpenCatalogTable={onOpenCatalogDrawer}
            />
          )}

          {/* Scoped Lobbying Spend Table */}
          {briefing && briefing.lobbyingIssues.rows.length > 0 && (
            <DataTableBlock
              section={briefing.lobbyingIssues}
              onOpenCatalogTable={onOpenCatalogDrawer}
            />
          )}

          {/* Related Policy Vocabulary Concepts */}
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
