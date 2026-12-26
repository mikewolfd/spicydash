import type { EntityArchetypeId } from '../types/navigation';
import type { LiveDdkIndex } from '../types/catalog';
import type {
  CrsTopicsIndexPayload,
  InsightDashboard,
  TopicLens,
} from '../types/entities';
import { GENERAL_AI_QUESTIONS } from '../utils/aiQuestions';
import { buildHomeNextQuestions } from '../utils/pageNextQuestions';
import { HomeCatalogAccessStrip } from './home/HomeCatalogAccessStrip';
import { HomeDashboardsSection } from './home/HomeDashboardsSection';
import { HomeHeroSection } from './home/HomeHeroSection';
import { HomeOnePlaceExample } from './home/HomeOnePlaceExample';
import { HomeTopicsSection } from './home/HomeTopicsSection';
import { NextQuestions } from './ui/NextQuestions';
import { PageContents } from './ui/PageContents';

interface SearchHomeViewProps {
  query: string;
  onQueryChange: (value: string) => void;
  onSubmitSearch: (query: string) => void;
  onOpenInsight: (insight: InsightDashboard) => void;
  onOpenTopic: (topic: TopicLens) => void;
  onOpenArchetype: (
    archetype: EntityArchetypeId,
    key: string,
    displayName?: string
  ) => void;
  liveDdkIndex: LiveDdkIndex | null;
  insights: InsightDashboard[];
  insightsLoading: boolean;
  insightsSlow?: boolean;
  insightsError: string | null;
  insightsRetryable?: boolean;
  failedInsightCount?: number;
  onRetryInsights: () => void;
  showAllInsights: boolean;
  onChangeShowAllInsights: (show: boolean) => void;
  topicsIndex?: CrsTopicsIndexPayload | null;
  topicsLoading?: boolean;
  topicsError?: string | null;
  onRetryTopics?: () => void;
  topics?: TopicLens[];
}

export function SearchHomeView({
  query,
  onQueryChange,
  onSubmitSearch,
  onOpenInsight,
  onOpenTopic,
  onOpenArchetype,
  liveDdkIndex,
  insights,
  insightsLoading,
  insightsSlow = false,
  insightsError,
  insightsRetryable = true,
  failedInsightCount = 0,
  onRetryInsights,
  showAllInsights,
  onChangeShowAllInsights,
  topicsIndex = null,
  topicsLoading = false,
  topicsError = null,
  onRetryTopics,
  topics = [],
}: SearchHomeViewProps) {
  return (
    <main className="mx-auto max-w-6xl px-4 sm:px-6 pb-16">
      <HomeHeroSection
        query={query}
        onQueryChange={onQueryChange}
        onSubmitSearch={onSubmitSearch}
        onOpenInsight={onOpenInsight}
        onOpenTopic={onOpenTopic}
        onOpenArchetype={onOpenArchetype}
        insights={insights}
        topics={topics}
      />

      <PageContents />

      <HomeOnePlaceExample />

      <HomeDashboardsSection
        insights={insights}
        insightsLoading={insightsLoading}
        insightsSlow={insightsSlow}
        insightsError={insightsError}
        insightsRetryable={insightsRetryable}
        failedInsightCount={failedInsightCount}
        onRetryInsights={onRetryInsights}
        showAllInsights={showAllInsights}
        onChangeShowAllInsights={onChangeShowAllInsights}
        onOpenInsight={onOpenInsight}
      />

      <HomeCatalogAccessStrip liveDdkIndex={liveDdkIndex} />

      <HomeTopicsSection
        topicsIndex={topicsIndex}
        loading={topicsLoading}
        error={topicsError}
        onRetry={onRetryTopics}
      />

      <NextQuestions
        askAi={GENERAL_AI_QUESTIONS}
        askAiHeading="Questions to try with your AI app"
        questions={buildHomeNextQuestions(insights, topicsIndex)}
        className="mt-12"
      />
    </main>
  );
}
