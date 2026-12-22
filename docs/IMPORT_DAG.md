# CivicLedger — Complete Import DAG Inventory

Generated automatically by `npx tsx scripts/generate-dag.ts`.

## Summary

| Metric | Value |
| --- | --- |
| Total source files scanned | **408** (342 app/script, 66 tests) |
| Total lines of code | **95,345** |
| Total internal edges | **2045** (1529 runtime/side-effect/dynamic, 516 type-only, 33 dynamic) |
| Runtime dependency cycles (SCC) | **0** |
| All-edge dependency cycles (incl. type-only) | **0** |
| CL-SPEC-1 layer violations (non-test) | **0** (0 runtime, 0 type-only) |
| Unresolved local specifiers | **0** |
| Files exceeding CL-SPEC-1 hard ceiling (>800 lines) | **0** |

## Layer-Level Dependency Matrix

```mermaid
flowchart TD
  L0_config["L0 config\n1 files · 36 lines"]
  L1_types["L1 types\n6 files · 1,441 lines"]
  L2_data["L2 data\n7 files · 2,605 lines"]
  L3_utils["L3 utils\n82 files · 21,543 lines"]
  L4_context["L4 context\n1 files · 37 lines"]
  L4_hooks["L4 hooks\n14 files · 3,530 lines"]
  L4_server_core["L4 server-core\n6 files · 1,119 lines"]
  L5_server_domain["L5 server-domain\n157 files · 35,564 lines"]
  L5_ui_components["L5 ui-components\n105 files · 20,059 lines"]
  L5_ui_styles["L5 ui-styles\n1 files · 247 lines"]
  L6_composition_root["L6 composition-root\n4 files · 543 lines"]
  L7_root_config["L7 root-config\n1 files · 17 lines"]
  L7_test_helper["L7 test-helper\n1 files · 105 lines"]
  L7_tooling_script["L7 tooling/script\n22 files · 8,499 lines"]
  L2_data -->|6| L1_types
  L3_utils -->|5| L0_config
  L3_utils -->|62| L1_types
  L3_utils -->|15| L2_data
  L3_utils -->|1| L5_server_domain
  L4_context -->|1| L1_types
  L4_hooks -->|17| L1_types
  L4_hooks -->|3| L2_data
  L4_hooks -->|37| L3_utils
  L4_hooks -->|1| L4_context
  L4_hooks -->|1| L5_ui_components
  L4_hooks -->|1| L7_test_helper
  L4_server_core -->|1| L0_config
  L4_server_core -->|1| L1_types
  L4_server_core -->|6| L3_utils
  L5_server_domain -->|4| L0_config
  L5_server_domain -->|219| L1_types
  L5_server_domain -->|39| L2_data
  L5_server_domain -->|286| L3_utils
  L5_server_domain -->|91| L4_server_core
  L5_ui_components -->|105| L1_types
  L5_ui_components -->|12| L2_data
  L5_ui_components -->|112| L3_utils
  L5_ui_components -->|2| L4_context
  L5_ui_components -->|21| L4_hooks
  L5_ui_components -->|9| L7_test_helper
  L6_composition_root -->|3| L1_types
  L6_composition_root -->|4| L3_utils
  L6_composition_root -->|1| L4_context
  L6_composition_root -->|2| L4_hooks
  L6_composition_root -->|3| L4_server_core
  L6_composition_root -->|9| L5_server_domain
  L6_composition_root -->|5| L5_ui_components
  L6_composition_root -->|1| L5_ui_styles
  L7_tooling_script -->|1| L0_config
  L7_tooling_script -->|5| L1_types
  L7_tooling_script -->|7| L2_data
  L7_tooling_script -->|10| L3_utils
  L7_tooling_script -->|3| L4_server_core
  L7_tooling_script -->|2| L5_server_domain
```

## Dependency Cycles (Tarjan SCC)

- **Runtime cycles:** None (strict DAG at runtime).

- **Additional type-only cycles:** None.

## CL-SPEC-1 Layer Violations (Non-Test)

None detected.

## Coupling Hotspots

### Top 15 Most-Imported Modules (Highest Fan-In)

| File | Layer | Lines | Imported By |
| --- | --- | ---: | ---: |
| `src/types/entities.ts` | L1 types | 440 | 172 |
| `src/types/navigation.ts` | L1 types | 181 | 102 |
| `src/utils/civicPrimitives.ts` | L3 utils | 287 | 98 |
| `src/types/visualizations.ts` | L1 types | 350 | 74 |
| `src/utils/displayNormalization.ts` | L3 utils | 318 | 55 |
| `src/utils/formatters.ts` | L3 utils | 311 | 48 |
| `src/server/logger.ts` | L4 server-core | 40 | 43 |
| `src/components/ui/Button.tsx` | L5 ui-components | 51 | 33 |
| `src/server/explorers/explorerCore.ts` | L5 server-domain | 364 | 33 |
| `src/types/graph.ts` | L1 types | 203 | 33 |
| `src/components/ui/Card.tsx` | L5 ui-components | 53 | 30 |
| `src/data/archetypeRegistry.ts` | L2 data | 424 | 30 |
| `src/utils/civicLabelFormatters.ts` | L3 utils | 355 | 28 |
| `src/types/catalog.ts` | L1 types | 216 | 27 |
| `src/utils/officialUrlComposer.ts` | L3 utils | 548 | 26 |

### Top 15 Highest Fan-Out Modules (Most Internal Imports)

| File | Layer | Lines | Internal Imports | External Packages |
| --- | --- | ---: | ---: | ---: |
| `src/server/explorers/canonicalExplorerRegistry.ts` | L5 server-domain | 262 | 32 | 0 |
| `src/server/dossiers/registry.ts` | L5 server-domain | 135 | 24 | 0 |
| `src/components/LiveArchetypeView.tsx` | L5 ui-components | 642 | 23 | 2 |
| `src/components/AppMainRouter.tsx` | L5 ui-components | 751 | 22 | 2 |
| `src/server/dossiers/dossierTransforms.test.ts` | L5 server-domain | 436 | 20 | 2 |
| `src/server/insights/extended/registry.ts` | L5 server-domain | 103 | 19 | 0 |
| `src/components/InsightDashboardView.tsx` | L5 ui-components | 365 | 18 | 1 |
| `src/server/dossiers/linkValidator.test.ts` | L5 server-domain | 752 | 18 | 2 |
| `src/components/archetype/DossierHeader.tsx` | L5 ui-components | 350 | 17 | 1 |
| `src/server/dossiers/archetypes/entityGraphDossier.ts` | L5 server-domain | 434 | 16 | 0 |
| `src/server/dossiers/batch1Dossiers.test.ts` | L5 server-domain | 267 | 16 | 2 |
| `src/server/graph/graphSearch.ts` | L5 server-domain | 797 | 16 | 0 |
| `src/App.tsx` | L6 composition-root | 385 | 15 | 1 |
| `src/components/blocks/DataTableBlock.tsx` | L5 ui-components | 315 | 15 | 2 |
| `src/components/blocks/UnifiedLiveExplorerBlock.tsx` | L5 ui-components | 304 | 15 | 2 |

## Zero-Importer Non-Test Files (Entry Points, Scripts & Potential Orphans)

- `index.html` (L6 composition-root, 48 lines)
- `scripts/audit-dag-csv.ts` (L7 tooling/script, 409 lines)
- `scripts/check-bundle.ts` (L7 tooling/script, 140 lines)
- `scripts/check-coverage.ts` (L7 tooling/script, 222 lines)
- `scripts/check-ia.ts` (L7 tooling/script, 603 lines)
- `scripts/check-schemas.ts` (L7 tooling/script, 445 lines)
- `scripts/check-search.ts` (L7 tooling/script, 344 lines)
- `scripts/check-ux.ts` (L7 tooling/script, 767 lines)
- `scripts/check-visual.ts` (L7 tooling/script, 483 lines)
- `scripts/generate-dag.ts` (L7 tooling/script, 234 lines)
- `scripts/precompute-trails.ts` (L7 tooling/script, 132 lines)
- `server.ts` (L6 composition-root, 104 lines)
- `src/components/topic/TopicBriefingOverview.tsx` (L5 ui-components, 136 lines)
- `vite.config.ts` (L7 root-config, 17 lines)

## Complete File-by-File Inventory

Legend: *(type)* = type-only import, *(dyn)* = dynamic `import()`, *(fx)* = side-effect import.

### `index.html`
- **Layer:** L6 composition-root · **Lines:** 48 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/main.tsx` *(fx)*
- **Imported by:** *(none)*

### `scripts/audit-dag-csv.ts`
- **Layer:** L7 tooling/script · **Lines:** 409 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `scripts/dagShared.ts`, `scripts/standardsScanners.ts`, `src/utils/civicPrimitives.ts`
- **Imports (external):** `node:fs`, `node:path`
- **Imported by:** *(none)*

### `scripts/check-bundle.ts`
- **Layer:** L7 tooling/script · **Lines:** 140 · **Fan-out:** 0 · **Fan-in:** 0
- **Imports (internal):** *(none)*
- **Imports (external):** `node:fs`, `node:path`, `node:zlib`
- **Imported by:** *(none)*

### `scripts/check-coverage.ts`
- **Layer:** L7 tooling/script · **Lines:** 222 · **Fan-out:** 7 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/server/core/parquetSlice.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/registry.ts`, `src/server/manifestService.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*
- **Imports (external):** `node:http`
- **Imported by:** *(none)*

### `scripts/check-ia.ts`
- **Layer:** L7 tooling/script · **Lines:** 603 · **Fan-out:** 5 · **Fan-in:** 0
- **Imports (internal):** `scripts/checkIaPart3.ts`, `scripts/checkUxServer.ts`, `src/data/dashboardCatalog.ts`, `src/data/dashboardDirectory.ts`, `src/types/entities.ts` *(type)*
- **Imports (external):** `node:fs`, `node:http`, `node:path`, `playwright`
- **Imported by:** *(none)*

### `scripts/check-schemas.ts`
- **Layer:** L7 tooling/script · **Lines:** 445 · **Fan-out:** 5 · **Fan-in:** 0
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/server/manifestService.ts`, `src/utils/ddkFetch.ts`, `src/utils/federationGraph.ts`, `src/utils/parquetRangeReader.ts`
- **Imports (external):** `hyparquet`, `node:fs`, `node:path`
- **Imported by:** *(none)*

### `scripts/check-search.ts`
- **Layer:** L7 tooling/script · **Lines:** 344 · **Fan-out:** 5 · **Fan-in:** 0
- **Imports (internal):** `scripts/checkUxServer.ts`, `src/data/dashboardDirectory.ts`, `src/types/entities.ts` *(type)*, `src/utils/searchIntelligence.ts`, `src/utils/searchMatching.ts`
- **Imports (external):** `node:http`
- **Imported by:** *(none)*

### `scripts/check-standards.test.ts`
- **Layer:** L7 tooling/script · **Lines:** 658 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `scripts/check-standards.ts`
- **Imports (external):** `node:assert/strict`, `node:fs`, `node:os`, `node:path`, `node:test`
- **Imported by:** *(none)*

### `scripts/check-standards.ts`
- **Layer:** L7 tooling/script · **Lines:** 306 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `scripts/coverageScanners.ts`, `scripts/dagShared.ts`, `scripts/standardsScanners.ts`, `scripts/uxScanners.ts`, `scripts/visualScanners.ts`
- **Imports (external):** `node:fs`, `node:path`, `node:url`
- **Imported by:** `scripts/check-standards.test.ts`

### `scripts/check-ux.ts`
- **Layer:** L7 tooling/script · **Lines:** 767 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `scripts/checkUxServer.ts`
- **Imports (external):** `node:fs`, `node:module`, `node:path`, `playwright`
- **Imported by:** *(none)*

### `scripts/check-visual.ts`
- **Layer:** L7 tooling/script · **Lines:** 483 · **Fan-out:** 4 · **Fan-in:** 0
- **Imports (internal):** `scripts/visualAuditBrowserScript.ts`, `scripts/visualScanners.ts`, `src/data/archetypeRegistry.ts`, `src/data/dashboardDirectory.ts`
- **Imports (external):** `node:fs`, `node:path`, `playwright`
- **Imported by:** *(none)*

### `scripts/checkIaPart3.ts`
- **Layer:** L7 tooling/script · **Lines:** 651 · **Fan-out:** 1 · **Fan-in:** 1
- **Imports (internal):** `src/utils/homepageFormatting.ts`
- **Imports (external):** `node:http`, `playwright`
- **Imported by:** `scripts/check-ia.ts`

### `scripts/checkUxServer.ts`
- **Layer:** L7 tooling/script · **Lines:** 251 · **Fan-out:** 0 · **Fan-in:** 3
- **Imports (internal):** *(none)*
- **Imports (external):** `node:child_process`, `node:fs`, `node:http`, `node:net`, `node:path`
- **Imported by:** `scripts/check-ia.ts`, `scripts/check-search.ts`, `scripts/check-ux.ts`

### `scripts/coverageScanners.ts`
- **Layer:** L7 tooling/script · **Lines:** 64 · **Fan-out:** 2 · **Fan-in:** 1
- **Imports (internal):** `scripts/dagShared.ts`, `scripts/standardsScanners.ts`
- **Imported by:** `scripts/check-standards.ts`

### `scripts/dagShared.ts`
- **Layer:** L7 tooling/script · **Lines:** 739 · **Fan-out:** 0 · **Fan-in:** 7
- **Imports (internal):** *(none)*
- **Imports (external):** `node:fs`, `node:path`
- **Imported by:** `scripts/audit-dag-csv.ts`, `scripts/check-standards.ts`, `scripts/coverageScanners.ts`, `scripts/generate-dag.ts`, `scripts/generate-data-coverage.ts`, `scripts/standardsScanners.ts`, `scripts/uxScanners.ts`

### `scripts/docs.test.ts`
- **Layer:** L7 tooling/script · **Lines:** 93 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `scripts/generate-data-coverage.ts`, `src/data/dashboardCatalog.ts`
- **Imports (external):** `node:assert/strict`, `node:fs`, `node:path`, `node:test`
- **Imported by:** *(none)*

### `scripts/generate-dag.ts`
- **Layer:** L7 tooling/script · **Lines:** 234 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `scripts/dagShared.ts`
- **Imports (external):** `node:fs`, `node:path`
- **Imported by:** *(none)*

### `scripts/generate-data-coverage.ts`
- **Layer:** L7 tooling/script · **Lines:** 113 · **Fan-out:** 1 · **Fan-in:** 1
- **Imports (internal):** `scripts/dagShared.ts`
- **Imports (external):** `node:fs`, `node:path`, `node:url`, `vite`
- **Imported by:** `scripts/docs.test.ts`

### `scripts/precompute-trails.ts`
- **Layer:** L7 tooling/script · **Lines:** 132 · **Fan-out:** 4 · **Fan-in:** 0
- **Imports (internal):** `src/types/catalog.ts` *(type)*, `src/utils/ddkFetch.ts`, `src/utils/federationGraph.ts`, `src/utils/precomputedTrails.ts`
- **Imports (external):** `node:child_process`, `node:fs`, `node:path`
- **Imported by:** *(none)*

### `scripts/standardsScanners.ts`
- **Layer:** L7 tooling/script · **Lines:** 793 · **Fan-out:** 1 · **Fan-in:** 5
- **Imports (internal):** `scripts/dagShared.ts`
- **Imports (external):** `node:fs`, `node:path`
- **Imported by:** `scripts/audit-dag-csv.ts`, `scripts/check-standards.ts`, `scripts/coverageScanners.ts`, `scripts/uxScanners.ts`, `scripts/visualScanners.ts` *(type)*

### `scripts/uxScanners.ts`
- **Layer:** L7 tooling/script · **Lines:** 125 · **Fan-out:** 2 · **Fan-in:** 1
- **Imports (internal):** `scripts/dagShared.ts`, `scripts/standardsScanners.ts`
- **Imported by:** `scripts/check-standards.ts`

### `scripts/visualAuditBrowserScript.ts`
- **Layer:** L7 tooling/script · **Lines:** 508 · **Fan-out:** 0 · **Fan-in:** 1
- **Imports (internal):** *(none)*
- **Imported by:** `scripts/check-visual.ts`

### `scripts/visualScanners.ts`
- **Layer:** L7 tooling/script · **Lines:** 419 · **Fan-out:** 1 · **Fan-in:** 2
- **Imports (internal):** `scripts/standardsScanners.ts` *(type)*
- **Imports (external):** `node:fs`, `node:path`
- **Imported by:** `scripts/check-standards.ts`, `scripts/check-visual.ts`

### `server.ts`
- **Layer:** L6 composition-root · **Lines:** 104 · **Fan-out:** 12 · **Fan-in:** 0
- **Imports (internal):** `src/server/activity/feedService.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/graphStore.ts`, `src/server/httpHelpers.ts`, `src/server/liveInsightsService.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/server/precomputedTrailsService.ts`, `src/server/routes/catalogRoutes.ts`, `src/server/routes/entityRoutes.ts`, `src/server/routes/graphRoutes.ts`, `src/server/routes/insightRoutes.ts`
- **Imports (external):** `dotenv/config`, `express`, `node:path`, `node:url`, `vite`
- **Imported by:** *(none)*

### `src/App.tsx`
- **Layer:** L6 composition-root · **Lines:** 385 · **Fan-out:** 15 · **Fan-in:** 1
- **Imports (internal):** `src/components/AppMainRouter.tsx`, `src/components/DdkEtlDrawer.tsx` *(dyn)*, `src/components/ErrorBoundary.tsx`, `src/components/Header.tsx`, `src/components/ui/ExternalLink.tsx`, `src/context/CivicNavigationContext.tsx`, `src/hooks/useCivicAppBootstrap.ts`, `src/hooks/useCivicRouter.ts`, `src/types/catalog.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/ddkBridge.ts`, `src/utils/destinationModel.ts`, `src/utils/downloadFile.ts`, `src/utils/precomputedTrails.ts`
- **Imports (external):** `react`
- **Imported by:** `src/main.tsx`

### `src/components/ActionDestination.tsx`
- **Layer:** L5 ui-components · **Lines:** 186 · **Fan-out:** 5 · **Fan-in:** 11
- **Imports (internal):** `src/components/ui/ExternalLink.tsx`, `src/context/CivicNavigationContext.tsx`, `src/types/navigation.ts` *(type)*, `src/utils/destinationModel.ts`, `src/utils/officialUrlComposer.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/archetype/DossierEmptyNotice.tsx`, `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/archetype/DossierHeader.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/blocks/table/DataTableCell.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`, `src/components/CivicLink.tsx`, `src/components/home/HomeActivityFeedSection.tsx`, `src/components/home/HomeActivityRow.tsx`, `src/components/home/HomeHeroSection.tsx`, `src/components/ui/CellSourceToggle.tsx`

### `src/components/ActivityPageView.tsx`
- **Layer:** L5 ui-components · **Lines:** 275 · **Fan-out:** 8 · **Fan-in:** 1
- **Imports (internal):** `src/components/home/HomeActivityRow.tsx`, `src/components/SearchBar.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Breadcrumb.tsx`, `src/components/ui/NextQuestions.tsx`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/homepageFormatting.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/AppMainRouter.tsx` *(dyn)*

### `src/components/AppMainRouter.tsx`
- **Layer:** L5 ui-components · **Lines:** 751 · **Fan-out:** 22 · **Fan-in:** 2
- **Imports (internal):** `src/components/ActivityPageView.tsx` *(dyn)*, `src/components/DashboardsIndexView.tsx` *(dyn)*, `src/components/InsightDashboardView.tsx` *(dyn)*, `src/components/LiveArchetypeView.tsx` *(dyn)*, `src/components/NotFoundView.tsx` *(dyn)*, `src/components/SearchBar.tsx`, `src/components/SearchHomeView.tsx`, `src/components/SearchResultsView.tsx`, `src/components/TopicLensView.tsx` *(dyn)*, `src/components/TopicsIndexView.tsx` *(dyn)*, `src/components/ui/AsyncState.tsx`, `src/components/ui/Breadcrumb.tsx`, `src/components/ui/NextQuestions.tsx`, `src/data/dashboardDirectory.ts`, `src/data/recordTypeLabels.ts`, `src/hooks/useCivicRouter.ts` *(type)*, `src/types/catalog.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/dashboardNextQuestions.ts`, `src/utils/dataTypeVisuals.ts`, `src/utils/destinationModel.ts` *(type)*
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/App.tsx`, `src/hooks/useCivicRouter.test.tsx`

### `src/components/archetype/DossierEmptyNotice.tsx`
- **Layer:** L5 ui-components · **Lines:** 65 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `src/components/ActionDestination.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ControlRow.tsx`, `src/data/recordTypeLabels.ts`, `src/types/entities.ts` *(type)*
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/LiveArchetypeView.tsx`

### `src/components/archetype/DossierEvidenceTable.tsx`
- **Layer:** L5 ui-components · **Lines:** 386 · **Fan-out:** 14 · **Fan-in:** 1
- **Imports (internal):** `src/components/ActionDestination.tsx`, `src/components/CivicLink.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/CellSourceToggle.tsx`, `src/components/ui/ControlRow.tsx`, `src/components/ui/ResponsiveDataTable.tsx`, `src/components/ui/TermDef.tsx`, `src/hooks/useMediaQuery.ts`, `src/hooks/useUrlWidgetParams.ts`, `src/types/visualizations.ts` *(type)*, `src/utils/coverageDisplay.ts`, `src/utils/homepageFormatting.ts`, `src/utils/officialUrlComposer.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/LiveArchetypeView.tsx`

### `src/components/archetype/DossierHeader.tsx`
- **Layer:** L5 ui-components · **Lines:** 350 · **Fan-out:** 17 · **Fan-in:** 1
- **Imports (internal):** `src/components/ActionDestination.tsx`, `src/components/CivicLink.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ControlRow.tsx`, `src/components/ui/ExternalLink.tsx`, `src/components/ui/Notice.tsx`, `src/components/ui/StaleDataBanner.tsx`, `src/components/ui/TermDef.tsx`, `src/data/archetypeRegistry.ts`, `src/data/recordTypeLabels.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/atAGlanceSummary.ts`, `src/utils/dataTypeVisuals.ts`, `src/utils/destinationModel.ts`, `src/utils/officialUrlComposer.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/LiveArchetypeView.tsx`

### `src/components/archetype/DossierLineageAndPaths.tsx`
- **Layer:** L5 ui-components · **Lines:** 156 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/StatusBadge.tsx`, `src/types/entities.ts` *(type)*, `src/utils/formatters.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/LiveArchetypeView.tsx`

### `src/components/archetype/DossierRelationshipGroupRow.tsx`
- **Layer:** L5 ui-components · **Lines:** 327 · **Fan-out:** 8 · **Fan-in:** 1
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/components/ui/ExternalLink.tsx`, `src/types/graph.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/displayNormalization.ts`, `src/utils/officialUrlComposer.ts`, `src/utils/relationshipGrouping.ts` *(type)*
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/archetype/DossierRelationshipsSection.tsx`

### `src/components/archetype/DossierRelationshipsSection.tsx`
- **Layer:** L5 ui-components · **Lines:** 398 · **Fan-out:** 12 · **Fan-in:** 1
- **Imports (internal):** `src/components/archetype/DossierRelationshipGroupRow.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ControlRow.tsx`, `src/components/ui/FilterChip.tsx`, `src/hooks/useArchetypeDossier.ts` *(type)*, `src/hooks/useMediaQuery.ts`, `src/types/entities.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/relationshipGrouping.ts` *(type)*
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/LiveArchetypeView.tsx`

### `src/components/archetype/DossierStatsStrip.tsx`
- **Layer:** L5 ui-components · **Lines:** 91 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/components/ui/StatGrid.tsx`, `src/components/ui/StatTile.tsx`, `src/types/entities.ts` *(type)*, `src/utils/destinationModel.ts`, `src/utils/homepageFormatting.ts`
- **Imported by:** `src/components/LiveArchetypeView.tsx`

### `src/components/blocks/CatalogTablesBlock.tsx`
- **Layer:** L5 ui-components · **Lines:** 83 · **Fan-out:** 7 · **Fan-in:** 1
- **Imports (internal):** `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ExternalLink.tsx`, `src/types/catalog.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/ddkBridge.ts`, `src/utils/homepageFormatting.ts`
- **Imported by:** `src/components/InsightDashboardView.tsx`

### `src/components/blocks/charts/BarLineComboChart.tsx`
- **Layer:** L5 ui-components · **Lines:** 418 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/components/ui/ChartFrame.tsx`, `src/context/CivicNavigationContext.tsx`, `src/types/visualizations.ts` *(type)*, `src/utils/comparisonChartGeometry.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/ComparisonChartBlock.tsx`

### `src/components/blocks/charts/BenchmarkBarChart.tsx`
- **Layer:** L5 ui-components · **Lines:** 191 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/components/ui/ChartFrame.tsx`, `src/types/visualizations.ts` *(type)*, `src/utils/comparisonChartGeometry.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/ComparisonChartBlock.tsx`

### `src/components/blocks/charts/HorizontalComparisonChart.tsx`
- **Layer:** L5 ui-components · **Lines:** 193 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/ChartFrame.tsx`, `src/types/visualizations.ts` *(type)*, `src/utils/chartMath.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/ComparisonChartBlock.tsx`

### `src/components/blocks/charts/PolarizationDumbbellChart.tsx`
- **Layer:** L5 ui-components · **Lines:** 228 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/components/ui/ChartFrame.tsx`, `src/types/visualizations.ts` *(type)*, `src/utils/chartMath.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/blocks/ComparisonChartBlock.tsx`

### `src/components/blocks/charts/StackedCompositionChart.tsx`
- **Layer:** L5 ui-components · **Lines:** 183 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/components/ui/ChartFrame.tsx`, `src/types/visualizations.ts` *(type)*, `src/utils/comparisonChartGeometry.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/ComparisonChartBlock.tsx`

### `src/components/blocks/ComparisonChartBlock.tsx`
- **Layer:** L5 ui-components · **Lines:** 154 · **Fan-out:** 10 · **Fan-in:** 1
- **Imports (internal):** `src/components/blocks/charts/BarLineComboChart.tsx`, `src/components/blocks/charts/BenchmarkBarChart.tsx`, `src/components/blocks/charts/HorizontalComparisonChart.tsx`, `src/components/blocks/charts/PolarizationDumbbellChart.tsx`, `src/components/blocks/charts/StackedCompositionChart.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/SectionHeader.tsx`, `src/types/visualizations.ts` *(type)*, `src/utils/homepageFormatting.ts`
- **Imported by:** `src/components/InsightDashboardView.tsx`

### `src/components/blocks/ConnectionTracerBlock.tsx`
- **Layer:** L5 ui-components · **Lines:** 255 · **Fan-out:** 8 · **Fan-in:** 2
- **Imports (internal):** `src/components/blocks/tracer/TracerCorridorsTab.tsx`, `src/components/blocks/tracer/TracerKeystonesTab.tsx`, `src/components/blocks/tracer/TracerPathTab.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/FilterChip.tsx`, `src/hooks/useConnectionTracer.ts`, `src/types/graph.ts` *(type)*, `src/types/navigation.ts` *(type)*
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/LiveArchetypeView.tsx`, `src/components/SearchResultsView.tsx` *(dyn)*

### `src/components/blocks/DashboardShell.tsx`
- **Layer:** L5 ui-components · **Lines:** 354 · **Fan-out:** 12 · **Fan-in:** 1
- **Imports (internal):** `src/components/SearchBar.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ControlRow.tsx`, `src/components/ui/StatGrid.tsx`, `src/components/ui/StatTile.tsx`, `src/components/ui/TermDef.tsx`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/destinationModel.ts`, `src/utils/homepageFormatting.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/InsightDashboardView.tsx`

### `src/components/blocks/DataTableBlock.tsx`
- **Layer:** L5 ui-components · **Lines:** 315 · **Fan-out:** 15 · **Fan-in:** 2
- **Imports (internal):** `src/components/ActionDestination.tsx`, `src/components/blocks/RecordList.tsx`, `src/components/blocks/table/DataTableCell.tsx`, `src/components/blocks/table/DataTableToolbar.tsx`, `src/components/blocks/TableVisualizers.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ResponsiveDataTable.tsx`, `src/components/ui/TermDef.tsx`, `src/hooks/useMediaQuery.ts`, `src/hooks/useUrlWidgetParams.ts`, `src/types/visualizations.ts` *(type)*, `src/utils/ddkBridge.ts`, `src/utils/downloadFile.ts`, `src/utils/homepageFormatting.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/InsightDashboardView.tsx`, `src/components/TopicLensView.tsx`

### `src/components/blocks/eo/EoDocumentBodySection.tsx`
- **Layer:** L5 ui-components · **Lines:** 230 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ControlRow.tsx`, `src/types/entities.ts` *(type)*, `src/utils/destinationModel.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/ExecutiveOrderDocumentBlock.tsx`

