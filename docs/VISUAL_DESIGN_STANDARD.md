# CivicLedger Visual Design Standard (`CL-VIS-1`)

**Status:** Adopted (with Amendments 1–6)  
**Companion Specification:** `docs/CODING_STANDARD.md` (`CL-SPEC-1`)  
**Applies to:** All UI components, stylesheets, SVG charts, visualizers, data-visual helpers, and server-supplied presentation metadata under `src/`.

---

## 1. Purpose, Brand Identity, and Non-Negotiable Principles

CivicLedger is a serious public-records research instrument built for journalists, civic analysts, and citizens inspecting primary federal datasets. Its visual design communicates **archival clarity, institutional neutrality, and verifiable data density** — never marketing polish or decorative UI trends.

### Preserved Identity
- **Canvas:** Warm archival paper (`#fcfcf7`) paired with crisp white record surfaces (`#ffffff`) and subtle sage wells (`#f3f6f1`).
- **Signature Accent:** Deep forest green (`#245c3a`) reserved strictly for primary actions, active selections, links, and keyboard focus.
- **Typography:** `Fraunces` for editorial display headings, `Plus Jakarta Sans` for UI and prose, `IBM Plex Mono` strictly for identifiers, code, stat values, chart ticks, and numeric/date table cells.
- **Surface Discipline:** Flat, hairline-bordered archival paper layout. **No gradients**, no blur/glassmorphism, no heavy shadows, no uppercase labels, no decorative pills, no rainbow card accents, and no trend styling.

### How Rules Are Tagged
Every rule in `CL-VIS-1` is numbered (`VIS-01` through `VIS-44`), testable, and marked with its enforcement mode:
- **`[SCRIPT]`** — Enforced automatically with **zero allowlists** by `scripts/check-standards.ts` (`npm run check`) and/or `scripts/check-visual.ts` (`npm run check:visual` in headless Chromium at `390px`, `768px`, and `1280px`).
- **`[REVIEW]`** — Verified via screenshot inspection, accessibility review, and file-by-file audit tracked in `docs/DAG_COMPLIANCE_INVENTORY.csv`.

### Empirical Baseline Addressed by `CL-VIS-1`
Measured across `src/` and 116 live browser page views prior to Step 2:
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
| **Border** | `--color-line` | `border-line` | `#c5d1c3` | Outer card frames, outer table borders, inactive tabs, divider rules |
| **Border** | `--color-line-strong` | `border-line-strong` | `#5e7266` | Interactive inputs, selects, checkboxes, secondary buttons, unselected chips (≥ 5:1 UI boundary) |
| **Border** | `--color-accent-line` | `border-accent-line` | `#245c3a` | Selected controls, active tab indicator, focus outline |
| **Action** | `--color-accent` | `bg-accent` | `#245c3a` | Primary CTA fill, selected solid chip fill |
| **Action** | `--color-accent-hover` | `bg-accent-hover` | `#1a452b` | Primary CTA hover/active fill; count badge inside selected solid chips |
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
| `text-inverse` (`#ffffff`) | `bg-accent` (`#245c3a`) | **7.87:1** | AAA (≥ 7:1) | Primary button text, selected solid chip label |
| `text-inverse` (`#ffffff`) | `bg-accent-hover` (`#1a452b`) | **10.88:1** | AAA (≥ 7:1) | Primary hover text; selected filter count badges |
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
| `text-3xl` (`--text-3xl`) | **36px** (`2.25rem`) | `1.12` (`40px`) | `-0.025em` | `600` | Desktop (`≥768px`) primary page `h1` & homepage hero headline |

