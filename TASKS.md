# CivicLedger Task Backlog

Saved task list derived from the live Data Catalog (`catalog.ddk.json`: 350 datasets, 343 identity keys, 336 relationships, 57 concepts).

Status legend: `[ ]` todo, `[-]` in progress, `[x]` done.

---

## Track A: The 7 Distinct Entity Dashboards + Topic Lens

### T1. Person Dashboard (Lawmakers, Judges, Lobbyists, Witnesses, Officials)
- **Status:** `[x]`
- **Scope:** Role-aware Person layout adapting to lawmakers, federal judges, registered lobbyists, and hearing witnesses. Shows term/seat timeline, votes and advocacy scorecards (or court opinions and panels for judges), campaign/PAC money, personal financial disclosures, lobbying/revolving-door links, and hearing testimony.
- **Catalog Tables & Keys:** `members` (`bioguide_id`), `member_terms`, `member_votes`, `fec_candidate_history` (`candidate_id`), `scorecard_member_ratings`, `court_people` (`person_id`), `fjc_judges` (`nid`/`fjc_id`), `court_financial_disclosures`, `house_disclosure_transactions`, `senate_disclosure_transactions`, `executive_disclosure_transactions`, `person_identity_decisions` (`external_native_id` -> `lobbying_activity_lobbyists.lobbyist_id`), `witness_appearance_decisions` (`witness_key`), bridged via `entity_identifiers`.
- **Done Criteria:** Searching a senator, federal judge, or lobbyist opens one role-aware profile with Plain English and Staffer views and working cross-branch links.

### T2. Organization Dashboard (Companies, Nonprofits, PACs, Hospitals, Foreign Principals)
- **Status:** `[x]`
- **Scope:** Unified Organization layout showing federal contracts and grants, lobbying spend and target issues, PAC and 527 spending, public comments and White House review meetings, IRS 990 or SEC filings, Medicare/hospital metrics, and SAM debarment/exclusion status.
- **Catalog Tables & Keys:** `sam_entities` (`uei`, `cage_code`), `usaspending_recipients`, `usaspending_awards` (`award_key`), `irs990_filings`, `irs990_grants`, `irs_eo_bmf` (`ein`), `irs527_form8871`/`8872`/`eains`, `fec_committees` (`committee_id`), `org_committee_links`, `sec_filings`, `sec_reported_facts` (`cik`), `lobbying_clients`/`registrants`/`quarterly_profiles`, `fara_registrants` (`registration_number`), `hospital_cost_reports` (`ccn`), `cms_medicare_provider` (`npi`), `sam_exclusion_observations`.
- **Done Criteria:** An organization profile unites contracts, lobbying, PACs, rulemaking, courts, and financial/nonprofit filings on one page without duplicate profiles.

### T3. Bill & Law Dashboard
- **Status:** `[x]`
- **Scope:** Legislative layout with a visual stage tracker (Introduced -> Committee -> House -> Senate -> Enacted), plain-English summary, section-by-section diff viewer, CBO 10-year cost card, White House policy statement, roll-call vote breakdown, related hearings, lobbying filings citing the bill, and resulting U.S. Code sections.
- **Catalog Tables & Keys:** `congress_bills` (`bill_id`), `bill_actions`, `bill_versions`, `bill_sections`, `section_diffs`, `diff_summaries`, `bill_cosponsors`, `amendments` (`amendment_id`), `roll_call_votes` (`vote_id`), `cbo_cost_estimates`, `cbo_estimate_cards` (`publication_id`), `administration_policy_bill_links`, `hearing_bill_links`, `laws` (`law_id`), `law_code_sections` (`usc_section_key`).
- **Done Criteria:** Opening any bill shows status, cost, votes, draft diffs, and U.S. Code impact in both Plain English and Staffer views.

