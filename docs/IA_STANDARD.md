# CivicLedger Information Architecture Standard (`CL-IA-1`)

**Status:** Draft for owner review (specification only — no IA code changes applied yet).  
**Scope:** Navigation, site map, dashboard taxonomy, URL design, cross-linking, dead-link prevention, record-class disambiguation, naming consistency, and automated enforcement for CivicLedger.  
**Rule format:** Every rule is numbered (`IA-01`…`IA-27`), testable, tagged **`SCRIPT`** (enforced automatically by `npm run check:ia` or existing checks) or **`REVIEW`** (human review against `docs/DAG_COMPLIANCE_INVENTORY.csv`), and names the exact file that implements it.

---

## Measured Baseline (Before Any IA Change)

Every count below was measured against the live running codebase and data catalog on **2026-12-21**. How each number was measured is noted inline.

| Observation | Measured count | How measured |
|---|---|---|
| Total dashboards | **30** across **8** `InsightPillar` buckets (`fiscal`: 3, `money`: 6, `ethics`: 5, `legislation`: 5, `rulemaking`: 4, `healthcare`: 2, `courts`: 2, `reference`: 3) | Read from `src/data/dashboardDirectory.ts` (`DASHBOARD_DIRECTORY_30`). |
| Dashboards linked from default home | **6** (`CORE_INSIGHT_IDS`: `budget`, `money-influence`, `rulemaking`, `healthcare`, `revolving-door`, `scorecards`). **24 of 30** require `Show all 30`, pillar filter, or search. | Read `CORE_INSIGHT_IDS` in `src/data/dashboardDirectory.ts` + checked `HomeDashboardsSection.tsx`. |
| Dashboards linking to another dashboard or topic | **0 of 30** link to another dashboard (`dDash=0`); **0 of 30** link to any topic (`dTop=0`). | Walked full live JSON payload from `GET /api/insights` (30/30 loaded, 0 failed) for `kind: 'dashboard' | 'topic'`. |
| Topic pages (`TOPIC_LENSES`) | **4** (`topic-energy`, `topic-healthcare`, `topic-environment`, `topic-budget`). **4 of 4** are unlinked from `Header.tsx`, footer (`App.tsx`), `SearchHomeView.tsx`, and `HomeDashboardsSection.tsx` (only reachable via search autocomplete or direct hash). They reference **5 unique** core dashboards (`budget`, `money-influence`, `rulemaking`, `healthcare`, `scorecards`) and **0** of the other 24 dashboards. | Grep of `topic-`/`onOpenTopic` across header, footer, and home components + `src/data/insightsAndTopics.ts`. |
| Dashboards with entity links in **summary tables** | **3 of 30** (`insight-budget`: 2, `insight-rulemaking`: 10, `insight-exec-leg-friction`: 30). **27 of 30** have 0 `cellDestinations` in summary tables. | Walked `ins.tables`, `comparisonChart`, and `moneyItems` in live `GET /api/insights`. |
| Dashboards with **0 profile links** in both summary tables AND explorer page 1 | **6 of 30**: `insight-healthcare` (12 search-only links, 0 entity links), `insight-fec-fara-enforcement`, `insight-three-branch-trading`, `insight-loper-bright-risk`, `insight-telecom-independent`, `insight-corporate-distress`. | Queried `GET /api/insights/:id/explore?page=1` across all 30 dashboards (25 rows/page except `agency-lineage`: 15). |
| Dead links confirmed (`5 of 5` sampled) | All 5 return **HTTP 200** with JSON `notFound: true`: `federal-agency/DO`, `federal-agency/OAR`, `federal-agency/org:a4b26a25055d4407`, `atlas-concept/Trade`, `atlas-concept/Budget and appropriations`. | Probed `GET /api/entities/:archetype/:key` on live server + inspected `getMultiCatalogData()`. |
| Root causes of the 5 dead links | `DO`/`OAR` do not exist in `data.agencies` (`472` agencies); `rulemakingExplorer.ts:45,82` emits raw `agency_code`. `org:a4b26a25055d4407` is **Energy and Commerce Committee** (`org_kind: "congressional_committee"`, `committeeSystemCode: "hsif00"`, 546 edges), emitted under `federal-agency` by `revolvingDoorExplorer.ts:55`. `Trade` and `Budget and appropriations` have 0 exact matches in `data.atlasConcepts` (`34,543` concepts); `moneyInfluenceExplorer.ts:135` emits raw LDA issue labels. | `getMultiCatalogData()` lookup + grep of `federal-agency` / `atlas-concept` emitters in `src/server/`. |
| Relationship graph coverage | **916,396** organizations in `orgMetaById`; **68,437** (`7.5%`) appear in the relationship graph (`edgeCountByEntityId`). Total graph nodes: **142,146**; edges: **164,948**. Degree `1`: **111,089** (`78.2%`), `2–5`: **25,967** (`18.3%`), `6+`: **5,090** (`3.6%`). **847,959** orgs have **0** graph edges. | Executed `getMultiCatalogData()` in Node/tsx against live catalog (`spicyentities.organization_crosswalk`, `projected_relationships`). |
| Misclassified orgs in `orgMetaById` | **243** `org_kind: "court"` records (`115` in graph) open as `corporate-family` (e.g. Supreme Court of the United States, D.C. Circuit, N.D. Illinois). **64** *non-court* orgs contain court terms in `canonicalName` (e.g. `TEP FLINT BANKRUPTCY COURT LLC`, county clerks, advocacy groups). **2** `federal_agency` orgs (`CISA`, `MMA`) are absent from `agencyByOrg` (`442` mapped of `444` total). **240** `congressional_committee` orgs exist in `orgMetaById` (all 240 mapped cleanly via `committeeOrgIdByCode`; 577 more committee codes exist outside `orgMetaById`). | Scanned all `916,396` entries of `data.orgMetaById` in `getMultiCatalogData()`. |
| Navigation & breadcrumb gaps | No breadcrumb component exists anywhere. `Header.tsx` only accepts `'home' | 'dashboards' | 'activity' | 'other'`; `App.tsx` sets `activeSection='other'` on Topics, Search, Profiles, and Not Found, so no header item carries `aria-current="page"` there. Footer (`App.tsx`) contains only external catalog links (`0` internal links). | Read `src/components/Header.tsx` and `src/App.tsx`. |

---

## (A) Audience & Core Questions

**Primary audience:** Curious citizens, journalists, policy staffers, and researchers who do *not* know federal dataset names (`OIRA`, `SCDB`, `LD-203`, `EFD`, `Form 8872`, `Table 3`) and arrive with a plain-English question about a person, company, agency, law, court case, or public dollar.

**IA-01 (`SCRIPT`):** Every core question below MUST have a shortest path of **≤ 3 clicks/steps from `#/`** without using `Show all 30` or typing an internal ID. Implemented & checked by `scripts/check-ia.ts` (path graph BFS over rendered links).

