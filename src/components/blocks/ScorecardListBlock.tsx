import type { ScorecardItem } from '../../types/visualizations';
import { CivicLink } from '../CivicLink';
import { Card } from '../ui/Card';
import { GlossaryText } from '../ui/TermDef';

interface ScorecardListBlockProps {
  title: string;
  scorecards: ScorecardItem[];
}

export function ScorecardListBlock({
  title,
  scorecards,
}: ScorecardListBlockProps) {
  if (scorecards.length === 0) return null;

  return (
    <Card as="section">
      <h2 className="font-editorial font-normal text-xl sm:text-2xl text-ink">
        <GlossaryText text={title} as="label" />
      </h2>

      <p className="mt-1 text-sm text-ink-secondary">
        How many of each group’s vote entries could be matched to an official roll call. These percentages describe the data. They are not ratings by or of the groups.
      </p>

      <details className="mt-3">
        <summary className="inline-flex min-h-11 sm:min-h-6 items-center text-sm font-semibold text-link cursor-pointer">
          Show match rates for {scorecards.length} {scorecards.length === 1 ? 'scorecard' : 'scorecards'}
        </summary>
        <div className="mt-4 space-y-4">
          {scorecards.map((sc, index) => {
            const pct =
              sc.maxScore > 0
                ? Math.min(100, Math.max(0, Math.round((sc.score / sc.maxScore) * 100)))
                : 0;
            return (
              <div
                key={`${sc.group}-${sc.topic}-${sc.cycle}-${sc.id ?? index}`}
                className="border-b border-line-subtle pb-4 last:border-b-0 last:pb-0"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-ink">
                      <CivicLink
                        text={sc.group}
                        colKey="group"
                        className="min-h-11 sm:min-h-6 font-semibold"
                      />
                    </div>
                    <div className="text-xs text-ink-muted">
                      <CivicLink
                        text={sc.topic}
                        colKey="topic"
                        className="min-h-11 sm:min-h-6 text-ink-secondary"
                      />{' '}
                      · {sc.cycle}
                    </div>
                  </div>
                  <div className="shrink-0 text-xs text-ink-secondary">
                    <span className="font-mono text-sm font-semibold text-ink tabular-nums">
                      {pct}%
                    </span>{' '}
                    of entries matched
                  </div>
                </div>

                <svg
                  viewBox="0 0 400 6"
                  preserveAspectRatio="none"
                  className="mt-2 block h-1.5 w-full ring-1 ring-line outline-1 outline-line-strong"
                  aria-hidden="true"
                >
                  <rect width="400" height="6" rx="1.5" fill="var(--color-subtle)" />
                  <rect
                    width={(pct / 100) * 400}
                    height="6"
                    rx="1.5"
                    fill="var(--color-chart-1)"
                  />
                </svg>

                <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                  <GlossaryText text={sc.plainNote} />
                </p>
              </div>
            );
          })}
        </div>
      </details>
    </Card>
  );
}