### T4. Agency & Rulemaking Dashboard (Two Zoom Levels)
- **Status:** `[x]`
- **Scope:** Connected Agency and individual Rule/Docket views. Agency view covers active rule count, average rulemaking timeline, comment volume over time, contract/grant outlays, and open GAO recommendations. Rule/Docket view covers lifecycle bar (Agenda -> Proposed -> Comment Period -> White House Review -> Final), open comment countdown, top commenters, White House OIRA meeting log, CFR sections changed, Federal Register documents, and court challenges.
- **Catalog Tables & Keys:** `agency_stats` (`agency_code`), `agency_lifecycle_stats`, `agency_monthly_volume`, `unified_agenda` (`rin`), `dockets` (`docket_id`), `proceedings`, `rulemaking_lifecycles` (`proceeding_id`), `comment_periods`, `comments`, `oira_reviews`, `oira_meetings`, `federal_register_documents` (`document_number`), `rule_targets` -> `cfr_sections` (`cfr_title + cfr_part`), `executive_order_observations`, `gao_reports`, `gao_recommendations`.
- **Done Criteria:** Users can inspect an agency's regulatory workload and click straight into any individual rule to see comments, White House meetings, and legal challenges.

### T5. Court Case Dashboard
- **Status:** `[x]`
- **Scope:** Judicial layout showing case posture, court and courthouse, presiding judge/panel, plain-English holding, cited precedent list/graph, linked agencies/rules/companies, and Supreme Court justice vote breakdown when applicable.
- **Catalog Tables & Keys:** `court_dockets` (`cl_docket_id`), `court_courts` (`court_id`), `court_opinion_clusters` (`cluster_id`), `court_opinions` (`opinion_id`), `court_opinion_texts`, `court_opinion_cluster_panels`, `court_citation_map`, `court_parentheticals`, `scdb_cases` (`case_id`), `scdb_justice_votes`, `courtlistener_bankruptcy_dockets`.
- **Done Criteria:** Any court case displays presiding judge/panel, plain-English holding, precedent links, and connected federal rules or organizations.

### T6. Congressional Committee Dashboard
- **Status:** `[x]`
- **Scope:** Committee view listing current member roster (paired with top donor industries), active bills in jurisdiction, hearings and witness lists, committee reports, and CBO letters.
- **Catalog Tables & Keys:** `committees` (`system_code`, `parent_system_code`), `committee_assignments`, `bill_committees`, `bill_committee_activities`, `committee_meetings` (`event_id`), `hearing_transcripts`, `hearing_bill_links`, `committee_reports`, `committee_report_cbo_letters`, `witness_appearance_decisions` (`witness_key`).
- **Done Criteria:** Clicking any committee from a bill or lawmaker opens its roster, hearings, witnesses, and active legislation.

### T7. Place / District Dashboard ("Enter Your ZIP Code")
- **Status:** `[x]`
- **Scope:** Geographic dashboard triggered by ZIP code, county, congressional district, or state. Shows House representative and senators, Census ACS demographics, federal contracts and grants flowing into the district, GSA federal buildings and leases, local hospital/Medicare footprint, and election results.
- **Catalog Tables & Keys:** `census_acs_congressional_district_observations` (`district_geoid`), `census_acs_county_observations` (`county_geoid`), `members` (`current_term_state + current_term_district`), `fec_election_results` (`state + district`), `sam_entities` (`state + congressional_district`, `zip_code`), `usaspending_awards`/`transactions`, `gsa_iolp_leases`, `gsa_iolp_properties`, `house_disclosure_filings` (`state_district`).
- **Done Criteria:** Entering a ZIP code or district (such as `OH-09` or `43215`) resolves directly to a local federal footprint dashboard.

### T8. Topic Search Lens (Attribute Concepts)
- **Status:** `[x]`
- **Scope:** Searching a policy topic (such as "Energy", "Healthcare", "Antitrust", or "Taxes") renders a cross-branch Topic view grouping matching bills, active rules, lobbying issue areas, GAO reports, and court cases.
- **Catalog Tables & Keys:** Attribute concepts `crs-subject` (`bill_subjects`), `lda-general-issue-code` (`lobbying_activities`), `federal-register-topic` (`federal_register`), `gao-recommendation-topic`, `gao-report-published-topic`.
- **Done Criteria:** Policy topic searches open a structured cross-branch view instead of an unstructured list.

