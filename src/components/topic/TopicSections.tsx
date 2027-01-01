import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { SITE_NAME } from '../../data/siteName';
import type {
  TopicBillItem,
  TopicBriefingPayload,
  TopicRankedActor,
  TopicRuleItem,
} from '../../types/entities';
import { formatOrdinal } from '../../utils/civicPrimitives';
import { hasCongressEnded, soFar, washingtonDay } from '../../utils/congressCalendar';
import { buildDestinationHref } from '../../utils/destinationModel';
import { formatUsdCompact } from '../../utils/formatters';
import { formatHumanSourceTableName, formatReadableDate } from '../../utils/homepageFormatting';
import { countOf } from '../../utils/joinNames';
import { findRecordPageAtUrl } from '../../utils/officialRecordLinks';
import { CivicLink } from '../CivicLink';
import { BarList } from '../blocks/charts/BarList';
import { ColumnChart } from '../blocks/charts/ColumnChart';
import { ExternalLink } from '../ui/ExternalLink';
import { StatusBadge } from '../ui/StatusBadge';
import { GlossaryText } from '../ui/TermDef';

interface SectionProps {
  briefing: TopicBriefingPayload;
}

const RECORD_LINK =
  'inline-flex min-h-11 sm:min-h-6 items-center font-medium text-link hover:underline underline-offset-2 min-w-0';

/** One part of the page, with where its records come from and what they miss. */
function TopicSection({
  id,
  title,
  sourceTables,
  limit,
  children,
}: {
  id: string;
  title: string;
  sourceTables: string[];
  limit?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={`${id}-heading`} className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
        <h2 id={`${id}-heading`} className="font-editorial text-2xl font-semibold text-ink">
          <GlossaryText text={title} as="label" />
        </h2>
        <span className="text-xs text-ink-secondary">
          Source: {sourceTables.map(formatHumanSourceTableName).join(', ')}
        </span>
      </div>
      {children}
      {limit && <p className="max-w-3xl text-sm text-ink-secondary"><GlossaryText text={limit} /></p>}
    </section>
  );
}

function SubCard({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-card p-5">
      <h3 className="font-editorial text-xl font-semibold text-ink"><GlossaryText text={heading} as="label" /></h3>
      {children}
    </div>
  );
}

function MissingNote({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg border border-line bg-card px-4 py-3 text-sm text-ink-secondary">
      {children}
    </p>
  );
}

/** Opens our page of a record that a source links to on its own site, when there is one. */
function RecordLink({ url, compact, children }: { url: string; compact?: boolean; children: string }) {
  const page = findRecordPageAtUrl(url);
  return page ? (
    <CivicLink text={children} destination={page} className={compact ? 'text-xs' : 'text-sm font-medium'} />
  ) : (
    <ExternalLink href={url} compact={compact} className="font-medium">
      {children}
    </ExternalLink>
  );
}

function ItemList({ children }: { children: ReactNode }) {
  return <ul className="mt-2 divide-y divide-line">{children}</ul>;
}

function RuleRow({ rule }: { rule: TopicRuleItem }) {
  return (
    <li className="py-3">
      {rule.hasPage ? (
        <CivicLink
          text={rule.title}
          destination={{ kind: 'archetype', archetype: 'federal-rule', key: rule.id }}
          className="text-sm font-medium"
        />
      ) : rule.url ? (
        <ExternalLink href={rule.url} className="font-medium">
          {rule.title}
        </ExternalLink>
      ) : (
        <span className="text-sm font-medium text-ink">{rule.title}</span>
      )}
      <p className="mt-0.5 text-xs text-ink-secondary">
        {rule.agency} · {rule.kind === 'proposed' ? 'Proposed' : 'Final'}{' '}
        {formatReadableDate(rule.date)}
      </p>
      {rule.commentsClose && (
        <p className="mt-1 text-xs font-semibold text-ink">
          Comments close {formatReadableDate(rule.commentsClose)}
        </p>
      )}
    </li>
  );
}

