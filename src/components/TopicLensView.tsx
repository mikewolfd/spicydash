import { useEffect } from 'react';
import { sisterLinkOfTopic } from '../utils/sisterLinks';
import { useTopicBriefing } from '../hooks/useTopicBriefing';
import type { TopicBriefingPayload, TopicLens } from '../types/entities';
import { aiQuestionsOfTopic } from '../utils/aiQuestions';
import { AskAiQuestions } from './ai/AskAiQuestions';
import { DataTableBlock } from './blocks/DataTableBlock';
import { NotFoundView } from './NotFoundView';
import { ShareButton } from './ShareButton';
import { PageToolbar, type PageSearchProps } from './PageToolbar';
import { SisterSiteNote } from './SisterSites';
import {
  TopicBills,
  TopicPeople,
  TopicRelated,
  TopicReports,
  TopicRules,
} from './topic/TopicSections';
import { AsyncState } from './ui/AsyncState';
import { StatutoryLifecycleRail } from './ui/StatutoryLifecycleRail';
import { Breadcrumb } from './ui/Breadcrumb';
import { NextQuestions } from './ui/NextQuestions';
import { PageContents } from './ui/PageContents';
import { ShowTheData } from './ui/ShowTheData';
import { StatGrid } from './ui/StatGrid';
import { StatTile } from './ui/StatTile';

interface TopicLensViewProps extends PageSearchProps {
  topicId: string;
  topic: TopicLens | null;
  onBack: () => void;
  onGoHome: () => void;
  backLabel: string;
  /** Reports the name for the browser tab and the Back link. */
  onTitleResolved?: (title: string) => void;
}

/** Whether the topic is an official policy area, or which ones it belongs to. */
function TopicOrigin({ briefing }: { briefing: TopicBriefingPayload }) {
  const { kind, parentTopics } = briefing;
  if (kind === 'area') return <>Official policy area of Congress</>;
  if (parentTopics.length === 0) return <>Policy topic</>;
  return (
    <>
      Part of{' '}
      {parentTopics.map((parent, i) => (
        <span key={parent.slug}>
          {i > 0 && ' and '}
          <a
            href={`#/topic/${encodeURIComponent(parent.slug)}`}
            className="text-link underline-offset-2 hover:underline"
          >
            {parent.name}
          </a>
        </span>
      ))}
    </>
  );
}

function TopicBriefingBody({ briefing }: { briefing: TopicBriefingPayload }) {
  return (
    <>
      {briefing.stats.length > 0 && (
        <section aria-label="Topic in numbers">
          <StatGrid>
            {briefing.stats.map((stat) => (
              <StatTile
                key={stat.label}
                label={stat.label}
                value={stat.value}
                unit={stat.unit}
                sublabel={stat.plainNote}
                scopeNote={stat.scopeNote}
              />
            ))}
          </StatGrid>
        </section>
      )}
      <PageContents />
      <AskAiQuestions id="topic-ask-ai" heading="Go deeper with your AI" questions={aiQuestionsOfTopic(briefing)}>
        This page shows basic facts about recent activity on {briefing.name}. For insights, such as
        what people say about a rule and which themes keep coming up, use your AI app with the data.
      </AskAiQuestions>
      <TopicRules briefing={briefing} />
      <TopicBills briefing={briefing} />
      <TopicReports briefing={briefing} />
      <TopicPeople briefing={briefing} />
      <TopicRelated briefing={briefing} />
      <NextQuestions questions={briefing.nextQuestions} />
      <SisterSiteNote link={sisterLinkOfTopic(briefing.name)} />
      {briefing.tables.length > 0 && (
        <ShowTheData
          label="Show the data"
          description="Longer lists of the rules, bills, reports, and lobbying issues on this page."
        >
          {briefing.tables.map((table) => (
            <DataTableBlock key={table.id} section={table} />
          ))}
        </ShowTheData>
      )}
    </>
  );
}

export function TopicLensView({
  topicId,
  topic,
  onBack,
  onGoHome,
  backLabel,
  onTitleResolved,
  ...search
}: TopicLensViewProps) {
  const { briefing, notFound, loading, slow, error, errorRetryable, retry } =
    useTopicBriefing(topicId);

  // The address holds only a slug, so until a real name arrives the heading stays general
  const resolvedName = briefing?.name ?? topic?.name ?? null;
  const displayName = resolvedName ?? 'Policy topic';

  const titleToReport = notFound ? 'Topic not found' : resolvedName;
  useEffect(() => {
    if (titleToReport) onTitleResolved?.(titleToReport);
  }, [titleToReport, onTitleResolved]);

  if (notFound) {
    return (
      <NotFoundView
        heading="Topic not found"
        detail="We could not find this policy topic. Search below, or pick one from the list of all topics."
        missingName={topicId}
        backLabel={backLabel}
        onBack={onBack}
        onGoHome={onGoHome}
        searchQuery={search.queryInput}
        onSearchQueryChange={search.onQueryChange}
        onSubmitSearch={search.onSubmitSearch}
        onOpenInsight={search.onOpenInsight}
        onOpenTopic={search.onOpenTopic}
        onOpenArchetype={search.onOpenArchetype}
        insights={search.insights}
        topics={search.topics}
      />
    );
  }

  return (
    <div className="pb-16">
      <PageToolbar search={search} back={{ label: backLabel, onBack }} />

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-7 space-y-8">
        <div>
          <Breadcrumb
            items={[
              { label: 'Home', href: '#/', onClick: onGoHome },
              { label: 'Topics', href: '#/topics' },
              { label: displayName },
            ]}
            className="mb-3"
          />
          <h1 className="font-editorial font-normal text-2xl sm:text-3xl text-ink">
            {displayName}
          </h1>
          {briefing && (
            <>
              <p
                data-lead-insight="true"
                className="mt-2 max-w-3xl text-sm sm:text-base text-ink leading-relaxed"
              >
                {briefing.plainSummary}
              </p>
              <p className="mt-1.5 text-xs text-ink-secondary">
                <TopicOrigin briefing={briefing} />
                {briefing.updatedDate && ` · Updated ${briefing.updatedDate}`}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <ShareButton page={{ kind: 'topic', id: briefing.slug }} title={briefing.name} />
              </div>
            </>
          )}
        </div>

        {briefing?.kind === 'subject' && <StatutoryLifecycleRail subject={briefing.name} />}

        {loading && !briefing && (
          <div className="min-h-96">
            <AsyncState
              kind={slow ? 'slow' : 'loading'}
              subject={resolvedName ? `the ${resolvedName} topic` : 'this topic'}
              variant="cards"
              rows={4}
            />
          </div>
        )}

        {error && !briefing && (
          <AsyncState
            kind="failed"
            subject="topic"
            title="Could not load this topic"
            detail={error}
            retryable={errorRetryable}
            onRetry={retry}
          />
        )}

        {briefing && <TopicBriefingBody briefing={briefing} />}
      </main>
    </div>
  );
}
