# CivicLedger — Complete Import DAG Inventory

Generated automatically by `npx tsx scripts/generate-dag.ts`.

## Summary

| Metric | Value |
| --- | --- |
| Total source files scanned | **247** (208 app/script, 39 tests) |
| Total lines of code | **61,313** |
| Total internal edges | **1104** (886 runtime/side-effect/dynamic, 218 type-only, 9 dynamic) |
| Runtime dependency cycles (SCC) | **0** |
| All-edge dependency cycles (incl. type-only) | **0** |
| CL-SPEC-1 layer violations (non-test) | **0** (0 runtime, 0 type-only) |
| Unresolved local specifiers | **0** |
| Files exceeding CL-SPEC-1 hard ceiling (>800 lines) | **10** |

## Layer-Level Dependency Matrix

```mermaid
flowchart TD
  L0_config["L0 config\n1 files · 36 lines"]
  L1_types["L1 types\n1 files · 1,205 lines"]
  L2_data["L2 data\n4 files · 1,217 lines"]
  L3_utils["L3 utils\n56 files · 14,046 lines"]
  L4_context["L4 context\n1 files · 34 lines"]
  L4_server_core["L4 server-core\n4 files · 522 lines"]
  L5_server_domain["L5 server-domain\n142 files · 28,143 lines"]
  L5_ui_components["L5 ui-components\n25 files · 11,981 lines"]
  L5_ui_styles["L5 ui-styles\n1 files · 70 lines"]
  L6_composition_root["L6 composition-root\n4 files · 1,492 lines"]
  L7_root_config["L7 root-config\n1 files · 45 lines"]
  L7_tooling_script["L7 tooling/script\n7 files · 2,522 lines"]
  L2_data -->|4| L1_types
  L3_utils -->|5| L0_config
  L3_utils -->|26| L1_types
  L3_utils -->|7| L2_data
  L4_context -->|1| L1_types
  L4_server_core -->|1| L0_config
  L4_server_core -->|5| L3_utils
  L5_server_domain -->|3| L0_config
  L5_server_domain -->|112| L1_types
  L5_server_domain -->|30| L2_data
  L5_server_domain -->|223| L3_utils
  L5_server_domain -->|67| L4_server_core
  L5_ui_components -->|20| L1_types
  L5_ui_components -->|6| L2_data
  L5_ui_components -->|64| L3_utils
  L5_ui_components -->|3| L4_context
  L6_composition_root -->|2| L1_types
  L6_composition_root -->|3| L2_data
  L6_composition_root -->|6| L3_utils
  L6_composition_root -->|1| L4_context
  L6_composition_root -->|2| L4_server_core
  L6_composition_root -->|10| L5_server_domain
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
| `src/types/civic.ts` | L1 types | 1205 | 166 |
| `src/utils/civicPrimitives.ts` | L3 utils | 207 | 86 |
| `src/utils/displayNormalization.ts` | L3 utils | 851 | 53 |
| `src/utils/formatters.ts` | L3 utils | 257 | 40 |
| `src/server/logger.ts` | L4 server-core | 40 | 37 |
| `src/server/explorers/explorerCore.ts` | L5 server-domain | 346 | 33 |
| `src/data/archetypeRegistry.ts` | L2 data | 410 | 25 |
| `src/server/dashboardSources.ts` | L5 server-domain | 89 | 24 |
| `src/utils/officialUrlComposer.ts` | L3 utils | 528 | 24 |
| `src/server/insights/extended/extendedHelpers.ts` | L5 server-domain | 134 | 20 |
| `src/server/graph/graphTypes.ts` | L5 server-domain | 286 | 18 |
| `src/server/manifestService.ts` | L4 server-core | 173 | 17 |
| `src/server/dossiers/dossierHelpers.ts` | L5 server-domain | 97 | 15 |
| `src/server/graph/graphStore.ts` | L5 server-domain | 576 | 15 |
| `src/utils/ttlCache.ts` | L3 utils | 97 | 15 |

### Top 15 Highest Fan-Out Modules (Most Internal Imports)

| File | Layer | Lines | Internal Imports | External Packages |
| --- | --- | ---: | ---: | ---: |
| `src/server/explorers/registry.ts` | L5 server-domain | 65 | 31 | 0 |
| `src/server/dossiers/registry.ts` | L5 server-domain | 131 | 21 | 0 |
| `src/App.tsx` | L6 composition-root | 871 | 19 | 2 |
| `src/server/dossiers/dossierTransforms.test.ts` | L5 server-domain | 401 | 19 | 2 |
| `src/server/insights/extended/registry.ts` | L5 server-domain | 103 | 19 | 0 |
| `src/components/LiveArchetypeView.tsx` | L5 ui-components | 1489 | 15 | 2 |
| `src/server/insights/expanded/registry.ts` | L5 server-domain | 56 | 15 | 0 |
| `server.ts` | L6 composition-root | 582 | 14 | 5 |
| `src/components/SearchHomeView.tsx` | L5 ui-components | 1138 | 14 | 2 |
| `src/server/graph/graphSearch.ts` | L5 server-domain | 442 | 14 | 0 |
| `src/server/dossiers/archetypes/entityGraphDossier.ts` | L5 server-domain | 237 | 13 | 0 |
| `src/components/InsightDashboardView.tsx` | L5 ui-components | 203 | 12 | 1 |
| `src/server/activity/registry.ts` | L5 server-domain | 51 | 12 | 0 |
| `src/server/dossiers/archetypes/federalAgencyDossier.ts` | L5 server-domain | 387 | 12 | 0 |
| `src/server/graph/graphStore.ts` | L5 server-domain | 576 | 12 | 0 |

## Zero-Importer Non-Test Files (Entry Points, Scripts & Potential Orphans)

- `index.html` (L6 composition-root, 33 lines)
- `scripts/audit-dag-csv.ts` (L7 tooling/script, 314 lines)
- `scripts/generate-dag.ts` (L7 tooling/script, 234 lines)
- `scripts/precompute-trails.ts` (L7 tooling/script, 132 lines)
- `server.ts` (L6 composition-root, 582 lines)
- `vite.config.ts` (L7 root-config, 45 lines)

## Oversized Files (>800 Lines — CL-SPEC-1 Axiom III Ratchet List)

| File | Layer | Lines |
| --- | --- | ---: |
| `src/components/LiveArchetypeView.tsx` | L5 ui-components | 1,489 |
| `src/components/blocks/TableVisualizers.tsx` | L5 ui-components | 1,415 |
| `src/components/blocks/ConnectionTracerBlock.tsx` | L5 ui-components | 1,401 |
| `src/types/civic.ts` | L1 types | 1,205 |
| `src/utils/csrGraphIndex.ts` | L3 utils | 1,151 |
| `src/components/SearchHomeView.tsx` | L5 ui-components | 1,138 |
| `src/components/DdkEtlDrawer.tsx` | L5 ui-components | 1,137 |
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
- **Layer:** L7 tooling/script · **Lines:** 305 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `scripts/check-standards.ts`
- **Imports (external):** `node:assert/strict`, `node:fs`, `node:os`, `node:path`, `node:test`
- **Imported by:** *(none)*

### `scripts/check-standards.ts`
- **Layer:** L7 tooling/script · **Lines:** 267 · **Fan-out:** 2 · **Fan-in:** 1
- **Imports (internal):** `scripts/dagShared.ts`, `scripts/standardsScanners.ts`
- **Imports (external):** `node:fs`, `node:path`, `node:url`
- **Imported by:** `scripts/check-standards.test.ts`

### `scripts/dagShared.ts`
- **Layer:** L7 tooling/script · **Lines:** 631 · **Fan-out:** 0 · **Fan-in:** 4
- **Imports (internal):** *(none)*
- **Imports (external):** `node:fs`, `node:path`
- **Imported by:** `scripts/audit-dag-csv.ts`, `scripts/check-standards.ts`, `scripts/generate-dag.ts`, `scripts/standardsScanners.ts`

### `scripts/generate-dag.ts`
- **Layer:** L7 tooling/script · **Lines:** 234 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `scripts/dagShared.ts`
- **Imports (external):** `node:fs`, `node:path`
- **Imported by:** *(none)*

### `scripts/precompute-trails.ts`
- **Layer:** L7 tooling/script · **Lines:** 132 · **Fan-out:** 4 · **Fan-in:** 0
- **Imports (internal):** `src/types/civic.ts` *(type)*, `src/utils/ddkFetch.ts`, `src/utils/federationGraph.ts`, `src/utils/precomputedTrails.ts`
- **Imports (external):** `node:child_process`, `node:fs`, `node:path`
- **Imported by:** *(none)*

### `scripts/standardsScanners.ts`
- **Layer:** L7 tooling/script · **Lines:** 639 · **Fan-out:** 1 · **Fan-in:** 2
- **Imports (internal):** `scripts/dagShared.ts`
- **Imported by:** `scripts/audit-dag-csv.ts`, `scripts/check-standards.ts`

### `server.ts`
- **Layer:** L6 composition-root · **Lines:** 582 · **Fan-out:** 14 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/server/activity/feedService.ts`, `src/server/catalogPreviewService.ts`, `src/server/dossiers/registry.ts`, `src/server/explorers/explorerService.ts`, `src/server/graph/graphQueries.ts`, `src/server/graph/graphSearch.ts`, `src/server/graph/graphStore.ts`, `src/server/httpHelpers.ts`, `src/server/liveInsightsService.ts`, `src/server/logger.ts`, `src/server/precomputedTrailsService.ts`, `src/server/topicBriefingService.ts`, `src/types/civic.ts` *(type)*
- **Imports (external):** `dotenv/config`, `express`, `node:path`, `node:url`, `vite`
- **Imported by:** *(none)*

### `src/App.tsx`
- **Layer:** L6 composition-root · **Lines:** 871 · **Fan-out:** 19 · **Fan-in:** 1
- **Imports (internal):** `src/components/blocks/LiveErrorPanel.tsx`, `src/components/DdkEtlDrawer.tsx` *(dyn)*, `src/components/ErrorBoundary.tsx`, `src/components/Header.tsx`, `src/components/InsightDashboardView.tsx` *(dyn)*, `src/components/LiveArchetypeView.tsx` *(dyn)*, `src/components/SearchHomeView.tsx`, `src/components/SearchResultsView.tsx`, `src/components/TopicLensView.tsx`, `src/context/CivicNavigationContext.tsx`, `src/data/dashboardDirectory.ts`, `src/data/insightsAndTopics.ts`, `src/types/civic.ts`, `src/utils/ddkBridge.ts`, `src/utils/destinationModel.ts`, `src/utils/downloadFile.ts`, `src/utils/liveInsightsClient.ts`, `src/utils/multiCatalogClient.ts`, `src/utils/precomputedTrails.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/main.tsx`

