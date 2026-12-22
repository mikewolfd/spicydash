import { asOptionalNumber, asString as s } from '../../../utils/civicPrimitives.ts';

type RawRow = Record<string, unknown>;

/** One spender's money for or against one candidate in one election cycle. */
export interface OutsideSpendingTotal extends RawRow {
  spender_id: string;
  spender_name: string;
  candidate_name: string;
  support_oppose: string;
  total: number;
  source_cycle: string;
}

export interface OutsideSpendingSummary {
  totals: OutsideSpendingTotal[];
  cycles: string[];
  /** Filers left out because no committee finance report exists for the cycle. */
  unsupportedFilers: number;
}

/** Keeps the most common spelling of a name; filings spell the same ID several ways. */
class CommonNames {
  private readonly counts = new Map<string, Map<string, number>>();

  add(id: string, name: string): void {
    if (!name) return;
    const names = this.counts.get(id) ?? new Map<string, number>();
    names.set(name, (names.get(name) ?? 0) + 1);
    this.counts.set(id, names);
  }

  get(id: string): string {
    let best = '';
    let bestCount = 0;
    for (const [name, count] of this.counts.get(id) ?? []) {
      if (count > bestCount) [best, bestCount] = [name, count];
    }
    return best;
  }
}

/**
 * Groups the ways one candidate is written ("HARRIS, KAMALA", "Harris, Kamala D."). The
 * written name is used, not the candidate ID: many rows have no ID, and one ID covers both
 * Biden and Harris in 2024 because the ticket changed.
 */
function writtenNameKey(name: string): string {
  const [surname, given = ''] = name.toLowerCase().split(',');
  const firstName = given.trim().split(/[\s.]+/)[0].replace(/[^a-z]/g, '');
  return `${surname.replace(/[^a-z]/g, '')}|${firstName}`;
}

/** FEC IDs that start with C9 belong to people and groups that are not political committees. */
function filesCommitteeReports(spenderId: string): boolean {
  return !/^C9/i.test(spenderId);
}

export function committeeCycleKey(cycle: unknown, committeeId: unknown): string {
  return `${s(cycle)}|${s(committeeId).toUpperCase()}`;
}

/**
 * Adds up independent expenditures by spender, candidate and side.
 *
 * The FEC file repeats money and holds filings nobody can stand behind, so three rules apply:
 * - An amended report replaces the one before it, so a report that a later one names as its
 *   predecessor is not counted.
 * - Rows without a cycle come from single filings outside the FEC's cycle file, and are not counted.
 * - A political committee must also file a finance report for the cycle. Filers without one
 *   (some claim billions of dollars) are left out, and their number is returned.
 */
export function summarizeIndependentExpenditures(
  expenditures: RawRow[],
  committeesWithReports: ReadonlySet<string>
): OutsideSpendingSummary {
  const inCycleFile = expenditures.filter((r) => s(r.source_cycle) && s(r.spender_native_id));
  const replaced = new Set<string>();
  for (const r of inCycleFile) {
    const previous = s(r.previous_report_number);
    if (previous) replaced.add(`${s(r.spender_native_id)}|${previous}`);
  }

  const spenderNames = new CommonNames();
  const candidateNames = new CommonNames();
  const totals = new Map<string, OutsideSpendingTotal>();
  const unsupported = new Set<string>();
  const cycles = new Set<string>();
  for (const r of inCycleFile) {
    const spenderId = s(r.spender_native_id).toUpperCase();
    const cycle = s(r.source_cycle);
    const amount = asOptionalNumber(r.amount);
    if (amount === null || replaced.has(`${s(r.spender_native_id)}|${s(r.report_number)}`)) continue;
    const committeeKey = committeeCycleKey(cycle, spenderId);
    if (filesCommitteeReports(spenderId) && !committeesWithReports.has(committeeKey)) {
      unsupported.add(committeeKey);
      continue;
    }
    const candidateName = s(r.candidate_name);
    const candidateKey = writtenNameKey(candidateName);
    const side = s(r.support_oppose_code).toUpperCase();
    spenderNames.add(spenderId, s(r.spender_name));
    candidateNames.add(candidateKey, candidateName);
    cycles.add(cycle);
    const key = `${committeeKey}|${candidateKey}|${side}`;
    const existing = totals.get(key);
    if (existing) {
      existing.total += amount;
    } else {
      totals.set(key, {
        spender_id: spenderId,
        spender_name: '',
        candidate_name: candidateKey,
        support_oppose: side,
        total: amount,
        source_cycle: cycle,
      });
    }
  }
  const named = Array.from(totals.values(), (row) => ({
    ...row,
    spender_name: spenderNames.get(row.spender_id),
    candidate_name: candidateNames.get(row.candidate_name),
  }));
  return { totals: named, cycles: Array.from(cycles).sort(), unsupportedFilers: unsupported.size };
}
