import type { InsightDashboard } from '../../../types/entities.ts';
import type { StackedSplitItem } from '../../../types/visualizations.ts';
import { asNumber, formatIsoDate, truncateText } from '../../../utils/civicPrimitives.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import {
  committeesWithFinanceReports,
  countedExpenditures,
  electionCycle,
  writtenNameKey,
} from '../../outsideSpendingRules.ts';
import { percentStat, shareOf, usdStat, type KeyedStat } from '../insightStats.ts';
import {
  candidateNameInOrder,
  formatShortDate,
  titleCaseOrg,
  type FecFinanceReportRow,
  type FecIndependentExpenditureRow,
} from './coreTypes.ts';

export const NATIONAL_OUTSIDE_TABLE_ID = 'fec-outside-spending-national';
const SOURCE_TABLE = 'fec_independent_expenditures';

export interface OutsideSpender {
  id: string;
  name: string;
  total: number;
  support: number;
  oppose: number;
  lines: number;
  /** "For Kamala Harris" or "Against Bernie Moreno", or empty when no line names a candidate. */
  topTarget: string;
}

export interface OutsideSpendingSummary {
  cycle: string;
  totalUsd: number;
  supportUsd: number;
  opposeUsd: number;
  spenderCount: number;
  /** Lines from reports that a later amendment replaced. */
  replacedLines: number;
  /** Committees left out because they filed no finance report for the cycle. */
  unsupportedFilers: number;
  latestReceipt: string;
  topSpenders: OutsideSpender[];
}

interface SpenderTally {
  names: Map<string, number>;
  cents: number;
  supportCents: number;
  opposeCents: number;
  lines: number;
  targets: Map<string, { name: string; side: string; cents: number }>;
}

const text = (value: unknown): string => String(value ?? '').trim();

function addLine(tallies: Map<string, SpenderTally>, row: FecIndependentExpenditureRow): void {
  const key = text(row.spender_native_id).toUpperCase();
  const cents = Math.round(asNumber(row.amount) * 100);
  const tally = tallies.get(key) ?? {
    names: new Map(),
    cents: 0,
    supportCents: 0,
    opposeCents: 0,
    lines: 0,
    targets: new Map(),
  };
  const name = text(row.spender_name);
  if (name) tally.names.set(name, (tally.names.get(name) ?? 0) + 1);
  tally.cents += cents;
  tally.lines += 1;
  const side = text(row.support_oppose_code).toUpperCase();
  if (side === 'S') tally.supportCents += cents;
  if (side === 'O') tally.opposeCents += cents;
  const candidate = writtenNameKey(text(row.candidate_name));
  if (candidate) {
    const targetKey = `${candidate}|${side}`;
    const target = tally.targets.get(targetKey) ?? {
      name: text(row.candidate_name),
      side,
      cents: 0,
    };
    target.cents += cents;
    tally.targets.set(targetKey, target);
  }
  tallies.set(key, tally);
}

function describeTarget(tally: SpenderTally): string {
  const top = [...tally.targets.values()].sort((a, b) => b.cents - a.cents)[0];
  if (!top) return '';
  const name = candidateNameInOrder(top.name);
  return top.side === 'S' ? `For ${name}` : top.side === 'O' ? `Against ${name}` : name;
}