export function TopicRules({ briefing }: SectionProps) {
  const { rules, name, limits, missingNotes } = briefing;
  // The page's file is made once a day, so a period can have closed since.
  const today = washingtonDay();
  const onThatDay = rules?.asOf ? ` on ${formatReadableDate(rules.asOf)}` : ' when we last checked';
  const othersOpen = rules ? rules.openCount - rules.openForComment.length : 0;
  const openNow = rules?.openForComment.filter(({ commentsClose }) => !commentsClose || commentsClose >= today) ?? [];
  return (
    <TopicSection id="topic-rules" title="Rules" sourceTables={['federal_register_documents']} limit={limits.rules}>
      {rules ? (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SubCard heading="Open for public comment">
              {openNow.length > 0 ? (
                <ItemList>
                  {openNow.map((rule) => (
                    <RuleRow key={rule.id} rule={rule} />
                  ))}
                </ItemList>
              ) : (
                <p className="mt-2 text-sm text-ink-secondary">
                  {rules.openCount > 0
                    ? `The rules listed here${onThatDay} have closed for comments.${othersOpen > 0 ? ` ${countOf(othersOpen, 'other rule')} closed on the same day or later.` : ''}`
                    : `No rule tagged ${name} was taking comments${onThatDay}.`}
                </p>
              )}
              {openNow.length > 0 && rules.openCount > rules.openForComment.length && (
                <p className="mt-2 text-xs text-ink-secondary">
                  The ones that close soonest, of {rules.openCount.toLocaleString('en-US')} open{onThatDay}.
                </p>
              )}
            </SubCard>
            <SubCard heading="Latest rules">
              {rules.latest.length > 0 ? (
                <ItemList>
                  {rules.latest.map((rule) => (
                    <RuleRow key={rule.id} rule={rule} />
                  ))}
                </ItemList>
              ) : (
                <p className="mt-2 text-sm text-ink-secondary">
                  No rules tagged {name} were published in the past three years.
                </p>
              )}
            </SubCard>
          </div>
          <SubCard heading="Rules by year">
            <ColumnChart
              readoutTestId="topic-rules-readout"
              ariaLabel={`Bar chart of proposed and final rules tagged ${name}, by year`}
              columns={rules.byYear.map(({ year, count }, i) => ({
                id: String(year),
                label: String(year),
                value: count,
                valueLabel: count.toLocaleString('en-US'),
                reading: `${year}: ${countOf(count, 'rule')}${i === rules.byYear.length - 1 ? ' so far' : ''}`,
              }))}
            />
          </SubCard>
        </>
      ) : (
        <MissingNote>{missingNotes.rules}</MissingNote>
      )}
    </TopicSection>
  );
}

function BillRow({ bill }: { bill: TopicBillItem }) {
  return (
    <li className="py-3">
      <CivicLink
        text={bill.title === bill.code ? bill.code : `${bill.code}: ${bill.title}`}
        destination={{ kind: 'archetype', archetype: 'bill-diff', key: bill.id }}
        className="text-sm font-medium"
      />
      <p className="mt-0.5 text-xs text-ink-secondary">
        {bill.status}
        {bill.date && ` · Last action ${formatReadableDate(bill.date)}`}
      </p>
    </li>
  );
}

function BillCard({ heading, bills, note }: { heading: string; bills: TopicBillItem[]; note: string }) {
  return (
    <SubCard heading={heading}>
      {bills.length > 0 ? (
        <ItemList>
          {bills.map((bill) => (
            <BillRow key={bill.id} bill={bill} />
          ))}
        </ItemList>
      ) : (
        <p className="mt-2 text-sm text-ink-secondary">{note}</p>
      )}
    </SubCard>
  );
}

export function TopicBills({ briefing }: SectionProps) {
  const { name, newLaws, newLawCount, movingBills, congressTrend: trend, currentCongress } = briefing;
  const congress = `the ${formatOrdinal(currentCongress)} Congress`;
  const hasEnded = hasCongressEnded(currentCongress);
  return (
    <TopicSection id="topic-bills" title="Bills" sourceTables={['congress_bills']} limit={briefing.limits.bills}>
      {briefing.missingNotes.bills ? (
        <MissingNote>{briefing.missingNotes.bills}</MissingNote>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <BillCard
              heading={hasEnded ? `Past committee when ${congress} ended` : 'Moving in Congress'}
              bills={movingBills}
              note={
                hasEnded
                  ? `We found no ${name} bill that was past committee and still waiting when ${congress} ended.`
                  : `No ${name} bill in this Congress has got past committee and is still waiting.`
              }
            />
            <BillCard
              heading={newLawCount > newLaws.length ? `Newest of ${countOf(newLawCount, 'new law')}` : `Became law in ${hasEnded ? congress : 'this Congress'}`}
              bills={newLaws}
              note={`No ${name} bill ${hasEnded ? `became law in ${congress}` : 'has become law in this Congress'}.`}
            />
          </div>
          {hasEnded && movingBills.length > 0 && (
            <p className="text-sm text-ink-secondary">
              That Congress has ended. A bill that had not passed both chambers by then would have to be introduced again.
            </p>
          )}
          {trend.length > 0 && (
            <SubCard heading={`Bills by Congress (${briefing.congressSpan})`}>
              <ColumnChart
                readoutTestId="topic-trend-readout"
                ariaLabel={`Bar chart showing ${name} bill counts from ${trend[0].label} through ${trend[trend.length - 1].label} Congress`}
                columns={trend.map((pt) => ({
                  id: String(pt.congress),
                  label: pt.label,
                  value: pt.billCount,
                  valueLabel: pt.billCount.toLocaleString('en-US'),
                  reading: `${pt.label} Congress: ${countOf(pt.billCount, 'bill')}${soFar(pt.congress)}`,
                }))}
              />
            </SubCard>
          )}
          {briefing.allBillsHref && (
            <a href={briefing.allBillsHref} className={`${RECORD_LINK} gap-1 text-sm`}>
              <span>See all bills with this subject</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </a>
          )}
        </>
      )}
    </TopicSection>
  );
}

