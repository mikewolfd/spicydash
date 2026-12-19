# CivicLedger — Complete Import DAG Inventory

Generated automatically by `npx tsx scripts/generate-dag.ts`.

## Summary

| Metric | Value |
| --- | --- |
| Total source files scanned | **130** (95 app/script, 35 tests) |
| Total lines of code | **55,060** |
| Total internal edges | **435** (381 runtime/side-effect/dynamic, 54 type-only, 9 dynamic) |
| Runtime dependency cycles (SCC) | **0** |
| All-edge dependency cycles (incl. type-only) | **0** |
| CL-SPEC-1 layer violations (non-test) | **0** (0 runtime, 0 type-only) |
| Unresolved local specifiers | **0** |
| Files exceeding CL-SPEC-1 hard ceiling (>800 lines) | **16** |

## Layer-Level Dependency Matrix

```mermaid
flowchart TD
  L0_config["L0 config\n1 files · 36 lines"]
  L1_types["L1 types\n1 files · 1,205 lines"]
  L2_data["L2 data\n4 files · 1,217 lines"]
  L3_utils["L3 utils\n56 files · 13,993 lines"]
  L4_context["L4 context\n1 files · 34 lines"]
  L4_server_core["L4 server-core\n3 files · 328 lines"]
  L5_server_domain["L5 server-domain\n26 files · 22,601 lines"]
  L5_ui_components["L5 ui-components\n25 files · 11,984 lines"]
  L5_ui_styles["L5 ui-styles\n1 files · 70 lines"]
  L6_composition_root["L6 composition-root\n4 files · 1,488 lines"]
  L7_root_config["L7 root-config\n1 files · 45 lines"]
  L7_tooling_script["L7 tooling/script\n7 files · 2,059 lines"]
  L2_data -->|4| L1_types
  L3_utils -->|5| L0_config
  L3_utils -->|26| L1_types
  L3_utils -->|7| L2_data
  L4_context -->|1| L1_types
  L4_server_core -->|1| L0_config
  L4_server_core -->|3| L3_utils
  L5_server_domain -->|1| L0_config
  L5_server_domain -->|16| L1_types
  L5_server_domain -->|10| L2_data
  L5_server_domain -->|63| L3_utils
  L5_server_domain -->|18| L4_server_core
  L5_ui_components -->|20| L1_types
  L5_ui_components -->|6| L2_data
  L5_ui_components -->|64| L3_utils
  L5_ui_components -->|3| L4_context
  L6_composition_root -->|2| L1_types
  L6_composition_root -->|3| L2_data
  L6_composition_root -->|6| L3_utils
  L6_composition_root -->|1| L4_context
  L6_composition_root -->|2| L4_server_core
  L6_composition_root -->|7| L5_server_domain
  L6_composition_root -->|9| L5_ui_components
  L6_composition_root -->|1| L5_ui_styles
  L7_tooling_script -->|1| L1_types
  L7_tooling_script -->|4| L3_utils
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
| `src/types/civic.ts` | L1 types | 1205 | 70 |
| `src/utils/civicPrimitives.ts` | L3 utils | 192 | 20 |
| `src/utils/formatters.ts` | L3 utils | 257 | 18 |
| `src/utils/officialUrlComposer.ts` | L3 utils | 528 | 14 |
| `src/utils/destinationModel.ts` | L3 utils | 256 | 13 |
| `src/utils/displayNormalization.ts` | L3 utils | 851 | 13 |
| `src/utils/ttlCache.ts` | L3 utils | 97 | 13 |
| `src/data/dashboardDirectory.ts` | L2 data | 654 | 12 |
| `src/utils/ddkBridge.ts` | L3 utils | 629 | 11 |
| `src/server/logger.ts` | L4 server-core | 40 | 10 |
| `src/server/extendedLiveInsights.ts` | L5 server-domain | 1992 | 9 |
| `src/components/CivicLink.tsx` | L5 ui-components | 59 | 8 |
| `src/server/manifestService.ts` | L4 server-core | 173 | 8 |
| `src/config/catalogUrls.ts` | L0 config | 36 | 7 |
| `src/data/archetypeRegistry.ts` | L2 data | 410 | 7 |

### Top 15 Highest Fan-Out Modules (Most Internal Imports)

| File | Layer | Lines | Internal Imports | External Packages |
| --- | --- | ---: | ---: | ---: |
| `src/server/multiCatalogGraphService.ts` | L5 server-domain | 5848 | 28 | 2 |
| `src/App.tsx` | L6 composition-root | 871 | 19 | 2 |
| `src/components/LiveArchetypeView.tsx` | L5 ui-components | 1489 | 15 | 2 |
| `src/components/SearchHomeView.tsx` | L5 ui-components | 1138 | 14 | 2 |
| `src/components/InsightDashboardView.tsx` | L5 ui-components | 203 | 12 | 1 |
| `src/server/topicBriefingService.ts` | L5 server-domain | 592 | 12 | 0 |
| `server.ts` | L6 composition-root | 578 | 11 | 4 |
| `src/components/SearchResultsView.tsx` | L5 ui-components | 609 | 11 | 2 |
| `src/server/dashboardExplorerService.ts` | L5 server-domain | 3906 | 11 | 0 |
| `src/server/liveActivityService.ts` | L5 server-domain | 991 | 11 | 0 |
| `src/components/DdkEtlDrawer.tsx` | L5 ui-components | 1137 | 10 | 2 |
| `src/server/entityDossierBuilders.ts` | L5 server-domain | 3203 | 10 | 0 |
| `src/server/extendedLiveInsights.ts` | L5 server-domain | 1992 | 10 | 2 |
| `src/components/blocks/DataTableBlock.tsx` | L5 ui-components | 507 | 9 | 2 |
| `src/server/liveInsightsService.ts` | L5 server-domain | 506 | 9 | 0 |

## Zero-Importer Non-Test Files (Entry Points, Scripts & Potential Orphans)

- `index.html` (L6 composition-root, 33 lines)
- `scripts/audit-dag-csv.ts` (L7 tooling/script, 314 lines)
- `scripts/generate-dag.ts` (L7 tooling/script, 234 lines)
- `scripts/precompute-trails.ts` (L7 tooling/script, 131 lines)
- `server.ts` (L6 composition-root, 578 lines)
- `vite.config.ts` (L7 root-config, 45 lines)

## Oversized Files (>800 Lines — CL-SPEC-1 Axiom III Ratchet List)

| File | Layer | Lines |
| --- | --- | ---: |
| `src/server/multiCatalogGraphService.ts` | L5 server-domain | 5,848 |
| `src/server/dashboardExplorerService.ts` | L5 server-domain | 3,906 |
| `src/server/entityDossierBuilders.ts` | L5 server-domain | 3,203 |
| `src/server/insightBuilders.ts` | L5 server-domain | 2,566 |
| `src/server/extendedLiveInsights.ts` | L5 server-domain | 1,992 |
| `src/components/LiveArchetypeView.tsx` | L5 ui-components | 1,489 |
| `src/components/blocks/TableVisualizers.tsx` | L5 ui-components | 1,415 |
| `src/components/blocks/ConnectionTracerBlock.tsx` | L5 ui-components | 1,406 |
| `src/types/civic.ts` | L1 types | 1,205 |
| `src/utils/csrGraphIndex.ts` | L3 utils | 1,151 |
| `src/components/SearchHomeView.tsx` | L5 ui-components | 1,138 |
| `src/components/DdkEtlDrawer.tsx` | L5 ui-components | 1,137 |
| `src/server/liveActivityService.ts` | L5 server-domain | 991 |
| `src/components/blocks/ComparisonChartBlock.tsx` | L5 ui-components | 968 |
| `src/App.tsx` | L6 composition-root | 871 |
| `src/utils/displayNormalization.ts` | L3 utils | 851 |

## Complete File-by-File Inventory

Legend: *(type)* = type-only import, *(dyn)* = dynamic `import()`, *(fx)* = side-effect import.

### `index.html`
- **Layer:** L6 composition-root · **Lines:** 33 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/main.tsx` *(fx)*
- **Imported by:** *(none)*

