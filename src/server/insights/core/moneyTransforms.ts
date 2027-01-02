import { asNumber, formatIsoDate } from '../../../utils/civicPrimitives.ts';
import {
  candidateNameInOrder,
  type FecOutsideProfileRow,
  type FecOutsideSpenderRow,
  type LobbyIssueRow,
  type LobbyQuarterlyRow,
} from './coreTypes.ts';

export interface CycleSpenderAgg {
  name: string;
  cycle: string;
  total: number;
  support: number;
  oppose: number;
  other: number;
  topCandidate: string;
  topCandAmt: number;
}

export interface LobbyingMetrics {
  latestYear: number;
  /** Quarters of the year that have reports, or 0 when the rows do not name a quarter. */
  quartersReported: number;
  selectedProfilesCount: number;
  unresolvedProfilesCount: number;
  totalFirmIncomeUsd: number;
  totalInHouseExpensesUsd: number;
  topIssues: [string, { inHouse: number; firmIncome: number; filings: number }][];
  topInHouse: [string, { expenses: number; filings: number }][];
  topFirms: [string, { income: number; filings: number }][];
}

export interface FecCycleMetrics {
  primaryCycle: string;
  otherCycles: string[];
  hasProfileScope: boolean;
  primaryCycleUsd: number;
  primaryCycleProfileCount: number;
  primaryCycleCandidateCount: number;
  skippedNonPositiveRows: number;
  topSpenders: CycleSpenderAgg[];
}

const MIN_YEAR_REPORTS = 50;
const QUARTERS_PER_YEAR = 4;

function isSelected(row: LobbyQuarterlyRow): boolean {
  return String(row.selection_status ?? 'selected').trim().toLowerCase() === 'selected';
}

/**
 * The newest year with reports for all four quarters. A year in progress would make
 * a few weeks of filings look like a collapse in lobbying, so it is used only when
 * no complete year exists, and then `quartersReported` says how much of it there is.
 */
function pickReportingYear(rows: LobbyQuarterlyRow[]): {
  latestYear: number;
  quartersReported: number;
} {
  const years = new Map<number, { count: number; quarters: Map<string, number> }>();
  for (const row of rows) {
    const year = Math.round(asNumber(row.filing_year));
    if (!isSelected(row) || year < 2015) continue;
    const entry = years.get(year) ?? { count: 0, quarters: new Map<string, number>() };
    entry.count += 1;
    const quarter = String(row.filing_period ?? '').trim();
    if (quarter) entry.quarters.set(quarter, (entry.quarters.get(quarter) ?? 0) + 1);
    years.set(year, entry);
  }
  const newestFirst = [...years.entries()].sort((a, b) => b[0] - a[0]);
  const withVolume = newestFirst.filter(([, y]) => y.count >= MIN_YEAR_REPORTS);
  // A quarter counts once it has at least half as many reports as the busiest one.
  const fullQuarters = (quarters: Map<string, number>): number => {
    const busiest = Math.max(0, ...quarters.values());
    return [...quarters.values()].filter((n) => n * 2 >= busiest).length;
  };
  const best =
    withVolume.find(([, y]) => fullQuarters(y.quarters) >= QUARTERS_PER_YEAR) ??
    withVolume.find(([, y]) => fullQuarters(y.quarters) >= 2) ??
    withVolume[0] ??
    newestFirst[0];
  return best
    ? { latestYear: best[0], quartersReported: fullQuarters(best[1].quarters) }
    : { latestYear: 0, quartersReported: 0 };
}

/** Adds an amount under the registrant's Senate ID, or its name when no ID is given. */
function addToRegistrant(
  totals: Map<string, { name: string; amount: number; filings: number }>,
  row: LobbyQuarterlyRow,
  amount: number
): void {
  const name = String(row.registrant_name ?? row.client_name ?? '').trim();
  const key = String(row.registrant_id ?? '').trim() || name.toLowerCase();
  if (!key || !name) return;
  const current = totals.get(key) ?? { name, amount: 0, filings: 0 };
  current.amount += amount;
  current.filings += 1;
  totals.set(key, current);
}

