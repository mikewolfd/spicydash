import { useMemo } from 'react';
import { getStableDashboardTitle } from '../../data/dashboardDirectory';
import type { FeedStream } from '../../types/navigation';
import type {
  InsightDashboard,
  LiveActivityFeedPayload,
} from '../../types/entities';
import { formatReadableDate } from '../../utils/homepageFormatting';
import { ActionDestination } from '../ActionDestination';
import { LiveErrorPanel } from '../blocks/LiveErrorPanel';
import { FilterChip } from '../ui/FilterChip';
import { HomeActivityRow } from './HomeActivityRow';

const STREAM_FILTERS: { key: FeedStream; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'legislation', label: 'Legislation' },
  { key: 'rulemaking', label: 'Executive & Rules' },
  { key: 'courts', label: 'Courts' },
  { key: 'money', label: 'Money' },
  { key: 'oversight', label: 'Oversight' },
];

const STREAM_FALLBACK_DASHBOARD_ID: Partial<Record<FeedStream, string>> = {
  legislation: 'insight-bill-diffs',
  rulemaking: 'insight-rulemaking',
  courts: 'insight-judiciary-precedent',
  money: 'insight-money-influence',
  oversight: 'insight-gao-oversight',
};

interface HomeActivityFeedSectionProps {
  insights: InsightDashboard[];
  activityFeed: LiveActivityFeedPayload | null;
  activityLoading: boolean;
  activityError: string | null;
  onRetryActivity: () => void;
  activeStream: FeedStream;
  onChangeStream: (stream: FeedStream) => void;
  showAllFeed: boolean;
  onChangeShowAllFeed: (show: boolean) => void;
}

