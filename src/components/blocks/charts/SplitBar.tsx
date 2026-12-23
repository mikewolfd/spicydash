export interface SplitBarSegment {
  label: string;
  value: number;
  valueLabel: string;
  color: string;
}

const TRACK_WIDTH = 400;
const TRACK_HEIGHT = 14;
const GAP = 2;

/** One whole cut into its parts. Each part is named with its amount below the bar, so color is never the only cue. */
export function SplitBar({ segments }: { segments: SplitBarSegment[] }) {
  const parts = segments.filter((x) => x.value > 0);
  const total = parts.reduce((acc, x) => acc + x.value, 0);
  if (total === 0) return null;
  const usable = TRACK_WIDTH - GAP * (parts.length - 1);
  let start = 0;
  const drawn = parts.map((part) => {
    const width = (part.value / total) * usable;
    const x = start;
    start += width + GAP;
    return { ...part, x, width };
  });
  return (
    <div>
      <svg
        viewBox={`0 0 ${TRACK_WIDTH} ${TRACK_HEIGHT}`}
        preserveAspectRatio="none"
        className="block h-3.5 w-full"
        aria-hidden="true"
      >
        {drawn.map((part) => (
          <rect
            key={part.label}
            x={part.x}
            width={part.width}
            height={TRACK_HEIGHT}
            rx="1.5"
            fill={part.color}
          />
        ))}
      </svg>
      <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-secondary">
        {parts.map((part) => (
          <li key={part.label} className="inline-flex items-center gap-1.5">
            <svg width="10" height="10" viewBox="0 0 10 10" className="shrink-0" aria-hidden="true">
              <rect width="10" height="10" rx="2" fill={part.color} />
            </svg>
            <span>{part.label}</span>
            <span className="font-mono font-semibold text-ink tabular-nums">{part.valueLabel}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
