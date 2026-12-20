import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createExactKeyStat,
  createQualifiedKeyStat,
  formatCoverageEmptyMessage,
  formatCoverageStatDisplay,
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
});
