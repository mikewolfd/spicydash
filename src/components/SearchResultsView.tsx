import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ExternalLink,
  GitBranch,
  RotateCcw,
  Search,
} from 'lucide-react';
import { TOPIC_LENSES } from '../data/insightsAndTopics';
import {
  EntityArchetypeId,
  InsightDashboard,
  LiveSearchMatch,
  TopicLens,
} from '../types/civic';
import {
  formatDisplayRecordTitle,
  getArchetypeVisual,
  getPillarVisual,
  getTopicVisual,
} from '../utils/dataTypeVisuals';
import {
  buildDestinationHref,
  isPlainLeftClick,
} from '../utils/destinationModel';
import { formatIdentifierName } from '../utils/formatters';
import { fetchMultiCatalogSearch } from '../utils/multiCatalogClient';
import { detectQueryIntent } from '../utils/resolver';
import { DIRECTORY_RESULT_LIMIT, groupDirectoryMatches, matchesBoundaryAwareQuery, matchesDashboard } from '../utils/searchMatching';
import { ConnectionTracerBlock } from './blocks/ConnectionTracerBlock';
import { LiveErrorPanel } from './blocks/LiveErrorPanel';
import { SearchBar } from './SearchBar';

interface SearchResultsViewProps {
  query: string;
  onQueryChange: (value: string) => void;
  onSubmitSearch: (query: string) => void;
  onOpenInsight: (insight: InsightDashboard) => void;
  onOpenTopic: (topic: TopicLens) => void;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string) => void;
  onReset: () => void;
  insights: InsightDashboard[];
}

