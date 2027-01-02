/** Makes the lookups and the table list (see core/lookupFiles.ts) that keep record pages light. */
import {
  blocksFileOf,
  createLookupFiler,
  sourcesOf,
  type FiledTable,
  type LookupTable,
  type PublishedLookup,
} from '../core/lookupFiles.ts';
import { columnBytes, getTableCongressRange, openReleaseTableParts, scanReleaseTable } from '../core/parquetSlice.ts';
import { canReadFromSource, describeSourcePart, type PublishedPart } from '../core/sourceBlocks.ts';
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
import { OFFICE_SPENDING_LOOKUPS } from '../dossiers/archetypes/memberOfficeSpending.ts';
import { FEC_PROFILE_COLUMNS } from '../dossiers/archetypes/fecProfiles.ts';
import { SEC_FILINGS } from '../dossiers/archetypes/corporateFamilyEnricher.ts';
import { JUSTICE_VOTES, SUPREME_COURT_CASES } from '../dossiers/archetypes/courtCaseDossier.ts';
import { OIRA_REVIEWS } from '../dossiers/archetypes/federalRuleDossier.ts';
import { FARA_FILINGS, FARA_REGISTRANTS, FOREIGN_PRINCIPALS } from '../dossiers/archetypes/foreignPrincipalDossier.ts';
import { INDUSTRY_PAYMENTS, MEDICARE_PROVIDERS } from '../dossiers/archetypes/healthcareProviderDossier.ts';
import { HEARING_COMMITTEES, HEARINGS, HEARINGS_BY_WORD, TRANSCRIPTS } from '../dossiers/archetypes/hearingVideoDossier.ts';
import { HOSPITAL_MEASURES, HOSPITAL_REPORTS } from '../dossiers/archetypes/hospitalResearchDossier.ts';
import { JUDGE_CAREER_LOOKUPS } from '../dossiers/archetypes/judgeCareer.ts';
import {
  COURT_PEOPLE,
  FJC_APPOINTMENTS,
  FJC_JUDGES,
  FJC_SERVICE_TERMS,
  JUDGE_DISCLOSURES,
  JUDGE_GIFTS,
  JUDGE_TRIPS,
} from '../dossiers/archetypes/judgeTables.ts';
import {
  POLITICAL_GROUP_GIFTS,
  POLITICAL_GROUP_REPORTS,
  POLITICAL_GROUP_SPENDING,
  POLITICAL_GROUPS,
  POLITICAL_GROUPS_BY_WORD,
} from '../dossiers/archetypes/nonprofit527Dossier.ts';
import { SEC_ENFORCEMENT_BY_COMPANY } from '../dossiers/archetypes/companyEnforcement.ts';
import { USDA_RD_HOUSING_BY_COMPANY } from '../dossiers/archetypes/companyUsdaHousing.ts';
import { OIRA_MEETINGS } from '../dossiers/archetypes/oiraMeetings.ts';
import { FEC_COMMITTEES, OUTSIDE_SPENDING } from '../dossiers/archetypes/pacCommitteeDossier.ts';
import { DRUG_SPENDING } from '../dossiers/archetypes/partDDrugDossier.ts';
import {
  USDA_CD118_PROFILES,
  USDA_COA_STATE_SERIES,
  USDA_RMA_COUNTY_SUMMARY,
  USDA_SNAP_STATE_MONTHLY,
} from '../dossiers/archetypes/placeAgriculture.ts';
import {
  PLACE_CENSUS,
  PLACE_ELECTIONS,
  PLACE_LEASES,
  PLACE_MEMBERS,
} from '../dossiers/archetypes/placeDistrictDossier.ts';
import { BILL_REPORTS } from '../dossiers/archetypes/reportsToCongress.ts';
import { MAJOR_RULE_REPORTS, RULE_AGENDA } from '../dossiers/archetypes/ruleAgenda.ts';
import { RULE_LOBBYING_READ } from '../dossiers/archetypes/ruleActionCard.ts';
import { RULE_DOCUMENTS, RULE_HISTORY } from '../dossiers/archetypes/ruleDocuments.ts';
import { DEFINED_FILED_TABLES, DEFINED_LOOKUPS, DEFINED_RUN_TABLES } from '../dossiers/definedRecords/index.ts';
import { readTableToFile } from '../dossiers/keyedReads.ts';
import { EXECUTIVE_ORDERS } from '../graph/eoArchive.ts';
import { INSIDER_TRADES } from '../insiderTrades.ts';
import { getLiveManifest, type CatalogManifestCache } from '../manifestService.ts';
import { LOOKUP_JOINS, type JoinSource } from './lookupJoins.ts';
import { buildRowRuns } from './rowRuns.ts';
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
  { table: 'section_diff_items', keyColumn: 'bill_id', columns: BILL_DIFF_ITEM_COLUMNS, inKeyOrder: true },
  { table: 'bill_actions', keyColumn: 'bill_id', columns: BILL_ACTION_COLUMNS },
  { table: 'bill_cosponsors', keyColumn: 'bill_id', columns: BILL_COSPONSOR_COLUMNS, inKeyOrder: true },
  { table: 'bill_versions', keyColumn: 'bill_id', columns: BILL_VERSION_COLUMNS },
  { table: 'bill_publisher_summaries', keyColumn: 'bill_id', columns: BILL_SUMMARY_COLUMNS },
  { table: 'roll_call_votes', keyColumn: 'bill_id', columns: BILL_VOTE_COLUMNS },
  { table: 'cbo_cost_estimates', keyColumn: 'bill_id', columns: BILL_COST_ESTIMATE_COLUMNS },
  { table: 'administration_policy_bill_links', keyColumn: 'bill_id', columns: BILL_POLICY_LINK_COLUMNS },
  { table: 'administration_policy_statements', keyColumn: 'statement_id', columns: POLICY_STATEMENT_COLUMNS },
  SEC_FILINGS,
  INSIDER_TRADES,
  { table: 'members', keyColumn: 'bioguide_id', columns: MEMBER_COLUMNS },
  { table: 'member_terms', keyColumn: 'bioguide_id', columns: MEMBER_TERM_COLUMNS },
  { table: 'fec_candidate_history', keyColumn: 'candidate_id', columns: CANDIDATE_COLUMNS },
  { table: 'fec_financial_profiles', keyColumn: 'entity_id', columns: FEC_PROFILE_COLUMNS },
  FARA_FILINGS,
  RULE_AGENDA,
  RULE_DOCUMENTS,
  RULE_HISTORY,
  RULE_LOBBYING_READ,
  JUSTICE_VOTES,
  MEDICARE_PROVIDERS,
  INDUSTRY_PAYMENTS,
  TRANSCRIPTS,
  USDA_CD118_PROFILES,
  USDA_SNAP_STATE_MONTHLY,
  USDA_COA_STATE_SERIES,
  USDA_RMA_COUNTY_SUMMARY,
  ...JUDGE_CAREER_LOOKUPS,
  ...OFFICE_SPENDING_LOOKUPS,
  ...DEFINED_LOOKUPS,
];

