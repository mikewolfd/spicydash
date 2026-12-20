import { ArrowRight } from 'lucide-react';
import type { InsightDashboard } from '../../types/entities';
import { getPillarVisual } from '../../utils/dataTypeVisuals';
import {
  buildDestinationHref,
  isPlainLeftClick,
} from '../../utils/destinationModel';
import { formatDashboardCard } from '../../utils/homepageFormatting';

interface HomeDashboardCardProps {
  insight: InsightDashboard;
  onOpenInsight: (insight: InsightDashboard) => void;
}

export function HomeDashboardCard({
  insight,
  onOpenInsight,
}: HomeDashboardCardProps) {
  const visual = getPillarVisual(insight.pillar);
  const PillarIcon = visual.Icon;
  const card = formatDashboardCard(insight);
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
      aria-label={`Open ${card.topicLabel} dashboard: ${card.heading}`}
      className="group flex flex-col justify-between rounded-xl border border-[#dfe5dc] bg-white p-5 text-left transition-colors hover:border-[#245c3a]/60 hover:bg-[#fcfcf9] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a] focus-visible:ring-offset-2"
    >
      <div>
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#3a4a40]">
            <PillarIcon
              className="h-3.5 w-3.5 shrink-0"
              style={{ color: visual.textHex }}
              aria-hidden="true"
            />
            <span>{card.topicLabel}</span>
          </span>
          <ArrowRight
            className="h-4 w-4 shrink-0 text-[#7d8d82] transition-transform group-hover:translate-x-0.5 group-hover:text-[#245c3a]"
            aria-hidden="true"
          />
        </div>

        <h3 className="mt-2.5 font-editorial font-normal text-[19px] sm:text-[20px] leading-snug text-[#1a211d] group-hover:text-[#245c3a] group-hover:underline decoration-[#245c3a]/40 underline-offset-2">
          {card.heading}
        </h3>

        <p className="mt-2 text-xs leading-relaxed text-[#4f6055]">
          {card.detail}
        </p>
      </div>

      {card.sourceAndPeriod && (
        <div className="mt-4 pt-3 border-t border-[#edf1eb] text-xs leading-snug text-[#596a5f]">
          {card.sourceAndPeriod}
        </div>
      )}
    </a>
  );
}