### `scripts/audit-dag-csv.ts`
- **Layer:** L7 tooling/script · **Lines:** 314 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `scripts/dagShared.ts`, `scripts/standardsScanners.ts`, `src/utils/civicPrimitives.ts`
- **Imports (external):** `node:fs`, `node:path`
- **Imported by:** *(none)*

### `scripts/check-standards.test.ts`
- **Layer:** L7 tooling/script · **Lines:** 239 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `scripts/check-standards.ts`
- **Imports (external):** `node:assert/strict`, `node:fs`, `node:os`, `node:path`, `node:test`
- **Imported by:** *(none)*

### `scripts/check-standards.ts`
- **Layer:** L7 tooling/script · **Lines:** 213 · **Fan-out:** 2 · **Fan-in:** 1
- **Imports (internal):** `scripts/dagShared.ts`, `scripts/standardsScanners.ts`
- **Imports (external):** `node:fs`, `node:path`, `node:url`
- **Imported by:** `scripts/check-standards.test.ts`

### `scripts/dagShared.ts`
- **Layer:** L7 tooling/script · **Lines:** 573 · **Fan-out:** 0 · **Fan-in:** 4
- **Imports (internal):** *(none)*
- **Imports (external):** `node:fs`, `node:path`
- **Imported by:** `scripts/audit-dag-csv.ts`, `scripts/check-standards.ts`, `scripts/generate-dag.ts`, `scripts/standardsScanners.ts`

### `scripts/generate-dag.ts`
- **Layer:** L7 tooling/script · **Lines:** 234 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `scripts/dagShared.ts`
- **Imports (external):** `node:fs`, `node:path`
- **Imported by:** *(none)*

### `scripts/precompute-trails.ts`
- **Layer:** L7 tooling/script · **Lines:** 131 · **Fan-out:** 4 · **Fan-in:** 0
- **Imports (internal):** `src/types/civic.ts` *(type)*, `src/utils/ddkFetch.ts`, `src/utils/federationGraph.ts`, `src/utils/precomputedTrails.ts`
- **Imports (external):** `node:child_process`, `node:fs`, `node:path`
- **Imported by:** *(none)*

### `scripts/standardsScanners.ts`
- **Layer:** L7 tooling/script · **Lines:** 355 · **Fan-out:** 1 · **Fan-in:** 2
- **Imports (internal):** `scripts/dagShared.ts`
- **Imported by:** `scripts/audit-dag-csv.ts`, `scripts/check-standards.ts`

### `server.ts`
- **Layer:** L6 composition-root · **Lines:** 578 · **Fan-out:** 11 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/server/catalogPreviewService.ts`, `src/server/dashboardExplorerService.ts`, `src/server/httpHelpers.ts`, `src/server/liveActivityService.ts`, `src/server/liveInsightsService.ts`, `src/server/logger.ts`, `src/server/multiCatalogGraphService.ts`, `src/server/precomputedTrailsService.ts`, `src/server/topicBriefingService.ts`, `src/types/civic.ts` *(type)*
- **Imports (external):** `dotenv/config`, `node:path`, `node:url`, `vite`
- **Imported by:** *(none)*

### `src/App.tsx`
- **Layer:** L6 composition-root · **Lines:** 871 · **Fan-out:** 19 · **Fan-in:** 1
- **Imports (internal):** `src/components/blocks/LiveErrorPanel.tsx`, `src/components/DdkEtlDrawer.tsx` *(dyn)*, `src/components/ErrorBoundary.tsx`, `src/components/Header.tsx`, `src/components/InsightDashboardView.tsx` *(dyn)*, `src/components/LiveArchetypeView.tsx` *(dyn)*, `src/components/SearchHomeView.tsx`, `src/components/SearchResultsView.tsx`, `src/components/TopicLensView.tsx`, `src/context/CivicNavigationContext.tsx`, `src/data/dashboardDirectory.ts`, `src/data/insightsAndTopics.ts`, `src/types/civic.ts`, `src/utils/ddkBridge.ts`, `src/utils/destinationModel.ts`, `src/utils/downloadFile.ts`, `src/utils/liveInsightsClient.ts`, `src/utils/multiCatalogClient.ts`, `src/utils/precomputedTrails.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/main.tsx`

### `src/components/ActionDestination.tsx`
- **Layer:** L5 ui-components · **Lines:** 190 · **Fan-out:** 4 · **Fan-in:** 5
- **Imports (internal):** `src/context/CivicNavigationContext.tsx`, `src/types/civic.ts` *(type)*, `src/utils/destinationModel.ts`, `src/utils/officialUrlComposer.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/DataTableBlock.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`, `src/components/CivicLink.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/SearchHomeView.tsx`

### `src/components/blocks/CatalogTablesBlock.tsx`
- **Layer:** L5 ui-components · **Lines:** 78 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `src/types/civic.ts`, `src/utils/ddkBridge.ts`, `src/utils/homepageFormatting.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/InsightDashboardView.tsx`, `src/components/TopicLensView.tsx`

### `src/components/blocks/ComparisonChartBlock.tsx`
- **Layer:** L5 ui-components · **Lines:** 968 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/context/CivicNavigationContext.tsx`, `src/types/civic.ts`, `src/utils/chartMath.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/InsightDashboardView.tsx`

### `src/components/blocks/ConnectionTracerBlock.tsx`
- **Layer:** L5 ui-components · **Lines:** 1406 · **Fan-out:** 7 · **Fan-in:** 3
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/types/civic.ts`, `src/utils/corridorGrouping.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`, `src/utils/graphKernel.ts`, `src/utils/multiCatalogClient.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/InsightDashboardView.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/SearchResultsView.tsx`

### `src/components/blocks/DashboardShell.tsx`
- **Layer:** L5 ui-components · **Lines:** 267 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `src/components/SearchBar.tsx`, `src/types/civic.ts`, `src/utils/destinationModel.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/InsightDashboardView.tsx`, `src/components/TopicLensView.tsx`

### `src/components/blocks/DataTableBlock.tsx`
- **Layer:** L5 ui-components · **Lines:** 507 · **Fan-out:** 9 · **Fan-in:** 2
- **Imports (internal):** `src/components/ActionDestination.tsx`, `src/components/blocks/RecordList.tsx`, `src/components/blocks/TableVisualizers.tsx`, `src/components/CivicLink.tsx`, `src/types/civic.ts` *(type)*, `src/utils/chartMath.ts`, `src/utils/ddkBridge.ts`, `src/utils/downloadFile.ts`, `src/utils/officialUrlComposer.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/InsightDashboardView.tsx`, `src/components/TopicLensView.tsx`

### `src/components/blocks/ExecutiveOrderDocumentBlock.tsx`
- **Layer:** L5 ui-components · **Lines:** 432 · **Fan-out:** 2 · **Fan-in:** 1
- **Imports (internal):** `src/types/civic.ts` *(type)*, `src/utils/officialUrlComposer.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/LiveArchetypeView.tsx`

### `src/components/blocks/LiveErrorPanel.tsx`
- **Layer:** L5 ui-components · **Lines:** 64 · **Fan-out:** 0 · **Fan-in:** 6
- **Imports (internal):** *(none)*
- **Imports (external):** `lucide-react`
- **Imported by:** `src/App.tsx`, `src/components/ErrorBoundary.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/SearchHomeView.tsx`, `src/components/SearchResultsView.tsx`, `src/components/TopicLensView.tsx`

### `src/components/blocks/ProportionalBarBlock.tsx`
- **Layer:** L5 ui-components · **Lines:** 77 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/types/civic.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/components/InsightDashboardView.tsx`

