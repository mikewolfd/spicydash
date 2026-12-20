import { ArrowLeft, Home } from 'lucide-react';
import type { EntityArchetypeId } from '../types/navigation';
import type { InsightDashboard, TopicLens } from '../types/entities';
import { SearchBar } from './SearchBar';
import { AsyncState } from './ui/AsyncState';
import { Button } from './ui/Button';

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
    <main className="mx-auto max-w-4xl px-4 sm:px-6 pt-8 pb-20">
      <button
        type="button"
        onClick={onBack}
        className="mb-6 inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 text-sm font-medium text-ink-secondary hover:text-link cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{backLabel}</span>
      </button>

      {card}
    </main>
  );
}
