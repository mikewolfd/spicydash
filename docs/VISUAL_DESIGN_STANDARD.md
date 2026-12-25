# SpicyGov Visual Design Standard (`CL-VIS-1`)

**Status:** Adopted  
**Companion Specifications:** `docs/CODING_STANDARD.md` (`CL-SPEC-1`), `docs/IA_STANDARD.md` (`CL-IA-1`), `docs/UX_DESIGN_STANDARD.md` (`CL-UX-1`)  
**Order of precedence:** Section 0 of `docs/IA_STANDARD.md` is the owner's core concept. Where this document disagrees with it, Section 0 wins.  
**Applies to:** All UI components, stylesheets, SVG charts, visualizers, data-visual helpers, and server-supplied presentation metadata under `src/`.

---

## 1. Purpose, Brand Identity, and Non-Negotiable Principles

SpicyGov is a serious public-records research instrument built for journalists, civic analysts, and citizens inspecting primary federal datasets. Its visual design communicates **archival clarity, institutional neutrality, and verifiable data density** — never marketing polish or decorative UI trends.

### Preserved Identity
- **Canvas:** Warm archival paper (`#fcfcf7`) paired with crisp white record surfaces (`#ffffff`) and subtle sage wells (`#f3f6f1`).
- **Signature Accent:** Deep forest green (`#245c3a`) reserved strictly for primary actions, active selections, links, and keyboard focus.
- **Typography:** `Fraunces` for editorial display headings, `Plus Jakarta Sans` for UI and prose, `IBM Plex Mono` strictly for identifiers, code, stat values, chart ticks, and numeric/date table cells.
- **Surface Discipline:** Flat, hairline-bordered archival paper layout. **No gradients**, no blur/glassmorphism, no heavy shadows, no uppercase labels, no decorative pills, no rainbow card accents, and no trend styling.

### How Rules Are Tagged
Every rule in `CL-VIS-1` is numbered (`VIS-01` through `VIS-45`), testable, and marked with its enforcement mode:
- **`[SCRIPT]`** — A check covers at least part of the rule: `scripts/check-standards.ts` (`npm run check`) for the source code, or `scripts/check-visual.ts` (`npm run check:visual`) for the pages it opens in headless Chromium at `390px`, `768px`, and `1280px`. Section 15 says what each one covers.
- **`[REVIEW]`** — No script. Verified by a person via screenshot inspection, accessibility review, and file-by-file audit tracked in `docs/DAG_COMPLIANCE_INVENTORY.csv`.

### Empirical Baseline Addressed by `CL-VIS-1`
History: measured across `src/` and 116 live browser page views before this standard was applied:
1. **122 unique hex colors** across `src/` (`120` in TS/TSX across `1,400` uses + `2` CSS-only), `39` rendered text colors, bypassing `src/index.css` tokens.
2. **1,425 arbitrary Tailwind `[...]` classes** (`180` unique).
3. **16 rendered font sizes** (`20` code declarations) and **230 pieces of text under `12px`**.
4. **7 corner radii** (`rounded-xs`, `rounded-sm`, `rounded`, `rounded-md`, `rounded-lg`, `rounded-xl`, `rounded-full`) with no rule.
5. **Low-contrast decorative separator dot** at `2.41:1` and inconsistent muted icon/text tokens.
6. **504 words broken in the middle** (`Improveme-nts`, `Propos-ed Rule`, `Conclud-ed`) caused by global `td { overflow-wrap: anywhere }` in `src/index.css`, **73 oversized table rows**, and the **EPA phone profile at `44,900px` tall** (must drop under `12,000px` without removing access to any record).
7. **1,962 interactive targets under `24px`** and **599 phone controls under `44px`**.
8. **Repeated bordered row buttons** (`Search Federal Register for RIN`) inside every table row.
9. **Chart collisions and clipping** (overlapping bar/line labels, duplicate `'FY 2021'` ticks, phone horizontal clipping with no scroll cue, hover-only copy on touch screens).
10. **Unexplained rainbow top borders** on result and profile cards.
11. **Mismatched toolbar control heights** across inputs, selects, and buttons in the same row.
12. **Orphan stat tiles** in 3-column grids when displaying 5 tiles.
13. **Inconsistent monospace usage** (used on prose captions containing numbers) and redundant uppercase kickers.
14. **Nested cards inside cards** on topic pages and **diluted primary button hierarchy** (`Source tables` styled as strongly as `Search`).

---

## 2. Semantic Color Tokens & Verified WCAG 2.1 Contrast Matrix

### Core Token Rules
- **`VIS-01` `[SCRIPT]` — Single Source of Color Truth:** All hex color values SHALL live exclusively inside `@theme` / `:root` in `src/index.css`. Zero raw hex codes (`#rgb`, `#rrggbb`, `#rrggbbaa`), `rgb()`, `rgba()`, `hsl()`, or default Tailwind hue utilities (`bg-emerald-*`, `text-slate-*`, `border-amber-*`, etc.) may appear in any non-test `.ts` or `.tsx` file under `src/`. Rendered text colors in Chromium MUST belong strictly to the `CL-VIS-1` token palette.
- **`VIS-02` `[SCRIPT]` — Zero Arbitrary Tailwind Values:** Arbitrary bracket values (`bg-[...]`, `text-[...]`, `border-[...]`, `p-[...]`, `min-w-[...]`, `rounded-[...]`, etc.) are prohibited in `.tsx` and `.ts` class strings.
- **`VIS-03` `[SCRIPT]` — Mandatory WCAG 2.1 Contrast Floors:** Every rendered visible text element SHALL meet **≥ 4.5:1** contrast (≥ 3.0:1 for large text ≥ 24px or ≥ 18.67px bold) against its effective painted background, verified in headless Chromium by `scripts/check-visual.ts` and statically on `src/index.css` tokens in `scripts/check-standards.test.ts`. Every interactive control border, focus indicator, status border, and non-decorative SVG data mark SHALL meet **≥ 3.0:1** contrast (WCAG 2.1 SC 1.4.11).
- **`VIS-04` `[SCRIPT]` — No Gradients or Decorative Translucency:** CSS `linear-gradient`, `radial-gradient`, `conic-gradient`, Tailwind `bg-gradient-*`, `bg-linear-*`, `from-*`/`via-*`/`to-*`, `backdrop-blur-*`, and opacity-slashed text colors (`text-white/85`, `text-ink/60`, etc.) are prohibited.
- **`VIS-05` `[SCRIPT]` — No Inline Style Color or Typography Overrides:** JSX `style={{ color, backgroundColor, borderColor, fontSize, borderRadius }}` is prohibited. Dynamic SVG series colors MUST reference CSS custom properties (`var(--color-chart-1)` .. `var(--color-chart-5)`).

