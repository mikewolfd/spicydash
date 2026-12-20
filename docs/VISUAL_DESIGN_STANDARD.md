# CivicLedger Visual Design Standard (`CL-VIS-1`)

**Status:** Proposed for Review (Step 1 — Specification Only; no component restyling applied yet)  
**Companion Specification:** `docs/CODING_STANDARD.md` (`CL-SPEC-1`)  
**Applies to:** All UI components, stylesheets, SVG charts, visualizers, data-visual helpers, and server-supplied presentation metadata under `src/`.

---

## 1. Purpose, Brand Identity, and Non-Negotiable Principles

CivicLedger is a serious public-records research instrument built for journalists, civic analysts, and citizens inspecting primary federal datasets. Its visual design must communicate **archival clarity, institutional neutrality, and verifiable data density** — never marketing polish or decorative UI trends.

### Preserved Identity
- **Canvas:** Warm archival paper (`#fcfcf7`) paired with crisp white record surfaces (`#ffffff`) and subtle sage wells (`#f3f6f1`).
- **Signature Accent:** Deep forest green (`#245c3a`) reserved strictly for primary actions, active selections, links, and keyboard focus.
- **Typography:** `Fraunces` for editorial display headings, `Plus Jakarta Sans` for UI and prose, `IBM Plex Mono` strictly for tabular data, identifiers, and code.
- **Surface Discipline:** Flat, hairline-bordered archival paper layout. **No gradients**, no blur/glassmorphism, no drop-shadow drama, no decorative badges, no rainbow accents, and no trend styling.

### How Rules Are Tagged
Every rule in `CL-VIS-1` is numbered (`VIS-01` through `VIS-42`), testable, and marked with its enforcement mode:
- **`[SCRIPT]`** — Enforced automatically by `scripts/check-standards.ts` with **zero allowlists** once Step 2 migration completes.
- **`[REVIEW]`** — Verified via browser inspection at `390px`, `768px`, and `1280px`, DOM/accessibility checks, and code review tracked in `docs/DAG_COMPLIANCE_INVENTORY.csv`.

### Empirical Baseline Addressed by `CL-VIS-1`
An audit of the repository at commit `f65c540` measured the exact defects this standard eliminates:
1. **122 unique hex colors** across `src/` (`120` in TS/TSX across `1,400` occurrences — `81+` in components alone — plus `2` CSS-only hexes), bypassing `src/index.css` tokens.
2. **1,425 arbitrary Tailwind `[...]` classes** (`180` unique).
3. **20 distinct font-size declarations** (`18` Tailwind/arbitrary sizes including `10px` and `11px` text, plus SVG `fontSize="13"` and CSS `1rem`).
4. **7 corner radii** (`rounded-xs`, `rounded-sm`, `rounded`, `rounded-md`, `rounded-lg`, `rounded-xl`, `rounded-full`) applied without consistent rules.
5. **WCAG AA contrast failures**, including filter count badges at `1.28:1` on search filters and `2.66:1` on profile filters.
6. **Unreadable 390px phone tables** (EPA profile at `44,900px` tall; `~80px` title column; mid-word breaks such as `Improveme-nts`, `Propos-ed Rule`, `Conclud-ed` caused by global `td { overflow-wrap: anywhere }` in `src/index.css`; `>1,000px` blank-space rows; clipped RIN action buttons).
7. **Repeated bordered row buttons** (`Search Federal Register for RIN`) inside every table row.
8. **Chart collisions and clipping** (bar value labels colliding with adjacent bars and trend-line labels; duplicate `'FY 2021'` axis labels; phone horizontal clipping with no scroll cue).
9. **Unexplained rainbow top borders** on result and profile cards with no legend.
10. **Mismatched toolbar control heights** across inputs, selects, and buttons in the same row.
11. **Orphan stat tiles** in 3-column grids when displaying 5 tiles.
12. **Inconsistent monospace usage** (sometimes captions/labels, sometimes counts).
13. **Nested cards inside cards** on topic briefing pages.
14. **Diluted primary button hierarchy** (minor utility actions like `Source tables` styled identically to `Search`).

---

## 2. Semantic Color Tokens & Verified WCAG 2.1 Contrast Matrix

### Core Token Rules
- **`VIS-01` `[SCRIPT]` — Single Source of Color Truth:** All hex color values SHALL live exclusively inside `@theme` / `:root` in `src/index.css`. Zero raw hex codes (`#rgb`, `#rrggbb`, `#rrggbbaa`), `rgb()`, `rgba()`, `hsl()`, or Tailwind palette colors (`bg-emerald-*`, `text-slate-*`, `border-amber-*`, etc.) may appear in any `.ts` or `.tsx` file under `src/`.
- **`VIS-02` `[SCRIPT]` — Zero Arbitrary Tailwind Values:** Arbitrary bracket values (`bg-[...]`, `text-[...]`, `border-[...]`, `p-[...]`, `min-w-[...]`, `rounded-[...]`, etc.) are prohibited in `.tsx` and `.ts` class strings. All design values SHALL reference named tokens in `src/index.css` or standard Tailwind utilities.
- **`VIS-03` `[REVIEW]` — Mandatory WCAG 2.1 Contrast Floors:** Every rendered text element SHALL meet **≥ 4.5:1** contrast against its immediate background (including muted text, captions, placeholders, table headers, SVG labels, and chip count badges on both unselected and selected chips). Every interactive control border, focus indicator, status border, and non-decorative SVG data mark SHALL meet **≥ 3.0:1** contrast (WCAG 2.1 SC 1.4.11).
- **`VIS-04` `[SCRIPT]` — No Gradients or Decorative Translucency:** CSS `linear-gradient`, `radial-gradient`, `conic-gradient`, Tailwind `bg-gradient-*`, `bg-linear-*`, `from-*`/`via-*`/`to-*`, `backdrop-blur-*`, and opacity-faded text (`text-white/85`, `text-black/60`, etc.) are prohibited. All foreground/background pairs MUST use explicit opaque semantic tokens.
- **`VIS-05` `[SCRIPT]` — No Inline Style Color or Typography Overrides:** JSX `style={{ color, backgroundColor, borderColor, fontSize, borderRadius }}` is prohibited except where an SVG geometric coordinate (`x`, `y`, `width`, `height`, `transform`) is computed dynamically. Dynamic series colors in SVG MUST reference CSS custom properties (`var(--chart-series-1)` .. `var(--chart-series-5)`).

### 2.1 Canonical Token Set (`src/index.css`)

