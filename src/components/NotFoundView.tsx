import { ArrowLeft, Home } from 'lucide-react';
import type { EntityArchetypeId } from '../types/navigation';
import type { InsightDashboard, TopicLens } from '../types/entities';
import { SearchBar } from './SearchBar';
import { Button } from './ui/Button';
import { Card } from './ui/Card';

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
  onOpenArchetype?: (archetype: EntityArchetypeId, key: string) => void;
  insights?: InsightDashboard[];
}

/**
 * Shared error/missing view for unknown paths, topics, dashboards, and record IDs (CL-UX-1 B4).
 * Offers search and a way home, never a Retry button that cannot succeed.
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
}: NotFoundViewProps) {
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

      <Card as="section" className="p-8">
        <h1 className="font-editorial font-normal text-2xl sm:text-3xl text-ink">
          {heading}
        </h1>
        <p className="mt-2 text-sm sm:text-base leading-relaxed text-ink-secondary max-w-2xl">
          {detail}
        </p>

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

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button variant="primary" onClick={onGoHome}>
            <Home className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Go to home</span>
          </Button>
          <Button variant="secondary" onClick={onBack}>
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{backLabel}</span>
          </Button>
        </div>
      </Card>
    </main>
  );
}