export function TopicReports({ briefing }: SectionProps) {
  const { reports, missingNotes } = briefing;
  return (
    <TopicSection
      id="topic-reports"
      title="What government auditors say"
      sourceTables={['gao_reports', 'gao_recommendations']}
    >
      {reports ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <SubCard heading="Advice still open">
            {reports.openAdvice.length > 0 ? (
              <ItemList>
                {reports.openAdvice.map((advice) => (
                  <li key={advice.id} className="py-3 text-sm">
                    {advice.priority && <StatusBadge tone="info">GAO priority</StatusBadge>}
                    <p className="mt-1 text-ink">{advice.text}</p>
                    <p className="mt-0.5 text-xs text-ink-secondary">
                      {[advice.agency && `To ${advice.agency}`, formatReadableDate(advice.date)]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    {advice.url && (
                      <RecordLink url={advice.url} compact>
                        {advice.reportTitle || 'Read the report'}
                      </RecordLink>
                    )}
                  </li>
                ))}
              </ItemList>
            ) : (
              <p className="mt-2 text-sm text-ink-secondary">
                {SITE_NAME} has no open GAO advice on this topic.
              </p>
            )}
            {reports.openAdviceCount > reports.openAdvice.length && (
              <p className="mt-2 text-xs text-ink-secondary">
                {reports.openAdvice.length} of {reports.openAdviceCount.toLocaleString('en-US')},
                starting with any that name this topic.
              </p>
            )}
          </SubCard>
          <SubCard heading="Latest GAO reports">
            <ItemList>
              {reports.latest.map((report) => (
                <li key={report.id} className="py-3">
                  {report.url ? (
                    <RecordLink url={report.url}>
                      {report.title || report.id}
                    </RecordLink>
                  ) : (
                    <span className="text-sm font-medium text-ink">{report.title || report.id}</span>
                  )}
                  <p className="mt-0.5 text-xs text-ink-secondary">{formatReadableDate(report.date)}</p>
                </li>
              ))}
            </ItemList>
            <p className="mt-2 text-xs text-ink-secondary">
              {countOf(reports.total, 'report')} in GAO’s closest subjects,{' '}
              {reports.pastYear.toLocaleString('en-US')} from the past 12 months.
            </p>
          </SubCard>
        </div>
      ) : (
        <MissingNote>{missingNotes.reports}</MissingNote>
      )}
    </TopicSection>
  );
}

interface CountedLink {
  key: string;
  name: string;
  href: string;
  count: number;
}

