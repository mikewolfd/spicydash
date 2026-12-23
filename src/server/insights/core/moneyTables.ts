import type { InsightDashboard } from '../../../types/entities.ts';
import type { StackedSplitItem } from '../../../types/visualizations.ts';
import { truncateText } from '../../../utils/civicPrimitives.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { rankedBars } from '../insightStats.ts';
import { titleCaseOrg } from './coreTypes.ts';
import type { CycleSpenderAgg, FecCycleMetrics, LobbyingMetrics } from './moneyTransforms.ts';

type DashboardTable = InsightDashboard['tables'][number];

export const IN_HOUSE_TABLE_ID = 'live-top-inhouse-lobbying';
export const FIRMS_TABLE_ID = 'live-top-lobbying-firms';
export const TRACKED_SPENDERS_TABLE_ID = 'live-fec-outside-spenders';

const quarterlyReports = (count: number): string =>
  `${count.toLocaleString('en-US')} quarterly ${count === 1 ? 'report' : 'reports'}`;

/** Plain wording for the reports that could not be counted. */
function leftOutReportsNote(lobby: LobbyingMetrics): string {
  return lobby.unresolvedProfilesCount > 0
    ? `${lobby.unresolvedProfilesCount.toLocaleString('en-US')} more ${lobby.unresolvedProfilesCount === 1 ? 'report is' : 'reports are'} left out because the original is missing or two versions conflict.`
    : 'Some reports may be missing from this collection.';
}

export function inHouseTable(lobby: LobbyingMetrics): DashboardTable | null {
  const { latestYear, topInHouse } = lobby;
  if (!latestYear || topInHouse.length === 0) return null;
  return {
    id: IN_HOUSE_TABLE_ID,
    title: `Organizations with the highest in-house lobbying costs (${latestYear})`,
    subtitle: `From the quarterly reports each organization filed about its own lobbying in ${latestYear}. ${leftOutReportsNote(lobby)}`,
    sourceTable: 'lobbying_quarterly_profiles',
    columns: [
      { key: 'org', label: 'Organization' },
      { key: 'filings', label: 'Quarterly reports', align: 'right', mono: true },
      { key: 'expenses', label: `${latestYear} expenses`, align: 'right', mono: true },
    ],
    rows: topInHouse.map(([name, agg], idx) => ({
      id: `live-lob-exp-${idx}`,
      cells: {
        org: truncateText(titleCaseOrg(name), 52, '…'),
        filings: agg.filings.toLocaleString('en-US'),
        expenses: formatUsdCompact(agg.expenses),
      },
      sortValues: { filings: agg.filings, expenses: agg.expenses },
    })),
    visual: rankedBars(
      'Reported in-house expenses (can include outside firm fees)',
      topInHouse.map(([name, agg], idx) => ({
        id: `live-lob-exp-${idx}`,
        label: truncateText(titleCaseOrg(name), 48, '…'),
        sublabel: quarterlyReports(agg.filings),
        value: agg.expenses,
        valueLabel: formatUsdCompact(agg.expenses),
      }))
    ),
  };
}

export function lobbyingFirmsTable(lobby: LobbyingMetrics): DashboardTable | null {
  const { latestYear, topFirms } = lobby;
  if (!latestYear || topFirms.length === 0) return null;
  return {
    id: FIRMS_TABLE_ID,
    title: `Lobbying firms with the most client income (${latestYear})`,
    subtitle: `What clients paid outside lobbying firms in ${latestYear}. Clients can report the same money as their own expenses, so do not add the two lists together.`,
    sourceTable: 'lobbying_quarterly_profiles',
    columns: [
      { key: 'firm', label: 'Lobbying firm' },
      { key: 'filings', label: 'Quarterly reports', align: 'right', mono: true },
      { key: 'income', label: `${latestYear} firm income`, align: 'right', mono: true },
    ],
    rows: topFirms.map(([name, agg], idx) => ({
      id: `live-lob-inc-${idx}`,
      cells: {
        firm: truncateText(titleCaseOrg(name), 52, '…'),
        filings: agg.filings.toLocaleString('en-US'),
        income: formatUsdCompact(agg.income),
      },
      sortValues: { filings: agg.filings, income: agg.income },
    })),
    visual: rankedBars(
      'Reported client income',
      topFirms.map(([name, agg], idx) => ({
        id: `live-lob-inc-${idx}`,
        label: truncateText(titleCaseOrg(name), 48, '…'),
        sublabel: quarterlyReports(agg.filings),
        value: agg.income,
        valueLabel: formatUsdCompact(agg.income),
      })),
      { color: 'var(--color-chart-3)' }
    ),
  };
}

