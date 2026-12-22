import { asNumber as n, asString as s } from '../../../utils/civicPrimitives.ts';
import { countedExpenditures, electionCycle, writtenNameKey } from '../../outsideSpendingRules.ts';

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

/** Adds up independent expenditures by spender, candidate and side, one row for each cycle. */
export function summarizeIndependentExpenditures(
  expenditures: RawRow[],
  committeesWithReports: ReadonlySet<string>
): OutsideSpendingSummary {
  const { lines, unsupportedFilers } = countedExpenditures(expenditures, committeesWithReports);
  const spenderNames = new CommonNames();
  const candidateNames = new CommonNames();
  const totals = new Map<string, OutsideSpendingTotal>();
  const cycles = new Set<string>();
  for (const r of lines) {
    const spenderId = s(r.spender_native_id).toUpperCase();
    const cycle = electionCycle(r.source_cycle);
    const amount = n(r.amount);
    const candidateName = s(r.candidate_name);
    const candidateKey = writtenNameKey(candidateName);
    const side = s(r.support_oppose_code).toUpperCase();
    spenderNames.add(spenderId, s(r.spender_name));
    candidateNames.add(candidateKey, candidateName);
    cycles.add(cycle);
    const key = `${cycle}|${spenderId}|${candidateKey}|${side}`;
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
  return { totals: named, cycles: Array.from(cycles).sort(), unsupportedFilers };
}
