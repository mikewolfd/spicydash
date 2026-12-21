import { useMemo } from 'react';
import { ArrowRight } from 'lucide-react';
import type { EntityArchetypeId, FeedStream } from '../types/navigation';
import type {
  InsightDashboard,
  LiveActivityFeedPayload,
  NextQuestionLink,
  TopicLens,
} from '../types/entities';
import { formatReadableDate } from '../utils/homepageFormatting';
import { HomeActivityRow } from './home/HomeActivityRow';
import { SearchBar } from './SearchBar';
import { AsyncState } from './ui/AsyncState';
import { Breadcrumb } from './ui/Breadcrumb';
import { NextQuestions } from './ui/NextQuestions';

const STREAM_LABELS: { key: FeedStream; label: string }[] = [
  { key: 'all', label: 'All activity' },
  { key: 'legislation', label: 'Legislation' },
  { key: 'rulemaking', label: 'Rules & orders' },
  { key: 'courts', label: 'Courts' },
  { key: 'money', label: 'Money & lobbying' },
  { key: 'oversight', label: 'Oversight' },
];

const ACTIVITY_NEXT_QUESTIONS: NextQuestionLink[] = [
  {
    question: 'Which federal rules are currently under review?',
    href: '#/dashboard/federal-rulemaking',
    hint: 'Track pending and concluded regulatory reviews and meetings.',
  },
  {
    question: 'Which policy areas have the most bills this Congress?',
    href: '#/topics',
    hint: 'Browse all 32 official CRS policy areas.',
  },
  {
    question: 'What dashboards cover courts, Congress, and spending?',
    href: '#/dashboards',
    hint: 'See all 26 research dashboards organized by topic.',
  },
];

interface ActivityPageViewProps {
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
  topics: TopicLens[];
  activityFeed: LiveActivityFeedPayload | null;
  activityLoading: boolean;
  activitySlow?: boolean;
  activityError: string | null;
  activityRetryable?: boolean;
  onRetryActivity: () => void;
  activeStream: FeedStream;
  onChangeStream: (stream: FeedStream) => void;
}

export function ActivityPageView({
  queryInput,
  onQueryChange,
  onSubmitSearch,
  onGoHome,
  onOpenInsight,
  onOpenTopic,
  onOpenArchetype,
  insights,
  topics,
  activityFeed,
  activityLoading,
  activitySlow = false,
  activityError,
  activityRetryable = true,
  onRetryActivity,
  activeStream,
  onChangeStream,
}: ActivityPageViewProps) {
  const items = activityFeed?.items ?? [];

  const streamCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of items) {
      counts[item.stream] = (counts[item.stream] ?? 0) + 1;
    }
    return counts;
  }, [items]);

  const maxStreamCount = Math.max(1, ...Object.values(streamCounts));

  const filtered = useMemo(() => {
    if (activeStream === 'all') return items;
    return items.filter((item) => item.stream === activeStream);
  }, [items, activeStream]);

  const insightsById = useMemo(
    () => new Map(insights.map((ins) => [ins.id, ins])),
    [insights]
  );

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
              { label: 'Recent activity' },
            ]}
            className="mb-3"
          />
          <h1 className="font-editorial font-normal text-2xl sm:text-3xl text-ink">
            Recent activity
          </h1>
          <p className="mt-2 max-w-3xl text-sm sm:text-base text-ink-secondary leading-relaxed">
            {activityFeed?.sampledScopeNote ||
              'Latest dated executive orders, policy statements, rules, court filings, financial disclosures, and watchdog reports across sampled federal sources.'}
          </p>
        </div>

        {activityLoading && !activityFeed && (
          <div className="min-h-80">
            <AsyncState
              kind={activitySlow ? 'slow' : 'loading'}
              subject="recent federal activity"
              variant="list"
              rows={6}
            />
          </div>
        )}

        {activityError && !activityFeed && (
          <AsyncState
            kind="failed"
            subject="recent activity"
            title="Could not load recent activity"
            detail={activityError}
            retryable={activityRetryable}
            onRetry={onRetryActivity}
          />
        )}

        {activityFeed && (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <dl className="lg:col-span-5 grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-line bg-card px-4 py-3">
                  <dt className="text-xs font-medium text-ink-secondary">Items shown</dt>
                  <dd className="mt-0.5 text-xl font-semibold text-ink tabular-nums">
                    {items.length}
                  </dd>
                </div>
                <div className="rounded-lg border border-line bg-card px-4 py-3">
                  <dt className="text-xs font-medium text-ink-secondary">Latest date</dt>
                  <dd className="mt-0.5 text-base font-semibold text-ink">
                    {activityFeed.windowEnd
                      ? formatReadableDate(activityFeed.windowEnd)
                      : 'Latest release'}
                  </dd>
                </div>
                <div className="col-span-2 rounded-lg border border-line bg-card px-4 py-3">
                  <dt className="text-xs font-medium text-ink-secondary">Source release</dt>
                  <dd className="mt-0.5 text-sm font-medium text-ink">
                    Release {activityFeed.releaseShortId}
                  </dd>
                </div>
              </dl>

              <section
                aria-label="Activity breakdown by stream"
                className="lg:col-span-7 rounded-lg border border-line bg-card p-4"
              >
                <h2 className="text-xs font-semibold text-ink-secondary">
                  Items by government stream
                </h2>
                <ul className="mt-3 space-y-2">
                  {STREAM_LABELS.filter((s) => s.key !== 'all').map((stream) => {
                    const count = streamCounts[stream.key] ?? 0;
                    const pct = count > 0 ? Math.max(4, Math.round((count / maxStreamCount) * 100)) : 0;
                    return (
                      <li key={stream.key} className="flex items-center gap-3">
                        <span className="w-28 shrink-0 text-xs font-medium text-ink truncate">
                          {stream.label}
                        </span>
                        <span className="h-2 flex-1 rounded-sm bg-subtle overflow-hidden">
                          <span
                            className="block h-full rounded-sm bg-link"
                            style={{ width: `${pct}%` }}
                          />
                        </span>
                        <span className="w-8 shrink-0 text-right text-xs font-semibold text-ink-secondary tabular-nums">
                          {count}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </div>

            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter activity stream">
              {STREAM_LABELS.map((stream) => {
                const active = activeStream === stream.key;
                const count =
                  stream.key === 'all' ? items.length : streamCounts[stream.key] ?? 0;
                return (
                  <button
                    key={stream.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChangeStream(stream.key)}
                    className={`inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-md border px-3 text-xs sm:text-sm font-medium cursor-pointer transition-colors ${
                      active
                        ? 'border-accent-line bg-tint text-link'
                        : 'border-line bg-card text-ink-secondary hover:border-accent-line hover:text-link'
                    }`}
                  >
                    <span>{stream.label}</span>
                    <span className="text-xs text-ink-muted tabular-nums">({count})</span>
                  </button>
                );
              })}
            </div>

            {filtered.length === 0 ? (
              <p className="rounded-lg border border-line bg-card p-6 text-sm text-ink-secondary">
                No recent items matched this stream in the current release.
              </p>
            ) : (
              <ol className="divide-y divide-line border-t border-b border-line bg-card rounded-lg overflow-hidden">
                {filtered.map((item) => (
                  <HomeActivityRow
                    key={item.id}
                    item={item}
                    insightsById={insightsById}
                  />
                ))}
              </ol>
            )}
          </>
        )}

        <NextQuestions questions={ACTIVITY_NEXT_QUESTIONS} />
      </main>
    </div>
  );
}
