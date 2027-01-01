# SpicyGov Information Architecture Standard (`CL-IA-1`)

**Status:** Adopted. The owner's **Core Concept (Section 0)** and all IA decisions **#1–#7 and A–E** were recorded on **2026-12-21** and are built: navigation, generated topics, the 30 dashboards, record classes, linking and HTTP 404 handling. Checks that are described here but not built say so.
**Scope:** Core product concept (**Section 0: `0.1`–`0.5`**, the test every other rule serves), navigation, site map, dashboard taxonomy (**30** dashboards in **7** groups), dynamic CRS policy-area Topics (**32 official CRS policy areas**, which replaced the hand-kept `TOPIC_LENSES`), URL design (greenfield, **no legacy redirects**), cross-linking, dead-link prevention, record-class disambiguation (`23` archetypes including `court`), naming consistency, and automated enforcement (`check:ia`).
**Rule format:** Every rule is numbered (`0.1`…`0.5` and `IA-01`…`IA-27`), testable, tagged **`SCRIPT`** or **`REVIEW`**, and names the file that implements it. `SCRIPT` means a check exists for at least part of the rule, on the pages and records that Section K lists; it does not mean every page is tested. `REVIEW` means a person has to look. The list at the top of each script is the authority on what is automated, and it can be ahead of the tags here.

**Order of precedence:** Section 0 is the owner's core concept. Where `docs/UX_DESIGN_STANDARD.md` or `docs/VISUAL_DESIGN_STANDARD.md` disagrees with it, Section 0 wins.

---

## Section 0 — The Core Concept *(The Test Every Other Rule Serves)*

> **In the owner's words:** A website search engine and dashboard that helps people find stuff **and** surfaces intuitive insights — for plain individuals who are curious, yet powerful enough to be useful to researchers and policy people — and **nobody wants to just look at tables of data**.

Every IA rule (`IA-01`…`IA-27`), page template, dashboard, topic page, and search view must pass these five tests:

| Rule | Mode | Requirement | Implementing surfaces & checks |
|---|---|---|---|
| **0.1** | `SCRIPT` | **Lead with insight, never a table.** Every page opens with what a curious person would want to know — plain sentences plus a chart or a few highlighted figures computed from real data — **before any table**. Tables are the evidence underneath, one click away, **never** the first thing on screen. On both `390×844` and `1280×800`, no page's first screen (`y: 0..viewportHeight`) may be mostly a table (`<table>` area must be `< 35%` of the main content viewport, and a summary + chart or highlighted figures must precede the first `<table>` in DOM/visual order). The paragraph that carries the finding is marked `data-lead-insight`; on a dashboard it is the computed headline, first and largest under the title, and the text below must not repeat it. | `src/components/*View.tsx`, `src/components/blocks/DashboardShell.tsx`, `src/components/TopicLensView.tsx`; enforced by `scripts/check-ia.ts` (**IA-26**). |
| **0.2** | `SCRIPT` | **Search is the front door.** Every page includes the search box (directly usable without digging into nested menus), and **every search result** states in one plain-English line **why it matched** and **what is notable about it** (from real record data, never boilerplate). The reason stands in the element marked `data-match-reason`. | `src/components/Header.tsx`, `src/components/SearchResultsView.tsx`, `src/server/publish/searchNames.ts`, `src/utils/siteSearch.ts`; the search box is enforced by `scripts/check-ia.ts` (**IA-26**). |
| **0.3** | `SCRIPT` | **Offer questions to go on with.** Every content page (Home, Topics, Dashboards, Record profiles, Recent activity) displays **2 or 3 plain-language questions as clickable links** (for example: *"Who lobbied on this?"*, *"Which agencies write rules in this area?"*) leading to **real, resolving internal pages** (HTTP 200, `notFound !== true`). Up to three more open as prompts for the reader's own AI app. The two kinds stay apart: a link always opens a page, a button always opens the prompt window. Offer only prompts that the published tables can answer. | `src/components/ui/NextQuestions.tsx`, topic/dashboard/dossier builders, `src/utils/aiQuestions.ts`; links enforced by `scripts/check-ia.ts` (**IA-26**). |
| **0.4** | `REVIEW` | **Power for researchers lives one layer down.** Filters, full sortable tables, CSV exports, source table names, and technical identifiers stay complete and intact — tucked behind **`Show the data`** and similar disclosure controls rather than crowding the opening view. | `src/components/blocks/DataTableBlock.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`, `src/components/TopicLensView.tsx`, `src/components/archetype/*`. |
| **0.5** | `REVIEW` | **Insights are computed by rule and cited.** Every insight sentence, trend, rank, and highlighted figure is computed deterministically from real data — **never invented or embellished** — and displays its **source dataset name and data/release date** alongside or directly beneath it. | `src/server/insights/*`, `src/server/crsTopicService.ts`, `src/server/dossiers/archetypes/*`, `src/components/ActionDestination.tsx` (`SourceLink`). |

### How Section 0 Applies First: Topic Pages (`#/topic/<slug>`)

There is one kind of topic page. It serves the 32 official CRS policy areas and every narrower subject that Congress, the Federal Register, GAO, or the Senate lobbying list names (`src/server/topicDirectory.ts`). It **must never open with, or contain, a glossary table of vocabulary terms**. In order:
1. **What changed lately** *(rule `0.1`)*: rules published in the past 12 months, rules open for comment, bills this Congress, and new laws, in a few sentences and up to four figures.
2. **Rules**: open for comment, latest, and by year. Rules are chosen by the subject tag on the rule, never by the agency that wrote it.
3. **Bills**: moving in Congress, became law, and by Congress.
4. **GAO**: advice still open, and the latest reports.
5. **Who is involved**: agencies (counted from the rules above), lobbying, committees, and sponsors.
6. **Narrower or related topics**, related dashboards, and **2 or 3 next questions** *(rule `0.3`)*.
7. **`Show the data`** *(rule `0.4`)*: longer lists of the same records.

