# CivicLedger Information Architecture Standard (`CL-IA-1`)

**Status:** Owner's **Core Concept (Section 0)** and all IA decisions **#1–#7 and A–E** recorded (**2026-12-21**). Part 1 (navigation shell, dynamic CRS topics, and indexes) approved for implementation.  
**Scope:** Core product concept (**Section 0: `0.1`–`0.5`**, the test every other rule serves), navigation, site map, merged dashboard taxonomy (**30 → 26**), dynamic CRS policy-area Topics (**32 official CRS policy areas**, replacing hand-kept `TOPIC_LENSES`), URL design (greenfield, **no legacy redirects**), cross-linking, dead-link prevention, record-class disambiguation (`23` archetypes including `court`), naming consistency, and automated enforcement (`check:ia`).  
**Rule format:** Every rule is numbered (`0.1`…`0.5` and `IA-01`…`IA-27`), testable, tagged **`SCRIPT`** (enforced automatically by `npm run check:ia` or existing checks) or **`REVIEW`** (human review against `docs/DAG_COMPLIANCE_INVENTORY.csv`), and names the exact file that implements it.

---

## Section 0 — The Core Concept *(The Test Every Other Rule Serves)*

> **In the owner's words:** A website search engine and dashboard that helps people find stuff **and** surfaces intuitive insights — for plain individuals who are curious, yet powerful enough to be useful to researchers and policy people — and **nobody wants to just look at tables of data**.

Every IA rule (`IA-01`…`IA-27`), page template, dashboard, topic page, and search view must pass these five tests:

| Rule | Mode | Requirement | Implementing surfaces & checks |
|---|---|---|---|
| **0.1** | `SCRIPT` | **Lead with insight, never a table.** Every page opens with what a curious person would want to know — plain sentences plus a chart or a few highlighted figures computed from real data — **before any table**. Tables are the evidence underneath, one click away, **never** the first thing on screen. On both `390×844` and `1280×800`, no page's first screen (`y: 0..viewportHeight`) may be mostly a table (`<table>` area must be `< 35%` of the main content viewport, and a summary + chart or highlighted figures must precede the first `<table>` in DOM/visual order). | `src/components/*View.tsx`, `src/components/blocks/DashboardShell.tsx`, `src/components/TopicView.tsx`; enforced by `scripts/check-ia.ts` (**IA-26**). |
| **0.2** | `SCRIPT` | **Search is the front door.** Every page includes the search box (directly usable without digging into nested menus), and **every search result** states in one plain-English line **why it matched** and **what is notable about it** (from real record data, never boilerplate). | `src/components/Header.tsx`, `src/components/SearchResultsView.tsx`, `src/server/search*.ts`; enforced by `scripts/check-ia.ts` (**IA-26**). |
| **0.3** | `SCRIPT` | **Offer 2 or 3 next questions.** Every content page (Home, Topics, Dashboards, Record profiles, Recent activity) displays **2 or 3 plain-language next questions as clickable links** (for example: *"Who lobbied on this?"*, *"Which bills changed most?"*, *"Which agencies write rules in this area?"*) leading to **real, resolving internal pages** (HTTP 200, `notFound !== true`). | `src/components/ui/NextQuestions.tsx` *(new)*, topic/dashboard/dossier builders; enforced by `scripts/check-ia.ts` (**IA-26**). |
| **0.4** | `REVIEW` | **Power for researchers lives one layer down.** Filters, full sortable tables, CSV exports, source table names, and technical identifiers stay complete and intact — tucked behind **`Show the data`** and similar disclosure controls rather than crowding the opening view. | `src/components/blocks/DataTableBlock.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`, `src/components/TopicView.tsx`, `src/components/archetype/*`. |
| **0.5** | `REVIEW` | **Insights are computed by rule and cited.** Every insight sentence, trend, rank, and highlighted figure is computed deterministically from real data — **never invented or embellished** — and displays its **source dataset name and data/release date** alongside or directly beneath it. | `src/server/insights/*`, `src/server/topics.ts`, `src/server/dossiers/archetypes/*`, `src/components/ui/SourceCitation.tsx`. |

### How Section 0 Applies First: Generated Policy-Area Topic Pages (`#/topic/<slug>`)

A generated CRS policy-area page (`#/topic/<slug>`) **must never open with a table of vocabulary terms**. It opens with **what is happening in that policy area**:
1. **Plain-English lead + highlighted figures** *(above the fold, rule `0.1`)*: total bills, **bills this Congress (119th)**, change vs. prior Congress, and source/release date (rule `0.5`).
2. **Trend chart across Congresses** *(above/near the fold, rule `0.1`)*: bill volume by Congress (`108th–119th`, or actual span for that area), showing whether activity is rising, flat, or falling.
3. **Who is driving it** *(summary cards/bars, not raw tables)*: the **busiest committees** and **most active sponsors** in that area (computed counts linked to their profiles), plus the **federal agencies** and **lobbying issues/filings** that touch it (honest 1-line note when a category has no matches in the current release).
4. **2 or 3 next questions** *(rule `0.3`)*: e.g., *"Which bills changed most in this area?"*, *"Who lobbied on `<policy area>`?"*, *"Which agencies write rules touching `<policy area>`?"* — linking only to real resolving pages.
5. **Researcher layer (`Show the data`, rule `0.4`)**: full filterable bill list, finer **CRS legislative subject terms** (`1,043`), mapped `refspec` vocabularies (`30` schemes), CSV export, source tables, and concept IDs sit one click down below the insight sections.

---

## Measured Baseline (Before Any IA Change)

Every count below was measured against the live codebase and live DDK Parquet catalogs on **2026-12-21**. How each number was measured is noted inline.

| Observation | Measured count | How measured |
|---|---|---|
| Current dashboards | **30** across **8** `InsightPillar` buckets (`fiscal`: 3, `money`: 6, `ethics`: 5, `legislation`: 5, `rulemaking`: 4, `healthcare`: 2, `courts`: 2, `reference`: 3) | Read `DASHBOARD_DIRECTORY_30` in `src/data/dashboardDirectory.ts`. |
| Dashboards linked from default home | **6** (`CORE_INSIGHT_IDS`: `budget`, `money-influence`, `rulemaking`, `healthcare`, `revolving-door`, `scorecards`). **24 of 30** require `Show all 30`, pillar filter, or search. | Read `CORE_INSIGHT_IDS` in `src/data/dashboardDirectory.ts` + checked `HomeDashboardsSection.tsx`. |
| Dashboards linking to another dashboard or topic | **0 of 30** link to another dashboard (`dDash=0`); **0 of 30** link to any topic (`dTop=0`). | Walked full live JSON payload from `GET /api/insights` (30/30 loaded, 0 failed) for `kind: 'dashboard' | 'topic'`. |
| Current hand-kept topics (`TOPIC_LENSES`) | **4** (`topic-energy`, `topic-healthcare`, `topic-environment`, `topic-budget`). **4 of 4** are unlinked from `Header.tsx`, footer (`App.tsx`), `SearchHomeView.tsx`, and `HomeDashboardsSection.tsx`. They reference **5 unique** core dashboards and **0** of the other 24. | Grep of `topic-`/`onOpenTopic` across header, footer, and home components + `src/data/insightsAndTopics.ts`. |
| Live CRS policy areas & bills | **`423,230`** rows in `congress_bills` (`173,906` with `policy_area`, `249,324` blank — mostly pre-108th Congress + `574` in 119th). **`34`** distinct `policy_area` labels on bills: **`32`** match `urn:ref:atlas-resource-scheme:crs-policy-areas` (`100%` of the scheme) and **`2`** are historical/non-scheme (`Commemorations`: `4,172`, `Private Legislation`: `831`). `bill_subjects` has **`218,009`** rows. | Scanned full live `congress_bills` Parquet (`spicy-regs` release `bddaec5c3b30`) and `atlas-concepts` / `atlas-schemes` (`refspec` release `f6d9eed5d678`) with `hyparquet`. |
| Vocabularies in `refspec.atlas-concepts` | **`34,543`** concepts across **`30`** schemes, including `crs-policy-areas` (**`32`**), `crs-legislative-subject-terms` (**`1,043`**), `usc-popular-names` (**`13,022`**), `cfr-subject-index` (**`8,424`**), `federal-register-api-topics` (**`1,044`**), `federal-register-thesaurus-2025` (**`705`**), `lda-general-issue-codes` (**`79`**), and `gao-topics` (**`31`**). | Scanned full live `atlas-schemes` (`30` rows) and `atlas-concepts` (`34,543` rows) Parquet files (`refspec` `f6d9eed5d678`). |
| Dashboards with entity links in **summary tables** | **3 of 30** (`insight-budget`: 2, `insight-rulemaking`: 10, `insight-exec-leg-friction`: 30). **27 of 30** have 0 `cellDestinations` in summary tables. | Walked `ins.tables`, `comparisonChart`, and `moneyItems` in live `GET /api/insights`. |
| Dashboards with **0 profile links** in both summary tables AND explorer page 1 | **6 of 30**: `insight-healthcare` (12 search-only links, 0 entity links), `insight-fec-fara-enforcement`, `insight-three-branch-trading`, `insight-loper-bright-risk`, `insight-telecom-independent`, `insight-corporate-distress`. | Queried `GET /api/insights/:id/explore?page=1` across all 30 dashboards (25 rows/page except `agency-lineage`: 15). |
| Dead links confirmed (`5 of 5` sampled) | All 5 return **HTTP 200** with JSON `notFound: true`: `federal-agency/DO`, `federal-agency/OAR`, `federal-agency/org:a4b26a25055d4407`, `atlas-concept/Trade`, `atlas-concept/Budget and appropriations`. | Probed `GET /api/entities/:archetype/:key` on live server + inspected `getMultiCatalogData()`. |
| Relationship graph coverage | **916,396** organizations in `orgMetaById`; **68,437** (`7.5%`) appear in the relationship graph. Total graph nodes: **142,146**; edges: **164,948**. Degree `1`: **111,089** (`78.2%`), `2–5`: **25,967** (`18.3%`), `6+`: **5,090** (`3.6%`). **847,959** orgs have **0** graph edges. | Executed `getMultiCatalogData()` against live catalog (`spicyentities.organization_crosswalk`, `projected_relationships`). |
| Misclassified orgs in `orgMetaById` | **243** `org_kind: "court"` records (`115` in graph) open as `corporate-family`. **64** *non-court* orgs contain court terms in `canonicalName`. **2** `federal_agency` orgs (`CISA`, `MMA`) are absent from `agencyByOrg` (`442` of `444`). **488** federal sub-office records (`federal_agency_unit`: 36, `federal_agency_registration`: 28, `federal_government_registration`: 424). **240** `congressional_committee` orgs in `orgMetaById` (+ `577` committee codes outside crosswalk). | Scanned all `916,396` entries of `data.orgMetaById` + checked all `19` columns of `organization_crosswalk.parquet` (`seed-v67-37f6048f37d4`). |
| Navigation & breadcrumb gaps | No breadcrumb component exists. `Header.tsx` only accepts `'home' | 'dashboards' | 'activity' | 'other'`; `App.tsx` sets `activeSection='other'` on Topics, Search, Profiles, and Not Found, so no header item carries `aria-current="page"` there. Footer (`App.tsx`) contains `0` internal links. | Read `src/components/Header.tsx` and `src/App.tsx`. |