### `src/components/ActionDestination.tsx`
- **Layer:** L5 ui-components · **Lines:** 192 · **Fan-out:** 4 · **Fan-in:** 5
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
- **Layer:** L5 ui-components · **Lines:** 1401 · **Fan-out:** 7 · **Fan-in:** 3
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
- **Layer:** L0 config · **Lines:** 36 · **Fan-out:** 0 · **Fan-in:** 9
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/eoArchive.ts`, `src/server/graph/graphStore.ts`, `src/server/manifestService.ts`, `src/utils/aiPromptBuilder.ts`, `src/utils/ddkBridge.ts`, `src/utils/ddkFetch.ts`, `src/utils/federationGraph.ts`, `src/utils/precomputedTrails.ts`

### `src/context/CivicNavigationContext.tsx`
- **Layer:** L4 context · **Lines:** 34 · **Fan-out:** 1 · **Fan-in:** 4
- **Imports (internal):** `src/types/civic.ts` *(type)*
- **Imports (external):** `react`
- **Imported by:** `src/App.tsx`, `src/components/ActionDestination.tsx`, `src/components/blocks/ComparisonChartBlock.tsx`, `src/components/TopicLensView.tsx`

### `src/data/archetypeRegistry.ts`
- **Layer:** L2 data · **Lines:** 410 · **Fan-out:** 1 · **Fan-in:** 25
- **Imports (internal):** `src/types/civic.ts` *(type)*
- **Imported by:** `server.ts`, `src/components/LiveArchetypeView.tsx`, `src/components/SearchHomeView.tsx`, `src/server/dossiers/archetypes/billDiffDossier.ts` *(type)*, `src/server/dossiers/archetypes/courtCaseDossier.ts` *(type)*, `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/archetypes/entityGraphResolver.ts` *(type)*, `src/server/dossiers/archetypes/executiveOrderDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalJudgeDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalRuleDossier.ts` *(type)*, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts` *(type)*, `src/server/dossiers/archetypes/healthcareProviderDossier.ts` *(type)*, `src/server/dossiers/archetypes/hearingVideoDossier.ts` *(type)*, `src/server/dossiers/archetypes/hospitalResearchDossier.ts` *(type)*, `src/server/dossiers/archetypes/memberOfCongressDossier.ts` *(type)*, `src/server/dossiers/archetypes/nonprofit527Dossier.ts` *(type)*, `src/server/dossiers/archetypes/pacCommitteeDossier.ts` *(type)*, `src/server/dossiers/archetypes/placeDistrictDossier.ts` *(type)*, `src/server/dossiers/archetypes/popularActDossier.ts` *(type)*, `src/server/dossiers/dossierContext.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts` *(type)*, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`, `src/server/liveDataReadiness.test.ts`, `src/utils/graphKernel.test.ts`

### `src/data/dashboardDirectory.ts`
- **Layer:** L2 data · **Lines:** 654 · **Fan-out:** 1 · **Fan-in:** 14
- **Imports (internal):** `src/types/civic.ts` *(type)*
- **Imported by:** `src/App.tsx`, `src/components/InsightDashboardView.tsx`, `src/components/SearchHomeView.tsx`, `src/data/expandedInsightsRegistry.ts`, `src/server/discovery.test.ts`, `src/server/explorers/explorerTransforms.test.ts`, `src/server/insightBuilders.test.ts`, `src/server/insights/extended/extendedTransforms.test.ts`, `src/server/liveDataReadiness.test.ts`, `src/server/liveInsightsService.ts`, `src/server/topicBriefingService.ts`, `src/utils/dashboardUx.test.ts`, `src/utils/graphKernel.test.ts`, `src/utils/homepageFormatting.ts`

### `src/data/expandedInsightsRegistry.ts`
- **Layer:** L2 data · **Lines:** 122 · **Fan-out:** 2 · **Fan-in:** 2
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/types/civic.ts` *(type)*
- **Imported by:** `src/server/insights/expanded/registry.ts`, `src/utils/graphKernel.test.ts`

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

### `src/server/activity/activityHelpers.ts`
- **Layer:** L5 server-domain · **Lines:** 165 · **Fan-out:** 2 · **Fan-in:** 14
- **Imports (internal):** `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/feedService.ts`, `src/server/activity/registry.ts` *(type)*, `src/server/activity/streams/committeeReportsStream.ts`, `src/server/activity/streams/courtDocketsStream.ts`, `src/server/activity/streams/executiveOrdersStream.ts`, `src/server/activity/streams/faraPrincipalsStream.ts`, `src/server/activity/streams/fccStream.ts`, `src/server/activity/streams/fecMattersStream.ts`, `src/server/activity/streams/gaoRecommendationsStream.ts`, `src/server/activity/streams/oiraStream.ts`, `src/server/activity/streams/policyStatementsStream.ts`, `src/server/activity/streams/scdbCasesStream.ts`, `src/server/activity/streams/senateDisclosuresStream.ts`

### `src/server/activity/activityTransforms.test.ts`
- **Layer:** L5 server-domain · **Lines:** 250 · **Fan-out:** 11 · **Fan-in:** 0
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/server/activity/registry.ts`, `src/server/activity/streams/committeeReportsStream.ts`, `src/server/activity/streams/executiveOrdersStream.ts`, `src/server/activity/streams/fccStream.ts`, `src/server/activity/streams/fecMattersStream.ts`, `src/server/activity/streams/gaoRecommendationsStream.ts`, `src/server/activity/streams/oiraStream.ts`, `src/server/activity/streams/policyStatementsStream.ts`, `src/server/fecMatters.ts`, `src/types/civic.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/activity/feedService.ts`
- **Layer:** L5 server-domain · **Lines:** 102 · **Fan-out:** 7 · **Fan-in:** 1
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/server/activity/registry.ts`, `src/server/core/parquetSlice.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/types/civic.ts` *(type)*, `src/utils/ttlCache.ts`
- **Imported by:** `server.ts`

### `src/server/activity/registry.ts`
- **Layer:** L5 server-domain · **Lines:** 51 · **Fan-out:** 12 · **Fan-in:** 2
- **Imports (internal):** `src/server/activity/activityHelpers.ts` *(type)*, `src/server/activity/streams/committeeReportsStream.ts`, `src/server/activity/streams/courtDocketsStream.ts`, `src/server/activity/streams/executiveOrdersStream.ts`, `src/server/activity/streams/faraPrincipalsStream.ts`, `src/server/activity/streams/fccStream.ts`, `src/server/activity/streams/fecMattersStream.ts`, `src/server/activity/streams/gaoRecommendationsStream.ts`, `src/server/activity/streams/oiraStream.ts`, `src/server/activity/streams/policyStatementsStream.ts`, `src/server/activity/streams/scdbCasesStream.ts`, `src/server/activity/streams/senateDisclosuresStream.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/feedService.ts`

### `src/server/activity/streams/committeeReportsStream.ts`
- **Layer:** L5 server-domain · **Lines:** 70 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/server/committeeReports.ts`, `src/types/civic.ts` *(type)*
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/registry.ts`

### `src/server/activity/streams/courtDocketsStream.ts`
- **Layer:** L5 server-domain · **Lines:** 79 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/activity/registry.ts`

### `src/server/activity/streams/executiveOrdersStream.ts`
- **Layer:** L5 server-domain · **Lines:** 88 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/registry.ts`

### `src/server/activity/streams/faraPrincipalsStream.ts`
- **Layer:** L5 server-domain · **Lines:** 77 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/activity/registry.ts`

### `src/server/activity/streams/fccStream.ts`
- **Layer:** L5 server-domain · **Lines:** 119 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/registry.ts`

### `src/server/activity/streams/fecMattersStream.ts`
- **Layer:** L5 server-domain · **Lines:** 89 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/server/fecMatters.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/registry.ts`

### `src/server/activity/streams/gaoRecommendationsStream.ts`
- **Layer:** L5 server-domain · **Lines:** 81 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/registry.ts`

### `src/server/activity/streams/oiraStream.ts`
- **Layer:** L5 server-domain · **Lines:** 85 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/registry.ts`

### `src/server/activity/streams/policyStatementsStream.ts`
- **Layer:** L5 server-domain · **Lines:** 84 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/registry.ts`

### `src/server/activity/streams/scdbCasesStream.ts`
- **Layer:** L5 server-domain · **Lines:** 81 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/activity/registry.ts`

### `src/server/activity/streams/senateDisclosuresStream.ts`
- **Layer:** L5 server-domain · **Lines:** 87 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/activity/registry.ts`

### `src/server/catalogPreviewService.ts`
- **Layer:** L5 server-domain · **Lines:** 125 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/server/logger.ts`, `src/server/manifestService.ts`, `src/types/civic.ts` *(type)*, `src/utils/displayNormalization.ts`, `src/utils/ttlCache.ts`
- **Imports (external):** `hyparquet`, `hyparquet-compressors`
- **Imported by:** `server.ts`, `src/server/httpHelpers.test.ts`

### `src/server/committeeReports.ts`
- **Layer:** L5 server-domain · **Lines:** 37 · **Fan-out:** 1 · **Fan-in:** 3
- **Imports (internal):** `src/utils/homepageFormatting.ts`
- **Imported by:** `src/server/activity/streams/committeeReportsStream.ts`, `src/server/dashboardMeasures.test.ts`, `src/server/insights/extended/officeSpending.ts`

### `src/server/core/parquetSlice.ts`
- **Layer:** L4 server-core · **Lines:** 194 · **Fan-out:** 2 · **Fan-in:** 13
- **Imports (internal):** `src/utils/parquetRangeReader.ts`, `src/utils/ttlCache.ts`
- **Imports (external):** `hyparquet`, `hyparquet-compressors`
- **Imported by:** `src/server/activity/feedService.ts`, `src/server/dashboardMeasures.test.ts`, `src/server/dossiers/archetypes/atlasConceptDossier.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/explorers/explorerCore.ts`, `src/server/extendedSearchService.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/insights/extended/corporateDistress.ts`, `src/server/insights/extended/extendedHelpers.ts` *(type)*, `src/server/insights/extended/providerIntegrity.ts`, `src/server/insights/extended/registry.ts`, `src/server/topicBriefingService.ts`

### `src/server/dashboardMeasures.test.ts`
- **Layer:** L5 server-domain · **Lines:** 51 · **Fan-out:** 4 · **Fan-in:** 0
- **Imports (internal):** `src/server/committeeReports.ts`, `src/server/core/parquetSlice.ts`, `src/server/fecMatters.ts`, `src/server/insights/extended/extendedHelpers.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dashboardSources.ts`
- **Layer:** L5 server-domain · **Lines:** 89 · **Fan-out:** 1 · **Fan-in:** 24
- **Imports (internal):** `src/types/civic.ts` *(type)*
- **Imported by:** `src/server/discovery.test.ts`, `src/server/graph/graphQueries.ts`, `src/server/insights/core/coreTypes.ts` *(type)*, `src/server/insights/core/revolvingDoorInsight.ts`, `src/server/insights/core/rulemakingInsight.ts`, `src/server/insights/expanded/agencyLineageExpandedInsight.ts`, `src/server/insights/expanded/catalogIntegrityExpandedInsight.ts`, `src/server/insights/expanded/corporateShadowExpandedInsight.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts`, `src/server/insights/expanded/hearingIntelligenceExpandedInsight.ts`, `src/server/insights/expanded/jfcCoalitionsExpandedInsight.ts`, `src/server/insights/expanded/ownershipInterlocksExpandedInsight.ts`, `src/server/insights/expanded/popularActChurnExpandedInsight.ts`, `src/server/insights/expanded/preFlaggedConflictsExpandedInsight.ts`, `src/server/insights/expanded/registry.ts`, `src/server/insights/expanded/topicAtlasExpandedInsight.ts`, `src/server/insights/extended/execLegFriction.ts`, `src/server/insights/extended/extendedHelpers.ts` *(type)*, `src/server/insights/extended/foreignFootprint.ts`, `src/server/insights/extended/gaoOversight.ts`, `src/server/insights/extended/nonprofitGrantFlow.ts`, `src/server/insights/extended/registry.ts`, `src/server/liveInsightsService.ts`, `src/server/publishedSummaries.test.ts`

### `src/server/directory.ts`
- **Layer:** L5 server-domain · **Lines:** 231 · **Fan-out:** 3 · **Fan-in:** 11
- **Imports (internal):** `src/types/civic.ts` *(type)*, `src/utils/searchMatching.ts`, `third_party/congressional-tech/person-nicknames.json`
- **Imported by:** `src/server/discovery.test.ts`, `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts` *(type)*, `src/server/dossiers/archetypes/entityGraphResolver.ts` *(type)*, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphSearch.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/graphTransforms.test.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/insights/expanded/expandedTransforms.test.ts`

### `src/server/discovery.test.ts`
- **Layer:** L5 server-domain · **Lines:** 170 · **Fan-out:** 7 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/server/dashboardSources.ts`, `src/server/directory.ts`, `src/server/topics.ts`, `src/utils/ddkBridge.ts`, `src/utils/graphKernel.ts`, `src/utils/officialUrlComposer.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dossiers/archetypes/atlasConceptDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 70 · **Fan-out:** 9 · **Fan-in:** 1
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/dossiers/dossierContext.ts`, `src/server/graph/parquetLoaders.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/server/topics.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/billDiffDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 466 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/server/topics.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`
- **Layer:** L5 server-domain · **Lines:** 176 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/server/dossiers/dossierHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/dossierTransforms.test.ts`

