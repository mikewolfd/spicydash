import { ArrowRight } from 'lucide-react';
import {
  DASHBOARD_CATALOG_26,
  DASHBOARD_GROUPS,
  getDashboardsInGroup,
} from '../data/dashboardCatalog';
import type { EntityArchetypeId } from '../types/navigation';
import type {
  InsightDashboard,
  NextQuestionLink,
  TopicLens,
} from '../types/entities';
import { SearchBar } from './SearchBar';
import { Breadcrumb } from './ui/Breadcrumb';
import { NextQuestions } from './ui/NextQuestions';

interface DashboardsIndexViewProps {
  queryInput: string;
  onQueryChange: (val: string) => void;
  onSubmitSearch: (q: string) => void;
  onGoHome: () => void;
  onOpenInsight: (insight: InsightDashboard) => void;
  onOpenTopic: (topic: TopicLens) => void;
  onOpenArchetype: (
    archetype: EntityArchetypeId,
    key: string,
    displayName?: string
  ) => void;
  insights: InsightDashboard[];
  topics: TopicLens[];
  initialGroupId?: string;
}

const INDEX_NEXT_QUESTIONS: NextQuestionLink[] = [
  {
    question: 'Which policy areas have the most bills this Congress?',
    href: '#/topics',
    hint: 'Browse all 32 official CRS policy areas with live Congress trends.',
  },
  {
    question: 'What federal rules, orders, or filings happened recently?',
    href: '#/activity',
    hint: 'Scan the latest dated federal activity across branches.',
  },
  {
    question: 'Who lobbied Congress or funded outside election ads?',
    href: '#/dashboard/lobbying-and-outside-spending',
    hint: 'Open lobbying disclosures, outside spenders, and FEC legal matters.',
  },
];

export function DashboardsIndexView({
  queryInput,
  onQueryChange,
  onSubmitSearch,
  onGoHome,
  onOpenInsight,
  onOpenTopic,
  onOpenArchetype,
  insights,
  topics,
  initialGroupId,
}: DashboardsIndexViewProps) {
  return (
    <div className="pb-16">
      <div className="border-b border-line bg-subtle">
        <div className="mx-auto flex max-w-6xl flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-6 py-3">
          <div className="w-full sm:max-w-md">
            <SearchBar
              value={queryInput}
              onChange={onQueryChange}
              onSubmit={onSubmitSearch}
              onSelectInsight={onOpenInsight}
              onSelectTopic={onOpenTopic}
              onSelectArchetype={onOpenArchetype}
              insights={insights}
              topics={topics}
              variant="compact"
            />
          </div>
          <a
            href="#/topics"
            className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 text-sm font-semibold text-link hover:underline underline-offset-2 self-start sm:self-auto"
          >
            <span>All 32 topics</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </a>
        </div>
      </div>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-7 space-y-10">
        <div>
          <Breadcrumb
            items={[
              { label: 'Home', href: '#/', onClick: onGoHome },
              { label: 'Dashboards' },
            ]}
            className="mb-3"
          />
          <h1 className="font-editorial font-normal text-2xl sm:text-3xl text-ink">
            Dashboards
          </h1>
          <p className="mt-2 max-w-3xl text-sm sm:text-base text-ink-secondary leading-relaxed">
            Explore {DASHBOARD_CATALOG_26.length} research dashboards organized into{' '}
            {DASHBOARD_GROUPS.length} plain-English subject groups. Each dashboard opens with
            computed takeaways and charts before the underlying records.
          </p>

          <dl className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-lg border border-line bg-card px-4 py-3">
              <dt className="text-xs font-medium text-ink-secondary">Dashboards</dt>
              <dd className="mt-0.5 text-xl font-semibold text-ink tabular-nums">
                {DASHBOARD_CATALOG_26.length}
              </dd>
            </div>
            <div className="rounded-lg border border-line bg-card px-4 py-3">
              <dt className="text-xs font-medium text-ink-secondary">Subject groups</dt>
              <dd className="mt-0.5 text-xl font-semibold text-ink tabular-nums">
                {DASHBOARD_GROUPS.length}
              </dd>
            </div>
            <div className="rounded-lg border border-line bg-card px-4 py-3">
              <dt className="text-xs font-medium text-ink-secondary">Policy topics</dt>
              <dd className="mt-0.5 text-xl font-semibold text-ink tabular-nums">
                {topics.length > 0 ? topics.length : 32}
              </dd>
            </div>
            <div className="rounded-lg border border-line bg-card px-4 py-3">
              <dt className="text-xs font-medium text-ink-secondary">Largest group</dt>
              <dd className="mt-0.5 text-xl font-semibold text-ink tabular-nums">
                {Math.max(...DASHBOARD_GROUPS.map((g) => g.dashboardSlugs.length))}
              </dd>
            </div>
          </dl>

          <nav
            aria-label="Dashboard groups"
            className="mt-5 flex flex-wrap gap-2"
          >
            {DASHBOARD_GROUPS.map((group) => {
              const isSelected = initialGroupId === group.id;
              return (
                <a
                  key={group.id}
                  href={`#group-${group.id}`}
                  onClick={(e) => {
                    e.preventDefault();
                    document.getElementById(`group-${group.id}`)?.scrollIntoView({
                      behavior: 'smooth',
                      block: 'start',
                    });
                  }}
                  className={`inline-flex min-h-11 sm:min-h-9 items-center gap-1.5 rounded-md border px-3 text-xs sm:text-sm font-medium transition-colors ${
                    isSelected
                      ? 'border-accent-line bg-tint text-link'
                      : 'border-line bg-card text-ink-secondary hover:border-accent-line hover:text-link'
                  }`}
                >
                  <span>{group.shortTitle}</span>
                  <span className="text-xs text-ink-muted tabular-nums">
                    ({group.dashboardSlugs.length})
                  </span>
                </a>
              );
            })}
          </nav>
        </div>

        <div className="space-y-10">
          {DASHBOARD_GROUPS.map((group) => {
            const entries = getDashboardsInGroup(group.id);
            return (
              <section
                key={group.id}
                id={`group-${group.id}`}
                aria-labelledby={`group-heading-${group.id}`}
                className="scroll-mt-24 border-t border-line pt-7"
              >
                <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                  <h2
                    id={`group-heading-${group.id}`}
                    className="font-editorial font-normal text-2xl text-ink"
                  >
                    {group.title}
                  </h2>
                  <span className="text-xs font-medium text-ink-secondary tabular-nums">
                    {entries.length} {entries.length === 1 ? 'dashboard' : 'dashboards'}
                  </span>
                </div>
                <p className="mt-1 max-w-2xl text-sm text-ink-secondary leading-relaxed">
                  {group.summary}
                </p>

                <ul className="mt-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {entries.map((entry) => (
                    <li key={entry.slug} className="min-w-0">
                      <a
                        href={`#/dashboard/${encodeURIComponent(entry.slug)}`}
                        className="group flex h-full flex-col justify-between rounded-lg border border-line bg-card p-5 transition-colors hover:border-accent-line hover:bg-subtle"
                      >
                        <div>
                          <h3 className="text-base font-semibold text-ink group-hover:text-link group-hover:underline underline-offset-2 leading-snug">
                            {entry.title}
                          </h3>
                          <p className="mt-2 text-sm text-ink-secondary leading-relaxed">
                            {entry.cardSummary}
                          </p>
                        </div>
                        <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-link">
                          <span>Open dashboard</span>
                          <ArrowRight
                            className="h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5"
                            aria-hidden="true"
                          />
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>

        <NextQuestions questions={INDEX_NEXT_QUESTIONS} />
      </main>
    </div>
  );
}
