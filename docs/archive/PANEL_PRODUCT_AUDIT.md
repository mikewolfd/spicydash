# CivicLedger Complete Panel, Tab & Table Product Audit (100% Coverage) (archived)

> **Historical, 19 December 2026. Do not work from this list.** It scores the site as it was before the dashboards were merged from 30 to 26 and the topics were rebuilt, so its dashboard names, tab counts and gaps are out of date. It also disagrees with the inventory of the same day: it calls six explorer tabs empty and the inventory says two. On 22 December 2026 all 57 tabs of the 26 dashboards were queried and every one returned rows.


Candid, evidence-based audit covering **100% of `SITE_INVENTORY.md`** — zero squashed rows. Every single route, template panel, visual table, live explorer tab (**55 tabs across 30 dashboards**), curated topic briefing panel (**4 topics × 8 panels**), entity dossier table (**46 tables across 22 archetypes**), Executive Order sub-panel, and overlay tab has been probed directly against live `http://localhost:3000/api/*` responses and scored on the 5-dimension rubric.

---

## Executive Summary & Completeness Rollup

### Scoring Rubric (0–100% Completeness)
Each panel, tab, or table is scored across five equal dimensions (20% each):
1. **Question Clarity & Discoverability** — Does the title/framing match how real people ask questions? Would they recognize it as the answer?
2. **Data Completeness & Honesty** — Real live rows (not `0`-row broken tabs, silent caps, or stale 2010/2017 cohorts without warning).
3. **Proof & Context** — Clean human-readable labels (no raw URIs, uppercase enums, `47-Trump`, or `332160000000 USD`), unambiguous dates, and verified source links.
4. **Analytical Utility** — Live search, sorting, filtering, pagination, and clear visual hierarchy.
5. **Cross-Entity Continuity** — Click-through links that resolve to populated profiles (never `notFound` stubs or blank dossiers).

### Updated Site-Wide Completeness Rollup (Post-Overhaul Live Probe)

| Area / Template | Unrolled Scope Audited | Completeness | Weight | Biggest Remaining Gaps Surfaced by Live Probe |
|---|---|---:|---:|---|
| **Home (`SearchHomeView`)** | 5 panels | **80%** | 12% | Strong search hero, balanced 5-stream wire, and 30-card grid; minor discovery gap when search hits sparse archetypes |
| **Search Results (`SearchResultsView`)** | 6 panels | **78%** | 12% | Guarded tracer + match reasons + true totals work well; some clicked results land on thin/broken entity resolvers |
| **Curated Topic Briefings (`TopicLensView`)** | 4 topics × 8 panels (32 instances) | **66%** | 6% | Huge upgrade over old bookmark page, but `recentBills` surfaces **2017–2018 ceremonial resolutions**, `lobbyingIssues` has 0 links, and HHS/NRC OIRA rule counts read `0` |
| **30 Insight Dashboards (`InsightDashboardView`)** | 9 shell panels + **55 explorer tabs** + **7 visual tables** + **2 extra blocks** | **69%** | 35% | **6 explorer tabs return `0` rows** (Budget ×2, FEC Spenders, USAspending Awards, Senate Disbursements, FCC Filings); raw URI leak in Scorecards (`native-occurrence:PDF%2Fpage...`); raw formatting (`47-Trump`, `332160000000 USD`, `S`, `V.`) |
| **Entity Dossiers (`LiveArchetypeView`)** | 11 shell panels + **46 tables across 22 archetypes** + 6 EO sub-panels | **63%** | 30% | **4 newly built archetypes bypass or fail on real directory keys** (`member-of-congress` via `person:`, `corporate-family` via `org:`, `pac-committee`, `federal-judge`, `place-district` via `CA01`); `agency-cfr-concepts` mixes Treasury budget accounts & misses 47 CFR; *"Congressional Tech"* leaks in 2 subtitles |
| **Overlays (`DdkEtlDrawer` + `BuildWithAiDialog`)** | 4 drawer modes / 5 tabs + 3 AI presets | **85%** | 5% | `Preview & CSV` works cleanly on SpicyGov tables, falls back to 0-row message on federation tables (`spicyentities`, `atlas-concepts`) |
| **OVERALL SITE COMPLETENESS** | **100% of `SITE_INVENTORY.md` audited** | **70%** | **100%** | Architecture & live pagination are in place; fixing the **6 empty explorer tabs**, **broken entity-key routing**, **`agency-cfr-concepts`**, and **raw string leaks** will take the site to **90%+** |

---

## Part 1: Home, Search Results & Shared Shell Panels (No Gaps)

| View / Panel | Score | Helpful | Unhelpful / Remaining Gap | Recognize as Answer? |
|---|---:|---|---|---|
| **Home: Editorial Search Hero & Example Chips** | **84%** | Clear scope guidance, diverse quick-picks, crisp typeahead | — | **Yes** |
| **Home: Explore Dashboards (30-Card Grid)** | **80%** | Plain-English titles, 8 clean tabs, clear source/period footers | 2 dashboards currently open to empty default explorer tabs (`insight-budget`, `insight-telecom-independent`) | **Mostly yes** |
| **Home: Recent Activity Wire** | **76%** | Real FCC proceeding titles, balanced 5 streams, `Show more` | Still bounded to recent extract window | **Yes** |
| **Home: Direct Data Catalog & MCP Strip** | **78%** | Live table/row stats, zero-friction MCP copy | Appropriately technical at page bottom | **Yes** |
| **Search: Compact Bar + Guarded Tracer Toggle** | **80%** | Only pre-fills graph-connected entities | — | **Yes** |
| **Search: Header + Identifier Format Detection** | **80%** | Explains RIN/CIK/EIN/Bioguide/U.S.C. detection + true totals | — | **Yes** |
| **Search: Directory Matches + Load More** | **76%** | Match-reason tags, type chips, pagination | Clicking certain entity cards (e.g. judges/districts/PACs) can hit `notFound` or empty tables | **Mostly yes** |
| **Search: Dashboards & Empty-State Recovery** | **78%** | Clean split + helpful recovery suggestions | — | **Yes** |