| # | Core reader question | Target page type | Shortest path from `#/` (≤ 3 steps) |
|---|---|---|---|
| Q1 | "What does a specific federal agency (e.g., EPA) do, who runs it, and what rules is it writing?" | `entity/federal-agency` | Home search → EPA profile **(2 steps)**, or Home → Topics → Environment → EPA link **(3 steps)**. |
| Q2 | "How much is the federal government spending, borrowing, and running in deficit?" | `dashboard` (`federal-budget`) | Home → Featured dashboards → Federal budget **(1 step)**. |
| Q3 | "Who is lobbying Congress, funding outside election ads, or sponsoring a PAC?" | `dashboard` (`lobbying-and-outside-spending`) | Home → Featured dashboards → Lobbying & outside spending **(1 step)**. |
| Q4 | "What bills, amendments, or executive orders affect a policy issue like health care or clean energy?" | `topic` → `entity/bill-diff` or `dashboard` | Home → Topics → Health care → Bill/rule **(2–3 steps)**. |
| Q5 | "Which drugs and hospitals account for the most Medicare and Medicaid spending?" | `dashboard` (`medicare-medicaid-drugs`) | Home → Featured dashboards → Medicare & Medicaid **(1 step)**. |
| Q6 | "Has a lawmaker, judge, or official filed financial disclosures, stock trades, or travel reimbursements?" | `entity/member-of-congress` or `entity/federal-judge` or `dashboard` | Home search → Lawmaker/judge profile **(2 steps)**, or Home → Dashboards → Ethics group → Official disclosures **(2 steps)**. |
| Q7 | "What is the history of a major law (e.g., Clean Water Act) from U.S. Code to agency rules to court cases?" | `entity/popular-act` or `dashboard` (`popular-acts`) | Home search → Clean Water Act profile **(2 steps)**, or Home → Dashboards → Congress & Laws → Popular Acts **(2 steps)**. |
| Q8 | "How did the Supreme Court rule on a landmark case, and what federal rules face court challenges?" | `entity/court-case` or `dashboard` (`supreme-court-cases`) | Home search → Case profile **(2 steps)**, or Home → Dashboards → Courts → Supreme Court cases **(2 steps)**. |
| Q9 | "Which companies hold federal contracts, parent-subsidiary links, board interlocks, or bankruptcies?" | `entity/corporate-family` or `dashboard` | Home search → Company profile **(2 steps)**, or Home → Dashboards → Spending & Awards / Money & Lobbying **(2 steps)**. |
| Q10 | "How are two people, agencies, or companies connected across public records?" | Inline tool on `#/search` or `#/entity/<class>/<key>` *(no standalone tracer dashboard exists today)* | Home → Search (`#/search?q=<name>`) → **"Check how two names connect"** button **(2 steps)**, or Home → Search → Record profile in the connection graph → **"Open connection tracer"** **(3 steps)**. |

---

## (B) Site Map

**IA-02 (`SCRIPT`):** Every page type MUST have exactly one declared parent, a plain-English purpose, and the required outgoing links listed below. Enforced by `scripts/check-ia.ts` + `src/utils/destinationModel.ts`.

| Page type | Route pattern | Purpose | Parent | Required outgoing links |
|---|---|---|---|---|
| **Home** | `#/` | Search-first entry with featured dashboards, all topic links, and recent federal activity. | *(root)* | All 4 topic links, all 6 dashboard group index links, featured dashboards (≤ 6), Recent activity anchor, Search, Footer sitemap links. |
| **Dashboards index** | `#/dashboards` *(new — replaces hidden `Show all 30`)* | Complete directory of all 30 dashboards organized into the 6 groups (max 7 per group) with group jump links. | Home | All 30 dashboards (each in exactly 1 primary group), related Topic pages. |
| **Recent activity** | `#/activity` *(promoted from `#recent-activity` anchor; old hash redirects)* | Stream of recent filings, rules, orders, court dockets, and reports. | Home | Direct links to the underlying record profile (`entity/*`) or official source, plus the related dashboard. |
| **Topic briefing** | `#/topic/<slug>` | Cross-cutting policy briefing (e.g., Health care, Energy, Environment, Budget) connecting dashboards, agencies, bills, and rules. | Home → Topics (`#/dashboards` or Home strip) | ≥ 2 linked dashboards, ≥ 1 verified agency/concept/bill profile link (when live data exists), link back to all Topics. |
| **Dashboard** | `#/dashboard/<slug>` | Analytical overview + searchable live explorer table for one public-record dataset family. | Dashboards index → Group | Breadcrumb to Home / Dashboards / Group; ≥ 1 link to a related dashboard; ≥ 1 link to a related Topic (when applicable); profile links on every row naming an indexed record (Section E). |
| **Record profile** | `#/entity/<class>/<key>` | Unified public record dossier for one person, organization, court, agency, committee, law, rule, case, hearing, topic, or place. | Search results or originating Dashboard/Topic | Breadcrumb to Home / Record class / Name; links to every verified connected profile (Section E); ≥ 1 link to the relevant Dashboard for that record class. |
| **Search results** | `#/search?q=<term>` | Ranked federated results across records, topics, and dashboards with type filters. | Home | Matching Topics, matching Dashboards, matching Record profiles, optional connection tracer toggle. |
| **Not found** | any unmatched `#/...` | Honest missing-page or missing-record screen with search box and recovery links (no Retry button). | Home | Home, Dashboards index, Topics, Search input. |

**IA-03 (`SCRIPT`):** Every topic page and every dashboard MUST be reachable in **≤ 3 clicks** from `#/` via standard `<a href>` links (not hidden behind JS-only state toggles like `Show all 30`). Implemented in `src/components/HomeDashboardsSection.tsx`, `src/App.tsx` (footer), and `src/components/Header.tsx`; verified by `scripts/check-ia.ts`.

---

## (C) Dashboard Grouping (All 30 Dashboards)

Current state has **8** `InsightPillar` values (too fragmented for newcomers, with `money` holding 6 and `reference` holding internal-sounding tools). Two newcomer-friendly grouping options are offered below for Owner Decision #2 (**neither has been applied yet**). Both assign **1 primary group per dashboard** (secondary cross-references appear inside "Related dashboards", never duplicated as primary cards) and keep every group **≤ 7 dashboards**.

**IA-04 (`SCRIPT`):** Every dashboard in `src/data/dashboardDirectory.ts` MUST belong to exactly **1** primary group. No group may exceed **7** dashboards. Checked by `scripts/check-ia.ts`.

### Option A — 6 Groups (Max 7 per Group)

| Group (newcomer name) | Count | Current ID | Plain-English Title | Proposed URL slug (Section H) |
|---|---:|---|---|---|
| **1. Budget & Federal Spending** | **3** | `insight-budget` | Federal budget, debt, and CBO history | `federal-budget` |
| | | `insight-contracting-atlas` | Federal awards, exclusions, and GSA leases | `awards-and-leases` |
| | | `insight-office-spending` | House allowances and committee reports | `house-office-spending` |
| **2. Money, Lobbying & Influence** | **7** | `insight-money-influence` | Lobbying filings and FEC outside spending | `lobbying-and-outside-spending` |
| | | `insight-jfc-coalitions` | Joint fundraising and leadership PACs | `joint-fundraising-and-pacs` |
| | | `insight-nonprofit-grant-flow` | Political organization filings (IRS 527) | `irs-political-groups` |
| | | `insight-corporate-shadow-footprint` | Corporate parent and committee links | `corporate-parents-and-pacs` |
| | | `insight-ownership-interlocks` | SEC 10% ownership and corporate boards | `sec-ownership-and-boards` |
| | | `insight-fec-fara-enforcement` | FEC legal matters and lobbying disclosures | `fec-legal-and-lobbying-reports` |
| | | `insight-foreign-footprint` | Foreign agent registrations (DOJ FARA) | `foreign-agent-registrations` |
| **3. Ethics & Disclosures** | **4** | `insight-revolving-door` | Witness appearances and financial disclosures | `witness-and-disclosure-matches` |
| | | `insight-three-branch-trading` | Official financial disclosure transactions | `official-financial-disclosures` |
| | | `insight-judicial-recusal` | Judicial disclosures and travel | `judicial-disclosures-and-travel` |
| | | `insight-pre-flagged-conflicts` | Former officials and source disagreements | `former-officials-and-data-flags` |
| **4. Congress & Laws** | **5** | `insight-scorecards` | Advocacy scorecards and congressional votes | `scorecards-and-votes` |
| | | `insight-bill-diffs` | Changes between bill versions | `bill-version-changes` |
| | | `insight-hearing-intelligence` | Congressional hearings and witness appearances | `hearings-and-witnesses` |
| | | `insight-popular-act-churn` | Popular Acts index and U.S. Code references | `popular-acts-and-us-code` |
| | | `insight-exec-leg-friction` | Executive orders and White House bill statements | `executive-orders-and-statements` |
| **5. Agencies, Rules & Health Care** | **5** | `insight-rulemaking` | Federal rulemaking and OIRA reviews | `federal-rulemaking` |
| | | `insight-telecom-independent` | FCC filings and proceedings | `fcc-filings` |
| | | `insight-gao-oversight` | GAO audits and open recommendations | `gao-recommendations` |
| | | `insight-healthcare` | Medicare and Medicaid drug spending and hospitals | `medicare-medicaid-drugs` |
| | | `insight-provider-integrity` | Industry payments to clinicians | `clinician-industry-payments` |
| **6. Courts & Reference Tools** | **6** | `insight-judiciary-precedent` | Supreme Court cases and votes | `supreme-court-cases` |
| | | `insight-loper-bright-risk` | Agency regulations and administrative court challenges | `agency-court-challenges` |
| | | `insight-corporate-distress` | Bankruptcy filings and SEC corporate reports | `bankruptcy-and-sec-reports` |
| | | `insight-agency-lineage` | Federal agency history and reorganizations | `agency-history` |
| | | `insight-topic-atlas` | Federal policy topic vocabularies | `policy-topic-vocabularies` |
| | | `insight-catalog-integrity` | Entity matching and identifier verification | `identifier-verification` |