/** Tables that the build reads whole, because their keys or summaries are worked out from the rows. */
export const FILED_TABLES: readonly FiledTable<unknown>[] = [
  FJC_JUDGES,
  FJC_APPOINTMENTS,
  FJC_SERVICE_TERMS,
  COURT_PEOPLE,
  JUDGE_DISCLOSURES,
  JUDGE_TRIPS,
  JUDGE_GIFTS,
  SUPREME_COURT_CASES,
  HEARINGS,
  HEARINGS_BY_WORD,
  HEARING_COMMITTEES,
  BILL_REPORTS,
  POLITICAL_GROUPS,
  POLITICAL_GROUPS_BY_WORD,
  POLITICAL_GROUP_REPORTS,
  POLITICAL_GROUP_GIFTS,
  POLITICAL_GROUP_SPENDING,
  PLACE_CENSUS,
  PLACE_ELECTIONS,
  PLACE_LEASES,
  PLACE_MEMBERS,
  EXECUTIVE_ORDERS,
  OIRA_REVIEWS,
  OIRA_MEETINGS,
  SEC_ENFORCEMENT_BY_COMPANY,
  USDA_RD_HOUSING_BY_COMPANY,
  MAJOR_RULE_REPORTS,
  FOREIGN_PRINCIPALS,
  FARA_REGISTRANTS,
  OUTSIDE_SPENDING,
  FEC_COMMITTEES,
  HOSPITAL_REPORTS,
  HOSPITAL_MEASURES,
  DRUG_SPENDING,
  ...DEFINED_FILED_TABLES,
];

type Filer = ReturnType<typeof createLookupFiler>;

