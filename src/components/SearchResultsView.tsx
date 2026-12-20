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
import { Button } from './ui/Button';
import { Card } from './ui/Card';
import { LoadingSkeleton } from './ui/LoadingSkeleton';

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
      <div className="border-b border-line bg-subtle">
        <div className="mx-auto flex flex-wrap items-center justify-between gap-3 max-w-6xl px-4 sm:px-6 py-4">
          <div className="flex-1 min-w-60 max-w-2xl">
            <SearchBar
              value={query}
              onChange={onQueryChange}
              onSubmit={onSubmitSearch}
              onSelectInsight={onOpenInsight}
              onSelectTopic={onOpenTopic}
              onSelectArchetype={onOpenArchetype}
              insights={insights}
              variant="compact"
              submitVariant="primary"
            />
          </div>
          <Button
            variant="secondary"
            onClick={() => setShowTracer((v) => !v)}
            aria-expanded={showTracer}
            className={showTracer ? 'border-accent-line bg-tint text-link' : ''}
          >
            <GitBranch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {showTracer ? 'Hide connection tracer' : 'Check how two names connect'}
            </span>
          </Button>
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-7">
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
            <h1 className="font-editorial font-normal text-2xl sm:text-3xl text-ink">
              {headingText}
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">
              {detectedIdLabel
                ? `The query fits the ${detectedIdLabel} format.`
                : intent.kind !== 'general'
                  ? `Possible ${intent.label} format (${intent.normalized}).`
                  : 'Searching federal agencies, lawmakers, judges, bills, rules, court cases, organizations, policy topics, and dashboards.'}
            </p>
          </div>
          {trimmedQuery && (
            <Button variant="ghost" size="compact" onClick={onReset}>
              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Clear search</span>
            </Button>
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
          <div className="mb-8">
            <LoadingSkeleton
              label="Searching directory"
              variant="cards"
              rows={3}
            />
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
          <Card as="section" className="p-8 text-center max-w-2xl">
            <h2 className="font-editorial font-normal text-2xl text-ink">
              No matches in this directory
            </h2>
            <p className="mt-2 text-sm text-ink-secondary">
              This search checks indexed names, topics and IDs. Try a shorter name or an official identifier. Other records may be available in the data catalog.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {['EPA', 'Clean Water Act', 'Medicare'].map((term) => (
                <Button
                  key={term}
                  variant="secondary"
                  onClick={() => onSubmitSearch(term)}
                >
                  <Search className="h-3.5 w-3.5 shrink-0 text-link" aria-hidden="true" />
                  <span>Search for {term}</span>
                </Button>
              ))}
            </div>
          </Card>
        )}
      </main>
    </div>
  );
}