### `src/components/blocks/RecordList.tsx`
- **Layer:** L5 ui-components · **Lines:** 40 · **Fan-out:** 0 · **Fan-in:** 1
- **Imports (internal):** *(none)*
- **Imports (external):** `react`
- **Imported by:** `src/components/blocks/DataTableBlock.tsx`

### `src/components/blocks/ScorecardListBlock.tsx`
- **Layer:** L5 ui-components · **Lines:** 75 · **Fan-out:** 2 · **Fan-in:** 1
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/types/civic.ts`
- **Imported by:** `src/components/InsightDashboardView.tsx`

### `src/components/blocks/TableVisualizers.tsx`
- **Layer:** L5 ui-components · **Lines:** 1415 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/types/civic.ts`, `src/utils/chartMath.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/DataTableBlock.tsx`

### `src/components/blocks/UnifiedLiveExplorerBlock.tsx`
- **Layer:** L5 ui-components · **Lines:** 453 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `src/components/ActionDestination.tsx`, `src/components/CivicLink.tsx`, `src/types/civic.ts` *(type)*, `src/utils/destinationModel.ts` *(type)*, `src/utils/multiCatalogClient.ts`, `src/utils/officialUrlComposer.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/InsightDashboardView.tsx`

### `src/components/BuildWithAiDialog.tsx`
- **Layer:** L5 ui-components · **Lines:** 297 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/components/Modal.tsx`, `src/types/civic.ts`, `src/utils/aiPromptBuilder.ts`, `src/utils/clipboard.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/SearchHomeView.tsx`

### `src/components/CivicLink.tsx`
- **Layer:** L5 ui-components · **Lines:** 59 · **Fan-out:** 3 · **Fan-in:** 8
- **Imports (internal):** `src/components/ActionDestination.tsx`, `src/types/civic.ts` *(type)*, `src/utils/entityLinkResolver.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/blocks/ComparisonChartBlock.tsx`, `src/components/blocks/ConnectionTracerBlock.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/blocks/ProportionalBarBlock.tsx`, `src/components/blocks/ScorecardListBlock.tsx`, `src/components/blocks/TableVisualizers.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`, `src/components/LiveArchetypeView.tsx`

### `src/components/DdkEtlDrawer.tsx`
- **Layer:** L5 ui-components · **Lines:** 1137 · **Fan-out:** 10 · **Fan-in:** 1
- **Imports (internal):** `src/components/Modal.tsx`, `src/types/civic.ts` *(type)*, `src/utils/api.ts`, `src/utils/clipboard.ts`, `src/utils/ddkBridge.ts`, `src/utils/displayNormalization.ts`, `src/utils/downloadFile.ts`, `src/utils/federationGraph.ts`, `src/utils/formatters.ts`, `src/utils/homepageFormatting.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/App.tsx` *(dyn)*

### `src/components/ErrorBoundary.tsx`
- **Layer:** L5 ui-components · **Lines:** 69 · **Fan-out:** 1 · **Fan-in:** 1
- **Imports (internal):** `src/components/blocks/LiveErrorPanel.tsx`
- **Imports (external):** `react`
- **Imported by:** `src/App.tsx`

### `src/components/Header.tsx`
- **Layer:** L5 ui-components · **Lines:** 154 · **Fan-out:** 2 · **Fan-in:** 1
- **Imports (internal):** `src/utils/ddkBridge.ts`, `src/utils/destinationModel.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `src/App.tsx`

### `src/components/InsightDashboardView.tsx`
- **Layer:** L5 ui-components · **Lines:** 203 · **Fan-out:** 12 · **Fan-in:** 1
- **Imports (internal):** `src/components/blocks/CatalogTablesBlock.tsx`, `src/components/blocks/ComparisonChartBlock.tsx`, `src/components/blocks/ConnectionTracerBlock.tsx`, `src/components/blocks/DashboardShell.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/blocks/ProportionalBarBlock.tsx`, `src/components/blocks/ScorecardListBlock.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`, `src/data/dashboardDirectory.ts`, `src/types/civic.ts`, `src/utils/destinationModel.ts`, `src/utils/downloadFile.ts`
- **Imports (external):** `react`
- **Imported by:** `src/App.tsx` *(dyn)*

### `src/components/LiveArchetypeView.tsx`
- **Layer:** L5 ui-components · **Lines:** 1489 · **Fan-out:** 15 · **Fan-in:** 1
- **Imports (internal):** `src/components/ActionDestination.tsx`, `src/components/blocks/ConnectionTracerBlock.tsx`, `src/components/blocks/ExecutiveOrderDocumentBlock.tsx`, `src/components/blocks/LiveErrorPanel.tsx`, `src/components/CivicLink.tsx`, `src/data/archetypeRegistry.ts`, `src/types/civic.ts`, `src/utils/civicPrimitives.ts`, `src/utils/dataTypeVisuals.ts`, `src/utils/destinationModel.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`, `src/utils/multiCatalogClient.ts`, `src/utils/officialUrlComposer.ts`, `src/utils/relationshipGrouping.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/App.tsx` *(dyn)*

### `src/components/Modal.tsx`
- **Layer:** L5 ui-components · **Lines:** 31 · **Fan-out:** 0 · **Fan-in:** 2
- **Imports (internal):** *(none)*
- **Imports (external):** `react`
- **Imported by:** `src/components/BuildWithAiDialog.tsx`, `src/components/DdkEtlDrawer.tsx`

### `src/components/SearchBar.tsx`
- **Layer:** L5 ui-components · **Lines:** 480 · **Fan-out:** 7 · **Fan-in:** 3
- **Imports (internal):** `src/data/insightsAndTopics.ts`, `src/types/civic.ts`, `src/utils/dataTypeVisuals.ts`, `src/utils/destinationModel.ts`, `src/utils/multiCatalogClient.ts`, `src/utils/resolver.ts`, `src/utils/searchMatching.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/DashboardShell.tsx`, `src/components/SearchHomeView.tsx`, `src/components/SearchResultsView.tsx`

### `src/components/SearchHomeView.tsx`
- **Layer:** L5 ui-components · **Lines:** 1138 · **Fan-out:** 14 · **Fan-in:** 1
- **Imports (internal):** `src/components/ActionDestination.tsx`, `src/components/blocks/LiveErrorPanel.tsx`, `src/components/BuildWithAiDialog.tsx`, `src/components/SearchBar.tsx`, `src/data/archetypeRegistry.ts`, `src/data/dashboardDirectory.ts`, `src/types/civic.ts`, `src/utils/aiPromptBuilder.ts`, `src/utils/clipboard.ts`, `src/utils/dataTypeVisuals.ts`, `src/utils/ddkBridge.ts`, `src/utils/destinationModel.ts`, `src/utils/formatters.ts`, `src/utils/homepageFormatting.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/App.tsx`

### `src/components/SearchResultsView.tsx`
- **Layer:** L5 ui-components · **Lines:** 609 · **Fan-out:** 11 · **Fan-in:** 1
- **Imports (internal):** `src/components/blocks/ConnectionTracerBlock.tsx`, `src/components/blocks/LiveErrorPanel.tsx`, `src/components/SearchBar.tsx`, `src/data/insightsAndTopics.ts`, `src/types/civic.ts`, `src/utils/dataTypeVisuals.ts`, `src/utils/destinationModel.ts`, `src/utils/formatters.ts`, `src/utils/multiCatalogClient.ts`, `src/utils/resolver.ts`, `src/utils/searchMatching.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/App.tsx`

### `src/components/TopicLensView.tsx`
- **Layer:** L5 ui-components · **Lines:** 346 · **Fan-out:** 8 · **Fan-in:** 1
- **Imports (internal):** `src/components/blocks/CatalogTablesBlock.tsx`, `src/components/blocks/DashboardShell.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/blocks/LiveErrorPanel.tsx`, `src/context/CivicNavigationContext.tsx`, `src/types/civic.ts` *(type)*, `src/utils/destinationModel.ts`, `src/utils/multiCatalogClient.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/App.tsx`