async function addLookup(files: SiteFiles, lookup: LookupTable, count: number, fill: (filer: Filer) => Promise<void> | void): Promise<void> {
  const filer = createLookupFiler(lookup, count);
  await fill(filer);
  // A number without rows still needs its file: a missing one would look like a failed read.
  for (let n = 0; n < count; n++) {
    const name = `lookups/${lookup.table}-by-${lookup.keyColumn}/${n.toString(16).padStart(4, '0')}`;
    await files.addPage(name, filer.contents.get(name) ?? {});
    filer.contents.delete(name);
  }
}

/** The blocks of a source that pages can read directly, or undefined when its rows have to be copied. */
async function listSourceBlocks(manifest: CatalogManifestCache, { table, keyColumn, columns, keysAsWritten }: LookupTable): Promise<PublishedPart[] | undefined> {
  const entry = manifest.byTableName[table];
  const urls = sourcesOf(entry);
  const opened = await openReleaseTableParts(manifest, table);
  const parts = opened.flatMap(({ file, meta }, i) => describeSourcePart({ url: urls[i], byteLength: file.byteLength }, meta, keyColumn, columns) ?? []);
  if (parts.length === opened.length && canReadFromSource(parts, keysAsWritten)) return parts;
  console.log(`[publish] ${table} is not in the order of ${keyColumn}, or its blocks are too large, so pages cannot read it by a list of its blocks`);
  return undefined;
}

type Rows = Record<string, unknown>[];

/** The rows of a lookup with what other tables add to them. */
export async function joinTo(table: string, manifest: CatalogManifestCache, directory: JoinSource): Promise<(rows: Rows) => Rows> {
  const join = await LOOKUP_JOINS[table]?.(manifest, directory);
  return join ? (rows) => rows.map(join).filter((row) => row !== undefined) : (rows) => rows;
}

/** Resolves a lookup entry in the catalog; optional staged tables return undefined while unpublished. */
export function resolveLookupEntry(
  manifest: CatalogManifestCache,
  { table, keyColumn, columns, shape, optional }: LookupTable
): Omit<PublishedLookup, 'files' | 'congressRange'> | undefined {
  const entry = manifest.byTableName[table];
  if (!entry) {
    if (optional) {
      console.log(`[publish] skipping optional table ${table} (not yet in the catalog)`);
      return undefined;
    }
    throw new Error(`The catalog has no table ${table}`);
  }
  return { table, keyColumn, columns: shape?.columns ?? columns, sources: sourcesOf(entry), totalRows: entry.rowCount };
}

export async function buildLookupFiles(files: SiteFiles, directory: JoinSource): Promise<void> {
  const manifest = await getLiveManifest();
  const published: PublishedLookup[] = [];
  for (const lookup of LOOKUP_TABLES) {
    const description = resolveLookupEntry(manifest, lookup);
    if (!description) continue;
    const blocks = lookup.inKeyOrder ? await listSourceBlocks(manifest, lookup) : undefined;
    if (!blocks && lookup.neverCopied) continue;
    let count = 0;
    if (blocks) await files.addPage(blocksFileOf(lookup), blocks);
    else {
      const bytes = await columnBytes(manifest, lookup.table, lookup.columns);
      count = lookup.rowsPerFile
        ? Math.ceil(description.totalRows / lookup.rowsPerFile)
        : countLookupFiles(description.totalRows, bytes);
      const joined = await joinTo(lookup.table, manifest, directory);
      await addLookup(files, lookup, count, ({ add }) => scanReleaseTable(manifest, lookup.table, lookup.columns, (rows) => add(joined(rows))));
    }
    published.push({
      ...description,
      files: count,
      congressRange:
        lookup.keyColumn === 'bill_id' ? await getTableCongressRange(manifest, lookup.table, 'bill_id') : null,
    });
  }
  for (const lookup of FILED_TABLES) {
    const description = resolveLookupEntry(manifest, lookup);
    if (!description) continue;
    const { rows, coverage, summary } = await readTableToFile(lookup);
    const joined = await joinTo(lookup.table, manifest, directory);
    const count = Math.ceil(rows.length / (lookup.rowsPerFile ?? ROWS_IN_A_FILE));
    await addLookup(files, lookup, count, ({ add }) => add(joined(rows)));
    published.push({ ...description, files: count, congressRange: null, coverage, summary });
  }
  for (const source of DEFINED_RUN_TABLES) await buildRowRuns(files, manifest, source);
  await files.addPage('lookups', published);
  await files.addPage('catalog-tables', { ...manifest, stale: undefined });
}
