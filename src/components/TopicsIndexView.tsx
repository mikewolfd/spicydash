import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { EntityArchetypeId } from '../types/navigation';
import type {
  CrsTopicsIndexPayload,
  InsightDashboard,
  NextQuestionLink,
  TopicLens,
} from '../types/entities';
import { formatCongressFilter, formatOrdinal } from '../utils/civicPrimitives';
import { SearchBar } from './SearchBar';
import { AsyncState } from './ui/AsyncState';
import { Breadcrumb } from './ui/Breadcrumb';
import { NextQuestions } from './ui/NextQuestions';

interface TopicsIndexViewProps {
  queryInput: string;
  onQueryChange: (val: string) => void;
  onSubmitSearch: (q: string) => void;
  onGoHome: () => void;
  onOpenInsight: (insight: InsightDashboard) => void;
  onOpenTopic: (topic: TopicLens) => void;
  onOpenArchetype: (
    archetype: EntityArchetypeId,
    key: string,
    displayName?: string
  ) => void;
  insights: InsightDashboard[];
  topicsIndex: CrsTopicsIndexPayload | null;
  topicsLoading: boolean;
  topicsError: string | null;
  onRetryTopics: () => void;
  topics: TopicLens[];
}

export function TopicsIndexView({
  queryInput,
  onQueryChange,
  onSubmitSearch,
  onGoHome,
  onOpenInsight,
  onOpenTopic,
  onOpenArchetype,
  insights,
  topicsIndex,
  topicsLoading,
  topicsError,
  onRetryTopics,
  topics,
}: TopicsIndexViewProps) {
  const [sortMode, setSortMode] = useState<'current' | 'alpha'>('current');

  const sortedTopics = useMemo(() => {
    const list = [...(topicsIndex?.topics ?? [])];
    if (sortMode === 'alpha') {
      list.sort((a, b) => a.name.localeCompare(b.name));
    } else {
      list.sort((a, b) => {
        if (b.currentCongressBills !== a.currentCongressBills) {
          return b.currentCongressBills - a.currentCongressBills;
        }
        return b.totalBills - a.totalBills;
      });
    }
    return list;
  }, [topicsIndex, sortMode]);

  const chartTopics = useMemo(
    () => (topicsIndex?.topics ?? []).slice(0, 10),
    [topicsIndex]
  );
  const maxCurrent = Math.max(
    1,
    ...chartTopics.map((t) => t.currentCongressBills)
  );

  const nextQuestions: NextQuestionLink[] = useMemo(() => {
    const topSlug = topicsIndex?.topCurrentCongress[0]?.slug ?? 'health';
    const topName = topicsIndex?.topCurrentCongress[0]?.name ?? 'Health';
    return [
      {
        question: `What is happening in ${topName} this Congress?`,
        href: `#/topic/${encodeURIComponent(topSlug)}`,
        hint: 'See Congress trends, busiest committees, sponsors, and linked rules.',
      },
      {
        question: 'Which dashboards track bills, rules, and lobbying?',
        href: '#/dashboards',
        hint: 'Browse all 26 research dashboards across 7 groups.',
      },
      {
        question: 'How do official policy vocabularies connect across agencies?',
        href: '#/dashboard/policy-topic-vocabularies',
        hint: 'Explore all 30 official subject schemes behind these topics.',
      },
    ];
  }, [topicsIndex]);

  return (
    <div className="pb-16">
      <div className="border-b border-line bg-subtle">
        <div className="mx-auto flex max-w-6xl flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-6 py-3">
          <div className="w-full sm:max-w-md">
            <SearchBar
              value={queryInput}
              onChange={onQueryChange}
              onSubmit={onSubmitSearch}
              onSelectInsight={onOpenInsight}
              onSelectTopic={onOpenTopic}
              onSelectArchetype={onOpenArchetype}
              insights={insights}
              topics={topics}
              variant="compact"
            />
          </div>
          <a
            href="#/dashboards"
            className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 text-sm font-semibold text-link hover:underline underline-offset-2 self-start sm:self-auto"
          >
            <span>All 26 dashboards</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </a>
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-7 space-y-8">
        <div>
          <Breadcrumb
            items={[
              { label: 'Home', href: '#/', onClick: onGoHome },
              { label: 'Topics' },
            ]}
            className="mb-3"
          />
          <h1 className="font-editorial font-normal text-2xl sm:text-3xl text-ink">
            Topics
          </h1>
          <p className="mt-2 max-w-3xl text-sm sm:text-base text-ink-secondary leading-relaxed">
            Generated directly from the{' '}
            <strong>{topicsIndex?.topics.length ?? 32} official CRS policy areas</strong> used
            to classify federal legislation. Open any topic to see bill trends by Congress,
            busiest committees, top sponsors, touching agencies, and lobbying totals before
            the underlying records.
          </p>
        </div>

        {topicsLoading && !topicsIndex && (
          <div className="min-h-80">
            <AsyncState
              kind="loading"
              subject="official CRS policy areas"
              variant="cards"
              rows={6}
            />
          </div>
        )}

        {topicsError && !topicsIndex && (
          <AsyncState
            kind="failed"
            subject="policy-area topics"
            title="Could not load policy areas"
            detail={topicsError}
            retryable
            onRetry={onRetryTopics}
          />
        )}

        {topicsIndex && (
          <>
            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-lg border border-line bg-card px-4 py-3">
                <dt className="text-xs font-medium text-ink-secondary">Official topics</dt>
                <dd className="mt-0.5 text-xl font-semibold text-ink tabular-nums">
                  {topicsIndex.topics.length}
                </dd>
              </div>
              <div className="rounded-lg border border-line bg-card px-4 py-3">
                <dt className="text-xs font-medium text-ink-secondary">Current Congress</dt>
                <dd className="mt-0.5 text-xl font-semibold text-ink tabular-nums">
                  {formatOrdinal(topicsIndex.currentCongress)}
                </dd>
              </div>
              <div className="rounded-lg border border-line bg-card px-4 py-3">
                <dt className="text-xs font-medium text-ink-secondary">Labeled bills</dt>
                <dd className="mt-0.5 text-xl font-semibold text-ink tabular-nums">
                  {topicsIndex.totalLabeledInScheme.toLocaleString('en-US')}
                </dd>
              </div>
              <div className="rounded-lg border border-line bg-card px-4 py-3">
                <dt className="text-xs font-medium text-ink-secondary">Data updated</dt>
                <dd className="mt-0.5 text-base font-semibold text-ink">
                  {topicsIndex.updatedDate}
                </dd>
              </div>
            </dl>

            <TopicsTopChart
              topicsIndex={topicsIndex}
              chartTopics={chartTopics}
              maxCurrent={maxCurrent}
            />

            <TopicsGridSection
              topicsIndex={topicsIndex}
              sortedTopics={sortedTopics}
              sortMode={sortMode}
              onSortModeChange={setSortMode}
            />
          </>
        )}

        <NextQuestions questions={nextQuestions} />
      </main>
    </div>
  );
}