### 2.1 Canonical Token Set (`src/index.css` — Clean, Non-Doubled Utility Names)

| Group | CSS Variable | Tailwind Utility | Hex | Semantic Role |
|---|---|---|---|---|
| **Surface** | `--color-paper` | `bg-paper` | `#fcfcf7` | Page background (warm archival paper) |
| **Surface** | `--color-card` | `bg-card` | `#ffffff` | Primary cards, tables, modals, form controls |
| **Surface** | `--color-subtle` | `bg-subtle` | `#f3f6f1` | Table headers, recessed wells, hover rows, unselected count chips |
| **Surface** | `--color-tint` | `bg-tint` | `#e6f0e8` | Active navigation highlight, selected tinted chip fill |
| **Surface** | `--color-code` | `bg-code` | `#16201a` | SQL / DuckDB / JSON drawer output surface |
| **Text** | `--color-ink` | `text-ink` | `#1a211d` | Headings, primary prose, table values, active inputs |
| **Text** | `--color-ink-secondary` | `text-ink-secondary` | `#3c4d43` | Subtitles, section labels, table headers, secondary labels, unselected count badges |
| **Text** | `--color-ink-muted` | `text-ink-muted` | `#4f6055` | Captions, timestamps, provenance notes, axis ticks, helper text, separator dots |
| **Text** | `--color-inverse` | `text-inverse` | `#ffffff` | Text & counts on solid `bg-accent`, `bg-accent-hover`, or `bg-err-solid` |
| **Text** | `--color-code-ink` | `text-code-ink` | `#e6efe8` | Monospace code/SQL text inside `bg-code` |
| **Border** | `--color-line-subtle` | `border-line-subtle` | `#e4eae1` | Internal table row dividers, soft internal card hairlines |
| **Border** | `--color-line` | `border-line` | `#c5d1c3` | Outer card frames, outer table borders, disabled controls, divider rules (1.58:1 on white, so never the only edge of a working control) |
| **Border** | `--color-line-strong` | `border-line-strong` | `#5e7266` | Interactive inputs, selects, checkboxes, secondary buttons, unselected chips and tabs (≥ 5:1 UI boundary) |
| **Border** | `--color-accent-line` | `border-accent-line` | `#245c3a` | Selected controls, active tab indicator, focus outline |
| **Action** | `--color-accent` | `bg-accent` | `#245c3a` | Primary CTA fill |
| **Action** | `--color-accent-hover` | `bg-accent-hover` | `#1a452b` | Primary CTA hover/active fill |
| **Action** | `--color-link` | `text-link` | `#1e5233` | Inline links, table ID links, ghost action labels, active tab labels |
| **Status** | `--color-ok-bg` | `bg-ok-bg` | `#edf5ef` | Confirmed / copied / verified notice surface |
| **Status** | `--color-ok-line` | `border-ok-line` | `#508a61` | Success banner/badge border |
| **Status** | `--color-ok-ink` | `text-ok-ink` | `#1b4d2e` | Success icon & text |
| **Status** | `--color-warn-bg` | `bg-warn-bg` | `#fbf6e8` | Stale data / bounded sample / caution notice surface |
| **Status** | `--color-warn-line` | `border-warn-line` | `#9e731c` | Warning/stale banner border |
| **Status** | `--color-warn-ink` | `text-warn-ink` | `#6b4706` | Warning/stale icon & text |
| **Status** | `--color-err-bg` | `bg-err-bg` | `#fdf1ef` | Error / failed fetch / alert surface |
| **Status** | `--color-err-line` | `border-err-line` | `#bd584d` | Error banner border |
| **Status** | `--color-err-ink` | `text-err-ink` | `#8c2319` | Error icon & text |
| **Status** | `--color-err-solid` | `bg-err-solid` | `#9e2a1f` | Destructive CTA fill |
| **Status** | `--color-info-bg` | `bg-info-bg` | `#eef4f8` | Informational / provenance methodology notice surface |
| **Status** | `--color-info-line` | `border-info-line` | `#5282a3` | Info banner border |
| **Status** | `--color-info-ink` | `text-info-ink` | `#1d4b6b` | Info icon & text |
| **Data** | `--color-chart-1` | `var(--color-chart-1)` | `#245c3a` | Primary series (Forest — solid fill / solid line + circle marker) |
| **Data** | `--color-chart-2` | `var(--color-chart-2)` | `#8f540a` | Secondary series (Ochre — grouped bar / dashed line + square marker) |
| **Data** | `--color-chart-3` | `var(--color-chart-3)` | `#1f5a7a` | Tertiary series (Slate Blue — dash-dot line + diamond marker) |
| **Data** | `--color-chart-4` | `var(--color-chart-4)` | `#8f2d3e` | Fourth / deficit / contrast series (Burgundy — triangle marker) |
| **Data** | `--color-chart-5` | `var(--color-chart-5)` | `#53477d` | Fifth series (Indigo — ring marker) |
| **Data** | `--color-chart-grid` | `var(--color-chart-grid)` | `#e4eae1` | Dashed interior gridlines |
| **Data** | `--color-chart-axis` | `var(--color-chart-axis)` | `#6c7e73` | Zero baseline and axis spines (≥ 4.19:1) |