| Group | CSS Variable | Tailwind Utility | Hex | Semantic Role |
|---|---|---|---|---|
| **Surface** | `--color-surface-canvas` | `bg-surface-canvas` | `#fcfcf7` | Page background (warm archival paper) |
| **Surface** | `--color-surface-card` | `bg-surface-card` | `#ffffff` | Primary cards, tables, modals, form controls |
| **Surface** | `--color-surface-subtle` | `bg-surface-subtle` | `#f3f6f1` | Table headers, recessed wells, zebra/hover rows, unselected count chips |
| **Surface** | `--color-surface-accent-tint` | `bg-surface-accent-tint` | `#e6f0e8` | Active navigation highlight, selected tinted chip fill |
| **Surface** | `--color-surface-code` | `bg-surface-code` | `#16201a` | SQL / DuckDB / JSON drawer output surface |
| **Text** | `--color-text-primary` | `text-text-primary` | `#1a211d` | Headings, primary prose, table values, active inputs |
| **Text** | `--color-text-secondary` | `text-text-secondary` | `#3c4d43` | Subtitles, section kickers, table headers, secondary labels, unselected count badges |
| **Text** | `--color-text-muted` | `text-text-muted` | `#4f6055` | Captions, timestamps, provenance notes, axis ticks, helper text |
| **Text** | `--color-text-inverse` | `text-text-inverse` | `#ffffff` | Text & counts on solid `--action-primary`, `--action-primary-hover`, or `--status-danger-solid` |
| **Text** | `--color-text-on-code` | `text-text-on-code` | `#e6efe8` | Monospace code/SQL text inside `--surface-code` |
| **Border** | `--color-border-subtle` | `border-border-subtle` | `#e4eae1` | Internal table row dividers, soft internal card hairlines |
| **Border** | `--color-border-default` | `border-border-default` | `#c5d1c3` | Outer card frames, outer table borders, inactive tabs, divider rules |
| **Border** | `--color-border-strong` | `border-border-strong` | `#5e7266` | Interactive inputs, selects, checkboxes, secondary buttons, unselected chips (≥ 3:1 UI boundary) |
| **Border** | `--color-border-accent` | `border-border-accent` | `#245c3a` | Selected controls, active tab underline, focus ring |
| **Action** | `--color-action-primary` | `bg-action-primary` | `#245c3a` | Primary CTA fill, selected solid chip fill, active state fill |
| **Action** | `--color-action-primary-hover` | `bg-action-primary-hover` | `#1a452b` | Primary CTA hover/active fill; recessed count badge inside selected solid chips |
| **Action** | `--color-action-primary-text` | `text-action-primary-text` | `#1e5233` | Inline links, table ID links, ghost action labels, active tab labels |
| **Status** | `--color-status-success-bg` | `bg-status-success-bg` | `#edf5ef` | Confirmed / copied / verified notice surface |
| **Status** | `--color-status-success-border` | `border-status-success-border` | `#508a61` | Success banner/badge border |
| **Status** | `--color-status-success-text` | `text-status-success-text` | `#1b4d2e` | Success icon & text |
| **Status** | `--color-status-warning-bg` | `bg-status-warning-bg` | `#fbf6e8` | Stale data / bounded sample / caution notice surface |
| **Status** | `--color-status-warning-border` | `border-status-warning-border` | `#9e731c` | Warning/stale banner border |
| **Status** | `--color-status-warning-text` | `text-status-warning-text` | `#6b4706` | Warning/stale icon & text |
| **Status** | `--color-status-danger-bg` | `bg-status-danger-bg` | `#fdf1ef` | Error / failed fetch / alert surface |
| **Status** | `--color-status-danger-border` | `border-status-danger-border` | `#bd584d` | Error banner border |
| **Status** | `--color-status-danger-text` | `text-status-danger-text` | `#8c2319` | Error icon & text |
| **Status** | `--color-status-danger-solid` | `bg-status-danger-solid` | `#9e2a1f` | Destructive action button fill (reserved for irreversible actions) |
| **Status** | `--color-status-info-bg` | `bg-status-info-bg` | `#eef4f8` | Informational / provenance methodology notice surface |
| **Status** | `--color-status-info-border` | `border-status-info-border` | `#5282a3` | Info banner border |
| **Status** | `--color-status-info-text` | `text-status-info-text` | `#1d4b6b` | Info icon & text |
| **Data** | `--color-chart-series-1` | `var(--color-chart-series-1)` | `#245c3a` | Primary series (Forest — solid fill / solid line + circle marker) |
| **Data** | `--color-chart-series-2` | `var(--color-chart-series-2)` | `#8f540a` | Secondary series (Ochre — hatched/grouped bar / dashed line + square marker) |
| **Data** | `--color-chart-series-3` | `var(--color-chart-series-3)` | `#1f5a7a` | Tertiary series (Slate Blue — dotted-dashed line + diamond marker) |
| **Data** | `--color-chart-series-4` | `var(--color-chart-series-4)` | `#8f2d3e` | Fourth / deficit / contrast series (Burgundy — triangle marker) |
| **Data** | `--color-chart-series-5` | `var(--color-chart-series-5)` | `#53477d` | Fifth series (Indigo — cross/ring marker) |
| **Data** | `--color-chart-grid` | `var(--color-chart-grid)` | `#e4eae1` | Dashed interior gridlines |
| **Data** | `--color-chart-axis` | `var(--color-chart-axis)` | `#6c7e73` | Zero baseline and axis spines (≥ 4.1:1 on paper/card) |

### 2.2 Verified WCAG 2.1 Contrast Matrix (Every Allowed Pair)

All contrast ratios below are mathematically computed from relative sRGB luminance (`(L1 + 0.05) / (L2 + 0.05)`). Any text/background pair **not** listed below is disallowed.

| Foreground Token | Background Token | Computed Ratio | WCAG 2.1 Level | Allowed Usage |
|---|---|---|---|---|
| `text-primary` (`#1a211d`) | `surface-card` (`#ffffff`) | **16.42:1** | AAA (≥ 7:1) | All text & headings on cards/tables/inputs |
| `text-primary` (`#1a211d`) | `surface-canvas` (`#fcfcf7`) | **15.95:1** | AAA (≥ 7:1) | All text & headings on page canvas |
| `text-primary` (`#1a211d`) | `surface-subtle` (`#f3f6f1`) | **15.06:1** | AAA (≥ 7:1) | Primary text in wells & table headers |
| `text-primary` (`#1a211d`) | `surface-accent-tint` (`#e6f0e8`) | **14.07:1** | AAA (≥ 7:1) | Primary text in tinted chips/nav |
| `text-secondary` (`#3c4d43`) | `surface-card` (`#ffffff`) | **8.99:1** | AAA (≥ 7:1) | Subtitles, labels, table headers, secondary copy |
| `text-secondary` (`#3c4d43`) | `surface-canvas` (`#fcfcf7`) | **8.74:1** | AAA (≥ 7:1) | Page subtitles, section kickers |
| `text-secondary` (`#3c4d43`) | `surface-subtle` (`#f3f6f1`) | **8.25:1** | AAA (≥ 7:1) | **Unselected filter count badges**, recessed labels |
| `text-secondary` (`#3c4d43`) | `surface-accent-tint` (`#e6f0e8`) | **7.71:1** | AAA (≥ 7:1) | Secondary labels in tinted rows |
| `text-muted` (`#4f6055`) | `surface-card` (`#ffffff`) | **6.69:1** | AA+ (≥ 4.5:1) | Captions, dates, helper text on cards |
| `text-muted` (`#4f6055`) | `surface-canvas` (`#fcfcf7`) | **6.51:1** | AA+ (≥ 4.5:1) | Axis ticks, provenance notes on canvas |
| `text-muted` (`#4f6055`) | `surface-subtle` (`#f3f6f1`) | **6.14:1** | AA+ (≥ 4.5:1) | Disabled control labels, table footer notes |
| `text-muted` (`#4f6055`) | `surface-accent-tint` (`#e6f0e8`) | **5.74:1** | AA+ (≥ 4.5:1) | Tinted chip metadata |
| `text-inverse` (`#ffffff`) | `action-primary` (`#245c3a`) | **7.87:1** | AAA (≥ 7:1) | Primary button text, selected solid chip label |
| `text-inverse` (`#ffffff`) | `action-primary-hover` (`#1a452b`) | **10.88:1** | AAA (≥ 7:1) | Primary hover text; **selected filter count badges** |
| `text-inverse` (`#ffffff`) | `status-danger-solid` (`#9e2a1f`) | **7.49:1** | AAA (≥ 7:1) | Destructive CTA text |
| `text-on-code` (`#e6efe8`) | `surface-code` (`#16201a`) | **14.24:1** | AAA (≥ 7:1) | SQL / DuckDB / JSON drawer output |
| `action-primary-text` (`#1e5233`) | `surface-card` (`#ffffff`) | **9.09:1** | AAA (≥ 7:1) | Links, table ID links, ghost buttons |
| `action-primary-text` (`#1e5233`) | `surface-canvas` (`#fcfcf7`) | **8.83:1** | AAA (≥ 7:1) | Page-level links & breadcrumbs |
| `action-primary-text` (`#1e5233`) | `surface-subtle` (`#f3f6f1`) | **8.34:1** | AAA (≥ 7:1) | Links inside table headers/wells |
| `action-primary-text` (`#1e5233`) | `surface-accent-tint` (`#e6f0e8`) | **7.79:1** | AAA (≥ 7:1) | Active nav & selected tinted chip text |
| `status-success-text` (`#1b4d2e`) | `status-success-bg` (`#edf5ef`) | **8.80:1** | AAA (≥ 7:1) | Success alerts, copied confirmation |
| `status-warning-text` (`#6b4706`) | `status-warning-bg` (`#fbf6e8`) | **7.69:1** | AAA (≥ 7:1) | Stale-data banners, sample cautions |
| `status-danger-text` (`#8c2319`) | `status-danger-bg` (`#fdf1ef`) | **8.02:1** | AAA (≥ 7:1) | Error panels, failed fetches |
| `status-info-text` (`#1d4b6b`) | `status-info-bg` (`#eef4f8`) | **8.34:1** | AAA (≥ 7:1) | Info notices, methodology callouts |
| `border-strong` (`#5e7266`) | `surface-card` (`#ffffff`) | **5.15:1** | AA UI (≥ 3:1) | Inputs, selects, secondary buttons, unselected chips |
| `border-strong` (`#5e7266`) | `surface-canvas` (`#fcfcf7`) | **5.01:1** | AA UI (≥ 3:1) | Canvas-mounted controls & search bar |
| `border-accent` (`#245c3a`) | `surface-card` (`#ffffff`) | **7.87:1** | AA UI (≥ 3:1) | Focus outline, active tab indicator |
| `status-success-border` (`#508a61`) | `status-success-bg` (`#edf5ef`) | **3.67:1** | AA UI (≥ 3:1) | Success alert border |
| `status-warning-border` (`#9e731c`) | `status-warning-bg` (`#fbf6e8`) | **3.95:1** | AA UI (≥ 3:1) | Stale/warning alert border |
| `status-danger-border` (`#bd584d`) | `status-danger-bg` (`#fdf1ef`) | **4.07:1** | AA UI (≥ 3:1) | Error alert border |
| `status-info-border` (`#5282a3`) | `status-info-bg` (`#eef4f8`) | **3.73:1** | AA UI (≥ 3:1) | Info alert border |
| `chart-series-1` (`#245c3a`) | `surface-canvas` / `card` | **7.65:1 / 7.87:1** | AAA | Primary series bars, lines & direct labels |
| `chart-series-2` (`#8f540a`) | `surface-canvas` / `card` | **5.93:1 / 6.10:1** | AA+ | Secondary series bars, lines & direct labels |
| `chart-series-3` (`#1f5a7a`) | `surface-canvas` / `card` | **7.28:1 / 7.50:1** | AAA | Tertiary series bars, lines & direct labels |
| `chart-series-4` (`#8f2d3e`) | `surface-canvas` / `card` | **7.81:1 / 8.04:1** | AAA | Fourth / deficit series bars, lines & direct labels |
| `chart-series-5` (`#53477d`) | `surface-canvas` / `card` | **7.95:1 / 8.19:1** | AAA | Fifth series bars, lines & direct labels |
| `chart-axis` (`#6c7e73`) | `surface-canvas` / `card` | **4.19:1 / 4.31:1** | AA UI (≥ 3:1) | Chart zero baseline & axis spines |