### `src/config/catalogUrls.ts`
- **Layer:** L0 config · **Lines:** 36 · **Fan-out:** 0 · **Fan-in:** 7
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/manifestService.ts`, `src/server/multiCatalogGraphService.ts`, `src/utils/aiPromptBuilder.ts`, `src/utils/ddkBridge.ts`, `src/utils/ddkFetch.ts`, `src/utils/federationGraph.ts`, `src/utils/precomputedTrails.ts`

### `src/context/CivicNavigationContext.tsx`
- **Layer:** L4 context · **Lines:** 34 · **Fan-out:** 1 · **Fan-in:** 4
- **Imports (internal):** `src/types/civic.ts` *(type)*
- **Imports (external):** `react`
- **Imported by:** `src/App.tsx`, `src/components/ActionDestination.tsx`, `src/components/blocks/ComparisonChartBlock.tsx`, `src/components/TopicLensView.tsx`

### `src/data/archetypeRegistry.ts`
- **Layer:** L2 data · **Lines:** 410 · **Fan-out:** 1 · **Fan-in:** 7
- **Imports (internal):** `src/types/civic.ts` *(type)*
- **Imported by:** `server.ts`, `src/components/LiveArchetypeView.tsx`, `src/components/SearchHomeView.tsx`, `src/server/entityDossierBuilders.ts` *(type)*, `src/server/liveDataReadiness.test.ts`, `src/server/multiCatalogGraphService.ts`, `src/utils/graphKernel.test.ts`

### `src/data/dashboardDirectory.ts`
- **Layer:** L2 data · **Lines:** 654 · **Fan-out:** 1 · **Fan-in:** 12
- **Imports (internal):** `src/types/civic.ts` *(type)*
- **Imported by:** `src/App.tsx`, `src/components/InsightDashboardView.tsx`, `src/components/SearchHomeView.tsx`, `src/data/expandedInsightsRegistry.ts`, `src/server/discovery.test.ts`, `src/server/insightBuilders.test.ts`, `src/server/liveDataReadiness.test.ts`, `src/server/liveInsightsService.ts`, `src/server/topicBriefingService.ts`, `src/utils/dashboardUx.test.ts`, `src/utils/graphKernel.test.ts`, `src/utils/homepageFormatting.ts`

### `src/data/expandedInsightsRegistry.ts`
- **Layer:** L2 data · **Lines:** 122 · **Fan-out:** 2 · **Fan-in:** 2
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/types/civic.ts` *(type)*
- **Imported by:** `src/server/multiCatalogGraphService.ts`, `src/utils/graphKernel.test.ts`

### `src/data/insightsAndTopics.ts`
- **Layer:** L2 data · **Lines:** 31 · **Fan-out:** 1 · **Fan-in:** 6
- **Imports (internal):** `src/types/civic.ts` *(type)*
- **Imported by:** `src/App.tsx`, `src/components/SearchBar.tsx`, `src/components/SearchResultsView.tsx`, `src/server/topicBriefingService.ts`, `src/utils/dashboardUx.test.ts`, `src/utils/entityLinkResolver.ts`

### `src/index.css`
- **Layer:** L5 ui-styles · **Lines:** 70 · **Fan-out:** 0 · **Fan-in:** 1
- **Imports (internal):** *(none)*
- **Imports (external):** `tailwindcss`
- **Imported by:** `src/main.tsx` *(fx)*

### `src/main.tsx`
- **Layer:** L6 composition-root · **Lines:** 6 · **Fan-out:** 2 · **Fan-in:** 1
- **Imports (internal):** `src/App.tsx`, `src/index.css` *(fx)*
- **Imports (external):** `react-dom/client`
- **Imported by:** `index.html` *(fx)*

### `src/server/catalogPreviewService.ts`
- **Layer:** L5 server-domain · **Lines:** 125 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/server/logger.ts`, `src/server/manifestService.ts`, `src/types/civic.ts` *(type)*, `src/utils/displayNormalization.ts`, `src/utils/ttlCache.ts`
- **Imports (external):** `hyparquet`, `hyparquet-compressors`
- **Imported by:** `server.ts`, `src/server/httpHelpers.test.ts`

### `src/server/committeeReports.ts`
- **Layer:** L5 server-domain · **Lines:** 37 · **Fan-out:** 1 · **Fan-in:** 3
- **Imports (internal):** `src/utils/homepageFormatting.ts`
- **Imported by:** `src/server/dashboardMeasures.test.ts`, `src/server/extendedLiveInsights.ts`, `src/server/liveActivityService.ts`

### `src/server/dashboardExplorerService.test.ts`
- **Layer:** L5 server-domain · **Lines:** 136 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/server/dashboardExplorerService.ts`, `src/types/civic.ts` *(type)*, `src/utils/displayNormalization.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dashboardExplorerService.ts`
- **Layer:** L5 server-domain · **Lines:** 3906 · **Fan-out:** 11 · **Fan-in:** 2
- **Imports (internal):** `src/server/extendedLiveInsights.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/server/multiCatalogGraphService.ts`, `src/server/topics.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`, `src/utils/officialUrlComposer.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `server.ts`, `src/server/dashboardExplorerService.test.ts`

### `src/server/dashboardMeasures.test.ts`
- **Layer:** L5 server-domain · **Lines:** 50 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/server/committeeReports.ts`, `src/server/extendedLiveInsights.ts`, `src/server/fecMatters.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dashboardSources.ts`
- **Layer:** L5 server-domain · **Lines:** 89 · **Fan-out:** 1 · **Fan-in:** 6
- **Imports (internal):** `src/types/civic.ts` *(type)*
- **Imported by:** `src/server/discovery.test.ts`, `src/server/extendedLiveInsights.ts`, `src/server/insightBuilders.ts`, `src/server/liveInsightsService.ts`, `src/server/multiCatalogGraphService.ts`, `src/server/publishedSummaries.test.ts`

### `src/server/directory.ts`
- **Layer:** L5 server-domain · **Lines:** 231 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `src/types/civic.ts` *(type)*, `src/utils/searchMatching.ts`, `third_party/congressional-tech/person-nicknames.json`
- **Imported by:** `src/server/discovery.test.ts`, `src/server/multiCatalogGraphService.ts`

### `src/server/discovery.test.ts`
- **Layer:** L5 server-domain · **Lines:** 170 · **Fan-out:** 7 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/server/dashboardSources.ts`, `src/server/directory.ts`, `src/server/topics.ts`, `src/utils/ddkBridge.ts`, `src/utils/graphKernel.ts`, `src/utils/officialUrlComposer.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/entityDossierBuilders.ts`
- **Layer:** L5 server-domain · **Lines:** 3203 · **Fan-out:** 10 · **Fan-in:** 1
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/extendedLiveInsights.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/server/topics.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `src/server/multiCatalogGraphService.ts`

### `src/server/extendedLiveInsights.ts`
- **Layer:** L5 server-domain · **Lines:** 1992 · **Fan-out:** 10 · **Fan-in:** 9
- **Imports (internal):** `src/server/committeeReports.ts`, `src/server/dashboardSources.ts`, `src/server/fecMatters.ts`, `src/server/publishedSummaries.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`, `src/utils/officialUrlComposer.ts`, `src/utils/parquetRangeReader.ts`, `src/utils/ttlCache.ts`
- **Imports (external):** `hyparquet`, `hyparquet-compressors`
- **Imported by:** `src/server/dashboardExplorerService.ts`, `src/server/dashboardMeasures.test.ts`, `src/server/entityDossierBuilders.ts`, `src/server/extendedSearchService.ts`, `src/server/liveActivityService.ts`, `src/server/liveDataReadiness.test.ts`, `src/server/liveInsightsService.ts`, `src/server/multiCatalogGraphService.ts`, `src/server/topicBriefingService.ts`

### `src/server/extendedSearchService.ts`
- **Layer:** L5 server-domain · **Lines:** 647 · **Fan-out:** 7 · **Fan-in:** 1
- **Imports (internal):** `src/server/extendedLiveInsights.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `src/server/multiCatalogGraphService.ts` *(dyn)*

