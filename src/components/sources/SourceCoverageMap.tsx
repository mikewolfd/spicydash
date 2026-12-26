import type { SourceCoverage, SourceGuide } from '../../types/sources';
import { describeSpan, yearLevels, type YearLevel } from '../../utils/sourceCoverage';
import { Card } from '../ui/Card';
import { SectionHeader } from '../ui/SectionHeader';

/** Most sources start after this year. Older records are named in the text of the row. */
const MAP_FROM_YEAR = 1980;
const CELL_WIDTH = 10;
const STRIP_HEIGHT = 24;
const BAR_HEIGHT: Record<YearLevel, number> = { none: 0, thin: 7, regular: 20 };

export interface SourceRow {
  guide: SourceGuide;
  coverage: SourceCoverage;
}

function YearStrip({ coverage, currentYear }: { coverage: SourceCoverage; currentYear: number }) {
  const cells = yearLevels(coverage.years, MAP_FROM_YEAR, currentYear, currentYear);
  return (
    <svg
      viewBox={`0 0 ${cells.length * CELL_WIDTH} ${STRIP_HEIGHT}`}
      preserveAspectRatio="none"
      className="block h-6 w-full"
      aria-hidden="true"
    >
      <line
        x1={0}
        x2={cells.length * CELL_WIDTH}
        y1={STRIP_HEIGHT - 1}
        y2={STRIP_HEIGHT - 1}
        stroke="var(--color-chart-axis)"
        strokeWidth={1}
      />
      {cells.map(({ year, level }, i) =>
        level === 'none' ? null : (
          <rect
            key={year}
            x={i * CELL_WIDTH + 1}
            y={STRIP_HEIGHT - 1 - BAR_HEIGHT[level]}
            width={CELL_WIDTH - 2}
            height={BAR_HEIGHT[level]}
            fill="var(--color-chart-1)"
          />
        )
      )}
    </svg>
  );
}

function DecadeScale({ currentYear }: { currentYear: number }) {
  const span = currentYear - MAP_FROM_YEAR + 1;
  const decades: number[] = [];
  for (let year = MAP_FROM_YEAR; year <= currentYear; year += 10) decades.push(year);
  return (
    <div className="flex text-xs text-ink-secondary tabular-nums" aria-hidden="true">
      {decades.map((year) => (
        <span
          key={year}
          className="overflow-hidden"
          style={{ width: `${(Math.min(10, currentYear - year + 1) / span) * 100}%` }}
        >
          {year}
        </span>
      ))}
    </div>
  );
}

function LegendItem({ level, text }: { level: YearLevel; text: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <svg width="10" height="24" aria-hidden="true" className="shrink-0">
        <line x1={0} x2={10} y1={23} y2={23} stroke="var(--color-chart-axis)" />
        <rect
          x={1}
          y={23 - BAR_HEIGHT[level]}
          width={8}
          height={BAR_HEIGHT[level]}
          fill="var(--color-chart-1)"
        />
      </svg>
      {text}
    </span>
  );
}

const ROW_CLASS = 'grid grid-cols-1 sm:grid-cols-12 gap-x-4 gap-y-1 sm:items-center';

/** One row per source and one bar per year, grouped by subject. Each row opens the source. */
export function SourceCoverageMap({
  groups,
  currentYear,
}: {
  groups: { id: string; title: string; rows: SourceRow[] }[];
  currentYear: number;
}) {
  return (
    <Card>
      <SectionHeader
        title="Which years each source covers"
        subtitle="Each bar is one year. Choose a source to see its counts, dates and known limits."
      />
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-ink-secondary">
        <LegendItem level="regular" text="Records held" />
        <LegendItem level="thin" text="Under a tenth of a typical year" />
        <LegendItem level="none" text="No records" />
      </div>
      <div className="mt-4 space-y-6">
        {groups.map((group) => (
          <section key={group.id} aria-labelledby={`sources-${group.id}`}>
            <div className={ROW_CLASS}>
              <h3 id={`sources-${group.id}`} data-page-section="true" className="text-sm font-semibold text-ink-secondary sm:col-span-4">
                {group.title}
              </h3>
              <div className="sm:col-span-5">
                <DecadeScale currentYear={currentYear} />
              </div>
            </div>
            <ul className="mt-1 divide-y divide-line-subtle">
              {group.rows.map(({ guide, coverage }) => (
                <li key={guide.id}>
                  <a
                    href={`#/source/${guide.id}`}
                    className={`group min-h-11 py-2 hover:bg-subtle rounded-sm ${ROW_CLASS}`}
                  >
                    <span className="min-w-0 text-sm font-medium text-ink group-hover:text-link group-hover:underline underline-offset-2 sm:col-span-4">
                      {guide.name}
                    </span>
                    <span className="order-last sm:order-none sm:col-span-5">
                      {coverage.years.length > 0 && (
                        <YearStrip coverage={coverage} currentYear={currentYear} />
                      )}
                    </span>
                    <span className="text-xs text-ink-secondary tabular-nums sm:col-span-3">
                      {describeSpan(coverage)}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Card>
  );
}
