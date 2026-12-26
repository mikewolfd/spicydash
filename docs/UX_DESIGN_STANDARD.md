# SpicyGov UX Design Standard (`CL-UX-1`)

**Status:** Adopted and applied. The six decisions are recorded in Section 18.  
**Companion Specifications:** `docs/CODING_STANDARD.md` (`CL-SPEC-1`), `docs/IA_STANDARD.md` (`CL-IA-1`), `docs/VISUAL_DESIGN_STANDARD.md` (`CL-VIS-1`)  
**Order of precedence:** Section 0 of `docs/IA_STANDARD.md` is the owner's core concept. Where this document disagrees with it, Section 0 wins.  
**Applies to:** All user flows, search ranking and intent detection, routing and URL state, error and empty states, page hierarchy, inline glossary explanations, copy, accessibility, mobile performance, and source-data transparency across `src/`.

---

## 1. Purpose, Audience, and How Rules Are Tagged

SpicyGov is a public-records tool for **ordinary citizens, journalists, and civic analysts**. Most readers arrive with a name, a topic, or a question — often on a phone and often from a shared link. They do **not** know federal agency acronyms, record identifiers, or this site's internal data model.

### Non-Negotiable UX Principles
1. **Answer the question first.** Lead every screen with what the reader came for and what matters most, not how the data is stored.
2. **Never make the user guess what failed or why nothing appeared.** Separate empty, partial, slow, stale, failed, not-found, and not-covered states in plain English.
3. **Never leak internal mechanics.** No raw table columns, catalog jargon, raw fetch errors, or dead buttons in the reader's path.
4. **Never lose the reader's place.** Shareable URLs hold filter and search state; Back returns to where the reader was, including scroll position.
5. **Explain unfamiliar terms where they appear.** Federal acronyms and record codes are defined in place, never left as unexplained shorthand.
6. **Stay strictly neutral.** Describe filings, roles, and data flags factually — never imply wrongdoing, bias, or endorsement.

### Rule Tagging
Every rule is numbered (`UX-01` onward), testable, and tagged with its enforcement mode:
- **`[SCRIPT]`** — A check covers at least part of the rule, on the pages or files that Section 16 names. A pass does not prove the rule everywhere.
- **`[REVIEW]`** — No script. Verified by a person through a manual walkthrough, keyboard/screen-reader check, and file-by-file audit tracked in `docs/DAG_COMPLIANCE_INVENTORY.csv`.

### Empirical Baseline Addressed by `CL-UX-1`
History: the 19 defects measured on the live app before `CL-UX-1`. File names and line numbers are from that time.
1. `HR 1` matches letters `hr` inside names (Christopher Robinson, Dana Rohrabacher, Edward Rohrbough) instead of bill **H.R. 1**.
2. `pfizer` ranks **Pitzer College** above **PFIZER INC**.
3. `medicaire` returns nothing and suggests nothing.
4. `infrastructure bill` returns only a Coast Guard audit; `boeing contracts` returns nothing; `roe v wade` returns only a PAC; `aoc` does not offer Alexandria Ocasio-Cortez; `obamacare` lists three PACs before the law; `climate change` lists four companies and no topic; ZIP code `20001` returns nothing with no guidance on what can be searched.
5. Duplicate entries appear (`PFIZER INC` twice, `John Roberts` three times as witness) with no disambiguation; company and PAC names appear in ALL CAPS.
6. `src/components/SearchBar.tsx` lacks `role="combobox"`, `aria-expanded`, `aria-autocomplete`, and `aria-activedescendant`.
7. Search page record-type filter is not in the URL and is lost on Back.
8. Pressing Back does not restore scroll position (`1500px` drops to `595px`).
9. `src/hooks/useCivicRouter.ts:86` shows `"Back to search"` even when the reader never searched.
10. `src/components/AppMainRouter.tsx:253` returns `null` (blank page) on an unknown topic; unknown routes silently fall back to Home.
11. `src/server/routes/insightRoutes.ts:73,99` returns `"Invalid insight dashboard ID"` and `AppMainRouter.tsx:220–228` blames the catalog with a `Retry dashboard` button that can never succeed.
12. Unknown profile keys (e.g., `nope-zz`) render a record-like page titled `"nope-zz"` with no suggestions.
13. When the directory request fails, the heading still reads `"2 matches for EPA"` and surfaces the raw string `"Failed to fetch"`.
14. `src/hooks/useCivicRouter.ts:69` sets the document title of an empty search to `"Results for"` when `view.query` is empty.
15. The EPA profile has 2,643 words, 135 links, and 64 external links with no upfront summary of what matters.
16. Terms (`OIRA`, `RIN`, `CFR`, `UEI`, `LDA`, `527`, `SAM.gov registrant`, `entity graph`) are never explained where they appear.
17. `src/components/DdkEtlDrawer.tsx:102,123` opens showing `"Verified trails 0"` and `"Direct joins 0"`; table previews start with internal columns (`source_record_id`, `commit_sha`).
18. `src/components/archetype/DossierStatsStrip.tsx:41` repeats `"Jump to records"` on every stat tile.
19. The primary action button on a profile leaves the site.

---

## 2. Core User Tasks & Maximum Steps

Step count starts from the home page or an arriving deep link (`1` step = one deliberate click, tap, or Enter submission). Typing a query counts as `1` step; clicking a result counts as `1` step.

- **`UX-01` `[REVIEW]` — Core Task Budgets:** All seven core tasks below MUST be completable within the maximum step budget on both `390px` phone and `1280px` desktop without reading documentation.

| ID | Task | Starting Point | Success Criterion | Max Steps |
|---|---|---|---|---:|
| **T1** | **Find a specific bill, rule, or executive order** (e.g., `H.R. 1`, `EO 14108`, `2060-AV09`) | Home page | Lands on the exact record profile with plain title, status/date, and summary visible above the fold. For an order outside the archive (e.g., `EO 12866`), a plain note says which orders the archive covers | **2** |
| **T2** | **Look up a person, company, or agency** (e.g., `Pfizer`, `AOC`, `EPA`) | Home page | Distinguishes exact entity from same-name matches and opens the right profile showing key counts and source dates | **2** |
| **T3** | **Understand a policy topic from a plain question** (e.g., `climate change`, `obamacare`, `drug prices`) | Home page | Reaches the matching topic briefing or popular law page with linked dashboards and related records | **2** |
| **T4** | **Recover from a typo or unsupported search** (e.g., `medicaire`, `20001`, `boeing contracts`) | Home page | Sees a clear suggestion ("Did you mean Medicare?") or plain explanation of what *can* be searched, and recovers in one tap | **3** |
| **T5** | **Filter search results, inspect a record, and return** | Search results | Opens a record from a filtered result list, presses Back, and returns to the **same filter and scroll position** (`±40px`) | **3** |
| **T6** | **Share or open a deep link safely** (valid or broken link) | Shared URL | Valid link restores exact record/filter view; invalid route, topic, dashboard, or profile shows a helpful Not Found state with search and recovery links | **1** |
| **T7** | **Verify a figure's source and download clean data** | Dashboard or profile | Identifies the source dataset, date/coverage scope, and downloads a CSV without internal columns obscuring the first screen | **3** |

