import { ActivityRadar } from './entities/ActivityRadar';
import { useMemo } from 'react';
import { getStableDashboardTitle } from '../data/dashboardDirectory';
import type { FeedStream } from '../types/navigation';
import type { LiveActivityFeedPayload, LiveActivityItem } from '../types/entities';
import { GENERAL_AI_QUESTIONS } from '../utils/aiQuestions';
import { formatReadableDate } from '../utils/homepageFormatting';
import { buildActivityNextQuestions } from '../utils/pageNextQuestions';
import { ActivityRow } from './ActivityRow';
import { PageToolbar, type PageSearchProps } from './PageToolbar';
import { AsyncState } from './ui/AsyncState';
import { Breadcrumb } from './ui/Breadcrumb';
import { PageContents } from './ui/PageContents';
import { NextQuestions } from './ui/NextQuestions';
import { GlossaryText } from './ui/TermDef';

const STREAMS: { key: FeedStream; label: string; dashboardId?: string }[] = [
  { key: 'all', label: 'All activity' },
  { key: 'legislation', label: 'Legislation', dashboardId: 'bill-version-changes' },
  { key: 'rulemaking', label: 'Rules & orders', dashboardId: 'federal-rulemaking' },
  { key: 'courts', label: 'Courts', dashboardId: 'supreme-court-cases' },
  { key: 'money', label: 'Money & lobbying', dashboardId: 'lobbying-and-outside-spending' },
  { key: 'oversight', label: 'Oversight', dashboardId: 'gao-recommendations' },
];

interface ActivityPageViewProps extends PageSearchProps {
  onGoHome: () => void;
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
  onGoHome,
  activityFeed,
  activityLoading,
  activitySlow = false,
  activityError,
  activityRetryable = true,
  onRetryActivity,
  activeStream,
  onChangeStream,
  ...search
}: ActivityPageViewProps) {
  const items = useMemo(() => {
    const all = activityFeed?.items ?? [];
    return activeStream === 'all' ? all : all.filter((item) => item.stream === activeStream);
  }, [activityFeed, activeStream]);

  return (
    <div className="pb-16">
      <PageToolbar
        search={search}
        relatedLink={{ label: 'All dashboards', href: '#/dashboards' }}
      />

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
            <ActivityLead feed={activityFeed} items={items} />
            {activeStream === 'all' && <PageContents />}
            {activeStream === 'all' && <ActivityRadar key={activityFeed.computedAt} snapshot={activityFeed.spikes} />}

            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter activity by kind">
              {STREAMS.map((stream) => {
                const active = activeStream === stream.key;
                return (
                  <button
                    key={stream.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChangeStream(stream.key)}
                    className={`inline-flex min-h-11 sm:min-h-9 items-center rounded-md border px-3 text-xs sm:text-sm font-medium cursor-pointer transition-colors ${
                      active
                        ? 'border-accent-line bg-tint text-link'
                        : 'border-line bg-card text-ink-secondary hover:border-accent-line hover:text-link'
                    }`}
                  >
                    {stream.label}
                  </button>
                );
              })}
            </div>

            <ActivityList items={items} activeStream={activeStream} insights={search.insights} />
          </>
        )}

        <NextQuestions askAi={GENERAL_AI_QUESTIONS} questions={buildActivityNextQuestions(items)} />
      </main>
    </div>
  );
}

function ActivityLead({
  feed,
  items,
}: {
  feed: LiveActivityFeedPayload;
  items: LiveActivityItem[];
}) {
  const dates = items.map((item) => item.date).filter(Boolean).sort();
  const oldest = dates[0];
  const newest = dates[dates.length - 1];
  return (
    <p className="max-w-prose text-sm sm:text-base text-ink-secondary leading-relaxed">
      {newest && oldest !== newest
        ? `Records below are dated ${formatReadableDate(oldest)} to ${formatReadableDate(newest)}. Each source publishes on its own schedule, so dates can be months apart. `
        : ''}
      <GlossaryText
        text={feed.sampledScopeNote || 'We’ve included the newest records from a sampling of sources, not all of them.'}
      />
    </p>
  );
}

function ActivityList({
  items,
  activeStream,
  insights,
}: {
  items: LiveActivityItem[];
  activeStream: FeedStream;
  insights: PageSearchProps['insights'];
}) {
  const insightsById = useMemo(
    () => new Map(insights.map((ins) => [ins.id, ins])),
    [insights]
  );
  if (items.length === 0) {
    const stream = STREAMS.find((s) => s.key === activeStream);
    return (
      <p className="rounded-lg border border-line bg-card p-6 text-sm text-ink-secondary">
        None of the records loaded here fall under {stream?.label ?? 'this filter'}. That does not
        mean nothing happened.
        {stream?.dashboardId && (
          <>
            {' '}
            <a
              href={`#/dashboard/${stream.dashboardId}`}
              className="font-semibold text-link underline underline-offset-2"
            >
              Open {getStableDashboardTitle(stream.dashboardId)}
            </a>
          </>
        )}
      </p>
    );
  }
  if (activeStream === 'all') {
    return STREAMS.flatMap(({ key, label }) => {
      const ofStream = items.filter((item) => item.stream === key);
      if (ofStream.length === 0) return [];
      return (
        <section key={key} aria-label={label}>
          <h2 className="mb-3 font-editorial text-xl text-ink">{label}</h2>
          <ActivityRecords label={label} items={ofStream} insightsById={insightsById} />
        </section>
      );
    });
  }
  return <ActivityRecords label="Recent records" items={items} insightsById={insightsById} />;
}

function ActivityRecords({
  label,
  items,
  insightsById,
}: {
  label: string;
  items: LiveActivityItem[];
  insightsById: Map<string, PageSearchProps['insights'][number]>;
}) {
  return (
    <ol
      aria-label={label}
      className="divide-y divide-line border-t border-b border-line bg-card rounded-lg overflow-hidden"
    >
      {items.map((item) => (
        <ActivityRow key={item.id} item={item} insightsById={insightsById} />
      ))}
    </ol>
  );
}