### 2.2 Verified WCAG 2.1 Contrast Matrix (Every Allowed Pair)

| Foreground Token | Background Token | Computed Ratio | WCAG 2.1 Level | Allowed Usage |
|---|---|---|---|---|
| `text-ink` (`#1a211d`) | `bg-card` (`#ffffff`) | **16.42:1** | AAA (≥ 7:1) | All text & headings on cards/tables/inputs |
| `text-ink` (`#1a211d`) | `bg-paper` (`#fcfcf7`) | **15.95:1** | AAA (≥ 7:1) | All text & headings on page canvas |
| `text-ink` (`#1a211d`) | `bg-subtle` (`#f3f6f1`) | **15.06:1** | AAA (≥ 7:1) | Primary text in wells & table headers |
| `text-ink` (`#1a211d`) | `bg-tint` (`#e6f0e8`) | **14.07:1** | AAA (≥ 7:1) | Primary text in tinted chips/nav |
| `text-ink-secondary` (`#3c4d43`) | `bg-card` (`#ffffff`) | **8.99:1** | AAA (≥ 7:1) | Subtitles, labels, table headers, secondary copy |
| `text-ink-secondary` (`#3c4d43`) | `bg-paper` (`#fcfcf7`) | **8.74:1** | AAA (≥ 7:1) | Page subtitles, category labels |
| `text-ink-secondary` (`#3c4d43`) | `bg-subtle` (`#f3f6f1`) | **8.25:1** | AAA (≥ 7:1) | Unselected filter count badges, recessed labels |
| `text-ink-secondary` (`#3c4d43`) | `bg-tint` (`#e6f0e8`) | **7.71:1** | AAA (≥ 7:1) | Secondary labels in tinted rows |
| `text-ink-muted` (`#4f6055`) | `bg-card` (`#ffffff`) | **6.69:1** | AA+ (≥ 4.5:1) | Captions, dates, helper text, middle-dot separators |
| `text-ink-muted` (`#4f6055`) | `bg-paper` (`#fcfcf7`) | **6.51:1** | AA+ (≥ 4.5:1) | Axis ticks, provenance notes on canvas |
| `text-ink-muted` (`#4f6055`) | `bg-subtle` (`#f3f6f1`) | **6.14:1** | AA+ (≥ 4.5:1) | Disabled control labels, table footer notes |
| `text-ink-muted` (`#4f6055`) | `bg-tint` (`#e6f0e8`) | **5.74:1** | AA+ (≥ 4.5:1) | Tinted chip metadata |
| `text-inverse` (`#ffffff`) | `bg-accent` (`#245c3a`) | **7.87:1** | AAA (≥ 7:1) | Primary button text |
| `text-inverse` (`#ffffff`) | `bg-accent-hover` (`#1a452b`) | **10.88:1** | AAA (≥ 7:1) | Primary button text on hover |
| `text-inverse` (`#ffffff`) | `bg-err-solid` (`#9e2a1f`) | **7.49:1** | AAA (≥ 7:1) | Destructive CTA text |
| `text-code-ink` (`#e6efe8`) | `bg-code` (`#16201a`) | **14.24:1** | AAA (≥ 7:1) | SQL / DuckDB / JSON drawer output |
| `text-link` (`#1e5233`) | `bg-card` (`#ffffff`) | **9.09:1** | AAA (≥ 7:1) | Links, table ID links, ghost buttons |
| `text-link` (`#1e5233`) | `bg-paper` (`#fcfcf7`) | **8.83:1** | AAA (≥ 7:1) | Page-level links & breadcrumbs |
| `text-link` (`#1e5233`) | `bg-subtle` (`#f3f6f1`) | **8.34:1** | AAA (≥ 7:1) | Links inside table headers/wells |
| `text-link` (`#1e5233`) | `bg-tint` (`#e6f0e8`) | **7.79:1** | AAA (≥ 7:1) | Active nav & selected tinted chip text |
| `text-ok-ink` (`#1b4d2e`) | `bg-ok-bg` (`#edf5ef`) | **8.80:1** | AAA (≥ 7:1) | Success alerts, copied confirmation |
| `text-warn-ink` (`#6b4706`) | `bg-warn-bg` (`#fbf6e8`) | **7.69:1** | AAA (≥ 7:1) | Stale-data banners, sample cautions |
| `text-err-ink` (`#8c2319`) | `bg-err-bg` (`#fdf1ef`) | **8.02:1** | AAA (≥ 7:1) | Error panels, failed fetches |
| `text-info-ink` (`#1d4b6b`) | `bg-info-bg` (`#eef4f8`) | **8.34:1** | AAA (≥ 7:1) | Info notices, methodology callouts |
| `border-line-strong` (`#5e7266`) | `bg-card` (`#ffffff`) | **5.15:1** | AA UI (≥ 3:1) | Inputs, selects, secondary buttons, unselected chips |
| `border-line-strong` (`#5e7266`) | `bg-paper` (`#fcfcf7`) | **5.01:1** | AA UI (≥ 3:1) | Canvas-mounted controls & search bar |
| `border-accent-line` (`#245c3a`) | `bg-card` (`#ffffff`) | **7.87:1** | AA UI (≥ 3:1) | Focus outline, active tab indicator |
| `border-ok-line` (`#508a61`) | `bg-ok-bg` (`#edf5ef`) | **3.67:1** | AA UI (≥ 3:1) | Success alert border |
| `border-warn-line` (`#9e731c`) | `bg-warn-bg` (`#fbf6e8`) | **3.95:1** | AA UI (≥ 3:1) | Stale/warning alert border |
| `border-err-line` (`#bd584d`) | `bg-err-bg` (`#fdf1ef`) | **4.07:1** | AA UI (≥ 3:1) | Error alert border |
| `border-info-line` (`#5282a3`) | `bg-info-bg` (`#eef4f8`) | **3.73:1** | AA UI (≥ 3:1) | Info alert border |
| `chart-1` (`#245c3a`) | `bg-paper` / `bg-card` | **7.65:1 / 7.87:1** | AAA | Primary series bars, lines & direct labels |
| `chart-2` (`#8f540a`) | `bg-paper` / `bg-card` | **5.93:1 / 6.10:1** | AA+ | Secondary series bars, lines & direct labels |
| `chart-3` (`#1f5a7a`) | `bg-paper` / `bg-card` | **7.28:1 / 7.50:1** | AAA | Tertiary series bars, lines & direct labels |
| `chart-4` (`#8f2d3e`) | `bg-paper` / `bg-card` | **7.81:1 / 8.04:1** | AAA | Fourth / deficit series bars, lines & direct labels |
| `chart-5` (`#53477d`) | `bg-paper` / `bg-card` | **7.95:1 / 8.19:1** | AAA | Fifth series bars, lines & direct labels |
| `chart-axis` (`#6c7e73`) | `bg-paper` / `bg-card` | **4.19:1 / 4.31:1** | AA UI (≥ 3:1) | Chart zero baseline & axis spines |

