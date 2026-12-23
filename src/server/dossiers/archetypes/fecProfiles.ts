import type { CoverageState } from '../../../types/coverage.ts';
import { readRowsByRowGroupKey } from '../../core/parquetSlice.ts';
import { logDegradedRead } from '../../logger.ts';
import { getLiveManifest } from '../../manifestService.ts';
import type { RawDossierRow } from '../dossierHelpers.ts';

export const FEC_PROFILE_COLUMNS = [
  'entity_id', 'entity_kind', 'entity_name', 'source_cycle', 'period_end',
  'receipts', 'disbursements', 'cash_on_hand', 'debts_owed',
];

/** What campaign committees reported for each election cycle, by FEC committee ID. */
export async function readFecProfiles(
  committeeIds: string[]
): Promise<{ rows: RawDossierRow[]; coverage: CoverageState }> {
  try {
    return await readRowsByRowGroupKey<RawDossierRow>(
      await getLiveManifest(),
      'fec_financial_profiles',
      'entity_id',
      committeeIds,
      FEC_PROFILE_COLUMNS
    );
  } catch (err) {
    logDegradedRead('fecProfiles', 'fec_financial_profiles', err);
    return {
      rows: [],
      coverage: { state: 'failed', reason: 'The campaign finance totals could not be read right now.' },
    };
  }
}