A part with no records says in one line whether nothing was found, nothing was looked up, or the read failed. Known gaps (rules without a tag, new bills without subjects) are stated next to the list they affect. Links to a subject's old record address (`#/entity/atlas-concept/<name>`) open its topic page. Official terms that are not subjects, such as court case categories, keep a plain record page.

---

## Measured Baseline (Before Any IA Change)

This table is history: it records the site as it was before this standard, so it names files, dashboards and gaps that no longer exist. Every count below was measured against the live codebase and live DDK Parquet catalogs on **2026-12-21**. How each number was measured is noted inline.

| Observation | Measured count | How measured |
|---|---|---|
| Current dashboards | **30** across **8** `InsightPillar` buckets (`fiscal`: 3, `money`: 6, `ethics`: 5, `legislation`: 5, `rulemaking`: 4, `healthcare`: 2, `courts`: 2, `reference`: 3) | Read `DASHBOARD_DIRECTORY` in `src/data/dashboardDirectory.ts`. |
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

**IA-01 (`SCRIPT`):** Every core question below MUST have a shortest path of **≤ 3 clicks/steps from `#/`** without using `Show all` toggles or typing an internal ID. `scripts/check-ia.ts` follows the links it sees and measures the distance to every dashboard and topic. Walk the paths to records by hand.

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

**IA-02 (`REVIEW`):** Every page type MUST have exactly one declared parent, a plain-English purpose, and the required outgoing links listed below. Routes are defined in `src/utils/destinationModel.ts`. `scripts/check-ia.ts` checks only the breadcrumb, header, footer and next-question links from this table.

| Page type | Route pattern | Purpose | Parent | Required outgoing links |
|---|---|---|---|---|
| **Home** | `#/` | Search-first entry, then example dashboards, `Ask your own questions` (three starter questions, AI prompt, data tables, custom analysis), and the **6 policy areas with the most bills in the current Congress** plus **`All 32 topics`** (Decision E). Recent activity is on its own page, not on Home. | *(root)* | Topics index (`#/topics`) + top 6 current-Congress policy-area links, all 7 dashboard group links, featured dashboards (3), Recent activity (`#/activity`), Search (`#/search`), Footer sitemap links. |
| **Dashboards index** | `#/dashboards` | Complete directory of all **30 dashboards** organized into the **7 Option B groups** (max 6 per group) with group jump links. | Home | All 30 dashboards (each in exactly 1 primary group), Topics index (`#/topics`). |
| **Connections** | `#/entities`, `#/entities/<id>` | Look up an organization or person and follow the filings behind its connections. | Home | Entity search, connection paths and changes between releases. |
| **Topics index** | `#/topics` | Generated directory of **only the 32 official CRS policy areas** (replacing hand-kept `TOPIC_LENSES`), sorted by bill count or A–Z. `Commemorations` and `Private Legislation` remain searchable with **no topic page** (Decision A). | Home | Every generated policy-area topic page (`#/topic/<slug>`), Policy topic vocabularies dashboard (`#/dashboard/policy-topic-vocabularies`). |
| **Topic page** | `#/topic/<slug>` | One page for each policy area and each narrower subject: rules, bills, GAO reports, and the people and groups involved, as set out under Section 0. | Home → Topics (`#/topics`), search, or a subject link on a bill | Link back to All topics (`#/topics`); **2–3 next-question links** (`0.3`); links to narrower or related topics, committees, sponsors, agencies, and bills. |
| **Recent activity** | `#/activity` | Stream of recent filings, rules, orders, court dockets, and reports. | Home | Direct links to the underlying record profile (`entity/*`) or official source, plus the related dashboard. |
| **Dashboard** | `#/dashboard/<slug>` | Analytical overview + tabbed live explorer for one merged dataset family (all rows preserved). | Dashboards index → Group | Breadcrumb to Home / Dashboards / Group; ≥ 1 related dashboard; ≥ 1 related Topic page (when applicable); profile links on every row naming an indexed record (Section E). |
| **Record type** | `#/records/<class>` | Every record of one type: the newest 200, or the best connected for people and organizations, with a box that finds one by name or opens it by official number. The build makes each list from the type's own definition. Topics use the Topics index. Table browsing stays in the data catalog. | Home | Every record on the list, and the search for the rest. |
| **Record profile** | `#/entity/<class>/<key>` | Unified public record dossier across **23** archetypes (including new `court`). | Search results or originating Dashboard/Topic | Breadcrumb to Home / Record class / Name; links to every verified connected profile (Section E); ≥ 1 link to the relevant Dashboard for that record class. |
| **About** | `#/about` | What the site is, why it exists, what its data covers, who it is for, how to use it, and how to report a mistake. Two pages sit under it (`src/data/aboutPages.ts`): the AI guide at `#/about/use-ai`, and custom analysis and sister projects at `#/about/more-help`. Reached from the header and the footer. It links to the Sources index and does not repeat it. | Home | Sources index, the data catalog, the public code and its Issues page. |
| **Sources index** | `#/sources` | How far back each main public source goes, how recent it is, and which years are thin or missing, drawn as one map. The list is hand-kept in `src/data/sourceRegistry.ts`; every figure is counted from the records. | Home | Every source page (`#/source/<id>`). |
| **Source page** | `#/source/<id>` | One source: records held, newest record, counts per year, and known limits in plain words. Table names and the catalog's technical notes sit behind **`Show the data`**. Reached from the Sources index and from **Source datasets** on dashboards. | Home → Sources (`#/sources`) | The dashboards built on it, the Sources index, the official site. |
| **Search results** | `#/search?q=<term>` | Ranked federated results across records, CRS policy-area topics, and dashboards with type filters + inline connection tracer toggle. | Home | Matching Topics, matching Dashboards, matching Record profiles, inline **"Check how two names connect"** button. |
| **Not found** | any unmatched `#/...` or HTTP 404 record | Honest missing-page or missing-record screen with search box and recovery links (**no Retry button**). | Home | Home, Dashboards index, Topics index, Search input. |

