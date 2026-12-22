# Data coverage

How the server keeps track of whether it read a whole table or part of one (Axiom I in `docs/CODING_STANDARD.md`).

## The rule

A count, total, ranking or "none found" is only stated as fact when the whole table was read, or when every row for that record was looked up by its exact ID. Everything else says what it covers, or says nothing.

| Read helper | What it returns |
| --- | --- |
| `readFullTableColumns` | Every row of the table. |
| `readRowsByRowGroupKey` | Every row for the given IDs, found by checking each block of the table. |
| `readFilteredReleaseTable` | Every row that passes the filter. |
| `readBoundedParquetSlice`, `readCachedDossierSlice` | At most the given number of rows, with a `coverage` value (`src/types/coverage.ts`) that says whether that was the whole table. |
| `readExplorerSliceRows` | The whole table when it has at most 100,000 rows and 20 MB; otherwise at most the given number of rows. |

A capped read is complete when the table is smaller than the limit. Table sizes change with every catalog release, so this document does not list them; the `coverage` value is worked out from the live table on each read.

## What is checked, and what is not

- Rule 16 in `scripts/check-standards.ts` looks for capped reads whose `coverage` is ignored. `scripts/coverageScanners.ts` says which helpers and folders it covers.
- It cannot tell whether the words on the page are right. A figure built from a capped read still needs a test or a reviewer.
- `npm run check:coverage` loads one sample profile of each record type and compares the action counts of a few bills with their source table. It is not part of `npm run check`.
- `npx tsx scripts/generate-data-coverage.ts --check` fails when the table below no longer matches the code. It says nothing about whether each read is used well.

## Reads that can return part of a table

<!-- generated: capped reads -->
105 different reads in the code can return part of a table. Written by `npx tsx scripts/generate-data-coverage.ts`; do not edit by hand.

