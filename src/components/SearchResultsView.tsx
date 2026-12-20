import { useState } from 'react';
import { GitBranch, RotateCcw, Search } from 'lucide-react';
import { useSearchResults } from '../hooks/useSearchResults';
import type { EntityArchetypeId } from '../types/navigation';
import type { InsightDashboard, TopicLens } from '../types/entities';
import { ConnectionTracerBlock } from './blocks/ConnectionTracerBlock';
import { LiveErrorPanel } from './blocks/LiveErrorPanel';
import { SearchBar } from './SearchBar';
import { SearchDashboardsSection } from './search/SearchDashboardsSection';
import { SearchDirectoryMatchesSection } from './search/SearchDirectoryMatchesSection';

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
  const [showTracer, setShowTracer] = useState(false);
  const {
    trimmedQuery,
    intent,
    liveMatches,
    totalDirectoryMatches,
    matchTypeBuckets,
    filteredLiveMatches,
    paginatedLiveMatches,
    traceableMatch,
    matchingTopics,
    matchingInsights,
    totalCount,
    headingText,
    searchLoading,
    searchError,
    detectedIdLabel,
    activeTypeFilter,
    setActiveTypeFilter,
    retrySearch,
    showMoreMatches,
  } = useSearchResults(query, insights);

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
              {showTracer ? 'Hide connection tracer' : 'Check how two names connect'}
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
              onRetry={retrySearch}
              retryLabel="Retry search"
              compact
            />
          </div>
        )}

        {searchLoading && trimmedQuery.length >= 2 && liveMatches.length === 0 && (
          <div
            role="status"
            aria-label="Searching directory"
            className="mb-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5"
          >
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

        {liveMatches.length > 0 && (
          <SearchDirectoryMatchesSection
            liveMatches={liveMatches}
            filteredLiveMatches={filteredLiveMatches}
            paginatedLiveMatches={paginatedLiveMatches}
            totalDirectoryMatches={totalDirectoryMatches}
            matchTypeBuckets={matchTypeBuckets}
            activeTypeFilter={activeTypeFilter}
            onSelectTypeFilter={setActiveTypeFilter}
            onShowMore={showMoreMatches}
            onOpenArchetype={onOpenArchetype}
          />
        )}

        {(matchingTopics.length > 0 || matchingInsights.length > 0) && (
          <SearchDashboardsSection
            matchingTopics={matchingTopics}
            matchingInsights={matchingInsights}
            onOpenTopic={onOpenTopic}
            onOpenInsight={onOpenInsight}
          />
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