### `src/server/dossiers/archetypes/courtCaseDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 189 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/entityGraphDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 237 · **Fan-out:** 13 · **Fan-in:** 1
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/server/directory.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts`, `src/server/dossiers/archetypes/entityGraphResolver.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/pacCommitteeDossier.ts`, `src/server/dossiers/dossierContext.ts` *(type)*, `src/server/graph/graphIndexBuilders.ts`, `src/server/logger.ts`, `src/types/civic.ts` *(type)*, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts`
- **Layer:** L5 server-domain · **Lines:** 454 · **Fan-out:** 9 · **Fan-in:** 1
- **Imports (internal):** `src/server/directory.ts` *(type)*, `src/server/dossiers/archetypes/entityGraphResolver.ts` *(type)*, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`, `src/utils/officialUrlComposer.ts`, `src/utils/relationshipGrouping.ts`
- **Imported by:** `src/server/dossiers/archetypes/entityGraphDossier.ts`

### `src/server/dossiers/archetypes/entityGraphResolver.ts`
- **Layer:** L5 server-domain · **Lines:** 239 · **Fan-out:** 9 · **Fan-in:** 2
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/directory.ts` *(type)*, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/types/civic.ts` *(type)*, `src/utils/displayNormalization.ts`, `src/utils/entityGraphMatching.ts`, `src/utils/federalAgencyProfile.ts`, `src/utils/graphKernel.ts`
- **Imported by:** `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts` *(type)*

### `src/server/dossiers/archetypes/executiveOrderDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 213 · **Fan-out:** 8 · **Fan-in:** 2
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/dossiers/dossierContext.ts`, `src/server/graph/eoArchive.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/graph/staleFallback.ts`, `src/types/civic.ts` *(type)*, `src/utils/executiveOrderParser.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/federalAgencyDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 387 · **Fan-out:** 12 · **Fan-in:** 2
- **Imports (internal):** `src/server/directory.ts`, `src/server/dossiers/archetypes/federalAgencyMatching.ts`, `src/server/dossiers/archetypes/federalAgencyTables.ts`, `src/server/dossiers/dossierContext.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/eoArchive.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/graph/staleFallback.ts`, `src/types/civic.ts` *(type)*, `src/utils/federalAgencyProfile.ts`, `src/utils/graphKernel.ts`
- **Imported by:** `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/federalAgencyMatching.ts`
- **Layer:** L5 server-domain · **Lines:** 293 · **Fan-out:** 4 · **Fan-in:** 3
- **Imports (internal):** `src/server/graph/graphTypes.ts` *(type)*, `src/types/civic.ts` *(type)*, `src/utils/displayNormalization.ts`, `src/utils/federalAgencyProfile.ts`
- **Imported by:** `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/dossiers/archetypes/federalAgencyTables.ts` *(type)*, `src/server/dossiers/dossierTransforms.test.ts`

### `src/server/dossiers/archetypes/federalAgencyTables.ts`
- **Layer:** L5 server-domain · **Lines:** 371 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `src/server/dossiers/archetypes/federalAgencyMatching.ts` *(type)*, `src/server/graph/graphTypes.ts` *(type)*, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/federalAgencyProfile.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/dossiers/archetypes/federalAgencyDossier.ts`

### `src/server/dossiers/archetypes/federalJudgeDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 546 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/federalRuleDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 186 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 226 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/healthcareProviderDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 216 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/hearingVideoDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 138 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/hospitalResearchDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 135 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/memberOfCongressDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 451 · **Fan-out:** 5 · **Fan-in:** 3
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/nonprofit527Dossier.ts`
- **Layer:** L5 server-domain · **Lines:** 277 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/pacCommitteeDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 267 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/dossierTransforms.test.ts`

### `src/server/dossiers/archetypes/placeDistrictDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 281 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/popularActDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 329 · **Fan-out:** 7 · **Fan-in:** 2
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/dossiers/dossierContext.ts` *(type)*, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/types/civic.ts` *(type)*, `src/utils/officialUrlComposer.ts`, `src/utils/popularActsMerge.ts`
- **Imported by:** `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/dossierContext.ts`
- **Layer:** L5 server-domain · **Lines:** 95 · **Fan-out:** 5 · **Fan-in:** 6
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/types/civic.ts` *(type)*, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/dossiers/archetypes/atlasConceptDossier.ts`, `src/server/dossiers/archetypes/entityGraphDossier.ts` *(type)*, `src/server/dossiers/archetypes/executiveOrderDossier.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/dossiers/archetypes/popularActDossier.ts` *(type)*, `src/server/dossiers/registry.ts`

### `src/server/dossiers/dossierHelpers.ts`
- **Layer:** L5 server-domain · **Lines:** 97 · **Fan-out:** 6 · **Fan-in:** 15
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/core/parquetSlice.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/types/civic.ts` *(type)*, `src/utils/ttlCache.ts`
- **Imported by:** `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/courtCaseDossier.ts`, `src/server/dossiers/archetypes/federalJudgeDossier.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/archetypes/healthcareProviderDossier.ts`, `src/server/dossiers/archetypes/hearingVideoDossier.ts`, `src/server/dossiers/archetypes/hospitalResearchDossier.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/nonprofit527Dossier.ts`, `src/server/dossiers/archetypes/pacCommitteeDossier.ts`, `src/server/dossiers/archetypes/placeDistrictDossier.ts`, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/dossierTransforms.test.ts`
- **Layer:** L5 server-domain · **Lines:** 401 · **Fan-out:** 19 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/courtCaseDossier.ts`, `src/server/dossiers/archetypes/executiveOrderDossier.ts`, `src/server/dossiers/archetypes/federalAgencyMatching.ts`, `src/server/dossiers/archetypes/federalJudgeDossier.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/archetypes/healthcareProviderDossier.ts`, `src/server/dossiers/archetypes/hearingVideoDossier.ts`, `src/server/dossiers/archetypes/hospitalResearchDossier.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/nonprofit527Dossier.ts`, `src/server/dossiers/archetypes/pacCommitteeDossier.ts`, `src/server/dossiers/archetypes/placeDistrictDossier.ts`, `src/server/dossiers/archetypes/popularActDossier.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/registry.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dossiers/registry.ts`
- **Layer:** L5 server-domain · **Lines:** 131 · **Fan-out:** 21 · **Fan-in:** 2
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/server/dossiers/archetypes/atlasConceptDossier.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/courtCaseDossier.ts`, `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/archetypes/executiveOrderDossier.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/dossiers/archetypes/federalJudgeDossier.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/archetypes/healthcareProviderDossier.ts`, `src/server/dossiers/archetypes/hearingVideoDossier.ts`, `src/server/dossiers/archetypes/hospitalResearchDossier.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/nonprofit527Dossier.ts`, `src/server/dossiers/archetypes/placeDistrictDossier.ts`, `src/server/dossiers/archetypes/popularActDossier.ts`, `src/server/dossiers/dossierContext.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/graph/graphStore.ts`, `src/types/civic.ts` *(type)*
- **Imported by:** `server.ts`, `src/server/dossiers/dossierTransforms.test.ts`

### `src/server/explorers/datasets/agencyLineageExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 11 · **Fan-out:** 2 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/graph/graphQueries.ts`
- **Imported by:** `src/server/explorers/registry.ts`

### `src/server/explorers/datasets/billDiffsExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 453 · **Fan-out:** 9 · **Fan-in:** 3
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/server/topics.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/explorers/explorerService.ts`, `src/server/explorers/explorerTransforms.test.ts`, `src/server/explorers/registry.ts`

### `src/server/explorers/datasets/budgetExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 169 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/explorers/explorerTransforms.test.ts`, `src/server/explorers/registry.ts`

### `src/server/explorers/datasets/catalogIntegrityExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 11 · **Fan-out:** 2 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/graph/graphQueries.ts`
- **Imported by:** `src/server/explorers/registry.ts`

### `src/server/explorers/datasets/contractingAtlasExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 351 · **Fan-out:** 7 · **Fan-in:** 2
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/graph/graphStore.ts`, `src/server/logger.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/explorers/explorerTransforms.test.ts`, `src/server/explorers/registry.ts`

### `src/server/explorers/datasets/corporateDistressExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 232 · **Fan-out:** 7 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/graph/graphStore.ts`, `src/server/logger.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/explorers/registry.ts`

### `src/server/explorers/datasets/corporateShadowExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 11 · **Fan-out:** 2 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/graph/graphStore.ts`
- **Imported by:** `src/server/explorers/registry.ts`

### `src/server/explorers/datasets/execLegFrictionExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 142 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/registry.ts`

### `src/server/explorers/datasets/fecFaraEnforcementExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 153 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/registry.ts`

### `src/server/explorers/datasets/foreignFootprintExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 179 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/registry.ts`

### `src/server/explorers/datasets/gaoOversightExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 82 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/explorers/registry.ts`

### `src/server/explorers/datasets/healthcareExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 267 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/explorerTransforms.test.ts`, `src/server/explorers/registry.ts`

### `src/server/explorers/datasets/hearingIntelligenceExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 85 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/registry.ts`

### `src/server/explorers/datasets/jfcCoalitionsExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 73 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/registry.ts`

### `src/server/explorers/datasets/judicialRecusalExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 220 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/registry.ts`

### `src/server/explorers/datasets/judiciaryPrecedentExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 90 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/registry.ts`

### `src/server/explorers/datasets/loperBrightRiskExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 84 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/registry.ts`

### `src/server/explorers/datasets/moneyInfluenceExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 210 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/explorerTransforms.test.ts`, `src/server/explorers/registry.ts`

### `src/server/explorers/datasets/nonprofitGrantFlowExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 199 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/registry.ts`

### `src/server/explorers/datasets/officeSpendingExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 257 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/registry.ts`

### `src/server/explorers/datasets/ownershipInterlocksExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 11 · **Fan-out:** 2 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/graph/graphStore.ts`
- **Imported by:** `src/server/explorers/registry.ts`

### `src/server/explorers/datasets/popularActChurnExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 52 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/graph/graphQueries.ts`, `src/types/civic.ts` *(type)*
- **Imported by:** `src/server/explorers/registry.ts`

### `src/server/explorers/datasets/preFlaggedConflictsExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 64 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/graph/graphQueries.ts`, `src/types/civic.ts` *(type)*, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/explorers/registry.ts`

### `src/server/explorers/datasets/providerIntegrityExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 154 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/registry.ts`

### `src/server/explorers/datasets/revolvingDoorExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 93 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/graph/graphStore.ts`, `src/types/civic.ts` *(type)*, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/registry.ts`

### `src/server/explorers/datasets/rulemakingExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 148 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/registry.ts`

### `src/server/explorers/datasets/scorecardsExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 147 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/registry.ts`

### `src/server/explorers/datasets/telecomIndependentExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 86 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/registry.ts`

### `src/server/explorers/datasets/threeBranchTradingExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 288 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/logger.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/registry.ts`

### `src/server/explorers/datasets/topicAtlasExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 47 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/graph/graphQueries.ts`, `src/types/civic.ts` *(type)*
- **Imported by:** `src/server/explorers/registry.ts`

