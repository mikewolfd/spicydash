import type { CoverageState } from '../../types/coverage.ts';
import { asOptionalNumber as optNum } from '../../utils/civicPrimitives.ts';
import type { RawDossierRow } from './dossierHelpers.ts';

/** Adds the reported amounts; null when no row reports one, so a gap never reads as $0. */
export function sumReported(rows: RawDossierRow[], columns: string[]): number | null {
  const amounts = rows
    .flatMap((r) => columns.map((c) => optNum(r[c])))
    .filter((v): v is number => v !== null);
  return amounts.length > 0 ? amounts.reduce((acc, v) => acc + v, 0) : null;
}

/** True when a source was not read at all, so nothing can be said about what it holds. */
export function isUnreadCoverage(coverage?: CoverageState): boolean {
  return coverage?.state === 'failed' || coverage?.state === 'not_loaded';
}

/** A capped, failed or missing read keeps its own state; otherwise the count is exact. */
export function countCoverage(read: CoverageState | undefined, count: number): CoverageState {
  if (read && (read.state === 'partial_sample' || isUnreadCoverage(read))) return read;
  return count > 0 ? { state: 'complete', count } : { state: 'confirmed_empty' };
}

/** A count as reported; a gap reads as a gap, never as 0. */
export function formatReportedCount(raw: unknown): string {
  return optNum(raw)?.toLocaleString('en-US') ?? 'Not reported';
}
