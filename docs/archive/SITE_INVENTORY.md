# CivicLedger Site Inventory (Unrolled — Zero Squashed Panels) (archived)

> **Historical, 19 December 2026. Do not work from this list.** It describes 30 `insight-*` dashboards, 4 hand-written topics, 22 record types and files that have since been replaced, and its headline totals do not match its own rows. For the site as it is now, read the code that defines it:
>
> - Dashboards and groups: `src/data/dashboardCatalog.ts`
> - Dashboard tabs: `src/server/explorers/canonicalExplorerRegistry.ts` and `src/server/explorers/datasets/`
> - Record types: `src/data/archetypeRegistry.ts`
> - Topics: `src/server/crsTopicService.ts`
> - Page addresses: `src/utils/destinationModel.ts`


Complete, panel-by-panel and table-by-table inventory of every route, view, dashboard, explorer tab, chart, visual table, topic briefing, entity dossier archetype, individual evidence table, and overlay across CivicLedger — verified directly against `src/` and live `http://localhost:3000/api/*` responses.

---

## Executive Rollup: What Was Previously Squashed or Hidden

Before this update, `SITE_INVENTORY.md` collapsed multiple distinct panels and tables into single summary rows. Unrolling every view revealed:

| Previously Squashed Area | Actual Count Found | Specific Gaps / Anomalies Surfaced by Unrolling |
|---|---:|---|
| **Entity Dossier Evidence Tables** (formerly 1 generic row: *"Primary Evidence Tables"*) | **46 distinct tables** across 22 archetypes | • `agency-cfr-concepts` (*Federal Regulations & Legal Subjects*) mixes Treasury budget accounts with CFR rules, misses 47 CFR, duplicates rows, and leaves most codes `-`.<br>• `committee-names` and `congressional-service` still mention internal source name *"Congressional Tech"* in their subtitles.<br>• `congressional-service` can overlap with `member-terms` on Member of Congress pages.<br>• `topic-classifications` exposes a raw `Source ID` code block.<br>• `member-names` / `directory-names` display raw internal alias `kind` strings.<br>• `executive-official`, `corporate-insider`, and `lobbyist-witness` still use graph-edge + directory profiles rather than dedicated OGE / SEC Form 4 / LDA tables. |
| **30 Dashboard Explorers** (formerly 1 row per dashboard) | **57 individual Live Explorer tabs** + **7 visual `DataTableBlock` panels** + **2 special blocks** | • **2 Live Explorer tabs currently return `0` rows** in live probes: `insight-budget` (`estimates` — *CBO Cost Estimates*) and `insight-telecom-independent` (*FCC ECFS Proceedings & Filings*).<br>• **32 non-visual legacy `insight.tables`** are still computed in `/api/insights` but suppressed by `InsightDashboardView.tsx` (most were superseded by Explorer tabs, but 3 unique tables are no longer rendered anywhere: *Official House and Senate committee video channels*, *Organizations named in testimony records*, and *Datasets in the DDK record graph*).<br>• `InsightDashboardView.tsx` still contains an unreferenced conditional branch for `insight-connection-tracer`. |
| **4 Curated Topic Briefings** (formerly 1 row: *"Related Dashboards List"*) | **8 distinct panels per topic** (4 topics × 8 = 32 panel instances) | Upgraded to full briefings with Key Figures, Key Federal Agencies, 4 Pre-Filtered Dashboard Links, 3 Scoped Data Tables (*OIRA Rules*, *Legislation*, *Lobbying*), Related Policy Terms, and Source Datasets — none audited row-by-row yet. |
| **Executive Order Document & Connection Tracer Sub-Panels** | **7 distinct sub-panels** | Executive Order renders 3 separate reference lists (*Federal Agencies Named*, *Executive Orders Cited*, *Statutes & Rules Cited*) + Legal Disposition Banner + Section Outline + Full Text; `ConnectionTracerBlock` renders 3 tabs + expanded connector drawers + recency toggle. |
| **Overlays (`DdkEtlDrawer` & `BuildWithAiDialog`)** | **4 query modes / 5 code & preview tabs** + **3 AI starter presets** | New `Preview & CSV` tab inside `DdkEtlDrawer` and starter question presets inside `BuildWithAiDialog` were added after the initial audit and have not yet been audited individually. |

---

## 1. Top-Level Routes, Page Templates & Overlays (Every Sub-Panel Listed Separately)

### 1.1 Global Chrome (`Header.tsx` + `App.tsx`)
| # | Panel / Control | Component | Notes |
|---:|---|---|---|
| 1 | Top Navigation Bar | `Header.tsx` | Brand Home (`#/`), Dashboards jump (`#explore-dashboards`), Recent Activity jump (`#recent-activity`), `Connect to AI` (MCP link), `Data catalog` link |
| 2 | Global Footer | `App.tsx` | CivicLedger description, Data Catalog link, Live `Catalog JSON` / Release Pointer link |
| 3 | Unloaded Dashboard Fallback | `App.tsx` | Loading / retry fallback panel when `#/dashboard/:id` is requested before `insights` index hydrates |

