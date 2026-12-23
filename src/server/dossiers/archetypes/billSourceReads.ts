import type { CoverageState } from '../../../types/coverage.ts';
import { formatOrdinal } from '../../../utils/civicPrimitives.ts';
import {
  getTableCongressRange,
  readRowsByRowGroupKey,
  type ExtendedManifestView,
} from '../../core/parquetSlice.ts';
import { logDegradedRead } from '../../logger.ts';
import type { RawDossierRow } from '../dossierHelpers.ts';

/** Reads every row a bill has in a table, or says why there are none: not covered, failed, or empty. */
export async function readBillRowsComplete(
  manifest: ExtendedManifestView,
  tableName: string,
  candidateKeys: string[],
  columns: string[],
  congressNum: number | null
): Promise<{ rows: RawDossierRow[]; coverage: CoverageState }> {
  try {
    if (congressNum != null) {
      const range = await getTableCongressRange(manifest, tableName, 'bill_id');
      if (range && (congressNum < range.minCongress || congressNum > range.maxCongress)) {
        const coveredRange = `${formatOrdinal(range.minCongress)}–${formatOrdinal(range.maxCongress)} Congress`;
        return {
          rows: [],
          coverage: {
            state: 'not_covered',
            reason: `This source does not cover the ${formatOrdinal(congressNum)} Congress`,
            coveredRange,
          },
        };
      }
    }
    const res = await readRowsByRowGroupKey<RawDossierRow>(
      manifest,
      tableName,
      'bill_id',
      candidateKeys,
      columns
    );
    return { rows: res.rows, coverage: res.coverage };
  } catch (err) {
    logDegradedRead('billDiffDossier', tableName, err);
    return {
      rows: [],
      coverage: {
        state: 'failed',
        reason: `Could not read ${tableName} from the live catalog.`,
      },
    };
  }
}