---

## 3. Search Behavior

### 3.1 Intent Detection & Query Parsing
- **`UX-02` `[SCRIPT]` — Structured Intent Detection:** Before running general text matching, the search parser SHALL detect structured queries and prioritize exact/canonical matches:
  - **Bill numbers:** `HR 1`, `H.R. 1`, `hr1`, `118-hr-2`, `S 1`, `S. 21`, `H.J.Res. 1`, `S.Res. 5` (case-insensitive, optional periods/spaces/hyphens; default to most recent Congress unless specified).
  - **Executive orders:** `EO 12866`, `E.O. 14028`, `Executive Order 13985`.
  - **RINs (Regulation Identifier Numbers):** `/^\d{4}-[A-Z]{2}\d{2}$/i` (e.g., `2060-AV09`).
  - **CFR citations:** `33 CFR 1251`, `40 CFR`, `21 CFR Part 11`.
  - **U.S. Code citations:** `33 U.S.C. 1251`, `42 USC 1983`.
  - **Registry IDs:** FEC committee IDs (`C\d{8}`), UEIs (12-char alphanumeric), EINs (`\d{2}-\d{7}`), CIKs (`\d{10}` or `CIK ...`), NPIs (`\d{10}` labeled or matched against provider index), docket IDs (`EPA-HQ-...`).
  - **Unsupported formats (helpful intercept):** 5-digit ZIP codes (`^\d{5}(-\d{4})?$`), phone numbers, street addresses, and raw SQL/punctuation-only strings. Detect explicitly and show a helpful message explaining what *is* searchable (never a dead zero-match screen).
- **`UX-03` `[SCRIPT]` — Word-Boundary Matching:** Short tokens (≤ 3 characters) and identifiers (`HR`, `S`, `EO`, `EPA`, `AOC`, `SEC`, `1`, `527`) MUST match on **word boundaries**, never as substrings inside unrelated words (`hr` MUST NOT match `Christopher` or `Rohrabacher`). Longer words may use prefix matching on token starts only.
- **`UX-04` `[SCRIPT]` — Normalized Casing & Punctuation:** Indexing and display normalization SHALL strip redundant punctuation (`H.R.` = `HR`, `v.` = `v`), collapse whitespace, fold diacritics, and convert ALL-CAPS legal names (`PFIZER INC`, `BOEING COMPANY`) to readable title case while preserving real acronyms (`EPA`, `FDA`, `LLC`, `PAC`, `U.S.`).

### 3.2 Ranking Hierarchy
- **`UX-05` `[SCRIPT]` — Deterministic Relevance Order:** Search results SHALL rank in strict priority order:
  1. **Exact structured ID or citation match** (bill number, EO, RIN, CFR, U.S.C., FEC ID, UEI, EIN, CIK, NPI, docket).
  2. **Exact canonical title / alias / acronym match** (e.g., `pfizer` → Pfizer Inc.; `aoc` → Alexandria Ocasio-Cortez; `obamacare` → Affordable Care Act).
  3. **Topic match** when the query is a policy phrase (e.g., `climate change` → Environmental Protection topic card above individual companies). Topics are the 32 official policy areas.
  4. **Exact token-prefix match** weighted by entity authority (primary agency / major law / parent company > PAC / witness / subordinate filing) and record richness.
  5. **All-token fuzzy / typo-tolerant match** (only when exact results are scarce or clearly worse).
  6. **Partial multi-word intent match** (after stripping intent modifiers like `contracts`, `spending`, `lobbying`, `rules`, `votes`, `bill`, `act`, `law`, `audit`, `filings` — e.g., `boeing contracts` finds Boeing and links directly to its awards/contracts section or dashboard).
- **`UX-06` `[SCRIPT]` — Entity Authority Over Alphabetical/Substring Noise:** Parent companies, sitting/former federal legislators, federal agencies, major laws, and topics MUST outrank similarly spelled minor colleges, PACs, or isolated witness filings when name similarity is equal or stronger (`Pfizer Inc.` > `Pitzer College`; `Affordable Care Act` > PACs containing `"Obamacare"`).

### 3.3 Typo Tolerance, Synonyms, and Intent Modifiers
- **`UX-07` `[SCRIPT]` — Typo Tolerance ("Did you mean"):** When a query returns zero exact results — or fewer than 2 high-confidence results — compute edit distance (Damerau-Levenshtein: distance ≤ 1 for 4–6 chars, ≤ 2 for ≥ 7 chars) against canonical entity names, agencies, topics, popular acts, and common search terms. Show `"No exact matches for 'medicaire'. Showing results for 'Medicare'."` or a clickable `"Did you mean Medicare?"` link.
- **`UX-08` `[SCRIPT]` — Synonym & Nickname Map:** Maintain a reviewed, version-controlled synonym/alias table covering:
  - **Public-law nicknames:** `obamacare` / `aca` → Affordable Care Act; `infrastructure bill` / `bipartisan infrastructure law` / `bil` → Infrastructure Investment and Jobs Act; `ira` → Inflation Reduction Act; `cares act` → CARES Act; `chips act` → CHIPS and Science Act; `clean water act` → Clean Water Act.
  - **Landmark cases:** `roe v wade` / `roe` → Roe v. Wade (or honest "Not in Supreme Court coverage — see related records" if absent from the source table); `loper bright` / `chevron` → Loper Bright Enterprises v. Raimondo.
  - **Legislator & agency shorthand:** `aoc` → Alexandria Ocasio-Cortez; `mt g` / `mtg` → Marjorie Taylor Greene; `fbi`, `epa`, `fda`, `irs`, `sec`, `fec`, `fcc`, `gao`, `cbo`, `doj`, `hhs`, `doe`, `dod`, `dhs`.
  - **Policy phrases → topics/dashboards:** `climate change`, `global warming`, `emissions`, `clean water` → Environmental Protection; `drug prices`, `medicare`, `medicaid`, `prescription drugs`, `healthcare` → Health; `electricity`, `power grid`, `solar`, `oil and gas` → Energy; `deficit`, `national debt`, `federal spending` → Economics and Public Finance; `taxes` → Taxation. The live list is `src/data/searchAliases.ts`.
  - **Intent modifier stripping:** `contracts`, `grants`, `awards`, `lobbying`, `donations`, `pac`, `rules`, `regulations`, `votes`, `hearings`, `bills`, `law`, `act`, `stock trades`, `disclosures`, `filings`, `recusal`. When a modifier is stripped, surface a **deep link** to the matching dashboard/tab for that entity (e.g., `boeing contracts` → Pfizer/Boeing profile + direct link `"View federal contracts mentioning Boeing"`).