**Total: 3 + 7 + 4 + 5 + 5 + 6 = 30 dashboards. Maximum group size: 7.** *(Trade-off: Group 6 mixes courts, company bankruptcy/SEC reports, agency history, and reference tools.)*

### Option B — 7 Groups (Max 6 per Group; Recommended)

Splits company ownership/reports out of both **Elections & lobbying** and **Courts**, and moves agency history next to federal agencies so each group holds a clearer subject:

| Group (newcomer name) | Count | Current IDs (without `insight-` prefix) |
|---|---:|---|
| **1. Budget & spending** | **3** | `budget`, `contracting-atlas`, `office-spending` |
| **2. Elections & lobbying** | **5** | `money-influence`, `jfc-coalitions`, `nonprofit-grant-flow`, `fec-fara-enforcement`, `foreign-footprint` |
| **3. Companies & ownership** | **3** | `corporate-shadow-footprint`, `ownership-interlocks`, `corporate-distress` |
| **4. Ethics & disclosures** | **4** | `revolving-door`, `three-branch-trading`, `judicial-recusal`, `pre-flagged-conflicts` |
| **5. Congress & laws** | **5** | `scorecards`, `bill-diffs`, `hearing-intelligence`, `popular-act-churn`, `exec-leg-friction` |
| **6. Agencies, rules & health care** | **6** | `rulemaking`, `telecom-independent`, `gao-oversight`, `healthcare`, `provider-integrity`, `agency-lineage` |
| **7. Courts & reference** | **4** | `judiciary-precedent`, `loper-bright-risk`, `topic-atlas`, `catalog-integrity` |

**Total: 3 + 5 + 3 + 4 + 5 + 6 + 4 = 30 dashboards. Maximum group size: 6.** *(Connection tracer note: no standalone `connection-tracer` dashboard exists today; `src/components/InsightDashboardView.tsx:277` contains an unused conditional branch for `insight.id === 'insight-connection-tracer'`, while the live tool is embedded inside Search Results and in-graph record profiles — see Q10.)*

### Overlap Analysis & Merge/Split Recommendations (Zero Data Removed)

| Overlapping cluster | Current dashboards | Overlap measured | Recommendation (data preserved) |
|---|---|---|---|
| **FEC / Lobbying / Outside Spending** | `money-influence`, `jfc-coalitions`, `nonprofit-grant-flow`, `fec-fara-enforcement`, `foreign-footprint` (5 dashboards) | All 5 pull from FEC committees, Senate LDA, IRS 527, or DOJ FARA. `fec-fara-enforcement` mixes two unrelated tables (FEC MURs + LD-203 convictions). | **Keep separate URLs for now** (each has its own explorer dataset), **rename** `fec-fara-enforcement` to drop `fara` from its slug/title (it has no FARA data!), and add a "Related" strip linking all 5. Optional Phase 2 merge: fold `jfc-coalitions` + `nonprofit-grant-flow` as tabs inside a single "Campaign committees & 527s" dashboard (redirecting old slugs). |
| **Financial Disclosures (3 branches)** | `revolving-door`, `three-branch-trading`, `judicial-recusal` (3 dashboards) | All 3 surface financial disclosure filings; `revolving-door` mixes witness testimony (also in `hearing-intelligence`) with disclosures. | **Merge view option, keep all rows:** consolidate witness-lobbyist matches under `hearings-and-witnesses` (tab 2) and keep `official-financial-disclosures` as the single hub with tabs for Senate, House, Executive (OGE), and Judicial travel (redirecting `judicial-disclosures-and-travel` → `?tab=judicial`). Zero rows removed. |
| **Courts & Agency Lawsuits** | `judiciary-precedent`, `loper-bright-risk`, `corporate-distress` (3 dashboards) | `judiciary-precedent` = Supreme Court (SCDB); `loper-bright-risk` = APA district/appellate dockets + CFR; `corporate-distress` = 2022 bankruptcy archive + live SEC filings. | **Move `corporate-distress` to *Companies & ownership* (Option B)** because readers searching SEC 10-Ks do not expect to look under Courts. Keep `supreme-court-cases` and `agency-court-challenges` separate (SCOTUS vs. APA administrative dockets) with mutual cross-links. |
| **Reference vs. Health Care vs. Agencies** | Option A pairs 3 agency + 2 health dashboards (`5`); Option B adds `agency-lineage` (`6`) and trims Courts & reference (`4`). | Cleanly keeps every group ≤ 6 (Option B) or ≤ 7 (Option A) without creating a tiny 2-item group. | Decide between Option A (6 groups) and Option B (7 groups) in Owner Decision #2. |

**IA-05 (`REVIEW`):** A dashboard's title, description, and URL slug MUST reflect only datasets actually queried by its server builder (e.g., `fec-fara-enforcement` contains zero FARA rows and MUST NOT say "FARA" in its slug or title). Reviewed in `src/data/dashboardDirectory.ts` and `src/server/explorers/datasets/`.

---

## (D) Global Navigation, Footer & Breadcrumbs

**IA-06 (`SCRIPT`):** Top header (`src/components/Header.tsx`) MUST contain at most **5 primary internal destinations** plus external catalog utility links, fitting on **1 row at `1280px`** and **2 compact rows (no horizontal overflow, 44px touch targets) at `390px`**:
- **Desktop (`1280px`):** `CivicLedger` (home link) | `Dashboards` (`#/dashboards`), `Topics` (`#/dashboards#topics` or `#/topics`), `Activity` (`#/activity`), `Search` (`#/search`) | `Connect to AI` (ext), `Data catalog` (ext).
- **Phone (`390px`):** Row 1: `CivicLedger` + `Catalog` (ext). Row 2: `Dashboards`, `Topics`, `Activity`, `Search` (4 short single-word links, `min-h-11`, `whitespace-nowrap`, `gap-x-2`).

**IA-07 (`SCRIPT`):** `aria-current="page"` MUST be set on the exact active top-nav link for **every** page type — **not** only on dashboards:
- `#/` → brand link (`CivicLedger home`) carries `aria-current="page"`; none of the section links do.
- `#/dashboards`, `#/dashboard/*` → `Dashboards` carries `aria-current="page"`.
- `#/topics`, `#/topic/*` → `Topics` carries `aria-current="page"`.
- `#/activity`, `#recent-activity` → `Activity` carries `aria-current="page"`.
- `#/search*` → `Search` carries `aria-current="page"`.
- `#/entity/*` → no primary nav tab carries `aria-current="page"` (or `Search`? Recommendation: none, breadcrumb shows record class with `aria-current="page"` on final item).
- Not found → none.  
Implemented in `src/App.tsx` + `src/components/Header.tsx`. Verified by `scripts/check-ia.ts`.

**IA-08 (`SCRIPT`):** Every non-home page (`dashboards`, `dashboard`, `topics`, `topic`, `activity`, `entity`, `search`, `not-found`) MUST render a `<nav aria-label="Breadcrumb">` directly above the page `<h1>` (`src/components/ui/Breadcrumb.tsx`, new):
- Home: *(no breadcrumb)*.
- Dashboards index: `Home / Dashboards`
- Dashboard: `Home / Dashboards / <Group name> / <Dashboard title>` (group links to `#/dashboards?group=<groupSlug>`)
- Topic: `Home / Topics / <Topic name>`
- Activity: `Home / Recent activity`
- Record profile: `Home / <Record class label> / <Record title>` (class label links to `#/search?q=&type=<class>` or filtered index; final item uses `aria-current="page"`)
- Search: `Home / Search`
- At **`390px`**, breadcrumbs wrap cleanly or truncate only the current item with `min-w-0` — **zero horizontal overflow**, **no single-line clipping of ancestors**. The final crumb ALWAYS has `aria-current="page"` and is plain text (not a link).