export function aggregateLobbyingMetrics(
  lobbyQuarterly: LobbyQuarterlyRow[],
  lobbyIssues: LobbyIssueRow[]
): LobbyingMetrics {
  const { latestYear, quartersReported } = pickReportingYear(lobbyQuarterly);

  // Overlap policy: NEVER sum reported firm income with in-house expenses because
  // in-house expenses can include fees paid to outside lobbying firms.
  let selectedProfilesCount = 0;
  let unresolvedProfilesCount = 0;
  let totalFirmIncomeUsd = 0;
  let totalInHouseExpensesUsd = 0;
  const inHouseAgg = new Map<string, { name: string; amount: number; filings: number }>();
  const firmIncomeAgg = new Map<string, { name: string; amount: number; filings: number }>();

  for (const r of lobbyQuarterly) {
    if (!latestYear || Math.round(asNumber(r.filing_year)) !== latestYear) continue;
    if (!isSelected(r)) {
      unresolvedProfilesCount += 1;
      continue;
    }
    selectedProfilesCount += 1;
    const inc = asNumber(r.income);
    const exp = asNumber(r.expenses);
    if (exp > 0) {
      totalInHouseExpensesUsd += exp;
      addToRegistrant(inHouseAgg, r, exp);
    }
    if (inc > 0) {
      totalFirmIncomeUsd += inc;
      addToRegistrant(firmIncomeAgg, r, inc);
    }
  }

  const issueAgg = new Map<string, { inHouse: number; firmIncome: number; filings: number }>();
  if (latestYear > 0) {
    const yearPrefix = String(latestYear);
    for (const r of lobbyIssues) {
      if (!formatIsoDate(r.period_start).startsWith(yearPrefix)) continue;
      const code = String(r.issue_code ?? '').trim().toUpperCase();
      if (!code) continue;
      const inc = asNumber(r.income);
      const exp = asNumber(r.expenses);
      if (inc <= 0 && exp <= 0) continue;
      const cur = issueAgg.get(code) ?? { inHouse: 0, firmIncome: 0, filings: 0 };
      if (exp > 0) cur.inHouse += exp;
      if (inc > 0) cur.firmIncome += inc;
      cur.filings += 1;
      issueAgg.set(code, cur);
    }
  }

  const topIssues = [...issueAgg.entries()]
    .sort((a, b) => Math.max(b[1].inHouse, b[1].firmIncome) - Math.max(a[1].inHouse, a[1].firmIncome))
    .slice(0, 6);
  const topInHouse = [...inHouseAgg.values()]
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 6)
    .map((o): [string, { expenses: number; filings: number }] => [
      o.name,
      { expenses: o.amount, filings: o.filings },
    ]);
  const topFirms = [...firmIncomeAgg.values()]
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 6)
    .map((f): [string, { income: number; filings: number }] => [
      f.name,
      { income: f.amount, filings: f.filings },
    ]);

  return {
    latestYear,
    quartersReported,
    selectedProfilesCount,
    unresolvedProfilesCount,
    totalFirmIncomeUsd,
    totalInHouseExpensesUsd,
    topIssues,
    topInHouse,
    topFirms,
  };
}

