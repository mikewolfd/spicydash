import { lazy, Suspense, useEffect, useState } from 'react';
import { ArrowRight, GitBranch, RotateCcw, Search } from 'lucide-react';
import { useSearchResults } from '../hooks/useSearchResults';
import type { EntityArchetypeId } from '../types/navigation';
import type { InsightDashboard, TopicLens } from '../types/entities';
import { SearchBar } from './SearchBar';
import { SearchDashboardsSection } from './search/SearchDashboardsSection';
import { SearchDirectoryMatchesSection } from './search/SearchDirectoryMatchesSection';
import { AsyncState } from './ui/AsyncState';
import { Breadcrumb } from './ui/Breadcrumb';
import { Button } from './ui/Button';
import { Card } from './ui/Card';
import { NextQuestions } from './ui/NextQuestions';
import { Notice } from './ui/Notice';
import { GlossaryPageProvider, GlossaryText } from './ui/TermDef';

const SEARCH_NEXT_QUESTIONS = [
  {
    question: 'Which policy areas have the most bills this Congress?',
    href: '#/topics',
    hint: 'Browse all 32 official CRS policy areas.',
  },
  {
    question: 'Which dashboards explore federal agencies, laws, and money?',
    href: '#/dashboards',
    hint: 'View all 26 research dashboards by subject group.',
  },
  {
    question: 'What federal rules, orders, or filings happened recently?',
    href: '#/activity',
    hint: 'Scan the latest dated federal activity.',
  },
];

const ConnectionTracerBlock = lazy(() =>
  import('./blocks/ConnectionTracerBlock').then((module) => ({
    default: module.ConnectionTracerBlock,
  }))
);

interface SearchResultsViewProps {
  query: string;
  typeFilter?: string;
  onChangeTypeFilter?: (filterKey: string) => void;
  exactOnly?: boolean;
  onChangeExactOnly?: (exact: boolean) => void;
  limit?: number;
  onChangeLimit?: (limit: number) => void;
  onHeadingChange?: (heading: string) => void;
  onQueryChange: (value: string) => void;
  onSubmitSearch: (query: string) => void;
  onOpenInsight: (insight: InsightDashboard) => void;
  onOpenTopic: (topic: TopicLens) => void;
  onOpenArchetype: (
    archetype: EntityArchetypeId,
    key: string,
    displayName?: string
  ) => void;
  onReset: () => void;
  onGoHome?: () => void;
  insights: InsightDashboard[];
  topics?: TopicLens[];
}

function SearchResultsNotices({
  correction,
  aliasNote,
  missingCaseNote,
  intentNote,
  onSearchOriginal,
}: {
  correction: { reason: string; originalQuery: string } | null;
  aliasNote: string | null;
  missingCaseNote: string | null;
  intentNote: { modifier: string; label: string; href: string } | null;
  onSearchOriginal: () => void;
}) {
  return (
    <>
      {correction && (
        <Notice tone="info" className="mb-6 flex flex-wrap items-center justify-between gap-2">
          <span>
            <GlossaryText text={correction.reason} />
          </span>
          <button
            type="button"
            onClick={onSearchOriginal}
            className="inline-flex min-h-11 sm:min-h-6 items-center text-sm font-semibold text-link underline underline-offset-2 cursor-pointer"
          >
            Search &ldquo;{correction.originalQuery}&rdquo; instead
          </button>
        </Notice>
      )}
      {aliasNote && !missingCaseNote && !correction && (
        <Notice tone="info" className="mb-6">
          <GlossaryText text={aliasNote} />
        </Notice>
      )}
      {intentNote && (
        <Notice tone="info" className="mb-6 flex flex-wrap items-center justify-between gap-2">
          <span>
            Showing records matching your main search term. Looking specifically for &ldquo;{intentNote.modifier}&rdquo;?
          </span>
          <a
            href={intentNote.href}
            className="inline-flex min-h-11 sm:min-h-6 items-center gap-1 text-sm font-semibold text-link underline underline-offset-2"
          >
            <span>{intentNote.label}</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </a>
        </Notice>
      )}
    </>
  );
}

