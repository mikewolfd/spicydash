import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createExactKeyStat,
  createQualifiedKeyStat,
  formatCoverageEmptyMessage,
  formatCoverageStatDisplay,
  formatExplorerScopeClause,
  formatExplorerScopeText,
  formatMissingDetailsNote,
  formatMissingSourcesNote,
} from './coverageDisplay.ts';

describe('coverageDisplay (Axiom I)', () => {
  it('never renders 0 or none for partial_sample, not_loaded, failed, or not_covered', () => {
    const partialZero = formatCoverageStatDisplay({
      state: 'partial_sample',
      loadedRows: 8000,
      sourceTotalRows: 939574,
      matchedInSample: 0,
      reason: 'tail slice',
    });
    assert.equal(partialZero.displayValue, 'Sampled');
    assert.equal(partialZero.isExactCount, false);
    assert.ok(partialZero.scopeNote?.includes('8,000 of 939,574'));

    const partialHit = formatCoverageStatDisplay({
      state: 'partial_sample',
      loadedRows: 1500,
      sourceTotalRows: 50000,
      matchedInSample: 3,
      reason: 'head slice',
    });
    assert.equal(partialHit.displayValue, '3+ (sample)');
    assert.equal(partialHit.isExactCount, false);

    const notCovered = formatCoverageStatDisplay({
      state: 'not_covered',
      reason: 'Source does not cover bills prior to the 108th Congress',
      coveredRange: '108th–119th Congress',
    });
    assert.equal(notCovered.displayValue, 'Not covered');
    assert.equal(notCovered.isExactCount, false);
    assert.ok(notCovered.scopeNote?.includes('108th–119th Congress'));

    const failed = formatCoverageStatDisplay({
      state: 'failed',
      reason: 'Network timeout',
    });
    assert.equal(failed.displayValue, 'Unavailable');
    assert.equal(failed.isExactCount, false);

    const notLoaded = formatCoverageStatDisplay({ state: 'not_loaded' });
    assert.equal(notLoaded.displayValue, 'Not loaded');
    assert.equal(notLoaded.isExactCount, false);
  });

  it('renders exact counts only for complete and confirmed_empty', () => {
    const exact = createExactKeyStat(
      'Recorded actions',
      { state: 'complete', count: 84, totalRows: 939574 },
      { plainNote: 'Complete read', stafferNote: 'bill_actions' }
    );
    assert.equal(exact.value, '84');

    const empty = createExactKeyStat(
      'Committee referrals',
      { state: 'confirmed_empty', sourceTotalRows: 288258 },
      { plainNote: 'Complete read', stafferNote: 'bill_committees' }
    );
    assert.equal(empty.value, '0');
    assert.ok(empty.scopeNote?.includes('288,258'));

    const qualified = createQualifiedKeyStat(
      'LOBBYING filings',
      {
        state: 'partial_sample',
        loadedRows: 5000,
        sourceTotalRows: 200000,
        matchedInSample: 0,
        reason: 'bounded preview',
      },
      { plainNote: 'Sampled', stafferNote: 'lda' }
    );
    assert.equal(qualified.value, 'Sampled');
  });

  it('never claims zero records exist in empty message for partial_sample', () => {
    const msg = formatCoverageEmptyMessage({
      state: 'partial_sample',
      loadedRows: 8000,
      sourceTotalRows: 939574,
      matchedInSample: 0,
      reason: 'tail slice',
    });
    assert.ok(msg.includes('does not confirm zero records exist'));
  });

  it('formats explorer match counts and partial slice order truthfully', () => {
    assert.equal(
      formatExplorerScopeClause({ scannedRows: 14884, sourceTotalRows: 14884 }),
      undefined
    );
    assert.equal(
      formatExplorerScopeText({
        totalMatches: 18,
        scannedRows: 14884,
        sourceTotalRows: 14884,
        startIdx: 1,
        endIdx: 18,
      }),
      'Showing 1–18 of 18 matching records'
    );
    assert.equal(
      formatExplorerScopeText({
        totalMatches: 18,
        scannedRows: 1500,
        sourceTotalRows: 14884,
        sliceOrder: 'most_recent',
        startIdx: 1,
        endIdx: 18,
      }),
      'Showing 1–18 of 18 matching records in the 1,500 most recent of 14,884 records'
    );
    assert.equal(
      formatExplorerScopeText({
        totalMatches: 1,
        scannedRows: 12000,
        sourceTotalRows: 423204,
        sliceOrder: 'first',
      }),
      '1 matching record in the first 12,000 of 423,204 records in file order'
    );
    assert.equal(
      formatExplorerScopeText({
        totalMatches: 0,
        scannedRows: 2000,
        sourceTotalRows: 34653306,
      }),
      '0 matching records in the last 2,000 of 34,653,306 records in file order'
    );
  });

  it('states a selected set of records without claiming a file position', () => {
    assert.equal(
      formatExplorerScopeText({
        totalMatches: 3,
        scannedRows: 12000,
        sourceTotalRows: 180000,
        sliceOrder: 'selected',
      }),
      '3 matching records in 12,000 of 180,000 records'
    );
  });

  it('names what a failed source or lookup leaves out', () => {
    assert.equal(formatMissingSourcesNote('findings', []), undefined);
    assert.equal(formatMissingDetailsNote(undefined), undefined);
    assert.equal(
      formatMissingSourcesNote('findings', ['Lobbying', 'Campaign committees']),
      'Some findings are missing because we couldn’t load: Lobbying; Campaign committees.'
    );
    assert.ok(formatMissingDetailsNote(['bill_actions'])?.startsWith('Some names, dates or links are missing'));
  });
});