### `src/components/blocks/eo/EoReferencesSection.tsx`
- **Layer:** L5 ui-components · **Lines:** 207 · **Fan-out:** 7 · **Fan-in:** 1
- **Imports (internal):** `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ExternalLink.tsx`, `src/components/ui/StatusBadge.tsx`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/officialUrlComposer.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/ExecutiveOrderDocumentBlock.tsx`

### `src/components/blocks/ExecutiveOrderDocumentBlock.tsx`
- **Layer:** L5 ui-components · **Lines:** 51 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/components/blocks/eo/EoDocumentBodySection.tsx`, `src/components/blocks/eo/EoReferencesSection.tsx`, `src/components/ui/Notice.tsx`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*
- **Imported by:** `src/components/LiveArchetypeView.tsx`

### `src/components/blocks/explorer/ExplorerFilterBar.tsx`
- **Layer:** L5 ui-components · **Lines:** 220 · **Fan-out:** 10 · **Fan-in:** 1
- **Imports (internal):** `src/components/ui/Button.tsx`, `src/components/ui/ControlRow.tsx`, `src/components/ui/FilterChip.tsx`, `src/components/ui/StatusBadge.tsx`, `src/types/entities.ts` *(type)*, `src/utils/api.ts`, `src/utils/coverageDisplay.ts`, `src/utils/destinationModel.ts` *(type)*, `src/utils/downloadFile.ts`, `src/utils/formatters.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/UnifiedLiveExplorerBlock.tsx`

### `src/components/blocks/ProportionalBarBlock.tsx`
- **Layer:** L5 ui-components · **Lines:** 195 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ChartFrame.tsx`, `src/types/visualizations.ts` *(type)*, `src/utils/formatters.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/InsightDashboardView.tsx`

### `src/components/blocks/RecordList.tsx`
- **Layer:** L5 ui-components · **Lines:** 60 · **Fan-out:** 0 · **Fan-in:** 1
- **Imports (internal):** *(none)*
- **Imports (external):** `react`
- **Imported by:** `src/components/blocks/DataTableBlock.tsx`

### `src/components/blocks/ScorecardListBlock.tsx`
- **Layer:** L5 ui-components · **Lines:** 84 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/components/ui/Card.tsx`, `src/types/visualizations.ts` *(type)*
- **Imported by:** `src/components/InsightDashboardView.tsx`

### `src/components/blocks/table/DataTableCell.tsx`
- **Layer:** L5 ui-components · **Lines:** 205 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `src/components/ActionDestination.tsx`, `src/components/CivicLink.tsx`, `src/components/ui/CellSourceToggle.tsx`, `src/types/visualizations.ts` *(type)*, `src/utils/chartMath.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/components/blocks/DataTableBlock.tsx`

### `src/components/blocks/table/DataTableToolbar.tsx`
- **Layer:** L5 ui-components · **Lines:** 180 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/components/ui/Button.tsx`, `src/components/ui/ControlRow.tsx`, `src/types/visualizations.ts` *(type)*
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/blocks/DataTableBlock.tsx`

### `src/components/blocks/TableVisualizers.tsx`
- **Layer:** L5 ui-components · **Lines:** 90 · **Fan-out:** 8 · **Fan-in:** 1
- **Imports (internal):** `src/components/blocks/visualizers/BubbleScatterVisual.tsx`, `src/components/blocks/visualizers/CoverageGridVisual.tsx`, `src/components/blocks/visualizers/DumbbellVisual.tsx`, `src/components/blocks/visualizers/RangeBarVisual.tsx`, `src/components/blocks/visualizers/RankedBarVisual.tsx`, `src/components/blocks/visualizers/StackedSplitVisual.tsx`, `src/components/blocks/visualizers/ThresholdBarsVisual.tsx`, `src/types/visualizations.ts` *(type)*
- **Imported by:** `src/components/blocks/DataTableBlock.tsx`

### `src/components/blocks/tracer/TracerCorridorCard.tsx`
- **Layer:** L5 ui-components · **Lines:** 194 · **Fan-out:** 8 · **Fan-in:** 1
- **Imports (internal):** `src/components/blocks/tracer/TracerSharedConnectorCard.tsx`, `src/components/CivicLink.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/StatusBadge.tsx`, `src/hooks/useConnectionTracer.ts`, `src/utils/corridorGrouping.ts` *(type)*, `src/utils/displayNormalization.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/blocks/tracer/TracerCorridorsTab.tsx`

### `src/components/blocks/tracer/TracerCorridorsTab.tsx`
- **Layer:** L5 ui-components · **Lines:** 155 · **Fan-out:** 7 · **Fan-in:** 1
- **Imports (internal):** `src/components/blocks/tracer/TracerCorridorCard.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/FilterChip.tsx`, `src/types/graph.ts` *(type)*, `src/utils/corridorGrouping.ts` *(type)*
- **Imported by:** `src/components/blocks/ConnectionTracerBlock.tsx`

### `src/components/blocks/tracer/TracerKeystonesTab.tsx`
- **Layer:** L5 ui-components · **Lines:** 143 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/StatusBadge.tsx`, `src/hooks/useConnectionTracer.ts`, `src/types/graph.ts` *(type)*
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/blocks/ConnectionTracerBlock.tsx`

### `src/components/blocks/tracer/TracerNodeAutocomplete.tsx`
- **Layer:** L5 ui-components · **Lines:** 154 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/components/ui/ControlRow.tsx`, `src/types/graph.ts` *(type)*, `src/utils/multiCatalogClient.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/tracer/TracerPathTab.tsx`

### `src/components/blocks/tracer/TracerPathTab.tsx`
- **Layer:** L5 ui-components · **Lines:** 297 · **Fan-out:** 12 · **Fan-in:** 1
- **Imports (internal):** `src/components/blocks/tracer/TracerNodeAutocomplete.tsx`, `src/components/CivicLink.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ControlRow.tsx`, `src/components/ui/StatusBadge.tsx`, `src/hooks/useConnectionTracer.ts`, `src/types/graph.ts` *(type)*, `src/utils/formatters.ts`, `src/utils/graphKernel.ts`, `src/utils/multiCatalogClient.ts` *(type)*
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/ConnectionTracerBlock.tsx`

### `src/components/blocks/tracer/TracerSharedConnectorCard.tsx`
- **Layer:** L5 ui-components · **Lines:** 213 · **Fan-out:** 7 · **Fan-in:** 1
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/StatusBadge.tsx`, `src/hooks/useConnectionTracer.ts`, `src/utils/corridorGrouping.ts`, `src/utils/displayNormalization.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/tracer/TracerCorridorCard.tsx`

### `src/components/blocks/UnifiedLiveExplorerBlock.tsx`
- **Layer:** L5 ui-components · **Lines:** 304 · **Fan-out:** 15 · **Fan-in:** 1
- **Imports (internal):** `src/components/ActionDestination.tsx`, `src/components/blocks/explorer/ExplorerFilterBar.tsx`, `src/components/CivicLink.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/CellSourceToggle.tsx`, `src/components/ui/ControlRow.tsx`, `src/components/ui/ResponsiveDataTable.tsx`, `src/components/ui/TermDef.tsx`, `src/hooks/useLiveExplorer.ts`, `src/types/visualizations.ts` *(type)*, `src/utils/destinationModel.ts` *(type)*, `src/utils/homepageFormatting.ts`, `src/utils/officialUrlComposer.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/InsightDashboardView.tsx`

### `src/components/blocks/visualizers/BubbleScatterVisual.tsx`
- **Layer:** L5 ui-components · **Lines:** 374 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/components/ui/ChartFrame.tsx`, `src/types/visualizations.ts` *(type)*, `src/utils/tableVisualizerGeometry.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/blocks/TableVisualizers.tsx`

### `src/components/blocks/visualizers/CoverageGridVisual.tsx`
- **Layer:** L5 ui-components · **Lines:** 80 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/components/ui/Card.tsx`, `src/types/visualizations.ts` *(type)*
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/blocks/TableVisualizers.tsx`

### `src/components/blocks/visualizers/DumbbellVisual.tsx`
- **Layer:** L5 ui-components · **Lines:** 290 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/components/ui/ChartFrame.tsx`, `src/types/visualizations.ts` *(type)*, `src/utils/chartMath.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/TableVisualizers.tsx`

### `src/components/blocks/visualizers/RangeBarVisual.tsx`
- **Layer:** L5 ui-components · **Lines:** 250 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/components/ui/ChartFrame.tsx`, `src/types/visualizations.ts` *(type)*, `src/utils/chartMath.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/blocks/TableVisualizers.tsx`

### `src/components/blocks/visualizers/RankedBarVisual.tsx`
- **Layer:** L5 ui-components · **Lines:** 172 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/components/ui/ChartFrame.tsx`, `src/types/visualizations.ts` *(type)*
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/TableVisualizers.tsx`

### `src/components/blocks/visualizers/StackedSplitVisual.tsx`
- **Layer:** L5 ui-components · **Lines:** 199 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/components/ui/ChartFrame.tsx`, `src/types/visualizations.ts` *(type)*
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/TableVisualizers.tsx`

### `src/components/blocks/visualizers/ThresholdBarsVisual.tsx`
- **Layer:** L5 ui-components · **Lines:** 257 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/components/ui/ChartFrame.tsx`, `src/types/visualizations.ts` *(type)*, `src/utils/tableVisualizerGeometry.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/TableVisualizers.tsx`

### `src/components/BuildWithAiDialog.tsx`
- **Layer:** L5 ui-components · **Lines:** 148 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/components/dialog/BuildWithAiPromptControls.tsx`, `src/components/Modal.tsx`, `src/types/catalog.ts` *(type)*, `src/utils/aiPromptBuilder.ts`, `src/utils/clipboard.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/SearchHomeView.tsx` *(dyn)*

### `src/components/CivicLink.tsx`
- **Layer:** L5 ui-components · **Lines:** 62 · **Fan-out:** 3 · **Fan-in:** 23
- **Imports (internal):** `src/components/ActionDestination.tsx`, `src/types/navigation.ts` *(type)*, `src/utils/entityLinkResolver.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/archetype/DossierHeader.tsx`, `src/components/archetype/DossierLineageAndPaths.tsx`, `src/components/archetype/DossierRelationshipGroupRow.tsx`, `src/components/blocks/charts/BenchmarkBarChart.tsx`, `src/components/blocks/charts/HorizontalComparisonChart.tsx`, `src/components/blocks/charts/PolarizationDumbbellChart.tsx`, `src/components/blocks/charts/StackedCompositionChart.tsx`, `src/components/blocks/ProportionalBarBlock.tsx`, `src/components/blocks/ScorecardListBlock.tsx`, `src/components/blocks/table/DataTableCell.tsx`, `src/components/blocks/tracer/TracerCorridorCard.tsx`, `src/components/blocks/tracer/TracerKeystonesTab.tsx`, `src/components/blocks/tracer/TracerPathTab.tsx`, `src/components/blocks/tracer/TracerSharedConnectorCard.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`, `src/components/blocks/visualizers/BubbleScatterVisual.tsx`, `src/components/blocks/visualizers/CoverageGridVisual.tsx`, `src/components/blocks/visualizers/DumbbellVisual.tsx`, `src/components/blocks/visualizers/RangeBarVisual.tsx`, `src/components/blocks/visualizers/RankedBarVisual.tsx`, `src/components/blocks/visualizers/StackedSplitVisual.tsx`, `src/components/blocks/visualizers/ThresholdBarsVisual.tsx`

### `src/components/DashboardsIndexView.tsx`
- **Layer:** L5 ui-components · **Lines:** 230 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `src/components/SearchBar.tsx`, `src/components/ui/Breadcrumb.tsx`, `src/components/ui/NextQuestions.tsx`, `src/data/dashboardCatalog.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/AppMainRouter.tsx` *(dyn)*

### `src/components/DdkEtlDrawer.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 131 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/components/DdkEtlDrawer.tsx` *(dyn)*, `src/test/domSetup.ts`
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/DdkEtlDrawer.tsx`
- **Layer:** L5 ui-components · **Lines:** 225 · **Fan-out:** 11 · **Fan-in:** 2
- **Imports (internal):** `src/components/drawer/DrawerCatalogLinksBar.tsx`, `src/components/drawer/DrawerOutputPanel.tsx`, `src/components/drawer/DrawerTablesAndJoinsPanel.tsx`, `src/components/drawer/DrawerTrailsPanel.tsx`, `src/components/Modal.tsx`, `src/components/ui/ExternalLink.tsx`, `src/components/ui/FilterChip.tsx`, `src/hooks/useDdkDrawerState.ts`, `src/types/catalog.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/ddkBridge.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `src/App.tsx` *(dyn)*, `src/components/DdkEtlDrawer.test.tsx` *(dyn)*

### `src/components/dialog/BuildWithAiPromptControls.tsx`
- **Layer:** L5 ui-components · **Lines:** 199 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ControlRow.tsx`, `src/components/ui/ExternalLink.tsx`, `src/components/ui/FilterChip.tsx`, `src/utils/aiPromptBuilder.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/BuildWithAiDialog.tsx`

### `src/components/drawer/DrawerCatalogLinksBar.tsx`
- **Layer:** L5 ui-components · **Lines:** 85 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/components/ui/Button.tsx`, `src/components/ui/ControlRow.tsx`, `src/components/ui/ExternalLink.tsx`, `src/types/catalog.ts` *(type)*, `src/utils/drawerSnippetBuilder.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/DdkEtlDrawer.tsx`

### `src/components/drawer/DrawerOutputPanel.tsx`
- **Layer:** L5 ui-components · **Lines:** 279 · **Fan-out:** 10 · **Fan-in:** 1
- **Imports (internal):** `src/components/ui/AsyncState.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/CopyButton.tsx`, `src/components/ui/FilterChip.tsx`, `src/hooks/useDdkDrawerState.ts` *(type)*, `src/types/catalog.ts` *(type)*, `src/utils/displayNormalization.ts`, `src/utils/downloadFile.ts`, `src/utils/drawerSnippetBuilder.ts`, `src/utils/homepageFormatting.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/DdkEtlDrawer.tsx`

### `src/components/drawer/DrawerTablesAndJoinsPanel.tsx`
- **Layer:** L5 ui-components · **Lines:** 145 · **Fan-out:** 8 · **Fan-in:** 1
- **Imports (internal):** `src/components/ui/Card.tsx`, `src/components/ui/FilterChip.tsx`, `src/types/catalog.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/drawerSnippetBuilder.ts`, `src/utils/federationGraph.ts`, `src/utils/formatters.ts`, `src/utils/homepageFormatting.ts`
- **Imported by:** `src/components/DdkEtlDrawer.tsx`

### `src/components/drawer/DrawerTrailsPanel.tsx`
- **Layer:** L5 ui-components · **Lines:** 164 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/FilterChip.tsx`, `src/types/catalog.ts` *(type)*, `src/utils/drawerSnippetBuilder.ts`, `src/utils/homepageFormatting.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/DdkEtlDrawer.tsx`

### `src/components/ErrorBoundary.tsx`
- **Layer:** L5 ui-components · **Lines:** 66 · **Fan-out:** 1 · **Fan-in:** 1
- **Imports (internal):** `src/components/ui/AsyncState.tsx`
- **Imports (external):** `react`
- **Imported by:** `src/App.tsx`

### `src/components/Header.tsx`
- **Layer:** L5 ui-components · **Lines:** 162 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/components/ui/ExternalLink.tsx`, `src/utils/ddkBridge.ts`, `src/utils/destinationModel.ts`
- **Imported by:** `src/App.tsx`

### `src/components/home/HomeActivityFeedSection.tsx`
- **Layer:** L5 ui-components · **Lines:** 270 · **Fan-out:** 11 · **Fan-in:** 1
- **Imports (internal):** `src/components/ActionDestination.tsx`, `src/components/home/HomeActivityRow.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/ControlRow.tsx`, `src/components/ui/FilterChip.tsx`, `src/components/ui/TermDef.tsx`, `src/data/dashboardDirectory.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/homepageFormatting.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/SearchHomeView.tsx`

### `src/components/home/HomeActivityRow.tsx`
- **Layer:** L5 ui-components · **Lines:** 178 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `src/components/ActionDestination.tsx`, `src/components/ui/TermDef.tsx`, `src/data/dashboardDirectory.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/homepageFormatting.ts`
- **Imported by:** `src/components/ActivityPageView.tsx`, `src/components/home/HomeActivityFeedSection.tsx`

### `src/components/home/HomeCatalogAccessStrip.tsx`
- **Layer:** L5 ui-components · **Lines:** 129 · **Fan-out:** 7 · **Fan-in:** 1
- **Imports (internal):** `src/components/ui/Card.tsx`, `src/components/ui/ControlRow.tsx`, `src/components/ui/CopyButton.tsx`, `src/components/ui/ExternalLink.tsx`, `src/types/catalog.ts` *(type)*, `src/utils/ddkBridge.ts`, `src/utils/formatters.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/SearchHomeView.tsx`

### `src/components/home/HomeDashboardCard.tsx`
- **Layer:** L5 ui-components · **Lines:** 71 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/types/entities.ts` *(type)*, `src/utils/dataTypeVisuals.ts`, `src/utils/destinationModel.ts`, `src/utils/homepageFormatting.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/home/HomeDashboardsSection.tsx`

### `src/components/home/HomeDashboardsSection.tsx`
- **Layer:** L5 ui-components · **Lines:** 365 · **Fan-out:** 11 · **Fan-in:** 1
- **Imports (internal):** `src/components/home/HomeDashboardCard.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/ControlRow.tsx`, `src/components/ui/ExternalLink.tsx`, `src/components/ui/FilterChip.tsx`, `src/components/ui/Notice.tsx`, `src/data/dashboardCatalog.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/aiPromptBuilder.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/SearchHomeView.tsx`

### `src/components/home/HomeHeroSection.tsx`
- **Layer:** L5 ui-components · **Lines:** 184 · **Fan-out:** 7 · **Fan-in:** 1
- **Imports (internal):** `src/components/ActionDestination.tsx`, `src/components/SearchBar.tsx`, `src/components/ui/TermDef.tsx`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/dataTypeVisuals.ts`, `src/utils/destinationModel.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/SearchHomeView.tsx`

### `src/components/home/HomeTopicsSection.tsx`
- **Layer:** L5 ui-components · **Lines:** 98 · **Fan-out:** 1 · **Fan-in:** 1
- **Imports (internal):** `src/types/entities.ts` *(type)*
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/SearchHomeView.tsx`

### `src/components/InsightDashboardView.tsx`
- **Layer:** L5 ui-components · **Lines:** 365 · **Fan-out:** 18 · **Fan-in:** 1
- **Imports (internal):** `src/components/blocks/CatalogTablesBlock.tsx`, `src/components/blocks/ComparisonChartBlock.tsx`, `src/components/blocks/DashboardShell.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/blocks/ProportionalBarBlock.tsx`, `src/components/blocks/ScorecardListBlock.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/TermDef.tsx`, `src/data/dashboardDirectory.ts`, `src/types/catalog.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/atAGlanceSummary.ts`, `src/utils/destinationModel.ts`, `src/utils/downloadFile.ts`, `src/utils/formatters.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/AppMainRouter.tsx` *(dyn)*

### `src/components/LiveArchetypeView.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 214 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/components/LiveArchetypeView.tsx` *(dyn)*, `src/test/domSetup.ts`, `src/types/entities.ts` *(type)*
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/LiveArchetypeView.tsx`
- **Layer:** L5 ui-components · **Lines:** 642 · **Fan-out:** 23 · **Fan-in:** 2
- **Imports (internal):** `src/components/archetype/DossierEmptyNotice.tsx`, `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/archetype/DossierHeader.tsx`, `src/components/archetype/DossierLineageAndPaths.tsx`, `src/components/archetype/DossierRelationshipsSection.tsx`, `src/components/archetype/DossierStatsStrip.tsx`, `src/components/blocks/ConnectionTracerBlock.tsx`, `src/components/blocks/ExecutiveOrderDocumentBlock.tsx`, `src/components/NotFoundView.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/NextQuestions.tsx`, `src/components/ui/TermDef.tsx`, `src/data/recordTypeLabels.ts`, `src/hooks/useArchetypeDossier.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/atAGlanceSummary.ts`, `src/utils/dataTypeVisuals.ts`, `src/utils/destinationModel.ts`, `src/utils/dossierAppearsIn.ts`, `src/utils/recordNextQuestions.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/AppMainRouter.tsx` *(dyn)*, `src/components/LiveArchetypeView.test.tsx` *(dyn)*

### `src/components/Modal.tsx`
- **Layer:** L5 ui-components · **Lines:** 42 · **Fan-out:** 0 · **Fan-in:** 2
- **Imports (internal):** *(none)*
- **Imports (external):** `react`
- **Imported by:** `src/components/BuildWithAiDialog.tsx`, `src/components/DdkEtlDrawer.tsx`

### `src/components/NotFoundView.tsx`
- **Layer:** L5 ui-components · **Lines:** 131 · **Fan-out:** 7 · **Fan-in:** 3
- **Imports (internal):** `src/components/SearchBar.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Breadcrumb.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/NextQuestions.tsx`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/AppMainRouter.tsx` *(dyn)*, `src/components/LiveArchetypeView.tsx`, `src/components/TopicLensView.tsx`

### `src/components/search/SearchDashboardsSection.tsx`
- **Layer:** L5 ui-components · **Lines:** 114 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/types/entities.ts` *(type)*, `src/utils/dataTypeVisuals.ts`, `src/utils/destinationModel.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/SearchResultsView.tsx`

### `src/components/search/SearchDirectoryMatchesSection.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 85 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/components/search/SearchDirectoryMatchesSection.tsx` *(dyn)*, `src/test/domSetup.ts`, `src/types/entities.ts` *(type)*
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/search/SearchDirectoryMatchesSection.tsx`
- **Layer:** L5 ui-components · **Lines:** 509 · **Fan-out:** 9 · **Fan-in:** 2
- **Imports (internal):** `src/components/ui/Button.tsx`, `src/components/ui/ExternalLink.tsx`, `src/components/ui/FilterChip.tsx`, `src/components/ui/StatusBadge.tsx`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/dataTypeVisuals.ts`, `src/utils/destinationModel.ts`, `src/utils/searchIntelligence.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/search/SearchDirectoryMatchesSection.test.tsx` *(dyn)*, `src/components/SearchResultsView.tsx`

### `src/components/search/SearchSuggestionRow.tsx`
- **Layer:** L5 ui-components · **Lines:** 138 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/hooks/useSearchBarState.ts` *(type)*, `src/utils/dataTypeVisuals.ts`, `src/utils/destinationModel.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/SearchBar.tsx`

### `src/components/SearchBar.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 179 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/components/SearchBar.tsx` *(dyn)*, `src/test/domSetup.ts`, `src/types/entities.ts` *(type)*
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`, `react`
- **Imported by:** *(none)*

### `src/components/SearchBar.tsx`
- **Layer:** L5 ui-components · **Lines:** 252 · **Fan-out:** 6 · **Fan-in:** 10
- **Imports (internal):** `src/components/search/SearchSuggestionRow.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Button.tsx`, `src/hooks/useSearchBarState.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/ActivityPageView.tsx`, `src/components/AppMainRouter.tsx`, `src/components/blocks/DashboardShell.tsx`, `src/components/DashboardsIndexView.tsx`, `src/components/home/HomeHeroSection.tsx`, `src/components/NotFoundView.tsx`, `src/components/SearchBar.test.tsx` *(dyn)*, `src/components/SearchResultsView.tsx`, `src/components/TopicLensView.tsx`, `src/components/TopicsIndexView.tsx`

### `src/components/SearchHomeView.tsx`
- **Layer:** L5 ui-components · **Lines:** 189 · **Fan-out:** 11 · **Fan-in:** 1
- **Imports (internal):** `src/components/BuildWithAiDialog.tsx` *(dyn)*, `src/components/home/HomeActivityFeedSection.tsx`, `src/components/home/HomeCatalogAccessStrip.tsx`, `src/components/home/HomeDashboardsSection.tsx`, `src/components/home/HomeHeroSection.tsx`, `src/components/home/HomeTopicsSection.tsx`, `src/components/ui/NextQuestions.tsx`, `src/components/ui/TermDef.tsx`, `src/types/catalog.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*
- **Imports (external):** `react`
- **Imported by:** `src/components/AppMainRouter.tsx`

### `src/components/SearchResultsView.tsx`
- **Layer:** L5 ui-components · **Lines:** 404 · **Fan-out:** 14 · **Fan-in:** 1
- **Imports (internal):** `src/components/blocks/ConnectionTracerBlock.tsx` *(dyn)*, `src/components/search/SearchDashboardsSection.tsx`, `src/components/search/SearchDirectoryMatchesSection.tsx`, `src/components/SearchBar.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Breadcrumb.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/NextQuestions.tsx`, `src/components/ui/Notice.tsx`, `src/components/ui/TermDef.tsx`, `src/hooks/useSearchResults.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/AppMainRouter.tsx`

### `src/components/topic/TopicBriefingOverview.tsx`
- **Layer:** L5 ui-components · **Lines:** 136 · **Fan-out:** 5 · **Fan-in:** 0
- **Imports (internal):** `src/components/ui/Card.tsx`, `src/components/ui/TermDef.tsx`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/destinationModel.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** *(none)*

### `src/components/TopicLensView.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 181 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/components/TopicLensView.tsx` *(dyn)*, `src/test/domSetup.ts`, `src/types/entities.ts` *(type)*
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/TopicLensView.tsx`
- **Layer:** L5 ui-components · **Lines:** 557 · **Fan-out:** 11 · **Fan-in:** 2
- **Imports (internal):** `src/components/blocks/DataTableBlock.tsx`, `src/components/NotFoundView.tsx`, `src/components/SearchBar.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Breadcrumb.tsx`, `src/components/ui/NextQuestions.tsx`, `src/components/ui/ShowTheData.tsx`, `src/hooks/useTopicBriefing.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/formatters.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/AppMainRouter.tsx` *(dyn)*, `src/components/TopicLensView.test.tsx` *(dyn)*

### `src/components/TopicsIndexView.tsx`
- **Layer:** L5 ui-components · **Lines:** 377 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `src/components/SearchBar.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Breadcrumb.tsx`, `src/components/ui/NextQuestions.tsx`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/AppMainRouter.tsx` *(dyn)*

### `src/components/ui/AsyncState.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 127 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/components/ui/AsyncState.tsx`, `src/test/domSetup.ts`
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/ui/AsyncState.tsx`
- **Layer:** L5 ui-components · **Lines:** 252 · **Fan-out:** 6 · **Fan-in:** 18
- **Imports (internal):** `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ExternalLink.tsx`, `src/components/ui/LoadingSkeleton.tsx`, `src/components/ui/Notice.tsx`, `src/utils/userSafeError.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/ActivityPageView.tsx`, `src/components/AppMainRouter.tsx`, `src/components/archetype/DossierRelationshipsSection.tsx`, `src/components/blocks/tracer/TracerCorridorsTab.tsx`, `src/components/blocks/tracer/TracerKeystonesTab.tsx`, `src/components/blocks/tracer/TracerPathTab.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`, `src/components/drawer/DrawerOutputPanel.tsx`, `src/components/ErrorBoundary.tsx`, `src/components/home/HomeActivityFeedSection.tsx`, `src/components/home/HomeDashboardsSection.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/NotFoundView.tsx`, `src/components/SearchBar.tsx`, `src/components/SearchResultsView.tsx`, `src/components/TopicLensView.tsx`, `src/components/TopicsIndexView.tsx`, `src/components/ui/AsyncState.test.tsx`