---

## (A) Audience & Core Questions

**Primary audience:** Curious citizens, journalists, policy staffers, and researchers who do *not* know federal dataset names (`OIRA`, `SCDB`, `LD-203`, `EFD`, `Form 8872`, `Table 3`) and arrive with a plain-English question about a person, company, agency, law, court case, or public dollar.

**IA-01 (`SCRIPT`):** Every core question below MUST have a shortest path of **≤ 3 clicks/steps from `#/`** without using `Show all` toggles or typing an internal ID. Implemented & checked by `scripts/check-ia.ts` (path graph BFS over rendered links).

| # | Core reader question | Target page type | Shortest path from `#/` (≤ 3 steps) |
|---|---|---|---|
| Q1 | "What does a specific federal agency (e.g., EPA) do, who runs it, and what rules is it writing?" | `entity/federal-agency` | Home search → EPA profile **(2 steps)**, or Home → Topics → Environmental Protection → EPA link **(3 steps)**. |
| Q2 | "How much is the federal government spending, borrowing, and running in deficit?" | `dashboard` (`federal-budget`) | Home → Featured dashboards → Federal budget **(1 step)**. |
| Q3 | "Who is lobbying Congress, funding outside election ads, or facing FEC enforcement?" | `dashboard` (`lobbying-and-outside-spending`) | Home → Featured dashboards → Lobbying & outside spending **(1 step)**. |
| Q4 | "What bills, amendments, or executive orders affect a policy issue like Health or Energy?" | `topic` (`#/topic/health`, `#/topic/energy`) → `entity/bill-diff` or `dashboard` | Home → Topics → Health → Bill/rule **(2–3 steps)**. |
| Q5 | "Which drugs and hospitals account for the most Medicare and Medicaid spending?" | `dashboard` (`medicare-medicaid-drugs`) | Home → Featured dashboards → Medicare & Medicaid **(1 step)**. |
| Q6 | "Has a lawmaker, judge, or official filed financial disclosures, stock trades, or travel reimbursements?" | `entity/member-of-congress` / `entity/federal-judge` or `dashboard` (`official-financial-disclosures`) | Home search → Lawmaker/judge profile **(2 steps)**, or Home → Dashboards → Ethics & disclosures → Official financial disclosures **(2 steps)**. |
| Q7 | "What is the history of a major law (e.g., Clean Water Act) from U.S. Code to agency rules to court cases?" | `entity/popular-act` or `dashboard` (`popular-acts-and-us-code`) | Home search → Clean Water Act profile **(2 steps)**, or Home → Dashboards → Congress & laws → Popular Acts **(2 steps)**. |
| Q8 | "How did the Supreme Court rule on a landmark case, and what federal rules face court challenges?" | `entity/court-case` or `dashboard` (`supreme-court-cases`) | Home search → Case profile **(2 steps)**, or Home → Dashboards → Courts & reference → Supreme Court cases **(2 steps)**. |
| Q9 | "Which companies hold federal contracts, parent-subsidiary links, board interlocks, or bankruptcies?" | `entity/corporate-family` or `dashboard` | Home search → Company profile **(2 steps)**, or Home → Dashboards → Budget & spending / Companies & ownership **(2 steps)**. |
| Q10 | "How are two people, agencies, or companies connected across public records?" | Inline tool on `#/search` or `#/entity/<class>/<key>` *(no standalone tracer dashboard exists today)* | Home → Search (`#/search?q=<name>`) → **"Check how two names connect"** button **(2 steps)**, or Home → Search → Record profile in the connection graph → **"Open connection tracer"** **(3 steps)**. |

---

## (B) Site Map

**IA-02 (`SCRIPT`):** Every page type MUST have exactly one declared parent, a plain-English purpose, and the required outgoing links listed below. Enforced by `scripts/check-ia.ts` + `src/utils/destinationModel.ts`.

| Page type | Route pattern | Purpose | Parent | Required outgoing links |
|---|---|---|---|---|
| **Home** | `#/` | Search-first entry with featured dashboards, the **6 policy areas with the most bills in the current Congress** plus **`All 32 topics`** (Decision E), and recent federal activity. | *(root)* | Topics index (`#/topics`) + top 6 current-Congress policy-area links, all 7 dashboard group links, featured dashboards (≤ 6), Recent activity (`#/activity`), Search (`#/search`), Footer sitemap links. |
| **Dashboards index** | `#/dashboards` *(new)* | Complete directory of all **26 merged dashboards** organized into the **7 Option B groups** (max 6 per group) with group jump links. | Home | All 26 dashboards (each in exactly 1 primary group), Topics index (`#/topics`). |
| **Topics index** | `#/topics` *(new)* | Generated directory of **only the 32 official CRS policy areas** (replacing hand-kept `TOPIC_LENSES`), sorted by bill count or A–Z. `Commemorations` and `Private Legislation` remain searchable with **no topic page** (Decision A). | Home | Every generated policy-area topic page (`#/topic/<slug>`), Policy topic vocabularies dashboard (`#/dashboard/policy-topic-vocabularies`). |
| **Topic page** | `#/topic/<slug>` | Generated policy-area page driven by `congress_bills.policy_area` + `urn:ref:atlas-resource-scheme:crs-policy-areas`. **Per Section 0**, opens with what is happening in that area (bills this Congress + trend chart, busiest committees & sponsors, touching agencies & lobbying, source/date) and **2–3 next questions** — *not* a vocabulary table. Finer **CRS legislative subject terms** (`1,043`), mapped `refspec` vocabularies (`30` schemes), full bills, exports, and IDs sit behind **`Show the data`**. | Home → Topics (`#/topics`) | Link back to All topics (`#/topics`); **2–3 next-question links** (`0.3`); ≥ 1 related dashboard link (when relevant); linked committees, sponsors, agencies, bills, and (under `Show the data`) CRS subject terms (`#/entity/atlas-concept/...`). |
| **Recent activity** | `#/activity` *(promoted from `#recent-activity`)* | Stream of recent filings, rules, orders, court dockets, and reports. | Home | Direct links to the underlying record profile (`entity/*`) or official source, plus the related dashboard. |
| **Dashboard** | `#/dashboard/<slug>` | Analytical overview + tabbed live explorer for one merged dataset family (all rows preserved). | Dashboards index → Group | Breadcrumb to Home / Dashboards / Group; ≥ 1 related dashboard; ≥ 1 related Topic page (when applicable); profile links on every row naming an indexed record (Section E). |
| **Record profile** | `#/entity/<class>/<key>` | Unified public record dossier across **23** archetypes (including new `court`). | Search results or originating Dashboard/Topic | Breadcrumb to Home / Record class / Name; links to every verified connected profile (Section E); ≥ 1 link to the relevant Dashboard for that record class. |
| **Search results** | `#/search?q=<term>` | Ranked federated results across records, CRS policy-area topics, and dashboards with type filters + inline connection tracer toggle. | Home | Matching Topics, matching Dashboards, matching Record profiles, inline **"Check how two names connect"** button. |
| **Not found** | any unmatched `#/...` or HTTP 404 record | Honest missing-page or missing-record screen with search box and recovery links (**no Retry button**). | Home | Home, Dashboards index, Topics index, Search input. |

**IA-03 (`SCRIPT`):** Every topic page and every dashboard MUST be reachable in **≤ 3 clicks** from `#/` via standard `<a href>` links (no JS-only hidden state toggles). Implemented in `src/components/HomeDashboardsSection.tsx`, `src/App.tsx` (footer), `src/components/Header.tsx`, and the new `#/dashboards` + `#/topics` indexes; verified by `scripts/check-ia.ts`.

---

## (C) Merged Dashboard Taxonomy (30 → 26 Dashboards, 7 Groups)

