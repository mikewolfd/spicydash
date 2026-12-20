/**
 * Axiom I explicit data-coverage states.
 *
 * A plausible wrong zero from a capped slice or uncovered time range is worse
 * than an empty or qualified state. Every bounded read and entity metric should
 * carry one of these discriminated states so UI components render honestly and
 * exhaustive switches reject unhandled states at compile time.
 */
export type CoverageState =
  | {
      state: 'not_loaded';
      reason?: string;
    }
  | {
      state: 'confirmed_empty';
      reason?: string;
      checkedRows?: number;
      sourceTotalRows?: number;
    }
  | {
      state: 'partial_sample';
      loadedRows: number;
      sourceTotalRows: number;
      matchedInSample: number;
      reason: string;
    }
  | {
      state: 'failed';
      reason: string;
    }
  | {
      state: 'not_covered';
      reason: string;
      coveredRange?: string;
    }
  | {
      state: 'complete';
      count: number;
      totalRows?: number;
    };

export type CappedSliceCoverageState = Extract<
  CoverageState,
  { state: 'not_loaded' | 'partial_sample' | 'failed' | 'not_covered' }
>;

export type ExhaustiveCountCoverageState = Extract<
  CoverageState,
  { state: 'complete' | 'confirmed_empty' }
>;
