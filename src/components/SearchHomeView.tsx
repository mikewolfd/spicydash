import { useRef, useState } from 'react';
import type {
  EntityArchetypeId,
  FeedStream,
  InsightPillar,
} from '../types/navigation';
import type { LiveDdkIndex } from '../types/catalog';
import type {
  InsightDashboard,
  LiveActivityFeedPayload,
  TopicLens,
} from '../types/entities';
import { BuildWithAiDialog } from './BuildWithAiDialog';
import { HomeActivityFeedSection } from './home/HomeActivityFeedSection';
import { HomeCatalogAccessStrip } from './home/HomeCatalogAccessStrip';
import { HomeDashboardsSection } from './home/HomeDashboardsSection';
import { HomeHeroSection } from './home/HomeHeroSection';

interface SearchHomeViewProps {
  query: string;
  onQueryChange: (value: string) => void;
  onSubmitSearch: (query: string) => void;
  onOpenInsight: (insight: InsightDashboard) => void;
  onOpenTopic: (topic: TopicLens) => void;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string) => void;
  liveDdkIndex: LiveDdkIndex | null;
  insights: InsightDashboard[];
  insightsLoading: boolean;
  insightsError: string | null;
  failedInsightCount?: number;
  onRetryInsights: () => void;
  activityFeed: LiveActivityFeedPayload | null;
  activityLoading: boolean;
  activityError: string | null;
  onRetryActivity: () => void;
  activePillar: 'all' | InsightPillar;
  onChangePillar: (pillar: 'all' | InsightPillar) => void;
  showAllInsights: boolean;
  onChangeShowAllInsights: (show: boolean) => void;
  activeStream: FeedStream;
  onChangeStream: (stream: FeedStream) => void;
  showAllFeed: boolean;
  onChangeShowAllFeed: (show: boolean) => void;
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
  insightsError,
  failedInsightCount = 0,
  onRetryInsights,
  activityFeed,
  activityLoading,
  activityError,
  onRetryActivity,
  activePillar,
  onChangePillar,
  showAllInsights,
  onChangeShowAllInsights,
  activeStream,
  onChangeStream,
  showAllFeed,
  onChangeShowAllFeed,
}: SearchHomeViewProps) {
  const [aiDialogOpen, setAiDialogOpen] = useState(false);
  const aiTriggerRef = useRef<HTMLButtonElement | null>(null);

  return (
    <main className="mx-auto max-w-[1160px] px-4 sm:px-6 pb-16">
      <HomeHeroSection
        query={query}
        onQueryChange={onQueryChange}
        onSubmitSearch={onSubmitSearch}
        onOpenInsight={onOpenInsight}
        onOpenTopic={onOpenTopic}
        onOpenArchetype={onOpenArchetype}
        insights={insights}
      />

      <HomeDashboardsSection
        insights={insights}
        insightsLoading={insightsLoading}
        insightsError={insightsError}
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
        activityError={activityError}
        onRetryActivity={onRetryActivity}
        activeStream={activeStream}
        onChangeStream={onChangeStream}
        showAllFeed={showAllFeed}
        onChangeShowAllFeed={onChangeShowAllFeed}
      />

      <HomeCatalogAccessStrip liveDdkIndex={liveDdkIndex} />

      <BuildWithAiDialog
        open={aiDialogOpen}
        onClose={() => setAiDialogOpen(false)}
        liveDdkIndex={liveDdkIndex}
        triggerRef={aiTriggerRef}
      />
    </main>
  );
}