**Owner Decisions #2, #6, and B applied in spec:**
- **7 groups (Option B)** — every group has **≤ 6 dashboards** (actual sizes: `3, 3, 3, 2, 5, 6, 4`; **max = 6**).
- **Greenfield merge now (30 → 26)** — overlapping dashboards are merged into clean tabbed dashboards with **every single row and source table preserved**, and SEC corporate reports are split out of bankruptcy filings into their own dashboard under **Companies & ownership** (**Decision B**).
- **No legacy redirects** — because the site is greenfield with no external links to protect, old `insight-*` addresses are dropped after the merge rather than redirected. *(During Part 1, before Part 2 executes the merges, legacy `insight-*` IDs temporarily remain mapped to the new directory entries so every live page keeps working.)*
- **No forced merges** — dashboards a reader would not expect together stay separate (e.g., `foreign-agent-registrations` stays separate from domestic campaign committees; `sec-corporate-reports` stays separate from `bankruptcy-filings`; `medicare-medicaid-drugs` stays separate from `clinician-industry-payments`; `supreme-court-cases` stays separate from `agency-court-challenges`).

**IA-04 (`SCRIPT`):** Every dashboard in `src/data/dashboardDirectory.ts` MUST belong to exactly **1** of the **7** primary groups. No group may exceed **6** dashboards. Checked by `scripts/check-ia.ts`.

### Complete Merged Dashboard Table (26 Dashboards, All 30 Old IDs Accounted For)

| Group (Option B) | # | New slug (`#/dashboard/<slug>`) | Plain-English Title | Old ID(s) absorbed | Tabs / source tables preserved |
|---|---:|---|---|---|---|
| **1. Budget & spending (3)** | 1 | `federal-budget` | Federal budget, debt, and CBO history | `insight-budget` | Outlays/revenues/deficits, Treasury debt, CBO estimates |
| | 2 | `awards-and-leases` | Federal awards, exclusions, and GSA leases | `insight-contracting-atlas` | USAspending awards, SAM.gov exclusions, GSA leased offices |
| | 3 | `house-office-spending` | House allowances and committee reports | `insight-office-spending` | House MRA disbursements, committee activity reports |
| **2. Elections & lobbying (3)** | 4 | `lobbying-and-outside-spending` | Lobbying, outside spending, and FEC legal matters | `insight-money-influence` **+** `insight-fec-fara-enforcement` | **1.** Lobbying by policy issue (`lobbying_issue_financial_observations`) · **2.** FEC outside spenders (`fec_outside_spending_spenders`) · **3.** FEC legal matters (`fec_legal_matters`) · **4.** Lobbying conviction disclosures (`lobbying_conviction_disclosures`) |
| | 5 | `campaign-committees-and-groups` | Campaign committees, PACs, and IRS political groups | `insight-jfc-coalitions` **+** `insight-nonprofit-grant-flow` | **1.** FEC committees & joint fundraisers (`fec_committees`) · **2.** IRS political groups (`irs527_form8871`) · **3.** Contributions (`irs527_contributions`) · **4.** Expenditures (`irs527_expenditures`) |
| | 6 | `foreign-agent-registrations` | Foreign agent registrations (DOJ FARA) | `insight-foreign-footprint` | **1.** DOJ FARA foreign principals (`fara_foreign_principals`) · **2.** Foreign entities in Senate LDA (`lobbying_foreign_entities`) |
| **3. Companies & ownership (3)** | 7 | `company-ownership-and-boards` | Company ownership, boards, and connected PACs | `insight-corporate-shadow-footprint` **+** `insight-ownership-interlocks` | **1.** Parent companies & subsidiaries (`ultimate_parent`, `subsidiary_of`) · **2.** Connected PACs (`connected_organization`) · **3.** 10% owners & board seats (`ten_percent_owner_of`, `director_of`, `officer_of`) |
| | 8 | `sec-corporate-reports` | SEC corporate reports and financial facts | `insight-corporate-distress` *(SEC tabs)* | **1.** SEC corporate filings (`sec_filings`) · **2.** SEC financial facts (`sec_reported_facts`) *(Decision B)* |
| | 9 | `bankruptcy-filings` | Bankruptcy court filings (2022 snapshot) | `insight-corporate-distress` *(bankruptcy tab)* | **1.** Bankruptcy dockets — 2022 snapshot (`courtlistener_bankruptcy_dockets`) *(Decision B)* |
| **4. Ethics & disclosures (2)** | 10 | `official-financial-disclosures` | Official financial disclosures (all 3 branches) | `insight-three-branch-trading` **+** `insight-judicial-recusal` | **1.** Senate (`senate_disclosure_transactions`) · **2.** House (`house_disclosure_transactions`) · **3.** Executive / OGE (`executive_disclosure_transactions`) · **4.** Judicial travel (`court_financial_disclosure_reimbursements`) · **5.** Judicial gifts (`court_financial_disclosure_gifts`) |
| | 11 | `former-officials-and-data-flags` | Former federal officials and source disagreements | `insight-pre-flagged-conflicts` **+** `insight-revolving-door` *(tab `former`: `former_official_of`)* | **1.** Former federal officials (`former_official_of`, deduplicated) · **2.** Source data disagreements (`relationship-conflict`) |
| **5. Congress & laws (5)** | 12 | `hearings-and-witnesses` | Congressional hearings and witness appearances | `insight-hearing-intelligence` **+** `insight-revolving-door` *(tab `witnesses`: `testified_representing`)* | **1.** Hearing transcripts (`hearing_transcripts`) · **2.** Witness appearances (`witness_appearance_decisions` + `testified_representing`) · **3.** Committee channels (`congressional-tech.channels`) |
| | 13 | `scorecards-and-votes` | Advocacy scorecards and congressional votes | `insight-scorecards` | Advocacy ratings & recorded member actions |
| | 14 | `bill-version-changes` | Changes between bill versions | `insight-bill-diffs` | Bill diffs & CRS subjects tab |
| | 15 | `popular-acts-and-us-code` | Popular Acts index and U.S. Code references | `insight-popular-act-churn` | Popular Acts, U.S. Code titles/sections, Public Laws |
| | 16 | `executive-orders-and-statements` | Executive orders and White House bill statements | `insight-exec-leg-friction` | Executive orders, Statements of Administration Policy |
| **6. Agencies, rules & health care (6)** | 17 | `federal-rulemaking` | Federal rulemaking and reviews | `insight-rulemaking` | Active/concluded regulatory reviews, stakeholder meetings |
| | 18 | `fcc-filings` | FCC filings and proceedings | `insight-telecom-independent` | FCC ECFS filings & bureaus |
| | 19 | `gao-recommendations` | GAO audits and open recommendations | `insight-gao-oversight` | Open & priority GAO recommendations |
| | 20 | `medicare-medicaid-drugs` | Medicare and Medicaid drug spending and hospitals | `insight-healthcare` | Part D, Part B, Medicaid drugs, hospital cost reports |
| | 21 | `clinician-industry-payments` | Industry payments to clinicians | `insight-provider-integrity` | CMS Open Payments general & research payments |
| | 22 | `agency-history` | Federal agency history and reorganizations | `insight-agency-lineage` | Agency splits, mergers, renames, predecessor/successor events |
| **7. Courts & reference (4)** | 23 | `supreme-court-cases` | Supreme Court cases and votes | `insight-judiciary-precedent` | SCDB decisions, chief justice eras, vote splits, precedent changes |
| | 24 | `agency-court-challenges` | Agency regulations and administrative court challenges | `insight-loper-bright-risk` | APA court dockets & CFR citation intensity |
| | 25 | `policy-topic-vocabularies` | Federal policy topic vocabularies | `insight-topic-atlas` | All 30 `refspec.atlas-schemes` / `34,543` concepts |
| | 26 | `identifier-verification` | Entity matching and identifier verification | `insight-catalog-integrity` | Organization renames, merges, and identifier changes |

**Final count check:** `3 + 3 + 3 + 2 + 5 + 6 + 4 = 26 dashboards` (**max group size: 6**; **4** redundant dashboards removed after splitting SEC corporate reports out of bankruptcy filings; **all 30** old dashboard datasets and **100%** of rows preserved).  
*Note on `insight-revolving-door`:* its `former` (`former_official_of`) tab moves into `former-officials-and-data-flags` (removing the duplicate with `pre-flagged-conflicts`), and its `witnesses` (`testified_representing`) tab moves into `hearings-and-witnesses`.  
*Note on Connection Tracer:* no standalone dashboard page exists today (`src/components/InsightDashboardView.tsx:277` has an unused conditional branch for `insight.id === 'insight-connection-tracer'`). Keep it as an inline tool on `#/search` and in-graph `#/entity/*` profiles (see Q10).

**IA-05 (`REVIEW`):** Every merged dashboard's title, description, tabs, and URL slug MUST reflect only datasets actually queried by its server builder (e.g., no "FARA" on `lobbying-and-outside-spending`, no "Recusal" on `official-financial-disclosures`). Reviewed in `src/data/dashboardDirectory.ts` and `src/server/explorers/datasets/`.

---

## (D) Global Navigation, Footer & Breadcrumbs

