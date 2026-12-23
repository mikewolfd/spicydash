/** Makes the lookups and the table list (see core/lookupFiles.ts) that keep record pages light. */
import {
  createLookupFiler,
  sourcesOf,
  type LookupTable,
  type PublishedLookup,
} from '../core/lookupFiles.ts';
import { getTableCongressRange, openReleaseTableParts, scanReleaseTable } from '../core/parquetSlice.ts';
import { BILL_COSPONSOR_COLUMNS } from '../dossiers/archetypes/billCosponsors.ts';
import {
  BILL_ACTION_COLUMNS,
  BILL_COLUMNS,
  BILL_COMMITTEE_COLUMNS,
  BILL_DIFF_COLUMNS,
  BILL_DIFF_ITEM_COLUMNS,
  BILL_SUBJECT_COLUMNS,
  BILL_SUMMARY_COLUMNS,
} from '../dossiers/archetypes/billDiffDossier.ts';
import {
  BILL_COST_ESTIMATE_COLUMNS,
  BILL_POLICY_LINK_COLUMNS,
  POLICY_STATEMENT_COLUMNS,
} from '../dossiers/archetypes/billReviews.ts';
import { BILL_VERSION_COLUMNS } from '../dossiers/archetypes/billTextVersions.ts';
import { BILL_VOTE_COLUMNS } from '../dossiers/archetypes/billVotes.ts';
import {
  CANDIDATE_COLUMNS,
  MEMBER_COLUMNS,
  SPONSORED_BILL_COLUMNS,
} from '../dossiers/archetypes/memberOfCongressDossier.ts';
import { MEMBER_TERM_COLUMNS } from '../dossiers/archetypes/memberDisclosures.ts';
import { FEC_PROFILE_COLUMNS } from '../dossiers/archetypes/fecProfiles.ts';
import { FARA_FILING_COLUMNS } from '../dossiers/archetypes/foreignPrincipalDossier.ts';
import { RULE_AGENDA_COLUMNS } from '../dossiers/archetypes/ruleAgenda.ts';
import { getLiveManifest } from '../manifestService.ts';
import type { SiteFiles } from './siteFiles.ts';

const ROWS_IN_A_FILE = 400;
/** Long texts, such as summaries, fill a file before its rows do. */
const BYTES_IN_A_FILE = 24_000;
const MOST_FILES = 4096;

/** A page reads a whole file to find its few rows, so no file may hold too much. */
export function countLookupFiles(rows: number, compressedBytes: number): number {
  return Math.min(MOST_FILES, Math.ceil(Math.max(rows / ROWS_IN_A_FILE, compressedBytes / BYTES_IN_A_FILE)));
}

export const LOOKUP_TABLES: readonly LookupTable[] = [
  { table: 'congress_bills', keyColumn: 'bill_id', columns: BILL_COLUMNS },
  { table: 'congress_bills', keyColumn: 'sponsor_bioguide_id', columns: SPONSORED_BILL_COLUMNS },
  { table: 'bill_subjects', keyColumn: 'bill_id', columns: BILL_SUBJECT_COLUMNS },
  { table: 'bill_committees', keyColumn: 'bill_id', columns: BILL_COMMITTEE_COLUMNS },
  { table: 'section_diffs', keyColumn: 'bill_id', columns: BILL_DIFF_COLUMNS },
  { table: 'section_diff_items', keyColumn: 'bill_id', columns: BILL_DIFF_ITEM_COLUMNS },
  { table: 'bill_actions', keyColumn: 'bill_id', columns: BILL_ACTION_COLUMNS },
  { table: 'bill_cosponsors', keyColumn: 'bill_id', columns: BILL_COSPONSOR_COLUMNS },
  { table: 'bill_versions', keyColumn: 'bill_id', columns: BILL_VERSION_COLUMNS },
  { table: 'bill_publisher_summaries', keyColumn: 'bill_id', columns: BILL_SUMMARY_COLUMNS },
  { table: 'roll_call_votes', keyColumn: 'bill_id', columns: BILL_VOTE_COLUMNS },
  { table: 'cbo_cost_estimates', keyColumn: 'bill_id', columns: BILL_COST_ESTIMATE_COLUMNS },
  { table: 'administration_policy_bill_links', keyColumn: 'bill_id', columns: BILL_POLICY_LINK_COLUMNS },
  { table: 'administration_policy_statements', keyColumn: 'statement_id', columns: POLICY_STATEMENT_COLUMNS },
  { table: 'members', keyColumn: 'bioguide_id', columns: MEMBER_COLUMNS },
  { table: 'member_terms', keyColumn: 'bioguide_id', columns: MEMBER_TERM_COLUMNS },
  { table: 'fec_candidate_history', keyColumn: 'candidate_id', columns: CANDIDATE_COLUMNS },
  { table: 'fec_financial_profiles', keyColumn: 'entity_id', columns: FEC_PROFILE_COLUMNS },
  { table: 'fara_filings', keyColumn: 'registration_number', columns: FARA_FILING_COLUMNS },
  { table: 'unified_agenda', keyColumn: 'rin', columns: RULE_AGENDA_COLUMNS },
];

export async function buildLookupFiles(files: SiteFiles): Promise<void> {
  const manifest = await getLiveManifest();
  const published: PublishedLookup[] = [];
  for (const lookup of LOOKUP_TABLES) {
    const entry = manifest.byTableName[lookup.table];
    if (!entry) throw new Error(`The catalog has no table ${lookup.table}`);
    const columnChunks = (await openReleaseTableParts(manifest, lookup.table)).flatMap(({ meta }) =>
      meta.row_groups.flatMap(({ columns }) => columns.flatMap((chunk) => chunk.meta_data ?? []))
    );
    const bytes = columnChunks
      .filter(({ path_in_schema: [column] }) => lookup.columns.includes(column))
      .reduce((sum, chunk) => sum + Number(chunk.total_compressed_size), 0);
    const count = countLookupFiles(entry.rowCount, bytes);
    const filer = createLookupFiler(lookup, count);
    await scanReleaseTable(manifest, lookup.table, lookup.columns, filer.add);
    // A number without rows still needs its file: a missing one would look like a failed read.
    for (let n = 0; n < count; n++) {
      const name = `lookups/${lookup.table}-by-${lookup.keyColumn}/${n.toString(16).padStart(4, '0')}`;
      await files.addPage(name, filer.contents.get(name) ?? {});
      filer.contents.delete(name);
    }
    published.push({
      ...lookup,
      sources: sourcesOf(entry),
      totalRows: entry.rowCount,
      files: count,
      congressRange:
        lookup.keyColumn === 'bill_id' ? await getTableCongressRange(manifest, lookup.table, 'bill_id') : null,
    });
  }
  await files.addPage('lookups', published);
  await files.addPage('catalog-tables', { ...manifest, stale: undefined });
}