**IA-03 (`SCRIPT`):** Every topic page and every dashboard MUST be reachable in **≤ 3 clicks** from `#/` via standard `<a href>` links (no JS-only hidden state toggles). Implemented in `src/components/home/HomeDashboardsSection.tsx`, `src/App.tsx` (footer), `src/components/Header.tsx`, `src/components/DashboardsIndexView.tsx` and `src/components/TopicsIndexView.tsx`. Tested the same way as IA-01.

---

## (C) Dashboard Taxonomy (30 Dashboards, 7 Groups)

**Owner Decisions #2, #6, and B applied in spec:**
- **7 groups (Option B)** — every group has **≤ 6 dashboards** (actual sizes: `4, 3, 6, 2, 5, 6, 4`; **max = 6**).
- **Dashboard count.** The original consolidation took 30 dashboards down to 26 and preserved all source tables and rows. The current catalog has **30 dashboards**, including separate pages for SEC enforcement actions, healthcare facility ownership, USDA farm subsidies and SNAP food aid, and USDA rural housing and livestock concentration.
- **No legacy redirects** — because the site is greenfield with no external links to protect, links to old `insight-*` addresses are never produced. *(The old IDs still exist inside the code as `legacyIds` in `src/data/dashboardCatalog.ts`, which maps them to the new entries.)*
- **No forced merges** — dashboards a reader would not expect together stay separate (e.g., `foreign-agent-registrations` stays separate from domestic campaign committees; `sec-corporate-reports` stays separate from `bankruptcy-filings`; `medicare-medicaid-drugs` stays separate from `clinician-industry-payments`; `supreme-court-cases` stays separate from `agency-court-challenges`).

**IA-04 (`SCRIPT`):** Every dashboard in `src/data/dashboardCatalog.ts` MUST belong to exactly **1** of the **7** primary groups. No group may exceed **6** dashboards. Checked by `scripts/check-ia.ts`.

### Complete Merged Dashboard Table (30 Dashboards, All Old and Added IDs Accounted For)

The slugs and titles come from `src/data/dashboardCatalog.ts`; the tabs, in the order a reader sees them, come from `src/server/explorers/canonicalExplorerRegistry.ts` and the files in `src/server/explorers/datasets/`. When they differ from this table, the code is right and the table needs an update.