### 1.2 Home Page (`#/` — `SearchHomeView.tsx`)
| # | Panel | Component | Notes |
|---:|---|---|---|
| 1 | Editorial Search Hero | `SearchHomeView` + `SearchBar` | H1 (`Search across government.`), inline scope guidance, typeahead search bar, engraving illustration |
| 2 | Example Profile Chips | `SearchHomeView` | Curated quick-pick links (Member of Congress, Federal Agency, Company, Major Law, Policy Topic, etc.) |
| 3 | Explore Dashboards Directory | `SearchHomeView` | 8 category filter tabs + 30-card grid + `Build with your AI` and `Propose a dashboard` triggers |
| 4 | Recent Activity Wire | `SearchHomeView` | 5 stream filters (`Legislation`, `Executive & Rules`, `Courts`, `Money`, `Oversight`) + dated activity items + `Show more` expansion |
| 5 | Direct Data Catalog & AI (MCP) Strip | `SearchHomeView` | Bulk Parquet/DuckDB catalog access card + one-click MCP URL copy card |

### 1.3 Search Results (`#/search/:query` — `SearchResultsView.tsx`)
| # | Panel | Component | Notes |
|---:|---|---|---|
| 1 | Compact Search Bar & Tracer Toggle | `SearchResultsView` + `SearchBar` | Query refinement input + `Check how two names connect` toggle (guarded so it only pre-fills graph-connected entities) |
| 2 | Inline Connection Tracer (Optional) | `ConnectionTracerBlock` | Mounted when toggled open from search results |
| 3 | Results Header & Identifier Detection Banner | `SearchResultsView` | Total match count + detected federal ID format notice (RIN, CIK, EIN, Bioguide, U.S.C., etc.) |
| 4 | Directory Matches Grid | `SearchResultsView` | Archetype filter chips + result cards with match-reason badges + `Load more` pagination |
| 5 | Matching Dashboards & Collections Grid | `SearchResultsView` | Keyword-matched insight dashboards and curated topic briefings |
| 6 | Empty-State Recovery Panel | `SearchResultsView` | Honest zero-result explanation + suggested retry queries |

### 1.4 Insight Dashboard Template (`#/dashboard/:insightId` — `InsightDashboardView.tsx` + `DashboardShell.tsx`)
| # | Panel | Component | Condition |
|---:|---|---|---|
| 1 | Compact Back & Search Strip | `DashboardShell` | Always |
| 2 | Dashboard Header & Action Bar | `DashboardShell` | Always — kicker, H1, subtitle, `Data through YYYY-MM-DD`, `Source tables`, `Key figures CSV` |
| 3 | Key Figures Strip (2–4 KPI Cards) | `DashboardShell` | Always — jumpable to visual tables or `#dashboard-live-explorer` |
| 4 | Primary Visualization | `ComparisonChartBlock` | Always — 5 variants (`horizontal`, `bar-line-combo`, `benchmark-bar`, `stacked-composition`, `polarization-dumbbell`); bars click-to-filter the Live Explorer |
| 5 | Proportional Breakdown Bar | `ProportionalBarBlock` | Only on `insight-budget` (FY 2025 outlays breakdown) |
| 6 | Visualized Summary Table(s) | `DataTableBlock` + `TableVisualizers` | Only when `section.visual` is defined — currently **7 tables across 4 dashboards** (4 visualizer modes: `ranked-bar`, `stacked-split`, `bubble-scatter`, `coverage-grid`, `range-bar`, `dumbbell`) |
| 7 | Server-Backed Live Explorer | `UnifiedLiveExplorerBlock` | Always (all 30 dashboards) — dataset tab switcher (1–4 tabs), live search, facet filters, sortable columns, pagination, and CSV export |
| 8 | Advocacy Scorecards Side Panel | `ScorecardListBlock` | Only on `insight-scorecards` (switches `DashboardShell` from `full-width` to `two-column`) |
| 9 | Source Datasets Panel | `CatalogTablesBlock` | Always — dataset list with row counts and `Get Query` triggers |
| 10 | *(Orphaned Conditional)* Connection Tracer | `ConnectionTracerBlock` | Only if `insight.id === 'insight-connection-tracer'` — **not in the 30-dashboard catalog** |