---

## Part 2: All 30 Dashboards — Every Visual Table, Special Block & All 55 Explorer Tabs Audited Live

### 2A. Special Blocks & All 7 Visual `DataTableBlock`s (`TableVisualizers`)

| Dashboard | Panel / Table ID | Visual Mode | Score | Live Audit Findings |
|---|---|---|---:|---|
| `insight-budget` | `ProportionalBarBlock` (*FY 2025 spending breakdown*) | Proportional bar (6 segments) | **86%** | Crisp, honest FY 2025 outlay composition ($7.01T); immediately readable. |
| `insight-scorecards` | `ScorecardListBlock` (*Roll-call matching coverage*) | Side rail list (3 items) | **80%** | Helpful coverage context; only dashboard using two-column side rail. |
| `insight-money-influence` | `live-top-inhouse-lobbying` (*Top In-House Filers*) | `ranked-bar` | **82%** | Clean separation from outside firms; interactive Visual/Table toggle works well. |
| `insight-money-influence` | `live-top-lobbying-firms` (*Top Outside Firms*) | `ranked-bar` | **82%** | Clear ranked bars + toggle; avoids double-counting with in-house spend. |
| `insight-money-influence` | `live-fec-outside-spenders` (*Top FEC IE Spenders*) | `stacked-split` | **84%** | Strong support vs. oppose visual split (especially valuable while the Explorer `spenders` tab is empty!). |
| `insight-healthcare` | `cms-drug-manufacturers-live` (*Top 5 Part D + Medicaid*) | `bubble-scatter` | **80%** | Honest "before rebates" caveat + manufacturer comparison; static top-5 excerpt complements the 4-tab Explorer below. |
| `insight-healthcare` | `hospital-oversight-live` (*Dataset coverage & cohorts*) | `coverage-grid` | **72%** | Good cohort transparency, though visually technical for casual readers; explicitly flags 2010 hospital cohort. |
| `insight-revolving-door` | `live-senate-stock-trades` (*Highest reported upper bounds*) | `range-bar` | **78%** | Clean min–max dollar range visual; complements full searchable stock-trade tabs on `insight-three-branch-trading`. |
| `insight-scorecards` | `live-crossover-lawmakers` (*Smallest rating gaps*) | `dumbbell` | **84%** | Clear bipartisan comparison chart; far cleaner than the raw Explorer tab underneath it. |
| *(Orphaned)* | `InsightDashboardView` `insight-connection-tracer` branch | Dead code | **N/A** | Unreferenced conditional in `InsightDashboardView.tsx` — should be removed or formally listed. |

### 2B. All 55 Live Explorer Tabs (1 Row Per Tab — Zero Squashing)

#### Category 1: Fiscal (9 Tabs)
| Dashboard | Tab ID & Label | Live Rows | Links? | Score | Live Audit Findings (5-Question Critique) |
|---|---|---:|:---:|---:|---|
| `insight-budget` | `estimates` — **CBO Cost Estimates** | **0** | No | **10%** | **CRITICAL BUG: Returns 0 rows** (empty explorer on flagship Budget dashboard!). |
| `insight-budget` | `history` — **Historical Budget (1962–Present)** | **0** | No | **10%** | **CRITICAL BUG: Returns 0 rows** — historical budget table completely empty. |
| `insight-contracting-atlas` | `leases` — **GSA Leased Buildings** | 2,500 | Yes | **84%** | Rich, linked GSA building records (*NNSA Kansas City Plant*, sq ft, city/state, district). Minor casing (`Nnsa`). |
| `insight-contracting-atlas` | `exclusions` — **SAM.gov Exclusions** | 1,500 | Yes | **82%** | Clean excluded firms/individuals with UEI and snapshot date. |
| `insight-contracting-atlas` | `opportunities` — **SAM.gov Opportunities** | 1,500 | Yes | **76%** | Real solicitations, but top row sorted to `2017-07-06` and inverted department string (`Justice, Department Of`). |
| `insight-contracting-atlas` | `awards` — **USAspending Awards** | **0** | No | **10%** | **CRITICAL BUG: Returns 0 rows** despite USAspending awards being a core headline feature of this dashboard. |
| `insight-office-spending` | `reports` — **House Committee Reports** | 126 | Yes | **80%** | Real 119th Congress committee reports with bill/law counts; minor ALL-CAPS prefix (`REPORT ON THE ACTIVITIES of...`). |
| `insight-office-spending` | `senate` — **Senate Office Disbursements** | **0** | No | **10%** | **CRITICAL BUG: Returns 0 rows** — Senate office spending tab is completely empty. |
| `insight-office-spending` | `allowances` — **House Allowance Pages** | 1,069 | Yes | **62%** | Populated, but top rows show `Page 1` with **`0` extracted lines** (unhelpful index pages rather than member spending!). |