| Group (Option B) | # | New slug (`#/dashboard/<slug>`) | Plain-English Title | Old ID(s) absorbed | Tabs (first one opens by default) and source tables |
|---|---:|---|---|---|---|
| **1. Budget & spending (4)** | 1 | `federal-budget` | Federal budget, deficit and debt | `insight-budget` | **1.** CBO cost estimates (`cbo_cost_estimates`) · **2.** Budget totals by year (`cbo_historical_budget`); the overview above the tabs adds Treasury debt |
| | 2 | `awards-and-leases` | Federal awards, barred companies and leased buildings | `insight-contracting-atlas` | **1.** Top award recipients (`usaspending_recipients`), the whole government over 12 months · **2.** Individual award payments (`usaspending_transactions`), 7 of 112 federal agencies (FY2025–FY2026) so far · **3.** GSA leased buildings (`gsa_iolp_leases`) · **4.** SAM.gov exclusions (`sam_exclusion_observations`) · **5.** SAM.gov opportunities (`sam_opportunity_observations`) |
| | 3 | `house-office-spending` | House office budgets and Senate spending | `insight-office-spending` | **1.** House office spending (`house_disbursements_summary`) · **2.** House member office budgets (`house_allowance_summary_values`) · **3.** Senate spending by account (`senate_financial_summary_values`) · **4.** Committee activity reports (`house_activity_reports`) |
| | 4 | `farm-subsidies-and-food-access` | Farm subsidies, crop insurance and food aid | `insight-usda-farm-food` | **1.** Crop insurance by county (`usda_rma_county_year_summary`) · **2.** Monthly SNAP by state (`usda_fns_snap_state_monthly`) · **3.** County farm profiles (`usda_coa_county_core`) |
| **2. Elections & lobbying (3)** | 5 | `lobbying-and-outside-spending` | Lobbying, outside election spending and FEC cases | `insight-money-influence` **+** `insight-fec-fara-enforcement` | **1.** Lobbying by policy issue (`lobbying_issue_financial_observations`) · **2.** FEC outside spenders (`fec_independent_expenditures`) · **3.** FEC legal matters (`fec_legal_matters`) · **4.** LD-203 conviction disclosures (`lobbying_conviction_disclosures`) |
| | 6 | `campaign-committees-and-groups` | Campaign committees, PACs, and IRS political groups | `insight-jfc-coalitions` **+** `insight-nonprofit-grant-flow` | **1.** FEC committees (`fec_committees`) · **2.** IRS political groups (`irs527_form8871`) · **3.** Contributions (`irs527_contributions`) · **4.** Expenditures (`irs527_expenditures`) |
| | 7 | `foreign-agent-registrations` | Foreign agents registered with the Justice Department | `insight-foreign-footprint` | **1.** DOJ FARA foreign principals (`fara_foreign_principals`) · **2.** Foreign entities in Senate LDA (`lobbying_foreign_entities`) |
| **3. Companies & ownership (6)** | 8 | `company-ownership-and-boards` | Company ownership, boards, and connected PACs | `insight-corporate-shadow-footprint` **+** `insight-ownership-interlocks` | **1.** Parent companies & connected PACs (`ultimate_parent`, `connected_organization`) · **2.** 10% owners & board seats (`ten_percent_owner_of`, `director_of`, `officer_of`) |
| | 9 | `sec-corporate-reports` | Company reports to the SEC and insider trades | `insight-corporate-distress` *(SEC tabs)* | **1.** Newest reports (`sec_filings`) · **2.** Yearly results (`sec_reported_facts`), one row for each company *(Decision B)* · **3.** Insider trades (`sec_insider_trades`), the largest purchases and sales of the newest 12 months |
| | 10 | `sec-enforcement-actions` | SEC cases and trading suspensions | `insight-sec-enforcement` | SEC court cases, SEC proceedings and trading suspensions since 1995 (`sec_enforcement_actions`), in one table |
| | 11 | `bankruptcy-filings` | Bankruptcy court cases, 1986 to 2022 | `insight-corporate-distress` *(bankruptcy tab)* | **1.** Bankruptcy dockets — 2022 snapshot (`courtlistener_bankruptcy_dockets`) *(Decision B)* |
| | 12 | `healthcare-provider-ownership` | Healthcare facility sales and ownership | `insight-provider-ownership` | CMS enrollment filings, indirect and direct owners, managers, transfers and excluded subsidiaries (`projected_relationships`). Confirmed IDs use E1–E3. Keep ungraded source filings, uncertain end dates and E4–E5 leads separate. Show the release-wide count held for review. |
| | 13 | `food-chain-and-rural-housing` | Rural affordable housing and food-chain concentration | `insight-usda-food-housing` | **1.** Expiring rural housing (`usda_rd_mfh_program_exits`) · **2.** Section 514 farmworker housing (`usda_rd_mfh_active_projects`) · **3.** Livestock concentration (`usda_coa_livestock_concentration`) |
| **4. Ethics & disclosures (2)** | 14 | `official-financial-disclosures` | Officials’ stock trades, gifts and paid travel | `insight-three-branch-trading` **+** `insight-judicial-recusal` | **1.** Senate (`senate_disclosure_transactions`) · **2.** House (`house_disclosure_transactions`) · **3.** Executive / OGE (`executive_disclosure_transactions`) · **4.** Judicial travel (`court_financial_disclosure_reimbursements`) · **5.** Judicial gifts (`court_financial_disclosure_gifts`) |
| | 15 | `former-officials-and-data-flags` | Former officials in lobbying, and records that disagree | `insight-pre-flagged-conflicts` **+** `insight-revolving-door` *(tab `former`: `former_official_of`)* | **1.** Former officials from lobbying disclosures (`former_official_of`) · **2.** Records on which sources disagree |
| **5. Congress & laws (5)** | 16 | `hearings-and-witnesses` | Congressional hearings and who testified | `insight-hearing-intelligence` **+** `insight-revolving-door` *(tab `witnesses`: `testified_representing`)* | **1.** Committee hearings (`hearing_transcripts`) · **2.** Congressional witnesses (`testified_representing`) |
| | 17 | `scorecards-and-votes` | How advocacy groups score lawmakers | `insight-scorecards` | Advocacy ratings & recorded member actions |
| | 18 | `bill-version-changes` | How bills change between versions | `insight-bill-diffs` | **1.** Bill version comparisons (`section_diffs`) · **2.** Section-level changes (`section_diff_items`) · **3.** Bills and resolutions (`bill_subjects`) |
| | 19 | `popular-acts-and-us-code` | Find a law by its common name | `insight-popular-act-churn` | Popular Acts, U.S. Code titles/sections, Public Laws |
| | 20 | `executive-orders-and-statements` | Executive orders and White House bill statements | `insight-exec-leg-friction` | **1.** Executive orders (`executive_order_observations`) · **2.** White House bill statements (`administration_policy_statements`) |
| **6. Agencies, rules & health care (6)** | 21 | `federal-rulemaking` | Federal rules under White House review | `insight-rulemaking` | **1.** Regulatory reviews (`oira_reviews`) · **2.** Outside stakeholder meetings (`oira_meetings`) |
| | 22 | `fcc-filings` | Comments and filings at the FCC | `insight-telecom-independent` | FCC ECFS filings & bureaus |
| | 23 | `gao-recommendations` | Recommendations from the government’s watchdog (GAO) | `insight-gao-oversight` | Open & priority GAO recommendations |
| | 24 | `medicare-medicaid-drugs` | Medicare and Medicaid drug spending and hospitals | `insight-healthcare` | **1.** Medicare Part D by manufacturer · **2.** Medicare Part D, all manufacturers (`cms_part_d_drug_spending`) · **3.** Medicaid by manufacturer · **4.** Medicaid, all manufacturers (`cms_medicaid_drug_spending`) · **5.** Medicare Part B (`cms_part_b_drug_spending`) · **6.** Hospital cost reports (`hospital_cost_reports`) |
| | 25 | `clinician-industry-payments` | Industry payments to clinicians | `insight-provider-integrity` | **1.** Industry payments (`cms_open_payments_summaries`), which is what drug and device makers paid them · **2.** Medicare clinicians (`cms_medicare_provider`), which is what Medicare paid them |
| | 26 | `agency-history` | How federal agencies were renamed and merged | `insight-agency-lineage` | Agency splits, mergers, renames, predecessor/successor events |
| **7. Courts & reference (4)** | 27 | `supreme-court-cases` | Supreme Court cases and votes | `insight-judiciary-precedent` | **1.** All decisions · **2.** Decisions that altered precedent (both `scdb_cases`) |
| | 28 | `agency-court-challenges` | Court challenges to federal agencies | `insight-loper-bright-risk` | APA court dockets & CFR citation intensity |
| | 29 | `policy-topic-vocabularies` | Official subject lists behind bills and rules | `insight-topic-atlas` | All 30 `refspec.atlas-schemes` / `34,543` concepts |
| | 30 | `identifier-verification` | Organizations that closed, merged or changed names | `insight-catalog-integrity` | Organization renames, merges, and identifier changes |

**Final count check:** `4 + 3 + 6 + 2 + 5 + 6 + 4 = 30 dashboards` (**max group size: 6**; **all** dashboard datasets and **100%** of rows preserved).
*Note on `insight-revolving-door`:* its `former` (`former_official_of`) tab moves into `former-officials-and-data-flags` (removing the duplicate with `pre-flagged-conflicts`), and its `witnesses` (`testified_representing`) tab moves into `hearings-and-witnesses`.  
*Note on Connection Tracer:* there is no standalone dashboard page for it. Keep it as an inline tool on `#/search` and in-graph `#/entity/*` profiles (see Q10).