### 4.2 Typography Rules
- **`VIS-09` `[SCRIPT]` — 7-Step Scale & 12px Floor:** Only the 7 Tailwind text size classes (`text-xs`, `text-sm`, `text-base`, `text-lg`, `text-xl`, `text-2xl`, `text-3xl`) are permitted. `text-4xl`+, `text-[...]`, and SVG `fontSize` outside `{12, 14}` are prohibited. Verified both statically and in headless Chromium (zero rendered text `< 12px`, rendered sizes strictly in `{12, 14, 16, 18, 22, 28, 36}`).
- **`VIS-10` `[SCRIPT]` — No Uppercase Labels or Expanded Tracking Anywhere:** `uppercase`, `tracking-wide`, `tracking-wider`, `tracking-widest`, and `text-transform: uppercase` are prohibited across the codebase. Section kickers, table headers, badges, and category labels SHALL use **sentence case** with normal tracking (`0`). Delete any kicker that merely repeats its heading.
- **`VIS-11` `[REVIEW]` — Strict Font-Family Assignment:**
  - **`Fraunces` (`font-serif`)**: ONLY page `h1`, major section `h2`, dossier/topic/dashboard titles, and homepage hero headline.
  - **`Plus Jakarta Sans` (`font-sans`)**: Default for ALL body prose, UI labels, buttons, filter chips, nav items, card titles (`h3`), table text, status alerts, empty states, and **sentences or captions that happen to contain numbers** (e.g. `"Showing 1–25 of 1,500 matching records"`, `"Updated Dec 19, 2026"`, `"30 live dashboards"`).
  - **`IBM Plex Mono` (`font-mono tabular-nums`)**: EXCLUSIVELY for (1) official federal identifiers (`RIN`, `USC`, `CFR`, `P.L.`, `Docket`, `Bill ID`, `CIK`, `EIN`, `UEI`, `FR Doc`); (2) SQL queries, column names, and catalog table identifiers; (3) `StatTile` headline values; (4) SVG chart ticks and direct numeric labels; and (5) numeric or date table cells. **NEVER** on prose sentences or captions containing numbers.
- **`VIS-12` `[REVIEW]` — Tabular Numerals & Prose Measure:** Every numeric cell, stat value, and chart tick MUST include `tabular-nums` alongside `font-mono`. Narrative prose blocks cap at `max-w-prose` (`65ch`).

---

## 5. Spacing Scale & Page Layout

- **`VIS-13` `[SCRIPT]` — 4px Grid Spacing Scale:** All margin, padding, and gap utilities SHALL use the standard 4px Tailwind scale (`0`, `1`, `1.5`, `2`, `3`, `4`, `5`, `6`, `8`, `10`, `12`). No arbitrary spacing values.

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
  - **Selected**: Solid chip `bg-accent text-inverse border-accent-line` (count badge `bg-accent-hover text-inverse`, 10.88:1); Tinted nav/tab `bg-tint text-link border-accent-line` (7.79:1).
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
- **`VIS-23` `[REVIEW]` — Filter Chips & Count Badges:** Unselected chips use `bg-card border border-line-strong text-ink rounded-md text-sm font-medium` with count `bg-subtle text-ink-secondary rounded-sm px-1.5 py-0.5 text-xs tabular-nums` (8.25:1). Selected chips use `bg-accent border border-accent-line text-inverse rounded-md text-sm font-semibold` with count `bg-accent-hover text-inverse rounded-sm px-1.5 py-0.5 text-xs tabular-nums` (10.88:1).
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
- **`VIS-34` `[SCRIPT]` — Axis Tick Deduplication:** X-axis and Y-axis tick generators deduplicate formatted labels before rendering so duplicate ticks (such as `'FY 2021'` twice) never appear, and stride crowded labels deterministically.
- **`VIS-35` `[SCRIPT]` — Zero Overlapping SVG Text & Touch-Accessible Fallback:**
  - Every SVG text label passes a `6px` bounding-box clearance check against neighboring bar labels, trend-line labels, and axis borders. Verified in Chromium by `scripts/check-visual.ts` (zero overlapping `<text>` bounding boxes inside any `<svg>`).
  - Any value suppressed from static SVG paint due to collision MUST still be readable without hovering: populate the chart's inspector strip by default (selecting the latest or highlighted period on initial load, with prev/next or tap selection) AND provide a clean accessible data summary/table toggle underneath.
  - Copy like `"Hover over a year"` SHALL NOT appear on touch screens (use device-neutral copy such as `"Select a period to inspect breakdown"`).
- **`VIS-36` `[REVIEW]` — Narrow-Screen Chart Scroll Cue (Zero Gradients):** Wide charts on `<768px` render inside a focusable `overflow-x-auto rounded-lg border border-line bg-paper` frame with a visible non-gradient scroll cue (`Scroll chart horizontally →`, hidden once scrolled to end or when chart fits) and crisp `border-r-2 border-line-strong` edge cue while scrollable.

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

