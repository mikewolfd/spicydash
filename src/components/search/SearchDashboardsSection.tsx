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
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 className="font-editorial font-normal text-xl text-ink">
          Dashboards and collections
        </h2>
        <span className="text-xs text-ink-muted tabular-nums">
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
            className="group flex items-center justify-between gap-4 rounded-lg border border-line bg-card p-4 text-left transition-colors hover:border-accent-line hover:bg-subtle"
          >
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-xs text-ink-secondary">
                <TopicIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="font-semibold">Dashboard collection</span>
              </div>
              <div className="mt-1.5 font-editorial text-xl text-ink underline decoration-accent-line underline-offset-2 group-hover:text-link">
                {topic.name}
              </div>
              <div className="mt-0.5 text-xs text-ink-secondary line-clamp-1">
                {topic.subtitle}
              </div>
            </div>
            <ArrowRight
              className="h-4 w-4 shrink-0 text-ink-muted group-hover:text-link"
              aria-hidden="true"
            />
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
              className="group flex items-center justify-between gap-4 rounded-lg border border-line bg-card p-4 text-left transition-colors hover:border-accent-line hover:bg-subtle"
            >
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 text-xs text-ink-secondary min-w-0 max-w-full">
                  <PillarIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="font-semibold truncate">
                    Dashboard · {insight.kicker}
                  </span>
                </div>
                <div className="mt-1.5 font-editorial text-xl text-ink underline decoration-accent-line underline-offset-2 group-hover:text-link">
                  {insight.title}
                </div>
                <div className="mt-0.5 text-xs text-ink-secondary line-clamp-1">
                  {insight.cardSummary || insight.cardHeadline}
                </div>
              </div>
              <ArrowRight
                className="h-4 w-4 shrink-0 text-ink-muted group-hover:text-link"
                aria-hidden="true"
              />
            </a>
          );
        })}
      </div>
    </section>
  );
}
