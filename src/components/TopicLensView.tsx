import { useEffect, useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import {
  EntityArchetypeId,
  InsightDashboard,
  KeyStat,
  LiveDdkIndex,
  LiveSearchMatch,
  TopicLens,
} from '../types/civic';
import {
  buildDestinationHref,
  isPlainLeftClick,
} from '../utils/destinationModel';
import { fetchMultiCatalogSearch } from '../utils/multiCatalogClient';
import { CatalogTablesBlock } from './blocks/CatalogTablesBlock';
import { DashboardShell } from './blocks/DashboardShell';
import { LiveErrorPanel } from './blocks/LiveErrorPanel';
import { CivicLink } from './CivicLink';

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
  const [liveMatches, setLiveMatches] = useState<LiveSearchMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchMultiCatalogSearch(topic.keywords[0] || topic.name)
      .then((res) => {
        if (active) setLiveMatches(res.matches);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load live records for this policy topic.'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [topic, retryNonce]);

  const linkedInsights = useMemo(() => {
    const idSet = new Set(topic.insightIds);
    return insights.filter((ins) => idSet.has(ins.id));
  }, [topic.insightIds, insights]);

  const stats: KeyStat[] = useMemo(
    () => [
      {
        label: 'Directory Matches',
        value: loading ? '...' : String(liveMatches.length),
        plainNote: 'Agencies, statutes, committees, and entities in this topic',
        stafferNote: `${liveMatches.length} multi-catalog matches returned`,
      },
      {
        label: 'Related Dashboards',
        value: String(linkedInsights.length),
        plainNote: 'Dashboards covering this policy area',
        stafferNote:
          linkedInsights.map((i) => i.taskId).join(', ') || 'Direct query',
      },
      {
        label: 'Official Topic Codes',
        value: String(topic.conceptTags.length),
        plainNote: 'Shared topic and industry codes',
        stafferNote: topic.conceptTags.map((c) => c.concept).join(', '),
      },
      {
        label: 'Source Tables',
        value: String(topic.ddkTables.length),
        plainNote: 'Public DDK catalog tables linked below',
        stafferNote: topic.ddkTables.map((t) => t.tableName).join(', '),
      },
    ],
    [
      loading,
      liveMatches.length,
      linkedInsights,
      topic.conceptTags,
      topic.ddkTables,
    ]
  );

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
      kickerText="Policy Topic"
      kickerClassName="text-[#245c3a]"
      metaItems={[
        loading ? 'Loading matches...' : `${liveMatches.length} directory records`,
        `${topic.conceptTags.length} official topic codes`,
      ]}
      title={topic.name}
      subtitle={topic.subtitle}
      onOpenCatalogDrawer={() => onOpenCatalogDrawer()}
      stats={stats}
      mainColumn={
        <>
          <section className="rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
                Federal Records in This Topic
              </h2>
              <span className="font-mono text-xs text-[#6c7d72] tabular-nums">
                {loading ? 'Loading...' : `${liveMatches.length} records`}
              </span>
            </div>

            {loading ? (
              <div className="mt-4 space-y-3 animate-pulse">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div key={idx} className="h-14 rounded-lg bg-[#f1f4ef]" />
                ))}
              </div>
            ) : error ? (
              <div className="mt-4">
                <LiveErrorPanel
                  title="Could not load topic records"
                  detail={error}
                  onRetry={() => setRetryNonce((n) => n + 1)}
                  compact
                />
              </div>
            ) : liveMatches.length === 0 ? (
              <p className="mt-4 text-sm text-[#4f6055]">
                No direct directory matches returned for this keyword yet.
                Explore the related dashboards in the sidebar or search above.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-[#edf1eb]">
                {liveMatches.map((m, idx) => {
                  const href = buildDestinationHref({
                    kind: 'archetype',
                    archetype: m.archetype,
                    key: m.key,
                  });
                  return (
                    <li
                      key={`${m.archetype}-${m.key}-${idx}`}
                      className="py-3.5 first:pt-1 last:pb-0"
                    >
                      <a
                        href={href}
                        onClick={(e) => {
                          if (!isPlainLeftClick(e)) return;
                          e.preventDefault();
                          onOpenArchetype(m.archetype, m.key);
                        }}
                        className="group flex w-full items-start justify-between gap-4 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] rounded-sm"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#6c7d72]">
                            <span className="font-semibold text-[#245c3a]">
                              {m.archetypeLabel}
                            </span>
                            {m.conflictFlag && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-semibold text-[#8c3b23]">
                                  Data conflict flag
                                </span>
                              </>
                            )}
                          </div>
                          <div className="mt-1 font-editorial text-lg text-[#1a211d] underline decoration-[#245c3a]/35 underline-offset-2 group-hover:text-[#245c3a] group-hover:decoration-[#245c3a]">
                            {m.title}
                          </div>
                          <p className="mt-0.5 text-xs leading-relaxed text-[#4f6055] line-clamp-2">
                            {m.subtitle}
                          </p>
                        </div>
                        <ArrowRight
                          className="mt-1 h-4 w-4 shrink-0 text-[#6c7d72] transition-transform group-hover:translate-x-0.5 group-hover:text-[#245c3a]"
                          aria-hidden="true"
                        />
                      </a>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      }
      sideRail={
        <>
          {linkedInsights.length > 0 && (
            <section className="rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6">
              <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
                Related Dashboards
              </h2>
              <p className="mt-1 text-xs text-[#4f6055]">
                Dashboards tracking federal records across this policy area.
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
                          <div className="mt-0.5 text-xs text-[#6c7d72]">
                            {ins.cardHeadline}
                          </div>
                        </div>
                        <ArrowRight
                          className="mt-1 h-4 w-4 shrink-0 text-[#6c7d72] transition-transform group-hover:translate-x-0.5 group-hover:text-[#245c3a]"
                          aria-hidden="true"
                        />
                      </a>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <section className="rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6">
            <h2 className="font-editorial font-normal text-xl text-[#1a211d]">
              Official Topic &amp; Industry Codes
            </h2>
            <p className="mt-1 text-xs text-[#4f6055]">
              Official subject codes used by Congress, federal agencies, and
              lobbying filings for this topic.
            </p>
            <dl className="mt-4 space-y-2.5">
              {topic.conceptTags.map((tag) => (
                <div
                  key={`${tag.concept}-${tag.code}`}
                  className="rounded-lg border border-[#dfe5dc] bg-[#fcfcf7] px-3 py-2"
                >
                  <dt className="font-mono text-[11px] font-semibold text-[#245c3a]">
                    {tag.concept}
                  </dt>
                  <dd className="mt-0.5 text-xs text-[#3a4a40]">
                    <CivicLink
                      text={tag.code}
                      colKey="topic"
                      accent
                    />
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <CatalogTablesBlock
            tables={topic.ddkTables}
            liveDdkIndex={liveDdkIndex}
            onOpenCatalogDrawer={(tableName) => onOpenCatalogDrawer(tableName)}
          />
        </>
      }
    />
  );
}