### 1.5 Topic Briefing Template (`#/topic/:topicId` — `TopicLensView.tsx` + `DashboardShell.tsx`)
| # | Panel | Component | Notes |
|---:|---|---|---|
| 1 | Briefing Header & Back/Search Strip | `DashboardShell` | Kicker (`Cross-government topic briefing`), data-through date, title, summary, `Source tables` |
| 2 | Topic Key Figures Strip | `DashboardShell` | 4 topic-scoped live KPIs (`briefing.stats`) |
| 3 | Key Federal Agencies (`#topic-agencies`) | `TopicLensView` | Scoped agency list with live OIRA rule counts & GAO recommendation counts linking to `federal-agency` dossiers |
| 4 | Explore Topic-Filtered Dashboards | `TopicLensView` | 4 pre-filtered dashboard deep-link cards (open dashboards pre-scoped to the topic's query/tab) |
| 5 | OIRA Regulatory Reviews Table (`topic-rules`) | `DataTableBlock` | Topic-filtered OIRA reviews |
| 6 | Congressional Legislation Table (`topic-bills`) | `DataTableBlock` | Topic-filtered Congressional bills |
| 7 | Lobbying Disclosure Spending Table (`topic-lobbying`) | `DataTableBlock` | Topic-filtered LDA issue-code lobbying spend |
| 8 | Related Federal Policy Terms | `TopicLensView` | Clickable vocabulary chips linking to `atlas-concept` dossiers |
| 9 | Source Datasets Rail | `CatalogTablesBlock` | Combined source tables for the topic |

### 1.6 Entity Dossier Template (`#/entity/:archetype/:key` — `LiveArchetypeView.tsx`)
| # | Panel | Component | Condition |
|---:|---|---|---|
| 1 | Top Breadcrumb Bar | `LiveArchetypeView` | Always |
| 2 | Record Hero Card | `LiveArchetypeView` | Type icon/label, normalized H1, subtitle, verified official links, `Check a connection`, `Source tables` |
| 3 | Conflict-Flag & Parent-Company Banners | `LiveArchetypeView` | Shown when entity has source conflict flags or corporate `ultimate_parent` / subsidiary links |
| 4 | Key Stats Grid (2–6 Cards) | `LiveArchetypeView` | Jumpable stat cards reconciling with tables & paginated relationships |
| 5 | Executive Order Document Block *(6 sub-panels)* | `ExecutiveOrderDocumentBlock` | `executive-order` only: (a) Legal Disposition Banner, (b) Federal Agencies Named, (c) Executive Orders Cited, (d) Statutes & Rules Cited, (e) Section Outline Jump Bar, (f) Expandable Full Text + In-Document Search |
| 6 | Evidence Tables (`DossierEvidenceTable`) | `LiveArchetypeView` | **46 distinct archetype-specific tables** (listed individually in Section 4 below) — rendered above graph for Federal Agencies, below for others |
| 7 | History & Status Timeline (`#agency-history`) | `LiveArchetypeView` | Shown when `lineageStages.length > 0` |
| 8 | Connected People & Organizations (`#profile-relationships`) | `LiveArchetypeView` | Server-paginated, searchable, role-filtered table grouped by person/org with enum-inferred provenance (`via ...`) and expandable chronological history |
| 9 | Notable Two-Step Connections | `LiveArchetypeView` | Fallback only when `!dossier.inConnectionGraph` and 2-hop paths exist |
| 10 | Key Linkages & Network Clusters *(4 sub-views)* | `ConnectionTracerBlock` | Shown when `dossier.inConnectionGraph`: (a) `Strongest corridors` tab, (b) `Keystone connectors` tab, (c) `Trace any path` tab, (d) expandable connector proof drawers + recency filter |
| 11 | Not-Found / No-Linked-Records Card | `LiveArchetypeView` | Shown on genuine misses with `Search for ...` recovery |

### 1.7 Global Overlays (`DdkEtlDrawer.tsx` & `BuildWithAiDialog.tsx`)
| Overlay | Sub-Panel / Tab | Notes |
|---|---|---|
| **`DdkEtlDrawer`** | Mode 1: `Single Table` → `Preview & CSV` tab | Fetches live 20-row sample (`/api/catalog/preview`) + one-click CSV download *(SpicyGov tables only; external catalogs show fallback notice)* |
| **`DdkEtlDrawer`** | Mode 1: `Single Table` → `DuckDB SQL` / `Python` / `CLI` tabs | Copyable snippets + direct Parquet download URL |
| **`DdkEtlDrawer`** | Mode 2: `Cross-Table Joins` | Multi-table federation join recipe picker + SQL/Python/CLI viewer |
| **`DdkEtlDrawer`** | Mode 3: `Research Trails` | Precomputed cross-catalog research trails + `Recursive CTE` SQL tab |
| **`BuildWithAiDialog`** | Starter Question Presets (3) | One-click question chips (*Track a company's lobbying & contracts*, *Audit my state's federal awards*, *Compare pending agency rules*) |
| **`BuildWithAiDialog`** | Editable Research Question + Resolved Pointers Card | Live `catalog.ddk.json` & federation pointer URLs |
| **`BuildWithAiDialog`** | Copy Prompt / Copy Link / Preview Prompt Controls | Expandable prompt preview + clipboard fallback |

*(Note: The 6 legacy unmounted components from the prior inventory — `ResultsDashboard.tsx` and 5 unused `blocks/*.tsx` files — have been removed from the repository.)*

---

## 2. All 30 Insight Dashboards — Expanded Panel-by-Panel & Tab-by-Tab

Every dashboard renders: **Header + Key Figures + `ComparisonChartBlock` + [optional extra blocks & visual `DataTableBlock`s] + `UnifiedLiveExplorerBlock` (all tabs listed individually below) + `CatalogTablesBlock`**.

### Category 1: Fiscal — *Federal budget and spending* (3 Dashboards · 9 Explorer Tabs)
| Dashboard | Chart & Extra Blocks | Visual `DataTableBlock`s | `UnifiedLiveExplorerBlock` Tab(s) (1 Row Each) | Live Explorer Rows | Suppressed Legacy `insight.tables` |
|---|---|---|---|---:|---|
| **`insight-budget`**<br>Federal budget, deficit and debt | `bar-line-combo` (5 yrs)<br>+ `ProportionalBarBlock` (6 FY25 segments) | *(none)* | Tab 1: `estimates` — **CBO Cost Estimates** | **0** *(bug/empty!)* | `cbo-recent-cost-estimates` (6r) |
| ↳ *same dashboard* | — | — | Tab 2: `history` — **Historical Budget (1962–Present)** | live | — |
| **`insight-contracting-atlas`**<br>Federal awards, barred companies and leased buildings | `horizontal` (7 states) | *(none)* | Tab 1: `leases` — **GSA Leased Buildings** | 2,500 | `contracting-live-recipients` (12r) |
| ↳ *same dashboard* | — | — | Tab 2: `exclusions` — **SAM.gov Exclusions** | live | — |
| ↳ *same dashboard* | — | — | Tab 3: `opportunities` — **SAM.gov Opportunities** | live | — |
| ↳ *same dashboard* | — | — | Tab 4: `awards` — **USAspending Awards** | live | — |
| **`insight-office-spending`**<br>House allowances and committee reports | `horizontal` (7 yrs) | *(none)* | Tab 1: `reports` — **House Committee Reports** | 126 | `office-committee-activity` (42r) |
| ↳ *same dashboard* | — | — | Tab 2: `senate` — **Senate Office Disbursements** | live | — |
| ↳ *same dashboard* | — | — | Tab 3: `allowances` — **House Allowance Pages** | live | — |

### Category 2: Money — *Lobbying, elections and ownership* (6 Dashboards · 10 Explorer Tabs · 3 Visual Tables)
| Dashboard | Chart & Extra Blocks | Visual `DataTableBlock`s (Rendered Above Explorer) | `UnifiedLiveExplorerBlock` Tab(s) | Live Explorer Rows | Suppressed Legacy `insight.tables` |
|---|---|---|---|---:|---|
| **`insight-money-influence`**<br>Lobbying filings and FEC outside spending | `horizontal` (6 issues) | 1. `live-top-inhouse-lobbying` (*Top In-House Lobbying Filers*, `ranked-bar`)<br>2. `live-top-lobbying-firms` (*Top Outside Lobbying Firms*, `ranked-bar`)<br>3. `live-fec-outside-spenders` (*Top FEC Independent Expenditure Spenders*, `stacked-split`) | Tab 1: `issues` — **Lobbying by Policy Issue** | 67 | *(none)* |
| ↳ *same dashboard* | — | — | Tab 2: `spenders` — **FEC Outside Spenders** | live | — |
| **`insight-corporate-shadow-footprint`**<br>Corporate parent and committee links | `horizontal` (2 bars) | *(none)* | Single view: **Corporate Parent & Connected PAC Links** | 2,500 | `corporate-parent-top-table` (15r) |
| **`insight-ownership-interlocks`**<br>SEC 10% ownership and corporate boards | `horizontal` (3 bars) | *(none)* | Single view: **10% Ownership & Corporate Board Interlocks** | 2,500 | `ownership-hubs-table` (15r) |
| **`insight-nonprofit-grant-flow`**<br>Political organization filings (IRS 527) | `horizontal` (7 filings) | *(none)* | Tab 1: `orgs` — **IRS 527 Organizations** | 1,896 | `irs-reports` (12r) |
| ↳ *same dashboard* | — | — | Tab 2: `contributions` — **Contributions (Sched. A)** | live | — |
| ↳ *same dashboard* | — | — | Tab 3: `expenditures` — **Expenditures (Sched. B)** | live | — |
| **`insight-jfc-coalitions`**<br>Joint fundraising and leadership PACs | `horizontal` (4 bars) | *(none)* | Single view: **FEC Committees, Joint Fundraisers & Leadership PACs** | 2,000 | `jfc-top-hubs-table` (15r) |
| **`insight-fec-fara-enforcement`**<br>FEC legal matters and lobbying disclosures | `horizontal` (6 types) | *(none)* | Tab 1: `fec` — **FEC Legal Matters** | 211 | `fec-legal-matters-table` (16r) |
| ↳ *same dashboard* | — | — | Tab 2: `ld203` — **LD-203 Conviction Disclosures** | live | — |

### Category 3: Ethics — *Ethics and disclosures* (5 Dashboards · 11 Explorer Tabs · 1 Visual Table)
| Dashboard | Chart & Extra Blocks | Visual `DataTableBlock`s | `UnifiedLiveExplorerBlock` Tab(s) | Live Explorer Rows | Suppressed Legacy `insight.tables` |
|---|---|---|---|---:|---|
| **`insight-revolving-door`**<br>Witness appearances and financial disclosures | `horizontal` (6 orgs) | 1. `live-senate-stock-trades` (*Senate disclosures w/ highest upper bounds*, `range-bar`) | Tab 1: `former` — **Former Federal Officials** | 2,500 | `live-revolving-matches` (8r) |
| ↳ *same dashboard* | — | — | Tab 2: `witnesses` — **Congressional Witnesses** | live | — |
| **`insight-foreign-footprint`**<br>Foreign agent registrations | `horizontal` (7 countries) | *(none)* | Tab 1: `fara` — **DOJ FARA Foreign Principals** | 2,500 | `foreign-lobby-entities` (12r) |
| ↳ *same dashboard* | — | — | Tab 2: `lda` — **Foreign Entities in Senate LDA** | live | — |
| **`insight-pre-flagged-conflicts`**<br>Relationship data flags and former officials | `horizontal` (2 bars) | *(none)* | Tab 1: `relationship-conflict` — **Source Data Discrepancy Flags** | 80 | `live-conflict-edges-table` (18r) |
| ↳ *same dashboard* | — | — | Tab 2: `revolving-door` — **Former Federal Officials** | live | — |
| **`insight-three-branch-trading`**<br>Official financial disclosure transactions | `horizontal` (7 tickers) | *(none)* | Tab 1: `senate` — **Senate Stock Trades** | 975 | `three-branch-recent-tx` (12r) |
| ↳ *same dashboard* | — | — | Tab 2: `house` — **House Stock Trades** | live | — |
| ↳ *same dashboard* | — | — | Tab 3: `executive` — **Executive Branch Trades** | live | — |
| **`insight-judicial-recusal`**<br>Judicial disclosures and travel | `horizontal` (7 funders) | *(none)* | Tab 1: `reimbursements` — **Travel & Seminar Reimbursements** | 2,000 | `judicial-reimbursements-table` (12r) |
| ↳ *same dashboard* | — | — | Tab 2: `gifts` — **Reported Gifts** | live | — |

### Category 4: Legislation — *Legislation, hearings and law* (5 Dashboards · 7 Explorer Tabs · 1 Visual Table + Scorecards)
| Dashboard | Chart & Extra Blocks | Visual `DataTableBlock`s | `UnifiedLiveExplorerBlock` Tab(s) | Live Explorer Rows | Suppressed Legacy `insight.tables` |
|---|---|---|---|---:|---|
| **`insight-scorecards`**<br>How advocacy groups score lawmakers | `polarization-dumbbell` (6 caucuses)<br>+ `ScorecardListBlock` (3 items) | 1. `live-crossover-lawmakers` (*Members with smallest rating gaps*, `dumbbell`) | Single view: **Lawmaker Advocacy Scorecard Ratings** | 2,000 | *(none)* |
| **`insight-bill-diffs`**<br>How bills change between versions | `horizontal` (7 bills) | *(none)* | Tab 1: `diffs` — **Bill Version Comparisons** | 2,000 | `bill-diffs-table` (12r) |
| ↳ *same dashboard* | — | — | Tab 2: `sections` — **Section-Level Changes** | live | — |
| **`insight-hearing-intelligence`**<br>Congressional hearings and who testified | `horizontal` (6 counts) | *(none)* | Single view: **Congressional Hearing Transcripts** | 1,998 | `hearing-witness-lobbyist-decisions` (18r)<br>`hearing-witness-top-table` (15r) *(unshown!)*<br>`ct-committee-channels` (18r) *(unshown!)* |
| **`insight-popular-act-churn`**<br>Find a law by its common name | `horizontal` (6 titles) | *(none)* | Single view: **Look Up Federal Laws by Popular Name** | 60 | `popular-acts-sample-table` (18r) |
| **`insight-exec-leg-friction`**<br>Executive orders and White House bill statements | `horizontal` (5 presidents) | *(none)* | Tab 1: `orders` — **Executive Orders** | 1,580 | `exec-recent-orders` (15r) |
| ↳ *same dashboard* | — | — | Tab 2: `saps` — **White House Bill Statements (SAPs)** | live | — |

### Category 5: Rulemaking — *Rulemaking and oversight* (4 Dashboards · 5 Explorer Tabs)
| Dashboard | Chart & Extra Blocks | Visual `DataTableBlock`s | `UnifiedLiveExplorerBlock` Tab(s) | Live Explorer Rows | Suppressed Legacy `insight.tables` |
|---|---|---|---|---:|---|
| **`insight-rulemaking`**<br>Federal rulemaking and OIRA reviews | `horizontal` (6 offices) | *(none)* | Tab 1: `reviews` — **OIRA Regulatory Reviews** | 2,395 | `live-active-oira-rules` (6r) |
| ↳ *same dashboard* | — | — | Tab 2: `meetings` — **Outside Stakeholder Meetings** | live | — |
| **`insight-loper-bright-risk`**<br>Court challenges to federal agencies | `horizontal` (7 CFR titles) | *(none)* | Single view: **Administrative Law Court Challenges (APA)** | 2,499 | `loper-admin-dockets` (12r) |
| **`insight-telecom-independent`**<br>Comments and filings at the FCC | `horizontal` (7 bureaus) | *(none)* | Single view: **FCC ECFS Proceedings & Filings** | **0** *(bug/empty!)* | `fcc-recent-filings-table` (15r) |
| **`insight-gao-oversight`**<br>Recommendations from the government’s watchdog (GAO) | `horizontal` (7 agencies) | *(none)* | Single view: **GAO Watchdog Audits & Open Recommendations** | 3,000 | `gao-open-recommendations-table` (15r) |

### Category 6: Healthcare — *Healthcare spending and payments* (2 Dashboards · 6 Explorer Tabs · 2 Visual Tables)
| Dashboard | Chart & Extra Blocks | Visual `DataTableBlock`s | `UnifiedLiveExplorerBlock` Tab(s) | Live Explorer Rows | Suppressed Legacy `insight.tables` |
|---|---|---|---|---:|---|
| **`insight-healthcare`**<br>Medicare and Medicaid drug spending and hospitals | `stacked-composition` (5 drugs) | 1. `cms-drug-manufacturers-live` (*Top 5 Part D + Medicaid drugs*, `bubble-scatter`)<br>2. `hospital-oversight-live` (*Healthcare dataset coverage and cohorts*, `coverage-grid`) | Tab 1: `partd` — **Medicare Part D Drugs** | 2,500 | `cms-part-b-biologics-live` (6r) *(superseded by Tab 3)* |
| ↳ *same dashboard* | — | — | Tab 2: `medicaid` — **Medicaid Drugs** | live | — |
| ↳ *same dashboard* | — | — | Tab 3: `partb` — **Medicare Part B Biologics** | live | — |
| ↳ *same dashboard* | — | — | Tab 4: `hospitals` — **Hospital Cost Reports (2010)** | live | — |
| **`insight-provider-integrity`**<br>Industry payments to clinicians | `horizontal` (7 states) | *(none)* | Tab 1: `providers` — **Medicare Providers (NPI)** | 2,000 | `provider-open-payments-table` (62r) |
| ↳ *same dashboard* | — | — | Tab 2: `payments` — **Open Payments Summaries** | live | — |

### Category 7: Courts — *Courts and bankruptcy* (2 Dashboards · 4 Explorer Tabs)
| Dashboard | Chart & Extra Blocks | Visual `DataTableBlock`s | `UnifiedLiveExplorerBlock` Tab(s) | Live Explorer Rows | Suppressed Legacy `insight.tables` |
|---|---|---|---|---:|---|
| **`insight-judiciary-precedent`**<br>Supreme Court cases and votes | `horizontal` (7 chief justice eras) | *(none)* | Single view: **Supreme Court Decisions & Precedent Alterations** | 3,000 | `scdb-recent-decisions-table` (12r) |
| **`insight-corporate-distress`**<br>Bankruptcy filings and SEC corporate reports | `horizontal` (7 SEC forms) | *(none)* | Tab 1: `bankruptcy` — **Named Bankruptcy Dockets (2022 Snapshot)** | 1,976 | `sec-filing-coverage` (25r) |
| ↳ *same dashboard* | — | — | Tab 2: `sec` — **SEC Corporate Filings** | live | — |
| ↳ *same dashboard* | — | — | Tab 3: `facts` — **SEC Financial Facts** | live | — |

### Category 8: Reference — *Reference tools* (3 Dashboards · 3 Explorer Tabs)
| Dashboard | Chart & Extra Blocks | Visual `DataTableBlock`s | `UnifiedLiveExplorerBlock` Tab(s) | Live Explorer Rows | Suppressed Legacy `insight.tables` |
|---|---|---|---|---:|---|
| **`insight-agency-lineage`**<br>How federal agencies were renamed and merged | `horizontal` (4 counts) | *(none)* | Single view: **Federal Agency Reorganizations & Lineage** | 15 | `agency-succession-table` (15r) |
| **`insight-topic-atlas`**<br>Official subject lists behind bills and rules | `horizontal` (6 vocabularies) | *(none)* | Single view: **Federal Policy Topic Vocabularies** | 50 | `atlas-schemes-table` (12r) |
| **`insight-catalog-integrity`**<br>Organizations that closed, merged or changed names | `horizontal` (4 archive counts) | *(none)* | Single view: **Organization Name & Identifier Changes** | 80 | `federated-archives-overview` (5r) *(unshown!)*<br>`catalog-lifecycle-table` (20r) |

---

## 3. Curated Topic Briefings (`TopicLensView` — 4 Briefings × 8 Panels)

All 4 curated topics (`topic-energy`, `topic-healthcare`, `topic-environment`, `topic-budget`) render via `/api/topics/:id` (`topicBriefingService.ts`) and display the following panels:

| Topic ID | Name | Scoped Agencies | Pre-Filtered Dashboard Links | Scoped Data Tables Rendered | Policy Terms Panel |
|---|---|---:|---:|---|---|
| `topic-energy` | Energy & Clean Grid | 8 | 4 | 1. `topic-rules` (*OIRA Regulatory Reviews*)<br>2. `topic-bills` (*Congressional Legislation*)<br>3. `topic-lobbying` (*Lobbying Disclosure Spending*) | `policyConcepts` chips |
| `topic-healthcare` | Health care | 8 | 4 | 1. `topic-rules` (*OIRA Regulatory Reviews*)<br>2. `topic-bills` (*Congressional Legislation*)<br>3. `topic-lobbying` (*Lobbying Disclosure Spending*) | `policyConcepts` chips |
| `topic-environment` | Environment and clean water | 8 | 4 | 1. `topic-rules` (*OIRA Regulatory Reviews*)<br>2. `topic-bills` (*Congressional Legislation*)<br>3. `topic-lobbying` (*Lobbying Disclosure Spending*) | `policyConcepts` chips |
| `topic-budget` | Federal budget and spending | 5 | 4 | 1. `topic-rules` (*OIRA Regulatory Reviews*)<br>2. `topic-bills` (*Congressional Legislation*)<br>3. `topic-lobbying` (*Lobbying Disclosure Spending*) | `policyConcepts` chips |

---

## 4. All 22 Entity Dossier Archetypes — Expanded Table-by-Table (46 Distinct Tables)

Every single evidence table and conditional sub-panel across all 22 registered archetypes is listed on its own row below (no more squashed *"Primary Evidence Tables"* rows).

### Engine A: People (6 Archetypes · 11 Tables)
| Archetype ID | Builder File | Individual Table / Panel ID | Rendered Title | Graph Panels (`#profile-relationships` + `ConnectionTracerBlock`) | Known Audit / Quality Notes |
|---|---|---|---|---|---|
| **`member-of-congress`** | `entityDossierBuilders.ts` + `directory.ts` | `member-terms` | Congressional Terms Served | Yes (when person in graph) | Newly built; check overlap with `congressional-service` |
| ↳ *same* | `entityDossierBuilders.ts` | `member-sponsored-bills` | Sponsored Legislation (Recent Congresses) | — | Newly built; links to `bill-diff` |
| ↳ *same* | `entityDossierBuilders.ts` | `member-scorecards` | Advocacy & Policy Scorecard Ratings | — | Newly built |
| ↳ *same* | `directory.ts` | `congressional-service` | Service in Congress | — | **Subtitle still cites *"Congressional Tech"* **; overlaps `member-terms` |
| ↳ *same* | `directory.ts` | `member-names` | Member names | — | Exposes raw alias `kind` strings |
| **`federal-judge`** | `entityDossierBuilders.ts` | `judge-appointments` | Federal Judicial Appointments | Rarely | Newly built (FJC terms) |
| ↳ *same* | `entityDossierBuilders.ts` | `judge-reimbursements` | Privately Funded Travel Reimbursements | — | Newly built (AO-10 travel) |
| ↳ *same* | `entityDossierBuilders.ts` | `judge-gifts` | Disclosed Judicial Gifts | — | Newly built (AO-10 gifts) |
| **`healthcare-provider`** | `entityDossierBuilders.ts` | `provider-medicare` | Medicare Fee-for-Service Utilization & Payments | No | Newly built (CMS NPI) |
| ↳ *same* | `entityDossierBuilders.ts` | `provider-open-payments` | CMS Open Payments Industry Transfers | — | Newly built (Open Payments) |
| **`executive-official`** | `multiCatalogGraphService.ts` + `directory.ts` | `directory-names` | Other names on record | **Yes (Primary content)** | **No dedicated OGE disclosure table yet** — relies on graph relationships + alias table |
| **`lobbyist-witness`** | `multiCatalogGraphService.ts` + `directory.ts` | `directory-names` | Other names on record | **Yes (Primary content)** | Relies on graph relationships (`former_official_of`, `testified_representing`) + alias table |
| **`corporate-insider`** | `multiCatalogGraphService.ts` + `directory.ts` | `directory-names` | Other names on record | **Yes (Primary content)** | **No dedicated SEC Form 4 holdings table yet** — relies on graph relationships + alias table |

### Engine B: Organizations & Institutions (7 Archetypes · 19 Tables)
| Archetype ID | Builder File | Individual Table / Panel ID | Rendered Title | Graph Panels | Known Audit / Quality Notes |
|---|---|---|---|---|---|
| **`federal-agency`** | `multiCatalogGraphService.ts` | `agency-oira-rules` | OIRA Rulemaking Reviews | Yes (`#profile-relationships`, `ConnectionTracerBlock`, `#agency-history`) | Bounded 100 rows from 1,500-row slice; client filter only |
| ↳ *same* | `multiCatalogGraphService.ts` | `agency-gao-recommendations` | GAO Audit Recommendations | — | Needs individual column/pagination audit |
| ↳ *same* | `multiCatalogGraphService.ts` | `agency-fcc-filings` | Recent FCC ECFS Public Filings | — | FCC-only table; needs individual audit |
| ↳ *same* | `multiCatalogGraphService.ts` | `agency-cfr-concepts` | Federal Regulations & Legal Subjects | — | **Confirmed broken UX:** mixes Treasury budget accounts with CFR rules, misses 47 CFR, duplicates rows, blank `-` codes, raw vocabulary names |
| ↳ *same* | `multiCatalogGraphService.ts` | `agency-executive-orders` | Executive Orders Naming This Agency | — | Needs individual column/link audit |
| ↳ *same* | `multiCatalogGraphService.ts` | `agency-subagencies` | Agency history and organization | — | Sub-agencies & former names; separate from `#agency-history` timeline |
| **`congressional-committee`** | `directory.ts` + `multiCatalogGraphService.ts` | `committee-names` | Committee names over time | Yes | **Subtitle still cites *"Congressional Tech"* ** |
| ↳ *same* | `directory.ts` | `directory-names` | Other names on record | — | Exposes raw alias `kind` strings |
| **`corporate-family`** | `entityDossierBuilders.ts` + `multiCatalogGraphService.ts` | `corp-sec-filings` | SEC EDGAR Corporate Filings | Yes (+ Parent/Subsidiary Banner) | Newly built; needs row-level audit |
| ↳ *same* | `entityDossierBuilders.ts` | `corp-federal-awards` | Federal Contracts & Awards (USAspending) | — | Newly built; needs row-level audit |
| ↳ *same* | `entityDossierBuilders.ts` | `corp-oira-meetings` | White House OIRA Regulatory Meetings | — | Newly built; links to `federal-rule` |
| ↳ *same* | `directory.ts` | `directory-names` | Other names on record | — | Alias table |
| **`pac-committee`** | `entityDossierBuilders.ts` + `multiCatalogGraphService.ts` | `pac-fec-finances` | FEC Campaign Finance Totals by Cycle | Yes | Newly built; needs row-level audit |
| ↳ *same* | `entityDossierBuilders.ts` | `pac-outside-spending` | Independent Expenditures (Support vs. Oppose) | — | Newly built; needs row-level audit |
| **`nonprofit-527`** | `entityDossierBuilders.ts` | `irs527-contributions` | Top Indexed Contributions (Schedule A) | Rarely | Newly built (IRS 527) |
| ↳ *same* | `entityDossierBuilders.ts` | `irs527-expenditures` | Top Indexed Expenditures (Schedule B) | — | Newly built (IRS 527) |
| ↳ *same* | `entityDossierBuilders.ts` | `irs527-reports` | Periodic Form 8872 Filings | — | Newly built (IRS 527) |
| **`hospital-research`** | `entityDossierBuilders.ts` | `hospital-measures` | CMS Hospital Cost Report Measures | No | Newly built (2010 CMS hospital cohort) |
| **`foreign-principal`** | `entityDossierBuilders.ts` | `fara-registrations` | Registered U.S. Agents & Lobbying Firms | No | Newly built (DOJ FARA) |
| ↳ *same* | `entityDossierBuilders.ts` | `fara-filings` | Recent DOJ FARA Filings & Disclosures | — | Newly built (DOJ FARA) |

### Engine C: Legal, Policy & Concepts (8 Archetypes · 13 Tables + 6 EO Sub-Panels)
| Archetype ID | Builder File | Individual Table / Panel ID | Rendered Title | Graph Panels | Known Audit / Quality Notes |
|---|---|---|---|---|---|
| **`popular-act`** | `multiCatalogGraphService.ts` | `popular-act-sections` | U.S. Code Sections & Statutory Citations | No | Never audited row-by-row |
| **`usc-section`** | `multiCatalogGraphService.ts` | `popular-act-sections` | U.S. Code Sections & Statutory Citations | No | Shared with `popular-act` |
| **`executive-order`** | `multiCatalogGraphService.ts` | `ExecutiveOrderDocumentBlock` (6 sub-panels) | Legal Disposition Banner + Federal Agencies Named + Executive Orders Cited + Statutes & Rules Cited + Section Outline + Full Text w/ Search | No | Strongest archetype; verify extracted reference links on older EOs |
| **`atlas-concept`** | `topics.ts` | `topic-classifications` | How agencies use this term | No | **Exposes raw `Source ID` expandable code per row** + raw vocabulary names |
| ↳ *same* | `topics.ts` | `topic-bills` | Legislation by Congress | — | Never audited row-by-row |
| ↳ *same* | `topics.ts` | `topic-relations` | Related terms | — | Check whether all linked terms resolve cleanly |
| **`federal-rule`** | `entityDossierBuilders.ts` | `rule-oira-reviews` | OIRA Regulatory Review History | No | Newly built |
| ↳ *same* | `entityDossierBuilders.ts` | `rule-oira-meetings` | Outside Stakeholder Meetings at OIRA | — | Newly built |
| **`bill-diff`** | `entityDossierBuilders.ts` | `bill-version-diffs` | Legislative Version Comparisons | No | Newly built |
| ↳ *same* | `entityDossierBuilders.ts` | `bill-section-changes` | Changed Bill Sections | — | Newly built |
| ↳ *same* | `entityDossierBuilders.ts` | `bill-actions` | Congressional Actions Timeline | — | Newly built |
| **`court-case`** | `entityDossierBuilders.ts` | `case-details` | Supreme Court Decision Profile | No | Newly built (9-row key/value table) |
| ↳ *same* | `entityDossierBuilders.ts` | `same-term-cases` | Other Decisions from the Same Supreme Court Term | — | Newly built; links to `court-case` |
| **`hearing-video`** | `entityDossierBuilders.ts` | `hearing-transcript-excerpt` | Published Hearing Transcript Excerpt | No | Newly built (1-row excerpt block; check witness/committee depth) |

### Engine D: Geography (1 Archetype · 3 Tables)
| Archetype ID | Builder File | Individual Table / Panel ID | Rendered Title | Graph Panels | Known Audit / Quality Notes |
|---|---|---|---|---|---|
| **`place-district`** | `entityDossierBuilders.ts` | `district-demographics` | Census American Community Survey (ACS) Indicators | No | Newly built |
| ↳ *same* | `entityDossierBuilders.ts` | `district-elections` | Federal Election Results (FEC) | — | Newly built |
| ↳ *same* | `entityDossierBuilders.ts` | `district-leases` | GSA Federal Office Leases | — | Newly built |

### Fallback Generic Graph Table
| Table ID | Rendered Title | Condition |
|---|---|---|
| `archetype-edges` | Public-Record Relationships | Legacy fallback table in `multiCatalogGraphService.ts` — suppressed by `LiveArchetypeView.tsx` whenever `dossier.relationships.length > 0` (replaced by `#profile-relationships`). |