export function HomeActivityFeedSection({
  insights,
  activityFeed,
  activityLoading,
  activityError,
  onRetryActivity,
  activeStream,
  onChangeStream,
  showAllFeed,
  onChangeShowAllFeed,
}: HomeActivityFeedSectionProps) {
  const insightsById = useMemo(
    () => new Map(insights.map((ins) => [ins.id, ins])),
    [insights]
  );

  const activityItems = activityFeed?.items ?? [];

  const filteredFeed = useMemo(() => {
    if (activeStream === 'all') return activityItems;
    return activityItems.filter((item) => item.stream === activeStream);
  }, [activityItems, activeStream]);

  const visibleFeed = showAllFeed ? filteredFeed : filteredFeed.slice(0, 8);
  const fallbackId = STREAM_FALLBACK_DASHBOARD_ID[activeStream];
  const fallbackInsight = fallbackId ? insightsById.get(fallbackId) : undefined;
  const fallbackTitle = fallbackId
    ? getStableDashboardTitle(fallbackId, fallbackInsight?.title ?? '')
    : undefined;

  return (
    <section
      id="recent-activity"
      aria-labelledby="activity-feed-heading"
      className="scroll-mt-24 mt-12 sm:mt-14 border-t border-[#dfe5dc] pt-8 sm:pt-10"
    >
      <div className="mb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div className="max-w-2xl">
          <h2
            id="activity-feed-heading"
            className="font-editorial font-normal text-2xl sm:text-3xl text-[#1a211d]"
          >
            Recent activity
          </h2>
          <p className="mt-1 text-sm text-[#4f6055]">
            {activityFeed?.sampledScopeNote
              ? activityFeed.sampledScopeNote
              : 'Latest dated orders, policy statements, rules, court filings, disclosures, and oversight reports from sampled federal sources.'}
          </p>
        </div>
        <span className="min-w-0 font-mono text-xs text-muted tabular-nums">
          {activityLoading && !activityFeed
            ? 'Loading...'
            : activityFeed
              ? activityFeed.windowStart && activityFeed.windowEnd
                ? `${formatReadableDate(activityFeed.windowStart)} – ${formatReadableDate(activityFeed.windowEnd)} · ${visibleFeed.length} shown`
                : `${visibleFeed.length} recent ${
                    visibleFeed.length === 1 ? 'item' : 'items'
                  } shown`
              : ''}
        </span>
      </div>

      {activityFeed && activityItems.length > 0 && (
        <div className="mb-4">
          <div className="flex sm:hidden items-center gap-2">
            <label
              htmlFor="activity-category-select"
              className="text-xs font-semibold text-[#3a4a40] shrink-0"
            >
              Category
            </label>
            <select
              id="activity-category-select"
              value={activeStream}
              onChange={(e) => {
                onChangeStream(e.target.value as FeedStream);
                onChangeShowAllFeed(false);
              }}
              className="min-h-[42px] flex-1 min-w-0 rounded-md border border-input-border bg-white px-3 py-2 text-sm font-medium text-[#1a211d] focus:border-[#245c3a] focus:outline-none focus:ring-2 focus:ring-[#245c3a]/20"
            >
              {STREAM_FILTERS.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
            </select>
            {activeStream !== 'all' && (
              <button
                type="button"
                onClick={() => {
                  onChangeStream('all');
                  onChangeShowAllFeed(false);
                }}
                className="shrink-0 rounded-md border border-[#dfe5dc] bg-white px-2.5 py-2 text-xs font-semibold text-[#245c3a] hover:border-[#245c3a] cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>

          <div className="hidden sm:flex flex-wrap items-center gap-1.5">
            <div
              role="group"
              aria-label="Filter recent activity by category"
              className="flex flex-wrap items-center gap-1.5"
            >
              {STREAM_FILTERS.map((f) => (
                <FilterChip
                  key={f.key}
                  label={f.label}
                  selected={activeStream === f.key}
                  onClick={() => {
                    onChangeStream(f.key);
                    onChangeShowAllFeed(false);
                  }}
                  className="px-3"
                />
              ))}
            </div>
            {activeStream !== 'all' && (
              <button
                type="button"
                onClick={() => {
                  onChangeStream('all');
                  onChangeShowAllFeed(false);
                }}
                className="ml-1 text-xs font-semibold text-[#245c3a] hover:underline rounded-sm px-1.5 py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      )}

      {activityLoading && !activityFeed ? (
        <div
          aria-label="Loading recent activity"
          className="divide-y divide-[#e4eae1] border-t border-b border-[#dfe5dc]"
        >
          {Array.from({ length: 5 }).map((_, idx) => (
            <div
              key={`feed-skeleton-${idx}`}
              className="py-4 flex flex-col sm:flex-row gap-3 sm:gap-6 animate-pulse"
            >
              <div className="sm:w-36 shrink-0 space-y-1.5">
                <div className="h-3.5 w-24 rounded bg-[#e8ede6]" />
                <div className="h-3 w-20 rounded bg-[#f1f4ef]" />
              </div>
              <div className="flex-1 space-y-2">
                <div className="h-5 w-3/4 rounded bg-[#e8ede6]" />
                <div className="h-3.5 w-1/2 rounded bg-[#f1f4ef]" />
              </div>
            </div>
          ))}
        </div>
      ) : activityError && !activityFeed ? (
        <LiveErrorPanel
          title="Recent activity is temporarily unavailable"
          detail={activityError}
          onRetry={onRetryActivity}
          retryLabel="Retry activity"
        />
      ) : visibleFeed.length === 0 ? (
        <div className="border-t border-b border-[#dfe5dc] py-8 text-sm text-[#4f6055] flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <p>
              No sampled records in this category fall within the recent
              activity window
              {activityFeed?.windowStart && activityFeed?.windowEnd
                ? ` (${formatReadableDate(activityFeed.windowStart)} – ${formatReadableDate(activityFeed.windowEnd)})`
                : ''}
              .
            </p>
            {fallbackId && fallbackTitle && (
              <p className="text-xs text-[#596a5f]">
                Explore related records in{' '}
                <ActionDestination
                  destination={{ kind: 'dashboard', insightId: fallbackId }}
                  text={fallbackTitle}
                  accent
                  className="font-semibold"
                />
                .
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onChangeStream('all')}
            className="text-xs font-semibold text-[#245c3a] underline decoration-[#245c3a]/40 underline-offset-2 hover:decoration-[#245c3a] cursor-pointer"
          >
            Reset filter
          </button>
        </div>
      ) : (
        <ol className="divide-y divide-[#e4eae1] border-t border-b border-[#dfe5dc]">
          {visibleFeed.map((item, idx) => (
            <HomeActivityRow
              key={`${item.id}-${idx}`}
              item={item}
              insightsById={insightsById}
            />
          ))}
        </ol>
      )}

      {filteredFeed.length > 8 && (
        <div className="mt-4 flex justify-start">
          <button
            type="button"
            onClick={() => onChangeShowAllFeed(!showAllFeed)}
            className="inline-flex items-center gap-1.5 rounded-md border border-input-border bg-white px-4 py-2 text-xs font-semibold text-[#1a211d] transition-colors hover:border-[#245c3a] hover:text-[#245c3a] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] cursor-pointer"
          >
            <span>
              {showAllFeed ? 'Show fewer items' : 'Show more recent items'}
            </span>
          </button>
        </div>
      )}
    </section>
  );
}
