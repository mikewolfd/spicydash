import { useState } from 'react';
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
import { ExportConnectButton } from './ai/ExportConnectButton';
import { CoverageNote } from './ui/CoverageNote';
import { CardChart } from './blocks/charts/CardChart';
import { PageToolbar, type PageSearchProps } from './PageToolbar';
import { Breadcrumb } from './ui/Breadcrumb';
import { SelectField } from './ui/ControlRow';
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
  const [mobileGroup, setMobileGroup] = useState(selectedGroupId ?? 'all');
  const loadedInsights = new Map(
    search.insights
      .filter(isDashboardLoaded)
      .map((insight) => [insight.id, insight])
  );
  const pendingSlugs = new Set(
    search.insights
      .filter((insight) => insight.pending === true)
      .map((insight) => insight.id)
  );
  // Quarantine confirmed-pending optional dashboards out of the active grid (no dead Open links).
  const isQuarantined = (entry: (typeof DASHBOARD_CATALOG)[number]) =>
    entry.optional === true && pendingSlugs.has(entry.slug);

  const activeEntries = DASHBOARD_CATALOG.filter((e) => !isQuarantined(e));
  const quarantinedEntries = DASHBOARD_CATALOG.filter(isQuarantined);

  return (
    <div className="pb-16">
      <PageToolbar search={search} relatedLink={{ label: 'All topics', href: '#/topics' }} />

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-7 space-y-8 sm:space-y-10">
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
            These {activeEntries.length} dashboards are examples of what public records show
            about how the federal government spends, makes rules, and is influenced. They are free for
            anyone to use. Open one for its findings, charts and the records behind them.
          </p>
          <p className="mt-2 max-w-3xl text-sm sm:text-base text-ink-secondary leading-relaxed">
            The data behind them can answer many more questions
            {liveDdkIndex ? `: it has ${formatCatalogSize(liveDdkIndex)}` : ''}.
          </p>
          <div className="mt-3">
            <ExportConnectButton label="Export & Connect" />
          </div>
        </div>

        {/* Mobile collapsed category selector */}
        <div className="sm:hidden">
          <label htmlFor="dashboards-index-group-select" className="block text-xs font-semibold text-ink-secondary mb-1">
            Jump to category
          </label>
          <SelectField
            id="dashboards-index-group-select"
            value={mobileGroup}
            onChange={(e) => {
              const next = e.target.value;
              setMobileGroup(next);
              if (next !== 'all') {
                onSelectGroup(next);
                jumpToSectionById(dashboardGroupSectionId(next));
              }
            }}
          >
            <option value="all">All categories ({activeEntries.length})</option>
            {DASHBOARD_GROUPS.map((group) => {
              const count = getDashboardsInGroup(group.id).filter((e) => !isQuarantined(e)).length;
              return (
                <option key={group.id} value={group.id}>
                  {group.shortTitle} ({count})
                </option>
              );
            })}
          </SelectField>
        </div>

        <div className="hidden sm:block">
          <PageContents>
            {DASHBOARD_GROUPS.map((group) => {
              const isSelected = selectedGroupId === group.id;
              const count = getDashboardsInGroup(group.id).filter((e) => !isQuarantined(e)).length;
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
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-md border px-3 text-xs sm:text-sm font-medium transition-colors ${
                    isSelected
                      ? 'border-accent-line bg-tint text-link'
                      : 'border-line bg-card text-ink-secondary hover:border-accent-line hover:text-link'
                  }`}
                >
                  <span>{group.shortTitle}</span>
                  <span className="text-xs text-ink-muted tabular-nums">
                    ({count})
                  </span>
                </a>
              );
            })}
          </PageContents>
        </div>

        <div className="space-y-10">
          {DASHBOARD_GROUPS.map((group) => {
            const entries = getDashboardsInGroup(group.id).filter((e) => !isQuarantined(e));
            if (entries.length === 0) return null;
            return (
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
                  {entries.map((entry) => {
                    const live = loadedInsights.get(entry.slug);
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
            );
          })}
        </div>

        {quarantinedEntries.length > 0 && (
          <section
            aria-labelledby="pending-dashboards-heading"
            className="border-t border-line pt-6 text-sm text-ink-secondary"
          >
            <h2 id="pending-dashboards-heading" className="text-sm font-semibold text-ink">
              Pending data releases ({quarantinedEntries.length})
            </h2>
            <p className="mt-1">
              These staged dashboards are withheld from the main grid until their upstream tables
              publish:{' '}
              {quarantinedEntries.map((entry) => entry.title).join('; ')}.
            </p>
          </section>
        )}

        <NextQuestions askAi={GENERAL_AI_QUESTIONS} questions={withGeneralQuestions([], '#/dashboards')} />
      </main>
    </div>
  );
}
