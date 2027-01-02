import { lazy, Suspense, useState } from 'react';
import { ArrowRight, GitBranch, RotateCcw, Search } from 'lucide-react';
import { clearTracerUrlState, hasTracerUrlState } from '../hooks/useConnectionTracer';
import { useSearchFacets } from '../hooks/useSearchFacets';
import { useSearchResults } from '../hooks/useSearchResults';
import type { EntityArchetypeId } from '../types/navigation';
import type { InsightDashboard, TopicLens } from '../types/entities';
import { aiIntroOfDashboard, aiQuestionsOfDashboard } from '../utils/aiQuestions';
import { joinNamesUpTo } from '../utils/joinNames';
import { buildSearchNextQuestions } from '../utils/pageNextQuestions';
import { hasQuotedPhrase, stripAllQuotes } from '../utils/searchDisplayHygiene';
import { SEARCH_COVERAGE_NOTE } from '../utils/siteSearch';
import { findSourceTable } from '../utils/sourceTableNames';
import { SearchBar } from './SearchBar';
import { NameAnswerCards } from './search/NameAnswerCard';
import { SearchDashboardsSection } from './search/SearchDashboardsSection';
import { SearchDirectoryMatchesSection } from './search/SearchDirectoryMatchesSection';
import { SearchFacetFilters } from './search/SearchFacetFilters';
import { SearchStart } from './search/SearchStart';
import { AsyncState } from './ui/AsyncState';
import { Breadcrumb } from './ui/Breadcrumb';
import { Button } from './ui/Button';
import { Card } from './ui/Card';
import { NextQuestions } from './ui/NextQuestions';
import { Notice } from './ui/Notice';
import { GlossaryText } from './ui/TermDef';

const ConnectionTracerBlock = lazy(() =>
  import('./blocks/ConnectionTracerBlock').then((module) => ({
    default: module.ConnectionTracerBlock,
  }))
);