**IA-09 (`SCRIPT`):** The site footer (`src/App.tsx`) MUST include internal links to **Home**, **All 30 dashboards**, **all Topic briefings**, **Recent activity**, and **Search**, alongside the existing external `Data catalog` and `Catalog JSON` links. This guarantees zero orphan topic or dashboard index pages even from deep record pages.

**IA-10 (`REVIEW`):** The contextual Back button may stay beside or below the breadcrumb when navigating from search/another page (to preserve scroll restoration), but it MUST NEVER replace the persistent breadcrumb (which reflects site hierarchy, not browser history). Implemented in `src/components/AppMainRouter.tsx`.

---

## (E) Linking Rules for All 22 Record Types (+ Proposed Split Types)

**IA-11 (`SCRIPT`):** Every dashboard table row and explorer row that names a record belonging to an indexed profile type MUST link to that profile using `cellDestinations` (never plain text, never a `search` fallback when an exact profile key exists). Verified by `scripts/check-ia.ts` on page 1 of all 30 explorers.

**IA-12 (`SCRIPT`):** When a referenced profile key does *not* resolve in the live index (Section F), render **plain text** (or a clearly labeled `Search "<name>"` button — never a broken `#/entity/...` anchor). Enforced by `src/server/dossiers/linkValidator.ts` (proposed shared helper).

**IA-13 (`REVIEW`):** Every profile builder in `src/server/dossiers/archetypes/` MUST expose all verified outgoing links for its type per the table below, using the exact field listed. When a record genuinely has zero linked records (e.g., 847,959 orgs outside the 68,437-node graph), show an explicit plain-language empty note: *"No linked federal filings or board records appear for this record in the current release."*

### Linking Contract for All 22 Record Types

| # | Archetype ID | Primary key field | Must link to (target archetypes) | Field / table used | Empty fallback |
|---|---|---|---|---|---|
| 1 | `member-of-congress` | `bioguide_id` | `congressional-committee`, `pac-committee`, `bill-diff`, `place-district`, `hearing-video` | `committee_member_of`, `principal_campaign_committee`, sponsor/cosponsor bills, `state+district` | Note: "No linked committees/bills found in this release" + link to `scorecards-and-votes` dashboard. |
| 2 | `federal-judge` | `fjc_nid` | `court` *(proposed split from `corporate-family`)*, `court-case`, `corporate-family` (disclosed holdings/recusals) | `judge_of`, `appointed_to`, SCDB/CourtListener opinions, financial disclosures | Note stating FJC seat dates with no linked disclosure/opinion rows + link to `judicial-disclosures-and-travel`. |
| 3 | `executive-official` | `nomination_id` / `person:*` | `federal-agency`, `congressional-committee`, `hearing-video`, `corporate-family` | `former_official_of`, Senate nomination hearings, OGE disclosures | Plain-text role dates + link to `witness-and-disclosure-matches`. |
| 4 | `lobbyist-witness` | `witness_key` / `lda_lobbyist_id` / `person:*` | `corporate-family`, `congressional-committee`, `hearing-video`, `federal-agency`, `foreign-principal` | `testified_representing`, `former_official_of`, LDA registrant/client IDs | Plain-text appearance count + link to `hearings-and-witnesses`. |
| 5 | `corporate-insider` | `person_id` / `sec_cik` | `corporate-family`, `nonprofit-527` | `director_of`, `officer_of`, `ten_percent_owner_of` | Note: "No other board or 10% ownership links in the current release." |
| 6 | `healthcare-provider` | `npi` | `corporate-family` (Open Payments manufacturers), `hospital-research` (affiliations) | CMS Open Payments `manufacturer_name` resolved to `org:*` | Note + link to `clinician-industry-payments`. |
| 7 | `corporate-family` | `org:*` / `uei` / `cik` | `pac-committee`, `federal-agency`, `court-case`, `federal-rule`, `corporate-insider`, `lobbyist-witness`, parent/child `corporate-family` | `ultimate_parent`, `connected_organization`, `director_of`, `officer_of`, `ten_percent_owner_of`, `testified_representing`, OIRA meetings | Note: "No linked federal filings or board records appear for this organization in the current release." + SAM/SEC identifiers. |
| 8 | `nonprofit-527` | `ein` / `org:*` | `corporate-insider`, `pac-committee`, `corporate-family` (grant recipients/donors) | IRS 990 / 8872 EIN crosswalk & officers | Note + link to `irs-political-groups`. |
| 9 | `pac-committee` | `fec_committee_id` / `org:*` | `corporate-family`, `member-of-congress`, connected `pac-committee` (JFC) | `connected_organization`, `principal_campaign_committee`, JFC links | Note + link to `joint-fundraising-and-pacs`. |
| 10 | `hospital-research` | `ccn` / `ror_id` / `ipeds_unitid` | `corporate-family` (Open Payments firms), `place-district`, `federal-agency` (grantors) | Teaching-hospital Open Payments + CMS cost report location | Note + link to `medicare-medicaid-drugs`. |
| 11 | `federal-agency` | `agency_anchor` / `fr_id` | Predecessor/successor `federal-agency`, `federal-rule`, `executive-order`, `lobbyist-witness`, `atlas-concept` (validated!) | `agencySuccessors`, OIRA rules, `former_official_of`, verified `atlas.exact` | Note + link to `agency-history` or `federal-rulemaking`. |
| 12 | `foreign-principal` | `fara_principal` / `country` | `lobbyist-witness` (registrants), `corporate-family` (matched orgs) | DOJ FARA registrant crosswalk | Plain-text country summary + link to `foreign-agent-registrations`. |
| 13 | `congressional-committee` | `system_code` / `org:*` | `member-of-congress`, `hearing-video`, `bill-diff`, `lobbyist-witness` | `committee_member_of`, committee hearing events, referred bills | Note + link to `hearings-and-witnesses` or `house-office-spending`. |
| 14 | `popular-act` | `table3_key` / `name_key` | `usc-section`, `federal-rule`, `court-case`, `bill-diff` | U.S. Code Table 3 citations, cross-references | Plain-text see-also labels + link to `popular-acts-and-us-code`. |
| 15 | `usc-section` | `usc_key` | `popular-act`, `federal-rule`, `court-case` | CFR authority citations, statutory editions | Plain-text citation range + link to `popular-acts-and-us-code`. |
| 16 | `bill-diff` | `bill_id` | `member-of-congress` (sponsor), `congressional-committee`, `atlas-concept` (validated!), `executive-order` (SAP) | Sponsor `bioguide_id`, committee code, CRS subjects mapped via `atlas.exact` | Note + link to `bill-version-changes`. |
| 17 | `federal-rule` | `rin` / `docket_id` | `federal-agency`, `executive-order`, `popular-act` / `usc-section`, `corporate-family` (OIRA meeting attendees) | `agency_id` validated in `data.agencies`, EO authority, meeting org crosswalk | Note + link to `federal-rulemaking`. |
| 18 | `executive-order` | `executive_order_number` | `federal-rule`, `federal-agency`, `bill-diff` | Federal Register citing rules, agency refs | Note + link to `executive-orders-and-statements`. |
| 19 | `court-case` | `docket_id` / `scdb_id` | `court` *(proposed)*, `federal-judge`, `popular-act` / `usc-section`, `corporate-family` (litigants) | CourtListener court ID, FJC NIDs, statutory citations | Note + link to `supreme-court-cases` or `agency-court-challenges`. |
| 20 | `hearing-video` | `event_id` | `congressional-committee`, `member-of-congress`, `lobbyist-witness`, `corporate-family` | `committee_code`, witness roster matched to graph | Plain-text transcript/video metadata + link to `hearings-and-witnesses`. |
| 21 | `atlas-concept` | `atlas_concept_id` / exact label | Related `atlas-concept`, `bill-diff`, `federal-rule`, `federal-agency` | `atlasRelations` (`3,629` edges), matched bills/rules | Note + link to `policy-topic-vocabularies`. |
| 22 | `place-district` | `district_geoid` / `zip_code` | `member-of-congress`, `hospital-research`, `corporate-family` (major awardees/leases) | District-to-member table, GSA leases, CMS hospitals | Note + link to `awards-and-leases`. |