---

## 3. Record-Type Color Policy

Previously, `src/utils/dataTypeVisuals.ts`, `src/data/dashboardDirectory.ts`, and `src/hooks/useConnectionTracer.ts` assigned 8 different decorative color families (green, blue, amber, burgundy, terracotta, teal, olive, indigo) as 3px colored top borders and tinted badges across cards without any legend or user-learnable taxonomy.

- **`VIS-06` `[REVIEW]` — Remove Rainbow Record-Type Accents:** Record types (`Agency`, `Statute`, `Regulation`, `Court Opinion`, `Spending`, `Official`, `Topic`, `Official ID`) SHALL NOT be encoded by colored top borders, colored left stripes, or multi-hue card tints.
- **`VIS-07` `[REVIEW]` — Monochrome Archival Record Identification:** Every result card, dossier header, dashboard card, and tracer node card SHALL use a neutral `1px` `--border-default` frame on `--surface-card` and identify its record type using:
  1. One `16px` Lucide icon (`text-text-secondary`), plus
  2. One concise, plain-text category label (`text-xs font-semibold uppercase tracking-wide text-text-secondary`, unboxed — no colored pill).
- **`VIS-08` `[REVIEW]` — Reserve Color Strictly for Meaning:** Color outside neutral paper/ink tones is permitted in exactly three places: (a) interactive brand/focus (`action-primary`), (b) system status (`success`, `warning`, `danger`, `info`), and (c) multi-series data visualizations (`chart-series-1..5`, always accompanied by an explicit legend or direct label).

*(Note for review: If a future user study requires visual differentiation between the 4 top-level branches — Executive, Legislative, Judicial, Money/Lobbying — only a documented 4-item legend backed by `chart-series-1..4` is permitted, never unlegended 8-color top borders.)*

---

## 4. Typography Scale & Strict Font-Family Rules

`src/index.css` previously overrode Tailwind's `--text-xs` to `14px` (`0.875rem`) and `--text-sm` to `15px` (`0.9375rem`), which caused developers to invent `text-[11px]` (`30` uses) and `text-[10px]` (`1` use). `CL-VIS-1` resets the scale to **7 honest, monotonic steps** with a hard **12px floor**.

### 4.1 The 7-Step Type Scale (`--text-xs` through `--text-3xl`)

| Token / Utility | Size | Line Height | Tracking | Allowed Weights | Permitted Roles |
|---|---|---|---|---|---|
| `text-xs` (`--text-xs`) | **12px** (`0.75rem`) | `1.35` (`16px`) | `0` (`0.04em` if uppercase kicker) | `500`, `600` | Captions, timestamps, provenance notes, chart axis ticks, filter count badges, table footnotes, uppercase section kickers (**12px hard floor**) |
| `text-sm` (`--text-sm`) | **14px** (`0.875rem`) | `1.45` (`20px`) | `0` | `400`, `500`, `600` | Buttons, inputs, selects, filter chips, nav items, table headers & cells, secondary card copy, status banners |
| `text-base` (`--text-base`) | **16px** (`1rem`) | `1.55` (`25px`) | `0` | `400`, `500`, `600` | Primary body prose, executive order text, dossier summaries, search bar input (prevents iOS auto-zoom) |
| `text-lg` (`--text-lg`) | **18px** (`1.125rem`) | `1.35` (`24px`) | `-0.01em` | `600` | Card titles, `h3` subsection headers, drawer section headings |
| `text-xl` (`--text-xl`) | **22px** (`1.375rem`) | `1.25` (`28px`) | `-0.015em` | `600` | Major section `h2` headings, standard `StatTile` headline values |
| `text-2xl` (`--text-2xl`) | **28px** (`1.75rem`) | `1.18` (`33px`) | `-0.02em` | `600` | Phone (`<768px`) page `h1` headings, featured KPI figures |
| `text-3xl` (`--text-3xl`) | **36px** (`2.25rem`) | `1.12` (`40px`) | `-0.025em` | `600` | Desktop (`≥768px`) primary page `h1` & homepage hero headline |

### 4.2 Typography Rules
- **`VIS-09` `[SCRIPT]` — 7-Step Scale & 12px Floor:** Only the 7 Tailwind text size classes (`text-xs`, `text-sm`, `text-base`, `text-lg`, `text-xl`, `text-2xl`, `text-3xl`) are permitted. `text-4xl`+, `text-[...]`, and SVG `fontSize` `< 12` or `> 36` are prohibited. SVG text MUST be `12` (`text-xs`) or `14` (`text-sm`).
- **`VIS-10` `[REVIEW]` — Strict Font-Family Assignment:**
  - **`Fraunces` (`font-serif`)**: ONLY page `h1`, major section `h2`, dossier/topic/dashboard titles, and homepage hero headline. Never used on buttons, chips, table headers, numbers, or captions.
  - **`Plus Jakarta Sans` (`font-sans`)**: Default for ALL body prose, UI labels, buttons, filter chips, nav items, card titles (`h3`), table text, status alerts, empty states, and prose captions.
  - **`IBM Plex Mono` (`font-mono tabular-nums`)**: EXCLUSIVELY for (1) numeric quantities, counts, currency, percentages, and stat values; (2) formatted dates and fiscal years (`2026-02`, `FY 2025`); (3) official federal identifiers (`RIN`, `USC`, `CFR`, `P.L.`, `Docket`, `Bill ID`, `CIK`, `EIN`, `UEI`, `FR Doc`); and (4) SQL queries, column names, and catalog table identifiers inside the Data Drawer. **NEVER** used for prose captions, category labels, or descriptive helper text.
- **`VIS-11` `[REVIEW]` — Tabular Numerals:** Every numeric cell, stat value, filter count, and chart tick MUST include `tabular-nums` alongside `font-mono` so vertical columns align cleanly.
- **`VIS-12` `[REVIEW]` — Prose Measure:** Narrative prose blocks (summaries, methodology notes, executive order bodies) SHALL be capped at `max-w-prose` (`65ch`) for reading comfort.

---

## 5. Spacing Scale & Page Layout

- **`VIS-13` `[SCRIPT]` — 4px Grid Spacing Scale:** All margin, padding, and gap utilities SHALL use the standard 4px Tailwind scale: `0`, `1` (`4px`), `1.5` (`6px`, icon-to-label gap only), `2` (`8px`), `3` (`12px`), `4` (`16px`), `5` (`20px`), `6` (`24px`), `8` (`32px`), `10` (`40px`), `12` (`48px`). No arbitrary spacing values (`p-[13px]`, `gap-[7px]`, etc.).

### Standard Layout Rhythm
| Region | Mobile (`390px`) | Tablet (`768px`) | Desktop (`1280px`) |
|---|---|---|---|
| Page outer container | `max-w-6xl mx-auto px-4` (`16px` gutter) | `px-6` (`24px` gutter) | `px-8` (`32px` gutter; max width `1152px`) |
| Vertical rhythm between page sections | `space-y-6` (`24px`) | `space-y-8` (`32px`) | `space-y-10` (`40px`) |
| Card internal padding | `p-4` (`16px`) | `p-5` (`20px`) | `p-6` (`24px`) |
| Compact tile / alert padding | `p-3` (`12px`) | `p-4` (`16px`) | `p-4` (`16px`) |
| Toolbar / filter row gap | `gap-2` (`8px`) | `gap-2` (`8px`) | `gap-3` (`12px`) |
| Grid gutter between cards | `gap-3` (`12px`) | `gap-4` (`16px`) | `gap-4` (`16px`) |

