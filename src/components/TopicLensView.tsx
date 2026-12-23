import { useEffect } from 'react';
import { ArrowRight } from 'lucide-react';
import { useTopicBriefing } from '../hooks/useTopicBriefing';
import type { TopicBriefingPayload, TopicLens } from '../types/entities';
import { buildDestinationHref } from '../utils/destinationModel';
import { formatUsdCompact } from '../utils/formatters';
import { formatHumanSourceTableName } from '../utils/homepageFormatting';
import { BarList } from './blocks/charts/BarList';
import { ColumnChart } from './blocks/charts/ColumnChart';
import { DataTableBlock } from './blocks/DataTableBlock';
import { NotFoundView } from './NotFoundView';
import { PageToolbar, type PageSearchProps } from './PageToolbar';
import { AsyncState } from './ui/AsyncState';
import { Breadcrumb } from './ui/Breadcrumb';
import { NextQuestions } from './ui/NextQuestions';
import { ShowTheData } from './ui/ShowTheData';
import { StatGrid } from './ui/StatGrid';
import { StatTile } from './ui/StatTile';

const BILLS_SOURCE_TABLE = 'congress_bills';

interface TopicLensViewProps extends PageSearchProps {
  topicId: string;
  topic: TopicLens | null;
  onBack: () => void;
  onGoHome: () => void;
  backLabel: string;
  /** Reports the name for the browser tab and the Back link. */
  onTitleResolved?: (title: string) => void;
}

function pluralize(count: number, singular: string): string {
  return `${count.toLocaleString('en-US')} ${count === 1 ? singular : `${singular}s`}`;
}

function CongressTrendChart({ briefing }: { briefing: TopicBriefingPayload }) {
  const trend = briefing.congressTrend;
  if (trend.length === 0) {
    return (
      <p className="text-sm text-ink-secondary">
        No dated Congress counts are recorded for {briefing.name} in our data.
      </p>
    );
  }
  return (
    <section
      aria-labelledby="topic-trend-heading"
      className="rounded-lg border border-line bg-card p-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
        <h2 id="topic-trend-heading" className="font-editorial text-xl font-semibold text-ink">
          Bills by Congress ({briefing.congressSpan})
        </h2>
        <span className="text-xs text-ink-secondary">
          Source: {formatHumanSourceTableName(BILLS_SOURCE_TABLE)}
          {briefing.updatedDate && ` · Updated ${briefing.updatedDate}`}
        </span>
      </div>
      <ColumnChart
        readoutTestId="topic-trend-readout"
        ariaLabel={`Bar chart showing ${briefing.name} bill counts from ${trend[0].label} through ${trend[trend.length - 1].label} Congress`}
        columns={trend.map((pt) => ({
          id: String(pt.congress),
          label: pt.label,
          value: pt.billCount,
          valueLabel: pt.billCount.toLocaleString('en-US'),
          reading: `${pt.label} Congress: ${pluralize(pt.billCount, 'bill')}${
            pt.congress === briefing.currentCongress ? ' so far' : ''
          }`,
        }))}
      />
    </section>
  );
}

