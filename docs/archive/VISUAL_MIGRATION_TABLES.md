# Visual migration tables (archived)

> **Historical, 19 December 2026.** This was Section 16 of `docs/VISUAL_DESIGN_STANDARD.md`. It records how the colors, font sizes and corner radii in use before that standard were mapped to the design tokens. The migration is finished, and components now use the tokens. The counts and file names are from that date. Do not use this as a guide to the current design.

## Complete Hex Color Migration Table (All 122 Unique Hexes in `src/`)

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

## Font-Size Migration Table (19 Measured Size Usages)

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

## Complete Corner-Radius Migration Table (All 7 Measured Radii)

| Existing Class | Count | Target `CL-VIS-1` Class | Value | Usage |
|---|---:|---|---|---|
| `rounded-xs` | 22 | `rounded-sm` | `4px` | Inline status/count badges, code spans |
| `rounded-sm` | 10 | `rounded-sm` | `4px` | Inline status/count badges, code spans |
| `rounded` | 35 | `rounded-sm` (badges) or `rounded-md` (controls) | `4px` / `6px` | Eliminates bare `rounded` |
| `rounded-md` | 109 | `rounded-md` | `6px` | Buttons, inputs, selects, filter chips, alerts |
| `rounded-lg` | 39 | `rounded-lg` | `10px` | Cards, stat tiles, tables, chart frames, modals, drawers |
| `rounded-xl` | 39 | `rounded-lg` | `10px` | Consolidated into 3-radius ceiling (`VIS-14`) |
| `rounded-full` | 43 | `rounded-sm` (badges), `rounded-md` (chips/buttons), or SVG `<circle>` | `4px` / `6px` | Banned everywhere (`VIS-14`) |