### `src/components/ui/Breadcrumb.tsx`
- **Layer:** L5 ui-components · **Lines:** 63 · **Fan-out:** 1 · **Fan-in:** 7
- **Imports (internal):** `src/utils/destinationModel.ts`
- **Imported by:** `src/components/ActivityPageView.tsx`, `src/components/AppMainRouter.tsx`, `src/components/DashboardsIndexView.tsx`, `src/components/NotFoundView.tsx`, `src/components/SearchResultsView.tsx`, `src/components/TopicLensView.tsx`, `src/components/TopicsIndexView.tsx`

### `src/components/ui/Button.tsx`
- **Layer:** L5 ui-components · **Lines:** 51 · **Fan-out:** 0 · **Fan-in:** 33
- **Imports (internal):** *(none)*
- **Imports (external):** `react`
- **Imported by:** `src/components/archetype/DossierEmptyNotice.tsx`, `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/archetype/DossierHeader.tsx`, `src/components/archetype/DossierRelationshipsSection.tsx`, `src/components/blocks/CatalogTablesBlock.tsx`, `src/components/blocks/charts/HorizontalComparisonChart.tsx`, `src/components/blocks/ComparisonChartBlock.tsx`, `src/components/blocks/DashboardShell.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/blocks/eo/EoDocumentBodySection.tsx`, `src/components/blocks/eo/EoReferencesSection.tsx`, `src/components/blocks/explorer/ExplorerFilterBar.tsx`, `src/components/blocks/table/DataTableToolbar.tsx`, `src/components/blocks/tracer/TracerCorridorCard.tsx`, `src/components/blocks/tracer/TracerCorridorsTab.tsx`, `src/components/blocks/tracer/TracerPathTab.tsx`, `src/components/blocks/tracer/TracerSharedConnectorCard.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`, `src/components/dialog/BuildWithAiPromptControls.tsx`, `src/components/drawer/DrawerCatalogLinksBar.tsx`, `src/components/drawer/DrawerOutputPanel.tsx`, `src/components/drawer/DrawerTrailsPanel.tsx`, `src/components/home/HomeActivityFeedSection.tsx`, `src/components/home/HomeDashboardsSection.tsx`, `src/components/InsightDashboardView.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/NotFoundView.tsx`, `src/components/search/SearchDirectoryMatchesSection.tsx`, `src/components/SearchBar.tsx`, `src/components/SearchResultsView.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/ChartFrame.tsx`, `src/components/ui/StaleDataBanner.tsx`

### `src/components/ui/Card.tsx`
- **Layer:** L5 ui-components · **Lines:** 53 · **Fan-out:** 0 · **Fan-in:** 30
- **Imports (internal):** *(none)*
- **Imports (external):** `react`
- **Imported by:** `src/components/archetype/DossierEmptyNotice.tsx`, `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/archetype/DossierHeader.tsx`, `src/components/archetype/DossierLineageAndPaths.tsx`, `src/components/archetype/DossierRelationshipsSection.tsx`, `src/components/blocks/CatalogTablesBlock.tsx`, `src/components/blocks/ComparisonChartBlock.tsx`, `src/components/blocks/ConnectionTracerBlock.tsx`, `src/components/blocks/DashboardShell.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/blocks/eo/EoDocumentBodySection.tsx`, `src/components/blocks/eo/EoReferencesSection.tsx`, `src/components/blocks/ProportionalBarBlock.tsx`, `src/components/blocks/ScorecardListBlock.tsx`, `src/components/blocks/tracer/TracerCorridorCard.tsx`, `src/components/blocks/tracer/TracerCorridorsTab.tsx`, `src/components/blocks/tracer/TracerKeystonesTab.tsx`, `src/components/blocks/tracer/TracerPathTab.tsx`, `src/components/blocks/tracer/TracerSharedConnectorCard.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`, `src/components/blocks/visualizers/CoverageGridVisual.tsx`, `src/components/dialog/BuildWithAiPromptControls.tsx`, `src/components/drawer/DrawerTablesAndJoinsPanel.tsx`, `src/components/drawer/DrawerTrailsPanel.tsx`, `src/components/home/HomeCatalogAccessStrip.tsx`, `src/components/InsightDashboardView.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/SearchResultsView.tsx`, `src/components/topic/TopicBriefingOverview.tsx`, `src/components/ui/AsyncState.tsx`

### `src/components/ui/CellSourceToggle.tsx`
- **Layer:** L5 ui-components · **Lines:** 70 · **Fan-out:** 1 · **Fan-in:** 3
- **Imports (internal):** `src/components/ActionDestination.tsx`
- **Imports (external):** `react`
- **Imported by:** `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/blocks/table/DataTableCell.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`

### `src/components/ui/ChartFrame.tsx`
- **Layer:** L5 ui-components · **Lines:** 245 · **Fan-out:** 1 · **Fan-in:** 12
- **Imports (internal):** `src/components/ui/Button.tsx`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/charts/BarLineComboChart.tsx`, `src/components/blocks/charts/BenchmarkBarChart.tsx`, `src/components/blocks/charts/HorizontalComparisonChart.tsx`, `src/components/blocks/charts/PolarizationDumbbellChart.tsx`, `src/components/blocks/charts/StackedCompositionChart.tsx`, `src/components/blocks/ProportionalBarBlock.tsx`, `src/components/blocks/visualizers/BubbleScatterVisual.tsx`, `src/components/blocks/visualizers/DumbbellVisual.tsx`, `src/components/blocks/visualizers/RangeBarVisual.tsx`, `src/components/blocks/visualizers/RankedBarVisual.tsx`, `src/components/blocks/visualizers/StackedSplitVisual.tsx`, `src/components/blocks/visualizers/ThresholdBarsVisual.tsx`

### `src/components/ui/ControlRow.tsx`
- **Layer:** L5 ui-components · **Lines:** 56 · **Fan-out:** 0 · **Fan-in:** 16
- **Imports (internal):** *(none)*
- **Imports (external):** `react`
- **Imported by:** `src/components/archetype/DossierEmptyNotice.tsx`, `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/archetype/DossierHeader.tsx`, `src/components/archetype/DossierRelationshipsSection.tsx`, `src/components/blocks/DashboardShell.tsx`, `src/components/blocks/eo/EoDocumentBodySection.tsx`, `src/components/blocks/explorer/ExplorerFilterBar.tsx`, `src/components/blocks/table/DataTableToolbar.tsx`, `src/components/blocks/tracer/TracerNodeAutocomplete.tsx`, `src/components/blocks/tracer/TracerPathTab.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`, `src/components/dialog/BuildWithAiPromptControls.tsx`, `src/components/drawer/DrawerCatalogLinksBar.tsx`, `src/components/home/HomeActivityFeedSection.tsx`, `src/components/home/HomeCatalogAccessStrip.tsx`, `src/components/home/HomeDashboardsSection.tsx`

### `src/components/ui/CopyButton.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 104 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/components/ui/CopyButton.tsx` *(dyn)*, `src/test/domSetup.ts`
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/ui/CopyButton.tsx`
- **Layer:** L5 ui-components · **Lines:** 104 · **Fan-out:** 1 · **Fan-in:** 3
- **Imports (internal):** `src/utils/clipboard.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/drawer/DrawerOutputPanel.tsx`, `src/components/home/HomeCatalogAccessStrip.tsx`, `src/components/ui/CopyButton.test.tsx` *(dyn)*

### `src/components/ui/ExternalLink.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 43 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/components/ui/ExternalLink.tsx`, `src/test/domSetup.ts`
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/ui/ExternalLink.tsx`
- **Layer:** L5 ui-components · **Lines:** 102 · **Fan-out:** 1 · **Fan-in:** 15
- **Imports (internal):** `src/utils/civicPrimitives.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/App.tsx`, `src/components/ActionDestination.tsx`, `src/components/archetype/DossierHeader.tsx`, `src/components/archetype/DossierRelationshipGroupRow.tsx`, `src/components/blocks/CatalogTablesBlock.tsx`, `src/components/blocks/eo/EoReferencesSection.tsx`, `src/components/DdkEtlDrawer.tsx`, `src/components/dialog/BuildWithAiPromptControls.tsx`, `src/components/drawer/DrawerCatalogLinksBar.tsx`, `src/components/Header.tsx`, `src/components/home/HomeCatalogAccessStrip.tsx`, `src/components/home/HomeDashboardsSection.tsx`, `src/components/search/SearchDirectoryMatchesSection.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/ExternalLink.test.tsx`

### `src/components/ui/FilterChip.tsx`
- **Layer:** L5 ui-components · **Lines:** 71 · **Fan-out:** 0 · **Fan-in:** 12
- **Imports (internal):** *(none)*
- **Imports (external):** `react`
- **Imported by:** `src/components/archetype/DossierRelationshipsSection.tsx`, `src/components/blocks/ConnectionTracerBlock.tsx`, `src/components/blocks/explorer/ExplorerFilterBar.tsx`, `src/components/blocks/tracer/TracerCorridorsTab.tsx`, `src/components/DdkEtlDrawer.tsx`, `src/components/dialog/BuildWithAiPromptControls.tsx`, `src/components/drawer/DrawerOutputPanel.tsx`, `src/components/drawer/DrawerTablesAndJoinsPanel.tsx`, `src/components/drawer/DrawerTrailsPanel.tsx`, `src/components/home/HomeActivityFeedSection.tsx`, `src/components/home/HomeDashboardsSection.tsx`, `src/components/search/SearchDirectoryMatchesSection.tsx`

### `src/components/ui/LoadingSkeleton.tsx`
- **Layer:** L5 ui-components · **Lines:** 96 · **Fan-out:** 0 · **Fan-in:** 1
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/ui/AsyncState.tsx`

### `src/components/ui/NextQuestions.tsx`
- **Layer:** L5 ui-components · **Lines:** 65 · **Fan-out:** 1 · **Fan-in:** 9
- **Imports (internal):** `src/types/entities.ts` *(type)*
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/ActivityPageView.tsx`, `src/components/AppMainRouter.tsx`, `src/components/DashboardsIndexView.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/NotFoundView.tsx`, `src/components/SearchHomeView.tsx`, `src/components/SearchResultsView.tsx`, `src/components/TopicLensView.tsx`, `src/components/TopicsIndexView.tsx`

### `src/components/ui/Notice.tsx`
- **Layer:** L5 ui-components · **Lines:** 54 · **Fan-out:** 1 · **Fan-in:** 6
- **Imports (internal):** `src/components/ui/StatusBadge.tsx` *(type)*
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/archetype/DossierHeader.tsx`, `src/components/blocks/ExecutiveOrderDocumentBlock.tsx`, `src/components/home/HomeDashboardsSection.tsx`, `src/components/SearchResultsView.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/StaleDataBanner.tsx`

### `src/components/ui/ResponsiveDataTable.tsx`
- **Layer:** L5 ui-components · **Lines:** 213 · **Fan-out:** 2 · **Fan-in:** 3
- **Imports (internal):** `src/components/ui/TermDef.tsx`, `src/hooks/useMediaQuery.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`

### `src/components/ui/SectionHeader.tsx`
- **Layer:** L5 ui-components · **Lines:** 60 · **Fan-out:** 1 · **Fan-in:** 1
- **Imports (internal):** `src/components/ui/TermDef.tsx`
- **Imports (external):** `react`
- **Imported by:** `src/components/blocks/ComparisonChartBlock.tsx`

### `src/components/ui/ShowTheData.tsx`
- **Layer:** L5 ui-components · **Lines:** 55 · **Fan-out:** 0 · **Fan-in:** 1
- **Imports (internal):** *(none)*
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/TopicLensView.tsx`

### `src/components/ui/StaleDataBanner.tsx`
- **Layer:** L5 ui-components · **Lines:** 56 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/components/ui/Button.tsx`, `src/components/ui/Notice.tsx`, `src/utils/civicPrimitives.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/archetype/DossierHeader.tsx`

### `src/components/ui/StatGrid.tsx`
- **Layer:** L5 ui-components · **Lines:** 65 · **Fan-out:** 0 · **Fan-in:** 2
- **Imports (internal):** *(none)*
- **Imports (external):** `react`
- **Imported by:** `src/components/archetype/DossierStatsStrip.tsx`, `src/components/blocks/DashboardShell.tsx`

### `src/components/ui/StatTile.tsx`
- **Layer:** L5 ui-components · **Lines:** 134 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `src/components/ui/TermDef.tsx`, `src/types/coverage.ts` *(type)*, `src/utils/coverageDisplay.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/archetype/DossierStatsStrip.tsx`, `src/components/blocks/DashboardShell.tsx`

### `src/components/ui/StatusBadge.tsx`
- **Layer:** L5 ui-components · **Lines:** 38 · **Fan-out:** 0 · **Fan-in:** 9
- **Imports (internal):** *(none)*
- **Imports (external):** `react`
- **Imported by:** `src/components/archetype/DossierLineageAndPaths.tsx`, `src/components/blocks/eo/EoReferencesSection.tsx`, `src/components/blocks/explorer/ExplorerFilterBar.tsx`, `src/components/blocks/tracer/TracerCorridorCard.tsx`, `src/components/blocks/tracer/TracerKeystonesTab.tsx`, `src/components/blocks/tracer/TracerPathTab.tsx`, `src/components/blocks/tracer/TracerSharedConnectorCard.tsx`, `src/components/search/SearchDirectoryMatchesSection.tsx`, `src/components/ui/Notice.tsx` *(type)*

### `src/components/ui/TermDef.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 60 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/components/ui/TermDef.tsx`, `src/test/domSetup.ts`
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/ui/TermDef.tsx`
- **Layer:** L5 ui-components · **Lines:** 153 · **Fan-out:** 1 · **Fan-in:** 17
- **Imports (internal):** `src/data/glossaryTerms.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/archetype/DossierHeader.tsx`, `src/components/blocks/DashboardShell.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`, `src/components/home/HomeActivityFeedSection.tsx`, `src/components/home/HomeActivityRow.tsx`, `src/components/home/HomeHeroSection.tsx`, `src/components/InsightDashboardView.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/SearchHomeView.tsx`, `src/components/SearchResultsView.tsx`, `src/components/topic/TopicBriefingOverview.tsx`, `src/components/ui/ResponsiveDataTable.tsx`, `src/components/ui/SectionHeader.tsx`, `src/components/ui/StatTile.tsx`, `src/components/ui/TermDef.test.tsx`

### `src/config/catalogUrls.ts`
- **Layer:** L0 config · **Lines:** 36 · **Fan-out:** 0 · **Fan-in:** 11
- **Imports (internal):** *(none)*
- **Imported by:** `scripts/check-schemas.ts`, `src/server/crsTopicData.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/eoArchive.ts`, `src/server/graph/graphStore.ts`, `src/server/manifestService.ts`, `src/utils/aiPromptBuilder.ts`, `src/utils/ddkBridge.ts`, `src/utils/ddkFetch.ts`, `src/utils/federationGraph.ts`, `src/utils/precomputedTrails.ts`

### `src/context/CivicNavigationContext.tsx`
- **Layer:** L4 context · **Lines:** 37 · **Fan-out:** 1 · **Fan-in:** 4
- **Imports (internal):** `src/types/navigation.ts` *(type)*
- **Imports (external):** `react`
- **Imported by:** `src/App.tsx`, `src/components/ActionDestination.tsx`, `src/components/blocks/charts/BarLineComboChart.tsx`, `src/hooks/useCivicRouter.ts` *(type)*

### `src/data/archetypeRegistry.ts`
- **Layer:** L2 data · **Lines:** 424 · **Fan-out:** 1 · **Fan-in:** 30
- **Imports (internal):** `src/types/navigation.ts` *(type)*
- **Imported by:** `scripts/check-coverage.ts`, `scripts/check-visual.ts`, `src/components/archetype/DossierHeader.tsx`, `src/server/dossiers/archetypes/billDiffDossier.ts` *(type)*, `src/server/dossiers/archetypes/courtCaseDossier.ts` *(type)*, `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/archetypes/entityGraphResolver.ts` *(type)*, `src/server/dossiers/archetypes/executiveOrderDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalJudgeDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalRuleDossier.ts` *(type)*, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts` *(type)*, `src/server/dossiers/archetypes/healthcareProviderDossier.ts` *(type)*, `src/server/dossiers/archetypes/hearingVideoDossier.ts` *(type)*, `src/server/dossiers/archetypes/hospitalResearchDossier.ts` *(type)*, `src/server/dossiers/archetypes/memberOfCongressDossier.ts` *(type)*, `src/server/dossiers/archetypes/nonprofit527Dossier.ts` *(type)*, `src/server/dossiers/archetypes/pacCommitteeDossier.ts` *(type)*, `src/server/dossiers/archetypes/placeDistrictDossier.ts` *(type)*, `src/server/dossiers/archetypes/popularActDossier.ts` *(type)*, `src/server/dossiers/batch1Dossiers.test.ts`, `src/server/dossiers/dossierContext.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts` *(type)*, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/linkValidator.test.ts`, `src/server/dossiers/registry.ts`, `src/server/liveDataReadiness.test.ts`, `src/server/routes/catalogRoutes.ts`, `src/server/routes/entityRoutes.ts`, `src/utils/atAGlanceSummary.test.ts`, `src/utils/graphKernel.test.ts`

### `src/data/dashboardCatalog.ts`
- **Layer:** L2 data · **Lines:** 420 · **Fan-out:** 0 · **Fan-in:** 13
- **Imports (internal):** *(none)*
- **Imported by:** `scripts/check-ia.ts`, `scripts/docs.test.ts`, `src/components/DashboardsIndexView.tsx`, `src/components/home/HomeDashboardsSection.tsx`, `src/data/dashboardDirectory.ts`, `src/server/crsTopicService.ts`, `src/server/dossiers/linkValidator.test.ts`, `src/server/insights/mergedInsights.ts`, `src/server/liveInsightsService.ts`, `src/utils/atAGlanceSummary.ts`, `src/utils/dashboardNextQuestions.ts`, `src/utils/dashboardUx.test.ts`, `src/utils/dossierAppearsIn.ts`

### `src/data/dashboardDirectory.ts`
- **Layer:** L2 data · **Lines:** 736 · **Fan-out:** 3 · **Fan-in:** 24
- **Imports (internal):** `src/data/dashboardCatalog.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*
- **Imported by:** `scripts/check-ia.ts`, `scripts/check-search.ts`, `scripts/check-visual.ts`, `src/components/AppMainRouter.tsx`, `src/components/home/HomeActivityFeedSection.tsx`, `src/components/home/HomeActivityRow.tsx`, `src/components/InsightDashboardView.tsx`, `src/data/expandedInsightsRegistry.ts`, `src/hooks/useCivicAppBootstrap.ts`, `src/hooks/useCivicRouter.test.tsx`, `src/hooks/useCivicRouter.ts`, `src/server/discovery.test.ts`, `src/server/dossiers/linkValidator.test.ts`, `src/server/explorers/explorerService.ts`, `src/server/explorers/explorerTransforms.test.ts`, `src/server/insightBuilders.test.ts`, `src/server/insights/extended/extendedTransforms.test.ts`, `src/server/liveDataReadiness.test.ts`, `src/server/liveInsightsService.ts`, `src/utils/atAGlanceSummary.test.ts`, `src/utils/dashboardUx.test.ts`, `src/utils/downloadFile.ts`, `src/utils/graphKernel.test.ts`, `src/utils/homepageFormatting.ts`

### `src/data/expandedInsightsRegistry.ts`
- **Layer:** L2 data · **Lines:** 122 · **Fan-out:** 2 · **Fan-in:** 2
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/types/visualizations.ts` *(type)*
- **Imported by:** `src/server/insights/expanded/registry.ts`, `src/utils/graphKernel.test.ts`

### `src/data/glossaryTerms.ts`
- **Layer:** L2 data · **Lines:** 375 · **Fan-out:** 0 · **Fan-in:** 1
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/ui/TermDef.tsx`

### `src/data/recordTypeLabels.ts`
- **Layer:** L2 data · **Lines:** 59 · **Fan-out:** 1 · **Fan-in:** 6
- **Imports (internal):** `src/types/navigation.ts` *(type)*
- **Imported by:** `src/components/AppMainRouter.tsx`, `src/components/archetype/DossierEmptyNotice.tsx`, `src/components/archetype/DossierHeader.tsx`, `src/components/LiveArchetypeView.tsx`, `src/utils/atAGlanceSummary.test.ts`, `src/utils/profileAtAGlance.ts`

### `src/data/searchAliases.ts`
- **Layer:** L2 data · **Lines:** 469 · **Fan-out:** 1 · **Fan-in:** 2
- **Imports (internal):** `src/types/navigation.ts` *(type)*
- **Imported by:** `src/server/dossiers/batch1Dossiers.test.ts`, `src/utils/searchIntelligence.ts`

### `src/hooks/useArchetypeDossier.ts`
- **Layer:** L4 hooks · **Lines:** 342 · **Fan-out:** 10 · **Fan-in:** 2
- **Imports (internal):** `src/hooks/useSlowLoading.ts`, `src/types/entities.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/dataTypeVisuals.ts`, `src/utils/destinationModel.ts` *(type)*, `src/utils/formatters.ts`, `src/utils/multiCatalogClient.ts`, `src/utils/relationshipGrouping.ts`, `src/utils/userSafeError.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/archetype/DossierRelationshipsSection.tsx` *(type)*, `src/components/LiveArchetypeView.tsx`

### `src/hooks/useCivicAppBootstrap.ts`
- **Layer:** L4 hooks · **Lines:** 308 · **Fan-out:** 8 · **Fan-in:** 1
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/hooks/useSlowLoading.ts`, `src/types/catalog.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/utils/ddkBridge.ts`, `src/utils/liveInsightsClient.ts`, `src/utils/multiCatalogClient.ts`, `src/utils/userSafeError.ts`
- **Imports (external):** `react`
- **Imported by:** `src/App.tsx`

### `src/hooks/useCivicRouter.test.tsx`
- **Layer:** L4 hooks · **Lines:** 426 · **Fan-out:** 5 · **Fan-in:** 0
- **Imports (internal):** `src/components/AppMainRouter.tsx`, `src/data/dashboardDirectory.ts`, `src/hooks/useCivicRouter.ts`, `src/test/domSetup.ts`, `src/types/entities.ts` *(type)*
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`, `react`
- **Imported by:** *(none)*

### `src/hooks/useCivicRouter.ts`
- **Layer:** L4 hooks · **Lines:** 665 · **Fan-out:** 7 · **Fan-in:** 3
- **Imports (internal):** `src/context/CivicNavigationContext.tsx` *(type)*, `src/data/dashboardDirectory.ts`, `src/hooks/useUrlWidgetParams.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/dataTypeVisuals.ts`, `src/utils/destinationModel.ts`
- **Imports (external):** `react`
- **Imported by:** `src/App.tsx`, `src/components/AppMainRouter.tsx` *(type)*, `src/hooks/useCivicRouter.test.tsx`

### `src/hooks/useConnectionTracer.ts`
- **Layer:** L4 hooks · **Lines:** 333 · **Fan-out:** 7 · **Fan-in:** 5
- **Imports (internal):** `src/hooks/useSlowLoading.ts`, `src/hooks/useUrlWidgetParams.ts`, `src/types/graph.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/corridorGrouping.ts`, `src/utils/multiCatalogClient.ts`, `src/utils/userSafeError.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/blocks/ConnectionTracerBlock.tsx`, `src/components/blocks/tracer/TracerCorridorCard.tsx`, `src/components/blocks/tracer/TracerKeystonesTab.tsx`, `src/components/blocks/tracer/TracerPathTab.tsx`, `src/components/blocks/tracer/TracerSharedConnectorCard.tsx`

### `src/hooks/useDdkDrawerState.ts`
- **Layer:** L4 hooks · **Lines:** 285 · **Fan-out:** 8 · **Fan-in:** 2
- **Imports (internal):** `src/hooks/useSlowLoading.ts`, `src/types/catalog.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/api.ts`, `src/utils/ddkBridge.ts`, `src/utils/drawerSnippetBuilder.ts`, `src/utils/federationGraph.ts`, `src/utils/userSafeError.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/DdkEtlDrawer.tsx`, `src/components/drawer/DrawerOutputPanel.tsx` *(type)*

### `src/hooks/useLiveExplorer.ts`
- **Layer:** L4 hooks · **Lines:** 146 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/hooks/useSlowLoading.ts`, `src/types/entities.ts` *(type)*, `src/utils/destinationModel.ts` *(type)*, `src/utils/multiCatalogClient.ts`, `src/utils/userSafeError.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/blocks/UnifiedLiveExplorerBlock.tsx`

### `src/hooks/useMediaQuery.ts`
- **Layer:** L4 hooks · **Lines:** 31 · **Fan-out:** 0 · **Fan-in:** 4
- **Imports (internal):** *(none)*
- **Imports (external):** `react`
- **Imported by:** `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/archetype/DossierRelationshipsSection.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/ui/ResponsiveDataTable.tsx`

### `src/hooks/useSearchBarState.ts`
- **Layer:** L4 hooks · **Lines:** 395 · **Fan-out:** 8 · **Fan-in:** 2
- **Imports (internal):** `src/hooks/useSlowLoading.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/multiCatalogClient.ts`, `src/utils/resolver.ts`, `src/utils/searchIntelligence.ts`, `src/utils/searchMatching.ts`, `src/utils/userSafeError.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/search/SearchSuggestionRow.tsx` *(type)*, `src/components/SearchBar.tsx`

### `src/hooks/useSearchResults.ts`
- **Layer:** L4 hooks · **Lines:** 360 · **Fan-out:** 9 · **Fan-in:** 1
- **Imports (internal):** `src/hooks/useSlowLoading.ts`, `src/types/entities.ts` *(type)*, `src/utils/formatters.ts`, `src/utils/multiCatalogClient.ts`, `src/utils/resolver.ts`, `src/utils/searchIntelligence.ts`, `src/utils/searchMatching.ts`, `src/utils/ttlCache.ts`, `src/utils/userSafeError.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/SearchResultsView.tsx`

### `src/hooks/useSlowLoading.ts`
- **Layer:** L4 hooks · **Lines:** 27 · **Fan-out:** 0 · **Fan-in:** 8
- **Imports (internal):** *(none)*
- **Imports (external):** `react`
- **Imported by:** `src/hooks/useArchetypeDossier.ts`, `src/hooks/useCivicAppBootstrap.ts`, `src/hooks/useConnectionTracer.ts`, `src/hooks/useDdkDrawerState.ts`, `src/hooks/useLiveExplorer.ts`, `src/hooks/useSearchBarState.ts`, `src/hooks/useSearchResults.ts`, `src/hooks/useTopicBriefing.ts`

### `src/hooks/useTopicBriefing.ts`
- **Layer:** L4 hooks · **Lines:** 60 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/hooks/useSlowLoading.ts`, `src/types/entities.ts` *(type)*, `src/utils/multiCatalogClient.ts`, `src/utils/userSafeError.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/TopicLensView.tsx`