export function SearchResultsView({
  query,
  typeFilter,
  onChangeTypeFilter,
  exactOnly,
  onChangeExactOnly,
  limit,
  onChangeLimit,
  onHeadingChange,
  onQueryChange,
  onSubmitSearch,
  onOpenInsight,
  onOpenTopic,
  onOpenArchetype,
  onReset,
  onGoHome,
  insights,
  topics = [],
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
    searchSlow,
    searchError,
    searchRetryable,
    detectedIdLabel,
    correction,
    guidanceMessage,
    suggestedExamples,
    aliasNote,
    missingCaseNote,
    intentNote,
    activeTypeFilter,
    setActiveTypeFilter,
    retrySearch,
    searchOriginalQuery,
    showMoreMatches,
  } = useSearchResults(query, insights, {
    initialTypeFilter: typeFilter,
    onChangeTypeFilter,
    initialExactOnly: exactOnly,
    onChangeExactOnly,
    initialLimit: limit,
    onChangeLimit,
    topics,
  });

  useEffect(() => {
    onHeadingChange?.(headingText);
  }, [headingText, onHeadingChange]);

  const prioritizeTopics = matchingTopics.length > 0 && trimmedQuery.split(/\s+/).length >= 2;

  return (
    <GlossaryPageProvider resetKey={`search:${trimmedQuery}`}>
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
                topics={topics}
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
              <Suspense
                fallback={
                  <AsyncState
                    kind="loading"
                    subject="connection tracer"
                    variant="card"
                    rows={3}
                  />
                }
              >
                <ConnectionTracerBlock
                  initialFrom={traceableMatch ? traceableMatch.title : ''}
                  onOpenArchetype={onOpenArchetype}
                />
              </Suspense>
            </div>
          )}

          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-6">
            <div>
              <Breadcrumb
                items={[
                  { label: 'Home', href: '#/', onClick: onGoHome },
                  { label: 'Search' },
                ]}
                className="mb-2"
              />
              <h1 className="font-editorial font-normal text-2xl sm:text-3xl text-ink min-h-16 sm:min-h-9">
                {headingText}
              </h1>
              <p className="mt-1 text-sm text-ink-secondary">
                <GlossaryText
                  text={
                    searchError
                      ? 'We could not reach the public records directory right now.'
                      : guidanceMessage
                        ? 'Try a supported search format below.'
                        : detectedIdLabel
                          ? `Matches the ${detectedIdLabel} format.`
                          : intent.kind !== 'general' && intent.kind !== 'placeholder'
                            ? `Recognized ${intent.label} format (${intent.normalized}).`
                            : 'Searching federal agencies, lawmakers, judges, bills, rules, court cases, organizations, policy topics, and dashboards.'
                  }
                />
              </p>
            </div>
          {trimmedQuery && (
            <Button variant="ghost" size="compact" onClick={onReset}>
              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Clear search</span>
            </Button>
          )}
        </div>

        <div className="min-h-screen">
        <SearchResultsNotices
          correction={correction}
          aliasNote={aliasNote}
          missingCaseNote={missingCaseNote}
          intentNote={intentNote ?? null}
          onSearchOriginal={searchOriginalQuery}
        />

        {searchError && (
          <div className="mb-8">
            <AsyncState
              kind="failed"
              subject="search results"
              title="Couldn’t load search results"
              detail={searchError}
              retryable={searchRetryable}
              onRetry={retrySearch}
              retryLabel="Try again"
              compact
            />
          </div>
        )}

        {searchLoading && trimmedQuery.length >= 2 && liveMatches.length === 0 && (
          <div className="mb-8 min-h-96">
            <AsyncState
              kind={searchSlow ? 'slow' : 'loading'}
              subject="search results"
              variant="cards"
              rows={6}
            />
          </div>
        )}

        {!searchLoading && !searchError && prioritizeTopics && (matchingTopics.length > 0 || matchingInsights.length > 0) && (
          <SearchDashboardsSection
            matchingTopics={matchingTopics}
            matchingInsights={matchingInsights}
            onOpenTopic={onOpenTopic}
            onOpenInsight={onOpenInsight}
          />
        )}

        {!searchError && liveMatches.length > 0 && (
          <SearchDirectoryMatchesSection
            liveMatches={liveMatches}
            filteredLiveMatches={filteredLiveMatches}
            paginatedLiveMatches={paginatedLiveMatches}
            totalDirectoryMatches={totalDirectoryMatches}
            matchTypeBuckets={matchTypeBuckets}
            activeTypeFilter={activeTypeFilter}
            exactOnly={Boolean(exactOnly)}
            onSelectTypeFilter={setActiveTypeFilter}
            onClearFilters={() => {
              setActiveTypeFilter('all');
              onChangeExactOnly?.(false);
            }}
            onShowMore={showMoreMatches}
            onOpenArchetype={onOpenArchetype}
          />
        )}

        {!searchLoading && !searchError && !prioritizeTopics && (matchingTopics.length > 0 || matchingInsights.length > 0) && (
          <SearchDashboardsSection
            matchingTopics={matchingTopics}
            matchingInsights={matchingInsights}
            onOpenTopic={onOpenTopic}
            onOpenInsight={onOpenInsight}
          />
        )}

        {!searchLoading && !searchError && (guidanceMessage || missingCaseNote || totalCount === 0) && (
          <SearchEmptyOrGuidanceCard
            trimmedQuery={trimmedQuery}
            missingCaseNote={missingCaseNote}
            guidanceMessage={guidanceMessage}
            suggestedExamples={suggestedExamples}
            onSubmitSearch={onSubmitSearch}
          />
        )}
        </div>

        <NextQuestions className="mt-10" questions={SEARCH_NEXT_QUESTIONS} />
        </main>
      </div>
    </GlossaryPageProvider>
  );
}

function SearchEmptyOrGuidanceCard({
  trimmedQuery,
  missingCaseNote,
  guidanceMessage,
  suggestedExamples,
  onSubmitSearch,
}: {
  trimmedQuery: string;
  missingCaseNote?: string | null;
  guidanceMessage?: string | null;
  suggestedExamples: string[];
  onSubmitSearch: (q: string) => void;
}) {
  return (
    <Card as="section" className="p-8 text-center max-w-2xl">
      <h2 className="font-editorial font-normal text-2xl text-ink">
        {missingCaseNote
          ? 'Not in currently indexed records'
          : guidanceMessage
            ? 'Try a supported search'
            : `No matches found for “${trimmedQuery}”`}
      </h2>
      <p className="mt-2 text-sm text-ink-secondary">
        <GlossaryText
          text={
            missingCaseNote ??
            guidanceMessage ??
            'This search checks names, bill numbers, topics, and official IDs across federal records. Check the spelling or try one of the examples below.'
          }
        />
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {suggestedExamples.map((term) => (
          <Button key={term} variant="secondary" onClick={() => onSubmitSearch(term)}>
            <Search className="h-3.5 w-3.5 shrink-0 text-link" aria-hidden="true" />
            <span>Search {term}</span>
          </Button>
        ))}
      </div>
    </Card>
  );
}
