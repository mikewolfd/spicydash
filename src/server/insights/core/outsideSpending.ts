import type { InsightDashboard } from '../../../types/entities.ts';
import type { StackedSplitItem } from '../../../types/visualizations.ts';
import { truncateText } from '../../../utils/civicPrimitives.ts';
import { formatUsdCompact } from '../../../utils/formatters.ts';
import { percentStat, shareOf, usdStat, type KeyedStat } from '../insightStats.ts';
import {
  candidateNameInOrder,
  formatShortDate,
  titleCaseOrg,
  toIsoDate,
  toNum,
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

/** FEC numbers that start with C9 belong to people and groups that are not committees. */
const filesFinanceReports = (spenderId: string): boolean => !spenderId.startsWith('C9');

function committeesWithReports(reports: FecFinanceReportRow[], cycle: number): Set<string> {
  return new Set(
    reports
      .filter(
        (r) =>
          text(r.summary_type).startsWith('committee-summary') &&
          Math.round(toNum(r.source_cycle)) === cycle
      )
      .map((r) => text(r.committee_native_id).toUpperCase())
  );
}

/**
 * Surname and first name, because filers write one candidate several ways ("HARRIS,
 * KAMALA", "Harris, Kamala D."). The FEC candidate number cannot group them: one line in
 * eight has none, and in 2024 one number covers both Joe Biden and Kamala Harris.
 */
function writtenNameKey(name: string): string {
  const letters = (part: string) => part.toLowerCase().replace(/[^a-z]/g, '');
  const [surname, given = ''] = name.split(',');
  return letters(surname) ? `${letters(surname)}|${letters(given.trim().split(/[\s.]+/)[0])}` : '';
}

function addLine(tallies: Map<string, SpenderTally>, row: FecIndependentExpenditureRow): void {
  const key = text(row.spender_native_id).toUpperCase();
  const cents = Math.round(toNum(row.amount) * 100);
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
 * Totals the newest election cycle in the national FEC file, or null when it has none.
 * The rules are the ones of the outside-spender records table, so the two agree:
 * - A report that a later one names as its predecessor was replaced, and is not counted.
 * - Lines without a cycle come from single filings that repeat the cycle file.
 * - A committee must also have filed a finance report for the cycle. The public file holds
 *   filings that claim billions of dollars, and no finance report supports any of them.
 */
export function aggregateOutsideSpending(
  rows: FecIndependentExpenditureRow[],
  financeReports: FecFinanceReportRow[],
  topCount = 8
): OutsideSpendingSummary | null {
  const cycle = rows.reduce((latest, r) => Math.max(latest, Math.round(toNum(r.source_cycle))), 0);
  const supported = committeesWithReports(financeReports, cycle);
  if (!cycle || supported.size === 0) return null;
  const inCycle = rows.filter(
    (r) => Math.round(toNum(r.source_cycle)) === cycle && text(r.spender_native_id)
  );
  const reportKey = (r: FecIndependentExpenditureRow, report: unknown) =>
    `${text(r.spender_native_id)}|${text(report)}`;
  const replaced = new Set(
    inCycle.filter((r) => text(r.previous_report_number)).map((r) => reportKey(r, r.previous_report_number))
  );
  const current = inCycle.filter((r) => !replaced.has(reportKey(r, r.report_number)));

  const tallies = new Map<string, SpenderTally>();
  const unsupported = new Set<string>();
  let latestReceipt = '';
  for (const row of current) {
    const id = text(row.spender_native_id).toUpperCase();
    if (filesFinanceReports(id) && !supported.has(id)) {
      unsupported.add(id);
      continue;
    }
    addLine(tallies, row);
    const received = toIsoDate(row.receipt_date);
    if (received > latestReceipt) latestReceipt = received;
  }
  const sum = (pick: (tally: SpenderTally) => number) =>
    [...tallies.values()].reduce((total, tally) => total + pick(tally), 0) / 100;
  return {
    cycle: String(cycle),
    totalUsd: sum((t) => t.cents),
    supportUsd: sum((t) => t.supportCents),
    opposeUsd: sum((t) => t.opposeCents),
    spenderCount: tallies.size,
    replacedLines: inCycle.length - current.length,
    unsupportedFilers: unsupported.size,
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
    sublabel: spender.topTarget ? `Largest target: ${spender.topTarget}` : undefined,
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
      { key: 'target', label: 'Largest target' },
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