### `src/server/explorers/explorerCore.ts`
- **Layer:** L5 server-domain · **Lines:** 346 · **Fan-out:** 8 · **Fan-in:** 33
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/graph/graphQueries.ts` *(type)*, `src/server/graph/graphStore.ts` *(type)*, `src/server/manifestService.ts` *(type)*, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/explorers/datasets/agencyLineageExplorer.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/explorers/datasets/budgetExplorer.ts`, `src/server/explorers/datasets/catalogIntegrityExplorer.ts`, `src/server/explorers/datasets/contractingAtlasExplorer.ts`, `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/explorers/datasets/corporateShadowExplorer.ts`, `src/server/explorers/datasets/execLegFrictionExplorer.ts`, `src/server/explorers/datasets/fecFaraEnforcementExplorer.ts`, `src/server/explorers/datasets/foreignFootprintExplorer.ts`, `src/server/explorers/datasets/gaoOversightExplorer.ts`, `src/server/explorers/datasets/healthcareExplorer.ts`, `src/server/explorers/datasets/hearingIntelligenceExplorer.ts`, `src/server/explorers/datasets/jfcCoalitionsExplorer.ts`, `src/server/explorers/datasets/judicialRecusalExplorer.ts`, `src/server/explorers/datasets/judiciaryPrecedentExplorer.ts`, `src/server/explorers/datasets/loperBrightRiskExplorer.ts`, `src/server/explorers/datasets/moneyInfluenceExplorer.ts`, `src/server/explorers/datasets/nonprofitGrantFlowExplorer.ts`, `src/server/explorers/datasets/officeSpendingExplorer.ts`, `src/server/explorers/datasets/ownershipInterlocksExplorer.ts`, `src/server/explorers/datasets/popularActChurnExplorer.ts`, `src/server/explorers/datasets/preFlaggedConflictsExplorer.ts`, `src/server/explorers/datasets/providerIntegrityExplorer.ts`, `src/server/explorers/datasets/revolvingDoorExplorer.ts`, `src/server/explorers/datasets/rulemakingExplorer.ts`, `src/server/explorers/datasets/scorecardsExplorer.ts`, `src/server/explorers/datasets/telecomIndependentExplorer.ts`, `src/server/explorers/datasets/threeBranchTradingExplorer.ts`, `src/server/explorers/datasets/topicAtlasExplorer.ts`, `src/server/explorers/explorerService.ts`, `src/server/explorers/explorerTransforms.test.ts`, `src/server/explorers/registry.ts` *(type)*

### `src/server/explorers/explorerService.ts`
- **Layer:** L5 server-domain · **Lines:** 126 · **Fan-out:** 7 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/explorers/explorerCore.ts`, `src/server/explorers/registry.ts`, `src/server/manifestService.ts`, `src/types/civic.ts` *(type)*, `src/utils/displayNormalization.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `server.ts`

### `src/server/explorers/explorerTransforms.test.ts`
- **Layer:** L5 server-domain · **Lines:** 203 · **Fan-out:** 10 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/explorers/datasets/budgetExplorer.ts`, `src/server/explorers/datasets/contractingAtlasExplorer.ts`, `src/server/explorers/datasets/healthcareExplorer.ts`, `src/server/explorers/datasets/moneyInfluenceExplorer.ts`, `src/server/explorers/explorerCore.ts`, `src/server/explorers/registry.ts`, `src/types/civic.ts` *(type)*, `src/utils/displayNormalization.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/explorers/registry.ts`
- **Layer:** L5 server-domain · **Lines:** 65 · **Fan-out:** 31 · **Fan-in:** 2
- **Imports (internal):** `src/server/explorers/datasets/agencyLineageExplorer.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/explorers/datasets/budgetExplorer.ts`, `src/server/explorers/datasets/catalogIntegrityExplorer.ts`, `src/server/explorers/datasets/contractingAtlasExplorer.ts`, `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/explorers/datasets/corporateShadowExplorer.ts`, `src/server/explorers/datasets/execLegFrictionExplorer.ts`, `src/server/explorers/datasets/fecFaraEnforcementExplorer.ts`, `src/server/explorers/datasets/foreignFootprintExplorer.ts`, `src/server/explorers/datasets/gaoOversightExplorer.ts`, `src/server/explorers/datasets/healthcareExplorer.ts`, `src/server/explorers/datasets/hearingIntelligenceExplorer.ts`, `src/server/explorers/datasets/jfcCoalitionsExplorer.ts`, `src/server/explorers/datasets/judicialRecusalExplorer.ts`, `src/server/explorers/datasets/judiciaryPrecedentExplorer.ts`, `src/server/explorers/datasets/loperBrightRiskExplorer.ts`, `src/server/explorers/datasets/moneyInfluenceExplorer.ts`, `src/server/explorers/datasets/nonprofitGrantFlowExplorer.ts`, `src/server/explorers/datasets/officeSpendingExplorer.ts`, `src/server/explorers/datasets/ownershipInterlocksExplorer.ts`, `src/server/explorers/datasets/popularActChurnExplorer.ts`, `src/server/explorers/datasets/preFlaggedConflictsExplorer.ts`, `src/server/explorers/datasets/providerIntegrityExplorer.ts`, `src/server/explorers/datasets/revolvingDoorExplorer.ts`, `src/server/explorers/datasets/rulemakingExplorer.ts`, `src/server/explorers/datasets/scorecardsExplorer.ts`, `src/server/explorers/datasets/telecomIndependentExplorer.ts`, `src/server/explorers/datasets/threeBranchTradingExplorer.ts`, `src/server/explorers/datasets/topicAtlasExplorer.ts`, `src/server/explorers/explorerCore.ts` *(type)*
- **Imported by:** `src/server/explorers/explorerService.ts`, `src/server/explorers/explorerTransforms.test.ts`

### `src/server/extendedSearchService.ts`
- **Layer:** L5 server-domain · **Lines:** 647 · **Fan-out:** 7 · **Fan-in:** 1
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `src/server/graph/graphSearch.ts` *(dyn)*

### `src/server/fecMatters.ts`
- **Layer:** L5 server-domain · **Lines:** 78 · **Fan-out:** 0 · **Fan-in:** 4
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/streams/fecMattersStream.ts`, `src/server/dashboardMeasures.test.ts`, `src/server/insights/extended/fecFaraEnforcement.ts`

### `src/server/graph/agencyActivitySlices.ts`
- **Layer:** L5 server-domain · **Lines:** 359 · **Fan-out:** 10 · **Fan-in:** 3
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/server/core/parquetSlice.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/graph/parquetLoaders.ts`, `src/server/graph/staleFallback.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/utils/civicPrimitives.ts`, `src/utils/officialUrlComposer.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/graph/graphSearch.ts`, `src/server/graph/graphTransforms.test.ts`

### `src/server/graph/eoArchive.ts`
- **Layer:** L5 server-domain · **Lines:** 113 · **Fan-out:** 9 · **Fan-in:** 4
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/graph/parquetLoaders.ts`, `src/server/graph/staleFallback.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/utils/civicPrimitives.ts`, `src/utils/officialUrlComposer.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `src/server/dossiers/archetypes/executiveOrderDossier.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/graph/graphSearch.ts`, `src/server/graph/graphTransforms.test.ts`

### `src/server/graph/graphIndexBuilders.ts`
- **Layer:** L5 server-domain · **Lines:** 483 · **Fan-out:** 9 · **Fan-in:** 11
- **Imports (internal):** `src/server/directory.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/graph/parquetLoaders.ts`, `src/server/manifestService.ts` *(type)*, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/csrGraphIndex.ts`, `src/utils/entityGraphMatching.ts`, `src/utils/federalAgencyProfile.ts`
- **Imported by:** `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts`, `src/server/dossiers/archetypes/entityGraphResolver.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/dossiers/archetypes/popularActDossier.ts`, `src/server/dossiers/dossierContext.ts`, `src/server/graph/graphQueries.ts`, `src/server/graph/graphSearch.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/graphTransforms.test.ts`, `src/server/insights/expanded/popularActChurnExpandedInsight.ts`

### `src/server/graph/graphQueries.ts`
- **Layer:** L5 server-domain · **Lines:** 529 · **Fan-out:** 11 · **Fan-in:** 8
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/types/civic.ts` *(type)*, `src/utils/displayNormalization.ts`, `src/utils/entityGraphMatching.ts`, `src/utils/federalAgencyProfile.ts`, `src/utils/formatters.ts`, `src/utils/graphKernel.ts`, `src/utils/popularActsMerge.ts`
- **Imported by:** `server.ts`, `src/server/explorers/datasets/agencyLineageExplorer.ts`, `src/server/explorers/datasets/catalogIntegrityExplorer.ts`, `src/server/explorers/datasets/popularActChurnExplorer.ts`, `src/server/explorers/datasets/preFlaggedConflictsExplorer.ts`, `src/server/explorers/datasets/topicAtlasExplorer.ts`, `src/server/explorers/explorerCore.ts` *(type)*, `src/server/graph/graphTransforms.test.ts`

### `src/server/graph/graphSearch.ts`
- **Layer:** L5 server-domain · **Lines:** 442 · **Fan-out:** 14 · **Fan-in:** 2
- **Imports (internal):** `src/server/directory.ts`, `src/server/extendedSearchService.ts` *(dyn)*, `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/eoArchive.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/logger.ts`, `src/types/civic.ts` *(type)*, `src/utils/entityGraphMatching.ts`, `src/utils/entityLinkResolver.ts`, `src/utils/federalAgencyProfile.ts`, `src/utils/graphKernel.ts`, `src/utils/searchMatching.ts`
- **Imported by:** `server.ts`, `src/server/graph/graphTransforms.test.ts`

### `src/server/graph/graphStore.ts`
- **Layer:** L5 server-domain · **Lines:** 576 · **Fan-out:** 12 · **Fan-in:** 15
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/server/directory.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/graph/parquetLoaders.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/federationGraph.ts`, `src/utils/graphKernel.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `server.ts`, `src/server/dossiers/registry.ts`, `src/server/explorers/datasets/contractingAtlasExplorer.ts`, `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/explorers/datasets/corporateShadowExplorer.ts`, `src/server/explorers/datasets/ownershipInterlocksExplorer.ts`, `src/server/explorers/datasets/revolvingDoorExplorer.ts`, `src/server/explorers/explorerCore.ts` *(type)*, `src/server/graph/graphQueries.ts`, `src/server/graph/graphSearch.ts`, `src/server/insights/core/revolvingDoorInsight.ts`, `src/server/insights/core/rulemakingInsight.ts`, `src/server/insights/expanded/registry.ts`, `src/server/precomputedTrailsService.ts`, `src/server/topicBriefingService.ts`

### `src/server/graph/graphTransforms.test.ts`
- **Layer:** L5 server-domain · **Lines:** 261 · **Fan-out:** 6 · **Fan-in:** 0
- **Imports (internal):** `src/server/directory.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/eoArchive.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphQueries.ts`, `src/server/graph/graphSearch.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/graph/graphTypes.ts`
- **Layer:** L5 server-domain · **Lines:** 286 · **Fan-out:** 6 · **Fan-in:** 18
- **Imports (internal):** `src/server/directory.ts` *(type)*, `src/server/manifestService.ts` *(type)*, `src/server/topics.ts` *(type)*, `src/types/civic.ts` *(type)*, `src/utils/csrGraphIndex.ts` *(type)*, `src/utils/graphKernel.ts` *(type)*
- **Imported by:** `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts` *(type)*, `src/server/dossiers/archetypes/entityGraphResolver.ts` *(type)*, `src/server/dossiers/archetypes/executiveOrderDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalAgencyDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalAgencyMatching.ts` *(type)*, `src/server/dossiers/archetypes/federalAgencyTables.ts` *(type)*, `src/server/dossiers/archetypes/popularActDossier.ts` *(type)*, `src/server/dossiers/dossierContext.ts` *(type)*, `src/server/graph/agencyActivitySlices.ts` *(type)*, `src/server/graph/eoArchive.ts` *(type)*, `src/server/graph/graphIndexBuilders.ts` *(type)*, `src/server/graph/graphQueries.ts` *(type)*, `src/server/graph/graphSearch.ts` *(type)*, `src/server/graph/graphStore.ts` *(type)*, `src/server/graph/staleFallback.ts` *(type)*, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/server/insights/expanded/expandedTransforms.test.ts` *(type)*, `src/server/insights/expanded/registry.ts` *(type)*

### `src/server/graph/parquetLoaders.ts`
- **Layer:** L5 server-domain · **Lines:** 123 · **Fan-out:** 4 · **Fan-in:** 5
- **Imports (internal):** `src/server/manifestService.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/ddkFetch.ts`, `src/utils/parquetRangeReader.ts`
- **Imports (external):** `hyparquet`, `hyparquet-compressors`
- **Imported by:** `src/server/dossiers/archetypes/atlasConceptDossier.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/eoArchive.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphStore.ts`