#### Category 2: Money (10 Tabs)
| Dashboard | Tab ID & Label | Live Rows | Links? | Score | Live Audit Findings |
|---|---|---:|:---:|---:|---|
| `insight-money-influence` | `issues` — **Lobbying by Policy Issue** | 67 | **No** | **70%** | Clean income vs. in-house expense breakdown by issue code (`TAX`, etc.), but **zero clickable links**. |
| `insight-money-influence` | `spenders` — **FEC Outside Spenders** | **0** | No | **10%** | **CRITICAL BUG: Returns 0 rows** — users switching to the FEC Outside Spenders tab hit an empty table. |
| `insight-corporate-shadow-footprint` | *Single view* — **Corporate Parent & PAC Links** | 2,500 | Yes | **80%** | Real parent-subsidiary & PAC links (`Zygo Corporation → Ametek Inc.`); clean links, though `Role Detail` is mostly `—`. |
| `insight-ownership-interlocks` | *Single view* — **10% Ownership & Board Interlocks** | 2,500 | Yes | **82%** | Populated and linked (`AH Equity Partners → Navan, Inc.`), searchable across roles. |
| `insight-nonprofit-grant-flow` | `orgs` — **IRS 527 Organizations** | 1,896 | Yes | **78%** | Clean org names, EINs, custodians, and locations; clicking EIN links to `nonprofit-527` dossier (which currently shows 0 tables for some EINs). |
| `insight-nonprofit-grant-flow` | `contributions` — **Contributions (Sched. A)** | 1,500 | Yes | **84%** | High-value donor/recipient data (`Democratic Governors Association → Protect Our Wisconsin`, `$1.32M`); minor `NA` employer string. |
| `insight-nonprofit-grant-flow` | `expenditures` — **Expenditures (Sched. B)** | 1,500 | Yes | **86%** | Clear vendor, purpose (`Media Buy`), amount (`$1.65M`), and linked 527 orgs. |
| `insight-jfc-coalitions` | *Single view* — **FEC Committees, JFCs & PACs** | 2,000 | Yes | **76%** | Good searchable directory (`C90005885`, designation, state), though clicking some committees lands on empty `pac-committee` dossiers. |
| `insight-fec-fara-enforcement` | `fec` — **FEC Legal Matters** | 211 | Yes | **78%** | Linked real matters (`2025-01`, `Sherrill`), but `Type` shows raw uppercase enum (`ADVISORY_OPINION`). |
| `insight-fec-fara-enforcement` | `ld203` — **LD-203 Conviction Disclosures** | 1,609 | **No** | **64%** | High-value accountability data (lobbyist name, date, conviction description), but **zero clickable links** and raw UUID in `Filing Ref`. |

#### Category 3: Ethics (11 Tabs)
| Dashboard | Tab ID & Label | Live Rows | Links? | Score | Live Audit Findings |
|---|---|---:|:---:|---:|---|
| `insight-revolving-door` | `former` — **Former Federal Officials** | 2,500 | Yes | **80%** | Real linked people + agencies + roles; sorts older `2009` rows first (should sort most recent first). |
| `insight-revolving-door` | `witnesses` — **Congressional Witnesses** | 2,500 | Yes | **78%** | Real linked witnesses + orgs; sorts `2015` first instead of recent hearings and lacks hearing title links. |
| `insight-foreign-footprint` | `fara` — **DOJ FARA Foreign Principals** | 2,500 | Yes | **68%** | Populated & linked, but **sorts ancient defunct Cold War registrations first** (*Newspaper "Izvestia"*, country: `Ussr`, `#1352`!) instead of active/recent principals. |
| `insight-foreign-footprint` | `lda` — **Foreign Entities in Senate LDA** | 2,000 | **No** | **68%** | Clear amounts & ownership % (`$11.50M`, `100%`), but **zero clickable links** and raw filing ref. |
| `insight-pre-flagged-conflicts` | `relationship-conflict` — **Source Data Discrepancy Flags** | 80 | Yes | **78%** | Cleanly separated from revolving door; linked entities; `Detail` falls back to generic `Public filing record`. |
| `insight-pre-flagged-conflicts` | `revolving-door` — **Former Federal Officials** | 80 | Yes | **78%** | Linked and searchable; capped at 80 rows. |
| `insight-three-branch-trading` | `senate` — **Senate Stock Trades** | 975 | Yes | **86%** | **Major win:** Real senator names (`David H McCormick`), asset, type, owner, range, date, and links! Minor ALL-CAPS asset string. |
| `insight-three-branch-trading` | `house` — **House Stock Trades** | 2,000 | Yes | **78%** | Real representative names (`Hon. Michael Patrick Guest`), district, asset; **raw single-letter Action code (`S`)** instead of `Sale`. |
| `insight-three-branch-trading` | `executive` — **Executive Branch Trades** | 103 | Yes | **76%** | Real senior official names (`Kamala D. Harris`), asset, type, range; **`Agency` column shows `—`** on top rows. |
| `insight-judicial-recusal` | `reimbursements` — **Travel & Seminar Reimbursements** | 2,000 | Yes | **74%** | Real judge names (`Henry A. Callaway 3`), funder, location, purpose; **clicking judge name lands on `notFound`!** |
| `insight-judicial-recusal` | `gifts` — **Reported Gifts** | 2,025 | Yes | **58%** | Real judge names, but **blank `Gift Source`, blank `Reported Value`, and cryptic description (`cf RAISES L&E`)** on top rows! |