**IA-06 (`SCRIPT`):** Top header (`src/components/Header.tsx`) MUST contain at most **5 primary internal destinations** plus external catalog utility links, fitting on **1 row at `1280px`** and **2 compact rows (no horizontal overflow, 44px touch targets) at `390px`**:
- **Desktop (`1280px`):** `CivicLedger` (home link) | `Dashboards` (`#/dashboards`), `Topics` (`#/topics`), `Activity` (`#/activity`), `Search` (`#/search`) | `Connect to AI` (ext), `Data catalog` (ext).
- **Phone (`390px`):** Row 1: `CivicLedger` + `Catalog` (ext). Row 2: `Dashboards`, `Topics`, `Activity`, `Search` (4 short single-word links, `min-h-11`, `whitespace-nowrap`, `gap-x-2`).

**IA-07 (`SCRIPT`):** `aria-current="page"` MUST be set on the exact active top-nav link for **every** page type:
- `#/` → brand link (`CivicLedger home`) carries `aria-current="page"`.
- `#/dashboards`, `#/dashboard/*` → `Dashboards` carries `aria-current="page"`.
- `#/topics`, `#/topic/*` → `Topics` carries `aria-current="page"`.
- `#/activity` → `Activity` carries `aria-current="page"`.
- `#/search*` → `Search` carries `aria-current="page"`.
- `#/entity/*` and Not Found → no primary nav tab carries `aria-current="page"`; breadcrumb shows final item with `aria-current="page"`.  
Implemented in `src/App.tsx` + `src/components/Header.tsx`. Verified by `scripts/check-ia.ts`.

**IA-08 (`SCRIPT`):** Every non-home page (`dashboards`, `dashboard`, `topics`, `topic`, `activity`, `entity`, `search`, `not-found`) MUST render `<nav aria-label="Breadcrumb">` directly above the page `<h1>` (`src/components/ui/Breadcrumb.tsx`, new):
- Home: *(no breadcrumb)*.
- Dashboards index: `Home / Dashboards`
- Dashboard: `Home / Dashboards / <Group name> / <Dashboard title>`
- Topics index: `Home / Topics`
- Topic: `Home / Topics / <CRS Policy Area name>`
- Activity: `Home / Recent activity`
- Record profile: `Home / <Record class label> / <Record title>`
- Search: `Home / Search`
- At **`390px`**, breadcrumbs wrap cleanly with `min-w-0` — **zero horizontal overflow**, **no clipping of ancestors**. The final crumb ALWAYS has `aria-current="page"` and is plain text.

**IA-09 (`SCRIPT`):** The site footer (`src/App.tsx`) MUST include internal links to **Home**, **All 26 dashboards** (`#/dashboards`), **All 32 topics** (`#/topics`), **Recent activity** (`#/activity`), and **Search** (`#/search`), alongside the existing external `Data catalog` and `Catalog JSON` links.

**IA-10 (`REVIEW`):** The contextual Back button may stay beside or below the breadcrumb (for scroll restoration), but it MUST NEVER replace the persistent breadcrumb. Implemented in `src/components/AppMainRouter.tsx`.

---

## (E) Linking Rules for All 23 Record Types (Including New `court`)

**IA-11 (`SCRIPT`):** Every dashboard table row and explorer row naming a record belonging to an indexed profile type MUST link to that profile using `cellDestinations` (never plain text, never a `search` fallback when an exact profile key exists). Verified by `scripts/check-ia.ts` on page 1 of all **26** merged dashboards.

**IA-12 (`SCRIPT`):** When a referenced profile key does *not* resolve in the live index (Section F), render **plain text** (or a clearly labeled `Search "<name>"` button — never a broken `#/entity/...` anchor). Enforced by `src/server/dossiers/linkValidator.ts`.

**IA-13 (`REVIEW`):** Every profile builder in `src/server/dossiers/archetypes/` MUST expose all verified outgoing links for its type per the table below. When a record genuinely has zero linked records (e.g., 847,959 orgs outside the 68,437-node graph), show an explicit plain-language empty note: *"No linked federal filings or board records appear for this record in the current release."*

### Linking Contract for All 23 Record Types