### `src/server/graph/staleFallback.ts`
- **Layer:** L5 server-domain · **Lines:** 59 · **Fan-out:** 2 · **Fan-in:** 5
- **Imports (internal):** `src/server/graph/graphTypes.ts` *(type)*, `src/types/civic.ts` *(type)*
- **Imported by:** `src/server/dossiers/archetypes/executiveOrderDossier.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/eoArchive.ts`, `src/server/staleFallback.test.ts`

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
- **Layer:** L5 server-domain · **Lines:** 472 · **Fan-out:** 10 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/server/insights/core/budgetInsight.ts`, `src/server/insights/core/coreTypes.ts`, `src/server/insights/core/healthcareInsight.ts`, `src/server/insights/core/moneyInsight.ts`, `src/server/insights/core/registry.ts`, `src/server/insights/core/revolvingDoorInsight.ts`, `src/server/insights/core/rulemakingInsight.ts`, `src/server/insights/core/scorecardsInsight.ts`, `src/server/liveInsightsService.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/insights/core/budgetInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 580 · **Fan-out:** 5 · **Fan-in:** 3
- **Imports (internal):** `src/server/insights/core/coreTypes.ts`, `src/types/civic.ts` *(type)*, `src/utils/chartMath.ts`, `src/utils/formatters.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/insightBuilders.test.ts`, `src/server/insights/core/registry.ts`, `src/server/liveDataReadiness.test.ts`

### `src/server/insights/core/coreTypes.ts`
- **Layer:** L5 server-domain · **Lines:** 337 · **Fan-out:** 3 · **Fan-in:** 10
- **Imports (internal):** `src/server/dashboardSources.ts` *(type)*, `src/server/manifestService.ts` *(type)*, `src/types/civic.ts` *(type)*
- **Imported by:** `src/server/insightBuilders.test.ts`, `src/server/insights/core/budgetInsight.ts`, `src/server/insights/core/healthcareInsight.ts`, `src/server/insights/core/moneyInsight.ts`, `src/server/insights/core/moneyTransforms.ts`, `src/server/insights/core/registry.ts` *(type)*, `src/server/insights/core/revolvingDoorInsight.ts`, `src/server/insights/core/rulemakingInsight.ts`, `src/server/insights/core/scorecardsInsight.ts`, `src/server/liveInsightsService.ts` *(type)*

### `src/server/insights/core/healthcareInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 600 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `src/server/insights/core/coreTypes.ts`, `src/types/civic.ts` *(type)*, `src/utils/formatters.ts`
- **Imported by:** `src/server/insightBuilders.test.ts`, `src/server/insights/core/registry.ts`

### `src/server/insights/core/moneyInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 458 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/server/insights/core/coreTypes.ts`, `src/server/insights/core/moneyTransforms.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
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
- **Layer:** L5 server-domain · **Lines:** 387 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/graph/graphStore.ts`, `src/server/insights/core/coreTypes.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/insightBuilders.test.ts`, `src/server/insights/core/registry.ts`

### `src/server/insights/core/rulemakingInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 278 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/graph/graphStore.ts`, `src/server/insights/core/coreTypes.ts`, `src/server/logger.ts`, `src/types/civic.ts` *(type)*, `src/utils/federalAgencyProfile.ts`
- **Imported by:** `src/server/insightBuilders.test.ts`, `src/server/insights/core/registry.ts`

### `src/server/insights/core/scorecardsInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 448 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `src/server/insights/core/coreTypes.ts`, `src/types/civic.ts` *(type)*, `src/utils/chartMath.ts`
- **Imported by:** `src/server/insightBuilders.test.ts`, `src/server/insights/core/registry.ts`

### `src/server/insights/expanded/agencyLineageExpandedInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 59 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/types/civic.ts` *(type)*
- **Imported by:** `src/server/insights/expanded/registry.ts`

### `src/server/insights/expanded/catalogIntegrityExpandedInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 194 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/types/civic.ts` *(type)*, `src/utils/formatters.ts`
- **Imported by:** `src/server/insights/expanded/registry.ts`

### `src/server/insights/expanded/corporateShadowExpandedInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 52 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/types/civic.ts` *(type)*
- **Imported by:** `src/server/insights/expanded/registry.ts`

### `src/server/insights/expanded/expandedGraphHelpers.ts`
- **Layer:** L5 server-domain · **Lines:** 189 · **Fan-out:** 4 · **Fan-in:** 11
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/types/civic.ts` *(type)*, `src/utils/formatters.ts`
- **Imported by:** `src/server/insights/expanded/agencyLineageExpandedInsight.ts` *(type)*, `src/server/insights/expanded/catalogIntegrityExpandedInsight.ts` *(type)*, `src/server/insights/expanded/corporateShadowExpandedInsight.ts` *(type)*, `src/server/insights/expanded/expandedTransforms.test.ts`, `src/server/insights/expanded/hearingIntelligenceExpandedInsight.ts` *(type)*, `src/server/insights/expanded/jfcCoalitionsExpandedInsight.ts` *(type)*, `src/server/insights/expanded/ownershipInterlocksExpandedInsight.ts` *(type)*, `src/server/insights/expanded/popularActChurnExpandedInsight.ts` *(type)*, `src/server/insights/expanded/preFlaggedConflictsExpandedInsight.ts` *(type)*, `src/server/insights/expanded/registry.ts`, `src/server/insights/expanded/topicAtlasExpandedInsight.ts` *(type)*

### `src/server/insights/expanded/expandedTransforms.test.ts`
- **Layer:** L5 server-domain · **Lines:** 235 · **Fan-out:** 7 · **Fan-in:** 0
- **Imports (internal):** `src/server/directory.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/insights/expanded/expandedGraphHelpers.ts`, `src/server/insights/expanded/registry.ts`, `src/types/civic.ts` *(type)*, `src/utils/csrGraphIndex.ts`, `src/utils/graphKernel.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/insights/expanded/hearingIntelligenceExpandedInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 230 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/types/civic.ts` *(type)*
- **Imported by:** `src/server/insights/expanded/registry.ts`

### `src/server/insights/expanded/jfcCoalitionsExpandedInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 55 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/types/civic.ts` *(type)*
- **Imported by:** `src/server/insights/expanded/registry.ts`

### `src/server/insights/expanded/ownershipInterlocksExpandedInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 53 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/types/civic.ts` *(type)*
- **Imported by:** `src/server/insights/expanded/registry.ts`

### `src/server/insights/expanded/popularActChurnExpandedInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 130 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/types/civic.ts` *(type)*, `src/utils/officialUrlComposer.ts`, `src/utils/popularActsMerge.ts`
- **Imported by:** `src/server/insights/expanded/registry.ts`

### `src/server/insights/expanded/preFlaggedConflictsExpandedInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 91 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/types/civic.ts` *(type)*, `src/utils/graphKernel.ts`
- **Imported by:** `src/server/insights/expanded/registry.ts`

### `src/server/insights/expanded/registry.ts`
- **Layer:** L5 server-domain · **Lines:** 56 · **Fan-out:** 15 · **Fan-in:** 2
- **Imports (internal):** `src/data/expandedInsightsRegistry.ts`, `src/server/dashboardSources.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/insights/expanded/agencyLineageExpandedInsight.ts`, `src/server/insights/expanded/catalogIntegrityExpandedInsight.ts`, `src/server/insights/expanded/corporateShadowExpandedInsight.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts`, `src/server/insights/expanded/hearingIntelligenceExpandedInsight.ts`, `src/server/insights/expanded/jfcCoalitionsExpandedInsight.ts`, `src/server/insights/expanded/ownershipInterlocksExpandedInsight.ts`, `src/server/insights/expanded/popularActChurnExpandedInsight.ts`, `src/server/insights/expanded/preFlaggedConflictsExpandedInsight.ts`, `src/server/insights/expanded/topicAtlasExpandedInsight.ts`, `src/types/civic.ts` *(type)*
- **Imported by:** `src/server/insights/expanded/expandedTransforms.test.ts`, `src/server/liveInsightsService.ts`

### `src/server/insights/expanded/topicAtlasExpandedInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 65 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/types/civic.ts` *(type)*
- **Imported by:** `src/server/insights/expanded/registry.ts`

### `src/server/insights/extended/billDiffs.ts`
- **Layer:** L5 server-domain · **Lines:** 175 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `src/server/insights/extended/extendedHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/insights/extended/extendedTransforms.test.ts`, `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/contractingAtlas.ts`
- **Layer:** L5 server-domain · **Lines:** 228 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/server/insights/extended/extendedHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/insights/extended/extendedTransforms.test.ts`, `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/corporateDistress.ts`
- **Layer:** L5 server-domain · **Lines:** 156 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/server/publishedSummaries.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/insights/extended/extendedTransforms.test.ts`, `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/execLegFriction.ts`
- **Layer:** L5 server-domain · **Lines:** 207 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/insights/extended/extendedTransforms.test.ts`, `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/extendedHelpers.ts`
- **Layer:** L5 server-domain · **Lines:** 134 · **Fan-out:** 4 · **Fan-in:** 20
- **Imports (internal):** `src/server/core/parquetSlice.ts` *(type)*, `src/server/dashboardSources.ts` *(type)*, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dashboardMeasures.test.ts`, `src/server/insights/extended/billDiffs.ts`, `src/server/insights/extended/contractingAtlas.ts`, `src/server/insights/extended/corporateDistress.ts`, `src/server/insights/extended/execLegFriction.ts`, `src/server/insights/extended/extendedTransforms.test.ts`, `src/server/insights/extended/fecFaraEnforcement.ts`, `src/server/insights/extended/foreignFootprint.ts`, `src/server/insights/extended/gaoOversight.ts`, `src/server/insights/extended/judicialRecusal.ts`, `src/server/insights/extended/judiciaryPrecedent.ts`, `src/server/insights/extended/loperBrightRisk.ts`, `src/server/insights/extended/nonprofitGrantFlow.ts`, `src/server/insights/extended/officeSpending.ts`, `src/server/insights/extended/providerIntegrity.ts`, `src/server/insights/extended/registry.ts` *(type)*, `src/server/insights/extended/telecomIndependent.ts`, `src/server/insights/extended/threeBranchTrading.ts`, `src/server/liveDataReadiness.test.ts`, `src/server/liveInsightsService.ts`

### `src/server/insights/extended/extendedTransforms.test.ts`
- **Layer:** L5 server-domain · **Lines:** 219 · **Fan-out:** 10 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/server/insights/extended/billDiffs.ts`, `src/server/insights/extended/contractingAtlas.ts`, `src/server/insights/extended/corporateDistress.ts`, `src/server/insights/extended/execLegFriction.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/server/insights/extended/gaoOversight.ts`, `src/server/insights/extended/nonprofitGrantFlow.ts`, `src/server/insights/extended/registry.ts`, `src/types/civic.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/insights/extended/fecFaraEnforcement.ts`
- **Layer:** L5 server-domain · **Lines:** 157 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/server/fecMatters.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/foreignFootprint.ts`
- **Layer:** L5 server-domain · **Lines:** 178 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/gaoOversight.ts`
- **Layer:** L5 server-domain · **Lines:** 172 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/insights/extended/extendedTransforms.test.ts`, `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/judicialRecusal.ts`
- **Layer:** L5 server-domain · **Lines:** 161 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/server/insights/extended/extendedHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/judiciaryPrecedent.ts`
- **Layer:** L5 server-domain · **Lines:** 158 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/server/insights/extended/extendedHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/loperBrightRisk.ts`
- **Layer:** L5 server-domain · **Lines:** 146 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/server/insights/extended/extendedHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/nonprofitGrantFlow.ts`
- **Layer:** L5 server-domain · **Lines:** 163 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/insights/extended/extendedTransforms.test.ts`, `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/officeSpending.ts`
- **Layer:** L5 server-domain · **Lines:** 151 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/server/committeeReports.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/providerIntegrity.ts`
- **Layer:** L5 server-domain · **Lines:** 119 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/server/publishedSummaries.ts`, `src/types/civic.ts` *(type)*, `src/utils/formatters.ts`
- **Imported by:** `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/registry.ts`
- **Layer:** L5 server-domain · **Lines:** 103 · **Fan-out:** 19 · **Fan-in:** 2
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/dashboardSources.ts`, `src/server/insights/extended/billDiffs.ts`, `src/server/insights/extended/contractingAtlas.ts`, `src/server/insights/extended/corporateDistress.ts`, `src/server/insights/extended/execLegFriction.ts`, `src/server/insights/extended/extendedHelpers.ts` *(type)*, `src/server/insights/extended/fecFaraEnforcement.ts`, `src/server/insights/extended/foreignFootprint.ts`, `src/server/insights/extended/gaoOversight.ts`, `src/server/insights/extended/judicialRecusal.ts`, `src/server/insights/extended/judiciaryPrecedent.ts`, `src/server/insights/extended/loperBrightRisk.ts`, `src/server/insights/extended/nonprofitGrantFlow.ts`, `src/server/insights/extended/officeSpending.ts`, `src/server/insights/extended/providerIntegrity.ts`, `src/server/insights/extended/telecomIndependent.ts`, `src/server/insights/extended/threeBranchTrading.ts`, `src/types/civic.ts` *(type)*
- **Imported by:** `src/server/insights/extended/extendedTransforms.test.ts`, `src/server/liveInsightsService.ts`