### `src/hooks/useUrlWidgetParams.test.ts`
- **Layer:** L4 hooks · **Lines:** 39 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/hooks/useUrlWidgetParams.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/hooks/useUrlWidgetParams.ts`
- **Layer:** L4 hooks · **Lines:** 113 · **Fan-out:** 0 · **Fan-in:** 5
- **Imports (internal):** *(none)*
- **Imports (external):** `react`
- **Imported by:** `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/hooks/useCivicRouter.ts`, `src/hooks/useConnectionTracer.ts`, `src/hooks/useUrlWidgetParams.test.ts`

### `src/index.css`
- **Layer:** L5 ui-styles · **Lines:** 247 · **Fan-out:** 0 · **Fan-in:** 1
- **Imports (internal):** *(none)*
- **Imports (external):** `tailwindcss`
- **Imported by:** `src/main.tsx` *(fx)*

### `src/main.tsx`
- **Layer:** L6 composition-root · **Lines:** 6 · **Fan-out:** 2 · **Fan-in:** 1
- **Imports (internal):** `src/App.tsx`, `src/index.css` *(fx)*
- **Imports (external):** `react-dom/client`
- **Imported by:** `index.html` *(fx)*

### `src/server/activity/activityHelpers.ts`
- **Layer:** L5 server-domain · **Lines:** 166 · **Fan-out:** 2 · **Fan-in:** 14
- **Imports (internal):** `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/feedService.ts`, `src/server/activity/registry.ts` *(type)*, `src/server/activity/streams/committeeReportsStream.ts`, `src/server/activity/streams/courtDocketsStream.ts`, `src/server/activity/streams/executiveOrdersStream.ts`, `src/server/activity/streams/faraPrincipalsStream.ts`, `src/server/activity/streams/fccStream.ts`, `src/server/activity/streams/fecMattersStream.ts`, `src/server/activity/streams/gaoRecommendationsStream.ts`, `src/server/activity/streams/oiraStream.ts`, `src/server/activity/streams/policyStatementsStream.ts`, `src/server/activity/streams/scdbCasesStream.ts`, `src/server/activity/streams/senateDisclosuresStream.ts`

### `src/server/activity/activityTransforms.test.ts`
- **Layer:** L5 server-domain · **Lines:** 250 · **Fan-out:** 11 · **Fan-in:** 0
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/server/activity/registry.ts`, `src/server/activity/streams/committeeReportsStream.ts`, `src/server/activity/streams/executiveOrdersStream.ts`, `src/server/activity/streams/fccStream.ts`, `src/server/activity/streams/fecMattersStream.ts`, `src/server/activity/streams/gaoRecommendationsStream.ts`, `src/server/activity/streams/oiraStream.ts`, `src/server/activity/streams/policyStatementsStream.ts`, `src/server/fecMatters.ts`, `src/types/entities.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/activity/feedService.ts`
- **Layer:** L5 server-domain · **Lines:** 111 · **Fan-out:** 9 · **Fan-in:** 2
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/server/activity/registry.ts`, `src/server/core/parquetSlice.ts`, `src/server/dossiers/linkValidator.ts`, `src/server/graph/graphStore.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/types/entities.ts` *(type)*, `src/utils/ttlCache.ts`
- **Imported by:** `server.ts`, `src/server/routes/insightRoutes.ts`

### `src/server/activity/registry.ts`
- **Layer:** L5 server-domain · **Lines:** 51 · **Fan-out:** 12 · **Fan-in:** 2
- **Imports (internal):** `src/server/activity/activityHelpers.ts` *(type)*, `src/server/activity/streams/committeeReportsStream.ts`, `src/server/activity/streams/courtDocketsStream.ts`, `src/server/activity/streams/executiveOrdersStream.ts`, `src/server/activity/streams/faraPrincipalsStream.ts`, `src/server/activity/streams/fccStream.ts`, `src/server/activity/streams/fecMattersStream.ts`, `src/server/activity/streams/gaoRecommendationsStream.ts`, `src/server/activity/streams/oiraStream.ts`, `src/server/activity/streams/policyStatementsStream.ts`, `src/server/activity/streams/scdbCasesStream.ts`, `src/server/activity/streams/senateDisclosuresStream.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/feedService.ts`

### `src/server/activity/streams/committeeReportsStream.ts`
- **Layer:** L5 server-domain · **Lines:** 71 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/server/committeeReports.ts`, `src/types/entities.ts` *(type)*
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/registry.ts`

### `src/server/activity/streams/courtDocketsStream.ts`
- **Layer:** L5 server-domain · **Lines:** 80 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/activity/registry.ts`

### `src/server/activity/streams/executiveOrdersStream.ts`
- **Layer:** L5 server-domain · **Lines:** 89 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/registry.ts`

### `src/server/activity/streams/faraPrincipalsStream.ts`
- **Layer:** L5 server-domain · **Lines:** 78 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/activity/registry.ts`

### `src/server/activity/streams/fccStream.ts`
- **Layer:** L5 server-domain · **Lines:** 108 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/server/core/fccFilings.ts`, `src/types/entities.ts` *(type)*, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/registry.ts`

### `src/server/activity/streams/fecMattersStream.ts`
- **Layer:** L5 server-domain · **Lines:** 89 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/server/fecMatters.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/registry.ts`

### `src/server/activity/streams/gaoRecommendationsStream.ts`
- **Layer:** L5 server-domain · **Lines:** 82 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/registry.ts`

### `src/server/activity/streams/oiraStream.ts`
- **Layer:** L5 server-domain · **Lines:** 87 · **Fan-out:** 4 · **Fan-in:** 3
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/server/dashboardSources.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/registry.ts`, `src/server/dossiers/batch1Dossiers.test.ts` *(dyn)*

### `src/server/activity/streams/policyStatementsStream.ts`
- **Layer:** L5 server-domain · **Lines:** 86 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/registry.ts`

### `src/server/activity/streams/scdbCasesStream.ts`
- **Layer:** L5 server-domain · **Lines:** 81 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/activity/registry.ts`

### `src/server/activity/streams/senateDisclosuresStream.ts`
- **Layer:** L5 server-domain · **Lines:** 88 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/activity/registry.ts`

### `src/server/catalogPreviewService.ts`
- **Layer:** L5 server-domain · **Lines:** 125 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/server/logger.ts`, `src/server/manifestService.ts`, `src/types/catalog.ts` *(type)*, `src/utils/displayNormalization.ts`, `src/utils/ttlCache.ts`
- **Imports (external):** `hyparquet`, `hyparquet-compressors`
- **Imported by:** `src/server/httpHelpers.test.ts`, `src/server/routes/catalogRoutes.ts`

### `src/server/committeeReports.ts`
- **Layer:** L5 server-domain · **Lines:** 37 · **Fan-out:** 1 · **Fan-in:** 3
- **Imports (internal):** `src/utils/homepageFormatting.ts`
- **Imported by:** `src/server/activity/streams/committeeReportsStream.ts`, `src/server/dashboardMeasures.test.ts`, `src/server/insights/extended/officeSpending.ts`

### `src/server/core/fccFilings.ts`
- **Layer:** L4 server-core · **Lines:** 73 · **Fan-out:** 1 · **Fan-in:** 3
- **Imports (internal):** `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/activity/streams/fccStream.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/insights/extended/telecomIndependent.ts`

### `src/server/core/parquetSlice.test.ts`
- **Layer:** L4 server-core · **Lines:** 75 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/server/core/parquetSlice.ts`
- **Imports (external):** `node:assert/strict`, `node:fs`, `node:test`
- **Imported by:** *(none)*

### `src/server/core/parquetSlice.ts`
- **Layer:** L4 server-core · **Lines:** 542 · **Fan-out:** 3 · **Fan-in:** 20
- **Imports (internal):** `src/types/coverage.ts` *(type)*, `src/utils/parquetRangeReader.ts`, `src/utils/ttlCache.ts`
- **Imports (external):** `hyparquet`, `hyparquet-compressors`
- **Imported by:** `scripts/check-coverage.ts`, `src/server/activity/feedService.ts`, `src/server/core/parquetSlice.test.ts`, `src/server/crsTopicData.ts`, `src/server/dashboardMeasures.test.ts`, `src/server/dossiers/archetypes/atlasConceptDossier.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/archetypes/healthcareProviderDossier.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/explorers/datasets/moneyInfluenceExplorer.ts`, `src/server/explorers/explorerCore.ts`, `src/server/extendedSearchService.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/insights/extended/corporateDistress.ts`, `src/server/insights/extended/extendedHelpers.ts` *(type)*, `src/server/insights/extended/providerIntegrity.ts`, `src/server/insights/extended/registry.ts`

### `src/server/crsTopicData.ts`
- **Layer:** L5 server-domain · **Lines:** 649 · **Fan-out:** 7 · **Fan-in:** 1
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/server/core/parquetSlice.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/utils/civicPrimitives.ts`, `src/utils/topicSlug.ts`, `src/utils/ttlCache.ts`
- **Imports (external):** `hyparquet`, `hyparquet-compressors`
- **Imported by:** `src/server/crsTopicService.ts`

### `src/server/crsTopicService.ts`
- **Layer:** L5 server-domain · **Lines:** 786 · **Fan-out:** 12 · **Fan-in:** 1
- **Imports (internal):** `src/data/dashboardCatalog.ts`, `src/server/crsTopicData.ts`, `src/server/graph/graphStore.ts`, `src/server/manifestService.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/federalAgencyMatching.ts`, `src/utils/formatters.ts`, `src/utils/topicSlug.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `src/server/topicBriefingService.ts`

### `src/server/dashboardMeasures.test.ts`
- **Layer:** L5 server-domain · **Lines:** 51 · **Fan-out:** 4 · **Fan-in:** 0
- **Imports (internal):** `src/server/committeeReports.ts`, `src/server/core/parquetSlice.ts`, `src/server/fecMatters.ts`, `src/server/insights/extended/extendedHelpers.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dashboardSources.ts`
- **Layer:** L5 server-domain · **Lines:** 95 · **Fan-out:** 2 · **Fan-in:** 25
- **Imports (internal):** `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*
- **Imported by:** `src/server/activity/streams/oiraStream.ts`, `src/server/discovery.test.ts`, `src/server/graph/graphQueries.ts`, `src/server/insights/core/coreTypes.ts` *(type)*, `src/server/insights/core/revolvingDoorInsight.ts`, `src/server/insights/core/rulemakingInsight.ts`, `src/server/insights/expanded/agencyLineageExpandedInsight.ts`, `src/server/insights/expanded/catalogIntegrityExpandedInsight.ts`, `src/server/insights/expanded/corporateShadowExpandedInsight.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts`, `src/server/insights/expanded/hearingIntelligenceExpandedInsight.ts`, `src/server/insights/expanded/jfcCoalitionsExpandedInsight.ts`, `src/server/insights/expanded/ownershipInterlocksExpandedInsight.ts`, `src/server/insights/expanded/popularActChurnExpandedInsight.ts`, `src/server/insights/expanded/preFlaggedConflictsExpandedInsight.ts`, `src/server/insights/expanded/registry.ts`, `src/server/insights/expanded/topicAtlasExpandedInsight.ts`, `src/server/insights/extended/execLegFriction.ts`, `src/server/insights/extended/extendedHelpers.ts` *(type)*, `src/server/insights/extended/foreignFootprint.ts`, `src/server/insights/extended/gaoOversight.ts`, `src/server/insights/extended/nonprofitGrantFlow.ts`, `src/server/insights/extended/registry.ts`, `src/server/liveInsightsService.ts`, `src/server/publishedSummaries.test.ts`

### `src/server/directory.ts`
- **Layer:** L5 server-domain · **Lines:** 233 · **Fan-out:** 5 · **Fan-in:** 13
- **Imports (internal):** `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/searchMatching.ts`, `third_party/congressional-tech/person-nicknames.json`
- **Imported by:** `src/server/discovery.test.ts`, `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts` *(type)*, `src/server/dossiers/archetypes/entityGraphResolver.ts` *(type)*, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/dossiers/linkValidator.test.ts`, `src/server/explorers/batch1Explorers.test.ts` *(type)*, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphSearch.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/graphTransforms.test.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/insights/expanded/expandedTransforms.test.ts`

### `src/server/discovery.test.ts`
- **Layer:** L5 server-domain · **Lines:** 170 · **Fan-out:** 7 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/server/dashboardSources.ts`, `src/server/directory.ts`, `src/server/topics.ts`, `src/utils/ddkBridge.ts`, `src/utils/graphKernel.ts`, `src/utils/officialUrlComposer.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dossiers/archetypes/atlasConceptDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 180 · **Fan-out:** 10 · **Fan-in:** 1
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/dossiers/dossierContext.ts`, `src/server/extendedSearchService.ts`, `src/server/graph/parquetLoaders.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/server/topics.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/billDiffDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 772 · **Fan-out:** 14 · **Fan-in:** 5
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/core/parquetSlice.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/server/topics.ts`, `src/types/coverage.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/coverageDisplay.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `scripts/check-coverage.ts`, `src/server/dossiers/batch1Dossiers.test.ts`, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`, `src/server/routes/entityRoutes.ts`

### `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`
- **Layer:** L5 server-domain · **Lines:** 207 · **Fan-out:** 8 · **Fan-in:** 3
- **Imports (internal):** `src/server/dossiers/dossierHelpers.ts`, `src/types/coverage.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/batch1Dossiers.test.ts`, `src/server/dossiers/dossierTransforms.test.ts`

### `src/server/dossiers/archetypes/courtCaseDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 193 · **Fan-out:** 9 · **Fan-in:** 2
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/types/coverage.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/entityGraphDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 434 · **Fan-out:** 16 · **Fan-in:** 1
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/server/directory.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts`, `src/server/dossiers/archetypes/entityGraphResolver.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/pacCommitteeDossier.ts`, `src/server/dossiers/dossierContext.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/logger.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts`
- **Layer:** L5 server-domain · **Lines:** 460 · **Fan-out:** 9 · **Fan-in:** 1
- **Imports (internal):** `src/server/directory.ts` *(type)*, `src/server/dossiers/archetypes/entityGraphResolver.ts` *(type)*, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`, `src/utils/officialUrlComposer.ts`, `src/utils/relationshipGrouping.ts`
- **Imported by:** `src/server/dossiers/archetypes/entityGraphDossier.ts`

### `src/server/dossiers/archetypes/entityGraphResolver.ts`
- **Layer:** L5 server-domain · **Lines:** 243 · **Fan-out:** 10 · **Fan-in:** 2
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/directory.ts` *(type)*, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/displayNormalization.ts`, `src/utils/entityGraphMatching.ts`, `src/utils/federalAgencyProfile.ts`, `src/utils/graphKernel.ts`
- **Imported by:** `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts` *(type)*

### `src/server/dossiers/archetypes/executiveOrderDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 213 · **Fan-out:** 9 · **Fan-in:** 2
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/dossiers/dossierContext.ts`, `src/server/graph/eoArchive.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/graph/staleFallback.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/executiveOrderParser.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/federalAgencyDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 398 · **Fan-out:** 13 · **Fan-in:** 2
- **Imports (internal):** `src/server/directory.ts`, `src/server/dossiers/archetypes/federalAgencyMatching.ts`, `src/server/dossiers/archetypes/federalAgencyTables.ts`, `src/server/dossiers/dossierContext.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/eoArchive.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/graph/staleFallback.ts`, `src/types/entities.ts` *(type)*, `src/utils/federalAgencyMatching.ts`, `src/utils/federalAgencyProfile.ts`, `src/utils/graphKernel.ts`
- **Imported by:** `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/federalAgencyMatching.ts`
- **Layer:** L5 server-domain · **Lines:** 294 · **Fan-out:** 5 · **Fan-in:** 3
- **Imports (internal):** `src/server/graph/graphTypes.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/utils/displayNormalization.ts`, `src/utils/federalAgencyProfile.ts`
- **Imported by:** `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/dossiers/archetypes/federalAgencyTables.ts` *(type)*, `src/server/dossiers/dossierTransforms.test.ts`

### `src/server/dossiers/archetypes/federalAgencyTables.ts`
- **Layer:** L5 server-domain · **Lines:** 375 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `src/server/dossiers/archetypes/federalAgencyMatching.ts` *(type)*, `src/server/graph/graphTypes.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/federalAgencyProfile.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/dossiers/archetypes/federalAgencyDossier.ts`

### `src/server/dossiers/archetypes/federalJudgeDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 596 · **Fan-out:** 9 · **Fan-in:** 3
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/types/coverage.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/dossiers/batch1Dossiers.test.ts`, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/federalRuleDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 256 · **Fan-out:** 10 · **Fan-in:** 3
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/types/coverage.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/coverageDisplay.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/dossiers/batch1Dossiers.test.ts` *(dyn)*, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 319 · **Fan-out:** 13 · **Fan-in:** 3
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/core/parquetSlice.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/types/coverage.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/coverageDisplay.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/dossiers/batch1Dossiers.test.ts`, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/healthcareProviderDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 327 · **Fan-out:** 13 · **Fan-in:** 2
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/core/parquetSlice.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/types/coverage.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/coverageDisplay.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/hearingVideoDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 141 · **Fan-out:** 9 · **Fan-in:** 2
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/types/coverage.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/hospitalResearchDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 151 · **Fan-out:** 9 · **Fan-in:** 3
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/types/coverage.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/dossiers/batch1Dossiers.test.ts` *(dyn)*, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/memberOfCongressDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 726 · **Fan-out:** 13 · **Fan-in:** 4
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/core/parquetSlice.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/types/coverage.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/coverageDisplay.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/batch1Dossiers.test.ts`, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/nonprofit527Dossier.ts`
- **Layer:** L5 server-domain · **Lines:** 371 · **Fan-out:** 11 · **Fan-in:** 2
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/types/coverage.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/coverageDisplay.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/pacCommitteeDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 276 · **Fan-out:** 9 · **Fan-in:** 2
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/types/coverage.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/dossierTransforms.test.ts`

### `src/server/dossiers/archetypes/placeDistrictDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 395 · **Fan-out:** 11 · **Fan-in:** 2
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/types/coverage.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/coverageDisplay.ts`, `src/utils/displayNormalization.ts`, `src/utils/districtParser.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/popularActDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 329 · **Fan-out:** 8 · **Fan-in:** 2
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/dossiers/dossierContext.ts` *(type)*, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/officialUrlComposer.ts`, `src/utils/popularActsMerge.ts`
- **Imported by:** `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/batch1Dossiers.test.ts`
- **Layer:** L5 server-domain · **Lines:** 267 · **Fan-out:** 16 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/data/searchAliases.ts`, `src/server/activity/streams/oiraStream.ts` *(dyn)*, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/federalJudgeDossier.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts` *(dyn)*, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/archetypes/hospitalResearchDossier.ts` *(dyn)*, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/dossierContext.ts`, `src/server/explorers/datasets/budgetExplorer.ts` *(dyn)*, `src/server/explorers/datasets/scorecardsExplorer.ts` *(dyn)*, `src/server/graph/graphTypes.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/utils/csrGraphIndex.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dossiers/dossierContext.ts`
- **Layer:** L5 server-domain · **Lines:** 186 · **Fan-out:** 6 · **Fan-in:** 7
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/dossiers/archetypes/atlasConceptDossier.ts`, `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/archetypes/executiveOrderDossier.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/dossiers/archetypes/popularActDossier.ts` *(type)*, `src/server/dossiers/batch1Dossiers.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/dossierHelpers.ts`
- **Layer:** L5 server-domain · **Lines:** 121 · **Fan-out:** 8 · **Fan-in:** 16
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/core/parquetSlice.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/types/coverage.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/ttlCache.ts`
- **Imported by:** `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/courtCaseDossier.ts`, `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/archetypes/federalJudgeDossier.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/archetypes/healthcareProviderDossier.ts`, `src/server/dossiers/archetypes/hearingVideoDossier.ts`, `src/server/dossiers/archetypes/hospitalResearchDossier.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/nonprofit527Dossier.ts`, `src/server/dossiers/archetypes/pacCommitteeDossier.ts`, `src/server/dossiers/archetypes/placeDistrictDossier.ts`, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/dossierTransforms.test.ts`
- **Layer:** L5 server-domain · **Lines:** 436 · **Fan-out:** 20 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/courtCaseDossier.ts`, `src/server/dossiers/archetypes/executiveOrderDossier.ts`, `src/server/dossiers/archetypes/federalAgencyMatching.ts`, `src/server/dossiers/archetypes/federalJudgeDossier.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/archetypes/healthcareProviderDossier.ts`, `src/server/dossiers/archetypes/hearingVideoDossier.ts`, `src/server/dossiers/archetypes/hospitalResearchDossier.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/nonprofit527Dossier.ts`, `src/server/dossiers/archetypes/pacCommitteeDossier.ts`, `src/server/dossiers/archetypes/placeDistrictDossier.ts`, `src/server/dossiers/archetypes/popularActDossier.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/registry.ts`, `src/utils/civicPrimitives.ts` *(dyn)*
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dossiers/linkValidator.test.ts`
- **Layer:** L5 server-domain · **Lines:** 752 · **Fan-out:** 18 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/data/dashboardCatalog.ts`, `src/data/dashboardDirectory.ts`, `src/server/directory.ts`, `src/server/dossiers/linkValidator.ts`, `src/server/dossiers/registry.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/insights/mergedInsights.ts`, `src/types/entities.ts` *(type)*, `src/utils/dashboardNextQuestions.ts`, `src/utils/destinationModel.ts`, `src/utils/districtParser.ts`, `src/utils/graphKernel.ts`, `src/utils/homepageFormatting.ts`, `src/utils/profileAtAGlance.ts`, `src/utils/recordNextQuestions.ts`, `src/utils/searchIntelligence.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dossiers/linkValidator.ts`
- **Layer:** L5 server-domain · **Lines:** 398 · **Fan-out:** 7 · **Fan-in:** 7
- **Imports (internal):** `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/districtParser.ts`, `src/utils/federalAgencyMatching.ts`
- **Imported by:** `src/server/activity/feedService.ts`, `src/server/dossiers/linkValidator.test.ts`, `src/server/dossiers/registry.ts`, `src/server/explorers/datasets/revolvingDoorExplorer.ts`, `src/server/explorers/explorerEntityLinking.ts`, `src/server/explorers/explorerService.ts`, `src/server/liveInsightsService.ts`

### `src/server/dossiers/registry.ts`
- **Layer:** L5 server-domain · **Lines:** 135 · **Fan-out:** 24 · **Fan-in:** 4
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/server/dossiers/archetypes/atlasConceptDossier.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/courtCaseDossier.ts`, `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/archetypes/executiveOrderDossier.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/dossiers/archetypes/federalJudgeDossier.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/archetypes/healthcareProviderDossier.ts`, `src/server/dossiers/archetypes/hearingVideoDossier.ts`, `src/server/dossiers/archetypes/hospitalResearchDossier.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/nonprofit527Dossier.ts`, `src/server/dossiers/archetypes/placeDistrictDossier.ts`, `src/server/dossiers/archetypes/popularActDossier.ts`, `src/server/dossiers/dossierContext.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/linkValidator.ts`, `src/server/graph/graphStore.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `scripts/check-coverage.ts`, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/linkValidator.test.ts`, `src/server/routes/entityRoutes.ts`

### `src/server/explorers/batch1Explorers.test.ts`
- **Layer:** L5 server-domain · **Lines:** 124 · **Fan-out:** 9 · **Fan-in:** 0
- **Imports (internal):** `src/server/directory.ts` *(type)*, `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasets/foreignFootprintExplorer.ts`, `src/server/explorers/datasets/healthcareExplorer.ts`, `src/server/explorers/datasets/judicialRecusalExplorer.ts`, `src/server/explorers/datasets/threeBranchTradingExplorer.ts`, `src/server/explorers/explorerEntityLinking.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/utils/csrGraphIndex.ts`
- **Imports (external):** `node:assert/strict`, `node:fs`, `node:test`
- **Imported by:** *(none)*

### `src/server/explorers/canonicalExplorerRegistry.ts`
- **Layer:** L5 server-domain · **Lines:** 262 · **Fan-out:** 32 · **Fan-in:** 3
- **Imports (internal):** `src/server/explorers/datasets/agencyLineageExplorer.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/explorers/datasets/budgetExplorer.ts`, `src/server/explorers/datasets/catalogIntegrityExplorer.ts`, `src/server/explorers/datasets/contractingAtlasExplorer.ts`, `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/explorers/datasets/corporateShadowExplorer.ts`, `src/server/explorers/datasets/execLegFrictionExplorer.ts`, `src/server/explorers/datasets/fecFaraEnforcementExplorer.ts`, `src/server/explorers/datasets/foreignFootprintExplorer.ts`, `src/server/explorers/datasets/gaoOversightExplorer.ts`, `src/server/explorers/datasets/healthcareExplorer.ts`, `src/server/explorers/datasets/hearingIntelligenceExplorer.ts`, `src/server/explorers/datasets/jfcCoalitionsExplorer.ts`, `src/server/explorers/datasets/judicialRecusalExplorer.ts`, `src/server/explorers/datasets/judiciaryPrecedentExplorer.ts`, `src/server/explorers/datasets/loperBrightRiskExplorer.ts`, `src/server/explorers/datasets/moneyInfluenceExplorer.ts`, `src/server/explorers/datasets/nonprofitGrantFlowExplorer.ts`, `src/server/explorers/datasets/officeSpendingExplorer.ts`, `src/server/explorers/datasets/ownershipInterlocksExplorer.ts`, `src/server/explorers/datasets/popularActChurnExplorer.ts`, `src/server/explorers/datasets/preFlaggedConflictsExplorer.ts`, `src/server/explorers/datasets/providerIntegrityExplorer.ts`, `src/server/explorers/datasets/revolvingDoorExplorer.ts`, `src/server/explorers/datasets/rulemakingExplorer.ts`, `src/server/explorers/datasets/scorecardsExplorer.ts`, `src/server/explorers/datasets/telecomIndependentExplorer.ts`, `src/server/explorers/datasets/threeBranchTradingExplorer.ts`, `src/server/explorers/datasets/topicAtlasExplorer.ts`, `src/server/explorers/explorerCore.ts` *(type)*, `src/types/entities.ts` *(type)*
- **Imported by:** `src/server/explorers/batch1Explorers.test.ts`, `src/server/explorers/explorerService.ts`, `src/server/explorers/explorerTransforms.test.ts`

### `src/server/explorers/datasets/agencyLineageExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 11 · **Fan-out:** 2 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/graph/graphQueries.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`

### `src/server/explorers/datasets/billDiffsExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 456 · **Fan-out:** 11 · **Fan-in:** 3
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/server/topics.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/explorerService.ts`, `src/server/explorers/explorerTransforms.test.ts`

### `src/server/explorers/datasets/budgetExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 197 · **Fan-out:** 4 · **Fan-in:** 3
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dossiers/batch1Dossiers.test.ts` *(dyn)*, `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/explorerTransforms.test.ts`

### `src/server/explorers/datasets/catalogIntegrityExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 11 · **Fan-out:** 2 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/graph/graphQueries.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`

### `src/server/explorers/datasets/contractingAtlasExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 355 · **Fan-out:** 9 · **Fan-in:** 2
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/graph/graphStore.ts`, `src/server/logger.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/districtParser.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/explorerTransforms.test.ts`

### `src/server/explorers/datasets/corporateDistressExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 258 · **Fan-out:** 10 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/explorers/explorerEntityLinking.ts`, `src/server/graph/graphStore.ts`, `src/server/logger.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`

### `src/server/explorers/datasets/corporateShadowExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 11 · **Fan-out:** 2 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/graph/graphStore.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`

### `src/server/explorers/datasets/execLegFrictionExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 144 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`

### `src/server/explorers/datasets/fecFaraEnforcementExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 155 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`

### `src/server/explorers/datasets/foreignFootprintExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 181 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/batch1Explorers.test.ts`, `src/server/explorers/canonicalExplorerRegistry.ts`

### `src/server/explorers/datasets/gaoOversightExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 82 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`

### `src/server/explorers/datasets/healthcareExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 309 · **Fan-out:** 8 · **Fan-in:** 3
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/explorers/explorerEntityLinking.ts`, `src/server/graph/graphStore.ts`, `src/server/logger.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/batch1Explorers.test.ts`, `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/explorerTransforms.test.ts`

### `src/server/explorers/datasets/hearingIntelligenceExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 85 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`

### `src/server/explorers/datasets/jfcCoalitionsExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 73 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`

### `src/server/explorers/datasets/judicialRecusalExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 234 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/batch1Explorers.test.ts`, `src/server/explorers/canonicalExplorerRegistry.ts`

### `src/server/explorers/datasets/judiciaryPrecedentExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 90 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`

### `src/server/explorers/datasets/loperBrightRiskExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 109 · **Fan-out:** 8 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/explorers/explorerEntityLinking.ts`, `src/server/graph/graphStore.ts`, `src/server/logger.ts`, `src/types/navigation.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`

### `src/server/explorers/datasets/moneyInfluenceExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 219 · **Fan-out:** 7 · **Fan-in:** 2
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/explorers/explorerCore.ts`, `src/server/explorers/explorerEntityLinking.ts`, `src/server/logger.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/explorerTransforms.test.ts`

### `src/server/explorers/datasets/nonprofitGrantFlowExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 199 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`

### `src/server/explorers/datasets/officeSpendingExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 257 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`

### `src/server/explorers/datasets/ownershipInterlocksExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 11 · **Fan-out:** 2 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/graph/graphStore.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`

### `src/server/explorers/datasets/popularActChurnExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 52 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/graph/graphQueries.ts`, `src/types/navigation.ts` *(type)*
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`

