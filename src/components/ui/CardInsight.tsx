import type { InsightDashboard } from '../../types/entities';

interface CardInsightProps {
  insight: Pick<InsightDashboard, 'cardHeadline' | 'dataSource'>;
  /** Text already on the card, so the finding never repeats it. */
  shownText: string[];
}

/**
 * The finding computed from a dashboard's data, shown as the lead line of its card.
 * Directory entries that have not loaded data yet have no finding to show.
 */
export function CardInsight({ insight, shownText }: CardInsightProps) {
  const headline = (insight.cardHeadline ?? '').trim();
  const isRepeat = shownText.some(
    (text) => text.trim().toLowerCase() === headline.toLowerCase()
  );
  if (!headline || isRepeat || insight.dataSource !== 'live') return null;

  return (
    <p data-card-insight="true" className="mt-2 text-sm font-semibold leading-snug text-ink">
      {headline}
    </p>
  );
}
