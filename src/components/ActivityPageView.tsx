import { useMemo } from 'react';
import { getStableDashboardTitle } from '../data/dashboardDirectory';
import type { FeedStream } from '../types/navigation';
import type { LiveActivityFeedPayload, LiveActivityItem } from '../types/entities';
import { formatReadableDate } from '../utils/homepageFormatting';
import { buildActivityNextQuestions } from '../utils/pageNextQuestions';
import { HomeActivityRow } from './home/HomeActivityRow';
import { PageToolbar, type PageSearchProps } from './PageToolbar';
import { AsyncState } from './ui/AsyncState';
import { Breadcrumb } from './ui/Breadcrumb';
import { NextQuestions } from './ui/NextQuestions';
import { GlossaryText } from './ui/TermDef';

const STREAMS: { key: FeedStream; label: string; noun: string; dashboardId?: string }[] = [
  { key: 'all', label: 'All activity', noun: 'federal record' },
  { key: 'legislation', label: 'Legislation', noun: 'legislative record', dashboardId: 'bill-version-changes' },
  { key: 'rulemaking', label: 'Rules & orders', noun: 'rule or order', dashboardId: 'federal-rulemaking' },
  { key: 'courts', label: 'Courts', noun: 'court record', dashboardId: 'supreme-court-cases' },
  { key: 'money', label: 'Money & lobbying', noun: 'money or lobbying record', dashboardId: 'lobbying-and-outside-spending' },
  { key: 'oversight', label: 'Oversight', noun: 'oversight record', dashboardId: 'gao-recommendations' },
];

const RECORD_NOUNS: Record<string, string> = {
  oira_reviews: 'White House rule review',
  fcc_filings: 'FCC filing',
  executive_order_observations: 'executive order',
  administration_policy_statements: 'White House statement on a bill',
  court_dockets: 'federal court case',
  scdb_cases: 'Supreme Court decision',
  senate_disclosure_transactions: 'Senate financial disclosure',
  fec_legal_matters: 'election law case',
  fara_foreign_principals: 'foreign agent registration',
  gao_recommendations: 'GAO report',
  house_activity_reports: 'committee report',
};

const LEAD_SENTENCE_COUNT = 3;

function getRecordNoun(item: LiveActivityItem): string {
  return (
    RECORD_NOUNS[item.ddkTable] ??
    STREAMS.find((s) => s.key === item.stream)?.noun ??
    'federal record'
  );
}

/** One plain sentence for the newest item of each kind of record, newest first. */
function buildLeadSentences(items: LiveActivityItem[]): string[] {
  const newestByNoun = new Map<string, LiveActivityItem>();
  for (const item of [...items].sort((a, b) => b.date.localeCompare(a.date))) {
    const noun = getRecordNoun(item);
    if (item.date && !newestByNoun.has(noun)) newestByNoun.set(noun, item);
  }
  return [...newestByNoun]
    .slice(0, LEAD_SENTENCE_COUNT)
    .map(([noun, item]) => `The newest ${noun} here is “${item.title}”, dated ${formatReadableDate(item.date)}.`);
}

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

        <NextQuestions questions={buildActivityNextQuestions(items)} />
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
  const sentences = buildLeadSentences(items);
  const dates = items.map((item) => item.date).filter(Boolean).sort();
  const oldest = dates[0];
  const newest = dates[dates.length - 1];
  return (
    <section aria-label="What is new" className="max-w-3xl space-y-2">
      {sentences.map((sentence) => (
        <p key={sentence} className="text-sm sm:text-base text-ink leading-relaxed">
          <GlossaryText text={sentence} />
        </p>
      ))}
      <p className="text-xs text-ink-secondary leading-relaxed">
        {newest && oldest !== newest
          ? `Records below are dated ${formatReadableDate(oldest)} to ${formatReadableDate(newest)}. Each source publishes on its own schedule, so dates can be months apart. `
          : ''}
        <GlossaryText
          text={feed.sampledScopeNote || 'A selection of the latest records from federal sources, not all of them.'}
        />
      </p>
    </section>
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
  return (
    <ol
      aria-label="Recent records"
      className="divide-y divide-line border-t border-b border-line bg-card rounded-lg overflow-hidden"
    >
      {items.map((item) => (
        <HomeActivityRow key={item.id} item={item} insightsById={insightsById} />
      ))}
    </ol>
  );
}