function toSpender(id: string, tally: SpenderTally): OutsideSpender {
  const commonName = [...tally.names.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  return {
    id,
    name: titleCaseOrg(commonName),
    total: tally.cents / 100,
    support: tally.supportCents / 100,
    oppose: tally.opposeCents / 100,
    lines: tally.lines,
    topTarget: describeTarget(tally),
  };
}

/**
 * Totals the newest election cycle in the national FEC file, or null when it has none or
 * when no finance report exists to check its filers against.
 */
export function aggregateOutsideSpending(
  rows: FecIndependentExpenditureRow[],
  financeReports: FecFinanceReportRow[],
  topCount = 8
): OutsideSpendingSummary | null {
  const cycle = rows.reduce((latest, r) => {
    const next = electionCycle(r.source_cycle);
    return next > latest ? next : latest;
  }, '');
  const supported = committeesWithFinanceReports(
    financeReports.filter((r) => electionCycle(r.source_cycle) === cycle)
  );
  if (!cycle || supported.size === 0) return null;
  const { lines, replacedLines, unsupportedFilers } = countedExpenditures(
    rows.filter((r) => electionCycle(r.source_cycle) === cycle),
    supported
  );

  const tallies = new Map<string, SpenderTally>();
  let latestReceipt = '';
  for (const row of lines) {
    addLine(tallies, row);
    const received = formatIsoDate(row.receipt_date);
    if (received > latestReceipt) latestReceipt = received;
  }
  const sum = (pick: (tally: SpenderTally) => number) =>
    [...tallies.values()].reduce((total, tally) => total + pick(tally), 0) / 100;
  return {
    cycle,
    totalUsd: sum((t) => t.cents),
    supportUsd: sum((t) => t.supportCents),
    opposeUsd: sum((t) => t.opposeCents),
    spenderCount: tallies.size,
    replacedLines,
    unsupportedFilers,
    latestReceipt,
    topSpenders: [...tallies.entries()]
      .sort((a, b) => b[1].cents - a[1].cents)
      .slice(0, topCount)
      .map(([id, tally]) => toSpender(id, tally)),
  };
}

function receivedThrough(summary: OutsideSpendingSummary): string {
  return summary.latestReceipt
    ? `reports received through ${formatShortDate(summary.latestReceipt)}`
    : 'reports in the FEC file';
}

export function outsideSpendingStats(summary: OutsideSpendingSummary): KeyedStat[] {
  const opposed = shareOf(summary.opposeUsd, summary.supportUsd + summary.opposeUsd);
  return [
    usdStat({
      key: 'outside-spending',
      label: `${summary.cycle} election outside spending`,
      value: summary.totalUsd,
      periodLabel: `${summary.cycle} cycle`,
      asOfDate: summary.latestReceipt || undefined,
      plainNote: `Spent for or against federal candidates by ${summary.spenderCount.toLocaleString('en-US')} groups and people acting on their own, not by the campaigns.`,
      scopeNote: `All federal races, ${receivedThrough(summary)}`,
      stafferNote: `${SOURCE_TABLE} · latest version of each report`,
      targetSectionId: NATIONAL_OUTSIDE_TABLE_ID,
    }),
    ...(opposed == null
      ? []
      : [
          percentStat({
            key: 'outside-opposed',
            label: 'Spent against a candidate',
            value: opposed,
            periodLabel: `${summary.cycle} cycle`,
            plainNote: `${formatUsdCompact(summary.opposeUsd)} opposed a candidate and ${formatUsdCompact(summary.supportUsd)} supported one.`,
            scopeNote: `Share of ${summary.cycle} election outside spending`,
            stafferNote: `${SOURCE_TABLE} · support_oppose_code`,
            targetSectionId: NATIONAL_OUTSIDE_TABLE_ID,
          }),
        ]),
  ];
}

function splitItem(spender: OutsideSpender, cycle: string): StackedSplitItem {
  const base = spender.support + spender.oppose;
  const opposePct = base > 0 ? Math.round((spender.oppose / base) * 100) : 0;
  const supportPct = base > 0 ? 100 - opposePct : 0;
  return {
    id: `outside-${spender.id}`,
    label: truncateText(spender.name, 42, '…'),
    sublabel: spender.topTarget ? `Most spent: ${spender.topTarget.replace(/^(?:For|Against)\b/, (word) => word.toLowerCase())}` : undefined,
    primaryValue: spender.oppose,
    secondaryValue: spender.support,
    totalValue: spender.total,
    totalLabel: formatUsdCompact(spender.total),
    primaryPct: opposePct,
    secondaryPct: supportPct,
    primaryText: `${formatUsdCompact(spender.oppose)} against (${opposePct}%)`,
    secondaryText: `${formatUsdCompact(spender.support)} in support (${supportPct}%)`,
    detail: `${spender.lines.toLocaleString('en-US')} reported payments in the ${cycle} election cycle.`,
    destination: /^C\d{8}$/.test(spender.id)
      ? { kind: 'archetype', archetype: 'pac-committee', key: spender.id }
      : undefined,
  };
}

export function outsideSpendingTable(
  summary: OutsideSpendingSummary
): InsightDashboard['tables'][number] {
  const items = summary.topSpenders.map((s) => splitItem(s, summary.cycle));
  return {
    id: NATIONAL_OUTSIDE_TABLE_ID,
    title: `Biggest outside spenders in the ${summary.cycle} election`,
    subtitle: `Ranked by total spending for or against all federal candidates, from ${receivedThrough(summary)}.`,
    scopeNote: `Left out: ${summary.replacedLines.toLocaleString('en-US')} payments from reports that were later corrected, and ${summary.unsupportedFilers.toLocaleString('en-US')} filers with no finance report to back their claims.`,
    sourceTable: SOURCE_TABLE,
    columns: [
      { key: 'spender', label: 'Outside spender' },
      { key: 'against', label: 'Against candidates', align: 'right', mono: true },
      { key: 'support', label: 'In support', align: 'right', mono: true },
      { key: 'target', label: 'Most spent' },
      { key: 'total', label: 'Total', align: 'right', mono: true },
    ],
    rows: summary.topSpenders.map((spender, i) => ({
      id: items[i].id,
      cells: {
        spender: spender.name,
        against: formatUsdCompact(spender.oppose),
        support: formatUsdCompact(spender.support),
        target: spender.topTarget || 'Not reported',
        total: formatUsdCompact(spender.total),
      },
      cellDestinations: items[i].destination ? { spender: items[i].destination } : undefined,
      sortValues: { against: spender.oppose, support: spender.support, total: spender.total },
    })),
    visual: {
      kind: 'stacked-split',
      primarySeriesName: 'Against a candidate',
      secondarySeriesName: 'In support of a candidate',
      primaryColor: 'var(--color-chart-4)',
      secondaryColor: 'var(--color-chart-3)',
      items,
    },
  };
}
