import { ArrowRight } from 'lucide-react';
import type { InsightDashboard, TopicLens } from '../../types/entities';
import { getPillarVisual, getTopicVisual } from '../../utils/dataTypeVisuals';
import {
  buildDestinationHref,
  isPlainLeftClick,
} from '../../utils/destinationModel';

export interface SearchDashboardsSectionProps {
  matchingTopics: TopicLens[];
  matchingInsights: InsightDashboard[];
  onOpenTopic: (topic: TopicLens) => void;
  onOpenInsight: (insight: InsightDashboard) => void;
}

export function SearchDashboardsSection({
  matchingTopics,
  matchingInsights,
  onOpenTopic,
  onOpenInsight,
}: SearchDashboardsSectionProps) {
  const topicVisual = getTopicVisual();
  const TopicIcon = topicVisual.Icon;

  return (
    <section className="mb-8">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-[#245c3a]">
          Dashboards and collections
        </h2>
        <span className="font-mono text-xs text-muted tabular-nums">
          {[
            matchingInsights.length
              ? `${matchingInsights.length} dashboard${matchingInsights.length === 1 ? '' : 's'}`
              : '',
            matchingTopics.length
              ? `${matchingTopics.length} collection${matchingTopics.length === 1 ? '' : 's'}`
              : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {matchingTopics.map((topic) => (
          <a
            key={topic.id}
            href={buildDestinationHref({ kind: 'topic', topicId: topic.id })}
            onClick={(e) => {
              if (!isPlainLeftClick(e)) return;
              e.preventDefault();
              onOpenTopic(topic);
            }}
            style={{ borderTopColor: topicVisual.accentHex }}
            className="group flex items-center justify-between gap-4 rounded-xl border border-[#dfe5dc] border-t-[3px] bg-[#f8faf5] p-4 text-left transition-colors hover:border-[#245c3a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a]"
          >
            <div className="min-w-0">
              <div className="inline-flex items-center gap-2 text-xs">
                <span
                  style={{
                    backgroundColor: topicVisual.bgHex,
                    color: topicVisual.textHex,
                    borderColor: topicVisual.borderHex,
                  }}
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border"
                  aria-hidden="true"
                >
                  <TopicIcon className="h-3.5 w-3.5" />
                </span>
                <span style={{ color: topicVisual.textHex }} className="font-semibold">
                  Dashboard collection
                </span>
              </div>
              <div className="mt-1.5 font-editorial text-xl text-[#1a211d] underline decoration-[#245c3a]/35 underline-offset-2 group-hover:text-[#245c3a] group-hover:decoration-[#245c3a]">
                {topic.name}
              </div>
              <div className="mt-0.5 text-xs text-[#4f6055] line-clamp-1">
                {topic.subtitle}
              </div>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 text-[#4d632f]" aria-hidden="true" />
          </a>
        ))}

        {matchingInsights.map((insight) => {
          const pVis = getPillarVisual(insight.pillar);
          const PillarIcon = pVis.Icon;
          return (
            <a
              key={insight.id}
              href={buildDestinationHref({ kind: 'dashboard', insightId: insight.id })}
              onClick={(e) => {
                if (!isPlainLeftClick(e)) return;
                e.preventDefault();
                onOpenInsight(insight);
              }}
              style={{ borderTopColor: pVis.accentHex }}
              className="group flex items-center justify-between gap-4 rounded-xl border border-[#dfe5dc] border-t-[3px] bg-white p-4 text-left transition-colors hover:border-[#245c3a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#245c3a]"
            >
              <div className="min-w-0">
                <div className="inline-flex items-center gap-2 text-xs min-w-0 max-w-full">
                  <span
                    style={{
                      backgroundColor: pVis.bgHex,
                      color: pVis.textHex,
                      borderColor: pVis.borderHex,
                    }}
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border"
                    aria-hidden="true"
                  >
                    <PillarIcon className="h-3.5 w-3.5" />
                  </span>
                  <span style={{ color: pVis.textHex }} className="font-semibold truncate">
                    Dashboard · {insight.kicker}
                  </span>
                </div>
                <div className="mt-1.5 font-editorial text-xl text-[#1a211d] underline decoration-[#245c3a]/35 underline-offset-2 group-hover:text-[#245c3a] group-hover:decoration-[#245c3a]">
                  {insight.title}
                </div>
                <div className="mt-0.5 text-xs text-[#4f6055] line-clamp-1">
                  {insight.cardSummary || insight.cardHeadline}
                </div>
              </div>
              <ArrowRight
                className="h-4 w-4 shrink-0 text-muted group-hover:text-[#245c3a]"
                aria-hidden="true"
              />
            </a>
          );
        })}
      </div>
    </section>
  );
}