#### Category 4: Legislation (7 Tabs)
| Dashboard | Tab ID & Label | Live Rows | Links? | Score | Live Audit Findings |
|---|---|---:|:---:|---:|---|
| `insight-scorecards` | *Single view* — **Lawmaker Advocacy Scorecard Ratings** | 2,000 | Yes | **28%** | **CRITICAL DATA BUG:** Lawmaker column leaks raw internal URI **`native-occurrence:PDF%2Fpage...`**, scorecard shows raw slug **`american_security_council_fo...`**, and Score is `—`! |
| `insight-bill-diffs` | `diffs` — **Bill Version Comparisons** | 2,000 | Yes | **60%** | Links to `bill-diff`, but **`Bill Title` echoes raw bill ID (`116-hr-6395`)** and `Version Transition` shows raw ALL-CAPS slug (`ENGROSSED-AMENDMENT-SENATE`). |
| `insight-bill-diffs` | `sections` — **Section-Level Changes** | 2,000 | Yes | **56%** | Top rows show generic `"Section change"` and `"Unchanged"` (noise rather than actual substantive edits!). |
| `insight-hearing-intelligence` | *Single view* — **Congressional Hearing Transcripts** | 1,998 | Yes | **76%** | Real 119th Congress hearings + GovInfo links, but titles are ALL-CAPS (`ALWAYS READY: A DAY IN THE L...`). *(Note: legacy Committee Video Channels & Organizations in Testimony tables were suppressed without Explorer tabs!)* |
| `insight-popular-act-churn` | *Single view* — **Look Up Federal Laws by Popular Name** | 60 | Yes | **84%** | Clean U.S.C., Statutes at Large, and Public Law links; capped at 60 default rows before search. |
| `insight-exec-leg-friction` | `orders` — **Executive Orders** | 1,580 | Yes | **90%** | Standout tab: clean EO #, title, president, date, direct link to full-text EO dossier. |
| `insight-exec-leg-friction` | `saps` — **White House Bill Statements (SAPs)** | 2,000 | Yes | **78%** | Real bill titles & dates, but `Administration` column leaks raw **`47-Trump`** tag! |

#### Category 5: Rulemaking (5 Tabs)
| Dashboard | Tab ID & Label | Live Rows | Links? | Score | Live Audit Findings |
|---|---|---:|:---:|---:|---|
| `insight-rulemaking` | `reviews` — **OIRA Regulatory Reviews** | 2,395 | Yes | **88%** | Crisp regulation titles, agency, RIN, stage, review days, links to `federal-rule`. |
| `insight-rulemaking` | `meetings` — **Outside Stakeholder Meetings** | 1,197 | Yes | **88%** | Excellent accountability view — shows exact outside org (`University of North Carolina`), rule title, agency, RIN, date. |
| `insight-loper-bright-risk` | *Single view* — **Administrative Law Court Challenges (APA)** | 2,499 | Yes | **74%** | Real named APA court dockets & judges, but **ALL-CAPS court names** (`DISTRICT COURT, E.D. NEW YOR...`) and raw numeric nature-of-suit code (`899 Other Statutes`). |
| `insight-telecom-independent` | *Single view* — **FCC ECFS Proceedings & Filings** | **0** | No | **10%** | **CRITICAL BUG: Returns 0 rows** (FCC dashboard explorer is completely empty!). |
| `insight-gao-oversight` | *Single view* — **GAO Watchdog Audits & Open Recs** | 3,000 | Yes | **90%** | Standout tab: clean GAO report #, title, agency, status, published date, official links. |

#### Category 6: Healthcare (6 Tabs)
| Dashboard | Tab ID & Label | Live Rows | Links? | Score | Live Audit Findings |
|---|---|---:|:---:|---:|---|
| `insight-healthcare` | `partd` — **Medicare Part D Drugs** | 2,500 | Yes | **86%** | Real drugs (`Mounjaro`, `$6.34B`), beneficiaries, per-patient cost; minor `Manufacturer = Overall` on aggregate rows. |
| `insight-healthcare` | `medicaid` — **Medicaid Drugs** | 2,488 | Yes | **84%** | Real Medicaid drugs (`Humira(Cf) Pen`, `$3.45B`, claims); minor casing (`(Cf)`). |
| `insight-healthcare` | `partb` — **Medicare Part B Biologics** | 799 | **No** | **76%** | Real Part B biologics (`Keytruda`, `J9271`, `$5.99B`), but **zero clickable links**. |
| `insight-healthcare` | `hospitals` — **Hospital Cost Reports (2010)** | 2,325 | Yes | **64%** | Honestly labeled `(2010)`, links to `hospital-research`, but **shows only raw CCN numbers (`492007`) — no hospital names or cities!** |
| `insight-provider-integrity` | `providers` — **Medicare Providers (NPI)** | 2,000 | Yes | **88%** | **Major win:** Real clinician names (`Ogori Kalu`), NPI, specialty, city/state, patients, Medicare paid, linked to working `healthcare-provider` dossier! |
| `insight-provider-integrity` | `payments` — **Open Payments Summaries** | 2,000 | Yes | **86%** | **Major win:** Real physicians (`Milton Packer`, `$286K` general payments, state, year) — completely fixes the old state-totals-only gap! |

#### Category 7: Courts (4 Tabs)
| Dashboard | Tab ID & Label | Live Rows | Links? | Score | Live Audit Findings |
|---|---|---:|:---:|---:|---|
| `insight-judiciary-precedent` | *Single view* — **Supreme Court Decisions & Precedent** | 3,000 | Yes | **86%** | Rich SCOTUS explorer with OT term, Chief Justice, U.S. Cite, vote split, precedent flag, and working links; minor miscapitalization (`Pitts V. Mississippi`). |
| `insight-corporate-distress` | `bankruptcy` — **Named Bankruptcy Dockets (2022 Snapshot)** | 1,976 | Yes | **80%** | Real named debtors, docket #, judge, dates, explicit 2022 snapshot warning; court uses raw code (`IANB`). |
| `insight-corporate-distress` | `sec` — **SEC Corporate Filings** | 513 | Yes | **86%** | Clean company names (`Apple Inc.`), CIK, form, date, and EDGAR links. |
| `insight-corporate-distress` | `facts` — **SEC Financial Facts** | 142 | Yes | **68%** | Real metrics (`Apple Inc.`, `Assets`, FY2023), but **raw unformatted integer `332160000000 USD`** instead of `$332.16B`! |

