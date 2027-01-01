# Data coverage

How the data code keeps track of whether it read a whole table or part of one (Axiom I in `docs/CODING_STANDARD.md`).

## The rule

A count, total, ranking or "none found" is only stated as fact when the whole table was read, or when every row for that record was looked up by its exact ID. Everything else says what it covers, or says nothing.

| Read helper | What it returns |
| --- | --- |
| `readFullTableColumns` | Every row of the table. |
| `readRowsByRowGroupKey` | Every row for the given IDs, found by checking each block of the table, or in the lookups that the daily build makes from the same version of it. |
| `readFilteredReleaseTable` | Every row that passes the filter. |
| `readBoundedParquetSlice`, `readCachedDossierSlice` | At most the given number of rows, with a `coverage` value (`src/types/coverage.ts`) that says whether that was the whole table. |
| `readExplorerSliceRows` | The whole table when it has at most 200,000 rows and 32 MB in the asked columns; otherwise at most the given number of rows. |

A capped read is complete when the table is smaller than the limit. Table sizes change with every catalog release, so this document does not list them; the `coverage` value is worked out from the live table on each read.

## How much a page may download

Record pages read the data in the reader's browser, so every visitor downloads what the code reads. The limit is in bytes, never in rows: 3,520 hearings take 235 MB.

- A page that knows its record's ID or exact name reads a lookup: a `LookupTable` or `FiledTable` (`src/server/core/lookupFiles.ts`), listed in `src/server/publish/lookupTables.ts`.
- A table marked `inKeyOrder` there is read from its source, one block at a time, as long as the source stays in that order and its blocks average at most 150 KB. Otherwise the build copies its rows like the others, so a change in the source cannot break a page.
- `npm run check:weight` fails when a sample page reads more than 50 KB of a source table, or 300 KB of one marked `inKeyOrder`. No page may take more than 1 MB. A search by part of a name reads the files of its words (`readRowsByWord`).

## What is checked, and what is not

- Rule 16 in `scripts/check-standards.ts` looks for capped reads whose `coverage` is ignored. `scripts/coverageScanners.ts` says which helpers and folders it covers.
- It cannot tell whether the words on the page are right. A figure built from a capped read still needs a test or a reviewer.
- `npm run check:coverage` loads one sample profile of each record type and compares the action counts of a few bills with their source table. It is not part of `npm run check`.
- `npx tsx scripts/generate-data-coverage.ts --check` fails when the table below no longer matches the code. It says nothing about whether each read is used well.

## Reads that can return part of a table

<!-- generated: capped reads -->
43 different reads in the code can return part of a table. Written by `npx tsx scripts/generate-data-coverage.ts`; do not edit by hand.

