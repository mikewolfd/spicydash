import { ArrowRight } from 'lucide-react';
import type { CrsTopicsIndexPayload } from '../../types/entities';
import { formatOrdinal } from '../../utils/civicPrimitives';
import { computeBarDomain, SignedBar } from '../blocks/charts/SignedBar';
import { AsyncState } from '../ui/AsyncState';

interface HomeTopicsSectionProps {
  topicsIndex: CrsTopicsIndexPayload | null;
  loading: boolean;
  error?: string | null;
  onRetry?: () => void;
}

export function HomeTopicsSection({
  topicsIndex,
  loading,
  error,
  onRetry,
}: HomeTopicsSectionProps) {
  const topTopics = topicsIndex?.topCurrentCongress ?? [];
  const billDomain = computeBarDomain(topTopics.map((t) => t.currentCongressBills));

  return (
    <section
      id="home-policy-topics"
      aria-labelledby="home-topics-heading"
      className="mt-12 sm:mt-14 border-t border-line pt-8 sm:pt-10 min-h-48"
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
              ? `The ${topTopics.length} official subject areas with the most bills in the ${formatOrdinal(topicsIndex.currentCongress)} Congress (${topicsIndex.updatedDate}).`
              : 'The official subject areas with the most bills in the current Congress.'}
          </p>
        </div>
        <a
          href="#/topics"
          className="inline-flex min-h-11 sm:min-h-9 shrink-0 items-center gap-1 text-sm font-semibold text-link hover:underline underline-offset-2"
        >
          <span>{topicsIndex ? `All ${topicsIndex.topics.length} topics` : 'All topics'}</span>
          <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </a>
      </div>

      {loading && topTopics.length === 0 ? (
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
      ) : topTopics.length > 0 ? (
        <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {topTopics.map((topic) => (
            <li key={topic.slug} className="min-w-0">
              <a
                href={`#/topic/${encodeURIComponent(topic.slug)}`}
                data-home-topic-card="true"
                className="group flex h-full flex-col justify-between rounded-lg border border-line bg-card p-4 transition-colors hover:border-accent-line hover:bg-subtle"
              >
                <div className="text-base font-semibold text-ink group-hover:text-link group-hover:underline underline-offset-2 leading-snug">
                  {topic.name}
                </div>
                <SignedBar
                  value={topic.currentCongressBills}
                  domain={billDomain}
                  color="var(--color-chart-1)"
                  height={8}
                  className="mt-3 block h-1.5 w-full"
                />
                <div className="mt-2 flex items-center justify-between gap-2 text-xs text-ink-secondary tabular-nums">
                  <span>
                    {topic.currentCongressBills.toLocaleString('en-US')} bills in the{' '}
                    {formatOrdinal(topic.currentCongress)} Congress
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
      ) : (
        <AsyncState
          kind="failed"
          subject="policy areas"
          title="Policy areas are temporarily unavailable"
          detail={error ?? undefined}
          onRetry={onRetry}
          retryLabel="Retry policy areas"
        />
      )}
    </section>
  );
}
