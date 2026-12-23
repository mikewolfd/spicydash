import { useMemo } from 'react';
import { getStableDashboardTitle } from '../../data/dashboardDirectory';
import type { FeedStream } from '../../types/navigation';
import type {
  InsightDashboard,
  LiveActivityFeedPayload,
  LiveActivityItem,
} from '../../types/entities';
import { formatReadableDate } from '../../utils/homepageFormatting';
import { ActionDestination } from '../ActionDestination';
import { AsyncState } from '../ui/AsyncState';
import { Button } from '../ui/Button';
import { ControlRow, SelectField } from '../ui/ControlRow';
import { FilterChip } from '../ui/FilterChip';
import { GlossaryText } from '../ui/TermDef';
import { HomeActivityRow } from './HomeActivityRow';

const STREAM_FILTERS: { key: FeedStream; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'legislation', label: 'Legislation' },
  { key: 'rulemaking', label: 'Executive and rules' },
  { key: 'courts', label: 'Courts' },
  { key: 'money', label: 'Money' },
  { key: 'oversight', label: 'Oversight' },
];

const STREAM_FALLBACK_DASHBOARD_ID: Partial<Record<FeedStream, string>> = {
  legislation: 'bill-version-changes',
  rulemaking: 'federal-rulemaking',
  courts: 'supreme-court-cases',
  money: 'lobbying-and-outside-spending',
  oversight: 'gao-recommendations',
};

const PREVIEW_ROWS = 5;

/** The newest record of each source first, so one busy source does not fill the whole preview. */
function pickPreview(items: LiveActivityItem[]): LiveActivityItem[] {
  const seen = new Set<string>();
  const newestOfEach = items.filter((item) => {
    if (seen.has(item.ddkTable)) return false;
    seen.add(item.ddkTable);
    return true;
  });
  const picked = new Set(
    [...newestOfEach, ...items.filter((item) => !newestOfEach.includes(item))].slice(0, PREVIEW_ROWS)
  );
  return items.filter((item) => picked.has(item));
}

interface HomeActivityFeedSectionProps {
  insights: InsightDashboard[];
  activityFeed: LiveActivityFeedPayload | null;
  activityLoading: boolean;
  activitySlow?: boolean;
  activityError: string | null;
  activityRetryable?: boolean;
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
  activitySlow = false,
  activityError,
  activityRetryable = true,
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

  const activityItems = useMemo(() => activityFeed?.items ?? [], [activityFeed]);

  const filteredFeed = useMemo(() => {
    if (activeStream === 'all') return activityItems;
    return activityItems.filter((item) => item.stream === activeStream);
  }, [activityItems, activeStream]);

  // Offer only categories that have items, and keep a chosen one visible so it can be cleared.
  const streamFilters = useMemo(() => {
    if (!activityFeed) return STREAM_FILTERS;
    const streamsWithItems = new Set<FeedStream>(activityItems.map((item) => item.stream));
    return STREAM_FILTERS.filter(
      (f) => f.key === 'all' || f.key === activeStream || streamsWithItems.has(f.key)
    );
  }, [activityFeed, activityItems, activeStream]);

  const visibleFeed = showAllFeed ? filteredFeed : pickPreview(filteredFeed);
  const fallbackId = STREAM_FALLBACK_DASHBOARD_ID[activeStream];
  const fallbackInsight = fallbackId ? insightsById.get(fallbackId) : undefined;
  const fallbackTitle = fallbackId
    ? getStableDashboardTitle(fallbackId, fallbackInsight?.title ?? '')
    : undefined;