### Immediate Fixes Required on the 6 Dashboards With 0 Profile Links
1. `insight-healthcare` (`healthcareExplorer.ts`): link drug manufacturers to `corporate-family` when matched in `orgMetaById` (replace search-only links where exact match exists) and hospitals to `hospital-research`.
2. `insight-fec-fara-enforcement` (`fecFaraEnforcementExplorer.ts`): link FEC committees to `pac-committee` via `fec_committee_id` and LD-203 registrants to `corporate-family` / `lobbyist-witness`.
3. `insight-three-branch-trading` (`threeBranchTradingExplorer.ts`): link lawmakers to `member-of-congress` (`bioguide_id`), judges to `federal-judge` (`fjc_nid`), executive filers to `executive-official`.
4. `insight-loper-bright-risk` (`loperBrightRiskExplorer.ts`): link challenged agencies to `federal-agency` (validated) and dockets to `court-case`.
5. `insight-telecom-independent` (`telecomIndependentExplorer.ts`): link FCC filers to `corporate-family` (when matched) and bureaus to `federal-agency` (`FCC`).
6. `insight-corporate-distress` (`corporateDistressExplorer.ts`): link SEC issuers to `corporate-family` (`sec_cik`) and bankruptcy dockets to `court-case`.

---

## (F) Dead-Link Prevention

**IA-14 (`SCRIPT`):** Every server builder that constructs `{ kind: 'archetype', archetype, key }` MUST pass the candidate through a single central validator (`src/server/dossiers/linkValidator.ts`, proposed) backed by `getMultiCatalogData()` **before** returning the destination to the client.  
Validation rules by target type:
- `federal-agency`: key must match an anchor/FR ID in `data.agencies` (`472`), or an `org:*` in `data.agencyByOrg` (`442`). If the `org:*` has `org_kind === 'congressional_committee'` (like `org:a4b26a25055d4407`), **reroute** to `congressional-committee` instead of emitting a broken `federal-agency` link! If the raw string is an unknown acronym (`DO`, `OAR`), emit plain text (never a link).
- `atlas-concept`: key must exist in `data.atlas.exact` (`34,543` concepts). Never emit raw LDA issue names (`Trade`, `Budget and appropriations`) unless an explicit curated alias maps them to a real concept ID; otherwise render plain text or a `search` button.
- `congressional-committee`: key must exist in `data.committees.lookup` or `data.committeeOrgIdByCode`.
- `corporate-family` / `court` / `pac-committee`: key must exist in `data.orgMetaById` and its `org_kind` MUST match the target route class (Section I).
- `member-of-congress`, `federal-judge`, `popular-act`, `bill-diff`, `federal-rule`, `executive-order`, `court-case`, `hearing-video`, `place-district`, `healthcare-provider`, `hospital-research`, `nonprofit-527`, `foreign-principal`: validate against the corresponding lookup table or return `undefined` (plain text).

**IA-15 (`SCRIPT`):**
1. **Server (`src/server/routes/entityRoutes.ts`):** `GET /api/entities/:archetype/:key` MUST return **HTTP 404** (not HTTP 200) with JSON `{ notFound: true, ... }` when a record is missing or invalid, so crawlers, monitors, and link checkers detect dead links from HTTP status alone.
2. **Client (`src/hooks/useArchetypeDossier.ts` + `src/components/LiveArchetypeView.tsx`):** When the API returns **HTTP 404** (`ApiError` with `status === 404` / `kind === 'not-found'`), the profile page MUST render **`<NotFoundView />` with NO Retry / Try again button** — **never** the generic error view (`<ProfileStatusBlock />`).
   - *Current code gap to fix during implementation:* `src/utils/api.ts:53-59` throws `ApiError({ kind: 'not-found', retryable: false, status: 404 })`, `useArchetypeDossier.ts:139-145` stores it in `state.error` instead of setting `dossier.notFound`, and `LiveArchetypeView.tsx:299` only renders `<NotFoundView />` when `dossier && dossier.notFound` is truthy — so returning HTTP 404 today falls into `<ProfileStatusBlock />` at line 340 instead of `<NotFoundView />`. Both client and server must be updated together.

**IA-16 (`SCRIPT`):** `scripts/check-ia.ts` crawls all 49+ core routes plus a deterministic sample of ≥ 70 outgoing internal `#/entity/`, `#/dashboard/`, and `#/topic/` links from live responses and fails if **any** returns HTTP 404 or `notFound: true`. Target: **0 dead links**.

---

## (G) One Name Per Thing (Single Source of Truth)

**IA-17 (`SCRIPT`):** Every dashboard, topic, group, and record class MUST have **one** canonical record in a single source-of-truth file from which page `<h1>`, header/menu label, breadcrumb crumb, search result title, `<title>`, and URL slug are all derived:
- Dashboards & groups: `src/data/dashboardDirectory.ts` (single table containing `id`, `slug`, `legacyIds`, `group`, `title`, `shortLabel`, `kicker`, `cardSummary`, `relatedDashboardIds`, `relatedTopicIds`, `searchKeywords`).
- Topics: `src/data/insightsAndTopics.ts` (`id`, `slug`, `name`, `shortLabel`, `subtitle`, `insightIds`, `keywords`).
- Record types/classes (singular, plural, URL slug): `src/data/recordTypeLabels.ts` + `src/data/archetypeRegistry.ts` (consolidated; no inline duplicate maps in `useCivicRouter.ts` or `Header.tsx`).

**IA-18 (`SCRIPT`):** For every dashboard and topic, `document.title` MUST equal `<canonical title> · CivicLedger`, the rendered `<h1>` MUST equal `<canonical title>`, and the final breadcrumb item MUST equal `<canonical title>`. Verified by `scripts/check-ia.ts`.

**IA-19 (`REVIEW`):** Do not use internal task IDs (`P3-07`, `S11`, `T14`), internal model names (`archetype`, `engine`, `lens`), or mismatched acronyms (`fara` on a non-FARA page) in any reader-facing label, title, breadcrumb, or URL.

---

## (H) Readable URL Slugs for All 30 Dashboards (+ Redirects)

**IA-20 (`SCRIPT`):** All internal links, `<a href>` attributes, and `buildAppRouteHash()` MUST emit the canonical readable slug (`#/dashboard/<slug>`). Old `#/dashboard/insight-*` URLs MUST be accepted by `parseAppHashRoute()` and **immediately replaced (`history.replaceState`)** to the canonical slug while preserving query params (`?q=`, `?tab=`, `?sort=`, `?dir=`, `?page=`). Slugs MUST use plain words with **no form numbers or agency jargon** (`LD-203`, `OIRA`, `527`), though widely known agency acronyms (`FEC`, `SEC`, `IRS`, `FCC`, `GAO`) may stay. No dashboard or topic slug may collide with a reserved top-level route word (`dashboards`, `dashboard`, `topics`, `topic`, `activity`, `search`, `entity`, `entities`, `api`, `home`, `not-found`, `explore-dashboards`, `recent-activity`). Implemented in `src/data/dashboardDirectory.ts` (`legacyIds`), `src/utils/destinationModel.ts`, and `src/hooks/useCivicRouter.ts`.

