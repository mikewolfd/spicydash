import { lazy, Suspense, useRef, useState } from 'react';
import type {
  EntityArchetypeId,
  FeedStream,
  InsightPillar,
} from '../types/navigation';
import type { LiveDdkIndex } from '../types/catalog';
import type {
  CrsTopicsIndexPayload,
  InsightDashboard,
  LiveActivityFeedPayload,
  NextQuestionLink,
  TopicLens,
} from '../types/entities';
import { HomeActivityFeedSection } from './home/HomeActivityFeedSection';
import { HomeCatalogAccessStrip } from './home/HomeCatalogAccessStrip';
import { HomeDashboardsSection } from './home/HomeDashboardsSection';
import { HomeHeroSection } from './home/HomeHeroSection';
import { HomeTopicsSection } from './home/HomeTopicsSection';
import { NextQuestions } from './ui/NextQuestions';
import { GlossaryPageProvider } from './ui/TermDef';

const BuildWithAiDialog = lazy(() =>
  import('./BuildWithAiDialog').then((module) => ({
    default: module.BuildWithAiDialog,
  }))
);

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
  activePillar: 'all' | InsightPillar;
  onChangePillar: (pillar: 'all' | InsightPillar) => void;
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
  activePillar,
  onChangePillar,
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

  const homeNextQuestions: NextQuestionLink[] = [
    {
      question: 'Which policy areas have the most bills this Congress?',
      href: '#/topics',
      hint: 'Browse all 32 official CRS policy areas with Congress trends.',
    },
    {
      question: 'How do all 26 research dashboards fit together?',
      href: '#/dashboards',
      hint: 'Explore every dashboard organized into 7 subject groups.',
    },
    {
      question: 'What federal rules, orders, or filings happened recently?',
      href: '#/activity',
      hint: 'Open the full recent federal activity stream.',
    },
  ];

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

        <HomeTopicsSection
          topicsIndex={topicsIndex}
          loading={topicsLoading}
          error={topicsError}
          onRetry={onRetryTopics}
        />

        <HomeDashboardsSection
          insights={insights}
          insightsLoading={insightsLoading}
          insightsSlow={insightsSlow}
          insightsError={insightsError}
          insightsRetryable={insightsRetryable}
          failedInsightCount={failedInsightCount}
          onRetryInsights={onRetryInsights}
          activePillar={activePillar}
          onChangePillar={onChangePillar}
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

        <NextQuestions questions={homeNextQuestions} className="mt-12" />

        <HomeCatalogAccessStrip liveDdkIndex={liveDdkIndex} />

        {aiDialogOpen && (
          <Suspense fallback={null}>
            <BuildWithAiDialog
              open={aiDialogOpen}
              onClose={() => setAiDialogOpen(false)}
              liveDdkIndex={liveDdkIndex}
              triggerRef={aiTriggerRef}
            />
          </Suspense>
        )}
      </main>
    </GlossaryPageProvider>
  );
}