### `src/server/insights/extended/telecomIndependent.ts`
- **Layer:** L5 server-domain · **Lines:** 216 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/server/insights/extended/extendedHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/threeBranchTrading.ts`
- **Layer:** L5 server-domain · **Lines:** 184 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/server/insights/extended/extendedHelpers.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/insights/extended/registry.ts`

### `src/server/liveDataReadiness.test.ts`
- **Layer:** L5 server-domain · **Lines:** 149 · **Fan-out:** 6 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/data/dashboardDirectory.ts`, `src/server/insights/core/budgetInsight.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/server/liveInsightsService.ts`, `src/utils/precomputedTrails.ts`
- **Imports (external):** `node:assert/strict`, `node:fs`, `node:path`, `node:test`
- **Imported by:** *(none)*

### `src/server/liveInsightsService.ts`
- **Layer:** L5 server-domain · **Lines:** 231 · **Fan-out:** 10 · **Fan-in:** 3
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/server/dashboardSources.ts`, `src/server/insights/core/coreTypes.ts` *(type)*, `src/server/insights/core/registry.ts`, `src/server/insights/expanded/registry.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/server/insights/extended/registry.ts`, `src/server/manifestService.ts`, `src/types/civic.ts` *(type)*, `src/utils/ttlCache.ts`
- **Imported by:** `server.ts`, `src/server/insightBuilders.test.ts`, `src/server/liveDataReadiness.test.ts`

### `src/server/logger.ts`
- **Layer:** L4 server-core · **Lines:** 40 · **Fan-out:** 0 · **Fan-in:** 37
- **Imports (internal):** *(none)*
- **Imported by:** `server.ts`, `src/server/activity/feedService.ts`, `src/server/catalogPreviewService.ts`, `src/server/dossiers/archetypes/atlasConceptDossier.ts`, `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/explorers/datasets/budgetExplorer.ts`, `src/server/explorers/datasets/contractingAtlasExplorer.ts`, `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/explorers/datasets/execLegFrictionExplorer.ts`, `src/server/explorers/datasets/fecFaraEnforcementExplorer.ts`, `src/server/explorers/datasets/foreignFootprintExplorer.ts`, `src/server/explorers/datasets/gaoOversightExplorer.ts`, `src/server/explorers/datasets/healthcareExplorer.ts`, `src/server/explorers/datasets/hearingIntelligenceExplorer.ts`, `src/server/explorers/datasets/jfcCoalitionsExplorer.ts`, `src/server/explorers/datasets/judicialRecusalExplorer.ts`, `src/server/explorers/datasets/judiciaryPrecedentExplorer.ts`, `src/server/explorers/datasets/loperBrightRiskExplorer.ts`, `src/server/explorers/datasets/moneyInfluenceExplorer.ts`, `src/server/explorers/datasets/nonprofitGrantFlowExplorer.ts`, `src/server/explorers/datasets/officeSpendingExplorer.ts`, `src/server/explorers/datasets/providerIntegrityExplorer.ts`, `src/server/explorers/datasets/rulemakingExplorer.ts`, `src/server/explorers/datasets/scorecardsExplorer.ts`, `src/server/explorers/datasets/telecomIndependentExplorer.ts`, `src/server/explorers/datasets/threeBranchTradingExplorer.ts`, `src/server/extendedSearchService.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/eoArchive.ts`, `src/server/graph/graphSearch.ts`, `src/server/graph/graphStore.ts`, `src/server/insights/core/rulemakingInsight.ts`, `src/server/precomputedTrailsService.ts`, `src/server/topicBriefingService.ts`, `src/server/topics.ts`

### `src/server/manifestService.ts`
- **Layer:** L4 server-core · **Lines:** 173 · **Fan-out:** 4 · **Fan-in:** 17
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/utils/civicPrimitives.ts`, `src/utils/ddkFetch.ts`, `src/utils/ttlCache.ts`
- **Imports (external):** `hyparquet`, `hyparquet-compressors`
- **Imported by:** `src/server/activity/feedService.ts`, `src/server/catalogPreviewService.ts`, `src/server/dossiers/archetypes/atlasConceptDossier.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/explorers/explorerCore.ts` *(type)*, `src/server/explorers/explorerService.ts`, `src/server/extendedSearchService.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/eoArchive.ts`, `src/server/graph/graphIndexBuilders.ts` *(type)*, `src/server/graph/graphStore.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/graph/parquetLoaders.ts` *(type)*, `src/server/insights/core/coreTypes.ts` *(type)*, `src/server/liveInsightsService.ts`, `src/server/topicBriefingService.ts`

### `src/server/precomputedTrailsService.ts`
- **Layer:** L5 server-domain · **Lines:** 188 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/server/graph/graphStore.ts`, `src/server/logger.ts`, `src/types/civic.ts` *(type)*, `src/utils/precomputedTrails.ts`, `src/utils/ttlCache.ts`
- **Imports (external):** `node:fs`, `node:path`
- **Imported by:** `server.ts`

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