---

## 6. Corner Radii (Maximum 3 Radii)

Previously the codebase mixed 7 radii (`rounded-xs`, `rounded-sm`, `rounded`, `rounded-md`, `rounded-lg`, `rounded-xl`, `rounded-full`). `CL-VIS-1` locks the application to **3 semantic radii** (plus `rounded-none` for flush dividers/edges).

| Utility | Value | Exact Usage |
|---|---|---|
| `rounded-sm` (`--radius-sm`) | **4px** (`0.25rem`) | Inline count tags, status badges, inline code spans, SVG bar corners (`rx="2"`/`"3"`), focus rings on tight inline elements |
| `rounded-md` (`--radius-md`) | **6px** (`0.375rem`) | All interactive controls: buttons, text inputs, selects, filter chips, pagination buttons, segmented controls, alerts/banners |
| `rounded-lg` (`--radius-lg`) | **10px** (`0.625rem`) | All major containers: cards, stat tiles, data table wrappers, chart frames, modals, drawers |
| `rounded-none` | **0px** | Flush internal dividers, full-bleed sticky headers, attached drawer edges |

- **`VIS-14` `[SCRIPT]` — Strict 3-Radius Enforcement:** `rounded-xs`, `rounded` (bare), `rounded-xl`, `rounded-2xl`, `rounded-3xl`, `rounded-full`, and `rounded-[...]` are prohibited in all JSX/TSX class strings. (SVG data-point nodes use native `<circle>` elements, never HTML `rounded-full` divs.)
- **`VIS-15` `[REVIEW]` — Zero Pill Discipline:** Static metadata, agency names, tags, and filter chips SHALL NEVER use full-pill (`9999px`) styling. Interactive filter chips use `rounded-md` (`6px`); status/count tags use `rounded-sm` (`4px`).

---

## 7. Borders, Elevation, and Surface Nesting

- **`VIS-16` `[REVIEW]` — Single-Level Card Nesting (No Cards Inside Cards):** At most **one** bordered `--surface-card` container (`rounded-lg border border-border-default bg-surface-card`) may sit on `--surface-canvas`. Inside any card (including Topic Briefing sections, Dossier panels, and Dashboard blocks), sub-groups MUST use either:
  - Hairline horizontal separators (`border-t border-border-subtle pt-4`), OR
  - Flat recessed wells (`rounded-md bg-surface-subtle p-4` with **no** outer card border or shadow).
  Nesting a bordered white card inside another bordered white card is prohibited.
- **`VIS-17` `[SCRIPT]` — Flat Archival Elevation:** `shadow-md`, `shadow-lg`, `shadow-xl`, `shadow-2xl`, and arbitrary `shadow-[...]` classes are prohibited on page-flow cards, tiles, and tables. `shadow-sm` is allowed ONLY on floating overlays (modals, drawers, autocomplete popovers) alongside a `1px` `--border-strong` border.

---

## 8. Icon Sizes & Affordance Rules

- **`VIS-18` `[REVIEW]` — 3-Step Icon Scale (`14px`, `16px`, `20px`):** All Lucide icons SHALL use `strokeWidth={1.75}` and one of three sizes:
  - **`h-3.5 w-3.5` (`14px`)**: Inline external-link indicator (`ExternalLink`), table sort chevrons, compact inline copy/disclosure icons.
  - **`h-4 w-4` (`16px`)**: Standard UI affordance inside buttons, inputs, chips, alerts, card category kickers, and nav items.
  - **`h-5 w-5` (`20px`)**: Primary header brand mark, modal close button, empty/error state header icon.
  Decorative icons next to every list item or stat label are prohibited; icons are permitted only where they clarify action, status, external navigation, or record type.

---

## 9. Control Heights & Touch Targets

- **`VIS-19` `[REVIEW]` — Row Height Alignment & Touch Floors:**
  - **Phone (`<640px`, tested at `390px`)**: Every interactive button, input, select, filter chip, tab, and pagination button MUST have a minimum **44px (`min-h-11`)** touch target height (and ≥ 44px width for icon-only buttons).
  - **Tablet & Desktop (`≥640px`)**: Standard toolbar and filter-row controls (text inputs, selects, primary/secondary buttons, filter chips) SHALL share an identical **`h-9` (`36px`)** height so every control in a horizontal row aligns cleanly on the same baseline.
  - **Compact Inline Controls (Desktop Only)**: Inline table header sort toggles, copy buttons, and drawer sub-actions MAY use **`h-7` (`28px`)**, with an absolute minimum target size of **24px × 24px** everywhere (WCAG 2.2 SC 2.5.8).
  - **Hero Search Input**: Single prominent search bar uses **`h-11` (`44px`)** across all viewports; its adjacent `Search` submit button matches **`h-11` (`44px`)**.

---

## 10. Interactive States

- **`VIS-20` `[REVIEW]` — Complete 5-State Matrix:** Every interactive element SHALL define explicit, token-backed states with zero browser-default blue outlines or opacity-faded unreadable text:

| State | Visual Specification |
|---|---|
| **Focus (`:focus-visible`)** | `outline-2 outline-offset-2 outline-border-accent` (visible `#245c3a` focus ring on every focusable control, link, table row link, and SVG chart group; never removed without replacement) |
| **Hover** | Primary button: `bg-action-primary-hover` (`#1a452b`); Secondary/Chip: `bg-surface-subtle border-border-accent`; Ghost/Link: `underline text-action-primary-text`; Interactive card: `border-border-accent` (never layout-shifting transforms) |
| **Active / Pressed** | Primary: `bg-action-primary-hover`; Secondary: `bg-surface-accent-tint border-border-accent` |
| **Selected** | Solid chip/tab: `bg-action-primary text-text-inverse border-border-accent` with count badge `bg-action-primary-hover text-text-inverse` (**10.88:1**); Tinted tab/nav: `bg-surface-accent-tint text-action-primary-text border-border-accent` (**7.79:1**) |
| **Disabled** | `bg-surface-subtle text-text-muted border-border-default cursor-not-allowed` (**6.14:1** — legible, clearly non-interactive, never `opacity-40` on text) |

---

## 11. Component Patterns

### 11.1 Button Hierarchy
- **`VIS-21` `[REVIEW]` — Strictly One Primary Button Per View:** Each page view (and each open modal or drawer) SHALL contain **at most one** solid Primary button (`bg-action-primary text-text-inverse`). Examples: `Search` on Search/Home, `Run Query` inside the Data Drawer, `Retry` inside an isolated error panel.
- **`VIS-22` `[REVIEW]` — 4-Tier Button System:**
  1. **Primary** (`bg-action-primary hover:bg-action-primary-hover text-text-inverse border border-border-accent rounded-md text-sm font-semibold`): Primary task CTA only (max 1 per view).
  2. **Secondary** (`bg-surface-card hover:bg-surface-subtle text-text-primary border border-border-strong rounded-md text-sm font-semibold`): Utility actions such as `Source tables`, `Export CSV`, `Copy link`, `Build with AI`, `Clear filters`.
  3. **Ghost / Tertiary** (`bg-transparent hover:bg-surface-subtle text-action-primary-text rounded-md text-sm font-semibold`): Low-emphasis inline toggles (`Show more`, `Expand SQL`, `Reset`).
  4. **Destructive** (`bg-status-danger-solid text-text-inverse rounded-md text-sm font-semibold` or outlined `border-status-danger-border text-status-danger-text`): Reserved strictly for irreversible actions.

### 11.2 Filter Chips & Count Badges
- **`VIS-23` `[REVIEW]` — High-Contrast Filter Chips (Solving 1.28:1 & 2.66:1 Failures):**
  - **Unselected Chip:** `bg-surface-card border border-border-strong text-text-primary rounded-md text-sm font-medium` (`16.42:1` text, `5.15:1` border). Count badge inside unselected chip: `bg-surface-subtle text-text-secondary rounded-sm px-1.5 py-0.5 font-mono text-xs tabular-nums` (**8.25:1**).
  - **Selected Chip:** `bg-action-primary border border-border-accent text-text-inverse rounded-md text-sm font-semibold` (`7.87:1`). Count badge inside selected chip: `bg-action-primary-hover text-text-inverse rounded-sm px-1.5 py-0.5 font-mono text-xs tabular-nums` (**10.88:1**).
  - Never style a count badge with `text-white/85`, `text-muted` on green, or light gray on white.