export function aggregateFecOutsideSpending(
  outsideSpenders: FecOutsideSpenderRow[],
  outsideProfiles: FecOutsideProfileRow[]
): FecCycleMetrics {
  const byCycle = new Map<
    string,
    {
      spendersTotalUsd: number;
      positiveSpenderRows: number;
      spenders: Map<string, CycleSpenderAgg>;
      spenderCandidates: Set<string>;
      profilesTotalUsd: number;
      profileCount: number;
      profileCandidates: Set<string>;
    }
  >();
  let skippedNonPositiveRows = 0;

  const ensureCycleBucket = (cycle: string) => {
    let bucket = byCycle.get(cycle);
    if (!bucket) {
      bucket = {
        spendersTotalUsd: 0,
        positiveSpenderRows: 0,
        spenders: new Map<string, CycleSpenderAgg>(),
        spenderCandidates: new Set<string>(),
        profilesTotalUsd: 0,
        profileCount: 0,
        profileCandidates: new Set<string>(),
      };
      byCycle.set(cycle, bucket);
    }
    return bucket;
  };

  for (const p of outsideProfiles) {
    const amt = asNumber(p.total);
    if (amt <= 0) {
      skippedNonPositiveRows += 1;
      continue;
    }
    const rawCycle = String(p.source_cycle ?? '').trim();
    const cycleMatch = rawCycle.match(/^(19|20)\d{2}$/);
    const cycle = cycleMatch ? cycleMatch[0] : rawCycle || 'Unspecified';
    const bucket = ensureCycleBucket(cycle);
    bucket.profilesTotalUsd += amt;
    bucket.profileCount += 1;
    const candKey = String(p.candidate_id ?? p.candidate_name ?? '').trim().toLowerCase();
    if (candKey) bucket.profileCandidates.add(candKey);
  }

  for (const r of outsideSpenders) {
    const amt = asNumber(r.total);
    if (amt <= 0) {
      skippedNonPositiveRows += 1;
      continue;
    }
    const rawCycle = String(r.source_cycle ?? '').trim();
    const cycleMatch = rawCycle.match(/^(19|20)\d{2}$/);
    const cycle = cycleMatch ? cycleMatch[0] : rawCycle || 'Unspecified';
    const name = String(r.spender_name ?? '').trim();

    const bucket = ensureCycleBucket(cycle);
    bucket.spendersTotalUsd += amt;
    bucket.positiveSpenderRows += 1;
    const candKey = String(r.candidate_name ?? '').trim().toLowerCase();
    if (candKey) bucket.spenderCandidates.add(candKey);

    if (name) {
      const spenderKey = String(r.spender_id ?? '').trim() || name.toLowerCase();
      const cur = bucket.spenders.get(spenderKey) ?? {
        name,
        cycle,
        total: 0,
        support: 0,
        oppose: 0,
        other: 0,
        topCandidate: '',
        topCandAmt: 0,
      };
      cur.total += amt;
      const postureCode = String(r.support_oppose ?? '').trim().toUpperCase();
      if (postureCode === 'S') cur.support += amt;
      else if (postureCode === 'O') cur.oppose += amt;
      else cur.other += amt;
      if (amt > cur.topCandAmt && r.candidate_name) {
        cur.topCandAmt = amt;
        cur.topCandidate = candidateNameInOrder(String(r.candidate_name));
      }
      bucket.spenders.set(spenderKey, cur);
    }
  }

  const availableCycles = [...byCycle.keys()].sort((a, b) => {
    const na = /^\d{4}$/.test(a) ? Number(a) : -1;
    const nb = /^\d{4}$/.test(b) ? Number(b) : -1;
    return nb - na;
  });
  const primaryCycle = availableCycles[0] ?? '';
  const primaryCycleBucket = primaryCycle ? byCycle.get(primaryCycle) : undefined;
  const hasProfileScope = Boolean(primaryCycleBucket && primaryCycleBucket.profileCount > 0);
  const primaryCycleUsd = hasProfileScope
    ? primaryCycleBucket!.profilesTotalUsd
    : primaryCycleBucket?.spendersTotalUsd ?? 0;
  const primaryCycleProfileCount = primaryCycleBucket?.profileCount ?? 0;
  const primaryCycleCandidateCount = hasProfileScope
    ? primaryCycleBucket!.profileCandidates.size
    : primaryCycleBucket?.spenderCandidates.size ?? 0;
  const topSpenders: CycleSpenderAgg[] = primaryCycleBucket
    ? [...primaryCycleBucket.spenders.values()]
        .sort((a, b) => b.total - a.total)
        .slice(0, 8)
    : [];

  return {
    primaryCycle,
    otherCycles: availableCycles.slice(1),
    hasProfileScope,
    primaryCycleUsd,
    primaryCycleProfileCount,
    primaryCycleCandidateCount,
    skippedNonPositiveRows,
    topSpenders,
  };
}