### `src/server/staleFallback.test.ts`
- **Layer:** L5 server-domain · **Lines:** 94 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/server/graph/staleFallback.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/topicBriefingService.ts`
- **Layer:** L5 server-domain · **Lines:** 592 · **Fan-out:** 12 · **Fan-in:** 1
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/data/insightsAndTopics.ts`, `src/server/core/parquetSlice.ts`, `src/server/graph/graphStore.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/federalAgencyProfile.ts`, `src/utils/formatters.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `server.ts`

### `src/server/topics.ts`
- **Layer:** L5 server-domain · **Lines:** 247 · **Fan-out:** 4 · **Fan-in:** 5
- **Imports (internal):** `src/server/logger.ts`, `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/discovery.test.ts`, `src/server/dossiers/archetypes/atlasConceptDossier.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/graph/graphTypes.ts` *(type)*

### `src/types/civic.ts`
- **Layer:** L1 types · **Lines:** 1205 · **Fan-out:** 0 · **Fan-in:** 166
- **Imports (internal):** *(none)*
- **Imported by:** `scripts/precompute-trails.ts` *(type)*, `server.ts` *(type)*, `src/App.tsx`, `src/components/ActionDestination.tsx` *(type)*, `src/components/blocks/CatalogTablesBlock.tsx`, `src/components/blocks/ComparisonChartBlock.tsx`, `src/components/blocks/ConnectionTracerBlock.tsx`, `src/components/blocks/DashboardShell.tsx`, `src/components/blocks/DataTableBlock.tsx` *(type)*, `src/components/blocks/ExecutiveOrderDocumentBlock.tsx` *(type)*, `src/components/blocks/ProportionalBarBlock.tsx`, `src/components/blocks/ScorecardListBlock.tsx`, `src/components/blocks/TableVisualizers.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx` *(type)*, `src/components/BuildWithAiDialog.tsx`, `src/components/CivicLink.tsx` *(type)*, `src/components/DdkEtlDrawer.tsx` *(type)*, `src/components/InsightDashboardView.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/SearchBar.tsx`, `src/components/SearchHomeView.tsx`, `src/components/SearchResultsView.tsx`, `src/components/TopicLensView.tsx` *(type)*, `src/context/CivicNavigationContext.tsx` *(type)*, `src/data/archetypeRegistry.ts` *(type)*, `src/data/dashboardDirectory.ts` *(type)*, `src/data/expandedInsightsRegistry.ts` *(type)*, `src/data/insightsAndTopics.ts` *(type)*, `src/server/activity/activityHelpers.ts` *(type)*, `src/server/activity/activityTransforms.test.ts` *(type)*, `src/server/activity/feedService.ts` *(type)*, `src/server/activity/streams/committeeReportsStream.ts` *(type)*, `src/server/activity/streams/courtDocketsStream.ts` *(type)*, `src/server/activity/streams/executiveOrdersStream.ts` *(type)*, `src/server/activity/streams/faraPrincipalsStream.ts` *(type)*, `src/server/activity/streams/fccStream.ts` *(type)*, `src/server/activity/streams/fecMattersStream.ts` *(type)*, `src/server/activity/streams/gaoRecommendationsStream.ts` *(type)*, `src/server/activity/streams/oiraStream.ts` *(type)*, `src/server/activity/streams/policyStatementsStream.ts` *(type)*, `src/server/activity/streams/scdbCasesStream.ts` *(type)*, `src/server/activity/streams/senateDisclosuresStream.ts` *(type)*, `src/server/catalogPreviewService.ts` *(type)*, `src/server/dashboardSources.ts` *(type)*, `src/server/directory.ts` *(type)*, `src/server/dossiers/archetypes/atlasConceptDossier.ts` *(type)*, `src/server/dossiers/archetypes/billDiffDossier.ts` *(type)*, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts` *(type)*, `src/server/dossiers/archetypes/courtCaseDossier.ts` *(type)*, `src/server/dossiers/archetypes/entityGraphDossier.ts` *(type)*, `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts` *(type)*, `src/server/dossiers/archetypes/entityGraphResolver.ts` *(type)*, `src/server/dossiers/archetypes/executiveOrderDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalAgencyDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalAgencyMatching.ts` *(type)*, `src/server/dossiers/archetypes/federalAgencyTables.ts` *(type)*, `src/server/dossiers/archetypes/federalJudgeDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalRuleDossier.ts` *(type)*, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts` *(type)*, `src/server/dossiers/archetypes/healthcareProviderDossier.ts` *(type)*, `src/server/dossiers/archetypes/hearingVideoDossier.ts` *(type)*, `src/server/dossiers/archetypes/hospitalResearchDossier.ts` *(type)*, `src/server/dossiers/archetypes/memberOfCongressDossier.ts` *(type)*, `src/server/dossiers/archetypes/nonprofit527Dossier.ts` *(type)*, `src/server/dossiers/archetypes/pacCommitteeDossier.ts` *(type)*, `src/server/dossiers/archetypes/placeDistrictDossier.ts` *(type)*, `src/server/dossiers/archetypes/popularActDossier.ts` *(type)*, `src/server/dossiers/dossierContext.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts` *(type)*, `src/server/dossiers/registry.ts` *(type)*, `src/server/explorers/datasets/billDiffsExplorer.ts` *(type)*, `src/server/explorers/datasets/budgetExplorer.ts` *(type)*, `src/server/explorers/datasets/contractingAtlasExplorer.ts` *(type)*, `src/server/explorers/datasets/corporateDistressExplorer.ts` *(type)*, `src/server/explorers/datasets/execLegFrictionExplorer.ts` *(type)*, `src/server/explorers/datasets/fecFaraEnforcementExplorer.ts` *(type)*, `src/server/explorers/datasets/foreignFootprintExplorer.ts` *(type)*, `src/server/explorers/datasets/healthcareExplorer.ts` *(type)*, `src/server/explorers/datasets/judicialRecusalExplorer.ts` *(type)*, `src/server/explorers/datasets/moneyInfluenceExplorer.ts` *(type)*, `src/server/explorers/datasets/nonprofitGrantFlowExplorer.ts` *(type)*, `src/server/explorers/datasets/officeSpendingExplorer.ts` *(type)*, `src/server/explorers/datasets/popularActChurnExplorer.ts` *(type)*, `src/server/explorers/datasets/preFlaggedConflictsExplorer.ts` *(type)*, `src/server/explorers/datasets/providerIntegrityExplorer.ts` *(type)*, `src/server/explorers/datasets/revolvingDoorExplorer.ts` *(type)*, `src/server/explorers/datasets/rulemakingExplorer.ts` *(type)*, `src/server/explorers/datasets/threeBranchTradingExplorer.ts` *(type)*, `src/server/explorers/datasets/topicAtlasExplorer.ts` *(type)*, `src/server/explorers/explorerCore.ts` *(type)*, `src/server/explorers/explorerService.ts` *(type)*, `src/server/explorers/explorerTransforms.test.ts` *(type)*, `src/server/extendedSearchService.ts` *(type)*, `src/server/graph/graphIndexBuilders.ts` *(type)*, `src/server/graph/graphQueries.ts` *(type)*, `src/server/graph/graphSearch.ts` *(type)*, `src/server/graph/graphStore.ts` *(type)*, `src/server/graph/graphTypes.ts` *(type)*, `src/server/graph/staleFallback.ts` *(type)*, `src/server/insights/core/budgetInsight.ts` *(type)*, `src/server/insights/core/coreTypes.ts` *(type)*, `src/server/insights/core/healthcareInsight.ts` *(type)*, `src/server/insights/core/moneyInsight.ts` *(type)*, `src/server/insights/core/revolvingDoorInsight.ts` *(type)*, `src/server/insights/core/rulemakingInsight.ts` *(type)*, `src/server/insights/core/scorecardsInsight.ts` *(type)*, `src/server/insights/expanded/agencyLineageExpandedInsight.ts` *(type)*, `src/server/insights/expanded/catalogIntegrityExpandedInsight.ts` *(type)*, `src/server/insights/expanded/corporateShadowExpandedInsight.ts` *(type)*, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/server/insights/expanded/expandedTransforms.test.ts` *(type)*, `src/server/insights/expanded/hearingIntelligenceExpandedInsight.ts` *(type)*, `src/server/insights/expanded/jfcCoalitionsExpandedInsight.ts` *(type)*, `src/server/insights/expanded/ownershipInterlocksExpandedInsight.ts` *(type)*, `src/server/insights/expanded/popularActChurnExpandedInsight.ts` *(type)*, `src/server/insights/expanded/preFlaggedConflictsExpandedInsight.ts` *(type)*, `src/server/insights/expanded/registry.ts` *(type)*, `src/server/insights/expanded/topicAtlasExpandedInsight.ts` *(type)*, `src/server/insights/extended/billDiffs.ts` *(type)*, `src/server/insights/extended/contractingAtlas.ts` *(type)*, `src/server/insights/extended/corporateDistress.ts` *(type)*, `src/server/insights/extended/execLegFriction.ts` *(type)*, `src/server/insights/extended/extendedHelpers.ts` *(type)*, `src/server/insights/extended/extendedTransforms.test.ts` *(type)*, `src/server/insights/extended/fecFaraEnforcement.ts` *(type)*, `src/server/insights/extended/foreignFootprint.ts` *(type)*, `src/server/insights/extended/gaoOversight.ts` *(type)*, `src/server/insights/extended/judicialRecusal.ts` *(type)*, `src/server/insights/extended/judiciaryPrecedent.ts` *(type)*, `src/server/insights/extended/loperBrightRisk.ts` *(type)*, `src/server/insights/extended/nonprofitGrantFlow.ts` *(type)*, `src/server/insights/extended/officeSpending.ts` *(type)*, `src/server/insights/extended/providerIntegrity.ts` *(type)*, `src/server/insights/extended/registry.ts` *(type)*, `src/server/insights/extended/telecomIndependent.ts` *(type)*, `src/server/insights/extended/threeBranchTrading.ts` *(type)*, `src/server/liveInsightsService.ts` *(type)*, `src/server/precomputedTrailsService.ts` *(type)*, `src/server/topicBriefingService.ts` *(type)*, `src/server/topics.ts` *(type)*, `src/utils/corridorGrouping.test.ts` *(type)*, `src/utils/corridorGrouping.ts` *(type)*, `src/utils/csrGraphIndex.test.ts`, `src/utils/csrGraphIndex.ts` *(type)*, `src/utils/dashboardUx.test.ts` *(type)*, `src/utils/dataTypeVisuals.ts` *(type)*, `src/utils/ddkBridge.test.ts` *(type)*, `src/utils/ddkBridge.ts`, `src/utils/destinationModel.ts` *(type)*, `src/utils/downloadFile.ts` *(type)*, `src/utils/entityGraphMatching.test.ts` *(type)*, `src/utils/entityGraphMatching.ts` *(type)*, `src/utils/entityLinkResolver.ts` *(type)*, `src/utils/executiveOrderParser.ts` *(type)*, `src/utils/federalAgencyProfile.ts` *(type)*, `src/utils/federationGraph.ts` *(type)*, `src/utils/graphKernel.test.ts`, `src/utils/graphKernel.ts` *(type)*, `src/utils/homepageFormatting.ts` *(type)*, `src/utils/liveInsightsClient.ts`, `src/utils/multiCatalogClient.ts` *(type)*, `src/utils/precomputedTrails.test.ts` *(type)*, `src/utils/precomputedTrails.ts` *(type)*, `src/utils/relationshipGrouping.test.ts` *(type)*, `src/utils/relationshipGrouping.ts` *(type)*, `src/utils/searchMatching.ts` *(type)*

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
- **Layer:** L3 utils · **Lines:** 199 · **Fan-out:** 0 · **Fan-in:** 6
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/blocks/ComparisonChartBlock.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/blocks/TableVisualizers.tsx`, `src/server/insights/core/budgetInsight.ts`, `src/server/insights/core/scorecardsInsight.ts`, `src/utils/chartMath.test.ts`

### `src/utils/civicPrimitives.test.ts`
- **Layer:** L3 utils · **Lines:** 149 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/civicPrimitives.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/civicPrimitives.ts`
- **Layer:** L3 utils · **Lines:** 207 · **Fan-out:** 0 · **Fan-in:** 86
- **Imports (internal):** *(none)*
- **Imported by:** `scripts/audit-dag-csv.ts`, `src/components/LiveArchetypeView.tsx`, `src/server/activity/activityHelpers.ts`, `src/server/activity/streams/courtDocketsStream.ts`, `src/server/activity/streams/executiveOrdersStream.ts`, `src/server/activity/streams/faraPrincipalsStream.ts`, `src/server/activity/streams/fccStream.ts`, `src/server/activity/streams/fecMattersStream.ts`, `src/server/activity/streams/gaoRecommendationsStream.ts`, `src/server/activity/streams/oiraStream.ts`, `src/server/activity/streams/policyStatementsStream.ts`, `src/server/activity/streams/scdbCasesStream.ts`, `src/server/activity/streams/senateDisclosuresStream.ts`, `src/server/dossiers/archetypes/atlasConceptDossier.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/courtCaseDossier.ts`, `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts`, `src/server/dossiers/archetypes/federalAgencyTables.ts`, `src/server/dossiers/archetypes/federalJudgeDossier.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/archetypes/healthcareProviderDossier.ts`, `src/server/dossiers/archetypes/hearingVideoDossier.ts`, `src/server/dossiers/archetypes/hospitalResearchDossier.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/nonprofit527Dossier.ts`, `src/server/dossiers/archetypes/pacCommitteeDossier.ts`, `src/server/dossiers/archetypes/placeDistrictDossier.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/explorers/datasets/budgetExplorer.ts`, `src/server/explorers/datasets/contractingAtlasExplorer.ts`, `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/explorers/datasets/execLegFrictionExplorer.ts`, `src/server/explorers/datasets/fecFaraEnforcementExplorer.ts`, `src/server/explorers/datasets/foreignFootprintExplorer.ts`, `src/server/explorers/datasets/gaoOversightExplorer.ts`, `src/server/explorers/datasets/healthcareExplorer.ts`, `src/server/explorers/datasets/hearingIntelligenceExplorer.ts`, `src/server/explorers/datasets/jfcCoalitionsExplorer.ts`, `src/server/explorers/datasets/judicialRecusalExplorer.ts`, `src/server/explorers/datasets/judiciaryPrecedentExplorer.ts`, `src/server/explorers/datasets/loperBrightRiskExplorer.ts`, `src/server/explorers/datasets/moneyInfluenceExplorer.ts`, `src/server/explorers/datasets/nonprofitGrantFlowExplorer.ts`, `src/server/explorers/datasets/officeSpendingExplorer.ts`, `src/server/explorers/datasets/providerIntegrityExplorer.ts`, `src/server/explorers/datasets/rulemakingExplorer.ts`, `src/server/explorers/datasets/scorecardsExplorer.ts`, `src/server/explorers/datasets/telecomIndependentExplorer.ts`, `src/server/explorers/datasets/threeBranchTradingExplorer.ts`, `src/server/explorers/explorerCore.ts`, `src/server/extendedSearchService.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/eoArchive.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/parquetLoaders.ts`, `src/server/insights/core/moneyInsight.ts`, `src/server/insights/core/revolvingDoorInsight.ts`, `src/server/insights/extended/billDiffs.ts`, `src/server/insights/extended/contractingAtlas.ts`, `src/server/insights/extended/corporateDistress.ts`, `src/server/insights/extended/execLegFriction.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/server/insights/extended/fecFaraEnforcement.ts`, `src/server/insights/extended/foreignFootprint.ts`, `src/server/insights/extended/gaoOversight.ts`, `src/server/insights/extended/judicialRecusal.ts`, `src/server/insights/extended/judiciaryPrecedent.ts`, `src/server/insights/extended/loperBrightRisk.ts`, `src/server/insights/extended/nonprofitGrantFlow.ts`, `src/server/insights/extended/officeSpending.ts`, `src/server/insights/extended/telecomIndependent.ts`, `src/server/insights/extended/threeBranchTrading.ts`, `src/server/manifestService.ts`, `src/server/topicBriefingService.ts`, `src/server/topics.ts`, `src/utils/civicPrimitives.test.ts`, `src/utils/csrGraphIndex.ts`, `src/utils/ddkBridge.ts`, `src/utils/displayNormalization.ts`, `src/utils/federalAgencyProfile.ts`, `src/utils/homepageFormatting.ts`, `src/utils/officialUrlComposer.ts`, `src/utils/searchMatching.ts`

### `src/utils/clipboard.test.ts`
- **Layer:** L3 utils · **Lines:** 29 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/clipboard.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/clipboard.ts`
- **Layer:** L3 utils · **Lines:** 27 · **Fan-out:** 0 · **Fan-in:** 4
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
- **Layer:** L3 utils · **Lines:** 1151 · **Fan-out:** 5 · **Fan-in:** 4
- **Imports (internal):** `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/corridorGrouping.ts`, `src/utils/formatters.ts`, `src/utils/parquetRangeReader.ts`
- **Imported by:** `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/insights/expanded/expandedTransforms.test.ts`, `src/utils/csrGraphIndex.test.ts`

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
- **Imported by:** `scripts/precompute-trails.ts`, `src/server/graph/parquetLoaders.ts`, `src/server/manifestService.ts`, `src/utils/ddkFetch.test.ts`, `src/utils/parquetRangeReader.ts`

### `src/utils/destinationModel.test.ts`
- **Layer:** L3 utils · **Lines:** 146 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/destinationModel.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/destinationModel.ts`
- **Layer:** L3 utils · **Lines:** 259 · **Fan-out:** 1 · **Fan-in:** 13
- **Imports (internal):** `src/types/civic.ts` *(type)*
- **Imported by:** `src/App.tsx`, `src/components/ActionDestination.tsx`, `src/components/blocks/DashboardShell.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx` *(type)*, `src/components/Header.tsx`, `src/components/InsightDashboardView.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/SearchBar.tsx`, `src/components/SearchHomeView.tsx`, `src/components/SearchResultsView.tsx`, `src/components/TopicLensView.tsx`, `src/utils/destinationModel.test.ts`, `src/utils/entityLinkResolver.ts`

