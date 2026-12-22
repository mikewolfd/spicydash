export interface BarDomain {
  min: number;
  max: number;
}

const TRACK_WIDTH = 400;
/** Smallest drawn width for a value that is not zero, so it stays visible. */
const MIN_VISIBLE_WIDTH = 2;

/** Shared scale for a set of bars. It always contains zero, where every bar starts. */
export function computeBarDomain(values: Array<number | null | undefined>): BarDomain {
  const finite = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const min = Math.min(0, ...finite);
  const max = Math.max(0, ...finite);
  return min === max ? { min: 0, max: 1 } : { min, max };
}

/** Position of one bar on a 0-400 track. A zero value has no width. */
export function computeSignedBar(
  value: number,
  domain: BarDomain
): { x: number; width: number; zeroX: number } {
  const scale = TRACK_WIDTH / (domain.max - domain.min);
  const zeroX = -domain.min * scale;
  if (!Number.isFinite(value) || value === 0) return { x: zeroX, width: 0, zeroX };
  const width = Math.max(MIN_VISIBLE_WIDTH, Math.abs(value) * scale);
  return { x: value < 0 ? Math.max(0, zeroX - width) : zeroX, width, zeroX };
}

export interface SignedBarProps {
  value: number;
  domain: BarDomain;
  color: string;
  height: number;
  className: string;
}

/** Horizontal bar that grows right for amounts above zero and left, in red, for amounts below. */
export function SignedBar({ value, domain, color, height, className }: SignedBarProps) {
  const { x, width, zeroX } = computeSignedBar(value, domain);
  return (
    <svg
      viewBox={`0 0 ${TRACK_WIDTH} ${height}`}
      preserveAspectRatio="none"
      className={className}
      aria-hidden="true"
    >
      <rect width={TRACK_WIDTH} height={height} rx="2" fill="var(--color-subtle)" />
      {width > 0 && (
        <rect
          data-bar={value < 0 ? 'negative' : 'positive'}
          x={x}
          width={width}
          height={height}
          rx="2"
          fill={value < 0 ? 'var(--color-chart-4)' : color}
        />
      )}
      {domain.min < 0 && (
        <rect x={zeroX - 0.5} width="1" height={height} fill="var(--color-chart-axis)" />
      )}
    </svg>
  );
}

export function NegativeBarNote({ domain }: { domain: BarDomain }) {
  if (domain.min >= 0) return null;
  return (
    <p className="mb-2 text-xs text-ink-muted">
      Red bars running left from the zero line are amounts below zero.
    </p>
  );
}
