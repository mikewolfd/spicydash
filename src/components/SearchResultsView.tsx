import { lazy, Suspense, useState } from 'react';
import { ArrowRight, GitBranch, RotateCcw, Search } from 'lucide-react';
import { clearTracerUrlState, hasTracerUrlState } from '../hooks/useConnectionTracer';
import { useSearchResults } from '../hooks/useSearchResults';
import type { EntityArchetypeId } from '../types/navigation';
import type { InsightDashboard, TopicLens } from '../types/entities';
import { buildSearchNextQuestions } from '../utils/pageNextQuestions';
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

const ConnectionTracerBlock = lazy(() =>
  import('./blocks/ConnectionTracerBlock').then((module) => ({
    default: module.ConnectionTracerBlock,
  }))
);

interface SearchResultsViewProps {
  query: string;
  typeFilter: string;
  onChangeTypeFilter: (filterKey: string) => void;
  exactOnly: boolean;
  onChangeExactOnly: (exact: boolean) => void;
  limit: number;
  onChangeLimit: (limit: number) => void;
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

/** One line under the heading: what was searched, or why nothing was. */
function buildSearchIntro(results: ReturnType<typeof useSearchResults>): string {
  const { intent } = results;
  if (results.searchError) return 'We could not reach the public records directory right now.';
  if (results.isTooShort) return 'One letter or digit matches too much to be useful.';
  if (results.guidanceMessage) return 'Try a supported search format below.';
  if (results.detectedIdLabel) return `Matches the ${results.detectedIdLabel} format.`;
  if (intent.kind !== 'general' && intent.kind !== 'placeholder') {
    return `Recognized ${intent.label} format (${intent.normalized}).`;
  }
  return results.liveMatches.length > 0
    ? 'The closest matches of each record type, not a full count. Add a word to narrow them down.'
    : 'Searches federal agencies, lawmakers, judges, bills, rules, Supreme Court cases, organizations, policy topics, and dashboards.';
}

export function SearchResultsView({
  query,
  typeFilter,
  onChangeTypeFilter,
  exactOnly,
  onChangeExactOnly,
  limit,
  onChangeLimit,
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
  const [showTracer, setShowTracer] = useState(hasTracerUrlState);
  const results = useSearchResults(query, insights, {
    typeFilter,
    onChangeTypeFilter,
    exactOnly,
    onChangeExactOnly,
    limit,
    onChangeLimit,
    topics,
  });
  const {
    trimmedQuery,
    isTooShort,
    liveMatches,
    matchingTopics,
    matchingInsights,
    searchLoading,
    searchError,
    guidanceMessage,
    missingCaseNote,
    activeTypeFilter,
  } = results;

  function toggleTracer() {
    if (showTracer) clearTracerUrlState();
    setShowTracer(!showTracer);
  }

  const prioritizeTopics = matchingTopics.length > 0 && trimmedQuery.split(/\s+/).length >= 2;
  // A record type filter covers records only, so topics and dashboards step aside
  const showDashboards =
    !searchLoading &&
    !searchError &&
    activeTypeFilter === 'all' &&
    matchingTopics.length + matchingInsights.length > 0;
  const dashboardsSection = showDashboards ? (
    <SearchDashboardsSection
      matchingTopics={matchingTopics}
      matchingInsights={matchingInsights}
      onOpenTopic={onOpenTopic}
      onOpenInsight={onOpenInsight}
    />
  ) : null;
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
              onClick={toggleTracer}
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
                  initialFrom={results.traceableMatch ? results.traceableMatch.title : ''}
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
                {results.headingText}
              </h1>
              <p className="mt-1 text-sm text-ink-secondary">
                <GlossaryText text={buildSearchIntro(results)} />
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
          correction={results.correction}
          aliasNote={results.aliasNote}
          missingCaseNote={missingCaseNote}
          intentNote={results.intentNote ?? null}
          onSearchOriginal={results.searchOriginalQuery}
        />

        {searchError && (
          <div className="mb-8">
            <AsyncState
              kind="failed"
              subject="search results"
              title="Couldn’t load search results"
              detail={searchError}
              retryable={results.searchRetryable}
              onRetry={results.retrySearch}
              retryLabel="Try again"
              compact
            />
          </div>
        )}

        {searchLoading && trimmedQuery.length >= 2 && liveMatches.length === 0 && (
          <div className="mb-8 min-h-96">
            <AsyncState
              kind={results.searchSlow ? 'slow' : 'loading'}
              subject="search results"
              variant="cards"
              rows={6}
            />
          </div>
        )}

        {prioritizeTopics && dashboardsSection}

        {!searchError && liveMatches.length > 0 && (
          <SearchDirectoryMatchesSection
            liveMatches={liveMatches}
            filteredLiveMatches={results.filteredLiveMatches}
            paginatedLiveMatches={results.paginatedLiveMatches}
            totalDirectoryMatches={liveMatches.length}
            matchTypeBuckets={results.matchTypeBuckets}
            activeTypeFilter={activeTypeFilter}
            exactOnly={exactOnly}
            onSelectTypeFilter={results.setActiveTypeFilter}
            onClearFilters={() => {
              results.setActiveTypeFilter('all');
              onChangeExactOnly(false);
            }}
            onShowMore={results.showMoreMatches}
            onOpenArchetype={onOpenArchetype}
          />
        )}

        {!prioritizeTopics && dashboardsSection}

        {!searchLoading && !searchError && !isTooShort && (guidanceMessage || missingCaseNote || !results.hasResults) && (
          <SearchEmptyOrGuidanceCard
            trimmedQuery={trimmedQuery}
            missingCaseNote={missingCaseNote}
            guidanceMessage={guidanceMessage}
            suggestedExamples={results.suggestedExamples}
            onSubmitSearch={onSubmitSearch}
            correctedSearch={
              exactOnly
                ? {
                    label: results.correctedQuery
                      ? `Back to results for “${results.correctedQuery}”`
                      : 'Include similar spellings',
                    onSelect: results.showCorrectedResults,
                  }
                : null
            }
          />
        )}
        </div>

        <NextQuestions
          className="mt-10"
          questions={buildSearchNextQuestions(
            matchingTopics,
            trimmedQuery ? matchingInsights : []
          )}
        />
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
  correctedSearch,
}: {
  trimmedQuery: string;
  missingCaseNote?: string | null;
  guidanceMessage?: string | null;
  suggestedExamples: string[];
  onSubmitSearch: (q: string) => void;
  /** The way back when the reader asked for their own spelling and it found nothing. */
  correctedSearch: { label: string; onSelect: () => void } | null;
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
            'This search checks names, bill numbers, topics, and official IDs. It does not hold every bill, and its court cases are recent Supreme Court decisions only. Check the spelling or try one of the examples below.'
          }
        />
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {correctedSearch && (
          <Button variant="primary" onClick={correctedSearch.onSelect}>
            {correctedSearch.label}
          </Button>
        )}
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