#### Category 8: Reference (3 Tabs)
| Dashboard | Tab ID & Label | Live Rows | Links? | Score | Live Audit Findings |
|---|---|---:|:---:|---:|---|
| `insight-agency-lineage` | *Single view* — **Agency Reorganizations & Lineage** | 15 | Yes | **84%** | Clean dates, successor/predecessor links, statutory notes. |
| `insight-topic-atlas` | *Single view* — **Federal Policy Topic Vocabularies** | 50 | Yes | **80%** | Searchable vocabulary index with CFR codes and topic links. |
| `insight-catalog-integrity` | *Single view* — **Org Name & Identifier Changes** | 80 | Yes | **78%** | Clean effective dates and org transition links. *(Legacy `federated-archives-overview` table is suppressed without a tab.)* |

---

## Part 3: Curated Topic Briefings (`TopicLensView` — All 4 Topics × 8 Panels Audited Live)

| Panel (Across `topic-energy`, `topic-healthcare`, `topic-environment`, `topic-budget`) | Score | Live Audit Findings |
|---|---:|---|
| **1. Header & Key Figures Strip (4 KPIs)** | **82%** | Real live scoped metrics (e.g., Energy: 8 agencies, 751 rule reviews, 42 bills, $93.97M lobbying; Budget: $159.92M). |
| **2. Key Federal Agencies (`#topic-agencies`)** | **70%** | Links cleanly to agency dossiers, **but OIRA rule counts read `0` for major agencies** (`Health and Human Services Department: 0 rules`, `Nuclear Regulatory Commission: 0 rules`, `Treasury Department: 0 rules`) due to agency-name matching mismatch! |
| **3. Explore Topic-Filtered Dashboards (4 Cards)** | **84%** | Strong upgrade: 4 pre-filtered deep links per topic with clear filter hints. |
| **4. `topic-rules` — OIRA Regulatory Reviews** | **72%** | Linked and topic-scoped (12 of 65–819), **but sorted by oldest RINs (`2060-AA60`) instead of newest/pending reviews!** |
| **5. `topic-bills` — Congressional Legislation** | **48%** | **Weak sort/filter:** Top rows are **2017–2018 ceremonial resolutions** (*"National Hydrogen and Fuel Cell Day"*, *"Alaska Wild Salmon Month"*, 113th–115th Congress) instead of recent 118th–119th Congress bills! |
| **6. `topic-lobbying` — Lobbying Disclosure Spending** | **68%** | Accurate issue-code totals (`ENG: $45.25M`, `TAX: $86.72M`, `HCR: $30.17M`), **but zero clickable links (`links=false`)** — cannot click an issue code to drill into filings. |
| **7. Related Federal Policy Terms (`policyConcepts`)** | **80%** | 4–10 relevant clickable terms per topic linking into `atlas-concept` dossiers (note: scheme subtitle still shows raw names like `LDA General Issue Codes`). |
| **8. Source Datasets Rail (`CatalogTablesBlock`)** | **80%** | Clean provenance rail with one-click query access. |

---

## Part 4: All 22 Entity Dossier Archetypes — All 46 Individual Tables & Sub-Panels Audited Live

### 4A. Shared Entity Dossier Shell Panels (Updated Post-Overhaul)
| Shell Panel | Score | Live Audit Findings |
|---|---:|---|
| **Record Hero, Normalized Title, Links & Banners** | **82%** | Clean casing, verified official links, honest parent/conflict callouts; a few newly built archetypes still show raw keys as titles (`119-s-917`, `CMS Hospital Provider 492007`, `CA`). |
| **Key Stats Grid** | **80%** | Reconciles accurately on FCC/EPA/Pelosi; some newly built archetypes show 0 stats (`pac-committee` for `C90005885`). |
| **History & Status Timeline (`#agency-history`)** | **76%** | Now renders consistently across federal agencies (e.g., FCC `lineage=1`). |
| **Connected People & Organizations (`#profile-relationships`)** | **88%** | **Huge turnaround:** Server-paginated across all 456 FCC rows, real nominee names (no more `Presidential Nomination PN...` overwriting column 1), enum-inferred provenance (`via Senate nomination`, `via SEC ownership filing`, `via Congressional hearing`), cleaned role details, and grouped timelines. |
| **Key Linkages & Network Clusters (`ConnectionTracerBlock`)** | **80%** | Redundant 2-hop list cleanly retired when graph is present; 3 crisp tabs + proof drawers + recency filter. |