### 15.1 Static Checks (`scripts/check-standards.ts` — Zero Allowlists)
| Rule ID | Check Name | Scope | Fails When Any Match Is Found For |
|---|---|---|---|
| `VIS-01` | `no-raw-hex-colors` | `src/**/*.{ts,tsx}` (non-test) | Any hex literal, `rgb(`, `rgba(`, `hsl(`, or default Tailwind palette hue (`(bg\|text\|border\|ring\|fill\|stroke)-(slate\|gray\|zinc\|neutral\|stone\|red\|orange\|amber\|yellow\|lime\|green\|emerald\|teal\|cyan\|sky\|blue\|indigo\|violet\|purple\|fuchsia\|pink\|rose)-\d{2,3}`) |
| `VIS-02` | `no-arbitrary-tailwind` | `src/**/*.{ts,tsx}` (non-test) | Any arbitrary bracket class (`[a-z0-9:_-]+-\[[^\]]+\]`) |
| `VIS-04` | `no-gradients-or-opacity-text` | `src/**/*.{ts,tsx,css}` | Any CSS/Tailwind gradient, `backdrop-blur-`, or opacity-slashed text (`text-[a-z-]+/\d+`) |
| `VIS-05` | `no-inline-visual-styles` | `src/**/*.tsx` (non-test) | Inline `style={{ ... }}` setting `color`, `background`, `backgroundColor`, `borderColor`, `fontSize`, or `borderRadius` |
| `VIS-09` | `strict-type-scale` | `src/**/*.{ts,tsx}` (non-test) | Any `text-(4xl\|5xl\|6xl\|7xl\|8xl\|9xl)` or SVG `fontSize` outside `{12, 14}` |
| `VIS-10` | `no-uppercase-or-wide-tracking` | `src/**/*.{ts,tsx,css}` | Any `uppercase`, `tracking-wide`, `tracking-wider`, `tracking-widest`, or `text-transform:\s*uppercase` |
| `VIS-14` | `strict-corner-radii` | `src/**/*.{ts,tsx}` (non-test) | Any `rounded-xs`, bare `rounded`, `rounded-xl`, `rounded-2xl`, `rounded-3xl`, or `rounded-full` |
| `VIS-17` | `no-heavy-shadows` | `src/**/*.{ts,tsx}` (non-test) | Any `shadow-(md\|lg\|xl\|2xl)` |
| `VIS-29` | `no-global-midword-wrap` | `src/**/*.css` | `overflow-wrap:\s*anywhere` on prose/table selectors (`td`, `p`, `h1`, `h2`, `h3`, `a`, `dd`) |

### 15.2 Browser Checks (`scripts/check-visual.ts` / `npm run check:visual` — Zero Allowlists)
Opens the real app in headless Chromium at **`390×844`**, **`768×1024`**, and **`1280×900`** across: Home, Search (`EPA`), Search with no results, all 30 dashboards, all topic pages, and one profile of every archetype, and **FAILS** on:
- **`VIS-09` / `VIS-01` / `VIS-14`**: Any visible text `< 12px`; any computed font size outside `{12, 14, 16, 18, 22, 28, 36}`; any computed text color outside the `CL-VIS-1` token hexes; any computed border-radius outside `{0, 4, 6, 10}`.
- **`VIS-29`**: Any word broken mid-word across lines (excluding `.civic-id-wrap` official IDs/URLs).
- **`VIS-37`**: Any horizontal document overflow (`scrollWidth > innerWidth`) or unintended clipped text, or any browser console error / uncaught page error.
- **`VIS-30` / `VIS-31`**: Any table row taller than `260px` on desktop (`≥768px`) or any phone stacked record taller than `400px` (`390px`); or both `<table>` and phone stacked list exposed simultaneously to assistive technology; or EPA phone profile exceeding `12,000px`.
- **`VIS-19`**: Any interactive control `< 44px` tall on phone (`390px`), `< 24px` tall/wide anywhere, or sibling controls on the same toolbar row having different heights (`> 2px` delta).
- **`VIS-21`**: More than one visible primary solid green button (`data-primary-action="true"` / `bg-accent`) per view.
- **`VIS-03`**: Any visible text element failing WCAG 2.1 AA contrast (`< 4.5:1` normal, `< 3.0:1` large text) against its effective painted background.
- **`VIS-34` / `VIS-35`**: Overlapping `<text>` bounding boxes inside any `<svg>` chart, or duplicate formatted axis tick labels.

- **`VIS-38` `[SCRIPT]` — Zero Allowlists:** Neither `scripts/check-standards.ts` nor `scripts/check-visual.ts` may permit file allowlists or ignore pragmas.
- **`VIS-39` `[SCRIPT]` — CSS Token Contrast Unit Test:** `scripts/check-standards.test.ts` parses `src/index.css` and verifies every pair in Section 2.2 clears WCAG 2.1 AA.