### 11.3 Badges & Inline Links
- **`VIS-24` `[REVIEW]` — Status Badges Only (Zero Decorative Pills):** Boxed badges (`rounded-sm px-2 py-0.5 text-xs font-semibold border`) are permitted ONLY for **system status** (`Stale`, `Verified`, `Sample`, `Error`, `Live`) and MUST pair a `14px` icon or explicit status word with one of the 4 status token triples (`success`, `warning`, `danger`, `info`). Static metadata (year, chamber, agency slug, record count) renders as plain text separated by middots (`·`) or key-value labels.
- **`VIS-25` `[REVIEW]` — Links:** Inline prose links use `text-action-primary-text underline underline-offset-2 decoration-border-default hover:decoration-border-accent`. External official links append a `14px` `ExternalLink` icon with `aria-hidden="true"` and descriptive `aria-label` naming the official host when the link text is an identifier.

### 11.4 Stat Tiles & Orphan-Free Responsive Grids
- **`VIS-26` `[REVIEW]` — Deterministic Orphan-Free Stat Grid:** Stat tile grids MUST adapt column spans to tile count `N` so **zero trailing empty grid cells** appear on desktop, tablet, or phone:

| Tile Count (`N`) | Phone (`390px`) | Tablet (`768px`) | Desktop (`1280px`) |
|---|---|---|---|
| `N = 1` | `grid-cols-1` | `grid-cols-1` | `grid-cols-1` |
| `N = 2` | `grid-cols-2` | `grid-cols-2` | `grid-cols-2` |
| `N = 3` | `grid-cols-2` (3rd `col-span-2`) | `grid-cols-3` | `grid-cols-3` |
| `N = 4` | `grid-cols-2` | `grid-cols-2` | `grid-cols-4` |
| **`N = 5`** | `grid-cols-2` (5th `col-span-2`) | `grid-cols-6` (first 2 `col-span-3`, next 3 `col-span-2`) | `grid-cols-6` (first 2 `col-span-3`, next 3 `col-span-2`) |
| `N = 6` | `grid-cols-2` | `grid-cols-3` | `grid-cols-3` |
| `N > 6` | `grid-cols-2` (last `col-span-2` if odd) | `grid-cols-3` (remainder spans evenly) | `grid-cols-4` (remainder spans evenly) |

- Every `StatTile` uses `rounded-lg border border-border-default bg-surface-card p-4`, label in `font-sans text-xs font-semibold text-text-secondary`, value in `font-mono text-xl font-semibold tabular-nums text-text-primary` (or `action-primary-text` for clickable jump tiles; never rainbow tones), and provenance sublabel in `font-sans text-xs text-text-muted`.

### 11.5 Cards, Section Headers, Alerts, and Data States
- **`VIS-27` `[REVIEW]` — Section Headers:** Every page section header follows a single anatomy: optional uppercase kicker (`font-sans text-xs font-semibold uppercase tracking-wide text-text-secondary`), `h2` (`font-serif text-xl font-semibold text-text-primary`), concise subtitle (`font-sans text-sm text-text-secondary`), and right-aligned Secondary/Ghost utility control if needed. Bottom rule uses `border-b border-border-subtle pb-3`.
- **`VIS-28` `[REVIEW]` — Four Explicit Data States (Aligns with `CL-SPEC-1` Axiom I):**
  - **Loading:** Neutral skeleton blocks (`bg-surface-subtle rounded-md animate-pulse`) matching the exact height of the incoming layout to prevent layout shift (`CLS ≈ 0`), with `role="status"` and screen-reader text.
  - **Empty Confirmed:** Single recessed `--surface-subtle` box (`rounded-md p-6 text-center`) with 1 `20px` icon, concise plain-English confirmation (`No matching records in this dataset`), and a single Secondary reset action when filters are active.
  - **Upstream Error:** `bg-status-danger-bg border border-status-danger-border text-status-danger-text rounded-md p-4` with `role="alert"`, clear cause summary, and one `Retry` button (`min-h-11` on phone, `h-9` on desktop).
  - **Stale / Cached Data:** `bg-status-warning-bg border border-status-warning-border text-status-warning-text rounded-md px-4 py-3` with `role="status"`, warning icon, explicit `as-of` timestamp in `font-mono tabular-nums`, and optional refresh action.

---

## 12. Data Table Pattern (Desktop & 390px Phone)

- **`VIS-29` `[SCRIPT]` — Ban Global Mid-Word Wrapping:** Remove `:where(h1, h2, h3, td, dd, p, a) { overflow-wrap: anywhere; }` from `src/index.css`. Prose, headings, labels, and table text cells SHALL use `overflow-wrap: break-word; word-break: normal; hyphens: none` so English words (`Improvements`, `Proposed Rule`, `Concluded`) NEVER break mid-word. Only official identifiers and raw URLs receive the explicit utility class `.civic-id-wrap` (`overflow-wrap: anywhere`).
- **`VIS-30` `[REVIEW]` — Desktop Table Column Discipline (`≥640px`):**
  - Table wrapper: `rounded-lg border border-border-default bg-surface-card overflow-x-auto`.
  - Header row: `bg-surface-subtle border-b border-border-default text-xs font-semibold uppercase tracking-wide text-text-secondary`.
  - Body rows: `border-b border-border-subtle text-sm text-text-primary hover:bg-surface-subtle`, vertical padding `py-3 px-3`.
  - Minimum column widths:
    - Primary title / description column: **`min-w-52` (`208px`)** minimum, `max-w-lg` (`512px`) preferred; never compressed below `180px`.
    - Short code / date / numeric columns: `whitespace-nowrap font-mono tabular-nums`, numeric values right-aligned (`text-right`).
    - Status / category columns: `whitespace-nowrap`.
- **`VIS-31` `[REVIEW]` — Phone Stacked Record-Card Table Layout (`<640px`, verified at `390px`):**
  - Multi-column data tables (`>2` columns) SHALL NOT render squeezed side-by-side HTML `<td>` columns on `<640px` viewports.
  - On `<640px`, each row renders as a compact stacked **Definition Record** inside the single outer `rounded-lg border border-border-default bg-surface-card divide-y divide-border-subtle` container (not nested cards!):
    1. **Row Title:** Full-width (`340px+`), `font-sans text-sm font-semibold text-text-primary leading-snug` (normal word wrap, max 3 lines with clean expand if longer).
    2. **Compact Metadata Grid:** 2-column `<dl>` (`grid-cols-2 gap-x-3 gap-y-2 mt-2`) showing `<dt>` (`text-xs text-text-muted`) and `<dd>` (`text-xs` or `text-sm`, `font-mono tabular-nums` for dates/numbers/IDs).
    3. **Row Action / Identifier Footer:** Single inline link row (`min-h-11 flex items-center`) with zero horizontal clipping.
  - **Vertical Budget:** Each stacked mobile record SHALL target `≤ 180px` height, and default visible rows per table section on `<640px` SHALL cap at **10 rows** with a crisp `Show next 10` pagination control (keeping long dossier pages like EPA concise and scannable instead of `44,900px`).
- **`VIS-32` `[REVIEW]` — Compact Inline Identifier Links (Replacing Repeated RIN Buttons):**
  - Tables SHALL NOT render full bordered buttons or repeated verbose labels (`Search Federal Register for RIN`) inside every row.
  - Official identifier cells (RIN, FR Document Number, Docket ID, Bill Number, Public Law, GAO Rec ID) render as a single unbordered inline link showing the identifier itself: e.g. `2060-AV52` + `14px` `ExternalLink` icon, styled with `font-mono text-sm text-action-primary-text underline underline-offset-2 whitespace-nowrap`, with full destination context in `aria-label` (`"Search Federal Register for RIN 2060-AV52"`).

---

## 13. Chart & Data Visualization Rules

- **`VIS-33` `[REVIEW]` — Never Rely on Color Alone:** Multi-series charts MUST combine the 5-color palette (`chart-series-1..5`) with redundant visual encoding: distinct stroke dash patterns (`solid`, `6 3`, `2 2`) and distinct point markers (`circle`, `square`, `diamond`, `triangle`) plus an explicit legend or direct series labels.
- **`VIS-34` `[REVIEW]` — Axis Tick Deduplication:** X-axis and Y-axis tick generators SHALL deduplicate formatted tick labels before rendering so duplicate labels (such as `'FY 2021'` appearing twice) are impossible. When adjacent X-axis labels would come within `8px` of each other, stride ticks deterministically (e.g., every 2nd year) while preserving the first and last tick.
- **`VIS-35` `[REVIEW]` — Deterministic Label Collision Resolution:**
  - Every direct SVG value label (bar top values, line callouts, scatter labels) SHALL pass a bounding-box overlap check (`minGap = 6px`) against neighboring bar labels, trend-line nodes/labels, and axis borders before rendering.
  - Priority order when labels collide: (1) Axis ticks, (2) Trend-line endpoints / active hovered point, (3) Primary bar values, (4) Secondary bar values. Lower-priority colliding labels are suppressed from static paint and surfaced cleanly in the chart's live keyboard/hover inspector bar underneath.
  - All SVG text MUST be `≥ 12px` (`fontSize="12"` or `"14"`), using `font-mono tabular-nums` for values/ticks and `font-sans` for category names.
