import type { ComparisonPoint, DataTableSection, KeyStat } from '../../../types/visualizations.ts';
import type { InsightDashboard } from '../../../types/entities.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { countOf } from '../../../utils/joinNames.ts';
import { lobbyingIssueFilter } from '../../tableFilterNames.ts';
import { countStat, scaledUsdChart, usdStat } from '../insightStats.ts';
import {
  titleCaseOrg,
  type CoreInsightLoaderContext,
  type FecFinanceReportRow,
  type FecIndependentExpenditureRow,
  type FecOutsideProfileRow,
  type FecOutsideSpenderRow,
  type LiveBuildContext,
  type LobbyIssueRow,
  type LobbyQuarterlyRow,
} from './coreTypes.ts';
import {
  FIRMS_TABLE_ID,
  IN_HOUSE_TABLE_ID,
  TRACKED_SPENDERS_TABLE_ID,
  inHouseTable,
  lobbyingFirmsTable,
  trackedSpendersTable,
} from './moneyTables.ts';
import {
  aggregateFecOutsideSpending,
  aggregateLobbyingMetrics,
  type FecCycleMetrics,
  type LobbyingMetrics,
} from './moneyTransforms.ts';
import {
  aggregateOutsideSpending,
  outsideSpendingStats,
  outsideSpendingTable,
  type OutsideSpendingSummary,
} from './outsideSpending.ts';

const QUARTERS_PER_YEAR = 4;

/** Everything the page says is written from these three measured inputs. */
interface MoneyFigures {
  lobby: LobbyingMetrics;
  tracked: FecCycleMetrics;
  national: OutsideSpendingSummary | null;
}

function trackedCandidateScope({ tracked, national }: MoneyFigures): string {
  const candidates = countOf(tracked.primaryCycleCandidateCount, 'candidate', 'candidates');
  return national || !tracked.hasProfileScope
    ? candidates
    : `${candidates} (${countOf(tracked.primaryCycleProfileCount, 'profile', 'profiles')})`;
}

/** A year in progress must say so wherever its totals appear. */
function lobbyingPeriod(lobby: LobbyingMetrics): string {
  const { latestYear, quartersReported } = lobby;
  return quartersReported > 0 && quartersReported < QUARTERS_PER_YEAR
    ? `${latestYear} so far (${countOf(quartersReported, 'quarter', 'quarters')})`
    : String(latestYear);
}

function issueChartPoints(lobby: LobbyingMetrics, divisor: number): ComparisonPoint[] {
  return lobby.topIssues.map(([code, agg]) => ({
    label: lobbyingIssueFilter(code),
    callout: `${formatUsdCompact(agg.inHouse)} expenses · ${formatUsdCompact(agg.firmIncome)} firm income`,
    meta: `${agg.filings.toLocaleString('en-US')} reports with an amount`,
    primaryValue: Number((agg.inHouse / divisor).toFixed(divisor >= 1e9 ? 2 : 1)),
    primaryLabel: `${formatUsdCompact(agg.inHouse)} in-house expenses`,
    secondaryValue: Number((agg.firmIncome / divisor).toFixed(divisor >= 1e9 ? 2 : 1)),
    secondaryLabel: `${formatUsdCompact(agg.firmIncome)} firm income`,
    tableFilter: { tab: 'issues', filter: lobbyingIssueFilter(code) },
  }));
}