---

## 16. Complete Migration Tables

### 16A. Complete Hex Color Migration Table (All 122 Unique Hexes in `src/`)

| Existing Hex | Count | Current Usage Context | Target `CL-VIS-1` Token |
|---|---:|---|---|
| `#245c3a` | 384 | Primary green buttons, links, active chips, series 1 | `--color-accent` (`bg-accent`), `--color-accent-line` (`border-accent-line`), `--color-link` (`text-link`), `--color-chart-1` |
| `#1a211d` | 182 | Primary headings, body text, table cells | `--color-ink` (`text-ink`) |
| `#4f6055` | 137 | Secondary/muted labels, helper text, subtitles | `--color-ink-secondary` (`text-ink-secondary`) or `--color-ink-muted` (`text-ink-muted`) |
| `#dfe5dc` | 105 | Card frames, table borders, inactive chips/buttons | `--color-line` (`border-line`) or `--color-line-strong` (`border-line-strong`) |
| `#edf1eb` | 74 | Internal table dividers, light card hairlines | `--color-line-subtle` (`border-line-subtle`) |
| `#fcfcf7` | 70 | Page canvas, chart frame bg, inspector bg | `--color-paper` (`bg-paper`) |
| `#8c3b23` | 32 | Dossier/EO terracotta badges & error-adjacent text | `--color-ink-secondary` (`VIS-06`) or `--color-err-ink` (errors) |
| `#3a4a40` | 30 | Header nav links, secondary copy, chip text | `--color-ink-secondary` (`text-ink-secondary`) |
| `#b84434` | 26 | Chart deficit/red line, crimson stat tile, error accents | `--color-chart-4` (charts) or `--color-err-ink` (alerts) |
| `#1b472c` | 19 | Primary button hover, active bar hover | `--color-accent-hover` (`bg-accent-hover`) |
| `#e9f1ea` | 19 | Active tab tint, selected tint chip, soft green wash | `--color-tint` (`bg-tint`) |
| `#56685d` | 18 | Chart axis ticks, secondary chart callouts | `--color-ink-muted` (`text-ink-muted`) |
| `#f3f6f1` | 14 | Table headers, recessed wells, subtle backgrounds | `--color-subtle` (`bg-subtle`) |
| `#e5ebe2` | 13 | Chart gridlines, chart inspector border | `--color-chart-grid` (SVG) or `--color-line-subtle` (HTML) |
| `#1d4c30` | 11 | Tracer green text, selected tinted chip text | `--color-link` (`text-link`) |
| `#6e2c18` | 11 | Dossier/explorer error & terracotta dark text | `--color-err-ink` (errors) or `--color-ink-secondary` (`VIS-06`) |
| `#824e09` | 11 | Secondary ochre chart labels, marigold stat tile | `--color-chart-2` (charts) or `--color-warn-ink` (warnings) |
| `#e4eae1` | 11 | Tracer card internal borders | `--color-line-subtle` (`border-line-subtle`) |
| `#995e0d` | 10 | Secondary ochre bars in comparison charts | `--color-chart-2` |
| `#f8faf7` | 9 | Hover table rows, light dossier row tint | `--color-subtle` (`bg-subtle`) |
| `#596a5f` | 8 | Muted table/feed metadata text | `--color-ink-muted` (`text-ink-muted`) |
| `#f1f4ef` | 8 | Subtle card well & hover backgrounds | `--color-subtle` (`bg-subtle`) |
| `#2f6f8f` | 7 | Coverage grid, money insight series, teal stat tile | `--color-chart-3` (charts) or `--color-ink` (stat tiles) |
| `#235070` | 6 | Law/statute dark blue text in dossier/EO/tracer | `--color-info-ink` (info) or `--color-ink-secondary` (`VIS-06`) |
| `#964724` | 6 | Terracotta money/spending record badges | `--color-ink-secondary` (`VIS-06`) or `--color-chart-2` (charts) |
| `#e8ede6` | 6 | Search/home card hover & divider borders | `--color-line-subtle` (`border-line-subtle`) |
| `#fbf0ea` | 6 | Terracotta money badge soft bg | `--color-subtle` (`VIS-06`) |
| `#8c5a10` | 5 | Dashboard directory amber card top accent | Removed (`VIS-06`) / `--color-line` |
| `#9a6510` | 5 | Dashboard amber accent, revolving-door chart series | `--color-chart-2` (charts); removed on cards (`VIS-06`) |
| `#9eb3a1` | 5 | Muted chevron / secondary drawer icons | `--color-ink-muted` (≥ 4.5:1) |
| `#d6e0d4` | 5 | Hero / tracer borders | `--color-line` (`border-line`) |
| `#e7c8b7` | 5 | Terracotta record badge border | `--color-line` (`VIS-06`) |
| `#fdf5f3` | 5 | Dossier/corridor error & terracotta light bg | `--color-err-bg` (errors) or `--color-subtle` (`VIS-06`) |
| `#1d5c63` | 4 | Dashboard directory teal card top accent | Removed (`VIS-06`) / `--color-line` |
| `#1d5c66` | 4 | Person teal badge text (`dataTypeVisuals`, tracer) | `--color-ink-secondary` (`VIS-06`) |
| `#4f467a` | 4 | Dashboard directory indigo card top accent | Removed (`VIS-06`) / `--color-line` |
| `#bdd9dc` | 4 | Person teal badge border | `--color-line` (`VIS-06`) |
| `#e6cbc6` | 4 | Error / burgundy panel borders | `--color-err-line` (errors) or `--color-line` (`VIS-06`) |
| `#eaf2f8` | 4 | Law/info light blue surface | `--color-info-bg` (info) or `--color-subtle` (`VIS-06`) |
| `#5d4a1f` | 3 | `StaleDataBanner` text | `--color-warn-ink` (`text-warn-ink`) |
| `#bbcaba` | 3 | Chart zero-axis baseline (`BarLineComboChart`, `BubbleScatterVisual`) | `--color-chart-axis` |
| `#e8f4f5` | 3 | Person teal badge bg | `--color-subtle` (`VIS-06`) |
| `#eef2ec` | 3 | Scatter plot grid / dashboard subtle bg | `--color-chart-grid` (SVG) or `--color-subtle` (HTML) |
| `#f3f7f2` | 3 | Tracer/hero soft sage tint | `--color-subtle` (`bg-subtle`) |
| `#fff9f8` | 3 | `LiveErrorPanel` / explorer error panel bg | `--color-err-bg` (`bg-err-bg`) |
| `#ffffff` | 3 | SVG node fill, card bg | `--color-card` (`bg-card`) |
| `#4d632f` | 2 | Topic olive text (`dataTypeVisuals`, `SearchDashboardsSection`) | `--color-ink-secondary` (`VIS-06`) |
| `#5c4d35` | 2 | EO / explorer amber note text | `--color-warn-ink` (`text-warn-ink`) |
| `#7a4b12` | 2 | Rule amber badge text (tracer) | `--color-ink-secondary` (`VIS-06`) |
| `#8a5a18` | 2 | EO document caution icon/label | `--color-warn-ink` (`text-warn-ink`) |
| `#8ea093` | 2 | Muted external link icon (low contrast) | `--color-ink-muted` (`text-ink-muted`) |
| `#9a5b13` | 2 | Budget insight secondary chart series | `--color-chart-2` |
| `#9fb0a3` | 2 | Drawer muted divider/icon | `--color-ink-muted` (icon) / `--color-line` (border) |
| `#c9b484` | 2 | `StaleDataBanner` border | `--color-warn-line` (`border-warn-line`) |
| `#cde0d3` | 2 | Agency green badge border (tracer) | `--color-line` (`VIS-06`) |
| `#cfd8cc` | 2 | Dumbbell chart connector track | `--color-chart-axis` |
| `#d99b1e` | 2 | Marigold dot / bar highlight (`DataTableCell`) | `--color-chart-2` (charts) or `--color-warn-line` (status) |
| `#e3d3b8` | 2 | EO / explorer warning notice border | `--color-warn-line` (`border-warn-line`) |
| `#e3e9e0` | 2 | Scatter visual border | `--color-line-subtle` |
| `#e3eae1` | 2 | Table header/row border | `--color-line-subtle` |
| `#e4cda5` | 2 | Rule amber badge border (tracer) | `--color-line` (`VIS-06`) |
| `#edf5ef` | 2 | Agency green badge bg (tracer) | `--color-ok-bg` (status) or `--color-subtle` (`VIS-06`) |
| `#fcf8f0` | 2 | EO / explorer warning notice bg | `--color-warn-bg` (`bg-warn-bg`) |
| `#fdf6ea` | 2 | Rule amber badge bg (tracer) | `--color-subtle` (`VIS-06`) |
| `#152019` | 1 | `DrawerOutputPanel` dark SQL output bg | `--color-code` (`bg-code`) |
| `#1f5233` | 1 | `CopyButton` copied text | `--color-ok-ink` (`text-ok-ink`) |
| `#25302a` | 1 | `EoDocumentBodySection` prose text | `--color-ink` (`text-ink`) |
| `#25707c` | 1 | `dataTypeVisuals` person top border | Removed (`VIS-06`) / `--color-line` |
| `#2b6187` | 1 | `dataTypeVisuals` law top border | Removed (`VIS-06`) / `--color-line` |
| `#2c4478` | 1 | `useConnectionTracer` identifier text | `--color-ink-secondary` (`VIS-06`) |
| `#3b6d52` | 1 | `budgetInsight` secondary green shade | `--color-chart-1` |
| `#3f3422` | 1 | `ExecutiveOrderDocumentBlock` warning body text | `--color-warn-ink` (`text-warn-ink`) |
| `#43497a` | 1 | `dataTypeVisuals` identifier badge text | `--color-ink-secondary` (`VIS-06`) |
| `#4d7f5e` | 1 | `budgetInsight` tertiary green shade | `--color-chart-3` |
| `#525992` | 1 | `dataTypeVisuals` identifier top border | Removed (`VIS-06`) / `--color-line` |
| `#5c362c` | 1 | `LiveErrorPanel` error title | `--color-err-ink` (`text-err-ink`) |
| `#5c7639` | 1 | `dataTypeVisuals` topic top border | Removed (`VIS-06`) / `--color-line` |
| `#64756a` | 1 | `DossierRelationshipGroupRow` secondary date | `--color-ink-muted` (`text-ink-muted`) |
| `#6b9478` | 1 | `budgetInsight` fourth green shade | `--color-chart-5` |
| `#76480a` | 1 | `BarLineComboChart` hovered secondary bar | `--color-chart-2` |
| `#7a3345` | 1 | `dataTypeVisuals` court badge text | `--color-ink-secondary` (`VIS-06`) |
| `#7a4b3f` | 1 | `LiveErrorPanel` error detail text | `--color-err-ink` (`text-err-ink`) |
| `#7d8d82` | 1 | `HomeDashboardCard` muted icon | `--color-ink-muted` |
| `#8a5210` | 1 | `dataTypeVisuals` rule badge text | `--color-ink-secondary` (`VIS-06`) |
| `#8a6a1f` | 1 | `StaleDataBanner` icon | `--color-warn-ink` |
| `#8f3d52` | 1 | `dataTypeVisuals` court top border | Removed (`VIS-06`) / `--color-line` |
| `#9aa89e` | 1 | `HomeActivityRow` muted chevron | `--color-ink-muted` |
| `#9eb0a2` | 1 | `BubbleScatterVisual` axis stroke | `--color-chart-axis` |
| `#a36418` | 1 | `dataTypeVisuals` rule top border | Removed (`VIS-06`) / `--color-line` |
| `#b0562e` | 1 | `dataTypeVisuals` money top border | Removed (`VIS-06`) / `--color-line` |
| `#b9d4be` | 1 | `CopyButton` copied border | `--color-ok-line` |
| `#c2d6e6` | 1 | `dataTypeVisuals` law badge border | `--color-line` (`VIS-06`) |
| `#c6dacb` | 1 | `dataTypeVisuals` agency badge border | `--color-line` (`VIS-06`) |
| `#cbcce6` | 1 | `dataTypeVisuals` identifier badge border | `--color-line` (`VIS-06`) |
| `#cfdcb9` | 1 | `dataTypeVisuals` topic badge border | `--color-line` (`VIS-06`) |
| `#d2d9ec` | 1 | `useConnectionTracer` identifier border | `--color-line` (`VIS-06`) |
| `#dce9de` | 1 | `DrawerCatalogLinksBar` pill border | `--color-line` |
| `#e0b2aa` | 1 | `CopyButton` error border | `--color-err-line` |
| `#e2c2cb` | 1 | `dataTypeVisuals` court badge border | `--color-line` (`VIS-06`) |
| `#e6d2b0` | 1 | `dataTypeVisuals` rule badge border | `--color-line` (`VIS-06`) |
| `#e8eee5` | 1 | `TracerKeystonesTab` row border | `--color-line-subtle` |
| `#e8eee6` | 1 | `TopicBriefingOverview` section border | `--color-line-subtle` |
| `#eaf2ec` | 1 | `dataTypeVisuals` agency badge bg | `--color-subtle` (`VIS-06`) |
| `#edf3eb` | 1 | `BarLineComboChart` hovered column highlight | `--color-subtle` |
| `#edf6ee` | 1 | `CopyButton` copied bg | `--color-ok-bg` |
| `#edf6f7` | 1 | `useConnectionTracer` person bg | `--color-subtle` (`VIS-06`) |
| `#eeeef7` | 1 | `dataTypeVisuals` identifier bg | `--color-subtle` (`VIS-06`) |
| `#eef4f8` | 1 | `EoReferencesSection` info chip bg | `--color-info-bg` |
| `#eff4e8` | 1 | `dataTypeVisuals` topic bg | `--color-subtle` (`VIS-06`) |
| `#f0c7c2` | 1 | `LiveErrorPanel` border | `--color-err-line` |
| `#f1f4fb` | 1 | `useConnectionTracer` identifier bg | `--color-subtle` (`VIS-06`) |
| `#f2f5f0` | 1 | `LoadingSkeleton` shimmer block bg | `--color-subtle` |
| `#f2f6f2` | 1 | `DrawerOutputPanel` code text | `--color-code-ink` |
| `#f7f1dd` | 1 | `StaleDataBanner` badge bg | `--color-warn-bg` |
| `#f8ecf0` | 1 | `dataTypeVisuals` court badge bg | `--color-subtle` (`VIS-06`) |
| `#f8faf5` | 1 | `SearchDashboardsSection` hover bg | `--color-subtle` |
| `#fbf3e6` | 1 | `dataTypeVisuals` rule badge bg | `--color-subtle` (`VIS-06`) |
| `#fbf8ee` | 1 | `StaleDataBanner` banner bg | `--color-warn-bg` |
| `#fcfcf9` | 1 | `HomeDashboardCard` hover bg | `--color-paper` |
| `#fdf0ee` | 1 | `CopyButton` error bg | `--color-err-bg` |
| `#687b70` | 1 (CSS) | `src/index.css` `--color-input-border` | `--color-line-strong` (`#5e7266`) |
| `#54665a` | 1 (CSS) | `src/index.css` `--color-muted` | `--color-ink-muted` (`#4f6055`) |