| # | Old ID (redirects permanently) | New canonical URL slug | Change reason |
|---:|---|---|---|
| 1 | `insight-budget` | `federal-budget` | Drop `insight-` prefix |
| 2 | `insight-money-influence` | `lobbying-and-outside-spending` | Specific plain words |
| 3 | `insight-rulemaking` | `federal-rulemaking` | Drops agency jargon `OIRA` |
| 4 | `insight-healthcare` | `medicare-medicaid-drugs` | Accurate (not all healthcare) |
| 5 | `insight-revolving-door` | `witness-and-disclosure-matches` | Matches actual content (no longer misleading) |
| 6 | `insight-scorecards` | `scorecards-and-votes` | Plain words |
| 7 | `insight-contracting-atlas` | `awards-and-leases` | Drops jargon `atlas` |
| 8 | `insight-agency-lineage` | `agency-history` | Drops jargon `lineage` |
| 9 | `insight-office-spending` | `house-office-spending` | House-only (accurate) |
| 10 | `insight-foreign-footprint` | `foreign-agent-registrations` | Drops jargon `footprint` |
| 11 | `insight-corporate-shadow-footprint` | `corporate-parents-and-pacs` | Removes old internal `shadow-footprint` |
| 12 | `insight-ownership-interlocks` | `sec-ownership-and-boards` | Drops jargon `interlocks`; keeps well-known `SEC` |
| 13 | `insight-nonprofit-grant-flow` | `irs-political-groups` | Drops tax-code number `527`; keeps well-known `IRS` |
| 14 | `insight-jfc-coalitions` | `joint-fundraising-and-pacs` | Spells out `JFC` |
| 15 | `insight-fec-fara-enforcement` | `fec-legal-and-lobbying-reports` | Removes false `fara` and form number `ld203`; keeps well-known `FEC` |
| 16 | `insight-pre-flagged-conflicts` | `former-officials-and-data-flags` | Removes old internal `pre-flagged-conflicts` |
| 17 | `insight-three-branch-trading` | `official-financial-disclosures` | Drops misleading `trading`-only name |
| 18 | `insight-judicial-recusal` | `judicial-disclosures-and-travel` | Accurate (no recusal rulings dataset) |
| 19 | `insight-bill-diffs` | `bill-version-changes` | Plain words (`diffs` → `changes`) |
| 20 | `insight-hearing-intelligence` | `hearings-and-witnesses` | Drops jargon `intelligence` |
| 21 | `insight-popular-act-churn` | `popular-acts-and-us-code` | Drops jargon `churn` |
| 22 | `insight-exec-leg-friction` | `executive-orders-and-statements` | Removes old internal `exec-leg-friction` |
| 23 | `insight-loper-bright-risk` | `agency-court-challenges` | Removes old internal `loper-bright-risk` |
| 24 | `insight-telecom-independent` | `fcc-filings` | Drops internal `independent`; keeps well-known `FCC` |
| 25 | `insight-gao-oversight` | `gao-recommendations` | Keeps well-known `GAO` |
| 26 | `insight-provider-integrity` | `clinician-industry-payments` | Drops vague `integrity` |
| 27 | `insight-judiciary-precedent` | `supreme-court-cases` | Plain words |
| 28 | `insight-corporate-distress` | `bankruptcy-and-sec-reports` | Drops jargon `distress`; keeps well-known `SEC` |
| 29 | `insight-topic-atlas` | `policy-topic-vocabularies` | Drops jargon `atlas` |
| 30 | `insight-catalog-integrity` | `identifier-verification` | Drops internal `catalog-integrity` |

*(Topic slugs likewise drop the `topic-` prefix: `energy`, `health-care`, `environment`, `budget`, redirecting `topic-energy`, `topic-healthcare`, `topic-environment`, `topic-budget`.)*

**Route-word collision check (verified 2026-12-21):** Reserved route words checked: `dashboards`, `dashboard`, `topics`, `topic`, `activity`, `search`, `entity`, `entities`, `api`, `home`, `not-found`, `explore-dashboards`, `recent-activity`. **0 collisions** across all 30 proposed dashboard slugs and 4 topic slugs (dashboard slug `federal-budget` is distinct from topic slug `budget`; `policy-topic-vocabularies` is distinct from `topic`/`topics`). Note: `scripts/check-ia.ts` enforces zero collisions and rejects form/code numbers (`ld203`, `8872`, `527`, `oira`, `scdb`, `efd`) in slugs.

---

## (I) Record-Class Disambiguation Rules & Measured Impact

Measured across **all 916,396 rows** of `spicyentities.organization_crosswalk` (`data.orgMetaById`) in `getMultiCatalogData()`. Every rule uses **structured catalog fields**, **never** regex matches on `canonicalName`.

**Why name regexes fail (measured):** **64** non-court orgs contain `District Court`, `Circuit Court`, `Bankruptcy Court`, `Supreme Court`, `Court of Appeals`, or `Court of Federal Claims` in `canonicalName` — e.g., `TEP FLINT BANKRUPTCY COURT LLC` (`sam_registrant`), `MOUNTAIN CIRCUIT COURT APPOINTED SPECIAL ADVOCATES` (`sam_registrant`), `LAWYERS COMMITTEE FOR THE SUPREME COURT` (`political_committee`), and county clerks/state courts in SAM.gov. Using `org_kind` avoids all 64 false positives.

**IA-21 (`SCRIPT`):** Record class routing (`src/server/dossiers/registry.ts` + `src/server/graph/graphSearch.ts` + `src/server/explorers/`) MUST classify every `org:*` entity strictly in the precedence order below. Old `#/entity/corporate-family/<court-org-id>` links MUST redirect to `#/entity/court/<court-org-id>` (or the new class) so bookmarks never break.

