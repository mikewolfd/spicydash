import type {
  CappedSliceCoverageState,
  CoverageState,
  ExhaustiveCountCoverageState,
} from '../types/coverage.ts';
import type { KeyStat } from '../types/visualizations.ts';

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
        displayValue: 'Not loaded',
        scopeNote: coverage.reason,
        isExactCount: false,
      };
    case 'confirmed_empty':
      return {
        displayValue: '0',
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
        displayValue: 'Sampled',
        scopeNote: `${checkedNote} Total not verified.`,
        isExactCount: false,
      };
    }
    case 'failed':
      return {
        displayValue: 'Unavailable',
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

export function createExactKeyStat(
  label: string,
  coverage: ExhaustiveCountCoverageState,
  meta: Omit<KeyStat, 'label' | 'value' | 'coverage'>
): KeyStat {
  const formatted = formatCoverageStatDisplay(coverage);
  return {
    ...meta,
    label,
    value: formatted.displayValue,
    scopeNote: meta.scopeNote ?? formatted.scopeNote,
    coverage,
  };
}

export function createQualifiedKeyStat(
  label: string,
  coverage: CappedSliceCoverageState,
  meta: Omit<KeyStat, 'label' | 'value' | 'coverage'>
): KeyStat {
  const formatted = formatCoverageStatDisplay(coverage);
  return {
    ...meta,
    label,
    value: formatted.displayValue,
    scopeNote: meta.scopeNote ?? formatted.scopeNote,
    coverage,
  };
}