---

## Track B: The 5-Stream Cross-Branch Activity Feed

### T9. Five-Stream Feed Coverage & Smart Deduplication
- **Status:** `[x]`
- **Scope:** Expand "What's happening now" across all five civic event streams while keeping one unified, chronological, deduplicated feed:
  1. Legislation & Votes (`roll_call_votes`, `bill_actions`, `laws`, `cbo_estimate_cards`, `administration_policy_statements`)
  2. Rulemaking & Executive Actions (`rulemaking_lifecycles`, `federal_register`, `oira_meetings`, `executive_order_observations`, `comment_periods`)
  3. Courts & Enforcement (`court_dockets`, `court_opinion_clusters`, `fec_legal_events`, `sam_exclusion_observations`)
  4. Money & Disclosures (`lobbying_filings`, `fec_independent_expenditures`, `house/senate/executive/court_disclosure_transactions`, `irs990_filings`, `fara_filings`)
  5. Oversight (`gao_reports`, `crs_reports`, `scorecards`, `hearing_transcripts`)
- **Done Criteria:** Every feed row shows a subject-named headline, clear outcome, inline links to every connected dashboard, and Data Catalog table provenance without duplicate milestones.

### T10. Actionable "Open for Public Comment" Callouts in the Feed
- **Status:** `[x]`
- **Scope:** Highlight open `comment_periods` with closing countdowns (for example, "Closes in 12 days") alongside direct links to the rule dashboard and Regulations.gov docket.
- **Catalog Tables & Keys:** `comment_periods`, `dockets` (`docket_id`), `comments_index`, `unified_agenda` (`rin`).
- **Done Criteria:** Open comment deadlines surface cleanly in the feed with days remaining and current comment count.

---

## Track C: The 6 High-Level Insight Dashboards

### T11. Insight 1: Federal Budget, Debt & Forecast Audit
- **Status:** `[x]`
- **Scope:** Macro dashboard showing FY outlays vs. revenue breakdown, 10-year and 30-year deficit paths, agency spending vs. USAspending awards, and CBO's 45-year historical forecast error chart.
- **Catalog Tables & Keys:** `cbo_ten_year_budget`, `cbo_long_term_budget`, `cbo_spending_detail` (`tin`), `cbo_revenue_detail`, `cbo_projection_error_summary_stats`, `treasury_statement_periods` (`economic_fiscal_year`), `treasury_debt_observations`, `usaspending_awards` (`awarding_agency_code`).
- **Done Criteria:** Users can inspect federal spending, compare CBO estimates against Treasury actuals, and click into agencies or scored bills.

### T12. Insight 2: Money, Lobbying & Dark-Money Links
- **Status:** `[x]`
- **Scope:** Macro view comparing industry lobbying spend vs. FEC outside spending/PAC donations, ranking top spending sectors, and tracing IRS 527 political groups linked to FEC committees.
- **Catalog Tables & Keys:** `fec_outside_spending_profiles`, `fec_independent_expenditures`, `fec_financial_profiles`, `lobbying_quarterly_profiles`, `lobbying_issue_financial_observations`, `sector_classification_evidence`, `org_committee_links`, `irs527_eains` (`election_authority_id_number` -> `fec_committees.committee_id`).
- **Done Criteria:** Users can compare top-spending industries and click any organization, PAC, or 527 straight into its Organization dashboard.

### T13. Insight 3: Rulemaking Pipeline & Regulatory Bottlenecks
- **Status:** `[x]`
- **Scope:** Macro tracker of major rules in progress, agencies with the most active rules, White House OIRA review duration, rules with the most outside-party meetings, and dockets with surging public comments.
- **Catalog Tables & Keys:** `unified_agenda` (`major`, `rule_stage`, `rin`), `agency_lifecycle_stats`, `rulemaking_lifecycles`, `oira_reviews`, `oira_meetings`, `comments_index`, `discovery_signals`.
- **Done Criteria:** Users can spot stalled or heavily lobbied rules and click directly into each Rule dashboard.