### `src/server/explorers/datasets/preFlaggedConflictsExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 64 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/graph/graphQueries.ts`, `src/types/entities.ts` *(type)*, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`

### `src/server/explorers/datasets/providerIntegrityExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 154 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`

### `src/server/explorers/datasets/revolvingDoorExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 111 · **Fan-out:** 7 · **Fan-in:** 1
- **Imports (internal):** `src/server/dossiers/linkValidator.ts`, `src/server/explorers/explorerCore.ts`, `src/server/graph/graphStore.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`

### `src/server/explorers/datasets/rulemakingExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 202 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/federalAgencyMatching.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`

### `src/server/explorers/datasets/scorecardsExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 237 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/dossiers/batch1Dossiers.test.ts` *(dyn)*, `src/server/explorers/canonicalExplorerRegistry.ts`

### `src/server/explorers/datasets/telecomIndependentExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 111 · **Fan-out:** 7 · **Fan-in:** 2
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/explorers/explorerEntityLinking.ts`, `src/server/graph/graphStore.ts`, `src/server/logger.ts`, `src/types/navigation.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/explorerTransforms.test.ts`

### `src/server/explorers/datasets/threeBranchTradingExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 370 · **Fan-out:** 9 · **Fan-in:** 2
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/explorers/explorerEntityLinking.ts`, `src/server/graph/graphStore.ts`, `src/server/logger.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/batch1Explorers.test.ts`, `src/server/explorers/canonicalExplorerRegistry.ts`

### `src/server/explorers/datasets/topicAtlasExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 47 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/graph/graphQueries.ts`, `src/types/navigation.ts` *(type)*
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`

### `src/server/explorers/explorerCore.ts`
- **Layer:** L5 server-domain · **Lines:** 364 · **Fan-out:** 11 · **Fan-in:** 33
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/graph/graphQueries.ts` *(type)*, `src/server/graph/graphStore.ts` *(type)*, `src/server/manifestService.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts` *(type)*, `src/server/explorers/datasets/agencyLineageExplorer.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/explorers/datasets/budgetExplorer.ts`, `src/server/explorers/datasets/catalogIntegrityExplorer.ts`, `src/server/explorers/datasets/contractingAtlasExplorer.ts`, `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/explorers/datasets/corporateShadowExplorer.ts`, `src/server/explorers/datasets/execLegFrictionExplorer.ts`, `src/server/explorers/datasets/fecFaraEnforcementExplorer.ts`, `src/server/explorers/datasets/foreignFootprintExplorer.ts`, `src/server/explorers/datasets/gaoOversightExplorer.ts`, `src/server/explorers/datasets/healthcareExplorer.ts`, `src/server/explorers/datasets/hearingIntelligenceExplorer.ts`, `src/server/explorers/datasets/jfcCoalitionsExplorer.ts`, `src/server/explorers/datasets/judicialRecusalExplorer.ts`, `src/server/explorers/datasets/judiciaryPrecedentExplorer.ts`, `src/server/explorers/datasets/loperBrightRiskExplorer.ts`, `src/server/explorers/datasets/moneyInfluenceExplorer.ts`, `src/server/explorers/datasets/nonprofitGrantFlowExplorer.ts`, `src/server/explorers/datasets/officeSpendingExplorer.ts`, `src/server/explorers/datasets/ownershipInterlocksExplorer.ts`, `src/server/explorers/datasets/popularActChurnExplorer.ts`, `src/server/explorers/datasets/preFlaggedConflictsExplorer.ts`, `src/server/explorers/datasets/providerIntegrityExplorer.ts`, `src/server/explorers/datasets/revolvingDoorExplorer.ts`, `src/server/explorers/datasets/rulemakingExplorer.ts`, `src/server/explorers/datasets/scorecardsExplorer.ts`, `src/server/explorers/datasets/telecomIndependentExplorer.ts`, `src/server/explorers/datasets/threeBranchTradingExplorer.ts`, `src/server/explorers/datasets/topicAtlasExplorer.ts`, `src/server/explorers/explorerService.ts`, `src/server/explorers/explorerTransforms.test.ts`

### `src/server/explorers/explorerEntityLinking.ts`
- **Layer:** L5 server-domain · **Lines:** 441 · **Fan-out:** 5 · **Fan-in:** 7
- **Imports (internal):** `src/server/dossiers/linkValidator.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicLabelFormatters.ts`
- **Imported by:** `src/server/explorers/batch1Explorers.test.ts`, `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/explorers/datasets/healthcareExplorer.ts`, `src/server/explorers/datasets/loperBrightRiskExplorer.ts`, `src/server/explorers/datasets/moneyInfluenceExplorer.ts`, `src/server/explorers/datasets/telecomIndependentExplorer.ts`, `src/server/explorers/datasets/threeBranchTradingExplorer.ts`

### `src/server/explorers/explorerService.ts`
- **Layer:** L5 server-domain · **Lines:** 214 · **Fan-out:** 15 · **Fan-in:** 1
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/server/dossiers/linkValidator.ts`, `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/explorers/explorerCore.ts`, `src/server/graph/graphStore.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/coverageDisplay.ts`, `src/utils/displayNormalization.ts`, `src/utils/downloadFile.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `src/server/routes/insightRoutes.ts`

### `src/server/explorers/explorerTransforms.test.ts`
- **Layer:** L5 server-domain · **Lines:** 371 · **Fan-out:** 14 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/explorers/datasets/budgetExplorer.ts`, `src/server/explorers/datasets/contractingAtlasExplorer.ts`, `src/server/explorers/datasets/healthcareExplorer.ts`, `src/server/explorers/datasets/moneyInfluenceExplorer.ts`, `src/server/explorers/datasets/telecomIndependentExplorer.ts`, `src/server/explorers/explorerCore.ts`, `src/types/visualizations.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/displayNormalization.ts`, `src/utils/dossierAppearsIn.ts`, `src/utils/recordNextQuestions.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/extendedSearchMappers.test.ts`
- **Layer:** L5 server-domain · **Lines:** 60 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/server/extendedSearchMappers.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/extendedSearchMappers.ts`
- **Layer:** L5 server-domain · **Lines:** 323 · **Fan-out:** 2 · **Fan-in:** 2
- **Imports (internal):** `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/extendedSearchMappers.test.ts`, `src/server/extendedSearchService.ts`

### `src/server/extendedSearchService.ts`
- **Layer:** L5 server-domain · **Lines:** 546 · **Fan-out:** 8 · **Fan-in:** 2
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/extendedSearchMappers.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/searchIntelligence.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `src/server/dossiers/archetypes/atlasConceptDossier.ts`, `src/server/graph/graphSearch.ts` *(dyn)*

### `src/server/fecMatters.ts`
- **Layer:** L5 server-domain · **Lines:** 80 · **Fan-out:** 0 · **Fan-in:** 4
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/streams/fecMattersStream.ts`, `src/server/dashboardMeasures.test.ts`, `src/server/insights/extended/fecFaraEnforcement.ts`

### `src/server/graph/agencyActivitySlices.ts`
- **Layer:** L5 server-domain · **Lines:** 346 · **Fan-out:** 11 · **Fan-in:** 4
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/server/core/fccFilings.ts`, `src/server/core/parquetSlice.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/graph/parquetLoaders.ts`, `src/server/graph/staleFallback.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/utils/civicPrimitives.ts`, `src/utils/officialUrlComposer.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `server.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/graph/graphSearch.ts`, `src/server/graph/graphTransforms.test.ts`

### `src/server/graph/eoArchive.ts`
- **Layer:** L5 server-domain · **Lines:** 113 · **Fan-out:** 9 · **Fan-in:** 4
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/graph/parquetLoaders.ts`, `src/server/graph/staleFallback.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/utils/civicPrimitives.ts`, `src/utils/officialUrlComposer.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `src/server/dossiers/archetypes/executiveOrderDossier.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/graph/graphSearch.ts`, `src/server/graph/graphTransforms.test.ts`

### `src/server/graph/graphIndexBuilders.ts`
- **Layer:** L5 server-domain · **Lines:** 529 · **Fan-out:** 13 · **Fan-in:** 15
- **Imports (internal):** `src/server/directory.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/graph/parquetLoaders.ts`, `src/server/manifestService.ts` *(type)*, `src/types/catalog.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/csrGraphIndex.ts`, `src/utils/entityGraphMatching.ts`, `src/utils/federalAgencyMatching.ts`, `src/utils/federalAgencyProfile.ts`
- **Imported by:** `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts`, `src/server/dossiers/archetypes/entityGraphResolver.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/dossiers/archetypes/popularActDossier.ts`, `src/server/dossiers/dossierContext.ts`, `src/server/dossiers/linkValidator.test.ts`, `src/server/dossiers/linkValidator.ts`, `src/server/explorers/explorerEntityLinking.ts`, `src/server/graph/graphQueries.ts`, `src/server/graph/graphSearch.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/graphTransforms.test.ts`, `src/server/insights/expanded/catalogIntegrityExpandedInsight.ts`, `src/server/insights/expanded/popularActChurnExpandedInsight.ts`

### `src/server/graph/graphQueries.ts`
- **Layer:** L5 server-domain · **Lines:** 569 · **Fan-out:** 13 · **Fan-in:** 9
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/displayNormalization.ts`, `src/utils/entityGraphMatching.ts`, `src/utils/federalAgencyMatching.ts`, `src/utils/federalAgencyProfile.ts`, `src/utils/formatters.ts`, `src/utils/graphKernel.ts`, `src/utils/popularActsMerge.ts`
- **Imported by:** `src/server/explorers/datasets/agencyLineageExplorer.ts`, `src/server/explorers/datasets/catalogIntegrityExplorer.ts`, `src/server/explorers/datasets/popularActChurnExplorer.ts`, `src/server/explorers/datasets/preFlaggedConflictsExplorer.ts`, `src/server/explorers/datasets/topicAtlasExplorer.ts`, `src/server/explorers/explorerCore.ts` *(type)*, `src/server/graph/graphTransforms.test.ts`, `src/server/routes/entityRoutes.ts`, `src/server/routes/graphRoutes.ts`

### `src/server/graph/graphSearch.ts`
- **Layer:** L5 server-domain · **Lines:** 797 · **Fan-out:** 16 · **Fan-in:** 3
- **Imports (internal):** `src/server/directory.ts`, `src/server/extendedSearchService.ts` *(dyn)*, `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/eoArchive.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/logger.ts`, `src/types/entities.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/utils/entityGraphMatching.ts`, `src/utils/entityLinkResolver.ts`, `src/utils/federalAgencyMatching.ts`, `src/utils/graphKernel.ts`, `src/utils/searchIntelligence.ts`, `src/utils/searchMatching.ts`
- **Imported by:** `src/server/graph/graphTransforms.test.ts`, `src/server/routes/catalogRoutes.ts`, `src/server/routes/graphRoutes.ts`

### `src/server/graph/graphStore.ts`
- **Layer:** L5 server-domain · **Lines:** 635 · **Fan-out:** 12 · **Fan-in:** 24
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/server/directory.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/graph/parquetLoaders.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/types/catalog.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/federationGraph.ts`, `src/utils/graphKernel.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `server.ts`, `src/server/activity/feedService.ts`, `src/server/crsTopicService.ts`, `src/server/dossiers/registry.ts`, `src/server/explorers/datasets/contractingAtlasExplorer.ts`, `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/explorers/datasets/corporateShadowExplorer.ts`, `src/server/explorers/datasets/healthcareExplorer.ts`, `src/server/explorers/datasets/loperBrightRiskExplorer.ts`, `src/server/explorers/datasets/ownershipInterlocksExplorer.ts`, `src/server/explorers/datasets/revolvingDoorExplorer.ts`, `src/server/explorers/datasets/telecomIndependentExplorer.ts`, `src/server/explorers/datasets/threeBranchTradingExplorer.ts`, `src/server/explorers/explorerCore.ts` *(type)*, `src/server/explorers/explorerService.ts`, `src/server/graph/graphQueries.ts`, `src/server/graph/graphSearch.ts`, `src/server/insights/core/revolvingDoorInsight.ts`, `src/server/insights/core/rulemakingInsight.ts`, `src/server/insights/expanded/registry.ts`, `src/server/liveInsightsService.ts`, `src/server/precomputedTrailsService.ts`, `src/server/routes/catalogRoutes.ts`, `src/server/routes/graphRoutes.ts`

### `src/server/graph/graphTransforms.test.ts`
- **Layer:** L5 server-domain · **Lines:** 261 · **Fan-out:** 6 · **Fan-in:** 0
- **Imports (internal):** `src/server/directory.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/eoArchive.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphQueries.ts`, `src/server/graph/graphSearch.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/graph/graphTypes.ts`
- **Layer:** L5 server-domain · **Lines:** 287 · **Fan-out:** 7 · **Fan-in:** 23
- **Imports (internal):** `src/server/directory.ts` *(type)*, `src/server/manifestService.ts` *(type)*, `src/server/topics.ts` *(type)*, `src/types/catalog.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/utils/csrGraphIndex.ts` *(type)*, `src/utils/graphKernel.ts` *(type)*
- **Imported by:** `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts` *(type)*, `src/server/dossiers/archetypes/entityGraphResolver.ts` *(type)*, `src/server/dossiers/archetypes/executiveOrderDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalAgencyDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalAgencyMatching.ts` *(type)*, `src/server/dossiers/archetypes/federalAgencyTables.ts` *(type)*, `src/server/dossiers/archetypes/popularActDossier.ts` *(type)*, `src/server/dossiers/batch1Dossiers.test.ts` *(type)*, `src/server/dossiers/dossierContext.ts` *(type)*, `src/server/dossiers/linkValidator.test.ts` *(type)*, `src/server/dossiers/linkValidator.ts` *(type)*, `src/server/explorers/batch1Explorers.test.ts` *(type)*, `src/server/explorers/explorerEntityLinking.ts` *(type)*, `src/server/graph/agencyActivitySlices.ts` *(type)*, `src/server/graph/eoArchive.ts` *(type)*, `src/server/graph/graphIndexBuilders.ts` *(type)*, `src/server/graph/graphQueries.ts` *(type)*, `src/server/graph/graphSearch.ts` *(type)*, `src/server/graph/graphStore.ts` *(type)*, `src/server/graph/staleFallback.ts` *(type)*, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/server/insights/expanded/expandedTransforms.test.ts` *(type)*, `src/server/insights/expanded/registry.ts` *(type)*

### `src/server/graph/parquetLoaders.ts`
- **Layer:** L5 server-domain · **Lines:** 123 · **Fan-out:** 4 · **Fan-in:** 5
- **Imports (internal):** `src/server/manifestService.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/ddkFetch.ts`, `src/utils/parquetRangeReader.ts`
- **Imports (external):** `hyparquet`, `hyparquet-compressors`
- **Imported by:** `src/server/dossiers/archetypes/atlasConceptDossier.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/eoArchive.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphStore.ts`

### `src/server/graph/staleFallback.ts`
- **Layer:** L5 server-domain · **Lines:** 59 · **Fan-out:** 2 · **Fan-in:** 5
- **Imports (internal):** `src/server/graph/graphTypes.ts` *(type)*, `src/types/navigation.ts` *(type)*
- **Imported by:** `src/server/dossiers/archetypes/executiveOrderDossier.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/eoArchive.ts`, `src/server/staleFallback.test.ts`

### `src/server/httpHelpers.test.ts`
- **Layer:** L5 server-domain · **Lines:** 41 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/server/catalogPreviewService.ts`, `src/server/httpHelpers.ts`
- **Imports (external):** `express`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/httpHelpers.ts`
- **Layer:** L4 server-core · **Lines:** 196 · **Fan-out:** 0 · **Fan-in:** 7
- **Imports (internal):** *(none)*
- **Imports (external):** `express`
- **Imported by:** `server.ts`, `src/server/httpHelpers.test.ts`, `src/server/routes/catalogRoutes.ts`, `src/server/routes/entityRoutes.ts`, `src/server/routes/graphRoutes.ts`, `src/server/routes/insightRoutes.ts`, `src/server/securityHeaders.test.ts`

### `src/server/insightBuilders.test.ts`
- **Layer:** L5 server-domain · **Lines:** 473 · **Fan-out:** 10 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/server/insights/core/budgetInsight.ts`, `src/server/insights/core/coreTypes.ts`, `src/server/insights/core/healthcareInsight.ts`, `src/server/insights/core/moneyInsight.ts`, `src/server/insights/core/registry.ts`, `src/server/insights/core/revolvingDoorInsight.ts`, `src/server/insights/core/rulemakingInsight.ts`, `src/server/insights/core/scorecardsInsight.ts`, `src/server/liveInsightsService.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/insights/core/budgetInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 592 · **Fan-out:** 6 · **Fan-in:** 3
- **Imports (internal):** `src/server/insights/core/coreTypes.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/chartMath.ts`, `src/utils/formatters.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/insightBuilders.test.ts`, `src/server/insights/core/registry.ts`, `src/server/liveDataReadiness.test.ts`

### `src/server/insights/core/coreTypes.ts`
- **Layer:** L5 server-domain · **Lines:** 337 · **Fan-out:** 3 · **Fan-in:** 10
- **Imports (internal):** `src/server/dashboardSources.ts` *(type)*, `src/server/manifestService.ts` *(type)*, `src/types/entities.ts` *(type)*
- **Imported by:** `src/server/insightBuilders.test.ts`, `src/server/insights/core/budgetInsight.ts`, `src/server/insights/core/healthcareInsight.ts`, `src/server/insights/core/moneyInsight.ts`, `src/server/insights/core/moneyTransforms.ts`, `src/server/insights/core/registry.ts` *(type)*, `src/server/insights/core/revolvingDoorInsight.ts`, `src/server/insights/core/rulemakingInsight.ts`, `src/server/insights/core/scorecardsInsight.ts`, `src/server/liveInsightsService.ts` *(type)*

### `src/server/insights/core/healthcareInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 600 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/server/insights/core/coreTypes.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/formatters.ts`
- **Imported by:** `src/server/insightBuilders.test.ts`, `src/server/insights/core/registry.ts`

### `src/server/insights/core/moneyInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 471 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `src/server/insights/core/coreTypes.ts`, `src/server/insights/core/moneyTransforms.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/insightBuilders.test.ts`, `src/server/insights/core/registry.ts`

### `src/server/insights/core/moneyTransforms.ts`
- **Layer:** L5 server-domain · **Lines:** 274 · **Fan-out:** 1 · **Fan-in:** 1
- **Imports (internal):** `src/server/insights/core/coreTypes.ts`
- **Imported by:** `src/server/insights/core/moneyInsight.ts`

### `src/server/insights/core/registry.ts`
- **Layer:** L5 server-domain · **Lines:** 21 · **Fan-out:** 7 · **Fan-in:** 2
- **Imports (internal):** `src/server/insights/core/budgetInsight.ts`, `src/server/insights/core/coreTypes.ts` *(type)*, `src/server/insights/core/healthcareInsight.ts`, `src/server/insights/core/moneyInsight.ts`, `src/server/insights/core/revolvingDoorInsight.ts`, `src/server/insights/core/rulemakingInsight.ts`, `src/server/insights/core/scorecardsInsight.ts`
- **Imported by:** `src/server/insightBuilders.test.ts`, `src/server/liveInsightsService.ts`

### `src/server/insights/core/revolvingDoorInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 395 · **Fan-out:** 7 · **Fan-in:** 2
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/graph/graphStore.ts`, `src/server/insights/core/coreTypes.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/insightBuilders.test.ts`, `src/server/insights/core/registry.ts`

### `src/server/insights/core/rulemakingInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 275 · **Fan-out:** 8 · **Fan-in:** 2
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/graph/graphStore.ts`, `src/server/insights/core/coreTypes.ts`, `src/server/logger.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/federalAgencyMatching.ts`
- **Imported by:** `src/server/insightBuilders.test.ts`, `src/server/insights/core/registry.ts`

### `src/server/insights/core/scorecardsInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 448 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/server/insights/core/coreTypes.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/chartMath.ts`
- **Imported by:** `src/server/insightBuilders.test.ts`, `src/server/insights/core/registry.ts`

### `src/server/insights/expanded/agencyLineageExpandedInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 59 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/types/entities.ts` *(type)*
- **Imported by:** `src/server/insights/expanded/registry.ts`

### `src/server/insights/expanded/catalogIntegrityExpandedInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 199 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/utils/formatters.ts`
- **Imported by:** `src/server/insights/expanded/registry.ts`

### `src/server/insights/expanded/corporateShadowExpandedInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 52 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/types/entities.ts` *(type)*
- **Imported by:** `src/server/insights/expanded/registry.ts`

### `src/server/insights/expanded/expandedGraphHelpers.ts`
- **Layer:** L5 server-domain · **Lines:** 190 · **Fan-out:** 5 · **Fan-in:** 11
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/formatters.ts`
- **Imported by:** `src/server/insights/expanded/agencyLineageExpandedInsight.ts` *(type)*, `src/server/insights/expanded/catalogIntegrityExpandedInsight.ts` *(type)*, `src/server/insights/expanded/corporateShadowExpandedInsight.ts` *(type)*, `src/server/insights/expanded/expandedTransforms.test.ts`, `src/server/insights/expanded/hearingIntelligenceExpandedInsight.ts` *(type)*, `src/server/insights/expanded/jfcCoalitionsExpandedInsight.ts` *(type)*, `src/server/insights/expanded/ownershipInterlocksExpandedInsight.ts` *(type)*, `src/server/insights/expanded/popularActChurnExpandedInsight.ts` *(type)*, `src/server/insights/expanded/preFlaggedConflictsExpandedInsight.ts` *(type)*, `src/server/insights/expanded/registry.ts`, `src/server/insights/expanded/topicAtlasExpandedInsight.ts` *(type)*

### `src/server/insights/expanded/expandedTransforms.test.ts`
- **Layer:** L5 server-domain · **Lines:** 236 · **Fan-out:** 7 · **Fan-in:** 0
- **Imports (internal):** `src/server/directory.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/insights/expanded/expandedGraphHelpers.ts`, `src/server/insights/expanded/registry.ts`, `src/types/graph.ts` *(type)*, `src/utils/csrGraphIndex.ts`, `src/utils/graphKernel.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/insights/expanded/hearingIntelligenceExpandedInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 255 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/types/entities.ts` *(type)*
- **Imported by:** `src/server/insights/expanded/registry.ts`

### `src/server/insights/expanded/jfcCoalitionsExpandedInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 55 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/types/entities.ts` *(type)*
- **Imported by:** `src/server/insights/expanded/registry.ts`

### `src/server/insights/expanded/ownershipInterlocksExpandedInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 53 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/types/entities.ts` *(type)*
- **Imported by:** `src/server/insights/expanded/registry.ts`

### `src/server/insights/expanded/popularActChurnExpandedInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 130 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/utils/officialUrlComposer.ts`, `src/utils/popularActsMerge.ts`
- **Imported by:** `src/server/insights/expanded/registry.ts`

### `src/server/insights/expanded/preFlaggedConflictsExpandedInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 91 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/utils/graphKernel.ts`
- **Imported by:** `src/server/insights/expanded/registry.ts`

### `src/server/insights/expanded/registry.ts`
- **Layer:** L5 server-domain · **Lines:** 56 · **Fan-out:** 15 · **Fan-in:** 2
- **Imports (internal):** `src/data/expandedInsightsRegistry.ts`, `src/server/dashboardSources.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/insights/expanded/agencyLineageExpandedInsight.ts`, `src/server/insights/expanded/catalogIntegrityExpandedInsight.ts`, `src/server/insights/expanded/corporateShadowExpandedInsight.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts`, `src/server/insights/expanded/hearingIntelligenceExpandedInsight.ts`, `src/server/insights/expanded/jfcCoalitionsExpandedInsight.ts`, `src/server/insights/expanded/ownershipInterlocksExpandedInsight.ts`, `src/server/insights/expanded/popularActChurnExpandedInsight.ts`, `src/server/insights/expanded/preFlaggedConflictsExpandedInsight.ts`, `src/server/insights/expanded/topicAtlasExpandedInsight.ts`, `src/types/entities.ts` *(type)*
- **Imported by:** `src/server/insights/expanded/expandedTransforms.test.ts`, `src/server/liveInsightsService.ts`

### `src/server/insights/expanded/topicAtlasExpandedInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 65 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/types/entities.ts` *(type)*
- **Imported by:** `src/server/insights/expanded/registry.ts`

### `src/server/insights/extended/billDiffs.ts`
- **Layer:** L5 server-domain · **Lines:** 177 · **Fan-out:** 5 · **Fan-in:** 3
- **Imports (internal):** `src/server/insights/extended/extendedHelpers.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/insights/extended/extendedTransforms.test.ts`, `src/server/insights/extended/registry.ts`, `src/utils/dashboardUx.test.ts`

### `src/server/insights/extended/contractingAtlas.ts`
- **Layer:** L5 server-domain · **Lines:** 229 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/server/insights/extended/extendedHelpers.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/insights/extended/extendedTransforms.test.ts`, `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/corporateDistress.ts`
- **Layer:** L5 server-domain · **Lines:** 156 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/server/publishedSummaries.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/insights/extended/extendedTransforms.test.ts`, `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/execLegFriction.ts`
- **Layer:** L5 server-domain · **Lines:** 208 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/insights/extended/extendedTransforms.test.ts`, `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/extendedHelpers.ts`
- **Layer:** L5 server-domain · **Lines:** 132 · **Fan-out:** 6 · **Fan-in:** 20
- **Imports (internal):** `src/server/core/parquetSlice.ts` *(type)*, `src/server/dashboardSources.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dashboardMeasures.test.ts`, `src/server/insights/extended/billDiffs.ts`, `src/server/insights/extended/contractingAtlas.ts`, `src/server/insights/extended/corporateDistress.ts`, `src/server/insights/extended/execLegFriction.ts`, `src/server/insights/extended/extendedTransforms.test.ts`, `src/server/insights/extended/fecFaraEnforcement.ts`, `src/server/insights/extended/foreignFootprint.ts`, `src/server/insights/extended/gaoOversight.ts`, `src/server/insights/extended/judicialRecusal.ts`, `src/server/insights/extended/judiciaryPrecedent.ts`, `src/server/insights/extended/loperBrightRisk.ts`, `src/server/insights/extended/nonprofitGrantFlow.ts`, `src/server/insights/extended/officeSpending.ts`, `src/server/insights/extended/providerIntegrity.ts`, `src/server/insights/extended/registry.ts` *(type)*, `src/server/insights/extended/telecomIndependent.ts`, `src/server/insights/extended/threeBranchTrading.ts`, `src/server/liveDataReadiness.test.ts`, `src/server/liveInsightsService.ts`

### `src/server/insights/extended/extendedTransforms.test.ts`
- **Layer:** L5 server-domain · **Lines:** 219 · **Fan-out:** 10 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/server/insights/extended/billDiffs.ts`, `src/server/insights/extended/contractingAtlas.ts`, `src/server/insights/extended/corporateDistress.ts`, `src/server/insights/extended/execLegFriction.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/server/insights/extended/gaoOversight.ts`, `src/server/insights/extended/nonprofitGrantFlow.ts`, `src/server/insights/extended/registry.ts`, `src/types/entities.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/insights/extended/fecFaraEnforcement.ts`
- **Layer:** L5 server-domain · **Lines:** 166 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/server/fecMatters.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/foreignFootprint.ts`
- **Layer:** L5 server-domain · **Lines:** 179 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/gaoOversight.ts`
- **Layer:** L5 server-domain · **Lines:** 173 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/insights/extended/extendedTransforms.test.ts`, `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/judicialRecusal.ts`
- **Layer:** L5 server-domain · **Lines:** 162 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/server/insights/extended/extendedHelpers.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/judiciaryPrecedent.ts`
- **Layer:** L5 server-domain · **Lines:** 159 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/server/insights/extended/extendedHelpers.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/loperBrightRisk.ts`
- **Layer:** L5 server-domain · **Lines:** 147 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/server/insights/extended/extendedHelpers.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/nonprofitGrantFlow.ts`
- **Layer:** L5 server-domain · **Lines:** 175 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/insights/extended/extendedTransforms.test.ts`, `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/officeSpending.ts`
- **Layer:** L5 server-domain · **Lines:** 152 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/server/committeeReports.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/providerIntegrity.ts`
- **Layer:** L5 server-domain · **Lines:** 119 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/server/publishedSummaries.ts`, `src/types/entities.ts` *(type)*, `src/utils/formatters.ts`
- **Imported by:** `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/registry.ts`
- **Layer:** L5 server-domain · **Lines:** 103 · **Fan-out:** 19 · **Fan-in:** 2
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/dashboardSources.ts`, `src/server/insights/extended/billDiffs.ts`, `src/server/insights/extended/contractingAtlas.ts`, `src/server/insights/extended/corporateDistress.ts`, `src/server/insights/extended/execLegFriction.ts`, `src/server/insights/extended/extendedHelpers.ts` *(type)*, `src/server/insights/extended/fecFaraEnforcement.ts`, `src/server/insights/extended/foreignFootprint.ts`, `src/server/insights/extended/gaoOversight.ts`, `src/server/insights/extended/judicialRecusal.ts`, `src/server/insights/extended/judiciaryPrecedent.ts`, `src/server/insights/extended/loperBrightRisk.ts`, `src/server/insights/extended/nonprofitGrantFlow.ts`, `src/server/insights/extended/officeSpending.ts`, `src/server/insights/extended/providerIntegrity.ts`, `src/server/insights/extended/telecomIndependent.ts`, `src/server/insights/extended/threeBranchTrading.ts`, `src/types/entities.ts` *(type)*
- **Imported by:** `src/server/insights/extended/extendedTransforms.test.ts`, `src/server/liveInsightsService.ts`