- **`VIS-36` `[REVIEW]` — Narrow-Screen Chart Overflow & Non-Gradient Scroll Cue:**
  - Charts whose minimum readable plot width exceeds the viewport (`<768px`) SHALL sit inside a focusable horizontal scroll container (`overflow-x-auto rounded-lg border border-border-default bg-surface-canvas`) paired with:
    1. A crisp, visible scroll cue header above the frame on `<768px`: `Scroll chart horizontally →` (`font-sans text-xs font-medium text-text-secondary`) that hides automatically once scrolled to the right edge or when the chart fits without scrolling.
    2. A `1px` right-edge hairline indicator (`border-r-2 border-border-strong` while more content remains to the right) — **zero CSS fade gradients**.
  - Every chart MUST include a keyboard-accessible inspector strip below the SVG (`role="region"` + keyboard-focusable data points) showing exact full-precision figures on focus/hover/tap.

---

## 14. Responsive Breakpoint Rules (`390px`, `768px`, `1280px`)

- **`VIS-37` `[REVIEW]` — Three Verified Viewport Contracts:** Every primary route (`/`, `/search`, `/profile/...`, `/topic/...`, `/dashboard/...`) SHALL pass inspection at **`390px`**, **`768px`**, and **`1280px`** with **0px document horizontal overflow** (`document.documentElement.scrollWidth <= window.innerWidth`):

| Aspect | Phone (`390px`) | Tablet (`768px`) | Desktop (`1280px`) |
|---|---|---|---|
| **Page H1** | `text-2xl` (`28px`) | `text-3xl` (`36px`) | `text-3xl` (`36px`) |
| **Sticky Header** | `≤ 56px` height (`≤ 15%` of `844px` viewport); search collapses or stays 1 compact row | Single-row header (`60px`) | Single-row header (`64px`) |
| **Filter Toolbars** | Stacked full-width controls (`min-h-11` / `44px`); chips wrap cleanly (`flex-wrap gap-2`) | 2-row or inline flex (`h-9` / `36px`) | Single horizontal row (`h-9` / `36px`), identical control heights |
| **Stat Grids** | 2-col (`col-span-2` for odd last tile) | Orphan-free table (`VIS-26`) | Orphan-free table (`VIS-26`) |
| **Data Tables** | Stacked Definition Record cards (`VIS-31`), 10 rows/page | Scrollable table (`VIS-30`) | Full-width table (`VIS-30`) |
| **Charts** | Scrollable frame + non-gradient scroll cue (`VIS-36`) + inspector bar | Full-width or scrollable if `>8` series | Full-width SVG (`min-w-0 w-full`) |
| **Data Drawer** | Full-screen sheet (`w-full`) | Right sheet (`max-w-2xl`) | Right sheet (`max-w-3xl`) |

---

## 15. Automated Enforcement Plan (`scripts/check-standards.ts`)

Once `CL-VIS-1` is approved and Step 2 migration begins, the following checks SHALL be added to `scripts/check-standards.ts` with **zero allowlists** (every file must comply cleanly before the gate flips to green):

| Rule ID | Check Name | Scope | Fails When Any Match Is Found For |
|---|---|---|---|
| `VIS-01` | `no-raw-hex-colors` | `src/**/*.{ts,tsx}` (non-test) | Any hex literal (`#[0-9a-fA-F]{3,8}`), `rgb(`, `rgba(`, `hsl(`, or default Tailwind hue utility (`(bg\|text\|border\|ring\|fill\|stroke)-(slate\|gray\|zinc\|neutral\|stone\|red\|orange\|amber\|yellow\|lime\|green\|emerald\|teal\|cyan\|sky\|blue\|indigo\|violet\|purple\|fuchsia\|pink\|rose)-\d{2,3}`) |
| `VIS-02` | `no-arbitrary-tailwind` | `src/**/*.{ts,tsx}` (non-test) | Any Tailwind arbitrary bracket class (`[a-z0-9:_-]+-\[[^\]]+\]`) inside class attributes or style maps |
| `VIS-04` | `no-gradients-or-opacity-text` | `src/**/*.{ts,tsx,css}` | Any `linear-gradient`, `radial-gradient`, `conic-gradient`, `bg-gradient-`, `bg-linear-`, `backdrop-blur-`, or opacity-slashed text color (`text-[a-z-]+/\d+`) |
| `VIS-05` | `no-inline-visual-styles` | `src/**/*.tsx` (non-test) | Inline `style={{ ... }}` setting `color`, `background`, `backgroundColor`, `borderColor`, `fontSize`, or `borderRadius` |
| `VIS-09` | `strict-type-scale` | `src/**/*.{ts,tsx}` (non-test) | Any `text-(4xl\|5xl\|6xl\|7xl\|8xl\|9xl)` or SVG `fontSize` outside `{12, 14}` |
| `VIS-14` | `strict-corner-radii` | `src/**/*.{ts,tsx}` (non-test) | Any `rounded-xs`, bare `rounded\b`, `rounded-xl`, `rounded-2xl`, `rounded-3xl`, or `rounded-full` |
| `VIS-17` | `no-heavy-shadows` | `src/**/*.{ts,tsx}` (non-test) | Any `shadow-(md\|lg\|xl\|2xl)` |
| `VIS-29` | `no-global-midword-wrap` | `src/**/*.css` | `overflow-wrap:\s*anywhere` applied to prose/table selectors (`td`, `p`, `h1`, `h2`, `h3`, `a`, `dd`) |

- **`VIS-38` `[SCRIPT]` — Zero Allowlists:** None of the 8 visual checks above may accept file allowlists, per-line ignore pragmas, or baseline exceptions once Step 2 completes.
- **`VIS-39` `[REVIEW]` — Contrast Regression Test:** A unit test in `scripts/check-standards.test.ts` SHALL parse every hex token declared in `src/index.css` and assert programmatically that every pair in the Contrast Matrix (Section 2.2) clears WCAG 2.1 AA (`≥ 4.5:1` text, `≥ 3.0:1` UI borders/marks).

---

## 16. Complete Migration Tables

### 16A. Complete Hex Color Migration Table (All 122 Unique Hexes in `src/`)

Every single hex literal currently found in `src/**/*.{ts,tsx,css}` (120 in TS/TSX across 1,400 uses + 2 CSS-only in `src/index.css`) is mapped below to its exact `CL-VIS-1` replacement token.

