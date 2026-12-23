import type { CoverageState } from '../types/coverage.ts';
import type { DataTableSection } from '../types/visualizations.ts';

export interface FormattedCoverageStat {
  displayValue: string;
  scopeNote?: string;
  isExactCount: boolean;
}

/**
 * Exhaustive formatter for Axiom I CoverageState values.
 * Never outputs "0", "none", or an unqualified count from a partial_sample,
 * not_loaded, failed, or not_covered source.
 */
export function formatCoverageStatDisplay(
  coverage: CoverageState
): FormattedCoverageStat {
  switch (coverage.state) {
    case 'not_loaded':
      return {
        displayValue: 'Couldn’t load',
        scopeNote: coverage.reason,
        isExactCount: false,
      };
    case 'confirmed_empty':
      return {
        displayValue: 'None',
        scopeNote:
          coverage.reason ??
          (typeof coverage.sourceTotalRows === 'number'
            ? `Confirmed across ${coverage.sourceTotalRows.toLocaleString('en-US')} source rows.`
            : undefined),
        isExactCount: true,
      };
    case 'partial_sample': {
      const checkedNote = `Checked ${coverage.loadedRows.toLocaleString('en-US')} of ${coverage.sourceTotalRows.toLocaleString('en-US')} rows (${coverage.reason}).`;
      if (coverage.matchedInSample > 0) {
        return {
          displayValue: `${coverage.matchedInSample.toLocaleString('en-US')}+ (sample)`,
          scopeNote: checkedNote,
          isExactCount: false,
        };
      }
      return {
        displayValue: 'None found',
        scopeNote: checkedNote,
        isExactCount: false,
      };
    }
    case 'failed':
      return {
        displayValue: 'Couldn’t load',
        scopeNote: coverage.reason,
        isExactCount: false,
      };
    case 'not_covered':
      return {
        displayValue: 'Not covered',
        scopeNote: coverage.coveredRange
          ? `${coverage.reason} (covered: ${coverage.coveredRange}).`
          : coverage.reason,
        isExactCount: false,
      };
    case 'complete':
      return {
        displayValue: coverage.count.toLocaleString('en-US'),
        isExactCount: true,
      };
    default: {
      const _exhaustive: never = coverage;
      return _exhaustive;
    }
  }
}

export function formatCoverageEmptyMessage(coverage: CoverageState): string {
  switch (coverage.state) {
    case 'not_loaded':
      return coverage.reason ?? 'This source has not been loaded yet.';
    case 'confirmed_empty':
      return coverage.reason ?? 'No records exist for this entity in the complete source table.';
    case 'partial_sample':
      return `No matches appeared in the ${coverage.loadedRows.toLocaleString('en-US')} sampled rows (of ${coverage.sourceTotalRows.toLocaleString('en-US')} total). This does not confirm zero records exist.`;
    case 'failed':
      return coverage.reason || 'Could not retrieve rows from this source right now.';
    case 'not_covered':
      return coverage.coveredRange
        ? `${coverage.reason} Available range: ${coverage.coveredRange}.`
        : coverage.reason;
    case 'complete':
      return 'No matching rows were returned for this record.';
    default: {
      const _exhaustive: never = coverage;
      return _exhaustive;
    }
  }
}

type TableRowTotals = Pick<
  DataTableSection,
  'rows' | 'totalMatches' | 'coverage' | 'fetchFailed' | 'isSampled' | 'sampleSize' | 'sourceTotalRows'
>;

/** How many rows a filter on this table looks through, and of how many. Null when the table holds them all. */
export function findUnsearchedRows(table: TableRowTotals): { loaded: number; total: number } | null {
  const { rows, totalMatches = 0, coverage, isSampled, sampleSize, sourceTotalRows } = table;
  const sample = coverage?.state === 'partial_sample' ? coverage : null;
  const found = Math.max(totalMatches, sample?.matchedInSample ?? 0);
  if (found > rows.length) return { loaded: rows.length, total: found };
  // Every row that was found is here, but only part of the source was read
  if (sample) return { loaded: sample.loadedRows, total: sample.sourceTotalRows };
  if (isSampled && sampleSize && sourceTotalRows && sampleSize < sourceTotalRows) {
    return { loaded: sampleSize, total: sourceTotalRows };
  }
  return null;
}

/** The line above a table: how many rows are on screen, and of how many. */
export function describeTableRowCount(
  table: TableRowTotals,
  view: { shown: number; matching: number; isFiltered: boolean }
): string {
  const n = (value: number) => value.toLocaleString('en-US');
  const { coverage } = table;
  const loaded = table.rows.length;
  if (table.fetchFailed || coverage?.state === 'failed' || coverage?.state === 'not_loaded') {
    return 'Couldn’t load';
  }
  if (coverage?.state === 'not_covered') return 'Outside source coverage';
  if (coverage?.state === 'partial_sample' && loaded === 0) {
    return `Sampled (${n(coverage.loadedRows)} of ${n(coverage.sourceTotalRows)} rows checked)`;
  }
  if (view.isFiltered) {
    return `Showing ${n(view.shown)} of ${n(view.matching)} matching rows (${n(loaded)} searched)`;
  }
  if (table.totalMatches && table.totalMatches > loaded) {
    return `Showing ${n(view.shown)} of ${n(loaded)} loaded rows (${n(table.totalMatches)} in total)`;
  }
  return `Showing ${n(view.shown)} of ${n(loaded)} ${loaded === 1 ? 'row' : 'rows'}`;
}

export type ExplorerSliceOrder = 'first' | 'last' | 'most_recent';

export interface ExplorerScopeOptions {
  totalMatches: number;
  scannedRows?: number;
  sourceTotalRows?: number;
  sliceOrder?: ExplorerSliceOrder;
  startIdx?: number;
  endIdx?: number;
}

/** Says how much of the table was searched, or undefined when all of it was. */
export function formatExplorerScopeClause(opts: {
  scannedRows?: number;
  sourceTotalRows?: number;
  sliceOrder?: ExplorerSliceOrder;
}): string | undefined {
  const { scannedRows, sourceTotalRows, sliceOrder } = opts;
  if (
    typeof sourceTotalRows !== 'number' ||
    typeof scannedRows !== 'number' ||
    sourceTotalRows <= scannedRows
  ) {
    return undefined;
  }
  const scanned = scannedRows.toLocaleString('en-US');
  const searched = sliceOrder === 'most_recent' ? `the ${scanned} most recent` : scanned;
  return `Searched ${searched} of ${sourceTotalRows.toLocaleString('en-US')} records (not the whole table)`;
}

/**
 * Match count and search scope for the explorer page and CSV headers. Never implies that the
 * whole table was searched when only part of it was.
 */
export function formatExplorerScopeText(opts: ExplorerScopeOptions): string {
  const { totalMatches, startIdx, endIdx } = opts;
  const noun = totalMatches === 1 ? 'record' : 'records';
  const hasRange = totalMatches > 0 && typeof startIdx === 'number' && typeof endIdx === 'number';
  const rangePrefix = hasRange
    ? `Showing ${startIdx.toLocaleString('en-US')}–${endIdx.toLocaleString('en-US')} of `
    : '';
  const count = `${rangePrefix}${totalMatches.toLocaleString('en-US')} matching ${noun}`;
  const clause = formatExplorerScopeClause(opts);
  return clause ? `${count}. ${clause}` : count;
}
