import { ArrowRight } from 'lucide-react';
import {
  DASHBOARD_CATALOG,
  DASHBOARD_GROUPS,
  getDashboardsInGroup,
} from '../data/dashboardCatalog';
import { isDashboardLoaded } from '../data/dashboardDirectory';
import { dashboardGroupSectionId } from '../hooks/useCivicRouter';
import type { LiveDdkIndex } from '../types/catalog';
import { GENERAL_AI_QUESTIONS } from '../utils/aiQuestions';
import { isPlainLeftClick, jumpToSectionById } from '../utils/destinationModel';
import { formatCatalogSize } from '../utils/formatters';
import { withGeneralQuestions } from '../utils/pageNextQuestions';
import { AskAiButton } from './ai/AskAiButton';
import { CoverageNote } from './ui/CoverageNote';
import { CardChart } from './blocks/charts/CardChart';
import { CustomAnalysisNote } from './CustomAnalysisNote';
import { PageToolbar, type PageSearchProps } from './PageToolbar';
import { Breadcrumb } from './ui/Breadcrumb';
import { NextQuestions } from './ui/NextQuestions';
import { PageContents } from './ui/PageContents';
import { GlossaryText } from './ui/TermDef';

interface DashboardsIndexViewProps extends PageSearchProps {
  onGoHome: () => void;
  liveDdkIndex: LiveDdkIndex | null;
  /** Subject group named in the address; the router scrolls to it. */
  selectedGroupId?: string;
  onSelectGroup: (groupId: string) => void;
}

export function DashboardsIndexView({
  onGoHome,
  liveDdkIndex,
  selectedGroupId,
  onSelectGroup,
  ...search
}: DashboardsIndexViewProps) {
  const liveInsights = new Map(
    search.insights
      .filter(isDashboardLoaded)
      .map((insight) => [insight.id, insight])
  );

  return (
    <div className="pb-16">
      <PageToolbar search={search} relatedLink={{ label: 'All topics', href: '#/topics' }} />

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
            These {DASHBOARD_CATALOG.length} dashboards are examples of what public records show
            about how the federal government spends, makes rules, and is influenced. They are free for
            anyone to use. Open one for its findings, charts and the records behind them.
          </p>
          <p className="mt-2 max-w-3xl text-sm sm:text-base text-ink-secondary leading-relaxed">
            The data behind them can answer many more questions
            {liveDdkIndex ? `: it has ${formatCatalogSize(liveDdkIndex)}` : ''}.{' '}
            <AskAiButton
              label="Ask your own with your AI app"
              className="inline-flex min-h-11 sm:min-h-6 items-center font-semibold text-link hover:underline underline-offset-2 cursor-pointer"
            />
            .
          </p>
          <CustomAnalysisNote className="mt-2 max-w-3xl text-sm sm:text-base text-ink-secondary leading-relaxed" />
        </div>

        <PageContents>
          {DASHBOARD_GROUPS.map((group) => {
            const isSelected = selectedGroupId === group.id;
            return (
              <a
                key={group.id}
                href={`#/dashboards?group=${encodeURIComponent(group.id)}`}
                aria-current={isSelected ? 'location' : undefined}
                onClick={(e) => {
                  if (!isPlainLeftClick(e)) return;
                  e.preventDefault();
                  onSelectGroup(group.id);
                  jumpToSectionById(dashboardGroupSectionId(group.id));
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
        </PageContents>

        <div className="space-y-10">
          {DASHBOARD_GROUPS.map((group) => (
            <section
              key={group.id}
              id={dashboardGroupSectionId(group.id)}
              aria-labelledby={`group-heading-${group.id}`}
              className="scroll-mt-24 border-t border-line pt-7 focus:outline-none"
            >
              <h2
                id={`group-heading-${group.id}`}
                className="font-editorial font-normal text-2xl text-ink"
              >
                {group.title}
              </h2>
              <p className="mt-1 max-w-2xl text-sm text-ink-secondary leading-relaxed">
                <GlossaryText text={group.summary} />
              </p>

              <ul className="mt-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {getDashboardsInGroup(group.id).map((entry) => {
                  const live = liveInsights.get(entry.slug);
                  const headline = live?.cardHeadline.trim();
                  return (
                    <li key={entry.slug} className="min-w-0">
                      <a
                        href={`#/dashboard/${encodeURIComponent(entry.slug)}`}
                        className="group flex h-full flex-col justify-between rounded-lg border border-line bg-card p-5 transition-colors hover:border-accent-line hover:bg-subtle"
                      >
                        <div>
                          <h3 className="text-base font-semibold text-ink group-hover:text-link group-hover:underline underline-offset-2 leading-snug">
                            {entry.title}
                          </h3>
                          {headline && (
                            <p className="mt-2 text-sm font-medium text-ink leading-relaxed">
                              {headline}
                            </p>
                          )}
                          {!headline && (
                            <p className="mt-2 text-sm text-ink-secondary leading-relaxed">
                              {entry.cardSummary}
                            </p>
                          )}
                          <CoverageNote compact note={entry.coverageNote} />
                          <CardChart chart={live?.comparisonChart} />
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
                  );
                })}
              </ul>
            </section>
          ))}
        </div>

        <NextQuestions askAi={GENERAL_AI_QUESTIONS} questions={withGeneralQuestions([], '#/dashboards')} />
      </main>
    </div>
  );
}