  return (
    <section
      id="recent-activity"
      aria-labelledby="activity-feed-heading"
      className="scroll-mt-24 mt-12 sm:mt-14 border-t border-line pt-8 sm:pt-10"
    >
      <div className="mb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div className="max-w-2xl">
          <h2
            id="activity-feed-heading"
            className="font-editorial font-normal text-2xl sm:text-3xl text-ink"
          >
            Recent activity
          </h2>
          <p className="mt-1 text-sm text-ink-secondary">
            <GlossaryText
              text={
                activityFeed?.sampledScopeNote
                  ? activityFeed.sampledScopeNote
                  : 'Latest dated orders, policy statements, rules, court filings, disclosures, and oversight reports from sampled federal sources.'
              }
            />
          </p>
        </div>
        <span className="min-w-0 text-xs text-ink-muted tabular-nums">
          {activityLoading && !activityFeed
            ? 'Loading…'
            : activityFeed
              ? activityFeed.windowStart && activityFeed.windowEnd
                ? `${formatReadableDate(activityFeed.windowStart)} – ${formatReadableDate(activityFeed.windowEnd)} · ${visibleFeed.length} shown`
                : `${visibleFeed.length} recent ${
                    visibleFeed.length === 1 ? 'item' : 'items'
                  } shown`
              : ''}
        </span>
      </div>

      {((activityFeed && activityItems.length > 0) || activityLoading) && (
        <div className="mb-4">
          <ControlRow className="sm:hidden">
            <label
              htmlFor="activity-category-select"
              className="text-xs font-semibold text-ink-secondary shrink-0"
            >
              Category
            </label>
            <SelectField
              id="activity-category-select"
              value={activeStream}
              onChange={(e) => {
                onChangeStream(e.target.value as FeedStream);
                onChangeShowAllFeed(false);
              }}
              className="flex-1 min-w-0"
            >
              {streamFilters.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
            </SelectField>
            {activeStream !== 'all' && (
              <Button
                variant="secondary"
                onClick={() => {
                  onChangeStream('all');
                  onChangeShowAllFeed(false);
                }}
              >
                Reset
              </Button>
            )}
          </ControlRow>

          <div className="hidden sm:flex flex-wrap items-center gap-1.5">
            <div
              role="group"
              aria-label="Filter recent activity by category"
              className="flex flex-wrap items-center gap-1.5"
            >
              {streamFilters.map((f) => (
                <FilterChip
                  key={f.key}
                  label={f.label}
                  selected={activeStream === f.key}
                  onClick={() => {
                    onChangeStream(f.key);
                    onChangeShowAllFeed(false);
                  }}
                />
              ))}
            </div>
            {activeStream !== 'all' && (
              <Button
                variant="ghost"
                size="compact"
                onClick={() => {
                  onChangeStream('all');
                  onChangeShowAllFeed(false);
                }}
                className="ml-1"
              >
                Reset
              </Button>
            )}
          </div>
        </div>
      )}

      {activityLoading && !activityFeed ? (
        <AsyncState
          kind={activitySlow ? 'slow' : 'loading'}
          subject="recent federal activity"
          variant="rows"
          rows={5}
        />
      ) : activityError && !activityFeed ? (
        <AsyncState
          kind="failed"
          subject="recent federal activity"
          title="Recent activity is temporarily unavailable"
          detail={activityError}
          retryable={activityRetryable}
          onRetry={onRetryActivity}
          retryLabel="Retry activity"
        />
      ) : visibleFeed.length === 0 ? (
        <div className="border-t border-b border-line py-8 text-sm text-ink-secondary flex flex-wrap items-center justify-between gap-3">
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
              <p className="text-xs text-ink-muted">
                Explore related records in{' '}
                <ActionDestination
                  destination={{ kind: 'dashboard', insightId: fallbackId }}
                  text={fallbackTitle}
                  className="font-semibold"
                />
                .
              </p>
            )}
          </div>
          <Button
            variant="secondary"
            size="compact"
            onClick={() => onChangeStream('all')}
          >
            Reset filter
          </Button>
        </div>
      ) : (
        <ol className="divide-y divide-line-subtle border-t border-b border-line">
          {visibleFeed.map((item, idx) => (
            <HomeActivityRow
              key={`${item.id}-${idx}`}
              item={item}
              insightsById={insightsById}
            />
          ))}
        </ol>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-4">
        {filteredFeed.length > PREVIEW_ROWS && (
          <Button
            variant="secondary"
            onClick={() => onChangeShowAllFeed(!showAllFeed)}
          >
            {showAllFeed
              ? 'Show fewer items'
              : `Show all ${filteredFeed.length.toLocaleString('en-US')} recent items`}
          </Button>
        )}
        <a
          href="#/activity"
          className="inline-flex min-h-11 sm:min-h-9 items-center text-sm font-semibold text-link hover:underline underline-offset-2"
        >
          Open full activity page →
        </a>
      </div>
    </section>
  );
}
