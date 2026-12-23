import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { CrsTopicsIndexPayload, CrsTopicSummary, NextQuestionLink } from '../types/entities';
import { formatOrdinal } from '../utils/civicPrimitives';
import { formatReadableDate } from '../utils/homepageFormatting';
import { withGeneralQuestions } from '../utils/pageNextQuestions';
import { PageToolbar, type PageSearchProps } from './PageToolbar';
import { AsyncState } from './ui/AsyncState';
import { Breadcrumb } from './ui/Breadcrumb';
import { NextQuestions } from './ui/NextQuestions';

const TOPICS_SOURCE = 'Source: Congress.gov bill records';

interface TopicsIndexViewProps extends PageSearchProps {
  onGoHome: () => void;
  topicsIndex: CrsTopicsIndexPayload | null;
  topicsLoading: boolean;
  topicsError: string | null;
  onRetryTopics: () => void;
}

function pluralizeBills(count: number): string {
  return `${count.toLocaleString('en-US')} ${count === 1 ? 'bill' : 'bills'}`;
}

export function TopicsIndexView({
  onGoHome,
  topicsIndex,
  topicsLoading,
  topicsError,
  onRetryTopics,
  ...search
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
    () =>
      [...(topicsIndex?.topics ?? [])]
        .sort((a, b) => b.currentCongressBills - a.currentCongressBills)
        .slice(0, 10),
    [topicsIndex]
  );
  const maxCurrent = Math.max(
    1,
    ...chartTopics.map((t) => t.currentCongressBills)
  );

  const leader = topicsIndex?.topCurrentCongress[0];
  const ownQuestions: NextQuestionLink[] = [
    ...(leader
      ? [
          {
            question: `What is happening in ${leader.name} this Congress?`,
            href: `#/topic/${encodeURIComponent(leader.slug)}`,
            hint: 'See bill trends, busiest committees, sponsors, and linked rules.',
          },
        ]
      : []),
    {
      question: 'How do agencies sort their work into topics?',
      href: '#/dashboard/policy-topic-vocabularies',
      hint: 'Compare the official subject lists behind these topics.',
    },
  ];

  return (
    <div className="pb-16">
      <PageToolbar search={search} relatedLink={{ label: 'All dashboards', href: '#/dashboards' }} />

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
            The Congressional Research Service assigns bills one main policy area each. Open a topic
            for its bill trends, busiest committees, top sponsors, agencies and lobbying.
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
            <TopicsLead topicsIndex={topicsIndex} />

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

        <NextQuestions questions={withGeneralQuestions(ownQuestions, '#/topics')} />
      </main>
    </div>
  );
}

/** The main finding in words, computed from the counts below it. */
function TopicsLead({ topicsIndex }: { topicsIndex: CrsTopicsIndexPayload }) {
  const [first, second] = topicsIndex.topCurrentCongress;
  const congress = formatOrdinal(topicsIndex.currentCongress);
  return (
    <div className="max-w-3xl space-y-2">
      {first && (
        <p className="text-base sm:text-lg text-ink leading-relaxed">
          {first.name} has the most bills in the {congress} Congress so far,{' '}
          {first.currentCongressBills.toLocaleString('en-US')}
          {second
            ? `, followed by ${second.name} with ${second.currentCongressBills.toLocaleString('en-US')}`
            : ''}
          .
        </p>
      )}
      <p className="text-xs text-ink-secondary leading-relaxed">
        {topicsIndex.totalLabeledInScheme.toLocaleString('en-US')} bills have a policy area. Counts
        for the {congress} Congress can still rise: new bills arrive, and some do not have a policy
        area yet.
      </p>
    </div>
  );
}

function describeCurrentBills(topic: CrsTopicSummary): string {
  const congress = formatOrdinal(topic.currentCongress);
  if (topic.currentCongressBills === 0) return `No bills in the ${congress} Congress so far`;
  const soFar = `${pluralizeBills(topic.currentCongressBills)} in the ${congress} Congress so far`;
  return topic.priorCongressBills > 0
    ? `${soFar}, ${topic.priorCongressBills.toLocaleString('en-US')} in all of the ${formatOrdinal(topic.priorCongress)}`
    : soFar;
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
          All {topicsIndex.topics.length} policy areas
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
            className={`min-h-11 sm:min-h-9 px-3 text-xs font-semibold rounded-sm cursor-pointer transition-colors ${
              sortMode === 'current'
                ? 'bg-tint text-link'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            Most bills now
          </button>
          <button
            type="button"
            aria-pressed={sortMode === 'alpha'}
            onClick={() => onSortModeChange('alpha')}
            className={`min-h-11 sm:min-h-9 px-3 text-xs font-semibold rounded-sm cursor-pointer transition-colors ${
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
        {sortedTopics.map((topic) => (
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
                    {describeCurrentBills(topic)}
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
        ))}
      </ul>

      {topicsIndex.excludedNonSchemeLabels.length > 0 && (
        <p className="pt-2 text-xs text-ink-secondary">
          Older bills also carry labels that are no longer policy areas (
          {topicsIndex.excludedNonSchemeLabels
            .map((l) => `${l.name}: ${pluralizeBills(l.totalBills)}`)
            .join(', ')}
          ). They have no topic page, but Search finds them.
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
          Policy areas with the most bills, {formatOrdinal(topicsIndex.currentCongress)} Congress so far
        </h2>
        <span className="text-xs text-ink-secondary">
          {TOPICS_SOURCE}
          {topicsIndex.updatedDate && ` · Updated ${formatReadableDate(topicsIndex.updatedDate)}`}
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
                className="group flex min-h-11 sm:min-h-6 flex-wrap items-center content-center justify-between gap-x-3 sm:flex-nowrap sm:gap-4 rounded-sm py-1 hover:bg-subtle px-1 -mx-1"
              >
                <span className="min-w-0 flex-1 sm:w-56 sm:flex-none text-sm font-medium text-ink group-hover:text-link group-hover:underline sm:truncate">
                  {topic.name}
                </span>
                <span
                  aria-hidden="true"
                  data-topic-bar="true"
                  className="order-last sm:order-none block w-full sm:w-auto sm:flex-1 h-1.5 sm:h-2.5 mt-1 sm:mt-0 rounded-sm bg-subtle overflow-hidden"
                >
                  <span
                    className="block h-full rounded-sm bg-link"
                    style={{ width: `${pct}%` }}
                  />
                </span>
                <span className="w-20 shrink-0 text-right text-xs font-semibold text-ink-secondary tabular-nums whitespace-nowrap">
                  {pluralizeBills(topic.currentCongressBills)}
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