### T14. Insight 4: Healthcare, Hospitals & Drug Spending
- **Status:** `[x]`
- **Scope:** Macro dashboard ranking top Medicare Part B, Part D, and Medicaid drugs by total spend and growth, paired with pharmaceutical payments to doctors/teaching hospitals and providers on the SAM exclusion list.
- **Catalog Tables & Keys:** `cms_part_b_drug_spending`, `cms_part_d_drug_spending`, `cms_medicaid_drug_spending` (`brand_name + generic_name + manufacturer_name + benefit_year`), `cms_open_payments_summaries` (`native_id` -> `hospital_cost_reports.ccn`), `cms_medicare_provider` (`npi`), `sam_exclusion_observations` (`npi`).
- **Done Criteria:** Users can inspect top drugs, see teaching-hospital payments beside hospital cost reports, and view excluded providers.

### T15. Insight 5: Revolving Door & Official Financial Disclosures
- **Status:** `[x]`
- **Scope:** Macro dashboard surfacing registered lobbyists matched to former officials or congressional witnesses, recent House/Senate/executive asset transactions, and judicial financial disclosures.
- **Catalog Tables & Keys:** `person_identity_decisions` (`external_native_id` -> `lobbying_activity_lobbyists.lobbyist_id`), `witness_appearance_decisions`, `house_disclosure_transactions`, `senate_disclosure_transactions`, `executive_disclosure_transactions`, `court_financial_disclosures` and child tables.
- **Done Criteria:** Users can browse recent official stock trades, judicial disclosures, and revolving-door matches, and click any person into their Person dashboard.

### T16. Insight 6: Scorecards vs. Votes & Donors
- **Status:** `[x]`
- **Scope:** Macro comparison showing how advocacy scorecards across publishers line up against actual floor votes and top donor industries across Congress.
- **Catalog Tables & Keys:** `scorecards` (`scorecard_id`), `scorecard_publishers`, `scorecard_member_ratings`, `scorecard_member_links` (`bioguide_id`), `scorecard_action_comparisons`, `member_votes`, `fec_contribution_profiles`.
- **Done Criteria:** Users can pick a scorecard publisher or issue, compare top and bottom scorers alongside donor sectors, and click any lawmaker into their Person dashboard.

---

## Track D: Search, Entity Resolution & Live Data Catalog Backbone

### T17. Universal Search & Identifier Resolver
- **Status:** `[x]`
- **Scope:** Upgrade the search bar so one input resolves names, aliases, ZIP codes, policy topics, and official identifier formats (`bioguide_id`, `bill_id`, `rin`, `docket_id`, `uei`, `ein`, `cik`, `committee_id`, `npi`, `ccn`, `court_id`, `fjc_id`), routing directly to the matching Entity Dashboard (T1-T7), Insight (T11-T16), or Topic Lens (T8).
- **Catalog Tables & Keys:** `entity_identifiers` (`source_identifier`), `urn:ddk:catalog:lookup-keys`, and the 35 `identifier` + 22 `attribute` concepts from `catalog.ddk.json`.
- **Done Criteria:** Pasting any raw government ID, ZIP code, bill number, topic, or plain name jumps to the matching view with clear autocomplete match hints.

### T18. Live `catalog.ddk.json`-Driven SQL & Relationship Inspector
- **Status:** `[x]`
- **Scope:** Extend the Raw Data drawer to load `catalog.ddk.json` live at runtime (alongside `current.json`) to display verified join keys (`relationships`), shared `concepts`, and auto-generated single-table and multi-table DuckDB/Polars `JOIN` queries for the active dashboard.
- **Catalog Tables & Keys:** `catalog.ddk.json` (`datasets`, `identities`, `relationships`, `concepts`, `representations`).
- **Done Criteria:** Opening "Query Data Catalog" from any dashboard provides verified relationships and ready-to-run single-table and cross-table SQL/Python join queries built from the live catalog.
