import { ArrowRight } from 'lucide-react';
import type { CrsTopicsIndexPayload } from '../../types/entities';
import { formatCongressFilter, formatOrdinal } from '../../utils/civicPrimitives';
import { AsyncState } from '../ui/AsyncState';

interface HomeTopicsSectionProps {
  topicsIndex: CrsTopicsIndexPayload | null;
  loading: boolean;
  error: string | null;
  onRetry?: () => void;
}

export function HomeTopicsSection({
  topicsIndex,
  loading,
  error,
  onRetry,
}: HomeTopicsSectionProps) {
  const topSix = topicsIndex?.topCurrentCongress ?? [];

  return (
    <section
      id="home-policy-topics"
      aria-labelledby="home-topics-heading"
      className="mt-6 sm:mt-8 border-t border-line pt-6 sm:pt-7 min-h-48"
    >
      <div className="mb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div className="max-w-2xl">
          <h2
            id="home-topics-heading"
            className="font-editorial font-normal text-2xl sm:text-3xl text-ink"
          >
            Most active policy areas
          </h2>
          <p className="mt-1 text-sm text-ink-secondary">
            {topicsIndex
              ? `Top 6 official CRS policy areas by bill count in the ${formatCongressFilter(topicsIndex.currentCongress)} (${topicsIndex.updatedDate}).`
              : 'Top 6 official CRS policy areas by bill count in the current Congress.'}
          </p>
        </div>
        <a
          href="#/topics"
          className="inline-flex min-h-11 sm:min-h-9 shrink-0 items-center gap-1 text-sm font-semibold text-link hover:underline underline-offset-2"
        >
          <span>All {topicsIndex?.topics.length ?? 32} topics</span>
          <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </a>
      </div>

      {loading && topSix.length === 0 ? (
        <div
          role="status"
          aria-live="polite"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5"
        >
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-24 rounded-lg border border-line bg-subtle animate-pulse"
            />
          ))}
        </div>
      ) : topSix.length > 0 ? (
        <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {topSix.map((topic) => (
            <li key={topic.slug} className="min-w-0">
              <a
                href={`#/topic/${encodeURIComponent(topic.slug)}`}
                data-home-topic-card="true"
                className="group flex h-full flex-col justify-between rounded-lg border border-line bg-card p-4 transition-colors hover:border-accent-line hover:bg-subtle"
              >
                <div className="text-base font-semibold text-ink group-hover:text-link group-hover:underline underline-offset-2 leading-snug">
                  {topic.name}
                </div>
                <div className="mt-3 flex items-center justify-between gap-2 text-xs text-ink-secondary tabular-nums">
                  <span>
                    {topic.currentCongressBills.toLocaleString('en-US')} bills in{' '}
                    {formatOrdinal(topic.currentCongress)}
                  </span>
                  <span className="inline-flex items-center gap-0.5 font-semibold text-link">
                    <span>Open</span>
                    <ArrowRight
                      className="h-3 w-3 shrink-0 transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </span>
                </div>
              </a>
            </li>
          ))}
        </ul>
      ) : error ? (
        <AsyncState
          kind="failed"
          subject="policy areas"
          title="Policy areas are temporarily unavailable"
          detail={error}
          retryable={Boolean(onRetry)}
          onRetry={onRetry}
          retryLabel="Retry policy areas"
        />
      ) : (
        <p className="text-sm text-ink-secondary">
          Open{' '}
          <a href="#/topics" className="font-semibold text-link underline">
            All 32 topics
          </a>{' '}
          to browse official CRS policy areas.
        </p>
      )}
    </section>
  );
}