function lobbyingStats(lobby: LobbyingMetrics): KeyStat[] {
  const period = lobbyingPeriod(lobby);
  const reports = countOf(lobby.selectedProfilesCount, 'quarterly report', 'quarterly reports');
  const unresolved = lobby.unresolvedProfilesCount.toLocaleString('en-US');
  const excluded =
    lobby.unresolvedProfilesCount > 0
      ? `. Left out: ${unresolved} reports whose original is missing or whose versions disagree`
      : '';
  const stats: KeyStat[] = [];
  if (lobby.totalInHouseExpensesUsd > 0) {
    stats.push(
      usdStat({
        key: 'lobbying-in-house',
        label: `${period} in-house lobbying expenses`,
        value: lobby.totalInHouseExpensesUsd,
        periodLabel: period,
        scopeNote: 'Overlaps firm income. Do not add the two.',
        plainNote: `What organizations said they spent on their own lobbying, from ${reports}${excluded}. Can include outside firm fees.`,
        stafferNote: `lobbying_quarterly_profiles · ${lobby.latestYear} · sum of expenses`,
        targetSectionId: lobby.topInHouse.length > 0 ? IN_HOUSE_TABLE_ID : undefined,
      })
    );
  }
  if (lobby.totalFirmIncomeUsd > 0) {
    stats.push(
      usdStat({
        key: 'lobbying-firm-income',
        label: `${period} lobbying firm income`,
        value: lobby.totalFirmIncomeUsd,
        periodLabel: period,
        scopeNote: 'Overlaps in-house expenses. Do not add the two.',
        plainNote: `What clients paid outside lobbying firms, from the same ${reports}.`,
        stafferNote: `lobbying_quarterly_profiles · ${lobby.latestYear} · sum of income`,
        targetSectionId: lobby.topFirms.length > 0 ? FIRMS_TABLE_ID : undefined,
      })
    );
  }
  return stats;
}

function trackedSpendingStat(figures: MoneyFigures): KeyStat[] {
  const { tracked } = figures;
  if (!tracked.primaryCycle || tracked.primaryCycleUsd <= 0) return [];
  const scope = trackedCandidateScope(figures);
  return [
    usdStat({
      key: 'outside-tracked',
      label: `${tracked.primaryCycle} FEC outside spending, tracked candidates`,
      value: tracked.primaryCycleUsd,
      periodLabel: `${tracked.primaryCycle} cycle`,
      scopeNote: `${scope} only, not national`,
      plainNote: `Spent for or against the candidates this data follows in the ${tracked.primaryCycle} cycle.`,
      stafferNote: `fec_outside_spending_profiles · source_cycle=${tracked.primaryCycle}`,
      targetSectionId: tracked.topSpenders.length > 0 ? TRACKED_SPENDERS_TABLE_ID : undefined,
    }),
  ];
}

function registryStats(irs527Count: number, orgCommitteeCount: number): KeyStat[] {
  if (orgCommitteeCount > 0) {
    return [
      countStat({
        key: 'committee-name-matches',
        label: 'Possible committee matches',
        value: orgCommitteeCount,
        scopeNote: 'Name similarity alone cannot establish affiliation.',
        plainNote: 'Organization and FEC committee pairs with matching names.',
        stafferNote: 'org_committee_links · catalog rows',
      }),
    ];
  }
  if (irs527Count > 0) {
    return [
      countStat({
        key: 'irs-political-organizations',
        label: 'IRS political organizations',
        value: irs527Count,
        plainNote: 'Tax-exempt political organizations registered with the IRS.',
        stafferNote: 'irs527_eains · catalog rows',
      }),
    ];
  }
  return [];
}

function moneyHeadline({ lobby, tracked, national }: MoneyFigures, fallback: string): string {
  const expenses = formatUsdCompact(lobby.totalInHouseExpensesUsd);
  const income = formatUsdCompact(lobby.totalFirmIncomeUsd);
  const period = lobbyingPeriod(lobby);
  if (lobby.totalInHouseExpensesUsd > 0) {
    // Firm income counts some of the same money, so it is not joined to this figure.
    return `Companies and groups reported ${expenses} in costs for their own lobbying in ${period}`;
  }
  if (lobby.totalFirmIncomeUsd > 0) {
    return `Lobbying firms reported ${income} in client income in ${period}`;
  }
  if (national) {
    return `Outside groups reported ${formatUsdCompact(national.totalUsd)} in independent spending on the ${national.cycle} election`;
  }
  return tracked.primaryCycleUsd > 0
    ? `Outside groups spent ${formatUsdCompact(tracked.primaryCycleUsd)} on ${countOf(tracked.primaryCycleCandidateCount, 'tracked candidate', 'tracked candidates')} in the ${tracked.primaryCycle} cycle`
    : fallback;
}

