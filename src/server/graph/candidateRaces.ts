import { asOptionalNumber, asString as s } from '../../utils/civicPrimitives.ts';
import { TtlCache } from '../../utils/ttlCache.ts';
import { readFullTableColumns } from '../core/parquetSlice.ts';
import { getLiveManifest } from '../manifestService.ts';

const OFFICES: Record<string, string> = { H: 'U.S. House', S: 'U.S. Senate', P: 'President' };

/** The latest race of each FEC candidate number, in words: "U.S. House, AL-5, 2022". */
export type CandidateRaces = ReadonlyMap<string, string>;

/** Uses only what the FEC published for the candidate number. A missing part is left out. */
export function latestCandidateRaces(rows: Record<string, unknown>[]): CandidateRaces {
  const latest = new Map<string, { year: number; row: Record<string, unknown> }>();
  for (const row of rows) {
    const id = s(row.candidate_id).toUpperCase();
    const year = asOptionalNumber(row.election_year) ?? 0;
    if (id && year >= (latest.get(id)?.year ?? 0)) latest.set(id, { year, row });
  }
  const races = new Map<string, string>();
  for (const [id, { year, row }] of latest) {
    const code = s(row.office).toUpperCase();
    const office = OFFICES[code];
    if (!office) continue;
    const state = s(row.office_state).toUpperCase();
    const district = s(row.office_district);
    const place = !/^[A-Z]{2}$/.test(state) || code === 'P' || state === 'US'
      ? ''
      : code === 'H' && /^\d+$/.test(district) && Number(district) > 0
        ? `${state}-${Number(district)}`
        : state;
    races.set(id, [office, place, year || ''].filter(Boolean).join(', '));
  }
  return races;
}

const RACES_CACHE = new TtlCache<CandidateRaces>({ ttlMs: 60 * 60 * 1000, maxEntries: 1 });

export async function getCandidateRaces(): Promise<CandidateRaces> {
  const manifest = await getLiveManifest();
  return RACES_CACHE.getOrLoad(manifest.releaseId, async () => {
    const { rows } = await readFullTableColumns(manifest, 'fec_candidate_history', [
      'candidate_id',
      'election_year',
      'office',
      'office_state',
      'office_district',
    ]);
    return latestCandidateRaces(rows);
  });
}