### `src/server/fecMatters.ts`
- **Layer:** L5 server-domain · **Lines:** 78 · **Fan-out:** 0 · **Fan-in:** 4
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/dashboardMeasures.test.ts`, `src/server/extendedLiveInsights.ts`, `src/server/liveActivityService.test.ts`, `src/server/liveActivityService.ts`

### `src/server/httpHelpers.test.ts`
- **Layer:** L5 server-domain · **Lines:** 41 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/server/catalogPreviewService.ts`, `src/server/httpHelpers.ts`
- **Imports (external):** `express`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/httpHelpers.ts`
- **Layer:** L4 server-core · **Lines:** 115 · **Fan-out:** 0 · **Fan-in:** 2
- **Imports (internal):** *(none)*
- **Imports (external):** `express`
- **Imported by:** `server.ts`, `src/server/httpHelpers.test.ts`

### `src/server/insightBuilders.test.ts`
- **Layer:** L5 server-domain · **Lines:** 459 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/server/insightBuilders.ts`, `src/server/liveInsightsService.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/insightBuilders.ts`
- **Layer:** L5 server-domain · **Lines:** 2566 · **Fan-out:** 7 · **Fan-in:** 3
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/types/civic.ts` *(type)*, `src/utils/chartMath.ts`, `src/utils/civicPrimitives.ts`, `src/utils/federalAgencyProfile.ts`, `src/utils/formatters.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/insightBuilders.test.ts`, `src/server/liveDataReadiness.test.ts`, `src/server/liveInsightsService.ts`

### `src/server/liveActivityService.test.ts`
- **Layer:** L5 server-domain · **Lines:** 95 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/server/fecMatters.ts`, `src/server/liveActivityService.ts`, `src/types/civic.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/liveActivityService.ts`
- **Layer:** L5 server-domain · **Lines:** 991 · **Fan-out:** 11 · **Fan-in:** 2
- **Imports (internal):** `src/server/committeeReports.ts`, `src/server/extendedLiveInsights.ts`, `src/server/fecMatters.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`, `src/utils/officialUrlComposer.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `server.ts`, `src/server/liveActivityService.test.ts`

### `src/server/liveDataReadiness.test.ts`
- **Layer:** L5 server-domain · **Lines:** 149 · **Fan-out:** 6 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/data/dashboardDirectory.ts`, `src/server/extendedLiveInsights.ts`, `src/server/insightBuilders.ts`, `src/server/liveInsightsService.ts`, `src/utils/precomputedTrails.ts`
- **Imports (external):** `node:assert/strict`, `node:fs`, `node:path`, `node:test`
- **Imported by:** *(none)*

### `src/server/liveInsightsService.ts`
- **Layer:** L5 server-domain · **Lines:** 506 · **Fan-out:** 9 · **Fan-in:** 3
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/server/dashboardSources.ts`, `src/server/extendedLiveInsights.ts`, `src/server/insightBuilders.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/server/multiCatalogGraphService.ts`, `src/types/civic.ts` *(type)*, `src/utils/ttlCache.ts`
- **Imported by:** `server.ts`, `src/server/insightBuilders.test.ts`, `src/server/liveDataReadiness.test.ts`

### `src/server/logger.ts`
- **Layer:** L4 server-core · **Lines:** 40 · **Fan-out:** 0 · **Fan-in:** 10
- **Imports (internal):** *(none)*
- **Imported by:** `server.ts`, `src/server/catalogPreviewService.ts`, `src/server/dashboardExplorerService.ts`, `src/server/entityDossierBuilders.ts`, `src/server/extendedSearchService.ts`, `src/server/liveActivityService.ts`, `src/server/liveInsightsService.ts`, `src/server/multiCatalogGraphService.ts`, `src/server/topicBriefingService.ts`, `src/server/topics.ts`

### `src/server/manifestService.ts`
- **Layer:** L4 server-core · **Lines:** 173 · **Fan-out:** 4 · **Fan-in:** 8
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/utils/civicPrimitives.ts`, `src/utils/ddkFetch.ts`, `src/utils/ttlCache.ts`
- **Imports (external):** `hyparquet`, `hyparquet-compressors`
- **Imported by:** `src/server/catalogPreviewService.ts`, `src/server/dashboardExplorerService.ts`, `src/server/entityDossierBuilders.ts`, `src/server/extendedSearchService.ts`, `src/server/liveActivityService.ts`, `src/server/liveInsightsService.ts`, `src/server/multiCatalogGraphService.ts`, `src/server/topicBriefingService.ts`

### `src/server/multiCatalogGraphService.ts`
- **Layer:** L5 server-domain · **Lines:** 5848 · **Fan-out:** 28 · **Fan-in:** 6
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/data/archetypeRegistry.ts`, `src/data/expandedInsightsRegistry.ts`, `src/server/dashboardSources.ts`, `src/server/directory.ts`, `src/server/entityDossierBuilders.ts`, `src/server/extendedLiveInsights.ts`, `src/server/extendedSearchService.ts` *(dyn)*, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/server/topics.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/csrGraphIndex.ts`, `src/utils/ddkFetch.ts`, `src/utils/displayNormalization.ts`, `src/utils/entityGraphMatching.ts`, `src/utils/entityLinkResolver.ts`, `src/utils/executiveOrderParser.ts`, `src/utils/federalAgencyProfile.ts`, `src/utils/federationGraph.ts`, `src/utils/formatters.ts`, `src/utils/graphKernel.ts`, `src/utils/officialUrlComposer.ts`, `src/utils/parquetRangeReader.ts`, `src/utils/popularActsMerge.ts`, `src/utils/searchMatching.ts`, `src/utils/ttlCache.ts`
- **Imports (external):** `hyparquet`, `hyparquet-compressors`
- **Imported by:** `server.ts`, `src/server/dashboardExplorerService.ts`, `src/server/liveInsightsService.ts`, `src/server/precomputedTrailsService.ts`, `src/server/staleFallback.test.ts`, `src/server/topicBriefingService.ts`

### `src/server/precomputedTrailsService.ts`
- **Layer:** L5 server-domain · **Lines:** 186 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/server/multiCatalogGraphService.ts`, `src/types/civic.ts` *(type)*, `src/utils/precomputedTrails.ts`, `src/utils/ttlCache.ts`
- **Imports (external):** `node:fs`, `node:path`
- **Imported by:** `server.ts`

### `src/server/publishedSummaries.test.ts`
- **Layer:** L5 server-domain · **Lines:** 92 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/publishedSummaries.ts`, `src/utils/ddkBridge.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/publishedSummaries.ts`
- **Layer:** L5 server-domain · **Lines:** 71 · **Fan-out:** 0 · **Fan-in:** 2
- **Imports (internal):** *(none)*
- **Imports (external):** `hyparquet`
- **Imported by:** `src/server/extendedLiveInsights.ts`, `src/server/publishedSummaries.test.ts`

