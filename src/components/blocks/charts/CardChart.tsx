import type { ComparisonChartSection, ComparisonPoint } from '../../../types/visualizations';
import { BarList } from './BarList';

const MAX_BARS = 3;
const YEAR_LABEL_RE = /^(?:FY )?(?:19|20)\d{2}$/;

/** "$2.08B in-house expenses" reads as "$2.08B" where the series is already named. */
function amountOnly(label: string): string {
  return label.match(/^[-−]?\$?[\d,.]+(?:[KMBT]|%)?(?: (?:years?|days?)\b)?/)?.[0] ?? label;
}

/** "95% LCV" is the LCV score. */
function amountName(label: string): string {
  return label.slice(amountOnly(label).length).trim() || label;
}

/** Newest years for a trend, and the leading bars for a ranking. */
function pickPoints(points: ComparisonPoint[]): ComparisonPoint[] {
  const isTrend = points.length > 0 && points.every((p) => YEAR_LABEL_RE.test(p.label));
  return isTrend ? points.slice(-MAX_BARS) : points.slice(0, MAX_BARS);
}

function PairedScores({ chart }: { chart: ComparisonChartSection }) {
  const bars = chart.points.slice(0, 2).flatMap((p) => [
    { id: `${p.label}-first`, label: `${p.label}: ${amountName(p.primaryLabel)}`, value: p.primaryValue, valueLabel: amountOnly(p.primaryLabel) },
    ...(p.secondaryValue === undefined || !p.secondaryLabel
      ? []
      : [{ id: `${p.label}-second`, label: `${p.label}: ${amountName(p.secondaryLabel)}`, value: p.secondaryValue, valueLabel: amountOnly(p.secondaryLabel) }]),
  ]);
  if (bars.length < 4) return null;
  return (
    <div data-card-chart="true" className="mt-4">
      <p className="mb-2 text-xs text-ink-secondary">{chart.title}</p>
      <BarList compact bars={bars} />
    </div>
  );
}

/**
 * The first bars of a dashboard's lead chart, for its card. A chart that sets two scores
 * against each other shows both for its first two groups, since one score alone would mislead.
 */
export function CardChart({ chart }: { chart?: ComparisonChartSection }) {
  if (!chart || chart.isBackground) return null;
  if (chart.variant === 'polarization-dumbbell') return <PairedScores chart={chart} />;
  const points = pickPoints(chart.points);
  const combineGrouped =
    chart.variant === 'vertical-grouped' && points.some((p) => p.secondaryValue !== undefined);
  const values = points.map((p) =>
    combineGrouped ? p.primaryValue + (p.secondaryValue ?? 0) : p.primaryValue
  );
  // Bars of one length say nothing
  if (new Set(values).size < 2) return null;
  const series = combineGrouped
    ? `${chart.primarySeriesName.replace(/\s*\([^)]*\)\s*$/, '')} + ${chart.secondarySeriesName?.replace(/\s*\([^)]*\)\s*$/, '') ?? 'other'}`
    : chart.secondarySeriesName
      ? chart.primarySeriesName.replace(/\s*\([^)]*\)\s*$/, '')
      : null;
  return (
    <div data-card-chart="true" className="mt-4">
      <p className="mb-2 text-xs text-ink-secondary">{series ?? chart.title}</p>
      <BarList
        compact
        bars={points.map((p, idx) => {
          const val = values[idx];
          return {
            id: `${p.label}-${idx}`,
            label: p.label,
            value: val,
            valueLabel: combineGrouped ? val.toLocaleString('en-US') : amountOnly(p.primaryLabel),
          };
        })}
      />
      {chart.overlapNote && <p className="mt-2 text-xs text-ink-secondary">{chart.overlapNote}</p>}
    </div>
  );
}