export function SearchResultsView({
  query,
  onQueryChange,
  onSubmitSearch,
  onOpenInsight,
  onOpenTopic,
  onOpenArchetype,
  onReset,
  insights,
}: SearchResultsViewProps) {
  const trimmedQuery = query.trim();
  const lower = trimmedQuery.toLowerCase();
  const intent = detectQueryIntent(trimmedQuery);
  const [liveMatches, setLiveMatches] = useState<LiveSearchMatch[]>([]);
  const [totalDirectoryMatches, setTotalDirectoryMatches] = useState<number>(0);
  const [visibleMatchLimit, setVisibleMatchLimit] = useState<number>(18);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [detectedIdLabel, setDetectedIdLabel] = useState<string | null>(null);
  const [showTracer, setShowTracer] = useState(false);
  const [activeTypeFilter, setActiveTypeFilter] = useState<string>('all');
  const requestIdRef = useRef(0);

  useEffect(() => {
    const requestId = ++requestIdRef.current;
    setActiveTypeFilter('all');
    setVisibleMatchLimit(18);
    setLiveMatches([]);
    setTotalDirectoryMatches(0);
    setDetectedIdLabel(null);
    setSearchError(null);

    if (!trimmedQuery || trimmedQuery.length < 2) {
      setSearchLoading(false);
      return;
    }

    const controller = new AbortController();
    setSearchLoading(true);
    const timer = setTimeout(() => {
      fetchMultiCatalogSearch(trimmedQuery, controller.signal)
        .then((res) => {
          if (requestIdRef.current !== requestId) return;
          setLiveMatches(res.matches);
          setTotalDirectoryMatches(
            typeof (res as { totalMatches?: number }).totalMatches === 'number'
              ? (res as { totalMatches?: number }).totalMatches!
              : res.matches.length
          );
          setDetectedIdLabel(
            res.detectedIdentifiers[0]
              ? `${formatIdentifierName(res.detectedIdentifiers[0].name)} (${res.detectedIdentifiers[0].description})`
              : null
          );
        })
        .catch((err) => {
          if (controller.signal.aborted || requestIdRef.current !== requestId) {
            return;
          }
          setLiveMatches([]);
          setSearchError(
            err instanceof Error
              ? err.message
              : 'Unable to reach the federal directory search.'
          );
        })
        .finally(() => {
          if (requestIdRef.current === requestId) {
            setSearchLoading(false);
          }
        });
    }, 100);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [trimmedQuery, retryNonce]);

  const matchTypeBuckets = useMemo(() => groupDirectoryMatches(liveMatches), [liveMatches]);
  const filteredLiveMatches = activeTypeFilter === 'all' ? liveMatches
    : matchTypeBuckets.find(bucket => bucket.key === activeTypeFilter)?.matches ?? [];
  const paginatedLiveMatches = filteredLiveMatches.slice(0, visibleMatchLimit);

  // Only pre-fill ConnectionTracer when the query matched a traceable person/organization/agency/committee
  const traceableMatch = useMemo(
    () =>
      liveMatches.find((m) =>
        m.engineGroup === 'organizations' ||
        m.engineGroup === 'people'
      ),
    [liveMatches]
  );

  const matchingTopics = useMemo(() => {
    if (!trimmedQuery) return [];
    return TOPIC_LENSES.filter((t) =>
      matchesBoundaryAwareQuery(trimmedQuery, {
        title: t.name,
        subtitle: t.subtitle,
        keywords: t.keywords,
      })
    );
  }, [trimmedQuery]);

  const matchingInsights = useMemo(() => {
    if (!trimmedQuery) return insights;
    return insights.filter(ins => matchesDashboard(trimmedQuery, ins));
  }, [trimmedQuery, insights]);

  const totalCount =
    matchingTopics.length + matchingInsights.length + filteredLiveMatches.length;

  const headingText = trimmedQuery
    ? searchLoading
      ? `Searching public records for “${trimmedQuery}”...`
      : `${(activeTypeFilter === 'all' ? Math.max(totalCount, totalDirectoryMatches + matchingTopics.length + matchingInsights.length) : totalCount).toLocaleString('en-US')} ${totalCount === 1 ? 'match' : 'matches'} for “${trimmedQuery}”`
    : `Browse ${insights.length} research dashboards`;

  const topicVisual = getTopicVisual();
  const TopicIcon = topicVisual.Icon;

  return (
    <div className="pb-16">
      <div className="border-b border-[#dfe5dc] bg-[#f3f6f1]/60">
        <div className="mx-auto flex flex-wrap items-center justify-between gap-3 max-w-[1160px] px-4 sm:px-6 py-4">
          <div className="flex-1 min-w-[260px] max-w-2xl">
            <SearchBar
              value={query}
              onChange={onQueryChange}
              onSubmit={onSubmitSearch}
              onSelectInsight={onOpenInsight}
              onSelectTopic={onOpenTopic}
              onSelectArchetype={onOpenArchetype}
              insights={insights}
              variant="compact"
            />
          </div>
          <button
            type="button"
            onClick={() => setShowTracer((v) => !v)}
            aria-expanded={showTracer}
            className={`inline-flex items-center gap-1.5 rounded-md border px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              showTracer
                ? 'border-[#245c3a] bg-[#245c3a] text-white'
                : 'border-input-border bg-white text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a]'
            }`}
          >
            <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {showTracer
                ? 'Hide connection tracer'
                : 'Check how two names connect'}
            </span>
          </button>
        </div>
      </div>

      <main className="mx-auto max-w-[1160px] px-4 sm:px-6 pt-8">
        {showTracer && (
          <div className="mb-8">
            <ConnectionTracerBlock
              initialFrom={traceableMatch ? traceableMatch.title : ''}
              onOpenArchetype={onOpenArchetype}
            />
          </div>
        )}

        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-6">
          <div>
            <h1 className="font-editorial font-normal text-2xl sm:text-3xl text-[#1a211d]">
              {headingText}
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-[#4f6055]">
              {detectedIdLabel
                ? `The query fits the ${detectedIdLabel} format.`
                : intent.kind !== 'general'
                  ? `Possible ${intent.label} format (${intent.normalized}).`
                  : 'Searching federal agencies, lawmakers, judges, bills, rules, court cases, organizations, policy topics, and dashboards.'}
            </p>
          </div>
          {trimmedQuery && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4f6055] hover:text-[#245c3a] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear search</span>
            </button>
          )}
        </div>

        {searchError && (
          <div className="mb-8">
            <LiveErrorPanel
              title="Federal directory search is temporarily unavailable"
              detail={searchError}
              onRetry={() => setRetryNonce((n) => n + 1)}
              retryLabel="Retry search"
              compact
            />
          </div>
        )}

        {searchLoading && trimmedQuery.length >= 2 && liveMatches.length === 0 && (
          <div className="mb-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={`search-skel-${idx}`}
                className="rounded-xl border border-[#dfe5dc] bg-white p-4 animate-pulse space-y-2"
              >
                <div className="h-3 w-24 rounded bg-[#e8ede6]" />
                <div className="h-5 w-3/4 rounded bg-[#e8ede6]" />
                <div className="h-3 w-full rounded bg-[#f1f4ef]" />
              </div>
            ))}
          </div>
        )}

        {/* Live Multi-Catalog Matches */}
        {liveMatches.length > 0 && (
          <section className="mb-8">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-[#245c3a]">
                Directory matches
              </h2>
              <span role="status" className="font-mono text-xs text-muted tabular-nums">
                {activeTypeFilter === 'all' && totalDirectoryMatches > paginatedLiveMatches.length
                  ? `Showing ${paginatedLiveMatches.length} of ${totalDirectoryMatches.toLocaleString('en-US')} matches`
                  : filteredLiveMatches.length > paginatedLiveMatches.length
                    ? `Showing ${paginatedLiveMatches.length} of ${filteredLiveMatches.length} matches`
                    : `${filteredLiveMatches.length} directory ${filteredLiveMatches.length === 1 ? 'match' : 'matches'}`}
              </span>
            </div>

            {matchTypeBuckets.length > 1 && (
              <div
                role="group"
                aria-label="Filter directory results by record type"
                className="mb-4 flex flex-wrap items-center gap-2"
              >
                <button
                  type="button"
                  aria-pressed={activeTypeFilter === 'all'}
                  onClick={() => setActiveTypeFilter('all')}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    activeTypeFilter === 'all'
                      ? 'border-[#1a211d] bg-[#1a211d] text-white'
                      : 'border-[#dfe5dc] bg-white text-[#4f6055] hover:border-input-border hover:text-[#1a211d]'
                  }`}
                >
                  <span>All types</span>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      activeTypeFilter === 'all' ? 'text-white/80' : 'text-muted'
                    }`}
                  >
                    {liveMatches.length}
                  </span>
                </button>
                {matchTypeBuckets.map((bucket) => {
                  const vis = getArchetypeVisual(bucket.archetype, {
                    isIdentifier: bucket.isIdentifier,
                  });
                  const BucketIcon = vis.Icon;
                  const active = activeTypeFilter === bucket.key;
                  return (
                    <button
                      key={bucket.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setActiveTypeFilter(bucket.key)}
                      style={
                        active
                          ? {
                              borderColor: vis.accentHex,
                              backgroundColor: vis.accentHex,
                              color: '#ffffff',
                            }
                          : {
                              borderColor: vis.borderHex,
                              backgroundColor: '#ffffff',
                              color: vis.textHex,
                            }
                      }
                      className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer hover:opacity-95"
                    >
                      <BucketIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{bucket.label}</span>
                      <span
                        className={`font-mono text-xs tabular-nums ${
                          active ? 'text-white/80' : 'opacity-70'
                        }`}
                      >
                        {bucket.matches.length}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {paginatedLiveMatches.map((m, idx) => {
                const vis = getArchetypeVisual(m.archetype, {
                  isIdentifier: Boolean(m.identifierMatched),
                });
                const TypeIcon = vis.Icon;
                const cardInner = (
                  <>
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-2 min-w-0">
                          <span
                            style={{
                              backgroundColor: vis.bgHex,
                              color: vis.textHex,
                              borderColor: vis.borderHex,
                            }}
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border"
                            aria-hidden="true"
                          >
                            <TypeIcon className="h-3.5 w-3.5" />
                          </span>
                          <span
                            style={{ color: vis.textHex }}
                            className="font-semibold truncate"
                          >
                            {m.archetypeLabel}
                          </span>
                        </span>
                        {m.conflictFlag && (
                          <span className="font-semibold text-[#8c3b23] shrink-0">
                            Data conflict flag
                          </span>
                        )}
                      </div>
                      <div className="mt-2 font-editorial text-lg text-[#1a211d] group-hover:text-[#245c3a] leading-snug">
                        {formatDisplayRecordTitle(m.title)}
                      </div>
                      <div className="mt-1 text-xs text-[#4f6055]">
                        {m.subtitle}
                      </div>
                    </div>
                    <div className="mt-3 pt-2 border-t border-[#edf1eb] flex items-center justify-between text-xs">
                      <span
                        style={{ color: vis.textHex }}
                        className="inline-flex items-center gap-1 font-semibold"
                      >
                        {m.externalUrl ? (
                          <>
                            <span>{m.externalLabel || 'Open official record'}</span>
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          </>
                        ) : (
                          <span>{m.archetype === 'atlas-concept' ? 'Open topic' : 'Open profile'} →</span>
                        )}
                      </span>
                    </div>
                  </>
                );

                if (m.externalUrl) {
                  return (
                    <a
                      key={`${m.archetype}-${m.key}-${idx}`}
                      href={m.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ borderTopColor: vis.accentHex }}
                      className="group flex flex-col justify-between rounded-xl border border-[#dfe5dc] border-t-[3px] bg-white p-4 text-left transition-colors hover:border-[#245c3a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a]"
                    >
                      {cardInner}
                    </a>
                  );
                }

                const profileHref = buildDestinationHref({
                  kind: 'archetype',
                  archetype: m.archetype,
                  key: m.key,
                });

                return (
                  <a
                    key={`${m.archetype}-${m.key}-${idx}`}
                    href={profileHref}
                    onClick={(e) => {
                      if (!isPlainLeftClick(e)) return;
                      e.preventDefault();
                      onOpenArchetype(m.archetype, m.key);
                    }}
                    style={{ borderTopColor: vis.accentHex }}
                    className="group flex flex-col justify-between rounded-xl border border-[#dfe5dc] border-t-[3px] bg-white p-4 text-left transition-colors hover:border-[#245c3a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a]"
                  >
                    {cardInner}
                  </a>
                );
              })}
            </div>
            {filteredLiveMatches.length > paginatedLiveMatches.length && (
              <div className="mt-4 flex justify-start">
                <button
                  type="button"
                  onClick={() => setVisibleMatchLimit((n) => n + 18)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-white px-4 py-2 text-xs font-semibold text-[#1a211d] hover:border-[#245c3a] hover:text-[#245c3a] cursor-pointer"
                >
                  <span>
                    Show more matches ({filteredLiveMatches.length - paginatedLiveMatches.length} remaining)
                  </span>
                </button>
              </div>
            )}
          </section>
        )}

        {/* Matching Policy Topics & Dashboards */}
        {(matchingTopics.length > 0 || matchingInsights.length > 0) && (
          <section className="mb-8">
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-[#245c3a]">
                Dashboards and collections
              </h2>
              <span className="font-mono text-xs text-muted tabular-nums">
                {[
                  matchingInsights.length ? `${matchingInsights.length} dashboard${matchingInsights.length === 1 ? '' : 's'}` : '',
                  matchingTopics.length ? `${matchingTopics.length} collection${matchingTopics.length === 1 ? '' : 's'}` : '',
                ].filter(Boolean).join(' · ')}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {matchingTopics.map((topic) => (
                <a
                  key={topic.id}
                  href={buildDestinationHref({
                    kind: 'topic',
                    topicId: topic.id,
                  })}
                  onClick={(e) => {
                    if (!isPlainLeftClick(e)) return;
                    e.preventDefault();
                    onOpenTopic(topic);
                  }}
                  style={{ borderTopColor: topicVisual.accentHex }}
                  className="group flex items-center justify-between gap-4 rounded-xl border border-[#dfe5dc] border-t-[3px] bg-[#f8faf5] p-4 text-left transition-colors hover:border-[#245c3a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a]"
                >
                  <div className="min-w-0">
                    <div className="inline-flex items-center gap-2 text-xs">
                      <span
                        style={{
                          backgroundColor: topicVisual.bgHex,
                          color: topicVisual.textHex,
                          borderColor: topicVisual.borderHex,
                        }}
                        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border"
                        aria-hidden="true"
                      >
                        <TopicIcon className="h-3.5 w-3.5" />
                      </span>
                      <span
                        style={{ color: topicVisual.textHex }}
                        className="font-semibold"
                      >
                        Dashboard collection
                      </span>
                    </div>
                    <div className="mt-1.5 font-editorial text-xl text-[#1a211d] underline decoration-[#245c3a]/35 underline-offset-2 group-hover:text-[#245c3a] group-hover:decoration-[#245c3a]">
                      {topic.name}
                    </div>
                    <div className="mt-0.5 text-xs text-[#4f6055] line-clamp-1">
                      {topic.subtitle}
                    </div>
                  </div>
                  <ArrowRight
                    className="h-4 w-4 shrink-0 text-[#4d632f]"
                    aria-hidden="true"
                  />
                </a>
              ))}

              {matchingInsights.map((insight) => {
                const pVis = getPillarVisual(insight.pillar);
                const PillarIcon = pVis.Icon;
                return (
                  <a
                    key={insight.id}
                    href={buildDestinationHref({
                      kind: 'dashboard',
                      insightId: insight.id,
                    })}
                    onClick={(e) => {
                      if (!isPlainLeftClick(e)) return;
                      e.preventDefault();
                      onOpenInsight(insight);
                    }}
                    style={{ borderTopColor: pVis.accentHex }}
                    className="group flex items-center justify-between gap-4 rounded-xl border border-[#dfe5dc] border-t-[3px] bg-white p-4 text-left transition-colors hover:border-[#245c3a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a]"
                  >
                    <div className="min-w-0">
                      <div className="inline-flex items-center gap-2 text-xs min-w-0 max-w-full">
                        <span
                          style={{
                            backgroundColor: pVis.bgHex,
                            color: pVis.textHex,
                            borderColor: pVis.borderHex,
                          }}
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border"
                          aria-hidden="true"
                        >
                          <PillarIcon className="h-3.5 w-3.5" />
                        </span>
                        <span
                          style={{ color: pVis.textHex }}
                          className="font-semibold truncate"
                        >
                          Dashboard · {insight.kicker}
                        </span>
                      </div>
                      <div className="mt-1.5 font-editorial text-xl text-[#1a211d] underline decoration-[#245c3a]/35 underline-offset-2 group-hover:text-[#245c3a] group-hover:decoration-[#245c3a]">
                        {insight.title}
                      </div>
                      <div className="mt-0.5 text-xs text-[#4f6055] line-clamp-1">
                        {insight.cardSummary || insight.cardHeadline}
                      </div>
                    </div>
                    <ArrowRight
                      className="h-4 w-4 shrink-0 text-muted group-hover:text-[#245c3a]"
                      aria-hidden="true"
                    />
                  </a>
                );
              })}
            </div>
          </section>
        )}

        {!searchLoading && !searchError && totalCount === 0 && (
          <div className="rounded-xl border border-[#dfe5dc] bg-white p-10 text-center max-w-2xl">
            <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
              No matches in this directory
            </h2>
            <p className="mt-2 text-sm text-[#4f6055]">
              This search checks indexed names, topics and IDs. Try a shorter name or an official identifier. Other records may be available in the data catalog.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {['EPA', 'Clean Water Act', 'Medicare'].map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => onSubmitSearch(term)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-[#fcfcf7] px-3.5 py-2 text-sm font-medium text-[#1a211d] no-underline hover:border-[#245c3a] hover:text-[#245c3a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] cursor-pointer"
                >
                  <Search className="h-3.5 w-3.5 text-[#245c3a]" aria-hidden="true" />
                  <span>Search for {term}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