---

## 3. Record-Type Color Policy

- **`VIS-06` `[REVIEW]` — Remove Rainbow Record-Type Accents:** Record types (`Agency`, `Statute`, `Regulation`, `Court opinion`, `Spending`, `Official`, `Topic`, `Official ID`) SHALL NOT be encoded by colored top borders, colored left stripes, or multi-hue card tints.
- **`VIS-07` `[REVIEW]` — Monochrome Archival Record Identification:** Every result card, dossier header, dashboard card, and tracer node card SHALL use a neutral `1px` `border-line` frame on `bg-card` and identify its record type using:
  1. One `16px` Lucide icon (`text-ink-secondary`), plus
  2. One concise, plain-text sentence-case category label (`text-xs font-semibold text-ink-secondary`, unboxed, zero letter spacing).
- **`VIS-08` `[REVIEW]` — Reserve Color Strictly for Meaning:** Color outside neutral paper/ink tones is permitted only for (a) interactive brand/focus (`accent` / `link`), (b) system status (`ok`, `warn`, `err`, `info`), and (c) multi-series data visualizations (`chart-1`..`chart-5`).

---

## 4. Typography Scale, Sentence Case, & Font-Family Rules

### 4.1 The 7-Step Type Scale (`--text-xs` through `--text-3xl`)

| Token / Utility | Size | Line Height | Tracking | Allowed Weights | Permitted Roles |
|---|---|---|---|---|---|
| `text-xs` (`--text-xs`) | **12px** (`0.75rem`) | `1.35` (`16px`) | `0` | `500`, `600` | Captions, timestamps, provenance notes, chart axis ticks, filter count badges, table footnotes, sentence-case category labels (**12px hard floor**) |
| `text-sm` (`--text-sm`) | **14px** (`0.875rem`) | `1.45` (`20px`) | `0` | `400`, `500`, `600` | Buttons, inputs, selects, filter chips, nav items, table headers & cells, secondary card copy, status banners |
| `text-base` (`--text-base`) | **16px** (`1rem`) | `1.55` (`25px`) | `0` | `400`, `500`, `600` | Primary body prose, executive order text, dossier summaries, search input |
| `text-lg` (`--text-lg`) | **18px** (`1.125rem`) | `1.35` (`24px`) | `-0.01em` | `600` | Card titles, `h3` subsection headers, drawer section headings |
| `text-xl` (`--text-xl`) | **22px** (`1.375rem`) | `1.25` (`28px`) | `-0.015em` | `600` | Major section `h2` headings, standard `StatTile` headline values |
| `text-2xl` (`--text-2xl`) | **28px** (`1.75rem`) | `1.18` (`33px`) | `-0.02em` | `600` | Phone (`<768px`) page `h1` headings, featured KPI figures |
| `text-3xl` (`--text-3xl`) | **36px** (`2.25rem`) | `1.12` (`40px`) | `-0.025em` | `600` | Desktop (`≥768px`) primary page `h1`; homepage hero headline on phones |
| `text-hero` (`--text-hero`) | **56px** (`3.5rem`) | `1.04` (`58px`) | `0` | `400` | Homepage hero headline from `640px` up, and nothing else |

### 4.2 Typography Rules
- **`VIS-09` `[SCRIPT]` — 7-Step Scale & 12px Floor:** Only the 7 Tailwind text size classes (`text-xs`, `text-sm`, `text-base`, `text-lg`, `text-xl`, `text-2xl`, `text-3xl`) are permitted, plus `text-hero` in `HomeHeroSection.tsx` alone. `text-4xl`+, `text-[...]`, and SVG `fontSize` outside `{12, 14}` are prohibited. Verified both statically and in headless Chromium (zero rendered text `< 12px`, rendered sizes strictly in `{12, 14, 16, 18, 22, 28, 36}`, and `56` for the homepage `h1`).
- **`VIS-09a` `[REVIEW]` — Long Record Titles:** Record pages SHALL use `RecordHeading`. A title over 100 characters shows the part before its first semicolon as the heading and lists the other parts under it, with no word dropped. A heading over 70 characters takes `text-xl sm:text-2xl`, and one over 180 takes `text-lg sm:text-xl`. Other sentences name a long-titled record as “this rule” or “this bill” instead of repeating the title. Everywhere else a title stands for its page (links, lists, table cells, cards), `TitleText` shows the first part and “and N more”. `ActionDestination`, `CivicLink` and `ExternalLink` do this on their own, so pass them the full title.
- **`VIS-10` `[SCRIPT]` — No Uppercase Labels or Expanded Tracking Anywhere:** `uppercase`, `tracking-wide`, `tracking-wider`, `tracking-widest`, and `text-transform: uppercase` are prohibited across the codebase. Section kickers, table headers, badges, and category labels SHALL use **sentence case** with normal tracking (`0`). Delete any kicker that merely repeats its heading.
- **`VIS-11` `[REVIEW]` — Strict Font-Family Assignment:**
  - **`Fraunces` (`font-serif`)**: ONLY page `h1`, major section `h2`, dossier/topic/dashboard titles, and homepage hero headline.
  - **`Plus Jakarta Sans` (`font-sans`)**: Default for ALL body prose, UI labels, buttons, filter chips, nav items, card titles (`h3`), table text, status alerts, empty states, and **sentences or captions that happen to contain numbers** (e.g. `"Showing 1–25 of 1,500 matching records"`, `"Updated Dec 19, 2026"`, `"30 live dashboards"`).
  - **`IBM Plex Mono` (`font-mono tabular-nums`)**: EXCLUSIVELY for (1) official federal identifiers (`RIN`, `USC`, `CFR`, `P.L.`, `Docket`, `Bill ID`, `CIK`, `EIN`, `UEI`, `FR Doc`); (2) SQL queries, column names, and catalog table identifiers; (3) `StatTile` headline values; (4) SVG chart ticks and direct numeric labels; and (5) numeric table cells. **NEVER** on prose sentences or captions containing numbers.