### `src/server/insights/extended/telecomIndependent.ts`
- **Layer:** L5 server-domain · **Lines:** 200 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `src/server/core/fccFilings.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/formatters.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/threeBranchTrading.ts`
- **Layer:** L5 server-domain · **Lines:** 185 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/server/insights/extended/extendedHelpers.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/insights/extended/registry.ts`

### `src/server/insights/mergedInsights.ts`
- **Layer:** L5 server-domain · **Lines:** 453 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/data/dashboardCatalog.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/homepageFormatting.ts`
- **Imported by:** `src/server/dossiers/linkValidator.test.ts`, `src/server/liveInsightsService.ts`

### `src/server/liveDataReadiness.test.ts`
- **Layer:** L5 server-domain · **Lines:** 154 · **Fan-out:** 6 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/data/dashboardDirectory.ts`, `src/server/insights/core/budgetInsight.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/server/liveInsightsService.ts`, `src/utils/precomputedTrails.ts`
- **Imports (external):** `node:assert/strict`, `node:fs`, `node:path`, `node:test`
- **Imported by:** *(none)*

### `src/server/liveInsightsService.ts`
- **Layer:** L5 server-domain · **Lines:** 270 · **Fan-out:** 15 · **Fan-in:** 4
- **Imports (internal):** `src/data/dashboardCatalog.ts`, `src/data/dashboardDirectory.ts`, `src/server/dashboardSources.ts`, `src/server/dossiers/linkValidator.ts`, `src/server/graph/graphStore.ts`, `src/server/insights/core/coreTypes.ts` *(type)*, `src/server/insights/core/registry.ts`, `src/server/insights/expanded/registry.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/server/insights/extended/registry.ts`, `src/server/insights/mergedInsights.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/types/entities.ts` *(type)*, `src/utils/ttlCache.ts`
- **Imported by:** `server.ts`, `src/server/insightBuilders.test.ts`, `src/server/liveDataReadiness.test.ts`, `src/server/routes/insightRoutes.ts`

### `src/server/logger.ts`
- **Layer:** L4 server-core · **Lines:** 40 · **Fan-out:** 0 · **Fan-in:** 43
- **Imports (internal):** *(none)*
- **Imported by:** `server.ts`, `src/server/activity/feedService.ts`, `src/server/catalogPreviewService.ts`, `src/server/crsTopicData.ts`, `src/server/dossiers/archetypes/atlasConceptDossier.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/archetypes/healthcareProviderDossier.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/explorers/datasets/budgetExplorer.ts`, `src/server/explorers/datasets/contractingAtlasExplorer.ts`, `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/explorers/datasets/execLegFrictionExplorer.ts`, `src/server/explorers/datasets/fecFaraEnforcementExplorer.ts`, `src/server/explorers/datasets/foreignFootprintExplorer.ts`, `src/server/explorers/datasets/gaoOversightExplorer.ts`, `src/server/explorers/datasets/healthcareExplorer.ts`, `src/server/explorers/datasets/hearingIntelligenceExplorer.ts`, `src/server/explorers/datasets/jfcCoalitionsExplorer.ts`, `src/server/explorers/datasets/judicialRecusalExplorer.ts`, `src/server/explorers/datasets/judiciaryPrecedentExplorer.ts`, `src/server/explorers/datasets/loperBrightRiskExplorer.ts`, `src/server/explorers/datasets/moneyInfluenceExplorer.ts`, `src/server/explorers/datasets/nonprofitGrantFlowExplorer.ts`, `src/server/explorers/datasets/officeSpendingExplorer.ts`, `src/server/explorers/datasets/providerIntegrityExplorer.ts`, `src/server/explorers/datasets/rulemakingExplorer.ts`, `src/server/explorers/datasets/scorecardsExplorer.ts`, `src/server/explorers/datasets/telecomIndependentExplorer.ts`, `src/server/explorers/datasets/threeBranchTradingExplorer.ts`, `src/server/explorers/explorerService.ts`, `src/server/extendedSearchService.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/eoArchive.ts`, `src/server/graph/graphSearch.ts`, `src/server/graph/graphStore.ts`, `src/server/insights/core/rulemakingInsight.ts`, `src/server/liveInsightsService.ts`, `src/server/precomputedTrailsService.ts`, `src/server/topics.ts`

### `src/server/manifestService.ts`
- **Layer:** L4 server-core · **Lines:** 193 · **Fan-out:** 4 · **Fan-in:** 25
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/utils/civicPrimitives.ts`, `src/utils/ddkFetch.ts`, `src/utils/ttlCache.ts`
- **Imports (external):** `hyparquet`, `hyparquet-compressors`
- **Imported by:** `scripts/check-coverage.ts`, `scripts/check-schemas.ts`, `server.ts`, `src/server/activity/feedService.ts`, `src/server/catalogPreviewService.ts`, `src/server/crsTopicData.ts`, `src/server/crsTopicService.ts`, `src/server/dossiers/archetypes/atlasConceptDossier.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/archetypes/healthcareProviderDossier.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/explorers/explorerCore.ts` *(type)*, `src/server/explorers/explorerService.ts`, `src/server/extendedSearchService.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/eoArchive.ts`, `src/server/graph/graphIndexBuilders.ts` *(type)*, `src/server/graph/graphStore.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/graph/parquetLoaders.ts` *(type)*, `src/server/insights/core/coreTypes.ts` *(type)*, `src/server/liveInsightsService.ts`

### `src/server/precomputedTrailsService.ts`
- **Layer:** L5 server-domain · **Lines:** 192 · **Fan-out:** 7 · **Fan-in:** 4
- **Imports (internal):** `src/server/graph/graphStore.ts`, `src/server/logger.ts`, `src/types/catalog.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/precomputedTrails.ts`, `src/utils/ttlCache.ts`
- **Imports (external):** `node:fs`, `node:path`
- **Imported by:** `server.ts`, `src/server/routes/catalogRoutes.ts`, `src/server/routes/entityRoutes.ts`, `src/server/routes/insightRoutes.ts`

### `src/server/publishedSummaries.test.ts`
- **Layer:** L5 server-domain · **Lines:** 92 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/publishedSummaries.ts`, `src/utils/ddkBridge.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/publishedSummaries.ts`
- **Layer:** L5 server-domain · **Lines:** 71 · **Fan-out:** 0 · **Fan-in:** 3
- **Imports (internal):** *(none)*
- **Imports (external):** `hyparquet`
- **Imported by:** `src/server/insights/extended/corporateDistress.ts`, `src/server/insights/extended/providerIntegrity.ts`, `src/server/publishedSummaries.test.ts`

### `src/server/routes/catalogRoutes.ts`
- **Layer:** L5 server-domain · **Lines:** 131 · **Fan-out:** 8 · **Fan-in:** 1
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/server/catalogPreviewService.ts`, `src/server/graph/graphSearch.ts`, `src/server/graph/graphStore.ts`, `src/server/httpHelpers.ts`, `src/server/precomputedTrailsService.ts`, `src/types/navigation.ts` *(type)*, `src/utils/ddkBridge.ts`
- **Imports (external):** `express`
- **Imported by:** `server.ts`

### `src/server/routes/entityRoutes.ts`
- **Layer:** L5 server-domain · **Lines:** 106 · **Fan-out:** 7 · **Fan-in:** 1
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/registry.ts`, `src/server/graph/graphQueries.ts`, `src/server/httpHelpers.ts`, `src/server/precomputedTrailsService.ts`, `src/types/navigation.ts` *(type)*
- **Imports (external):** `express`
- **Imported by:** `server.ts`

### `src/server/routes/graphRoutes.ts`
- **Layer:** L5 server-domain · **Lines:** 222 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/server/graph/graphQueries.ts`, `src/server/graph/graphSearch.ts`, `src/server/graph/graphStore.ts`, `src/server/httpHelpers.ts`
- **Imports (external):** `express`
- **Imported by:** `server.ts`

### `src/server/routes/insightRoutes.ts`
- **Layer:** L5 server-domain · **Lines:** 163 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `src/server/activity/feedService.ts`, `src/server/explorers/explorerService.ts`, `src/server/httpHelpers.ts`, `src/server/liveInsightsService.ts`, `src/server/precomputedTrailsService.ts`, `src/server/topicBriefingService.ts`
- **Imports (external):** `express`
- **Imported by:** `server.ts`

### `src/server/securityHeaders.test.ts`
- **Layer:** L5 server-domain · **Lines:** 28 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/server/httpHelpers.ts`
- **Imports (external):** `express`, `node:assert/strict`, `node:net`, `node:test`
- **Imported by:** *(none)*

### `src/server/staleFallback.test.ts`
- **Layer:** L5 server-domain · **Lines:** 94 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/server/graph/staleFallback.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/topicBriefingService.ts`
- **Layer:** L5 server-domain · **Lines:** 16 · **Fan-out:** 2 · **Fan-in:** 1
- **Imports (internal):** `src/server/crsTopicService.ts`, `src/types/entities.ts` *(type)*
- **Imported by:** `src/server/routes/insightRoutes.ts`

### `src/server/topics.ts`
- **Layer:** L5 server-domain · **Lines:** 250 · **Fan-out:** 7 · **Fan-in:** 5
- **Imports (internal):** `src/server/logger.ts`, `src/types/entities.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/discovery.test.ts`, `src/server/dossiers/archetypes/atlasConceptDossier.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/graph/graphTypes.ts` *(type)*

### `src/test/domSetup.ts`
- **Layer:** L7 test-helper · **Lines:** 105 · **Fan-out:** 0 · **Fan-in:** 10
- **Imports (internal):** *(none)*
- **Imports (external):** `happy-dom`
- **Imported by:** `src/components/DdkEtlDrawer.test.tsx`, `src/components/LiveArchetypeView.test.tsx`, `src/components/search/SearchDirectoryMatchesSection.test.tsx`, `src/components/SearchBar.test.tsx`, `src/components/TopicLensView.test.tsx`, `src/components/ui/AsyncState.test.tsx`, `src/components/ui/CopyButton.test.tsx`, `src/components/ui/ExternalLink.test.tsx`, `src/components/ui/TermDef.test.tsx`, `src/hooks/useCivicRouter.test.tsx`

### `src/types/catalog.ts`
- **Layer:** L1 types · **Lines:** 216 · **Fan-out:** 1 · **Fan-in:** 27
- **Imports (internal):** `src/types/navigation.ts` *(type)*
- **Imported by:** `scripts/precompute-trails.ts` *(type)*, `src/App.tsx` *(type)*, `src/components/AppMainRouter.tsx` *(type)*, `src/components/blocks/CatalogTablesBlock.tsx` *(type)*, `src/components/BuildWithAiDialog.tsx` *(type)*, `src/components/DdkEtlDrawer.tsx` *(type)*, `src/components/drawer/DrawerCatalogLinksBar.tsx` *(type)*, `src/components/drawer/DrawerOutputPanel.tsx` *(type)*, `src/components/drawer/DrawerTablesAndJoinsPanel.tsx` *(type)*, `src/components/drawer/DrawerTrailsPanel.tsx` *(type)*, `src/components/home/HomeCatalogAccessStrip.tsx` *(type)*, `src/components/InsightDashboardView.tsx` *(type)*, `src/components/SearchHomeView.tsx` *(type)*, `src/hooks/useCivicAppBootstrap.ts` *(type)*, `src/hooks/useDdkDrawerState.ts` *(type)*, `src/server/catalogPreviewService.ts` *(type)*, `src/server/graph/graphIndexBuilders.ts` *(type)*, `src/server/graph/graphStore.ts` *(type)*, `src/server/graph/graphTypes.ts` *(type)*, `src/server/precomputedTrailsService.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/utils/ddkBridge.ts` *(type)*, `src/utils/drawerSnippetBuilder.ts` *(type)*, `src/utils/federationGraph.ts` *(type)*, `src/utils/multiCatalogClient.ts` *(type)*, `src/utils/precomputedTrails.test.ts` *(type)*, `src/utils/precomputedTrails.ts` *(type)*

### `src/types/coverage.ts`
- **Layer:** L1 types · **Lines:** 51 · **Fan-out:** 0 · **Fan-in:** 19
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/ui/StatTile.tsx` *(type)*, `src/server/core/parquetSlice.ts` *(type)*, `src/server/dossiers/archetypes/billDiffDossier.ts` *(type)*, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts` *(type)*, `src/server/dossiers/archetypes/courtCaseDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalJudgeDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalRuleDossier.ts` *(type)*, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts` *(type)*, `src/server/dossiers/archetypes/healthcareProviderDossier.ts` *(type)*, `src/server/dossiers/archetypes/hearingVideoDossier.ts` *(type)*, `src/server/dossiers/archetypes/hospitalResearchDossier.ts` *(type)*, `src/server/dossiers/archetypes/memberOfCongressDossier.ts` *(type)*, `src/server/dossiers/archetypes/nonprofit527Dossier.ts` *(type)*, `src/server/dossiers/archetypes/pacCommitteeDossier.ts` *(type)*, `src/server/dossiers/archetypes/placeDistrictDossier.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/coverageDisplay.ts` *(type)*, `src/utils/multiCatalogClient.ts` *(dyn)*

### `src/types/entities.ts`
- **Layer:** L1 types · **Lines:** 440 · **Fan-out:** 4 · **Fan-in:** 172
- **Imports (internal):** `src/types/catalog.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*
- **Imported by:** `scripts/check-coverage.ts` *(type)*, `scripts/check-ia.ts` *(type)*, `scripts/check-search.ts` *(type)*, `src/App.tsx` *(type)*, `src/components/ActivityPageView.tsx` *(type)*, `src/components/AppMainRouter.tsx` *(type)*, `src/components/archetype/DossierEmptyNotice.tsx` *(type)*, `src/components/archetype/DossierHeader.tsx` *(type)*, `src/components/archetype/DossierLineageAndPaths.tsx` *(type)*, `src/components/archetype/DossierRelationshipsSection.tsx` *(type)*, `src/components/archetype/DossierStatsStrip.tsx` *(type)*, `src/components/blocks/DashboardShell.tsx` *(type)*, `src/components/blocks/eo/EoDocumentBodySection.tsx` *(type)*, `src/components/blocks/eo/EoReferencesSection.tsx` *(type)*, `src/components/blocks/ExecutiveOrderDocumentBlock.tsx` *(type)*, `src/components/blocks/explorer/ExplorerFilterBar.tsx` *(type)*, `src/components/DashboardsIndexView.tsx` *(type)*, `src/components/home/HomeActivityFeedSection.tsx` *(type)*, `src/components/home/HomeActivityRow.tsx` *(type)*, `src/components/home/HomeDashboardCard.tsx` *(type)*, `src/components/home/HomeDashboardsSection.tsx` *(type)*, `src/components/home/HomeHeroSection.tsx` *(type)*, `src/components/home/HomeTopicsSection.tsx` *(type)*, `src/components/InsightDashboardView.tsx` *(type)*, `src/components/LiveArchetypeView.test.tsx` *(type)*, `src/components/LiveArchetypeView.tsx` *(type)*, `src/components/NotFoundView.tsx` *(type)*, `src/components/search/SearchDashboardsSection.tsx` *(type)*, `src/components/search/SearchDirectoryMatchesSection.test.tsx` *(type)*, `src/components/search/SearchDirectoryMatchesSection.tsx` *(type)*, `src/components/SearchBar.test.tsx` *(type)*, `src/components/SearchBar.tsx` *(type)*, `src/components/SearchHomeView.tsx` *(type)*, `src/components/SearchResultsView.tsx` *(type)*, `src/components/topic/TopicBriefingOverview.tsx` *(type)*, `src/components/TopicLensView.test.tsx` *(type)*, `src/components/TopicLensView.tsx` *(type)*, `src/components/TopicsIndexView.tsx` *(type)*, `src/components/ui/NextQuestions.tsx` *(type)*, `src/data/dashboardDirectory.ts` *(type)*, `src/hooks/useArchetypeDossier.ts` *(type)*, `src/hooks/useCivicAppBootstrap.ts` *(type)*, `src/hooks/useCivicRouter.test.tsx` *(type)*, `src/hooks/useCivicRouter.ts` *(type)*, `src/hooks/useLiveExplorer.ts` *(type)*, `src/hooks/useSearchBarState.ts` *(type)*, `src/hooks/useSearchResults.ts` *(type)*, `src/hooks/useTopicBriefing.ts` *(type)*, `src/server/activity/activityHelpers.ts` *(type)*, `src/server/activity/activityTransforms.test.ts` *(type)*, `src/server/activity/feedService.ts` *(type)*, `src/server/activity/streams/committeeReportsStream.ts` *(type)*, `src/server/activity/streams/courtDocketsStream.ts` *(type)*, `src/server/activity/streams/executiveOrdersStream.ts` *(type)*, `src/server/activity/streams/faraPrincipalsStream.ts` *(type)*, `src/server/activity/streams/fccStream.ts` *(type)*, `src/server/activity/streams/fecMattersStream.ts` *(type)*, `src/server/activity/streams/gaoRecommendationsStream.ts` *(type)*, `src/server/activity/streams/oiraStream.ts` *(type)*, `src/server/activity/streams/policyStatementsStream.ts` *(type)*, `src/server/activity/streams/scdbCasesStream.ts` *(type)*, `src/server/activity/streams/senateDisclosuresStream.ts` *(type)*, `src/server/crsTopicService.ts` *(type)*, `src/server/dashboardSources.ts` *(type)*, `src/server/directory.ts` *(type)*, `src/server/dossiers/archetypes/atlasConceptDossier.ts` *(type)*, `src/server/dossiers/archetypes/billDiffDossier.ts` *(type)*, `src/server/dossiers/archetypes/courtCaseDossier.ts` *(type)*, `src/server/dossiers/archetypes/entityGraphDossier.ts` *(type)*, `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts` *(type)*, `src/server/dossiers/archetypes/executiveOrderDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalAgencyDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalAgencyMatching.ts` *(type)*, `src/server/dossiers/archetypes/federalAgencyTables.ts` *(type)*, `src/server/dossiers/archetypes/federalJudgeDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalRuleDossier.ts` *(type)*, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts` *(type)*, `src/server/dossiers/archetypes/healthcareProviderDossier.ts` *(type)*, `src/server/dossiers/archetypes/hearingVideoDossier.ts` *(type)*, `src/server/dossiers/archetypes/hospitalResearchDossier.ts` *(type)*, `src/server/dossiers/archetypes/memberOfCongressDossier.ts` *(type)*, `src/server/dossiers/archetypes/nonprofit527Dossier.ts` *(type)*, `src/server/dossiers/archetypes/pacCommitteeDossier.ts` *(type)*, `src/server/dossiers/archetypes/placeDistrictDossier.ts` *(type)*, `src/server/dossiers/archetypes/popularActDossier.ts` *(type)*, `src/server/dossiers/batch1Dossiers.test.ts` *(type)*, `src/server/dossiers/dossierContext.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts` *(type)*, `src/server/dossiers/linkValidator.test.ts` *(type)*, `src/server/dossiers/linkValidator.ts` *(type)*, `src/server/dossiers/registry.ts` *(type)*, `src/server/explorers/canonicalExplorerRegistry.ts` *(type)*, `src/server/explorers/datasets/billDiffsExplorer.ts` *(type)*, `src/server/explorers/datasets/budgetExplorer.ts` *(type)*, `src/server/explorers/datasets/contractingAtlasExplorer.ts` *(type)*, `src/server/explorers/datasets/corporateDistressExplorer.ts` *(type)*, `src/server/explorers/datasets/execLegFrictionExplorer.ts` *(type)*, `src/server/explorers/datasets/fecFaraEnforcementExplorer.ts` *(type)*, `src/server/explorers/datasets/foreignFootprintExplorer.ts` *(type)*, `src/server/explorers/datasets/healthcareExplorer.ts` *(type)*, `src/server/explorers/datasets/judicialRecusalExplorer.ts` *(type)*, `src/server/explorers/datasets/moneyInfluenceExplorer.ts` *(type)*, `src/server/explorers/datasets/nonprofitGrantFlowExplorer.ts` *(type)*, `src/server/explorers/datasets/officeSpendingExplorer.ts` *(type)*, `src/server/explorers/datasets/preFlaggedConflictsExplorer.ts` *(type)*, `src/server/explorers/datasets/providerIntegrityExplorer.ts` *(type)*, `src/server/explorers/datasets/revolvingDoorExplorer.ts` *(type)*, `src/server/explorers/datasets/rulemakingExplorer.ts` *(type)*, `src/server/explorers/datasets/threeBranchTradingExplorer.ts` *(type)*, `src/server/explorers/explorerCore.ts` *(type)*, `src/server/explorers/explorerService.ts` *(type)*, `src/server/extendedSearchService.ts` *(type)*, `src/server/graph/graphIndexBuilders.ts` *(type)*, `src/server/graph/graphSearch.ts` *(type)*, `src/server/insights/core/budgetInsight.ts` *(type)*, `src/server/insights/core/coreTypes.ts` *(type)*, `src/server/insights/core/healthcareInsight.ts` *(type)*, `src/server/insights/core/moneyInsight.ts` *(type)*, `src/server/insights/core/revolvingDoorInsight.ts` *(type)*, `src/server/insights/core/rulemakingInsight.ts` *(type)*, `src/server/insights/core/scorecardsInsight.ts` *(type)*, `src/server/insights/expanded/agencyLineageExpandedInsight.ts` *(type)*, `src/server/insights/expanded/catalogIntegrityExpandedInsight.ts` *(type)*, `src/server/insights/expanded/corporateShadowExpandedInsight.ts` *(type)*, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/server/insights/expanded/hearingIntelligenceExpandedInsight.ts` *(type)*, `src/server/insights/expanded/jfcCoalitionsExpandedInsight.ts` *(type)*, `src/server/insights/expanded/ownershipInterlocksExpandedInsight.ts` *(type)*, `src/server/insights/expanded/popularActChurnExpandedInsight.ts` *(type)*, `src/server/insights/expanded/preFlaggedConflictsExpandedInsight.ts` *(type)*, `src/server/insights/expanded/registry.ts` *(type)*, `src/server/insights/expanded/topicAtlasExpandedInsight.ts` *(type)*, `src/server/insights/extended/billDiffs.ts` *(type)*, `src/server/insights/extended/contractingAtlas.ts` *(type)*, `src/server/insights/extended/corporateDistress.ts` *(type)*, `src/server/insights/extended/execLegFriction.ts` *(type)*, `src/server/insights/extended/extendedHelpers.ts` *(type)*, `src/server/insights/extended/extendedTransforms.test.ts` *(type)*, `src/server/insights/extended/fecFaraEnforcement.ts` *(type)*, `src/server/insights/extended/foreignFootprint.ts` *(type)*, `src/server/insights/extended/gaoOversight.ts` *(type)*, `src/server/insights/extended/judicialRecusal.ts` *(type)*, `src/server/insights/extended/judiciaryPrecedent.ts` *(type)*, `src/server/insights/extended/loperBrightRisk.ts` *(type)*, `src/server/insights/extended/nonprofitGrantFlow.ts` *(type)*, `src/server/insights/extended/officeSpending.ts` *(type)*, `src/server/insights/extended/providerIntegrity.ts` *(type)*, `src/server/insights/extended/registry.ts` *(type)*, `src/server/insights/extended/telecomIndependent.ts` *(type)*, `src/server/insights/extended/threeBranchTrading.ts` *(type)*, `src/server/insights/mergedInsights.ts` *(type)*, `src/server/liveInsightsService.ts` *(type)*, `src/server/precomputedTrailsService.ts` *(type)*, `src/server/topicBriefingService.ts` *(type)*, `src/server/topics.ts` *(type)*, `src/utils/atAGlanceSummary.test.ts` *(type)*, `src/utils/dashboardNextQuestions.ts` *(type)*, `src/utils/dashboardUx.test.ts` *(type)*, `src/utils/ddkBridge.ts` *(type)*, `src/utils/dossierAppearsIn.ts` *(type)*, `src/utils/downloadFile.ts` *(type)*, `src/utils/executiveOrderParser.ts` *(type)*, `src/utils/homepageFormatting.ts` *(type)*, `src/utils/liveInsightsClient.ts` *(type)*, `src/utils/multiCatalogClient.ts` *(dyn)*, `src/utils/precomputedTrails.test.ts` *(type)*, `src/utils/precomputedTrails.ts` *(type)*, `src/utils/profileAtAGlance.ts` *(type)*, `src/utils/recordNextQuestions.ts` *(type)*, `src/utils/searchIntelligence.test.ts` *(type)*, `src/utils/searchIntelligence.ts` *(type)*, `src/utils/searchMatching.ts` *(type)*

### `src/types/graph.ts`
- **Layer:** L1 types · **Lines:** 203 · **Fan-out:** 1 · **Fan-in:** 33
- **Imports (internal):** `src/types/navigation.ts` *(type)*
- **Imported by:** `src/components/archetype/DossierRelationshipGroupRow.tsx` *(type)*, `src/components/archetype/DossierRelationshipsSection.tsx` *(type)*, `src/components/blocks/ConnectionTracerBlock.tsx` *(type)*, `src/components/blocks/tracer/TracerCorridorsTab.tsx` *(type)*, `src/components/blocks/tracer/TracerKeystonesTab.tsx` *(type)*, `src/components/blocks/tracer/TracerNodeAutocomplete.tsx` *(type)*, `src/components/blocks/tracer/TracerPathTab.tsx` *(type)*, `src/hooks/useArchetypeDossier.ts` *(type)*, `src/hooks/useConnectionTracer.ts` *(type)*, `src/server/dossiers/archetypes/entityGraphResolver.ts` *(type)*, `src/server/dossiers/archetypes/federalAgencyMatching.ts` *(type)*, `src/server/graph/graphIndexBuilders.ts` *(type)*, `src/server/graph/graphQueries.ts` *(type)*, `src/server/graph/graphSearch.ts` *(type)*, `src/server/graph/graphTypes.ts` *(type)*, `src/server/insights/expanded/expandedTransforms.test.ts` *(type)*, `src/server/topics.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/utils/batch1Records.test.ts` *(type)*, `src/utils/corridorGrouping.test.ts` *(type)*, `src/utils/corridorGrouping.ts` *(type)*, `src/utils/csrGraphIndex.test.ts` *(type)*, `src/utils/csrGraphIndex.ts` *(type)*, `src/utils/csrGraphPaths.ts` *(type)*, `src/utils/csrGraphState.ts` *(type)*, `src/utils/csrNeighborhoodAnalysis.ts` *(type)*, `src/utils/entityGraphMatching.test.ts` *(type)*, `src/utils/entityGraphMatching.ts` *(type)*, `src/utils/graphKernel.test.ts` *(type)*, `src/utils/graphKernel.ts` *(type)*, `src/utils/multiCatalogClient.ts` *(type)*, `src/utils/relationshipGrouping.test.ts` *(type)*, `src/utils/relationshipGrouping.ts` *(type)*