**IA-05 (`REVIEW`):** Every merged dashboard's title, description, tabs, and URL slug MUST reflect only datasets actually queried by its server builder (e.g., no "FARA" on `lobbying-and-outside-spending`, no "Recusal" on `official-financial-disclosures`). Reviewed in `src/data/dashboardCatalog.ts` and `src/server/explorers/datasets/`. The first tab must hold what the title names: `clinician-industry-payments` opens on industry payments, and `house-office-spending` names both chambers in its title because one of its tabs is Senate spending.

---

## (D) Global Navigation, Footer & Breadcrumbs

**IA-06 (`SCRIPT`):** Top header (`src/components/Header.tsx`) MUST contain at most **5 primary internal destinations** plus utility links (external catalog utility link on desktop; About on phones), fitting on **1 row at `1280px`** and **2 compact rows (no horizontal overflow, 44px touch targets) at `390px`**:
- **Desktop (`1280px`)** shows `SpicyGov` (home link) | `Dashboards` (`#/dashboards`), `Connections` (`#/entities`), `Topics` (`#/topics`), `Recent activity` (`#/activity`), `Search` (`#/search`) | `About` (`#/about`), `Ask your AI` (opens the prompt window), `Data catalog` (external).
- **Phone (`390px`)** shows `SpicyGov` and `About` on the first row and `Dashboards`, `Connections`, `Topics`, `Recent activity`, `Search` on the second. The links wrap on narrower screens.

**IA-07 (`SCRIPT`):** `aria-current="page"` MUST be set on the exact active top-nav link for **every** page type:
- `#/` → brand link (`SpicyGov home`) carries `aria-current="page"`.
- `#/dashboards`, `#/dashboard/*` → `Dashboards` carries `aria-current="page"`.
- `#/entities`, `#/entities/*` → `Connections` carries `aria-current="page"`.
- `#/topics`, `#/topic/*` → `Topics` carries `aria-current="page"`.
- `#/activity` → `Recent activity` carries `aria-current="page"`.
- `#/search*` → `Search` carries `aria-current="page"`.
- `#/entity/*`, `#/records/*`, `#/about`, `#/sources`, `#/source/*` and Not Found → no primary nav tab carries `aria-current="page"`; breadcrumb shows final item with `aria-current="page"`.  
Implemented in `src/App.tsx` + `src/components/Header.tsx`. Verified by `scripts/check-ia.ts`.

**IA-08 (`SCRIPT`):** Every non-home page (`dashboards`, `dashboard`, `topics`, `topic`, `activity`, `records`, `entity`, `search`, `about`, `sources`, `source`, `not-found`) MUST render `<nav aria-label="Breadcrumb">` directly above the page `<h1>` (`src/components/ui/Breadcrumb.tsx`):
- Home: *(no breadcrumb)*.
- Dashboards index: `Home / Dashboards`
- Dashboard: `Home / Dashboards / <Group name> / <Dashboard title>`
- Connections pages use `Home / Connections` and append the entity name on profiles.
- Topics index: `Home / Topics`
- Topic: `Home / Topics / <CRS Policy Area name>`
- Activity: `Home / Recent activity`
- Record type: `Home / <Record class label>`
- Record profile: `Home / <Record class label> (#/records/<class>) / <Record title>`
- Every crumb before the last is a link.
- Search: `Home / Search`
- About: `Home / About`, and `Home / About / <Page>` for a page under it
- Sources index: `Home / Sources`
- Source page: `Home / Sources / <Source name>`
- At **`390px`**, breadcrumbs wrap cleanly with `min-w-0` — **zero horizontal overflow**, **no clipping of ancestors**. The final crumb ALWAYS has `aria-current="page"` and is plain text.

**IA-09 (`SCRIPT`):** The site footer (`src/App.tsx`) MUST include internal links to **Home**, **Dashboards** (all 30 at `#/dashboards`), **Connections** (`#/entities`), **Topics** (all 32 at `#/topics`), **Recent activity**, **Search**, **Sources**, **Glossary** and **About**. The data catalog and related sites open externally. Connections stays on this site.

**IA-10 (`REVIEW`):** The contextual Back button may stay beside or below the breadcrumb (for scroll restoration), but it MUST NEVER replace the persistent breadcrumb. Implemented in `src/components/AppMainRouter.tsx`.

---

## (E) Linking Rules for All Record Types (Including New `court`)

**IA-11 (`REVIEW`):** Every dashboard table row and explorer row naming a record belonging to an indexed profile type MUST link to that profile using `cellDestinations` (never plain text, never a `search` fallback when an exact profile key exists). `npm run check:ia` samples the first 10 rows across **30** dashboards. It requires at least one record link except for the tables listed in `TABLES_WITHOUT_RECORD_IDS`. A reviewer checks whether every named record has a link.

**IA-12 (`SCRIPT`):** When a referenced profile key does *not* resolve in the live index (Section F), render **plain text** (or a clearly labeled `Search "<name>"` button — never a broken `#/entity/...` anchor). Enforced by `src/server/dossiers/linkValidator.ts`.

**IA-13 (`REVIEW`):** Every profile builder in `src/server/dossiers/archetypes/` MUST expose all verified outgoing links for its type per the table below. When a record genuinely has zero linked records (e.g., 847,959 orgs outside the 68,437-node graph), show an explicit plain-language empty note: *"No linked federal filings or board records appear for this record in the current release."*

### Linking Contract for All Record Types