- **`VIS-12` `[REVIEW]` — Tabular Numerals & Prose Measure:** Every numeric cell, stat value, and chart tick MUST include `tabular-nums` alongside `font-mono`. Narrative prose blocks cap at `max-w-prose` (`65ch`).

---

## 5. Spacing Scale & Page Layout

- **`VIS-13` `[REVIEW]` — Spacing Scale:** Margin, padding, and gap utilities use these Tailwind steps: `0`, `0.5`, `1`, `1.5`, `2`, `2.5`, `3`, `3.5`, `4` to `10`, `12`, `14`, `16`, `20`. The half steps are for small parts such as badges and icon alignment; between sections and cards use the table below. No script checks the step, but bracket values such as `mt-[7px]` fail `VIS-02`.

| Region | Mobile (`390px`) | Tablet (`768px`) | Desktop (`1280px`) |
|---|---|---|---|
| Page outer container | `max-w-6xl mx-auto px-4` | `px-6` | `px-8` |
| Vertical rhythm between sections | `space-y-6` (`24px`) | `space-y-8` (`32px`) | `space-y-10` (`40px`) |
| Card internal padding | `p-4` (`16px`) | `p-5` (`20px`) | `p-6` (`24px`) |
| Compact tile / alert padding | `p-3` (`12px`) | `p-4` (`16px`) | `p-4` (`16px`) |
| Toolbar / filter row gap | `gap-2` (`8px`) | `gap-2` (`8px`) | `gap-3` (`12px`) |
| Grid gutter between cards | `gap-3` (`12px`) | `gap-4` (`16px`) | `gap-4` (`16px`) |

---

## 6. Corner Radii (Maximum 3 Radii)

| Utility | Value | Exact Usage |
|---|---|---|
| `rounded-sm` (`--radius-sm`) | **4px** (`0.25rem`) | Inline count tags, status badges, inline code spans, SVG bar corners |
| `rounded-md` (`--radius-md`) | **6px** (`0.375rem`) | Buttons, text inputs, selects, filter chips, pagination buttons, alerts/banners |
| `rounded-lg` (`--radius-lg`) | **10px** (`0.625rem`) | Cards, stat tiles, data table wrappers, chart frames, modals, drawers |
| `rounded-none` | **0px** | Flush internal dividers, full-bleed sticky headers, attached drawer edges |

- **`VIS-14` `[SCRIPT]` — Strict 3-Radius Enforcement:** `rounded-xs`, bare `rounded`, `rounded-xl`, `rounded-2xl`, `rounded-3xl`, `rounded-full`, and `rounded-[...]` are prohibited everywhere. Rendered border radii in Chromium MUST belong strictly to `{0px, 4px, 6px, 10px}`. (SVG chart markers use `<circle>`, never HTML `rounded-full`.)
- **`VIS-15` `[REVIEW]` — Zero Pill Discipline:** Static metadata, agency names, tags, and filter chips SHALL NEVER use full-pill styling.

---

## 7. Borders, Elevation, and Surface Nesting

- **`VIS-16` `[REVIEW]` — Single-Level Card Nesting (No Cards Inside Cards):** At most **one** bordered `bg-card` container (`rounded-lg border border-line bg-card`) may sit on `bg-paper`. Inside any card, sub-groups MUST use hairline dividers (`border-t border-line-subtle pt-4`) or flat recessed wells (`rounded-md bg-subtle p-4` with no outer card border/shadow).
- **`VIS-17` `[SCRIPT]` — Flat Archival Elevation:** `shadow-md`, `shadow-lg`, `shadow-xl`, `shadow-2xl`, and `shadow-[...]` are prohibited. `shadow-sm` is permitted ONLY on floating overlays (modals, drawers, autocomplete popovers) alongside `border-line-strong`.

---

## 8. Icon Sizes & Affordance Rules

- **`VIS-18` `[REVIEW]` — 3-Step Icon Scale (`14px`, `16px`, `20px`):** Lucide icons use `strokeWidth={1.75}` and `h-3.5 w-3.5` (`14px`, inline external link / sort chevron / copy), `h-4 w-4` (`16px`, buttons / inputs / chips / alerts / category label), or `h-5 w-5` (`20px`, header mark / modal close / empty state). No decorative icons on every list line.

---

## 9. Control Heights & Touch Targets

