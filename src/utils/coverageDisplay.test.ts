import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  findUnsearchedRows,
  formatCoverageEmptyMessage,
  formatCoverageStatDisplay,
  formatExplorerScopeClause,
  formatExplorerScopeText,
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
    assert.equal(partialZero.displayValue, 'None found');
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
    assert.equal(failed.displayValue, 'Couldn’t load');
    assert.equal(failed.isExactCount, false);

    const notLoaded = formatCoverageStatDisplay({ state: 'not_loaded' });
    assert.equal(notLoaded.displayValue, 'Couldn’t load');
    assert.equal(notLoaded.isExactCount, false);
  });

  it('renders exact counts only for complete and confirmed_empty', () => {
    const exact = formatCoverageStatDisplay({ state: 'complete', count: 84, totalRows: 939574 });
    assert.deepEqual([exact.displayValue, exact.isExactCount], ['84', true]);

    const empty = formatCoverageStatDisplay({ state: 'confirmed_empty', sourceTotalRows: 288258 });
    assert.deepEqual([empty.displayValue, empty.isExactCount], ['None', true]);
    assert.ok(empty.scopeNote?.includes('288,258'));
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
      'Showing 1–18 of 18 matching records. Searched the 1,500 most recent of 14,884 records (not the whole table)'
    );
    assert.equal(
      formatExplorerScopeText({
        totalMatches: 1,
        scannedRows: 12000,
        sourceTotalRows: 423204,
        sliceOrder: 'first',
      }),
      '1 matching record. Searched 12,000 of 423,204 records (not the whole table)'
    );
    assert.equal(
      formatExplorerScopeText({
        totalMatches: 0,
        scannedRows: 2000,
        sourceTotalRows: 34653306,
      }),
      '0 matching records. Searched 2,000 of 34,653,306 records (not the whole table)'
    );
  });
});

describe('findUnsearchedRows', () => {
  const rows = [{ id: '1', cells: {} }, { id: '2', cells: {} }];

  it('counts what a filter cannot reach, whether rows were left out or never read', () => {
    assert.equal(findUnsearchedRows({ rows }), null);
    assert.equal(findUnsearchedRows({ rows, totalMatches: 2 }), null);
    assert.deepEqual(findUnsearchedRows({ rows, totalMatches: 9 }), { loaded: 2, total: 9 });
    assert.deepEqual(
      findUnsearchedRows({ rows, isSampled: true, sampleSize: 500, sourceTotalRows: 8000 }),
      { loaded: 500, total: 8000 }
    );
    assert.equal(findUnsearchedRows({ rows, isSampled: true, sampleSize: 80, sourceTotalRows: 80 }), null);
  });
});
