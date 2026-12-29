import { ArrowLeft, Home } from 'lucide-react';
import type { EntityArchetypeId } from '../types/navigation';
import type { InsightDashboard, TopicLens } from '../types/entities';
import { findCloseMatches, withGeneralQuestions } from '../utils/pageNextQuestions';
import { BackButton } from './PageToolbar';
import { SearchBar } from './SearchBar';
import { AsyncState } from './ui/AsyncState';
import { Breadcrumb } from './ui/Breadcrumb';
import { Button } from './ui/Button';
import { ExternalLink } from './ui/ExternalLink';
import { NextQuestions } from './ui/NextQuestions';

export interface NotFoundViewProps {
  heading: string;
  detail: string;
  /** The part of the address that matched nothing; used to suggest pages with a similar name. */
  missingName?: string;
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
  /** Where the government publishes a record that we do not have. */
  officialPage?: { url: string; label: string };
}

/**
 * Shared error/missing view for unknown paths, topics, dashboards, and record IDs (CL-UX-1 B4, UX-24).
 * Uses AsyncState kind="not-found" and never renders a Retry button.
 */
export function NotFoundView({
  heading,
  detail,
  missingName = '',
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
  officialPage,
}: NotFoundViewProps) {
  const closeMatches = findCloseMatches(missingName, insights, topics);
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
          {!/\bhome$/i.test(backLabel) && (
            <Button variant="secondary" onClick={onBack}>
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{backLabel}</span>
            </Button>
          )}
        </>
      }
    >
      {officialPage && (
        <p className="mt-4">
          <ExternalLink href={officialPage.url}>{officialPage.label}</ExternalLink>
        </p>
      )}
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
          submitVariant="secondary"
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
        <BackButton label={backLabel} onBack={onBack} />
      </div>

      <Breadcrumb
        items={[
          { label: 'Home', href: '#/', onClick: onGoHome },
          { label: heading },
        ]}
      />

      {card}

      {closeMatches.length > 0 && (
        <NextQuestions heading="Pages with a similar name" questions={closeMatches} />
      )}
      <NextQuestions questions={withGeneralQuestions([])} />
    </main>
  );
}