- **`VIS-19` `[SCRIPT]` — Row Height Alignment & Touch Floors:**
  - **Phone (`<640px`, tested at `390px`)**: Every interactive control (buttons, inputs, selects, filter chips, tabs, pagination, row links) MUST be at least **44px (`min-h-11`)** tall.
  - **Everywhere**: Every interactive control MUST be at least **24px × 24px** (WCAG 2.2 SC 2.5.8).
  - **Same-Row Alignment**: Every sibling input, select, button, and filter chip sharing a horizontal toolbar row MUST have the exact same rendered height (`h-9` / `36px` on desktop `≥640px`, `min-h-11` / `44px` on phone).
  - **Hero Search Bar**: Input and adjacent `Search` submit button share `h-11` (`44px`) on all viewports.

---

## 10. Interactive States

- **`VIS-20` `[REVIEW]` — Complete 5-State Matrix:**
  - **Focus (`:focus-visible`)**: `outline-3 outline-offset-2 outline-accent-line` (`#245c3a`).
  - **Hover**: Primary `bg-accent-hover`; Secondary/Chip `bg-subtle border-accent-line`; Ghost/Link `underline text-link`; Interactive card `border-accent-line`.
  - **Active**: Primary `bg-accent-hover`; Secondary `bg-tint border-accent-line`.
  - **Selected**: Chips, tabs and navigation `bg-tint text-link border-accent-line` (7.79:1), with the count badge `bg-card text-link`. The solid green fill is kept for the one primary button (`VIS-21`).
  - **Disabled**: `bg-subtle text-ink-muted border-line cursor-not-allowed` (6.14:1 — legible without opacity fade).

---

## 11. Component Patterns

### 11.1 Button Hierarchy
- **`VIS-21` `[SCRIPT]` — Strictly One Primary Button Per View:** Each rendered view (outside an open modal/drawer, or inside the active modal/drawer) SHALL contain **at most one** visible solid primary button (`data-primary-action="true"` / `bg-accent text-inverse`).
- **`VIS-22` `[REVIEW]` — 4-Tier Button System:**
  1. **Primary** (`bg-accent hover:bg-accent-hover text-inverse border border-accent-line rounded-md text-sm font-semibold`): Single main CTA (`Search`, `Run query`, `Retry`).
  2. **Secondary** (`bg-card hover:bg-subtle text-ink border border-line-strong rounded-md text-sm font-semibold`): Utility actions (`Source tables`, `Export CSV`, `Copy link`, `Build with AI`, `Clear filters`).
  3. **Ghost** (`bg-transparent hover:bg-subtle text-link rounded-md text-sm font-semibold`): Inline disclosures (`Show more`, `Expand SQL`, `Reset`).
  4. **Destructive** (`bg-err-solid text-inverse rounded-md text-sm font-semibold` or outlined `border-err-line text-err-ink`).

### 11.2 Filter Chips, Badges, & Links
- **`VIS-23` `[REVIEW]` — Filter Chips & Count Badges:** Unselected chips use `bg-card border border-line-strong text-ink rounded-md text-sm font-medium` with count `bg-subtle text-ink-secondary rounded-sm px-1.5 py-0.5 text-xs tabular-nums` (8.25:1). Selected chips use `bg-tint border border-accent-line text-link rounded-md text-sm font-semibold` with count `bg-card text-link rounded-sm px-1.5 py-0.5 text-xs tabular-nums` (9.09:1). Use `src/components/ui/FilterChip.tsx`.
- **`VIS-24` `[REVIEW]` — Status Badges Only:** Boxed badges (`rounded-sm px-2 py-0.5 text-xs font-semibold border`) are permitted ONLY for system status (`Stale`, `Verified`, `Sample`, `Error`, `Live`) in sentence case with one of the 4 status token triples. Static metadata renders as plain text separated by a middle dot (`·` in `text-ink-muted`, 6.51–6.69:1 — fixing the previous 2.41:1 decorative dot).
- **`VIS-25` `[REVIEW]` — Links:** Inline links use `text-link underline underline-offset-2 decoration-line hover:decoration-accent-line`. External official links append a `14px` `ExternalLink` icon (`aria-hidden="true"`).

### 11.3 Stat Tiles & Orphan-Free Responsive Grids
- **`VIS-26` `[REVIEW]` — Deterministic Orphan-Free Stat Grid:**

| Tile Count (`N`) | Phone (`390px`) | Tablet (`768px`) | Desktop (`1280px`) |
|---|---|---|---|
| `N = 1` | `grid-cols-1` | `grid-cols-1` | `grid-cols-1` |
| `N = 2` | `grid-cols-2` | `grid-cols-2` | `grid-cols-2` |
| `N = 3` | `grid-cols-2` (3rd `col-span-2`) | `grid-cols-3` | `grid-cols-3` |
| `N = 4` | `grid-cols-2` | `grid-cols-2` | `grid-cols-4` |
| **`N = 5`** | `grid-cols-2` (5th `col-span-2`) | `md:grid-cols-6` (first 2 `md:col-span-3`, next 3 `md:col-span-2`) | **`lg:grid-cols-5`** (equal single row of 5 — no implied ranking) |
| `N = 6` | `grid-cols-2` | `md:grid-cols-3` | `lg:grid-cols-3` |
| `N > 6` | `grid-cols-2` (last `col-span-2` if odd) | `md:grid-cols-3` (balanced) | `lg:grid-cols-4` (balanced) |

- Every `StatTile` uses `rounded-lg border border-line bg-card p-4`, label in `font-sans text-xs font-semibold text-ink-secondary`, value in `font-mono text-xl font-semibold tabular-nums text-ink` (or `text-link` when navigable), and sublabel in `font-sans text-xs text-ink-muted`.

### 11.4 Section Headers & Four Data States
- **`VIS-27` `[REVIEW]` — Section Headers:** Optional sentence-case kicker (`font-sans text-xs font-semibold text-ink-secondary`, omitted whenever it would repeat the heading), `h2` (`font-serif text-xl font-semibold text-ink`), concise subtitle (`font-sans text-sm text-ink-secondary`), right-aligned Secondary/Ghost slot, bottom rule `border-b border-line-subtle pb-3`.
- **`VIS-28` `[REVIEW]` — Four Explicit Data States:** Loading (`bg-subtle rounded-md animate-pulse`, `role="status"`), Empty Confirmed (`bg-subtle rounded-md p-6 text-center` + reset Secondary button), Error (`bg-err-bg border border-err-line text-err-ink rounded-md p-4`, `role="alert"` + `Retry`), Stale (`bg-warn-bg border border-warn-line text-warn-ink rounded-md px-4 py-3`, `role="status"` + as-of timestamp).