| Existing Hex | Count | Current Usage Context | Target `CL-VIS-1` Token |
|---|---:|---|---|
| `#245c3a` | 384 | Primary green buttons, links, active chips, series 1 | `--color-action-primary` (fills/borders), `--color-action-primary-text` (text links), `--color-chart-series-1` (charts) |
| `#1a211d` | 182 | Primary headings, body text, table cells | `--color-text-primary` |
| `#4f6055` | 137 | Secondary/muted labels, helper text, subtitles | `--color-text-secondary` (labels/subtitles) or `--color-text-muted` (captions/helper text) |
| `#dfe5dc` | 105 | Card frames, table borders, inactive chips/buttons | `--color-border-default` (cards/tables) or `--color-border-strong` (interactive buttons/inputs/chips) |
| `#edf1eb` | 74 | Internal table dividers, light card hairlines | `--color-border-subtle` |
| `#fcfcf7` | 70 | Page canvas, chart frame bg, inspector bg | `--color-surface-canvas` |
| `#8c3b23` | 32 | Dossier/EO terracotta badges & error-adjacent text | `--color-text-secondary` (record-type removal, `VIS-06`) or `--color-status-danger-text` (errors) |
| `#3a4a40` | 30 | Header nav links, secondary copy, chip text | `--color-text-secondary` |
| `#b84434` | 26 | Chart deficit/red line, crimson stat tile, error accents | `--color-chart-series-4` (charts) or `--color-status-danger-text` (alerts) |
| `#1b472c` | 19 | Primary button hover, active bar hover | `--color-action-primary-hover` |
| `#e9f1ea` | 19 | Active tab tint, selected tint chip, soft green wash | `--color-surface-accent-tint` |
| `#56685d` | 18 | Chart axis ticks, secondary chart callouts | `--color-text-muted` |
| `#f3f6f1` | 14 | Table headers, recessed wells, subtle backgrounds | `--color-surface-subtle` |
| `#e5ebe2` | 13 | Chart gridlines, chart inspector border | `--color-chart-grid` (SVG) or `--color-border-subtle` (HTML) |
| `#1d4c30` | 11 | Tracer green text, selected tinted chip text | `--color-action-primary-text` |
| `#6e2c18` | 11 | Dossier/explorer error & terracotta dark text | `--color-status-danger-text` (errors) or `--color-text-secondary` (record type) |
| `#824e09` | 11 | Secondary ochre chart labels, marigold stat tile | `--color-chart-series-2` (charts) or `--color-status-warning-text` (warnings) |
| `#e4eae1` | 11 | Tracer card internal borders | `--color-border-subtle` |
| `#995e0d` | 10 | Secondary ochre bars in comparison charts | `--color-chart-series-2` |
| `#f8faf7` | 9 | Hover table rows, light dossier row tint | `--color-surface-subtle` |
| `#596a5f` | 8 | Muted table/feed metadata text | `--color-text-muted` |
| `#f1f4ef` | 8 | Subtle card well & hover backgrounds | `--color-surface-subtle` |
| `#2f6f8f` | 7 | Coverage grid, money insight series, teal stat tile | `--color-chart-series-3` (charts) or `--color-text-primary` (stat tiles) |
| `#235070` | 6 | Law/statute dark blue text in dossier/EO/tracer | `--color-status-info-text` (info) or `--color-text-secondary` (record type, `VIS-06`) |
| `#964724` | 6 | Terracotta money/spending record badges | `--color-text-secondary` (`VIS-06`) or `--color-chart-series-2` (charts) |
| `#e8ede6` | 6 | Search/home card hover & divider borders | `--color-border-subtle` |
| `#fbf0ea` | 6 | Terracotta money badge soft bg | `--color-surface-subtle` (`VIS-06`) |
| `#8c5a10` | 5 | Dashboard directory amber card top accent | Removed (`VIS-06`) / `--color-border-default` |
| `#9a6510` | 5 | Dashboard amber accent, revolving-door chart series | `--color-chart-series-2` (charts); removed on cards (`VIS-06`) |
| `#9eb3a1` | 5 | Muted chevron / secondary drawer icons | `--color-text-muted` (≥ 4.5:1) |
| `#d6e0d4` | 5 | Hero / tracer borders | `--color-border-default` |
| `#e7c8b7` | 5 | Terracotta record badge border | `--color-border-default` (`VIS-06`) |
| `#fdf5f3` | 5 | Dossier/corridor error & terracotta light bg | `--color-status-danger-bg` (errors) or `--color-surface-subtle` (`VIS-06`) |
| `#1d5c63` | 4 | Dashboard directory teal card top accent | Removed (`VIS-06`) / `--color-border-default` |
| `#1d5c66` | 4 | Person teal badge text (`dataTypeVisuals`, tracer) | `--color-text-secondary` (`VIS-06`) |
| `#4f467a` | 4 | Dashboard directory indigo card top accent | Removed (`VIS-06`) / `--color-border-default` |
| `#bdd9dc` | 4 | Person teal badge border | `--color-border-default` (`VIS-06`) |
| `#e6cbc6` | 4 | Error / burgundy panel borders | `--color-status-danger-border` (errors) or `--color-border-default` (`VIS-06`) |
| `#eaf2f8` | 4 | Law/info light blue surface | `--color-status-info-bg` (info) or `--color-surface-subtle` (`VIS-06`) |
| `#5d4a1f` | 3 | `StaleDataBanner` text | `--color-status-warning-text` |
| `#bbcaba` | 3 | Chart zero-axis baseline (`BarLineComboChart`, `BubbleScatterVisual`) | `--color-chart-axis` |
| `#e8f4f5` | 3 | Person teal badge bg | `--color-surface-subtle` (`VIS-06`) |
| `#eef2ec` | 3 | Scatter plot grid / dashboard subtle bg | `--color-chart-grid` (SVG) or `--color-surface-subtle` (HTML) |
| `#f3f7f2` | 3 | Tracer/hero soft sage tint | `--color-surface-subtle` |
| `#fff9f8` | 3 | `LiveErrorPanel` / explorer error panel bg | `--color-status-danger-bg` |
| `#ffffff` | 3 | SVG node fill, card bg | `--color-surface-card` |
| `#4d632f` | 2 | Topic olive text (`dataTypeVisuals`, `SearchDashboardsSection`) | `--color-text-secondary` (`VIS-06`) |
| `#5c4d35` | 2 | EO / explorer amber note text | `--color-status-warning-text` |
| `#7a4b12` | 2 | Rule amber badge text (tracer) | `--color-text-secondary` (`VIS-06`) |
| `#8a5a18` | 2 | EO document caution icon/label | `--color-status-warning-text` |
| `#8ea093` | 2 | Muted external link icon (low contrast) | `--color-text-muted` |
| `#9a5b13` | 2 | Budget insight secondary chart series | `--color-chart-series-2` |
| `#9fb0a3` | 2 | Drawer muted divider/icon | `--color-text-muted` (icon) / `--color-border-default` (border) |
| `#c9b484` | 2 | `StaleDataBanner` border | `--color-status-warning-border` |
| `#cde0d3` | 2 | Agency green badge border (tracer) | `--color-border-default` (`VIS-06`) |
| `#cfd8cc` | 2 | Dumbbell chart connector track | `--color-chart-axis` |
| `#d99b1e` | 2 | Marigold dot / bar highlight (`DataTableCell`) | `--color-chart-series-2` (charts) or `--color-status-warning-border` (status) |
| `#e3d3b8` | 2 | EO / explorer warning notice border | `--color-status-warning-border` |
| `#e3e9e0` | 2 | Scatter visual border | `--color-border-subtle` |
| `#e3eae1` | 2 | Table header/row border | `--color-border-subtle` |
| `#e4cda5` | 2 | Rule amber badge border (tracer) | `--color-border-default` (`VIS-06`) |
| `#edf5ef` | 2 | Agency green badge bg (tracer) | `--color-status-success-bg` (status) or `--color-surface-subtle` (`VIS-06`) |
| `#fcf8f0` | 2 | EO / explorer warning notice bg | `--color-status-warning-bg` |
| `#fdf6ea` | 2 | Rule amber badge bg (tracer) | `--color-surface-subtle` (`VIS-06`) |
| `#152019` | 1 | `DrawerOutputPanel` dark SQL output bg | `--color-surface-code` |
| `#1f5233` | 1 | `CopyButton` copied text | `--color-status-success-text` |
| `#25302a` | 1 | `EoDocumentBodySection` prose text | `--color-text-primary` |
| `#25707c` | 1 | `dataTypeVisuals` person top border | Removed (`VIS-06`) / `--color-border-default` |
| `#2b6187` | 1 | `dataTypeVisuals` law top border | Removed (`VIS-06`) / `--color-border-default` |
| `#2c4478` | 1 | `useConnectionTracer` identifier text | `--color-text-secondary` (`VIS-06`) |
| `#3b6d52` | 1 | `budgetInsight` secondary green shade | `--color-chart-series-1` |
| `#3f3422` | 1 | `ExecutiveOrderDocumentBlock` warning body text | `--color-status-warning-text` |
| `#43497a` | 1 | `dataTypeVisuals` identifier badge text | `--color-text-secondary` (`VIS-06`) |
| `#4d7f5e` | 1 | `budgetInsight` tertiary green shade | `--color-chart-series-3` |
| `#525992` | 1 | `dataTypeVisuals` identifier top border | Removed (`VIS-06`) / `--color-border-default` |
| `#5c362c` | 1 | `LiveErrorPanel` error title | `--color-status-danger-text` |
| `#5c7639` | 1 | `dataTypeVisuals` topic top border | Removed (`VIS-06`) / `--color-border-default` |
| `#64756a` | 1 | `DossierRelationshipGroupRow` secondary date | `--color-text-muted` |
| `#6b9478` | 1 | `budgetInsight` fourth green shade | `--color-chart-series-5` |
| `#76480a` | 1 | `BarLineComboChart` hovered secondary bar | `--color-chart-series-2` |
| `#7a3345` | 1 | `dataTypeVisuals` court badge text | `--color-text-secondary` (`VIS-06`) |
| `#7a4b3f` | 1 | `LiveErrorPanel` error detail text | `--color-status-danger-text` |
| `#7d8d82` | 1 | `HomeDashboardCard` muted icon (low contrast) | `--color-text-muted` |
| `#8a5210` | 1 | `dataTypeVisuals` rule badge text | `--color-text-secondary` (`VIS-06`) |
| `#8a6a1f` | 1 | `StaleDataBanner` icon | `--color-status-warning-text` |
| `#8f3d52` | 1 | `dataTypeVisuals` court top border | Removed (`VIS-06`) / `--color-border-default` |
| `#9aa89e` | 1 | `HomeActivityRow` muted chevron (low contrast) | `--color-text-muted` |
| `#9eb0a2` | 1 | `BubbleScatterVisual` axis stroke | `--color-chart-axis` |
| `#a36418` | 1 | `dataTypeVisuals` rule top border | Removed (`VIS-06`) / `--color-border-default` |
| `#b0562e` | 1 | `dataTypeVisuals` money top border | Removed (`VIS-06`) / `--color-border-default` |
| `#b9d4be` | 1 | `CopyButton` copied border | `--color-status-success-border` |
| `#c2d6e6` | 1 | `dataTypeVisuals` law badge border | `--color-border-default` (`VIS-06`) |
| `#c6dacb` | 1 | `dataTypeVisuals` agency badge border | `--color-border-default` (`VIS-06`) |
| `#cbcce6` | 1 | `dataTypeVisuals` identifier badge border | `--color-border-default` (`VIS-06`) |
| `#cfdcb9` | 1 | `dataTypeVisuals` topic badge border | `--color-border-default` (`VIS-06`) |
| `#d2d9ec` | 1 | `useConnectionTracer` identifier border | `--color-border-default` (`VIS-06`) |
| `#dce9de` | 1 | `DrawerCatalogLinksBar` pill border | `--color-border-default` |
| `#e0b2aa` | 1 | `CopyButton` error border | `--color-status-danger-border` |
| `#e2c2cb` | 1 | `dataTypeVisuals` court badge border | `--color-border-default` (`VIS-06`) |
| `#e6d2b0` | 1 | `dataTypeVisuals` rule badge border | `--color-border-default` (`VIS-06`) |
| `#e8eee5` | 1 | `TracerKeystonesTab` row border | `--color-border-subtle` |
| `#e8eee6` | 1 | `TopicBriefingOverview` section border | `--color-border-subtle` |
| `#eaf2ec` | 1 | `dataTypeVisuals` agency badge bg | `--color-surface-subtle` (`VIS-06`) |
| `#edf3eb` | 1 | `BarLineComboChart` hovered column highlight | `--color-surface-subtle` |
| `#edf6ee` | 1 | `CopyButton` copied bg | `--color-status-success-bg` |
| `#edf6f7` | 1 | `useConnectionTracer` person bg | `--color-surface-subtle` (`VIS-06`) |
| `#eeeef7` | 1 | `dataTypeVisuals` identifier bg | `--color-surface-subtle` (`VIS-06`) |
| `#eef4f8` | 1 | `EoReferencesSection` info chip bg | `--color-status-info-bg` |
| `#eff4e8` | 1 | `dataTypeVisuals` topic bg | `--color-surface-subtle` (`VIS-06`) |
| `#f0c7c2` | 1 | `LiveErrorPanel` border | `--color-status-danger-border` |
| `#f1f4fb` | 1 | `useConnectionTracer` identifier bg | `--color-surface-subtle` (`VIS-06`) |
| `#f2f5f0` | 1 | `LoadingSkeleton` shimmer block bg | `--color-surface-subtle` |
| `#f2f6f2` | 1 | `DrawerOutputPanel` code text | `--color-text-on-code` |
| `#f7f1dd` | 1 | `StaleDataBanner` badge bg | `--color-status-warning-bg` |
| `#f8ecf0` | 1 | `dataTypeVisuals` court badge bg | `--color-surface-subtle` (`VIS-06`) |
| `#f8faf5` | 1 | `SearchDashboardsSection` hover bg | `--color-surface-subtle` |
| `#fbf3e6` | 1 | `dataTypeVisuals` rule badge bg | `--color-surface-subtle` (`VIS-06`) |
| `#fbf8ee` | 1 | `StaleDataBanner` banner bg | `--color-status-warning-bg` |
| `#fcfcf9` | 1 | `HomeDashboardCard` hover bg | `--color-surface-canvas` |
| `#fdf0ee` | 1 | `CopyButton` error bg | `--color-status-danger-bg` |
| `#687b70` | 1 (CSS) | `src/index.css` `--color-input-border` | `--color-border-strong` (`#5e7266`) |
| `#54665a` | 1 (CSS) | `src/index.css` `--color-muted` | `--color-text-muted` (`#4f6055`) |

