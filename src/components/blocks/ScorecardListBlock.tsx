import type { ScorecardItem } from '../../types/visualizations';
import { CivicLink } from '../CivicLink';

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
    <section className="rounded-xl border border-[#dfe5dc] bg-white p-5 sm:p-6">
      <h2 className="font-editorial font-normal text-2xl text-[#1a211d]">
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
              className="border-b border-[#edf1eb] pb-4 last:border-b-0 last:pb-0"
            >
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-[#1a211d]">
                    <CivicLink
                      text={sc.group}
                      colKey="group"
                      className="font-semibold"
                    />
                  </div>
                  <div className="text-xs text-muted">
                    <CivicLink
                      text={sc.topic}
                      colKey="topic"
                      className="text-[#4f6055]"
                    />{' '}
                    · {sc.cycle}
                  </div>
                </div>
                <div className="shrink-0 font-mono text-sm font-semibold text-[#1a211d] tabular-nums">
                  {sc.score}
                  <span className="text-xs font-normal text-muted">
                    /{sc.maxScore}
                  </span>
                </div>
              </div>

              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#edf1eb]">
                <div
                  className="h-full rounded-full bg-[#245c3a]"
                  style={{ width: `${pct}%` }}
                />
              </div>

              <p className="mt-1.5 text-xs leading-relaxed text-[#4f6055]">
                {sc.plainNote}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