---

## 12. Data Table Pattern (Desktop & 390px Phone)

- **`VIS-29` `[SCRIPT]` — Ban Global Mid-Word Wrapping:** Remove `:where(h1, h2, h3, td, dd, p, a) { overflow-wrap: anywhere; }` from `src/index.css`. Prose, headings, labels, and table text use `overflow-wrap: break-word; word-break: normal; hyphens: none`. Only official identifiers and raw URLs receive `.civic-id-wrap` (`overflow-wrap: anywhere`). Verified in Chromium by `scripts/check-visual.ts` (zero words broken mid-word).
- **`VIS-30` `[SCRIPT]` — Desktop Table Column & Row-Height Discipline (`≥640px`):**
  - Wrapper: `rounded-lg border border-line bg-card overflow-x-auto`.
  - Header row: `bg-subtle border-b border-line text-xs font-semibold text-ink-secondary` (sentence case, never uppercase).
  - Body rows: `border-b border-line-subtle text-sm text-ink hover:bg-subtle`, **row height ≤ `260px` on desktop**.
  - Title/description columns: `min-w-52` (`208px`); numeric/date/code columns: `whitespace-nowrap font-mono tabular-nums`, numbers right-aligned.
- **`VIS-31` `[SCRIPT]` — Phone Stacked Record Layout & Single Assistive-Tech Exposure (`<640px`):**
  - Multi-column tables SHALL conditionally render **either** the `<table>` (on `≥640px`) **or** the stacked Definition Record list (on `<640px`) via a responsive media-query hook — **never both in the DOM or accessibility tree simultaneously**.
  - Always state the total row count in plain sentence prose (`Showing 1–10 of 396 records`, in `font-sans`, never monospace).
  - Each phone record item sits inside the single outer `rounded-lg border border-line bg-card divide-y divide-line-subtle` container (no nested cards), with full-width title, compact 2-column `<dl>` metadata grid, and inline `min-h-11` action link. Every phone record item MUST be **≤ `400px` tall** (target `≤ 180px`), with default pagination of **10 rows** per table section on `<640px` (bringing the EPA phone profile from `44,900px` well under `12,000px` while keeping every record reachable via pagination/search).
- **`VIS-32` `[REVIEW]` — Compact Inline Identifier Links:** Replace repeated bordered row buttons (`Search Federal Register for RIN`) with a compact unbordered inline link showing the identifier itself (`RIN 2060-AV52` + `14px` `ExternalLink` icon, `font-mono text-sm text-link underline underline-offset-2 whitespace-nowrap`, accessible `aria-label` naming the official source, `min-h-11 sm:min-h-6 inline-flex items-center`).

---

## 13. Chart & Data Visualization Rules

- **`VIS-33` `[REVIEW]` — Never Rely on Color Alone:** Multi-series charts pair `chart-1`..`chart-5` with distinct stroke dash patterns and distinct point markers plus a visible legend.
- **`VIS-34` `[REVIEW]` — Axis Tick Deduplication:** X-axis and Y-axis tick generators deduplicate formatted labels before rendering so duplicate ticks (such as `'FY 2021'` twice) never appear, and stride crowded labels deterministically.
- **`VIS-35` `[SCRIPT]` — Zero Overlapping SVG Text & Touch-Accessible Fallback:**
  - Every SVG text label passes a `6px` bounding-box clearance check against neighboring bar labels, trend-line labels, and axis borders. Verified in Chromium by `scripts/check-visual.ts` (zero overlapping `<text>` bounding boxes inside any `<svg>`).
  - Any value suppressed from static SVG paint due to collision MUST still be readable without hovering: populate the chart's inspector strip by default (selecting the latest or highlighted period on initial load, with prev/next or tap selection) AND provide a clean accessible data summary/table toggle underneath.
  - Copy like `"Hover over a year"` SHALL NOT appear on touch screens (use device-neutral copy such as `"Select a period to inspect breakdown"`).
- **`VIS-36` `[REVIEW]` — Narrow-Screen Chart Scroll Cue (Zero Gradients):** Wide charts on `<768px` render inside a focusable `overflow-x-auto` frame, without a border or background of its own because it already sits in a card (`VIS-16`), with a visible non-gradient scroll cue (`Scroll chart horizontally →`, hidden once scrolled to end or when chart fits) and crisp `border-r-2 border-line-strong` edge cue while scrollable.

---

## 14. Responsive Breakpoint Rules (`390px`, `768px`, `1280px`)

- **`VIS-37` `[SCRIPT]` — Zero Horizontal Overflow & Zero Clipped Text:** Every audited route at `390px`, `768px`, and `1280px` MUST pass in Chromium with `0px` horizontal document overflow, zero clipped text (scrollWidth/scrollHeight overflow inside non-scrollable elements without deliberate ellipsis), and zero console errors.

| Aspect | Phone (`390px`) | Tablet (`768px`) | Desktop (`1280px`) |
|---|---|---|---|
| **Page H1** | `text-2xl` (`28px`) | `text-3xl` (`36px`) | `text-3xl` (`36px`) |
| **Sticky Header** | `≤ 56px` height | Single row (`60px`) | Single row (`64px`) |
| **Filter Toolbars** | `min-h-11` (`44px`) controls | Same-height `h-9` (`36px`) rows | Same-height `h-9` (`36px`) rows |
| **5 Stat Tiles** | 2-col (5th `col-span-2`) | 6-col (`3+3` / `2+2+2`) | 5-col single row (`lg:grid-cols-5`) |
| **Data Tables** | Stacked Definition Records only (10/page, `≤400px`/row) | Desktop `<table>` only (`≤260px`/row) | Desktop `<table>` only (`≤260px`/row) |
| **Charts** | Scrollable frame + non-gradient cue + default-populated inspector | Full-width or scrollable | Full-width SVG |