The table covers the types with their own page builders. Seven more (`usc-section`, `gao-report`, `roll-call-vote`, `agency-lawsuit`, `nomination`, `fcc-proceeding`, `crs-report`) come from one definition each: names, official numbers and search in `src/data/recordDefinitions.ts`, page content in `src/server/dossiers/definedRecords/`. To add a type, add its name to `DEFINED_RECORD_TYPES` and the compiler asks for both parts. Links to them come from `src/utils/officialRecordLinks.ts`, which reads the official number or address in a cell, so no page or table has its own rule for them. Facts that only the build can match, such as the judge of a lawsuit, are added in `src/server/publish/lookupJoins.ts`. The `list` of a definition says how `#/records/<class>` orders its records.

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
| 17 | `federal-rule` | `rin` / `document_number` | `federal-agency`, `executive-order`, `popular-act` / `usc-section`, `corporate-family` | `agency_id` validated in `data.agencies`, EO authority, meeting org crosswalk | Note + link to `federal-rulemaking`. |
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
4. `medicare-medicaid-drugs` (`healthcareExplorer.ts`): `manufacturer` cells link to `corporate-family` profiles when matched (plain text otherwise; zero `Search for ...` button text inside cells). All-manufacturer total rows (`Overall`) are split onto their own tabs (`Medicare Part D (all manufacturers)`, `Medicaid drugs (all manufacturers)`) and labeled `All manufacturers combined`, keeping every source row without repeating Eliquis on the default per-manufacturer view.
5. `official-financial-disclosures` (`threeBranchTradingExplorer.ts`): `Senator` and `Representative` cells link to `member-of-congress` profiles when matched, with official filing links moved to the `asset` column so member names open profiles directly.
6. `lobbying-and-outside-spending` (`moneyInfluenceExplorer.ts`): `Policy issue` cells link directly to their official CRS topic page (`#/topic/<slug>`, e.g., `Taxation` -> `#/topic/taxation`), keeping `FEC outside spenders` linked to `pac-committee`.

### Profile & Topic Back-Linking (Part 4, E3–E5)
- **IA-13a (`SCRIPT`, 10 sampled profiles):** Every non-404 profile renders an **Appears in** section listing each dashboard containing its loaded records with exact row counts and filtered links (`#/dashboard/<slug>?q=<record>`), plus linked **Policy topics** (`#/topic/<slug>`), plus 2–3 record-specific next questions.
- **IA-13b (`REVIEW`):** Every generated CRS topic page links its top committees (`congressional-committee`), bill sponsors (`member-of-congress`), touching agencies (`federal-agency`), and recent bills (`bill-diff`), and links each related dashboard filtered to that topic (`#/dashboard/<slug>?q=<topic>`).
- **IA-13c (`SCRIPT`):** The `hospital-research` record type uses the plain label **`Universities, hospitals and research centers`** across breadcrumbs, labels, and indexes.
- **IA-13d (`SCRIPT`):** `scripts/check-ia.ts` / `scripts/checkIaPart3.ts` verifies that every one of the 30 dashboards has at least 1 record link in its first 10 rows (except the tables in `TABLES_WITHOUT_RECORD_IDS`, whose sources publish names without IDs), samples up to 210 internal links for HTTP 404 / `notFound` responses, and checks 10 sampled profiles for both **Appears in** and 2–3 next questions.

---

## (F) Dead-Link Prevention & HTTP 404 Handling

**IA-14 (`SCRIPT`):** Every server builder constructing `{ kind: 'archetype', archetype, key }` MUST pass the candidate through a central validator (`src/server/dossiers/linkValidator.ts`) backed by `getMultiCatalogData()` **before** returning the destination:
- `federal-agency`: key must match an anchor/FR ID in `data.agencies` (`472`), or an `org:*` in `data.agencyByOrg` (`442`). If the `org:*` has `org_kind === 'congressional_committee'` (e.g., `org:a4b26a25055d4407`), **reroute** to `congressional-committee`; if raw unknown acronym (`DO`, `OAR`), emit plain text.
- `atlas-concept`: key must exist in `data.atlas.exact` (`34,543`). Raw LDA issue labels (`Trade`, `Budget and appropriations`) emit plain text or a `search` button unless mapped via an explicit alias.
- `congressional-committee`: key must exist in `data.committees.lookup` or `data.committeeOrgIdByCode`.
- `corporate-family` / `court` / `pac-committee`: key must exist in `data.orgMetaById` and its `org_kind` MUST match the target route class (Section I).
- All remaining archetypes validate against their lookup table or return `undefined` (plain text).