### 4B. Engine A: People (6 Archetypes · All 11 Tables Audited Individually)
| Archetype | Table ID & Title | Live Probe Status | Score | Live Audit Findings |
|---|---|---|---:|---|
| **`member-of-congress`** | `member-terms` (*Congressional Terms Served*) | **Bypassed on `person:` key!** | **45%** | **ROUTING BUG:** Opening Nancy Pelosi via search/graph link (`person:03d80a925bb4e1bb`) bypasses `buildMemberOfCongressDossier`, so `member-terms`, `member-sponsored-bills`, and `member-scorecards` **never render!** |
| ↳ *same* | `member-sponsored-bills` (*Sponsored Legislation*) | **Bypassed on `person:` key!** | **45%** | Same routing bug — only triggers when opened by raw Bioguide ID (`P000197`), not graph `person:` ID. |
| ↳ *same* | `member-scorecards` (*Advocacy Scorecard Ratings*) | **Bypassed on `person:` key!** | **45%** | Same routing bug. |
| ↳ *same* | `congressional-service` (*Service in Congress*) | Rendered (20 rows) | **62%** | Clean 20-term service list, **but subtitle leaks internal catalog name *"Congressional Tech"*** and duplicates `member-terms` when both fire! |
| ↳ *same* | `member-names` (*Member names*) | Rendered | **70%** | Useful alias record; check raw `kind` values. |
| **`federal-judge`** | `judge-appointments` (*Federal Judicial Appointments*) | **`notFound` on explorer link!** | **30%** | **LOOKUP BUG:** Clicking a judge (`Henry A. Callaway`) directly from the Judicial Disclosures explorer returns **`notFound=true`**! |
| ↳ *same* | `judge-reimbursements` (*Privately Funded Travel*) | **`notFound` on explorer link!** | **30%** | Blocked by judge-name lookup mismatch (suffixes like `3` / `Jr.` or table mismatch). |
| ↳ *same* | `judge-gifts` (*Disclosed Judicial Gifts*) | **`notFound` on explorer link!** | **30%** | Blocked by same judge-name lookup mismatch. |
| **`healthcare-provider`** | `provider-medicare` (*Medicare FFS Utilization & Payments*) | **Live (1 row)** | **82%** | Works cleanly for NPI `1992942676` (*Ogori Kalu*: Surgical Oncology, 1,215 beneficiaries, 9,337 services, `$5.83M`). |
| ↳ *same* | `provider-open-payments` (*CMS Open Payments Transfers*) | Live when matched | **78%** | Cleanly renders when clinician appears in Open Payments summaries. |
| **`executive-official`** | `directory-names` + `#profile-relationships` | Live (`Brendan Carr`) | **68%** | Graph relationships work great (25 ties + provenance), **but no dedicated OGE executive financial disclosure table yet**. |
| **`lobbyist-witness`** | `directory-names` + `#profile-relationships` | Live (`Michael Powell`) | **74%** | Clean revolving-door & testimony profile; no dedicated LDA client-revenue breakdown table yet. |
| **`corporate-insider`** | `directory-names` + `#profile-relationships` | Live (`David Ricks`) | **64%** | Shows graph testimony/officer ties + alias (`Dave Ricks`), **but no dedicated SEC Form 4 holdings/transactions table yet**. |

