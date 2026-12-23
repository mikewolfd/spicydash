import { ArrowRight } from 'lucide-react';
import type { InsightDashboard } from '../../types/entities';
import { getPillarVisual } from '../../utils/dataTypeVisuals';
import {
  buildDestinationHref,
  isPlainLeftClick,
} from '../../utils/destinationModel';
import { formatDashboardCard } from '../../utils/homepageFormatting';
import { CardChart } from '../blocks/charts/CardChart';
import { CardInsight } from '../ui/CardInsight';

interface HomeDashboardCardProps {
  insight: InsightDashboard;
  groupLabel?: string;
  onOpenInsight: (insight: InsightDashboard) => void;
}

export function HomeDashboardCard({
  insight,
  groupLabel,
  onOpenInsight,
}: HomeDashboardCardProps) {
  const visual = getPillarVisual(insight.pillar);
  const PillarIcon = visual.Icon;
  const card = formatDashboardCard(insight);
  const hasFinding = insight.dataSource === 'live' && insight.cardHeadline.trim() !== '';
  const href = buildDestinationHref({
    kind: 'dashboard',
    insightId: insight.id,
  });

  return (
    <a
      href={href}
      onClick={(e) => {
        if (!isPlainLeftClick(e)) return;
        e.preventDefault();
        onOpenInsight(insight);
      }}
      className="group flex flex-col justify-between rounded-lg border border-line bg-card p-5 text-left transition-colors hover:border-accent-line hover:bg-subtle"
    >
      <div>
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-ink-secondary">
            <PillarIcon
              className="h-4 w-4 shrink-0 text-ink-secondary"
              aria-hidden="true"
            />
            <span>{groupLabel ?? card.topicLabel}</span>
          </span>
          <ArrowRight
            className="h-4 w-4 shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:text-link"
            aria-hidden="true"
          />
        </div>

        <h3 className="mt-2.5 font-editorial font-normal text-xl leading-snug text-ink group-hover:text-link group-hover:underline decoration-accent-line underline-offset-2">
          {card.heading}
        </h3>

        <CardInsight insight={insight} shownText={[card.heading, card.detail]} />

        {!hasFinding && (
          <p className="mt-2 text-sm leading-relaxed text-ink-secondary">{card.detail}</p>
        )}
        {hasFinding && <CardChart chart={insight.comparisonChart} />}
      </div>

      {card.sourceAndPeriod && (
        <div className="mt-4 pt-3 border-t border-line-subtle text-xs leading-snug text-ink-muted line-clamp-2">
          {card.sourceAndPeriod}
        </div>
      )}
    </a>
  );
}
