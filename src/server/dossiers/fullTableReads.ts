import { readFullTableColumns } from '../core/parquetSlice.ts';
import { logDegradedRead } from '../logger.ts';
import { getLiveManifest } from '../manifestService.ts';
import { requireReadableSource, type DossierSliceResult, type RawDossierRow } from './dossierHelpers.ts';

/**
 * Reads every row of a catalog table (all parts, no row cap), for work that needs all of them:
 * a part of the daily build, or a search by part of a name. The number of rows does not say how
 * much a reader downloads. A page that knows its record's ID reads its rows with keyedReads.ts.
 */
export async function readCompleteDossierTable(
  tableName: string,
  columns: string[]
): Promise<DossierSliceResult> {
  const manifest = await getLiveManifest();
  const entry = manifest.byTableName[tableName];
  if (!entry?.url) {
    return {
      rows: [],
      totalRows: 0,
      sampled: false,
      coverage: { state: 'not_loaded', reason: 'This source is not in the current data release.' },
    };
  }
  try {
    const { rows, totalRows, coverage } = await readFullTableColumns<RawDossierRow>(
      manifest,
      tableName,
      columns
    );
    return { rows, totalRows, sampled: false, coverage };
  } catch (err) {
    logDegradedRead('completeProfileTable', tableName, err);
    return {
      rows: [],
      totalRows: entry.rowCount ?? 0,
      sampled: false,
      coverage: { state: 'failed', reason: 'This source could not be read right now.' },
    };
  }
}

/**
 * Reads the table that decides whether a record exists. When it cannot be read, the page
 * says so: a missing answer must never look like "there is no such record".
 */
export async function readRequiredDossierTable(
  sourceLabel: string,
  tableName: string,
  columns: string[]
): Promise<DossierSliceResult> {
  const slice = await readCompleteDossierTable(tableName, columns);
  requireReadableSource(slice, sourceLabel);
  return slice;
}