### 4C. Engine B: Organizations & Institutions (7 Archetypes · All 19 Tables Audited Individually)
| Archetype | Table ID & Title | Live Probe Status | Score | Live Audit Findings |
|---|---|---|---:|---|
| **`federal-agency`** | `agency-oira-rules` (*OIRA Rulemaking Reviews*) | Live (36/87 on FCC) | **82%** | Real linked rules (`3060-AL06`, *Unlicensed Use of the 6 GHz Band*), stage, status, date; bounded slice (36 of 87). |
| ↳ *same* | `agency-gao-recommendations` (*GAO Audit Recommendations*) | Live (27/27 on FCC) | **88%** | Crisp, linked GAO reports (`GAO-26-107725`), recommendations, open/closed status, dates. |
| ↳ *same* | `agency-fcc-filings` (*Recent FCC ECFS Public Filings*) | Live (300/300 on FCC) | **84%** | Rich docket filings (`02-0278`, filer, bureau, submission #, date), all linked. |
| ↳ *same* | `agency-cfr-concepts` (*Federal Regulations & Legal Subjects*) | Live (23/23 on FCC) | **32%** | **CONFIRMED BROKEN UX (User Screenshot):** Mixes **Treasury budget accounts** under a Regulations heading, **misses 47 CFR** completely (only matches 2 ethics parts in 5 CFR), duplicates *"Salaries and Expenses"*, leaves 70% of codes `-`, and shows raw taxonomy names (`Treasury Account Symbol Structure`, `Courtlistener Jurisdictions`). |
| ↳ *same* | `agency-executive-orders` (*Executive Orders Naming This Agency*) | Live (26/26 on FCC) | **88%** | Clean, complete, linked EOs (`EO 14396`, president, signed date, FR doc #). |
| ↳ *same* | `agency-subagencies` (*Agency history and organization*) | Live (sub-agencies) | **78%** | Cleanly lists subordinate offices & historical agency names when present. |
| **`congressional-committee`** | `committee-names` (*Committee names over time*) | Live (6 rows on `hsif00`) | **66%** | Good historical timeline, **but subtitle leaks *"Congressional Tech lists these names..."***. |
| ↳ *same* | `directory-names` (*Other names on record*) | Live (12 rows on `hsif00`) | **76%** | Cleanly humanizes `kind` to `"Also known as"`. |
| **`corporate-family`** | `corp-sec-filings` (*SEC EDGAR Corporate Filings*) | **Bypassed on `org:` key!** | **40%** | **ROUTING BUG:** Opening Eli Lilly (`org:24d2f6d5d536fbb2`) bypassed `corp-sec-filings`, `corp-federal-awards`, and `corp-oira-meetings` — only graph relationships rendered! |
| ↳ *same* | `corp-federal-awards` (*Federal Contracts & Awards*) | **Bypassed on `org:` key!** | **40%** | Same routing bug when opened via `org:` graph ID. |
| ↳ *same* | `corp-oira-meetings` (*White House OIRA Meetings*) | **Bypassed on `org:` key!** | **40%** | Same routing bug when opened via `org:` graph ID. |
| ↳ *same* | `directory-names` (*Other names on record*) | Live | **76%** | Clean alias table when present. |
| **`pac-committee`** | `pac-fec-finances` (*FEC Campaign Finance Totals*) | **0 tables on `C00401224` & `C90005885`!** | **25%** | **DATA/ROUTING BUG:** ActBlue (`C00401224`) rendered only 1 graph edge and **0 FEC finance tables**; Planned Parenthood (`C90005885`) rendered **0 stats, 0 rels, 0 tables (blank dossier)!** |
| ↳ *same* | `pac-outside-spending` (*Independent Expenditures*) | **0 tables on probe!** | **25%** | Did not populate for either probed FEC committee ID. |
| **`nonprofit-527`** | `irs527-contributions` (*Contributions Sched. A*) | **0 tables on `422696568`** | **42%** | Momentum Maryland PAC (`422696568`) resolved title + 3 stats, but **0 tables rendered** (needs verification on active Sched A/B filers). |
| ↳ *same* | `irs527-expenditures` (*Expenditures Sched. B*) | **0 tables on `422696568`** | **42%** | Same — empty on probed EIN. |
| ↳ *same* | `irs527-reports` (*Periodic Form 8872 Filings*) | **0 tables on `422696568`** | **42%** | Same — empty on probed EIN. |
| **`hospital-research`** | `hospital-measures` (*CMS Hospital Cost Report Measures*) | Live (4 rows on `492007`) | **52%** | Works for real CCN `492007`, **but title is raw `"CMS Hospital Provider 492007"` (no hospital name/city)** and all 4 measures are **2010 data** (`hospital beds: 35`). |
| **`foreign-principal`** | `fara-registrations` (*Registered U.S. Agents*) | Live (80 rows for `Japan`) | **80%** | Real FARA agent registrations (`Fortson Blalock Turner & Germany`), reg #, dates, status; needs clickable registrant/agent links. |
| ↳ *same* | `fara-filings` (*Recent DOJ FARA Filings*) | Live (60 rows for `Japan`) | **72%** | Direct DOJ PDF links work well, **but sorts `1987-08-10` first instead of most recent filings!** |

### 4D. Engine C: Legal, Policy & Concepts (8 Archetypes · All 13 Tables + 6 EO Sub-Panels Audited Individually)
| Archetype | Table / Sub-Panel | Live Probe Status | Score | Live Audit Findings |
|---|---|---|---:|---|
| **`popular-act`** | `popular-act-sections` (*U.S. Code Sections & Citations*) | Live (1 row on *Clean Water Act*) | **76%** | Accurate U.S.C./Statutes/Table III links; narrow 1-row result on *Clean Water Act* vs. 35 rows on `33 U.S.C. 1251`. |
| **`usc-section`** | `popular-act-sections` (*U.S. Code Sections & Citations*) | Live (35 rows on `33 U.S.C. 1251`) | **86%** | Comprehensive linked statutory citations. |
| **`executive-order`** | `ExecutiveOrderDocumentBlock` — **6 sub-panels** *(Disposition Banner, Mentioned Agencies, Referenced Orders, Cited Statutes, Section Outline, Full Text w/ Search)* | Live (`EO 14444`: 5 sections, full refs) | **90%** | **Highest-quality dossier on the site.** Complete structured text, disposition notes, extracted references, section outline, and search. |
| **`atlas-concept`** | `topic-classifications` (*How agencies use this term*) | Live (6 rows on *Medicare*) | **58%** | Good cross-glossary concept, **but exposes a raw `Source ID` expandable code per row**, shows `—` for Code & Definition on CRS rows, and lists raw taxonomy names. |
| ↳ *same* | `topic-bills` (*Legislation by Congress*) | Live (17 rows on *Medicare*) | **84%** | Clean Congress-by-Congress bill counts with working Congress.gov example links (`119-hr-5243`). |
| ↳ *same* | `topic-relations` (*Related terms*) | Live (13 rows on *Medicare*) | **76%** | Linked related topics (`Social security`), though `Classification` repeats raw slug (`Federal Register API Topics · medicare`). |
| **`federal-rule`** | `rule-oira-reviews` (*OIRA Regulatory Review History*) | Live (1 row on `2060-AA60`) | **82%** | Clean EO 12866 review stage, received date, review days, major-rule flag, status. |
| ↳ *same* | `rule-oira-meetings` (*Outside Stakeholder Meetings*) | Live when meetings exist | **84%** | Surfaces outside White House lobbying meetings on that exact RIN. |
| **`bill-diff`** | `bill-version-diffs` (*Legislative Version Comparisons*) | Live (2–5 rows) | **54%** | **Title is raw bill ID (`119-s-917`, `116-hr-6395`)**, and version transitions show ALL-CAPS slugs (`REPORTED-IN-SENATE → ENGROSSED-IN-SENATE`). |
| ↳ *same* | `bill-section-changes` (*Changed Bill Sections*) | Live (12 rows on `119-s-917`) | **52%** | Shows raw `sec="#0"`, `op="MODIFIED"`, `heading="—"`, `dollars="—"` — needs real section numbers/headings and human-cased ops. |
| ↳ *same* | `bill-actions` (*Congressional Actions Timeline*) | Conditional | **65%** | Renders only when bill matches `congress_bills`; missing on `119-s-917` and `116-hr-6395`. |
| **`court-case`** | `case-details` (*Supreme Court Decision Profile*) | Live (9 rows on *Loper Bright*) | **84%** | Clean SCDB metadata (docket, cite, term, Chief Justice, argument/decision dates, vote split, precedent flag); minor `V.` casing. |
| ↳ *same* | `same-term-cases` (*Other Decisions from Same Term*) | Live (20 rows) | **86%** | Clickable companion SCOTUS rulings (`Pulsifer v. United States`); minor `V.` casing. |
| **`hearing-video`** | `hearing-transcript-excerpt` (*Published Transcript Excerpt*) | Live (1 row on `CHRG-119hhrg65555`) | **56%** | Working GovInfo excerpt, **but bad title casing (`a Day IN the Life`)**, raw GPO header text, and **missing witness roster & committee links**. |

### 4E. Engine D: Geography (1 Archetype · All 3 Tables Audited Individually)
| Archetype | Table ID & Title | Live Probe Status | Score | Live Audit Findings |
|---|---|---|---:|---|
| **`place-district`** | `district-demographics` (*Census ACS Indicators*) | **Missing on `CA`, `notFound` on `CA01`!** | **35%** | **LOOKUP BUG:** Congressional district codes (`CA01`, `MS03` linked straight from House Stock Trades!) return **`notFound=true`**; state code `CA` returns raw title `"CA"` with 0 demographics rows! |
| ↳ *same* | `district-elections` (*Federal Election Results*) | Live (10 rows on `CA`) | **44%** | Row 0 shows **`office="president Dist. P"`, blank `candidate=""`, `party="—"`, `pct="—"`** — broken field mapping! |
| ↳ *same* | `district-leases` (*GSA Federal Office Leases*) | Live (30 rows on `CA`) | **82%** | Clean San Francisco / CA federal leases with building names and square footage. |

---

## Part 5: Overlays (`DdkEtlDrawer` & `BuildWithAiDialog`) — Every Tab & Mode Audited Live

| Overlay & Tab / Mode | Score | Live Audit Findings |
|---|---:|---|
| **`DdkEtlDrawer` → `Preview & CSV` tab** | **78%** | Works cleanly on SpicyGov tables (`oira_reviews`, `gao_recommendations`: instant 20-row preview + CSV). Returns `0` rows + technical fallback notice on external federation catalogs (`spicyentities`, `atlas-concepts`). |
| **`DdkEtlDrawer` → `DuckDB SQL` / `Python` / `CLI` tabs** | **88%** | Real runnable queries & direct Parquet downloads. |
| **`DdkEtlDrawer` → `Cross-Table Joins` & `Research Trails` (`Recursive CTE`)** | **86%** | Strong analyst workflow; plain-English table names in picker. |
| **`BuildWithAiDialog` → 3 Starter Presets + Custom Prompt + Live Pointers** | **88%** | Clean starter chips, live resolved `catalog.ddk.json` & federation pointers, reliable copy + preview. |

---

## Prioritized Master Fix Queue (Every Remaining Gap — Zero Blind Spots Left)

1. **P0 — Fix the 6 Empty Live Explorer Tabs:**
   - `insight-budget`: `estimates` (CBO Cost Estimates) & `history` (Historical Budget)
   - `insight-money-influence`: `spenders` (FEC Outside Spenders)
   - `insight-contracting-atlas`: `awards` (USAspending Awards)
   - `insight-office-spending`: `senate` (Senate Office Disbursements)
   - `insight-telecom-independent`: `default` (FCC ECFS Proceedings & Filings)
2. **P0 — Fix Raw URI Leak on `insight-scorecards` Explorer:**
   - Stop `native-occurrence:PDF%2Fpage...` and `american_security_council_fo...` from rendering in the Lawmaker & Scorecard columns.
3. **P0 — Fix Broken Entity Dossier Routing & Lookups:**
   - Wire `buildMemberOfCongressDossier`, `corp-*` tables, and `pac-*` tables so they trigger when opened via `person:` / `org:` / `C...` IDs (not just alternate keys).
   - Fix `federal-judge` name matching (handle middle initials / suffixes like `3` / `Jr.`), `place-district` congressional district codes (`CA01`, `MS03` + state full names + broken `candidate=""` / `president Dist. P` fields), and `nonprofit-527` Sched A/B/Form 8872 joins.
4. **P1 — Fix `agency-cfr-concepts` (*Federal Regulations & Legal Subjects*) & Entity Table Polish:**
   - Split Treasury budget accounts out from CFR regulations, deduplicate rows, extract TAS/CourtListener/CRS codes + links, replace raw taxonomy names (*"Treasury Account Symbol Structure"*, *"Courtlistener Jurisdictions"*), and pull core agency CFR titles where available.
   - Remove *"Congressional Tech"* from `committee-names` & `congressional-service` subtitles, eliminate `congressional-service` / `member-terms` duplication, and remove raw `Source ID` block from `topic-classifications`.
5. **P1 — Fix Sort Order & Raw Formatting Across Explorers, Topics & Dossiers:**
   - Sort `topic-bills` & `topic-rules` & `fara` & `fara-filings` & `revolving-door` & `sam-opportunities` newest/active first (no more 1987 FARA filings, USSR Izvestia, or 2017 ceremonial resolutions at the top!).
   - Clean raw display strings: `47-Trump` → `Trump (47th)`, `332160000000 USD` → `$332.16B`, `S` → `Sale`, `ADVISORY_OPINION` → `Advisory opinion`, `V.` → `v.`, ALL-CAPS hearing/court titles, bill IDs in `bill-diff` titles, and `0`-record House allowance pages.
   - Add clickable links on the 4 remaining unlinked explorer/topic tables (`insight-money-influence:issues`, `insight-fec-fara-enforcement:ld203`, `insight-foreign-footprint:lda`, `insight-healthcare:partb`, `topic-lobbying`).
6. **P2 — Restore/Clean Up Suppressed Tables & Thin Archetypes:**
   - Decide whether to surface the 3 unique suppressed tables (*Committee Video Channels*, *Organizations in Testimony*, *Datasets in Record Graph*) as Explorer tabs and remove the orphaned `insight-connection-tracer` branch.
   - Deepen `executive-official` (OGE disclosures), `corporate-insider` (SEC Form 4), `hearing-video` (witness roster + committee), and `hospital-research` (hospital names/cities if in CMS table).