### 3.4 Grouping, Deduplication & Disambiguation
- **`UX-09` `[SCRIPT]` — Merge Identical Records, Disambiguate Same-Name Entities:**
  - Two rows with the same canonical `archetype` and `key` MUST NEVER appear twice in search results (`PFIZER INC` appearing twice is a bug).
  - Different entities that share a display name (e.g., three people named `John Roberts`) MUST include a **secondary disambiguator line** (role, employer/organization, state/district, committee, or date range — e.g., `"Witness · U.S. Supreme Court"`, `"Witness · Heritage Foundation · 2019"`). If the source data has nothing to tell them apart, say so in plain words, as the site does: `"Another record with this name, not confirmed as the same person"`. Never show a table name or an internal ID (principle 3).
- **`UX-10` `[REVIEW]` — Clean Grouping on Results Page:** Group results into clear scannable sections only when ≥ 2 kinds match: `Best match` (optional single top card for exact ID/alias), `Topics and dashboards`, and `Matching records` (filterable by record type). Never show empty section headings.

### 3.5 Zero-Results & Non-Searchable Guidance
- **`UX-11` `[SCRIPT]` — Actionable Zero-Results State:** Every zero-results screen MUST state:
  1. What was searched (verbatim, safely escaped).
  2. Why nothing matched (e.g., typo, unsupported format like ZIP code, or truly absent from covered tables).
  3. At least **one** concrete next step: `"Did you mean …"` suggestion, `"Search examples"` (3–4 clickable chips covering a bill, agency, company, and topic), or a direct link to browse dashboards.
- **`UX-12` `[SCRIPT]` — Never Match Against Internal Keys or Raw HTML:** Display snippets and match explanations use human-readable names, never raw `urn:ref:...` or `org_...` slugs unless the user literally searched for that ID.

### 3.6 Search Benchmark Table (First 46 Queries)

These 46 queries are the first cases in `npm run check:search`; more were added later, and the full list is `CASES` in `scripts/check-search.ts`. Each row gives the **top result** (`#1`) that a reader should get, or the **required response** when the record is unsupported or outside coverage. The assertion in the script can be looser than the row; the row is the goal.