interface SearchResultsViewProps {
  query: string;
  submitted?: boolean;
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

const MOST_NAMED_SOURCES = 3;

/** Names what was not searched in full, so the reader can tell whether it matters to them. */
function incompleteSearchText(unfinishedTables: string[]): string {
  const titles = [...new Set(unfinishedTables.map((table) => findSourceTable(table)?.title ?? ''))];
  if (titles.length === 0 || titles.includes('')) return 'Some sources could not finish the search. These results may be incomplete.';
  return `The search ran out of time in ${joinNamesUpTo(titles, MOST_NAMED_SOURCES, 'sources')}. Matches there may be missing.`;
}

function formatDroppedTerms(terms: readonly string[]): string {
  if (terms.length === 1) return terms[0];
  if (terms.length === 2) return `${terms[0]} or ${terms[1]}`;
  return `${terms.slice(0, -1).join(', ')}, or ${terms.at(-1)}`;
}

function SearchResultsNotices({
  livePending,
  degraded,
  unfinishedTables,
  correction,
  fallbackNotice,
  intentNote,
  hasResults,
  trimmedQuery,
  onSearchOriginal,
  onSearchWithoutQuotes,
  onRetry,
}: {
  livePending: boolean;
  degraded: boolean;
  unfinishedTables: string[];
  correction: { reason: string; originalQuery: string } | null;
  fallbackNotice: { droppedTerms: string[]; keptTerms: string[]; fallbackQuery: string } | null;
  intentNote: { modifier: string; label: string; href: string } | null;
  hasResults: boolean;
  trimmedQuery: string;
  onSearchOriginal: () => void;
  onSearchWithoutQuotes: (unquoted: string) => void;
  onRetry: () => void;
}) {
  const unquoted = hasQuotedPhrase(trimmedQuery) ? stripAllQuotes(trimmedQuery) : '';
  return (
    <>
      {correction && (
        <Notice tone="info" className="mb-4 flex flex-wrap items-center justify-between gap-2">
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
      {fallbackNotice && hasResults && (
        <Notice tone="warn" className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <span>
            No exact matches contained {formatDroppedTerms(fallbackNotice.droppedTerms)} — showing partial matches for{' '}
            <strong>{fallbackNotice.fallbackQuery}</strong>.
          </span>
          {unquoted && (
            <button
              type="button"
              onClick={() => onSearchWithoutQuotes(unquoted)}
              className="inline-flex min-h-11 sm:min-h-6 items-center text-sm font-semibold text-link underline underline-offset-2 cursor-pointer"
            >
              Search without quotes
            </button>
          )}
        </Notice>
      )}
      {livePending && (
        <p role="status" className="mb-3 text-xs text-ink-secondary">
          Searching more public records…
        </p>
      )}
      {!livePending && hasResults && degraded && (
        <Notice
          tone="info"
          className="mb-4"
          action={
            <div className="flex flex-wrap items-center gap-3">
              {unquoted && (
                <button
                  type="button"
                  onClick={() => onSearchWithoutQuotes(unquoted)}
                  className="inline-flex min-h-11 sm:min-h-6 items-center whitespace-nowrap text-sm font-semibold text-link underline underline-offset-2 cursor-pointer"
                >
                  Search without quotes
                </button>
              )}
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex min-h-11 sm:min-h-6 items-center whitespace-nowrap text-sm font-semibold text-link underline underline-offset-2 cursor-pointer"
              >
                Try again
              </button>
            </div>
          }
        >
          {incompleteSearchText(unfinishedTables)}
        </Notice>
      )}
      {intentNote && (
        <Notice tone="info" className="mb-4 flex flex-wrap items-center justify-between gap-2">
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
  const { recognizedFormat } = results;
  if (results.searchError) return 'We could not reach the public records directory right now.';
  if (results.isTooShort) return 'One letter or digit matches too much to be useful.';
  if (results.guidanceMessage) return 'Try a supported search format below.';
  if (results.identifierNote) return results.identifierNote;
  if (recognizedFormat) {
    return `Recognized ${recognizedFormat.label} format (${recognizedFormat.value}).`;
  }
  return results.liveMatches.length > 0
    ? 'The closest matches of each record type, not a full count. Add a word to narrow them down.'
    : 'Finds agencies, lawmakers, judges, committees, laws and organizations by name, lawmakers by state, and bills, rules and orders by number.';
}

/** Hosts query-conditioned facet chips alongside matching search records. */
function SearchMatchesWithFacets({
  query,
  exactOnly,
  activeTypeFilter,
  limit,
  results,
  onChangeExactOnly,
  onOpenArchetype,
}: {
  query: string;
  exactOnly: boolean;
  activeTypeFilter: string;
  limit: number;
  results: ReturnType<typeof useSearchResults>;
  onChangeExactOnly: (exact: boolean) => void;
  onOpenArchetype: SearchResultsViewProps['onOpenArchetype'];
}) {
  const { liveMatches } = results;
  const facets = useSearchFacets({
    query,
    exactOnly,
    collapseGroups: results.collapseGroups,
    activeTypeFilter,
    liveMatches,
    filteredLiveMatches: results.filteredLiveMatches,
    enabled: !results.searchLoading && !results.livePending && !results.searchError && liveMatches.length > 0,
  });
  const effectiveFilteredMatches = facets.filteredMatches ?? results.filteredLiveMatches;
  const effectivePaginatedMatches = effectiveFilteredMatches.slice(0, limit);
  const facetFiltersNode = (
    <SearchFacetFilters
      target={facets.target}
      facets={facets.facets}
      countsTruncated={facets.countsTruncated}
      unavailableShards={facets.unavailableShards}
      facetsStale={facets.facetsStale}
      selectedFilters={facets.selectedFilters}
      loadingFiltered={facets.loadingFiltered}
      filteredDegraded={facets.filteredDegraded}
      filterError={facets.filterError}
      onToggleFilter={facets.toggleFilter}
      onClearFilters={facets.clearFilters}
    />
  );

  return (
    <SearchDirectoryMatchesSection
      query={query}
      liveMatches={liveMatches}
      filteredLiveMatches={effectiveFilteredMatches}
      paginatedLiveMatches={effectivePaginatedMatches}
      totalDirectoryMatches={facets.filteredMatches ? effectiveFilteredMatches.length : liveMatches.length}
      matchTypeBuckets={results.matchTypeBuckets}
      activeTypeFilter={activeTypeFilter}
      sortOrder={results.sortOrder}
      onChangeSortOrder={results.setSortOrder}
      exactOnly={exactOnly}
      onSelectTypeFilter={(nextFilter) => {
        if (nextFilter === 'all' || nextFilter !== activeTypeFilter) facets.clearFilters();
        results.setActiveTypeFilter(nextFilter);
      }}
      onClearFilters={() => {
        results.setActiveTypeFilter('all');
        onChangeExactOnly(false);
        facets.clearFilters();
      }}
      onShowMore={results.showMoreMatches}
      onExpandCollapsedGroups={results.collapseGroups ? results.onExpandCollapsedGroups : undefined}
      onOpenArchetype={onOpenArchetype}
      facetFilters={facetFiltersNode}
      progressive={results.progressive}
      newMatchCount={results.newMatchCount}
      onUpdate={results.applyRanking}
      disableTopHighlight={Boolean(facets.filteredMatches)}
      emptyFilteredMessage={
        facets.filteredMatches && effectiveFilteredMatches.length === 0
          ? 'No matching records for these filters.'
          : undefined
      }
      onClearFacetFilters={facets.hasActiveFilters ? facets.clearFilters : undefined}
    />
  );
}

export function SearchResultsView({
  query,
  submitted,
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
    submitted,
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
    activeTypeFilter,
  } = results;

  function toggleTracer() {
    if (showTracer) clearTracerUrlState();
    setShowTracer(!showTracer);
  }

  const prioritizeTopics = matchingTopics.length > 0 && trimmedQuery.split(/\s+/).length >= 2;
  // A record type filter covers records only, so topics and dashboards step aside
  const showDashboards =
    trimmedQuery !== '' &&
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

      <div className={trimmedQuery ? 'min-h-screen' : undefined}>
      {!results.collapseGroups && (
        <Button className="mb-4" variant="secondary" size="compact" onClick={results.onResetCollapsedGroups}>
          Group related editions
        </Button>
      )}
      <SearchResultsNotices
        livePending={results.livePending}
        degraded={results.degraded}
        unfinishedTables={results.unfinishedTables}
        correction={results.correction}
        fallbackNotice={results.fallbackNotice ?? null}
        intentNote={results.intentNote ?? null}
        hasResults={results.hasResults}
        trimmedQuery={trimmedQuery}
        onSearchOriginal={results.searchOriginalQuery}
        onSearchWithoutQuotes={onSubmitSearch}
        onRetry={results.retrySearch}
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

      {!trimmedQuery && <SearchStart dashboardCount={insights.length} />}

      {!searchError && activeTypeFilter === 'all' && (
        <NameAnswerCards answers={results.nameAnswers} query={trimmedQuery} />
      )}

      {prioritizeTopics && dashboardsSection}

      {!searchError && liveMatches.length > 0 && (
        <SearchMatchesWithFacets
          query={trimmedQuery}
          exactOnly={exactOnly}
          activeTypeFilter={activeTypeFilter}
          limit={limit}
          results={results}
          onChangeExactOnly={onChangeExactOnly}
          onOpenArchetype={onOpenArchetype}
        />
      )}

      {!prioritizeTopics && dashboardsSection}

      {!searchLoading && !searchError && !isTooShort && (guidanceMessage || !results.hasResults) && (
        <SearchEmptyOrGuidanceCard
          degraded={results.degraded}
          guidanceMessage={guidanceMessage}
          suggestedExamples={results.suggestedExamples}
          trimmedQuery={trimmedQuery}
          onSubmitSearch={onSubmitSearch}
          onRetry={results.retrySearch}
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
        askAi={aiQuestionsOfDashboard(matchingInsights[0]?.id)}
        askAiIntro={aiIntroOfDashboard(matchingInsights[0]?.id)}
        className="mt-10"
        questions={buildSearchNextQuestions(
          matchingTopics,
          trimmedQuery ? matchingInsights : []
        )}
      />
      </main>
    </div>
  );
}

function SearchEmptyOrGuidanceCard({
  degraded,
  guidanceMessage,
  suggestedExamples,
  trimmedQuery,
  onSubmitSearch,
  onRetry,
  correctedSearch,
}: {
  degraded: boolean;
  guidanceMessage?: string | null;
  suggestedExamples: string[];
  trimmedQuery: string;
  onSubmitSearch: (q: string) => void;
  onRetry: () => void;
  /** The way back when the reader asked for their own spelling and it found nothing. */
  correctedSearch: { label: string; onSelect: () => void } | null;
}) {
  const unquoted = hasQuotedPhrase(trimmedQuery) ? stripAllQuotes(trimmedQuery) : '';
  return (
    <Card as="section" className="mx-auto p-8 text-center max-w-2xl">
      <h2 className="font-editorial font-normal text-2xl text-ink">
        {guidanceMessage ? 'Try a supported search' : 'Try another search'}
      </h2>
      <p className="mt-2 text-sm text-ink-secondary">
        <GlossaryText
          text={
            guidanceMessage ??
            (degraded
              ? 'Some sources could not finish the search. Try again, or remove extra words or quotation marks.'
              : `${SEARCH_COVERAGE_NOTE} If yours should be here, check the spelling, or try one of the examples below.`)
          }
        />
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {unquoted && (
          <Button variant="primary" onClick={() => onSubmitSearch(unquoted)}>
            <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Search without quotes</span>
          </Button>
        )}
        {degraded && !guidanceMessage && (
          <Button variant={unquoted ? 'secondary' : 'primary'} onClick={onRetry}>
            <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Try again</span>
          </Button>
        )}
        {correctedSearch && (
          <Button variant={degraded || unquoted ? 'secondary' : 'primary'} onClick={correctedSearch.onSelect}>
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