### `src/utils/displayNormalization.test.ts`
- **Layer:** L3 utils · **Lines:** 144 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/displayNormalization.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/displayNormalization.ts`
- **Layer:** L3 utils · **Lines:** 851 · **Fan-out:** 1 · **Fan-in:** 53
- **Imports (internal):** `src/utils/civicPrimitives.ts`
- **Imported by:** `src/components/blocks/ConnectionTracerBlock.tsx`, `src/components/DdkEtlDrawer.tsx`, `src/components/LiveArchetypeView.tsx`, `src/server/activity/streams/policyStatementsStream.ts`, `src/server/catalogPreviewService.ts`, `src/server/dossiers/archetypes/atlasConceptDossier.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/courtCaseDossier.ts`, `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/archetypes/entityGraphResolver.ts`, `src/server/dossiers/archetypes/federalAgencyMatching.ts`, `src/server/dossiers/archetypes/federalJudgeDossier.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/archetypes/healthcareProviderDossier.ts`, `src/server/dossiers/archetypes/hearingVideoDossier.ts`, `src/server/dossiers/archetypes/hospitalResearchDossier.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/nonprofit527Dossier.ts`, `src/server/dossiers/archetypes/pacCommitteeDossier.ts`, `src/server/dossiers/archetypes/placeDistrictDossier.ts`, `src/server/dossiers/dossierContext.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/explorers/datasets/contractingAtlasExplorer.ts`, `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/explorers/datasets/execLegFrictionExplorer.ts`, `src/server/explorers/datasets/fecFaraEnforcementExplorer.ts`, `src/server/explorers/datasets/foreignFootprintExplorer.ts`, `src/server/explorers/datasets/healthcareExplorer.ts`, `src/server/explorers/datasets/hearingIntelligenceExplorer.ts`, `src/server/explorers/datasets/jfcCoalitionsExplorer.ts`, `src/server/explorers/datasets/judicialRecusalExplorer.ts`, `src/server/explorers/datasets/judiciaryPrecedentExplorer.ts`, `src/server/explorers/datasets/loperBrightRiskExplorer.ts`, `src/server/explorers/datasets/moneyInfluenceExplorer.ts`, `src/server/explorers/datasets/nonprofitGrantFlowExplorer.ts`, `src/server/explorers/datasets/officeSpendingExplorer.ts`, `src/server/explorers/datasets/preFlaggedConflictsExplorer.ts`, `src/server/explorers/datasets/providerIntegrityExplorer.ts`, `src/server/explorers/datasets/revolvingDoorExplorer.ts`, `src/server/explorers/datasets/rulemakingExplorer.ts`, `src/server/explorers/datasets/scorecardsExplorer.ts`, `src/server/explorers/datasets/telecomIndependentExplorer.ts`, `src/server/explorers/datasets/threeBranchTradingExplorer.ts`, `src/server/explorers/explorerCore.ts`, `src/server/explorers/explorerService.ts`, `src/server/explorers/explorerTransforms.test.ts`, `src/server/extendedSearchService.ts`, `src/server/graph/graphQueries.ts`, `src/server/topicBriefingService.ts`, `src/utils/displayNormalization.test.ts`, `src/utils/relationshipGrouping.test.ts` *(dyn)*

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
- **Layer:** L3 utils · **Lines:** 56 · **Fan-out:** 1 · **Fan-in:** 5
- **Imports (internal):** `src/types/civic.ts` *(type)*
- **Imported by:** `src/server/dossiers/archetypes/entityGraphResolver.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphQueries.ts`, `src/server/graph/graphSearch.ts`, `src/utils/entityGraphMatching.test.ts`

### `src/utils/entityLinkResolver.test.ts`
- **Layer:** L3 utils · **Lines:** 214 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/entityLinkResolver.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/entityLinkResolver.ts`
- **Layer:** L3 utils · **Lines:** 200 · **Fan-out:** 4 · **Fan-in:** 3
- **Imports (internal):** `src/data/insightsAndTopics.ts`, `src/types/civic.ts` *(type)*, `src/utils/destinationModel.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/components/CivicLink.tsx`, `src/server/graph/graphSearch.ts`, `src/utils/entityLinkResolver.test.ts`

### `src/utils/executiveOrderParser.test.ts`
- **Layer:** L3 utils · **Lines:** 137 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/executiveOrderParser.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/executiveOrderParser.ts`
- **Layer:** L3 utils · **Lines:** 501 · **Fan-out:** 1 · **Fan-in:** 2
- **Imports (internal):** `src/types/civic.ts` *(type)*
- **Imported by:** `src/server/dossiers/archetypes/executiveOrderDossier.ts`, `src/utils/executiveOrderParser.test.ts`

### `src/utils/federalAgencyProfile.test.ts`
- **Layer:** L3 utils · **Lines:** 266 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/federalAgencyProfile.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/federalAgencyProfile.ts`
- **Layer:** L3 utils · **Lines:** 764 · **Fan-out:** 2 · **Fan-in:** 11
- **Imports (internal):** `src/types/civic.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dossiers/archetypes/entityGraphResolver.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/dossiers/archetypes/federalAgencyMatching.ts`, `src/server/dossiers/archetypes/federalAgencyTables.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphQueries.ts`, `src/server/graph/graphSearch.ts`, `src/server/insights/core/rulemakingInsight.ts`, `src/server/topicBriefingService.ts`, `src/utils/federalAgencyProfile.test.ts`, `src/utils/relationshipGrouping.test.ts` *(dyn)*

### `src/utils/federationGraph.test.ts`
- **Layer:** L3 utils · **Lines:** 198 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/federationGraph.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/federationGraph.ts`
- **Layer:** L3 utils · **Lines:** 790 · **Fan-out:** 2 · **Fan-in:** 6
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/types/civic.ts` *(type)*
- **Imported by:** `scripts/precompute-trails.ts`, `src/components/DdkEtlDrawer.tsx`, `src/server/graph/graphStore.ts`, `src/utils/federationGraph.test.ts`, `src/utils/precomputedTrails.test.ts`, `src/utils/precomputedTrails.ts`

### `src/utils/formatters.ts`
- **Layer:** L3 utils · **Lines:** 257 · **Fan-out:** 0 · **Fan-in:** 40
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/blocks/ConnectionTracerBlock.tsx`, `src/components/blocks/ProportionalBarBlock.tsx`, `src/components/DdkEtlDrawer.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/SearchHomeView.tsx`, `src/components/SearchResultsView.tsx`, `src/server/activity/streams/fecMattersStream.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts`, `src/server/dossiers/archetypes/healthcareProviderDossier.ts`, `src/server/dossiers/archetypes/hospitalResearchDossier.ts`, `src/server/dossiers/archetypes/nonprofit527Dossier.ts`, `src/server/dossiers/archetypes/pacCommitteeDossier.ts`, `src/server/dossiers/archetypes/placeDistrictDossier.ts`, `src/server/explorers/datasets/contractingAtlasExplorer.ts`, `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/explorers/datasets/preFlaggedConflictsExplorer.ts`, `src/server/explorers/explorerCore.ts`, `src/server/graph/graphQueries.ts`, `src/server/insights/core/budgetInsight.ts`, `src/server/insights/core/healthcareInsight.ts`, `src/server/insights/core/moneyInsight.ts`, `src/server/insights/core/revolvingDoorInsight.ts`, `src/server/insights/expanded/catalogIntegrityExpandedInsight.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts`, `src/server/insights/extended/contractingAtlas.ts`, `src/server/insights/extended/foreignFootprint.ts`, `src/server/insights/extended/judicialRecusal.ts`, `src/server/insights/extended/judiciaryPrecedent.ts`, `src/server/insights/extended/loperBrightRisk.ts`, `src/server/insights/extended/nonprofitGrantFlow.ts`, `src/server/insights/extended/providerIntegrity.ts`, `src/server/insights/extended/telecomIndependent.ts`, `src/server/insights/extended/threeBranchTrading.ts`, `src/server/topicBriefingService.ts`, `src/utils/csrGraphIndex.ts`, `src/utils/graphKernel.test.ts` *(dyn)*, `src/utils/graphKernel.ts`, `src/utils/relationshipGrouping.test.ts` *(dyn)*, `src/utils/relationshipGrouping.ts`

### `src/utils/graphKernel.test.ts`
- **Layer:** L3 utils · **Lines:** 428 · **Fan-out:** 8 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/data/dashboardDirectory.ts`, `src/data/expandedInsightsRegistry.ts`, `src/types/civic.ts`, `src/utils/dataTypeVisuals.ts` *(dyn)*, `src/utils/formatters.ts` *(dyn)*, `src/utils/graphKernel.ts`, `src/utils/parquetRangeReader.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/graphKernel.ts`
- **Layer:** L3 utils · **Lines:** 388 · **Fan-out:** 2 · **Fan-in:** 12
- **Imports (internal):** `src/types/civic.ts` *(type)*, `src/utils/formatters.ts`
- **Imported by:** `src/components/blocks/ConnectionTracerBlock.tsx`, `src/server/discovery.test.ts`, `src/server/dossiers/archetypes/entityGraphResolver.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/graph/graphQueries.ts`, `src/server/graph/graphSearch.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/insights/expanded/expandedTransforms.test.ts`, `src/server/insights/expanded/preFlaggedConflictsExpandedInsight.ts`, `src/utils/entityGraphMatching.test.ts`, `src/utils/graphKernel.test.ts`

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
- **Layer:** L3 utils · **Lines:** 528 · **Fan-out:** 1 · **Fan-in:** 24
- **Imports (internal):** `src/utils/civicPrimitives.ts`
- **Imported by:** `src/components/ActionDestination.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/blocks/ExecutiveOrderDocumentBlock.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`, `src/components/LiveArchetypeView.tsx`, `src/server/activity/streams/executiveOrdersStream.ts`, `src/server/activity/streams/fccStream.ts`, `src/server/activity/streams/gaoRecommendationsStream.ts`, `src/server/discovery.test.ts`, `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts`, `src/server/dossiers/archetypes/executiveOrderDossier.ts`, `src/server/dossiers/archetypes/federalAgencyTables.ts`, `src/server/dossiers/archetypes/popularActDossier.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/eoArchive.ts`, `src/server/insights/core/budgetInsight.ts`, `src/server/insights/expanded/popularActChurnExpandedInsight.ts`, `src/server/insights/extended/execLegFriction.ts`, `src/server/insights/extended/gaoOversight.ts`, `src/server/insights/extended/telecomIndependent.ts`, `src/server/topics.ts`, `src/utils/entityLinkResolver.ts`, `src/utils/officialUrlComposer.test.ts`

### `src/utils/parquetRangeReader.ts`
- **Layer:** L3 utils · **Lines:** 65 · **Fan-out:** 1 · **Fan-in:** 4
- **Imports (internal):** `src/utils/ddkFetch.ts`
- **Imported by:** `src/server/core/parquetSlice.ts`, `src/server/graph/parquetLoaders.ts`, `src/utils/csrGraphIndex.ts`, `src/utils/graphKernel.test.ts`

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
- **Layer:** L3 utils · **Lines:** 386 · **Fan-out:** 2 · **Fan-in:** 3
- **Imports (internal):** `src/types/civic.ts` *(type)*, `src/utils/formatters.ts`
- **Imported by:** `src/components/LiveArchetypeView.tsx`, `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts`, `src/utils/relationshipGrouping.test.ts`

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
- **Imported by:** `src/components/SearchBar.tsx`, `src/components/SearchResultsView.tsx`, `src/server/directory.ts`, `src/server/graph/graphSearch.ts`, `src/utils/dashboardUx.test.ts`, `src/utils/searchMatching.test.ts`

### `src/utils/ttlCache.test.ts`
- **Layer:** L3 utils · **Lines:** 60 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/ttlCache.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/ttlCache.ts`
- **Layer:** L3 utils · **Lines:** 97 · **Fan-out:** 0 · **Fan-in:** 15
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/activity/feedService.ts`, `src/server/catalogPreviewService.ts`, `src/server/core/parquetSlice.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/explorers/explorerService.ts`, `src/server/extendedSearchService.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/eoArchive.ts`, `src/server/graph/graphStore.ts`, `src/server/liveInsightsService.ts`, `src/server/manifestService.ts`, `src/server/precomputedTrailsService.ts`, `src/server/topicBriefingService.ts`, `src/utils/ddkBridge.ts`, `src/utils/ttlCache.test.ts`

### `vite.config.ts`
- **Layer:** L7 root-config · **Lines:** 45 · **Fan-out:** 0 · **Fan-in:** 0
- **Imports (internal):** *(none)*
- **Imports (external):** `@tailwindcss/vite`, `@vitejs/plugin-react`, `fs`, `path`, `vite`
- **Imported by:** *(none)*
