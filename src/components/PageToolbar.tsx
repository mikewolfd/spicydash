import { ArrowLeft, ArrowRight } from 'lucide-react';
import { GLOBAL_SEARCH_PLACEHOLDER } from '../config/siteLinks';
import type { InsightDashboard, TopicLens } from '../types/entities';
import type { EntityArchetypeId } from '../types/navigation';
import { SearchBar } from './SearchBar';
import { AsyncState } from './ui/AsyncState';
import { Breadcrumb } from './ui/Breadcrumb';

/** Search box text, handlers and suggestion sources, passed unchanged to every page. */
export interface PageSearchProps {
  queryInput: string;
  onQueryChange: (val: string) => void;
  onSubmitSearch: (q: string) => void;
  onOpenInsight: (insight: InsightDashboard) => void;
  onOpenTopic: (topic: TopicLens) => void;
  onOpenArchetype: (archetype: EntityArchetypeId, key: string, displayName?: string) => void;
  insights: InsightDashboard[];
  topics: TopicLens[];
}

export function BackButton({ label, onBack }: { label: string; onBack: () => void }) {
  return (
    <button
      type="button"
      onClick={onBack}
      className="inline-flex min-h-11 sm:min-h-9 max-w-full items-center gap-1.5 self-start text-sm font-medium text-ink-secondary hover:text-link cursor-pointer min-w-0 text-left rounded-sm"
    >
      <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="truncate">{label}</span>
    </button>
  );
}

/**
 * The bar above every inner page: single truncated back-line and unified GlobalSearchBar
 * (hidden on narrow mobile phones when the 52px sticky header already exposes Search).
 */
export function PageToolbar({
  search,
  back,
  relatedLink,
}: {
  search: PageSearchProps;
  back?: { label: string; onBack: () => void };
  relatedLink?: { label: string; href: string };
}) {
  return (
    <div className={`${back ? '' : 'hidden sm:block '}border-b border-line bg-subtle`}>
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 py-2 sm:py-2.5">
        {back ? (
          <div className="min-w-0 flex-1 sm:flex-none sm:max-w-xs">
            <BackButton {...back} />
          </div>
        ) : (
          relatedLink && (
            <a
              href={relatedLink.href}
              className="sm:hidden inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-link hover:underline underline-offset-2 whitespace-nowrap"
            >
              <span>{relatedLink.label}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </a>
          )
        )}
        <div className="hidden sm:block w-full max-w-md">
          <SearchBar
            value={search.queryInput}
            onChange={search.onQueryChange}
            onSubmit={search.onSubmitSearch}
            onSelectInsight={search.onOpenInsight}
            onSelectTopic={search.onOpenTopic}
            onSelectArchetype={search.onOpenArchetype}
            insights={search.insights}
            topics={search.topics}
            variant="compact"
            placeholder={GLOBAL_SEARCH_PLACEHOLDER}
          />
        </div>
        {relatedLink && (
          <a
            href={relatedLink.href}
            className="hidden sm:inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-link hover:underline underline-offset-2 shrink-0 whitespace-nowrap"
          >
            <span>{relatedLink.label}</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </a>
        )}
      </div>
    </div>
  );
}

/** Heading and skeleton shown while the code for a page downloads. */
export function PageLoadingShell({
  title,
  subject,
  onGoHome,
  parent,
}: {
  title: string;
  subject: string;
  onGoHome: () => void;
  parent?: { label: string; href: string };
}) {
  return (
    <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-7 pb-16">
      <Breadcrumb
        items={[
          { label: 'Home', href: '#/', onClick: onGoHome },
          ...(parent ? [parent] : []),
          { label: title },
        ]}
        className="mb-3"
      />
      <h1 className="font-editorial font-normal text-2xl sm:text-3xl text-ink">{title}</h1>
      <AsyncState kind="loading" subject={subject} variant="cards" rows={4} className="mt-4" />
    </main>
  );
}