function TopicsGridSection({
  topicsIndex,
  sortedTopics,
  sortMode,
  onSortModeChange,
}: {
  topicsIndex: CrsTopicsIndexPayload;
  sortedTopics: CrsTopicsIndexPayload['topics'];
  sortMode: 'current' | 'alpha';
  onSortModeChange: (mode: 'current' | 'alpha') => void;
}) {
  return (
    <section aria-labelledby="all-topics-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2
          id="all-topics-heading"
          className="font-editorial font-normal text-2xl text-ink"
        >
          All {topicsIndex.topics.length} CRS policy areas
        </h2>
        <div
          role="group"
          aria-label="Sort policy areas"
          className="inline-flex rounded-md border border-line bg-card p-0.5"
        >
          <button
            type="button"
            aria-pressed={sortMode === 'current'}
            onClick={() => onSortModeChange('current')}
            className={`min-h-9 px-3 text-xs font-semibold rounded-sm cursor-pointer transition-colors ${
              sortMode === 'current'
                ? 'bg-tint text-link'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            Most active ({formatOrdinal(topicsIndex.currentCongress)})
          </button>
          <button
            type="button"
            aria-pressed={sortMode === 'alpha'}
            onClick={() => onSortModeChange('alpha')}
            className={`min-h-9 px-3 text-xs font-semibold rounded-sm cursor-pointer transition-colors ${
              sortMode === 'alpha'
                ? 'bg-tint text-link'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            A–Z
          </button>
        </div>
      </div>

      <ul className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {sortedTopics.map((topic) => {
          const delta = topic.currentCongressBills - topic.priorCongressBills;
          return (
            <li key={topic.slug} className="min-w-0">
              <a
                href={`#/topic/${encodeURIComponent(topic.slug)}`}
                className="group flex h-full flex-col justify-between rounded-lg border border-line bg-card p-4 transition-colors hover:border-accent-line hover:bg-subtle"
              >
                <div>
                  <h3 className="text-base font-semibold text-ink group-hover:text-link group-hover:underline underline-offset-2 leading-snug">
                    {topic.name}
                  </h3>
                  <p className="mt-1.5 text-xs text-ink-secondary tabular-nums">
                    {topic.currentCongressBills > 0
                      ? `${topic.currentCongressBills.toLocaleString('en-US')} bills in ${formatCongressFilter(topic.currentCongress)}`
                      : `No bills in ${formatCongressFilter(topic.currentCongress)}`}
                    {topic.priorCongressBills > 0 && topic.currentCongressBills > 0
                      ? ` (${delta > 0 ? '+' : ''}${delta.toLocaleString('en-US')} vs. ${formatOrdinal(topic.priorCongress)})`
                      : ''}
                  </p>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2 text-xs text-ink-secondary">
                  <span className="tabular-nums">
                    {topic.totalBills.toLocaleString('en-US')} total · {topic.congressSpan}
                  </span>
                  <ArrowRight
                    className="h-3.5 w-3.5 shrink-0 text-link transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </div>
              </a>
            </li>
          );
        })}
      </ul>

      {topicsIndex.excludedNonSchemeLabels.length > 0 && (
        <p className="pt-2 text-xs text-ink-secondary">
          Note: Non-scheme historical labels (
          {topicsIndex.excludedNonSchemeLabels
            .map((l) => `${l.name}: ${l.totalBills.toLocaleString('en-US')} bills`)
            .join(', ')}
          ) remain searchable via Search without standalone topic pages.
        </p>
      )}
    </section>
  );
}

function TopicsTopChart({
  topicsIndex,
  chartTopics,
  maxCurrent,
}: {
  topicsIndex: CrsTopicsIndexPayload;
  chartTopics: CrsTopicsIndexPayload['topics'];
  maxCurrent: number;
}) {
  return (
    <section
      aria-labelledby="topics-top-chart-heading"
      className="rounded-lg border border-line bg-card p-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
        <h2
          id="topics-top-chart-heading"
          className="text-base font-semibold text-ink"
        >
          Most active policy areas in the {formatCongressFilter(topicsIndex.currentCongress)}
        </h2>
        <span className="text-xs text-ink-secondary">
          Source: congress_bills · Updated {topicsIndex.updatedDate}
        </span>
      </div>
      <ul className="mt-4 space-y-2.5">
        {chartTopics.map((topic) => {
          const pct = Math.max(
            2,
            Math.round((topic.currentCongressBills / maxCurrent) * 100)
          );
          return (
            <li key={topic.slug}>
              <a
                href={`#/topic/${encodeURIComponent(topic.slug)}`}
                className="group flex items-center justify-between gap-3 sm:gap-4 rounded-sm py-1 hover:bg-subtle px-1 -mx-1"
              >
                <span className="min-w-0 sm:w-56 sm:shrink-0 text-sm font-medium text-ink group-hover:text-link group-hover:underline truncate">
                  {topic.name}
                </span>
                <span className="hidden sm:block flex-1 h-2.5 rounded-sm bg-subtle overflow-hidden">
                  <span
                    className="block h-full rounded-sm bg-link"
                    style={{ width: `${pct}%` }}
                  />
                </span>
                <span className="w-20 shrink-0 text-right text-xs font-semibold text-ink-secondary tabular-nums whitespace-nowrap">
                  {topic.currentCongressBills.toLocaleString('en-US')} bills
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