| # | Archetype ID | Primary key field | Must link to (target archetypes) | Field / table used | Empty fallback |
|---|---|---|---|---|---|
| 1 | `member-of-congress` | `bioguide_id` | `congressional-committee`, `pac-committee`, `bill-diff`, `place-district`, `hearing-video` | `committee_member_of`, `principal_campaign_committee`, sponsor/cosponsor bills, `state+district` | Note + link to `scorecards-and-votes`. |
| 2 | `federal-judge` | `fjc_nid` | `court`, `court-case`, `corporate-family` (disclosed holdings) | `judge_of`, `appointed_to`, SCDB/CourtListener opinions, financial disclosures | Seat dates note + link to `official-financial-disclosures` (`?tab=judicial-travel`). |
| 3 | `executive-official` | `nomination_id` / `person:*` | `federal-agency`, `congressional-committee`, `hearing-video`, `corporate-family` | `former_official_of`, Senate nomination hearings, OGE disclosures | Role dates + link to `former-officials-and-data-flags`. |
| 4 | `lobbyist-witness` | `witness_key` / `lda_lobbyist_id` / `person:*` | `corporate-family`, `congressional-committee`, `hearing-video`, `federal-agency`, `foreign-principal` | `testified_representing`, `former_official_of`, LDA registrant/client IDs | Appearance count + link to `hearings-and-witnesses`. |
| 5 | `corporate-insider` | `person_id` / `sec_cik` | `corporate-family`, `nonprofit-527` | `director_of`, `officer_of`, `ten_percent_owner_of` | Note + link to `company-ownership-and-boards`. |
| 6 | `healthcare-provider` | `npi` | `corporate-family` (Open Payments manufacturers), `hospital-research` | CMS Open Payments `manufacturer_name` resolved to `org:*` | Note + link to `clinician-industry-payments`. |
| 7 | `corporate-family` | `org:*` / `uei` / `cik` | `pac-committee`, `federal-agency`, `court-case`, `federal-rule`, `corporate-insider`, `lobbyist-witness`, parent/child `corporate-family` | `ultimate_parent`, `connected_organization`, `director_of`, `officer_of`, `ten_percent_owner_of`, `testified_representing`, OIRA meetings | Plain-language empty note + SAM/SEC identifiers. |
| 8 | `nonprofit-527` | `ein` / `org:*` | `corporate-insider`, `pac-committee`, `corporate-family` | IRS 990 / 8872 EIN crosswalk & officers | Note + link to `campaign-committees-and-groups`. |
| 9 | `pac-committee` | `fec_committee_id` / `org:*` | `corporate-family`, `member-of-congress`, connected `pac-committee` (JFC) | `connected_organization`, `principal_campaign_committee`, JFC links | Note + link to `campaign-committees-and-groups`. |
| 10 | `hospital-research` | `ccn` / `ror_id` / `ipeds_unitid` | `corporate-family` (Open Payments firms), `place-district`, `federal-agency` | Teaching-hospital Open Payments + CMS cost report location | Note + link to `medicare-medicaid-drugs`. |
| 11 | `federal-agency` | `agency_anchor` / `fr_id` | Predecessor/successor `federal-agency`, `federal-rule`, `executive-order`, `lobbyist-witness`, `atlas-concept` (validated) | `agencySuccessors`, OIRA rules, `former_official_of`, verified `atlas.exact` | Note + link to `agency-history` or `federal-rulemaking`. |
| 12 | `foreign-principal` | `fara_principal` / `country` | `lobbyist-witness` (registrants), `corporate-family` | DOJ FARA registrant crosswalk | Country summary + link to `foreign-agent-registrations`. |
| 13 | `congressional-committee` | `system_code` / `org:*` | `member-of-congress`, `hearing-video`, `bill-diff`, `lobbyist-witness` | `committee_member_of`, hearing events, referred bills | Note + link to `hearings-and-witnesses` or `house-office-spending`. |
| 14 | `popular-act` | `table3_key` / `name_key` | `usc-section`, `federal-rule`, `court-case`, `bill-diff` | U.S. Code Table 3 citations, cross-references | See-also labels + link to `popular-acts-and-us-code`. |
| 15 | `usc-section` | `usc_key` | `popular-act`, `federal-rule`, `court-case` | CFR authority citations, statutory editions | Citation range + link to `popular-acts-and-us-code`. |
| 16 | `bill-diff` | `bill_id` | `member-of-congress` (sponsor), `congressional-committee`, `atlas-concept` (validated), `executive-order` (SAP), policy-area Topic page | Sponsor `bioguide_id`, committee code, CRS `policy_area` & subjects | Note + link to `bill-version-changes`. |
| 17 | `federal-rule` | `rin` / `docket_id` | `federal-agency`, `executive-order`, `popular-act` / `usc-section`, `corporate-family` | `agency_id` validated in `data.agencies`, EO authority, meeting org crosswalk | Note + link to `federal-rulemaking`. |
| 18 | `executive-order` | `executive_order_number` | `federal-rule`, `federal-agency`, `bill-diff` | Federal Register citing rules, agency refs | Note + link to `executive-orders-and-statements`. |
| 19 | `court-case` | `docket_id` / `scdb_id` | **`court`**, `federal-judge`, `popular-act` / `usc-section`, `corporate-family` (litigants) | CourtListener court ID, FJC NIDs, statutory citations | Note + link to `supreme-court-cases` or `agency-court-challenges`. |
| 20 | `hearing-video` | `event_id` | `congressional-committee`, `member-of-congress`, `lobbyist-witness`, `corporate-family` | `committee_code`, witness roster matched to graph | Metadata + link to `hearings-and-witnesses`. |
| 21 | `atlas-concept` | `atlas_concept_id` / exact label | Related `atlas-concept`, parent policy-area Topic (`#/topic/<slug>`), `bill-diff`, `federal-rule`, `federal-agency` | `atlasRelations` (`3,629` edges), matched bills/rules | Note + link to `policy-topic-vocabularies`. |
| 22 | `place-district` | `district_geoid` / `zip_code` | `member-of-congress`, `hospital-research`, `corporate-family` | District-to-member table, GSA leases, CMS hospitals | Note + link to `awards-and-leases`. |
| 23 | **`court`** *(Decided — #1)* | `org:*` (`org_kind === 'court'`) / court ID | `federal-judge` (seated/appointed judges), `court-case` (dockets/opinions) | `judge_of`, `appointed_to`, CourtListener court linkage | Note + link to `supreme-court-cases` or `agency-court-challenges`. |

### Implemented Linking Fixes on the 6 Previously Zero/Low-Link Dashboards (Part 4, E2)
1. `agency-court-challenges` (`loperBrightRiskExplorer.ts`): `court` cells link to `court` (`org:*`) and `judge` cells link to `federal-judge` (`person:*`), validated through `linkValidator.ts`.
2. `bankruptcy-filings` (`corporateDistressExplorer.ts`): `court` cells link to `court` and `judge` cells link to `federal-judge`; all 85 CourtListener bankruptcy court codes (including `innb` -> `Bankr. N.D. Indiana`) display as readable court names in `formatCourtName`.
3. `fcc-filings` (`telecomIndependentExplorer.ts`): `filer` cells link to matching organization profiles via `ExplorerEntityLookup`; minor words (`and`, `of`, `the`, `for`, `in`, `on`, `to`) are lowercased inside bureau and filer names (e.g., `Office of Economics and Analytics`).
4. `medicare-medicaid-drugs` (`healthcareExplorer.ts`): `manufacturer` cells link to `corporate-family` profiles when matched (plain text otherwise; zero `Search for ...` button text inside cells). All-manufacturer Part D total rows (`Overall`) are split onto their own tab (`Medicare Part D (all manufacturers)`) and labeled `All manufacturers combined`, keeping every source row without repeating Eliquis on the default per-manufacturer view.
5. `official-financial-disclosures` (`threeBranchTradingExplorer.ts`): `Senator` and `Representative` cells link to `member-of-congress` profiles when matched, with official filing links moved to the `asset` column so member names open profiles directly.
6. `lobbying-and-outside-spending` (`moneyInfluenceExplorer.ts`): `Policy issue` cells link directly to their official CRS topic page (`#/topic/<slug>`, e.g., `Taxation` -> `#/topic/taxation`), keeping `FEC outside spenders` linked to `pac-committee`.

### Profile & Topic Back-Linking (Part 4, E3–E5)
- **IA-13a (`SCRIPT`):** Every non-404 profile renders an **Appears in** section listing each dashboard containing its loaded records with exact row counts and filtered links (`#/dashboard/<slug>?q=<record>`), plus linked **Policy topics** (`#/topic/<slug>`), plus 2–3 record-specific next questions.
- **IA-13b (`SCRIPT`):** Every generated CRS topic page links its top committees (`congressional-committee`), bill sponsors (`member-of-congress`), touching agencies (`federal-agency`), and recent bills (`bill-diff`), and links each related dashboard filtered to that topic (`#/dashboard/<slug>?q=<topic>`).
- **IA-13c (`SCRIPT`):** The `hospital-research` record type uses the plain label **`Universities, hospitals and research centers`** across breadcrumbs, labels, and indexes.
- **IA-13d (`SCRIPT`):** `scripts/check-ia.ts` / `scripts/checkIaPart3.ts` verifies that every one of the 26 dashboards has at least 1 record link in its first 10 rows, crawls at least 200 internal links with 0 HTTP 404 / `notFound` responses, and checks 10 sampled profiles for both **Appears in** and 2–3 next questions.

---

## (F) Dead-Link Prevention & HTTP 404 Handling

**IA-14 (`SCRIPT`):** Every server builder constructing `{ kind: 'archetype', archetype, key }` MUST pass the candidate through a central validator (`src/server/dossiers/linkValidator.ts`, proposed) backed by `getMultiCatalogData()` **before** returning the destination:
- `federal-agency`: key must match an anchor/FR ID in `data.agencies` (`472`), or an `org:*` in `data.agencyByOrg` (`442`). If the `org:*` has `org_kind === 'congressional_committee'` (e.g., `org:a4b26a25055d4407`), **reroute** to `congressional-committee`; if raw unknown acronym (`DO`, `OAR`), emit plain text.
- `atlas-concept`: key must exist in `data.atlas.exact` (`34,543`). Raw LDA issue labels (`Trade`, `Budget and appropriations`) emit plain text or a `search` button unless mapped via an explicit alias.
- `congressional-committee`: key must exist in `data.committees.lookup` or `data.committeeOrgIdByCode`.
- `corporate-family` / `court` / `pac-committee`: key must exist in `data.orgMetaById` and its `org_kind` MUST match the target route class (Section I).
- All remaining archetypes validate against their lookup table or return `undefined` (plain text).

**IA-15 (`SCRIPT` — Decided #7):**
1. **Server (`src/server/routes/entityRoutes.ts`):** `GET /api/entities/:archetype/:key` MUST return **HTTP 404** (not HTTP 200) with JSON `{ notFound: true, ... }` when a record is missing or invalid.
2. **Client (`src/hooks/useArchetypeDossier.ts` + `src/components/LiveArchetypeView.tsx`):** When the API returns **HTTP 404** (`ApiError` with `status === 404` / `kind === 'not-found'`), the profile page MUST render **`<NotFoundView />` with NO Retry / Try again button** — **never** the generic error view (`<ProfileStatusBlock />`).
   - *Current code gap to fix during implementation:* `src/utils/api.ts:53-59` throws `ApiError({ kind: 'not-found', retryable: false, status: 404 })`, `useArchetypeDossier.ts:139-145` stores it in `state.error` instead of setting `dossier.notFound`, and `LiveArchetypeView.tsx:299` only renders `<NotFoundView />` when `dossier && dossier.notFound` is truthy. Both server and client must be updated together.

**IA-16 (`SCRIPT`):** `scripts/check-ia.ts` crawls all core routes plus a deterministic sample of ≥ 70 outgoing internal `#/entity/`, `#/dashboard/`, and `#/topic/` links from live responses and fails if **any** returns HTTP 404 or `notFound: true`. Target: **0 dead links**.

---

## (G) One Name Per Thing (Single Source of Truth)

**IA-17 (`SCRIPT`):** Every dashboard, topic, group, and record class MUST have **one** canonical record from which page `<h1>`, header/menu label, breadcrumb crumb, search result title, `<title>`, and URL slug are all derived:
- Dashboards & 7 groups: `src/data/dashboardDirectory.ts` (`id`/`slug`, `group`, `title`, `shortLabel`, `kicker`, `cardSummary`, `tabs`, `relatedDashboardIds`, `relatedPolicyAreas`, `searchKeywords`).
- Topics: **generated dynamically from `congress_bills.policy_area` + `refspec.atlas-concepts` (`urn:ref:atlas-resource-scheme:crs-policy-areas`)** — **`TOPIC_LENSES` in `src/data/insightsAndTopics.ts` is removed** (Decided #4).
- Record types/classes (singular, plural, URL slug — all **23** including `court`): `src/data/recordTypeLabels.ts` + `src/data/archetypeRegistry.ts`.

**IA-18 (`SCRIPT`):** For every dashboard and generated topic page, `document.title` MUST equal `<canonical title> · CivicLedger`, the rendered `<h1>` MUST equal `<canonical title>`, and the final breadcrumb item MUST equal `<canonical title>`. Verified by `scripts/check-ia.ts`.

**IA-19 (`REVIEW`):** Do not use internal task IDs (`P3-07`, `S11`, `T14`), internal model names (`archetype`, `engine`, `lens`), or mismatched acronyms (`fara` on a non-FARA page, `recusal` without recusal rulings) in any reader-facing label, title, breadcrumb, or URL.

---

## (H) Readable URL Slugs (Greenfield — No Legacy Redirects)

**IA-20 (`SCRIPT`):** Because the site is greenfield with no external links to protect (**Decided #6**), all links and `buildAppRouteHash()` emit canonical readable slugs (`#/dashboard/<slug>`, `#/topic/<slug>`) with **no redirect layer** for old `insight-*`, `topic-*`, or `corporate-family/<court>` addresses (unrecognized URLs render `<NotFoundView />` with no Retry). Slugs MUST use plain words with **no form numbers or agency jargon** (`LD-203`, `OIRA`, `527`, `8872`, `SCDB`, `EFD`), though widely known acronyms (`FEC`, `SEC`, `IRS`, `FCC`, `GAO`) may stay. No dashboard or topic slug may collide with reserved route words (`dashboards`, `dashboard`, `topics`, `topic`, `activity`, `search`, `entity`, `entities`, `api`, `home`, `not-found`, `explore-dashboards`, `recent-activity`).

**Route-word & slug collision check (verified 2026-12-21):** **0 collisions** between all **26** merged dashboard slugs (Section C), all **32** generated CRS policy-area slugs (Section J), and all `13` reserved route words (`federal-budget` ≠ `economics-and-public-finance`, `policy-topic-vocabularies` ≠ `topic`/`topics`, `sec-corporate-reports` and `bankruptcy-filings` are unique).

---

## (I) Record-Class Disambiguation Rules & Measured Impact

Measured across **all 916,396 rows** of `spicyentities.organization_crosswalk` (`data.orgMetaById`). Every rule uses **structured catalog fields**, **never** regex matches on `canonicalName` (**64** non-court orgs contain court terms like `TEP FLINT BANKRUPTCY COURT LLC`).

**IA-21 (`SCRIPT`):** Record class routing (`src/server/dossiers/registry.ts` + `src/server/graph/graphSearch.ts` + `src/server/explorers/`) MUST classify every `org:*` entity strictly in the precedence order below (**Decisions #1 and #5 applied**).

| Precedence | Rule (structured data fields) | Target record class | Records in `orgMetaById` moved from `corporate-family` | In graph (`edgeCount > 0`) | Example |
|---:|---|---|---:|---:|---|
| 1 | `org_kind === 'court'` | **`court`** *(new archetype #23 — Decided #1)* | **243** | **115** | `Supreme Court of the United States` (`org:6c6ab6a741ef4ab8`), `District Court, N.D. Illinois` (`org:03fcc9e80666f237`) |
| 2 | `org_kind === 'federal_agency'` (via `data.agencyByOrg` or direct `orgMetaById` match) | **`federal-agency`** | **2** unmapped (`442` already mapped; `444` total) | **279** | `CISA`, `Marine Minerals Administration` (`MMA`) |
| 3 | `org_kind === 'congressional_committee'` (or present in `data.committeeOrgIdByCode`) | **`congressional-committee`** | **240** in crosswalk (+ `577` committee codes outside crosswalk) | **234** | `Energy and Commerce Committee` (`org:a4b26a25055d4407`, `hsif00`) |
| 4 | `org_kind === 'political_committee'` or `'fec_noncommittee_filer'` | **`pac-committee`** | **90,085** (`87,730` + `2,355`) | **51,820** | FEC committees & non-committee filers |
| 5 | `org_kind === 'irs_exempt_organization'` | **`nonprofit-527`** | **6,698** | **1** | IRS 990 / 527 exempt organizations |
| 6 | `org_kind` in `{ 'postsecondary_institution', 'postsecondary_system', 'education_organization', 'healthcare_organization' }` *(Decided — D)* | **`hospital-research`** | **10,183** (`8,143` + `714` + `1,325` + `1`) | **629** | Universities, colleges, education orgs |
| 7 | `org_kind` in `{ 'federal_agency_unit', 'federal_agency_registration', 'federal_government_registration' }` *(Decided #5)* | **`federal-agency`** *only when linked to a known agency in `data.agencies`*; otherwise **`corporate-family`** labeled **`"Federal office"`** | **488** (`36` + `28` + `424`) | **23** | `National Institutes of Health`, `Veterans Health Administration`, `F4E32R 509 MWRS MWRO` |
| 8 | `org_kind` in `{ 'sec_registrant', 'fdic_insured_institution', 'sam_registrant' }` | **`corporate-family`** (`SEC issuer`, `FDIC bank`, or **`SAM.gov registrant`**) | **0 moved** (**808,015** rows: `14,674` SEC + `2,632` FDIC + `790,709` SAM) | **15,336** | `Eli Lilly and Company`, `TEP FLINT BANKRUPTCY COURT LLC` |

**Total check:** `243 + 444 + 240 + 90,085 + 6,698 + 10,183 + 488 + 808,015 = 916,396` (100% of `orgMetaById`, zero uncategorized rows!).

**IA-22 (`SCRIPT`):** Because **`spicyentities.organization_crosswalk` has NO structured field distinguishing state/local governments from private SAM.gov registrants**, **all `790,709` `sam_registrant` rows MUST be labeled `"SAM.gov registrant"`** — **never** classified by name regex (consistent with **IA-21**), never `"State or local government registrant"`, never `"Federal agency"`, and never `"Company"`.
- *Structured-field check (measured 2026-12-21, `organization_crosswalk.parquet` `seed-v67-37f6048f37d4`, 19 columns):* across all `790,709` `sam_registrant` rows, `agency_code` = `0`, `sec_cik` = `0`, `fec_committee_id` = `0`, `lda_*` = `0`, `parent_org_id` = `0`, `ein` = `2,912`, `uei` = `790,709`, and `state` = `765,576` (location state only).

---

## (J) Dynamic Topics (CRS Policy Areas) & Search Routing

**Decisions #3 and #4 applied in spec:** **`TOPIC_LENSES` is removed.** The `#/topics` index and `#/topic/<slug>` pages are **generated dynamically** from:
1. **`urn:ref:atlas-resource-scheme:crs-policy-areas`** in `refspec.atlas-concepts` (**`32`** official concepts, `100%` matched in `congress_bills.policy_area`).
2. **`congress_bills.policy_area`** (`spicy-regs` `bddaec5c3b30`: **`423,230`** total bills; **`173,906`** have a non-blank `policy_area`, **`249,324`** are blank — mostly pre-108th Congress + `574` in 119th Congress).
3. **Finer terms & other vocabularies linked *inside* each policy-area page:** `crs-legislative-subject-terms` (**`1,043`** concepts; `bill_subjects` has `218,009` rows) plus the remaining `28` `refspec` vocabularies (`30` schemes / `34,543` concepts total — including `usc-popular-names`: `13,022`, `cfr-subject-index`: `8,424`, `treasury-account-symbol-structure`: `3,581`, `courtlistener-jurisdictions`: `3,359`, `federal-register-api-topics`: `1,044`, `federal-register-thesaurus-2025`: `705`, `lda-general-issue-codes`: `79`, `gao-topics`: `31`, `omb-a11-budget-codes`: `144`).

### Folding the 4 Old Hand-Written Topics Into Generated Policy Areas

| Removed `TOPIC_LENSES` entry | New generated CRS policy-area page | Bills | Cross-linked related policy areas |
|---|---|---:|---|
| `Health care` (`topic-healthcare`) | **`Health`** (`#/topic/health`) | **19,250** | — |
| `Energy and clean grid` (`topic-energy`) | **`Energy`** (`#/topic/energy`) | **4,479** | `Public Lands and Natural Resources` (`7,999`) |
| `Environment and clean water` (`topic-environment`) | **`Environmental Protection`** (`#/topic/environmental-protection`) | **4,065** | `Water Resources Development` (`1,587`), `Public Lands and Natural Resources` (`7,999`) |
| `Federal budget and spending` (`topic-budget`) | **`Economics and Public Finance`** (`#/topic/economics-and-public-finance`) | **2,401** | `Taxation` (`13,173`) |

### Complete Measured Count of All 34 `congress_bills.policy_area` Values

Measured across **all `423,230` rows** of `congress_bills` (`spicy-regs` `bddaec5c3b30`) and **all `34,543` rows** of `refspec.atlas-concepts` (`refspec` `f6d9eed5d678`).

| # | Policy area (`congress_bills.policy_area`) | Bills | Congresses | In `crs-policy-areas`? | Other `refspec` vocabularies with exact label match |
|---:|---|---:|---|---|---|
| 1 | `Health` | **19,250** | 105, 108–119 | Yes | `federal-register-api-topics`, `federal-register-thesaurus-2025`, `omb-a11-budget-codes` |
| 2 | `Taxation` | **13,173** | 108–119 | Yes | — |
| 3 | `Armed Forces and National Security` | **12,951** | 108–119 | Yes | — |
| 4 | `International Affairs` | **11,722** | 101, 105, 108–119 | Yes | `gao-topics`, `omb-a11-budget-codes` |
| 5 | `Government Operations and Politics` | **10,804** | 103, 108–119 | Yes | — |
| 6 | `Crime and Law Enforcement` | **8,696** | 107–119 | Yes | — |
| 7 | `Public Lands and Natural Resources` | **7,999** | 104, 108–119 | Yes | — |
| 8 | `Foreign Trade and International Finance` | **7,605** | 108–119 | Yes | — |
| 9 | `Education` | **7,485** | 108–119 | Yes | `cfr-subject-index`, `ecfr-cfr-structure`, `federal-register-api-topics`, `federal-register-thesaurus-2025`, `gao-topics`, `lda-general-issue-codes`, `nature-of-suit` |
| 10 | `Congress` | **7,247** | 102–104, 108–119 | Yes | — |
| 11 | `Transportation and Public Works` | **6,050** | 108–119 | Yes | — |
| 12 | `Finance and Financial Sector` | **5,608** | 105, 108–119 | Yes | — |
| 13 | `Immigration` | **4,518** | 108–119 | Yes | `federal-register-api-topics`, `federal-register-thesaurus-2025`, `lda-general-issue-codes` |
| 14 | `Commerce` | **4,516** | 105, 108–119 | Yes | `nature-of-suit` |
| 15 | `Energy` | **4,479** | 108–119 | Yes | `ecfr-cfr-structure`, `federal-register-api-topics`, `federal-register-thesaurus-2025`, `gao-topics`, `omb-a11-budget-codes` |
| 16 | `Commemorations` *(historical/retired)* | **4,172** | 105, 107–110 | **No** *(0 atlas hits)* | — *(Decided A: searchable, no topic page)* |
| 17 | `Labor and Employment` | **4,097** | 108–119 | Yes | — |
| 18 | `Agriculture and Food` | **4,070** | 108–119 | Yes | `gao-topics` |
| 19 | `Environmental Protection` | **4,065** | 108–119 | Yes | `federal-register-api-topics`, `federal-register-thesaurus-2025` |
| 20 | `Science, Technology, Communications` | **4,001** | 108–119 | Yes | — |
| 21 | `Economics and Public Finance` | **2,401** | 108–119 | Yes | — |
| 22 | `Emergency Management` | **2,277** | 108–119 | Yes | — |
| 23 | `Housing and Community Development` | **2,236** | 105, 108–119 | Yes | — |
| 24 | `Social Welfare` | **2,186** | 108–119 | Yes | — |
| 25 | `Native Americans` | **2,140** | 108–119 | Yes | — |
| 26 | `Law` | **1,877** | 108–119 | Yes | `federal-register-api-topics` |
| 27 | `Civil Rights and Liberties, Minority Issues` | **1,803** | 108–119 | Yes | — |
| 28 | `Water Resources Development` | **1,587** | 108–119 | Yes | — |
| 29 | `Families` | **1,160** | 108–119 | Yes | — |
| 30 | `Sports and Recreation` | **1,076** | 108–119 | Yes | — |
| 31 | `Arts, Culture, Religion` | **869** | 108–119 | Yes | — |
| 32 | `Animals` | **855** | 108–119 | Yes | `federal-register-api-topics`, `federal-register-thesaurus-2025`, `lda-general-issue-codes` |
| 33 | `Private Legislation` *(non-scheme)* | **831** | 108–113, 117–118 | **No** *(in `crs-legislative-subject-terms`)* | `crs-legislative-subject-terms` *(Decided A: searchable, no topic page)* |
| 34 | `Social Sciences and History` | **100** | 109–118 | Yes | — |

**Sum check:** `173,906` labeled bills across `34` values (`168,903` in the `32` official `crs-policy-areas` + `5,003` in the `2` historical/non-scheme labels) + `249,324` blank = **`423,230`** total bills.

### Empty-Section Topic Page Behavior *(Decision C)*
There is **no special low-record layout** or arbitrary bill-count threshold. Every generated policy-area page uses the exact same Section 0 template:
- **Hide any section with no rows** (committees, sponsors, agencies, lobbying, related dashboards) and display **one plain-language line saying what is missing** in the current release — **never** empty table skeletons, fabricated placeholder cards, or forced dashboard links.
- **Still lead with Section 0:** plain-English summary, exact bill count, Congress span, trend chart, and source/release date (e.g., *"100 bills in Congresses 109–118; no bills in the 119th Congress in this release"*), followed by **2–3 real next-question links** (`0.3`).
- **Keep researcher evidence one click down (`0.4`):** Full bill rows, co-occurring `crs-legislative-subject-terms`, exact-matching `refspec` terms, exports, and IDs sit inside **`Show the data`**.

### Search Results Routing

| Reader intent | Best destination | Order on Search Results page |
|---|---|---|
| **Specific named entity or ID** (e.g., `EPA`, `hr815-118`, `Eli Lilly`) | **Record profile** (`#/entity/...`) | 1. Exact/top Record profile matches → 2. Related CRS Policy Area → 3. Relevant Dashboards. |
| **Broad policy area** (e.g., `health`, `energy`, `taxation`, `immigration`) | **Generated Topic page** (`#/topic/<slug>`) | 1. Matching Policy-area Topic(s) → 2. Relevant Dashboards → 3. Matching Records. |
| **Analytical / aggregate question** (e.g., `lobbying spending`, `bill changes`, `GAO audits`) | **Dashboard** (`#/dashboard/<slug>`) | 1. Matching Dashboard(s) → 2. Matching Topic → 3. Individual Records. |
| **Relationship question** (e.g., `A and B`, `connected to`) | **Connection tracer** *(inline tool)* | Inline **"Check how two names connect"** button at the top of `#/search` (`SearchResultsView.tsx:183`); on in-graph profiles, **"Open connection tracer"** (`#dossier-connection-tracer`, `LiveArchetypeView.tsx:131-159`). |

**IA-23 (`REVIEW`):** Search results follow the intent-based section order above.  
**IA-24 (`SCRIPT`):** Every active Topic page MUST link back to `#/topics` and expose ≥ 1 verified bill/term/profile link (showing the low-record state honestly when rules/dashboards are empty); every Dashboard MUST link to ≥ 1 related dashboard and (when applicable) a matching policy-area Topic page. Verified by `scripts/check-ia.ts`.  
**IA-25 (`SCRIPT`):** Search results (`src/components/SearchResultsView.tsx`) MUST deduplicate records resolving to the same canonical ID and MUST label each result with its corrected record class (Section I — e.g., `Court`, `Federal office`, `SAM.gov registrant`).

---

## (K) Enforcement (`check:ia`, 390/1280 Matrix & CSV Audit Columns)

**IA-26 (`SCRIPT`):** Add `scripts/check-ia.ts` (wired as `"check:ia": "tsx scripts/check-ia.ts"` in `package.json`) covering **all `SCRIPT` rules (including Section 0 rules `0.1`, `0.2`, and `0.3`)** at **`390×844` (phone)** and **`1280×800` (desktop)** against the production `dist/` build:
- **0.1 — No table-first screens:** On every sampled page (Home, Dashboards index, Topics index, generated Topic pages, all **26** merged Dashboards, sampled Record profiles, Activity, Search), a plain-English summary + chart or highlighted figures precedes any `<table>`, and total visible `<table>` area inside the initial viewport (`y: 0..viewportHeight`) is **`< 35%`** of the main content viewport at both `390×844` and `1280×800`.
- **0.2 — Search box everywhere & explained results:** Every page renders a reachable search box (`role="search"` / `input[type="search"]`), and every sampled search result includes a plain-language match reason and notable fact line.
- **0.3 — 2–3 next-question links:** Every sampled content page (Home, Topics, Dashboards, Record profiles, Activity) renders **2 to 3** distinct next-question `<a href>` links, and every target resolves cleanly (HTTP 200, `notFound !== true`).
1. All **26** merged dashboards assigned to exactly **1** of the **7** Option B groups; no group > **6** dashboards (`IA-04`).
2. All **26** dashboards, all **32** active CRS policy-area topics (via `#/topics`), Recent activity, and Search reachable in ≤ 3 clicks from `#/` via standard `<a href>` links (`IA-01`, `IA-03`, `IA-09`).
3. Zero hand-kept `TOPIC_LENSES` list; Topics index matches the live `crs-policy-areas` scheme (`32` entries) (`IA-17`, `IA-24`).
4. Unique plain-English slugs with no form numbers or agency jargon (`ld203`, `8872`, `527`, `oira`, `scdb`, `efd`), zero reserved-route-word collisions, and matching `<h1>` / `<title>` / final breadcrumb (`IA-17`, `IA-18`, `IA-20`).
5. Breadcrumb landmark (`nav[aria-label="Breadcrumb"]`) present on every non-home route; `aria-current="page"` accurate on Header and Breadcrumb at both `390px` and `1280px` (`IA-07`, `IA-08`).
6. Page 1 of every one of the **26** merged dashboard explorers emits ≥ 1 profile link where the dataset names indexed records (`IA-11`).
7. Dead-link crawl: ≥ 70 sampled internal `#/entity/`, `#/dashboard/`, `#/topic/` links return HTTP 200 and `notFound !== true` (`IA-14`, `IA-15`, `IA-16`).
8. `GET /api/entities/:archetype/:key` returns **HTTP 404** for unknown or wrong-class keys, **and** opening that URL renders `<NotFoundView />` with **no Retry / Try again button** (`IA-15`).
9. Record-class checks: `org:6c6ab6a741ef4ab8` (Supreme Court) = `court`; `org:a4b26a25055d4407` (Energy & Commerce) = `congressional-committee`; unlinked federal sub-offices labeled `"Federal office"`; `org:0a84630e62b97cf8` (Tep Flint Bankruptcy Court LLC) = `corporate-family` labeled `"SAM.gov registrant"` (`IA-21`, `IA-22`).

**Failure criteria:** `check:ia` exits non-zero (`exit 1`) on **any** single failure — zero warnings-as-pass.

### How Each IA Rule Is Checked at `390×844` and `1280×800`

| Rule | Mode | How checked at `390×844` (phone) | How checked at `1280×800` (desktop) |
|---|---|---|---|
| **0.1** | `SCRIPT` | Verify summary + chart/figures precede any `<table>` and visible `<table>` area in `y: 0..844` is `< 35%` of main content viewport across all sampled pages. | Same DOM-order and above-the-fold `<table>` area `< 35%` check across `y: 0..800`. |
| **0.2** | `SCRIPT` | Verify search input is directly reachable on every page and sampled search results each show match reason + notable line without overflow. | Verify visible search box on every page and sampled search results each show match reason + notable line. |
| **0.3** | `SCRIPT` | Verify every content page renders **2–3** visible next-question `<a href>` links and every link resolves (HTTP 200, `notFound !== true`). | Same count (**2–3**) and live-resolution check on desktop. |
| **0.4** | `REVIEW` | Confirm filters, full tables, CSV exports, source tables, and IDs sit behind `Show the data` (or equivalent) and expand cleanly on mobile. | Confirm researcher controls stay complete one click down without cluttering the opening insight view. |
| **0.5** | `REVIEW` | Spot-check computed insight sentences, trend figures, and dates against live source payloads (no invented claims; source + date visible). | Same factual accuracy and source + date attribution check on desktop. |
| **IA-01** | `SCRIPT` | Rendered link-graph BFS from `#/` confirms Q1–Q10 ≤ 3 taps with no hidden toggles. | Same BFS over rendered `<a href>` graph from `#/` confirms Q1–Q10 ≤ 3 clicks. |
| **IA-02** | `SCRIPT` | Load each page type at 390px; verify required outgoing links are visible (not `display: none`). | Load each page type at 1280px; verify required outgoing links exist in the rendered DOM. |
| **IA-03** | `SCRIPT` | Verify all 32 active topics and all 26 dashboards are reachable in ≤ 3 `<a href>` hops from `#/`. | Same `<a href>` reachability check from `#/`. |
| **IA-04** | `SCRIPT` | Data check on `dashboardDirectory.ts` (7 groups, max 6, total 26) + confirm `#/dashboards` renders counts with no overflow. | Data check + confirm `#/dashboards` shows every dashboard once under its group. |
| **IA-05** | `REVIEW` | Confirm visible mobile title/tabs match queried datasets (no false `FARA`/jargon). | Confirm visible desktop title/tabs and slug match queried datasets. |
| **IA-06** | `SCRIPT` | Header layout: 2 compact rows, `scrollWidth <= 390`, ≤ 5 primary internal links, every link `min-h-11` (`≥ 44px`). | Header layout: 1 row, `scrollWidth <= 1280`, ≤ 5 primary internal links + ext utility links. |
| **IA-07** | `SCRIPT` | Assert exact `aria-current="page"` link in header across all route types including `#/topics`, `#/topic/*`, `#/entity/*`, and Not Found. | Same exact `aria-current="page"` assertion across all route types. |
| **IA-08** | `SCRIPT` | Verify `nav[aria-label="Breadcrumb"]` above `<h1>` on every non-home route; ancestors unclipped, final item `aria-current="page"` plain text, `scrollWidth <= 390`. | Same landmark, hierarchy, and `aria-current="page"` check with `scrollWidth <= 1280`. |
| **IA-09** | `SCRIPT` | Confirm footer internal links (Home, Dashboards, Topics, Activity, Search) are visible and `≥ 44px` tall. | Confirm all footer internal links are visible and resolve cleanly. |
| **IA-10** | `REVIEW` | Spot-check contextual Back button + persistent breadcrumb both visible on search→profile without overflowing 390px. | Spot-check contextual Back button sits beside/below breadcrumb without replacing it. |
| **IA-11** | `SCRIPT` | API check on page 1 of all 26 merged explorers + confirm profile `<a href="#/entity/...">` anchors render visibly in mobile view. | API check on page 1 of all 26 explorers + confirm profile anchors render inside desktop rows. |
| **IA-12** | `SCRIPT` | Verify unindexed references render plain text or `Search` button (never broken `#/entity/...` anchor) on 390px. | Same check across desktop rows + unit tests on `linkValidator.ts`. |
| **IA-13** | `REVIEW` | Spot-check sampled profiles across all 23 types (incl. `court`) for visible links and empty fallback. | Same spot-check on desktop table/relationship layout. |
| **IA-14** | `SCRIPT` | Server-side check via `linkValidator.ts` (viewport-independent); confirmed by live crawl in `IA-16`. | Same server-side validator check (viewport-independent). |
| **IA-15** | `SCRIPT` | Navigate to unknown `#/entity/...` returning HTTP 404; assert `<NotFoundView />`, `0` Retry buttons, `<h1>` visible, `scrollWidth <= 390`. | Same HTTP 404 assertion + browser `<NotFoundView />` check with `0` Retry buttons. |
| **IA-16** | `SCRIPT` | Click/fetch ≥ 70 sampled outgoing internal links; verify HTTP 200 and `notFound !== true`. | Same ≥ 70 link crawl (API + rendered DOM check). |
| **IA-17** | `SCRIPT` | Static single-source-of-truth check + confirm `TOPIC_LENSES` is removed (viewport-independent). | Same static check (viewport-independent). |
| **IA-18** | `SCRIPT` | On every dashboard and topic, assert `document.title === "<title> · CivicLedger"`, `<h1> === <title>`, final breadcrumb `=== <title>`. | Same exact equality check. |
| **IA-19** | `REVIEW` | Scan mobile copy, headers, tabs, and breadcrumbs for banned internal IDs/jargon. | Same review across desktop copy, titles, tabs, breadcrumbs, and URLs. |
| **IA-20** | `SCRIPT` | Static slug uniqueness, banned-jargon, and route-collision check; verify old unmapped `insight-*` URLs render `<NotFoundView />` (after Part 2 removes legacy mappings). | Same static check + browser verification. |
| **IA-21** | `SCRIPT` | Server precedence check + load Supreme Court (`court`), Energy & Commerce (`congressional-committee`), and an unlinked sub-office (`"Federal office"`) at 390px. | Same data check + verify corrected class badge renders cleanly at 1280px. |
| **IA-22** | `SCRIPT` | Assert `sam_registrant` rows render `"SAM.gov registrant"` badge with no overflow at 390px. | Same label assertion on desktop profile header and search results. |
| **IA-23** | `REVIEW` | Inspect Search Results section order at 390px for 4 sample queries (entity, policy area, dashboard, relationship). | Same inspection at 1280px confirming ordering and tracer button. |
| **IA-24** | `SCRIPT` | Load `#/topics`, sample active policy areas (incl. `Social Sciences and History`), and all 26 dashboards at 390px; verify required links + honest empty-section lines. | Same assertions at 1280px. |
| **IA-25** | `SCRIPT` | Search `Supreme Court` and `EPA` at 390px; assert zero duplicate canonical IDs and corrected class badges without overflow. | Same dedup and badge assertions at 1280px. |
| **IA-26** | `SCRIPT` | Runs all `SCRIPT` checks inside `npm run check:ia` with `390×844` against `dist/` and exits `1` on any failure. | Runs all `SCRIPT` checks inside `npm run check:ia` with `1280×800` against `dist/` and exits `1` on any failure. |
| **IA-27** | `SCRIPT` | CSV schema check (`ia_status`, `ia_reviewed`, `ia_notes`, byte-preserved cols 1–23, no trailing blank line). | Same CSV schema check. |

**IA-27 (`SCRIPT`):** Once IA implementation begins, extend `docs/DAG_COMPLIANCE_INVENTORY.csv` with **3 new columns** (preserving columns 1–23 byte-for-byte, no trailing blank line): `ia_status` (`pass` | `fail` | `not_applicable`), `ia_reviewed` (`yes` | `no`), and `ia_notes`.

---

## Owner Decisions (All Decided — 2026-12-21)

| # | Decision | Status | Outcome |
|---|---|---|---|
| **1** | **Court record type** | **Decided** | Create **`court`** as the 23rd archetype (`#/entity/court/<orgId>`) for all `243` `org_kind === 'court'` orgs (`115` in graph). |
| **2** | **Dashboard grouping** | **Decided** | Use **7 groups (Option B)** — max **6** dashboards per group: `Budget & spending`, `Elections & lobbying`, `Companies & ownership`, `Ethics & disclosures`, `Congress & laws`, `Agencies, rules & health care`, `Courts & reference`. |
| **3** | **Dynamic Topics index** | **Decided** | Build `#/topics` and `#/topic/<slug>` dynamically from CRS policy areas (`congress_bills.policy_area` + `urn:ref:atlas-resource-scheme:crs-policy-areas`, `32` concepts), linking finer `crs-legislative-subject-terms` (`1,043`) and the other `28` `refspec` vocabularies inside each page. |
| **4** | **Retire hand-kept `TOPIC_LENSES`** | **Decided** | Fold `Health care` → `Health`, `Energy and clean grid` → `Energy`, `Environment and clean water` → `Environmental Protection`, and `Federal budget and spending` → `Economics and Public Finance`; **remove `TOPIC_LENSES`**. |
| **5** | **Federal sub-offices (`488` orgs)** | **Decided** | Promote to `federal-agency` **only** when linked to a known agency in `data.agencies`; otherwise label **`"Federal office"`** (never `"Company"`). |
| **6** | **Merge overlapping dashboards now; no legacy redirects** | **Decided** | Greenfield site: merge **30 → 26** dashboards (with Decision **B**) keeping **100%** of data rows (Section C) and skip permanent redirect work for old `insight-*` / `topic-*` / `corporate-family/<court>` URLs. |
| **7** | **Missing record HTTP status & UI** | **Decided** | Return **HTTP 404** from `GET /api/entities/:archetype/:key` and render **`<NotFoundView />` with no Retry button** on the client (never the error view). |
| **A** | **Topics index scope (`32` vs `34`)** | **Decided** | `#/topics` lists **only the 32 official CRS policy areas**. `Commemorations` (`4,172` bills) and `Private Legislation` (`831` bills) remain searchable with **no topic page**. |
| **B** | **Split SEC corporate reports from bankruptcy filings** | **Decided** | Split SEC corporate reports (`sec_filings`, `sec_reported_facts`) out of `bankruptcy-and-sec-reports` into `sec-corporate-reports` alongside `bankruptcy-filings` under **Companies & ownership** (**26 dashboards total**; Group 3 = `3`, max group size still `6`). |
| **C** | **Low-record topic page layout** | **Decided** | **No special low-record layout.** Hide any section with no rows and show a one-line plain-language note saying what is missing in the current release. |
| **D** | **Education & health organizations (`10,183` orgs)** | **Decided** | Move all `10,183` education and health organizations (the 4 `org_kind` values in Rule 6 of Section I: `postsecondary_institution`, `postsecondary_system`, `education_organization`, `healthcare_organization`) to **`hospital-research`** *(implemented in Part 2+, not Part 1)*. |
| **E** | **Home page topic strip** | **Decided** | Highlight the **6 policy areas with the most bills in the current Congress**, computed live from the data, plus an **`All 32 topics`** (`#/topics`) link. |

**Open items:** None. All decisions **#1–#7** and **A–E** are decided.