### `src/server/staleFallback.test.ts`
- **Layer:** L5 server-domain · **Lines:** 94 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/server/multiCatalogGraphService.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/topicBriefingService.ts`
- **Layer:** L5 server-domain · **Lines:** 592 · **Fan-out:** 12 · **Fan-in:** 1
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/data/insightsAndTopics.ts`, `src/server/extendedLiveInsights.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/server/multiCatalogGraphService.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/federalAgencyProfile.ts`, `src/utils/formatters.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `server.ts`

### `src/server/topics.ts`
- **Layer:** L5 server-domain · **Lines:** 247 · **Fan-out:** 4 · **Fan-in:** 4
- **Imports (internal):** `src/server/logger.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/dashboardExplorerService.ts`, `src/server/discovery.test.ts`, `src/server/entityDossierBuilders.ts`, `src/server/multiCatalogGraphService.ts`

### `src/types/civic.ts`
- **Layer:** L1 types · **Lines:** 1205 · **Fan-out:** 0 · **Fan-in:** 70
- **Imports (internal):** *(none)*
- **Imported by:** `scripts/precompute-trails.ts` *(type)*, `server.ts` *(type)*, `src/App.tsx`, `src/components/ActionDestination.tsx` *(type)*, `src/components/blocks/CatalogTablesBlock.tsx`, `src/components/blocks/ComparisonChartBlock.tsx`, `src/components/blocks/ConnectionTracerBlock.tsx`, `src/components/blocks/DashboardShell.tsx`, `src/components/blocks/DataTableBlock.tsx` *(type)*, `src/components/blocks/ExecutiveOrderDocumentBlock.tsx` *(type)*, `src/components/blocks/ProportionalBarBlock.tsx`, `src/components/blocks/ScorecardListBlock.tsx`, `src/components/blocks/TableVisualizers.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx` *(type)*, `src/components/BuildWithAiDialog.tsx`, `src/components/CivicLink.tsx` *(type)*, `src/components/DdkEtlDrawer.tsx` *(type)*, `src/components/InsightDashboardView.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/SearchBar.tsx`, `src/components/SearchHomeView.tsx`, `src/components/SearchResultsView.tsx`, `src/components/TopicLensView.tsx` *(type)*, `src/context/CivicNavigationContext.tsx` *(type)*, `src/data/archetypeRegistry.ts` *(type)*, `src/data/dashboardDirectory.ts` *(type)*, `src/data/expandedInsightsRegistry.ts` *(type)*, `src/data/insightsAndTopics.ts` *(type)*, `src/server/catalogPreviewService.ts` *(type)*, `src/server/dashboardExplorerService.test.ts` *(type)*, `src/server/dashboardExplorerService.ts` *(type)*, `src/server/dashboardSources.ts` *(type)*, `src/server/directory.ts` *(type)*, `src/server/entityDossierBuilders.ts` *(type)*, `src/server/extendedLiveInsights.ts` *(type)*, `src/server/extendedSearchService.ts` *(type)*, `src/server/insightBuilders.ts` *(type)*, `src/server/liveActivityService.test.ts` *(type)*, `src/server/liveActivityService.ts` *(type)*, `src/server/liveInsightsService.ts` *(type)*, `src/server/multiCatalogGraphService.ts` *(type)*, `src/server/precomputedTrailsService.ts` *(type)*, `src/server/topicBriefingService.ts` *(type)*, `src/server/topics.ts` *(type)*, `src/utils/corridorGrouping.test.ts` *(type)*, `src/utils/corridorGrouping.ts` *(type)*, `src/utils/csrGraphIndex.test.ts`, `src/utils/csrGraphIndex.ts` *(type)*, `src/utils/dashboardUx.test.ts` *(type)*, `src/utils/dataTypeVisuals.ts` *(type)*, `src/utils/ddkBridge.test.ts` *(type)*, `src/utils/ddkBridge.ts`, `src/utils/destinationModel.ts` *(type)*, `src/utils/downloadFile.ts` *(type)*, `src/utils/entityGraphMatching.test.ts` *(type)*, `src/utils/entityGraphMatching.ts` *(type)*, `src/utils/entityLinkResolver.ts` *(type)*, `src/utils/executiveOrderParser.ts` *(type)*, `src/utils/federalAgencyProfile.ts` *(type)*, `src/utils/federationGraph.ts` *(type)*, `src/utils/graphKernel.test.ts`, `src/utils/graphKernel.ts` *(type)*, `src/utils/homepageFormatting.ts` *(type)*, `src/utils/liveInsightsClient.ts`, `src/utils/multiCatalogClient.ts` *(type)*, `src/utils/precomputedTrails.test.ts` *(type)*, `src/utils/precomputedTrails.ts` *(type)*, `src/utils/relationshipGrouping.test.ts` *(type)*, `src/utils/relationshipGrouping.ts` *(type)*, `src/utils/searchMatching.ts` *(type)*

### `src/utils/aiPromptBuilder.test.ts`
- **Layer:** L3 utils · **Lines:** 55 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/aiPromptBuilder.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/aiPromptBuilder.ts`
- **Layer:** L3 utils · **Lines:** 88 · **Fan-out:** 1 · **Fan-in:** 3
- **Imports (internal):** `src/config/catalogUrls.ts`
- **Imported by:** `src/components/BuildWithAiDialog.tsx`, `src/components/SearchHomeView.tsx`, `src/utils/aiPromptBuilder.test.ts`

### `src/utils/api.ts`
- **Layer:** L3 utils · **Lines:** 58 · **Fan-out:** 0 · **Fan-in:** 4
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/DdkEtlDrawer.tsx`, `src/utils/ddkBridge.ts`, `src/utils/liveInsightsClient.ts`, `src/utils/multiCatalogClient.ts`

### `src/utils/chartMath.test.ts`
- **Layer:** L3 utils · **Lines:** 71 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/chartMath.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/chartMath.ts`
- **Layer:** L3 utils · **Lines:** 199 · **Fan-out:** 0 · **Fan-in:** 5
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/blocks/ComparisonChartBlock.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/blocks/TableVisualizers.tsx`, `src/server/insightBuilders.ts`, `src/utils/chartMath.test.ts`

### `src/utils/civicPrimitives.test.ts`
- **Layer:** L3 utils · **Lines:** 122 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/civicPrimitives.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/civicPrimitives.ts`
- **Layer:** L3 utils · **Lines:** 192 · **Fan-out:** 0 · **Fan-in:** 20
- **Imports (internal):** *(none)*
- **Imported by:** `scripts/audit-dag-csv.ts`, `src/components/LiveArchetypeView.tsx`, `src/server/dashboardExplorerService.ts`, `src/server/entityDossierBuilders.ts`, `src/server/extendedLiveInsights.ts`, `src/server/extendedSearchService.ts`, `src/server/insightBuilders.ts`, `src/server/liveActivityService.ts`, `src/server/manifestService.ts`, `src/server/multiCatalogGraphService.ts`, `src/server/topicBriefingService.ts`, `src/server/topics.ts`, `src/utils/civicPrimitives.test.ts`, `src/utils/csrGraphIndex.ts`, `src/utils/ddkBridge.ts`, `src/utils/displayNormalization.ts`, `src/utils/federalAgencyProfile.ts`, `src/utils/homepageFormatting.ts`, `src/utils/officialUrlComposer.ts`, `src/utils/searchMatching.ts`

### `src/utils/clipboard.test.ts`
- **Layer:** L3 utils · **Lines:** 29 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/clipboard.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/clipboard.ts`
- **Layer:** L3 utils · **Lines:** 26 · **Fan-out:** 0 · **Fan-in:** 4
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/BuildWithAiDialog.tsx`, `src/components/DdkEtlDrawer.tsx`, `src/components/SearchHomeView.tsx`, `src/utils/clipboard.test.ts`