| Precedence | Rule (structured data fields) | Target record class | Records in `orgMetaById` moved from `corporate-family` | In graph (`edgeCount > 0`) | Example |
|---:|---|---|---:|---:|---|
| 1 | `org_kind === 'court'` | **`court`** *(new archetype #23, or sub-class of legal-policy)* | **243** | **115** | `Supreme Court of the United States` (`org:6c6ab6a741ef4ab8`), `District Court, N.D. Illinois` (`org:03fcc9e80666f237`) |
| 2 | `org_kind === 'federal_agency'` (via `data.agencyByOrg` or direct `orgMetaById` match) | **`federal-agency`** | **2** unmapped (`442` already mapped; `444` total `federal_agency` orgs) | **279** | `Cybersecurity and Infrastructure Security Agency` (`CISA`), `Marine Minerals Administration` (`MMA`) |
| 3 | `org_kind === 'congressional_committee'` (or present in `data.committeeOrgIdByCode`) | **`congressional-committee`** | **240** in crosswalk (+ **577** committee codes outside crosswalk already routed correctly) | **234** | `Energy and Commerce Committee` (`org:a4b26a25055d4407`, `hsif00`) |
| 4 | `org_kind === 'political_committee'` or `'fec_noncommittee_filer'` | **`pac-committee`** | **90,085** (`87,730` + `2,355`) | **51,820** | FEC committees & non-committee filers |
| 5 | `org_kind === 'irs_exempt_organization'` | **`nonprofit-527`** | **6,698** | **1** | IRS 990 / 527 exempt organizations |
| 6 | `org_kind` in `{ 'postsecondary_institution', 'postsecondary_system', 'education_organization', 'healthcare_organization' }` | **`hospital-research`** (or keep as sub-label inside `corporate-family` — see Decision #4) | **10,183** (`8,143` + `714` + `1,325` + `1`) | **629** | Universities, colleges, education orgs |
| 7 | `org_kind` in `{ 'federal_agency_unit', 'federal_agency_registration', 'federal_government_registration' }` | Sub-label **"Federal office / unit"** on `federal-agency` *(if parent agency linked)* or `corporate-family` badge *(NOT wrongly labeled "Company")* | **488** (`36` + `28` + `424`) | **23** | `National Institutes of Health`, `Veterans Health Administration`, `Federal Highway Administration` |
| 8 | `org_kind` in `{ 'sec_registrant', 'fdic_insured_institution', 'sam_registrant' }` | **`corporate-family`** (company/registrant; badge shows `SEC issuer`, `FDIC bank`, or `SAM.gov registrant`) | **0 moved** (stays `corporate-family`: **808,015** rows: `14,674` SEC + `2,632` FDIC + `790,709` SAM) | **15,336** | `Eli Lilly and Company`, `TEP FLINT BANKRUPTCY COURT LLC` |

**Total check:** `243 + 444 + 240 + 90,085 + 6,698 + 10,183 + 488 + 808,015 = 916,396` (100% of `orgMetaById`, zero uncategorized rows!).  
**IA-22 (`SCRIPT`):** Because **`spicyentities.organization_crosswalk` has NO structured field distinguishing state/local governments from private SAM.gov registrants**, **all `790,709` `sam_registrant` rows MUST be labeled `"SAM.gov registrant"`** — **never** classified by name regex (consistent with **IA-21**), never `"State or local government registrant"` without a structured source column, never `"Federal agency"`, and never `"Company"`.
- *Structured-field check (measured 2026-12-21 against live `organization_crosswalk.parquet`, release `seed-v67-37f6048f37d4`, 19 columns: `org_id`, `as_of`, `canonical_name`, `org_kind`, `parent_org_id`, `status`, `audience`, `agency_id`, `agency_code`, `uei`, `ein`, `sec_cik`, `fec_committee_id`, `lda_registrant_id`, `lda_client_id`, `state`, `country`, `identifier_count`, `affiliated_person_count`):* across all `790,709` `sam_registrant` rows in `data.orgMetaById`, `agency_code` = `0`, `sec_cik` = `0`, `fec_committee_id` = `0`, `lda_registrant_id` = `0`, `lda_client_id` = `0`, `parent_org_id` = `0`, `ein` = `2,912`, `uei` = `790,709`, and `state` = `765,576` (location/mailing state only). If a future catalog release imports SAM.gov's structured entity/government-type code, `IA-22` may split out state/local governments using that structured field only.

---

## (J) How Search Results, Topics & Dashboards Relate

**IA-23 (`REVIEW`):** Route readers to the right surface based on query intent:

| Reader intent | Best destination | Order on Search Results page |
|---|---|---|
| **Specific named entity or ID** (e.g., `EPA`, `hr815-118`, `Eli Lilly`, `NPI 1234567890`) | **Record profile** (`#/entity/...`) | 1. Exact/top Record profile matches → 2. Related Topic → 3. Relevant Dashboards. |
| **Broad policy area** (e.g., `health care`, `clean water`, `energy grid`, `budget`) | **Topic briefing** (`#/topic/...`) | 1. Matching Topic briefing(s) → 2. Relevant Dashboards → 3. Matching individual Records. |
| **Analytical / aggregate question** (e.g., `lobbying spending`, `bill changes`, `GAO audits`, `FARA`) | **Dashboard** (`#/dashboard/...`) | 1. Matching Dashboard(s) → 2. Matching Topic → 3. Individual Records. |
| **Relationship question** (e.g., `A and B`, `connected to`) | **Connection tracer** *(inline tool — no standalone dashboard page today)* | Inline **"Check how two names connect"** button at the top of `#/search` (`SearchResultsView.tsx:183`); on in-graph profiles (`dossier.inConnectionGraph`), **"Open connection tracer"** (`#dossier-connection-tracer`, `LiveArchetypeView.tsx:131-159`). |

**IA-24 (`SCRIPT`):** Every Topic page MUST link to at least **2** relevant dashboards **and** at least **1** live indexed profile (when data exists); every Dashboard MUST link to at least **1** related dashboard and (when applicable) its parent Topic page. Verified by `scripts/check-ia.ts`.

**IA-25 (`SCRIPT`):** Search results (`src/components/SearchResultsView.tsx`) MUST deduplicate records that resolve to the same canonical ID and MUST label each result with its corrected record class (Section I — e.g., `Court`, not `Company`).

---

## (K) Enforcement (`check:ia` & CSV Audit Columns)

**IA-26 (`SCRIPT`):** Add `scripts/check-ia.ts` (wired as `"check:ia": "tsx scripts/check-ia.ts"` in `package.json`) covering **all `SCRIPT` rules** above at **`390×844` (phone)** and **`1280×800` (desktop)** against the production `dist/` build:
1. All 30 dashboards assigned to exactly 1 group; no group > 7 dashboards (`IA-04`).
2. All 30 dashboards, all Topic pages, Recent activity, and Search reachable in ≤ 3 clicks from `#/` via standard `<a href>` links (`IA-01`, `IA-03`, `IA-09`).
3. Every dashboard and topic has a unique canonical `slug` with no form numbers or agency jargon (`ld203`, `8872`, `527`, `oira`, `scdb`, `efd`), zero collisions with reserved route words, zero duplicate `legacyIds`, and matching `<h1>` / `<title>` / final breadcrumb (`IA-17`, `IA-18`, `IA-20`).
4. Old `insight-*` and `topic-*` hashes redirect cleanly via `replaceState` to canonical slugs (`IA-20`).
5. Breadcrumb landmark (`nav[aria-label="Breadcrumb"]`) present on every non-home route; `aria-current="page"` accurate on Header and Breadcrumb at both `390px` and `1280px` (`IA-07`, `IA-08`).
6. Page 1 of every one of the 30 dashboard explorers emits ≥ 1 profile link where the dataset names indexed records (`IA-11`).
7. Dead-link crawl: ≥ 70 sampled internal `#/entity/`, `#/dashboard/`, `#/topic/` links return HTTP 200 and `notFound !== true` (`IA-14`, `IA-15`, `IA-16`).
8. `GET /api/entities/:archetype/:key` returns **HTTP 404** for unknown or wrong-class keys, **and** opening that URL in the browser renders `<NotFoundView />` with **no Retry / Try again button** (`IA-15`).
9. Record-class classification check: `org:6c6ab6a741ef4ab8` (Supreme Court) ≠ `corporate-family`; `org:a4b26a25055d4407` (Energy & Commerce) = `congressional-committee`; `org:0a84630e62b97cf8` (Tep Flint Bankruptcy Court LLC) = `corporate-family` labeled `"SAM.gov registrant"` (`IA-21`, `IA-22`).

**Failure criteria:** `check:ia` exits non-zero (`exit 1`) on **any** single failure above — zero warnings-as-pass for dead links, orphan pages, >7-item groups, missing breadcrumbs, wrong `aria-current`, Retry on 404, slug collisions, or misclassified courts.

### How Each IA Rule Is Checked at `390×844` and `1280×800`

| Rule | Mode | How checked at `390×844` (phone) | How checked at `1280×800` (desktop) |
|---|---|---|---|
| **IA-01** | `SCRIPT` | Rendered link-graph BFS from `#/` confirms Q1–Q10 ≤ 3 taps with no `Show all 30` and no hidden desktop-only link. | Same BFS over rendered `<a href>` graph from `#/` confirms Q1–Q10 ≤ 3 clicks. |
| **IA-02** | `SCRIPT` | Load each page type at 390px; verify required outgoing links are visible and reachable (not `display: none`). | Load each page type at 1280px; verify required outgoing links exist in the rendered DOM. |
| **IA-03** | `SCRIPT` | Verify all 4 topics and all 30 dashboards are reachable in ≤ 3 `<a href>` hops from `#/` (no JS-only toggle). | Same `<a href>` reachability check from `#/`. |
| **IA-04** | `SCRIPT` | Data check on `dashboardDirectory.ts` (viewport-independent) + confirm group cards on `#/dashboards` match counts with no overflow. | Data check on `dashboardDirectory.ts` + confirm `#/dashboards` shows every dashboard once under its group. |
| **IA-05** | `REVIEW` | Confirm visible dashboard title/subtitle on mobile header matches queried datasets (no false `FARA`/jargon). | Confirm visible dashboard title/subtitle and slug match queried datasets in `dashboardDirectory.ts`. |
| **IA-06** | `SCRIPT` | Measure header layout: 2 compact rows, `scrollWidth <= 390`, ≤ 5 primary internal links, every link `min-h-11` (`≥ 44px`), no clipped labels. | Measure header layout: single row (`<= 1` wrapped line), `scrollWidth <= 1280`, ≤ 5 primary internal links + ext utility links. |
| **IA-07** | `SCRIPT` | Assert exact `aria-current="page"` link in header across `#/`, `#/dashboards`, `#/dashboard/*`, `#/topic/*`, `#/activity`, `#/search`, `#/entity/*`, and Not Found. | Same exact `aria-current="page"` assertion across all 8 route states. |
| **IA-08** | `SCRIPT` | Verify `nav[aria-label="Breadcrumb"]` above `<h1>` on every non-home route; ancestors not clipped, final item `aria-current="page"` plain text, `scrollWidth <= 390`. | Same landmark, hierarchy, and `aria-current="page"` check above `<h1>` with `scrollWidth <= 1280`. |
| **IA-09** | `SCRIPT` | Confirm footer internal links (Home, All 30 dashboards, all 4 Topics, Recent activity, Search) are rendered, visible, and `≥ 44px` tall. | Confirm all footer internal links are rendered, visible, and return HTTP 200 / valid routes. |
| **IA-10** | `REVIEW` | Spot-check contextual Back button + persistent breadcrumb both visible on search→profile without overflowing 390px. | Spot-check contextual Back button sits beside/below breadcrumb on search→profile without replacing it. |
| **IA-11** | `SCRIPT` | API check on page 1 of all 30 explorers + confirm profile `<a href="#/entity/...">` anchors render visibly inside mobile table/card view. | API check on page 1 of all 30 explorers + confirm profile anchors render inside desktop table rows. |
| **IA-12** | `SCRIPT` | Verify unindexed references render plain text or labeled `Search` button (never broken `#/entity/...` anchor) in mobile card/row view. | Same check across desktop table rows + unit tests on `linkValidator.ts`. |
| **IA-13** | `REVIEW` | Spot-check sampled profiles from all 22 types for visible linked records and plain-English empty fallback when unlinked. | Same spot-check on desktop table/relationship layout across all 22 types. |
| **IA-14** | `SCRIPT` | Server-side check via `linkValidator.ts` (viewport-independent); confirmed by live crawl in `IA-16`. | Same server-side validator check (viewport-independent). |
| **IA-15** | `SCRIPT` | Navigate to unknown `#/entity/...` returning HTTP 404; assert `<NotFoundView />` renders, `0` Retry/Try again buttons, `<h1>` visible, `scrollWidth <= 390`. | Same HTTP 404 API assertion + browser assertion that `<NotFoundView />` renders with `0` Retry buttons. |
| **IA-16** | `SCRIPT` | Click/fetch ≥ 70 sampled outgoing internal links and verify HTTP 200, `notFound !== true`, and no Not Found heading rendered. | Same ≥ 70 link crawl (API + rendered DOM check). |
| **IA-17** | `SCRIPT` | Static single-source-of-truth check across `dashboardDirectory.ts`, `insightsAndTopics.ts`, and `recordTypeLabels.ts` (viewport-independent). | Same static check (viewport-independent). |
| **IA-18** | `SCRIPT` | On every dashboard and topic, assert `document.title === "<title> · CivicLedger"`, visible `<h1> === <title>`, and final breadcrumb `=== <title>`. | Same exact title / `<h1>` / final breadcrumb equality check. |
| **IA-19** | `REVIEW` | Scan visible mobile copy, headers, and breadcrumbs for banned internal IDs/jargon (`P3-07`, `archetype`, `fara` on non-FARA page). | Same review across desktop copy, titles, breadcrumbs, and URLs. |
| **IA-20** | `SCRIPT` | Static slug uniqueness, banned-jargon, and route-collision check + load legacy `insight-*`/`topic-*` hashes and assert `replaceState` to canonical slug preserving query params. | Same static check + browser `replaceState` redirect verification preserving query params. |
| **IA-21** | `SCRIPT` | Server/data check on `orgMetaById` precedence + load Supreme Court (`court`), Energy & Commerce (`congressional-committee`), and Tep Flint (`corporate-family`) badges cleanly on 390px. | Same data check + verify corrected class badge and redirected URL render on 1280px. |
| **IA-22** | `SCRIPT` | Assert `sam_registrant` rows (including agency-sounding names) render `"SAM.gov registrant"` badge with no overflow at 390px. | Same label assertion on desktop profile header and search result rows. |
| **IA-23** | `REVIEW` | Inspect Search Results section order at 390px for 4 sample queries (entity, policy topic, aggregate dashboard, relationship). | Same inspection at 1280px confirming ordering and tracer button visibility. |
| **IA-24** | `SCRIPT` | Load all 4 topics and all 30 dashboards at 390px; assert Topic has ≥ 2 dashboard + ≥ 1 profile links, Dashboard has ≥ 1 related dashboard link (all visible). | Same link-count assertions at 1280px. |
| **IA-25** | `SCRIPT` | Search `Supreme Court` and `EPA` at 390px; assert zero duplicate canonical IDs and corrected class badges visible without horizontal overflow. | Same dedup and class-badge assertions at 1280px. |
| **IA-26** | `SCRIPT` | Runs all `SCRIPT` checks above inside `npm run check:ia` with `viewport: { width: 390, height: 844 }` against `dist/` and exits `1` on any failure. | Runs all `SCRIPT` checks above inside `npm run check:ia` with `viewport: { width: 1280, height: 800 }` against `dist/` and exits `1` on any failure. |
| **IA-27** | `SCRIPT` | CSV schema check (`ia_status`, `ia_reviewed`, `ia_notes`, byte-preserved cols 1–23, no trailing blank line) — viewport-independent. | Same CSV schema check — viewport-independent. |

**IA-27 (`SCRIPT`):** Once the owner approves this standard and IA implementation begins, extend `docs/DAG_COMPLIANCE_INVENTORY.csv` with **3 new columns** (preserving columns 1–23 byte-for-byte, no trailing blank line):
- `ia_status`: `pass` | `fail` | `not_applicable` (`not_applicable` only for tests, types, pure math/cache/transport, and scripts unrelated to routes, links, labels, or classes).
- `ia_reviewed`: `yes` | `no`.
- `ia_notes`: concise, file-specific note citing the `IA-xx` rule(s) verified or changed.

---

## Owner Decisions Needed Before Implementation

| # | Decision | Recommended choice | Rationale |
|---|---|---|---|
| **1** | **Create a 23rd archetype (`court`) vs. keep courts inside `corporate-family` with a visual badge?** | **Create `court` archetype** (`#/entity/court/<orgId>`) with redirect from `#/entity/corporate-family/<orgId>`. | 243 real federal/state courts (`115` in graph, including the Supreme Court) should never live under a `corporate-family` URL. |
| **2** | **Dashboard grouping: Option A (6 groups, max 7/group) vs. Option B (7 groups, max 6/group)?** | **Option B — 7 groups** *(Budget & spending 3; Elections & lobbying 5; Companies & ownership 3; Ethics & disclosures 4; Congress & laws 5; Agencies, rules & health care 6; Courts & reference 4).* | Option A's Group 6 (`Courts & Reference Tools`) mixes company bankruptcy/SEC reports with courts, agency history, and reference tools. Option B puts `corporate-distress` under **Companies & ownership**, `agency-lineage` under **Agencies, rules & health care**, and shrinks the largest group from 7 to 6. Neither option is applied yet while under owner review. |
| **3** | **Expand `TOPIC_LENSES` from 4 topics to 6–8 (e.g., add Courts & Judiciary, Elections & Lobbying, Technology & Telecom)?** | **Keep 4 topics in v1, make them visible in Home + Header + Footer + Dashboards.** | Fixing the orphan problem first is higher value than inventing new thin topic pages; new topics can follow once cross-links are live. |
| **4** | **Promote `federal_agency_unit` / `federal_agency_registration` / `federal_government_registration` (`488` orgs) into `federal-agency` vs. keep as `corporate-family` with "Federal office" badge?** | **Map to `federal-agency` only when linked to a parent in `data.agencies`; otherwise badge as "Federal office / unit" inside `corporate-family`.** | Prevents polluting the curated 472-agency registry with procurement sub-offices like `F4E32R 509 MWRS MWRO`, while fixing the misleading "Company" label. |
| **5** | **Merge `judicial-recusal` into `official-financial-disclosures` now vs. keep 30 separate dashboards and just cross-link them?** | **Keep all 30 URLs in Phase 1** (just rename slugs & cross-link); revisit merging overlapping disclosure/FEC tabs in Phase 2. | Lowest risk, zero broken expectations, and immediately solves discovery + naming without refactoring backend explorers yet. |
| **6** | **Change `GET /api/entities/...` missing records from HTTP 200 `{ notFound: true }` to HTTP 404 `{ notFound: true }`?** | **Return HTTP 404 (and update `useArchetypeDossier.ts` / `LiveArchetypeView.tsx` so 404 always renders `<NotFoundView />` with no Retry).** | Lets standard monitors, crawlers, and `check:ia` detect dead links by HTTP status while keeping the honest Not Found screen for readers (per **IA-15**). |