function lobbyingSentence(lobby: LobbyingMetrics): string | null {
  const [topOrg] = lobby.topInHouse;
  const [topFirm] = lobby.topFirms;
  if (!topOrg && !topFirm) return null;
  const parts: string[] = [];
  if (topOrg) {
    parts.push(
      `${titleCaseOrg(topOrg[0])} reported the highest in-house lobbying costs of ${lobbyingPeriod(lobby)}, ${formatUsdCompact(topOrg[1].expenses)}.`
    );
  }
  if (topFirm) {
    parts.push(
      `${titleCaseOrg(topFirm[0])} reported the most client income, ${formatUsdCompact(topFirm[1].income)}.`
    );
  }
  if (topOrg && topFirm) parts.push('Read the two separately, because expenses can include firm fees.');
  return parts.join(' ');
}

function nationalSentence(national: OutsideSpendingSummary): string {
  const [top] = national.topSpenders;
  return `Outside groups reported ${formatUsdCompact(national.totalUsd)} in independent spending on the ${national.cycle} election${top ? `, led by ${top.name} (${formatUsdCompact(top.total)})` : ''}.`;
}

function moneySummarySentences(figures: MoneyFigures): string[] {
  const { lobby, tracked, national } = figures;
  const sentences: string[] = [];
  const lobbying = lobbyingSentence(lobby);
  if (lobbying) sentences.push(lobbying);
  if (national) sentences.push(nationalSentence(national));
  else if (tracked.primaryCycle && tracked.primaryCycleUsd > 0) {
    sentences.push(
      `Outside spending in the ${tracked.primaryCycle} cycle came to ${formatUsdCompact(tracked.primaryCycleUsd)} across ${trackedCandidateScope(figures)}, which is part of the national total.`
    );
  }
  return sentences;
}

function moneyTables(figures: MoneyFigures): DataTableSection[] {
  const { lobby, tracked, national } = figures;
  return [
    inHouseTable(lobby),
    national ? outsideSpendingTable(national) : null,
    lobbyingFirmsTable(lobby),
    trackedSpendersTable(tracked, trackedCandidateScope(figures)),
  ].filter((table): table is DataTableSection => table !== null);
}