function RankedActorsCard({
  heading,
  actors,
  emptyNote,
  noun,
}: {
  heading: string;
  actors: TopicBriefingPayload['busiestCommittees'];
  emptyNote?: string;
  noun: string;
}) {
  if (actors.length === 0) {
    return (
      <p className="rounded-lg border border-line bg-card px-4 py-3 text-sm text-ink-secondary">
        {emptyNote || `No matching ${noun} appear in our data.`}
      </p>
    );
  }
  const maxCount = Math.max(1, ...actors.map((a) => a.count));
  return (
    <section className="rounded-lg border border-line bg-card p-5">
      <h2 className="font-editorial text-xl font-semibold text-ink">{heading}</h2>
      <ul className="mt-3 space-y-2.5">
        {actors.map((actor) => {
          const pct = Math.max(4, Math.round((actor.count / maxCount) * 100));
          return (
            <li key={actor.key} className="space-y-1">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <a
                  href={`#/entity/${encodeURIComponent(actor.archetype)}/${encodeURIComponent(actor.key)}`}
                  className="inline-flex min-h-11 sm:min-h-6 items-center font-medium text-link hover:underline underline-offset-2 min-w-0"
                >
                  {actor.name}
                </a>
                <span className="shrink-0 text-xs font-semibold text-ink-secondary tabular-nums">
                  {pluralize(actor.count, 'bill')}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-sm bg-subtle overflow-hidden">
                <div
                  className="h-full rounded-sm bg-accent-line"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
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
                Official CRS policy area
                {briefing.updatedDate && ` · Updated ${briefing.updatedDate}`}
              </p>
            </>
          )}
        </div>

        {loading && !briefing && (
          <div className="min-h-96">
            <AsyncState
              kind={slow ? 'slow' : 'loading'}
              subject={resolvedName ? `${resolvedName} policy area` : 'this policy area'}
              variant="cards"
              rows={4}
            />
          </div>
        )}

        {error && !briefing && (
          <AsyncState
            kind="failed"
            subject="policy area"
            title="Could not load this policy area"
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

/**
 * Lobbying records carry issue codes, never topic names, so the link filters by
 * code. One search cannot hold several codes, so those open the full issue list.
 */
function buildLobbyingHref(issueCodes: string[]): string | undefined {
  return buildDestinationHref({
    kind: 'dashboard',
    insightId: 'lobbying-and-outside-spending',
    explorer: { tab: 'issues', ...(issueCodes.length === 1 ? { query: issueCodes[0] } : {}) },
  });
}

function TopicBriefingBody({ briefing }: { briefing: TopicBriefingPayload }) {
  return (
    <>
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

      <CongressTrendChart briefing={briefing} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <RankedActorsCard
          heading="Busiest committees"
          actors={briefing.busiestCommittees}
          emptyNote={briefing.missingNotes.committees}
          noun="committees"
        />
        <RankedActorsCard
          heading="Most active bill sponsors"
          actors={briefing.topSponsors}
          emptyNote={briefing.missingNotes.sponsors}
          noun="sponsors"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {briefing.agencies.length > 0 ? (
          <section className="rounded-lg border border-line bg-card p-5">
            <h2 className="font-editorial text-xl font-semibold text-ink">
              Federal agencies involved
            </h2>
            <ul className="mt-3 divide-y divide-line">
              {briefing.agencies.map((ag) => (
                <li
                  key={ag.key}
                  className="flex items-center justify-between gap-3 py-2 text-sm"
                >
                  <a
                    href={`#/entity/federal-agency/${encodeURIComponent(ag.key)}`}
                    className="inline-flex min-h-11 sm:min-h-6 items-center font-medium text-link hover:underline underline-offset-2 min-w-0"
                  >
                    {ag.name}
                    {ag.shortName ? ` (${ag.shortName})` : ''}
                  </a>
                  <span className="shrink-0 text-xs text-ink-secondary tabular-nums">
                    {pluralize(ag.ruleCount, 'White House review')}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <p className="rounded-lg border border-line bg-card px-4 py-3 text-sm text-ink-secondary">
            {briefing.missingNotes.agencies}
          </p>
        )}

        {briefing.lobbyingSummary ? (
          <section className="rounded-lg border border-line bg-card p-5">
            <h2 className="font-editorial text-xl font-semibold text-ink">
              Lobbying disclosures
            </h2>
            <BarList
              className="mt-3"
              bars={[
                {
                  id: 'in-house',
                  label: 'In-house expenses',
                  value: briefing.lobbyingSummary.inHouseExpensesUsd,
                  valueLabel: formatUsdCompact(briefing.lobbyingSummary.inHouseExpensesUsd),
                },
                {
                  id: 'firms',
                  label: 'Income of outside firms',
                  value: briefing.lobbyingSummary.firmIncomeUsd,
                  valueLabel: formatUsdCompact(briefing.lobbyingSummary.firmIncomeUsd),
                },
              ]}
            />
            <p className="mt-3 text-sm text-ink-secondary">
              Two separate totals: in-house expenses can include fees paid to outside firms, so do
              not add them. Covers {pluralize(briefing.lobbyingSummary.issueCount, 'lobbying issue')}{' '}
              that match this topic.
            </p>
            <a
              href={buildLobbyingHref(briefing.lobbyingSummary.issueCodes)}
              className="mt-2 inline-flex min-h-11 sm:min-h-6 items-center gap-1 text-xs font-semibold text-link hover:underline"
            >
              <span>Open lobbying dashboard</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </a>
          </section>
        ) : (
          <p className="rounded-lg border border-line bg-card px-4 py-3 text-sm text-ink-secondary">
            {briefing.missingNotes.lobbying}
          </p>
        )}
      </div>

      {briefing.dashboardLinks.length > 0 ? (
        <section aria-labelledby="topic-dashboards-heading" className="space-y-3">
          <h2
            id="topic-dashboards-heading"
            className="font-editorial text-xl font-semibold text-ink"
          >
            Related dashboards
          </h2>
          <ul className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {briefing.dashboardLinks.map((dl) => (
              <li key={dl.slug}>
                <a
                  href={buildDestinationHref({
                    kind: 'dashboard',
                    insightId: dl.slug,
                    explorer: dl.explorer,
                  })}
                  className="group flex h-full flex-col justify-between rounded-lg border border-line bg-card p-4 transition-colors hover:border-accent-line hover:bg-subtle"
                >
                  <div>
                    <h3 className="text-sm font-semibold text-ink group-hover:text-link group-hover:underline">
                      {dl.title}
                    </h3>
                    <p className="mt-1 text-xs text-ink-secondary leading-relaxed">
                      {dl.summary}
                    </p>
                  </div>
                  <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-link">
                    <span>Open</span>
                    <ArrowRight className="h-3 w-3 shrink-0" aria-hidden="true" />
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p className="text-sm text-ink-secondary">
          {briefing.missingNotes.dashboards}
        </p>
      )}

      <NextQuestions questions={briefing.nextQuestions} />

      <ShowTheData
        label="Show the data"
        description="Recent bills, regulatory reviews, lobbying totals, finer CRS subject terms, and vocabulary links."
      >
        {briefing.recentBills.rows.length > 0 ? (
          <DataTableBlock section={briefing.recentBills} />
        ) : (
          <p className="text-sm text-ink-secondary">
            No bill rows are listed for {briefing.name} in our data.
          </p>
        )}

        {briefing.pendingRules.rows.length > 0 ? (
          <DataTableBlock section={briefing.pendingRules} />
        ) : (
          <p className="text-sm text-ink-secondary">
            {briefing.missingNotes.rules}
          </p>
        )}

        {briefing.lobbyingIssues.rows.length > 0 ? (
          <DataTableBlock section={briefing.lobbyingIssues} />
        ) : (
          <p className="text-sm text-ink-secondary">
            {briefing.missingNotes.lobbying}
          </p>
        )}

        {briefing.relatedSubjectTerms.length > 0 && (
          <div>
            <h3 className="text-sm font-semibold text-ink">
              Finer CRS subject terms appearing on these bills
            </h3>
            <ul className="mt-2.5 flex flex-wrap gap-2">
              {briefing.relatedSubjectTerms.map((term) => (
                <li key={term.label}>
                  <a
                    href={`#/search?q=${encodeURIComponent(term.label)}`}
                    className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-line bg-subtle px-2.5 text-xs text-ink hover:border-accent-line hover:text-link"
                  >
                    <span>{term.label}</span>
                    <span className="text-ink-muted tabular-nums">
                      {term.billCount.toLocaleString('en-US')}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}

        {briefing.policyConcepts.length > 0 && (
          <div>
            <h3 className="text-sm font-semibold text-ink">
              Matching official vocabularies
            </h3>
            <ul className="mt-2 space-y-1 text-xs text-ink-secondary">
              {briefing.policyConcepts.map((concept, idx) => (
                <li key={`${concept.scheme}-${idx}`}>
                  <span className="font-medium text-ink">{concept.scheme}</span>
                  {' · '}
                  {concept.resourceIri ? (
                    <a
                      href={`#/entity/atlas-concept/${encodeURIComponent(concept.resourceIri)}`}
                      className="text-link hover:underline"
                    >
                      {concept.label}
                    </a>
                  ) : (
                    <span>{concept.label}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </ShowTheData>
    </>
  );
}
