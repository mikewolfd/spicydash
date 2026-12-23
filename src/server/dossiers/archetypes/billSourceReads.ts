import type { CoverageState } from '../../../types/coverage.ts';
import { asString, formatOrdinal } from '../../../utils/civicPrimitives.ts';
import {
  getTableCongressRange,
  readRowsByRowGroupKey,
  type ExtendedManifestView,
} from '../../core/parquetSlice.ts';
import { logDegradedRead } from '../../logger.ts';
import type { RawDossierRow } from '../dossierHelpers.ts';
import { BILL_POLICY_LINK_COLUMNS, POLICY_STATEMENT_COLUMNS, type BillReviewRows } from './billReviews.ts';

/**
 * Reads every row a bill has in a table, or says why there are none: not covered, failed, or
 * empty. Without `congressNum`, a Congress that the table lacks reads as empty. `keyColumn` is for
 * a table that files its rows under another ID than the bill's.
 */
export async function readBillRowsComplete(
  manifest: ExtendedManifestView,
  tableName: string,
  keys: string[],
  columns: string[],
  congressNum: number | null,
  keyColumn = 'bill_id'
): Promise<{ rows: RawDossierRow[]; coverage: CoverageState }> {
  try {
    if (congressNum != null) {
      const range = await getTableCongressRange(manifest, tableName, keyColumn);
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
      keyColumn,
      keys,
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

/** The White House statements about a bill. Most bills have none, and then only the links are read. */
export async function readPolicyStatements(
  manifest: ExtendedManifestView,
  billKey: string
): Promise<Pick<BillReviewRows, 'policyLinks' | 'policyStatements'>> {
  const policyLinks = await readBillRowsComplete(
    manifest, 'administration_policy_bill_links', [billKey], BILL_POLICY_LINK_COLUMNS, null
  );
  const policyStatements = await readBillRowsComplete(
    manifest,
    'administration_policy_statements',
    policyLinks.rows.map((row) => asString(row.statement_id)),
    POLICY_STATEMENT_COLUMNS,
    null,
    'statement_id'
  );
  return { policyLinks, policyStatements };
}
