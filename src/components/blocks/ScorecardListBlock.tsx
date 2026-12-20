import type { ScorecardItem } from '../../types/visualizations';
import { CivicLink } from '../CivicLink';
import { Card } from '../ui/Card';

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
        {title}
      </h2>

      <div className="mt-4 space-y-4">
        {scorecards.map((sc) => {
          const pct =
            sc.maxScore > 0
              ? Math.min(100, Math.max(0, Math.round((sc.score / sc.maxScore) * 100)))
              : 0;
          return (
            <div
              key={`${sc.group}-${sc.topic}`}
              className="border-b border-line-subtle pb-4 last:border-b-0 last:pb-0"
            >
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-ink">
                    <CivicLink
                      text={sc.group}
                      colKey="group"
                      className="font-semibold"
                    />
                  </div>
                  <div className="text-xs text-ink-muted">
                    <CivicLink
                      text={sc.topic}
                      colKey="topic"
                      className="text-ink-secondary"
                    />{' '}
                    · {sc.cycle}
                  </div>
                </div>
                <div className="shrink-0 font-mono text-sm font-semibold text-ink tabular-nums">
                  {sc.score}
                  <span className="text-xs font-normal text-ink-muted">
                    /{sc.maxScore}
                  </span>
                </div>
              </div>

              <svg
                viewBox="0 0 400 6"
                preserveAspectRatio="none"
                className="mt-2 h-1.5 w-full block"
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
                {sc.plainNote}
              </p>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