### `src/utils/corridorGrouping.test.ts`
- **Layer:** L3 utils · **Lines:** 198 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/types/civic.ts` *(type)*, `src/utils/corridorGrouping.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/corridorGrouping.ts`
- **Layer:** L3 utils · **Lines:** 166 · **Fan-out:** 1 · **Fan-in:** 3
- **Imports (internal):** `src/types/civic.ts` *(type)*
- **Imported by:** `src/components/blocks/ConnectionTracerBlock.tsx`, `src/utils/corridorGrouping.test.ts`, `src/utils/csrGraphIndex.ts`

### `src/utils/csrGraphIndex.test.ts`
- **Layer:** L3 utils · **Lines:** 207 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/types/civic.ts`, `src/utils/csrGraphIndex.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/csrGraphIndex.ts`
- **Layer:** L3 utils · **Lines:** 1151 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/corridorGrouping.ts`, `src/utils/formatters.ts`, `src/utils/parquetRangeReader.ts`
- **Imported by:** `src/server/multiCatalogGraphService.ts`, `src/utils/csrGraphIndex.test.ts`

### `src/utils/dashboardUx.test.ts`
- **Layer:** L3 utils · **Lines:** 50 · **Fan-out:** 6 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/data/insightsAndTopics.ts`, `src/types/civic.ts` *(type)*, `src/utils/ddkBridge.ts`, `src/utils/homepageFormatting.ts`, `src/utils/searchMatching.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/dataTypeVisuals.ts`
- **Layer:** L3 utils · **Lines:** 359 · **Fan-out:** 1 · **Fan-in:** 5
- **Imports (internal):** `src/types/civic.ts` *(type)*
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/LiveArchetypeView.tsx`, `src/components/SearchBar.tsx`, `src/components/SearchHomeView.tsx`, `src/components/SearchResultsView.tsx`, `src/utils/graphKernel.test.ts` *(dyn)*

### `src/utils/ddkBridge.test.ts`
- **Layer:** L3 utils · **Lines:** 240 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/types/civic.ts` *(type)*, `src/utils/ddkBridge.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/ddkBridge.ts`
- **Layer:** L3 utils · **Lines:** 629 · **Fan-out:** 5 · **Fan-in:** 11
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/types/civic.ts`, `src/utils/api.ts`, `src/utils/civicPrimitives.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `src/App.tsx`, `src/components/blocks/CatalogTablesBlock.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/DdkEtlDrawer.tsx`, `src/components/Header.tsx`, `src/components/SearchHomeView.tsx`, `src/server/discovery.test.ts`, `src/server/publishedSummaries.test.ts`, `src/utils/dashboardUx.test.ts`, `src/utils/ddkBridge.test.ts`, `src/utils/downloadFile.ts`

### `src/utils/ddkFetch.test.ts`
- **Layer:** L3 utils · **Lines:** 89 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/ddkFetch.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/ddkFetch.ts`
- **Layer:** L3 utils · **Lines:** 163 · **Fan-out:** 1 · **Fan-in:** 5
- **Imports (internal):** `src/config/catalogUrls.ts`
- **Imported by:** `scripts/precompute-trails.ts`, `src/server/manifestService.ts`, `src/server/multiCatalogGraphService.ts`, `src/utils/ddkFetch.test.ts`, `src/utils/parquetRangeReader.ts`

### `src/utils/destinationModel.test.ts`
- **Layer:** L3 utils · **Lines:** 146 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/destinationModel.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/destinationModel.ts`
- **Layer:** L3 utils · **Lines:** 256 · **Fan-out:** 1 · **Fan-in:** 13
- **Imports (internal):** `src/types/civic.ts` *(type)*
- **Imported by:** `src/App.tsx`, `src/components/ActionDestination.tsx`, `src/components/blocks/DashboardShell.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx` *(type)*, `src/components/Header.tsx`, `src/components/InsightDashboardView.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/SearchBar.tsx`, `src/components/SearchHomeView.tsx`, `src/components/SearchResultsView.tsx`, `src/components/TopicLensView.tsx`, `src/utils/destinationModel.test.ts`, `src/utils/entityLinkResolver.ts`

### `src/utils/displayNormalization.test.ts`
- **Layer:** L3 utils · **Lines:** 144 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/displayNormalization.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/displayNormalization.ts`
- **Layer:** L3 utils · **Lines:** 851 · **Fan-out:** 1 · **Fan-in:** 13
- **Imports (internal):** `src/utils/civicPrimitives.ts`
- **Imported by:** `src/components/blocks/ConnectionTracerBlock.tsx`, `src/components/DdkEtlDrawer.tsx`, `src/components/LiveArchetypeView.tsx`, `src/server/catalogPreviewService.ts`, `src/server/dashboardExplorerService.test.ts`, `src/server/dashboardExplorerService.ts`, `src/server/entityDossierBuilders.ts`, `src/server/extendedSearchService.ts`, `src/server/liveActivityService.ts`, `src/server/multiCatalogGraphService.ts`, `src/server/topicBriefingService.ts`, `src/utils/displayNormalization.test.ts`, `src/utils/relationshipGrouping.test.ts` *(dyn)*

### `src/utils/downloadFile.ts`
- **Layer:** L3 utils · **Lines:** 23 · **Fan-out:** 2 · **Fan-in:** 4
- **Imports (internal):** `src/types/civic.ts` *(type)*, `src/utils/ddkBridge.ts`
- **Imported by:** `src/App.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/DdkEtlDrawer.tsx`, `src/components/InsightDashboardView.tsx`

### `src/utils/entityGraphMatching.test.ts`
- **Layer:** L3 utils · **Lines:** 115 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/types/civic.ts` *(type)*, `src/utils/entityGraphMatching.ts`, `src/utils/graphKernel.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/entityGraphMatching.ts`
- **Layer:** L3 utils · **Lines:** 56 · **Fan-out:** 1 · **Fan-in:** 2
- **Imports (internal):** `src/types/civic.ts` *(type)*
- **Imported by:** `src/server/multiCatalogGraphService.ts`, `src/utils/entityGraphMatching.test.ts`

### `src/utils/entityLinkResolver.test.ts`
- **Layer:** L3 utils · **Lines:** 214 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/entityLinkResolver.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/entityLinkResolver.ts`
- **Layer:** L3 utils · **Lines:** 200 · **Fan-out:** 4 · **Fan-in:** 3
- **Imports (internal):** `src/data/insightsAndTopics.ts`, `src/types/civic.ts` *(type)*, `src/utils/destinationModel.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/components/CivicLink.tsx`, `src/server/multiCatalogGraphService.ts`, `src/utils/entityLinkResolver.test.ts`

### `src/utils/executiveOrderParser.test.ts`
- **Layer:** L3 utils · **Lines:** 137 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/executiveOrderParser.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/executiveOrderParser.ts`
- **Layer:** L3 utils · **Lines:** 500 · **Fan-out:** 1 · **Fan-in:** 2
- **Imports (internal):** `src/types/civic.ts` *(type)*
- **Imported by:** `src/server/multiCatalogGraphService.ts`, `src/utils/executiveOrderParser.test.ts`

### `src/utils/federalAgencyProfile.test.ts`
- **Layer:** L3 utils · **Lines:** 266 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/federalAgencyProfile.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/federalAgencyProfile.ts`
- **Layer:** L3 utils · **Lines:** 764 · **Fan-out:** 2 · **Fan-in:** 5
- **Imports (internal):** `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/insightBuilders.ts`, `src/server/multiCatalogGraphService.ts`, `src/server/topicBriefingService.ts`, `src/utils/federalAgencyProfile.test.ts`, `src/utils/relationshipGrouping.test.ts` *(dyn)*

### `src/utils/federationGraph.test.ts`
- **Layer:** L3 utils · **Lines:** 198 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/federationGraph.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/federationGraph.ts`
- **Layer:** L3 utils · **Lines:** 790 · **Fan-out:** 2 · **Fan-in:** 6
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/types/civic.ts` *(type)*
- **Imported by:** `scripts/precompute-trails.ts`, `src/components/DdkEtlDrawer.tsx`, `src/server/multiCatalogGraphService.ts`, `src/utils/federationGraph.test.ts`, `src/utils/precomputedTrails.test.ts`, `src/utils/precomputedTrails.ts`

### `src/utils/formatters.ts`
- **Layer:** L3 utils · **Lines:** 257 · **Fan-out:** 0 · **Fan-in:** 18
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/blocks/ConnectionTracerBlock.tsx`, `src/components/blocks/ProportionalBarBlock.tsx`, `src/components/DdkEtlDrawer.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/SearchHomeView.tsx`, `src/components/SearchResultsView.tsx`, `src/server/dashboardExplorerService.ts`, `src/server/entityDossierBuilders.ts`, `src/server/extendedLiveInsights.ts`, `src/server/insightBuilders.ts`, `src/server/liveActivityService.ts`, `src/server/multiCatalogGraphService.ts`, `src/server/topicBriefingService.ts`, `src/utils/csrGraphIndex.ts`, `src/utils/graphKernel.test.ts` *(dyn)*, `src/utils/graphKernel.ts`, `src/utils/relationshipGrouping.test.ts` *(dyn)*, `src/utils/relationshipGrouping.ts`

