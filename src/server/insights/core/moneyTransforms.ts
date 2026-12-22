import {
  type FecOutsideProfileRow,
  type FecOutsideSpenderRow,
  type LobbyIssueRow,
  type LobbyQuarterlyRow,
} from './coreTypes.ts';
import { asNumber, formatIsoDate } from '../../../utils/civicPrimitives.ts';
import { normalizeDisplayName } from '../../../utils/displayNormalization.ts';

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

export function aggregateLobbyingMetrics(
  lobbyQuarterly: LobbyQuarterlyRow[],
  lobbyIssues: LobbyIssueRow[]
): LobbyingMetrics {
  const yearCounts = new Map<number, number>();
  for (const r of lobbyQuarterly) {
    const status = String(r.selection_status ?? 'selected').trim().toLowerCase();
    if (status !== 'selected') continue;
    const y = Math.round(asNumber(r.filing_year));
    if (y >= 2015) yearCounts.set(y, (yearCounts.get(y) ?? 0) + 1);
  }
  const yearsWithVolume = [...yearCounts.entries()]
    .filter(([, count]) => count >= 50)
    .map(([y]) => y)
    .sort((a, b) => a - b);
  const allLobbyYears = [...yearCounts.keys()].sort((a, b) => a - b);
  const latestYear =
    yearsWithVolume[yearsWithVolume.length - 1] ??
    allLobbyYears[allLobbyYears.length - 1] ??
    0;

  // Overlap policy: NEVER sum reported firm income with in-house expenses because
  // in-house expenses can include fees paid to outside lobbying firms.
  let selectedProfilesCount = 0;
  let unresolvedProfilesCount = 0;
  let totalFirmIncomeUsd = 0;
  let totalInHouseExpensesUsd = 0;
  const inHouseAgg = new Map<string, { expenses: number; filings: number }>();
  const firmIncomeAgg = new Map<string, { income: number; filings: number }>();

  if (latestYear > 0) {
    for (const r of lobbyQuarterly) {
      if (Math.round(asNumber(r.filing_year)) !== latestYear) continue;
      const status = String(r.selection_status ?? 'selected').trim().toLowerCase();
      if (status !== 'selected') {
        unresolvedProfilesCount += 1;
        continue;
      }
      selectedProfilesCount += 1;
      const inc = asNumber(r.income);
      const exp = asNumber(r.expenses);

      if (exp > 0) {
        totalInHouseExpensesUsd += exp;
        const orgName = String(r.client_name ?? r.registrant_name ?? '').trim();
        if (orgName) {
          const cur = inHouseAgg.get(orgName) ?? { expenses: 0, filings: 0 };
          cur.expenses += exp;
          cur.filings += 1;
          inHouseAgg.set(orgName, cur);
        }
      }
      if (inc > 0) {
        totalFirmIncomeUsd += inc;
        const firmName = String(r.registrant_name ?? r.client_name ?? '').trim();
        if (firmName) {
          const cur = firmIncomeAgg.get(firmName) ?? { income: 0, filings: 0 };
          cur.income += inc;
          cur.filings += 1;
          firmIncomeAgg.set(firmName, cur);
        }
      }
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
  const topInHouse = [...inHouseAgg.entries()]
    .sort((a, b) => b[1].expenses - a[1].expenses)
    .slice(0, 6);
  const topFirms = [...firmIncomeAgg.entries()]
    .sort((a, b) => b[1].income - a[1].income)
    .slice(0, 6);

  return {
    latestYear,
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
      const spenderKey = name.toLowerCase();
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
        cur.topCandidate = normalizeDisplayName(String(r.candidate_name));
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