function CountedLinks({
  heading,
  noun,
  links,
  emptyNote,
}: {
  heading: string;
  noun: string;
  links: CountedLink[];
  emptyNote?: string;
}) {
  if (links.length === 0) return <MissingNote>{emptyNote}</MissingNote>;
  const max = Math.max(1, ...links.map((l) => l.count));
  return (
    <SubCard heading={heading}>
      <ul className="mt-3 space-y-2.5">
        {links.map((link) => (
          <li key={link.key} className="space-y-1">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <a href={link.href} className={RECORD_LINK}>
                {link.name}
              </a>
              <span className="shrink-0 text-xs font-semibold text-ink-secondary tabular-nums">
                {countOf(link.count, noun)}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-sm bg-subtle overflow-hidden">
              <div
                className="h-full rounded-sm bg-accent-line"
                style={{ width: `${Math.max(4, Math.round((link.count / max) * 100))}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </SubCard>
  );
}

function toActorLinks(actors: TopicRankedActor[]): CountedLink[] {
  return actors.map(({ key, name, archetype, count }) => ({
    key,
    name,
    count,
    href: buildDestinationHref({ kind: 'archetype', archetype, key }) ?? '#/',
  }));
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

function LobbyingCard({ briefing }: SectionProps) {
  const summary = briefing.lobbyingSummary;
  if (!summary) return <MissingNote>{briefing.missingNotes.lobbying}</MissingNote>;
  return (
    <SubCard heading={`Lobbying, ${summary.period}`}>
      <BarList
        className="mt-3"
        bars={[
          {
            id: 'in-house',
            label: 'In-house expenses',
            value: summary.inHouseExpensesUsd,
            valueLabel: formatUsdCompact(summary.inHouseExpensesUsd),
          },
          {
            id: 'firms',
            label: 'Income of outside firms',
            value: summary.firmIncomeUsd,
            valueLabel: formatUsdCompact(summary.firmIncomeUsd),
          },
        ]}
      />
      <p className="mt-3 text-sm text-ink-secondary">
        Two separate totals: in-house expenses can include fees paid to outside firms, so do not add
        them. They come from reports that list{' '}
        {summary.issueNames.length === 1
          ? `the issue “${summary.issueNames[0]}”`
          : `any of ${summary.issueNames.length} issues related to this topic`}
        . A report’s full amount counts even when it lists other issues too.
      </p>
      <a
        href={buildLobbyingHref(summary.issueCodes)}
        className="mt-2 inline-flex min-h-11 sm:min-h-6 items-center gap-1 text-xs font-semibold text-link hover:underline"
      >
        <span>Open lobbying dashboard</span>
        <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      </a>
    </SubCard>
  );
}

export function TopicPeople({ briefing }: SectionProps) {
  const { missingNotes, totalBills } = briefing;
  return (
    <TopicSection
      id="topic-people"
      title="Who is involved"
      sourceTables={['federal_register_documents', 'congress_bills', 'lobbying_issue_financial_observations']}
    >
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <CountedLinks
          heading="Agencies writing the rules"
          noun="rule"
          links={briefing.agencies.map(({ key, name, ruleCount }) => ({
            key,
            name,
            count: ruleCount,
            href: buildDestinationHref({ kind: 'archetype', archetype: 'federal-agency', key }) ?? '#/',
          }))}
          emptyNote={missingNotes.agencies}
        />
        <LobbyingCard briefing={briefing} />
        {totalBills > 0 && (
          <>
            <CountedLinks
              heading="Busiest committees"
              noun="bill"
              links={toActorLinks(briefing.busiestCommittees)}
              emptyNote={missingNotes.committees}
            />
            <CountedLinks
              heading="Most active bill sponsors"
              noun="bill"
              links={toActorLinks(briefing.topSponsors)}
              emptyNote={missingNotes.sponsors}
            />
          </>
        )}
      </div>
      <p className="max-w-3xl text-sm text-ink-secondary">
        Agencies are counted over the past three years
        {totalBills > 0 ? ', committees and sponsors over the current and previous Congress' : ''}.
      </p>
    </TopicSection>
  );
}

export function TopicRelated({ briefing }: SectionProps) {
  const { relatedTopics, dashboardLinks, kind } = briefing;
  return (
    <>
      {relatedTopics.length > 0 && (
        <section aria-labelledby="topic-related-heading" className="space-y-3">
          <h2 id="topic-related-heading" className="font-editorial text-2xl font-semibold text-ink">
            {kind === 'area' ? 'Narrower topics' : 'Related topics'}
          </h2>
          <ul className="flex flex-wrap gap-2">
            {relatedTopics.map((topic) => (
              <li key={topic.slug}>
                <a
                  href={`#/topic/${encodeURIComponent(topic.slug)}`}
                  className="inline-flex min-h-11 sm:min-h-8 items-center rounded-md border border-line bg-card px-2.5 text-sm text-ink hover:border-accent-line hover:text-link"
                >
                  {topic.name}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      {dashboardLinks.length > 0 && (
        <section aria-labelledby="topic-dashboards-heading" className="space-y-3">
          <h2 id="topic-dashboards-heading" className="font-editorial text-2xl font-semibold text-ink">
            Related dashboards
          </h2>
          <ul className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {dashboardLinks.map((dl) => (
              <li key={dl.slug}>
                <a
                  href={buildDestinationHref({ kind: 'dashboard', insightId: dl.slug, explorer: dl.explorer })}
                  className="group flex h-full flex-col justify-between rounded-lg border border-line bg-card p-4 transition-colors hover:border-accent-line hover:bg-subtle"
                >
                  <div>
                    <h3 className="text-sm font-semibold text-ink group-hover:text-link group-hover:underline">
                      {dl.title}
                    </h3>
                    <p className="mt-1 text-xs text-ink-secondary leading-relaxed">{dl.summary}</p>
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
      )}
    </>
  );
}