**IA-15 (`SCRIPT` — Decided #7):**
1. **Data (`src/server/dossiers/registry.ts`):** `getArchetypeDossier` MUST return `{ notFound: true, ... }` when a record is missing or invalid, and MUST throw when its main source could not be read.
2. **Client (`src/hooks/useArchetypeDossier.ts` + `src/components/LiveArchetypeView.tsx`):** When the record has `notFound: true`, or an `ApiError` has `kind === 'not-found'`, the profile page MUST render **`<NotFoundView />` with NO Retry / Try again button** — **never** the generic error view (`<ProfileStatusBlock />`).

**IA-16 (`SCRIPT`):** `npm run check:ia` follows a sample of internal `#/entity/`, `#/dashboard/`, and `#/topic/` links taken from live responses (`scripts/checkIaPart3.ts`) and fails if **any** of them is not found. A link that times out has not been checked, and must not be counted as working. Target: **0 dead links**.

---

## (G) One Name Per Thing (Single Source of Truth)

**IA-17 (`REVIEW`):** Every dashboard, topic, group, and record class MUST have **one** canonical record from which page `<h1>`, header/menu label, breadcrumb crumb, search result title, `<title>`, and URL slug are all derived:
- Dashboards & 7 groups: `src/data/dashboardCatalog.ts` (`slug`, `groupId`, `title`, `cardSummary`, `legacyIds`, `relatedSlugs`, `searchKeywords`). `src/data/dashboardDirectory.ts` still holds the older 30-entry list that the catalog maps from; do not add names there.
- Topics: **generated dynamically from `congress_bills.policy_area` + `refspec.atlas-concepts` (`urn:ref:atlas-resource-scheme:crs-policy-areas`)** — The hand-kept `TOPIC_LENSES` list is gone (Decided #4), and `npm run check:ia` fails if the name returns.
- Record types/classes (singular, plural, URL slug — all **23** including `court`): `src/data/recordTypeLabels.ts` + `src/data/archetypeRegistry.ts`.

**IA-18 (`SCRIPT`, sampled pages):** For every dashboard and generated topic page, `document.title` MUST equal `<canonical title> · SpicyGov`, the rendered `<h1>` MUST equal `<canonical title>`, and the final breadcrumb item MUST equal `<canonical title>`. Section K lists the pages that `scripts/check-ia.ts` samples.

**IA-19 (`REVIEW`):** Do not use internal task IDs (`P3-07`, `S11`, `T14`), internal model names (`archetype`, `engine`, `lens`), or mismatched acronyms (`fara` on a non-FARA page, `recusal` without recusal rulings) in any reader-facing label, title, breadcrumb, or URL.

---

## (H) Readable URL Slugs (Greenfield — No Legacy Redirects)

**IA-20 (`SCRIPT`):** Because the site is greenfield with no external links to protect (**Decided #6**), all links and `buildAppRouteHash()` emit canonical readable slugs (`#/dashboard/<slug>`, `#/topic/<slug>`) with **no redirect layer** for old `insight-*`, `topic-*`, or `corporate-family/<court>` addresses (unrecognized URLs render `<NotFoundView />` with no Retry). Slugs MUST use plain words with **no form numbers or agency jargon** (`LD-203`, `OIRA`, `527`, `8872`, `SCDB`, `EFD`), though widely known acronyms (`FEC`, `SEC`, `IRS`, `FCC`, `GAO`) may stay. Whether a slug is plain enough is for a reviewer; `scripts/check-ia.ts` checks only uniqueness, format and the reserved words. No dashboard or topic slug may collide with reserved route words (`dashboards`, `dashboard`, `topics`, `topic`, `activity`, `search`, `entity`, `entities`, `api`, `home`, `not-found`, `explore-dashboards`, `recent-activity`, `about`).

**Route-word & slug collision check:** **0 collisions** between all **30** dashboard slugs (Section C), all **32** generated CRS policy-area slugs (Section J), and all `13` reserved route words (`federal-budget` ≠ `economics-and-public-finance`, `policy-topic-vocabularies` ≠ `topic`/`topics`, `sec-corporate-reports` and `bankruptcy-filings` are unique).

---

## (I) Record-Class Disambiguation Rules & Measured Impact

Measured across **all 916,396 rows** of `spicyentities.organization_crosswalk` (`data.orgMetaById`). Every rule uses **structured catalog fields**, **never** regex matches on `canonicalName` (**64** non-court orgs contain court terms like `TEP FLINT BANKRUPTCY COURT LLC`).

**IA-21 (`SCRIPT`):** Record class routing (`src/server/dossiers/registry.ts` + `src/server/publish/searchNames.ts` + `src/server/explorers/`) MUST classify every `org:*` entity strictly in the precedence order below (**Decisions #1 and #5 applied**).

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

**Decisions #3 and #4:** The `#/topics` index and `#/topic/<slug>` pages are **generated dynamically** from:
1. **`urn:ref:atlas-resource-scheme:crs-policy-areas`** in `refspec.atlas-concepts` (**`32`** official concepts, `100%` matched in `congress_bills.policy_area`).
2. **`congress_bills.policy_area`** (`spicy-regs` `bddaec5c3b30`: **`423,230`** total bills; **`173,906`** have a non-blank `policy_area`, **`249,324`** are blank — mostly pre-108th Congress + `574` in 119th Congress).
3. **Finer terms & other vocabularies linked *inside* each policy-area page:** `crs-legislative-subject-terms` (**`1,043`** concepts; `bill_subjects` has `218,009` rows) plus the remaining `28` `refspec` vocabularies (`30` schemes / `34,543` concepts total — including `usc-popular-names`: `13,022`, `cfr-subject-index`: `8,424`, `treasury-account-symbol-structure`: `3,581`, `courtlistener-jurisdictions`: `3,359`, `federal-register-api-topics`: `1,044`, `federal-register-thesaurus-2025`: `705`, `lda-general-issue-codes`: `79`, `gao-topics`: `31`, `omb-a11-budget-codes`: `144`).

### Folding the 4 Old Hand-Written Topics Into Generated Policy Areas

Done; kept as a record of where each old topic went. Counts are from 2026-12-21.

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
| **Relationship question** (e.g., `A and B`, `connected to`) | **Connection tracer** *(inline tool)* | Inline **"Check how two names connect"** button at the top of `#/search` (`SearchResultsView.tsx`); on in-graph profiles, **"Open connection tracer"** (`#dossier-connection-tracer`, `LiveArchetypeView.tsx`). |

**IA-23 (`REVIEW`):** Search results follow the intent-based section order above.  
**IA-24 (`REVIEW`):** Every active Topic page MUST link back to `#/topics` and expose ≥ 1 working bill/term/profile link (showing the low-record state honestly when rules/dashboards are empty); every Dashboard MUST link to ≥ 1 related dashboard and (when applicable) a matching policy-area Topic page.  
**IA-25 (`SCRIPT`, sampled searches):** Search results (`src/components/SearchResultsView.tsx`) MUST deduplicate records resolving to the same canonical ID and MUST label each result with its corrected record class (Section I — e.g., `Court`, `Federal office`, `SAM.gov registrant`).

---

## (K) Enforcement (`npm run check:ia`)

**IA-26 (`SCRIPT`):** `npm run check:ia` runs `scripts/check-ia.ts` and `scripts/checkIaPart3.ts` in a real browser against the built site. It is slow and needs the live catalog, so it is not part of `npm run check`; run it before a release. Any failure must end the run with exit code 1. A page that never finished loading, or a link that timed out, was not checked and must not be reported as a pass.

The top of `scripts/check-ia.ts` lists the pages it opens and the rules it tests on them. A pass covers those pages and rules only. When you add a page type, add a page of that type to the script.

| What the check is for | Rules |
|---|---|
| No page opens with a table: something other than a table comes first, and tables fill less than 35% of the first screen, on a phone (`390×844`) and a desktop (`1280×800`). It cannot tell whether the opening text is a real insight. | 0.1 |
| Every sampled page has a search box, and two or three next questions that lead to a page that exists. | 0.2, 0.3 |
| 30 dashboards in 7 groups of at most 6, with unique, well-formed slugs that do not clash with route words. | IA-04, IA-20 |
| Header links, touch size on a phone, and the right link marked as the current page. | IA-06, IA-07 |
| A breadcrumb above the title, ending in the current page, with no sideways overflow. | IA-08 |
| The footer's internal links. | IA-09 |
| The title, main heading and last breadcrumb agree on the sampled pages. | IA-18 |
| 32 topics, no hand-kept topic list, and no topic page for the two retired policy areas. | IA-17, Decision A |
| Each dashboard has at least one record link in its first 10 rows. | part of IA-11 |
| A sample of internal links resolves, unknown records return HTTP 404, and the not-found page has no Retry button. | IA-15, IA-16 |
| A few known organizations keep the right record class and label, in profiles and in search. | IA-21, IA-22, IA-25 |
| "Appears in" and next questions on the sampled profiles. | IA-13a, IA-13d |

A reviewer checks these rules by hand, unless the top of the script lists them:

- **IA-01, IA-03:** the core questions, dashboards and topics are within 3 clicks of Home.
- **IA-02:** each page type has the outgoing links its row lists.
- **IA-11, IA-13, IA-13b, IA-24:** every record, sponsor, committee and agency that can be linked is linked.
- **IA-20, IA-19:** slugs, titles and tabs use plain words.
- **0.2 (second half):** each search result says why it matched.
- **0.4, 0.5, IA-05, IA-10, IA-23.**

`src/server/dossiers/linkValidator.ts` enforces IA-12 and IA-14 when the site runs; its unit tests are part of `npm test`.

**IA-27 (`REVIEW`):** the file-by-file IA review is recorded in `docs/DAG_COMPLIANCE_INVENTORY.csv` in the columns `ia_status` (`pass`, `needs_fix`, `not_applicable`, `not_reviewed`), `ia_reviewed` (`yes`, `no`), `ia_reviewed_by` (who read it), `ia_reviewed_sha256` (which text they read) and `ia_notes`. A file counts as reviewed only after a person or agent has read it against this standard, and only while its text is still the one they read. Until then, and after any later change, its row says `not_reviewed` or `no`.

---

## Owner Decisions (All Decided — 2026-12-21)

| # | Decision | Status | Outcome |
|---|---|---|---|
| **1** | **Court record type** | **Decided** | Create **`court`** as the 23rd archetype (`#/entity/court/<orgId>`) for all `243` `org_kind === 'court'` orgs (`115` in graph). |
| **2** | **Dashboard grouping** | **Decided** | Use **7 groups (Option B)** — max **6** dashboards per group: `Budget & spending`, `Elections & lobbying`, `Companies & ownership`, `Ethics & disclosures`, `Congress & laws`, `Agencies, rules & health care`, `Courts & reference`. |
| **3** | **Dynamic Topics index** | **Decided** | Build `#/topics` and `#/topic/<slug>` dynamically from CRS policy areas (`congress_bills.policy_area` + `urn:ref:atlas-resource-scheme:crs-policy-areas`, `32` concepts), linking finer `crs-legislative-subject-terms` (`1,043`) and the other `28` `refspec` vocabularies inside each page. |
| **4** | **Retire hand-kept `TOPIC_LENSES`** | **Decided** | Fold `Health care` → `Health`, `Energy and clean grid` → `Energy`, `Environment and clean water` → `Environmental Protection`, and `Federal budget and spending` → `Economics and Public Finance`; **remove `TOPIC_LENSES`**. |
| **5** | **Federal sub-offices (`488` orgs)** | **Decided** | Promote to `federal-agency` **only** when linked to a known agency in `data.agencies`; otherwise label **`"Federal office"`** (never `"Company"`). |
| **6** | **Merge overlapping dashboards now; no legacy redirects** | **Decided** | The original consolidation preserved all data rows. Section C lists the current dashboards. Skip permanent redirects for old `insight-*` / `topic-*` / `corporate-family/<court>` URLs. |
| **7** | **Missing record HTTP status & UI** | **Decided** | Return `notFound: true` and render **`<NotFoundView />` with no Retry button** on the client (never the error view). |
| **A** | **Topics index scope (`32` vs `34`)** | **Decided** | `#/topics` lists **only the 32 official CRS policy areas**. `Commemorations` (`4,172` bills) and `Private Legislation` (`831` bills) remain searchable with **no topic page**. |
| **B** | **Split SEC corporate reports from bankruptcy filings** | **Decided** | Split SEC corporate reports (`sec_filings`, `sec_reported_facts`) out of `bankruptcy-and-sec-reports` into `sec-corporate-reports` alongside `bankruptcy-filings` under **Companies & ownership**. See Section C for the current group sizes. |
| **C** | **Low-record topic page layout** | **Decided** | **No special low-record layout.** Hide any section with no rows and show a one-line plain-language note saying what is missing in the current release. |
| **D** | **Education & health organizations (`10,183` orgs)** | **Decided** | Move all `10,183` education and health organizations (the 4 `org_kind` values in Rule 6 of Section I: `postsecondary_institution`, `postsecondary_system`, `education_organization`, `healthcare_organization`) to **`hospital-research`** *(implemented in Part 2+, not Part 1)*. |
| **E** | **Home page topic strip** | **Decided** | Highlight the **6 policy areas with the most bills in the current Congress**, computed live from the data, plus an **`All 32 topics`** (`#/topics`) link. |

**Open items:** None. All decisions **#1–#7** and **A–E** are decided.