export function buildMoneyInsight(
  base: InsightDashboard,
  lobbyQuarterly: LobbyQuarterlyRow[],
  lobbyIssues: LobbyIssueRow[],
  outsideSpenders: FecOutsideSpenderRow[],
  irs527Count: number,
  orgCommitteeCount: number,
  ctx: LiveBuildContext,
  outsideProfiles: FecOutsideProfileRow[] = [],
  independentExpenditures: FecIndependentExpenditureRow[] = [],
  financeReports: FecFinanceReportRow[] = []
): InsightDashboard {
  const figures: MoneyFigures = {
    lobby: aggregateLobbyingMetrics(lobbyQuarterly, lobbyIssues),
    tracked: aggregateFecOutsideSpending(outsideSpenders, outsideProfiles),
    national: aggregateOutsideSpending(independentExpenditures, financeReports),
  };
  const { lobby, tracked, national } = figures;
  if (
    lobby.topIssues.length === 0 &&
    lobby.topInHouse.length === 0 &&
    lobby.topFirms.length === 0 &&
    tracked.primaryCycleUsd <= 0 &&
    !national
  ) {
    return base;
  }

  const measured = [
    ...lobbyingStats(lobby),
    ...(national ? outsideSpendingStats(national) : []),
    ...trackedSpendingStat(figures),
  ];
  const stats =
    measured.length < 4
      ? [...measured, ...registryStats(irs527Count, orgCommitteeCount)]
      : measured;
  const summary = moneySummarySentences(figures).join(' ');

  const maxIssueUsd = lobby.topIssues.reduce(
    (m, [, agg]) => Math.max(m, agg.inHouse, agg.firmIncome),
    0
  );
  const useBillions = maxIssueUsd >= 1e9;
  const issueDivisor = useBillions ? 1e9 : 1e6;
  const issueUnit = useBillions ? '$B' : '$M';

  return {
    ...base,
    title: 'Lobbying filings and FEC outside spending',
    dataSource: 'live',
    releaseId: ctx.releaseId,
    updatedDate: ctx.updatedDate,
    cardHeadline: moneyHeadline(figures, base.title),
    cardSummary: summary || base.cardSummary,
    plainSummary: summary || base.plainSummary,
    takeaways: [],
    stats,
    comparisonChart: scaledUsdChart(
      {
        id: 'lobby-issues-live',
        variant: 'horizontal',
        title:
          lobby.topIssues.length > 0
            ? `Issues with the most lobbying money reported (${lobbyingPeriod(lobby)})`
            : 'Issues with the most lobbying money reported',
        subtitle:
          lobby.topIssues.length > 0
            ? 'Each report counts its full amount under every issue it names, so the bars overlap and cannot be added. In-house expenses can include outside firm fees.'
            : 'No lobbying reports with an issue and an amount are available.',
        overlapNote: 'A report counts under every issue it names, so these add up to more than the total.',
        primarySeriesName: `In-house expenses (${issueUnit})`,
        secondarySeriesName: `Outside firm income (${issueUnit})`,
        unit: 'usd',
        sourceTable: 'lobbying_issue_financial_observations',
        points: issueChartPoints(lobby, issueDivisor),
      },
      issueDivisor
    ),
    tables: moneyTables(figures),
  };
}

export async function loadMoneyInsight(
  loaderCtx: CoreInsightLoaderContext
): Promise<InsightDashboard> {
  const [
    lobbyQuarterly,
    lobbyIssues,
    outsideSpenders,
    outsideProfiles,
    independentExpenditures,
    financeReports,
  ] = await Promise.all([
    loaderCtx.read<LobbyQuarterlyRow>('lobbying_quarterly_profiles', [
      'client_name',
      'registrant_id',
      'registrant_name',
      'filing_year',
      'filing_period',
      'selection_status',
      'income',
      'expenses',
    ]),
    loaderCtx.read<LobbyIssueRow>('lobbying_issue_financial_observations', [
      'issue_code',
      'income',
      'expenses',
      'period_start',
    ]),
    loaderCtx.read<FecOutsideSpenderRow>('fec_outside_spending_spenders', [
      'spender_id',
      'spender_name',
      'candidate_name',
      'support_oppose',
      'total',
      'source_cycle',
    ]),
    loaderCtx.read<FecOutsideProfileRow>('fec_outside_spending_profiles', [
      'candidate_id',
      'candidate_name',
      'support_oppose',
      'total',
      'source_cycle',
    ]),
    loaderCtx.read<FecIndependentExpenditureRow>('fec_independent_expenditures', [
      'spender_native_id',
      'spender_name',
      'candidate_name',
      'support_oppose_code',
      'amount',
      'report_number',
      'previous_report_number',
      'source_cycle',
      'receipt_date',
    ]),
    loaderCtx.read<FecFinanceReportRow>('fec_reported_financial_summaries', [
      'summary_type',
      'source_cycle',
      'committee_native_id',
    ]),
  ]);
  return buildMoneyInsight(
    loaderCtx.base,
    lobbyQuarterly,
    lobbyIssues,
    outsideSpenders,
    loaderCtx.sources.count('irs527_eains', loaderCtx.manifest.tableRowCounts),
    loaderCtx.sources.count('org_committee_links', loaderCtx.manifest.tableRowCounts),
    loaderCtx.ctx,
    outsideProfiles,
    independentExpenditures,
    financeReports
  );
}
