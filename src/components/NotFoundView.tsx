import { ArrowLeft, Home } from 'lucide-react';
import type { EntityArchetypeId } from '../types/navigation';
import type { InsightDashboard, TopicLens } from '../types/entities';
import { SearchBar } from './SearchBar';
import { AsyncState } from './ui/AsyncState';
import { Breadcrumb } from './ui/Breadcrumb';
import { Button } from './ui/Button';
import { NextQuestions } from './ui/NextQuestions';

export interface NotFoundViewProps {
  heading: string;
  detail: string;
  backLabel: string;
  onBack: () => void;
  onGoHome: () => void;
  searchQuery: string;
  onSearchQueryChange: (val: string) => void;
  onSubmitSearch: (query: string) => void;
  onOpenInsight?: (insight: InsightDashboard) => void;
  onOpenTopic?: (topic: TopicLens) => void;
  onOpenArchetype?: (archetype: EntityArchetypeId, key: string, displayName?: string) => void;
  insights?: InsightDashboard[];
  topics?: TopicLens[];
  omitShellHeading?: boolean;
}

/**
 * Shared error/missing view for unknown paths, topics, dashboards, and record IDs (CL-UX-1 B4, UX-24).
 * Uses AsyncState kind="not-found" and never renders a Retry button.
 */
export function NotFoundView({
  heading,
  detail,
  backLabel,
  onBack,
  onGoHome,
  searchQuery,
  onSearchQueryChange,
  onSubmitSearch,
  onOpenInsight,
  onOpenTopic,
  onOpenArchetype,
  insights = [],
  topics = [],
  omitShellHeading = false,
}: NotFoundViewProps) {
  const card = (
    <AsyncState
      kind="not-found"
      title={omitShellHeading ? undefined : heading}
      detail={detail}
      className={omitShellHeading ? 'mt-4 max-w-none' : 'max-w-none'}
      action={
        <>
          <Button variant="primary" onClick={onGoHome}>
            <Home className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Go to home</span>
          </Button>
          <Button variant="secondary" onClick={onBack}>
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{backLabel}</span>
          </Button>
        </>
      }
    >
      <div className="mt-6 max-w-xl">
        <SearchBar
          value={searchQuery}
          onChange={onSearchQueryChange}
          onSubmit={onSubmitSearch}
          onSelectInsight={onOpenInsight}
          onSelectTopic={onOpenTopic}
          onSelectArchetype={onOpenArchetype}
          insights={insights}
          topics={topics}
          variant="compact"
          submitVariant="primary"
        />
      </div>
    </AsyncState>
  );

  if (omitShellHeading) {
    return card;
  }

  return (
    <main className="mx-auto max-w-4xl px-4 sm:px-6 pt-8 pb-20 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 text-sm font-medium text-ink-secondary hover:text-link cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{backLabel}</span>
        </button>
      </div>

      <Breadcrumb
        items={[
          { label: 'Home', href: '#/', onClick: onGoHome },
          { label: heading },
        ]}
      />

      {card}

      <NextQuestions
        questions={[
          {
            question: 'Browse all 26 research dashboards',
            href: '#/dashboards',
            hint: 'Organized into 7 plain-language subject groups.',
          },
          {
            question: 'Explore all 32 official CRS policy areas',
            href: '#/topics',
            hint: 'See live bill counts and Congress trends by policy area.',
          },
          {
            question: 'Check recent federal activity',
            href: '#/activity',
            hint: 'Rules, executive orders, bills, and filings.',
          },
        ]}
      />
    </main>
  );
}
