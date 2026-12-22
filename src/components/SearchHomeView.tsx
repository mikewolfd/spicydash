import { lazy, Suspense, useRef, useState } from 'react';
import type { EntityArchetypeId, FeedStream } from '../types/navigation';
import type { LiveDdkIndex } from '../types/catalog';
import type {
  CrsTopicsIndexPayload,
  InsightDashboard,
  LiveActivityFeedPayload,
  TopicLens,
} from '../types/entities';
import { buildHomeNextQuestions } from '../utils/pageNextQuestions';
import { HomeActivityFeedSection } from './home/HomeActivityFeedSection';
import { HomeCatalogAccessStrip } from './home/HomeCatalogAccessStrip';
import { HomeDashboardsSection } from './home/HomeDashboardsSection';
import { HomeHeroSection } from './home/HomeHeroSection';
import { HomeTopicsSection } from './home/HomeTopicsSection';
import { AsyncState } from './ui/AsyncState';
import { NextQuestions } from './ui/NextQuestions';
import { GlossaryPageProvider } from './ui/TermDef';

const BuildWithAiDialog = lazy(() =>
  import('./BuildWithAiDialog').then((module) => ({
    default: module.BuildWithAiDialog,
  }))
);

/**
 * HomeDashboardsSection ignores these but its type still asks for them. Delete
 * once the props are gone there: the section keeps its own group filter.
 */
const RETIRED_PILLAR_PROPS = { activePillar: 'all', onChangePillar: () => undefined } as const;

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
  activityFeed: LiveActivityFeedPayload | null;
  activityLoading: boolean;
  activitySlow?: boolean;
  activityError: string | null;
  activityRetryable?: boolean;
  onRetryActivity: () => void;
  showAllInsights: boolean;
  onChangeShowAllInsights: (show: boolean) => void;
  activeStream: FeedStream;
  onChangeStream: (stream: FeedStream) => void;
  showAllFeed: boolean;
  onChangeShowAllFeed: (show: boolean) => void;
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
  activityFeed,
  activityLoading,
  activitySlow = false,
  activityError,
  activityRetryable = true,
  onRetryActivity,
  showAllInsights,
  onChangeShowAllInsights,
  activeStream,
  onChangeStream,
  showAllFeed,
  onChangeShowAllFeed,
  topicsIndex = null,
  topicsLoading = false,
  topicsError = null,
  onRetryTopics,
  topics = [],
}: SearchHomeViewProps) {
  const [aiDialogOpen, setAiDialogOpen] = useState(false);
  const aiTriggerRef = useRef<HTMLButtonElement | null>(null);

  return (
    <GlossaryPageProvider resetKey="home">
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

        {topicsError && !topicsIndex ? (
          <section
            aria-labelledby="home-topics-heading"
            className="mt-6 sm:mt-8 border-t border-line pt-6 sm:pt-7"
          >
            <h2
              id="home-topics-heading"
              className="mb-4 font-editorial font-normal text-2xl sm:text-3xl text-ink"
            >
              Most active policy areas
            </h2>
            <AsyncState
              kind="failed"
              subject="policy areas"
              title="Policy areas are temporarily unavailable"
              detail={topicsError}
              retryable={Boolean(onRetryTopics)}
              onRetry={onRetryTopics}
              retryLabel="Retry policy areas"
            />
          </section>
        ) : (
          <HomeTopicsSection topicsIndex={topicsIndex} loading={topicsLoading} />
        )}

        <HomeDashboardsSection
          insights={insights}
          insightsLoading={insightsLoading}
          insightsSlow={insightsSlow}
          insightsError={insightsError}
          insightsRetryable={insightsRetryable}
          failedInsightCount={failedInsightCount}
          onRetryInsights={onRetryInsights}
          {...RETIRED_PILLAR_PROPS}
          showAllInsights={showAllInsights}
          onChangeShowAllInsights={onChangeShowAllInsights}
          onOpenInsight={onOpenInsight}
          onOpenAiDialog={() => setAiDialogOpen(true)}
          aiTriggerRef={aiTriggerRef}
        />

        <HomeActivityFeedSection
          insights={insights}
          activityFeed={activityFeed}
          activityLoading={activityLoading}
          activitySlow={activitySlow}
          activityError={activityError}
          activityRetryable={activityRetryable}
          onRetryActivity={onRetryActivity}
          activeStream={activeStream}
          onChangeStream={onChangeStream}
          showAllFeed={showAllFeed}
          onChangeShowAllFeed={onChangeShowAllFeed}
        />

        <NextQuestions questions={buildHomeNextQuestions(insights, topicsIndex)} className="mt-12" />

        <HomeCatalogAccessStrip liveDdkIndex={liveDdkIndex} />

        {aiDialogOpen && (
          <Suspense fallback={null}>
            <BuildWithAiDialog
              open={aiDialogOpen}
              onClose={() => setAiDialogOpen(false)}
              liveDdkIndex={liveDdkIndex}
            />
          </Suspense>
        )}
      </main>
    </GlossaryPageProvider>
  );
}