---

### 16B. Complete Font-Size Migration Table (All 20 Measured Size Usages)

| Existing Class / Attribute | Count | Old Rendered Size | Target `CL-VIS-1` Class | New Size | Migration Note |
|---|---:|---|---|---|---|
| `text-[10px]` | 1 | `10px` | `text-xs` | `12px` | Raised to 12px floor (`VIS-09`) |
| `text-[11px]` | 30 | `11px` | `text-xs` | `12px` | Raised to 12px floor (`VIS-09`) |
| `SVG fontSize="13"` | 14 | `13px` | `fontSize="12"` | `12px` | Standardized SVG tick/label size |
| `text-xs` | 371 | `14px` (legacy CSS override) | `text-xs` (`12px`) for captions/counts/kickers; `text-sm` (`14px`) for buttons, chips, table cells, secondary copy | `12px` / `14px` | Resolves legacy `--text-xs: 0.875rem` mismatch |
| `text-sm` | 78 | `15px` (legacy CSS override) | `text-sm` (`14px`) for controls/tables; `text-base` (`16px`) for body prose | `14px` / `16px` | Resolves legacy `--text-sm: 0.9375rem` mismatch |
| `text-[15px]` | 2 | `15px` | `text-sm` (UI) or `text-base` (prose) | `14px` / `16px` | Eliminates arbitrary size |
| `text-base` / CSS `1rem` | 7 | `16px` | `text-base` | `16px` | Unchanged (`16px` primary prose & search input) |
| `text-[17px]` | 1 | `17px` | `text-base` (`16px`) or `text-lg` (`18px`) | `16px` / `18px` | Eliminates arbitrary size |
| `text-lg` | 4 | `18px` | `text-lg` | `18px` | Unchanged (`h3` / card titles) |
| `text-[18px]` | 2 | `18px` | `text-lg` | `18px` | Replaced by named scale token |
| `text-[19px]` | 2 | `19px` | `text-lg` | `18px` | Snapped to `18px` card heading |
| `text-[20px]` | 1 | `20px` | `text-xl` | `22px` | Snapped to `22px` section heading |
| `text-xl` | 12 | `20px` | `text-xl` | `22px` | Standardized section `h2` / `StatTile` figure |
| `text-2xl` | 24 | `24px` | `text-xl` (`22px` for `h2`) or `text-2xl` (`28px` for mobile `h1`) | `22px` / `28px` | Clear hierarchy separation |
| `text-3xl` | 6 | `30px` | `text-2xl` (`28px` phone `h1`) / `md:text-3xl` (`36px` desktop `h1`) | `28px` / `36px` | Responsive `h1` pair |
| `text-4xl` | 1 | `36px` | `text-3xl` | `36px` | Consolidated into 7-step ceiling |
| `text-[38px]` | 1 | `38px` | `text-3xl` | `36px` | Consolidated into 7-step ceiling |
| `text-[40px]` | 1 | `40px` | `text-3xl` | `36px` | Consolidated into 7-step ceiling |
| `text-[52px]` | 1 | `52px` | `text-3xl` | `36px` | Consolidated into 7-step ceiling (`VIS-09`) |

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
| `rounded-full` | 43 | `rounded-sm` (badges), `rounded-md` (chips/buttons), or SVG `<circle>` (chart points) | `4px` / `6px` | Enforces zero-pill discipline (`VIS-15`) |

---

## 17. Compliance Inventory Tracking (`docs/DAG_COMPLIANCE_INVENTORY.csv`)

When Step 2 migration starts, **three columns** SHALL be appended to `docs/DAG_COMPLIANCE_INVENTORY.csv` (preserving all existing `CL-SPEC-1` columns intact):

| Column Name | Allowed Values | Semantics |
|---|---|---|
| `visual_status` | `compliant`, `needs_fix`, `not_applicable` | `not_applicable` for non-visual server/pure-logic files that emit zero colors/classes/styles; `needs_fix` for any file with `CL-VIS-1` violations; `compliant` once both `[SCRIPT]` and `[REVIEW]` checks pass |
| `visual_reviewed` | `yes`, `no` | Set to `yes` ONLY after the file has been audited line-by-line against `CL-VIS-1` and verified in browser/tests |
| `visual_notes` | Plain text (CSV-escaped) | Concrete audit note citing tokens migrated, contrast verified, mobile layout checked, or why `not_applicable` |

### Completion Criteria for Step 2 (Visual Migration)
- **`VIS-40` `[SCRIPT]` — Zero Visual Gate Violations:** `npm run check` passes with all 8 visual checks active and zero allowlists.
- **`VIS-41` `[REVIEW]` — Zero Unreviewed CSV Rows:** `docs/DAG_COMPLIANCE_INVENTORY.csv` has zero `visual_status = needs_fix` and zero `visual_reviewed = no` rows.
- **`VIS-42` `[REVIEW]` — Multi-Viewport Proof:** Live browser verification at `390px`, `768px`, and `1280px` confirms 0px horizontal overflow, ≥ 4.5:1 text contrast on all chips/badges, readable stacked phone tables with zero mid-word breaks, collision-free charts with non-gradient scroll cue, orphan-free 5-tile stat grids, single-level cards, and max 1 primary button per view.
