import { useEffect, useState } from 'react';
import { Clock, ExternalLink } from 'lucide-react';
import { BRANCH_META } from '../../data/civicGraph';
import {
  BranchFilter,
  BranchKey,
  TimelineEvent,
} from '../../types/civic';
import { computeDaysRemaining } from '../../utils/activityFeed';
import {
  composeExistingCommentsUrl,
  composeSubmitCommentUrl,
} from '../../utils/officialUrlComposer';
import { filterTimelineEvents } from '../../utils/search';

const OUTCOME_TONE_CLASS: Record<
  'positive' | 'negative' | 'caution' | 'neutral',
  string
> = {
  positive: 'text-[#245c3a]',
  negative: 'text-[#9b2c2c]',
  caution: 'text-[#9a6510]',
  neutral: 'text-[#4f6055]',
};

interface TimelineFeedBlockProps {
  title?: string;
  events: TimelineEvent[];
  resetKey?: string;
}

export function TimelineFeedBlock({
  title = 'Public Record & Timeline',
  events,
  resetKey,
}: TimelineFeedBlockProps) {
  const [timelineBranch, setTimelineBranch] = useState<BranchFilter>('all');

  useEffect(() => {
    setTimelineBranch('all');
  }, [resetKey]);

  if (events.length === 0) return null;

  const filteredEvents = filterTimelineEvents(events, timelineBranch);
  const eventBranches = Array.from(
    new Set(events.map((e) => e.branch))
  ) as BranchKey[];

  return (
    <section className="rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
          {title}
        </h2>

        {eventBranches.length > 1 && (
          <div
            role="group"
            aria-label="Filter timeline by branch"
            className="flex flex-wrap items-center gap-1"
          >
            <button
              type="button"
              onClick={() => setTimelineBranch('all')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                timelineBranch === 'all'
                  ? 'bg-[#245c3a] text-white'
                  : 'bg-[#f3f6f1] text-[#4f6055] hover:text-[#1a211d]'
              }`}
            >
              All ({events.length})
            </button>
            {eventBranches.map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => setTimelineBranch(b)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  timelineBranch === b
                    ? 'bg-[#245c3a] text-white'
                    : 'bg-[#f3f6f1] text-[#4f6055] hover:text-[#1a211d]'
                }`}
              >
                {b === 'money' ? 'Money' : BRANCH_META[b].shortLabel}
              </button>
            ))}
          </div>
        )}
      </div>

      <ol className="mt-4 divide-y divide-[#edf1eb]">
        {filteredEvents.map((ev) => {
          const evBranch = BRANCH_META[ev.branch];
          const daysLeft = ev.openComment
            ? computeDaysRemaining(ev.openComment.closesDate)
            : null;
          return (
            <li key={ev.id} className="py-4 first:pt-1 last:pb-0">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-x-2 text-[#6c7d72]">
                  <time className="font-mono font-medium text-[#3a4a40]">
                    {ev.date}
                  </time>
                  <span aria-hidden="true">·</span>
                  <span className={`font-semibold ${evBranch.textClass}`}>
                    {evBranch.shortLabel}
                  </span>
                </div>
                <span className={`font-semibold ${OUTCOME_TONE_CLASS[ev.tone]}`}>
                  {ev.outcome}
                </span>
              </div>

              <h3 className="mt-1.5 text-sm font-semibold text-[#1a211d]">
                {ev.title}
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-[#4f6055]">
                {ev.plainDetail}
              </p>

              {ev.openComment && daysLeft !== null && (
                <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-[#f3f6f1] border border-[#dfe5dc] px-3 py-2 text-xs">
                  <span className="inline-flex items-center gap-1 font-semibold text-[#245c3a]">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Closes in {daysLeft} days ({ev.openComment.closesDate})</span>
                  </span>
                  <a
                    href={composeExistingCommentsUrl(ev.openComment)}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`Read existing comments on docket ${ev.openComment.docketId}`}
                    className="font-mono text-[#4f6055] tabular-nums underline decoration-[#bbcaba] underline-offset-2 hover:text-[#245c3a] hover:decoration-[#245c3a]"
                  >
                    {ev.openComment.commentCount.toLocaleString('en-US')} comments filed
                  </a>
                  <a
                    href={composeSubmitCommentUrl(ev.openComment)}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`Submit a public comment for docket ${ev.openComment.docketId}`}
                    className="ml-auto inline-flex items-center gap-1 font-semibold text-[#245c3a] hover:underline"
                  >
                    <span>Submit comment ({ev.openComment.docketId})</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
              )}

            </li>
          );
        })}
      </ol>
    </section>
  );
}