---

### 16B. Complete Font-Size Migration Table (All 20 Measured Size Usages)

| Existing Class / Attribute | Count | Old Rendered Size | Target `CL-VIS-1` Class | New Size | Migration Note |
|---|---:|---|---|---|---|
| `text-[10px]` | 1 | `10px` | `text-xs` | `12px` | Raised to 12px floor (`VIS-09`) |
| `text-[11px]` | 30 | `11px` | `text-xs` | `12px` | Raised to 12px floor (`VIS-09`) |
| `SVG fontSize="13"` | 14 | `13px` | `fontSize="12"` | `12px` | Standardized SVG tick/label size |
| `text-xs` | 371 | `14px` (legacy override) | `text-xs` (`12px`) captions/counts; `text-sm` (`14px`) controls/table cells/copy | `12px` / `14px` | Restores honest 12px/14px scale |
| `text-sm` | 78 | `15px` (legacy override) | `text-sm` (`14px`) controls/tables; `text-base` (`16px`) body prose | `14px` / `16px` | Restores honest 14px/16px scale |
| `text-[15px]` | 2 | `15px` | `text-sm` (UI) or `text-base` (prose) | `14px` / `16px` | Eliminates arbitrary size |
| `text-base` / CSS `1rem` | 7 | `16px` | `text-base` | `16px` | Unchanged (`16px` prose & search) |
| `text-[17px]` | 1 | `17px` | `text-base` (`16px`) or `text-lg` (`18px`) | `16px` / `18px` | Eliminates arbitrary size |
| `text-lg` | 4 | `18px` | `text-lg` | `18px` | Unchanged (`h3` / card titles) |
| `text-[18px]` | 2 | `18px` | `text-lg` | `18px` | Replaced by named token |
| `text-[19px]` | 2 | `19px` | `text-lg` | `18px` | Snapped to `18px` |
| `text-[20px]` | 1 | `20px` | `text-xl` | `22px` | Snapped to `22px` |
| `text-xl` | 12 | `20px` | `text-xl` | `22px` | Standardized `h2` / `StatTile` figure |
| `text-2xl` | 24 | `24px` | `text-xl` (`22px` `h2`) or `text-2xl` (`28px` phone `h1`) | `22px` / `28px` | Clear hierarchy separation |
| `text-3xl` | 6 | `30px` | `text-2xl` (`28px` phone `h1`) / `md:text-3xl` (`36px` desktop `h1`) | `28px` / `36px` | Responsive `h1` pair |
| `text-4xl` | 1 | `36px` | `text-3xl` | `36px` | Consolidated into 7-step ceiling |
| `text-[38px]` | 1 | `38px` | `text-3xl` | `36px` | Consolidated into 7-step ceiling |
| `text-[40px]` | 1 | `40px` | `text-3xl` | `36px` | Consolidated into 7-step ceiling |
| `text-[52px]` | 1 | `52px` | `text-3xl` | `36px` | Consolidated into 7-step ceiling |