| File | Helper | Table | Row limit |
| --- | --- | --- | ---: |
| `src/server/activity/feedService.ts` | `readBoundedParquetSlice` | `(stream.table)` | (stream.maxRows), (stream.hardCap) |
| `src/server/dossiers/dossierHelpers.ts` | `readBoundedParquetSlice` | `(tableName)` | (maxRows), (Math.max(1500, maxRows)) |
| `src/server/dossiers/keyedReads.ts` | `readBoundedParquetSlice` | `(source.table)` | (lastRows), (lastRows) |
| `src/server/explorers/datasets/billDiffsExplorer.ts` | `readExplorerSliceRows` | `section_diff_items` | 2,500 |
| `src/server/explorers/datasets/billDiffsExplorer.ts` | `readExplorerSliceRows` | `section_diffs` | 2,000 |
| `src/server/explorers/datasets/budgetExplorer.ts` | `readExplorerSliceRows` | `cbo_cost_estimates` | 1,500 |
| `src/server/explorers/datasets/budgetExplorer.ts` | `readExplorerSliceRows` | `cbo_historical_budget` | 20,000 |
| `src/server/explorers/datasets/contractingAtlasExplorer.ts` | `readExplorerSliceRows` | `gsa_iolp_leases` | 2,500 |
| `src/server/explorers/datasets/contractingAtlasExplorer.ts` | `readExplorerSliceRows` | `sam_exclusion_observations` | 1,500 |
| `src/server/explorers/datasets/contractingAtlasExplorer.ts` | `readExplorerSliceRows` | `sam_opportunity_observations` | 2,000 |
| `src/server/explorers/datasets/contractingAtlasExplorer.ts` | `readExplorerSliceRows` | `usaspending_recipients` | 1,500 |
| `src/server/explorers/datasets/contractingAtlasExplorer.ts` | `readExplorerSliceRows` | `usaspending_transactions` | 1,500 |
| `src/server/explorers/datasets/corporateDistressExplorer.ts` | `readExplorerSliceRows` | `courtlistener_bankruptcy_dockets` | (BANKRUPTCY_ROWS_READ), (BANKRUPTCY_ROWS_READ) |
| `src/server/explorers/datasets/execLegFrictionExplorer.ts` | `readExplorerSliceRows` | `administration_policy_statements` | 2,000 |
| `src/server/explorers/datasets/execLegFrictionExplorer.ts` | `readExplorerSliceRows` | `executive_order_observations` | 1,600 |
| `src/server/explorers/datasets/fecFaraEnforcementExplorer.ts` | `readExplorerSliceRows` | `fec_legal_matters` | 300 |
| `src/server/explorers/datasets/fecFaraEnforcementExplorer.ts` | `readExplorerSliceRows` | `lobbying_conviction_disclosures` | 1,700 |
| `src/server/explorers/datasets/foreignFootprintExplorer.ts` | `readExplorerSliceRows` | `fara_foreign_principals` | 3,500 |
| `src/server/explorers/datasets/foreignFootprintExplorer.ts` | `readExplorerSliceRows` | `fara_registrants` | 7,200 |
| `src/server/explorers/datasets/foreignFootprintExplorer.ts` | `readExplorerSliceRows` | `lobbying_foreign_entities` | 2,000 |
| `src/server/explorers/datasets/gaoOversightExplorer.ts` | `readExplorerSliceRows` | `gao_recommendations` | 3,000 |
| `src/server/explorers/datasets/healthcareExplorer.ts` | `readExplorerSliceRows` | `cms_medicaid_drug_spending` | 2,500 |
| `src/server/explorers/datasets/healthcareExplorer.ts` | `readExplorerSliceRows` | `cms_part_b_drug_spending` | 850 |
| `src/server/explorers/datasets/healthcareExplorer.ts` | `readExplorerSliceRows` | `cms_part_d_drug_spending` | 2,500 |
| `src/server/explorers/datasets/healthcareExplorer.ts` | `readExplorerSliceRows` | `hospital_cost_report_measures` | 10,000 |
| `src/server/explorers/datasets/healthcareExplorer.ts` | `readExplorerSliceRows` | `hospital_cost_reports` | 2,400 |
| `src/server/explorers/datasets/hearingIntelligenceExplorer.ts` | `readExplorerSliceRows` | `hearing_transcripts` | 2,000 |
| `src/server/explorers/datasets/nonprofitGrantFlowExplorer.ts` | `readExplorerSliceRows` | `irs527_contributions` | (ITEMIZED_SAMPLE_ROWS), (ITEMIZED_SAMPLE_ROWS) |
| `src/server/explorers/datasets/nonprofitGrantFlowExplorer.ts` | `readExplorerSliceRows` | `irs527_expenditures` | (ITEMIZED_SAMPLE_ROWS), (ITEMIZED_SAMPLE_ROWS) |
| `src/server/explorers/datasets/providerIntegrityExplorer.ts` | `readExplorerSliceRows` | `cms_medicare_provider` | (SAMPLE_ROWS), (SAMPLE_ROWS) |
| `src/server/explorers/datasets/providerIntegrityExplorer.ts` | `readExplorerSliceRows` | `cms_open_payments_summaries` | (SAMPLE_ROWS), (SAMPLE_ROWS) |
| `src/server/explorers/datasets/secEnforcementExplorer.ts` | `readExplorerSliceRows` | `(SEC_ENFORCEMENT_TABLE)` | (undefined), (undefined) |
| `src/server/explorers/datasets/usdaFarmFoodExplorer.ts` | `readExplorerSliceRows` | `(COA_COUNTY_CORE_TABLE)` | 25,000 |
| `src/server/explorers/datasets/usdaFarmFoodExplorer.ts` | `readExplorerSliceRows` | `(RMA_SUMMARY_TABLE)` | 25,000 |
| `src/server/explorers/datasets/usdaFarmFoodExplorer.ts` | `readExplorerSliceRows` | `(SNAP_MONTHLY_TABLE)` | 15,000 |
| `src/server/explorers/datasets/usdaFoodHousingExplorer.ts` | `readExplorerSliceRows` | `(COA_LIVESTOCK_TABLE)` | 25,000 |
| `src/server/explorers/datasets/usdaFoodHousingExplorer.ts` | `readExplorerSliceRows` | `(COA_SUPPRESSION_TABLE)` | 15,000 |
| `src/server/explorers/datasets/usdaFoodHousingExplorer.ts` | `readExplorerSliceRows` | `(RD_ACTIVE_TABLE)` | 25,000 |
| `src/server/explorers/datasets/usdaFoodHousingExplorer.ts` | `readExplorerSliceRows` | `(RD_EXITS_TABLE)` | 25,000 |
| `src/server/explorers/datasets/usdaFoodHousingExplorer.ts` | `readExplorerSliceRows` | `(RD_TENANTS_TABLE)` | 25,000 |
| `src/server/explorers/explorerCore.ts` | `readBoundedParquetSlice` | `(tableName)` | (readAll ? rowCount : maxRows), (readAll ? rowCount : hardCap) |
| `src/server/graph/agencyActivitySlices.ts` | `readBoundedParquetSlice` | `(table)` | (FULL_READ_MAX_ROWS), (FULL_READ_MAX_ROWS) |
| `src/server/insights/extended/registry.ts` | `readBoundedParquetSlice` | `(table)` | (ceiling), (ceiling) |
<!-- end generated -->