### `src/types/navigation.ts`
- **Layer:** L1 types · **Lines:** 181 · **Fan-out:** 0 · **Fan-in:** 102
- **Imports (internal):** *(none)*
- **Imported by:** `scripts/check-coverage.ts` *(type)*, `src/App.tsx` *(type)*, `src/components/ActionDestination.tsx` *(type)*, `src/components/ActivityPageView.tsx` *(type)*, `src/components/AppMainRouter.tsx` *(type)*, `src/components/archetype/DossierHeader.tsx` *(type)*, `src/components/archetype/DossierRelationshipGroupRow.tsx` *(type)*, `src/components/archetype/DossierRelationshipsSection.tsx` *(type)*, `src/components/blocks/CatalogTablesBlock.tsx` *(type)*, `src/components/blocks/ConnectionTracerBlock.tsx` *(type)*, `src/components/blocks/DashboardShell.tsx` *(type)*, `src/components/blocks/eo/EoReferencesSection.tsx` *(type)*, `src/components/blocks/ExecutiveOrderDocumentBlock.tsx` *(type)*, `src/components/CivicLink.tsx` *(type)*, `src/components/DashboardsIndexView.tsx` *(type)*, `src/components/DdkEtlDrawer.tsx` *(type)*, `src/components/drawer/DrawerTablesAndJoinsPanel.tsx` *(type)*, `src/components/home/HomeActivityFeedSection.tsx` *(type)*, `src/components/home/HomeActivityRow.tsx` *(type)*, `src/components/home/HomeDashboardsSection.tsx` *(type)*, `src/components/home/HomeHeroSection.tsx` *(type)*, `src/components/InsightDashboardView.tsx` *(type)*, `src/components/LiveArchetypeView.tsx` *(type)*, `src/components/NotFoundView.tsx` *(type)*, `src/components/search/SearchDirectoryMatchesSection.tsx` *(type)*, `src/components/SearchBar.tsx` *(type)*, `src/components/SearchHomeView.tsx` *(type)*, `src/components/SearchResultsView.tsx` *(type)*, `src/components/topic/TopicBriefingOverview.tsx` *(type)*, `src/components/TopicLensView.tsx` *(type)*, `src/components/TopicsIndexView.tsx` *(type)*, `src/context/CivicNavigationContext.tsx` *(type)*, `src/data/archetypeRegistry.ts` *(type)*, `src/data/dashboardDirectory.ts` *(type)*, `src/data/recordTypeLabels.ts` *(type)*, `src/data/searchAliases.ts` *(type)*, `src/hooks/useArchetypeDossier.ts` *(type)*, `src/hooks/useCivicRouter.ts` *(type)*, `src/hooks/useConnectionTracer.ts` *(type)*, `src/hooks/useDdkDrawerState.ts` *(type)*, `src/hooks/useSearchBarState.ts` *(type)*, `src/server/dashboardSources.ts` *(type)*, `src/server/directory.ts` *(type)*, `src/server/dossiers/archetypes/billDiffDossier.ts` *(type)*, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts` *(type)*, `src/server/dossiers/archetypes/courtCaseDossier.ts` *(type)*, `src/server/dossiers/archetypes/entityGraphResolver.ts` *(type)*, `src/server/dossiers/archetypes/executiveOrderDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalJudgeDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalRuleDossier.ts` *(type)*, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts` *(type)*, `src/server/dossiers/archetypes/healthcareProviderDossier.ts` *(type)*, `src/server/dossiers/archetypes/hearingVideoDossier.ts` *(type)*, `src/server/dossiers/archetypes/hospitalResearchDossier.ts` *(type)*, `src/server/dossiers/archetypes/memberOfCongressDossier.ts` *(type)*, `src/server/dossiers/archetypes/nonprofit527Dossier.ts` *(type)*, `src/server/dossiers/archetypes/pacCommitteeDossier.ts` *(type)*, `src/server/dossiers/archetypes/placeDistrictDossier.ts` *(type)*, `src/server/dossiers/archetypes/popularActDossier.ts` *(type)*, `src/server/dossiers/dossierContext.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts` *(type)*, `src/server/dossiers/linkValidator.ts` *(type)*, `src/server/dossiers/registry.ts` *(type)*, `src/server/explorers/datasets/billDiffsExplorer.ts` *(type)*, `src/server/explorers/datasets/corporateDistressExplorer.ts` *(type)*, `src/server/explorers/datasets/healthcareExplorer.ts` *(type)*, `src/server/explorers/datasets/judicialRecusalExplorer.ts` *(type)*, `src/server/explorers/datasets/loperBrightRiskExplorer.ts` *(type)*, `src/server/explorers/datasets/popularActChurnExplorer.ts` *(type)*, `src/server/explorers/datasets/revolvingDoorExplorer.ts` *(type)*, `src/server/explorers/datasets/telecomIndependentExplorer.ts` *(type)*, `src/server/explorers/datasets/threeBranchTradingExplorer.ts` *(type)*, `src/server/explorers/datasets/topicAtlasExplorer.ts` *(type)*, `src/server/explorers/explorerCore.ts` *(type)*, `src/server/explorers/explorerEntityLinking.ts` *(type)*, `src/server/graph/graphIndexBuilders.ts` *(type)*, `src/server/graph/graphQueries.ts` *(type)*, `src/server/graph/staleFallback.ts` *(type)*, `src/server/insights/core/rulemakingInsight.ts` *(type)*, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/server/insights/extended/extendedHelpers.ts` *(type)*, `src/server/insights/mergedInsights.ts` *(type)*, `src/server/precomputedTrailsService.ts` *(type)*, `src/server/routes/catalogRoutes.ts` *(type)*, `src/server/routes/entityRoutes.ts` *(type)*, `src/server/topics.ts` *(type)*, `src/types/catalog.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/dataTypeVisuals.ts` *(type)*, `src/utils/ddkBridge.test.ts` *(type)*, `src/utils/ddkBridge.ts` *(type)*, `src/utils/destinationModel.ts` *(type)*, `src/utils/drawerSnippetBuilder.ts` *(type)*, `src/utils/entityLinkResolver.ts` *(type)*, `src/utils/homepageFormatting.ts` *(type)*, `src/utils/multiCatalogClient.ts` *(type)*, `src/utils/precomputedTrails.ts` *(type)*, `src/utils/profileAtAGlance.ts` *(type)*, `src/utils/recordNextQuestions.ts` *(type)*, `src/utils/searchIntelligence.ts` *(type)*

### `src/types/visualizations.ts`
- **Layer:** L1 types · **Lines:** 350 · **Fan-out:** 2 · **Fan-in:** 74
- **Imports (internal):** `src/types/coverage.ts` *(type)*, `src/types/navigation.ts` *(type)*
- **Imported by:** `src/components/archetype/DossierEvidenceTable.tsx` *(type)*, `src/components/blocks/charts/BarLineComboChart.tsx` *(type)*, `src/components/blocks/charts/BenchmarkBarChart.tsx` *(type)*, `src/components/blocks/charts/HorizontalComparisonChart.tsx` *(type)*, `src/components/blocks/charts/PolarizationDumbbellChart.tsx` *(type)*, `src/components/blocks/charts/StackedCompositionChart.tsx` *(type)*, `src/components/blocks/ComparisonChartBlock.tsx` *(type)*, `src/components/blocks/DashboardShell.tsx` *(type)*, `src/components/blocks/DataTableBlock.tsx` *(type)*, `src/components/blocks/ProportionalBarBlock.tsx` *(type)*, `src/components/blocks/ScorecardListBlock.tsx` *(type)*, `src/components/blocks/table/DataTableCell.tsx` *(type)*, `src/components/blocks/table/DataTableToolbar.tsx` *(type)*, `src/components/blocks/TableVisualizers.tsx` *(type)*, `src/components/blocks/UnifiedLiveExplorerBlock.tsx` *(type)*, `src/components/blocks/visualizers/BubbleScatterVisual.tsx` *(type)*, `src/components/blocks/visualizers/CoverageGridVisual.tsx` *(type)*, `src/components/blocks/visualizers/DumbbellVisual.tsx` *(type)*, `src/components/blocks/visualizers/RangeBarVisual.tsx` *(type)*, `src/components/blocks/visualizers/RankedBarVisual.tsx` *(type)*, `src/components/blocks/visualizers/StackedSplitVisual.tsx` *(type)*, `src/components/blocks/visualizers/ThresholdBarsVisual.tsx` *(type)*, `src/data/expandedInsightsRegistry.ts` *(type)*, `src/server/crsTopicService.ts` *(type)*, `src/server/directory.ts` *(type)*, `src/server/dossiers/archetypes/billDiffDossier.ts` *(type)*, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts` *(type)*, `src/server/dossiers/archetypes/courtCaseDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalJudgeDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalRuleDossier.ts` *(type)*, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts` *(type)*, `src/server/dossiers/archetypes/healthcareProviderDossier.ts` *(type)*, `src/server/dossiers/archetypes/hearingVideoDossier.ts` *(type)*, `src/server/dossiers/archetypes/hospitalResearchDossier.ts` *(type)*, `src/server/dossiers/archetypes/memberOfCongressDossier.ts` *(type)*, `src/server/dossiers/archetypes/nonprofit527Dossier.ts` *(type)*, `src/server/dossiers/archetypes/pacCommitteeDossier.ts` *(type)*, `src/server/dossiers/archetypes/placeDistrictDossier.ts` *(type)*, `src/server/explorers/explorerCore.ts` *(type)*, `src/server/explorers/explorerService.ts` *(type)*, `src/server/explorers/explorerTransforms.test.ts` *(type)*, `src/server/insights/core/budgetInsight.ts` *(type)*, `src/server/insights/core/healthcareInsight.ts` *(type)*, `src/server/insights/core/moneyInsight.ts` *(type)*, `src/server/insights/core/revolvingDoorInsight.ts` *(type)*, `src/server/insights/core/rulemakingInsight.ts` *(type)*, `src/server/insights/core/scorecardsInsight.ts` *(type)*, `src/server/insights/extended/billDiffs.ts` *(type)*, `src/server/insights/extended/contractingAtlas.ts` *(type)*, `src/server/insights/extended/execLegFriction.ts` *(type)*, `src/server/insights/extended/extendedHelpers.ts` *(type)*, `src/server/insights/extended/fecFaraEnforcement.ts` *(type)*, `src/server/insights/extended/foreignFootprint.ts` *(type)*, `src/server/insights/extended/gaoOversight.ts` *(type)*, `src/server/insights/extended/judicialRecusal.ts` *(type)*, `src/server/insights/extended/judiciaryPrecedent.ts` *(type)*, `src/server/insights/extended/loperBrightRisk.ts` *(type)*, `src/server/insights/extended/nonprofitGrantFlow.ts` *(type)*, `src/server/insights/extended/officeSpending.ts` *(type)*, `src/server/insights/extended/telecomIndependent.ts` *(type)*, `src/server/insights/extended/threeBranchTrading.ts` *(type)*, `src/server/insights/mergedInsights.ts` *(type)*, `src/server/topics.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/utils/atAGlanceSummary.ts` *(type)*, `src/utils/comparisonChartGeometry.test.ts` *(type)*, `src/utils/comparisonChartGeometry.ts` *(type)*, `src/utils/coverageDisplay.ts` *(type)*, `src/utils/ddkBridge.ts` *(type)*, `src/utils/federalAgencyProfile.ts` *(type)*, `src/utils/graphKernel.ts` *(type)*, `src/utils/profileAtAGlance.ts` *(type)*, `src/utils/tableVisualizerGeometry.test.ts` *(type)*, `src/utils/tableVisualizerGeometry.ts` *(type)*

### `src/utils/aiPromptBuilder.test.ts`
- **Layer:** L3 utils · **Lines:** 55 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/aiPromptBuilder.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/aiPromptBuilder.ts`
- **Layer:** L3 utils · **Lines:** 88 · **Fan-out:** 1 · **Fan-in:** 4
- **Imports (internal):** `src/config/catalogUrls.ts`
- **Imported by:** `src/components/BuildWithAiDialog.tsx`, `src/components/dialog/BuildWithAiPromptControls.tsx`, `src/components/home/HomeDashboardsSection.tsx`, `src/utils/aiPromptBuilder.test.ts`

### `src/utils/api.ts`
- **Layer:** L3 utils · **Lines:** 160 · **Fan-out:** 1 · **Fan-in:** 6
- **Imports (internal):** `src/utils/userSafeError.ts`
- **Imported by:** `src/components/blocks/explorer/ExplorerFilterBar.tsx`, `src/hooks/useDdkDrawerState.ts`, `src/utils/ddkBridge.ts`, `src/utils/liveInsightsClient.ts`, `src/utils/multiCatalogClient.ts`, `src/utils/userSafeError.test.ts`

### `src/utils/atAGlanceSummary.test.ts`
- **Layer:** L3 utils · **Lines:** 290 · **Fan-out:** 5 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/data/dashboardDirectory.ts`, `src/data/recordTypeLabels.ts`, `src/types/entities.ts` *(type)*, `src/utils/atAGlanceSummary.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/atAGlanceSummary.ts`
- **Layer:** L3 utils · **Lines:** 541 · **Fan-out:** 5 · **Fan-in:** 4
- **Imports (internal):** `src/data/dashboardCatalog.ts`, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`, `src/utils/profileAtAGlance.ts`
- **Imported by:** `src/components/archetype/DossierHeader.tsx`, `src/components/InsightDashboardView.tsx`, `src/components/LiveArchetypeView.tsx`, `src/utils/atAGlanceSummary.test.ts`

### `src/utils/batch1Records.test.ts`
- **Layer:** L3 utils · **Lines:** 256 · **Fan-out:** 11 · **Fan-in:** 0
- **Imports (internal):** `src/types/graph.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts` *(dyn)*, `src/utils/csrGraphIndex.ts`, `src/utils/displayNormalization.ts`, `src/utils/districtParser.ts`, `src/utils/dossierAppearsIn.ts` *(dyn)*, `src/utils/executiveOrderParser.ts`, `src/utils/federalAgencyMatching.ts` *(dyn)*, `src/utils/graphKernel.ts`, `src/utils/relationshipGrouping.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/chartMath.test.ts`
- **Layer:** L3 utils · **Lines:** 71 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/chartMath.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/chartMath.ts`
- **Layer:** L3 utils · **Lines:** 199 · **Fan-out:** 0 · **Fan-in:** 10
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/blocks/charts/HorizontalComparisonChart.tsx`, `src/components/blocks/charts/PolarizationDumbbellChart.tsx`, `src/components/blocks/table/DataTableCell.tsx`, `src/components/blocks/visualizers/DumbbellVisual.tsx`, `src/components/blocks/visualizers/RangeBarVisual.tsx`, `src/server/insights/core/budgetInsight.ts`, `src/server/insights/core/scorecardsInsight.ts`, `src/utils/chartMath.test.ts`, `src/utils/comparisonChartGeometry.ts`, `src/utils/tableVisualizerGeometry.ts`

### `src/utils/civicLabelFormatters.ts`
- **Layer:** L3 utils · **Lines:** 355 · **Fan-out:** 2 · **Fan-in:** 28
- **Imports (internal):** `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/components/archetype/DossierRelationshipGroupRow.tsx`, `src/server/activity/streams/policyStatementsStream.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/courtCaseDossier.ts`, `src/server/dossiers/archetypes/federalJudgeDossier.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/archetypes/hearingVideoDossier.ts`, `src/server/dossiers/archetypes/hospitalResearchDossier.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/nonprofit527Dossier.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/explorers/datasets/contractingAtlasExplorer.ts`, `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/explorers/datasets/execLegFrictionExplorer.ts`, `src/server/explorers/datasets/fecFaraEnforcementExplorer.ts`, `src/server/explorers/datasets/loperBrightRiskExplorer.ts`, `src/server/explorers/datasets/revolvingDoorExplorer.ts`, `src/server/explorers/datasets/threeBranchTradingExplorer.ts`, `src/server/explorers/explorerCore.ts`, `src/server/explorers/explorerEntityLinking.ts`, `src/server/explorers/explorerTransforms.test.ts`, `src/server/insights/extended/billDiffs.ts`, `src/utils/batch1Records.test.ts`, `src/utils/dashboardUx.test.ts`, `src/utils/displayNormalization.test.ts`, `src/utils/drawerSnippetBuilder.ts`

### `src/utils/civicPrimitives.test.ts`
- **Layer:** L3 utils · **Lines:** 149 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/civicPrimitives.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/civicPrimitives.ts`
- **Layer:** L3 utils · **Lines:** 287 · **Fan-out:** 0 · **Fan-in:** 98
- **Imports (internal):** *(none)*
- **Imported by:** `scripts/audit-dag-csv.ts`, `src/components/ui/ExternalLink.tsx`, `src/components/ui/StaleDataBanner.tsx`, `src/server/activity/activityHelpers.ts`, `src/server/activity/streams/courtDocketsStream.ts`, `src/server/activity/streams/executiveOrdersStream.ts`, `src/server/activity/streams/faraPrincipalsStream.ts`, `src/server/activity/streams/fecMattersStream.ts`, `src/server/activity/streams/gaoRecommendationsStream.ts`, `src/server/activity/streams/oiraStream.ts`, `src/server/activity/streams/policyStatementsStream.ts`, `src/server/activity/streams/scdbCasesStream.ts`, `src/server/activity/streams/senateDisclosuresStream.ts`, `src/server/core/fccFilings.ts`, `src/server/crsTopicData.ts`, `src/server/crsTopicService.ts`, `src/server/dossiers/archetypes/atlasConceptDossier.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/courtCaseDossier.ts`, `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts`, `src/server/dossiers/archetypes/federalAgencyTables.ts`, `src/server/dossiers/archetypes/federalJudgeDossier.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/archetypes/healthcareProviderDossier.ts`, `src/server/dossiers/archetypes/hearingVideoDossier.ts`, `src/server/dossiers/archetypes/hospitalResearchDossier.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/nonprofit527Dossier.ts`, `src/server/dossiers/archetypes/pacCommitteeDossier.ts`, `src/server/dossiers/archetypes/placeDistrictDossier.ts`, `src/server/dossiers/dossierTransforms.test.ts` *(dyn)*, `src/server/dossiers/linkValidator.ts`, `src/server/dossiers/registry.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/explorers/datasets/budgetExplorer.ts`, `src/server/explorers/datasets/contractingAtlasExplorer.ts`, `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/explorers/datasets/execLegFrictionExplorer.ts`, `src/server/explorers/datasets/fecFaraEnforcementExplorer.ts`, `src/server/explorers/datasets/foreignFootprintExplorer.ts`, `src/server/explorers/datasets/gaoOversightExplorer.ts`, `src/server/explorers/datasets/healthcareExplorer.ts`, `src/server/explorers/datasets/hearingIntelligenceExplorer.ts`, `src/server/explorers/datasets/jfcCoalitionsExplorer.ts`, `src/server/explorers/datasets/judicialRecusalExplorer.ts`, `src/server/explorers/datasets/judiciaryPrecedentExplorer.ts`, `src/server/explorers/datasets/loperBrightRiskExplorer.ts`, `src/server/explorers/datasets/moneyInfluenceExplorer.ts`, `src/server/explorers/datasets/nonprofitGrantFlowExplorer.ts`, `src/server/explorers/datasets/officeSpendingExplorer.ts`, `src/server/explorers/datasets/providerIntegrityExplorer.ts`, `src/server/explorers/datasets/rulemakingExplorer.ts`, `src/server/explorers/datasets/scorecardsExplorer.ts`, `src/server/explorers/datasets/telecomIndependentExplorer.ts`, `src/server/explorers/datasets/threeBranchTradingExplorer.ts`, `src/server/explorers/explorerCore.ts`, `src/server/explorers/explorerService.ts`, `src/server/extendedSearchMappers.ts`, `src/server/extendedSearchService.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/eoArchive.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/parquetLoaders.ts`, `src/server/insights/core/moneyInsight.ts`, `src/server/insights/core/revolvingDoorInsight.ts`, `src/server/insights/extended/billDiffs.ts`, `src/server/insights/extended/contractingAtlas.ts`, `src/server/insights/extended/corporateDistress.ts`, `src/server/insights/extended/execLegFriction.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/server/insights/extended/fecFaraEnforcement.ts`, `src/server/insights/extended/foreignFootprint.ts`, `src/server/insights/extended/gaoOversight.ts`, `src/server/insights/extended/judicialRecusal.ts`, `src/server/insights/extended/judiciaryPrecedent.ts`, `src/server/insights/extended/loperBrightRisk.ts`, `src/server/insights/extended/nonprofitGrantFlow.ts`, `src/server/insights/extended/officeSpending.ts`, `src/server/insights/extended/threeBranchTrading.ts`, `src/server/manifestService.ts`, `src/server/topics.ts`, `src/utils/atAGlanceSummary.ts`, `src/utils/batch1Records.test.ts` *(dyn)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.test.ts`, `src/utils/csrGraphIndex.ts`, `src/utils/ddkBridge.ts`, `src/utils/displayNormalization.ts`, `src/utils/districtParser.ts`, `src/utils/federalAgencyProfile.ts`, `src/utils/homepageFormatting.ts`, `src/utils/officialUrlComposer.ts`, `src/utils/searchIntelligence.ts`, `src/utils/searchMatching.ts`

### `src/utils/clipboard.test.ts`
- **Layer:** L3 utils · **Lines:** 29 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/clipboard.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/clipboard.ts`
- **Layer:** L3 utils · **Lines:** 27 · **Fan-out:** 0 · **Fan-in:** 3
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/BuildWithAiDialog.tsx`, `src/components/ui/CopyButton.tsx`, `src/utils/clipboard.test.ts`

### `src/utils/comparisonChartGeometry.test.ts`
- **Layer:** L3 utils · **Lines:** 162 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/types/visualizations.ts` *(type)*, `src/utils/comparisonChartGeometry.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/comparisonChartGeometry.ts`
- **Layer:** L3 utils · **Lines:** 435 · **Fan-out:** 2 · **Fan-in:** 4
- **Imports (internal):** `src/types/visualizations.ts` *(type)*, `src/utils/chartMath.ts`
- **Imported by:** `src/components/blocks/charts/BarLineComboChart.tsx`, `src/components/blocks/charts/BenchmarkBarChart.tsx`, `src/components/blocks/charts/StackedCompositionChart.tsx`, `src/utils/comparisonChartGeometry.test.ts`

### `src/utils/corridorGrouping.test.ts`
- **Layer:** L3 utils · **Lines:** 198 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/types/graph.ts` *(type)*, `src/utils/corridorGrouping.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/corridorGrouping.ts`
- **Layer:** L3 utils · **Lines:** 166 · **Fan-out:** 1 · **Fan-in:** 6
- **Imports (internal):** `src/types/graph.ts` *(type)*
- **Imported by:** `src/components/blocks/tracer/TracerCorridorCard.tsx` *(type)*, `src/components/blocks/tracer/TracerCorridorsTab.tsx` *(type)*, `src/components/blocks/tracer/TracerSharedConnectorCard.tsx`, `src/hooks/useConnectionTracer.ts`, `src/utils/corridorGrouping.test.ts`, `src/utils/csrNeighborhoodAnalysis.ts`

### `src/utils/coverageDisplay.test.ts`
- **Layer:** L3 utils · **Lines:** 142 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/coverageDisplay.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/coverageDisplay.ts`
- **Layer:** L3 utils · **Lines:** 187 · **Fan-out:** 2 · **Fan-in:** 12
- **Imports (internal):** `src/types/coverage.ts` *(type)*, `src/types/visualizations.ts` *(type)*
- **Imported by:** `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/blocks/explorer/ExplorerFilterBar.tsx`, `src/components/ui/StatTile.tsx`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/archetypes/healthcareProviderDossier.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/nonprofit527Dossier.ts`, `src/server/dossiers/archetypes/placeDistrictDossier.ts`, `src/server/explorers/explorerService.ts`, `src/utils/coverageDisplay.test.ts`

### `src/utils/csrGraphIndex.test.ts`
- **Layer:** L3 utils · **Lines:** 205 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/types/graph.ts` *(type)*, `src/utils/csrGraphIndex.ts`, `src/utils/csrGraphState.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/csrGraphIndex.ts`
- **Layer:** L3 utils · **Lines:** 389 · **Fan-out:** 6 · **Fan-in:** 7
- **Imports (internal):** `src/types/graph.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/csrGraphPaths.ts`, `src/utils/csrGraphState.ts`, `src/utils/csrNeighborhoodAnalysis.ts`, `src/utils/parquetRangeReader.ts`
- **Imported by:** `src/server/dossiers/batch1Dossiers.test.ts`, `src/server/explorers/batch1Explorers.test.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/insights/expanded/expandedTransforms.test.ts`, `src/utils/batch1Records.test.ts`, `src/utils/csrGraphIndex.test.ts`

### `src/utils/csrGraphPaths.ts`
- **Layer:** L3 utils · **Lines:** 255 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/types/graph.ts` *(type)*, `src/utils/csrGraphState.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/utils/csrGraphIndex.ts`

### `src/utils/csrGraphState.ts`
- **Layer:** L3 utils · **Lines:** 84 · **Fan-out:** 1 · **Fan-in:** 4
- **Imports (internal):** `src/types/graph.ts` *(type)*
- **Imported by:** `src/utils/csrGraphIndex.test.ts`, `src/utils/csrGraphIndex.ts`, `src/utils/csrGraphPaths.ts`, `src/utils/csrNeighborhoodAnalysis.ts`

### `src/utils/csrNeighborhoodAnalysis.ts`
- **Layer:** L3 utils · **Lines:** 532 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/types/graph.ts` *(type)*, `src/utils/corridorGrouping.ts`, `src/utils/csrGraphState.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/utils/csrGraphIndex.ts`

### `src/utils/dashboardNextQuestions.ts`
- **Layer:** L3 utils · **Lines:** 477 · **Fan-out:** 2 · **Fan-in:** 2
- **Imports (internal):** `src/data/dashboardCatalog.ts`, `src/types/entities.ts` *(type)*
- **Imported by:** `src/components/AppMainRouter.tsx`, `src/server/dossiers/linkValidator.test.ts`

### `src/utils/dashboardUx.test.ts`
- **Layer:** L3 utils · **Lines:** 140 · **Fan-out:** 10 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardCatalog.ts`, `src/data/dashboardDirectory.ts`, `src/server/insights/extended/billDiffs.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/ddkBridge.ts`, `src/utils/downloadFile.ts`, `src/utils/drawerSnippetBuilder.ts`, `src/utils/homepageFormatting.ts`, `src/utils/searchMatching.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/dataTypeVisuals.ts`
- **Layer:** L3 utils · **Lines:** 258 · **Fan-out:** 1 · **Fan-in:** 12
- **Imports (internal):** `src/types/navigation.ts` *(type)*
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/AppMainRouter.tsx`, `src/components/archetype/DossierHeader.tsx`, `src/components/home/HomeDashboardCard.tsx`, `src/components/home/HomeHeroSection.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/search/SearchDashboardsSection.tsx`, `src/components/search/SearchDirectoryMatchesSection.tsx`, `src/components/search/SearchSuggestionRow.tsx`, `src/hooks/useArchetypeDossier.ts`, `src/hooks/useCivicRouter.ts`, `src/utils/graphKernel.test.ts` *(dyn)*, `src/utils/recordNextQuestions.ts`

### `src/utils/ddkBridge.test.ts`
- **Layer:** L3 utils · **Lines:** 246 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/types/navigation.ts` *(type)*, `src/utils/ddkBridge.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/ddkBridge.ts`
- **Layer:** L3 utils · **Lines:** 641 · **Fan-out:** 8 · **Fan-in:** 15
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/types/catalog.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/api.ts`, `src/utils/civicPrimitives.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `src/App.tsx`, `src/components/blocks/CatalogTablesBlock.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/DdkEtlDrawer.tsx`, `src/components/Header.tsx`, `src/components/home/HomeCatalogAccessStrip.tsx`, `src/hooks/useCivicAppBootstrap.ts`, `src/hooks/useDdkDrawerState.ts`, `src/server/discovery.test.ts`, `src/server/publishedSummaries.test.ts`, `src/server/routes/catalogRoutes.ts`, `src/utils/dashboardUx.test.ts`, `src/utils/ddkBridge.test.ts`, `src/utils/downloadFile.ts`, `src/utils/drawerSnippetBuilder.ts`