| File | Helper | Table | Row limit |
| --- | --- | --- | ---: |
| `src/server/activity/feedService.ts` | `readBoundedParquetSlice` | `(stream.table)` | (stream.maxRows), (stream.hardCap) |
| `src/server/dossiers/archetypes/billDiffDossier.ts` | `readCachedDossierSlice` | `bill_subjects` | 250,000 |
| `src/server/dossiers/archetypes/billDiffDossier.ts` | `readCachedDossierSlice` | `congress_bills` | 10,000 |
| `src/server/dossiers/archetypes/billDiffDossier.ts` | `readCachedDossierSlice` | `section_diffs` | 12,000 |
| `src/server/dossiers/archetypes/corporateFamilyEnricher.ts` | `readCachedDossierSlice` | `oira_meetings` | 2,000 |
| `src/server/dossiers/archetypes/corporateFamilyEnricher.ts` | `readCachedDossierSlice` | `sec_filings` | 2,000 |
| `src/server/dossiers/archetypes/corporateFamilyEnricher.ts` | `readCachedDossierSlice` | `usaspending_transactions` | 5,000 |
| `src/server/dossiers/archetypes/courtCaseDossier.ts` | `readCachedDossierSlice` | `scdb_cases` | 30,000 |
| `src/server/dossiers/archetypes/entityGraphDossier.ts` | `readCachedDossierSlice` | `fjc_judges` | 5,500 |
| `src/server/dossiers/archetypes/entityGraphDossier.ts` | `readCachedDossierSlice` | `fjc_service_terms` | 5,500 |
| `src/server/dossiers/archetypes/federalJudgeDossier.ts` | `readCachedDossierSlice` | `court_financial_disclosure_gifts` | 2,500 |
| `src/server/dossiers/archetypes/federalJudgeDossier.ts` | `readCachedDossierSlice` | `court_financial_disclosure_reimbursements` | 34,000 |
| `src/server/dossiers/archetypes/federalJudgeDossier.ts` | `readCachedDossierSlice` | `court_financial_disclosures` | 33,000 |
| `src/server/dossiers/archetypes/federalJudgeDossier.ts` | `readCachedDossierSlice` | `court_people` | 17,000 |
| `src/server/dossiers/archetypes/federalJudgeDossier.ts` | `readCachedDossierSlice` | `fjc_appointments` | 5,500 |
| `src/server/dossiers/archetypes/federalJudgeDossier.ts` | `readCachedDossierSlice` | `fjc_judges` | 5,000 |
| `src/server/dossiers/archetypes/federalJudgeDossier.ts` | `readCachedDossierSlice` | `fjc_service_terms` | 5,500 |
| `src/server/dossiers/archetypes/federalRuleDossier.ts` | `readCachedDossierSlice` | `oira_meetings` | 10,000 |
| `src/server/dossiers/archetypes/federalRuleDossier.ts` | `readCachedDossierSlice` | `oira_reviews` | 100,000 |
| `src/server/dossiers/archetypes/foreignPrincipalDossier.ts` | `readCachedDossierSlice` | `fara_foreign_principals` | 25,000 |
| `src/server/dossiers/archetypes/foreignPrincipalDossier.ts` | `readCachedDossierSlice` | `fara_registrants` | 10,000 |
| `src/server/dossiers/archetypes/healthcareProviderDossier.ts` | `readCachedDossierSlice` | `cms_medicare_provider` | 18,000 |
| `src/server/dossiers/archetypes/healthcareProviderDossier.ts` | `readCachedDossierSlice` | `cms_open_payments_summaries` | 18,000 |
| `src/server/dossiers/archetypes/hearingVideoDossier.ts` | `readCachedDossierSlice` | `hearing_transcripts` | 3,600 |
| `src/server/dossiers/archetypes/hospitalResearchDossier.ts` | `readCachedDossierSlice` | `hospital_cost_report_measures` | 10,000 |
| `src/server/dossiers/archetypes/hospitalResearchDossier.ts` | `readCachedDossierSlice` | `hospital_cost_reports` | 3,000 |
| `src/server/dossiers/archetypes/memberOfCongressDossier.ts` | `readCachedDossierSlice` | `(isSen ? 'senate_disclosure_reports' : 'house_disclosure_reports')` | (isSen ? 5000 : 10000) |
| `src/server/dossiers/archetypes/memberOfCongressDossier.ts` | `readCachedDossierSlice` | `(isSen ? 'senate_disclosure_transactions' : 'house_disclosure_transactions')` | (isSen ? 15000 : 25000) |
| `src/server/dossiers/archetypes/memberOfCongressDossier.ts` | `readCachedDossierSlice` | `member_terms` | 60,000 |
| `src/server/dossiers/archetypes/memberOfCongressDossier.ts` | `readCachedDossierSlice` | `members` | 13,000 |
| `src/server/dossiers/archetypes/memberOfCongressDossier.ts` | `readCachedDossierSlice` | `scorecard_member_links` | 250,000 |
| `src/server/dossiers/archetypes/memberOfCongressDossier.ts` | `readCachedDossierSlice` | `scorecards` | 2,000 |
| `src/server/dossiers/archetypes/nonprofit527Dossier.ts` | `readCachedDossierSlice` | `irs527_contributions` | 18,000 |
| `src/server/dossiers/archetypes/nonprofit527Dossier.ts` | `readCachedDossierSlice` | `irs527_expenditures` | 18,000 |
| `src/server/dossiers/archetypes/nonprofit527Dossier.ts` | `readCachedDossierSlice` | `irs527_form8871` | 80,000 |
| `src/server/dossiers/archetypes/nonprofit527Dossier.ts` | `readCachedDossierSlice` | `irs527_form8872` | 60,000 |
| `src/server/dossiers/archetypes/pacCommitteeDossier.ts` | `readCachedDossierSlice` | `fec_committees` | 120,000 |
| `src/server/dossiers/archetypes/pacCommitteeDossier.ts` | `readCachedDossierSlice` | `fec_financial_profiles` | 40,000 |
| `src/server/dossiers/archetypes/pacCommitteeDossier.ts` | `readCachedDossierSlice` | `fec_outside_spending_spenders` | 10,000 |
| `src/server/dossiers/archetypes/placeDistrictDossier.ts` | `readCachedDossierSlice` | `census_acs_congressional_district_observations` | 2,000 |
| `src/server/dossiers/archetypes/placeDistrictDossier.ts` | `readCachedDossierSlice` | `fec_election_results` | 120,000 |
| `src/server/dossiers/archetypes/placeDistrictDossier.ts` | `readCachedDossierSlice` | `gsa_iolp_leases` | 10,000 |
| `src/server/dossiers/dossierHelpers.ts` | `readBoundedParquetSlice` | `(tableName)` | (maxRows), (Math.max(1500, maxRows)) |
| `src/server/explorers/datasets/billDiffsExplorer.ts` | `readBoundedParquetSlice` | `bill_subjects` | 250,000 |
| `src/server/explorers/datasets/billDiffsExplorer.ts` | `readBoundedParquetSlice` | `congress_bills` | 12,000 |
| `src/server/explorers/datasets/billDiffsExplorer.ts` | `readExplorerSliceRows` | `congress_bills` | 10,000 |
| `src/server/explorers/datasets/billDiffsExplorer.ts` | `readExplorerSliceRows` | `section_diff_items` | 2,500 |
| `src/server/explorers/datasets/billDiffsExplorer.ts` | `readExplorerSliceRows` | `section_diffs` | 2,000 |
| `src/server/explorers/datasets/budgetExplorer.ts` | `readExplorerSliceRows` | `cbo_cost_estimates` | 1,500 |
| `src/server/explorers/datasets/budgetExplorer.ts` | `readExplorerSliceRows` | `cbo_historical_budget` | 20,000 |
| `src/server/explorers/datasets/contractingAtlasExplorer.ts` | `readExplorerSliceRows` | `gsa_iolp_leases` | 2,500 |
| `src/server/explorers/datasets/contractingAtlasExplorer.ts` | `readExplorerSliceRows` | `sam_exclusion_observations` | 1,500 |
| `src/server/explorers/datasets/contractingAtlasExplorer.ts` | `readExplorerSliceRows` | `sam_opportunity_observations` | 2,000 |
| `src/server/explorers/datasets/contractingAtlasExplorer.ts` | `readExplorerSliceRows` | `usaspending_transactions` | 1,500 |
| `src/server/explorers/datasets/corporateDistressExplorer.ts` | `readExplorerSliceRows` | `courtlistener_bankruptcy_dockets` | 2,000 |
| `src/server/explorers/datasets/corporateDistressExplorer.ts` | `readExplorerSliceRows` | `sec_filings` | 600 |
| `src/server/explorers/datasets/corporateDistressExplorer.ts` | `readExplorerSliceRows` | `sec_reported_facts` | 200 |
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
| `src/server/explorers/datasets/healthcareExplorer.ts` | `readExplorerSliceRows` | `hospital_cost_reports` | 2,400 |
| `src/server/explorers/datasets/hearingIntelligenceExplorer.ts` | `readExplorerSliceRows` | `hearing_transcripts` | 2,000 |
| `src/server/explorers/datasets/jfcCoalitionsExplorer.ts` | `readExplorerSliceRows` | `fec_committees` | 2,000 |
| `src/server/explorers/datasets/judicialRecusalExplorer.ts` | `readExplorerSliceRows` | `court_financial_disclosure_gifts` | 2,100 |
| `src/server/explorers/datasets/judicialRecusalExplorer.ts` | `readExplorerSliceRows` | `court_financial_disclosure_reimbursements` | 2,000 |
| `src/server/explorers/datasets/judicialRecusalExplorer.ts` | `readExplorerSliceRows` | `court_financial_disclosures` | 33,000 |
| `src/server/explorers/datasets/judicialRecusalExplorer.ts` | `readExplorerSliceRows` | `court_people` | 16,500 |
| `src/server/explorers/datasets/judiciaryPrecedentExplorer.ts` | `readExplorerSliceRows` | `scdb_cases` | 3,000 |
| `src/server/explorers/datasets/loperBrightRiskExplorer.ts` | `readExplorerSliceRows` | `court_dockets` | 2,500 |
| `src/server/explorers/datasets/moneyInfluenceExplorer.ts` | `readExplorerSliceRows` | `fec_outside_spending_spenders` | 2,401 |
| `src/server/explorers/datasets/nonprofitGrantFlowExplorer.ts` | `readExplorerSliceRows` | `irs527_contributions` | 1,500 |
| `src/server/explorers/datasets/nonprofitGrantFlowExplorer.ts` | `readExplorerSliceRows` | `irs527_expenditures` | 1,500 |
| `src/server/explorers/datasets/nonprofitGrantFlowExplorer.ts` | `readExplorerSliceRows` | `irs527_form8871` | 2,000 |
| `src/server/explorers/datasets/officeSpendingExplorer.ts` | `readExplorerSliceRows` | `house_activity_reports` | 200 |
| `src/server/explorers/datasets/officeSpendingExplorer.ts` | `readExplorerSliceRows` | `house_allowance_summary_pages` | 1,100 |
| `src/server/explorers/datasets/officeSpendingExplorer.ts` | `readExplorerSliceRows` | `senate_expenditures` | 2,000 |
| `src/server/explorers/datasets/providerIntegrityExplorer.ts` | `readExplorerSliceRows` | `cms_medicare_provider` | 2,000 |
| `src/server/explorers/datasets/providerIntegrityExplorer.ts` | `readExplorerSliceRows` | `cms_open_payments_summaries` | 2,000 |
| `src/server/explorers/datasets/rulemakingExplorer.ts` | `readExplorerSliceRows` | `oira_meetings` | 1,200 |
| `src/server/explorers/datasets/rulemakingExplorer.ts` | `readExplorerSliceRows` | `oira_reviews` | 2,500 |
| `src/server/explorers/datasets/scorecardsExplorer.ts` | `readExplorerSliceRows` | `members` | 15,000 |
| `src/server/explorers/datasets/scorecardsExplorer.ts` | `readExplorerSliceRows` | `scorecard_member_links` | 220,000 |
| `src/server/explorers/datasets/scorecardsExplorer.ts` | `readExplorerSliceRows` | `scorecard_member_ratings` | 6,000 |
| `src/server/explorers/datasets/scorecardsExplorer.ts` | `readExplorerSliceRows` | `scorecards` | 500 |
| `src/server/explorers/datasets/telecomIndependentExplorer.ts` | `readExplorerSliceRows` | `fcc_filings` | 2,000 |
| `src/server/explorers/datasets/threeBranchTradingExplorer.ts` | `readExplorerSliceRows` | `executive_disclosure_filings` | 100 |
| `src/server/explorers/datasets/threeBranchTradingExplorer.ts` | `readExplorerSliceRows` | `executive_disclosure_transactions` | 500 |
| `src/server/explorers/datasets/threeBranchTradingExplorer.ts` | `readExplorerSliceRows` | `house_disclosure_reports` | 8,500 |
| `src/server/explorers/datasets/threeBranchTradingExplorer.ts` | `readExplorerSliceRows` | `house_disclosure_transactions` | 2,000 |
| `src/server/explorers/datasets/threeBranchTradingExplorer.ts` | `readExplorerSliceRows` | `senate_disclosure_reports` | 300 |
| `src/server/explorers/datasets/threeBranchTradingExplorer.ts` | `readExplorerSliceRows` | `senate_disclosure_transactions` | 1,200 |
| `src/server/explorers/explorerCore.ts` | `readBoundedParquetSlice` | `(tableName)` | (effectiveMax), (effectiveHardCap) |
| `src/server/extendedSearchService.ts` | `readBoundedParquetSlice` | `(table)` | (maxRows), (hardCap) |
| `src/server/graph/agencyActivitySlices.ts` | `readBoundedParquetSlice` | `fcc_filings` | 100,000 |
| `src/server/graph/agencyActivitySlices.ts` | `readBoundedParquetSlice` | `gao_recommendations` | 100,000 |
| `src/server/graph/agencyActivitySlices.ts` | `readBoundedParquetSlice` | `oira_reviews` | 100,000 |
| `src/server/insights/extended/registry.ts` | `readBoundedParquetSlice` | `(table)` | (ceiling), (ceiling) |
<!-- end generated -->