| # | Query | Category | Expected #1 Result / Required Response | Defect / Rule |
|---:|---|---|---|---|
| 1 | `HR 1` | Bill ID | Bill **H.R. 1** (most recent Congress; never Christopher Robinson / Dana Rohrabacher) | Defect 1, UX-02, UX-03 |
| 2 | `H.R. 1` | Bill ID | Bill **H.R. 1** (same canonical result as `HR 1`) | UX-02 |
| 3 | `111-hr-3590` | Bill key | **Affordable Care Act** (`111-hr-3590`) | UX-02 |
| 4 | `117-hr-3684` | Bill key | **Infrastructure Investment and Jobs Act** (`117-hr-3684`) | UX-02 |
| 5 | `117-hr-5376` | Bill key | **Inflation Reduction Act** (`117-hr-5376`) | UX-02 |
| 6 | `116-hr-748` | Bill key | **CARES Act** (`116-hr-748`) | UX-02 |
| 7 | `S 1` | Bill ID | Senate bill **S. 1** (most recent Congress; no substring hits) | UX-03 |
| 8 | `EO 12866` | Exec order | Plain note that this order is not in the archive, and which orders the archive covers (never another record as #1) | UX-02, UX-11 |
| 9 | `E.O. 12866` | Exec order | Same note as `EO 12866` | UX-02, UX-11 |
| 10 | `2060-AV09` | RIN | Federal rule **2060-AV09** | UX-02 |
| 11 | `2060-av09` | RIN (lower) | Federal rule **2060-AV09** | UX-02, UX-04 |
| 12 | `33 U.S.C. 1251` | U.S. Code | Statute **33 U.S.C. 1251** | UX-02 |
| 13 | `40 CFR` | CFR cite | CFR reference / EPA regulatory dashboard or rules matching 40 CFR (no substring noise) | UX-02, UX-03 |
| 14 | `pfizer` | Company | **Pfizer Inc.** (above Pitzer College; deduplicated — appears once) | Defect 2, 5, UX-06, UX-09 |
| 15 | `PFIZER INC` | Company (caps) | **Pfizer Inc.** (normalized display case; appears once) | Defect 5, UX-04, UX-09 |
| 16 | `eli lilly` | Company | **Eli Lilly and Company** | UX-05 |
| 17 | `medicaire` | Typo | Suggests **Medicare** → **Health** topic / Medicare dashboard (zero dead-end) | Defect 3, UX-07 |
| 18 | `enviroment` | Typo | Suggests **Environment** → **Environmental Protection** topic | UX-07 |
| 19 | `infrastucture` | Typo | Suggests **Infrastructure** → **Infrastructure Investment and Jobs Act** | UX-07 |
| 20 | `pfiezer` | Typo | Suggests **Pfizer** → **Pfizer Inc.** | UX-07 |
| 21 | `bidget` | Typo | Suggests **Budget** → **Federal budget, deficit and debt** dashboard | UX-07 |
| 22 | `infrastructure bill` | Nickname | **Infrastructure Investment and Jobs Act** (`117-hr-3684`) (never Coast Guard audit) | Defect 4, UX-08 |
| 23 | `boeing contracts` | Entity + intent | **Boeing** corporate profile with direct link to federal contracts/awards | Defect 4, UX-08 |
| 24 | `roe v wade` | Case nickname | **Roe v. Wade** case profile if in SCDB source, OR explicit not-covered state explaining court coverage (never a PAC as #1) | Defect 4, UX-08 |
| 25 | `loper bright` | Case nickname | **Loper Bright Enterprises v. Raimondo** | UX-05, UX-08 |
| 26 | `aoc` | Person alias | **Alexandria Ocasio-Cortez** (Member of Congress) | Defect 4, UX-08 |
| 27 | `obamacare` | Law nickname | **Affordable Care Act** (`111-hr-3590`) above any PAC | Defect 4, UX-06, UX-08 |
| 28 | `aca` | Law acronym | **Affordable Care Act** (`111-hr-3590`) | UX-03, UX-08 |
| 29 | `climate change` | Policy topic | **Environmental Protection** topic card above companies | Defect 4, UX-05, UX-08 |
| 30 | `drug prices` | Policy topic | **Health** topic or **Medicare and Medicaid drug spending and hospitals** dashboard | UX-08 |
| 31 | `clean water act` | Popular act | **Clean Water Act** popular act profile | UX-05 |
| 32 | `epa` | Agency acronym | **Environmental Protection Agency** (federal agency profile) | UX-03, UX-06 |
| 33 | `fda` | Agency acronym | **Food and Drug Administration** (federal agency profile) | UX-03, UX-06 |
| 34 | `fec` | Agency acronym | **Federal Election Commission** (or FEC dashboard/agency clearly ranked above PACs) | UX-03, UX-06 |
| 35 | `gao` | Agency acronym | **Government Accountability Office** (agency profile or GAO oversight dashboard) | UX-03, UX-06 |
| 36 | `sec` | Agency acronym | **Securities and Exchange Commission** (never matches "section" or "second") | UX-03 |
| 37 | `john roberts` | Disambiguation | Entries with identical name each carry a distinguishing role/affiliation/date subtitle | Defect 5, UX-09 |
| 38 | `charles grassley` | Legislator | **Chuck / Charles Grassley** (Member of Congress) | UX-05 |
| 39 | `nancy pelosi` | Legislator | **Nancy Pelosi** (Member of Congress) | UX-05 |
| 40 | `mike johnson` | Legislator | **Mike Johnson** (Member of Congress, disambiguated from other Mike Johnsons) | UX-09 |
| 41 | `lobbying disclosures` | Dashboard intent | **Lobbying, outside election spending and FEC cases** dashboard | UX-05, UX-08 |
| 42 | `federal budget` | Dashboard intent | **Federal budget, deficit and debt** dashboard | UX-05, UX-08 |
| 43 | `20001` | Unsupported (ZIP) | Explicit guidance: `"ZIP codes aren't searchable yet. Try a bill number, agency, organization name, or policy topic."` + examples | Defect 4, UX-02, UX-11 |
| 44 | `nope-zz` | Zero results | Honest zero-results message with clickable search examples (no broken/empty state) | UX-11 |
| 45 | `   ` (whitespace) | Empty query | Prompt to enter a name, bill number, topic, or ID; document title is `"Search · SpicyGov"` (never `"Results for"`) | Defect 14, UX-11 |
| 46 | `Unknown` | Placeholder key | Never returns a fake entity profile (`federal-rule/Unknown` blocked); zero-results or guidance copy | UX-11, Axiom I |

*(Benchmark rule: if a named entity like Roe v. Wade or Boeing is absent from the underlying catalog slice, the search test explicitly verifies the **honest not-covered / zero-results guidance** — never a wrong PAC or audit promoted as #1.)*

---

## 4. Suggestions, Combobox & Keyboard Use

- **`UX-13` `[SCRIPT]` — Full WAI-ARIA Combobox Pattern:** Every `SearchBar` `<input>` MUST declare:
  - `role="combobox"`
  - `aria-autocomplete="list"`
  - `aria-expanded={showDropdown}`
  - `aria-controls={listboxId}` (matching the visible listbox `<ul role="listbox">`)
  - `aria-activedescendant={activeOptionId}` whenever a suggestion is highlighted.
  - Each suggestion item uses `role="option"` with a stable `id` and `aria-selected={isActive}`.
- **`UX-14` `[SCRIPT]` — Complete Keyboard Navigation:**
  - `ArrowDown` / `ArrowUp` move highlight cleanly through suggestions and wrap (or stop clearly at ends) without losing the typed query.
  - `Enter` opens the highlighted suggestion; when nothing is highlighted, submits the search query.
  - `Escape` closes the dropdown (first press) or clears the field (second press only if cursor is inside and user expects clear — preferred: **Escape closes dropdown only**, keeping text).
  - `Tab` closes the dropdown and moves focus normally to the next control.
- **`UX-15` `[SCRIPT]` — Live Announcement of Suggestion Count:** A polite visually hidden live region (`aria-live="polite"`) announces dropdown updates after debounce (e.g., `"6 suggestions available"`, `"No instant suggestions; press Enter to search all records"`).
- **`UX-16` `[REVIEW]` — Touch & Debounce Behavior:** Suggestions debounce `150ms`–`250ms`, abort stale requests via `AbortController`, never block typing, cap visible items at **8** (grouped clearly with section labels), and ensure every suggestion row meets the `44px` phone touch target (`CL-VIS-1`).

---

## 5. State in URL, Back Navigation & Scroll Restoration

- **`UX-17` `[SCRIPT]` — URL Owns All Shareable View State:** The URL hash MUST preserve:
  - Search page: `q`, **`type`** (record-type filter, e.g., `#/search?q=pfizer&type=corporate-family`), and `page` if > 1.
  - Dashboard page: `q`, `filter`, `tab`, `sort`, `dir`, `page` (already partially wired; verify consistency).
  - Profile page: `tab` / expanded section anchor when a reader selects a record view tab.
  - Copying the URL and opening it in a fresh tab MUST reproduce the exact filtered list.
- **`UX-18` `[SCRIPT]` — Scroll Restoration on Back/Forward:** Navigating away from Home, Search Results, a Dashboard, or a Topic records the exact `window.scrollY` keyed to the history entry (in `history.state` or an in-memory map keyed by route+entry ID). Pressing browser Back or the in-app Back button restores that scroll position within **`±40px`** once list content finishes rendering (for async results, wait for content height or reserve minimum height with skeleton rows before scrolling).
- **`UX-19` `[SCRIPT]` — Truthful Contextual Back Link:** Never show `"Back to search"` when the user arrived directly via URL, bookmark, or home page (`history` has no prior search entry).
  - From a search → `"Back to search results"` (or `Back to “pfizer”`).
  - From a dashboard/topic/profile → `"Back to <title>"`.
  - Direct landing (empty in-app history) → `"Back to home"`, which is where the button goes. Never name a page the reader has not visited.
- **`UX-20` `[SCRIPT]` — Unknown Route Handling:** Unknown hash routes (e.g., `#/bogus/path`) MUST render a dedicated **Page not found** view (HTTP-style 404 UX) — never silently render the Home page.
- **`UX-21` `[SCRIPT]` — Clean Document Titles:** Every view but Home sets a truthful `<title>` ending in `· SpicyGov`:
  - Home: `SpicyGov · Search public federal records`, the same title that `index.html` serves
  - Search with query: the page heading, which holds the query, then `· SpicyGov`
  - Search empty: `Search · SpicyGov` (never `Results for · SpicyGov`)
  - Topic or dashboard: `<title> · SpicyGov`
  - Profile (found): `<Entity title> · SpicyGov` (never generic `Public record` once loaded)
  - Not found: `Page not found · SpicyGov` / `Record not found · SpicyGov`

---

## 6. System & Data States (Exact Copy Patterns)

- **`UX-22` `[SCRIPT]` — Eight Distinct States:** Every async view and data section MUST distinguish these eight states and never collapse one into another (e.g., never show `"Failed to fetch"`, never show a blank page, never keep stale counts under an error banner):

| State | Visual & ARIA Treatment | Exact Copy Pattern | Required Action |
|---|---|---|---|
| **Loading** | Skeleton matching layout; `role="status"` polite label | `"Loading <records/profile/dashboard>…"` | None (cancel/Back remains active) |
| **Slow (> 4s)** | Inline calm note beneath skeleton (`text-ink-muted`) | `"Still loading. This page is built from large public files, which can take a few minutes on a slow connection."` and the megabytes so far. After 30 seconds without data: `"Loading has stopped"` | Keep waiting, or `"Try again"` once it has stopped |
| **Empty (confirmed)** | Neutral `Card` with plain icon | `"No <records> exist for <entity> in the complete source table (<N> rows checked)."` | Offer clearing filters or related link |
| **Partial (sampled)** | Subtle `warn` notice (`bg-warn-bg`) — never bare `0` | `"Showing matches from <loaded> of <total> rows (<order>). A missing match here does not confirm zero records exist."` | Offer `"Open full table recipe"` / filter narrowing |
| **Stale (cached fallback)** | Subtle `warn` banner with timestamp | `"Showing saved data from <Dec 19, 2026> because the live source could not be reached."` | `"Try refreshing"` button |
| **Failed (server/network)** | `role="alert"` `err` notice; **clear stale match count from heading** | `"Couldn’t load <search results/directory>. Check your connection and try again."` *(Never raw `Failed to fetch`, stack traces, or HTTP status dumps.)* | `"Try again"` button |
| **Not found (invalid route / ID)** | Dedicated centered card with search box; **no Retry button** | **Topic:** `"We couldn’t find that topic."` **Dashboard:** `"This dashboard link doesn’t match any published dashboard."` **Profile:** `"No public record matches “<key>”."` *(Never use `<key>` as a record title.)* **Route:** `"Page not found."` | Search box + 2–3 relevant links (`Browse dashboards`, `Return home`, or closest matches) |
| **Not covered (out of range)** | Neutral info notice (`bg-info-bg`) — never `0` | `"Source records don’t cover <range/entity type> (available: <covered range>)."` | Link to official external source if verified |

- **`UX-23` `[REVIEW]` — No Contradictory Headings on Error:** When a directory/search request fails, the page heading MUST switch to `"Search unavailable"` (never leave `"2 matches for EPA"` beside an error alert).
- **`UX-24` `[SCRIPT]` — No Impossible Retry Buttons:** Invalid IDs, unknown routes, unknown topics, and 400/404 responses MUST NOT render a `Retry` button. Reserve `Retry` / `Try again` strictly for transient failures (network errors, timeouts, 429, 5xx).
- **`UX-25` `[SCRIPT]` — Never Return `null` for a View:** `AppMainRouter` and view components MUST never return `null` when a selected topic, dashboard, or route fails to resolve.

---

## 7. Page Structure by Priority

- **`UX-26` `[REVIEW]` — First-Screen Budget (Above the Fold):** On both `390×844` and `1280×800`, the first screen of every **profile**, **topic**, and **dashboard** page MUST answer three questions without scrolling:
  1. **What is this?** (Plain title, entity/record type label, 1–2 sentence plain-English summary — including **what matters most** for high-density entities like EPA.)
  2. **How big / active is it?** (3–5 core headline figures with coverage/date note, **never truncated**.)
  3. **What can I do next?** (1 primary in-site action, e.g., jump to records or compare/filter inside the dashboard.)
- **`UX-27` `[REVIEW]` — Insight First, Tables One Click Down:** Under rule 0.4 of `docs/IA_STANDARD.md`, full tables on a profile sit behind `Show the data` or a similar control. None is open by default, including the most relevant ones. Every profile SHALL:
  - Start with a **Summary ("At a glance")** paragraph (2–3 sentences of the top facts), then highlighted figures or a chart.
  - Show the shared **On this page** list (`UX-60`) under its headline figures.
  - Keep **all full tables** and **relationship lists beyond 10 rows** in collapsed panels labeled with what they hold and how many rows (e.g., `"Show 54 more related organizations"`).
  - Keep **default visible word count ≤ 1,200 words** and **default visible external links ≤ 15** before expanding disclosures (all records remain reachable in 1 click).
- **`UX-60` `[REVIEW]` — One List of Contents:** Every page long enough to scroll puts `PageContents` (`src/components/ui/PageContents.tsx`) under its title or headline figures. It reads the page's own `h2` headings, shows only with four or more, and leaves an **On this page** button in the corner once it scrolls away. A page SHALL NOT keep a list of its own sections. A part with a title but no `h2` carries `data-page-section`; the button that opens a closed part carries `data-opens-section`.
- **`UX-28` `[REVIEW]` — Primary Action Stays On Site:** The single primary filled button (`bg-accent`) on any profile, topic, or dashboard MUST perform the core **in-site** action (e.g., `"Explore EPA records"`, `"Search this dashboard"`). Links leaving SpicyGov (Federal Register, Congress.gov, FEC.gov) MUST use **secondary or link styling**, never the primary CTA slot.
- **`UX-29` `[REVIEW]` — No Repeated Tile Boilerplate:** Remove repeated `"Jump to records"` labels from every `StatTile`. A stat tile is either purely informational or a clean interactive tile with a concise accessible label (`aria-label="4,569 federal rules — jump to rules table"`) and subtle visual cue.

---

## 8. In-Place Term Explanations & Acronym Glossary

- **`UX-30` `[REVIEW]` — First-Use Explanation in Place:** Every unfamiliar federal acronym or technical term listed in Section 8.1 MUST either be spelled out on first visible use on a page (e.g., `"Office of Information and Regulatory Affairs (OIRA)"`) **or** wrapped in a reusable accessible `<TermDef term="OIRA" />` component (dotted underline, tap/hover/focus popover or `<abbr title="…">` plus keyboard-reachable button popover — never hover-only on touch).
- **`UX-31` `[SCRIPT]` — Ban Internal Jargon in Reader Copy:** Replace `"entity graph"` and `"linked records"` → `"connections"`, or the records themselves ("committee seats", "lobbying filings"), `"DDK"` (in prose) → `"source data catalog"`, `"archetype"` → `"record type"`, `"dossier"` → `"profile"`, `"rollup"` → `"totals including child offices"`, `"verified trails"` → `"multi-table query recipes"` (only inside the data drawer), `"direct joins"` → `"connected tables"`.

### 8.0 How the dictionary works

- **One dictionary.** Every definition lives in `src/data/glossary/` (`acronyms.ts`, `connections.ts`, `money.ts`, `government.ts`). A page never carries its own definitions. The `#/glossary` page lists them all.
- **Applied by the shared parts, not by pages.** Titles, stat tiles, tables, charts and lists pass their text through `<GlossaryText>`, which finds dictionary terms by itself. Adding an entry explains the term everywhere it appears, including on page types added later. A new shared part that shows text MUST do the same.
- **Two modes.** `as="prose"` explains the first mention on a page. `as="label"` explains a tile label or column heading every time. Text inside a link or button uses `inControl`, which explains on hover and keyboard focus only, so that a tap still follows the link.
- **How it opens.** Hover with a mouse, tap on a touch screen, or focus and press Enter with a keyboard. Escape closes it.
- **Writing an entry.** One or two plain sentences, true for how this site uses the term. List other wordings in `forms`. Use `prosePattern` when the words also have an everyday meaning.

### 8.1 Mandatory Interface Glossary (Grounded in `src/` Scan)

| Term | Plain Expansion | One-Line Reader Definition (for `<TermDef>`) |
|---|---|---|
| **527** | IRS Section 527 political organization | A tax-exempt group formed mainly to influence elections or political campaigns; files disclosures with the IRS. |
| **ACS** | American Community Survey | U.S. Census Bureau survey estimating local population, income, and housing details. |
| **ADR** | Alternative Dispute Resolution | An FEC settlement program for resolving minor campaign-finance filing issues without formal penalties. |
| **APA** | Administrative Procedure Act | The federal law setting rules agencies must follow when writing regulations and taking public comments. |
| **CBO** | Congressional Budget Office | Nonpartisan agency that produces federal budget, deficit, and economic estimates. |
| **CCN** | CMS Certification Number | A Medicare ID assigned to a specific hospital or healthcare facility. |
| **CFR** | Code of Federal Regulations | The official organized collection of final rules issued by federal agencies (e.g., 40 CFR covers environment). |
| **CIK** | Central Index Key | A 10-digit ID the SEC assigns to every company and insider who files financial disclosures. |
| **CMS** | Centers for Medicare & Medicaid Services | The federal agency that runs Medicare and Medicaid and publishes provider payment data. |
| **CPI** | Consumer Price Index | A measure of how prices for everyday goods and services change over time (inflation). |
| **CRS** | Congressional Research Service | Nonpartisan research arm of Congress that writes policy reports and bill summaries. |
| **DDK** | Data Distribution Kit | The technical publishing format used by the underlying open public-data catalog (shown only in source drawers). |
| **DHS / DOD / DOE / DOI / DOJ / DOL** | Federal departments | Homeland Security / Defense / Energy / Interior / Justice / Labor. |
| **ECFS** | Electronic Comment Filing System | The FCC’s online portal where the public submits comments on telecom and media rules. |
| **EDGAR** | SEC’s filing database | Electronic Data Gathering, Analysis, and Retrieval system for public company disclosures. |
| **EIN** | Employer Identification Number | A 9-digit tax ID assigned by the IRS to businesses, nonprofits, and political organizations. |
| **EO** | Executive Order | A written directive signed by the President directing federal agencies how to act under existing law. |
| **EPA** | Environmental Protection Agency | Federal agency responsible for environmental protection, air/water rules, and pollution enforcement. |
| **FAA** | Federal Aviation Administration | Agency within Transportation overseeing civil aviation and airline safety. |
| **FARA** | Foreign Agents Registration Act | Law requiring people acting on behalf of foreign governments or entities in the U.S. to register with DOJ. |
| **FCC** | Federal Communications Commission | Agency regulating broadcasting, broadband, phone networks, and satellite communications. |
| **FDA** | Food and Drug Administration | HHS agency regulating food safety, prescription drugs, vaccines, and medical devices. |
| **FEC** | Federal Election Commission | Independent agency enforcing federal campaign-finance laws and publishing donation records. |
| **FERC** | Federal Energy Regulatory Commission | Agency overseeing interstate electricity transmission, pipelines, and wholesale energy markets. |
| **FJC** | Federal Judicial Center | Research and education agency of the federal courts; supplies judge biography records. |
| **FR** | Federal Register | The daily official newspaper of the U.S. government publishing proposed rules, final rules, and notices. |
| **FTC** | Federal Trade Commission | Agency enforcing federal antitrust and consumer-protection rules. |
| **FY** | Fiscal Year | Federal budget year running from October 1 through September 30 (FY 2026 ended Sep 30, 2026). |
| **GAO** | Government Accountability Office | Nonpartisan federal watchdog auditing agency spending, programs, and oversight recommendations. |
| **GDP** | Gross Domestic Product | Total dollar value of goods and services produced in the United States. |
| **GSA** | General Services Administration | Agency managing federal buildings, leases, and government-wide purchasing contracts. |
| **HCPCS** | Healthcare Common Procedure Coding System | Standardized codes describing medical procedures, supplies, and services billed to Medicare. |
| **HCRIS** | Healthcare Cost Report Information System | Annual financial and cost reports hospitals submit to Medicare. |
| **HHS** | Department of Health and Human Services | Federal cabinet department overseeing Medicare, Medicaid, FDA, CDC, and NIH. |
| **IRS** | Internal Revenue Service | Federal tax agency collecting revenue and publishing tax-exempt/527 group filings. |
| **LCV** | League of Conservation Voters | Advocacy group publishing an annual environmental voting scorecard for members of Congress. |
| **LDA** | Lobbying Disclosure Act | Law requiring lobbyists to report who pays them, how much, and which agencies/bills they contact. |
| **MUR** | Matter Under Review | A case the FEC opens to review an alleged campaign-finance violation. It is not a finding that a law was broken. |
| **NAICS** | North American Industry Classification System | Standard 2-to-6-digit codes categorizing businesses by industry. |
| **NOAA** | National Oceanic and Atmospheric Administration | Agency covering weather, climate, fisheries, and coastal monitoring. |
| **NPI** | National Provider Identifier | A unique 10-digit ID assigned to healthcare clinicians and organizations in the U.S. |
| **NRC** | Nuclear Regulatory Commission | Independent agency licensing and overseeing civilian nuclear power plants and materials. |
| **OFAC** | Office of Foreign Assets Control | Treasury office administering economic sanctions and restricted-party lists. |
| **OGE** | Office of Government Ethics | Agency overseeing financial disclosures and ethics rules for executive-branch officials. |
| **OIRA** | Office of Information and Regulatory Affairs | White House office inside OMB that reviews major agency rules before publication. |
| **OMB** | Office of Management and Budget | White House office preparing the federal budget and supervising agency operations. |
| **PAC** | Political Action Committee | An organization that raises and spends money to support or oppose political candidates. |
| **PLAW** | Public Law | Numbered official enacted statute (e.g., Public Law 111-148 is the Affordable Care Act). |
| **RIN** | Regulation Identifier Number | An 8-character code (like `2060-AV09`) tracking a federal rule from proposal to final action. |
| **SAM.gov** | System for Award Management | Official federal registry where organizations register to receive federal contracts or grants (and check exclusions). |
| **SCDB** | Supreme Court Database | Academic reference dataset coding U.S. Supreme Court decisions, votes, and legal issues. |
| **SCOTUS** | Supreme Court of the United States | The highest federal court in the United States. |
| **SEC** | Securities and Exchange Commission | Agency regulating U.S. stock markets and public company financial disclosures. |
| **STOCK Act** | Stop Trading on Congressional Knowledge Act | Law requiring members of Congress and senior officials to promptly disclose stock trades. |
| **UEI** | Unique Entity Identifier | The 12-character federal ID replacing DUNS numbers for contractors and grant recipients on SAM.gov. |
| **URN** | Uniform Resource Name | An internal catalog identifier string — hide from reader copy unless the user searched for it. |
| **USDA** | U.S. Department of Agriculture | Cabinet department covering farming, food safety, forestry, and nutrition programs. |

*(Every acronym appearing in rendered UI copy that is not a household word like U.S. or TV MUST be in this table or added in the same PR. `entity graph`, `DDK`, `archetype`, `dossier`, `rollup`, `verified trails`, and `direct joins` are retired from primary reader surfaces per `UX-31`.)*

---

## 9. Links, Buttons & External Links

- **`UX-32` `[REVIEW]` — Action-First Button & Link Wording:** Button labels start with a clear verb naming the exact result (`"Search records"`, `"Download CSV"`, `"Copy link"`, `"Show 40 more"`, `"View source data"`). Avoid vague labels (`"Click here"`, `"Submit"`, `"Learn more"`, `"Go"`, `"Open"`).
- **`UX-33` `[REVIEW]` — External Links Clearly Marked & Safe:** Every link navigating off SpicyGov MUST:
  - Carry `target="_blank" rel="noopener noreferrer"`.
  - Render an external-link icon (`ExternalLink`, `aria-hidden="true"`) **plus** an accessible indication (`<span className="sr-only"> (opens in new tab)</span>` or explicit destination name like `"View on Congress.gov"`).
  - Never masquerade as an internal route or primary CTA.
- **`UX-34` `[REVIEW]` — Same Label, Same Destination:** Two controls on the same page with identical visible text must go to the exact same place (no ambiguous `"View"` links repeated 20 times pointing to different URLs — pair with the row's entity/record name in `aria-label` or link the title itself).

---

## 10. Tables, Filters, Exports & Source Drawer

- **`UX-35` `[REVIEW]` — Human Columns First; Hide Internal Plumbing:** Default visible columns in both main data tables and the **Source tables drawer** preview MUST begin with human-readable columns (title, name, date, amount, agency/status). Internal columns (`source_record_id`, `commit_sha`, `release_id`, `ingest_timestamp`, `row_hash`, `raw_json`, `urn`, `__index`) MUST be hidden by default behind a `"Show technical columns"` toggle (still included only when explicitly toggled or requested in raw Parquet/SQL export).
- **`UX-36` `[REVIEW]` — Hide Zero-Count Source Drawer Modes:** In `DdkEtlDrawer.tsx`, never open on disabled chips showing `"Verified trails 0"` or `"Direct joins 0"`. Hide modes with count `0` (or replace with one calm note: `"No cross-table recipes exist for this table yet."`) and auto-select `"Single table"`.
- **`UX-37` `[REVIEW]` — Filter Clarity & Reset:** Show active filter count and a `"Clear filters"` action whenever ≥ 1 filter or table search is active. A filter over a table that holds only part of its rows says so with the Partial message (`UX-22`), as `PartialRowsNotice` does. Filters update results immediately (debounced `150ms` for text input) and never wipe the user's input on error.
- **`UX-38` `[REVIEW]` — Honest CSV Exports:** Every CSV export MUST:
  - Match the currently filtered view (or explicitly state `"Exports all <N> records"`).
  - Give the full number where the page shows a short one such as `$3.30B`, and name the currency in the column heading. A column whose rows carry no full number is marked `(rounded)`. `src/utils/tableCsv.ts` does this for every table.
  - Use a descriptive filename with date (e.g., `spicygov-epa-rules-2026-12-20.csv`).
  - Include a companion source/coverage note or comment/metadata row when the exported table is a partial sample (matching `formatExplorerScopeText` in `src/utils/coverageDisplay.ts`).
  - Announce `"Downloaded <N> rows"` or `"Export failed — try again"` to screen readers.

---

## 11. Charts on Touch Devices

- **`UX-39` `[REVIEW]` — Tap Works Equally to Hover:** Never lock chart values or tooltips behind `:hover` only. Tapping any bar, point, or slice toggles a clean pinned readout below/above the chart (or popover that never clips off-screen at `390px`). Tapping empty space or pressing `Escape` dismisses it.
- **`UX-40` `[REVIEW]` — Keyboard & Screen-Reader Equivalent:** Every chart MUST provide either keyboard-focusable data points OR a collapsible `"View chart data as table"` toggle immediately beneath the chart with exact formatted values and units.
- **`UX-59` `[REVIEW]` — Filter Chips Stay in One Row on a Phone:** Below `640px` a group of filter chips is one row that scrolls inside its own box (`src/components/ui/ChipRow.tsx`), so the first result stays on the first screen. The summary sentence of a record comes before its buttons.
- **`UX-41` `[REVIEW]` — Phone Axis & Legend Legibility:** On `390px` screens, limit X-axis ticks to avoid collision, place legend horizontally wrapped above the chart (never floating over data), and preserve a subtle scroll cue if a chart intentionally scrolls sideways.

---

## 12. Copy Style

- **`UX-42` `[REVIEW]` — Plain Words, Active Voice:** Target grade 8–10 reading level for summaries, empty states, and helper text. Prefer active verbs and short sentences (≤ 22 words average).
  - *Bad:* `"This dashboard failed to be retrieved from the public DDK catalog."`
  - *Good:* `"Couldn’t load this dashboard. Check your connection and try again."`
- **`UX-43` `[SCRIPT]` — Zero Internal or Marketing Language:** Ban marketing hype (`"cutting-edge"`, `"revolutionary"`, `"unlock insights"`, `"seamless"`, `"powerful"`, `"comprehensive intelligence"`), AI self-references, and developer jargon (`"fetch"`, `"HTTP 400"`, `"JSON"`, `"null"`, `"undefined"`, `"schema"`, `"payload"`, `"endpoint"`) in primary reader copy. Technical SQL/JSON drawers may use precise query terms inside clearly labeled code panels.
- **`UX-44` `[REVIEW]` — Consistent Casing, Numbers & Dates:** Follow `CL-VIS-1`: sentence case everywhere (no ALL CAPS entity names or uppercase labels), comma-grouped figures, `Dec 19, 2026` everywhere on the page, tables included (`VIS-45`). Show no more than the source knows: a source that records years gets `1987–2026`.

---

## 13. Accessibility — WCAG 2.2 AA

- **`UX-45` `[SCRIPT]` — Landmarks & Skip Link:** Every page has exactly one `<header>`, one `<nav aria-label="…">` per nav group, one `<main id="main-content">`, one `<footer>`, and a visible-on-focus `"Skip to main content"` link as the first tabbable element.
- **`UX-46` `[SCRIPT]` — Single `<h1>` & Logical Heading Order:** Exactly one `<h1>` per page. Headings never skip levels (e.g., `h1` → `h3` is disallowed).
- **`UX-47` `[SCRIPT]` — Focus Management & Visible Focus:**
  - All interactive controls show a crisp `≥ 2px` high-contrast focus ring (`border-accent-line` / `outline`, ≥ 3:1 contrast — WCAG 2.2 SC 2.4.11/2.4.13).
  - Focus is not obscured by sticky headers (`scroll-margin-top` on anchors and targets).
  - Modals and drawers trap focus while open, close on `Escape`, and restore focus to the triggering button on close.
  - A button that adds rows (`ShowMore`) or opens a table (`CollapsedTableCard`) moves focus to what it added, never to the page body.
  - Route transitions move focus to `<main>` (without jumping scroll when restoring scroll position).
- **`UX-48` `[REVIEW]` — Status & Error Announcements:** Async loading/completion notices use `role="status"` (`aria-live="polite"`); blocking/failed fetch errors use `role="alert"`.
- **`UX-49` `[REVIEW]` — Reduced Motion:** Respect `@media (prefers-reduced-motion: reduce)` globally — disable transitions, smooth scrolling, and pulsing skeletons when enabled.
- **`UX-50` `[REVIEW]` — Non-Color Meaning & Form Labels:** Never convey status, party, chart series, or errors by color alone (pair with text or distinct shape/dash pattern). Every input, select, and filter control has an explicit programmatic `<label>` or `aria-label`, never placeholder-only.
- **`UX-51` `[SCRIPT]` — Target Size (WCAG 2.2 SC 2.5.8 + Phone Floor):** Every interactive control meets `≥ 24×24px` on desktop and `≥ 44×44px` on phone (`390px`), matching `CL-VIS-1`.

---

## 14. Performance Budgets for a Phone

Targets measured on a `390px` viewport (simulated mid-tier phone / 4× CPU slowdown where applicable; run one page at a time):

- **`UX-52` `[SCRIPT]` — Bundle Size Ceilings (Build Output):**
  - Initial entry JS chunk: **`≤ 250 kB` gzip** (`npm run build` prints the current size).
  - Total CSS bundle: **`≤ 25 kB` gzip**.
  - Route views (`InsightDashboardView`, `LiveArchetypeView`, `DdkEtlDrawer`) stay lazy-loaded.
- **`UX-53` `[REVIEW]` — Core Web Vitals Targets (Phone):**
  - **LCP (Largest Contentful Paint):** `≤ 2.5s` on warm cache, `≤ 4.0s` cold.
  - **INP (Interaction to Next Paint):** `≤ 200ms` (typing in search, switching filters, opening drawers).
  - **CLS (Cumulative Layout Shift):** `≤ 0.05` (reserve space with skeletons and fixed aspect-ratio chart frames).
- **`UX-54` `[REVIEW]` — Waiting Budgets:**
  - Instant search / suggestions (once the name list has loaded): **`≤ 400ms` p95**.
  - Entity profile (on a home connection): **`≤ 2.0s` p95** (cold first request shows the slow-load message past `4s`).
  - Dashboard: **`≤ 2.0s` p95**.
- **`UX-55` `[REVIEW]` — Request Hygiene:** Cancel obsolete suggestion/search fetches via `AbortController`; never fire duplicate identical API calls on mount; paginate large lists (default **25 rows** visible) rather than dumping thousands of DOM nodes.

---

## 15. Privacy & Trust

- **`UX-56` `[REVIEW]` — Source, Date & Coverage Next to Every Figure:** Every headline stat, chart, and table displays (or links directly within one visual group to) its **source dataset name**, **catalog updated date or data period** (honestly labeled — never say `"Data through <date>"` when the value is only the catalog publish date), and **coverage status** (complete vs. sampled vs. not covered). State a date that holds for the whole page once, in its header; a card repeats the source name but gives a date only when its own differs.
- **`UX-57` `[REVIEW]` — Neutral, Non-Implying Language:** Never imply guilt, corruption, quid pro quo, or wrongdoing from co-occurrence in public records.
  - *Bad:* `"Conflicts of interest"`, `"Shady ties"`, `"Bought by Big Pharma"`.
  - *Good:* `"Source data conflict flag (not a finding of wrongdoing)"`, `"Campaign contributions and lobbying filings"`, `"Organizations with both lobbying filings and federal contracts"`.
  - Remind readers where relevant that shared names or overlapping records do not prove personal coordination or improper conduct.
- **`UX-58` `[SCRIPT]` — No Client Tracking or Secret Collection:** No third-party analytics trackers, advertising pixels, cookies for profiling, or local storage of personally sensitive search histories without explicit user consent.

---

## 16. Enforcement

GitHub runs `npm run check` on every pull request, and the checks that need live data every Monday or when started by hand (`.github/workflows/live-data.yml`). Each script lists its exact cases at the top of the file, and that list is what a pass covers.

| Command | What it is for | Needs |
|---|---|---|
| `npm run check` | The static scan (`scripts/check-standards.ts`): raw technical errors in components (`UX-22`, `UX-43`) and banned internal words (`UX-31`). It also runs the unit tests, which cover page titles, back labels, not-found views and the shared state, link and glossary components (`UX-19`, `UX-21`, `UX-22`, `UX-25`), and the bundle size limits (`UX-52`). | No browser |
| `npm run check:search` | Asks the built site's search each benchmark query and compares the answer (`UX-02` to `UX-09`, `UX-11`, `UX-12`). With `--offline` it opens no site: it looks only at how each query is understood, so it says nothing about what a reader gets back. | The built site and the live catalog |
| `npm run check:ux` | A handful of reader journeys in a real browser: the search box by keyboard and its announcement (`UX-13` to `UX-15`), filter and scroll position after Back (`UX-17`, `UX-18`), not-found pages without Retry (`UX-20`, `UX-24`), the back label on a direct visit (`UX-19`), landmarks and headings (`UX-45`, `UX-46`), and focus after moving to a new page (`UX-47`). On ten pages it also looks for layout shift, sideways scroll, third-party hosts (`UX-58`), repeated requests and automated accessibility errors. | A browser and the live catalog |
| `npm run check:visual` | Touch target sizes (`UX-51`), with the rest of `docs/VISUAL_DESIGN_STANDARD.md`. | A browser and the live catalog |

The browser checks stay out of `npm run check` so that it runs quickly and offline. Run them before a release.

A banned word or phrase that has to stay, such as a glossary entry that explains it, is an exception that must be visible in the code with its reason.

---

## 17. Review Inventory (`docs/DAG_COMPLIANCE_INVENTORY.csv`)

Three columns record the file-by-file UX review. Rule 17 of `npm run check` checks the format; it cannot tell whether the review was good.

| Column Name | Allowed Values | Semantics |
|---|---|---|
| `ux_status` | `pass`, `needs_fix`, `not_applicable`, `not_reviewed` | `not_applicable` for files with no user-facing flow, search, copy or state; `needs_fix` while any `CL-UX-1` issue is open; `not_reviewed` until someone has read the file |
| `ux_reviewed` | `yes`, `no` | `yes` **only** after reading the file as it is now against `CL-UX-1` |
| `ux_notes` | Plain text (CSV-escaped) | What was checked in this file and what changed. No bulk or canned notes |

---

## 18. Decisions

These six points were open while this standard was a draft. This is how the site works now.

| # | Question | How it works |
|---|---|---|
| 1 | Typos (`UX-07`) | Results for the corrected word are shown at once, with a notice that says so. |
| 2 | ZIP codes (`20001`) | Not searchable. The page says so and suggests what to search for instead. |
| 3 | Well-known records that the source does not hold | A plain note says what the source covers. No other record is put in first place. |
| 4 | Glossary (`UX-30`) | Both ways: names are spelled out where there is room, and a definition that opens on hover or tap (`src/components/ui/TermDef.tsx`, Section 8.0) explains the term elsewhere. |
| 5 | Tables on large profiles (`UX-27`) | Decided by the owner's core concept: all full tables sit one click down. |
| 6 | Names in capital letters (`UX-04`) | Shown in normal case by rule, keeping acronyms such as LLC, PAC and EPA. |