### `src/utils/ddkFetch.test.ts`
- **Layer:** L3 utils · **Lines:** 89 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/ddkFetch.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/ddkFetch.ts`
- **Layer:** L3 utils · **Lines:** 163 · **Fan-out:** 1 · **Fan-in:** 6
- **Imports (internal):** `src/config/catalogUrls.ts`
- **Imported by:** `scripts/check-schemas.ts`, `scripts/precompute-trails.ts`, `src/server/graph/parquetLoaders.ts`, `src/server/manifestService.ts`, `src/utils/ddkFetch.test.ts`, `src/utils/parquetRangeReader.ts`

### `src/utils/destinationModel.test.ts`
- **Layer:** L3 utils · **Lines:** 182 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/destinationModel.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/destinationModel.ts`
- **Layer:** L3 utils · **Lines:** 405 · **Fan-out:** 1 · **Fan-in:** 25
- **Imports (internal):** `src/types/navigation.ts` *(type)*
- **Imported by:** `src/App.tsx`, `src/components/ActionDestination.tsx`, `src/components/AppMainRouter.tsx` *(type)*, `src/components/archetype/DossierHeader.tsx`, `src/components/archetype/DossierStatsStrip.tsx`, `src/components/blocks/DashboardShell.tsx`, `src/components/blocks/eo/EoDocumentBodySection.tsx`, `src/components/blocks/explorer/ExplorerFilterBar.tsx` *(type)*, `src/components/blocks/UnifiedLiveExplorerBlock.tsx` *(type)*, `src/components/Header.tsx`, `src/components/home/HomeDashboardCard.tsx`, `src/components/home/HomeHeroSection.tsx`, `src/components/InsightDashboardView.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/search/SearchDashboardsSection.tsx`, `src/components/search/SearchDirectoryMatchesSection.tsx`, `src/components/search/SearchSuggestionRow.tsx`, `src/components/topic/TopicBriefingOverview.tsx`, `src/components/ui/Breadcrumb.tsx`, `src/hooks/useArchetypeDossier.ts` *(type)*, `src/hooks/useCivicRouter.ts`, `src/hooks/useLiveExplorer.ts` *(type)*, `src/server/dossiers/linkValidator.test.ts`, `src/utils/destinationModel.test.ts`, `src/utils/entityLinkResolver.ts`

### `src/utils/displayNormalization.test.ts`
- **Layer:** L3 utils · **Lines:** 167 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/utils/civicLabelFormatters.ts`, `src/utils/displayNormalization.ts`, `src/utils/districtParser.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/displayNormalization.ts`
- **Layer:** L3 utils · **Lines:** 318 · **Fan-out:** 1 · **Fan-in:** 55
- **Imports (internal):** `src/utils/civicPrimitives.ts`
- **Imported by:** `src/components/archetype/DossierRelationshipGroupRow.tsx`, `src/components/blocks/tracer/TracerCorridorCard.tsx`, `src/components/blocks/tracer/TracerSharedConnectorCard.tsx`, `src/components/drawer/DrawerOutputPanel.tsx`, `src/server/catalogPreviewService.ts`, `src/server/crsTopicService.ts`, `src/server/dossiers/archetypes/atlasConceptDossier.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/courtCaseDossier.ts`, `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/archetypes/entityGraphResolver.ts`, `src/server/dossiers/archetypes/federalAgencyMatching.ts`, `src/server/dossiers/archetypes/federalJudgeDossier.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/archetypes/healthcareProviderDossier.ts`, `src/server/dossiers/archetypes/hearingVideoDossier.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/nonprofit527Dossier.ts`, `src/server/dossiers/archetypes/pacCommitteeDossier.ts`, `src/server/dossiers/archetypes/placeDistrictDossier.ts`, `src/server/dossiers/dossierContext.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/explorers/datasets/contractingAtlasExplorer.ts`, `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/explorers/datasets/execLegFrictionExplorer.ts`, `src/server/explorers/datasets/fecFaraEnforcementExplorer.ts`, `src/server/explorers/datasets/foreignFootprintExplorer.ts`, `src/server/explorers/datasets/healthcareExplorer.ts`, `src/server/explorers/datasets/hearingIntelligenceExplorer.ts`, `src/server/explorers/datasets/jfcCoalitionsExplorer.ts`, `src/server/explorers/datasets/judicialRecusalExplorer.ts`, `src/server/explorers/datasets/judiciaryPrecedentExplorer.ts`, `src/server/explorers/datasets/loperBrightRiskExplorer.ts`, `src/server/explorers/datasets/moneyInfluenceExplorer.ts`, `src/server/explorers/datasets/nonprofitGrantFlowExplorer.ts`, `src/server/explorers/datasets/officeSpendingExplorer.ts`, `src/server/explorers/datasets/preFlaggedConflictsExplorer.ts`, `src/server/explorers/datasets/providerIntegrityExplorer.ts`, `src/server/explorers/datasets/revolvingDoorExplorer.ts`, `src/server/explorers/datasets/rulemakingExplorer.ts`, `src/server/explorers/datasets/scorecardsExplorer.ts`, `src/server/explorers/datasets/telecomIndependentExplorer.ts`, `src/server/explorers/datasets/threeBranchTradingExplorer.ts`, `src/server/explorers/explorerCore.ts`, `src/server/explorers/explorerService.ts`, `src/server/explorers/explorerTransforms.test.ts`, `src/server/extendedSearchMappers.ts`, `src/server/graph/graphQueries.ts`, `src/utils/batch1Records.test.ts`, `src/utils/civicLabelFormatters.ts`, `src/utils/displayNormalization.test.ts`, `src/utils/relationshipGrouping.test.ts` *(dyn)*, `src/utils/searchIntelligence.ts`

### `src/utils/districtParser.ts`
- **Layer:** L3 utils · **Lines:** 176 · **Fan-out:** 1 · **Fan-in:** 7
- **Imports (internal):** `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dossiers/archetypes/placeDistrictDossier.ts`, `src/server/dossiers/linkValidator.test.ts`, `src/server/dossiers/linkValidator.ts`, `src/server/explorers/datasets/contractingAtlasExplorer.ts`, `src/utils/batch1Records.test.ts`, `src/utils/displayNormalization.test.ts`, `src/utils/recordNextQuestions.ts`

### `src/utils/dossierAppearsIn.ts`
- **Layer:** L3 utils · **Lines:** 273 · **Fan-out:** 2 · **Fan-in:** 3
- **Imports (internal):** `src/data/dashboardCatalog.ts`, `src/types/entities.ts` *(type)*
- **Imported by:** `src/components/LiveArchetypeView.tsx`, `src/server/explorers/explorerTransforms.test.ts`, `src/utils/batch1Records.test.ts` *(dyn)*

### `src/utils/downloadFile.ts`
- **Layer:** L3 utils · **Lines:** 94 · **Fan-out:** 3 · **Fan-in:** 7
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/types/entities.ts` *(type)*, `src/utils/ddkBridge.ts`
- **Imported by:** `src/App.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/blocks/explorer/ExplorerFilterBar.tsx`, `src/components/drawer/DrawerOutputPanel.tsx`, `src/components/InsightDashboardView.tsx`, `src/server/explorers/explorerService.ts`, `src/utils/dashboardUx.test.ts`

### `src/utils/drawerSnippetBuilder.ts`
- **Layer:** L3 utils · **Lines:** 463 · **Fan-out:** 5 · **Fan-in:** 6
- **Imports (internal):** `src/types/catalog.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/ddkBridge.ts`, `src/utils/federationGraph.ts`
- **Imported by:** `src/components/drawer/DrawerCatalogLinksBar.tsx`, `src/components/drawer/DrawerOutputPanel.tsx`, `src/components/drawer/DrawerTablesAndJoinsPanel.tsx`, `src/components/drawer/DrawerTrailsPanel.tsx`, `src/hooks/useDdkDrawerState.ts`, `src/utils/dashboardUx.test.ts`

### `src/utils/entityGraphMatching.test.ts`
- **Layer:** L3 utils · **Lines:** 115 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/types/graph.ts` *(type)*, `src/utils/entityGraphMatching.ts`, `src/utils/graphKernel.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/entityGraphMatching.ts`
- **Layer:** L3 utils · **Lines:** 56 · **Fan-out:** 1 · **Fan-in:** 5
- **Imports (internal):** `src/types/graph.ts` *(type)*
- **Imported by:** `src/server/dossiers/archetypes/entityGraphResolver.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphQueries.ts`, `src/server/graph/graphSearch.ts`, `src/utils/entityGraphMatching.test.ts`

### `src/utils/entityLinkResolver.test.ts`
- **Layer:** L3 utils · **Lines:** 222 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/entityLinkResolver.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/entityLinkResolver.ts`
- **Layer:** L3 utils · **Lines:** 193 · **Fan-out:** 3 · **Fan-in:** 3
- **Imports (internal):** `src/types/navigation.ts` *(type)*, `src/utils/destinationModel.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/components/CivicLink.tsx`, `src/server/graph/graphSearch.ts`, `src/utils/entityLinkResolver.test.ts`

### `src/utils/executiveOrderParser.test.ts`
- **Layer:** L3 utils · **Lines:** 137 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/executiveOrderParser.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/executiveOrderParser.ts`
- **Layer:** L3 utils · **Lines:** 628 · **Fan-out:** 1 · **Fan-in:** 3
- **Imports (internal):** `src/types/entities.ts` *(type)*
- **Imported by:** `src/server/dossiers/archetypes/executiveOrderDossier.ts`, `src/utils/batch1Records.test.ts`, `src/utils/executiveOrderParser.test.ts`

### `src/utils/federalAgencyMatching.ts`
- **Layer:** L3 utils · **Lines:** 430 · **Fan-out:** 0 · **Fan-in:** 11
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/crsTopicService.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/dossiers/linkValidator.ts`, `src/server/explorers/datasets/rulemakingExplorer.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphQueries.ts`, `src/server/graph/graphSearch.ts`, `src/server/insights/core/rulemakingInsight.ts`, `src/utils/batch1Records.test.ts` *(dyn)*, `src/utils/federalAgencyProfile.test.ts`, `src/utils/federalAgencyProfile.ts`

### `src/utils/federalAgencyProfile.test.ts`
- **Layer:** L3 utils · **Lines:** 453 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/utils/federalAgencyMatching.ts`, `src/utils/federalAgencyProfile.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/federalAgencyProfile.ts`
- **Layer:** L3 utils · **Lines:** 553 · **Fan-out:** 3 · **Fan-in:** 8
- **Imports (internal):** `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/federalAgencyMatching.ts`
- **Imported by:** `src/server/dossiers/archetypes/entityGraphResolver.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/dossiers/archetypes/federalAgencyMatching.ts`, `src/server/dossiers/archetypes/federalAgencyTables.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphQueries.ts`, `src/utils/federalAgencyProfile.test.ts`, `src/utils/relationshipGrouping.test.ts` *(dyn)*

### `src/utils/federationGraph.test.ts`
- **Layer:** L3 utils · **Lines:** 198 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/federationGraph.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/federationGraph.ts`
- **Layer:** L3 utils · **Lines:** 790 · **Fan-out:** 2 · **Fan-in:** 9
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/types/catalog.ts` *(type)*
- **Imported by:** `scripts/check-schemas.ts`, `scripts/precompute-trails.ts`, `src/components/drawer/DrawerTablesAndJoinsPanel.tsx`, `src/hooks/useDdkDrawerState.ts`, `src/server/graph/graphStore.ts`, `src/utils/drawerSnippetBuilder.ts`, `src/utils/federationGraph.test.ts`, `src/utils/precomputedTrails.test.ts`, `src/utils/precomputedTrails.ts`

### `src/utils/formatters.test.ts`
- **Layer:** L3 utils · **Lines:** 33 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/formatters.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/formatters.ts`
- **Layer:** L3 utils · **Lines:** 311 · **Fan-out:** 0 · **Fan-in:** 48
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/archetype/DossierLineageAndPaths.tsx`, `src/components/blocks/explorer/ExplorerFilterBar.tsx`, `src/components/blocks/ProportionalBarBlock.tsx`, `src/components/blocks/tracer/TracerPathTab.tsx`, `src/components/drawer/DrawerTablesAndJoinsPanel.tsx`, `src/components/home/HomeCatalogAccessStrip.tsx`, `src/components/InsightDashboardView.tsx`, `src/components/TopicLensView.tsx`, `src/hooks/useArchetypeDossier.ts`, `src/hooks/useSearchResults.ts`, `src/server/activity/streams/fecMattersStream.ts`, `src/server/crsTopicService.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts`, `src/server/dossiers/archetypes/healthcareProviderDossier.ts`, `src/server/dossiers/archetypes/hospitalResearchDossier.ts`, `src/server/dossiers/archetypes/nonprofit527Dossier.ts`, `src/server/dossiers/archetypes/pacCommitteeDossier.ts`, `src/server/dossiers/archetypes/placeDistrictDossier.ts`, `src/server/explorers/datasets/contractingAtlasExplorer.ts`, `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/explorers/datasets/preFlaggedConflictsExplorer.ts`, `src/server/explorers/explorerCore.ts`, `src/server/graph/graphQueries.ts`, `src/server/insights/core/budgetInsight.ts`, `src/server/insights/core/healthcareInsight.ts`, `src/server/insights/core/moneyInsight.ts`, `src/server/insights/core/revolvingDoorInsight.ts`, `src/server/insights/expanded/catalogIntegrityExpandedInsight.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts`, `src/server/insights/extended/contractingAtlas.ts`, `src/server/insights/extended/foreignFootprint.ts`, `src/server/insights/extended/judicialRecusal.ts`, `src/server/insights/extended/judiciaryPrecedent.ts`, `src/server/insights/extended/loperBrightRisk.ts`, `src/server/insights/extended/nonprofitGrantFlow.ts`, `src/server/insights/extended/providerIntegrity.ts`, `src/server/insights/extended/telecomIndependent.ts`, `src/server/insights/extended/threeBranchTrading.ts`, `src/utils/atAGlanceSummary.ts`, `src/utils/csrGraphPaths.ts`, `src/utils/csrNeighborhoodAnalysis.ts`, `src/utils/formatters.test.ts`, `src/utils/graphKernel.test.ts` *(dyn)*, `src/utils/graphKernel.ts`, `src/utils/profileAtAGlance.ts`, `src/utils/relationshipGrouping.test.ts` *(dyn)*, `src/utils/relationshipGrouping.ts`

### `src/utils/graphKernel.test.ts`
- **Layer:** L3 utils · **Lines:** 429 · **Fan-out:** 8 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/data/dashboardDirectory.ts`, `src/data/expandedInsightsRegistry.ts`, `src/types/graph.ts` *(type)*, `src/utils/dataTypeVisuals.ts` *(dyn)*, `src/utils/formatters.ts` *(dyn)*, `src/utils/graphKernel.ts`, `src/utils/parquetRangeReader.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/graphKernel.ts`
- **Layer:** L3 utils · **Lines:** 395 · **Fan-out:** 3 · **Fan-in:** 14
- **Imports (internal):** `src/types/graph.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/formatters.ts`
- **Imported by:** `src/components/blocks/tracer/TracerPathTab.tsx`, `src/server/discovery.test.ts`, `src/server/dossiers/archetypes/entityGraphResolver.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/dossiers/linkValidator.test.ts`, `src/server/graph/graphQueries.ts`, `src/server/graph/graphSearch.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/insights/expanded/expandedTransforms.test.ts`, `src/server/insights/expanded/preFlaggedConflictsExpandedInsight.ts`, `src/utils/batch1Records.test.ts`, `src/utils/entityGraphMatching.test.ts`, `src/utils/graphKernel.test.ts`

### `src/utils/homepageFormatting.test.ts`
- **Layer:** L3 utils · **Lines:** 120 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/homepageFormatting.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/homepageFormatting.ts`
- **Layer:** L3 utils · **Lines:** 534 · **Fan-out:** 4 · **Fan-in:** 20
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `scripts/checkIaPart3.ts`, `src/components/ActivityPageView.tsx`, `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/archetype/DossierStatsStrip.tsx`, `src/components/blocks/CatalogTablesBlock.tsx`, `src/components/blocks/ComparisonChartBlock.tsx`, `src/components/blocks/DashboardShell.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`, `src/components/drawer/DrawerOutputPanel.tsx`, `src/components/drawer/DrawerTablesAndJoinsPanel.tsx`, `src/components/drawer/DrawerTrailsPanel.tsx`, `src/components/home/HomeActivityFeedSection.tsx`, `src/components/home/HomeActivityRow.tsx`, `src/components/home/HomeDashboardCard.tsx`, `src/server/committeeReports.ts`, `src/server/dossiers/linkValidator.test.ts`, `src/server/insights/mergedInsights.ts`, `src/utils/dashboardUx.test.ts`, `src/utils/homepageFormatting.test.ts`

### `src/utils/liveInsightsClient.ts`
- **Layer:** L3 utils · **Lines:** 36 · **Fan-out:** 2 · **Fan-in:** 1
- **Imports (internal):** `src/types/entities.ts` *(type)*, `src/utils/api.ts`
- **Imported by:** `src/hooks/useCivicAppBootstrap.ts`

### `src/utils/multiCatalogClient.ts`
- **Layer:** L3 utils · **Lines:** 215 · **Fan-out:** 6 · **Fan-in:** 9
- **Imports (internal):** `src/types/catalog.ts` *(type)*, `src/types/coverage.ts` *(dyn)*, `src/types/entities.ts` *(dyn)*, `src/types/graph.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/api.ts`
- **Imported by:** `src/components/blocks/tracer/TracerNodeAutocomplete.tsx`, `src/components/blocks/tracer/TracerPathTab.tsx` *(type)*, `src/hooks/useArchetypeDossier.ts`, `src/hooks/useCivicAppBootstrap.ts`, `src/hooks/useConnectionTracer.ts`, `src/hooks/useLiveExplorer.ts`, `src/hooks/useSearchBarState.ts`, `src/hooks/useSearchResults.ts`, `src/hooks/useTopicBriefing.ts`

### `src/utils/officialUrlComposer.test.ts`
- **Layer:** L3 utils · **Lines:** 255 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/officialUrlComposer.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/officialUrlComposer.ts`
- **Layer:** L3 utils · **Lines:** 548 · **Fan-out:** 1 · **Fan-in:** 26
- **Imports (internal):** `src/utils/civicPrimitives.ts`
- **Imported by:** `src/components/ActionDestination.tsx`, `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/archetype/DossierHeader.tsx`, `src/components/archetype/DossierRelationshipGroupRow.tsx`, `src/components/blocks/eo/EoReferencesSection.tsx`, `src/components/blocks/table/DataTableCell.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`, `src/server/activity/streams/executiveOrdersStream.ts`, `src/server/activity/streams/fccStream.ts`, `src/server/activity/streams/gaoRecommendationsStream.ts`, `src/server/discovery.test.ts`, `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts`, `src/server/dossiers/archetypes/executiveOrderDossier.ts`, `src/server/dossiers/archetypes/federalAgencyTables.ts`, `src/server/dossiers/archetypes/popularActDossier.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/eoArchive.ts`, `src/server/insights/core/budgetInsight.ts`, `src/server/insights/expanded/popularActChurnExpandedInsight.ts`, `src/server/insights/extended/execLegFriction.ts`, `src/server/insights/extended/gaoOversight.ts`, `src/server/insights/extended/telecomIndependent.ts`, `src/server/topics.ts`, `src/utils/entityLinkResolver.ts`, `src/utils/officialUrlComposer.test.ts`

### `src/utils/parquetRangeReader.ts`
- **Layer:** L3 utils · **Lines:** 65 · **Fan-out:** 1 · **Fan-in:** 5
- **Imports (internal):** `src/utils/ddkFetch.ts`
- **Imported by:** `scripts/check-schemas.ts`, `src/server/core/parquetSlice.ts`, `src/server/graph/parquetLoaders.ts`, `src/utils/csrGraphIndex.ts`, `src/utils/graphKernel.test.ts`

### `src/utils/popularActsMerge.test.ts`
- **Layer:** L3 utils · **Lines:** 161 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/popularActsMerge.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/popularActsMerge.ts`
- **Layer:** L3 utils · **Lines:** 190 · **Fan-out:** 0 · **Fan-in:** 4
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/dossiers/archetypes/popularActDossier.ts`, `src/server/graph/graphQueries.ts`, `src/server/insights/expanded/popularActChurnExpandedInsight.ts`, `src/utils/popularActsMerge.test.ts`

### `src/utils/precomputedTrails.test.ts`
- **Layer:** L3 utils · **Lines:** 379 · **Fan-out:** 4 · **Fan-in:** 0
- **Imports (internal):** `src/types/catalog.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/utils/federationGraph.ts`, `src/utils/precomputedTrails.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/precomputedTrails.ts`
- **Layer:** L3 utils · **Lines:** 696 · **Fan-out:** 5 · **Fan-in:** 5
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/types/catalog.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/federationGraph.ts`
- **Imported by:** `scripts/precompute-trails.ts`, `src/App.tsx`, `src/server/liveDataReadiness.test.ts`, `src/server/precomputedTrailsService.ts`, `src/utils/precomputedTrails.test.ts`

### `src/utils/profileAtAGlance.ts`
- **Layer:** L3 utils · **Lines:** 665 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/data/recordTypeLabels.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/formatters.ts`
- **Imported by:** `src/server/dossiers/linkValidator.test.ts`, `src/utils/atAGlanceSummary.ts`

### `src/utils/recordNextQuestions.ts`
- **Layer:** L3 utils · **Lines:** 565 · **Fan-out:** 4 · **Fan-in:** 3
- **Imports (internal):** `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/dataTypeVisuals.ts`, `src/utils/districtParser.ts`
- **Imported by:** `src/components/LiveArchetypeView.tsx`, `src/server/dossiers/linkValidator.test.ts`, `src/server/explorers/explorerTransforms.test.ts`

### `src/utils/relationshipGrouping.test.ts`
- **Layer:** L3 utils · **Lines:** 269 · **Fan-out:** 5 · **Fan-in:** 0
- **Imports (internal):** `src/types/graph.ts` *(type)*, `src/utils/displayNormalization.ts` *(dyn)*, `src/utils/federalAgencyProfile.ts` *(dyn)*, `src/utils/formatters.ts` *(dyn)*, `src/utils/relationshipGrouping.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/relationshipGrouping.ts`
- **Layer:** L3 utils · **Lines:** 411 · **Fan-out:** 2 · **Fan-in:** 6
- **Imports (internal):** `src/types/graph.ts` *(type)*, `src/utils/formatters.ts`
- **Imported by:** `src/components/archetype/DossierRelationshipGroupRow.tsx` *(type)*, `src/components/archetype/DossierRelationshipsSection.tsx` *(type)*, `src/hooks/useArchetypeDossier.ts`, `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts`, `src/utils/batch1Records.test.ts`, `src/utils/relationshipGrouping.test.ts`

### `src/utils/resolver.test.ts`
- **Layer:** L3 utils · **Lines:** 23 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/resolver.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/resolver.ts`
- **Layer:** L3 utils · **Lines:** 88 · **Fan-out:** 0 · **Fan-in:** 3
- **Imports (internal):** *(none)*
- **Imported by:** `src/hooks/useSearchBarState.ts`, `src/hooks/useSearchResults.ts`, `src/utils/resolver.test.ts`

### `src/utils/searchIntelligence.test.ts`
- **Layer:** L3 utils · **Lines:** 308 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/types/entities.ts` *(type)*, `src/utils/searchIntelligence.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/searchIntelligence.ts`
- **Layer:** L3 utils · **Lines:** 792 · **Fan-out:** 5 · **Fan-in:** 8
- **Imports (internal):** `src/data/searchAliases.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `scripts/check-search.ts`, `src/components/search/SearchDirectoryMatchesSection.tsx`, `src/hooks/useSearchBarState.ts`, `src/hooks/useSearchResults.ts`, `src/server/dossiers/linkValidator.test.ts`, `src/server/extendedSearchService.ts`, `src/server/graph/graphSearch.ts`, `src/utils/searchIntelligence.test.ts`

### `src/utils/searchMatching.test.ts`
- **Layer:** L3 utils · **Lines:** 65 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/searchMatching.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/searchMatching.ts`
- **Layer:** L3 utils · **Lines:** 150 · **Fan-out:** 2 · **Fan-in:** 7
- **Imports (internal):** `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `scripts/check-search.ts`, `src/hooks/useSearchBarState.ts`, `src/hooks/useSearchResults.ts`, `src/server/directory.ts`, `src/server/graph/graphSearch.ts`, `src/utils/dashboardUx.test.ts`, `src/utils/searchMatching.test.ts`

### `src/utils/tableVisualizerGeometry.test.ts`
- **Layer:** L3 utils · **Lines:** 81 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/types/visualizations.ts` *(type)*, `src/utils/tableVisualizerGeometry.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/tableVisualizerGeometry.ts`
- **Layer:** L3 utils · **Lines:** 229 · **Fan-out:** 2 · **Fan-in:** 3
- **Imports (internal):** `src/types/visualizations.ts` *(type)*, `src/utils/chartMath.ts`
- **Imported by:** `src/components/blocks/visualizers/BubbleScatterVisual.tsx`, `src/components/blocks/visualizers/ThresholdBarsVisual.tsx`, `src/utils/tableVisualizerGeometry.test.ts`

### `src/utils/topicSlug.ts`
- **Layer:** L3 utils · **Lines:** 18 · **Fan-out:** 0 · **Fan-in:** 2
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/crsTopicData.ts`, `src/server/crsTopicService.ts`

### `src/utils/ttlCache.test.ts`
- **Layer:** L3 utils · **Lines:** 60 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/ttlCache.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/ttlCache.ts`
- **Layer:** L3 utils · **Lines:** 97 · **Fan-out:** 0 · **Fan-in:** 18
- **Imports (internal):** *(none)*
- **Imported by:** `src/hooks/useSearchResults.ts`, `src/server/activity/feedService.ts`, `src/server/catalogPreviewService.ts`, `src/server/core/parquetSlice.ts`, `src/server/crsTopicData.ts`, `src/server/crsTopicService.ts`, `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/explorers/explorerService.ts`, `src/server/extendedSearchService.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/eoArchive.ts`, `src/server/graph/graphStore.ts`, `src/server/liveInsightsService.ts`, `src/server/manifestService.ts`, `src/server/precomputedTrailsService.ts`, `src/utils/ddkBridge.ts`, `src/utils/ttlCache.test.ts`

### `src/utils/userSafeError.test.ts`
- **Layer:** L3 utils · **Lines:** 114 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/utils/api.ts`, `src/utils/userSafeError.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/userSafeError.ts`
- **Layer:** L3 utils · **Lines:** 112 · **Fan-out:** 0 · **Fan-in:** 11
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/ui/AsyncState.tsx`, `src/hooks/useArchetypeDossier.ts`, `src/hooks/useCivicAppBootstrap.ts`, `src/hooks/useConnectionTracer.ts`, `src/hooks/useDdkDrawerState.ts`, `src/hooks/useLiveExplorer.ts`, `src/hooks/useSearchBarState.ts`, `src/hooks/useSearchResults.ts`, `src/hooks/useTopicBriefing.ts`, `src/utils/api.ts`, `src/utils/userSafeError.test.ts`

### `vite.config.ts`
- **Layer:** L7 root-config · **Lines:** 17 · **Fan-out:** 0 · **Fan-in:** 0
- **Imports (internal):** *(none)*
- **Imports (external):** `@tailwindcss/vite`, `@vitejs/plugin-react`, `vite`
- **Imported by:** *(none)*