---

## 15. Automated Enforcement (`npm run check` & `npm run check:visual`)

### 15.1 Static checks (`npm run check`)

`scripts/visualScanners.ts` holds the exact patterns. The first eight look at class names and styles in the non-test `.ts` and `.tsx` files under `src/`. The last two look at `src/index.css`.

| Rule | Fails on |
|---|---|
| `VIS-01` | Hex, `rgb()`, `hsl()` and default Tailwind palette colors outside `src/index.css` |
| `VIS-02` | Tailwind utilities with a value in brackets |
| `VIS-04` | `bg-gradient-*`, `bg-linear-*`, linear and radial gradients, background blur, see-through text colors, `from-`/`via-`/`to-` color classes, conic gradients |
| `VIS-05` | Inline `style` that sets a color, font size, corner radius or shadow |
| `VIS-09` | Text sizes outside the scale, and SVG `fontSize` other than 12 or 14 |
| `VIS-10` | Uppercase and widened letter spacing, here and in `src/index.css` |
| `VIS-14` | Corner radii outside the scale |
| `VIS-17` | Shadows heavier than `shadow-sm` |
| `VIS-29` | `overflow-wrap: anywhere` on anything but official identifiers |
| `VIS-39` | A color pair from the contrast list that falls below its minimum |

### 15.2 Browser checks (`npm run check:visual`)

Opens pages of the running site at **`390×844`**, **`768×1024`**, and **`1280×900`**. The page list is `buildRouteMatrix` in `scripts/check-visual.ts`: Home, two searches, the index pages, all 26 dashboards, a sample of topics, and one profile for each record type. A pass covers those pages only. A page that did not finish loading, or a profile that opened as "not found", was not checked. It fails on:

- **`VIS-01` / `VIS-09` / `VIS-14`**: a text color, font size or corner radius outside the scale, or text under `12px`.
- **`VIS-03`**: visible text below WCAG 2.1 AA contrast against the background it is painted on.
- **`VIS-19`**: a control under `44px` on a phone or `24px` anywhere, or controls of different heights on one toolbar row.
- **`VIS-21`**: more than one visible primary button in a view.
- **`VIS-29`**: a word broken across lines, except in official identifiers.
- **`VIS-30` / `VIS-31`**: a table row over `260px` on a desktop or a stacked record over `400px` on a phone, both layouts offered to a screen reader at once, or an EPA profile over `12,000px` on a phone.
- **`VIS-35`**: overlapping text inside a chart.
- **`VIS-37`**: sideways page overflow, clipped text, or a browser console error.

- **`VIS-38` `[REVIEW]` — No Quiet Exceptions:** Fix the page, not the check. A check may not skip a file or a page unless the reason is written next to the exception.
- **`VIS-39` `[SCRIPT]` — CSS Token Contrast:** `REQUIRED_CONTRAST_PAIRS` in `scripts/visualScanners.ts` lists the color pairs that must keep their contrast in `src/index.css`. Every pair in Section 2.2 belongs in that list; when you add a row there, add the pair here too.

---

## 16. Compliance Inventory Tracking (`docs/DAG_COMPLIANCE_INVENTORY.csv`)

Three columns track `CL-VIS-1` adoption across every file in `docs/DAG_COMPLIANCE_INVENTORY.csv`:

| Column Name | Allowed Values | Semantics |
|---|---|---|
| `visual_status` | `pass`, `needs_fix`, `not_applicable`, `not_reviewed` | `not_applicable` for non-visual server/pure-logic files with zero colors/classes/presentation strings; `needs_fix` for any file with remaining `CL-VIS-1` issues; `not_reviewed` until someone has read the file |
| `visual_reviewed` | `yes`, `no` | Set to `yes` ONLY after opening and auditing the file against `CL-VIS-1` |
| `visual_notes` | Plain text (CSV-escaped) | Concrete audit note stating what was checked and what changed (or why `not_applicable`) |

### Completion Criteria
- **`VIS-40` `[SCRIPT]` — Zero Static Gate Violations:** `npm run check` passes.
- **`VIS-41` `[SCRIPT]` — Zero Browser Gate Violations:** `npm run check:visual` passes on every page it opens at `390px`, `768px`, and `1280px`.
- **`VIS-42` `[REVIEW]` — Honest Review Record:** the goal is no `needs_fix` or `not_reviewed` rows in `docs/DAG_COMPLIANCE_INVENTORY.csv`, reached by reviewing files, never by filling in the column.
- **`VIS-43` `[REVIEW]` — Visual Screenshot Inspection:** Real screenshots of at least 12 distinct pages at `390px` and `1280px` inspected and polished for visual craft beyond automated checks.
- **`VIS-44` `[REVIEW]` — Clean Install:** `npm ci` succeeds. Rule 13 of `npm run check` compares `package.json` with `package-lock.json`, which catches most drift.
- **`VIS-45` `[REVIEW]` — Date Format Rule:** Use one date format everywhere a reader looks, table columns included: `Dec 19, 2026` (short English month, day without leading zero, comma, 4-digit year), always UTC / calendar-date exact, never drifting by browser timezone.
  - Rows can keep the source's `2026-12-19`. The shared table cells turn it into words (`table/tableDisplay.ts`), sorting uses the value itself, and CSV files keep the ISO form.
  - Do not mix numeric slash dates (`12/19/2026`), full month names (`December 19, 2026`), or raw ISO timestamps (`2026-12-19T00:00:00Z`) in user-facing UI. When a source supplies only a year (`2026`) or year-month (`2026-12`), preserve that precision without inventing a day.