function spendingSplit(agg: CycleSpenderAgg): string {
  const labeledTotal = agg.oppose + agg.support;
  if (labeledTotal === 0) return 'Position not reported';
  return agg.oppose >= agg.support
    ? `${Math.round((agg.oppose / labeledTotal) * 100)}% oppose`
    : `${Math.round((agg.support / labeledTotal) * 100)}% support`;
}

function trackedSplitItem(agg: CycleSpenderAgg, idx: number): StackedSplitItem {
  const splitBase = agg.oppose + agg.support;
  const opposePct = splitBase > 0 ? Math.round((agg.oppose / splitBase) * 100) : 0;
  const supportPct = splitBase > 0 ? 100 - opposePct : 0;
  const sideText = (amount: number, side: string, pct: number) =>
    splitBase > 0 ? `${formatUsdCompact(amount)} ${side} (${pct}%)` : 'Not reported';
  return {
    id: `live-ie-${agg.cycle}-${idx}`,
    label: truncateText(titleCaseOrg(agg.name), 42, '…'),
    sublabel: agg.topCandidate
      ? `Spent most on: ${truncateText(agg.topCandidate, 32, '…')}`
      : undefined,
    primaryValue: agg.oppose,
    secondaryValue: agg.support,
    totalValue: agg.total,
    totalLabel: formatUsdCompact(agg.total),
    primaryPct: opposePct,
    secondaryPct: supportPct,
    primaryText: sideText(agg.oppose, 'against', opposePct),
    secondaryText: sideText(agg.support, 'in support', supportPct),
  };
}

export function trackedSpendersTable(
  fec: FecCycleMetrics,
  candidateScope: string
): DashboardTable | null {
  const { primaryCycle, topSpenders } = fec;
  if (!primaryCycle || topSpenders.length === 0) return null;
  return {
    id: TRACKED_SPENDERS_TABLE_ID,
    title: `Top outside spenders on ${candidateScope} (${primaryCycle} cycle)`,
    subtitle: `Counts only spending for or against ${candidateScope} that this data follows. It is not a national ranking.`,
    sourceTable: 'fec_outside_spending_spenders',
    columns: [
      { key: 'pac', label: 'Outside spender' },
      { key: 'cycle', label: 'Cycle', mono: true },
      { key: 'posture', label: 'Spending split' },
      { key: 'topTarget', label: 'Spent most on' },
      { key: 'total', label: `${primaryCycle} spending`, align: 'right', mono: true },
    ],
    rows: topSpenders.map((agg, idx) => ({
      id: `live-ie-${agg.cycle}-${idx}`,
      cells: {
        pac: truncateText(titleCaseOrg(agg.name), 42, '…'),
        cycle: agg.cycle,
        posture: spendingSplit(agg),
        topTarget: truncateText(agg.topCandidate || 'Not reported', 34, '…'),
        total: formatUsdCompact(agg.total),
      },
      sortValues: { total: agg.total },
    })),
    visual: {
      kind: 'stacked-split',
      primarySeriesName: 'Against a candidate',
      secondarySeriesName: 'In support of a candidate',
      primaryColor: 'var(--color-chart-4)',
      secondaryColor: 'var(--color-chart-3)',
      items: topSpenders.map(trackedSplitItem),
    },
  };
}
