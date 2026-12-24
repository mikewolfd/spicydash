import { computeBarDomain, SignedBar } from './SignedBar';
import { GlossaryText } from '../../ui/TermDef';

export interface ListedBar {
  id: string;
  label: string;
  value: number;
  valueLabel: string;
}

/** Amounts to compare on one scale. Every bar carries its name and amount, so it needs no axis. */
export function BarList({
  bars,
  compact = false,
  className = '',
}: {
  bars: ListedBar[];
  /** For cards: smaller text, and names cut to one line. */
  compact?: boolean;
  className?: string;
}) {
  const domain = computeBarDomain(bars.map((b) => b.value));
  return (
    <ul className={`${compact ? 'space-y-2' : 'space-y-3'} ${className}`.trim()}>
      {bars.map((bar) => (
        <li key={bar.id}>
          <div
            className={`flex items-baseline justify-between gap-3 ${compact ? 'text-xs' : 'text-sm'}`}
          >
            <span
              title={compact ? bar.label : undefined}
              className={`min-w-0 leading-snug text-ink ${compact ? 'truncate' : ''}`}
            >
              {compact ? bar.label : <GlossaryText text={bar.label} as="label" />}
            </span>
            <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-ink">
              {bar.valueLabel}
            </span>
          </div>
          <SignedBar
            value={bar.value}
            domain={domain}
            color="var(--color-chart-1)"
            height={8}
            className={`mt-1 block w-full ${compact ? 'h-1.5' : 'h-2'}`}
          />
        </li>
      ))}
    </ul>
  );
}
