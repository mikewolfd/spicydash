import { Check, Clock, ExternalLink } from 'lucide-react';
import { LifecycleStage, OpenCommentInfo } from '../../types/civic';
import { computeDaysRemaining } from '../../utils/activityFeed';
import {
  composeExistingCommentsUrl,
  composeSubmitCommentUrl,
} from '../../utils/officialUrlComposer';

interface StageStepperBlockProps {
  title: string;
  subtitle: string;
  stages: LifecycleStage[];
  openComment?: OpenCommentInfo;
}

export function StageStepperBlock({
  title,
  subtitle,
  stages,
  openComment,
}: StageStepperBlockProps) {
  const daysRemaining = openComment
    ? computeDaysRemaining(openComment.closesDate)
    : 0;

  return (
    <section className="rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
        <div>
          <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
            {title}
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-[#4f6055]">{subtitle}</p>
        </div>
        {openComment && (
          <div className="flex flex-wrap items-center gap-2 self-start">
            <a
              href={composeExistingCommentsUrl(openComment)}
              target="_blank"
              rel="noopener noreferrer"
              title={`Read existing comments on docket ${openComment.docketId}`}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#4f6055] underline decoration-[#bbcaba] underline-offset-2 hover:text-[#245c3a] hover:decoration-[#245c3a] whitespace-nowrap"
            >
              <span>Read {openComment.commentCount.toLocaleString('en-US')} comments</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
            <a
              href={composeSubmitCommentUrl(openComment)}
              target="_blank"
              rel="noopener noreferrer"
              title={`Submit a public comment for docket ${openComment.docketId}`}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#e9f1ea] px-3 py-1.5 text-xs font-semibold text-[#1d4c30] hover:bg-[#245c3a] hover:text-white transition-colors whitespace-nowrap"
            >
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                Submit comment ({openComment.docketId}) · {daysRemaining}d left
              </span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>
        )}
      </div>

      <ol className="mt-5 grid grid-cols-1 sm:grid-cols-5 gap-3">
        {stages.map((stage, idx) => {
          const isComplete = stage.status === 'complete';
          const isCurrent = stage.status === 'current';
          return (
            <li
              key={stage.label}
              className={`rounded-lg border p-3 ${
                isCurrent
                  ? 'border-[#245c3a] bg-[#f3f6f1]'
                  : isComplete
                    ? 'border-[#dfe5dc] bg-[#fcfcf7]'
                    : 'border-[#edf1eb] bg-white opacity-75'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex h-5 w-5 items-center justify-center rounded-full font-mono text-[11px] font-semibold ${
                    isComplete
                      ? 'bg-[#245c3a] text-white'
                      : isCurrent
                        ? 'bg-[#d99b1e] text-white'
                        : 'bg-[#edf1eb] text-[#6c7d72]'
                  }`}
                >
                  {isComplete ? (
                    <Check className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    idx + 1
                  )}
                </span>
                {stage.date && (
                  <span className="font-mono text-[11px] text-[#6c7d72] tabular-nums">
                    {stage.date}
                  </span>
                )}
              </div>
              <div className="mt-2 text-xs font-semibold text-[#1a211d]">
                {stage.label}
              </div>
              {stage.detail && (
                <div className="mt-0.5 text-[11px] leading-snug text-[#4f6055]">
                  {stage.detail}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