---

### 16C. Complete Corner-Radius Migration Table (All 7 Measured Radii)

| Existing Class | Count | Target `CL-VIS-1` Class | Value | Usage |
|---|---:|---|---|---|
| `rounded-xs` | 22 | `rounded-sm` | `4px` | Inline status/count badges, code spans |
| `rounded-sm` | 10 | `rounded-sm` | `4px` | Inline status/count badges, code spans |
| `rounded` | 35 | `rounded-sm` (badges) or `rounded-md` (controls) | `4px` / `6px` | Eliminates bare `rounded` |
| `rounded-md` | 109 | `rounded-md` | `6px` | Buttons, inputs, selects, filter chips, alerts |
| `rounded-lg` | 39 | `rounded-lg` | `10px` | Cards, stat tiles, tables, chart frames, modals, drawers |
| `rounded-xl` | 39 | `rounded-lg` | `10px` | Consolidated into 3-radius ceiling (`VIS-14`) |
| `rounded-full` | 43 | `rounded-sm` (badges), `rounded-md` (chips/buttons), or SVG `<circle>` | `4px` / `6px` | Banned everywhere (`VIS-14`) |

---

## 17. Compliance Inventory Tracking (`docs/DAG_COMPLIANCE_INVENTORY.csv`)

Three columns track `CL-VIS-1` adoption across every file in `docs/DAG_COMPLIANCE_INVENTORY.csv`:

| Column Name | Allowed Values | Semantics |
|---|---|---|
| `visual_status` | `compliant`, `needs_fix`, `not_applicable` | `not_applicable` for non-visual server/pure-logic files with zero colors/classes/presentation strings; `needs_fix` for any file with remaining `CL-VIS-1` issues; `compliant` once both static and browser gates pass |
| `visual_reviewed` | `yes`, `no` | Set to `yes` ONLY after opening and auditing the file against `CL-VIS-1` |
| `visual_notes` | Plain text (CSV-escaped) | Concrete audit note stating what was checked and what changed (or why `not_applicable`) |

### Completion Criteria
- **`VIS-40` `[SCRIPT]` — Zero Static Gate Violations:** `npm run check` passes with all static visual checks active and zero allowlists.
- **`VIS-41` `[SCRIPT]` — Zero Browser Gate Violations:** `npm run check:visual` passes in headless Chromium across all audited routes at `390px`, `768px`, and `1280px` with zero allowlists.
- **`VIS-42` `[REVIEW]` — Zero Unreviewed CSV Rows:** `docs/DAG_COMPLIANCE_INVENTORY.csv` has zero `visual_status = needs_fix` and zero `visual_reviewed = no` rows.
- **`VIS-43` `[REVIEW]` — Visual Screenshot Inspection:** Real screenshots of at least 12 distinct pages at `390px` and `1280px` inspected and polished for visual craft beyond automated checks.
- **`VIS-44` `[SCRIPT]` — Clean Install Verification:** `npm ci` succeeds cleanly with zero lockfile drift.
- **`VIS-45` `[REVIEW]` — Date Format Rule:** Use exactly two date formats across the entire product (always UTC / calendar-date exact, never drifting by browser timezone):
  - **Running prose, headers, cards, badges, and captions:** `Dec 19, 2026` (short English month, day without leading zero, comma, 4-digit year).
  - **Table cells and compact tabular timelines:** `2026-12-19` (ISO `YYYY-MM-DD`, rendered in `font-mono tabular-nums`).
  - Do not mix numeric slash dates (`12/19/2026`), full month names (`December 19, 2026`), or raw ISO timestamps (`2026-12-19T00:00:00Z`) in user-facing UI. When a source supplies only a year (`2026`) or year-month (`2026-12`), preserve that precision without inventing a day.

