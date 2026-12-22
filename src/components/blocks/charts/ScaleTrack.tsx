export interface ScaleTick {
  /** Position along the track, 0-100. */
  pct: number;
  label: string;
}

export interface ScaleDot {
  key: string;
  pct: number;
  color: string;
  title?: string;
  /** Lift a dot that would sit on top of another one. */
  raised?: boolean;
}

/**
 * Labels and tracks use this same side margin and the same left percentages, so
 * a mark always sits under its own label at any column width.
 */
const TRACK_MARGIN = 'mx-4';

export function ScaleAxisLabels({
  ticks,
  className = '',
}: {
  ticks: ScaleTick[];
  className?: string;
}) {
  return (
    <div className={className} aria-hidden="true">
      <div className={`relative h-4 ${TRACK_MARGIN} font-mono text-xs text-ink-muted tabular-nums`}>
        {ticks.map((tick) => (
          <span
            key={tick.pct}
            data-scale-label={tick.label}
            className="absolute -translate-x-1/2 whitespace-nowrap"
            style={{ left: `${tick.pct}%` }}
          >
            {tick.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Straight scale with grid lines, a thick span between two values, and dots. */
export function ScaleTrack({
  ticks,
  spanStart,
  spanEnd,
  dots,
  isActive = false,
}: {
  ticks: ScaleTick[];
  spanStart: number;
  spanEnd: number;
  dots: ScaleDot[];
  isActive?: boolean;
}) {
  const dotSize = isActive ? 16 : 14;
  return (
    <span className="block w-full" aria-hidden="true">
      <span className={`relative block h-7 ${TRACK_MARGIN}`}>
        {ticks.map((tick) => (
          <span
            key={tick.pct}
            className={`absolute inset-y-1 w-px -translate-x-1/2 ${
              tick.pct === 50 ? 'bg-chart-axis' : 'bg-chart-grid'
            }`}
            style={{ left: `${tick.pct}%` }}
          />
        ))}
        <span className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-sm bg-chart-grid" />
        <span
          className="absolute top-1/2 h-1 -translate-y-1/2 rounded-sm bg-chart-axis"
          style={{ left: `${spanStart}%`, width: `${Math.max(0, spanEnd - spanStart)}%` }}
        />
        {dots.map((dot) => (
          <svg
            key={dot.key}
            data-scale-dot={dot.key}
            width={dotSize}
            height={dotSize}
            viewBox="0 0 14 14"
            className={`absolute -translate-x-1/2 -translate-y-1/2 ${
              dot.raised ? 'top-1/4' : 'top-1/2'
            }`}
            style={{ left: `${dot.pct}%` }}
          >
            {dot.title && <title>{dot.title}</title>}
            <circle cx="7" cy="7" r="6" fill={dot.color} stroke="var(--color-card)" strokeWidth="2" />
          </svg>
        ))}
      </span>
    </span>
  );
}

/** Ends and middle only: enough of a scale under each row on a narrow screen. */
export function phoneTicks(ticks: ScaleTick[]): ScaleTick[] {
  return ticks.filter((tick) => tick.pct === 0 || tick.pct === 50 || tick.pct === 100);
}