### `src/utils/graphKernel.test.ts`
- **Layer:** L3 utils · **Lines:** 428 · **Fan-out:** 8 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/data/dashboardDirectory.ts`, `src/data/expandedInsightsRegistry.ts`, `src/types/civic.ts`, `src/utils/dataTypeVisuals.ts` *(dyn)*, `src/utils/formatters.ts` *(dyn)*, `src/utils/graphKernel.ts`, `src/utils/parquetRangeReader.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/graphKernel.ts`
- **Layer:** L3 utils · **Lines:** 385 · **Fan-out:** 2 · **Fan-in:** 5
- **Imports (internal):** `src/types/civic.ts` *(type)*, `src/utils/formatters.ts`
- **Imported by:** `src/components/blocks/ConnectionTracerBlock.tsx`, `src/server/discovery.test.ts`, `src/server/multiCatalogGraphService.ts`, `src/utils/entityGraphMatching.test.ts`, `src/utils/graphKernel.test.ts`

### `src/utils/homepageFormatting.test.ts`
- **Layer:** L3 utils · **Lines:** 120 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/homepageFormatting.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/homepageFormatting.ts`
- **Layer:** L3 utils · **Lines:** 445 · **Fan-out:** 3 · **Fan-in:** 6
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/components/blocks/CatalogTablesBlock.tsx`, `src/components/DdkEtlDrawer.tsx`, `src/components/SearchHomeView.tsx`, `src/server/committeeReports.ts`, `src/utils/dashboardUx.test.ts`, `src/utils/homepageFormatting.test.ts`

### `src/utils/liveInsightsClient.ts`
- **Layer:** L3 utils · **Lines:** 36 · **Fan-out:** 2 · **Fan-in:** 1
- **Imports (internal):** `src/types/civic.ts`, `src/utils/api.ts`
- **Imported by:** `src/App.tsx`

### `src/utils/multiCatalogClient.ts`
- **Layer:** L3 utils · **Lines:** 177 · **Fan-out:** 2 · **Fan-in:** 7
- **Imports (internal):** `src/types/civic.ts` *(type)*, `src/utils/api.ts`
- **Imported by:** `src/App.tsx`, `src/components/blocks/ConnectionTracerBlock.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/SearchBar.tsx`, `src/components/SearchResultsView.tsx`, `src/components/TopicLensView.tsx`

### `src/utils/officialUrlComposer.test.ts`
- **Layer:** L3 utils · **Lines:** 255 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/officialUrlComposer.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/officialUrlComposer.ts`
- **Layer:** L3 utils · **Lines:** 528 · **Fan-out:** 1 · **Fan-in:** 14
- **Imports (internal):** `src/utils/civicPrimitives.ts`
- **Imported by:** `src/components/ActionDestination.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/blocks/ExecutiveOrderDocumentBlock.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`, `src/components/LiveArchetypeView.tsx`, `src/server/dashboardExplorerService.ts`, `src/server/discovery.test.ts`, `src/server/extendedLiveInsights.ts`, `src/server/insightBuilders.ts`, `src/server/liveActivityService.ts`, `src/server/multiCatalogGraphService.ts`, `src/server/topics.ts`, `src/utils/entityLinkResolver.ts`, `src/utils/officialUrlComposer.test.ts`

### `src/utils/parquetRangeReader.ts`
- **Layer:** L3 utils · **Lines:** 65 · **Fan-out:** 1 · **Fan-in:** 4
- **Imports (internal):** `src/utils/ddkFetch.ts`
- **Imported by:** `src/server/extendedLiveInsights.ts`, `src/server/multiCatalogGraphService.ts`, `src/utils/csrGraphIndex.ts`, `src/utils/graphKernel.test.ts`

### `src/utils/popularActsMerge.test.ts`
- **Layer:** L3 utils · **Lines:** 161 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/popularActsMerge.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/popularActsMerge.ts`
- **Layer:** L3 utils · **Lines:** 190 · **Fan-out:** 0 · **Fan-in:** 2
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/multiCatalogGraphService.ts`, `src/utils/popularActsMerge.test.ts`

### `src/utils/precomputedTrails.test.ts`
- **Layer:** L3 utils · **Lines:** 381 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/types/civic.ts` *(type)*, `src/utils/federationGraph.ts`, `src/utils/precomputedTrails.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/precomputedTrails.ts`
- **Layer:** L3 utils · **Lines:** 703 · **Fan-out:** 3 · **Fan-in:** 5
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/types/civic.ts` *(type)*, `src/utils/federationGraph.ts`
- **Imported by:** `scripts/precompute-trails.ts`, `src/App.tsx`, `src/server/liveDataReadiness.test.ts`, `src/server/precomputedTrailsService.ts`, `src/utils/precomputedTrails.test.ts`

### `src/utils/relationshipGrouping.test.ts`
- **Layer:** L3 utils · **Lines:** 269 · **Fan-out:** 5 · **Fan-in:** 0
- **Imports (internal):** `src/types/civic.ts` *(type)*, `src/utils/displayNormalization.ts` *(dyn)*, `src/utils/federalAgencyProfile.ts` *(dyn)*, `src/utils/formatters.ts` *(dyn)*, `src/utils/relationshipGrouping.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/relationshipGrouping.ts`
- **Layer:** L3 utils · **Lines:** 383 · **Fan-out:** 2 · **Fan-in:** 2
- **Imports (internal):** `src/types/civic.ts` *(type)*, `src/utils/formatters.ts`
- **Imported by:** `src/components/LiveArchetypeView.tsx`, `src/utils/relationshipGrouping.test.ts`

### `src/utils/resolver.test.ts`
- **Layer:** L3 utils · **Lines:** 23 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/resolver.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/resolver.ts`
- **Layer:** L3 utils · **Lines:** 67 · **Fan-out:** 0 · **Fan-in:** 3
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/SearchBar.tsx`, `src/components/SearchResultsView.tsx`, `src/utils/resolver.test.ts`

### `src/utils/searchMatching.test.ts`
- **Layer:** L3 utils · **Lines:** 65 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/searchMatching.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/searchMatching.ts`
- **Layer:** L3 utils · **Lines:** 146 · **Fan-out:** 2 · **Fan-in:** 6
- **Imports (internal):** `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/components/SearchBar.tsx`, `src/components/SearchResultsView.tsx`, `src/server/directory.ts`, `src/server/multiCatalogGraphService.ts`, `src/utils/dashboardUx.test.ts`, `src/utils/searchMatching.test.ts`

### `src/utils/ttlCache.test.ts`
- **Layer:** L3 utils · **Lines:** 60 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/ttlCache.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/ttlCache.ts`
- **Layer:** L3 utils · **Lines:** 97 · **Fan-out:** 0 · **Fan-in:** 13
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/catalogPreviewService.ts`, `src/server/dashboardExplorerService.ts`, `src/server/entityDossierBuilders.ts`, `src/server/extendedLiveInsights.ts`, `src/server/extendedSearchService.ts`, `src/server/liveActivityService.ts`, `src/server/liveInsightsService.ts`, `src/server/manifestService.ts`, `src/server/multiCatalogGraphService.ts`, `src/server/precomputedTrailsService.ts`, `src/server/topicBriefingService.ts`, `src/utils/ddkBridge.ts`, `src/utils/ttlCache.test.ts`

### `vite.config.ts`
- **Layer:** L7 root-config · **Lines:** 45 · **Fan-out:** 0 · **Fan-in:** 0
- **Imports (internal):** *(none)*
- **Imports (external):** `@tailwindcss/vite`, `@vitejs/plugin-react`, `fs`, `path`, `vite`
- **Imported by:** *(none)*
