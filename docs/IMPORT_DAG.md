# SpicyGov — Complete Import DAG Inventory

Generated automatically by `npx tsx scripts/generate-dag.ts`.

## Summary

| Metric | Value |
| --- | --- |
| Total source files scanned | **959** (725 app/script, 234 tests) |
| Total lines of code | **178,292** |
| Total internal edges | **5454** (4315 runtime/side-effect/dynamic, 1139 type-only, 91 dynamic) |
| Runtime dependency cycles (SCC) | **0** |
| All-edge dependency cycles (incl. type-only) | **2** |
| CL-SPEC-1 layer violations (non-test) | **0** (0 runtime, 0 type-only) |
| Unresolved local specifiers | **0** |
| Files exceeding CL-SPEC-1 hard ceiling (>800 lines) | **0** |

## Layer-Level Dependency Matrix

```mermaid
flowchart TD
  L0_config["L0 config\n4 files · 133 lines"]
  L1_types["L1 types\n15 files · 2,668 lines"]
  L2_data["L2 data\n34 files · 5,400 lines"]
  L3_utils["L3 utils\n205 files · 48,350 lines"]
  L4_context["L4 context\n1 files · 38 lines"]
  L4_hooks["L4 hooks\n26 files · 4,850 lines"]
  L4_server_core["L4 server-core\n12 files · 2,006 lines"]
  L5_server_domain["L5 server-domain\n373 files · 68,193 lines"]
  L5_ui_components["L5 ui-components\n226 files · 33,900 lines"]
  L5_ui_styles["L5 ui-styles\n1 files · 249 lines"]
  L6_composition_root["L6 composition-root\n3 files · 402 lines"]
  L7_root_config["L7 root-config\n1 files · 38 lines"]
  L7_test_helper["L7 test-helper\n4 files · 243 lines"]
  L7_tooling_script["L7 tooling/script\n54 files · 11,822 lines"]
  L2_data -->|1| L0_config
  L2_data -->|19| L1_types
  L3_utils -->|20| L0_config
  L3_utils -->|160| L1_types
  L3_utils -->|81| L2_data
  L3_utils -->|5| L5_server_domain
  L3_utils -->|6| L5_ui_components
  L3_utils -->|2| L7_test_helper
  L4_context -->|1| L1_types
  L4_hooks -->|1| L0_config
  L4_hooks -->|26| L1_types
  L4_hooks -->|9| L2_data
  L4_hooks -->|42| L3_utils
  L4_hooks -->|1| L4_context
  L4_hooks -->|1| L5_ui_components
  L4_hooks -->|7| L7_test_helper
  L4_server_core -->|2| L0_config
  L4_server_core -->|4| L1_types
  L4_server_core -->|15| L3_utils
  L5_server_domain -->|19| L0_config
  L5_server_domain -->|387| L1_types
  L5_server_domain -->|94| L2_data
  L5_server_domain -->|640| L3_utils
  L5_server_domain -->|199| L4_server_core
  L5_ui_components -->|13| L0_config
  L5_ui_components -->|179| L1_types
  L5_ui_components -->|61| L2_data
  L5_ui_components -->|311| L3_utils
  L5_ui_components -->|3| L4_context
  L5_ui_components -->|40| L4_hooks
  L5_ui_components -->|1| L6_composition_root
  L5_ui_components -->|41| L7_test_helper
  L6_composition_root -->|3| L1_types
  L6_composition_root -->|2| L2_data
  L6_composition_root -->|7| L3_utils
  L6_composition_root -->|1| L4_context
  L6_composition_root -->|2| L4_hooks
  L6_composition_root -->|1| L5_server_domain
  L6_composition_root -->|6| L5_ui_components
  L6_composition_root -->|1| L5_ui_styles
  L7_test_helper -->|3| L1_types
  L7_test_helper -->|7| L3_utils
  L7_tooling_script -->|6| L0_config
  L7_tooling_script -->|23| L1_types
  L7_tooling_script -->|20| L2_data
  L7_tooling_script -->|32| L3_utils
  L7_tooling_script -->|7| L4_server_core
  L7_tooling_script -->|10| L5_server_domain
```

## Dependency Cycles (Tarjan SCC)

- **Runtime cycles:** None (strict DAG at runtime).

### Additional Cycles Including Type-Only Edges (2)
- (2 files) `src/server/insiderJointReports.ts` ↔ `src/server/insiderTrades.ts`
- (2 files) `src/utils/explorerBlocks.ts` ↔ `src/utils/explorerPages.ts`

## CL-SPEC-1 Layer Violations (Non-Test)

None detected.

## Coupling Hotspots

### Top 15 Most-Imported Modules (Highest Fan-In)

| File | Layer | Lines | Imported By |
| --- | --- | ---: | ---: |
| `src/types/entities.ts` | L1 types | 611 | 272 |
| `src/utils/civicPrimitives.ts` | L3 utils | 295 | 242 |
| `src/types/navigation.ts` | L1 types | 182 | 151 |
| `src/types/visualizations.ts` | L1 types | 343 | 149 |
| `src/utils/displayNormalization.ts` | L3 utils | 554 | 92 |
| `src/server/dossiers/dossierHelpers.ts` | L5 server-domain | 185 | 76 |
| `src/types/graph.ts` | L1 types | 234 | 70 |
| `src/utils/formatters.ts` | L3 utils | 364 | 61 |
| `src/server/manifestService.ts` | L4 server-core | 270 | 58 |
| `src/server/reportedText.ts` | L5 server-domain | 44 | 57 |
| `src/server/core/lookupFiles.ts` | L4 server-core | 209 | 56 |
| `src/server/graph/graphTypes.ts` | L5 server-domain | 314 | 54 |
| `src/config/catalogUrls.ts` | L0 config | 103 | 53 |
| `src/components/ui/Card.tsx` | L5 ui-components | 53 | 50 |
| `src/data/archetypeRegistry.ts` | L2 data | 294 | 50 |

### Top 15 Highest Fan-Out Modules (Most Internal Imports)

| File | Layer | Lines | Internal Imports | External Packages |
| --- | --- | ---: | ---: | ---: |
| `src/components/LiveArchetypeView.tsx` | L5 ui-components | 653 | 46 | 2 |
| `src/server/publish/sitePages.ts` | L5 server-domain | 257 | 39 | 0 |
| `src/components/AppMainRouter.tsx` | L5 ui-components | 576 | 38 | 1 |
| `src/server/publish/lookupTables.ts` | L5 server-domain | 238 | 38 | 0 |
| `src/server/explorers/canonicalExplorerRegistry.ts` | L5 server-domain | 262 | 35 | 0 |
| `src/components/entities/EntityProfile.tsx` | L5 ui-components | 378 | 28 | 1 |
| `src/components/InsightDashboardView.tsx` | L5 ui-components | 377 | 28 | 1 |
| `src/server/dossiers/archetypes/billDiffDossier.ts` | L5 server-domain | 783 | 28 | 0 |
| `src/server/dossiers/registry.ts` | L5 server-domain | 170 | 28 | 0 |
| `src/server/chartTableFilters.test.ts` | L5 server-domain | 202 | 27 | 2 |
| `src/components/sources/SourceDetailView.tsx` | L5 ui-components | 236 | 26 | 0 |
| `src/server/dossiers/dossierTransforms.test.ts` | L5 server-domain | 491 | 26 | 2 |
| `src/components/entities/PowerDiffView.tsx` | L5 ui-components | 560 | 24 | 1 |
| `src/server/dossiers/archetypes/memberOfCongressDossier.ts` | L5 server-domain | 692 | 24 | 0 |
| `src/server/insights/extended/registry.ts` | L5 server-domain | 162 | 24 | 0 |

## Zero-Importer Non-Test Files (Entry Points, Scripts & Potential Orphans)

- `index.html` (L6 composition-root, 63 lines)
- `scripts/build-data.ts` (L7 tooling/script, 42 lines)
- `scripts/build-share-pages.ts` (L7 tooling/script, 46 lines)
- `scripts/check-live-spec.ts` (L7 tooling/script, 49 lines)
- `vite.config.ts` (L7 root-config, 38 lines)

## Complete File-by-File Inventory

Legend: *(type)* = type-only import, *(dyn)* = dynamic `import()`, *(fx)* = side-effect import.

### `index.html`
- **Layer:** L6 composition-root · **Lines:** 63 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/main.tsx` *(fx)*
- **Imported by:** *(none)*

### `scripts/astShared.ts`
- **Layer:** L7 tooling/script · **Lines:** 307 · **Fan-out:** 1 · **Fan-in:** 6
- **Imports (internal):** `src/utils/ttlCache.ts`
- **Imports (external):** `node:path`, `vite`
- **Imported by:** `scripts/coverageScanners.ts`, `scripts/dagShared.ts`, `scripts/schemaCallSites.ts`, `scripts/standardsScanners.ts`, `scripts/uxScanners.ts`, `scripts/visualScanners.ts`

### `scripts/audit-dag-csv.ts`
- **Layer:** L7 tooling/script · **Lines:** 239 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `scripts/check-standards.ts`, `scripts/dagShared.ts`, `scripts/reviewInventory.ts`, `scripts/standardsScanners.ts`, `src/utils/civicPrimitives.ts`
- **Imports (external):** `node:fs`, `node:path`, `node:url`
- **Imported by:** `scripts/check-standards.test.ts`

### `scripts/browserGate.ts`
- **Layer:** L7 tooling/script · **Lines:** 93 · **Fan-out:** 0 · **Fan-in:** 8
- **Imports (internal):** *(none)*
- **Imports (external):** `node:fs`, `playwright`
- **Imported by:** `scripts/browserGates.test.ts`, `scripts/check-ia.ts`, `scripts/check-page-weight.ts`, `scripts/check-ux.ts`, `scripts/check-visual.ts`, `scripts/checkIaPart3.ts`, `scripts/iaDomChecks.ts` *(type)*, `scripts/uxRules.ts` *(type)*

### `scripts/browserGates.test.ts`
- **Layer:** L7 tooling/script · **Lines:** 524 · **Fan-out:** 10 · **Fan-in:** 0
- **Imports (internal):** `scripts/browserGate.ts`, `scripts/check-ia.ts`, `scripts/check-ux.ts`, `scripts/check-visual.ts`, `scripts/checkIaPart3.ts`, `scripts/checkSite.ts`, `scripts/iaDomChecks.ts`, `scripts/sampleRecords.ts`, `scripts/uxRules.ts`, `scripts/visualAuditBrowserScript.ts`
- **Imports (external):** `happy-dom`, `node:assert/strict`, `node:events`, `node:fs`, `node:os`, `node:path`, `node:test`, `node:vm`
- **Imported by:** *(none)*

### `scripts/build-data.ts`
- **Layer:** L7 tooling/script · **Lines:** 42 · **Fan-out:** 6 · **Fan-in:** 0
- **Imports (internal):** `scripts/heldReleases.ts`, `src/server/graph/graphStore.ts`, `src/server/logger.ts`, `src/server/publish/siteFiles.ts`, `src/server/publish/sitePages.ts`, `src/utils/ttlCache.ts`
- **Imports (external):** `node:fs`, `node:path`
- **Imported by:** *(none)*

### `scripts/build-share-pages.ts`
- **Layer:** L7 tooling/script · **Lines:** 46 · **Fan-out:** 6 · **Fan-in:** 0
- **Imports (internal):** `src/data/aboutPages.ts`, `src/data/dashboardCatalog.ts`, `src/data/siteName.ts`, `src/types/entities.ts` *(type)*, `src/utils/readerText.ts`, `src/utils/sharePages.ts`
- **Imports (external):** `node:fs`, `node:path`, `node:zlib`
- **Imported by:** *(none)*

### `scripts/check-bundle.ts`
- **Layer:** L7 tooling/script · **Lines:** 164 · **Fan-out:** 0 · **Fan-in:** 1
- **Imports (internal):** *(none)*
- **Imports (external):** `node:fs`, `node:path`, `node:zlib`
- **Imported by:** `scripts/liveGates.test.ts`

### `scripts/check-coverage.ts`
- **Layer:** L7 tooling/script · **Lines:** 143 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `scripts/checkSite.ts`, `scripts/sampleRecords.ts`, `scripts/sourceTables.ts`, `src/data/archetypeRegistry.ts`, `src/types/entities.ts` *(type)*, `src/types/sources.ts` *(type)*
- **Imports (external):** `node:path`, `node:url`
- **Imported by:** `scripts/liveGates.test.ts`

### `scripts/check-data.ts`
- **Layer:** L7 tooling/script · **Lines:** 176 · **Fan-out:** 10 · **Fan-in:** 2
- **Imports (internal):** `scripts/checkSite.ts`, `scripts/dataTruth.ts`, `scripts/dataTruthCases.ts`, `scripts/sampleRecords.ts`, `scripts/sourceTables.ts`, `src/data/archetypeRegistry.ts`, `src/server/manifestService.ts`, `src/types/entities.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/utils/multiCatalogClient.ts`
- **Imports (external):** `node:path`, `node:url`
- **Imported by:** `scripts/check-values.ts`, `scripts/liveGates.test.ts`

### `scripts/check-ia.ts`
- **Layer:** L7 tooling/script · **Lines:** 242 · **Fan-out:** 11 · **Fan-in:** 1
- **Imports (internal):** `scripts/browserGate.ts`, `scripts/checkIaPart3.ts`, `scripts/checkSite.ts`, `scripts/iaDomChecks.ts`, `scripts/sampleRecords.ts`, `src/data/dashboardCatalog.ts`, `src/data/dashboardDirectory.ts`, `src/data/sourceRegistry.ts`, `src/types/entities.ts` *(type)*, `src/types/sources.ts` *(type)*, `src/utils/destinationModel.ts`
- **Imports (external):** `node:path`, `node:url`, `playwright`
- **Imported by:** `scripts/browserGates.test.ts`

### `scripts/check-links.test.ts`
- **Layer:** L7 tooling/script · **Lines:** 14 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `scripts/check-links.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `scripts/check-links.ts`
- **Layer:** L7 tooling/script · **Lines:** 100 · **Fan-out:** 1 · **Fan-in:** 1
- **Imports (internal):** `src/utils/officialUrlComposer.ts`
- **Imports (external):** `node:https`, `node:path`, `node:url`
- **Imported by:** `scripts/check-links.test.ts`

### `scripts/check-live-spec.ts`
- **Layer:** L7 tooling/script · **Lines:** 49 · **Fan-out:** 7 · **Fan-in:** 0
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/data/dashboardDirectory.ts`, `src/server/insights/extended/registry.ts`, `src/server/manifestService.ts`, `src/utils/ddkFetch.ts`, `src/utils/entities/manifest.ts`, `src/utils/entities/powerDiff.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `scripts/check-page-weight.ts`
- **Layer:** L7 tooling/script · **Lines:** 213 · **Fan-out:** 8 · **Fan-in:** 1
- **Imports (internal):** `scripts/browserGate.ts`, `scripts/checkSite.ts`, `scripts/sampleRecords.ts`, `src/config/catalogUrls.ts`, `src/server/core/sourceBlocks.ts`, `src/server/dossiers/definedRecords/index.ts`, `src/server/publish/lookupTables.ts`, `src/types/navigation.ts` *(type)*
- **Imports (external):** `node:path`, `node:url`, `playwright`
- **Imported by:** `scripts/liveGates.test.ts`

### `scripts/check-schemas.ts`
- **Layer:** L7 tooling/script · **Lines:** 255 · **Fan-out:** 10 · **Fan-in:** 1
- **Imports (internal):** `scripts/dagShared.ts`, `scripts/heldReleases.ts`, `scripts/schemaCallSites.ts`, `src/config/catalogUrls.ts`, `src/server/manifestService.ts`, `src/types/catalog.ts` *(type)*, `src/utils/ddkBridge.ts`, `src/utils/ddkFetch.ts`, `src/utils/federationGraph.ts`, `src/utils/parquetRangeReader.ts`
- **Imports (external):** `hyparquet`, `node:path`, `node:url`
- **Imported by:** `scripts/schemaGate.test.ts`

### `scripts/check-search.ts`
- **Layer:** L7 tooling/script · **Lines:** 297 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `scripts/checkSite.ts`, `src/data/dashboardDirectory.ts`, `src/types/entities.ts` *(type)*, `src/utils/searchIntelligence.ts`, `src/utils/sitePages.ts`
- **Imports (external):** `node:path`, `node:url`
- **Imported by:** `scripts/liveGates.test.ts`

### `scripts/check-site-size.test.ts`
- **Layer:** L7 tooling/script · **Lines:** 25 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `scripts/check-site-size.ts`
- **Imports (external):** `node:assert/strict`, `node:fs`, `node:os`, `node:path`, `node:test`
- **Imported by:** *(none)*

### `scripts/check-site-size.ts`
- **Layer:** L7 tooling/script · **Lines:** 46 · **Fan-out:** 0 · **Fan-in:** 1
- **Imports (internal):** *(none)*
- **Imports (external):** `node:fs`, `node:path`, `node:url`
- **Imported by:** `scripts/check-site-size.test.ts`

### `scripts/check-standards.test.ts`
- **Layer:** L7 tooling/script · **Lines:** 952 · **Fan-out:** 7 · **Fan-in:** 0
- **Imports (internal):** `scripts/audit-dag-csv.ts`, `scripts/check-standards.ts`, `scripts/dagShared.ts`, `scripts/generate-dag.ts`, `scripts/reviewInventory.ts`, `scripts/standardsScanners.ts` *(type)*, `scripts/visualScanners.ts`
- **Imports (external):** `node:assert/strict`, `node:fs`, `node:os`, `node:path`, `node:test`
- **Imported by:** *(none)*

### `scripts/check-standards.ts`
- **Layer:** L7 tooling/script · **Lines:** 331 · **Fan-out:** 6 · **Fan-in:** 3
- **Imports (internal):** `scripts/coverageScanners.ts`, `scripts/dagShared.ts`, `scripts/reviewInventory.ts`, `scripts/standardsScanners.ts`, `scripts/uxScanners.ts`, `scripts/visualScanners.ts`
- **Imports (external):** `node:fs`, `node:path`, `node:url`
- **Imported by:** `scripts/audit-dag-csv.ts`, `scripts/check-standards.test.ts`, `scripts/generate-dag.ts`

### `scripts/check-ux.ts`
- **Layer:** L7 tooling/script · **Lines:** 593 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `scripts/browserGate.ts`, `scripts/checkSite.ts`, `scripts/uxRules.ts`, `src/config/catalogUrls.ts`
- **Imports (external):** `node:module`, `node:path`, `playwright`
- **Imported by:** `scripts/browserGates.test.ts`

### `scripts/check-values.ts`
- **Layer:** L7 tooling/script · **Lines:** 70 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `scripts/check-data.ts`, `scripts/checkSite.ts`, `scripts/readerSweeps.ts`, `scripts/sweep.ts` *(type)*, `scripts/truthCase.ts` *(type)*, `scripts/valueSweeps.ts`
- **Imports (external):** `node:path`, `node:url`
- **Imported by:** `scripts/valueSweeps.test.ts`

### `scripts/check-visual.ts`
- **Layer:** L7 tooling/script · **Lines:** 264 · **Fan-out:** 7 · **Fan-in:** 1
- **Imports (internal):** `scripts/browserGate.ts`, `scripts/checkSite.ts`, `scripts/sampleRecords.ts`, `scripts/visualAuditBrowserScript.ts`, `scripts/visualScanners.ts`, `src/data/dashboardCatalog.ts`, `src/utils/destinationModel.ts`
- **Imports (external):** `node:fs`, `node:path`, `node:url`, `playwright`
- **Imported by:** `scripts/browserGates.test.ts`

### `scripts/checkIaPart3.ts`
- **Layer:** L7 tooling/script · **Lines:** 410 · **Fan-out:** 8 · **Fan-in:** 2
- **Imports (internal):** `scripts/browserGate.ts`, `scripts/checkSite.ts` *(type)*, `scripts/sampleRecords.ts`, `scripts/uxScanners.ts`, `src/data/dashboardCatalog.ts`, `src/types/entities.ts` *(type)*, `src/utils/dossierAppearsIn.ts`, `src/utils/homepageFormatting.ts`
- **Imports (external):** `playwright`
- **Imported by:** `scripts/browserGates.test.ts`, `scripts/check-ia.ts`

### `scripts/checkSite.ts`
- **Layer:** L7 tooling/script · **Lines:** 126 · **Fan-out:** 6 · **Fan-in:** 13
- **Imports (internal):** `src/server/recordPages.ts` *(dyn)*, `src/types/navigation.ts` *(type)*, `src/utils/multiCatalogClient.ts`, `src/utils/recordPages.ts`, `src/utils/siteData.ts`, `src/utils/userSafeError.ts`
- **Imports (external):** `node:fs`, `node:http`, `node:path`
- **Imported by:** `scripts/browserGates.test.ts`, `scripts/check-coverage.ts`, `scripts/check-data.ts`, `scripts/check-ia.ts`, `scripts/check-page-weight.ts`, `scripts/check-search.ts`, `scripts/check-ux.ts`, `scripts/check-values.ts`, `scripts/check-visual.ts`, `scripts/checkIaPart3.ts` *(type)*, `scripts/readerSweeps.ts` *(type)*, `scripts/sweep.ts` *(type)*, `scripts/valueSweeps.test.ts` *(type)*

### `scripts/committedInventory.test.ts`
- **Layer:** L7 tooling/script · **Lines:** 12 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `scripts/dagShared.ts`, `scripts/reviewInventory.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `scripts/coverageScanners.ts`
- **Layer:** L7 tooling/script · **Lines:** 203 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `scripts/astShared.ts`, `scripts/dagShared.ts`, `scripts/standardsScanners.ts` *(type)*
- **Imported by:** `scripts/check-standards.ts`

### `scripts/dagShared.ts`
- **Layer:** L7 tooling/script · **Lines:** 444 · **Fan-out:** 1 · **Fan-in:** 11
- **Imports (internal):** `scripts/astShared.ts`
- **Imports (external):** `node:fs`, `node:path`
- **Imported by:** `scripts/audit-dag-csv.ts`, `scripts/check-schemas.ts`, `scripts/check-standards.test.ts`, `scripts/check-standards.ts`, `scripts/committedInventory.test.ts`, `scripts/coverageScanners.ts`, `scripts/generate-dag.ts`, `scripts/generate-data-coverage.ts`, `scripts/reviewInventory.ts` *(type)*, `scripts/standardsScanners.ts`, `scripts/uxScanners.ts`

### `scripts/dataTruth.ts`
- **Layer:** L7 tooling/script · **Lines:** 71 · **Fan-out:** 0 · **Fan-in:** 5
- **Imports (internal):** *(none)*
- **Imported by:** `scripts/check-data.ts`, `scripts/dataTruthCases.ts` *(type)*, `scripts/liveGates.test.ts`, `scripts/truthCase.ts` *(type)*, `scripts/valueSweeps.ts`

### `scripts/dataTruthCases.ts`
- **Layer:** L7 tooling/script · **Lines:** 769 · **Fan-out:** 13 · **Fan-in:** 2
- **Imports (internal):** `scripts/dataTruth.ts` *(type)*, `scripts/dataTruthRepairs.ts`, `scripts/sampleRecords.ts`, `scripts/sourceTables.ts` *(type)*, `scripts/truthCase.ts`, `src/data/connectionGroups.ts`, `src/data/dashboardCatalog.ts`, `src/server/crsTopicData.ts`, `src/server/topicSubjects.ts`, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/congressCalendar.ts`, `src/utils/organizationNames.ts`
- **Imported by:** `scripts/check-data.ts`, `scripts/liveGates.test.ts`

### `scripts/dataTruthRepairs.ts`
- **Layer:** L7 tooling/script · **Lines:** 88 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `scripts/sourceTables.ts` *(type)*, `scripts/truthCase.ts`, `src/utils/officialRecordLinks.ts`
- **Imported by:** `scripts/dataTruthCases.ts`, `scripts/valueSweeps.ts`

### `scripts/docs.test.ts`
- **Layer:** L7 tooling/script · **Lines:** 107 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `scripts/generate-data-coverage.ts`, `src/data/dashboardCatalog.ts`
- **Imports (external):** `node:assert/strict`, `node:fs`, `node:path`, `node:test`
- **Imported by:** *(none)*

### `scripts/generate-dag.ts`
- **Layer:** L7 tooling/script · **Lines:** 251 · **Fan-out:** 2 · **Fan-in:** 1
- **Imports (internal):** `scripts/check-standards.ts`, `scripts/dagShared.ts`
- **Imports (external):** `node:fs`, `node:path`, `node:url`
- **Imported by:** `scripts/check-standards.test.ts`

### `scripts/generate-data-coverage.ts`
- **Layer:** L7 tooling/script · **Lines:** 113 · **Fan-out:** 1 · **Fan-in:** 1
- **Imports (internal):** `scripts/dagShared.ts`
- **Imports (external):** `node:fs`, `node:path`, `node:url`, `vite`
- **Imported by:** `scripts/docs.test.ts`

### `scripts/heldReleases.ts`
- **Layer:** L7 tooling/script · **Lines:** 20 · **Fan-out:** 1 · **Fan-in:** 3
- **Imports (internal):** `src/server/manifestService.ts`
- **Imported by:** `scripts/build-data.ts`, `scripts/check-schemas.ts`, `scripts/sourceTables.ts`

### `scripts/iaDomChecks.ts`
- **Layer:** L7 tooling/script · **Lines:** 297 · **Fan-out:** 2 · **Fan-in:** 2
- **Imports (internal):** `scripts/browserGate.ts` *(type)*, `src/data/siteName.ts`
- **Imported by:** `scripts/browserGates.test.ts`, `scripts/check-ia.ts`

### `scripts/internalLinks.test.ts`
- **Layer:** L7 tooling/script · **Lines:** 28 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/destinationModel.ts`
- **Imports (external):** `node:assert/strict`, `node:fs`, `node:path`, `node:test`
- **Imported by:** *(none)*

### `scripts/liveGates.test.ts`
- **Layer:** L7 tooling/script · **Lines:** 287 · **Fan-out:** 12 · **Fan-in:** 0
- **Imports (internal):** `scripts/check-bundle.ts`, `scripts/check-coverage.ts`, `scripts/check-data.ts`, `scripts/check-page-weight.ts`, `scripts/check-search.ts`, `scripts/dataTruth.ts`, `scripts/dataTruthCases.ts`, `scripts/sampleRecords.ts`, `src/config/catalogUrls.ts`, `src/data/archetypeRegistry.ts`, `src/data/dashboardCatalog.ts`, `src/types/entities.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:crypto`, `node:fs`, `node:os`, `node:path`, `node:test`
- **Imported by:** *(none)*

### `scripts/readerSweeps.ts`
- **Layer:** L7 tooling/script · **Lines:** 131 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `scripts/checkSite.ts` *(type)*, `scripts/sweep.ts`, `scripts/truthCase.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/officialRecordLinks.ts`
- **Imported by:** `scripts/check-values.ts`, `scripts/valueSweeps.test.ts`

### `scripts/reportWorker.test.ts`
- **Layer:** L7 tooling/script · **Lines:** 107 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `deploy/reports/worker.js`, `src/data/reportForm.json`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `scripts/reviewInventory.ts`
- **Layer:** L7 tooling/script · **Lines:** 185 · **Fan-out:** 2 · **Fan-in:** 4
- **Imports (internal):** `scripts/dagShared.ts` *(type)*, `scripts/standardsScanners.ts` *(type)*
- **Imports (external):** `node:crypto`, `node:fs`, `node:path`
- **Imported by:** `scripts/audit-dag-csv.ts`, `scripts/check-standards.test.ts`, `scripts/check-standards.ts`, `scripts/committedInventory.test.ts`

### `scripts/sampleRecords.ts`
- **Layer:** L7 tooling/script · **Lines:** 71 · **Fan-out:** 2 · **Fan-in:** 9
- **Imports (internal):** `src/data/recordDefinitions.ts`, `src/types/navigation.ts` *(type)*
- **Imported by:** `scripts/browserGates.test.ts`, `scripts/check-coverage.ts`, `scripts/check-data.ts`, `scripts/check-ia.ts`, `scripts/check-page-weight.ts`, `scripts/check-visual.ts`, `scripts/checkIaPart3.ts`, `scripts/dataTruthCases.ts`, `scripts/liveGates.test.ts`

### `scripts/schemaCallSites.ts`
- **Layer:** L7 tooling/script · **Lines:** 539 · **Fan-out:** 1 · **Fan-in:** 2
- **Imports (internal):** `scripts/astShared.ts`
- **Imported by:** `scripts/check-schemas.ts`, `scripts/schemaGate.test.ts`

### `scripts/schemaGate.test.ts`
- **Layer:** L7 tooling/script · **Lines:** 183 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `scripts/check-schemas.ts`, `scripts/schemaCallSites.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `scripts/sourceTables.ts`
- **Layer:** L7 tooling/script · **Lines:** 113 · **Fan-out:** 4 · **Fan-in:** 6
- **Imports (internal):** `scripts/heldReleases.ts`, `src/config/catalogUrls.ts`, `src/utils/ddkFetch.ts`, `src/utils/parquetRangeReader.ts`
- **Imports (external):** `hyparquet`, `hyparquet-compressors`
- **Imported by:** `scripts/check-coverage.ts`, `scripts/check-data.ts`, `scripts/dataTruthCases.ts` *(type)*, `scripts/dataTruthRepairs.ts` *(type)*, `scripts/truthCase.ts` *(type)*, `scripts/valueSweeps.ts` *(type)*

### `scripts/standardsScanners.ts`
- **Layer:** L7 tooling/script · **Lines:** 706 · **Fan-out:** 2 · **Fan-in:** 7
- **Imports (internal):** `scripts/astShared.ts`, `scripts/dagShared.ts`
- **Imports (external):** `node:fs`, `node:path`
- **Imported by:** `scripts/audit-dag-csv.ts`, `scripts/check-standards.test.ts` *(type)*, `scripts/check-standards.ts`, `scripts/coverageScanners.ts` *(type)*, `scripts/reviewInventory.ts` *(type)*, `scripts/uxScanners.ts` *(type)*, `scripts/visualScanners.ts` *(type)*

### `scripts/sweep.ts`
- **Layer:** L7 tooling/script · **Lines:** 37 · **Fan-out:** 2 · **Fan-in:** 4
- **Imports (internal):** `scripts/checkSite.ts` *(type)*, `scripts/truthCase.ts` *(type)*
- **Imported by:** `scripts/check-values.ts` *(type)*, `scripts/readerSweeps.ts`, `scripts/valueSweeps.test.ts`, `scripts/valueSweeps.ts`

### `scripts/truthCase.ts`
- **Layer:** L7 tooling/script · **Lines:** 45 · **Fan-out:** 5 · **Fan-in:** 7
- **Imports (internal):** `scripts/dataTruth.ts` *(type)*, `scripts/sourceTables.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/types/navigation.ts` *(type)*
- **Imported by:** `scripts/check-values.ts` *(type)*, `scripts/dataTruthCases.ts`, `scripts/dataTruthRepairs.ts`, `scripts/readerSweeps.ts`, `scripts/sweep.ts` *(type)*, `scripts/valueSweeps.test.ts` *(type)*, `scripts/valueSweeps.ts`

### `scripts/uxRules.ts`
- **Layer:** L7 tooling/script · **Lines:** 131 · **Fan-out:** 1 · **Fan-in:** 2
- **Imports (internal):** `scripts/browserGate.ts` *(type)*
- **Imported by:** `scripts/browserGates.test.ts`, `scripts/check-ux.ts`

### `scripts/uxScanners.ts`
- **Layer:** L7 tooling/script · **Lines:** 200 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `scripts/astShared.ts`, `scripts/dagShared.ts`, `scripts/standardsScanners.ts` *(type)*
- **Imported by:** `scripts/check-standards.ts`, `scripts/checkIaPart3.ts`

### `scripts/valueSweeps.test.ts`
- **Layer:** L7 tooling/script · **Lines:** 45 · **Fan-out:** 6 · **Fan-in:** 0
- **Imports (internal):** `scripts/check-values.ts`, `scripts/checkSite.ts` *(type)*, `scripts/readerSweeps.ts`, `scripts/sweep.ts`, `scripts/truthCase.ts` *(type)*, `scripts/valueSweeps.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `scripts/valueSweeps.ts`
- **Layer:** L7 tooling/script · **Lines:** 207 · **Fan-out:** 11 · **Fan-in:** 2
- **Imports (internal):** `scripts/dataTruth.ts`, `scripts/dataTruthRepairs.ts`, `scripts/sourceTables.ts` *(type)*, `scripts/sweep.ts`, `scripts/truthCase.ts`, `src/data/countries.ts`, `src/server/core/lookupFiles.ts` *(type)*, `src/server/dossiers/archetypes/memberScorecards.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/utils/siteData.ts`
- **Imported by:** `scripts/check-values.ts`, `scripts/valueSweeps.test.ts`

### `scripts/visualAuditBrowserScript.ts`
- **Layer:** L7 tooling/script · **Lines:** 350 · **Fan-out:** 0 · **Fan-in:** 2
- **Imports (internal):** *(none)*
- **Imported by:** `scripts/browserGates.test.ts`, `scripts/check-visual.ts`

### `scripts/visualScanners.ts`
- **Layer:** L7 tooling/script · **Lines:** 361 · **Fan-out:** 2 · **Fan-in:** 3
- **Imports (internal):** `scripts/astShared.ts`, `scripts/standardsScanners.ts` *(type)*
- **Imports (external):** `node:fs`, `node:path`
- **Imported by:** `scripts/check-standards.test.ts`, `scripts/check-standards.ts`, `scripts/check-visual.ts`

### `src/App.tsx`
- **Layer:** L6 composition-root · **Lines:** 329 · **Fan-out:** 18 · **Fan-in:** 2
- **Imports (internal):** `src/components/AppMainRouter.tsx`, `src/components/DdkEtlDrawer.tsx` *(dyn)*, `src/components/ErrorBoundary.tsx`, `src/components/Header.tsx`, `src/components/ui/ExternalLink.tsx`, `src/components/ui/TermDef.tsx`, `src/context/CivicNavigationContext.tsx`, `src/data/sisterSites.ts`, `src/data/siteName.ts`, `src/hooks/useCivicAppBootstrap.ts`, `src/hooks/useCivicRouter.ts`, `src/types/catalog.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/ddkBridge.ts`, `src/utils/destinationModel.ts`, `src/utils/downloadFile.ts`, `src/utils/precomputedTrails.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/App.test.tsx` *(dyn)*, `src/main.tsx`

### `src/components/about/AboutParts.tsx`
- **Layer:** L5 ui-components · **Lines:** 71 · **Fan-out:** 5 · **Fan-in:** 3
- **Imports (internal):** `src/components/PageToolbar.tsx`, `src/components/ShareButton.tsx`, `src/components/ui/Breadcrumb.tsx`, `src/components/ui/PageContents.tsx`, `src/data/aboutPages.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/about/AiGuideView.tsx`, `src/components/about/MoreHelpView.tsx`, `src/components/AboutView.tsx`

### `src/components/about/AiGuideView.tsx`
- **Layer:** L5 ui-components · **Lines:** 80 · **Fan-out:** 12 · **Fan-in:** 1
- **Imports (internal):** `src/components/about/AboutParts.tsx`, `src/components/ai/AiAppGuide.tsx`, `src/components/ai/AskAiPrompt.tsx`, `src/components/PageToolbar.tsx` *(type)*, `src/components/ui/Card.tsx`, `src/components/ui/CopyButton.tsx`, `src/components/ui/NextQuestions.tsx`, `src/config/siteLinks.ts`, `src/data/aboutPages.ts`, `src/data/siteName.ts`, `src/utils/aiPromptBuilder.ts`, `src/utils/pageNextQuestions.ts`
- **Imported by:** `src/components/AppMainRouter.tsx` *(dyn)*

### `src/components/about/MoreHelpView.tsx`
- **Layer:** L5 ui-components · **Lines:** 39 · **Fan-out:** 9 · **Fan-in:** 1
- **Imports (internal):** `src/components/about/AboutParts.tsx`, `src/components/CustomAnalysisNote.tsx`, `src/components/PageToolbar.tsx` *(type)*, `src/components/SisterSites.tsx`, `src/components/ui/NextQuestions.tsx`, `src/data/aboutPages.ts`, `src/data/siteName.ts`, `src/utils/aiQuestions.ts`, `src/utils/pageNextQuestions.ts`
- **Imported by:** `src/components/AppMainRouter.tsx` *(dyn)*

### `src/components/AboutView.tsx`
- **Layer:** L5 ui-components · **Lines:** 182 · **Fan-out:** 14 · **Fan-in:** 1
- **Imports (internal):** `src/components/about/AboutParts.tsx`, `src/components/ai/AskAiQuestions.tsx`, `src/components/PageToolbar.tsx` *(type)*, `src/components/ui/ExternalLink.tsx`, `src/components/ui/NextQuestions.tsx`, `src/components/ui/TermDef.tsx`, `src/config/siteLinks.ts`, `src/data/aboutPages.ts`, `src/data/siteName.ts`, `src/types/catalog.ts` *(type)*, `src/utils/aiQuestions.ts`, `src/utils/ddkBridge.ts`, `src/utils/formatters.ts`, `src/utils/pageNextQuestions.ts`
- **Imported by:** `src/components/AppMainRouter.tsx` *(dyn)*

### `src/components/ActionDestination.tsx`
- **Layer:** L5 ui-components · **Lines:** 213 · **Fan-out:** 7 · **Fan-in:** 13
- **Imports (internal):** `src/components/ui/ExternalLink.tsx`, `src/components/ui/TermDef.tsx`, `src/components/ui/TitleText.tsx`, `src/context/CivicNavigationContext.tsx`, `src/types/navigation.ts` *(type)*, `src/utils/destinationModel.ts`, `src/utils/officialUrlComposer.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/ActivityRow.tsx`, `src/components/archetype/AgencyHistorySection.tsx`, `src/components/archetype/DossierEmptyNotice.tsx`, `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/archetype/DossierHeader.tsx`, `src/components/archetype/DossierLead.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/blocks/table/DataTableCell.tsx`, `src/components/CivicLink.tsx`, `src/components/home/HomeHeroSection.tsx`, `src/components/pageParts.test.tsx`, `src/components/search/NameAnswerCard.tsx`, `src/components/ui/CellSourceToggle.tsx`

### `src/components/ActivityPageView.tsx`
- **Layer:** L5 ui-components · **Lines:** 199 · **Fan-out:** 13 · **Fan-in:** 1
- **Imports (internal):** `src/components/ActivityRow.tsx`, `src/components/entities/ActivityRadar.tsx`, `src/components/PageToolbar.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Breadcrumb.tsx`, `src/components/ui/NextQuestions.tsx`, `src/components/ui/TermDef.tsx`, `src/data/dashboardDirectory.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/aiQuestions.ts`, `src/utils/homepageFormatting.ts`, `src/utils/pageNextQuestions.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/AppMainRouter.tsx` *(dyn)*

### `src/components/ActivityRow.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 109 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/components/ActivityRow.tsx` *(dyn)*, `src/test/domSetup.ts`, `src/types/entities.ts` *(type)*
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/ActivityRow.tsx`
- **Layer:** L5 ui-components · **Lines:** 202 · **Fan-out:** 9 · **Fan-in:** 2
- **Imports (internal):** `src/components/ActionDestination.tsx`, `src/components/ui/TermDef.tsx`, `src/components/ui/TitleText.tsx`, `src/data/archetypeRegistry.ts`, `src/data/dashboardDirectory.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/displayNormalization.ts`, `src/utils/homepageFormatting.ts`
- **Imported by:** `src/components/ActivityPageView.tsx`, `src/components/ActivityRow.test.tsx` *(dyn)*

### `src/components/ai/AiAppGuide.tsx`
- **Layer:** L5 ui-components · **Lines:** 126 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/components/ui/CopyButton.tsx`, `src/components/ui/ExternalLink.tsx`, `src/config/catalogUrls.ts`, `src/utils/aiPromptBuilder.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/about/AiGuideView.tsx`, `src/components/ai/AskAiDialog.tsx`

### `src/components/ai/AskAiButton.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 63 · **Fan-out:** 7 · **Fan-in:** 0
- **Imports (internal):** `src/components/ai/AskAiButton.tsx`, `src/components/ui/NextQuestions.tsx`, `src/config/catalogUrls.ts`, `src/test/domSetup.ts`, `src/utils/aiPromptBuilder.ts`, `src/utils/aiQuestions.ts`, `src/utils/commentQuestions.ts`
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/ai/AskAiButton.tsx`
- **Layer:** L5 ui-components · **Lines:** 35 · **Fan-out:** 2 · **Fan-in:** 7
- **Imports (internal):** `src/components/ai/AskAiDialog.tsx` *(dyn)*, `src/types/askAi.ts` *(type)*
- **Imports (external):** `react`
- **Imported by:** `src/components/ai/AskAiButton.test.tsx`, `src/components/ai/AskAiQuestions.tsx`, `src/components/archetype/DossierLead.tsx`, `src/components/DashboardsIndexView.tsx`, `src/components/Header.tsx`, `src/components/home/HomeCatalogAccessStrip.tsx`, `src/components/home/HomeHeroSection.tsx`

### `src/components/ai/AskAiDialog.tsx`
- **Layer:** L5 ui-components · **Lines:** 54 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/components/ai/AiAppGuide.tsx`, `src/components/ai/AskAiPrompt.tsx`, `src/components/Modal.tsx`, `src/config/siteLinks.ts`, `src/types/askAi.ts` *(type)*
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/ai/AskAiButton.tsx` *(dyn)*

### `src/components/ai/AskAiPrompt.tsx`
- **Layer:** L5 ui-components · **Lines:** 111 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/components/ui/ChipRow.tsx`, `src/components/ui/CopyButton.tsx`, `src/components/ui/FilterChip.tsx`, `src/types/askAi.ts` *(type)*, `src/utils/aiPromptBuilder.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/about/AiGuideView.tsx`, `src/components/ai/AskAiDialog.tsx`

### `src/components/ai/AskAiQuestions.tsx`
- **Layer:** L5 ui-components · **Lines:** 49 · **Fan-out:** 3 · **Fan-in:** 4
- **Imports (internal):** `src/components/ai/AskAiButton.tsx`, `src/config/siteLinks.ts`, `src/types/askAi.ts` *(type)*
- **Imports (external):** `react`
- **Imported by:** `src/components/AboutView.tsx`, `src/components/home/HomeCatalogAccessStrip.tsx`, `src/components/TopicLensView.tsx`, `src/components/ui/NextQuestions.tsx`

### `src/components/App.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 265 · **Fan-out:** 7 · **Fan-in:** 0
- **Imports (internal):** `src/App.tsx` *(dyn)*, `src/data/dashboardDirectory.ts`, `src/data/sisterSites.ts`, `src/data/siteName.ts`, `src/test/domSetup.ts`, `src/types/navigation.ts` *(type)*, `src/utils/congressCalendar.ts`
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/AppMainRouter.tsx`
- **Layer:** L5 ui-components · **Lines:** 576 · **Fan-out:** 38 · **Fan-in:** 2
- **Imports (internal):** `src/components/about/AiGuideView.tsx` *(dyn)*, `src/components/about/MoreHelpView.tsx` *(dyn)*, `src/components/AboutView.tsx` *(dyn)*, `src/components/ActivityPageView.tsx` *(dyn)*, `src/components/DashboardsIndexView.tsx` *(dyn)*, `src/components/entities/EntitiesExplorerView.tsx` *(dyn)*, `src/components/GlossaryView.tsx` *(dyn)*, `src/components/InsightDashboardView.tsx` *(dyn)*, `src/components/LiveArchetypeView.tsx` *(dyn)*, `src/components/NotFoundView.tsx` *(dyn)*, `src/components/PageToolbar.tsx`, `src/components/records/RecordTypeView.tsx` *(dyn)*, `src/components/report/ReportView.tsx` *(dyn)*, `src/components/SearchHomeView.tsx`, `src/components/SearchResultsView.tsx`, `src/components/SisterSites.tsx`, `src/components/sources/SourceDetailView.tsx` *(dyn)*, `src/components/sources/SourcesIndexView.tsx` *(dyn)*, `src/components/TopicLensView.tsx` *(dyn)*, `src/components/TopicsIndexView.tsx` *(dyn)*, `src/components/ui/AsyncState.tsx`, `src/components/ui/Breadcrumb.tsx`, `src/components/ui/NextQuestions.tsx`, `src/components/ui/RecordHeading.tsx`, `src/data/aboutPages.ts`, `src/data/dashboardCatalog.ts`, `src/data/dashboardDirectory.ts`, `src/data/recordTypeLabels.ts`, `src/data/siteName.ts`, `src/data/sourceRegistry.ts`, `src/hooks/useCivicAppBootstrap.ts` *(type)*, `src/hooks/useCivicRouter.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/aiQuestions.ts`, `src/utils/dashboardNextQuestions.ts`, `src/utils/destinationModel.ts`, `src/utils/sisterLinks.ts`
- **Imports (external):** `react`
- **Imported by:** `src/App.tsx`, `src/hooks/useCivicRouter.test.tsx`

### `src/components/archetype/AgencyHistorySection.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 37 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/components/archetype/AgencyHistorySection.tsx` *(dyn)*, `src/test/domSetup.ts`
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/archetype/AgencyHistorySection.tsx`
- **Layer:** L5 ui-components · **Lines:** 78 · **Fan-out:** 8 · **Fan-in:** 2
- **Imports (internal):** `src/components/ActionDestination.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ExternalLink.tsx`, `src/components/ui/SourceLine.tsx`, `src/types/agencyHistory.ts` *(type)*, `src/utils/agencyChanges.ts`, `src/utils/nameLookup.ts`, `src/utils/recordDates.ts`
- **Imported by:** `src/components/archetype/AgencyHistorySection.test.tsx` *(dyn)*, `src/components/LiveArchetypeView.tsx`

### `src/components/archetype/buildRecordCharts.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 144 · **Fan-out:** 6 · **Fan-in:** 0
- **Imports (internal):** `src/components/archetype/buildRecordCharts.ts`, `src/components/blocks/charts/CardChart.tsx` *(dyn)*, `src/components/search/SearchDirectoryMatchesSection.tsx` *(dyn)*, `src/test/domSetup.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/archetype/buildRecordCharts.ts`
- **Layer:** L5 ui-components · **Lines:** 596 · **Fan-out:** 6 · **Fan-in:** 3
- **Imports (internal):** `src/components/blocks/table/sortTableRows.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/homepageFormatting.ts`, `src/utils/readerText.ts`
- **Imported by:** `src/components/archetype/buildRecordCharts.test.tsx`, `src/components/archetype/RecordCharts.tsx` *(type)*, `src/components/LiveArchetypeView.tsx`

### `src/components/archetype/DossierEmptyNotice.tsx`
- **Layer:** L5 ui-components · **Lines:** 47 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/components/ActionDestination.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ControlRow.tsx`, `src/types/entities.ts` *(type)*
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/LiveArchetypeView.tsx`

### `src/components/archetype/DossierEvidenceTable.tsx`
- **Layer:** L5 ui-components · **Lines:** 325 · **Fan-out:** 19 · **Fan-in:** 3
- **Imports (internal):** `src/components/ActionDestination.tsx`, `src/components/archetype/EvidenceTableControls.tsx`, `src/components/blocks/table/PartialRowsNotice.tsx`, `src/components/blocks/table/sortTableRows.ts`, `src/components/blocks/table/tableDisplay.ts`, `src/components/CivicLink.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/CellSourceToggle.tsx`, `src/components/ui/CollapsedTableCard.tsx`, `src/components/ui/ResponsiveDataTable.tsx`, `src/components/ui/ShowMore.tsx`, `src/components/ui/SourceLine.tsx`, `src/components/ui/TermDef.tsx`, `src/hooks/useMediaQuery.ts`, `src/hooks/useUrlWidgetParams.ts`, `src/types/visualizations.ts` *(type)*, `src/utils/coverageDisplay.ts`, `src/utils/officialRecordLinks.ts`, `src/utils/readerText.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/archetype/MemberVotesSection.tsx`, `src/components/archetype/profileSections.test.tsx` *(dyn)*, `src/components/LiveArchetypeView.tsx`

### `src/components/archetype/DossierHeader.tsx`
- **Layer:** L5 ui-components · **Lines:** 248 · **Fan-out:** 16 · **Fan-in:** 2
- **Imports (internal):** `src/components/ActionDestination.tsx`, `src/components/CivicLink.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ControlRow.tsx`, `src/components/ui/Notice.tsx`, `src/components/ui/RecordHeading.tsx`, `src/components/ui/StaleDataBanner.tsx`, `src/components/ui/TermDef.tsx`, `src/data/archetypeRegistry.ts`, `src/data/recordTypeLabels.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/dataTypeVisuals.ts`, `src/utils/officialRecordLinks.ts`, `src/utils/officialUrlComposer.ts`, `src/utils/readerText.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/archetype/profileSections.test.tsx` *(dyn)*, `src/components/LiveArchetypeView.tsx`

### `src/components/archetype/DossierLead.tsx`
- **Layer:** L5 ui-components · **Lines:** 147 · **Fan-out:** 14 · **Fan-in:** 2
- **Imports (internal):** `src/components/ActionDestination.tsx`, `src/components/ai/AskAiButton.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/ControlRow.tsx`, `src/components/ui/ExternalLink.tsx`, `src/components/ui/TermDef.tsx`, `src/data/siteName.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/atAGlanceSummary.ts`, `src/utils/commentQuestions.ts`, `src/utils/destinationModel.ts`, `src/utils/entities/format.ts`, `src/utils/officialUrlComposer.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/archetype/profileSections.test.tsx` *(dyn)*, `src/components/LiveArchetypeView.tsx`

### `src/components/archetype/DossierLineageAndPaths.tsx`
- **Layer:** L5 ui-components · **Lines:** 68 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `src/components/ui/Card.tsx`, `src/components/ui/TermDef.tsx`, `src/types/entities.ts` *(type)*
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/archetype/profileSections.test.tsx` *(dyn)*, `src/components/LiveArchetypeView.tsx`

### `src/components/archetype/DossierRelationshipGroupRow.tsx`
- **Layer:** L5 ui-components · **Lines:** 334 · **Fan-out:** 9 · **Fan-in:** 1
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/components/ui/ExternalLink.tsx`, `src/components/ui/TermDef.tsx`, `src/components/ui/TitleText.tsx`, `src/types/navigation.ts` *(type)*, `src/utils/displayNormalization.ts`, `src/utils/officialRecordLinks.ts`, `src/utils/officialUrlComposer.ts`, `src/utils/relationshipGrouping.ts` *(type)*
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/archetype/DossierRelationshipsSection.tsx`

### `src/components/archetype/DossierRelationshipsSection.tsx`
- **Layer:** L5 ui-components · **Lines:** 405 · **Fan-out:** 14 · **Fan-in:** 2
- **Imports (internal):** `src/components/archetype/DossierRelationshipGroupRow.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ChipRow.tsx`, `src/components/ui/ControlRow.tsx`, `src/components/ui/FilterChip.tsx`, `src/components/ui/ShowMore.tsx`, `src/hooks/useArchetypeDossier.ts` *(type)*, `src/hooks/useMediaQuery.ts`, `src/types/entities.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/relationshipGrouping.ts` *(type)*
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/archetype/profileSections.test.tsx` *(dyn)*, `src/components/LiveArchetypeView.tsx`

### `src/components/archetype/DossierSources.tsx`
- **Layer:** L5 ui-components · **Lines:** 47 · **Fan-out:** 9 · **Fan-in:** 2
- **Imports (internal):** `src/components/CopyCitation.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/ControlRow.tsx`, `src/components/ui/RecordEvidence.tsx`, `src/types/entities.ts` *(type)*, `src/utils/citation.ts`, `src/utils/dataTypeVisuals.ts`, `src/utils/entities/transport.ts`, `src/utils/formatters.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/archetype/profileSections.test.tsx` *(dyn)*, `src/components/LiveArchetypeView.tsx`

### `src/components/archetype/DossierStatsStrip.tsx`
- **Layer:** L5 ui-components · **Lines:** 83 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/components/blocks/statTileProps.ts`, `src/components/ui/StatGrid.tsx`, `src/components/ui/StatTile.tsx`, `src/types/entities.ts` *(type)*, `src/utils/destinationModel.ts`
- **Imported by:** `src/components/archetype/profileSections.test.tsx` *(dyn)*, `src/components/LiveArchetypeView.tsx`

### `src/components/archetype/EvidenceTableControls.tsx`
- **Layer:** L5 ui-components · **Lines:** 125 · **Fan-out:** 8 · **Fan-in:** 1
- **Imports (internal):** `src/components/blocks/table/PhoneTableTools.tsx`, `src/components/blocks/table/SortSelect.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/ControlRow.tsx`, `src/hooks/useMediaQuery.ts`, `src/types/visualizations.ts` *(type)*, `src/utils/ddkBridge.ts`, `src/utils/downloadFile.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/archetype/DossierEvidenceTable.tsx`

### `src/components/archetype/MemberVotesSection.tsx`
- **Layer:** L5 ui-components · **Lines:** 97 · **Fan-out:** 10 · **Fan-in:** 1
- **Imports (internal):** `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/blocks/charts/SplitBar.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/StatGrid.tsx`, `src/components/ui/StatTile.tsx`, `src/components/ui/TermDef.tsx`, `src/hooks/useLazyResource.ts`, `src/types/entities.ts` *(type)*, `src/utils/multiCatalogClient.ts`
- **Imported by:** `src/components/LiveArchetypeView.tsx`

### `src/components/archetype/MoreConnectionsSection.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 53 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/components/archetype/MoreConnectionsSection.tsx` *(dyn)*, `src/test/domSetup.ts`, `src/utils/entities/connectionFiles.ts` *(type)*
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/archetype/MoreConnectionsSection.tsx`
- **Layer:** L5 ui-components · **Lines:** 70 · **Fan-out:** 8 · **Fan-in:** 2
- **Imports (internal):** `src/components/entities/ConnectionRow.tsx`, `src/components/entities/ListCard.tsx`, `src/components/entities/ListedConnectionRow.tsx`, `src/components/ui/AsyncState.tsx`, `src/data/connectionGroups.ts`, `src/hooks/useLazyResource.ts`, `src/utils/entities/moreConnections.ts`, `src/utils/joinNames.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/archetype/MoreConnectionsSection.test.tsx` *(dyn)*, `src/components/LiveArchetypeView.tsx`

### `src/components/archetype/profileSections.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 396 · **Fan-out:** 13 · **Fan-in:** 0
- **Imports (internal):** `src/components/archetype/DossierEvidenceTable.tsx` *(dyn)*, `src/components/archetype/DossierHeader.tsx` *(dyn)*, `src/components/archetype/DossierLead.tsx` *(dyn)*, `src/components/archetype/DossierLineageAndPaths.tsx` *(dyn)*, `src/components/archetype/DossierRelationshipsSection.tsx` *(dyn)*, `src/components/archetype/DossierSources.tsx` *(dyn)*, `src/components/archetype/DossierStatsStrip.tsx` *(dyn)*, `src/hooks/useUrlWidgetParams.ts` *(dyn)*, `src/test/domSetup.ts`, `src/types/entities.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/relationshipGrouping.ts`
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`, `react`
- **Imported by:** *(none)*

### `src/components/archetype/RecordCharts.tsx`
- **Layer:** L5 ui-components · **Lines:** 63 · **Fan-out:** 7 · **Fan-in:** 1
- **Imports (internal):** `src/components/archetype/buildRecordCharts.ts` *(type)*, `src/components/blocks/charts/BarList.tsx`, `src/components/blocks/charts/ColumnChart.tsx`, `src/components/blocks/charts/SplitBar.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/SourceLine.tsx`, `src/components/ui/TermDef.tsx`
- **Imported by:** `src/components/LiveArchetypeView.tsx`

### `src/components/archetype/RecordPassageSection.tsx`
- **Layer:** L5 ui-components · **Lines:** 38 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/components/ui/Card.tsx`, `src/components/ui/ClampedCell.tsx`, `src/components/ui/ExternalLink.tsx`, `src/components/ui/TermDef.tsx`, `src/types/entities.ts` *(type)*
- **Imported by:** `src/components/LiveArchetypeView.tsx`

### `src/components/archetype/recordVideos.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 62 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/components/archetype/RecordVideosSection.tsx` *(dyn)*, `src/test/domSetup.ts`, `src/types/entities.ts` *(type)*
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/archetype/RecordVideosSection.tsx`
- **Layer:** L5 ui-components · **Lines:** 74 · **Fan-out:** 7 · **Fan-in:** 2
- **Imports (internal):** `src/components/ui/Card.tsx`, `src/components/ui/SectionHeader.tsx`, `src/components/ui/ShowMore.tsx`, `src/components/ui/SourceLine.tsx`, `src/components/ui/TitleText.tsx`, `src/components/ui/VideoPlayer.tsx`, `src/types/entities.ts` *(type)*
- **Imports (external):** `react`
- **Imported by:** `src/components/archetype/recordVideos.test.tsx` *(dyn)*, `src/components/LiveArchetypeView.tsx`

### `src/components/archetype/UnreadSourcesNotice.tsx`
- **Layer:** L5 ui-components · **Lines:** 34 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/components/ui/Button.tsx`, `src/components/ui/Notice.tsx`, `src/data/sourceRegistry.ts`, `src/utils/joinNames.ts`, `src/utils/sourceTableNames.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/LiveArchetypeView.tsx`, `src/components/pageParts.test.tsx`

### `src/components/blocks/CatalogTablesBlock.tsx`
- **Layer:** L5 ui-components · **Lines:** 95 · **Fan-out:** 8 · **Fan-in:** 1
- **Imports (internal):** `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ExternalLink.tsx`, `src/data/sourceRegistry.ts`, `src/types/catalog.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/ddkBridge.ts`, `src/utils/homepageFormatting.ts`
- **Imported by:** `src/components/InsightDashboardView.tsx`

### `src/components/blocks/charts/BarLineComboChart.tsx`
- **Layer:** L5 ui-components · **Lines:** 409 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/components/ui/ChartFrame.tsx`, `src/context/CivicNavigationContext.tsx`, `src/types/visualizations.ts` *(type)*, `src/utils/comparisonChartGeometry.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/ComparisonChartBlock.tsx`

### `src/components/blocks/charts/BarList.tsx`
- **Layer:** L5 ui-components · **Lines:** 52 · **Fan-out:** 2 · **Fan-in:** 3
- **Imports (internal):** `src/components/blocks/charts/SignedBar.tsx`, `src/components/ui/TermDef.tsx`
- **Imported by:** `src/components/archetype/RecordCharts.tsx`, `src/components/blocks/charts/CardChart.tsx`, `src/components/topic/TopicSections.tsx`

### `src/components/blocks/charts/CardChart.tsx`
- **Layer:** L5 ui-components · **Lines:** 68 · **Fan-out:** 2 · **Fan-in:** 3
- **Imports (internal):** `src/components/blocks/charts/BarList.tsx`, `src/types/visualizations.ts` *(type)*
- **Imported by:** `src/components/archetype/buildRecordCharts.test.tsx` *(dyn)*, `src/components/DashboardsIndexView.tsx`, `src/components/home/HomeDashboardCard.tsx`

### `src/components/blocks/charts/ColumnChart.tsx`
- **Layer:** L5 ui-components · **Lines:** 156 · **Fan-out:** 0 · **Fan-in:** 2
- **Imports (internal):** *(none)*
- **Imports (external):** `react`
- **Imported by:** `src/components/archetype/RecordCharts.tsx`, `src/components/topic/TopicSections.tsx`

### `src/components/blocks/charts/GaoBacklogChart.tsx`
- **Layer:** L5 ui-components · **Lines:** 58 · **Fan-out:** 2 · **Fan-in:** 2
- **Imports (internal):** `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*
- **Imported by:** `src/components/blocks/charts/honestCharts.test.tsx` *(dyn)*, `src/components/blocks/ComparisonChartBlock.tsx`

### `src/components/blocks/charts/honestCharts.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 565 · **Fan-out:** 18 · **Fan-in:** 0
- **Imports (internal):** `src/components/blocks/charts/GaoBacklogChart.tsx` *(dyn)*, `src/components/blocks/charts/HorizontalComparisonChart.tsx` *(dyn)*, `src/components/blocks/charts/PolarizationDumbbellChart.tsx` *(dyn)*, `src/components/blocks/ComparisonChartBlock.tsx` *(dyn)*, `src/components/blocks/CourtCoalitionsBlock.tsx` *(dyn)*, `src/components/blocks/DashboardShell.tsx` *(dyn)*, `src/components/blocks/ProportionalBarBlock.tsx` *(dyn)*, `src/components/blocks/RuleTimingBlock.tsx` *(dyn)*, `src/components/blocks/ScorecardListBlock.tsx` *(dyn)*, `src/components/blocks/statTileProps.ts` *(dyn)*, `src/components/blocks/visualizers/BubbleScatterVisual.tsx` *(dyn)*, `src/components/blocks/visualizers/CoverageGridVisual.tsx` *(dyn)*, `src/components/blocks/visualizers/DumbbellVisual.tsx` *(dyn)*, `src/components/blocks/visualizers/StackedSplitVisual.tsx` *(dyn)*, `src/components/ui/Breadcrumb.tsx` *(dyn)*, `src/components/ui/StatTile.tsx` *(dyn)*, `src/test/domSetup.ts`, `src/types/visualizations.ts` *(type)*
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`, `react`
- **Imported by:** *(none)*

### `src/components/blocks/charts/HorizontalComparisonChart.tsx`
- **Layer:** L5 ui-components · **Lines:** 193 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `src/components/blocks/charts/SignedBar.tsx`, `src/components/CivicLink.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/ChartFrame.tsx`, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/charts/honestCharts.test.tsx` *(dyn)*, `src/components/blocks/ComparisonChartBlock.tsx`

### `src/components/blocks/charts/PolarizationDumbbellChart.tsx`
- **Layer:** L5 ui-components · **Lines:** 195 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/components/blocks/charts/ScaleTrack.tsx`, `src/components/CivicLink.tsx`, `src/components/ui/ChartFrame.tsx`, `src/types/visualizations.ts` *(type)*, `src/utils/chartMath.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/blocks/charts/honestCharts.test.tsx` *(dyn)*, `src/components/blocks/ComparisonChartBlock.tsx`

### `src/components/blocks/charts/ScaleTrack.tsx`
- **Layer:** L5 ui-components · **Lines:** 104 · **Fan-out:** 0 · **Fan-in:** 2
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/blocks/charts/PolarizationDumbbellChart.tsx`, `src/components/blocks/visualizers/DumbbellVisual.tsx`

### `src/components/blocks/charts/SignedBar.tsx`
- **Layer:** L5 ui-components · **Lines:** 74 · **Fan-out:** 0 · **Fan-in:** 5
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/blocks/charts/BarList.tsx`, `src/components/blocks/charts/HorizontalComparisonChart.tsx`, `src/components/blocks/ProportionalBarBlock.tsx`, `src/components/blocks/visualizers/RankedBarVisual.tsx`, `src/components/home/HomeTopicsSection.tsx`

### `src/components/blocks/charts/SplitBar.tsx`
- **Layer:** L5 ui-components · **Lines:** 58 · **Fan-out:** 0 · **Fan-in:** 2
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/archetype/MemberVotesSection.tsx`, `src/components/archetype/RecordCharts.tsx`

### `src/components/blocks/charts/StackedCompositionChart.tsx`
- **Layer:** L5 ui-components · **Lines:** 179 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/components/ui/ChartFrame.tsx`, `src/types/visualizations.ts` *(type)*, `src/utils/comparisonChartGeometry.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/ComparisonChartBlock.tsx`

### `src/components/blocks/ComparisonChartBlock.tsx`
- **Layer:** L5 ui-components · **Lines:** 130 · **Fan-out:** 12 · **Fan-in:** 3
- **Imports (internal):** `src/components/blocks/charts/BarLineComboChart.tsx`, `src/components/blocks/charts/GaoBacklogChart.tsx`, `src/components/blocks/charts/HorizontalComparisonChart.tsx`, `src/components/blocks/charts/PolarizationDumbbellChart.tsx`, `src/components/blocks/charts/StackedCompositionChart.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/SectionHeader.tsx`, `src/components/ui/TermDef.tsx`, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/homepageFormatting.ts`
- **Imported by:** `src/components/blocks/charts/honestCharts.test.tsx` *(dyn)*, `src/components/InsightDashboardView.tsx`, `src/components/sources/SourceDetailView.tsx`

### `src/components/blocks/ConnectionTracerBlock.tsx`
- **Layer:** L5 ui-components · **Lines:** 246 · **Fan-out:** 7 · **Fan-in:** 3
- **Imports (internal):** `src/components/blocks/tracer/TracerCorridorsTab.tsx`, `src/components/blocks/tracer/TracerKeystonesTab.tsx`, `src/components/blocks/tracer/TracerPathTab.tsx`, `src/components/entities/StressTestDrawer.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/FilterChip.tsx`, `src/hooks/useConnectionTracer.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/blocks/tracer/tracer.test.tsx` *(dyn)*, `src/components/LiveArchetypeView.tsx`, `src/components/SearchResultsView.tsx` *(dyn)*

### `src/components/blocks/CourtCoalitionsBlock.tsx`
- **Layer:** L5 ui-components · **Lines:** 148 · **Fan-out:** 9 · **Fan-in:** 2
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ControlRow.tsx`, `src/components/ui/ExternalLink.tsx`, `src/components/ui/FilterChip.tsx`, `src/components/ui/SectionHeader.tsx`, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/officialUrlComposer.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/blocks/charts/honestCharts.test.tsx` *(dyn)*, `src/components/InsightDashboardView.tsx`

### `src/components/blocks/DashboardShell.tsx`
- **Layer:** L5 ui-components · **Lines:** 264 · **Fan-out:** 12 · **Fan-in:** 2
- **Imports (internal):** `src/components/blocks/statTileProps.ts`, `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ControlRow.tsx`, `src/components/ui/CoverageNote.tsx`, `src/components/ui/PageContents.tsx`, `src/components/ui/StatGrid.tsx`, `src/components/ui/StatTile.tsx`, `src/components/ui/TermDef.tsx`, `src/data/dashboardCatalog.ts`, `src/types/visualizations.ts` *(type)*, `src/utils/destinationModel.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/charts/honestCharts.test.tsx` *(dyn)*, `src/components/InsightDashboardView.tsx`

### `src/components/blocks/DataTableBlock.tsx`
- **Layer:** L5 ui-components · **Lines:** 305 · **Fan-out:** 19 · **Fan-in:** 3
- **Imports (internal):** `src/components/ActionDestination.tsx`, `src/components/blocks/RecordList.tsx`, `src/components/blocks/table/DataTableCell.tsx`, `src/components/blocks/table/DataTableToolbar.tsx`, `src/components/blocks/table/PartialRowsNotice.tsx`, `src/components/blocks/table/sortTableRows.ts`, `src/components/blocks/table/tableDisplay.ts`, `src/components/blocks/TableVisualizers.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ResponsiveDataTable.tsx`, `src/components/ui/ShowMore.tsx`, `src/components/ui/SourceLine.tsx`, `src/components/ui/TermDef.tsx`, `src/hooks/useMediaQuery.ts`, `src/hooks/useUrlWidgetParams.ts`, `src/types/visualizations.ts` *(type)*, `src/utils/ddkBridge.ts`, `src/utils/downloadFile.ts`, `src/utils/readerText.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/table/dashboardTables.test.tsx` *(dyn)*, `src/components/InsightDashboardView.tsx`, `src/components/TopicLensView.tsx`

### `src/components/blocks/eo/EoDocumentBodySection.tsx`
- **Layer:** L5 ui-components · **Lines:** 249 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ControlRow.tsx`, `src/types/entities.ts` *(type)*, `src/utils/destinationModel.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/eo/eoSections.test.tsx` *(dyn)*, `src/components/blocks/ExecutiveOrderDocumentBlock.tsx`

### `src/components/blocks/eo/EoReferencesSection.tsx`
- **Layer:** L5 ui-components · **Lines:** 227 · **Fan-out:** 9 · **Fan-in:** 2
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ExternalLink.tsx`, `src/components/ui/ShowMore.tsx`, `src/components/ui/StatusBadge.tsx`, `src/types/entities.ts` *(type)*, `src/utils/executiveOrderParser.ts`, `src/utils/officialRecordLinks.ts`, `src/utils/officialUrlComposer.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/ExecutiveOrderDocumentBlock.tsx`, `src/components/ui/ShowMore.test.tsx` *(dyn)*

### `src/components/blocks/eo/eoSections.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 106 · **Fan-out:** 5 · **Fan-in:** 0
- **Imports (internal):** `src/components/blocks/eo/EoDocumentBodySection.tsx` *(dyn)*, `src/components/blocks/ExecutiveOrderDocumentBlock.tsx` *(dyn)*, `src/test/domSetup.ts`, `src/types/entities.ts` *(type)*, `src/utils/executiveOrderParser.ts`
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/blocks/ExecutiveOrderDocumentBlock.tsx`
- **Layer:** L5 ui-components · **Lines:** 50 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/components/blocks/eo/EoDocumentBodySection.tsx`, `src/components/blocks/eo/EoReferencesSection.tsx`, `src/components/ui/Notice.tsx`, `src/types/entities.ts` *(type)*
- **Imported by:** `src/components/blocks/eo/eoSections.test.tsx` *(dyn)*, `src/components/LiveArchetypeView.tsx`

### `src/components/blocks/explorer/ExplorerFilterBar.tsx`
- **Layer:** L5 ui-components · **Lines:** 252 · **Fan-out:** 14 · **Fan-in:** 2
- **Imports (internal):** `src/components/blocks/table/SortSelect.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/ChipRow.tsx`, `src/components/ui/ControlRow.tsx`, `src/components/ui/FilterChip.tsx`, `src/components/ui/StatusBadge.tsx`, `src/hooks/useMediaQuery.ts`, `src/types/entities.ts` *(type)*, `src/utils/coverageDisplay.ts`, `src/utils/destinationModel.ts` *(type)*, `src/utils/downloadFile.ts`, `src/utils/explorerPages.ts` *(type)*, `src/utils/formatters.ts`, `src/utils/userSafeError.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/table/dashboardTables.test.tsx` *(dyn)*, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`

### `src/components/blocks/explorerColumns.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 15 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/components/blocks/UnifiedLiveExplorerBlock.tsx`, `src/types/visualizations.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/blocks/HowWeCountedBlock.tsx`
- **Layer:** L5 ui-components · **Lines:** 65 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/components/ui/Card.tsx`, `src/components/ui/SectionHeader.tsx`, `src/components/ui/TermDef.tsx`, `src/data/sourceRegistry.ts`, `src/types/sources.ts` *(type)*
- **Imported by:** `src/components/InsightDashboardView.tsx`

### `src/components/blocks/ProportionalBarBlock.tsx`
- **Layer:** L5 ui-components · **Lines:** 186 · **Fan-out:** 7 · **Fan-in:** 2
- **Imports (internal):** `src/components/blocks/charts/SignedBar.tsx`, `src/components/CivicLink.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ChartFrame.tsx`, `src/components/ui/TermDef.tsx`, `src/types/visualizations.ts` *(type)*, `src/utils/formatters.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/blocks/charts/honestCharts.test.tsx` *(dyn)*, `src/components/InsightDashboardView.tsx`

### `src/components/blocks/RecordList.tsx`
- **Layer:** L5 ui-components · **Lines:** 64 · **Fan-out:** 2 · **Fan-in:** 1
- **Imports (internal):** `src/components/ui/ClampedCell.tsx`, `src/components/ui/TermDef.tsx`
- **Imports (external):** `react`
- **Imported by:** `src/components/blocks/DataTableBlock.tsx`

### `src/components/blocks/RuleTimingBlock.tsx`
- **Layer:** L5 ui-components · **Lines:** 195 · **Fan-out:** 10 · **Fan-in:** 2
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ControlRow.tsx`, `src/components/ui/ExternalLink.tsx`, `src/components/ui/FilterChip.tsx`, `src/components/ui/SectionHeader.tsx`, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/officialRecordLinks.ts`, `src/utils/officialUrlComposer.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/blocks/charts/honestCharts.test.tsx` *(dyn)*, `src/components/InsightDashboardView.tsx`

### `src/components/blocks/ScorecardListBlock.tsx`
- **Layer:** L5 ui-components · **Lines:** 94 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/TermDef.tsx`, `src/types/visualizations.ts` *(type)*
- **Imported by:** `src/components/blocks/charts/honestCharts.test.tsx` *(dyn)*, `src/components/InsightDashboardView.tsx`

### `src/components/blocks/statTileProps.ts`
- **Layer:** L5 ui-components · **Lines:** 41 · **Fan-out:** 2 · **Fan-in:** 4
- **Imports (internal):** `src/types/visualizations.ts` *(type)*, `src/utils/homepageFormatting.ts`
- **Imported by:** `src/components/archetype/DossierStatsStrip.tsx`, `src/components/blocks/charts/honestCharts.test.tsx` *(dyn)*, `src/components/blocks/DashboardShell.tsx`, `src/components/entities/EntityProfile.tsx`

### `src/components/blocks/table/dashboardTables.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 345 · **Fan-out:** 9 · **Fan-in:** 0
- **Imports (internal):** `src/components/blocks/DataTableBlock.tsx` *(dyn)*, `src/components/blocks/explorer/ExplorerFilterBar.tsx` *(dyn)*, `src/components/blocks/table/sortTableRows.ts`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx` *(dyn)*, `src/test/domSetup.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/destinationModel.ts` *(type)*, `src/utils/explorerPages.ts` *(type)*
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/blocks/table/DataTableCell.tsx`
- **Layer:** L5 ui-components · **Lines:** 84 · **Fan-out:** 7 · **Fan-in:** 2
- **Imports (internal):** `src/components/ActionDestination.tsx`, `src/components/blocks/table/tableDisplay.ts`, `src/components/CivicLink.tsx`, `src/components/ui/CellSourceToggle.tsx`, `src/components/ui/TermDef.tsx`, `src/types/visualizations.ts` *(type)*, `src/utils/officialRecordLinks.ts`
- **Imported by:** `src/components/blocks/DataTableBlock.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`

### `src/components/blocks/table/DataTableToolbar.tsx`
- **Layer:** L5 ui-components · **Lines:** 173 · **Fan-out:** 8 · **Fan-in:** 1
- **Imports (internal):** `src/components/blocks/table/PhoneTableTools.tsx`, `src/components/blocks/table/SortSelect.tsx`, `src/components/blocks/table/tableDisplay.ts`, `src/components/ui/Button.tsx`, `src/components/ui/ControlRow.tsx`, `src/hooks/useMediaQuery.ts`, `src/types/visualizations.ts` *(type)*, `src/utils/coverageDisplay.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/blocks/DataTableBlock.tsx`

### `src/components/blocks/table/PartialRowsNotice.tsx`
- **Layer:** L5 ui-components · **Lines:** 13 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `src/components/ui/AsyncState.tsx`, `src/types/visualizations.ts` *(type)*, `src/utils/coverageDisplay.ts`
- **Imported by:** `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/blocks/DataTableBlock.tsx`

### `src/components/blocks/table/PhoneTableTools.tsx`
- **Layer:** L5 ui-components · **Lines:** 31 · **Fan-out:** 2 · **Fan-in:** 2
- **Imports (internal):** `src/components/ui/Button.tsx`, `src/hooks/useMediaQuery.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/archetype/EvidenceTableControls.tsx`, `src/components/blocks/table/DataTableToolbar.tsx`

### `src/components/blocks/table/SortSelect.tsx`
- **Layer:** L5 ui-components · **Lines:** 45 · **Fan-out:** 2 · **Fan-in:** 3
- **Imports (internal):** `src/components/ui/ControlRow.tsx`, `src/types/visualizations.ts` *(type)*
- **Imported by:** `src/components/archetype/EvidenceTableControls.tsx`, `src/components/blocks/explorer/ExplorerFilterBar.tsx`, `src/components/blocks/table/DataTableToolbar.tsx`

### `src/components/blocks/table/sortTableRows.ts`
- **Layer:** L5 ui-components · **Lines:** 88 · **Fan-out:** 1 · **Fan-in:** 4
- **Imports (internal):** `src/types/visualizations.ts` *(type)*
- **Imported by:** `src/components/archetype/buildRecordCharts.ts`, `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/blocks/table/dashboardTables.test.tsx`

### `src/components/blocks/table/tableDisplay.ts`
- **Layer:** L5 ui-components · **Lines:** 30 · **Fan-out:** 2 · **Fan-in:** 5
- **Imports (internal):** `src/types/visualizations.ts` *(type)*, `src/utils/readerText.ts`
- **Imported by:** `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/blocks/table/DataTableCell.tsx`, `src/components/blocks/table/DataTableToolbar.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`

### `src/components/blocks/TableVisualizers.tsx`
- **Layer:** L5 ui-components · **Lines:** 82 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `src/components/blocks/visualizers/BubbleScatterVisual.tsx`, `src/components/blocks/visualizers/CoverageGridVisual.tsx`, `src/components/blocks/visualizers/DumbbellVisual.tsx`, `src/components/blocks/visualizers/RankedBarVisual.tsx`, `src/components/blocks/visualizers/StackedSplitVisual.tsx`, `src/types/visualizations.ts` *(type)*
- **Imported by:** `src/components/blocks/DataTableBlock.tsx`

### `src/components/blocks/TakeawaysBlock.tsx`
- **Layer:** L5 ui-components · **Lines:** 21 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/components/ui/Card.tsx`, `src/components/ui/SectionHeader.tsx`, `src/components/ui/TermDef.tsx`
- **Imported by:** `src/components/InsightDashboardView.tsx`

### `src/components/blocks/tracer/ConnectorCountBar.tsx`
- **Layer:** L5 ui-components · **Lines:** 22 · **Fan-out:** 0 · **Fan-in:** 2
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/blocks/tracer/TracerCorridorCard.tsx`, `src/components/blocks/tracer/TracerSharedConnectorCard.tsx`

### `src/components/blocks/tracer/tracer.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 393 · **Fan-out:** 11 · **Fan-in:** 0
- **Imports (internal):** `src/components/blocks/ConnectionTracerBlock.tsx` *(dyn)*, `src/components/blocks/tracer/TracerCorridorsTab.tsx` *(dyn)*, `src/components/blocks/tracer/TracerNodeAutocomplete.tsx` *(dyn)*, `src/components/blocks/tracer/TracerNodeLink.tsx`, `src/components/blocks/tracer/TracerPathTab.tsx` *(dyn)*, `src/config/catalogUrls.ts`, `src/test/domSetup.ts`, `src/types/graph.ts` *(type)*, `src/types/spicyEntities.ts` *(type)*, `src/utils/corridorGrouping.ts` *(type)*, `src/utils/entities/ddkGraphClient.ts`
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`, `react`
- **Imported by:** *(none)*

### `src/components/blocks/tracer/TracerCorridorCard.tsx`
- **Layer:** L5 ui-components · **Lines:** 180 · **Fan-out:** 9 · **Fan-in:** 1
- **Imports (internal):** `src/components/blocks/tracer/ConnectorCountBar.tsx`, `src/components/blocks/tracer/TracerNodeLink.tsx`, `src/components/blocks/tracer/TracerSharedConnectorCard.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/StatusBadge.tsx`, `src/hooks/useConnectionTracer.ts`, `src/utils/corridorGrouping.ts` *(type)*, `src/utils/displayNormalization.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/blocks/tracer/TracerCorridorsTab.tsx`

### `src/components/blocks/tracer/TracerCorridorsTab.tsx`
- **Layer:** L5 ui-components · **Lines:** 178 · **Fan-out:** 7 · **Fan-in:** 2
- **Imports (internal):** `src/components/blocks/tracer/TracerCorridorCard.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/FilterChip.tsx`, `src/components/ui/ShowMore.tsx`, `src/types/graph.ts` *(type)*, `src/utils/corridorGrouping.ts` *(type)*
- **Imports (external):** `react`
- **Imported by:** `src/components/blocks/ConnectionTracerBlock.tsx`, `src/components/blocks/tracer/tracer.test.tsx` *(dyn)*

### `src/components/blocks/tracer/TracerKeystonesTab.tsx`
- **Layer:** L5 ui-components · **Lines:** 137 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/components/blocks/tracer/TracerNodeLink.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/StatusBadge.tsx`, `src/types/graph.ts` *(type)*
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/blocks/ConnectionTracerBlock.tsx`

### `src/components/blocks/tracer/TracerNodeAutocomplete.tsx`
- **Layer:** L5 ui-components · **Lines:** 118 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/components/blocks/tracer/TracerNodeLink.tsx`, `src/components/ui/SuggestionBox.tsx`, `src/types/graph.ts` *(type)*, `src/utils/multiCatalogClient.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/tracer/tracer.test.tsx` *(dyn)*, `src/components/blocks/tracer/TracerPathTab.tsx`

### `src/components/blocks/tracer/TracerNodeLink.tsx`
- **Layer:** L5 ui-components · **Lines:** 46 · **Fan-out:** 3 · **Fan-in:** 6
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/hooks/useConnectionTracer.ts`, `src/types/navigation.ts` *(type)*
- **Imported by:** `src/components/blocks/tracer/tracer.test.tsx`, `src/components/blocks/tracer/TracerCorridorCard.tsx`, `src/components/blocks/tracer/TracerKeystonesTab.tsx`, `src/components/blocks/tracer/TracerNodeAutocomplete.tsx`, `src/components/blocks/tracer/TracerPathTab.tsx`, `src/components/blocks/tracer/TracerSharedConnectorCard.tsx`

### `src/components/blocks/tracer/TracerPathTab.tsx`
- **Layer:** L5 ui-components · **Lines:** 345 · **Fan-out:** 12 · **Fan-in:** 2
- **Imports (internal):** `src/components/blocks/tracer/TracerNodeAutocomplete.tsx`, `src/components/blocks/tracer/TracerNodeLink.tsx`, `src/components/entities/PathControls.tsx`, `src/components/entities/ReceiptChain.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ControlRow.tsx`, `src/types/graph.ts` *(type)*, `src/utils/formatters.ts`, `src/utils/graphKernel.ts`, `src/utils/multiCatalogClient.ts` *(type)*
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/ConnectionTracerBlock.tsx`, `src/components/blocks/tracer/tracer.test.tsx` *(dyn)*

### `src/components/blocks/tracer/TracerSharedConnectorCard.tsx`
- **Layer:** L5 ui-components · **Lines:** 204 · **Fan-out:** 8 · **Fan-in:** 1
- **Imports (internal):** `src/components/blocks/tracer/ConnectorCountBar.tsx`, `src/components/blocks/tracer/TracerNodeLink.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/StatusBadge.tsx`, `src/hooks/useConnectionTracer.ts`, `src/utils/corridorGrouping.ts`, `src/utils/displayNormalization.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/tracer/TracerCorridorCard.tsx`

### `src/components/blocks/UnifiedLiveExplorerBlock.tsx`
- **Layer:** L5 ui-components · **Lines:** 237 · **Fan-out:** 16 · **Fan-in:** 3
- **Imports (internal):** `src/components/blocks/explorer/ExplorerFilterBar.tsx`, `src/components/blocks/table/DataTableCell.tsx`, `src/components/blocks/table/tableDisplay.ts`, `src/components/entities/ProviderOwnershipTree.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ControlRow.tsx`, `src/components/ui/ResponsiveDataTable.tsx`, `src/components/ui/TermDef.tsx`, `src/hooks/useLiveExplorer.ts`, `src/hooks/useMediaQuery.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/destinationModel.ts` *(type)*, `src/utils/homepageFormatting.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/explorerColumns.test.tsx`, `src/components/blocks/table/dashboardTables.test.tsx` *(dyn)*, `src/components/InsightDashboardView.tsx`

### `src/components/blocks/visualizers/BubbleScatterVisual.tsx`
- **Layer:** L5 ui-components · **Lines:** 401 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/components/ui/ChartFrame.tsx`, `src/types/visualizations.ts` *(type)*, `src/utils/tableVisualizerGeometry.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/blocks/charts/honestCharts.test.tsx` *(dyn)*, `src/components/blocks/TableVisualizers.tsx`

### `src/components/blocks/visualizers/CoverageGridVisual.tsx`
- **Layer:** L5 ui-components · **Lines:** 68 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/components/ui/Card.tsx`, `src/types/visualizations.ts` *(type)*
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/blocks/charts/honestCharts.test.tsx` *(dyn)*, `src/components/blocks/TableVisualizers.tsx`

### `src/components/blocks/visualizers/DumbbellVisual.tsx`
- **Layer:** L5 ui-components · **Lines:** 228 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `src/components/blocks/charts/ScaleTrack.tsx`, `src/components/CivicLink.tsx`, `src/components/ui/ChartFrame.tsx`, `src/components/ui/TitleText.tsx`, `src/types/visualizations.ts` *(type)*, `src/utils/chartMath.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/charts/honestCharts.test.tsx` *(dyn)*, `src/components/blocks/TableVisualizers.tsx`

### `src/components/blocks/visualizers/RankedBarVisual.tsx`
- **Layer:** L5 ui-components · **Lines:** 164 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/components/blocks/charts/SignedBar.tsx`, `src/components/CivicLink.tsx`, `src/components/ui/ChartFrame.tsx`, `src/components/ui/TitleText.tsx`, `src/types/visualizations.ts` *(type)*
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/TableVisualizers.tsx`

### `src/components/blocks/visualizers/StackedSplitVisual.tsx`
- **Layer:** L5 ui-components · **Lines:** 229 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/components/CivicLink.tsx`, `src/components/ui/ChartFrame.tsx`, `src/components/ui/TitleText.tsx`, `src/types/visualizations.ts` *(type)*
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/charts/honestCharts.test.tsx` *(dyn)*, `src/components/blocks/TableVisualizers.tsx`

### `src/components/CivicLink.tsx`
- **Layer:** L5 ui-components · **Lines:** 62 · **Fan-out:** 3 · **Fan-in:** 19
- **Imports (internal):** `src/components/ActionDestination.tsx`, `src/types/navigation.ts` *(type)*, `src/utils/entityLinkResolver.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/archetype/DossierHeader.tsx`, `src/components/archetype/DossierRelationshipGroupRow.tsx`, `src/components/blocks/charts/HorizontalComparisonChart.tsx`, `src/components/blocks/charts/PolarizationDumbbellChart.tsx`, `src/components/blocks/charts/StackedCompositionChart.tsx`, `src/components/blocks/CourtCoalitionsBlock.tsx`, `src/components/blocks/eo/EoReferencesSection.tsx`, `src/components/blocks/ProportionalBarBlock.tsx`, `src/components/blocks/RuleTimingBlock.tsx`, `src/components/blocks/ScorecardListBlock.tsx`, `src/components/blocks/table/DataTableCell.tsx`, `src/components/blocks/tracer/TracerNodeLink.tsx`, `src/components/blocks/visualizers/BubbleScatterVisual.tsx`, `src/components/blocks/visualizers/CoverageGridVisual.tsx`, `src/components/blocks/visualizers/DumbbellVisual.tsx`, `src/components/blocks/visualizers/RankedBarVisual.tsx`, `src/components/blocks/visualizers/StackedSplitVisual.tsx`, `src/components/topic/TopicSections.tsx`

### `src/components/CopyCitation.tsx`
- **Layer:** L5 ui-components · **Lines:** 27 · **Fan-out:** 3 · **Fan-in:** 4
- **Imports (internal):** `src/components/ui/CopyButton.tsx`, `src/components/VerifyAndCiteDrawer.tsx`, `src/utils/citation.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/archetype/DossierSources.tsx`, `src/components/entities/EntitiesExplorerView.tsx`, `src/components/InsightDashboardView.tsx`, `src/components/sources/SourceDetailView.tsx`

### `src/components/CustomAnalysisNote.tsx`
- **Layer:** L5 ui-components · **Lines:** 16 · **Fan-out:** 2 · **Fan-in:** 3
- **Imports (internal):** `src/components/ui/ExternalLink.tsx`, `src/data/siteName.ts`
- **Imported by:** `src/components/about/MoreHelpView.tsx`, `src/components/DashboardsIndexView.tsx`, `src/components/home/HomeCatalogAccessStrip.tsx`

### `src/components/DashboardsIndexView.tsx`
- **Layer:** L5 ui-components · **Lines:** 172 · **Fan-out:** 16 · **Fan-in:** 1
- **Imports (internal):** `src/components/ai/AskAiButton.tsx`, `src/components/blocks/charts/CardChart.tsx`, `src/components/CustomAnalysisNote.tsx`, `src/components/PageToolbar.tsx`, `src/components/ui/Breadcrumb.tsx`, `src/components/ui/CoverageNote.tsx`, `src/components/ui/NextQuestions.tsx`, `src/components/ui/PageContents.tsx`, `src/components/ui/TermDef.tsx`, `src/data/dashboardCatalog.ts`, `src/hooks/useCivicRouter.ts`, `src/types/catalog.ts` *(type)*, `src/utils/aiQuestions.ts`, `src/utils/destinationModel.ts`, `src/utils/formatters.ts`, `src/utils/pageNextQuestions.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/AppMainRouter.tsx` *(dyn)*

### `src/components/DdkEtlDrawer.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 131 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/components/DdkEtlDrawer.tsx` *(dyn)*, `src/test/domSetup.ts`
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/DdkEtlDrawer.tsx`
- **Layer:** L5 ui-components · **Lines:** 228 · **Fan-out:** 12 · **Fan-in:** 2
- **Imports (internal):** `src/components/drawer/DrawerCatalogLinksBar.tsx`, `src/components/drawer/DrawerOutputPanel.tsx`, `src/components/drawer/DrawerTablesAndJoinsPanel.tsx`, `src/components/drawer/DrawerTrailsPanel.tsx`, `src/components/Modal.tsx`, `src/components/ui/ExternalLink.tsx`, `src/components/ui/FilterChip.tsx`, `src/components/ui/TitleText.tsx`, `src/hooks/useDdkDrawerState.ts`, `src/types/catalog.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/ddkBridge.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `src/App.tsx` *(dyn)*, `src/components/DdkEtlDrawer.test.tsx` *(dyn)*

### `src/components/drawer/DrawerCatalogLinksBar.tsx`
- **Layer:** L5 ui-components · **Lines:** 85 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/components/ui/Button.tsx`, `src/components/ui/ControlRow.tsx`, `src/components/ui/ExternalLink.tsx`, `src/types/catalog.ts` *(type)*, `src/utils/drawerSnippetBuilder.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/DdkEtlDrawer.tsx`

### `src/components/drawer/DrawerOutputPanel.tsx`
- **Layer:** L5 ui-components · **Lines:** 298 · **Fan-out:** 10 · **Fan-in:** 2
- **Imports (internal):** `src/components/ui/AsyncState.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/CopyButton.tsx`, `src/components/ui/FilterChip.tsx`, `src/hooks/useDdkDrawerState.ts` *(type)*, `src/types/catalog.ts` *(type)*, `src/utils/displayNormalization.ts`, `src/utils/downloadFile.ts`, `src/utils/drawerSnippetBuilder.ts`, `src/utils/homepageFormatting.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/DdkEtlDrawer.tsx`, `src/components/drawer/drawerPanels.test.tsx`

### `src/components/drawer/drawerPanels.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 118 · **Fan-out:** 4 · **Fan-in:** 0
- **Imports (internal):** `src/components/drawer/DrawerOutputPanel.tsx`, `src/components/drawer/DrawerTablesAndJoinsPanel.tsx`, `src/test/domSetup.ts`, `src/utils/drawerSnippetBuilder.ts` *(type)*
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/drawer/DrawerTablesAndJoinsPanel.tsx`
- **Layer:** L5 ui-components · **Lines:** 186 · **Fan-out:** 8 · **Fan-in:** 2
- **Imports (internal):** `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/FilterChip.tsx`, `src/types/catalog.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/drawerSnippetBuilder.ts`, `src/utils/formatters.ts`, `src/utils/homepageFormatting.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/DdkEtlDrawer.tsx`, `src/components/drawer/drawerPanels.test.tsx`

### `src/components/drawer/DrawerTrailsPanel.tsx`
- **Layer:** L5 ui-components · **Lines:** 164 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/FilterChip.tsx`, `src/types/catalog.ts` *(type)*, `src/utils/drawerSnippetBuilder.ts`, `src/utils/homepageFormatting.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/DdkEtlDrawer.tsx`

### `src/components/entities/ActivityRadar.tsx`
- **Layer:** L5 ui-components · **Lines:** 70 · **Fan-out:** 7 · **Fan-in:** 2
- **Imports (internal):** `src/components/entities/StressTestDrawer.tsx`, `src/components/ui/RecordEvidence.tsx`, `src/components/VerifyAndCiteDrawer.tsx`, `src/types/entities.ts` *(type)*, `src/types/recordEvidence.ts` *(type)*, `src/utils/entities/format.ts`, `src/utils/entities/publicRecords.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/ActivityPageView.tsx`, `src/components/entities/RecordEvidence.test.tsx`

### `src/components/entities/ConnectionRow.tsx`
- **Layer:** L5 ui-components · **Lines:** 83 · **Fan-out:** 7 · **Fan-in:** 6
- **Imports (internal):** `src/components/entities/EntityLink.tsx`, `src/components/entities/EvidenceReceiptList.tsx`, `src/components/entities/MetaLine.tsx`, `src/components/ui/StatusBadge.tsx`, `src/components/ui/TermDef.tsx`, `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/format.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/archetype/MoreConnectionsSection.tsx`, `src/components/entities/EgoNetworkPanel.tsx`, `src/components/entities/EntityProfile.tsx`, `src/components/entities/ListedConnectionRow.tsx`, `src/components/entities/PowerDiffView.tsx`, `src/components/entities/ReceiptChain.tsx`

### `src/components/entities/DerivedControllerCard.tsx`
- **Layer:** L5 ui-components · **Lines:** 104 · **Fan-out:** 10 · **Fan-in:** 1
- **Imports (internal):** `src/components/entities/EntityLink.tsx`, `src/components/entities/EvidenceReceiptList.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/SectionHeader.tsx`, `src/components/ui/StatusBadge.tsx`, `src/components/ui/TermDef.tsx`, `src/data/spicyEntitiesMeta.ts`, `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/format.ts`, `src/utils/joinNames.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/entities/EntityProfile.tsx`

### `src/components/entities/EgoNetworkPanel.tsx`
- **Layer:** L5 ui-components · **Lines:** 337 · **Fan-out:** 13 · **Fan-in:** 2
- **Imports (internal):** `src/components/entities/ConnectionRow.tsx`, `src/components/entities/EntityLink.tsx`, `src/components/entities/ListCard.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/ChipRow.tsx`, `src/components/ui/FilterChip.tsx`, `src/components/ui/Notice.tsx`, `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/format.ts`, `src/utils/entities/graphSession.ts`, `src/utils/entities/workerBridge.ts`, `src/utils/joinNames.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/entities/EntityProfile.tsx`, `src/utils/spicyEntitiesClient.test.ts`

### `src/components/entities/EntitiesExplorerView.tsx`
- **Layer:** L5 ui-components · **Lines:** 288 · **Fan-out:** 19 · **Fan-in:** 1
- **Imports (internal):** `src/components/CopyCitation.tsx`, `src/components/entities/EntityDossierView.tsx`, `src/components/entities/PowerDiffView.tsx`, `src/components/entities/SixDegreesView.tsx`, `src/components/PageToolbar.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Breadcrumb.tsx`, `src/components/ui/ControlRow.tsx`, `src/components/ui/NextQuestions.tsx`, `src/config/catalogUrls.ts`, `src/data/siteName.ts`, `src/types/spicyEntities.ts` *(type)*, `src/utils/aiQuestions.ts`, `src/utils/entities/connectionFiles.ts`, `src/utils/entities/format.ts`, `src/utils/entities/manifest.ts`, `src/utils/joinNames.ts`, `src/utils/pageNextQuestions.ts`, `src/utils/recordDates.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/AppMainRouter.tsx` *(dyn)*

### `src/components/entities/EntityDossierView.tsx`
- **Layer:** L5 ui-components · **Lines:** 265 · **Fan-out:** 14 · **Fan-in:** 2
- **Imports (internal):** `src/components/entities/EntityLink.tsx`, `src/components/entities/EntityNameBox.tsx`, `src/components/entities/EntityProfile.tsx`, `src/components/entities/EntityProfileHeader.tsx` *(type)*, `src/components/ui/AsyncState.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/RecordHeading.tsx`, `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/connectionFiles.ts`, `src/utils/entities/dossier.ts`, `src/utils/entities/format.ts`, `src/utils/entities/transport.ts`, `src/utils/joinNames.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/entities/EntitiesExplorerView.tsx`, `src/utils/spicyEntitiesClient.test.ts`

### `src/components/entities/EntityLink.tsx`
- **Layer:** L5 ui-components · **Lines:** 51 · **Fan-out:** 3 · **Fan-in:** 9
- **Imports (internal):** `src/utils/entities/connectionFiles.ts`, `src/utils/entities/format.ts`, `src/utils/entities/transport.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/entities/ConnectionRow.tsx`, `src/components/entities/DerivedControllerCard.tsx`, `src/components/entities/EgoNetworkPanel.tsx`, `src/components/entities/EntityDossierView.tsx`, `src/components/entities/EntityProfile.tsx`, `src/components/entities/PowerDiffView.tsx`, `src/components/entities/ProviderOwnershipTree.tsx`, `src/components/entities/ReceiptChain.tsx`, `src/components/entities/SixDegreesView.tsx`

### `src/components/entities/EntityNameBox.tsx`
- **Layer:** L5 ui-components · **Lines:** 82 · **Fan-out:** 6 · **Fan-in:** 3
- **Imports (internal):** `src/components/entities/useEntitySearch.ts`, `src/components/ui/SuggestionBox.tsx`, `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/format.ts`, `src/utils/entities/publicRecords.ts`, `src/utils/joinNames.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/entities/EntityDossierView.tsx`, `src/components/entities/EntityProfileHeader.tsx`, `src/components/entities/SixDegreesView.tsx`

### `src/components/entities/EntityProfile.tsx`
- **Layer:** L5 ui-components · **Lines:** 378 · **Fan-out:** 28 · **Fan-in:** 3
- **Imports (internal):** `src/components/blocks/statTileProps.ts`, `src/components/entities/ConnectionRow.tsx`, `src/components/entities/DerivedControllerCard.tsx`, `src/components/entities/EgoNetworkPanel.tsx`, `src/components/entities/EntityLink.tsx`, `src/components/entities/EntityProfileHeader.tsx`, `src/components/entities/EvidenceReceiptList.tsx`, `src/components/entities/ListCard.tsx`, `src/components/entities/ListedConnectionRow.tsx`, `src/components/entities/MetaLine.tsx`, `src/components/ui/ChipRow.tsx`, `src/components/ui/FilterChip.tsx`, `src/components/ui/Notice.tsx`, `src/components/ui/PageContents.tsx`, `src/components/ui/RecordEvidence.tsx`, `src/components/ui/StatGrid.tsx`, `src/components/ui/StatTile.tsx`, `src/components/VerifyAndCiteDrawer.tsx`, `src/data/connectionGroups.ts`, `src/types/spicyEntities.ts` *(type)*, `src/utils/destinationModel.ts`, `src/utils/entities/dossier.ts`, `src/utils/entities/dossierHelpers.ts`, `src/utils/entities/format.ts`, `src/utils/entities/publicRecords.ts`, `src/utils/formatters.ts`, `src/utils/joinNames.ts`, `src/utils/recordDates.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/entities/EntityDossierView.tsx`, `src/components/entities/RecordEvidence.test.tsx`, `src/utils/spicyEntitiesClient.test.ts`

### `src/components/entities/EntityProfileHeader.tsx`
- **Layer:** L5 ui-components · **Lines:** 291 · **Fan-out:** 12 · **Fan-in:** 2
- **Imports (internal):** `src/components/entities/EntityNameBox.tsx`, `src/components/entities/useLoadOnOpen.ts`, `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/RecordHeading.tsx`, `src/components/ui/ShowMore.tsx`, `src/components/ui/StatusBadge.tsx`, `src/components/ui/TermDef.tsx`, `src/data/spicyEntitiesMeta.ts`, `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/format.ts`, `src/utils/joinNames.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/entities/EntityDossierView.tsx` *(type)*, `src/components/entities/EntityProfile.tsx`

### `src/components/entities/EvidenceReceiptList.tsx`
- **Layer:** L5 ui-components · **Lines:** 161 · **Fan-out:** 7 · **Fan-in:** 6
- **Imports (internal):** `src/components/entities/MetaLine.tsx`, `src/components/entities/useLoadOnOpen.ts`, `src/components/ui/CopyButton.tsx`, `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/format.ts`, `src/utils/entities/transport.ts`, `src/utils/joinNames.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/entities/ConnectionRow.tsx`, `src/components/entities/DerivedControllerCard.tsx`, `src/components/entities/EntityProfile.tsx`, `src/components/entities/PowerDiffView.test.tsx`, `src/components/entities/PowerDiffView.tsx`, `src/utils/spicyEntitiesClient.test.ts`

### `src/components/entities/ListCard.tsx`
- **Layer:** L5 ui-components · **Lines:** 77 · **Fan-out:** 4 · **Fan-in:** 4
- **Imports (internal):** `src/components/ui/Card.tsx`, `src/components/ui/SectionHeader.tsx`, `src/components/ui/ShowMore.tsx`, `src/hooks/useMediaQuery.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/archetype/MoreConnectionsSection.tsx`, `src/components/entities/EgoNetworkPanel.tsx`, `src/components/entities/EntityProfile.tsx`, `src/components/entities/PowerDiffView.tsx`

### `src/components/entities/ListedConnectionRow.tsx`
- **Layer:** L5 ui-components · **Lines:** 55 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `src/components/entities/ConnectionRow.tsx`, `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/format.ts`
- **Imported by:** `src/components/archetype/MoreConnectionsSection.tsx`, `src/components/entities/EntityProfile.tsx`

### `src/components/entities/MetaLine.tsx`
- **Layer:** L5 ui-components · **Lines:** 13 · **Fan-out:** 1 · **Fan-in:** 4
- **Imports (internal):** `src/components/ui/TermDef.tsx`
- **Imported by:** `src/components/entities/ConnectionRow.tsx`, `src/components/entities/EntityProfile.tsx`, `src/components/entities/EvidenceReceiptList.tsx`, `src/components/entities/PowerDiffView.tsx`

### `src/components/entities/PathControls.tsx`
- **Layer:** L5 ui-components · **Lines:** 28 · **Fan-out:** 1 · **Fan-in:** 2
- **Imports (internal):** `src/components/ui/ControlRow.tsx`
- **Imported by:** `src/components/blocks/tracer/TracerPathTab.tsx`, `src/components/entities/SixDegreesView.tsx`

### `src/components/entities/PowerDiffView.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 172 · **Fan-out:** 5 · **Fan-in:** 0
- **Imports (internal):** `src/components/entities/EvidenceReceiptList.tsx`, `src/components/entities/PowerDiffView.tsx`, `src/config/catalogUrls.ts`, `src/test/domSetup.ts`, `src/types/spicyEntities.ts` *(type)*
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:crypto`, `node:test`
- **Imported by:** *(none)*

### `src/components/entities/PowerDiffView.tsx`
- **Layer:** L5 ui-components · **Lines:** 560 · **Fan-out:** 24 · **Fan-in:** 3
- **Imports (internal):** `src/components/entities/ConnectionRow.tsx`, `src/components/entities/EntityLink.tsx`, `src/components/entities/EvidenceReceiptList.tsx`, `src/components/entities/ListCard.tsx`, `src/components/entities/MetaLine.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/ControlRow.tsx`, `src/components/ui/CopyButton.tsx`, `src/components/ui/FilterChip.tsx`, `src/components/ui/Notice.tsx`, `src/components/ui/RecordEvidence.tsx`, `src/components/ui/SectionHeader.tsx`, `src/components/ui/StatGrid.tsx`, `src/components/ui/StatTile.tsx`, `src/components/ui/StatusBadge.tsx`, `src/components/ui/TermDef.tsx`, `src/config/catalogUrls.ts`, `src/data/connectionGroups.ts`, `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/format.ts`, `src/utils/entities/powerDiff.ts`, `src/utils/entities/publicRecords.ts`, `src/utils/joinNames.ts`, `src/utils/recordDates.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/entities/EntitiesExplorerView.tsx`, `src/components/entities/PowerDiffView.test.tsx`, `src/utils/spicyEntitiesClient.test.ts`

### `src/components/entities/ProviderOwnershipTree.tsx`
- **Layer:** L5 ui-components · **Lines:** 77 · **Fan-out:** 7 · **Fan-in:** 2
- **Imports (internal):** `src/components/entities/EntityLink.tsx`, `src/components/ui/RecordEvidence.tsx`, `src/components/ui/StatusBadge.tsx`, `src/types/entities.ts` *(type)*, `src/utils/entities/publicRecords.ts`, `src/utils/providerOwnership.ts`, `src/utils/recordDates.ts`
- **Imported by:** `src/components/blocks/UnifiedLiveExplorerBlock.tsx`, `src/components/entities/RecordEvidence.test.tsx`

### `src/components/entities/ReceiptChain.tsx`
- **Layer:** L5 ui-components · **Lines:** 151 · **Fan-out:** 16 · **Fan-in:** 2
- **Imports (internal):** `src/components/entities/ConnectionRow.tsx`, `src/components/entities/EntityLink.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/Notice.tsx`, `src/components/ui/RecordEvidence.tsx`, `src/components/ui/SectionHeader.tsx`, `src/components/ui/StatusBadge.tsx`, `src/components/ui/TermDef.tsx`, `src/components/VerifyAndCiteDrawer.tsx`, `src/data/spicyEntitiesMeta.ts`, `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/dossier.ts`, `src/utils/entities/format.ts`, `src/utils/entities/graphCore.ts`, `src/utils/entities/publicRecords.ts`, `src/utils/joinNames.ts`
- **Imported by:** `src/components/blocks/tracer/TracerPathTab.tsx`, `src/components/entities/SixDegreesView.tsx`

### `src/components/entities/RecordEvidence.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 168 · **Fan-out:** 13 · **Fan-in:** 0
- **Imports (internal):** `src/components/entities/ActivityRadar.tsx`, `src/components/entities/EntityProfile.tsx`, `src/components/entities/ProviderOwnershipTree.tsx`, `src/components/search/SearchSuggestionRow.tsx`, `src/components/ui/CoverageNote.tsx`, `src/components/ui/StatutoryLifecycleRail.tsx`, `src/components/VerifyAndCiteDrawer.tsx`, `src/data/dashboardCatalog.ts`, `src/test/domSetup.ts`, `src/types/entities.ts` *(type)*, `src/types/recordEvidence.ts` *(type)*, `src/utils/ddkSearchEngine.ts`, `src/utils/entities/witnessPack.ts`
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`, `react-dom/server`
- **Imported by:** *(none)*

### `src/components/entities/SixDegreesView.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 183 · **Fan-out:** 4 · **Fan-in:** 0
- **Imports (internal):** `src/components/entities/SixDegreesView.tsx`, `src/test/domSetup.ts`, `src/types/spicyEntities.ts` *(type)*, `src/utils/siteData.ts`
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:crypto`, `node:fs`, `node:test`
- **Imported by:** *(none)*

### `src/components/entities/SixDegreesView.tsx`
- **Layer:** L5 ui-components · **Lines:** 578 · **Fan-out:** 22 · **Fan-in:** 3
- **Imports (internal):** `src/components/entities/EntityLink.tsx`, `src/components/entities/EntityNameBox.tsx`, `src/components/entities/PathControls.tsx`, `src/components/entities/ReceiptChain.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ChipRow.tsx`, `src/components/ui/ControlRow.tsx`, `src/components/ui/FilterChip.tsx`, `src/components/ui/Notice.tsx`, `src/components/ui/SectionHeader.tsx`, `src/config/catalogUrls.ts`, `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/ddkGraphClient.ts`, `src/utils/entities/format.ts`, `src/utils/entities/graphCore.ts`, `src/utils/entities/graphRequest.ts`, `src/utils/entities/graphSession.ts`, `src/utils/entities/transport.ts`, `src/utils/entities/workerBridge.ts`, `src/utils/formatters.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/entities/EntitiesExplorerView.tsx`, `src/components/entities/SixDegreesView.test.tsx`, `src/utils/spicyEntitiesClient.test.ts`

### `src/components/entities/StressTestDrawer.tsx`
- **Layer:** L5 ui-components · **Lines:** 62 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/components/ui/Button.tsx`, `src/components/ui/EvidenceDrawer.tsx`, `src/components/ui/RecordEvidence.tsx`, `src/components/ui/StatusBadge.tsx`, `src/utils/entities/graphFindings.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/blocks/ConnectionTracerBlock.tsx`, `src/components/entities/ActivityRadar.tsx`

### `src/components/entities/useEntitySearch.ts`
- **Layer:** L5 ui-components · **Lines:** 35 · **Fan-out:** 2 · **Fan-in:** 1
- **Imports (internal):** `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/connectionFiles.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/entities/EntityNameBox.tsx`

### `src/components/entities/useLoadOnOpen.ts`
- **Layer:** L5 ui-components · **Lines:** 33 · **Fan-out:** 0 · **Fan-in:** 2
- **Imports (internal):** *(none)*
- **Imports (external):** `react`
- **Imported by:** `src/components/entities/EntityProfileHeader.tsx`, `src/components/entities/EvidenceReceiptList.tsx`

### `src/components/ErrorBoundary.tsx`
- **Layer:** L5 ui-components · **Lines:** 77 · **Fan-out:** 2 · **Fan-in:** 2
- **Imports (internal):** `src/components/ui/AsyncState.tsx`, `src/utils/moduleLoadError.ts`
- **Imports (external):** `react`
- **Imported by:** `src/App.tsx`, `src/components/pageParts.test.tsx`

### `src/components/GlossaryView.tsx`
- **Layer:** L5 ui-components · **Lines:** 104 · **Fan-out:** 9 · **Fan-in:** 1
- **Imports (internal):** `src/components/PageToolbar.tsx`, `src/components/ui/Breadcrumb.tsx`, `src/components/ui/NextQuestions.tsx`, `src/components/ui/PageContents.tsx`, `src/data/glossaryTerms.ts`, `src/types/entities.ts` *(type)*, `src/types/glossary.ts` *(type)*, `src/utils/aiQuestions.ts`, `src/utils/pageNextQuestions.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/AppMainRouter.tsx` *(dyn)*

### `src/components/Header.tsx`
- **Layer:** L5 ui-components · **Lines:** 171 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/components/ai/AskAiButton.tsx`, `src/components/ui/ExternalLink.tsx`, `src/data/siteName.ts`, `src/utils/ddkBridge.ts`, `src/utils/destinationModel.ts`
- **Imported by:** `src/App.tsx`

### `src/components/home/HomeCatalogAccessStrip.tsx`
- **Layer:** L5 ui-components · **Lines:** 114 · **Fan-out:** 11 · **Fan-in:** 2
- **Imports (internal):** `src/components/ai/AskAiButton.tsx`, `src/components/ai/AskAiQuestions.tsx`, `src/components/CustomAnalysisNote.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ControlRow.tsx`, `src/components/ui/ExternalLink.tsx`, `src/config/siteLinks.ts`, `src/types/catalog.ts` *(type)*, `src/utils/aiQuestions.ts`, `src/utils/ddkBridge.ts`, `src/utils/formatters.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/home/homeSections.test.tsx`, `src/components/SearchHomeView.tsx`

### `src/components/home/HomeDashboardCard.tsx`
- **Layer:** L5 ui-components · **Lines:** 77 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `src/components/blocks/charts/CardChart.tsx`, `src/components/ui/CardInsight.tsx`, `src/types/entities.ts` *(type)*, `src/utils/dataTypeVisuals.ts`, `src/utils/destinationModel.ts`, `src/utils/homepageFormatting.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/home/HomeDashboardsSection.tsx`

### `src/components/home/HomeDashboardsSection.tsx`
- **Layer:** L5 ui-components · **Lines:** 343 · **Fan-out:** 9 · **Fan-in:** 2
- **Imports (internal):** `src/components/home/HomeDashboardCard.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/ControlRow.tsx`, `src/components/ui/FilterChip.tsx`, `src/components/ui/Notice.tsx`, `src/data/dashboardCatalog.ts`, `src/hooks/useUrlWidgetParams.ts`, `src/types/entities.ts` *(type)*
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/home/homeSections.test.tsx`, `src/components/SearchHomeView.tsx`

### `src/components/home/HomeHeroSection.tsx`
- **Layer:** L5 ui-components · **Lines:** 226 · **Fan-out:** 11 · **Fan-in:** 2
- **Imports (internal):** `src/components/ActionDestination.tsx`, `src/components/ai/AskAiButton.tsx`, `src/components/SearchBar.tsx`, `src/components/ui/TermDef.tsx`, `src/data/searchStartRecords.ts`, `src/data/siteName.ts`, `src/hooks/useMediaQuery.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/dataTypeVisuals.ts`, `src/utils/destinationModel.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/home/homeSections.test.tsx`, `src/components/SearchHomeView.tsx`

### `src/components/home/HomeOnePlaceExample.tsx`
- **Layer:** L5 ui-components · **Lines:** 59 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `src/components/ui/Card.tsx`, `src/components/ui/TermDef.tsx`, `src/utils/destinationModel.ts`
- **Imported by:** `src/components/home/homeSections.test.tsx`, `src/components/SearchHomeView.tsx`

### `src/components/home/homeSections.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 232 · **Fan-out:** 8 · **Fan-in:** 0
- **Imports (internal):** `src/components/home/HomeCatalogAccessStrip.tsx`, `src/components/home/HomeDashboardsSection.tsx`, `src/components/home/HomeHeroSection.tsx`, `src/components/home/HomeOnePlaceExample.tsx`, `src/components/home/HomeTopicsSection.tsx`, `src/data/siteName.ts`, `src/test/domSetup.ts`, `src/types/entities.ts` *(type)*
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:fs`, `node:test`, `node:url`
- **Imported by:** *(none)*

### `src/components/home/HomeTopicsSection.tsx`
- **Layer:** L5 ui-components · **Lines:** 114 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/components/blocks/charts/SignedBar.tsx`, `src/components/ui/AsyncState.tsx`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/home/homeSections.test.tsx`, `src/components/SearchHomeView.tsx`

### `src/components/InsightDashboardView.tsx`
- **Layer:** L5 ui-components · **Lines:** 377 · **Fan-out:** 28 · **Fan-in:** 2
- **Imports (internal):** `src/components/blocks/CatalogTablesBlock.tsx`, `src/components/blocks/ComparisonChartBlock.tsx`, `src/components/blocks/CourtCoalitionsBlock.tsx`, `src/components/blocks/DashboardShell.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/blocks/HowWeCountedBlock.tsx`, `src/components/blocks/ProportionalBarBlock.tsx`, `src/components/blocks/RuleTimingBlock.tsx`, `src/components/blocks/ScorecardListBlock.tsx`, `src/components/blocks/TakeawaysBlock.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`, `src/components/CopyCitation.tsx`, `src/components/ShareButton.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/CollapsedTableCard.tsx`, `src/components/ui/Notice.tsx`, `src/components/ui/ShowTheData.tsx`, `src/components/ui/StaleDataBanner.tsx`, `src/data/dashboardCatalog.ts`, `src/data/dashboardDirectory.ts`, `src/types/catalog.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/atAGlanceSummary.ts`, `src/utils/citation.ts`, `src/utils/destinationModel.ts`, `src/utils/downloadFile.ts`, `src/utils/formatters.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/AppMainRouter.tsx` *(dyn)*, `src/components/pageParts.test.tsx` *(dyn)*

### `src/components/LiveArchetypeView.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 346 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/components/LiveArchetypeView.tsx` *(dyn)*, `src/test/domSetup.ts`, `src/types/entities.ts` *(type)*
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/LiveArchetypeView.tsx`
- **Layer:** L5 ui-components · **Lines:** 653 · **Fan-out:** 46 · **Fan-in:** 3
- **Imports (internal):** `src/components/archetype/AgencyHistorySection.tsx`, `src/components/archetype/buildRecordCharts.ts`, `src/components/archetype/DossierEmptyNotice.tsx`, `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/archetype/DossierHeader.tsx`, `src/components/archetype/DossierLead.tsx`, `src/components/archetype/DossierLineageAndPaths.tsx`, `src/components/archetype/DossierRelationshipsSection.tsx`, `src/components/archetype/DossierSources.tsx`, `src/components/archetype/DossierStatsStrip.tsx`, `src/components/archetype/MemberVotesSection.tsx`, `src/components/archetype/MoreConnectionsSection.tsx`, `src/components/archetype/RecordCharts.tsx`, `src/components/archetype/RecordPassageSection.tsx`, `src/components/archetype/RecordVideosSection.tsx`, `src/components/archetype/UnreadSourcesNotice.tsx`, `src/components/blocks/ConnectionTracerBlock.tsx`, `src/components/blocks/ExecutiveOrderDocumentBlock.tsx`, `src/components/NotFoundView.tsx`, `src/components/SisterSites.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/NextQuestions.tsx`, `src/components/ui/PageContents.tsx`, `src/components/ui/RecordHeading.tsx`, `src/components/ui/StatutoryLifecycleRail.tsx`, `src/data/recordDefinitions.ts`, `src/data/recordTypeLabels.ts`, `src/hooks/useArchetypeDossier.ts`, `src/hooks/useConnectionTracer.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/aiQuestions.ts`, `src/utils/atAGlanceSummary.ts`, `src/utils/civicPrimitives.ts`, `src/utils/dataTypeVisuals.ts`, `src/utils/destinationModel.ts`, `src/utils/dossierAppearsIn.ts`, `src/utils/entities/format.ts`, `src/utils/homepageFormatting.ts`, `src/utils/officialRecordLinks.ts`, `src/utils/readerText.ts`, `src/utils/recordNextQuestions.ts`, `src/utils/sisterLinks.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/AppMainRouter.tsx` *(dyn)*, `src/components/LiveArchetypeView.test.tsx` *(dyn)*, `src/components/recordOpening.test.tsx` *(dyn)*

### `src/components/Modal.tsx`
- **Layer:** L5 ui-components · **Lines:** 47 · **Fan-out:** 0 · **Fan-in:** 4
- **Imports (internal):** *(none)*
- **Imports (external):** `react`
- **Imported by:** `src/components/ai/AskAiDialog.tsx`, `src/components/DdkEtlDrawer.tsx`, `src/components/pageParts.test.tsx`, `src/components/ui/EvidenceDrawer.tsx`

### `src/components/NotFoundView.tsx`
- **Layer:** L5 ui-components · **Lines:** 126 · **Fan-out:** 10 · **Fan-in:** 4
- **Imports (internal):** `src/components/PageToolbar.tsx`, `src/components/SearchBar.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Breadcrumb.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/ExternalLink.tsx`, `src/components/ui/NextQuestions.tsx`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/pageNextQuestions.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/AppMainRouter.tsx` *(dyn)*, `src/components/LiveArchetypeView.tsx`, `src/components/pageParts.test.tsx`, `src/components/TopicLensView.tsx`

### `src/components/pageParts.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 277 · **Fan-out:** 10 · **Fan-in:** 0
- **Imports (internal):** `src/components/ActionDestination.tsx`, `src/components/archetype/UnreadSourcesNotice.tsx`, `src/components/ErrorBoundary.tsx`, `src/components/InsightDashboardView.tsx` *(dyn)*, `src/components/Modal.tsx`, `src/components/NotFoundView.tsx`, `src/context/CivicNavigationContext.tsx`, `src/data/dashboardDirectory.ts`, `src/test/domSetup.ts`, `src/types/entities.ts` *(type)*
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/PageToolbar.tsx`
- **Layer:** L5 ui-components · **Lines:** 102 · **Fan-out:** 5 · **Fan-in:** 18
- **Imports (internal):** `src/components/SearchBar.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Breadcrumb.tsx`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/about/AboutParts.tsx`, `src/components/about/AiGuideView.tsx` *(type)*, `src/components/about/MoreHelpView.tsx` *(type)*, `src/components/AboutView.tsx` *(type)*, `src/components/ActivityPageView.tsx`, `src/components/AppMainRouter.tsx`, `src/components/DashboardsIndexView.tsx`, `src/components/entities/EntitiesExplorerView.tsx`, `src/components/GlossaryView.tsx`, `src/components/NotFoundView.tsx`, `src/components/records/RecordTypeView.test.tsx` *(type)*, `src/components/records/RecordTypeView.tsx`, `src/components/report/ReportView.tsx`, `src/components/sources/SourceDetailView.tsx`, `src/components/sources/sourcePages.test.tsx` *(type)*, `src/components/sources/SourcesIndexView.tsx`, `src/components/TopicLensView.tsx`, `src/components/TopicsIndexView.tsx`

### `src/components/recordOpening.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 161 · **Fan-out:** 5 · **Fan-in:** 0
- **Imports (internal):** `src/components/LiveArchetypeView.tsx` *(dyn)*, `src/test/domSetup.ts`, `src/types/entities.ts` *(type)*, `src/utils/recordPages.ts`, `src/utils/userSafeError.ts`
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/records/RecordTypeView.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 66 · **Fan-out:** 5 · **Fan-in:** 0
- **Imports (internal):** `src/components/PageToolbar.tsx` *(type)*, `src/components/records/RecordTypeView.tsx`, `src/test/domSetup.ts`, `src/types/recordLists.ts` *(type)*, `src/utils/siteData.ts`
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/records/RecordTypeView.tsx`
- **Layer:** L5 ui-components · **Lines:** 175 · **Fan-out:** 18 · **Fan-in:** 2
- **Imports (internal):** `src/components/PageToolbar.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Breadcrumb.tsx`, `src/components/ui/ControlRow.tsx`, `src/components/ui/NextQuestions.tsx`, `src/components/ui/ShowMore.tsx`, `src/components/ui/TitleText.tsx`, `src/data/recordTypeLabels.ts`, `src/hooks/useLazyResource.ts`, `src/types/navigation.ts` *(type)*, `src/types/recordLists.ts` *(type)*, `src/utils/aiQuestions.ts`, `src/utils/destinationModel.ts`, `src/utils/multiCatalogClient.ts`, `src/utils/officialRecordLinks.ts`, `src/utils/pageNextQuestions.ts`, `src/utils/recordQuestionCatalog.ts`, `src/utils/searchMatching.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/AppMainRouter.tsx` *(dyn)*, `src/components/records/RecordTypeView.test.tsx`

### `src/components/report/ReportField.tsx`
- **Layer:** L5 ui-components · **Lines:** 62 · **Fan-out:** 1 · **Fan-in:** 1
- **Imports (internal):** `src/components/ui/ControlRow.tsx`
- **Imports (external):** `@formspec-org/react/hooks`
- **Imported by:** `src/components/report/ReportForm.tsx`

### `src/components/report/ReportForm.tsx`
- **Layer:** L5 ui-components · **Lines:** 106 · **Fan-out:** 9 · **Fan-in:** 1
- **Imports (internal):** `src/components/report/ReportField.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/ExternalLink.tsx`, `src/components/ui/Notice.tsx`, `src/config/reportForm.ts`, `src/data/reportForm.json`, `src/hooks/useBotCheck.ts`, `src/utils/api.ts`, `src/utils/userSafeError.ts`
- **Imports (external):** `@formspec-org/engine/render`, `@formspec-org/react/hooks`, `@formspec-org/types`, `react`
- **Imported by:** `src/components/report/ReportView.tsx`

### `src/components/report/ReportView.tsx`
- **Layer:** L5 ui-components · **Lines:** 103 · **Fan-out:** 9 · **Fan-in:** 1
- **Imports (internal):** `src/components/PageToolbar.tsx`, `src/components/report/ReportForm.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Breadcrumb.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/NextQuestions.tsx`, `src/data/siteName.ts`, `src/types/entities.ts` *(type)*, `src/utils/pageNextQuestions.ts`
- **Imports (external):** `@formspec-org/engine/init-formspec-engine`, `react`
- **Imported by:** `src/components/AppMainRouter.tsx` *(dyn)*

### `src/components/search/NameAnswerCard.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 80 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/components/search/NameAnswerCard.tsx` *(dyn)*, `src/test/domSetup.ts`, `src/types/nameLookup.ts` *(type)*
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/search/NameAnswerCard.tsx`
- **Layer:** L5 ui-components · **Lines:** 203 · **Fan-out:** 10 · **Fan-in:** 2
- **Imports (internal):** `src/components/ActionDestination.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ShowMore.tsx`, `src/components/ui/SourceLine.tsx`, `src/components/ui/TermDef.tsx`, `src/types/nameLookup.ts` *(type)*, `src/utils/agencyChanges.ts`, `src/utils/civicPrimitives.ts`, `src/utils/nameLookup.ts`, `src/utils/recordDates.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/search/NameAnswerCard.test.tsx` *(dyn)*, `src/components/SearchResultsView.tsx`

### `src/components/search/SearchDashboardsSection.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 40 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/components/search/SearchDashboardsSection.tsx`, `src/test/domSetup.ts`
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/search/SearchDashboardsSection.tsx`
- **Layer:** L5 ui-components · **Lines:** 127 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/components/ui/CardInsight.tsx`, `src/types/entities.ts` *(type)*, `src/utils/dataTypeVisuals.ts`, `src/utils/destinationModel.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/search/SearchDashboardsSection.test.tsx`, `src/components/SearchResultsView.tsx`

### `src/components/search/SearchDirectoryMatchesSection.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 183 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/components/search/SearchDirectoryMatchesSection.tsx` *(dyn)*, `src/test/domSetup.ts`, `src/types/entities.ts` *(type)*
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/search/SearchDirectoryMatchesSection.tsx`
- **Layer:** L5 ui-components · **Lines:** 601 · **Fan-out:** 14 · **Fan-in:** 3
- **Imports (internal):** `src/components/ui/Button.tsx`, `src/components/ui/ChipRow.tsx`, `src/components/ui/ExternalLink.tsx`, `src/components/ui/FilterChip.tsx`, `src/components/ui/RecordEvidence.tsx`, `src/components/ui/StatusBadge.tsx`, `src/components/ui/TitleText.tsx`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/dataTypeVisuals.ts`, `src/utils/destinationModel.ts`, `src/utils/entities/publicRecords.ts`, `src/utils/searchIntelligence.ts`, `src/utils/searchMatching.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/archetype/buildRecordCharts.test.tsx` *(dyn)*, `src/components/search/SearchDirectoryMatchesSection.test.tsx` *(dyn)*, `src/components/SearchResultsView.tsx`

### `src/components/search/SearchStart.tsx`
- **Layer:** L5 ui-components · **Lines:** 56 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/components/ui/Card.tsx`, `src/data/searchStartRecords.ts`, `src/utils/dataTypeVisuals.ts`, `src/utils/destinationModel.ts`
- **Imported by:** `src/components/SearchResultsView.tsx`

### `src/components/search/SearchSuggestionRow.tsx`
- **Layer:** L5 ui-components · **Lines:** 142 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/components/ui/RecordEvidence.tsx`, `src/hooks/useSearchBarState.ts` *(type)*, `src/utils/dataTypeVisuals.ts`, `src/utils/destinationModel.ts`, `src/utils/entities/publicRecords.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/entities/RecordEvidence.test.tsx`, `src/components/SearchBar.tsx`

### `src/components/SearchBar.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 331 · **Fan-out:** 4 · **Fan-in:** 0
- **Imports (internal):** `src/components/SearchBar.tsx` *(dyn)*, `src/test/domSetup.ts`, `src/test/searchAnswer.ts`, `src/types/entities.ts` *(type)*
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`, `react`
- **Imported by:** *(none)*

### `src/components/SearchBar.tsx`
- **Layer:** L5 ui-components · **Lines:** 242 · **Fan-out:** 6 · **Fan-in:** 5
- **Imports (internal):** `src/components/search/SearchSuggestionRow.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Button.tsx`, `src/hooks/useSearchBarState.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/home/HomeHeroSection.tsx`, `src/components/NotFoundView.tsx`, `src/components/PageToolbar.tsx`, `src/components/SearchBar.test.tsx` *(dyn)*, `src/components/SearchResultsView.tsx`

### `src/components/SearchHomeView.tsx`
- **Layer:** L5 ui-components · **Lines:** 114 · **Fan-out:** 11 · **Fan-in:** 1
- **Imports (internal):** `src/components/home/HomeCatalogAccessStrip.tsx`, `src/components/home/HomeDashboardsSection.tsx`, `src/components/home/HomeHeroSection.tsx`, `src/components/home/HomeOnePlaceExample.tsx`, `src/components/home/HomeTopicsSection.tsx`, `src/components/ui/NextQuestions.tsx`, `src/components/ui/PageContents.tsx`, `src/types/catalog.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/pageNextQuestions.ts`
- **Imported by:** `src/components/AppMainRouter.tsx`

### `src/components/SearchResultsView.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 321 · **Fan-out:** 7 · **Fan-in:** 0
- **Imports (internal):** `src/components/SearchResultsView.tsx` *(dyn)*, `src/data/dashboardDirectory.ts`, `src/test/domSetup.ts`, `src/test/searchAnswer.ts`, `src/types/entities.ts` *(type)*, `src/utils/ddkSearchEngine.ts`, `src/utils/multiCatalogClient.ts`
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`, `react`
- **Imported by:** *(none)*

### `src/components/SearchResultsView.tsx`
- **Layer:** L5 ui-components · **Lines:** 410 · **Fan-out:** 20 · **Fan-in:** 2
- **Imports (internal):** `src/components/blocks/ConnectionTracerBlock.tsx` *(dyn)*, `src/components/search/NameAnswerCard.tsx`, `src/components/search/SearchDashboardsSection.tsx`, `src/components/search/SearchDirectoryMatchesSection.tsx`, `src/components/search/SearchStart.tsx`, `src/components/SearchBar.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Breadcrumb.tsx`, `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/NextQuestions.tsx`, `src/components/ui/Notice.tsx`, `src/components/ui/TermDef.tsx`, `src/hooks/useConnectionTracer.ts`, `src/hooks/useSearchResults.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/aiQuestions.ts`, `src/utils/pageNextQuestions.ts`, `src/utils/siteSearch.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/AppMainRouter.tsx`, `src/components/SearchResultsView.test.tsx` *(dyn)*

### `src/components/ShareButton.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 47 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/components/ShareButton.tsx` *(dyn)*, `src/test/domSetup.ts`
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/ShareButton.tsx`
- **Layer:** L5 ui-components · **Lines:** 50 · **Fan-out:** 3 · **Fan-in:** 4
- **Imports (internal):** `src/components/ui/Button.tsx`, `src/components/ui/CopyButton.tsx`, `src/utils/sharePages.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/about/AboutParts.tsx`, `src/components/InsightDashboardView.tsx`, `src/components/ShareButton.test.tsx` *(dyn)*, `src/components/TopicLensView.tsx`

### `src/components/SisterSites.tsx`
- **Layer:** L5 ui-components · **Lines:** 32 · **Fan-out:** 3 · **Fan-in:** 4
- **Imports (internal):** `src/components/ui/ExternalLink.tsx`, `src/data/sisterSites.ts`, `src/utils/sisterLinks.ts` *(type)*
- **Imported by:** `src/components/about/MoreHelpView.tsx`, `src/components/AppMainRouter.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/TopicLensView.tsx`

### `src/components/sources/SourceCoverageMap.tsx`
- **Layer:** L5 ui-components · **Lines:** 147 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/components/ui/Card.tsx`, `src/components/ui/SectionHeader.tsx`, `src/types/sources.ts` *(type)*, `src/utils/sourceCoverage.ts`
- **Imported by:** `src/components/sources/SourcesIndexView.tsx`

### `src/components/sources/SourceDetailView.tsx`
- **Layer:** L5 ui-components · **Lines:** 236 · **Fan-out:** 26 · **Fan-in:** 2
- **Imports (internal):** `src/components/blocks/ComparisonChartBlock.tsx`, `src/components/CopyCitation.tsx`, `src/components/PageToolbar.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Breadcrumb.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ControlRow.tsx`, `src/components/ui/ExternalLink.tsx`, `src/components/ui/NextQuestions.tsx`, `src/components/ui/PageContents.tsx`, `src/components/ui/SectionHeader.tsx`, `src/components/ui/ShowTheData.tsx`, `src/components/ui/StatGrid.tsx`, `src/components/ui/StatTile.tsx`, `src/components/ui/TermDef.tsx`, `src/data/dashboardDirectory.ts`, `src/data/sourceRegistry.ts`, `src/hooks/useLazyResource.ts`, `src/types/entities.ts` *(type)*, `src/types/sources.ts` *(type)*, `src/utils/aiQuestions.ts`, `src/utils/ddkBridge.ts`, `src/utils/homepageFormatting.ts`, `src/utils/multiCatalogClient.ts`, `src/utils/pageNextQuestions.ts`, `src/utils/sourceCoverage.ts`
- **Imported by:** `src/components/AppMainRouter.tsx` *(dyn)*, `src/components/sources/sourcePages.test.tsx`

### `src/components/sources/sourcePages.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 100 · **Fan-out:** 6 · **Fan-in:** 0
- **Imports (internal):** `src/components/PageToolbar.tsx` *(type)*, `src/components/sources/SourceDetailView.tsx`, `src/components/sources/SourcesIndexView.tsx`, `src/data/sourceRegistry.ts`, `src/test/domSetup.ts`, `src/types/sources.ts` *(type)*
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/sources/SourcesIndexView.tsx`
- **Layer:** L5 ui-components · **Lines:** 129 · **Fan-out:** 16 · **Fan-in:** 2
- **Imports (internal):** `src/components/PageToolbar.tsx`, `src/components/sources/SourceCoverageMap.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Breadcrumb.tsx`, `src/components/ui/NextQuestions.tsx`, `src/components/ui/PageContents.tsx`, `src/data/dashboardCatalog.ts`, `src/data/sourceRegistry.ts`, `src/hooks/useLazyResource.ts`, `src/types/entities.ts` *(type)*, `src/types/sources.ts` *(type)*, `src/utils/aiQuestions.ts`, `src/utils/homepageFormatting.ts`, `src/utils/multiCatalogClient.ts`, `src/utils/pageNextQuestions.ts`, `src/utils/sourceCoverage.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/AppMainRouter.tsx` *(dyn)*, `src/components/sources/sourcePages.test.tsx`

### `src/components/topic/TopicSections.tsx`
- **Layer:** L5 ui-components · **Lines:** 551 · **Fan-out:** 14 · **Fan-in:** 1
- **Imports (internal):** `src/components/blocks/charts/BarList.tsx`, `src/components/blocks/charts/ColumnChart.tsx`, `src/components/CivicLink.tsx`, `src/components/ui/ExternalLink.tsx`, `src/components/ui/StatusBadge.tsx`, `src/components/ui/TermDef.tsx`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/congressCalendar.ts`, `src/utils/destinationModel.ts`, `src/utils/formatters.ts`, `src/utils/homepageFormatting.ts`, `src/utils/joinNames.ts`, `src/utils/officialRecordLinks.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/TopicLensView.tsx`

### `src/components/TopicLensView.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 325 · **Fan-out:** 4 · **Fan-in:** 0
- **Imports (internal):** `src/components/TopicLensView.tsx` *(dyn)*, `src/test/domSetup.ts`, `src/types/entities.ts` *(type)*, `src/utils/siteData.ts`
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/TopicLensView.tsx`
- **Layer:** L5 ui-components · **Lines:** 213 · **Fan-out:** 19 · **Fan-in:** 2
- **Imports (internal):** `src/components/ai/AskAiQuestions.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/NotFoundView.tsx`, `src/components/PageToolbar.tsx`, `src/components/ShareButton.tsx`, `src/components/SisterSites.tsx`, `src/components/topic/TopicSections.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Breadcrumb.tsx`, `src/components/ui/NextQuestions.tsx`, `src/components/ui/PageContents.tsx`, `src/components/ui/ShowTheData.tsx`, `src/components/ui/StatGrid.tsx`, `src/components/ui/StatTile.tsx`, `src/components/ui/StatutoryLifecycleRail.tsx`, `src/hooks/useTopicBriefing.ts`, `src/types/entities.ts` *(type)*, `src/utils/aiQuestions.ts`, `src/utils/sisterLinks.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/AppMainRouter.tsx` *(dyn)*, `src/components/TopicLensView.test.tsx` *(dyn)*

### `src/components/TopicsIndexView.tsx`
- **Layer:** L5 ui-components · **Lines:** 271 · **Fan-out:** 10 · **Fan-in:** 1
- **Imports (internal):** `src/components/PageToolbar.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/Breadcrumb.tsx`, `src/components/ui/NextQuestions.tsx`, `src/types/entities.ts` *(type)*, `src/utils/aiQuestions.ts`, `src/utils/civicPrimitives.ts`, `src/utils/congressCalendar.ts`, `src/utils/homepageFormatting.ts`, `src/utils/pageNextQuestions.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/AppMainRouter.tsx` *(dyn)*

### `src/components/ui/AsyncState.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 128 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/components/ui/AsyncState.tsx`, `src/components/ui/LoadingState.tsx`, `src/test/domSetup.ts`
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/ui/AsyncState.tsx`
- **Layer:** L5 ui-components · **Lines:** 247 · **Fan-out:** 6 · **Fan-in:** 32
- **Imports (internal):** `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/ExternalLink.tsx`, `src/components/ui/LoadingState.tsx`, `src/components/ui/Notice.tsx`, `src/utils/userSafeError.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/ActivityPageView.tsx`, `src/components/AppMainRouter.tsx`, `src/components/archetype/DossierRelationshipsSection.tsx`, `src/components/archetype/MemberVotesSection.tsx`, `src/components/archetype/MoreConnectionsSection.tsx`, `src/components/blocks/table/PartialRowsNotice.tsx`, `src/components/blocks/tracer/TracerCorridorsTab.tsx`, `src/components/blocks/tracer/TracerKeystonesTab.tsx`, `src/components/blocks/tracer/TracerPathTab.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`, `src/components/drawer/DrawerOutputPanel.tsx`, `src/components/entities/EgoNetworkPanel.tsx`, `src/components/entities/EntitiesExplorerView.tsx`, `src/components/entities/EntityDossierView.tsx`, `src/components/entities/PowerDiffView.tsx`, `src/components/entities/SixDegreesView.tsx`, `src/components/ErrorBoundary.tsx`, `src/components/home/HomeDashboardsSection.tsx`, `src/components/home/HomeTopicsSection.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/NotFoundView.tsx`, `src/components/PageToolbar.tsx`, `src/components/records/RecordTypeView.tsx`, `src/components/report/ReportView.tsx`, `src/components/SearchBar.tsx`, `src/components/SearchResultsView.tsx`, `src/components/sources/SourceDetailView.tsx`, `src/components/sources/SourcesIndexView.tsx`, `src/components/TopicLensView.tsx`, `src/components/TopicsIndexView.tsx`, `src/components/ui/AsyncState.test.tsx`, `src/components/ui/LoadingState.test.tsx`

### `src/components/ui/Breadcrumb.tsx`
- **Layer:** L5 ui-components · **Lines:** 64 · **Fan-out:** 1 · **Fan-in:** 16
- **Imports (internal):** `src/utils/destinationModel.ts`
- **Imported by:** `src/components/about/AboutParts.tsx`, `src/components/ActivityPageView.tsx`, `src/components/AppMainRouter.tsx`, `src/components/blocks/charts/honestCharts.test.tsx` *(dyn)*, `src/components/DashboardsIndexView.tsx`, `src/components/entities/EntitiesExplorerView.tsx`, `src/components/GlossaryView.tsx`, `src/components/NotFoundView.tsx`, `src/components/PageToolbar.tsx`, `src/components/records/RecordTypeView.tsx`, `src/components/report/ReportView.tsx`, `src/components/SearchResultsView.tsx`, `src/components/sources/SourceDetailView.tsx`, `src/components/sources/SourcesIndexView.tsx`, `src/components/TopicLensView.tsx`, `src/components/TopicsIndexView.tsx`

### `src/components/ui/Button.tsx`
- **Layer:** L5 ui-components · **Lines:** 51 · **Fan-out:** 0 · **Fan-in:** 44
- **Imports (internal):** *(none)*
- **Imports (external):** `react`
- **Imported by:** `src/components/archetype/DossierEmptyNotice.tsx`, `src/components/archetype/DossierLead.tsx`, `src/components/archetype/DossierRelationshipsSection.tsx`, `src/components/archetype/DossierSources.tsx`, `src/components/archetype/EvidenceTableControls.tsx`, `src/components/archetype/UnreadSourcesNotice.tsx`, `src/components/blocks/CatalogTablesBlock.tsx`, `src/components/blocks/charts/HorizontalComparisonChart.tsx`, `src/components/blocks/ComparisonChartBlock.tsx`, `src/components/blocks/DashboardShell.tsx`, `src/components/blocks/eo/EoDocumentBodySection.tsx`, `src/components/blocks/explorer/ExplorerFilterBar.tsx`, `src/components/blocks/table/DataTableToolbar.tsx`, `src/components/blocks/table/PhoneTableTools.tsx`, `src/components/blocks/tracer/TracerCorridorCard.tsx`, `src/components/blocks/tracer/TracerPathTab.tsx`, `src/components/blocks/tracer/TracerSharedConnectorCard.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`, `src/components/drawer/DrawerCatalogLinksBar.tsx`, `src/components/drawer/DrawerOutputPanel.tsx`, `src/components/drawer/DrawerTablesAndJoinsPanel.tsx`, `src/components/drawer/DrawerTrailsPanel.tsx`, `src/components/entities/EgoNetworkPanel.tsx`, `src/components/entities/EntityDossierView.tsx`, `src/components/entities/EntityProfileHeader.tsx`, `src/components/entities/SixDegreesView.tsx`, `src/components/entities/StressTestDrawer.tsx`, `src/components/home/HomeDashboardsSection.tsx`, `src/components/InsightDashboardView.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/NotFoundView.tsx`, `src/components/report/ReportForm.tsx`, `src/components/search/SearchDirectoryMatchesSection.tsx`, `src/components/SearchBar.tsx`, `src/components/SearchResultsView.tsx`, `src/components/ShareButton.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/ChartFrame.tsx`, `src/components/ui/CollapsedTableCard.tsx`, `src/components/ui/EvidenceDrawer.tsx`, `src/components/ui/LoadingState.tsx`, `src/components/ui/ShowMore.tsx`, `src/components/ui/StaleDataBanner.tsx`, `src/components/VerifyAndCiteDrawer.tsx`

### `src/components/ui/Card.tsx`
- **Layer:** L5 ui-components · **Lines:** 53 · **Fan-out:** 0 · **Fan-in:** 50
- **Imports (internal):** *(none)*
- **Imports (external):** `react`
- **Imported by:** `src/components/about/AiGuideView.tsx`, `src/components/archetype/AgencyHistorySection.tsx`, `src/components/archetype/DossierEmptyNotice.tsx`, `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/archetype/DossierHeader.tsx`, `src/components/archetype/DossierLineageAndPaths.tsx`, `src/components/archetype/DossierRelationshipsSection.tsx`, `src/components/archetype/MemberVotesSection.tsx`, `src/components/archetype/RecordCharts.tsx`, `src/components/archetype/RecordPassageSection.tsx`, `src/components/archetype/RecordVideosSection.tsx`, `src/components/blocks/CatalogTablesBlock.tsx`, `src/components/blocks/ComparisonChartBlock.tsx`, `src/components/blocks/ConnectionTracerBlock.tsx`, `src/components/blocks/CourtCoalitionsBlock.tsx`, `src/components/blocks/DashboardShell.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/blocks/eo/EoDocumentBodySection.tsx`, `src/components/blocks/eo/EoReferencesSection.tsx`, `src/components/blocks/HowWeCountedBlock.tsx`, `src/components/blocks/ProportionalBarBlock.tsx`, `src/components/blocks/RuleTimingBlock.tsx`, `src/components/blocks/ScorecardListBlock.tsx`, `src/components/blocks/TakeawaysBlock.tsx`, `src/components/blocks/tracer/TracerCorridorCard.tsx`, `src/components/blocks/tracer/TracerCorridorsTab.tsx`, `src/components/blocks/tracer/TracerKeystonesTab.tsx`, `src/components/blocks/tracer/TracerPathTab.tsx`, `src/components/blocks/tracer/TracerSharedConnectorCard.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`, `src/components/blocks/visualizers/CoverageGridVisual.tsx`, `src/components/drawer/DrawerTablesAndJoinsPanel.tsx`, `src/components/drawer/DrawerTrailsPanel.tsx`, `src/components/entities/DerivedControllerCard.tsx`, `src/components/entities/EntityDossierView.tsx`, `src/components/entities/EntityProfileHeader.tsx`, `src/components/entities/ListCard.tsx`, `src/components/entities/ReceiptChain.tsx`, `src/components/entities/SixDegreesView.tsx`, `src/components/home/HomeCatalogAccessStrip.tsx`, `src/components/home/HomeOnePlaceExample.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/report/ReportView.tsx`, `src/components/search/NameAnswerCard.tsx`, `src/components/search/SearchStart.tsx`, `src/components/SearchResultsView.tsx`, `src/components/sources/SourceCoverageMap.tsx`, `src/components/sources/SourceDetailView.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/CollapsedTableCard.tsx`

### `src/components/ui/CardInsight.tsx`
- **Layer:** L5 ui-components · **Lines:** 26 · **Fan-out:** 1 · **Fan-in:** 2
- **Imports (internal):** `src/types/entities.ts` *(type)*
- **Imported by:** `src/components/home/HomeDashboardCard.tsx`, `src/components/search/SearchDashboardsSection.tsx`

### `src/components/ui/CellSourceToggle.tsx`
- **Layer:** L5 ui-components · **Lines:** 82 · **Fan-out:** 1 · **Fan-in:** 2
- **Imports (internal):** `src/components/ActionDestination.tsx`
- **Imports (external):** `react`
- **Imported by:** `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/blocks/table/DataTableCell.tsx`

### `src/components/ui/ChartFrame.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 37 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/components/ui/ChartFrame.tsx`, `src/test/domSetup.ts`
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/ui/ChartFrame.tsx`
- **Layer:** L5 ui-components · **Lines:** 254 · **Fan-out:** 2 · **Fan-in:** 10
- **Imports (internal):** `src/components/ui/Button.tsx`, `src/components/ui/TermDef.tsx`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/blocks/charts/BarLineComboChart.tsx`, `src/components/blocks/charts/HorizontalComparisonChart.tsx`, `src/components/blocks/charts/PolarizationDumbbellChart.tsx`, `src/components/blocks/charts/StackedCompositionChart.tsx`, `src/components/blocks/ProportionalBarBlock.tsx`, `src/components/blocks/visualizers/BubbleScatterVisual.tsx`, `src/components/blocks/visualizers/DumbbellVisual.tsx`, `src/components/blocks/visualizers/RankedBarVisual.tsx`, `src/components/blocks/visualizers/StackedSplitVisual.tsx`, `src/components/ui/ChartFrame.test.tsx`

### `src/components/ui/ChipRow.tsx`
- **Layer:** L5 ui-components · **Lines:** 27 · **Fan-out:** 0 · **Fan-in:** 7
- **Imports (internal):** *(none)*
- **Imports (external):** `react`
- **Imported by:** `src/components/ai/AskAiPrompt.tsx`, `src/components/archetype/DossierRelationshipsSection.tsx`, `src/components/blocks/explorer/ExplorerFilterBar.tsx`, `src/components/entities/EgoNetworkPanel.tsx`, `src/components/entities/EntityProfile.tsx`, `src/components/entities/SixDegreesView.tsx`, `src/components/search/SearchDirectoryMatchesSection.tsx`

### `src/components/ui/ClampedCell.tsx`
- **Layer:** L5 ui-components · **Lines:** 54 · **Fan-out:** 0 · **Fan-in:** 3
- **Imports (internal):** *(none)*
- **Imports (external):** `react`
- **Imported by:** `src/components/archetype/RecordPassageSection.tsx`, `src/components/blocks/RecordList.tsx`, `src/components/ui/ResponsiveDataTable.tsx`

### `src/components/ui/CollapsedTableCard.tsx`
- **Layer:** L5 ui-components · **Lines:** 51 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/components/ui/Button.tsx`, `src/components/ui/Card.tsx`, `src/components/ui/TermDef.tsx`, `src/types/visualizations.ts` *(type)*, `src/utils/destinationModel.ts`
- **Imports (external):** `react-dom`
- **Imported by:** `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/InsightDashboardView.tsx`

### `src/components/ui/ControlRow.tsx`
- **Layer:** L5 ui-components · **Lines:** 56 · **Fan-out:** 0 · **Fan-in:** 27
- **Imports (internal):** *(none)*
- **Imports (external):** `react`
- **Imported by:** `src/components/archetype/DossierEmptyNotice.tsx`, `src/components/archetype/DossierHeader.tsx`, `src/components/archetype/DossierLead.tsx`, `src/components/archetype/DossierRelationshipsSection.tsx`, `src/components/archetype/DossierSources.tsx`, `src/components/archetype/EvidenceTableControls.tsx`, `src/components/blocks/CourtCoalitionsBlock.tsx`, `src/components/blocks/DashboardShell.tsx`, `src/components/blocks/eo/EoDocumentBodySection.tsx`, `src/components/blocks/explorer/ExplorerFilterBar.tsx`, `src/components/blocks/RuleTimingBlock.tsx`, `src/components/blocks/table/DataTableToolbar.tsx`, `src/components/blocks/table/SortSelect.tsx`, `src/components/blocks/tracer/TracerPathTab.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`, `src/components/drawer/DrawerCatalogLinksBar.tsx`, `src/components/entities/EntitiesExplorerView.tsx`, `src/components/entities/PathControls.tsx`, `src/components/entities/PowerDiffView.tsx`, `src/components/entities/SixDegreesView.tsx`, `src/components/home/HomeCatalogAccessStrip.tsx`, `src/components/home/HomeDashboardsSection.tsx`, `src/components/records/RecordTypeView.tsx`, `src/components/report/ReportField.tsx`, `src/components/sources/SourceDetailView.tsx`, `src/components/ui/ShowMore.tsx`, `src/components/ui/SuggestionBox.tsx`

### `src/components/ui/CopyButton.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 104 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/components/ui/CopyButton.tsx` *(dyn)*, `src/test/domSetup.ts`
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/ui/CopyButton.tsx`
- **Layer:** L5 ui-components · **Lines:** 106 · **Fan-out:** 1 · **Fan-in:** 10
- **Imports (internal):** `src/utils/clipboard.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/about/AiGuideView.tsx`, `src/components/ai/AiAppGuide.tsx`, `src/components/ai/AskAiPrompt.tsx`, `src/components/CopyCitation.tsx`, `src/components/drawer/DrawerOutputPanel.tsx`, `src/components/entities/EvidenceReceiptList.tsx`, `src/components/entities/PowerDiffView.tsx`, `src/components/ShareButton.tsx`, `src/components/ui/CopyButton.test.tsx` *(dyn)*, `src/components/VerifyAndCiteDrawer.tsx`

### `src/components/ui/CoverageNote.tsx`
- **Layer:** L5 ui-components · **Lines:** 13 · **Fan-out:** 2 · **Fan-in:** 3
- **Imports (internal):** `src/components/ui/StatusBadge.tsx`, `src/data/dashboardCatalog.ts` *(type)*
- **Imported by:** `src/components/blocks/DashboardShell.tsx`, `src/components/DashboardsIndexView.tsx`, `src/components/entities/RecordEvidence.test.tsx`

### `src/components/ui/EvidenceDrawer.tsx`
- **Layer:** L5 ui-components · **Lines:** 25 · **Fan-out:** 2 · **Fan-in:** 2
- **Imports (internal):** `src/components/Modal.tsx`, `src/components/ui/Button.tsx`
- **Imports (external):** `react`
- **Imported by:** `src/components/entities/StressTestDrawer.tsx`, `src/components/VerifyAndCiteDrawer.tsx`

### `src/components/ui/ExternalLink.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 74 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/components/ui/ExternalLink.tsx`, `src/test/domSetup.ts`
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/ui/ExternalLink.tsx`
- **Layer:** L5 ui-components · **Lines:** 122 · **Fan-out:** 2 · **Fan-in:** 27
- **Imports (internal):** `src/components/ui/TitleText.tsx`, `src/utils/civicPrimitives.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/App.tsx`, `src/components/AboutView.tsx`, `src/components/ActionDestination.tsx`, `src/components/ai/AiAppGuide.tsx`, `src/components/archetype/AgencyHistorySection.tsx`, `src/components/archetype/DossierLead.tsx`, `src/components/archetype/DossierRelationshipGroupRow.tsx`, `src/components/archetype/RecordPassageSection.tsx`, `src/components/blocks/CatalogTablesBlock.tsx`, `src/components/blocks/CourtCoalitionsBlock.tsx`, `src/components/blocks/eo/EoReferencesSection.tsx`, `src/components/blocks/RuleTimingBlock.tsx`, `src/components/CustomAnalysisNote.tsx`, `src/components/DdkEtlDrawer.tsx`, `src/components/drawer/DrawerCatalogLinksBar.tsx`, `src/components/Header.tsx`, `src/components/home/HomeCatalogAccessStrip.tsx`, `src/components/NotFoundView.tsx`, `src/components/report/ReportForm.tsx`, `src/components/search/SearchDirectoryMatchesSection.tsx`, `src/components/SisterSites.tsx`, `src/components/sources/SourceDetailView.tsx`, `src/components/topic/TopicSections.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/ExternalLink.test.tsx`, `src/components/ui/StatutoryLifecycleRail.tsx`, `src/components/ui/VideoPlayer.tsx`

### `src/components/ui/FilterChip.tsx`
- **Layer:** L5 ui-components · **Lines:** 74 · **Fan-out:** 1 · **Fan-in:** 17
- **Imports (internal):** `src/components/ui/TermDef.tsx`
- **Imports (external):** `react`
- **Imported by:** `src/components/ai/AskAiPrompt.tsx`, `src/components/archetype/DossierRelationshipsSection.tsx`, `src/components/blocks/ConnectionTracerBlock.tsx`, `src/components/blocks/CourtCoalitionsBlock.tsx`, `src/components/blocks/explorer/ExplorerFilterBar.tsx`, `src/components/blocks/RuleTimingBlock.tsx`, `src/components/blocks/tracer/TracerCorridorsTab.tsx`, `src/components/DdkEtlDrawer.tsx`, `src/components/drawer/DrawerOutputPanel.tsx`, `src/components/drawer/DrawerTablesAndJoinsPanel.tsx`, `src/components/drawer/DrawerTrailsPanel.tsx`, `src/components/entities/EgoNetworkPanel.tsx`, `src/components/entities/EntityProfile.tsx`, `src/components/entities/PowerDiffView.tsx`, `src/components/entities/SixDegreesView.tsx`, `src/components/home/HomeDashboardsSection.tsx`, `src/components/search/SearchDirectoryMatchesSection.tsx`

### `src/components/ui/glossaryClaims.ts`
- **Layer:** L5 ui-components · **Lines:** 62 · **Fan-out:** 0 · **Fan-in:** 1
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/ui/TermDef.tsx`

### `src/components/ui/LoadingSkeleton.tsx`
- **Layer:** L5 ui-components · **Lines:** 96 · **Fan-out:** 0 · **Fan-in:** 1
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/ui/LoadingState.tsx`

### `src/components/ui/LoadingState.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 48 · **Fan-out:** 4 · **Fan-in:** 0
- **Imports (internal):** `src/components/ui/AsyncState.tsx`, `src/components/ui/LoadingState.tsx`, `src/test/domSetup.ts`, `src/utils/downloadProgress.ts`
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/ui/LoadingState.tsx`
- **Layer:** L5 ui-components · **Lines:** 100 · **Fan-out:** 4 · **Fan-in:** 3
- **Imports (internal):** `src/components/ui/Button.tsx`, `src/components/ui/LoadingSkeleton.tsx`, `src/components/ui/Notice.tsx`, `src/utils/downloadProgress.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/ui/AsyncState.test.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/LoadingState.test.tsx`

### `src/components/ui/NextQuestions.tsx`
- **Layer:** L5 ui-components · **Lines:** 82 · **Fan-out:** 3 · **Fan-in:** 19
- **Imports (internal):** `src/components/ai/AskAiQuestions.tsx`, `src/types/askAi.ts` *(type)*, `src/types/entities.ts` *(type)*
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/about/AiGuideView.tsx`, `src/components/about/MoreHelpView.tsx`, `src/components/AboutView.tsx`, `src/components/ActivityPageView.tsx`, `src/components/ai/AskAiButton.test.tsx`, `src/components/AppMainRouter.tsx`, `src/components/DashboardsIndexView.tsx`, `src/components/entities/EntitiesExplorerView.tsx`, `src/components/GlossaryView.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/NotFoundView.tsx`, `src/components/records/RecordTypeView.tsx`, `src/components/report/ReportView.tsx`, `src/components/SearchHomeView.tsx`, `src/components/SearchResultsView.tsx`, `src/components/sources/SourceDetailView.tsx`, `src/components/sources/SourcesIndexView.tsx`, `src/components/TopicLensView.tsx`, `src/components/TopicsIndexView.tsx`

### `src/components/ui/Notice.tsx`
- **Layer:** L5 ui-components · **Lines:** 54 · **Fan-out:** 1 · **Fan-in:** 16
- **Imports (internal):** `src/components/ui/StatusBadge.tsx` *(type)*
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/archetype/DossierHeader.tsx`, `src/components/archetype/UnreadSourcesNotice.tsx`, `src/components/blocks/ExecutiveOrderDocumentBlock.tsx`, `src/components/entities/EgoNetworkPanel.tsx`, `src/components/entities/EntityProfile.tsx`, `src/components/entities/PowerDiffView.tsx`, `src/components/entities/ReceiptChain.tsx`, `src/components/entities/SixDegreesView.tsx`, `src/components/home/HomeDashboardsSection.tsx`, `src/components/InsightDashboardView.tsx`, `src/components/report/ReportForm.tsx`, `src/components/SearchResultsView.tsx`, `src/components/ui/AsyncState.tsx`, `src/components/ui/LoadingState.tsx`, `src/components/ui/StaleDataBanner.tsx`, `src/components/VerifyAndCiteDrawer.tsx`

### `src/components/ui/PageContents.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 113 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/components/ui/PageContents.tsx`, `src/components/ui/ShowTheData.tsx`, `src/test/domSetup.ts`
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`, `react`
- **Imported by:** *(none)*

### `src/components/ui/PageContents.tsx`
- **Layer:** L5 ui-components · **Lines:** 183 · **Fan-out:** 1 · **Fan-in:** 11
- **Imports (internal):** `src/hooks/usePageSections.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/about/AboutParts.tsx`, `src/components/blocks/DashboardShell.tsx`, `src/components/DashboardsIndexView.tsx`, `src/components/entities/EntityProfile.tsx`, `src/components/GlossaryView.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/SearchHomeView.tsx`, `src/components/sources/SourceDetailView.tsx`, `src/components/sources/SourcesIndexView.tsx`, `src/components/TopicLensView.tsx`, `src/components/ui/PageContents.test.tsx`

### `src/components/ui/RecordEvidence.tsx`
- **Layer:** L5 ui-components · **Lines:** 27 · **Fan-out:** 3 · **Fan-in:** 10
- **Imports (internal):** `src/components/ui/StatusBadge.tsx`, `src/types/recordEvidence.ts` *(type)*, `src/utils/entities/publicRecords.ts`
- **Imported by:** `src/components/archetype/DossierSources.tsx`, `src/components/entities/ActivityRadar.tsx`, `src/components/entities/EntityProfile.tsx`, `src/components/entities/PowerDiffView.tsx`, `src/components/entities/ProviderOwnershipTree.tsx`, `src/components/entities/ReceiptChain.tsx`, `src/components/entities/StressTestDrawer.tsx`, `src/components/search/SearchDirectoryMatchesSection.tsx`, `src/components/search/SearchSuggestionRow.tsx`, `src/components/VerifyAndCiteDrawer.tsx`

### `src/components/ui/RecordHeading.tsx`
- **Layer:** L5 ui-components · **Lines:** 33 · **Fan-out:** 1 · **Fan-in:** 5
- **Imports (internal):** `src/utils/titleParts.ts`
- **Imported by:** `src/components/AppMainRouter.tsx`, `src/components/archetype/DossierHeader.tsx`, `src/components/entities/EntityDossierView.tsx`, `src/components/entities/EntityProfileHeader.tsx`, `src/components/LiveArchetypeView.tsx`

### `src/components/ui/ResponsiveDataTable.tsx`
- **Layer:** L5 ui-components · **Lines:** 222 · **Fan-out:** 3 · **Fan-in:** 3
- **Imports (internal):** `src/components/ui/ClampedCell.tsx`, `src/components/ui/TermDef.tsx`, `src/hooks/useMediaQuery.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`

### `src/components/ui/SectionHeader.tsx`
- **Layer:** L5 ui-components · **Lines:** 60 · **Fan-out:** 1 · **Fan-in:** 13
- **Imports (internal):** `src/components/ui/TermDef.tsx`
- **Imports (external):** `react`
- **Imported by:** `src/components/archetype/RecordVideosSection.tsx`, `src/components/blocks/ComparisonChartBlock.tsx`, `src/components/blocks/CourtCoalitionsBlock.tsx`, `src/components/blocks/HowWeCountedBlock.tsx`, `src/components/blocks/RuleTimingBlock.tsx`, `src/components/blocks/TakeawaysBlock.tsx`, `src/components/entities/DerivedControllerCard.tsx`, `src/components/entities/ListCard.tsx`, `src/components/entities/PowerDiffView.tsx`, `src/components/entities/ReceiptChain.tsx`, `src/components/entities/SixDegreesView.tsx`, `src/components/sources/SourceCoverageMap.tsx`, `src/components/sources/SourceDetailView.tsx`

### `src/components/ui/ShowMore.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 92 · **Fan-out:** 4 · **Fan-in:** 0
- **Imports (internal):** `src/components/blocks/eo/EoReferencesSection.tsx` *(dyn)*, `src/components/ui/ShowMore.tsx`, `src/test/domSetup.ts`, `src/types/entities.ts` *(type)*
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`, `react`
- **Imported by:** *(none)*

### `src/components/ui/ShowMore.tsx`
- **Layer:** L5 ui-components · **Lines:** 88 · **Fan-out:** 2 · **Fan-in:** 11
- **Imports (internal):** `src/components/ui/Button.tsx`, `src/components/ui/ControlRow.tsx`
- **Imports (external):** `react`, `react-dom`
- **Imported by:** `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/archetype/DossierRelationshipsSection.tsx`, `src/components/archetype/RecordVideosSection.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/blocks/eo/EoReferencesSection.tsx`, `src/components/blocks/tracer/TracerCorridorsTab.tsx`, `src/components/entities/EntityProfileHeader.tsx`, `src/components/entities/ListCard.tsx`, `src/components/records/RecordTypeView.tsx`, `src/components/search/NameAnswerCard.tsx`, `src/components/ui/ShowMore.test.tsx`

### `src/components/ui/ShowTheData.tsx`
- **Layer:** L5 ui-components · **Lines:** 56 · **Fan-out:** 0 · **Fan-in:** 4
- **Imports (internal):** *(none)*
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/InsightDashboardView.tsx`, `src/components/sources/SourceDetailView.tsx`, `src/components/TopicLensView.tsx`, `src/components/ui/PageContents.test.tsx`

### `src/components/ui/SourceLine.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 12 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/components/ui/SourceLine.tsx`
- **Imports (external):** `node:assert/strict`, `node:test`, `react-dom/server`
- **Imported by:** *(none)*

### `src/components/ui/SourceLine.tsx`
- **Layer:** L5 ui-components · **Lines:** 32 · **Fan-out:** 3 · **Fan-in:** 7
- **Imports (internal):** `src/data/sourceRegistry.ts`, `src/utils/destinationModel.ts`, `src/utils/homepageFormatting.ts`
- **Imported by:** `src/components/archetype/AgencyHistorySection.tsx`, `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/archetype/RecordCharts.tsx`, `src/components/archetype/RecordVideosSection.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/search/NameAnswerCard.tsx`, `src/components/ui/SourceLine.test.tsx`

### `src/components/ui/StaleDataBanner.tsx`
- **Layer:** L5 ui-components · **Lines:** 56 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `src/components/ui/Button.tsx`, `src/components/ui/Notice.tsx`, `src/utils/civicPrimitives.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/archetype/DossierHeader.tsx`, `src/components/InsightDashboardView.tsx`

### `src/components/ui/StatGrid.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 96 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/components/ui/StatGrid.tsx`, `src/test/domSetup.ts`
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/components/ui/StatGrid.tsx`
- **Layer:** L5 ui-components · **Lines:** 85 · **Fan-out:** 0 · **Fan-in:** 8
- **Imports (internal):** *(none)*
- **Imports (external):** `react`
- **Imported by:** `src/components/archetype/DossierStatsStrip.tsx`, `src/components/archetype/MemberVotesSection.tsx`, `src/components/blocks/DashboardShell.tsx`, `src/components/entities/EntityProfile.tsx`, `src/components/entities/PowerDiffView.tsx`, `src/components/sources/SourceDetailView.tsx`, `src/components/TopicLensView.tsx`, `src/components/ui/StatGrid.test.tsx`

### `src/components/ui/StatTile.tsx`
- **Layer:** L5 ui-components · **Lines:** 140 · **Fan-out:** 4 · **Fan-in:** 9
- **Imports (internal):** `src/components/ui/TermDef.tsx`, `src/types/coverage.ts` *(type)*, `src/utils/coverageDisplay.ts`, `src/utils/readerText.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/archetype/DossierStatsStrip.tsx`, `src/components/archetype/MemberVotesSection.tsx`, `src/components/blocks/charts/honestCharts.test.tsx` *(dyn)*, `src/components/blocks/DashboardShell.tsx`, `src/components/entities/EntityProfile.tsx`, `src/components/entities/PowerDiffView.tsx`, `src/components/sources/SourceDetailView.tsx`, `src/components/TopicLensView.tsx`, `src/components/ui/TermDef.test.tsx`

### `src/components/ui/StatusBadge.tsx`
- **Layer:** L5 ui-components · **Lines:** 48 · **Fan-out:** 1 · **Fan-in:** 17
- **Imports (internal):** `src/components/ui/TermDef.tsx`
- **Imports (external):** `react`
- **Imported by:** `src/components/blocks/eo/EoReferencesSection.tsx`, `src/components/blocks/explorer/ExplorerFilterBar.tsx`, `src/components/blocks/tracer/TracerCorridorCard.tsx`, `src/components/blocks/tracer/TracerKeystonesTab.tsx`, `src/components/blocks/tracer/TracerSharedConnectorCard.tsx`, `src/components/entities/ConnectionRow.tsx`, `src/components/entities/DerivedControllerCard.tsx`, `src/components/entities/EntityProfileHeader.tsx`, `src/components/entities/PowerDiffView.tsx`, `src/components/entities/ProviderOwnershipTree.tsx`, `src/components/entities/ReceiptChain.tsx`, `src/components/entities/StressTestDrawer.tsx`, `src/components/search/SearchDirectoryMatchesSection.tsx`, `src/components/topic/TopicSections.tsx`, `src/components/ui/CoverageNote.tsx`, `src/components/ui/Notice.tsx` *(type)*, `src/components/ui/RecordEvidence.tsx`

### `src/components/ui/StatutoryLifecycleRail.tsx`
- **Layer:** L5 ui-components · **Lines:** 54 · **Fan-out:** 3 · **Fan-in:** 3
- **Imports (internal):** `src/components/ui/ExternalLink.tsx`, `src/data/sisterSites.ts`, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/components/entities/RecordEvidence.test.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/TopicLensView.tsx`

### `src/components/ui/SuggestionBox.tsx`
- **Layer:** L5 ui-components · **Lines:** 207 · **Fan-out:** 1 · **Fan-in:** 2
- **Imports (internal):** `src/components/ui/ControlRow.tsx`
- **Imports (external):** `react`
- **Imported by:** `src/components/blocks/tracer/TracerNodeAutocomplete.tsx`, `src/components/entities/EntityNameBox.tsx`

### `src/components/ui/TermDef.test.tsx`
- **Layer:** L5 ui-components · **Lines:** 188 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/components/ui/StatTile.tsx`, `src/components/ui/TermDef.tsx`, `src/test/domSetup.ts`
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`, `react`
- **Imported by:** *(none)*

### `src/components/ui/TermDef.tsx`
- **Layer:** L5 ui-components · **Lines:** 320 · **Fan-out:** 2 · **Fan-in:** 45
- **Imports (internal):** `src/components/ui/glossaryClaims.ts`, `src/data/glossaryTerms.ts`
- **Imports (external):** `react`
- **Imported by:** `src/App.tsx`, `src/components/AboutView.tsx`, `src/components/ActionDestination.tsx`, `src/components/ActivityPageView.tsx`, `src/components/ActivityRow.tsx`, `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/archetype/DossierHeader.tsx`, `src/components/archetype/DossierLead.tsx`, `src/components/archetype/DossierLineageAndPaths.tsx`, `src/components/archetype/DossierRelationshipGroupRow.tsx`, `src/components/archetype/MemberVotesSection.tsx`, `src/components/archetype/RecordCharts.tsx`, `src/components/archetype/RecordPassageSection.tsx`, `src/components/blocks/charts/BarList.tsx`, `src/components/blocks/ComparisonChartBlock.tsx`, `src/components/blocks/DashboardShell.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/blocks/HowWeCountedBlock.tsx`, `src/components/blocks/ProportionalBarBlock.tsx`, `src/components/blocks/RecordList.tsx`, `src/components/blocks/ScorecardListBlock.tsx`, `src/components/blocks/table/DataTableCell.tsx`, `src/components/blocks/TakeawaysBlock.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`, `src/components/DashboardsIndexView.tsx`, `src/components/entities/ConnectionRow.tsx`, `src/components/entities/DerivedControllerCard.tsx`, `src/components/entities/EntityProfileHeader.tsx`, `src/components/entities/MetaLine.tsx`, `src/components/entities/PowerDiffView.tsx`, `src/components/entities/ReceiptChain.tsx`, `src/components/home/HomeHeroSection.tsx`, `src/components/home/HomeOnePlaceExample.tsx`, `src/components/search/NameAnswerCard.tsx`, `src/components/SearchResultsView.tsx`, `src/components/sources/SourceDetailView.tsx`, `src/components/topic/TopicSections.tsx`, `src/components/ui/ChartFrame.tsx`, `src/components/ui/CollapsedTableCard.tsx`, `src/components/ui/FilterChip.tsx`, `src/components/ui/ResponsiveDataTable.tsx`, `src/components/ui/SectionHeader.tsx`, `src/components/ui/StatTile.tsx`, `src/components/ui/StatusBadge.tsx`, `src/components/ui/TermDef.test.tsx`

### `src/components/ui/TitleText.tsx`
- **Layer:** L5 ui-components · **Lines:** 8 · **Fan-out:** 1 · **Fan-in:** 11
- **Imports (internal):** `src/utils/titleParts.ts`
- **Imported by:** `src/components/ActionDestination.tsx`, `src/components/ActivityRow.tsx`, `src/components/archetype/DossierRelationshipGroupRow.tsx`, `src/components/archetype/RecordVideosSection.tsx`, `src/components/blocks/visualizers/DumbbellVisual.tsx`, `src/components/blocks/visualizers/RankedBarVisual.tsx`, `src/components/blocks/visualizers/StackedSplitVisual.tsx`, `src/components/DdkEtlDrawer.tsx`, `src/components/records/RecordTypeView.tsx`, `src/components/search/SearchDirectoryMatchesSection.tsx`, `src/components/ui/ExternalLink.tsx`

### `src/components/ui/VideoPlayer.tsx`
- **Layer:** L5 ui-components · **Lines:** 113 · **Fan-out:** 2 · **Fan-in:** 1
- **Imports (internal):** `src/components/ui/ExternalLink.tsx`, `src/utils/videoSources.ts`
- **Imports (external):** `lucide-react`, `react`
- **Imported by:** `src/components/archetype/RecordVideosSection.tsx`

### `src/components/VerifyAndCiteDrawer.tsx`
- **Layer:** L5 ui-components · **Lines:** 69 · **Fan-out:** 7 · **Fan-in:** 5
- **Imports (internal):** `src/components/ui/Button.tsx`, `src/components/ui/CopyButton.tsx`, `src/components/ui/EvidenceDrawer.tsx`, `src/components/ui/Notice.tsx`, `src/components/ui/RecordEvidence.tsx`, `src/types/recordEvidence.ts` *(type)*, `src/utils/entities/witnessPack.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/CopyCitation.tsx`, `src/components/entities/ActivityRadar.tsx`, `src/components/entities/EntityProfile.tsx`, `src/components/entities/ReceiptChain.tsx`, `src/components/entities/RecordEvidence.test.tsx`

### `src/config/catalogUrls.ts`
- **Layer:** L0 config · **Lines:** 103 · **Fan-out:** 0 · **Fan-in:** 53
- **Imports (internal):** *(none)*
- **Imported by:** `scripts/check-live-spec.ts`, `scripts/check-page-weight.ts`, `scripts/check-schemas.ts`, `scripts/check-ux.ts`, `scripts/liveGates.test.ts`, `scripts/sourceTables.ts`, `src/components/ai/AiAppGuide.tsx`, `src/components/ai/AskAiButton.test.tsx`, `src/components/blocks/tracer/tracer.test.tsx`, `src/components/entities/EntitiesExplorerView.tsx`, `src/components/entities/PowerDiffView.test.tsx`, `src/components/entities/PowerDiffView.tsx`, `src/components/entities/SixDegreesView.tsx`, `src/server/core/sourceBlocks.test.ts`, `src/server/crsTopicData.ts`, `src/server/dossiers/dossierHelpers.test.ts`, `src/server/dossiers/searchByWord.test.ts`, `src/server/dossiers/unreadableSources.test.ts`, `src/server/explorers/datasets/relationshipSourceRows.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/agencyDescriptions.ts`, `src/server/graph/committeeTitles.ts`, `src/server/graph/congressRoster.ts`, `src/server/graph/eoArchive.ts`, `src/server/graph/graphStore.ts`, `src/server/manifestService.test.ts`, `src/server/manifestService.ts`, `src/server/publish/aidDetails.ts`, `src/server/publish/billPageFiles.test.ts`, `src/server/publish/entityShardResolver.test.ts`, `src/server/publish/entityShardResolver.ts`, `src/server/recordOpenings.test.ts`, `src/server/sources/catalogPublication.ts`, `src/utils/aiPromptBuilder.test.ts`, `src/utils/aiPromptBuilder.ts`, `src/utils/api.ts`, `src/utils/connectionFinder.ts`, `src/utils/ddkBridge.ts`, `src/utils/ddkFetch.ts`, `src/utils/ddkSearchEngine.ts`, `src/utils/entities/ddkGraphClient.ts`, `src/utils/entities/evidenceSources.ts`, `src/utils/entities/graphEvidence.test.ts`, `src/utils/entities/graphFindings.ts`, `src/utils/entities/graphRequest.ts`, `src/utils/entities/graphSession.test.ts`, `src/utils/entities/manifest.ts`, `src/utils/entities/powerDiff.ts`, `src/utils/entities/shardConfig.ts`, `src/utils/entities/witnessPack.ts`, `src/utils/federationGraph.ts`, `src/utils/precomputedTrails.ts`, `src/utils/sisterLinks.test.ts`

### `src/config/nameLookup.ts`
- **Layer:** L0 config · **Lines:** 11 · **Fan-out:** 0 · **Fan-in:** 1
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/publish/nameAnswers.ts`

### `src/config/reportForm.ts`
- **Layer:** L0 config · **Lines:** 16 · **Fan-out:** 0 · **Fan-in:** 3
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/report/ReportForm.tsx`, `src/data/reportForm.test.ts`, `src/hooks/useBotCheck.ts`

### `src/config/siteLinks.ts`
- **Layer:** L0 config · **Lines:** 3 · **Fan-out:** 0 · **Fan-in:** 5
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/about/AiGuideView.tsx`, `src/components/AboutView.tsx`, `src/components/ai/AskAiDialog.tsx`, `src/components/ai/AskAiQuestions.tsx`, `src/components/home/HomeCatalogAccessStrip.tsx`

### `src/context/CivicNavigationContext.tsx`
- **Layer:** L4 context · **Lines:** 38 · **Fan-out:** 1 · **Fan-in:** 5
- **Imports (internal):** `src/types/navigation.ts` *(type)*
- **Imports (external):** `react`
- **Imported by:** `src/App.tsx`, `src/components/ActionDestination.tsx`, `src/components/blocks/charts/BarLineComboChart.tsx`, `src/components/pageParts.test.tsx`, `src/hooks/useCivicRouter.ts` *(type)*

### `src/data/aboutPages.ts`
- **Layer:** L2 data · **Lines:** 18 · **Fan-out:** 1 · **Fan-in:** 9
- **Imports (internal):** `src/data/siteName.ts`
- **Imported by:** `scripts/build-share-pages.ts`, `src/components/about/AboutParts.tsx`, `src/components/about/AiGuideView.tsx`, `src/components/about/MoreHelpView.tsx`, `src/components/AboutView.tsx`, `src/components/AppMainRouter.tsx`, `src/hooks/routeLabels.ts`, `src/utils/destinationModel.ts`, `src/utils/sharePages.ts` *(type)*

### `src/data/archetypeRegistry.ts`
- **Layer:** L2 data · **Lines:** 294 · **Fan-out:** 2 · **Fan-in:** 50
- **Imports (internal):** `src/data/recordDefinitions.ts`, `src/types/navigation.ts` *(type)*
- **Imported by:** `scripts/check-coverage.ts`, `scripts/check-data.ts`, `scripts/liveGates.test.ts`, `src/components/ActivityRow.tsx`, `src/components/archetype/DossierHeader.tsx`, `src/server/dossiers/archetypes/addedRecords.test.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts` *(type)*, `src/server/dossiers/archetypes/courtCaseDossier.ts` *(type)*, `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/archetypes/entityGraphResolver.ts` *(type)*, `src/server/dossiers/archetypes/entityPages.test.ts`, `src/server/dossiers/archetypes/executiveOrderDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalJudgeDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalRuleDossier.ts` *(type)*, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts` *(type)*, `src/server/dossiers/archetypes/healthcareProviderDossier.ts` *(type)*, `src/server/dossiers/archetypes/hearingVideoDossier.ts` *(type)*, `src/server/dossiers/archetypes/hospitalResearchDossier.ts` *(type)*, `src/server/dossiers/archetypes/judgeIdentity.test.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts` *(type)*, `src/server/dossiers/archetypes/nonprofit527Dossier.ts` *(type)*, `src/server/dossiers/archetypes/pacCommitteeDossier.ts` *(type)*, `src/server/dossiers/archetypes/partDDrugDossier.ts` *(type)*, `src/server/dossiers/archetypes/peopleAndProviders.test.ts`, `src/server/dossiers/archetypes/placeDistrictDossier.ts` *(type)*, `src/server/dossiers/archetypes/placesMoneyAndLaws.test.ts`, `src/server/dossiers/archetypes/popularActDossier.ts` *(type)*, `src/server/dossiers/archetypes/recordPages.test.ts`, `src/server/dossiers/archetypes/ruleDocuments.test.ts`, `src/server/dossiers/batch1Dossiers.test.ts`, `src/server/dossiers/definedRecords/buildDefinedRecord.ts` *(type)*, `src/server/dossiers/definedRecords/definedRecords.test.ts`, `src/server/dossiers/definedRecords/nonprofit.test.ts`, `src/server/dossiers/definedRecords/rulesAndLaws.test.ts`, `src/server/dossiers/dossierContext.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts` *(type)*, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.test.ts`, `src/server/dossiers/registry.ts`, `src/server/dossiers/sameNameChoices.ts` *(type)*, `src/server/dossiers/searchByWord.test.ts`, `src/server/dossiers/unreadableSources.test.ts`, `src/server/liveDataReadiness.test.ts`, `src/server/publish/countryJoins.test.ts`, `src/server/publish/sitePages.ts`, `src/utils/atAGlanceSummary.test.ts`, `src/utils/ddkSearchEngine.ts`, `src/utils/graphKernel.test.ts`, `src/utils/precomputedTrails.test.ts`, `src/utils/siteSearch.ts`

### `src/data/cfrCitations.test.ts`
- **Layer:** L2 data · **Lines:** 21 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/data/cfrCitations.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/data/cfrCitations.ts`
- **Layer:** L2 data · **Lines:** 18 · **Fan-out:** 0 · **Fan-in:** 6
- **Imports (internal):** *(none)*
- **Imported by:** `src/data/cfrCitations.test.ts`, `src/data/recordDefinitions.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/definedRecords/cfrPart.ts`, `src/server/publish/lookupJoins.ts`, `src/utils/nameLookup.ts`

### `src/data/connectionGroups.ts`
- **Layer:** L2 data · **Lines:** 334 · **Fan-out:** 1 · **Fan-in:** 15
- **Imports (internal):** `src/types/spicyEntities.ts` *(type)*
- **Imported by:** `scripts/dataTruthCases.ts`, `src/components/archetype/MoreConnectionsSection.tsx`, `src/components/entities/EntityProfile.tsx`, `src/components/entities/PowerDiffView.tsx`, `src/data/spicyEntitiesMeta.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/recordScope.test.ts`, `src/server/graph/recordScope.ts`, `src/utils/entities/connectionLists.ts`, `src/utils/entities/graphCore.ts`, `src/utils/entities/graphEgo.ts`, `src/utils/entities/graphSession.ts`, `src/utils/entities/moreConnections.ts`, `src/utils/spicyEntitiesClient.test.ts`, `src/utils/spicyEntitiesGraph.test.ts`

### `src/data/countries.test.ts`
- **Layer:** L2 data · **Lines:** 14 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/data/countries.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/data/countries.ts`
- **Layer:** L2 data · **Lines:** 59 · **Fan-out:** 0 · **Fan-in:** 6
- **Imports (internal):** *(none)*
- **Imported by:** `scripts/valueSweeps.ts`, `src/data/countries.test.ts`, `src/data/recordDefinitions.ts`, `src/server/dossiers/definedRecords/country.ts`, `src/server/publish/countryJoins.ts`, `src/server/publish/searchNames.ts`

### `src/data/dashboardCatalog.ts`
- **Layer:** L2 data · **Lines:** 441 · **Fan-out:** 0 · **Fan-in:** 35
- **Imports (internal):** *(none)*
- **Imported by:** `scripts/build-share-pages.ts`, `scripts/check-ia.ts`, `scripts/check-visual.ts`, `scripts/checkIaPart3.ts`, `scripts/dataTruthCases.ts`, `scripts/docs.test.ts`, `scripts/liveGates.test.ts`, `src/components/AppMainRouter.tsx`, `src/components/blocks/DashboardShell.tsx`, `src/components/DashboardsIndexView.tsx`, `src/components/entities/RecordEvidence.test.tsx`, `src/components/home/HomeDashboardsSection.tsx`, `src/components/InsightDashboardView.tsx`, `src/components/sources/SourcesIndexView.tsx`, `src/components/ui/CoverageNote.tsx` *(type)*, `src/data/dashboardDirectory.ts`, `src/server/insights/mergedInsights.ts`, `src/server/liveDataReadiness.test.ts`, `src/server/liveInsightsService.ts`, `src/server/publish/sitePages.ts`, `src/server/sources/sourceCoverage.test.ts`, `src/server/topicBriefing.ts`, `src/utils/aiQuestions.test.ts`, `src/utils/aiQuestions.ts`, `src/utils/atAGlanceSummary.test.ts`, `src/utils/atAGlanceSummary.ts`, `src/utils/dashboardNextQuestions.test.ts`, `src/utils/dashboardNextQuestions.ts`, `src/utils/dashboardUx.test.ts`, `src/utils/dossierAppearsIn.ts`, `src/utils/nextQuestions.coverage.test.ts`, `src/utils/precomputedTrails.test.ts`, `src/utils/profileCopy.test.ts`, `src/utils/searchQuery.ts`, `src/utils/sisterLinks.test.ts`

### `src/data/dashboardDirectory.ts`
- **Layer:** L2 data · **Lines:** 190 · **Fan-out:** 3 · **Fan-in:** 42
- **Imports (internal):** `src/data/dashboardCatalog.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*
- **Imported by:** `scripts/check-ia.ts`, `scripts/check-live-spec.ts`, `scripts/check-search.ts`, `src/components/ActivityPageView.tsx`, `src/components/ActivityRow.tsx`, `src/components/App.test.tsx`, `src/components/AppMainRouter.tsx`, `src/components/InsightDashboardView.tsx`, `src/components/pageParts.test.tsx`, `src/components/SearchResultsView.test.tsx`, `src/components/sources/SourceDetailView.tsx`, `src/data/expandedInsightsRegistry.ts`, `src/hooks/routeLabels.ts`, `src/hooks/useCivicAppBootstrap.ts`, `src/hooks/useCivicRouter.test.tsx`, `src/server/chartTableFilters.test.ts`, `src/server/discovery.test.ts`, `src/server/dossiers/linkValidator.test.ts`, `src/server/explorers/explorerTransforms.test.ts`, `src/server/insightBuilders.test.ts`, `src/server/insights/core/coreTransforms.test.ts`, `src/server/insights/extended/awardRecipients.test.ts`, `src/server/insights/extended/campaignFundraisers.test.ts`, `src/server/insights/extended/disclosureAndCourtTransforms.test.ts`, `src/server/insights/extended/extendedTransforms.test.ts`, `src/server/insights/mergedInsights.sources.test.ts`, `src/server/insights/mergedInsights.test.ts`, `src/server/liveDataReadiness.test.ts`, `src/server/liveInsightsService.test.ts`, `src/server/liveInsightsService.ts`, `src/server/pageHalvesAgree.test.ts`, `src/server/secEnforcement.test.ts`, `src/utils/dashboardCatalogCopy.test.ts`, `src/utils/dashboardUx.test.ts`, `src/utils/downloadFile.ts`, `src/utils/explorerPages.ts`, `src/utils/graphKernel.test.ts`, `src/utils/homepageFormatting.ts`, `src/utils/pageNextQuestions.test.ts`, `src/utils/pageNextQuestions.ts`, `src/utils/searchMatching.test.ts`, `src/utils/siteSearch.ts`

### `src/data/docketNumbers.ts`
- **Layer:** L2 data · **Lines:** 19 · **Fan-out:** 0 · **Fan-in:** 4
- **Imports (internal):** *(none)*
- **Imported by:** `src/data/recordDefinitions.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/definedRecords/rulesAndLaws.test.ts`, `src/utils/officialUrlComposer.ts`

### `src/data/expandedInsightsRegistry.ts`
- **Layer:** L2 data · **Lines:** 122 · **Fan-out:** 2 · **Fan-in:** 2
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/types/visualizations.ts` *(type)*
- **Imported by:** `src/server/insights/expanded/registry.ts`, `src/utils/graphKernel.test.ts`

### `src/data/glossary/acronyms.ts`
- **Layer:** L2 data · **Lines:** 378 · **Fan-out:** 1 · **Fan-in:** 1
- **Imports (internal):** `src/types/glossary.ts` *(type)*
- **Imported by:** `src/data/glossaryTerms.ts`

### `src/data/glossary/connections.ts`
- **Layer:** L2 data · **Lines:** 78 · **Fan-out:** 1 · **Fan-in:** 1
- **Imports (internal):** `src/types/glossary.ts` *(type)*
- **Imported by:** `src/data/glossaryTerms.ts`

### `src/data/glossary/government.ts`
- **Layer:** L2 data · **Lines:** 207 · **Fan-out:** 1 · **Fan-in:** 1
- **Imports (internal):** `src/types/glossary.ts` *(type)*
- **Imported by:** `src/data/glossaryTerms.ts`

### `src/data/glossary/money.ts`
- **Layer:** L2 data · **Lines:** 245 · **Fan-out:** 1 · **Fan-in:** 1
- **Imports (internal):** `src/types/glossary.ts` *(type)*
- **Imported by:** `src/data/glossaryTerms.ts`

### `src/data/glossaryTerms.ts`
- **Layer:** L2 data · **Lines:** 107 · **Fan-out:** 5 · **Fan-in:** 3
- **Imports (internal):** `src/data/glossary/acronyms.ts`, `src/data/glossary/connections.ts`, `src/data/glossary/government.ts`, `src/data/glossary/money.ts`, `src/types/glossary.ts` *(type)*
- **Imported by:** `src/components/GlossaryView.tsx`, `src/components/ui/TermDef.tsx`, `src/utils/glossaryTerms.test.ts`

### `src/data/lawAcronyms.ts`
- **Layer:** L2 data · **Lines:** 56 · **Fan-out:** 0 · **Fan-in:** 2
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/publish/nameAnswers.ts`, `src/utils/searchQuery.ts`

### `src/data/nonprofitFields.ts`
- **Layer:** L2 data · **Lines:** 27 · **Fan-out:** 0 · **Fan-in:** 1
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/dossiers/definedRecords/nonprofit.ts`

### `src/data/recordDefinitions.ts`
- **Layer:** L2 data · **Lines:** 423 · **Fan-out:** 5 · **Fan-in:** 22
- **Imports (internal):** `src/data/cfrCitations.ts`, `src/data/countries.ts`, `src/data/docketNumbers.ts`, `src/data/usCodeCitations.ts`, `src/types/navigation.ts`
- **Imports (external):** `lucide-react`
- **Imported by:** `scripts/sampleRecords.ts`, `src/components/LiveArchetypeView.tsx`, `src/data/archetypeRegistry.ts`, `src/data/recordTypeLabels.ts`, `src/server/dossiers/definedRecords/buildDefinedRecord.ts`, `src/server/dossiers/definedRecords/crsReport.ts`, `src/server/dossiers/definedRecords/definedRecords.test.ts`, `src/server/dossiers/linkValidator.ts`, `src/server/publish/searchNames.ts`, `src/utils/dataTypeVisuals.ts`, `src/utils/ddkSearchEngine.ts`, `src/utils/dossierAppearsIn.ts`, `src/utils/entities/evidenceSources.ts`, `src/utils/officialRecordLinks.ts`, `src/utils/officialUrlComposer.ts`, `src/utils/pageNextQuestions.ts`, `src/utils/recordNextQuestions.ts`, `src/utils/recordQuestionCatalog.ts`, `src/utils/resolver.ts`, `src/utils/searchQuery.ts`, `src/utils/searchRanking.ts`, `src/utils/siteSearch.ts`

### `src/data/recordTypeLabels.ts`
- **Layer:** L2 data · **Lines:** 60 · **Fan-out:** 2 · **Fan-in:** 10
- **Imports (internal):** `src/data/recordDefinitions.ts`, `src/types/navigation.ts` *(type)*
- **Imported by:** `src/components/AppMainRouter.tsx`, `src/components/archetype/DossierHeader.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/records/RecordTypeView.tsx`, `src/hooks/routeLabels.ts`, `src/server/dossiers/dossierContext.ts`, `src/utils/aiQuestions.ts`, `src/utils/atAGlanceSummary.test.ts`, `src/utils/profileAtAGlance.ts`, `src/utils/recordNextQuestions.ts`

### `src/data/reportForm.test.ts`
- **Layer:** L2 data · **Lines:** 40 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/config/reportForm.ts`, `src/data/reportForm.json`
- **Imports (external):** `@formspec-org/engine/init-formspec-engine`, `@formspec-org/engine/render`, `@formspec-org/types`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/data/searchAliases.ts`
- **Layer:** L2 data · **Lines:** 554 · **Fan-out:** 1 · **Fan-in:** 3
- **Imports (internal):** `src/types/navigation.ts` *(type)*
- **Imported by:** `src/hooks/useSearchResults.ts`, `src/server/dossiers/batch1Dossiers.test.ts`, `src/utils/searchQuery.ts`

### `src/data/searchStartRecords.ts`
- **Layer:** L2 data · **Lines:** 72 · **Fan-out:** 1 · **Fan-in:** 2
- **Imports (internal):** `src/types/navigation.ts` *(type)*
- **Imported by:** `src/components/home/HomeHeroSection.tsx`, `src/components/search/SearchStart.tsx`

### `src/data/sisterSites.ts`
- **Layer:** L2 data · **Lines:** 42 · **Fan-out:** 1 · **Fan-in:** 5
- **Imports (internal):** `src/data/siteName.ts`
- **Imported by:** `src/App.tsx`, `src/components/App.test.tsx`, `src/components/SisterSites.tsx`, `src/components/ui/StatutoryLifecycleRail.tsx`, `src/utils/sisterLinks.ts`

### `src/data/siteName.test.ts`
- **Layer:** L2 data · **Lines:** 14 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/data/siteName.ts`
- **Imports (external):** `node:assert/strict`, `node:fs`, `node:test`
- **Imported by:** *(none)*

### `src/data/siteName.ts`
- **Layer:** L2 data · **Lines:** 37 · **Fan-out:** 0 · **Fan-in:** 25
- **Imports (internal):** *(none)*
- **Imported by:** `scripts/build-share-pages.ts`, `scripts/iaDomChecks.ts`, `src/App.tsx`, `src/components/about/AiGuideView.tsx`, `src/components/about/MoreHelpView.tsx`, `src/components/AboutView.tsx`, `src/components/App.test.tsx`, `src/components/AppMainRouter.tsx`, `src/components/archetype/DossierLead.tsx`, `src/components/CustomAnalysisNote.tsx`, `src/components/entities/EntitiesExplorerView.tsx`, `src/components/Header.tsx`, `src/components/home/HomeHeroSection.tsx`, `src/components/home/homeSections.test.tsx`, `src/components/report/ReportView.tsx`, `src/data/aboutPages.ts`, `src/data/sisterSites.ts`, `src/data/siteName.test.ts`, `src/hooks/routeLabels.ts`, `src/hooks/useArchetypeDossier.ts`, `src/server/insights/expanded/hearingIntelligenceExpandedInsight.ts`, `src/utils/citation.ts`, `src/utils/sharePages.test.ts`, `src/utils/sharePages.ts`, `src/utils/sourceTableNames.ts`

### `src/data/sourceRegistry.ts`
- **Layer:** L2 data · **Lines:** 39 · **Fan-out:** 4 · **Fan-in:** 14
- **Imports (internal):** `src/data/sources/agencyAndCourtSources.ts`, `src/data/sources/congressSources.ts`, `src/data/sources/moneySources.ts`, `src/types/sources.ts` *(type)*
- **Imported by:** `scripts/check-ia.ts`, `src/components/AppMainRouter.tsx`, `src/components/archetype/UnreadSourcesNotice.tsx`, `src/components/blocks/CatalogTablesBlock.tsx`, `src/components/blocks/HowWeCountedBlock.tsx`, `src/components/sources/SourceDetailView.tsx`, `src/components/sources/sourcePages.test.tsx`, `src/components/sources/SourcesIndexView.tsx`, `src/components/ui/SourceLine.tsx`, `src/hooks/routeLabels.ts`, `src/server/publish/sitePages.ts`, `src/server/sources/sourceCoverage.test.ts`, `src/server/sources/sourceCoverageService.ts`, `src/utils/citation.ts`

### `src/data/sources/agencyAndCourtSources.ts`
- **Layer:** L2 data · **Lines:** 317 · **Fan-out:** 1 · **Fan-in:** 1
- **Imports (internal):** `src/types/sources.ts` *(type)*
- **Imported by:** `src/data/sourceRegistry.ts`

### `src/data/sources/congressSources.ts`
- **Layer:** L2 data · **Lines:** 215 · **Fan-out:** 1 · **Fan-in:** 1
- **Imports (internal):** `src/types/sources.ts` *(type)*
- **Imported by:** `src/data/sourceRegistry.ts`

### `src/data/sources/moneySources.ts`
- **Layer:** L2 data · **Lines:** 389 · **Fan-out:** 1 · **Fan-in:** 1
- **Imports (internal):** `src/types/sources.ts` *(type)*
- **Imported by:** `src/data/sourceRegistry.ts`

### `src/data/spicyEntitiesMeta.ts`
- **Layer:** L2 data · **Lines:** 458 · **Fan-out:** 2 · **Fan-in:** 18
- **Imports (internal):** `src/data/connectionGroups.ts`, `src/types/spicyEntities.ts` *(type)*
- **Imported by:** `src/components/entities/DerivedControllerCard.tsx`, `src/components/entities/EntityProfileHeader.tsx`, `src/components/entities/ReceiptChain.tsx`, `src/utils/entities/connectionLists.ts`, `src/utils/entities/dossierHelpers.ts`, `src/utils/entities/dossierRelationships.ts`, `src/utils/entities/evidenceSources.ts`, `src/utils/entities/format.ts`, `src/utils/entities/graphCore.ts`, `src/utils/entities/graphEgo.ts`, `src/utils/entities/graphPaths.ts`, `src/utils/entities/graphSession.test.ts`, `src/utils/entities/graphSession.ts`, `src/utils/entities/manifest.ts`, `src/utils/entities/tableReads.ts`, `src/utils/entities/transport.ts`, `src/utils/spicyEntitiesClient.test.ts`, `src/utils/spicyEntitiesGraph.test.ts`

### `src/data/usCodeCitations.test.ts`
- **Layer:** L2 data · **Lines:** 28 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/data/usCodeCitations.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/data/usCodeCitations.ts`
- **Layer:** L2 data · **Lines:** 27 · **Fan-out:** 0 · **Fan-in:** 7
- **Imports (internal):** *(none)*
- **Imported by:** `src/data/recordDefinitions.ts`, `src/data/usCodeCitations.test.ts`, `src/server/dossiers/archetypes/popularActDossier.ts`, `src/server/dossiers/definedRecords/agencyLawsuit.ts`, `src/server/dossiers/definedRecords/lawChanges.ts`, `src/server/dossiers/definedRecords/usCodeSection.ts`, `src/server/publish/lookupJoins.ts`

### `src/data/usCodeTitles.ts`
- **Layer:** L2 data · **Lines:** 57 · **Fan-out:** 0 · **Fan-in:** 1
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/dossiers/definedRecords/usCodeSection.ts`

### `src/hooks/domSetup.test.ts`
- **Layer:** L4 hooks · **Lines:** 37 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/test/domSetup.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/hooks/routeHistory.ts`
- **Layer:** L4 hooks · **Lines:** 41 · **Fan-out:** 1 · **Fan-in:** 4
- **Imports (internal):** `src/utils/destinationModel.ts` *(type)*
- **Imported by:** `src/hooks/routeLabels.ts` *(type)*, `src/hooks/useCivicRouter.test.tsx` *(type)*, `src/hooks/useCivicRouter.ts`, `src/hooks/useScrollRestoration.ts`

### `src/hooks/routeLabels.ts`
- **Layer:** L4 hooks · **Lines:** 171 · **Fan-out:** 11 · **Fan-in:** 1
- **Imports (internal):** `src/data/aboutPages.ts`, `src/data/dashboardDirectory.ts`, `src/data/recordTypeLabels.ts`, `src/data/siteName.ts`, `src/data/sourceRegistry.ts`, `src/hooks/routeHistory.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/dataTypeVisuals.ts`, `src/utils/destinationModel.ts` *(type)*
- **Imported by:** `src/hooks/useCivicRouter.ts`

### `src/hooks/searchRequests.test.ts`
- **Layer:** L4 hooks · **Lines:** 60 · **Fan-out:** 4 · **Fan-in:** 0
- **Imports (internal):** `src/hooks/searchRequests.ts`, `src/test/searchAnswer.ts`, `src/utils/ddkSearchEngine.ts`, `src/utils/multiCatalogClient.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/hooks/searchRequests.ts`
- **Layer:** L4 hooks · **Lines:** 136 · **Fan-out:** 4 · **Fan-in:** 3
- **Imports (internal):** `src/types/entities.ts` *(type)*, `src/utils/multiCatalogClient.ts`, `src/utils/ttlCache.ts`, `src/utils/userSafeError.ts`
- **Imports (external):** `react`
- **Imported by:** `src/hooks/searchRequests.test.ts`, `src/hooks/useSearchBarState.ts`, `src/hooks/useSearchResults.ts`

### `src/hooks/useArchetypeDossier.ts`
- **Layer:** L4 hooks · **Lines:** 371 · **Fan-out:** 11 · **Fan-in:** 2
- **Imports (internal):** `src/data/siteName.ts`, `src/hooks/useSlowLoading.ts`, `src/types/entities.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/dataTypeVisuals.ts`, `src/utils/destinationModel.ts` *(type)*, `src/utils/formatters.ts`, `src/utils/multiCatalogClient.ts`, `src/utils/relationshipGrouping.ts`, `src/utils/userSafeError.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/archetype/DossierRelationshipsSection.tsx` *(type)*, `src/components/LiveArchetypeView.tsx`

### `src/hooks/useBotCheck.ts`
- **Layer:** L4 hooks · **Lines:** 95 · **Fan-out:** 1 · **Fan-in:** 1
- **Imports (internal):** `src/config/reportForm.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/report/ReportForm.tsx`

### `src/hooks/useCivicAppBootstrap.ts`
- **Layer:** L4 hooks · **Lines:** 227 · **Fan-out:** 11 · **Fan-in:** 3
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/hooks/useLazyResource.ts`, `src/hooks/useSlowLoading.ts`, `src/types/catalog.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/ddkBridge.ts`, `src/utils/destinationModel.ts` *(type)*, `src/utils/liveInsightsClient.ts`, `src/utils/multiCatalogClient.ts`, `src/utils/userSafeError.ts`
- **Imports (external):** `react`
- **Imported by:** `src/App.tsx`, `src/components/AppMainRouter.tsx` *(type)*, `src/hooks/useCivicRouter.test.tsx` *(type)*

### `src/hooks/useCivicRouter.test.tsx`
- **Layer:** L4 hooks · **Lines:** 715 · **Fan-out:** 7 · **Fan-in:** 0
- **Imports (internal):** `src/components/AppMainRouter.tsx`, `src/data/dashboardDirectory.ts`, `src/hooks/routeHistory.ts` *(type)*, `src/hooks/useCivicAppBootstrap.ts` *(type)*, `src/hooks/useCivicRouter.ts`, `src/test/domSetup.ts`, `src/types/entities.ts` *(type)*
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`, `react`
- **Imported by:** *(none)*

### `src/hooks/useCivicRouter.ts`
- **Layer:** L4 hooks · **Lines:** 655 · **Fan-out:** 9 · **Fan-in:** 4
- **Imports (internal):** `src/context/CivicNavigationContext.tsx` *(type)*, `src/hooks/routeHistory.ts`, `src/hooks/routeLabels.ts`, `src/hooks/useScrollRestoration.ts`, `src/hooks/useUrlWidgetParams.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/spicyEntities.ts` *(type)*, `src/utils/destinationModel.ts`
- **Imports (external):** `react`
- **Imported by:** `src/App.tsx`, `src/components/AppMainRouter.tsx` *(type)*, `src/components/DashboardsIndexView.tsx`, `src/hooks/useCivicRouter.test.tsx`

### `src/hooks/useConnectionTracer.test.tsx`
- **Layer:** L4 hooks · **Lines:** 116 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/hooks/useConnectionTracer.ts`, `src/test/domSetup.ts`
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/hooks/useConnectionTracer.ts`
- **Layer:** L4 hooks · **Lines:** 414 · **Fan-out:** 7 · **Fan-in:** 7
- **Imports (internal):** `src/hooks/useSlowLoading.ts`, `src/hooks/useUrlWidgetParams.ts`, `src/types/graph.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/corridorGrouping.ts`, `src/utils/multiCatalogClient.ts`, `src/utils/userSafeError.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/blocks/ConnectionTracerBlock.tsx`, `src/components/blocks/tracer/TracerCorridorCard.tsx`, `src/components/blocks/tracer/TracerNodeLink.tsx`, `src/components/blocks/tracer/TracerSharedConnectorCard.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/SearchResultsView.tsx`, `src/hooks/useConnectionTracer.test.tsx`

### `src/hooks/useDdkDrawerState.test.tsx`
- **Layer:** L4 hooks · **Lines:** 60 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/hooks/useDdkDrawerState.ts`, `src/test/domSetup.ts`, `src/types/catalog.ts` *(type)*
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/hooks/useDdkDrawerState.ts`
- **Layer:** L4 hooks · **Lines:** 304 · **Fan-out:** 9 · **Fan-in:** 3
- **Imports (internal):** `src/hooks/useSlowLoading.ts`, `src/types/catalog.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/ddkBridge.ts`, `src/utils/drawerSnippetBuilder.ts`, `src/utils/federationGraph.ts`, `src/utils/homepageFormatting.ts`, `src/utils/multiCatalogClient.ts`, `src/utils/userSafeError.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/DdkEtlDrawer.tsx`, `src/components/drawer/DrawerOutputPanel.tsx` *(type)*, `src/hooks/useDdkDrawerState.test.tsx`

### `src/hooks/useLazyResource.ts`
- **Layer:** L4 hooks · **Lines:** 70 · **Fan-out:** 2 · **Fan-in:** 6
- **Imports (internal):** `src/hooks/useSlowLoading.ts`, `src/utils/userSafeError.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/archetype/MemberVotesSection.tsx`, `src/components/archetype/MoreConnectionsSection.tsx`, `src/components/records/RecordTypeView.tsx`, `src/components/sources/SourceDetailView.tsx`, `src/components/sources/SourcesIndexView.tsx`, `src/hooks/useCivicAppBootstrap.ts`

### `src/hooks/useLiveExplorer.test.tsx`
- **Layer:** L4 hooks · **Lines:** 115 · **Fan-out:** 4 · **Fan-in:** 0
- **Imports (internal):** `src/hooks/useLiveExplorer.ts`, `src/test/domSetup.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`, `react`
- **Imported by:** *(none)*

### `src/hooks/useLiveExplorer.ts`
- **Layer:** L4 hooks · **Lines:** 187 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `src/hooks/useSlowLoading.ts`, `src/types/entities.ts` *(type)*, `src/utils/destinationModel.ts` *(type)*, `src/utils/explorerPages.ts`, `src/utils/multiCatalogClient.ts`, `src/utils/userSafeError.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/blocks/UnifiedLiveExplorerBlock.tsx`, `src/hooks/useLiveExplorer.test.tsx`

### `src/hooks/useMediaQuery.ts`
- **Layer:** L4 hooks · **Lines:** 31 · **Fan-out:** 0 · **Fan-in:** 12
- **Imports (internal):** *(none)*
- **Imports (external):** `react`
- **Imported by:** `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/archetype/DossierRelationshipsSection.tsx`, `src/components/archetype/EvidenceTableControls.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/blocks/explorer/ExplorerFilterBar.tsx`, `src/components/blocks/table/DataTableToolbar.tsx`, `src/components/blocks/table/PhoneTableTools.tsx`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`, `src/components/entities/ListCard.tsx`, `src/components/home/HomeHeroSection.tsx`, `src/components/ui/ResponsiveDataTable.tsx`, `src/hooks/useSearchBarState.ts`

### `src/hooks/usePageSections.ts`
- **Layer:** L4 hooks · **Lines:** 112 · **Fan-out:** 1 · **Fan-in:** 1
- **Imports (internal):** `src/utils/destinationModel.ts`
- **Imports (external):** `react`, `react-dom`
- **Imported by:** `src/components/ui/PageContents.tsx`

### `src/hooks/useScrollRestoration.ts`
- **Layer:** L4 hooks · **Lines:** 117 · **Fan-out:** 1 · **Fan-in:** 1
- **Imports (internal):** `src/hooks/routeHistory.ts`
- **Imports (external):** `react`
- **Imported by:** `src/hooks/useCivicRouter.ts`

### `src/hooks/useSearchBarState.ts`
- **Layer:** L4 hooks · **Lines:** 316 · **Fan-out:** 7 · **Fan-in:** 2
- **Imports (internal):** `src/hooks/searchRequests.ts`, `src/hooks/useMediaQuery.ts`, `src/hooks/useSlowLoading.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/sitePages.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/search/SearchSuggestionRow.tsx` *(type)*, `src/components/SearchBar.tsx`

### `src/hooks/useSearchResults.ts`
- **Layer:** L4 hooks · **Lines:** 175 · **Fan-out:** 7 · **Fan-in:** 1
- **Imports (internal):** `src/data/searchAliases.ts`, `src/hooks/searchRequests.ts`, `src/hooks/useSlowLoading.ts`, `src/types/entities.ts` *(type)*, `src/types/nameLookup.ts` *(type)*, `src/utils/searchMatching.ts`, `src/utils/sitePages.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/SearchResultsView.tsx`

### `src/hooks/useSlowLoading.ts`
- **Layer:** L4 hooks · **Lines:** 27 · **Fan-out:** 0 · **Fan-in:** 9
- **Imports (internal):** *(none)*
- **Imports (external):** `react`
- **Imported by:** `src/hooks/useArchetypeDossier.ts`, `src/hooks/useCivicAppBootstrap.ts`, `src/hooks/useConnectionTracer.ts`, `src/hooks/useDdkDrawerState.ts`, `src/hooks/useLazyResource.ts`, `src/hooks/useLiveExplorer.ts`, `src/hooks/useSearchBarState.ts`, `src/hooks/useSearchResults.ts`, `src/hooks/useTopicBriefing.ts`

### `src/hooks/useTopicBriefing.ts`
- **Layer:** L4 hooks · **Lines:** 60 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/hooks/useSlowLoading.ts`, `src/types/entities.ts` *(type)*, `src/utils/multiCatalogClient.ts`, `src/utils/userSafeError.ts`
- **Imports (external):** `react`
- **Imported by:** `src/components/TopicLensView.tsx`

### `src/hooks/useUrlWidgetParams.test.tsx`
- **Layer:** L4 hooks · **Lines:** 110 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/hooks/useUrlWidgetParams.ts`, `src/test/domSetup.ts`
- **Imports (external):** `@testing-library/react`, `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/hooks/useUrlWidgetParams.ts`
- **Layer:** L4 hooks · **Lines:** 128 · **Fan-out:** 0 · **Fan-in:** 7
- **Imports (internal):** *(none)*
- **Imports (external):** `react`
- **Imported by:** `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/archetype/profileSections.test.tsx` *(dyn)*, `src/components/blocks/DataTableBlock.tsx`, `src/components/home/HomeDashboardsSection.tsx`, `src/hooks/useCivicRouter.ts`, `src/hooks/useConnectionTracer.ts`, `src/hooks/useUrlWidgetParams.test.tsx`

### `src/index.css`
- **Layer:** L5 ui-styles · **Lines:** 249 · **Fan-out:** 0 · **Fan-in:** 1
- **Imports (internal):** *(none)*
- **Imports (external):** `tailwindcss`
- **Imported by:** `src/main.tsx` *(fx)*

### `src/main.tsx`
- **Layer:** L6 composition-root · **Lines:** 10 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `src/App.tsx`, `src/index.css` *(fx)*, `src/server/recordPages.ts` *(dyn)*, `src/utils/ddkSearchEngine.ts` *(dyn)*, `src/utils/multiCatalogClient.ts`, `src/utils/recordPages.ts`
- **Imports (external):** `react-dom/client`
- **Imported by:** `index.html` *(fx)*

### `src/server/activity/activityHelpers.ts`
- **Layer:** L5 server-domain · **Lines:** 174 · **Fan-out:** 2 · **Fan-in:** 17
- **Imports (internal):** `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/feedAssembly.ts`, `src/server/activity/feedService.ts` *(type)*, `src/server/activity/registry.ts` *(type)*, `src/server/activity/streams/committeeReportsStream.ts`, `src/server/activity/streams/courtDocketsStream.ts`, `src/server/activity/streams/crsReportsStream.ts`, `src/server/activity/streams/executiveOrdersStream.ts`, `src/server/activity/streams/faraPrincipalsStream.ts`, `src/server/activity/streams/fccStream.ts`, `src/server/activity/streams/gaoRecommendationsStream.ts`, `src/server/activity/streams/newLawsStream.ts`, `src/server/activity/streams/oiraStream.ts`, `src/server/activity/streams/policyStatementsStream.ts`, `src/server/activity/streams/rollCallVotesStream.ts`, `src/server/activity/streams/scdbCasesStream.ts`, `src/server/activity/streams/senateDisclosuresStream.ts`

### `src/server/activity/activityTransforms.test.ts`
- **Layer:** L5 server-domain · **Lines:** 493 · **Fan-out:** 19 · **Fan-in:** 0
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/server/activity/feedAssembly.ts`, `src/server/activity/registry.ts`, `src/server/activity/streams/committeeReportsStream.ts`, `src/server/activity/streams/courtDocketsStream.ts`, `src/server/activity/streams/crsReportsStream.ts`, `src/server/activity/streams/executiveOrdersStream.ts`, `src/server/activity/streams/faraPrincipalsStream.ts`, `src/server/activity/streams/fccStream.ts`, `src/server/activity/streams/gaoRecommendationsStream.ts`, `src/server/activity/streams/newLawsStream.ts`, `src/server/activity/streams/oiraStream.ts`, `src/server/activity/streams/policyStatementsStream.ts`, `src/server/activity/streams/rollCallVotesStream.ts`, `src/server/activity/streams/scdbCasesStream.ts`, `src/server/activity/streams/senateDisclosuresStream.ts`, `src/server/fecMatters.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicLabelFormatters.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/activity/feedAssembly.ts`
- **Layer:** L5 server-domain · **Lines:** 103 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/types/entities.ts` *(type)*, `src/utils/joinNames.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/feedService.ts`

### `src/server/activity/feedService.ts`
- **Layer:** L5 server-domain · **Lines:** 120 · **Fan-out:** 12 · **Fan-in:** 1
- **Imports (internal):** `src/server/activity/activityHelpers.ts` *(type)*, `src/server/activity/feedAssembly.ts`, `src/server/activity/registry.ts`, `src/server/core/parquetSlice.ts`, `src/server/dossiers/linkValidator.ts`, `src/server/graph/graphStore.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/types/entities.ts` *(type)*, `src/utils/entities/graphFindings.ts`, `src/utils/entities/graphRequest.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `src/server/publish/sitePages.ts`

### `src/server/activity/registry.ts`
- **Layer:** L5 server-domain · **Lines:** 60 · **Fan-out:** 14 · **Fan-in:** 2
- **Imports (internal):** `src/server/activity/activityHelpers.ts` *(type)*, `src/server/activity/streams/committeeReportsStream.ts`, `src/server/activity/streams/courtDocketsStream.ts`, `src/server/activity/streams/crsReportsStream.ts`, `src/server/activity/streams/executiveOrdersStream.ts`, `src/server/activity/streams/faraPrincipalsStream.ts`, `src/server/activity/streams/fccStream.ts`, `src/server/activity/streams/gaoRecommendationsStream.ts`, `src/server/activity/streams/newLawsStream.ts`, `src/server/activity/streams/oiraStream.ts`, `src/server/activity/streams/policyStatementsStream.ts`, `src/server/activity/streams/rollCallVotesStream.ts`, `src/server/activity/streams/scdbCasesStream.ts`, `src/server/activity/streams/senateDisclosuresStream.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/feedService.ts`

### `src/server/activity/streams/committeeReportsStream.ts`
- **Layer:** L5 server-domain · **Lines:** 73 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/server/committeeReports.ts`, `src/types/entities.ts` *(type)*
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/registry.ts`

### `src/server/activity/streams/courtDocketsStream.ts`
- **Layer:** L5 server-domain · **Lines:** 105 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/organizationNames.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/registry.ts`

### `src/server/activity/streams/crsReportsStream.ts`
- **Layer:** L5 server-domain · **Lines:** 61 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/registry.ts`

### `src/server/activity/streams/executiveOrdersStream.ts`
- **Layer:** L5 server-domain · **Lines:** 91 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/registry.ts`

### `src/server/activity/streams/faraPrincipalsStream.ts`
- **Layer:** L5 server-domain · **Lines:** 97 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/server/insights/core/coreTypes.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/registry.ts`

### `src/server/activity/streams/fccStream.ts`
- **Layer:** L5 server-domain · **Lines:** 129 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/server/core/fccFilings.ts`, `src/types/entities.ts` *(type)*, `src/utils/officialUrlComposer.ts`, `src/utils/organizationNames.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/registry.ts`

### `src/server/activity/streams/gaoRecommendationsStream.ts`
- **Layer:** L5 server-domain · **Lines:** 124 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/server/dashboardSources.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/joinNames.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/registry.ts`

### `src/server/activity/streams/newLawsStream.ts`
- **Layer:** L5 server-domain · **Lines:** 61 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/registry.ts`

### `src/server/activity/streams/oiraStream.ts`
- **Layer:** L5 server-domain · **Lines:** 96 · **Fan-out:** 4 · **Fan-in:** 3
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/server/dashboardSources.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/registry.ts`, `src/server/dossiers/batch1Dossiers.test.ts` *(dyn)*

### `src/server/activity/streams/policyStatementsStream.ts`
- **Layer:** L5 server-domain · **Lines:** 97 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/registry.ts`

### `src/server/activity/streams/rollCallVotesStream.ts`
- **Layer:** L5 server-domain · **Lines:** 101 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/server/dossiers/rollCallVotes.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/registry.ts`

### `src/server/activity/streams/scdbCasesStream.ts`
- **Layer:** L5 server-domain · **Lines:** 98 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/registry.ts`

### `src/server/activity/streams/senateDisclosuresStream.ts`
- **Layer:** L5 server-domain · **Lines:** 165 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/server/activity/activityHelpers.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/registry.ts`

### `src/server/agencyRecordRules.test.ts`
- **Layer:** L5 server-domain · **Lines:** 56 · **Fan-out:** 4 · **Fan-in:** 0
- **Imports (internal):** `src/server/agencyRecordRules.ts`, `src/server/dossiers/archetypes/federalAgencyTables.ts`, `src/server/explorers/datasets/rulemakingExplorer.ts`, `src/server/graph/graphTypes.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/agencyRecordRules.ts`
- **Layer:** L5 server-domain · **Lines:** 54 · **Fan-out:** 2 · **Fan-in:** 5
- **Imports (internal):** `src/server/graph/graphTypes.ts` *(type)*, `src/utils/federalAgencyMatching.ts`
- **Imported by:** `src/server/agencyRecordRules.test.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/explorers/datasets/gaoOversightExplorer.ts`, `src/server/explorers/datasets/rulemakingExplorer.ts`, `src/server/explorers/explorerService.ts`

### `src/server/awardRecipientRules.ts`
- **Layer:** L5 server-domain · **Lines:** 23 · **Fan-out:** 2 · **Fan-in:** 2
- **Imports (internal):** `src/server/insights/core/coreTypes.ts`, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/explorers/datasets/awardRecipients.ts`, `src/server/insights/extended/awardRecipients.ts`

### `src/server/billVersions.ts`
- **Layer:** L5 server-domain · **Lines:** 22 · **Fan-out:** 1 · **Fan-in:** 4
- **Imports (internal):** `src/utils/civicLabelFormatters.ts`
- **Imported by:** `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/billTextVersions.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/insights/extended/billDiffs.ts`

### `src/server/catalogPreviewService.test.ts`
- **Layer:** L5 server-domain · **Lines:** 65 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/server/catalogPreviewService.ts`, `src/server/manifestService.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:fs`, `node:test`
- **Imported by:** *(none)*

### `src/server/catalogPreviewService.ts`
- **Layer:** L5 server-domain · **Lines:** 149 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/types/catalog.ts` *(type)*, `src/utils/ttlCache.ts`
- **Imports (external):** `hyparquet`, `hyparquet-compressors`
- **Imported by:** `src/server/catalogPreviewService.test.ts`, `src/server/recordPages.ts`

### `src/server/chartTableFilters.test.ts`
- **Layer:** L5 server-domain · **Lines:** 202 · **Fan-out:** 27 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/explorers/datasets/congressBillsExplorer.ts`, `src/server/explorers/datasets/contractingAtlasExplorer.ts`, `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/explorers/datasets/execLegFrictionExplorer.ts`, `src/server/explorers/datasets/fecFaraEnforcementExplorer.ts`, `src/server/explorers/datasets/foreignFootprintExplorer.ts`, `src/server/explorers/datasets/judicialRecusalExplorer.ts`, `src/server/explorers/datasets/moneyInfluenceExplorer.ts`, `src/server/explorers/datasets/officeSpendingExplorer.ts`, `src/server/explorers/datasets/telecomIndependentExplorer.ts`, `src/server/explorers/datasets/threeBranchTradingExplorer.ts`, `src/server/explorers/explorerCore.ts`, `src/server/insights/core/moneyInsight.ts`, `src/server/insights/extended/billDiffs.ts`, `src/server/insights/extended/contractingAtlas.ts`, `src/server/insights/extended/corporateDistress.ts`, `src/server/insights/extended/execLegFriction.ts`, `src/server/insights/extended/fecFaraEnforcement.ts`, `src/server/insights/extended/foreignFootprint.ts`, `src/server/insights/extended/judicialRecusal.ts`, `src/server/insights/extended/officeSpending.ts`, `src/server/insights/extended/telecomIndependent.ts`, `src/server/insights/extended/threeBranchTrading.ts`, `src/types/entities.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/committeeReports.ts`
- **Layer:** L5 server-domain · **Lines:** 37 · **Fan-out:** 1 · **Fan-in:** 3
- **Imports (internal):** `src/utils/homepageFormatting.ts`
- **Imported by:** `src/server/activity/streams/committeeReportsStream.ts`, `src/server/dashboardMeasures.test.ts`, `src/server/insights/extended/officeSpending.ts`

### `src/server/core/entityBlocks.ts`
- **Layer:** L4 server-core · **Lines:** 20 · **Fan-out:** 2 · **Fan-in:** 2
- **Imports (internal):** `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/transport.ts`
- **Imported by:** `src/server/providerOwnership.ts`, `src/server/publish/entityConnections.ts`

### `src/server/core/fccFilings.ts`
- **Layer:** L4 server-core · **Lines:** 87 · **Fan-out:** 2 · **Fan-in:** 5
- **Imports (internal):** `src/utils/civicPrimitives.ts`, `src/utils/organizationNames.ts`
- **Imported by:** `src/server/activity/streams/fccStream.ts`, `src/server/dossiers/definedRecords/fccProceeding.ts`, `src/server/explorers/datasets/telecomIndependentExplorer.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/insights/extended/telecomIndependent.ts`

### `src/server/core/lookupFiles.test.ts`
- **Layer:** L4 server-core · **Lines:** 97 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/server/core/lookupFiles.ts`, `src/utils/siteData.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/core/lookupFiles.ts`
- **Layer:** L4 server-core · **Lines:** 209 · **Fan-out:** 5 · **Fan-in:** 56
- **Imports (internal):** `src/server/core/sourceBlocks.ts` *(type)*, `src/server/logger.ts`, `src/types/coverage.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/siteData.ts`
- **Imported by:** `scripts/valueSweeps.ts` *(type)*, `src/server/core/lookupFiles.test.ts`, `src/server/core/parquetSlice.ts`, `src/server/core/rowRuns.ts`, `src/server/core/sourceBlocks.test.ts`, `src/server/dossiers/archetypes/companyEnforcement.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts` *(type)*, `src/server/dossiers/archetypes/courtCaseDossier.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts` *(type)*, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/archetypes/healthcareProviderDossier.ts` *(type)*, `src/server/dossiers/archetypes/hearingVideoDossier.ts`, `src/server/dossiers/archetypes/hospitalResearchDossier.ts` *(type)*, `src/server/dossiers/archetypes/judgeCareer.ts` *(type)*, `src/server/dossiers/archetypes/judgeTables.ts`, `src/server/dossiers/archetypes/memberOfficeSpending.ts` *(type)*, `src/server/dossiers/archetypes/nonprofit527Dossier.ts`, `src/server/dossiers/archetypes/oiraMeetings.ts`, `src/server/dossiers/archetypes/pacCommitteeDossier.ts`, `src/server/dossiers/archetypes/partDDrugDossier.ts` *(type)*, `src/server/dossiers/archetypes/placeDistrictDossier.ts` *(type)*, `src/server/dossiers/archetypes/reportsToCongress.ts` *(type)*, `src/server/dossiers/archetypes/ruleAgenda.ts` *(type)*, `src/server/dossiers/archetypes/ruleDocuments.test.ts`, `src/server/dossiers/archetypes/ruleDocuments.ts` *(type)*, `src/server/dossiers/definedRecords/agencyLawsuit.ts` *(type)*, `src/server/dossiers/definedRecords/amendment.ts` *(type)*, `src/server/dossiers/definedRecords/cfrPart.ts` *(type)*, `src/server/dossiers/definedRecords/country.ts` *(type)*, `src/server/dossiers/definedRecords/crsReport.ts` *(type)*, `src/server/dossiers/definedRecords/docket.ts` *(type)*, `src/server/dossiers/definedRecords/fccProceeding.ts` *(type)*, `src/server/dossiers/definedRecords/gaoDecision.ts` *(type)*, `src/server/dossiers/definedRecords/gaoReport.ts` *(type)*, `src/server/dossiers/definedRecords/grantOpportunity.ts` *(type)*, `src/server/dossiers/definedRecords/index.ts` *(type)*, `src/server/dossiers/definedRecords/lawChanges.ts` *(type)*, `src/server/dossiers/definedRecords/nomination.ts` *(type)*, `src/server/dossiers/definedRecords/nonprofit.ts` *(type)*, `src/server/dossiers/definedRecords/pageSpec.ts` *(type)*, `src/server/dossiers/definedRecords/rollCallVote.ts` *(type)*, `src/server/dossiers/definedRecords/sanction.ts` *(type)*, `src/server/dossiers/definedRecords/usCodeSection.ts` *(type)*, `src/server/dossiers/keyedReads.ts`, `src/server/dossiers/searchByWord.test.ts`, `src/server/graph/eoArchive.ts`, `src/server/graph/parquetLoaders.ts`, `src/server/insiderTrades.ts` *(type)*, `src/server/manifestService.test.ts`, `src/server/manifestService.ts`, `src/server/publish/billPageFiles.test.ts`, `src/server/publish/lookupTables.ts`, `src/server/publish/recordLists.test.ts` *(type)*, `src/server/publish/rowRuns.ts`, `src/server/recordOpenings.test.ts`, `src/server/recordPages.ts`

### `src/server/core/parquetSlice.test.ts`
- **Layer:** L4 server-core · **Lines:** 154 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/server/core/parquetSlice.ts`
- **Imports (external):** `node:assert/strict`, `node:fs`, `node:test`
- **Imported by:** *(none)*

### `src/server/core/parquetSlice.ts`
- **Layer:** L4 server-core · **Lines:** 771 · **Fan-out:** 7 · **Fan-in:** 50
- **Imports (internal):** `src/server/core/lookupFiles.ts`, `src/server/core/sourceBlocks.ts`, `src/server/logger.ts`, `src/types/coverage.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/parquetRangeReader.ts`, `src/utils/ttlCache.ts`
- **Imports (external):** `hyparquet`, `hyparquet-compressors`
- **Imported by:** `src/server/activity/feedService.ts`, `src/server/catalogPreviewService.ts`, `src/server/core/parquetSlice.test.ts`, `src/server/core/rowRuns.ts`, `src/server/core/sourceBlocks.test.ts`, `src/server/crsTopicData.ts`, `src/server/dashboardMeasures.test.ts`, `src/server/dossiers/archetypes/billSourceReads.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/fecProfiles.ts`, `src/server/dossiers/archetypes/federalAwardTotals.ts`, `src/server/dossiers/archetypes/hospitalResearchDossier.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/fullTableReads.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/dossiers/memberVoteIndex.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/explorers/datasets/congressBillsExplorer.ts`, `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/explorers/datasets/explorerDatasetHelpers.ts`, `src/server/explorers/datasets/officeSpendingExplorer.ts`, `src/server/explorers/datasets/relationshipSourceRows.ts`, `src/server/explorers/datasets/scorecardsExplorer.ts`, `src/server/explorers/explorerCore.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/candidateRaces.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/recordScope.ts`, `src/server/insiderTrades.ts`, `src/server/insights/extended/billDiffs.ts`, `src/server/insights/extended/corporateDistress.ts`, `src/server/insights/extended/extendedHelpers.ts` *(type)*, `src/server/insights/extended/providerIntegrity.ts`, `src/server/insights/extended/registry.ts`, `src/server/openCommentPeriods.ts`, `src/server/publish/companyLobbyingFiles.ts`, `src/server/publish/countryJoins.ts`, `src/server/publish/lookupJoins.ts`, `src/server/publish/lookupTables.ts`, `src/server/publish/meetingVideos.ts`, `src/server/publish/nonprofitJoins.ts`, `src/server/publish/publicLaws.ts`, `src/server/publish/recordLists.ts`, `src/server/publish/rowRuns.ts`, `src/server/publish/topicNames.ts`, `src/server/sources/sourceCoverage.test.ts` *(type)*, `src/server/sources/yearTally.ts`, `src/server/topicReports.ts`, `src/server/topicRules.ts`

### `src/server/core/rowRuns.test.ts`
- **Layer:** L4 server-core · **Lines:** 12 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/server/core/rowRuns.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/core/rowRuns.ts`
- **Layer:** L4 server-core · **Lines:** 89 · **Fan-out:** 6 · **Fan-in:** 3
- **Imports (internal):** `src/server/core/lookupFiles.ts`, `src/server/core/parquetSlice.ts`, `src/server/core/sourceBlocks.ts` *(type)*, `src/types/coverage.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/siteData.ts`
- **Imported by:** `src/server/core/rowRuns.test.ts`, `src/server/dossiers/definedRecords/rollCallVote.ts`, `src/server/publish/rowRuns.ts`

### `src/server/core/sourceBlocks.test.ts`
- **Layer:** L4 server-core · **Lines:** 107 · **Fan-out:** 5 · **Fan-in:** 0
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/server/core/lookupFiles.ts`, `src/server/core/parquetSlice.ts`, `src/server/core/sourceBlocks.ts`, `src/utils/siteData.ts`
- **Imports (external):** `hyparquet`, `node:assert/strict`, `node:fs`, `node:test`
- **Imported by:** *(none)*

### `src/server/core/sourceBlocks.ts`
- **Layer:** L4 server-core · **Lines:** 121 · **Fan-out:** 0 · **Fan-in:** 7
- **Imports (internal):** *(none)*
- **Imports (external):** `hyparquet`
- **Imported by:** `scripts/check-page-weight.ts`, `src/server/core/lookupFiles.ts` *(type)*, `src/server/core/parquetSlice.ts`, `src/server/core/rowRuns.ts` *(type)*, `src/server/core/sourceBlocks.test.ts`, `src/server/publish/lookupTables.ts`, `src/server/publish/rowRuns.ts`

### `src/server/courtCaseTypes.ts`
- **Layer:** L5 server-domain · **Lines:** 19 · **Fan-out:** 2 · **Fan-in:** 4
- **Imports (internal):** `src/server/reportedText.ts`, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dossiers/definedRecords/agencyLawsuit.ts`, `src/server/explorers/datasets/judgesAndCourts.test.ts`, `src/server/explorers/datasets/loperBrightRiskExplorer.ts`, `src/server/insights/extended/loperBrightRisk.ts`

### `src/server/crsTopicCrosswalk.ts`
- **Layer:** L5 server-domain · **Lines:** 179 · **Fan-out:** 0 · **Fan-in:** 6
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/crsTopicData.ts`, `src/server/crsTopicEvidence.ts` *(type)*, `src/server/crsTopics.test.ts`, `src/server/explorers/explorerEntityLinking.ts`, `src/server/topicBriefing.ts`, `src/server/topicDirectory.ts`

### `src/server/crsTopicData.ts`
- **Layer:** L5 server-domain · **Lines:** 638 · **Fan-out:** 8 · **Fan-in:** 8
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/server/core/parquetSlice.ts`, `src/server/crsTopicCrosswalk.ts`, `src/server/manifestService.ts`, `src/server/topicStages.ts`, `src/utils/civicPrimitives.ts`, `src/utils/topicSlug.ts`, `src/utils/ttlCache.ts`
- **Imports (external):** `hyparquet`, `hyparquet-compressors`
- **Imported by:** `scripts/dataTruthCases.ts`, `src/server/crsTopicEvidence.ts`, `src/server/crsTopics.test.ts`, `src/server/crsTopicService.ts`, `src/server/crsTopicTables.ts` *(type)*, `src/server/topicBills.ts` *(type)*, `src/server/topicBriefing.ts` *(type)*, `src/server/topicEvidence.test.ts`

### `src/server/crsTopicEvidence.ts`
- **Layer:** L5 server-domain · **Lines:** 167 · **Fan-out:** 8 · **Fan-in:** 6
- **Imports (internal):** `src/server/crsTopicCrosswalk.ts` *(type)*, `src/server/crsTopicData.ts`, `src/server/logger.ts`, `src/server/manifestService.ts` *(type)*, `src/server/topicReports.ts`, `src/server/topicRules.ts`, `src/server/topicSubjects.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/crsTopicQuestions.ts` *(type)*, `src/server/crsTopics.test.ts`, `src/server/crsTopicService.ts`, `src/server/crsTopicSummary.ts` *(type)*, `src/server/crsTopicTables.ts` *(type)*, `src/server/topicBriefing.ts` *(type)*

### `src/server/crsTopicQuestions.ts`
- **Layer:** L5 server-domain · **Lines:** 140 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `src/server/crsTopicEvidence.ts` *(type)*, `src/server/logger.ts`, `src/server/sponsorNames.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/destinationModel.ts`
- **Imported by:** `src/server/crsTopics.test.ts`, `src/server/topicBriefing.ts`

### `src/server/crsTopics.test.ts`
- **Layer:** L5 server-domain · **Lines:** 358 · **Fan-out:** 9 · **Fan-in:** 0
- **Imports (internal):** `src/server/crsTopicCrosswalk.ts`, `src/server/crsTopicData.ts`, `src/server/crsTopicEvidence.ts`, `src/server/crsTopicQuestions.ts`, `src/server/crsTopicSummary.ts`, `src/server/sponsorNames.ts`, `src/server/topicRules.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/crsTopicService.ts`
- **Layer:** L5 server-domain · **Lines:** 147 · **Fan-out:** 11 · **Fan-in:** 1
- **Imports (internal):** `src/server/crsTopicData.ts`, `src/server/crsTopicEvidence.ts`, `src/server/crsTopicSummary.ts`, `src/server/graph/graphStore.ts`, `src/server/manifestService.ts`, `src/server/topicBriefing.ts`, `src/server/topicDirectory.ts`, `src/types/entities.ts` *(type)*, `src/utils/congressCalendar.ts`, `src/utils/topicSlug.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `src/server/publish/sitePages.ts`

### `src/server/crsTopicSummary.ts`
- **Layer:** L5 server-domain · **Lines:** 289 · **Fan-out:** 8 · **Fan-in:** 4
- **Imports (internal):** `src/server/crsTopicEvidence.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/congressCalendar.ts`, `src/utils/formatters.ts`, `src/utils/joinNames.ts`, `src/utils/recordDates.ts`
- **Imported by:** `src/server/crsTopics.test.ts`, `src/server/crsTopicService.ts`, `src/server/topicBriefing.ts`, `src/server/topicEvidence.test.ts`

### `src/server/crsTopicTables.ts`
- **Layer:** L5 server-domain · **Lines:** 247 · **Fan-out:** 13 · **Fan-in:** 2
- **Imports (internal):** `src/server/crsTopicData.ts` *(type)*, `src/server/crsTopicEvidence.ts` *(type)*, `src/server/dossiers/archetypes/ruleDocuments.ts`, `src/server/sponsorNames.ts`, `src/server/topicReports.ts` *(type)*, `src/server/topicRules.ts`, `src/server/topicStages.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/dossiers/dossierTransforms.test.ts`, `src/server/topicBriefing.ts`

### `src/server/dashboardMeasures.test.ts`
- **Layer:** L5 server-domain · **Lines:** 51 · **Fan-out:** 4 · **Fan-in:** 0
- **Imports (internal):** `src/server/committeeReports.ts`, `src/server/core/parquetSlice.ts`, `src/server/fecMatters.ts`, `src/server/insights/extended/extendedHelpers.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dashboardSources.ts`
- **Layer:** L5 server-domain · **Lines:** 95 · **Fan-out:** 2 · **Fan-in:** 29
- **Imports (internal):** `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*
- **Imported by:** `src/server/activity/streams/gaoRecommendationsStream.ts`, `src/server/activity/streams/oiraStream.ts`, `src/server/discovery.test.ts`, `src/server/explorers/datasets/gaoOversightExplorer.ts`, `src/server/graph/graphQueries.ts`, `src/server/insights/core/coreTypes.ts` *(type)*, `src/server/insights/core/revolvingDoorInsight.ts`, `src/server/insights/core/rulemakingInsight.ts`, `src/server/insights/expanded/agencyLineageExpandedInsight.ts`, `src/server/insights/expanded/catalogIntegrityExpandedInsight.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts`, `src/server/insights/expanded/hearingIntelligenceExpandedInsight.ts`, `src/server/insights/expanded/popularActChurnExpandedInsight.ts`, `src/server/insights/expanded/registry.ts`, `src/server/insights/expanded/topicAtlasExpandedInsight.ts`, `src/server/insights/extended/campaignFundraisers.ts`, `src/server/insights/extended/extendedHelpers.ts` *(type)*, `src/server/insights/extended/extendedTransforms.test.ts`, `src/server/insights/extended/fecFaraEnforcement.ts`, `src/server/insights/extended/foreignFootprint.ts`, `src/server/insights/extended/gaoOversight.ts`, `src/server/insights/extended/nonprofitGrantFlow.ts`, `src/server/insights/extended/registry.ts`, `src/server/insights/mergedInsights.test.ts`, `src/server/liveInsightsService.test.ts`, `src/server/liveInsightsService.ts`, `src/server/openCommentPeriods.ts`, `src/server/providerOwnership.ts`, `src/server/publishedSummaries.test.ts`

### `src/server/directory.ts`
- **Layer:** L5 server-domain · **Lines:** 307 · **Fan-out:** 10 · **Fan-in:** 29
- **Imports (internal):** `src/data/extraGivenNames.json`, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/congressCalendar.ts`, `src/utils/entities/publicRecords.ts`, `src/utils/homepageFormatting.ts`, `src/utils/searchMatching.ts`, `src/utils/searchRanking.ts` *(type)*, `third_party/congressional-tech/person-nicknames.json`
- **Imported by:** `src/server/discovery.test.ts`, `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts` *(type)*, `src/server/dossiers/archetypes/entityGraphResolver.ts`, `src/server/dossiers/archetypes/entityPages.test.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/dossiers/archetypes/memberDirectory.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/linkValidator.test.ts`, `src/server/dossiers/registry.ts`, `src/server/explorers/batch1Explorers.test.ts` *(type)*, `src/server/explorers/datasets/judgesAndCourts.test.ts` *(type)*, `src/server/explorers/datasets/peopleAndRules.test.ts` *(type)*, `src/server/explorers/explorerEntityLinking.test.ts` *(type)*, `src/server/graph/committeeSeats.ts`, `src/server/graph/congressRoster.test.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/graphTransforms.test.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/graph/newCongress.test.ts`, `src/server/graph/recordDirectory.ts`, `src/server/insights/expanded/expandedTransforms.test.ts`, `src/server/memberSeatLookup.ts` *(type)*, `src/server/publish/billPageFiles.test.ts`, `src/server/publish/directoryFiles.test.ts`, `src/server/publish/recordLists.test.ts`, `src/server/publish/searchNames.ts`, `src/server/recordOpenings.test.ts`

### `src/server/discovery.test.ts`
- **Layer:** L5 server-domain · **Lines:** 156 · **Fan-out:** 8 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/server/dashboardSources.ts`, `src/server/directory.ts`, `src/server/topics.ts`, `src/utils/civicPrimitives.ts`, `src/utils/ddkBridge.ts`, `src/utils/graphKernel.ts`, `src/utils/officialUrlComposer.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dossiers/archetypes/addedRecords.test.ts`
- **Layer:** L5 server-domain · **Lines:** 228 · **Fan-out:** 12 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/server/dossiers/archetypes/billReviews.ts`, `src/server/dossiers/archetypes/committeeActivity.ts`, `src/server/dossiers/archetypes/hearingLinks.ts`, `src/server/dossiers/archetypes/hearingVideoDossier.ts`, `src/server/dossiers/archetypes/justiceVotes.ts`, `src/server/dossiers/archetypes/memberCampaignMoney.ts`, `src/server/dossiers/archetypes/memberScorecards.ts`, `src/server/dossiers/archetypes/placeMembers.ts`, `src/server/dossiers/archetypes/ruleAgenda.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/justiceNames.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dossiers/archetypes/agencyPage.ts`
- **Layer:** L5 server-domain · **Lines:** 16 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/server/dossiers/dossierContext.ts`, `src/types/entities.ts` *(type)*, `src/utils/federalAgencyMatching.ts`, `src/utils/siteData.ts`
- **Imported by:** `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/atlasConceptDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 20 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/server/dossiers/archetypes/partDDrugDossier.ts`, `src/server/dossiers/dossierContext.ts`, `src/server/topics.ts`, `src/types/entities.ts` *(type)*
- **Imported by:** `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/billCosponsors.ts`
- **Layer:** L5 server-domain · **Lines:** 154 · **Fan-out:** 5 · **Fan-in:** 3
- **Imports (internal):** `src/server/dossiers/dossierHelpers.ts`, `src/types/coverage.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/coverageDisplay.ts`
- **Imported by:** `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/billPeopleAndTexts.test.ts`, `src/server/publish/lookupTables.ts`

### `src/server/dossiers/archetypes/billDiffDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 783 · **Fan-out:** 28 · **Fan-in:** 7
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/billVersions.ts`, `src/server/dossiers/archetypes/billCosponsors.ts`, `src/server/dossiers/archetypes/billReviews.ts`, `src/server/dossiers/archetypes/billSourceReads.ts`, `src/server/dossiers/archetypes/billTextVersions.ts`, `src/server/dossiers/archetypes/billVotes.ts`, `src/server/dossiers/archetypes/reportsToCongress.ts`, `src/server/dossiers/definedRecords/amendment.ts`, `src/server/dossiers/definedRecords/buildDefinedRecord.ts`, `src/server/dossiers/definedRecords/lawChanges.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/manifestService.ts`, `src/server/topicStages.ts`, `src/types/coverage.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/coverageDisplay.ts`, `src/utils/displayNormalization.ts`, `src/utils/officialRecordLinks.ts`, `src/utils/readerText.ts`, `src/utils/recordDates.ts`, `src/utils/siteData.ts`, `src/utils/siteSearch.ts` *(type)*
- **Imported by:** `src/server/dossiers/archetypes/recordPages.test.ts`, `src/server/dossiers/batch1Dossiers.test.ts`, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`, `src/server/dossiers/unreadableSources.test.ts`, `src/server/publish/lookupTables.ts`, `src/server/recordPages.ts`

### `src/server/dossiers/archetypes/billPeopleAndTexts.test.ts`
- **Layer:** L5 server-domain · **Lines:** 89 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/server/dossiers/archetypes/billCosponsors.ts`, `src/server/dossiers/archetypes/billTextVersions.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dossiers/archetypes/billReviews.ts`
- **Layer:** L5 server-domain · **Lines:** 144 · **Fan-out:** 6 · **Fan-in:** 4
- **Imports (internal):** `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/reportedValues.ts`, `src/types/coverage.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dossiers/archetypes/addedRecords.test.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/billSourceReads.ts`, `src/server/publish/lookupTables.ts`

### `src/server/dossiers/archetypes/billSourceReads.ts`
- **Layer:** L5 server-domain · **Lines:** 78 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/dossiers/archetypes/billReviews.ts`, `src/server/dossiers/dossierHelpers.ts` *(type)*, `src/server/logger.ts`, `src/types/coverage.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dossiers/archetypes/billDiffDossier.ts`

### `src/server/dossiers/archetypes/billTextVersions.ts`
- **Layer:** L5 server-domain · **Lines:** 132 · **Fan-out:** 7 · **Fan-in:** 3
- **Imports (internal):** `src/server/billVersions.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/reportedValues.ts`, `src/types/coverage.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/coverageDisplay.ts`
- **Imported by:** `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/billPeopleAndTexts.test.ts`, `src/server/publish/lookupTables.ts`

### `src/server/dossiers/archetypes/billVotes.ts`
- **Layer:** L5 server-domain · **Lines:** 106 · **Fan-out:** 7 · **Fan-in:** 4
- **Imports (internal):** `src/server/dossiers/dossierHelpers.ts` *(type)*, `src/server/dossiers/reportedValues.ts`, `src/server/dossiers/rollCallVotes.ts`, `src/types/coverage.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/coverageDisplay.ts`
- **Imported by:** `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/rollCallVotePages.test.ts`, `src/server/dossiers/definedRecords/rollCallVote.ts`, `src/server/publish/lookupTables.ts`

### `src/server/dossiers/archetypes/committeeActivity.ts`
- **Layer:** L5 server-domain · **Lines:** 223 · **Fan-out:** 11 · **Fan-in:** 3
- **Imports (internal):** `src/server/dossiers/archetypes/meetingVideos.ts`, `src/server/dossiers/archetypes/reportsToCongress.ts`, `src/server/dossiers/definedRecords/buildDefinedRecord.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/fullTableReads.ts`, `src/server/logger.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/joinNames.ts`, `src/utils/siteData.ts`
- **Imported by:** `src/server/dossiers/archetypes/addedRecords.test.ts`, `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/publish/sitePages.ts`

### `src/server/dossiers/archetypes/companyEnforcement.ts`
- **Layer:** L5 server-domain · **Lines:** 86 · **Fan-out:** 9 · **Fan-in:** 3
- **Imports (internal):** `src/server/core/lookupFiles.ts`, `src/server/dossiers/archetypes/legalNames.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/secEnforcement.ts`, `src/types/coverage.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/joinNames.ts`
- **Imported by:** `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/publish/lookupTables.ts`, `src/server/secEnforcement.test.ts`

### `src/server/dossiers/archetypes/companyInsiderTrades.ts`
- **Layer:** L5 server-domain · **Lines:** 82 · **Fan-out:** 7 · **Fan-in:** 2
- **Imports (internal):** `src/server/dossiers/keyedReads.ts`, `src/server/insiderTrades.ts`, `src/server/reportedText.ts`, `src/types/coverage.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/joinNames.ts`
- **Imported by:** `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/insiderTrades.test.ts`

### `src/server/dossiers/archetypes/companyLobbying.test.ts`
- **Layer:** L5 server-domain · **Lines:** 71 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/server/dossiers/archetypes/companyLobbying.ts`, `src/server/dossiers/archetypes/legalNames.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dossiers/archetypes/companyLobbying.ts`
- **Layer:** L5 server-domain · **Lines:** 326 · **Fan-out:** 9 · **Fan-in:** 3
- **Imports (internal):** `src/server/dossiers/archetypes/legalNames.ts`, `src/server/reportedText.ts`, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`, `src/utils/groupBy.ts`, `src/utils/siteData.ts`
- **Imported by:** `src/server/dossiers/archetypes/companyLobbying.test.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/publish/companyLobbyingFiles.ts`

### `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`
- **Layer:** L5 server-domain · **Lines:** 408 · **Fan-out:** 21 · **Fan-in:** 6
- **Imports (internal):** `src/server/core/lookupFiles.ts` *(type)*, `src/server/core/parquetSlice.ts`, `src/server/dossiers/archetypes/companyEnforcement.ts`, `src/server/dossiers/archetypes/companyInsiderTrades.ts`, `src/server/dossiers/archetypes/companyLobbying.ts`, `src/server/dossiers/archetypes/federalAwardTotals.ts`, `src/server/dossiers/archetypes/legalNames.ts`, `src/server/dossiers/archetypes/oiraMeetings.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/server/reportedText.ts`, `src/types/coverage.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`, `src/utils/joinNames.ts`
- **Imported by:** `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/archetypes/recordPages.test.ts`, `src/server/dossiers/batch1Dossiers.test.ts`, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/publish/companyLobbyingFiles.ts`, `src/server/publish/lookupTables.ts`

### `src/server/dossiers/archetypes/courtCaseDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 342 · **Fan-out:** 15 · **Fan-in:** 4
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/core/lookupFiles.ts`, `src/server/dossiers/archetypes/justiceVotes.ts`, `src/server/dossiers/dossierContext.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/justiceNames.ts`, `src/server/reportedText.ts`, `src/types/coverage.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/dossiers/archetypes/recordPages.test.ts`, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`, `src/server/publish/lookupTables.ts`

### `src/server/dossiers/archetypes/courtJudgeStatus.ts`
- **Layer:** L5 server-domain · **Lines:** 114 · **Fan-out:** 6 · **Fan-in:** 3
- **Imports (internal):** `src/server/dossiers/archetypes/judgeTables.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/logger.ts`, `src/types/graph.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/archetypes/judgeIdentity.test.ts`, `src/server/graph/entityRelationships.ts`

### `src/server/dossiers/archetypes/entityGraphDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 286 · **Fan-out:** 18 · **Fan-in:** 1
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/server/directory.ts`, `src/server/dossiers/archetypes/agencyPage.ts`, `src/server/dossiers/archetypes/committeeActivity.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/courtJudgeStatus.ts`, `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts`, `src/server/dossiers/archetypes/entityGraphResolver.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/pacCommitteeDossier.ts`, `src/server/dossiers/definedRecords/nonprofit.ts`, `src/server/dossiers/dossierContext.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/logger.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/displayNormalization.ts`, `src/utils/entities/publicRecords.ts`
- **Imported by:** `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts`
- **Layer:** L5 server-domain · **Lines:** 388 · **Fan-out:** 10 · **Fan-in:** 3
- **Imports (internal):** `src/server/directory.ts` *(type)*, `src/server/dossiers/archetypes/entityGraphNarrative.ts`, `src/server/dossiers/archetypes/entityGraphResolver.ts` *(type)*, `src/server/graph/recordDirectory.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/congressCalendar.ts`, `src/utils/formatters.ts`, `src/utils/officialUrlComposer.ts`, `src/utils/relationshipGrouping.ts`
- **Imported by:** `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/archetypes/entityPages.test.ts`, `src/server/dossiers/archetypes/memberDirectory.ts`

### `src/server/dossiers/archetypes/entityGraphNarrative.ts`
- **Layer:** L5 server-domain · **Lines:** 303 · **Fan-out:** 9 · **Fan-in:** 2
- **Imports (internal):** `src/server/dossiers/archetypes/entityGraphResolver.ts` *(type)*, `src/server/graph/graphIndexBuilders.ts`, `src/types/entities.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/homepageFormatting.ts`, `src/utils/joinNames.ts`, `src/utils/readerText.ts`
- **Imported by:** `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts`, `src/server/dossiers/archetypes/entityPages.test.ts`

### `src/server/dossiers/archetypes/entityGraphResolver.ts`
- **Layer:** L5 server-domain · **Lines:** 284 · **Fan-out:** 14 · **Fan-in:** 6
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/directory.ts`, `src/server/dossiers/dossierContext.ts` *(type)*, `src/server/dossiers/exactEntityIds.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/graph/recordDirectory.ts`, `src/types/graph.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/congressCalendar.ts`, `src/utils/displayNormalization.ts`, `src/utils/edgeLookup.ts`, `src/utils/entityGraphMatching.ts`, `src/utils/federalAgencyProfile.ts`
- **Imported by:** `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts` *(type)*, `src/server/dossiers/archetypes/entityGraphNarrative.ts` *(type)*, `src/server/dossiers/archetypes/entityPages.test.ts`, `src/server/dossiers/archetypes/memberDirectory.ts`, `src/server/graph/newCongress.test.ts`

### `src/server/dossiers/archetypes/entityPages.test.ts`
- **Layer:** L5 server-domain · **Lines:** 276 · **Fan-out:** 14 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/server/directory.ts`, `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts`, `src/server/dossiers/archetypes/entityGraphNarrative.ts`, `src/server/dossiers/archetypes/entityGraphResolver.ts`, `src/server/dossiers/archetypes/federalAgencyMatching.ts`, `src/server/dossiers/archetypes/federalAgencyTables.ts`, `src/server/dossiers/dossierContext.ts`, `src/server/graph/entityRelationships.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/csrGraphIndex.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dossiers/archetypes/executiveOrderDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 263 · **Fan-out:** 11 · **Fan-in:** 3
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/dossiers/dossierContext.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/graph/eoArchive.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/executiveOrderParser.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/dossiers/archetypes/recordPages.test.ts`, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/fecProfiles.ts`
- **Layer:** L5 server-domain · **Lines:** 32 · **Fan-out:** 5 · **Fan-in:** 3
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/dossiers/dossierHelpers.ts` *(type)*, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/types/coverage.ts` *(type)*
- **Imported by:** `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/pacCommitteeDossier.ts`, `src/server/publish/lookupTables.ts`

### `src/server/dossiers/archetypes/federalAgencyDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 387 · **Fan-out:** 22 · **Fan-in:** 1
- **Imports (internal):** `src/server/agencyRecordRules.ts`, `src/server/directory.ts`, `src/server/dossiers/archetypes/federalAgencyMatching.ts`, `src/server/dossiers/archetypes/federalAgencyTables.ts`, `src/server/dossiers/dossierContext.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/agencyDescriptions.ts`, `src/server/graph/eoArchive.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/graph/staleFallback.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/server/openCommentPeriods.ts`, `src/types/entities.ts` *(type)*, `src/utils/agencyChanges.ts`, `src/utils/civicPrimitives.ts`, `src/utils/edgeLookup.ts`, `src/utils/federalAgencyMatching.ts`, `src/utils/federalAgencyProfile.ts`, `src/utils/graphKernel.ts`
- **Imported by:** `src/server/publish/sitePages.ts`

### `src/server/dossiers/archetypes/federalAgencyMatching.ts`
- **Layer:** L5 server-domain · **Lines:** 306 · **Fan-out:** 8 · **Fan-in:** 4
- **Imports (internal):** `src/server/graph/graphTypes.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/federalAgencyMatching.ts`, `src/utils/federalAgencyProfile.ts`, `src/utils/relationshipPages.ts`
- **Imported by:** `src/server/dossiers/archetypes/entityPages.test.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/dossiers/archetypes/federalAgencyTables.ts` *(type)*, `src/server/dossiers/dossierTransforms.test.ts`

### `src/server/dossiers/archetypes/federalAgencyTables.ts`
- **Layer:** L5 server-domain · **Lines:** 443 · **Fan-out:** 6 · **Fan-in:** 3
- **Imports (internal):** `src/server/dossiers/archetypes/federalAgencyMatching.ts` *(type)*, `src/server/graph/graphTypes.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/federalAgencyProfile.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/agencyRecordRules.test.ts`, `src/server/dossiers/archetypes/entityPages.test.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`

### `src/server/dossiers/archetypes/federalAwardTotals.ts`
- **Layer:** L5 server-domain · **Lines:** 208 · **Fan-out:** 11 · **Fan-in:** 2
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/dossiers/dossierHelpers.ts` *(type)*, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/server/reportedText.ts`, `src/types/coverage.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/coverageDisplay.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/recordPages.test.ts`

### `src/server/dossiers/archetypes/federalJudgeDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 494 · **Fan-out:** 16 · **Fan-in:** 4
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/dossiers/archetypes/judgeCareer.ts`, `src/server/dossiers/archetypes/judgeDisclosures.ts`, `src/server/dossiers/archetypes/judgeIdentity.ts`, `src/server/dossiers/archetypes/judgeTables.ts`, `src/server/dossiers/dossierContext.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/reportedText.ts`, `src/types/coverage.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/dossiers/archetypes/judgeIdentity.test.ts`, `src/server/dossiers/batch1Dossiers.test.ts`, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/federalRuleDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 443 · **Fan-out:** 22 · **Fan-in:** 7
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/data/cfrCitations.ts`, `src/data/docketNumbers.ts`, `src/server/core/lookupFiles.ts` *(type)*, `src/server/dossiers/archetypes/oiraMeetings.ts`, `src/server/dossiers/archetypes/ruleAgenda.ts`, `src/server/dossiers/archetypes/ruleDocuments.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/logger.ts`, `src/server/openCommentPeriods.ts`, `src/server/reportedText.ts`, `src/types/coverage.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/coverageDisplay.ts`, `src/utils/displayNormalization.ts`, `src/utils/joinNames.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/dossiers/archetypes/recordPages.test.ts`, `src/server/dossiers/archetypes/ruleDocuments.test.ts`, `src/server/dossiers/batch1Dossiers.test.ts` *(dyn)*, `src/server/dossiers/definedRecords/docket.ts`, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`, `src/server/publish/lookupTables.ts`

### `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 499 · **Fan-out:** 15 · **Fan-in:** 6
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/core/lookupFiles.ts`, `src/server/dossiers/dossierContext.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/insights/core/coreTypes.ts`, `src/types/coverage.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/coverageDisplay.ts`, `src/utils/displayNormalization.ts`, `src/utils/joinNames.ts`
- **Imported by:** `src/server/dossiers/archetypes/recordPages.test.ts`, `src/server/dossiers/batch1Dossiers.test.ts`, `src/server/dossiers/definedRecords/country.ts`, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`, `src/server/publish/lookupTables.ts`

### `src/server/dossiers/archetypes/healthcareProviderDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 307 · **Fan-out:** 14 · **Fan-in:** 5
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/core/lookupFiles.ts` *(type)*, `src/server/dossiers/dossierContext.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/dossiers/reportedValues.ts`, `src/server/reportedText.ts`, `src/types/coverage.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/dossiers/archetypes/peopleAndProviders.test.ts`, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`, `src/server/dossiers/unreadableSources.test.ts`, `src/server/publish/lookupTables.ts`

### `src/server/dossiers/archetypes/hearingLinks.ts`
- **Layer:** L5 server-domain · **Lines:** 77 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `src/server/dossiers/dossierHelpers.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dossiers/archetypes/addedRecords.test.ts`, `src/server/dossiers/archetypes/hearingVideoDossier.ts`

### `src/server/dossiers/archetypes/hearingVideoDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 360 · **Fan-out:** 19 · **Fan-in:** 6
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/core/lookupFiles.ts`, `src/server/dossiers/archetypes/hearingLinks.ts`, `src/server/dossiers/archetypes/meetingVideos.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/fullTableReads.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/dossiers/reportedValues.ts`, `src/server/dossiers/sameNameChoices.ts`, `src/server/reportedText.ts`, `src/types/coverage.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/hearingCopies.ts`, `src/utils/hearingDate.ts`, `src/utils/homepageFormatting.ts`
- **Imported by:** `src/server/dossiers/archetypes/addedRecords.test.ts`, `src/server/dossiers/archetypes/placesMoneyAndLaws.test.ts`, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`, `src/server/dossiers/unreadableSources.test.ts`, `src/server/publish/lookupTables.ts`

### `src/server/dossiers/archetypes/hospitalResearchDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 332 · **Fan-out:** 16 · **Fan-in:** 6
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/core/lookupFiles.ts` *(type)*, `src/server/core/parquetSlice.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/dossiers/reportedValues.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/server/reportedText.ts`, `src/types/coverage.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/dossiers/archetypes/placesMoneyAndLaws.test.ts`, `src/server/dossiers/batch1Dossiers.test.ts` *(dyn)*, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`, `src/server/dossiers/unreadableSources.test.ts`, `src/server/publish/lookupTables.ts`

### `src/server/dossiers/archetypes/judgeCareer.test.ts`
- **Layer:** L5 server-domain · **Lines:** 34 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/server/dossiers/archetypes/judgeCareer.ts`, `src/types/entities.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dossiers/archetypes/judgeCareer.ts`
- **Layer:** L5 server-domain · **Lines:** 205 · **Fan-out:** 8 · **Fan-in:** 3
- **Imports (internal):** `src/server/core/lookupFiles.ts` *(type)*, `src/server/dossiers/definedRecords/buildDefinedRecord.ts`, `src/server/dossiers/dossierHelpers.ts` *(type)*, `src/server/dossiers/keyedReads.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/dossiers/archetypes/federalJudgeDossier.ts`, `src/server/dossiers/archetypes/judgeCareer.test.ts`, `src/server/publish/lookupTables.ts`

### `src/server/dossiers/archetypes/judgeDisclosures.ts`
- **Layer:** L5 server-domain · **Lines:** 260 · **Fan-out:** 9 · **Fan-in:** 2
- **Imports (internal):** `src/server/dossiers/dossierHelpers.ts` *(type)*, `src/server/judicialDisclosureRules.ts`, `src/server/reportedText.ts`, `src/types/coverage.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/coverageDisplay.ts`, `src/utils/displayNormalization.ts`, `src/utils/joinNames.ts`
- **Imported by:** `src/server/dossiers/archetypes/federalJudgeDossier.ts`, `src/server/dossiers/archetypes/judgeTables.ts`

### `src/server/dossiers/archetypes/judgeIdentity.test.ts`
- **Layer:** L5 server-domain · **Lines:** 217 · **Fan-out:** 5 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/server/dossiers/archetypes/courtJudgeStatus.ts`, `src/server/dossiers/archetypes/federalJudgeDossier.ts`, `src/server/dossiers/archetypes/judgeIdentity.ts`, `src/types/graph.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dossiers/archetypes/judgeIdentity.ts`
- **Layer:** L5 server-domain · **Lines:** 190 · **Fan-out:** 2 · **Fan-in:** 5
- **Imports (internal):** `src/server/dossiers/dossierHelpers.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dossiers/archetypes/federalJudgeDossier.ts`, `src/server/dossiers/archetypes/judgeIdentity.test.ts`, `src/server/dossiers/archetypes/judgeTables.ts`, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/explorers/datasets/judicialRecusalExplorer.ts`

### `src/server/dossiers/archetypes/judgeTables.ts`
- **Layer:** L5 server-domain · **Lines:** 86 · **Fan-out:** 5 · **Fan-in:** 3
- **Imports (internal):** `src/server/core/lookupFiles.ts`, `src/server/dossiers/archetypes/judgeDisclosures.ts`, `src/server/dossiers/archetypes/judgeIdentity.ts`, `src/server/judicialDisclosureRules.ts`, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dossiers/archetypes/courtJudgeStatus.ts`, `src/server/dossiers/archetypes/federalJudgeDossier.ts`, `src/server/publish/lookupTables.ts`

### `src/server/dossiers/archetypes/justiceVotes.ts`
- **Layer:** L5 server-domain · **Lines:** 70 · **Fan-out:** 7 · **Fan-in:** 2
- **Imports (internal):** `src/server/dossiers/dossierHelpers.ts` *(type)*, `src/server/dossiers/reportedValues.ts`, `src/server/justiceNames.ts`, `src/server/reportedText.ts`, `src/types/coverage.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dossiers/archetypes/addedRecords.test.ts`, `src/server/dossiers/archetypes/courtCaseDossier.ts`

### `src/server/dossiers/archetypes/legalNames.ts`
- **Layer:** L5 server-domain · **Lines:** 43 · **Fan-out:** 0 · **Fan-in:** 5
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/dossiers/archetypes/companyEnforcement.ts`, `src/server/dossiers/archetypes/companyLobbying.test.ts`, `src/server/dossiers/archetypes/companyLobbying.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/oiraMeetings.ts`

### `src/server/dossiers/archetypes/meetingVideos.ts`
- **Layer:** L5 server-domain · **Lines:** 71 · **Fan-out:** 7 · **Fan-in:** 4
- **Imports (internal):** `src/server/dossiers/dossierHelpers.ts`, `src/server/logger.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/homepageFormatting.ts`, `src/utils/siteData.ts`, `src/utils/videoSources.ts`
- **Imported by:** `src/server/dossiers/archetypes/committeeActivity.ts`, `src/server/dossiers/archetypes/hearingVideoDossier.ts`, `src/server/publish/meetingVideos.test.ts`, `src/server/publish/meetingVideos.ts`

### `src/server/dossiers/archetypes/memberCampaignMoney.ts`
- **Layer:** L5 server-domain · **Lines:** 87 · **Fan-out:** 8 · **Fan-in:** 3
- **Imports (internal):** `src/server/dossiers/dossierHelpers.ts` *(type)*, `src/server/dossiers/reportedValues.ts`, `src/server/reportedText.ts`, `src/types/coverage.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/dossiers/archetypes/addedRecords.test.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/dossierTransforms.test.ts`

### `src/server/dossiers/archetypes/memberDirectory.ts`
- **Layer:** L5 server-domain · **Lines:** 30 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/server/directory.ts`, `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts`, `src/server/dossiers/archetypes/entityGraphResolver.ts`, `src/server/dossiers/dossierContext.ts` *(type)*, `src/types/entities.ts` *(type)*
- **Imported by:** `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/memberDisclosures.ts`
- **Layer:** L5 server-domain · **Lines:** 532 · **Fan-out:** 10 · **Fan-in:** 5
- **Imports (internal):** `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/fullTableReads.ts`, `src/server/dossiers/reportedValues.ts`, `src/server/dossiers/sameNameChoices.ts`, `src/server/logger.ts`, `src/server/memberSeatLookup.ts`, `src/types/visualizations.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/siteData.ts`
- **Imported by:** `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/peopleAndProviders.test.ts`, `src/server/publish/billPageFiles.test.ts`, `src/server/publish/lookupTables.ts`, `src/server/publish/sitePages.ts`

### `src/server/dossiers/archetypes/memberOfCongressDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 692 · **Fan-out:** 24 · **Fan-in:** 6
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/core/parquetSlice.ts`, `src/server/directory.ts`, `src/server/dossiers/archetypes/fecProfiles.ts`, `src/server/dossiers/archetypes/memberCampaignMoney.ts`, `src/server/dossiers/archetypes/memberDisclosures.ts`, `src/server/dossiers/archetypes/memberOfficeSpending.ts`, `src/server/dossiers/archetypes/memberScorecards.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/fullTableReads.ts`, `src/server/dossiers/reportedValues.ts`, `src/server/dossiers/sameNameChoices.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/types/coverage.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/congressCalendar.ts`, `src/utils/coverageDisplay.ts`, `src/utils/displayNormalization.ts`, `src/utils/recordDates.ts`
- **Imported by:** `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/archetypes/peopleAndProviders.test.ts`, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`, `src/server/dossiers/unreadableSources.test.ts`, `src/server/publish/lookupTables.ts`

### `src/server/dossiers/archetypes/memberOfficeSpending.test.ts`
- **Layer:** L5 server-domain · **Lines:** 42 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/server/dossiers/archetypes/memberOfficeSpending.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dossiers/archetypes/memberOfficeSpending.ts`
- **Layer:** L5 server-domain · **Lines:** 131 · **Fan-out:** 8 · **Fan-in:** 4
- **Imports (internal):** `src/server/core/lookupFiles.ts` *(type)*, `src/server/dossiers/definedRecords/buildDefinedRecord.ts`, `src/server/dossiers/dossierHelpers.ts` *(type)*, `src/server/dossiers/keyedReads.ts`, `src/server/dossiers/sameNameChoices.ts`, `src/server/reportedText.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/memberOfficeSpending.test.ts`, `src/server/publish/lookupJoins.ts`, `src/server/publish/lookupTables.ts`

### `src/server/dossiers/archetypes/memberScorecards.ts`
- **Layer:** L5 server-domain · **Lines:** 293 · **Fan-out:** 7 · **Fan-in:** 8
- **Imports (internal):** `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/fullTableReads.ts`, `src/server/logger.ts`, `src/server/scorecardScores.ts`, `src/types/coverage.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/siteData.ts`
- **Imported by:** `scripts/valueSweeps.ts` *(type)*, `src/server/dossiers/archetypes/addedRecords.test.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/peopleAndProviders.test.ts`, `src/server/dossiers/batch1Dossiers.test.ts`, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/publish/billPageFiles.test.ts`, `src/server/publish/sitePages.ts`

### `src/server/dossiers/archetypes/memberVotes.ts`
- **Layer:** L5 server-domain · **Lines:** 208 · **Fan-out:** 8 · **Fan-in:** 3
- **Imports (internal):** `src/server/dossiers/dossierHelpers.ts` *(type)*, `src/server/dossiers/fullTableReads.ts`, `src/server/dossiers/memberVoteIndex.ts`, `src/server/dossiers/rollCallVotes.ts`, `src/server/manifestService.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dossiers/archetypes/rollCallVotePages.test.ts`, `src/server/dossiers/definedRecords/rollCallVote.ts`, `src/server/publish/sitePages.ts`

### `src/server/dossiers/archetypes/nonprofit527Dossier.ts`
- **Layer:** L5 server-domain · **Lines:** 512 · **Fan-out:** 14 · **Fan-in:** 6
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/core/lookupFiles.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/dossiers/reportedValues.ts`, `src/server/dossiers/sameNameChoices.ts`, `src/server/reportedText.ts`, `src/types/coverage.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/dossiers/archetypes/placesMoneyAndLaws.test.ts`, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`, `src/server/dossiers/searchByWord.test.ts`, `src/server/dossiers/unreadableSources.test.ts`, `src/server/publish/lookupTables.ts`

### `src/server/dossiers/archetypes/oiraMeetings.ts`
- **Layer:** L5 server-domain · **Lines:** 28 · **Fan-out:** 4 · **Fan-in:** 3
- **Imports (internal):** `src/server/core/lookupFiles.ts`, `src/server/dossiers/archetypes/legalNames.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/publish/lookupTables.ts`

### `src/server/dossiers/archetypes/pacCommitteeDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 393 · **Fan-out:** 15 · **Fan-in:** 5
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/core/lookupFiles.ts`, `src/server/dossiers/archetypes/fecProfiles.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/dossiers/reportedValues.ts`, `src/server/dossiers/sameNameChoices.ts`, `src/server/reportedText.ts`, `src/types/coverage.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/archetypes/placesMoneyAndLaws.test.ts`, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/unreadableSources.test.ts`, `src/server/publish/lookupTables.ts`

### `src/server/dossiers/archetypes/partDDrugDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 249 · **Fan-out:** 11 · **Fan-in:** 4
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/core/lookupFiles.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/reportedText.ts`, `src/types/coverage.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/dossiers/archetypes/atlasConceptDossier.ts`, `src/server/dossiers/archetypes/recordPages.test.ts`, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/publish/lookupTables.ts`

### `src/server/dossiers/archetypes/peopleAndProviders.test.ts`
- **Layer:** L5 server-domain · **Lines:** 305 · **Fan-out:** 9 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/server/dossiers/archetypes/healthcareProviderDossier.ts`, `src/server/dossiers/archetypes/memberDisclosures.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/memberScorecards.ts`, `src/server/explorers/datasets/threeBranchTradingExplorer.ts`, `src/server/memberSeatLookup.ts`, `src/server/scorecardScores.ts`, `src/utils/profileAtAGlance.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dossiers/archetypes/placeDistrictDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 591 · **Fan-out:** 16 · **Fan-in:** 5
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/core/lookupFiles.ts` *(type)*, `src/server/dossiers/archetypes/placeElections.ts`, `src/server/dossiers/archetypes/placeMembers.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/dossiers/reportedValues.ts`, `src/types/coverage.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/congressCalendar.ts`, `src/utils/coverageDisplay.ts`, `src/utils/displayNormalization.ts`, `src/utils/districtParser.ts`
- **Imported by:** `src/server/dossiers/archetypes/placesMoneyAndLaws.test.ts`, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`, `src/server/dossiers/unreadableSources.test.ts`, `src/server/publish/lookupTables.ts`

### `src/server/dossiers/archetypes/placeElections.ts`
- **Layer:** L5 server-domain · **Lines:** 331 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/server/dossiers/dossierHelpers.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/dossiers/archetypes/placeDistrictDossier.ts`

### `src/server/dossiers/archetypes/placeMembers.ts`
- **Layer:** L5 server-domain · **Lines:** 82 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/server/dossiers/dossierHelpers.ts`, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/congressCalendar.ts`
- **Imported by:** `src/server/dossiers/archetypes/addedRecords.test.ts`, `src/server/dossiers/archetypes/placeDistrictDossier.ts`

### `src/server/dossiers/archetypes/placesMoneyAndLaws.test.ts`
- **Layer:** L5 server-domain · **Lines:** 292 · **Fan-out:** 9 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/server/dossiers/archetypes/hearingVideoDossier.ts`, `src/server/dossiers/archetypes/hospitalResearchDossier.ts`, `src/server/dossiers/archetypes/nonprofit527Dossier.ts`, `src/server/dossiers/archetypes/pacCommitteeDossier.ts`, `src/server/dossiers/archetypes/placeDistrictDossier.ts`, `src/server/dossiers/archetypes/popularActDossier.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/utils/hearingCopies.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dossiers/archetypes/popularActDossier.ts`
- **Layer:** L5 server-domain · **Lines:** 372 · **Fan-out:** 16 · **Fan-in:** 3
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/data/usCodeCitations.ts`, `src/server/dossiers/archetypes/popularActMatching.ts`, `src/server/dossiers/definedRecords/passages.ts`, `src/server/dossiers/definedRecords/usCodeSection.ts`, `src/server/dossiers/dossierContext.ts` *(type)*, `src/server/dossiers/sameNameChoices.ts`, `src/server/graph/directoryReader.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/officialRecordLinks.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/dossiers/archetypes/placesMoneyAndLaws.test.ts`, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/archetypes/popularActMatching.ts`
- **Layer:** L5 server-domain · **Lines:** 193 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/server/dossiers/sameNameChoices.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/utils/popularActsMerge.ts`
- **Imported by:** `src/server/dossiers/archetypes/popularActDossier.ts`

### `src/server/dossiers/archetypes/recordPages.test.ts`
- **Layer:** L5 server-domain · **Lines:** 431 · **Fan-out:** 10 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/courtCaseDossier.ts`, `src/server/dossiers/archetypes/executiveOrderDossier.ts`, `src/server/dossiers/archetypes/federalAwardTotals.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/archetypes/partDDrugDossier.ts`, `src/types/navigation.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dossiers/archetypes/reportsToCongress.ts`
- **Layer:** L5 server-domain · **Lines:** 58 · **Fan-out:** 4 · **Fan-in:** 3
- **Imports (internal):** `src/server/core/lookupFiles.ts` *(type)*, `src/server/dossiers/definedRecords/pageSpec.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/committeeActivity.ts`, `src/server/publish/lookupTables.ts`

### `src/server/dossiers/archetypes/rollCallVotePages.test.ts`
- **Layer:** L5 server-domain · **Lines:** 111 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/server/dossiers/archetypes/billVotes.ts`, `src/server/dossiers/archetypes/memberVotes.ts`, `src/server/dossiers/rollCallVotes.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dossiers/archetypes/ruleAgenda.ts`
- **Layer:** L5 server-domain · **Lines:** 107 · **Fan-out:** 8 · **Fan-in:** 3
- **Imports (internal):** `src/server/core/lookupFiles.ts` *(type)*, `src/server/dossiers/archetypes/ruleDocuments.ts`, `src/server/dossiers/definedRecords/passages.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/types/coverage.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dossiers/archetypes/addedRecords.test.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/publish/lookupTables.ts`

### `src/server/dossiers/archetypes/ruleDocuments.test.ts`
- **Layer:** L5 server-domain · **Lines:** 112 · **Fan-out:** 5 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/server/core/lookupFiles.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/archetypes/ruleDocuments.ts`, `src/server/openCommentPeriods.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dossiers/archetypes/ruleDocuments.ts`
- **Layer:** L5 server-domain · **Lines:** 265 · **Fan-out:** 9 · **Fan-in:** 8
- **Imports (internal):** `src/server/core/lookupFiles.ts` *(type)*, `src/server/dossiers/definedRecords/passages.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/openCommentPeriods.ts` *(type)*, `src/server/topicRules.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/crsTopicTables.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/archetypes/ruleAgenda.ts`, `src/server/dossiers/archetypes/ruleDocuments.test.ts`, `src/server/dossiers/definedRecords/docket.ts`, `src/server/publish/lookupJoins.ts`, `src/server/publish/lookupTables.ts`, `src/server/publish/recordLists.ts`

### `src/server/dossiers/batch1Dossiers.test.ts`
- **Layer:** L5 server-domain · **Lines:** 266 · **Fan-out:** 16 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/data/searchAliases.ts`, `src/server/activity/streams/oiraStream.ts` *(dyn)*, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/federalJudgeDossier.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts` *(dyn)*, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/archetypes/hospitalResearchDossier.ts` *(dyn)*, `src/server/dossiers/archetypes/memberScorecards.ts`, `src/server/dossiers/dossierContext.ts`, `src/server/explorers/datasets/budgetExplorer.ts` *(dyn)*, `src/server/explorers/datasets/scorecardsExplorer.ts` *(dyn)*, `src/server/graph/graphTypes.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/utils/csrGraphIndex.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dossiers/definedRecords/agencyLawsuit.ts`
- **Layer:** L5 server-domain · **Lines:** 132 · **Fan-out:** 15 · **Fan-in:** 4
- **Imports (internal):** `src/data/usCodeCitations.ts`, `src/server/core/lookupFiles.ts` *(type)*, `src/server/courtCaseTypes.ts`, `src/server/dossiers/definedRecords/buildDefinedRecord.ts`, `src/server/dossiers/definedRecords/pageSpec.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/reportedText.ts`, `src/server/topicRules.ts`, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/joinNames.ts`, `src/utils/organizationNames.ts`, `src/utils/readerText.ts`
- **Imported by:** `src/server/dossiers/definedRecords/definedRecords.test.ts`, `src/server/dossiers/definedRecords/index.ts`, `src/server/dossiers/definedRecords/usCodeSection.ts`, `src/server/publish/lookupJoins.ts`

### `src/server/dossiers/definedRecords/amendment.ts`
- **Layer:** L5 server-domain · **Lines:** 139 · **Fan-out:** 8 · **Fan-in:** 5
- **Imports (internal):** `src/server/core/lookupFiles.ts` *(type)*, `src/server/dossiers/definedRecords/buildDefinedRecord.ts`, `src/server/dossiers/definedRecords/pageSpec.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/dossiers/rollCallVotes.ts`, `src/server/sponsorNames.ts`, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/definedRecords/index.ts`, `src/server/dossiers/definedRecords/rollCallVote.ts`, `src/server/dossiers/definedRecords/rulesAndLaws.test.ts`, `src/server/publish/billPageFiles.test.ts`

### `src/server/dossiers/definedRecords/buildDefinedRecord.ts`
- **Layer:** L5 server-domain · **Lines:** 163 · **Fan-out:** 11 · **Fan-in:** 23
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/data/recordDefinitions.ts`, `src/server/dossiers/definedRecords/pageSpec.ts` *(type)*, `src/server/dossiers/definedRecords/passages.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/keyedReads.ts` *(type)*, `src/server/reportedText.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/committeeActivity.ts`, `src/server/dossiers/archetypes/judgeCareer.ts`, `src/server/dossiers/archetypes/memberOfficeSpending.ts`, `src/server/dossiers/definedRecords/agencyLawsuit.ts`, `src/server/dossiers/definedRecords/amendment.ts`, `src/server/dossiers/definedRecords/crsReport.ts`, `src/server/dossiers/definedRecords/definedRecords.test.ts`, `src/server/dossiers/definedRecords/docket.ts`, `src/server/dossiers/definedRecords/fccProceeding.ts`, `src/server/dossiers/definedRecords/gaoDecision.ts`, `src/server/dossiers/definedRecords/gaoReport.ts`, `src/server/dossiers/definedRecords/grantOpportunity.ts`, `src/server/dossiers/definedRecords/index.ts`, `src/server/dossiers/definedRecords/lawChanges.ts`, `src/server/dossiers/definedRecords/nomination.ts`, `src/server/dossiers/definedRecords/nonprofit.test.ts`, `src/server/dossiers/definedRecords/nonprofit.ts`, `src/server/dossiers/definedRecords/rollCallVote.ts`, `src/server/dossiers/definedRecords/rulesAndLaws.test.ts`, `src/server/dossiers/definedRecords/sanction.ts`, `src/server/publish/countryJoins.test.ts`, `src/server/publish/recordLists.ts`

### `src/server/dossiers/definedRecords/cfrPart.ts`
- **Layer:** L5 server-domain · **Lines:** 129 · **Fan-out:** 9 · **Fan-in:** 2
- **Imports (internal):** `src/data/cfrCitations.ts`, `src/server/core/lookupFiles.ts` *(type)*, `src/server/dossiers/definedRecords/pageSpec.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/insights/extended/cfrTitles.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/joinNames.ts`
- **Imported by:** `src/server/dossiers/definedRecords/index.ts`, `src/server/publish/lookupJoins.ts`

### `src/server/dossiers/definedRecords/country.ts`
- **Layer:** L5 server-domain · **Lines:** 208 · **Fan-out:** 10 · **Fan-in:** 2
- **Imports (internal):** `src/data/countries.ts`, `src/server/core/lookupFiles.ts` *(type)*, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/definedRecords/pageSpec.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/insights/core/coreTypes.ts`, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`, `src/utils/joinNames.ts`
- **Imported by:** `src/server/dossiers/definedRecords/index.ts`, `src/server/publish/countryJoins.test.ts`

### `src/server/dossiers/definedRecords/crsReport.ts`
- **Layer:** L5 server-domain · **Lines:** 57 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `src/data/recordDefinitions.ts`, `src/server/core/lookupFiles.ts` *(type)*, `src/server/dossiers/definedRecords/buildDefinedRecord.ts`, `src/server/dossiers/definedRecords/pageSpec.ts` *(type)*, `src/server/dossiers/keyedReads.ts`, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dossiers/definedRecords/index.ts`

### `src/server/dossiers/definedRecords/definedRecords.test.ts`
- **Layer:** L5 server-domain · **Lines:** 213 · **Fan-out:** 12 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/data/recordDefinitions.ts`, `src/server/dossiers/definedRecords/agencyLawsuit.ts`, `src/server/dossiers/definedRecords/buildDefinedRecord.ts`, `src/server/dossiers/definedRecords/index.ts`, `src/server/dossiers/definedRecords/rollCallVote.ts`, `src/server/dossiers/definedRecords/usCodeSection.ts`, `src/server/dossiers/keyedReads.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts`, `src/utils/organizationNames.ts`, `src/utils/sourceTableNames.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dossiers/definedRecords/docket.ts`
- **Layer:** L5 server-domain · **Lines:** 190 · **Fan-out:** 12 · **Fan-in:** 3
- **Imports (internal):** `src/server/core/lookupFiles.ts` *(type)*, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/archetypes/ruleDocuments.ts`, `src/server/dossiers/definedRecords/buildDefinedRecord.ts`, `src/server/dossiers/definedRecords/pageSpec.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/logger.ts`, `src/server/openCommentPeriods.ts`, `src/utils/civicPrimitives.ts`, `src/utils/joinNames.ts`, `src/utils/organizationNames.ts`
- **Imported by:** `src/server/dossiers/definedRecords/index.ts`, `src/server/dossiers/definedRecords/rulesAndLaws.test.ts`, `src/server/publish/lookupJoins.ts`

### `src/server/dossiers/definedRecords/fccProceeding.ts`
- **Layer:** L5 server-domain · **Lines:** 101 · **Fan-out:** 9 · **Fan-in:** 1
- **Imports (internal):** `src/server/core/fccFilings.ts`, `src/server/core/lookupFiles.ts` *(type)*, `src/server/dossiers/definedRecords/buildDefinedRecord.ts`, `src/server/dossiers/definedRecords/pageSpec.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/keyedReads.ts`, `src/utils/civicPrimitives.ts`, `src/utils/joinNames.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/dossiers/definedRecords/index.ts`

### `src/server/dossiers/definedRecords/gaoDecision.ts`
- **Layer:** L5 server-domain · **Lines:** 82 · **Fan-out:** 7 · **Fan-in:** 1
- **Imports (internal):** `src/server/core/lookupFiles.ts` *(type)*, `src/server/dossiers/definedRecords/buildDefinedRecord.ts`, `src/server/dossiers/definedRecords/pageSpec.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/topicRules.ts`, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dossiers/definedRecords/index.ts`

### `src/server/dossiers/definedRecords/gaoReport.ts`
- **Layer:** L5 server-domain · **Lines:** 129 · **Fan-out:** 8 · **Fan-in:** 1
- **Imports (internal):** `src/server/core/lookupFiles.ts` *(type)*, `src/server/dossiers/definedRecords/buildDefinedRecord.ts`, `src/server/dossiers/definedRecords/pageSpec.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/topicRules.ts`, `src/utils/civicPrimitives.ts`, `src/utils/joinNames.ts`
- **Imported by:** `src/server/dossiers/definedRecords/index.ts`

### `src/server/dossiers/definedRecords/grantOpportunity.ts`
- **Layer:** L5 server-domain · **Lines:** 100 · **Fan-out:** 8 · **Fan-in:** 3
- **Imports (internal):** `src/server/core/lookupFiles.ts` *(type)*, `src/server/dossiers/definedRecords/buildDefinedRecord.ts`, `src/server/dossiers/definedRecords/pageSpec.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/reportedText.ts`, `src/server/topicRules.ts`, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dossiers/definedRecords/index.ts`, `src/server/dossiers/definedRecords/rulesAndLaws.test.ts`, `src/server/publish/lookupJoins.ts`

### `src/server/dossiers/definedRecords/index.ts`
- **Layer:** L5 server-domain · **Lines:** 72 · **Fan-out:** 21 · **Fan-in:** 7
- **Imports (internal):** `src/server/core/lookupFiles.ts` *(type)*, `src/server/dossiers/definedRecords/agencyLawsuit.ts`, `src/server/dossiers/definedRecords/amendment.ts`, `src/server/dossiers/definedRecords/buildDefinedRecord.ts`, `src/server/dossiers/definedRecords/cfrPart.ts`, `src/server/dossiers/definedRecords/country.ts`, `src/server/dossiers/definedRecords/crsReport.ts`, `src/server/dossiers/definedRecords/docket.ts`, `src/server/dossiers/definedRecords/fccProceeding.ts`, `src/server/dossiers/definedRecords/gaoDecision.ts`, `src/server/dossiers/definedRecords/gaoReport.ts`, `src/server/dossiers/definedRecords/grantOpportunity.ts`, `src/server/dossiers/definedRecords/lawChanges.ts`, `src/server/dossiers/definedRecords/nomination.ts`, `src/server/dossiers/definedRecords/nonprofit.ts`, `src/server/dossiers/definedRecords/pageSpec.ts` *(type)*, `src/server/dossiers/definedRecords/rollCallVote.ts`, `src/server/dossiers/definedRecords/sanction.ts`, `src/server/dossiers/definedRecords/usCodeSection.ts`, `src/server/dossiers/dossierHelpers.ts` *(type)*, `src/types/navigation.ts`
- **Imported by:** `scripts/check-page-weight.ts`, `src/server/dossiers/definedRecords/definedRecords.test.ts`, `src/server/dossiers/definedRecords/rulesAndLaws.test.ts`, `src/server/dossiers/registry.ts`, `src/server/publish/lookupTables.ts`, `src/server/publish/recordLists.test.ts`, `src/server/publish/recordLists.ts`

### `src/server/dossiers/definedRecords/lawChanges.ts`
- **Layer:** L5 server-domain · **Lines:** 157 · **Fan-out:** 9 · **Fan-in:** 4
- **Imports (internal):** `src/data/usCodeCitations.ts`, `src/server/core/lookupFiles.ts` *(type)*, `src/server/dossiers/definedRecords/buildDefinedRecord.ts`, `src/server/dossiers/definedRecords/pageSpec.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/keyedReads.ts`, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/joinNames.ts`
- **Imported by:** `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/definedRecords/index.ts`, `src/server/dossiers/definedRecords/rulesAndLaws.test.ts`, `src/server/dossiers/definedRecords/usCodeSection.ts`

### `src/server/dossiers/definedRecords/nomination.ts`
- **Layer:** L5 server-domain · **Lines:** 115 · **Fan-out:** 8 · **Fan-in:** 1
- **Imports (internal):** `src/server/core/lookupFiles.ts` *(type)*, `src/server/dossiers/definedRecords/buildDefinedRecord.ts`, `src/server/dossiers/definedRecords/pageSpec.ts` *(type)*, `src/server/dossiers/definedRecords/rollCallVote.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/dossiers/rollCallVotes.ts`, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dossiers/definedRecords/index.ts`

### `src/server/dossiers/definedRecords/nonprofit.test.ts`
- **Layer:** L5 server-domain · **Lines:** 44 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/server/dossiers/definedRecords/buildDefinedRecord.ts`, `src/server/dossiers/definedRecords/nonprofit.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dossiers/definedRecords/nonprofit.ts`
- **Layer:** L5 server-domain · **Lines:** 173 · **Fan-out:** 11 · **Fan-in:** 4
- **Imports (internal):** `src/data/nonprofitFields.ts`, `src/server/core/lookupFiles.ts` *(type)*, `src/server/dossiers/definedRecords/buildDefinedRecord.ts`, `src/server/dossiers/definedRecords/pageSpec.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/keyedReads.ts`, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`, `src/utils/joinNames.ts`
- **Imported by:** `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/definedRecords/index.ts`, `src/server/dossiers/definedRecords/nonprofit.test.ts`, `src/server/publish/nonprofitJoins.ts`

### `src/server/dossiers/definedRecords/pageSpec.ts`
- **Layer:** L5 server-domain · **Lines:** 111 · **Fan-out:** 6 · **Fan-in:** 20
- **Imports (internal):** `src/server/core/lookupFiles.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts` *(type)*, `src/server/dossiers/keyedReads.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*
- **Imported by:** `src/server/dossiers/archetypes/reportsToCongress.ts` *(type)*, `src/server/dossiers/definedRecords/agencyLawsuit.ts` *(type)*, `src/server/dossiers/definedRecords/amendment.ts` *(type)*, `src/server/dossiers/definedRecords/buildDefinedRecord.ts` *(type)*, `src/server/dossiers/definedRecords/cfrPart.ts` *(type)*, `src/server/dossiers/definedRecords/country.ts` *(type)*, `src/server/dossiers/definedRecords/crsReport.ts` *(type)*, `src/server/dossiers/definedRecords/docket.ts` *(type)*, `src/server/dossiers/definedRecords/fccProceeding.ts` *(type)*, `src/server/dossiers/definedRecords/gaoDecision.ts` *(type)*, `src/server/dossiers/definedRecords/gaoReport.ts` *(type)*, `src/server/dossiers/definedRecords/grantOpportunity.ts` *(type)*, `src/server/dossiers/definedRecords/index.ts` *(type)*, `src/server/dossiers/definedRecords/lawChanges.ts` *(type)*, `src/server/dossiers/definedRecords/nomination.ts` *(type)*, `src/server/dossiers/definedRecords/nonprofit.ts` *(type)*, `src/server/dossiers/definedRecords/rollCallVote.ts` *(type)*, `src/server/dossiers/definedRecords/sanction.ts` *(type)*, `src/server/dossiers/definedRecords/usCodeSection.ts` *(type)*, `src/server/publish/recordLists.ts` *(type)*

### `src/server/dossiers/definedRecords/passages.ts`
- **Layer:** L5 server-domain · **Lines:** 38 · **Fan-out:** 2 · **Fan-in:** 5
- **Imports (internal):** `src/server/dossiers/dossierHelpers.ts`, `src/types/entities.ts` *(type)*
- **Imported by:** `src/server/dossiers/archetypes/popularActDossier.ts`, `src/server/dossiers/archetypes/ruleAgenda.ts`, `src/server/dossiers/archetypes/ruleDocuments.ts`, `src/server/dossiers/definedRecords/buildDefinedRecord.ts`, `src/server/graph/agencyDescriptions.ts`

### `src/server/dossiers/definedRecords/rollCallVote.ts`
- **Layer:** L5 server-domain · **Lines:** 205 · **Fan-out:** 17 · **Fan-in:** 3
- **Imports (internal):** `src/server/core/lookupFiles.ts` *(type)*, `src/server/core/rowRuns.ts`, `src/server/dossiers/archetypes/billVotes.ts`, `src/server/dossiers/archetypes/memberVotes.ts`, `src/server/dossiers/definedRecords/amendment.ts`, `src/server/dossiers/definedRecords/buildDefinedRecord.ts`, `src/server/dossiers/definedRecords/pageSpec.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/dossiers/rollCallVotes.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/districtParser.ts`, `src/utils/joinNames.ts`, `src/utils/readerText.ts`
- **Imported by:** `src/server/dossiers/definedRecords/definedRecords.test.ts`, `src/server/dossiers/definedRecords/index.ts`, `src/server/dossiers/definedRecords/nomination.ts`

### `src/server/dossiers/definedRecords/rulesAndLaws.test.ts`
- **Layer:** L5 server-domain · **Lines:** 167 · **Fan-out:** 11 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/data/docketNumbers.ts`, `src/server/dossiers/definedRecords/amendment.ts`, `src/server/dossiers/definedRecords/buildDefinedRecord.ts`, `src/server/dossiers/definedRecords/docket.ts`, `src/server/dossiers/definedRecords/grantOpportunity.ts`, `src/server/dossiers/definedRecords/index.ts`, `src/server/dossiers/definedRecords/lawChanges.ts`, `src/server/dossiers/keyedReads.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/officialRecordLinks.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dossiers/definedRecords/sanction.ts`
- **Layer:** L5 server-domain · **Lines:** 184 · **Fan-out:** 9 · **Fan-in:** 1
- **Imports (internal):** `src/server/core/lookupFiles.ts` *(type)*, `src/server/dossiers/definedRecords/buildDefinedRecord.ts`, `src/server/dossiers/definedRecords/pageSpec.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/topicRules.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/joinNames.ts`
- **Imported by:** `src/server/dossiers/definedRecords/index.ts`

### `src/server/dossiers/definedRecords/usCodeSection.ts`
- **Layer:** L5 server-domain · **Lines:** 155 · **Fan-out:** 13 · **Fan-in:** 3
- **Imports (internal):** `src/data/usCodeCitations.ts`, `src/data/usCodeTitles.ts`, `src/server/core/lookupFiles.ts` *(type)*, `src/server/dossiers/definedRecords/agencyLawsuit.ts`, `src/server/dossiers/definedRecords/lawChanges.ts`, `src/server/dossiers/definedRecords/pageSpec.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/topicRules.ts`, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/joinNames.ts`
- **Imported by:** `src/server/dossiers/archetypes/popularActDossier.ts`, `src/server/dossiers/definedRecords/definedRecords.test.ts`, `src/server/dossiers/definedRecords/index.ts`

### `src/server/dossiers/dossierContext.ts`
- **Layer:** L5 server-domain · **Lines:** 234 · **Fan-out:** 9 · **Fan-in:** 15
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/data/recordTypeLabels.ts`, `src/server/dossiers/exactEntityIds.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/recordDirectory.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/displayNormalization.ts`, `src/utils/edgeLookup.ts`
- **Imported by:** `src/server/dossiers/archetypes/agencyPage.ts`, `src/server/dossiers/archetypes/atlasConceptDossier.ts`, `src/server/dossiers/archetypes/courtCaseDossier.ts`, `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/archetypes/entityGraphResolver.ts` *(type)*, `src/server/dossiers/archetypes/entityPages.test.ts`, `src/server/dossiers/archetypes/executiveOrderDossier.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/dossiers/archetypes/federalJudgeDossier.ts`, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/archetypes/healthcareProviderDossier.ts`, `src/server/dossiers/archetypes/memberDirectory.ts` *(type)*, `src/server/dossiers/archetypes/popularActDossier.ts` *(type)*, `src/server/dossiers/batch1Dossiers.test.ts`, `src/server/dossiers/registry.ts`

### `src/server/dossiers/dossierHelpers.test.ts`
- **Layer:** L5 server-domain · **Lines:** 77 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/manifestService.ts`
- **Imports (external):** `node:assert/strict`, `node:fs`, `node:test`
- **Imported by:** *(none)*

### `src/server/dossiers/dossierHelpers.ts`
- **Layer:** L5 server-domain · **Lines:** 185 · **Fan-out:** 9 · **Fan-in:** 76
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/server/core/parquetSlice.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/types/coverage.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/activity/streams/policyStatementsStream.ts`, `src/server/dossiers/archetypes/addedRecords.test.ts`, `src/server/dossiers/archetypes/billCosponsors.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/billReviews.ts`, `src/server/dossiers/archetypes/billSourceReads.ts` *(type)*, `src/server/dossiers/archetypes/billTextVersions.ts`, `src/server/dossiers/archetypes/billVotes.ts` *(type)*, `src/server/dossiers/archetypes/committeeActivity.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/courtCaseDossier.ts`, `src/server/dossiers/archetypes/courtJudgeStatus.ts`, `src/server/dossiers/archetypes/executiveOrderDossier.ts`, `src/server/dossiers/archetypes/fecProfiles.ts` *(type)*, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/dossiers/archetypes/federalAwardTotals.ts` *(type)*, `src/server/dossiers/archetypes/federalJudgeDossier.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/archetypes/healthcareProviderDossier.ts`, `src/server/dossiers/archetypes/hearingLinks.ts` *(type)*, `src/server/dossiers/archetypes/hearingVideoDossier.ts`, `src/server/dossiers/archetypes/hospitalResearchDossier.ts`, `src/server/dossiers/archetypes/judgeCareer.ts` *(type)*, `src/server/dossiers/archetypes/judgeDisclosures.ts` *(type)*, `src/server/dossiers/archetypes/judgeIdentity.ts` *(type)*, `src/server/dossiers/archetypes/justiceVotes.ts` *(type)*, `src/server/dossiers/archetypes/meetingVideos.ts`, `src/server/dossiers/archetypes/memberCampaignMoney.ts` *(type)*, `src/server/dossiers/archetypes/memberDisclosures.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/memberOfficeSpending.ts` *(type)*, `src/server/dossiers/archetypes/memberScorecards.ts`, `src/server/dossiers/archetypes/memberVotes.ts` *(type)*, `src/server/dossiers/archetypes/nonprofit527Dossier.ts`, `src/server/dossiers/archetypes/oiraMeetings.ts`, `src/server/dossiers/archetypes/pacCommitteeDossier.ts`, `src/server/dossiers/archetypes/partDDrugDossier.ts`, `src/server/dossiers/archetypes/placeDistrictDossier.ts`, `src/server/dossiers/archetypes/placeElections.ts` *(type)*, `src/server/dossiers/archetypes/placeMembers.ts`, `src/server/dossiers/archetypes/reportsToCongress.ts` *(type)*, `src/server/dossiers/archetypes/ruleAgenda.ts`, `src/server/dossiers/archetypes/ruleDocuments.ts`, `src/server/dossiers/definedRecords/agencyLawsuit.ts`, `src/server/dossiers/definedRecords/amendment.ts`, `src/server/dossiers/definedRecords/buildDefinedRecord.ts`, `src/server/dossiers/definedRecords/cfrPart.ts`, `src/server/dossiers/definedRecords/country.ts`, `src/server/dossiers/definedRecords/docket.ts`, `src/server/dossiers/definedRecords/fccProceeding.ts`, `src/server/dossiers/definedRecords/gaoDecision.ts`, `src/server/dossiers/definedRecords/gaoReport.ts`, `src/server/dossiers/definedRecords/grantOpportunity.ts`, `src/server/dossiers/definedRecords/index.ts` *(type)*, `src/server/dossiers/definedRecords/lawChanges.ts`, `src/server/dossiers/definedRecords/nomination.ts`, `src/server/dossiers/definedRecords/nonprofit.ts`, `src/server/dossiers/definedRecords/pageSpec.ts` *(type)*, `src/server/dossiers/definedRecords/passages.ts`, `src/server/dossiers/definedRecords/rollCallVote.ts`, `src/server/dossiers/definedRecords/sanction.ts`, `src/server/dossiers/definedRecords/usCodeSection.ts`, `src/server/dossiers/dossierHelpers.test.ts`, `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/fullTableReads.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/dossiers/linkValidator.ts`, `src/server/dossiers/memberVoteIndex.ts` *(type)*, `src/server/dossiers/registry.ts` *(type)*, `src/server/dossiers/reportedValues.ts` *(type)*, `src/server/dossiers/rollCallVotes.ts`, `src/server/explorers/datasets/loperBrightRiskExplorer.ts`, `src/server/explorers/datasets/telecomIndependentExplorer.ts`, `src/server/insights/extended/loperBrightRisk.ts`, `src/server/publish/meetingVideos.ts`

### `src/server/dossiers/dossierTransforms.test.ts`
- **Layer:** L5 server-domain · **Lines:** 491 · **Fan-out:** 26 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/server/crsTopicTables.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/courtCaseDossier.ts`, `src/server/dossiers/archetypes/executiveOrderDossier.ts`, `src/server/dossiers/archetypes/federalAgencyMatching.ts`, `src/server/dossiers/archetypes/federalJudgeDossier.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/archetypes/healthcareProviderDossier.ts`, `src/server/dossiers/archetypes/hearingVideoDossier.ts`, `src/server/dossiers/archetypes/hospitalResearchDossier.ts`, `src/server/dossiers/archetypes/judgeIdentity.ts`, `src/server/dossiers/archetypes/memberCampaignMoney.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/memberScorecards.ts`, `src/server/dossiers/archetypes/nonprofit527Dossier.ts`, `src/server/dossiers/archetypes/pacCommitteeDossier.ts`, `src/server/dossiers/archetypes/partDDrugDossier.ts`, `src/server/dossiers/archetypes/placeDistrictDossier.ts`, `src/server/dossiers/archetypes/popularActDossier.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/registry.ts`, `src/utils/civicPrimitives.ts` *(dyn)*, `src/utils/tableCsv.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dossiers/exactEntityIds.ts`
- **Layer:** L5 server-domain · **Lines:** 135 · **Fan-out:** 2 · **Fan-in:** 6
- **Imports (internal):** `src/server/graph/graphTypes.ts` *(type)*, `src/types/navigation.ts` *(type)*
- **Imported by:** `src/server/dossiers/archetypes/entityGraphResolver.ts`, `src/server/dossiers/dossierContext.ts`, `src/server/dossiers/linkValidator.ts`, `src/server/dossiers/registry.ts`, `src/server/graph/entityRelationships.ts`, `src/server/publish/searchNames.ts`

### `src/server/dossiers/fullTableReads.ts`
- **Layer:** L5 server-domain · **Lines:** 56 · **Fan-out:** 4 · **Fan-in:** 6
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`
- **Imported by:** `src/server/dossiers/archetypes/committeeActivity.ts`, `src/server/dossiers/archetypes/hearingVideoDossier.ts`, `src/server/dossiers/archetypes/memberDisclosures.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/memberScorecards.ts`, `src/server/dossiers/archetypes/memberVotes.ts`

### `src/server/dossiers/keyedReads.ts`
- **Layer:** L5 server-domain · **Lines:** 100 · **Fan-out:** 7 · **Fan-in:** 40
- **Imports (internal):** `src/server/core/lookupFiles.ts`, `src/server/core/parquetSlice.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/types/coverage.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/companyEnforcement.ts`, `src/server/dossiers/archetypes/companyInsiderTrades.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/courtCaseDossier.ts`, `src/server/dossiers/archetypes/courtJudgeStatus.ts`, `src/server/dossiers/archetypes/executiveOrderDossier.ts`, `src/server/dossiers/archetypes/federalJudgeDossier.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/archetypes/healthcareProviderDossier.ts`, `src/server/dossiers/archetypes/hearingVideoDossier.ts`, `src/server/dossiers/archetypes/hospitalResearchDossier.ts`, `src/server/dossiers/archetypes/judgeCareer.ts`, `src/server/dossiers/archetypes/memberOfficeSpending.ts`, `src/server/dossiers/archetypes/nonprofit527Dossier.ts`, `src/server/dossiers/archetypes/pacCommitteeDossier.ts`, `src/server/dossiers/archetypes/partDDrugDossier.ts`, `src/server/dossiers/archetypes/placeDistrictDossier.ts`, `src/server/dossiers/definedRecords/agencyLawsuit.ts`, `src/server/dossiers/definedRecords/amendment.ts`, `src/server/dossiers/definedRecords/buildDefinedRecord.ts` *(type)*, `src/server/dossiers/definedRecords/cfrPart.ts`, `src/server/dossiers/definedRecords/country.ts`, `src/server/dossiers/definedRecords/crsReport.ts`, `src/server/dossiers/definedRecords/definedRecords.test.ts` *(type)*, `src/server/dossiers/definedRecords/docket.ts`, `src/server/dossiers/definedRecords/fccProceeding.ts`, `src/server/dossiers/definedRecords/gaoDecision.ts`, `src/server/dossiers/definedRecords/gaoReport.ts`, `src/server/dossiers/definedRecords/grantOpportunity.ts`, `src/server/dossiers/definedRecords/lawChanges.ts`, `src/server/dossiers/definedRecords/nomination.ts`, `src/server/dossiers/definedRecords/nonprofit.ts`, `src/server/dossiers/definedRecords/pageSpec.ts` *(type)*, `src/server/dossiers/definedRecords/rollCallVote.ts`, `src/server/dossiers/definedRecords/rulesAndLaws.test.ts` *(type)*, `src/server/dossiers/definedRecords/sanction.ts`, `src/server/dossiers/definedRecords/usCodeSection.ts`, `src/server/publish/lookupTables.ts`

### `src/server/dossiers/linkValidator.test.ts`
- **Layer:** L5 server-domain · **Lines:** 546 · **Fan-out:** 9 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/server/directory.ts`, `src/server/dossiers/linkValidator.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/topicDirectory.ts`, `src/types/entities.ts` *(type)*, `src/utils/districtParser.ts`, `src/utils/graphKernel.ts`, `src/utils/officialRecordLinks.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dossiers/linkValidator.ts`
- **Layer:** L5 server-domain · **Lines:** 531 · **Fan-out:** 12 · **Fan-in:** 8
- **Imports (internal):** `src/data/recordDefinitions.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/exactEntityIds.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/graph/recordDirectory.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/districtParser.ts`, `src/utils/federalAgencyMatching.ts`
- **Imported by:** `src/server/activity/feedService.ts`, `src/server/dossiers/linkValidator.test.ts`, `src/server/dossiers/registry.ts`, `src/server/explorers/datasets/revolvingDoorExplorer.ts`, `src/server/explorers/explorerEntityLinking.ts`, `src/server/explorers/explorerService.ts`, `src/server/liveInsightsService.ts`, `src/server/publish/sitePages.ts`

### `src/server/dossiers/memberVoteIndex.test.ts`
- **Layer:** L5 server-domain · **Lines:** 35 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/server/dossiers/memberVoteIndex.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dossiers/memberVoteIndex.ts`
- **Layer:** L5 server-domain · **Lines:** 115 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/dossiers/dossierHelpers.ts` *(type)*, `src/utils/ttlCache.ts`
- **Imported by:** `src/server/dossiers/archetypes/memberVotes.ts`, `src/server/dossiers/memberVoteIndex.test.ts`

### `src/server/dossiers/registry.test.ts`
- **Layer:** L5 server-domain · **Lines:** 22 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/server/dossiers/registry.ts`, `src/utils/destinationModel.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dossiers/registry.ts`
- **Layer:** L5 server-domain · **Lines:** 170 · **Fan-out:** 28 · **Fan-in:** 3
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/server/directory.ts`, `src/server/dossiers/archetypes/agencyPage.ts`, `src/server/dossiers/archetypes/atlasConceptDossier.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/courtCaseDossier.ts`, `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/archetypes/executiveOrderDossier.ts`, `src/server/dossiers/archetypes/federalJudgeDossier.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/archetypes/healthcareProviderDossier.ts`, `src/server/dossiers/archetypes/hearingVideoDossier.ts`, `src/server/dossiers/archetypes/hospitalResearchDossier.ts`, `src/server/dossiers/archetypes/memberDirectory.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/nonprofit527Dossier.ts`, `src/server/dossiers/archetypes/placeDistrictDossier.ts`, `src/server/dossiers/archetypes/popularActDossier.ts`, `src/server/dossiers/definedRecords/index.ts`, `src/server/dossiers/dossierContext.ts`, `src/server/dossiers/dossierHelpers.ts` *(type)*, `src/server/dossiers/exactEntityIds.ts`, `src/server/dossiers/linkValidator.ts`, `src/server/graph/directoryReader.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dossiers/dossierTransforms.test.ts`, `src/server/dossiers/registry.test.ts`, `src/server/recordPages.ts`

### `src/server/dossiers/reportedValues.ts`
- **Layer:** L5 server-domain · **Lines:** 28 · **Fan-out:** 3 · **Fan-in:** 13
- **Imports (internal):** `src/server/dossiers/dossierHelpers.ts` *(type)*, `src/types/coverage.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dossiers/archetypes/billReviews.ts`, `src/server/dossiers/archetypes/billTextVersions.ts`, `src/server/dossiers/archetypes/billVotes.ts`, `src/server/dossiers/archetypes/healthcareProviderDossier.ts`, `src/server/dossiers/archetypes/hearingVideoDossier.ts`, `src/server/dossiers/archetypes/hospitalResearchDossier.ts`, `src/server/dossiers/archetypes/justiceVotes.ts`, `src/server/dossiers/archetypes/memberCampaignMoney.ts`, `src/server/dossiers/archetypes/memberDisclosures.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/nonprofit527Dossier.ts`, `src/server/dossiers/archetypes/pacCommitteeDossier.ts`, `src/server/dossiers/archetypes/placeDistrictDossier.ts`

### `src/server/dossiers/rollCallVotes.ts`
- **Layer:** L5 server-domain · **Lines:** 85 · **Fan-out:** 3 · **Fan-in:** 8
- **Imports (internal):** `src/server/dossiers/dossierHelpers.ts`, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/activity/streams/rollCallVotesStream.ts`, `src/server/dossiers/archetypes/billVotes.ts`, `src/server/dossiers/archetypes/memberVotes.ts`, `src/server/dossiers/archetypes/rollCallVotePages.test.ts`, `src/server/dossiers/definedRecords/amendment.ts`, `src/server/dossiers/definedRecords/nomination.ts`, `src/server/dossiers/definedRecords/rollCallVote.ts`, `src/server/topicStages.ts`

### `src/server/dossiers/sameNameChoices.ts`
- **Layer:** L5 server-domain · **Lines:** 125 · **Fan-out:** 3 · **Fan-in:** 9
- **Imports (internal):** `src/data/archetypeRegistry.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*
- **Imported by:** `src/server/dossiers/archetypes/hearingVideoDossier.ts`, `src/server/dossiers/archetypes/memberDisclosures.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/memberOfficeSpending.ts`, `src/server/dossiers/archetypes/nonprofit527Dossier.ts`, `src/server/dossiers/archetypes/pacCommitteeDossier.ts`, `src/server/dossiers/archetypes/popularActDossier.ts`, `src/server/dossiers/archetypes/popularActMatching.ts`, `src/server/publish/meetingVideos.ts`

### `src/server/dossiers/searchByWord.test.ts`
- **Layer:** L5 server-domain · **Lines:** 62 · **Fan-out:** 6 · **Fan-in:** 0
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/data/archetypeRegistry.ts`, `src/server/core/lookupFiles.ts`, `src/server/dossiers/archetypes/nonprofit527Dossier.ts`, `src/server/manifestService.ts`, `src/utils/siteData.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/dossiers/unreadableSources.test.ts`
- **Layer:** L5 server-domain · **Lines:** 64 · **Fan-out:** 12 · **Fan-in:** 0
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/data/archetypeRegistry.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/healthcareProviderDossier.ts`, `src/server/dossiers/archetypes/hearingVideoDossier.ts`, `src/server/dossiers/archetypes/hospitalResearchDossier.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/nonprofit527Dossier.ts`, `src/server/dossiers/archetypes/pacCommitteeDossier.ts`, `src/server/dossiers/archetypes/placeDistrictDossier.ts`, `src/server/manifestService.ts`, `src/types/navigation.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/explorers/batch1Explorers.test.ts`
- **Layer:** L5 server-domain · **Lines:** 124 · **Fan-out:** 10 · **Fan-in:** 0
- **Imports (internal):** `src/server/directory.ts` *(type)*, `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasets/foreignFootprintExplorer.ts`, `src/server/explorers/datasets/healthcareExplorer.ts`, `src/server/explorers/datasets/judicialRecusalExplorer.ts`, `src/server/explorers/datasets/threeBranchTradingExplorer.ts`, `src/server/explorers/explorerEntityLinking.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/memberSeatLookup.ts`, `src/utils/csrGraphIndex.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/explorers/canonicalExplorerRegistry.ts`
- **Layer:** L5 server-domain · **Lines:** 262 · **Fan-out:** 35 · **Fan-in:** 6
- **Imports (internal):** `src/server/explorers/datasets/agencyLineageExplorer.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/explorers/datasets/budgetExplorer.ts`, `src/server/explorers/datasets/catalogIntegrityExplorer.ts`, `src/server/explorers/datasets/contractingAtlasExplorer.ts`, `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/explorers/datasets/corporateShadowExplorer.ts`, `src/server/explorers/datasets/execLegFrictionExplorer.ts`, `src/server/explorers/datasets/fecFaraEnforcementExplorer.ts`, `src/server/explorers/datasets/foreignFootprintExplorer.ts`, `src/server/explorers/datasets/gaoOversightExplorer.ts`, `src/server/explorers/datasets/healthcareExplorer.ts`, `src/server/explorers/datasets/hearingIntelligenceExplorer.ts`, `src/server/explorers/datasets/insiderTradesExplorer.ts`, `src/server/explorers/datasets/jfcCoalitionsExplorer.ts`, `src/server/explorers/datasets/judicialRecusalExplorer.ts`, `src/server/explorers/datasets/judiciaryPrecedentExplorer.ts`, `src/server/explorers/datasets/loperBrightRiskExplorer.ts`, `src/server/explorers/datasets/moneyInfluenceExplorer.ts`, `src/server/explorers/datasets/nonprofitGrantFlowExplorer.ts`, `src/server/explorers/datasets/officeSpendingExplorer.ts`, `src/server/explorers/datasets/ownershipInterlocksExplorer.ts`, `src/server/explorers/datasets/popularActChurnExplorer.ts`, `src/server/explorers/datasets/preFlaggedConflictsExplorer.ts`, `src/server/explorers/datasets/providerIntegrityExplorer.ts`, `src/server/explorers/datasets/revolvingDoorExplorer.ts`, `src/server/explorers/datasets/rulemakingExplorer.ts`, `src/server/explorers/datasets/scorecardsExplorer.ts`, `src/server/explorers/datasets/secEnforcementExplorer.ts`, `src/server/explorers/datasets/telecomIndependentExplorer.ts`, `src/server/explorers/datasets/threeBranchTradingExplorer.ts`, `src/server/explorers/datasets/topicAtlasExplorer.ts`, `src/server/explorers/explorerCore.ts` *(type)*, `src/server/providerOwnership.ts`, `src/types/entities.ts` *(type)*
- **Imported by:** `src/server/chartTableFilters.test.ts`, `src/server/explorers/batch1Explorers.test.ts`, `src/server/explorers/datasetTruth.test.ts`, `src/server/explorers/explorerService.ts`, `src/server/explorers/explorerTransforms.test.ts`, `src/server/insights/expanded/expandedTransforms.test.ts`

### `src/server/explorers/congressBills.test.ts`
- **Layer:** L5 server-domain · **Lines:** 118 · **Fan-out:** 4 · **Fan-in:** 0
- **Imports (internal):** `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/explorers/datasets/congressBillsExplorer.ts`, `src/utils/billExplorer.ts`, `src/utils/civicPrimitives.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/explorers/courtKeys.ts`
- **Layer:** L5 server-domain · **Lines:** 108 · **Fan-out:** 0 · **Fan-in:** 2
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/explorers/explorerEntityLinking.test.ts`, `src/server/explorers/explorerEntityLinking.ts`

### `src/server/explorers/datasets/agencyLineageExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 8 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts` *(type)*, `src/server/explorers/lifecycleExplorer.ts`, `src/server/graph/graphStore.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`

### `src/server/explorers/datasets/awardRecipients.ts`
- **Layer:** L5 server-domain · **Lines:** 74 · **Fan-out:** 6 · **Fan-in:** 3
- **Imports (internal):** `src/server/awardRecipientRules.ts`, `src/server/explorers/explorerCore.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/reportedText.ts`, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/explorers/datasets/contractingAtlasExplorer.ts`, `src/server/explorers/datasetTruth.test.ts`, `src/server/pageHalvesAgree.test.ts`

### `src/server/explorers/datasets/billDiffsExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 206 · **Fan-out:** 7 · **Fan-in:** 3
- **Imports (internal):** `src/server/billVersions.ts`, `src/server/core/parquetSlice.ts`, `src/server/explorers/datasets/congressBillsExplorer.ts`, `src/server/explorers/explorerCore.ts`, `src/server/reportedText.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/chartTableFilters.test.ts`, `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/congressBills.test.ts`

### `src/server/explorers/datasets/budgetExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 184 · **Fan-out:** 5 · **Fan-in:** 3
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/reportedText.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/dossiers/batch1Dossiers.test.ts` *(dyn)*, `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasetTruth.test.ts`

### `src/server/explorers/datasets/catalogIntegrityExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 8 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts` *(type)*, `src/server/explorers/lifecycleExplorer.ts`, `src/server/graph/graphStore.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`

### `src/server/explorers/datasets/catalogLookups.test.ts`
- **Layer:** L5 server-domain · **Lines:** 121 · **Fan-out:** 8 · **Fan-in:** 0
- **Imports (internal):** `src/server/explorers/datasets/popularActChurnExplorer.ts`, `src/server/explorers/datasets/providerIntegrityExplorer.ts`, `src/server/explorers/datasets/scorecardsExplorer.ts`, `src/server/explorers/datasets/telecomIndependentExplorer.ts`, `src/server/explorers/datasets/topicAtlasExplorer.ts`, `src/server/explorers/explorerCore.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/types/graph.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/explorers/datasets/congressBillsExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 121 · **Fan-out:** 6 · **Fan-in:** 4
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/explorers/explorerCore.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/utils/billExplorer.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/chartTableFilters.test.ts`, `src/server/explorers/congressBills.test.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/explorers/explorerService.ts`

### `src/server/explorers/datasets/contractingAtlasExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 475 · **Fan-out:** 9 · **Fan-in:** 4
- **Imports (internal):** `src/server/explorers/datasets/awardRecipients.ts`, `src/server/explorers/explorerCore.ts`, `src/server/graph/graphStore.ts`, `src/server/reportedText.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/districtParser.ts`
- **Imported by:** `src/server/chartTableFilters.test.ts`, `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasetTruth.test.ts`, `src/server/explorers/explorerTransforms.test.ts`

### `src/server/explorers/datasets/corporateDistress.test.ts`
- **Layer:** L5 server-domain · **Lines:** 32 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/server/explorers/datasets/corporateDistressExplorer.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/explorers/datasets/corporateDistressExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 454 · **Fan-out:** 13 · **Fan-in:** 5
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/explorers/explorerCore.ts`, `src/server/explorers/explorerEntityLinking.ts`, `src/server/graph/graphStore.ts`, `src/server/insights/core/coreTypes.ts`, `src/server/insights/extended/corporateDistress.ts`, `src/server/reportedText.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/chartTableFilters.test.ts`, `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasets/corporateDistress.test.ts`, `src/server/explorers/datasets/insiderTradesExplorer.ts`, `src/server/explorers/datasetTruth.test.ts`

### `src/server/explorers/datasets/corporateShadowExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 11 · **Fan-out:** 2 · **Fan-in:** 1
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/graph/graphStore.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`

### `src/server/explorers/datasets/execLegFrictionExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 175 · **Fan-out:** 6 · **Fan-in:** 3
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/reportedText.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/chartTableFilters.test.ts`, `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasetTruth.test.ts`

### `src/server/explorers/datasets/explorerDatasetHelpers.ts`
- **Layer:** L5 server-domain · **Lines:** 60 · **Fan-out:** 4 · **Fan-in:** 14
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/explorers/explorerCore.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/explorers/datasets/jfcCoalitionsExplorer.ts`, `src/server/explorers/datasets/judicialRecusalExplorer.ts`, `src/server/explorers/datasets/judiciaryPrecedentExplorer.ts`, `src/server/explorers/datasets/loperBrightRiskExplorer.ts`, `src/server/explorers/datasets/moneyInfluenceExplorer.ts`, `src/server/explorers/datasets/nonprofitGrantFlowExplorer.ts`, `src/server/explorers/datasets/officeSpendingExplorer.ts`, `src/server/explorers/datasets/providerIntegrityExplorer.ts`, `src/server/explorers/datasets/revolvingDoorExplorer.ts`, `src/server/explorers/datasets/rulemakingExplorer.ts`, `src/server/explorers/datasets/scorecardsExplorer.ts`, `src/server/explorers/datasets/telecomIndependentExplorer.ts`, `src/server/explorers/datasets/threeBranchTradingExplorer.ts`, `src/server/explorers/lifecycleExplorer.ts`

### `src/server/explorers/datasets/fecFaraEnforcementExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 214 · **Fan-out:** 6 · **Fan-in:** 3
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/fecMatters.ts`, `src/server/reportedText.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/chartTableFilters.test.ts`, `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasetTruth.test.ts`

### `src/server/explorers/datasets/foreignFootprintExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 188 · **Fan-out:** 7 · **Fan-in:** 5
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/insights/core/coreTypes.ts`, `src/server/placeNames.ts`, `src/server/reportedText.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/chartTableFilters.test.ts`, `src/server/explorers/batch1Explorers.test.ts`, `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasetTruth.test.ts`, `src/server/pageHalvesAgree.test.ts`

### `src/server/explorers/datasets/gaoOversightExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 122 · **Fan-out:** 7 · **Fan-in:** 2
- **Imports (internal):** `src/server/agencyRecordRules.ts`, `src/server/dashboardSources.ts`, `src/server/explorers/explorerCore.ts`, `src/server/graph/graphStore.ts`, `src/server/reportedText.ts`, `src/server/tableFilterNames.ts`, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasetTruth.test.ts`

### `src/server/explorers/datasets/healthcareExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 332 · **Fan-out:** 9 · **Fan-in:** 4
- **Imports (internal):** `src/server/explorers/datasets/hospitalCostReports.ts`, `src/server/explorers/explorerCore.ts`, `src/server/explorers/explorerEntityLinking.ts`, `src/server/graph/graphStore.ts`, `src/server/reportedText.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/batch1Explorers.test.ts`, `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasetTruth.test.ts`, `src/server/explorers/explorerTransforms.test.ts`

### `src/server/explorers/datasets/hearingIntelligenceExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 123 · **Fan-out:** 8 · **Fan-in:** 2
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/graph/graphStore.ts`, `src/server/reportedText.ts`, `src/types/navigation.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/hearingCopies.ts`, `src/utils/hearingDate.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasetTruth.test.ts`

### `src/server/explorers/datasets/hospitalCostReports.ts`
- **Layer:** L5 server-domain · **Lines:** 76 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/reportedText.ts`, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/explorers/datasets/healthcareExplorer.ts`, `src/server/explorers/datasetTruth.test.ts`

### `src/server/explorers/datasets/independentExpenditures.ts`
- **Layer:** L5 server-domain · **Lines:** 86 · **Fan-out:** 2 · **Fan-in:** 3
- **Imports (internal):** `src/server/outsideSpendingRules.ts`, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/explorers/datasets/moneyAndOffices.test.ts`, `src/server/explorers/datasets/moneyInfluenceExplorer.ts`, `src/server/pageHalvesAgree.test.ts`

### `src/server/explorers/datasets/insiderTradesExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 89 · **Fan-out:** 7 · **Fan-in:** 2
- **Imports (internal):** `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/explorers/explorerCore.ts`, `src/server/graph/graphStore.ts`, `src/server/insiderTrades.ts`, `src/server/reportedText.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/insiderTrades.test.ts`

### `src/server/explorers/datasets/jfcCoalitionsExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 85 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/server/explorers/datasets/explorerDatasetHelpers.ts`, `src/server/explorers/explorerCore.ts`, `src/server/reportedText.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasets/moneyAndOffices.test.ts`

### `src/server/explorers/datasets/judgesAndCourts.test.ts`
- **Layer:** L5 server-domain · **Lines:** 171 · **Fan-out:** 7 · **Fan-in:** 0
- **Imports (internal):** `src/server/courtCaseTypes.ts`, `src/server/directory.ts` *(type)*, `src/server/explorers/datasets/judicialRecusalExplorer.ts`, `src/server/explorers/datasets/judiciaryPrecedentExplorer.ts`, `src/server/explorers/datasets/loperBrightRiskExplorer.ts`, `src/server/explorers/explorerCore.ts`, `src/types/graph.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/explorers/datasets/judicialRecusalExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 273 · **Fan-out:** 9 · **Fan-in:** 5
- **Imports (internal):** `src/server/dossiers/archetypes/judgeIdentity.ts`, `src/server/explorers/datasets/explorerDatasetHelpers.ts`, `src/server/explorers/explorerCore.ts` *(type)*, `src/server/judicialDisclosureRules.ts`, `src/server/reportedText.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/chartTableFilters.test.ts`, `src/server/explorers/batch1Explorers.test.ts`, `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasets/judgesAndCourts.test.ts`, `src/server/pageHalvesAgree.test.ts`

### `src/server/explorers/datasets/judiciaryPrecedentExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 109 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `src/server/explorers/datasets/explorerDatasetHelpers.ts`, `src/server/explorers/explorerCore.ts`, `src/server/reportedText.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasets/judgesAndCourts.test.ts`

### `src/server/explorers/datasets/loperBrightRiskExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 192 · **Fan-out:** 11 · **Fan-in:** 4
- **Imports (internal):** `src/server/courtCaseTypes.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/explorers/datasets/explorerDatasetHelpers.ts`, `src/server/explorers/explorerCore.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/reportedText.ts`, `src/types/navigation.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasets/judgesAndCourts.test.ts`, `src/server/pageHalvesAgree.test.ts`, `src/server/publish/lookupJoins.ts`

### `src/server/explorers/datasets/moneyAndOffices.test.ts`
- **Layer:** L5 server-domain · **Lines:** 210 · **Fan-out:** 8 · **Fan-in:** 0
- **Imports (internal):** `src/server/explorers/datasets/independentExpenditures.ts`, `src/server/explorers/datasets/jfcCoalitionsExplorer.ts`, `src/server/explorers/datasets/moneyInfluenceExplorer.ts`, `src/server/explorers/datasets/nonprofitGrantFlowExplorer.ts`, `src/server/explorers/datasets/officeSpendingExplorer.ts`, `src/server/explorers/datasets/vocabularyLabels.ts`, `src/server/houseSeats.ts`, `src/server/outsideSpendingRules.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/explorers/datasets/moneyInfluenceExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 281 · **Fan-out:** 13 · **Fan-in:** 4
- **Imports (internal):** `src/server/explorers/datasets/explorerDatasetHelpers.ts`, `src/server/explorers/datasets/independentExpenditures.ts`, `src/server/explorers/datasets/vocabularyLabels.ts`, `src/server/explorers/explorerCore.ts` *(type)*, `src/server/explorers/explorerEntityLinking.ts`, `src/server/graph/graphStore.ts`, `src/server/insights/core/coreTypes.ts`, `src/server/outsideSpendingRules.ts`, `src/server/reportedText.ts`, `src/server/tableFilterNames.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/chartTableFilters.test.ts`, `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasets/moneyAndOffices.test.ts`, `src/server/explorers/explorerTransforms.test.ts`

### `src/server/explorers/datasets/nonprofitGrantFlowExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 239 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `src/server/explorers/datasets/explorerDatasetHelpers.ts`, `src/server/explorers/explorerCore.ts`, `src/server/reportedText.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasets/moneyAndOffices.test.ts`

### `src/server/explorers/datasets/officeSpendingExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 466 · **Fan-out:** 8 · **Fan-in:** 3
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/explorers/datasets/explorerDatasetHelpers.ts`, `src/server/explorers/explorerCore.ts`, `src/server/houseSeats.ts`, `src/server/reportedText.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/chartTableFilters.test.ts`, `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasets/moneyAndOffices.test.ts`

### `src/server/explorers/datasets/ownershipInterlocksExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 129 · **Fan-out:** 8 · **Fan-in:** 3
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/graph/graphStore.ts`, `src/server/reportedText.ts`, `src/server/tableFilterNames.ts`, `src/types/navigation.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasets/peopleAndRules.test.ts`, `src/server/insights/expanded/expandedTransforms.test.ts`

### `src/server/explorers/datasets/peopleAndRules.test.ts`
- **Layer:** L5 server-domain · **Lines:** 176 · **Fan-out:** 11 · **Fan-in:** 0
- **Imports (internal):** `src/server/directory.ts` *(type)*, `src/server/explorers/datasets/ownershipInterlocksExplorer.ts`, `src/server/explorers/datasets/preFlaggedConflictsExplorer.ts`, `src/server/explorers/datasets/revolvingDoorExplorer.ts`, `src/server/explorers/datasets/rulemakingExplorer.ts`, `src/server/explorers/datasets/threeBranchTradingExplorer.ts`, `src/server/explorers/explorerCore.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/memberSeatLookup.ts`, `src/server/oiraAgencies.ts`, `src/types/graph.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/explorers/datasets/popularActChurnExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 70 · **Fan-out:** 5 · **Fan-in:** 4
- **Imports (internal):** `src/server/explorers/explorerCore.ts` *(type)*, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/utils/popularActsMerge.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasets/catalogLookups.test.ts`, `src/server/insights/expanded/expandedTransforms.test.ts`, `src/server/pageHalvesAgree.test.ts`

### `src/server/explorers/datasets/preFlaggedConflictsExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 127 · **Fan-out:** 10 · **Fan-in:** 2
- **Imports (internal):** `src/server/explorers/datasets/relationshipSourceRows.ts`, `src/server/explorers/explorerCore.ts`, `src/server/graph/graphStore.ts`, `src/server/reportedText.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`, `src/utils/recordDates.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasets/peopleAndRules.test.ts`

### `src/server/explorers/datasets/providerIntegrityExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 172 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `src/server/explorers/datasets/explorerDatasetHelpers.ts`, `src/server/explorers/explorerCore.ts`, `src/server/reportedText.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasets/catalogLookups.test.ts`

### `src/server/explorers/datasets/relationshipSourceRows.ts`
- **Layer:** L5 server-domain · **Lines:** 31 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/server/core/parquetSlice.ts`, `src/server/manifestService.ts`, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/explorers/datasets/preFlaggedConflictsExplorer.ts`, `src/server/explorers/datasets/revolvingDoorExplorer.ts`

### `src/server/explorers/datasets/revolvingDoorExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 127 · **Fan-out:** 10 · **Fan-in:** 3
- **Imports (internal):** `src/server/dossiers/linkValidator.ts`, `src/server/explorers/datasets/explorerDatasetHelpers.ts`, `src/server/explorers/datasets/relationshipSourceRows.ts`, `src/server/explorers/explorerCore.ts`, `src/server/graph/graphStore.ts`, `src/server/reportedText.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/displayNormalization.ts`, `src/utils/recordDates.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasets/peopleAndRules.test.ts`, `src/server/insights/expanded/expandedTransforms.test.ts`

### `src/server/explorers/datasets/rulemakingExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 242 · **Fan-out:** 12 · **Fan-in:** 3
- **Imports (internal):** `src/server/agencyRecordRules.ts`, `src/server/explorers/datasets/explorerDatasetHelpers.ts`, `src/server/explorers/explorerCore.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/oiraAgencies.ts`, `src/server/reportedText.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/federalAgencyMatching.ts`
- **Imported by:** `src/server/agencyRecordRules.test.ts`, `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasets/peopleAndRules.test.ts`

### `src/server/explorers/datasets/scorecardsExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 356 · **Fan-out:** 8 · **Fan-in:** 3
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/explorers/datasets/explorerDatasetHelpers.ts`, `src/server/explorers/explorerCore.ts`, `src/server/reportedText.ts`, `src/server/scorecardScores.ts`, `src/utils/civicPrimitives.ts`, `src/utils/congressCalendar.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/dossiers/batch1Dossiers.test.ts` *(dyn)*, `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasets/catalogLookups.test.ts`

### `src/server/explorers/datasets/secEnforcementExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 66 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/secEnforcement.ts`, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/secEnforcement.test.ts`

### `src/server/explorers/datasets/telecomIndependentExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 123 · **Fan-out:** 9 · **Fan-in:** 5
- **Imports (internal):** `src/server/core/fccFilings.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/explorers/datasets/explorerDatasetHelpers.ts`, `src/server/explorers/explorerCore.ts`, `src/server/reportedText.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/organizationNames.ts`, `src/utils/readerText.ts`
- **Imported by:** `src/server/chartTableFilters.test.ts`, `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasets/catalogLookups.test.ts`, `src/server/explorers/explorerTransforms.test.ts`, `src/server/pageHalvesAgree.test.ts`

### `src/server/explorers/datasets/threeBranchTradingExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 393 · **Fan-out:** 10 · **Fan-in:** 5
- **Imports (internal):** `src/server/explorers/datasets/explorerDatasetHelpers.ts`, `src/server/explorers/explorerCore.ts`, `src/server/graph/graphStore.ts`, `src/server/memberSeatLookup.ts`, `src/server/reportedText.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/chartTableFilters.test.ts`, `src/server/dossiers/archetypes/peopleAndProviders.test.ts`, `src/server/explorers/batch1Explorers.test.ts`, `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasets/peopleAndRules.test.ts`

### `src/server/explorers/datasets/topicAtlasExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 68 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/graph/graphStore.ts`, `src/types/graph.ts` *(type)*
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasets/catalogLookups.test.ts`

### `src/server/explorers/datasets/vocabularyLabels.ts`
- **Layer:** L5 server-domain · **Lines:** 26 · **Fan-out:** 1 · **Fan-in:** 2
- **Imports (internal):** `src/server/graph/graphTypes.ts` *(type)*
- **Imported by:** `src/server/explorers/datasets/moneyAndOffices.test.ts`, `src/server/explorers/datasets/moneyInfluenceExplorer.ts`

### `src/server/explorers/datasetTruth.test.ts`
- **Layer:** L5 server-domain · **Lines:** 467 · **Fan-out:** 15 · **Fan-in:** 0
- **Imports (internal):** `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasets/awardRecipients.ts`, `src/server/explorers/datasets/budgetExplorer.ts`, `src/server/explorers/datasets/contractingAtlasExplorer.ts`, `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/explorers/datasets/execLegFrictionExplorer.ts`, `src/server/explorers/datasets/fecFaraEnforcementExplorer.ts`, `src/server/explorers/datasets/foreignFootprintExplorer.ts`, `src/server/explorers/datasets/gaoOversightExplorer.ts`, `src/server/explorers/datasets/healthcareExplorer.ts`, `src/server/explorers/datasets/hearingIntelligenceExplorer.ts`, `src/server/explorers/datasets/hospitalCostReports.ts`, `src/server/explorers/explorerCore.ts`, `src/server/explorers/lifecycleExplorer.ts`, `src/utils/tableCsv.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/explorers/explorerCore.test.ts`
- **Layer:** L5 server-domain · **Lines:** 117 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/reportedText.ts`, `src/types/graph.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:fs`, `node:test`
- **Imported by:** *(none)*

### `src/server/explorers/explorerCore.ts`
- **Layer:** L5 server-domain · **Lines:** 239 · **Fan-out:** 12 · **Fan-in:** 50
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/graph/graphStore.ts` *(type)*, `src/server/logger.ts`, `src/server/manifestService.ts` *(type)*, `src/server/tableFilterNames.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/explorerRows.ts`, `src/utils/recordDates.ts`
- **Imported by:** `src/server/chartTableFilters.test.ts`, `src/server/explorers/canonicalExplorerRegistry.ts` *(type)*, `src/server/explorers/datasets/agencyLineageExplorer.ts` *(type)*, `src/server/explorers/datasets/awardRecipients.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/explorers/datasets/budgetExplorer.ts`, `src/server/explorers/datasets/catalogIntegrityExplorer.ts` *(type)*, `src/server/explorers/datasets/catalogLookups.test.ts`, `src/server/explorers/datasets/congressBillsExplorer.ts` *(type)*, `src/server/explorers/datasets/contractingAtlasExplorer.ts`, `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/explorers/datasets/corporateShadowExplorer.ts`, `src/server/explorers/datasets/execLegFrictionExplorer.ts`, `src/server/explorers/datasets/explorerDatasetHelpers.ts` *(type)*, `src/server/explorers/datasets/fecFaraEnforcementExplorer.ts`, `src/server/explorers/datasets/foreignFootprintExplorer.ts`, `src/server/explorers/datasets/gaoOversightExplorer.ts`, `src/server/explorers/datasets/healthcareExplorer.ts`, `src/server/explorers/datasets/hearingIntelligenceExplorer.ts`, `src/server/explorers/datasets/hospitalCostReports.ts`, `src/server/explorers/datasets/insiderTradesExplorer.ts`, `src/server/explorers/datasets/jfcCoalitionsExplorer.ts`, `src/server/explorers/datasets/judgesAndCourts.test.ts`, `src/server/explorers/datasets/judicialRecusalExplorer.ts` *(type)*, `src/server/explorers/datasets/judiciaryPrecedentExplorer.ts`, `src/server/explorers/datasets/loperBrightRiskExplorer.ts`, `src/server/explorers/datasets/moneyInfluenceExplorer.ts` *(type)*, `src/server/explorers/datasets/nonprofitGrantFlowExplorer.ts`, `src/server/explorers/datasets/officeSpendingExplorer.ts`, `src/server/explorers/datasets/ownershipInterlocksExplorer.ts`, `src/server/explorers/datasets/peopleAndRules.test.ts`, `src/server/explorers/datasets/popularActChurnExplorer.ts` *(type)*, `src/server/explorers/datasets/preFlaggedConflictsExplorer.ts`, `src/server/explorers/datasets/providerIntegrityExplorer.ts`, `src/server/explorers/datasets/revolvingDoorExplorer.ts`, `src/server/explorers/datasets/rulemakingExplorer.ts`, `src/server/explorers/datasets/scorecardsExplorer.ts`, `src/server/explorers/datasets/secEnforcementExplorer.ts`, `src/server/explorers/datasets/telecomIndependentExplorer.ts`, `src/server/explorers/datasets/threeBranchTradingExplorer.ts`, `src/server/explorers/datasets/topicAtlasExplorer.ts`, `src/server/explorers/datasetTruth.test.ts`, `src/server/explorers/explorerCore.test.ts`, `src/server/explorers/explorerService.test.ts`, `src/server/explorers/explorerService.ts`, `src/server/explorers/explorerTransforms.test.ts`, `src/server/explorers/lifecycleExplorer.ts`, `src/server/insights/expanded/expandedTransforms.test.ts`, `src/server/pageHalvesAgree.test.ts`, `src/server/providerOwnership.ts` *(type)*

### `src/server/explorers/explorerEntityLinking.test.ts`
- **Layer:** L5 server-domain · **Lines:** 118 · **Fan-out:** 6 · **Fan-in:** 0
- **Imports (internal):** `src/server/directory.ts` *(type)*, `src/server/explorers/courtKeys.ts`, `src/server/explorers/explorerEntityLinking.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/memberSeatLookup.ts`, `src/utils/csrGraphIndex.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/explorers/explorerEntityLinking.ts`
- **Layer:** L5 server-domain · **Lines:** 158 · **Fan-out:** 8 · **Fan-in:** 5
- **Imports (internal):** `src/server/crsTopicCrosswalk.ts`, `src/server/dossiers/linkValidator.ts`, `src/server/explorers/courtKeys.ts`, `src/server/explorers/personNameKeys.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicLabelFormatters.ts`
- **Imported by:** `src/server/explorers/batch1Explorers.test.ts`, `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/explorers/datasets/healthcareExplorer.ts`, `src/server/explorers/datasets/moneyInfluenceExplorer.ts`, `src/server/explorers/explorerEntityLinking.test.ts`

### `src/server/explorers/explorerService.test.ts`
- **Layer:** L5 server-domain · **Lines:** 91 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/server/explorers/explorerCore.ts`, `src/server/explorers/explorerService.ts`, `src/server/manifestService.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/explorers/explorerService.ts`
- **Layer:** L5 server-domain · **Lines:** 155 · **Fan-out:** 10 · **Fan-in:** 3
- **Imports (internal):** `src/server/agencyRecordRules.ts`, `src/server/dossiers/linkValidator.ts`, `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasets/congressBillsExplorer.ts`, `src/server/explorers/explorerCore.ts`, `src/server/graph/graphStore.ts`, `src/server/manifestService.ts`, `src/types/entities.ts` *(type)*, `src/utils/explorerPages.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `src/server/explorers/explorerService.test.ts`, `src/server/publish/sitePages.ts`, `src/server/topicBriefing.ts`

### `src/server/explorers/explorerTransforms.test.ts`
- **Layer:** L5 server-domain · **Lines:** 402 · **Fan-out:** 12 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasets/contractingAtlasExplorer.ts`, `src/server/explorers/datasets/healthcareExplorer.ts`, `src/server/explorers/datasets/moneyInfluenceExplorer.ts`, `src/server/explorers/datasets/telecomIndependentExplorer.ts`, `src/server/explorers/explorerCore.ts`, `src/types/visualizations.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/displayNormalization.ts`, `src/utils/dossierAppearsIn.ts`, `src/utils/recordNextQuestions.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/explorers/lifecycleExplorer.ts`
- **Layer:** L5 server-domain · **Lines:** 140 · **Fan-out:** 8 · **Fan-in:** 4
- **Imports (internal):** `src/server/explorers/datasets/explorerDatasetHelpers.ts`, `src/server/explorers/explorerCore.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/reportedText.ts`, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/explorers/datasets/agencyLineageExplorer.ts`, `src/server/explorers/datasets/catalogIntegrityExplorer.ts`, `src/server/explorers/datasetTruth.test.ts`, `src/server/insights/expanded/expandedTransforms.test.ts`

### `src/server/explorers/personNameKeys.ts`
- **Layer:** L5 server-domain · **Lines:** 71 · **Fan-out:** 0 · **Fan-in:** 1
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/explorers/explorerEntityLinking.ts`

### `src/server/fecMatters.ts`
- **Layer:** L5 server-domain · **Lines:** 46 · **Fan-out:** 1 · **Fan-in:** 4
- **Imports (internal):** `src/utils/civicLabelFormatters.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/dashboardMeasures.test.ts`, `src/server/explorers/datasets/fecFaraEnforcementExplorer.ts`, `src/server/insights/extended/fecFaraEnforcement.ts`

### `src/server/graph/agencyActivitySlices.ts`
- **Layer:** L5 server-domain · **Lines:** 396 · **Fan-out:** 11 · **Fan-in:** 2
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/server/core/fccFilings.ts`, `src/server/core/parquetSlice.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/graph/parquetLoaders.ts`, `src/server/graph/refreshingSnapshot.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/server/reportedText.ts`, `src/utils/civicPrimitives.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/graph/graphTransforms.test.ts`

### `src/server/graph/agencyDescriptions.ts`
- **Layer:** L5 server-domain · **Lines:** 50 · **Fan-out:** 7 · **Fan-in:** 1
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/server/dossiers/definedRecords/passages.ts`, `src/server/logger.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/ddkFetch.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `src/server/dossiers/archetypes/federalAgencyDossier.ts`

### `src/server/graph/candidateRaces.ts`
- **Layer:** L5 server-domain · **Lines:** 51 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/manifestService.ts`, `src/utils/civicPrimitives.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `src/server/insights/extended/campaignFundraisers.ts`

### `src/server/graph/committeeSeats.ts`
- **Layer:** L5 server-domain · **Lines:** 101 · **Fan-out:** 4 · **Fan-in:** 4
- **Imports (internal):** `src/server/directory.ts`, `src/server/graph/parquetLoaders.ts`, `src/utils/civicPrimitives.ts`, `src/utils/congressCalendar.ts`
- **Imported by:** `src/server/graph/committeeTitles.ts`, `src/server/graph/congressRoster.test.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/newCongress.test.ts`

### `src/server/graph/committeeTitles.ts`
- **Layer:** L5 server-domain · **Lines:** 97 · **Fan-out:** 5 · **Fan-in:** 4
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/server/graph/committeeSeats.ts`, `src/utils/civicPrimitives.ts`, `src/utils/congressCalendar.ts`, `src/utils/ddkFetch.ts`
- **Imported by:** `src/server/graph/congressRoster.test.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/newCongress.test.ts`

### `src/server/graph/congressRoster.test.ts`
- **Layer:** L5 server-domain · **Lines:** 95 · **Fan-out:** 5 · **Fan-in:** 0
- **Imports (internal):** `src/server/directory.ts`, `src/server/graph/committeeSeats.ts`, `src/server/graph/committeeTitles.ts`, `src/server/graph/congressRoster.ts`, `src/server/graph/graphIndexBuilders.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/graph/congressRoster.ts`
- **Layer:** L5 server-domain · **Lines:** 80 · **Fan-out:** 4 · **Fan-in:** 3
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/utils/civicPrimitives.ts`, `src/utils/congressCalendar.ts`, `src/utils/ddkFetch.ts`
- **Imported by:** `src/server/graph/congressRoster.test.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/newCongress.test.ts`

### `src/server/graph/directoryReader.ts`
- **Layer:** L5 server-domain · **Lines:** 119 · **Fan-out:** 5 · **Fan-in:** 4
- **Imports (internal):** `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/recordDirectory.ts`, `src/types/graph.ts` *(type)*, `src/utils/entityGraphMatching.ts`, `src/utils/siteData.ts`
- **Imported by:** `src/server/dossiers/archetypes/popularActDossier.ts`, `src/server/dossiers/registry.ts`, `src/server/graph/entityRelationships.ts`, `src/server/publish/directoryFiles.test.ts`

### `src/server/graph/entityRelationships.ts`
- **Layer:** L5 server-domain · **Lines:** 72 · **Fan-out:** 10 · **Fan-in:** 2
- **Imports (internal):** `src/server/dossiers/archetypes/courtJudgeStatus.ts`, `src/server/dossiers/exactEntityIds.ts`, `src/server/graph/directoryReader.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/recordDirectory.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/edgeLookup.ts`, `src/utils/entityGraphMatching.ts`, `src/utils/federalAgencyMatching.ts`, `src/utils/relationshipPages.ts` *(type)*
- **Imported by:** `src/server/dossiers/archetypes/entityPages.test.ts`, `src/server/recordPages.ts`

### `src/server/graph/eoArchive.ts`
- **Layer:** L5 server-domain · **Lines:** 133 · **Fan-out:** 11 · **Fan-in:** 4
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/server/core/lookupFiles.ts`, `src/server/graph/eoCorrections.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/graph/parquetLoaders.ts`, `src/server/graph/staleFallback.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/utils/civicPrimitives.ts`, `src/utils/officialUrlComposer.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `src/server/dossiers/archetypes/executiveOrderDossier.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/graph/graphTransforms.test.ts`, `src/server/publish/lookupTables.ts`

### `src/server/graph/eoCorrections.ts`
- **Layer:** L5 server-domain · **Lines:** 37 · **Fan-out:** 0 · **Fan-in:** 1
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/graph/eoArchive.ts`

### `src/server/graph/graphIndexBuilders.orgKinds.test.ts`
- **Layer:** L5 server-domain · **Lines:** 34 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/server/graph/graphIndexBuilders.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/graph/graphIndexBuilders.ts`
- **Layer:** L5 server-domain · **Lines:** 616 · **Fan-out:** 16 · **Fan-in:** 28
- **Imports (internal):** `src/server/directory.ts`, `src/server/graph/committeeSeats.ts`, `src/server/graph/committeeTitles.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/graph/parquetLoaders.ts`, `src/server/manifestService.ts` *(type)*, `src/types/catalog.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/congressCalendar.ts`, `src/utils/csrGraphIndex.ts`, `src/utils/entityGraphMatching.ts`, `src/utils/federalAgencyMatching.ts`, `src/utils/federalAgencyProfile.ts`
- **Imported by:** `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/archetypes/entityGraphNarrative.ts`, `src/server/dossiers/archetypes/entityGraphResolver.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/dossiers/archetypes/popularActDossier.ts`, `src/server/dossiers/dossierContext.ts`, `src/server/dossiers/linkValidator.ts`, `src/server/explorers/datasets/awardRecipients.ts`, `src/server/explorers/datasets/popularActChurnExplorer.ts`, `src/server/explorers/explorerEntityLinking.ts`, `src/server/explorers/lifecycleExplorer.ts`, `src/server/graph/congressRoster.test.ts`, `src/server/graph/directoryReader.ts`, `src/server/graph/entityRelationships.ts`, `src/server/graph/graphIndexBuilders.orgKinds.test.ts`, `src/server/graph/graphQueries.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/graphTransforms.test.ts`, `src/server/insights/expanded/catalogIntegrityExpandedInsight.ts`, `src/server/insights/expanded/corporateShadowExpandedInsight.ts`, `src/server/insights/expanded/hearingIntelligenceExpandedInsight.ts`, `src/server/insights/expanded/jfcCoalitionsExpandedInsight.ts`, `src/server/insights/expanded/popularActChurnExpandedInsight.ts`, `src/server/insights/expanded/preFlaggedConflictsExpandedInsight.ts`, `src/server/insights/extended/campaignFundraisers.ts`, `src/server/publish/nameAnswers.ts`, `src/server/publish/searchNames.ts`, `src/server/publish/sitePages.ts`

### `src/server/graph/graphQueries.ts`
- **Layer:** L5 server-domain · **Lines:** 273 · **Fan-out:** 8 · **Fan-in:** 1
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphStore.ts`, `src/types/graph.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/formatters.ts`, `src/utils/graphKernel.ts`, `src/utils/popularActsMerge.ts`
- **Imported by:** `src/server/publish/sitePages.ts`

### `src/server/graph/graphStore.ts`
- **Layer:** L5 server-domain · **Lines:** 698 · **Fan-out:** 23 · **Fan-in:** 33
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/data/connectionGroups.ts`, `src/server/core/parquetSlice.ts`, `src/server/directory.ts`, `src/server/graph/committeeTitles.ts`, `src/server/graph/congressRoster.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/graph/parquetLoaders.ts`, `src/server/graph/recordDirectory.ts`, `src/server/graph/recordScope.ts`, `src/server/graph/refreshingSnapshot.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/server/topicDirectory.ts`, `src/types/catalog.ts` *(type)*, `src/utils/agencyChanges.ts`, `src/utils/civicPrimitives.ts`, `src/utils/congressCalendar.ts`, `src/utils/entities/publicRecords.ts`, `src/utils/federationGraph.ts`, `src/utils/graphKernel.ts`, `src/utils/organizationNames.ts`
- **Imported by:** `scripts/build-data.ts`, `src/server/activity/feedService.ts`, `src/server/crsTopicService.ts`, `src/server/explorers/datasets/agencyLineageExplorer.ts`, `src/server/explorers/datasets/catalogIntegrityExplorer.ts`, `src/server/explorers/datasets/contractingAtlasExplorer.ts`, `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/explorers/datasets/corporateShadowExplorer.ts`, `src/server/explorers/datasets/gaoOversightExplorer.ts`, `src/server/explorers/datasets/healthcareExplorer.ts`, `src/server/explorers/datasets/hearingIntelligenceExplorer.ts`, `src/server/explorers/datasets/insiderTradesExplorer.ts`, `src/server/explorers/datasets/loperBrightRiskExplorer.ts`, `src/server/explorers/datasets/moneyInfluenceExplorer.ts`, `src/server/explorers/datasets/ownershipInterlocksExplorer.ts`, `src/server/explorers/datasets/popularActChurnExplorer.ts`, `src/server/explorers/datasets/preFlaggedConflictsExplorer.ts`, `src/server/explorers/datasets/revolvingDoorExplorer.ts`, `src/server/explorers/datasets/rulemakingExplorer.ts`, `src/server/explorers/datasets/threeBranchTradingExplorer.ts`, `src/server/explorers/datasets/topicAtlasExplorer.ts`, `src/server/explorers/explorerCore.ts` *(type)*, `src/server/explorers/explorerService.ts`, `src/server/graph/graphQueries.ts`, `src/server/graph/graphTransforms.test.ts`, `src/server/insights/core/revolvingDoorInsight.ts`, `src/server/insights/core/rulemakingInsight.ts`, `src/server/insights/expanded/registry.ts`, `src/server/insights/extended/campaignFundraisers.ts`, `src/server/liveInsightsService.ts`, `src/server/precomputedTrailsService.ts`, `src/server/publish/meetingVideos.ts`, `src/server/publish/sitePages.ts`

### `src/server/graph/graphTransforms.test.ts`
- **Layer:** L5 server-domain · **Lines:** 459 · **Fan-out:** 11 · **Fan-in:** 0
- **Imports (internal):** `src/server/directory.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/eoArchive.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/graph/parquetLoaders.ts`, `src/types/graph.ts` *(type)*, `src/utils/connectionFile.ts`, `src/utils/formatters.ts`, `src/utils/relationshipPages.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/graph/graphTypes.ts`
- **Layer:** L5 server-domain · **Lines:** 314 · **Fan-out:** 6 · **Fan-in:** 54
- **Imports (internal):** `src/server/directory.ts` *(type)*, `src/types/catalog.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/types/recordEvidence.ts` *(type)*, `src/utils/csrGraphIndex.ts` *(type)*, `src/utils/graphKernel.ts` *(type)*
- **Imported by:** `src/server/agencyRecordRules.test.ts` *(type)*, `src/server/agencyRecordRules.ts` *(type)*, `src/server/dossiers/archetypes/entityGraphResolver.ts` *(type)*, `src/server/dossiers/archetypes/entityPages.test.ts` *(type)*, `src/server/dossiers/archetypes/executiveOrderDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalAgencyDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalAgencyMatching.ts` *(type)*, `src/server/dossiers/archetypes/federalAgencyTables.ts` *(type)*, `src/server/dossiers/archetypes/placesMoneyAndLaws.test.ts` *(type)*, `src/server/dossiers/archetypes/popularActDossier.ts` *(type)*, `src/server/dossiers/archetypes/popularActMatching.ts` *(type)*, `src/server/dossiers/batch1Dossiers.test.ts` *(type)*, `src/server/dossiers/exactEntityIds.ts` *(type)*, `src/server/dossiers/linkValidator.test.ts` *(type)*, `src/server/dossiers/linkValidator.ts` *(type)*, `src/server/explorers/batch1Explorers.test.ts` *(type)*, `src/server/explorers/datasets/catalogLookups.test.ts` *(type)*, `src/server/explorers/datasets/loperBrightRiskExplorer.ts` *(type)*, `src/server/explorers/datasets/peopleAndRules.test.ts` *(type)*, `src/server/explorers/datasets/popularActChurnExplorer.ts` *(type)*, `src/server/explorers/datasets/rulemakingExplorer.ts` *(type)*, `src/server/explorers/datasets/vocabularyLabels.ts` *(type)*, `src/server/explorers/explorerEntityLinking.test.ts` *(type)*, `src/server/explorers/explorerEntityLinking.ts` *(type)*, `src/server/graph/agencyActivitySlices.ts` *(type)*, `src/server/graph/eoArchive.ts` *(type)*, `src/server/graph/graphIndexBuilders.ts` *(type)*, `src/server/graph/graphStore.ts` *(type)*, `src/server/graph/graphTransforms.test.ts` *(type)*, `src/server/graph/recordDirectory.test.ts` *(type)*, `src/server/graph/recordDirectory.ts` *(type)*, `src/server/graph/staleFallback.ts` *(type)*, `src/server/insights/expanded/agencyLineageExpandedInsight.ts` *(type)*, `src/server/insights/expanded/catalogIntegrityExpandedInsight.ts` *(type)*, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/server/insights/expanded/expandedTransforms.test.ts` *(type)*, `src/server/insights/expanded/popularActChurnExpandedInsight.ts` *(type)*, `src/server/insights/expanded/registry.ts` *(type)*, `src/server/publish/billPageFiles.test.ts` *(type)*, `src/server/publish/companyLobbyingFiles.ts` *(type)*, `src/server/publish/directoryFiles.test.ts` *(type)*, `src/server/publish/directoryFiles.ts` *(type)*, `src/server/publish/lookupJoins.ts` *(type)*, `src/server/publish/meetingVideos.ts` *(type)*, `src/server/publish/nameAnswers.test.ts` *(type)*, `src/server/publish/nameAnswers.ts` *(type)*, `src/server/publish/nonprofitJoins.ts` *(type)*, `src/server/publish/recordLists.test.ts` *(type)*, `src/server/publish/recordLists.ts` *(type)*, `src/server/publish/searchNames.ts` *(type)*, `src/server/publish/sitePages.ts` *(type)*, `src/server/publish/topicNames.ts` *(type)*, `src/server/recordOpenings.test.ts` *(type)*, `src/server/topicDirectory.ts` *(type)*

### `src/server/graph/newCongress.test.ts`
- **Layer:** L5 server-domain · **Lines:** 122 · **Fan-out:** 6 · **Fan-in:** 0
- **Imports (internal):** `src/server/directory.ts`, `src/server/dossiers/archetypes/entityGraphResolver.ts`, `src/server/graph/committeeSeats.ts`, `src/server/graph/committeeTitles.ts`, `src/server/graph/congressRoster.ts`, `src/types/graph.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/graph/parquetLoaders.ts`
- **Layer:** L5 server-domain · **Lines:** 126 · **Fan-out:** 6 · **Fan-in:** 6
- **Imports (internal):** `src/server/core/lookupFiles.ts`, `src/server/manifestService.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/ddkFetch.ts`, `src/utils/entities/publicRecords.ts`, `src/utils/parquetRangeReader.ts`
- **Imports (external):** `hyparquet`, `hyparquet-compressors`
- **Imported by:** `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/committeeSeats.ts`, `src/server/graph/eoArchive.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/graphTransforms.test.ts`

### `src/server/graph/recordDirectory.test.ts`
- **Layer:** L5 server-domain · **Lines:** 24 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/server/graph/graphTypes.ts` *(type)*, `src/server/graph/recordDirectory.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/graph/recordDirectory.ts`
- **Layer:** L5 server-domain · **Lines:** 251 · **Fan-out:** 5 · **Fan-in:** 11
- **Imports (internal):** `src/server/directory.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/utils/entities/publicRecords.ts`, `src/utils/graphKernel.ts`
- **Imported by:** `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts` *(type)*, `src/server/dossiers/archetypes/entityGraphResolver.ts`, `src/server/dossiers/dossierContext.ts` *(type)*, `src/server/dossiers/linkValidator.ts` *(type)*, `src/server/graph/directoryReader.ts`, `src/server/graph/entityRelationships.ts` *(type)*, `src/server/graph/graphStore.ts`, `src/server/graph/recordDirectory.test.ts`, `src/server/publish/directoryFiles.test.ts`, `src/server/publish/directoryFiles.ts`, `src/server/publish/topicNames.ts`

### `src/server/graph/recordScope.test.ts`
- **Layer:** L5 server-domain · **Lines:** 28 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/data/connectionGroups.ts`, `src/server/graph/recordScope.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/graph/recordScope.ts`
- **Layer:** L5 server-domain · **Lines:** 65 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `src/data/connectionGroups.ts`, `src/server/core/parquetSlice.ts`, `src/server/manifestService.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/entities/publicRecords.ts`, `src/utils/entities/transport.ts`
- **Imported by:** `src/server/graph/graphStore.ts`, `src/server/graph/recordScope.test.ts`

### `src/server/graph/refreshingSnapshot.test.ts`
- **Layer:** L5 server-domain · **Lines:** 104 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/server/graph/refreshingSnapshot.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/graph/refreshingSnapshot.ts`
- **Layer:** L5 server-domain · **Lines:** 79 · **Fan-out:** 0 · **Fan-in:** 3
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/refreshingSnapshot.test.ts`

### `src/server/graph/staleFallback.ts`
- **Layer:** L5 server-domain · **Lines:** 59 · **Fan-out:** 2 · **Fan-in:** 3
- **Imports (internal):** `src/server/graph/graphTypes.ts` *(type)*, `src/types/navigation.ts` *(type)*
- **Imported by:** `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/graph/eoArchive.ts`, `src/server/staleFallback.test.ts`

### `src/server/houseSeats.ts`
- **Layer:** L5 server-domain · **Lines:** 30 · **Fan-out:** 1 · **Fan-in:** 4
- **Imports (internal):** `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/explorers/datasets/moneyAndOffices.test.ts`, `src/server/explorers/datasets/officeSpendingExplorer.ts`, `src/server/insights/core/scorecardsInsight.ts`, `src/server/insights/extended/officeSpending.ts`

### `src/server/insiderJointReports.ts`
- **Layer:** L5 server-domain · **Lines:** 72 · **Fan-out:** 1 · **Fan-in:** 1
- **Imports (internal):** `src/server/insiderTrades.ts` *(type)*
- **Imported by:** `src/server/insiderTrades.ts`

### `src/server/insiderPrices.ts`
- **Layer:** L5 server-domain · **Lines:** 71 · **Fan-out:** 1 · **Fan-in:** 1
- **Imports (internal):** `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/insiderTrades.ts`

### `src/server/insiderTrades.test.ts`
- **Layer:** L5 server-domain · **Lines:** 127 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/server/dossiers/archetypes/companyInsiderTrades.ts`, `src/server/explorers/datasets/insiderTradesExplorer.ts`, `src/server/insiderTrades.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/insiderTrades.ts`
- **Layer:** L5 server-domain · **Lines:** 180 · **Fan-out:** 9 · **Fan-in:** 6
- **Imports (internal):** `src/server/core/lookupFiles.ts` *(type)*, `src/server/core/parquetSlice.ts`, `src/server/insiderJointReports.ts`, `src/server/insiderPrices.ts`, `src/server/reportedText.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`, `src/utils/secFilingUrl.ts`
- **Imported by:** `src/server/dossiers/archetypes/companyInsiderTrades.ts`, `src/server/explorers/datasets/insiderTradesExplorer.ts`, `src/server/insiderJointReports.ts` *(type)*, `src/server/insiderTrades.test.ts`, `src/server/insights/extended/corporateDistress.ts`, `src/server/publish/lookupTables.ts`

### `src/server/insightBuilders.test.ts`
- **Layer:** L5 server-domain · **Lines:** 508 · **Fan-out:** 10 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/server/insights/core/budgetInsight.ts`, `src/server/insights/core/coreTypes.ts`, `src/server/insights/core/healthcareInsight.ts`, `src/server/insights/core/moneyInsight.ts`, `src/server/insights/core/registry.ts`, `src/server/insights/core/revolvingDoorInsight.ts`, `src/server/insights/core/rulemakingInsight.ts`, `src/server/insights/core/scorecardsInsight.ts`, `src/server/liveInsightsService.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/insights/core/budgetInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 667 · **Fan-out:** 8 · **Fan-in:** 4
- **Imports (internal):** `src/server/insights/core/coreTypes.ts`, `src/server/insights/insightStats.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/chartMath.ts`, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/insightBuilders.test.ts`, `src/server/insights/core/coreTransforms.test.ts`, `src/server/insights/core/registry.ts`, `src/server/liveDataReadiness.test.ts`

### `src/server/insights/core/coreTransforms.test.ts`
- **Layer:** L5 server-domain · **Lines:** 416 · **Fan-out:** 13 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/server/insights/core/budgetInsight.ts`, `src/server/insights/core/coreTypes.ts`, `src/server/insights/core/drugSpending.ts`, `src/server/insights/core/healthcareInsight.ts`, `src/server/insights/core/moneyTables.ts`, `src/server/insights/core/moneyTransforms.ts`, `src/server/insights/core/outsideSpending.ts`, `src/server/insights/core/rulemakingInsight.ts`, `src/server/insights/core/ruleTiming.ts`, `src/server/insights/core/scorecardsInsight.ts`, `src/server/insights/insightStats.ts`, `src/types/entities.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/insights/core/coreTypes.ts`
- **Layer:** L5 server-domain · **Lines:** 403 · **Fan-out:** 5 · **Fan-in:** 33
- **Imports (internal):** `src/server/dashboardSources.ts` *(type)*, `src/server/manifestService.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/activity/streams/faraPrincipalsStream.ts`, `src/server/awardRecipientRules.ts`, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/definedRecords/country.ts`, `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/explorers/datasets/foreignFootprintExplorer.ts`, `src/server/explorers/datasets/moneyInfluenceExplorer.ts`, `src/server/insightBuilders.test.ts`, `src/server/insights/core/budgetInsight.ts`, `src/server/insights/core/coreTransforms.test.ts`, `src/server/insights/core/drugSpending.ts`, `src/server/insights/core/healthcareInsight.ts`, `src/server/insights/core/moneyInsight.ts`, `src/server/insights/core/moneyTables.ts`, `src/server/insights/core/moneyTransforms.ts`, `src/server/insights/core/outsideSpending.ts`, `src/server/insights/core/registry.ts` *(type)*, `src/server/insights/core/revolvingDoorInsight.ts`, `src/server/insights/core/rulemakingInsight.ts` *(type)*, `src/server/insights/core/ruleTiming.ts` *(type)*, `src/server/insights/core/scorecardsInsight.ts` *(type)*, `src/server/insights/expanded/agencyLineageExpandedInsight.ts`, `src/server/insights/expanded/catalogIntegrityExpandedInsight.ts`, `src/server/insights/expanded/corporateShadowExpandedInsight.ts`, `src/server/insights/expanded/jfcCoalitionsExpandedInsight.ts`, `src/server/insights/expanded/ownershipInterlocksExpandedInsight.ts`, `src/server/insights/extended/campaignFundraisers.ts`, `src/server/insights/extended/fecFaraEnforcement.ts`, `src/server/insights/extended/foreignFootprint.ts`, `src/server/liveInsightsService.ts` *(type)*, `src/server/pageHalvesAgree.test.ts`, `src/server/publish/recordLists.ts`, `src/server/tableFilterNames.ts`

### `src/server/insights/core/drugSpending.ts`
- **Layer:** L5 server-domain · **Lines:** 99 · **Fan-out:** 2 · **Fan-in:** 2
- **Imports (internal):** `src/server/insights/core/coreTypes.ts`, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/insights/core/coreTransforms.test.ts`, `src/server/insights/core/healthcareInsight.ts`

### `src/server/insights/core/healthcareInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 557 · **Fan-out:** 7 · **Fan-in:** 3
- **Imports (internal):** `src/server/insights/core/coreTypes.ts`, `src/server/insights/core/drugSpending.ts`, `src/server/insights/insightStats.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/insightBuilders.test.ts`, `src/server/insights/core/coreTransforms.test.ts`, `src/server/insights/core/registry.ts`

### `src/server/insights/core/moneyInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 375 · **Fan-out:** 10 · **Fan-in:** 3
- **Imports (internal):** `src/server/insights/core/coreTypes.ts`, `src/server/insights/core/moneyTables.ts`, `src/server/insights/core/moneyTransforms.ts`, `src/server/insights/core/outsideSpending.ts`, `src/server/insights/insightStats.ts`, `src/server/tableFilterNames.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/formatters.ts`, `src/utils/joinNames.ts`
- **Imported by:** `src/server/chartTableFilters.test.ts`, `src/server/insightBuilders.test.ts`, `src/server/insights/core/registry.ts`

### `src/server/insights/core/moneyTables.ts`
- **Layer:** L5 server-domain · **Lines:** 166 · **Fan-out:** 7 · **Fan-in:** 2
- **Imports (internal):** `src/server/insights/core/coreTypes.ts`, `src/server/insights/core/moneyTransforms.ts` *(type)*, `src/server/insights/insightStats.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/insights/core/coreTransforms.test.ts`, `src/server/insights/core/moneyInsight.ts`

### `src/server/insights/core/moneyTransforms.ts`
- **Layer:** L5 server-domain · **Lines:** 310 · **Fan-out:** 2 · **Fan-in:** 3
- **Imports (internal):** `src/server/insights/core/coreTypes.ts`, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/insights/core/coreTransforms.test.ts`, `src/server/insights/core/moneyInsight.ts`, `src/server/insights/core/moneyTables.ts` *(type)*

### `src/server/insights/core/outsideSpending.ts`
- **Layer:** L5 server-domain · **Lines:** 257 · **Fan-out:** 7 · **Fan-in:** 3
- **Imports (internal):** `src/server/insights/core/coreTypes.ts`, `src/server/insights/insightStats.ts`, `src/server/outsideSpendingRules.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/insights/core/coreTransforms.test.ts`, `src/server/insights/core/moneyInsight.ts`, `src/server/pageHalvesAgree.test.ts`

### `src/server/insights/core/registry.ts`
- **Layer:** L5 server-domain · **Lines:** 21 · **Fan-out:** 7 · **Fan-in:** 2
- **Imports (internal):** `src/server/insights/core/budgetInsight.ts`, `src/server/insights/core/coreTypes.ts` *(type)*, `src/server/insights/core/healthcareInsight.ts`, `src/server/insights/core/moneyInsight.ts`, `src/server/insights/core/revolvingDoorInsight.ts`, `src/server/insights/core/rulemakingInsight.ts`, `src/server/insights/core/scorecardsInsight.ts`
- **Imported by:** `src/server/insightBuilders.test.ts`, `src/server/liveInsightsService.ts`

### `src/server/insights/core/revolvingDoorInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 300 · **Fan-out:** 8 · **Fan-in:** 3
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/graph/graphStore.ts`, `src/server/insights/core/coreTypes.ts`, `src/server/insights/insightStats.ts`, `src/server/insights/witnessMatches.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/insightBuilders.test.ts`, `src/server/insights/core/registry.ts`, `src/server/insights/mergedInsights.ts`

### `src/server/insights/core/rulemakingInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 304 · **Fan-out:** 14 · **Fan-in:** 3
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/graph/graphStore.ts`, `src/server/insights/core/coreTypes.ts` *(type)*, `src/server/insights/core/ruleTiming.ts`, `src/server/insights/insightStats.ts` *(type)*, `src/server/logger.ts`, `src/server/oiraAgencies.ts`, `src/server/openCommentPeriods.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/federalAgencyMatching.ts` *(type)*, `src/utils/officialRecordLinks.ts`
- **Imported by:** `src/server/insightBuilders.test.ts`, `src/server/insights/core/coreTransforms.test.ts`, `src/server/insights/core/registry.ts`

### `src/server/insights/core/ruleTiming.ts`
- **Layer:** L5 server-domain · **Lines:** 156 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `src/server/insights/core/coreTypes.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/insights/core/coreTransforms.test.ts`, `src/server/insights/core/rulemakingInsight.ts`

### `src/server/insights/core/scorecardsInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 550 · **Fan-out:** 7 · **Fan-in:** 3
- **Imports (internal):** `src/server/houseSeats.ts`, `src/server/insights/core/coreTypes.ts` *(type)*, `src/server/insights/insightStats.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/chartMath.ts`, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/insightBuilders.test.ts`, `src/server/insights/core/coreTransforms.test.ts`, `src/server/insights/core/registry.ts`

### `src/server/insights/expanded/agencyLineageExpandedInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 154 · **Fan-out:** 8 · **Fan-in:** 1
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/insights/core/coreTypes.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/server/insights/insightStats.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/agencyChanges.ts`
- **Imported by:** `src/server/insights/expanded/registry.ts`

### `src/server/insights/expanded/catalogIntegrityExpandedInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 161 · **Fan-out:** 8 · **Fan-in:** 1
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/insights/core/coreTypes.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/server/insights/insightStats.ts`, `src/types/entities.ts` *(type)*, `src/utils/formatters.ts`
- **Imported by:** `src/server/insights/expanded/registry.ts`

### `src/server/insights/expanded/corporateShadowExpandedInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 106 · **Fan-out:** 7 · **Fan-in:** 1
- **Imports (internal):** `src/server/graph/graphIndexBuilders.ts`, `src/server/insights/core/coreTypes.ts`, `src/server/insights/expanded/entityLinkRankings.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/server/insights/insightStats.ts`, `src/server/tableFilterNames.ts`, `src/types/entities.ts` *(type)*
- **Imported by:** `src/server/insights/expanded/registry.ts`

### `src/server/insights/expanded/entityLinkRankings.ts`
- **Layer:** L5 server-domain · **Lines:** 113 · **Fan-out:** 1 · **Fan-in:** 5
- **Imports (internal):** `src/types/graph.ts` *(type)*
- **Imported by:** `src/server/insights/expanded/corporateShadowExpandedInsight.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts`, `src/server/insights/expanded/jfcCoalitionsExpandedInsight.ts`, `src/server/insights/expanded/ownershipInterlocksExpandedInsight.ts`, `src/server/insights/expanded/preFlaggedConflictsExpandedInsight.ts`

### `src/server/insights/expanded/expandedGraphHelpers.ts`
- **Layer:** L5 server-domain · **Lines:** 101 · **Fan-out:** 5 · **Fan-in:** 11
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/insights/expanded/entityLinkRankings.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*
- **Imported by:** `src/server/insights/expanded/agencyLineageExpandedInsight.ts` *(type)*, `src/server/insights/expanded/catalogIntegrityExpandedInsight.ts` *(type)*, `src/server/insights/expanded/corporateShadowExpandedInsight.ts` *(type)*, `src/server/insights/expanded/expandedTransforms.test.ts`, `src/server/insights/expanded/hearingIntelligenceExpandedInsight.ts` *(type)*, `src/server/insights/expanded/jfcCoalitionsExpandedInsight.ts` *(type)*, `src/server/insights/expanded/ownershipInterlocksExpandedInsight.ts` *(type)*, `src/server/insights/expanded/popularActChurnExpandedInsight.ts` *(type)*, `src/server/insights/expanded/preFlaggedConflictsExpandedInsight.ts` *(type)*, `src/server/insights/expanded/registry.ts`, `src/server/insights/expanded/topicAtlasExpandedInsight.ts` *(type)*

### `src/server/insights/expanded/expandedTransforms.test.ts`
- **Layer:** L5 server-domain · **Lines:** 419 · **Fan-out:** 16 · **Fan-in:** 0
- **Imports (internal):** `src/server/directory.ts`, `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/explorers/datasets/ownershipInterlocksExplorer.ts`, `src/server/explorers/datasets/popularActChurnExplorer.ts`, `src/server/explorers/datasets/revolvingDoorExplorer.ts`, `src/server/explorers/explorerCore.ts`, `src/server/explorers/lifecycleExplorer.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/insights/expanded/expandedGraphHelpers.ts`, `src/server/insights/expanded/hearingIntelligenceExpandedInsight.ts`, `src/server/insights/expanded/registry.ts`, `src/server/insights/insightStats.ts`, `src/types/entities.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/utils/csrGraphIndex.ts`, `src/utils/graphKernel.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/insights/expanded/hearingIntelligenceExpandedInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 200 · **Fan-out:** 11 · **Fan-in:** 2
- **Imports (internal):** `src/data/siteName.ts`, `src/server/dashboardSources.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/server/insights/insightStats.ts`, `src/server/insights/witnessMatches.ts`, `src/server/tableFilterNames.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/displayNormalization.ts`, `src/utils/joinNames.ts`
- **Imported by:** `src/server/insights/expanded/expandedTransforms.test.ts`, `src/server/insights/expanded/registry.ts`

### `src/server/insights/expanded/jfcCoalitionsExpandedInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 157 · **Fan-out:** 8 · **Fan-in:** 1
- **Imports (internal):** `src/server/graph/graphIndexBuilders.ts`, `src/server/insights/core/coreTypes.ts`, `src/server/insights/expanded/entityLinkRankings.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/server/insights/insightStats.ts`, `src/types/entities.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/types/visualizations.ts` *(type)*
- **Imported by:** `src/server/insights/expanded/registry.ts`

### `src/server/insights/expanded/ownershipInterlocksExpandedInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 168 · **Fan-out:** 9 · **Fan-in:** 1
- **Imports (internal):** `src/server/insights/core/coreTypes.ts`, `src/server/insights/expanded/entityLinkRankings.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/server/insights/insightStats.ts`, `src/server/tableFilterNames.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/joinNames.ts`
- **Imported by:** `src/server/insights/expanded/registry.ts`

### `src/server/insights/expanded/popularActChurnExpandedInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 149 · **Fan-out:** 10 · **Fan-in:** 1
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/server/insights/expanded/uscTitles.ts`, `src/server/insights/insightStats.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/officialUrlComposer.ts`, `src/utils/popularActsMerge.ts`
- **Imported by:** `src/server/insights/expanded/registry.ts`

### `src/server/insights/expanded/preFlaggedConflictsExpandedInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 194 · **Fan-out:** 11 · **Fan-in:** 1
- **Imports (internal):** `src/server/graph/graphIndexBuilders.ts`, `src/server/insights/expanded/entityLinkRankings.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/server/insights/insightStats.ts`, `src/server/tableFilterNames.ts`, `src/types/entities.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`, `src/utils/recordDates.ts`
- **Imported by:** `src/server/insights/expanded/registry.ts`

### `src/server/insights/expanded/registry.ts`
- **Layer:** L5 server-domain · **Lines:** 60 · **Fan-out:** 16 · **Fan-in:** 2
- **Imports (internal):** `src/data/expandedInsightsRegistry.ts`, `src/server/dashboardSources.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/insights/expanded/agencyLineageExpandedInsight.ts`, `src/server/insights/expanded/catalogIntegrityExpandedInsight.ts`, `src/server/insights/expanded/corporateShadowExpandedInsight.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts`, `src/server/insights/expanded/hearingIntelligenceExpandedInsight.ts`, `src/server/insights/expanded/jfcCoalitionsExpandedInsight.ts`, `src/server/insights/expanded/ownershipInterlocksExpandedInsight.ts`, `src/server/insights/expanded/popularActChurnExpandedInsight.ts`, `src/server/insights/expanded/preFlaggedConflictsExpandedInsight.ts`, `src/server/insights/expanded/topicAtlasExpandedInsight.ts`, `src/server/logger.ts`, `src/types/entities.ts` *(type)*
- **Imported by:** `src/server/insights/expanded/expandedTransforms.test.ts`, `src/server/liveInsightsService.ts`

### `src/server/insights/expanded/topicAtlasExpandedInsight.ts`
- **Layer:** L5 server-domain · **Lines:** 85 · **Fan-out:** 4 · **Fan-in:** 1
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/server/insights/insightStats.ts`, `src/types/entities.ts` *(type)*
- **Imported by:** `src/server/insights/expanded/registry.ts`

### `src/server/insights/expanded/uscTitles.ts`
- **Layer:** L5 server-domain · **Lines:** 63 · **Fan-out:** 0 · **Fan-in:** 1
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/insights/expanded/popularActChurnExpandedInsight.ts`

### `src/server/insights/extended/awardRecipients.test.ts`
- **Layer:** L5 server-domain · **Lines:** 40 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/server/insights/extended/awardRecipients.ts`, `src/server/insights/extended/contractingAtlas.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/insights/extended/awardRecipients.ts`
- **Layer:** L5 server-domain · **Lines:** 143 · **Fan-out:** 7 · **Fan-in:** 3
- **Imports (internal):** `src/server/awardRecipientRules.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/server/insights/insightStats.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/insights/extended/awardRecipients.test.ts`, `src/server/insights/extended/contractingAtlas.ts`, `src/server/pageHalvesAgree.test.ts`

### `src/server/insights/extended/billDiffs.ts`
- **Layer:** L5 server-domain · **Lines:** 282 · **Fan-out:** 9 · **Fan-in:** 5
- **Imports (internal):** `src/server/billVersions.ts`, `src/server/core/parquetSlice.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/server/insights/insightStats.ts`, `src/server/logger.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/chartTableFilters.test.ts`, `src/server/insights/extended/disclosureAndCourtTransforms.test.ts`, `src/server/insights/extended/extendedTransforms.test.ts`, `src/server/insights/extended/registry.ts`, `src/utils/dashboardUx.test.ts`

### `src/server/insights/extended/campaignFundraisers.test.ts`
- **Layer:** L5 server-domain · **Lines:** 38 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/server/insights/extended/campaignFundraisers.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/insights/extended/campaignFundraisers.ts`
- **Layer:** L5 server-domain · **Lines:** 188 · **Fan-out:** 13 · **Fan-in:** 2
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/graph/candidateRaces.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphStore.ts`, `src/server/insights/core/coreTypes.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/server/insights/insightStats.ts`, `src/server/logger.ts`, `src/server/reportedText.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/insights/extended/campaignFundraisers.test.ts`, `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/cfrTitles.ts`
- **Layer:** L5 server-domain · **Lines:** 59 · **Fan-out:** 0 · **Fan-in:** 2
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/dossiers/definedRecords/cfrPart.ts`, `src/server/insights/extended/loperBrightRisk.ts`

### `src/server/insights/extended/contractingAtlas.ts`
- **Layer:** L5 server-domain · **Lines:** 158 · **Fan-out:** 7 · **Fan-in:** 4
- **Imports (internal):** `src/server/insights/extended/awardRecipients.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/server/insights/insightStats.ts`, `src/server/placeNames.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/chartTableFilters.test.ts`, `src/server/insights/extended/awardRecipients.test.ts`, `src/server/insights/extended/extendedTransforms.test.ts`, `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/corporateDistress.ts`
- **Layer:** L5 server-domain · **Lines:** 325 · **Fan-out:** 9 · **Fan-in:** 5
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/insiderTrades.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/server/insights/insightStats.ts`, `src/server/publishedSummaries.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/joinNames.ts`
- **Imports (external):** `hyparquet`
- **Imported by:** `src/server/chartTableFilters.test.ts`, `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/insights/extended/extendedTransforms.test.ts`, `src/server/insights/extended/registry.ts`, `src/server/insights/mergedInsights.test.ts`

### `src/server/insights/extended/disclosureAndCourtTransforms.test.ts`
- **Layer:** L5 server-domain · **Lines:** 501 · **Fan-out:** 16 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/server/insights/extended/billDiffs.ts`, `src/server/insights/extended/execLegFriction.ts`, `src/server/insights/extended/fecFaraEnforcement.ts`, `src/server/insights/extended/foreignFootprint.ts`, `src/server/insights/extended/gaoOversight.ts`, `src/server/insights/extended/judicialRecusal.ts`, `src/server/insights/extended/judiciaryPrecedent.ts`, `src/server/insights/extended/loperBrightRisk.ts`, `src/server/insights/extended/officeSpending.ts`, `src/server/insights/extended/providerIntegrity.ts`, `src/server/insights/extended/registry.ts`, `src/server/insights/extended/telecomIndependent.ts`, `src/server/insights/extended/threeBranchTrading.ts`, `src/server/insights/insightStats.ts`, `src/types/entities.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/insights/extended/execLegFriction.ts`
- **Layer:** L5 server-domain · **Lines:** 272 · **Fan-out:** 7 · **Fan-in:** 4
- **Imports (internal):** `src/server/insights/extended/extendedHelpers.ts`, `src/server/insights/insightStats.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/chartTableFilters.test.ts`, `src/server/insights/extended/disclosureAndCourtTransforms.test.ts`, `src/server/insights/extended/extendedTransforms.test.ts`, `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/extendedHelpers.ts`
- **Layer:** L5 server-domain · **Lines:** 157 · **Fan-out:** 7 · **Fan-in:** 24
- **Imports (internal):** `src/server/core/parquetSlice.ts` *(type)*, `src/server/dashboardSources.ts` *(type)*, `src/types/coverage.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dashboardMeasures.test.ts`, `src/server/insights/extended/awardRecipients.ts`, `src/server/insights/extended/billDiffs.ts`, `src/server/insights/extended/campaignFundraisers.ts`, `src/server/insights/extended/contractingAtlas.ts`, `src/server/insights/extended/corporateDistress.ts`, `src/server/insights/extended/execLegFriction.ts`, `src/server/insights/extended/extendedTransforms.test.ts`, `src/server/insights/extended/fecFaraEnforcement.ts`, `src/server/insights/extended/foreignFootprint.ts`, `src/server/insights/extended/gaoOversight.ts`, `src/server/insights/extended/judicialRecusal.ts`, `src/server/insights/extended/judiciaryPrecedent.ts`, `src/server/insights/extended/loperBrightRisk.ts`, `src/server/insights/extended/nonprofitGrantFlow.ts`, `src/server/insights/extended/officeSpending.ts`, `src/server/insights/extended/providerIntegrity.ts`, `src/server/insights/extended/registry.ts` *(type)*, `src/server/insights/extended/secEnforcement.ts` *(type)*, `src/server/insights/extended/telecomIndependent.ts`, `src/server/insights/extended/threeBranchTrading.ts`, `src/server/liveDataReadiness.test.ts`, `src/server/liveInsightsService.ts`, `src/server/providerOwnership.ts` *(type)*

### `src/server/insights/extended/extendedTransforms.test.ts`
- **Layer:** L5 server-domain · **Lines:** 270 · **Fan-out:** 13 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/server/dashboardSources.ts`, `src/server/insights/extended/billDiffs.ts`, `src/server/insights/extended/contractingAtlas.ts`, `src/server/insights/extended/corporateDistress.ts`, `src/server/insights/extended/execLegFriction.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/server/insights/extended/gaoOversight.ts`, `src/server/insights/extended/nonprofitGrantFlow.ts`, `src/server/insights/extended/registry.ts`, `src/server/insights/insightStats.ts`, `src/server/insights/mergedInsights.ts`, `src/types/entities.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/insights/extended/fecFaraEnforcement.ts`
- **Layer:** L5 server-domain · **Lines:** 162 · **Fan-out:** 8 · **Fan-in:** 3
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/fecMatters.ts`, `src/server/insights/core/coreTypes.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/server/insights/insightStats.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/chartTableFilters.test.ts`, `src/server/insights/extended/disclosureAndCourtTransforms.test.ts`, `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/foreignFootprint.ts`
- **Layer:** L5 server-domain · **Lines:** 221 · **Fan-out:** 9 · **Fan-in:** 3
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/insights/core/coreTypes.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/server/insights/insightStats.ts`, `src/server/placeNames.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/chartTableFilters.test.ts`, `src/server/insights/extended/disclosureAndCourtTransforms.test.ts`, `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/gaoOversight.ts`
- **Layer:** L5 server-domain · **Lines:** 259 · **Fan-out:** 8 · **Fan-in:** 3
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/server/insights/insightStats.ts`, `src/server/tableFilterNames.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/insights/extended/disclosureAndCourtTransforms.test.ts`, `src/server/insights/extended/extendedTransforms.test.ts`, `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/judicialRecusal.ts`
- **Layer:** L5 server-domain · **Lines:** 226 · **Fan-out:** 7 · **Fan-in:** 3
- **Imports (internal):** `src/server/insights/extended/extendedHelpers.ts`, `src/server/insights/insightStats.ts`, `src/server/judicialDisclosureRules.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/chartTableFilters.test.ts`, `src/server/insights/extended/disclosureAndCourtTransforms.test.ts`, `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/judiciaryPrecedent.ts`
- **Layer:** L5 server-domain · **Lines:** 203 · **Fan-out:** 8 · **Fan-in:** 2
- **Imports (internal):** `src/server/insights/extended/extendedHelpers.ts`, `src/server/insights/extended/justiceAgreement.ts`, `src/server/insights/insightStats.ts`, `src/server/reportedText.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/insights/extended/disclosureAndCourtTransforms.test.ts`, `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/justiceAgreement.test.ts`
- **Layer:** L5 server-domain · **Lines:** 65 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/server/insights/extended/justiceAgreement.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/insights/extended/justiceAgreement.ts`
- **Layer:** L5 server-domain · **Lines:** 184 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/server/insights/insightStats.ts`, `src/server/justiceNames.ts`, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/insights/extended/judiciaryPrecedent.ts`, `src/server/insights/extended/justiceAgreement.test.ts`

### `src/server/insights/extended/loperBrightRisk.ts`
- **Layer:** L5 server-domain · **Lines:** 163 · **Fan-out:** 10 · **Fan-in:** 3
- **Imports (internal):** `src/server/courtCaseTypes.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/insights/extended/cfrTitles.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/server/insights/insightStats.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/joinNames.ts`
- **Imported by:** `src/server/insights/extended/disclosureAndCourtTransforms.test.ts`, `src/server/insights/extended/registry.ts`, `src/server/pageHalvesAgree.test.ts`

### `src/server/insights/extended/nonprofitGrantFlow.ts`
- **Layer:** L5 server-domain · **Lines:** 198 · **Fan-out:** 8 · **Fan-in:** 2
- **Imports (internal):** `src/server/dashboardSources.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/server/insights/insightStats.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/insights/extended/extendedTransforms.test.ts`, `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/officeSpending.ts`
- **Layer:** L5 server-domain · **Lines:** 274 · **Fan-out:** 9 · **Fan-in:** 3
- **Imports (internal):** `src/server/committeeReports.ts`, `src/server/houseSeats.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/server/insights/insightStats.ts`, `src/server/placeNames.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/chartTableFilters.test.ts`, `src/server/insights/extended/disclosureAndCourtTransforms.test.ts`, `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/providerIntegrity.ts`
- **Layer:** L5 server-domain · **Lines:** 242 · **Fan-out:** 8 · **Fan-in:** 2
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/server/insights/insightStats.ts`, `src/server/placeNames.ts`, `src/server/publishedSummaries.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/insights/extended/disclosureAndCourtTransforms.test.ts`, `src/server/insights/extended/registry.ts`

### `src/server/insights/extended/registry.ts`
- **Layer:** L5 server-domain · **Lines:** 162 · **Fan-out:** 24 · **Fan-in:** 4
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/dashboardSources.ts`, `src/server/insights/extended/billDiffs.ts`, `src/server/insights/extended/campaignFundraisers.ts`, `src/server/insights/extended/contractingAtlas.ts`, `src/server/insights/extended/corporateDistress.ts`, `src/server/insights/extended/execLegFriction.ts`, `src/server/insights/extended/extendedHelpers.ts` *(type)*, `src/server/insights/extended/fecFaraEnforcement.ts`, `src/server/insights/extended/foreignFootprint.ts`, `src/server/insights/extended/gaoOversight.ts`, `src/server/insights/extended/judicialRecusal.ts`, `src/server/insights/extended/judiciaryPrecedent.ts`, `src/server/insights/extended/loperBrightRisk.ts`, `src/server/insights/extended/nonprofitGrantFlow.ts`, `src/server/insights/extended/officeSpending.ts`, `src/server/insights/extended/providerIntegrity.ts`, `src/server/insights/extended/secEnforcement.ts`, `src/server/insights/extended/telecomIndependent.ts`, `src/server/insights/extended/threeBranchTrading.ts`, `src/server/logger.ts`, `src/server/providerOwnership.ts`, `src/types/entities.ts` *(type)*, `src/utils/sourceTableNames.ts`
- **Imported by:** `scripts/check-live-spec.ts`, `src/server/insights/extended/disclosureAndCourtTransforms.test.ts`, `src/server/insights/extended/extendedTransforms.test.ts`, `src/server/liveInsightsService.ts`

### `src/server/insights/extended/secEnforcement.ts`
- **Layer:** L5 server-domain · **Lines:** 118 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `src/server/insights/extended/extendedHelpers.ts` *(type)*, `src/server/insights/insightStats.ts`, `src/server/secEnforcement.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/insights/extended/registry.ts`, `src/server/secEnforcement.test.ts`

### `src/server/insights/extended/telecomIndependent.ts`
- **Layer:** L5 server-domain · **Lines:** 205 · **Fan-out:** 7 · **Fan-in:** 4
- **Imports (internal):** `src/server/core/fccFilings.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/server/insights/insightStats.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/chartTableFilters.test.ts`, `src/server/insights/extended/disclosureAndCourtTransforms.test.ts`, `src/server/insights/extended/registry.ts`, `src/server/pageHalvesAgree.test.ts`

### `src/server/insights/extended/threeBranchTrading.ts`
- **Layer:** L5 server-domain · **Lines:** 370 · **Fan-out:** 8 · **Fan-in:** 3
- **Imports (internal):** `src/server/insights/extended/extendedHelpers.ts`, `src/server/insights/insightStats.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/joinNames.ts`
- **Imported by:** `src/server/chartTableFilters.test.ts`, `src/server/insights/extended/disclosureAndCourtTransforms.test.ts`, `src/server/insights/extended/registry.ts`

### `src/server/insights/insightStats.ts`
- **Layer:** L5 server-domain · **Lines:** 83 · **Fan-out:** 3 · **Fan-in:** 43
- **Imports (internal):** `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/formatters.ts`
- **Imported by:** `src/server/insights/core/budgetInsight.ts`, `src/server/insights/core/coreTransforms.test.ts`, `src/server/insights/core/healthcareInsight.ts`, `src/server/insights/core/moneyInsight.ts`, `src/server/insights/core/moneyTables.ts`, `src/server/insights/core/outsideSpending.ts`, `src/server/insights/core/revolvingDoorInsight.ts`, `src/server/insights/core/rulemakingInsight.ts` *(type)*, `src/server/insights/core/scorecardsInsight.ts`, `src/server/insights/expanded/agencyLineageExpandedInsight.ts`, `src/server/insights/expanded/catalogIntegrityExpandedInsight.ts`, `src/server/insights/expanded/corporateShadowExpandedInsight.ts`, `src/server/insights/expanded/expandedTransforms.test.ts`, `src/server/insights/expanded/hearingIntelligenceExpandedInsight.ts`, `src/server/insights/expanded/jfcCoalitionsExpandedInsight.ts`, `src/server/insights/expanded/ownershipInterlocksExpandedInsight.ts`, `src/server/insights/expanded/popularActChurnExpandedInsight.ts`, `src/server/insights/expanded/preFlaggedConflictsExpandedInsight.ts`, `src/server/insights/expanded/topicAtlasExpandedInsight.ts`, `src/server/insights/extended/awardRecipients.ts`, `src/server/insights/extended/billDiffs.ts`, `src/server/insights/extended/campaignFundraisers.ts`, `src/server/insights/extended/contractingAtlas.ts`, `src/server/insights/extended/corporateDistress.ts`, `src/server/insights/extended/disclosureAndCourtTransforms.test.ts`, `src/server/insights/extended/execLegFriction.ts`, `src/server/insights/extended/extendedTransforms.test.ts`, `src/server/insights/extended/fecFaraEnforcement.ts`, `src/server/insights/extended/foreignFootprint.ts`, `src/server/insights/extended/gaoOversight.ts`, `src/server/insights/extended/judicialRecusal.ts`, `src/server/insights/extended/judiciaryPrecedent.ts`, `src/server/insights/extended/justiceAgreement.ts`, `src/server/insights/extended/loperBrightRisk.ts`, `src/server/insights/extended/nonprofitGrantFlow.ts`, `src/server/insights/extended/officeSpending.ts`, `src/server/insights/extended/providerIntegrity.ts`, `src/server/insights/extended/secEnforcement.ts`, `src/server/insights/extended/telecomIndependent.ts`, `src/server/insights/extended/threeBranchTrading.ts`, `src/server/insights/mergedInsights.test.ts`, `src/server/insights/mergedInsights.ts`, `src/server/openCommentPeriods.ts`

### `src/server/insights/mergedInsights.sources.test.ts`
- **Layer:** L5 server-domain · **Lines:** 111 · **Fan-out:** 4 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/server/insights/mergedInsights.ts`, `src/types/entities.ts` *(type)*, `src/utils/homepageFormatting.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/insights/mergedInsights.test.ts`
- **Layer:** L5 server-domain · **Lines:** 201 · **Fan-out:** 6 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/server/dashboardSources.ts`, `src/server/insights/extended/corporateDistress.ts`, `src/server/insights/insightStats.ts`, `src/server/insights/mergedInsights.ts`, `src/types/entities.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/insights/mergedInsights.ts`
- **Layer:** L5 server-domain · **Lines:** 426 · **Fan-out:** 8 · **Fan-in:** 5
- **Imports (internal):** `src/data/dashboardCatalog.ts`, `src/server/insights/core/revolvingDoorInsight.ts`, `src/server/insights/insightStats.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/homepageFormatting.ts`
- **Imported by:** `src/server/insights/extended/extendedTransforms.test.ts`, `src/server/insights/mergedInsights.sources.test.ts`, `src/server/insights/mergedInsights.test.ts`, `src/server/liveDataReadiness.test.ts`, `src/server/liveInsightsService.ts`

### `src/server/insights/witnessMatches.ts`
- **Layer:** L5 server-domain · **Lines:** 92 · **Fan-out:** 2 · **Fan-in:** 2
- **Imports (internal):** `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/insights/core/revolvingDoorInsight.ts`, `src/server/insights/expanded/hearingIntelligenceExpandedInsight.ts`

### `src/server/judicialDisclosureRules.ts`
- **Layer:** L5 server-domain · **Lines:** 84 · **Fan-out:** 2 · **Fan-in:** 5
- **Imports (internal):** `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/dossiers/archetypes/judgeDisclosures.ts`, `src/server/dossiers/archetypes/judgeTables.ts`, `src/server/explorers/datasets/judicialRecusalExplorer.ts`, `src/server/insights/extended/judicialRecusal.ts`, `src/server/pageHalvesAgree.test.ts`

### `src/server/justiceNames.ts`
- **Layer:** L5 server-domain · **Lines:** 30 · **Fan-out:** 0 · **Fan-in:** 4
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/dossiers/archetypes/addedRecords.test.ts`, `src/server/dossiers/archetypes/courtCaseDossier.ts`, `src/server/dossiers/archetypes/justiceVotes.ts`, `src/server/insights/extended/justiceAgreement.ts`

### `src/server/liveDataReadiness.test.ts`
- **Layer:** L5 server-domain · **Lines:** 163 · **Fan-out:** 8 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/data/dashboardCatalog.ts`, `src/data/dashboardDirectory.ts`, `src/server/insights/core/budgetInsight.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/server/insights/mergedInsights.ts`, `src/server/liveInsightsService.ts`, `src/utils/precomputedTrails.ts`
- **Imports (external):** `node:assert/strict`, `node:fs`, `node:path`, `node:test`
- **Imported by:** *(none)*

### `src/server/liveInsightsService.test.ts`
- **Layer:** L5 server-domain · **Lines:** 109 · **Fan-out:** 4 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/server/dashboardSources.ts`, `src/server/liveInsightsService.ts`, `src/types/entities.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/liveInsightsService.ts`
- **Layer:** L5 server-domain · **Lines:** 352 · **Fan-out:** 17 · **Fan-in:** 4
- **Imports (internal):** `src/data/dashboardCatalog.ts`, `src/data/dashboardDirectory.ts`, `src/server/dashboardSources.ts`, `src/server/dossiers/linkValidator.ts`, `src/server/graph/graphStore.ts`, `src/server/insights/core/coreTypes.ts` *(type)*, `src/server/insights/core/registry.ts`, `src/server/insights/expanded/registry.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/server/insights/extended/registry.ts`, `src/server/insights/mergedInsights.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/readerText.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `src/server/insightBuilders.test.ts`, `src/server/liveDataReadiness.test.ts`, `src/server/liveInsightsService.test.ts`, `src/server/publish/sitePages.ts`

### `src/server/logger.test.ts`
- **Layer:** L5 server-domain · **Lines:** 13 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/server/logger.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/logger.ts`
- **Layer:** L4 server-core · **Lines:** 69 · **Fan-out:** 0 · **Fan-in:** 41
- **Imports (internal):** *(none)*
- **Imported by:** `scripts/build-data.ts`, `src/server/activity/feedService.ts`, `src/server/catalogPreviewService.ts`, `src/server/core/lookupFiles.ts`, `src/server/core/parquetSlice.ts`, `src/server/crsTopicEvidence.ts`, `src/server/crsTopicQuestions.ts`, `src/server/dossiers/archetypes/billSourceReads.ts`, `src/server/dossiers/archetypes/committeeActivity.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/courtJudgeStatus.ts`, `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/archetypes/fecProfiles.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/dossiers/archetypes/federalAwardTotals.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/archetypes/hospitalResearchDossier.ts`, `src/server/dossiers/archetypes/meetingVideos.ts`, `src/server/dossiers/archetypes/memberDisclosures.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/memberScorecards.ts`, `src/server/dossiers/definedRecords/docket.ts`, `src/server/dossiers/definedRecords/rollCallVote.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/fullTableReads.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/explorers/explorerCore.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/agencyDescriptions.ts`, `src/server/graph/eoArchive.ts`, `src/server/graph/graphStore.ts`, `src/server/insights/core/rulemakingInsight.ts`, `src/server/insights/expanded/registry.ts`, `src/server/insights/extended/billDiffs.ts`, `src/server/insights/extended/campaignFundraisers.ts`, `src/server/insights/extended/registry.ts`, `src/server/liveInsightsService.ts`, `src/server/logger.test.ts`, `src/server/manifestService.ts`, `src/server/recordPages.ts`, `src/server/sources/sourceCoverageService.ts`

### `src/server/manifestService.test.ts`
- **Layer:** L5 server-domain · **Lines:** 164 · **Fan-out:** 4 · **Fan-in:** 0
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/server/core/lookupFiles.ts`, `src/server/manifestService.ts`, `src/utils/siteData.ts`
- **Imports (external):** `node:assert/strict`, `node:fs`, `node:test`
- **Imported by:** *(none)*

### `src/server/manifestService.ts`
- **Layer:** L4 server-core · **Lines:** 270 · **Fan-out:** 6 · **Fan-in:** 58
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/server/core/lookupFiles.ts`, `src/server/logger.ts`, `src/utils/civicPrimitives.ts`, `src/utils/ddkFetch.ts`, `src/utils/ttlCache.ts`
- **Imports (external):** `hyparquet`, `hyparquet-compressors`
- **Imported by:** `scripts/check-data.ts`, `scripts/check-live-spec.ts`, `scripts/check-schemas.ts`, `scripts/heldReleases.ts`, `src/server/activity/feedService.ts`, `src/server/catalogPreviewService.test.ts` *(type)*, `src/server/catalogPreviewService.ts`, `src/server/crsTopicData.ts`, `src/server/crsTopicEvidence.ts` *(type)*, `src/server/crsTopicService.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/fecProfiles.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/dossiers/archetypes/federalAwardTotals.ts`, `src/server/dossiers/archetypes/hospitalResearchDossier.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/memberVotes.ts`, `src/server/dossiers/definedRecords/rollCallVote.ts`, `src/server/dossiers/dossierHelpers.test.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/fullTableReads.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/dossiers/searchByWord.test.ts`, `src/server/dossiers/unreadableSources.test.ts`, `src/server/explorers/datasets/relationshipSourceRows.ts`, `src/server/explorers/explorerCore.ts` *(type)*, `src/server/explorers/explorerService.test.ts` *(type)*, `src/server/explorers/explorerService.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/candidateRaces.ts`, `src/server/graph/eoArchive.ts`, `src/server/graph/graphIndexBuilders.ts` *(type)*, `src/server/graph/graphStore.ts`, `src/server/graph/parquetLoaders.ts` *(type)*, `src/server/graph/recordScope.ts` *(type)*, `src/server/insights/core/coreTypes.ts` *(type)*, `src/server/liveInsightsService.ts`, `src/server/manifestService.test.ts`, `src/server/openCommentPeriods.ts` *(type)*, `src/server/publish/billPageFiles.test.ts`, `src/server/publish/companyLobbyingFiles.ts`, `src/server/publish/countryJoins.ts` *(type)*, `src/server/publish/lookupJoins.ts` *(type)*, `src/server/publish/lookupTables.ts`, `src/server/publish/meetingVideos.ts`, `src/server/publish/nonprofitJoins.ts` *(type)*, `src/server/publish/publicLaws.ts` *(type)*, `src/server/publish/recordLists.ts` *(type)*, `src/server/publish/rowRuns.ts` *(type)*, `src/server/publish/sitePages.ts`, `src/server/publish/topicNames.ts`, `src/server/recordOpenings.test.ts`, `src/server/recordPages.ts`, `src/server/sources/catalogPublication.ts` *(type)*, `src/server/sources/sourceCoverageService.ts`, `src/server/topicReports.ts` *(type)*, `src/server/topicRules.ts` *(type)*

### `src/server/memberSeatLookup.ts`
- **Layer:** L5 server-domain · **Lines:** 124 · **Fan-out:** 2 · **Fan-in:** 6
- **Imports (internal):** `src/server/directory.ts` *(type)*, `src/types/navigation.ts` *(type)*
- **Imported by:** `src/server/dossiers/archetypes/memberDisclosures.ts`, `src/server/dossiers/archetypes/peopleAndProviders.test.ts`, `src/server/explorers/batch1Explorers.test.ts`, `src/server/explorers/datasets/peopleAndRules.test.ts`, `src/server/explorers/datasets/threeBranchTradingExplorer.ts`, `src/server/explorers/explorerEntityLinking.test.ts`

### `src/server/oiraAgencies.ts`
- **Layer:** L5 server-domain · **Lines:** 36 · **Fan-out:** 3 · **Fan-in:** 3
- **Imports (internal):** `src/types/navigation.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/federalAgencyMatching.ts`
- **Imported by:** `src/server/explorers/datasets/peopleAndRules.test.ts`, `src/server/explorers/datasets/rulemakingExplorer.ts`, `src/server/insights/core/rulemakingInsight.ts`

### `src/server/openCommentPeriods.test.ts`
- **Layer:** L5 server-domain · **Lines:** 64 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/server/openCommentPeriods.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/openCommentPeriods.ts`
- **Layer:** L5 server-domain · **Lines:** 233 · **Fan-out:** 11 · **Fan-in:** 8
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/dashboardSources.ts`, `src/server/insights/insightStats.ts`, `src/server/manifestService.ts` *(type)*, `src/server/topicRules.ts`, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/federalAgencyMatching.ts`, `src/utils/siteData.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/archetypes/ruleDocuments.test.ts` *(type)*, `src/server/dossiers/archetypes/ruleDocuments.ts` *(type)*, `src/server/dossiers/definedRecords/docket.ts`, `src/server/insights/core/rulemakingInsight.ts`, `src/server/openCommentPeriods.test.ts`, `src/server/publish/sitePages.ts`

### `src/server/outsideSpendingRules.ts`
- **Layer:** L5 server-domain · **Lines:** 99 · **Fan-out:** 1 · **Fan-in:** 5
- **Imports (internal):** `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/explorers/datasets/independentExpenditures.ts`, `src/server/explorers/datasets/moneyAndOffices.test.ts`, `src/server/explorers/datasets/moneyInfluenceExplorer.ts`, `src/server/insights/core/outsideSpending.ts`, `src/server/pageHalvesAgree.test.ts`

### `src/server/pageHalvesAgree.test.ts`
- **Layer:** L5 server-domain · **Lines:** 126 · **Fan-out:** 16 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/server/explorers/datasets/awardRecipients.ts`, `src/server/explorers/datasets/foreignFootprintExplorer.ts`, `src/server/explorers/datasets/independentExpenditures.ts`, `src/server/explorers/datasets/judicialRecusalExplorer.ts`, `src/server/explorers/datasets/loperBrightRiskExplorer.ts`, `src/server/explorers/datasets/popularActChurnExplorer.ts`, `src/server/explorers/datasets/telecomIndependentExplorer.ts`, `src/server/explorers/explorerCore.ts`, `src/server/insights/core/coreTypes.ts`, `src/server/insights/core/outsideSpending.ts`, `src/server/insights/extended/awardRecipients.ts`, `src/server/insights/extended/loperBrightRisk.ts`, `src/server/insights/extended/telecomIndependent.ts`, `src/server/judicialDisclosureRules.ts`, `src/server/outsideSpendingRules.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/placeNames.ts`
- **Layer:** L5 server-domain · **Lines:** 50 · **Fan-out:** 2 · **Fan-in:** 5
- **Imports (internal):** `src/utils/displayNormalization.ts`, `src/utils/districtParser.ts`
- **Imported by:** `src/server/explorers/datasets/foreignFootprintExplorer.ts`, `src/server/insights/extended/contractingAtlas.ts`, `src/server/insights/extended/foreignFootprint.ts`, `src/server/insights/extended/officeSpending.ts`, `src/server/insights/extended/providerIntegrity.ts`

### `src/server/precomputedTrailsService.ts`
- **Layer:** L5 server-domain · **Lines:** 98 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `src/server/graph/graphStore.ts`, `src/types/catalog.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/utils/precomputedTrails.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `src/server/publish/sitePages.ts`

### `src/server/providerOwnership.test.ts`
- **Layer:** L5 server-domain · **Lines:** 50 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/server/providerOwnership.ts`, `src/types/providerOwnership.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/providerOwnership.ts`
- **Layer:** L5 server-domain · **Lines:** 181 · **Fan-out:** 12 · **Fan-in:** 3
- **Imports (internal):** `src/server/core/entityBlocks.ts`, `src/server/dashboardSources.ts`, `src/server/explorers/explorerCore.ts` *(type)*, `src/server/insights/extended/extendedHelpers.ts` *(type)*, `src/types/providerOwnership.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/entities/format.ts`, `src/utils/entities/manifest.ts`, `src/utils/entities/publicRecords.ts`, `src/utils/entities/transport.ts`, `src/utils/providerOwnership.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `src/server/explorers/canonicalExplorerRegistry.ts`, `src/server/insights/extended/registry.ts`, `src/server/providerOwnership.test.ts`

### `src/server/publish/aidDetails.ts`
- **Layer:** L5 server-domain · **Lines:** 191 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/server/publish/csvRows.ts`, `src/utils/civicPrimitives.ts`, `src/utils/ddkFetch.ts`, `src/utils/displayNormalization.ts`
- **Imports (external):** `node:fs/promises`, `node:path`
- **Imported by:** `src/server/publish/countryJoins.test.ts`, `src/server/publish/countryJoins.ts`

### `src/server/publish/billPageFiles.test.ts`
- **Layer:** L5 server-domain · **Lines:** 269 · **Fan-out:** 19 · **Fan-in:** 0
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/server/core/lookupFiles.ts`, `src/server/directory.ts`, `src/server/dossiers/archetypes/memberDisclosures.ts`, `src/server/dossiers/archetypes/memberScorecards.ts`, `src/server/dossiers/definedRecords/amendment.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/manifestService.ts`, `src/server/publish/directoryFiles.ts`, `src/server/publish/lookupTables.ts`, `src/server/publish/siteFiles.ts`, `src/server/publish/topicNames.ts`, `src/server/recordPages.ts`, `src/server/topicDirectory.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/csrGraphIndex.ts`, `src/utils/graphKernel.ts`, `src/utils/siteData.ts`
- **Imports (external):** `node:assert/strict`, `node:fs`, `node:os`, `node:path`, `node:test`, `node:zlib`
- **Imported by:** *(none)*

### `src/server/publish/companyLobbyingFiles.ts`
- **Layer:** L5 server-domain · **Lines:** 42 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/dossiers/archetypes/companyLobbying.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/manifestService.ts`, `src/server/publish/siteFiles.ts` *(type)*
- **Imported by:** `src/server/publish/sitePages.ts`

### `src/server/publish/countryJoins.test.ts`
- **Layer:** L5 server-domain · **Lines:** 99 · **Fan-out:** 5 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/server/dossiers/definedRecords/buildDefinedRecord.ts`, `src/server/dossiers/definedRecords/country.ts`, `src/server/publish/aidDetails.ts`, `src/server/publish/countryJoins.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/publish/countryJoins.ts`
- **Layer:** L5 server-domain · **Lines:** 116 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/data/countries.ts`, `src/server/core/parquetSlice.ts`, `src/server/manifestService.ts` *(type)*, `src/server/publish/aidDetails.ts`, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/publish/countryJoins.test.ts`, `src/server/publish/lookupJoins.ts`

### `src/server/publish/csvRows.ts`
- **Layer:** L5 server-domain · **Lines:** 57 · **Fan-out:** 0 · **Fan-in:** 1
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/publish/aidDetails.ts`

### `src/server/publish/directoryFiles.test.ts`
- **Layer:** L5 server-domain · **Lines:** 112 · **Fan-out:** 9 · **Fan-in:** 0
- **Imports (internal):** `src/server/directory.ts`, `src/server/graph/directoryReader.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/graph/recordDirectory.ts`, `src/server/publish/directoryFiles.ts`, `src/server/publish/siteFiles.ts`, `src/types/graph.ts` *(type)*, `src/utils/csrGraphIndex.ts`, `src/utils/siteData.ts`
- **Imports (external):** `node:assert/strict`, `node:fs`, `node:os`, `node:path`, `node:test`, `node:zlib`
- **Imported by:** *(none)*

### `src/server/publish/directoryFiles.ts`
- **Layer:** L5 server-domain · **Lines:** 177 · **Fan-out:** 6 · **Fan-in:** 4
- **Imports (internal):** `src/server/graph/graphTypes.ts` *(type)*, `src/server/graph/recordDirectory.ts`, `src/server/publish/siteFiles.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/utils/edgeLookup.ts`, `src/utils/siteData.ts`
- **Imported by:** `src/server/publish/billPageFiles.test.ts`, `src/server/publish/directoryFiles.test.ts`, `src/server/publish/sitePages.ts`, `src/server/recordOpenings.test.ts`

### `src/server/publish/entityConnectionPacker.ts`
- **Layer:** L5 server-domain · **Lines:** 390 · **Fan-out:** 7 · **Fan-in:** 2
- **Imports (internal):** `src/utils/entities/connectionDetail.ts`, `src/utils/entities/connectionFiles.ts`, `src/utils/entities/dossierHelpers.ts`, `src/utils/entities/manifest.ts`, `src/utils/entities/standing.ts`, `src/utils/entities/transport.ts`, `src/utils/siteData.ts`
- **Imported by:** `src/server/publish/entityConnections.ts`, `src/utils/entities/standing.test.ts`

### `src/server/publish/entityConnections.ts`
- **Layer:** L5 server-domain · **Lines:** 645 · **Fan-out:** 12 · **Fan-in:** 4
- **Imports (internal):** `src/server/core/entityBlocks.ts`, `src/server/publish/entityConnectionPacker.ts`, `src/server/publish/entityShardResolver.ts`, `src/server/publish/siteFiles.ts` *(type)*, `src/types/recordEvidence.ts` *(type)*, `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/connectionFiles.ts`, `src/utils/entities/dossierHelpers.ts`, `src/utils/entities/manifest.ts`, `src/utils/entities/publicRecords.ts`, `src/utils/entities/shardConfig.ts`, `src/utils/entities/transport.ts`
- **Imports (external):** `node:fs`, `node:os`, `node:path`, `node:readline`
- **Imported by:** `src/server/publish/entityShardResolver.test.ts`, `src/server/publish/sitePages.ts`, `src/utils/entities/shardConfig.test.ts`, `src/utils/spicyEntitiesClient.test.ts`

### `src/server/publish/entityShardResolver.test.ts`
- **Layer:** L5 server-domain · **Lines:** 815 · **Fan-out:** 8 · **Fan-in:** 0
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/server/publish/entityConnections.ts`, `src/server/publish/entityShardResolver.ts`, `src/server/publish/siteFiles.ts`, `src/utils/ddkFetch.ts`, `src/utils/entities/manifest.ts`, `src/utils/entities/shardConfig.ts`, `src/utils/entities/transport.ts`
- **Imports (external):** `node:assert/strict`, `node:crypto`, `node:fs`, `node:os`, `node:path`, `node:test`, `node:zlib`
- **Imported by:** *(none)*

### `src/server/publish/entityShardResolver.ts`
- **Layer:** L5 server-domain · **Lines:** 346 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/types/spicyEntities.ts` *(type)*, `src/utils/api.ts`, `src/utils/ddkFetch.ts`, `src/utils/entities/shardConfig.ts`, `src/utils/entities/transport.ts`
- **Imports (external):** `node:zlib`
- **Imported by:** `src/server/publish/entityConnections.ts`, `src/server/publish/entityShardResolver.test.ts`

### `src/server/publish/lookupJoins.ts`
- **Layer:** L5 server-domain · **Lines:** 275 · **Fan-out:** 17 · **Fan-in:** 1
- **Imports (internal):** `src/data/cfrCitations.ts`, `src/data/usCodeCitations.ts`, `src/server/core/parquetSlice.ts`, `src/server/dossiers/archetypes/memberOfficeSpending.ts`, `src/server/dossiers/archetypes/ruleDocuments.ts`, `src/server/dossiers/definedRecords/agencyLawsuit.ts`, `src/server/dossiers/definedRecords/cfrPart.ts`, `src/server/dossiers/definedRecords/docket.ts`, `src/server/dossiers/definedRecords/grantOpportunity.ts`, `src/server/explorers/datasets/loperBrightRiskExplorer.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/manifestService.ts` *(type)*, `src/server/publish/countryJoins.ts`, `src/server/publish/nonprofitJoins.ts`, `src/server/topicRules.ts`, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/publish/lookupTables.ts`

### `src/server/publish/lookupTables.test.ts`
- **Layer:** L5 server-domain · **Lines:** 18 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/server/publish/lookupTables.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/publish/lookupTables.ts`
- **Layer:** L5 server-domain · **Lines:** 238 · **Fan-out:** 38 · **Fan-in:** 6
- **Imports (internal):** `src/server/core/lookupFiles.ts`, `src/server/core/parquetSlice.ts`, `src/server/core/sourceBlocks.ts`, `src/server/dossiers/archetypes/billCosponsors.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/billReviews.ts`, `src/server/dossiers/archetypes/billTextVersions.ts`, `src/server/dossiers/archetypes/billVotes.ts`, `src/server/dossiers/archetypes/companyEnforcement.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/courtCaseDossier.ts`, `src/server/dossiers/archetypes/fecProfiles.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/archetypes/healthcareProviderDossier.ts`, `src/server/dossiers/archetypes/hearingVideoDossier.ts`, `src/server/dossiers/archetypes/hospitalResearchDossier.ts`, `src/server/dossiers/archetypes/judgeCareer.ts`, `src/server/dossiers/archetypes/judgeTables.ts`, `src/server/dossiers/archetypes/memberDisclosures.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/memberOfficeSpending.ts`, `src/server/dossiers/archetypes/nonprofit527Dossier.ts`, `src/server/dossiers/archetypes/oiraMeetings.ts`, `src/server/dossiers/archetypes/pacCommitteeDossier.ts`, `src/server/dossiers/archetypes/partDDrugDossier.ts`, `src/server/dossiers/archetypes/placeDistrictDossier.ts`, `src/server/dossiers/archetypes/reportsToCongress.ts`, `src/server/dossiers/archetypes/ruleAgenda.ts`, `src/server/dossiers/archetypes/ruleDocuments.ts`, `src/server/dossiers/definedRecords/index.ts`, `src/server/dossiers/keyedReads.ts`, `src/server/graph/eoArchive.ts`, `src/server/insiderTrades.ts`, `src/server/manifestService.ts`, `src/server/publish/lookupJoins.ts`, `src/server/publish/rowRuns.ts`, `src/server/publish/siteFiles.ts` *(type)*
- **Imported by:** `scripts/check-page-weight.ts`, `src/server/publish/billPageFiles.test.ts`, `src/server/publish/lookupTables.test.ts`, `src/server/publish/recordLists.ts`, `src/server/publish/sitePages.ts`, `src/server/recordOpenings.test.ts`

### `src/server/publish/meetingVideos.test.ts`
- **Layer:** L5 server-domain · **Lines:** 106 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/server/dossiers/archetypes/meetingVideos.ts`, `src/server/publish/meetingVideos.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/publish/meetingVideos.ts`
- **Layer:** L5 server-domain · **Lines:** 162 · **Fan-out:** 13 · **Fan-in:** 2
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/dossiers/archetypes/meetingVideos.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/sameNameChoices.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/manifestService.ts`, `src/server/publish/siteFiles.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/hearingDate.ts`, `src/utils/siteData.ts`, `src/utils/videoSources.ts`
- **Imported by:** `src/server/publish/meetingVideos.test.ts`, `src/server/publish/sitePages.ts`

### `src/server/publish/nameAnswers.test.ts`
- **Layer:** L5 server-domain · **Lines:** 175 · **Fan-out:** 4 · **Fan-in:** 0
- **Imports (internal):** `src/server/graph/graphTypes.ts` *(type)*, `src/server/publish/nameAnswers.ts`, `src/types/nameLookup.ts` *(type)*, `src/utils/nameLookup.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/publish/nameAnswers.ts`
- **Layer:** L5 server-domain · **Lines:** 247 · **Fan-out:** 8 · **Fan-in:** 2
- **Imports (internal):** `src/config/nameLookup.ts`, `src/data/lawAcronyms.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/types/nameLookup.ts` *(type)*, `src/utils/agencyChanges.ts`, `src/utils/groupBy.ts`, `src/utils/nameLookup.ts`
- **Imported by:** `src/server/publish/nameAnswers.test.ts`, `src/server/publish/sitePages.ts`

### `src/server/publish/nonprofitJoins.test.ts`
- **Layer:** L5 server-domain · **Lines:** 49 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/server/publish/nonprofitJoins.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/publish/nonprofitJoins.ts`
- **Layer:** L5 server-domain · **Lines:** 186 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/dossiers/definedRecords/nonprofit.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/manifestService.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/publish/lookupJoins.ts`, `src/server/publish/nonprofitJoins.test.ts`

### `src/server/publish/publicLaws.ts`
- **Layer:** L5 server-domain · **Lines:** 25 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/manifestService.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/siteSearch.ts` *(type)*
- **Imported by:** `src/server/publish/sitePages.ts`, `src/utils/stateSearch.test.ts`

### `src/server/publish/recordLists.test.ts`
- **Layer:** L5 server-domain · **Lines:** 65 · **Fan-out:** 6 · **Fan-in:** 0
- **Imports (internal):** `src/server/core/lookupFiles.ts` *(type)*, `src/server/directory.ts`, `src/server/dossiers/definedRecords/index.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/publish/recordLists.ts`, `src/types/navigation.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/publish/recordLists.ts`
- **Layer:** L5 server-domain · **Lines:** 291 · **Fan-out:** 18 · **Fan-in:** 2
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/dossiers/archetypes/ruleDocuments.ts`, `src/server/dossiers/definedRecords/buildDefinedRecord.ts`, `src/server/dossiers/definedRecords/index.ts`, `src/server/dossiers/definedRecords/pageSpec.ts` *(type)*, `src/server/graph/graphTypes.ts` *(type)*, `src/server/insights/core/coreTypes.ts`, `src/server/manifestService.ts` *(type)*, `src/server/publish/lookupTables.ts`, `src/server/publish/searchNames.ts`, `src/server/reportedText.ts`, `src/types/navigation.ts`, `src/types/recordLists.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/districtParser.ts`, `src/utils/hearingDate.ts`, `src/utils/organizationNames.ts`
- **Imported by:** `src/server/publish/recordLists.test.ts`, `src/server/publish/sitePages.ts`

### `src/server/publish/rowRuns.ts`
- **Layer:** L5 server-domain · **Lines:** 32 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `src/server/core/lookupFiles.ts`, `src/server/core/parquetSlice.ts`, `src/server/core/rowRuns.ts`, `src/server/core/sourceBlocks.ts`, `src/server/manifestService.ts` *(type)*, `src/server/publish/siteFiles.ts` *(type)*
- **Imported by:** `src/server/publish/lookupTables.ts`

### `src/server/publish/searchNames.ts`
- **Layer:** L5 server-domain · **Lines:** 175 · **Fan-out:** 11 · **Fan-in:** 2
- **Imports (internal):** `src/data/countries.ts`, `src/data/recordDefinitions.ts`, `src/server/directory.ts`, `src/server/dossiers/exactEntityIds.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/utils/agencyChanges.ts`, `src/utils/federalAgencyMatching.ts`, `src/utils/groupBy.ts`, `src/utils/searchRanking.ts` *(type)*, `src/utils/siteSearch.ts` *(type)*
- **Imported by:** `src/server/publish/recordLists.ts`, `src/server/publish/sitePages.ts`

### `src/server/publish/siteFiles.ts`
- **Layer:** L5 server-domain · **Lines:** 85 · **Fan-out:** 0 · **Fan-in:** 12
- **Imports (internal):** *(none)*
- **Imports (external):** `node:fs`, `node:path`, `node:util`, `node:zlib`
- **Imported by:** `scripts/build-data.ts`, `src/server/publish/billPageFiles.test.ts`, `src/server/publish/companyLobbyingFiles.ts` *(type)*, `src/server/publish/directoryFiles.test.ts`, `src/server/publish/directoryFiles.ts` *(type)*, `src/server/publish/entityConnections.ts` *(type)*, `src/server/publish/entityShardResolver.test.ts`, `src/server/publish/lookupTables.ts` *(type)*, `src/server/publish/meetingVideos.ts` *(type)*, `src/server/publish/rowRuns.ts` *(type)*, `src/server/publish/sitePages.ts` *(type)*, `src/server/recordOpenings.test.ts`

### `src/server/publish/sitePages.ts`
- **Layer:** L5 server-domain · **Lines:** 257 · **Fan-out:** 39 · **Fan-in:** 1
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/data/dashboardCatalog.ts`, `src/data/sourceRegistry.ts`, `src/server/activity/feedService.ts`, `src/server/crsTopicService.ts`, `src/server/dossiers/archetypes/committeeActivity.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/dossiers/archetypes/memberDisclosures.ts`, `src/server/dossiers/archetypes/memberScorecards.ts`, `src/server/dossiers/archetypes/memberVotes.ts`, `src/server/dossiers/linkValidator.ts`, `src/server/explorers/explorerService.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphQueries.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/liveInsightsService.ts`, `src/server/manifestService.ts`, `src/server/openCommentPeriods.ts`, `src/server/precomputedTrailsService.ts`, `src/server/publish/companyLobbyingFiles.ts`, `src/server/publish/directoryFiles.ts`, `src/server/publish/entityConnections.ts`, `src/server/publish/lookupTables.ts`, `src/server/publish/meetingVideos.ts`, `src/server/publish/nameAnswers.ts`, `src/server/publish/publicLaws.ts`, `src/server/publish/recordLists.ts`, `src/server/publish/searchNames.ts`, `src/server/publish/siteFiles.ts` *(type)*, `src/server/publish/topicNames.ts`, `src/server/sources/sourceCoverageService.ts`, `src/server/topicDirectory.ts`, `src/utils/connectionFile.ts`, `src/utils/ddkBridge.ts`, `src/utils/explorerBlocks.ts`, `src/utils/explorerPages.ts`, `src/utils/siteData.ts`, `src/utils/siteSearch.ts`
- **Imported by:** `scripts/build-data.ts`

### `src/server/publish/topicNames.ts`
- **Layer:** L5 server-domain · **Lines:** 38 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/graph/recordDirectory.ts`, `src/server/manifestService.ts`, `src/server/topicDirectory.ts`, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/publish/billPageFiles.test.ts`, `src/server/publish/sitePages.ts`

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

### `src/server/recordOpenings.test.ts`
- **Layer:** L5 server-domain · **Lines:** 213 · **Fan-out:** 15 · **Fan-in:** 0
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/server/core/lookupFiles.ts`, `src/server/directory.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/manifestService.ts`, `src/server/publish/directoryFiles.ts`, `src/server/publish/lookupTables.ts`, `src/server/publish/siteFiles.ts`, `src/server/recordPages.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/csrGraphIndex.ts`, `src/utils/multiCatalogClient.ts`, `src/utils/recordPages.ts`, `src/utils/siteData.ts`
- **Imports (external):** `node:assert/strict`, `node:fs`, `node:os`, `node:path`, `node:test`, `node:zlib`
- **Imported by:** *(none)*

### `src/server/recordPages.ts`
- **Layer:** L5 server-domain · **Lines:** 35 · **Fan-out:** 8 · **Fan-in:** 4
- **Imports (internal):** `src/server/catalogPreviewService.ts`, `src/server/core/lookupFiles.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/registry.ts`, `src/server/graph/entityRelationships.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/utils/recordPages.ts` *(type)*
- **Imported by:** `scripts/checkSite.ts` *(dyn)*, `src/main.tsx` *(dyn)*, `src/server/publish/billPageFiles.test.ts`, `src/server/recordOpenings.test.ts`

### `src/server/reportedText.ts`
- **Layer:** L5 server-domain · **Lines:** 44 · **Fan-out:** 2 · **Fan-in:** 57
- **Imports (internal):** `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/courtCaseTypes.ts`, `src/server/dossiers/archetypes/companyInsiderTrades.ts`, `src/server/dossiers/archetypes/companyLobbying.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/courtCaseDossier.ts`, `src/server/dossiers/archetypes/federalAwardTotals.ts`, `src/server/dossiers/archetypes/federalJudgeDossier.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/archetypes/healthcareProviderDossier.ts`, `src/server/dossiers/archetypes/hearingVideoDossier.ts`, `src/server/dossiers/archetypes/hospitalResearchDossier.ts`, `src/server/dossiers/archetypes/judgeDisclosures.ts`, `src/server/dossiers/archetypes/justiceVotes.ts`, `src/server/dossiers/archetypes/memberCampaignMoney.ts`, `src/server/dossiers/archetypes/memberOfficeSpending.ts`, `src/server/dossiers/archetypes/nonprofit527Dossier.ts`, `src/server/dossiers/archetypes/pacCommitteeDossier.ts`, `src/server/dossiers/archetypes/partDDrugDossier.ts`, `src/server/dossiers/definedRecords/agencyLawsuit.ts`, `src/server/dossiers/definedRecords/buildDefinedRecord.ts`, `src/server/dossiers/definedRecords/grantOpportunity.ts`, `src/server/explorers/datasets/awardRecipients.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/explorers/datasets/budgetExplorer.ts`, `src/server/explorers/datasets/contractingAtlasExplorer.ts`, `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/explorers/datasets/execLegFrictionExplorer.ts`, `src/server/explorers/datasets/fecFaraEnforcementExplorer.ts`, `src/server/explorers/datasets/foreignFootprintExplorer.ts`, `src/server/explorers/datasets/gaoOversightExplorer.ts`, `src/server/explorers/datasets/healthcareExplorer.ts`, `src/server/explorers/datasets/hearingIntelligenceExplorer.ts`, `src/server/explorers/datasets/hospitalCostReports.ts`, `src/server/explorers/datasets/insiderTradesExplorer.ts`, `src/server/explorers/datasets/jfcCoalitionsExplorer.ts`, `src/server/explorers/datasets/judicialRecusalExplorer.ts`, `src/server/explorers/datasets/judiciaryPrecedentExplorer.ts`, `src/server/explorers/datasets/loperBrightRiskExplorer.ts`, `src/server/explorers/datasets/moneyInfluenceExplorer.ts`, `src/server/explorers/datasets/nonprofitGrantFlowExplorer.ts`, `src/server/explorers/datasets/officeSpendingExplorer.ts`, `src/server/explorers/datasets/ownershipInterlocksExplorer.ts`, `src/server/explorers/datasets/preFlaggedConflictsExplorer.ts`, `src/server/explorers/datasets/providerIntegrityExplorer.ts`, `src/server/explorers/datasets/revolvingDoorExplorer.ts`, `src/server/explorers/datasets/rulemakingExplorer.ts`, `src/server/explorers/datasets/scorecardsExplorer.ts`, `src/server/explorers/datasets/telecomIndependentExplorer.ts`, `src/server/explorers/datasets/threeBranchTradingExplorer.ts`, `src/server/explorers/explorerCore.test.ts`, `src/server/explorers/lifecycleExplorer.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/insiderTrades.ts`, `src/server/insights/extended/campaignFundraisers.ts`, `src/server/insights/extended/judiciaryPrecedent.ts`, `src/server/publish/recordLists.ts`, `src/server/secEnforcement.ts`

### `src/server/scorecardScores.ts`
- **Layer:** L5 server-domain · **Lines:** 28 · **Fan-out:** 1 · **Fan-in:** 3
- **Imports (internal):** `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dossiers/archetypes/memberScorecards.ts`, `src/server/dossiers/archetypes/peopleAndProviders.test.ts`, `src/server/explorers/datasets/scorecardsExplorer.ts`

### `src/server/secEnforcement.test.ts`
- **Layer:** L5 server-domain · **Lines:** 99 · **Fan-out:** 5 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/server/dossiers/archetypes/companyEnforcement.ts`, `src/server/explorers/datasets/secEnforcementExplorer.ts`, `src/server/insights/extended/secEnforcement.ts`, `src/server/secEnforcement.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/secEnforcement.ts`
- **Layer:** L5 server-domain · **Lines:** 170 · **Fan-out:** 3 · **Fan-in:** 4
- **Imports (internal):** `src/server/reportedText.ts`, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dossiers/archetypes/companyEnforcement.ts`, `src/server/explorers/datasets/secEnforcementExplorer.ts`, `src/server/insights/extended/secEnforcement.ts`, `src/server/secEnforcement.test.ts`

### `src/server/sources/catalogPublication.ts`
- **Layer:** L5 server-domain · **Lines:** 74 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/server/manifestService.ts` *(type)*, `src/utils/ddkFetch.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `src/server/sources/sourceCoverage.test.ts`, `src/server/sources/sourceCoverageService.ts`

### `src/server/sources/sourceCoverage.test.ts`
- **Layer:** L5 server-domain · **Lines:** 187 · **Fan-out:** 7 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardCatalog.ts`, `src/data/sourceRegistry.ts`, `src/server/core/parquetSlice.ts` *(type)*, `src/server/sources/catalogPublication.ts`, `src/server/sources/sourceCoverageService.ts`, `src/server/sources/yearTally.ts`, `src/utils/sourceTableNames.ts`
- **Imports (external):** `node:assert/strict`, `node:fs`, `node:test`
- **Imported by:** *(none)*

### `src/server/sources/sourceCoverageService.ts`
- **Layer:** L5 server-domain · **Lines:** 178 · **Fan-out:** 7 · **Fan-in:** 2
- **Imports (internal):** `src/data/sourceRegistry.ts`, `src/server/logger.ts`, `src/server/manifestService.ts`, `src/server/sources/catalogPublication.ts`, `src/server/sources/yearTally.ts`, `src/types/sources.ts` *(type)*, `src/utils/ttlCache.ts`
- **Imported by:** `src/server/publish/sitePages.ts`, `src/server/sources/sourceCoverage.test.ts`

### `src/server/sources/yearTally.ts`
- **Layer:** L5 server-domain · **Lines:** 156 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/types/sources.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imports (external):** `hyparquet`, `hyparquet-compressors`
- **Imported by:** `src/server/sources/sourceCoverage.test.ts`, `src/server/sources/sourceCoverageService.ts`

### `src/server/sponsorNames.ts`
- **Layer:** L5 server-domain · **Lines:** 17 · **Fan-out:** 0 · **Fan-in:** 5
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/crsTopicQuestions.ts`, `src/server/crsTopics.test.ts`, `src/server/crsTopicTables.ts`, `src/server/dossiers/definedRecords/amendment.ts`, `src/server/topicBriefing.ts`

### `src/server/staleFallback.test.ts`
- **Layer:** L5 server-domain · **Lines:** 94 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/server/graph/staleFallback.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/tableFilterNames.ts`
- **Layer:** L5 server-domain · **Lines:** 35 · **Fan-out:** 2 · **Fan-in:** 10
- **Imports (internal):** `src/server/insights/core/coreTypes.ts`, `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/explorers/datasets/gaoOversightExplorer.ts`, `src/server/explorers/datasets/moneyInfluenceExplorer.ts`, `src/server/explorers/datasets/ownershipInterlocksExplorer.ts`, `src/server/explorers/explorerCore.ts`, `src/server/insights/core/moneyInsight.ts`, `src/server/insights/expanded/corporateShadowExpandedInsight.ts`, `src/server/insights/expanded/hearingIntelligenceExpandedInsight.ts`, `src/server/insights/expanded/ownershipInterlocksExpandedInsight.ts`, `src/server/insights/expanded/preFlaggedConflictsExpandedInsight.ts`, `src/server/insights/extended/gaoOversight.ts`

### `src/server/topicBills.ts`
- **Layer:** L5 server-domain · **Lines:** 75 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `src/server/crsTopicData.ts` *(type)*, `src/server/topicDirectory.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/topicBriefing.ts`, `src/server/topicEvidence.test.ts`

### `src/server/topicBriefing.ts`
- **Layer:** L5 server-domain · **Lines:** 374 · **Fan-out:** 18 · **Fan-in:** 2
- **Imports (internal):** `src/data/dashboardCatalog.ts`, `src/server/crsTopicCrosswalk.ts`, `src/server/crsTopicData.ts` *(type)*, `src/server/crsTopicEvidence.ts` *(type)*, `src/server/crsTopicQuestions.ts`, `src/server/crsTopicSummary.ts`, `src/server/crsTopicTables.ts`, `src/server/explorers/explorerService.ts`, `src/server/sponsorNames.ts`, `src/server/topicBills.ts`, `src/server/topicDirectory.ts`, `src/server/topicStages.ts`, `src/server/topicSubjects.ts`, `src/types/entities.ts` *(type)*, `src/utils/destinationModel.ts`, `src/utils/districtParser.ts`, `src/utils/recordDates.ts`, `src/utils/topicSlug.ts`
- **Imported by:** `src/server/crsTopicService.ts`, `src/server/topicEvidence.test.ts`

### `src/server/topicDirectory.ts`
- **Layer:** L5 server-domain · **Lines:** 226 · **Fan-out:** 5 · **Fan-in:** 9
- **Imports (internal):** `src/server/crsTopicCrosswalk.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/topicSubjects.ts`, `src/types/graph.ts` *(type)*, `src/utils/topicSlug.ts`
- **Imported by:** `src/server/crsTopicService.ts`, `src/server/dossiers/linkValidator.test.ts`, `src/server/graph/graphStore.ts`, `src/server/publish/billPageFiles.test.ts`, `src/server/publish/sitePages.ts`, `src/server/publish/topicNames.ts`, `src/server/topicBills.ts` *(type)*, `src/server/topicBriefing.ts`, `src/server/topicEvidence.test.ts`

### `src/server/topicEvidence.test.ts`
- **Layer:** L5 server-domain · **Lines:** 215 · **Fan-out:** 9 · **Fan-in:** 0
- **Imports (internal):** `src/server/crsTopicData.ts`, `src/server/crsTopicSummary.ts`, `src/server/topicBills.ts`, `src/server/topicBriefing.ts`, `src/server/topicDirectory.ts`, `src/server/topicReports.ts`, `src/server/topicRules.ts`, `src/server/topicSubjects.ts`, `src/types/graph.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/topicReports.ts`
- **Layer:** L5 server-domain · **Lines:** 113 · **Fan-out:** 5 · **Fan-in:** 3
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/manifestService.ts` *(type)*, `src/server/topicRules.ts`, `src/utils/civicPrimitives.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `src/server/crsTopicEvidence.ts`, `src/server/crsTopicTables.ts` *(type)*, `src/server/topicEvidence.test.ts`

### `src/server/topicRules.ts`
- **Layer:** L5 server-domain · **Lines:** 262 · **Fan-out:** 4 · **Fan-in:** 14
- **Imports (internal):** `src/server/core/parquetSlice.ts`, `src/server/manifestService.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `src/server/crsTopicEvidence.ts`, `src/server/crsTopics.test.ts` *(type)*, `src/server/crsTopicTables.ts`, `src/server/dossiers/archetypes/ruleDocuments.ts`, `src/server/dossiers/definedRecords/agencyLawsuit.ts`, `src/server/dossiers/definedRecords/gaoDecision.ts`, `src/server/dossiers/definedRecords/gaoReport.ts`, `src/server/dossiers/definedRecords/grantOpportunity.ts`, `src/server/dossiers/definedRecords/sanction.ts`, `src/server/dossiers/definedRecords/usCodeSection.ts`, `src/server/openCommentPeriods.ts`, `src/server/publish/lookupJoins.ts`, `src/server/topicEvidence.test.ts`, `src/server/topicReports.ts`

### `src/server/topics.ts`
- **Layer:** L5 server-domain · **Lines:** 113 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/types/entities.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*
- **Imported by:** `src/server/discovery.test.ts`, `src/server/dossiers/archetypes/atlasConceptDossier.ts`

### `src/server/topicStages.test.ts`
- **Layer:** L5 server-domain · **Lines:** 53 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/server/topicStages.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/server/topicStages.ts`
- **Layer:** L5 server-domain · **Lines:** 99 · **Fan-out:** 3 · **Fan-in:** 5
- **Imports (internal):** `src/server/dossiers/rollCallVotes.ts`, `src/utils/civicPrimitives.ts`, `src/utils/congressCalendar.ts`
- **Imported by:** `src/server/crsTopicData.ts`, `src/server/crsTopicTables.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/topicBriefing.ts`, `src/server/topicStages.test.ts`

### `src/server/topicSubjects.ts`
- **Layer:** L5 server-domain · **Lines:** 271 · **Fan-out:** 0 · **Fan-in:** 5
- **Imports (internal):** *(none)*
- **Imported by:** `scripts/dataTruthCases.ts`, `src/server/crsTopicEvidence.ts` *(type)*, `src/server/topicBriefing.ts`, `src/server/topicDirectory.ts`, `src/server/topicEvidence.test.ts`

### `src/test/domSetup.ts`
- **Layer:** L7 test-helper · **Lines:** 168 · **Fan-out:** 2 · **Fan-in:** 45
- **Imports (internal):** `src/test/servedParts.ts`, `src/utils/siteData.ts`
- **Imports (external):** `happy-dom`
- **Imported by:** `src/components/ActivityRow.test.tsx`, `src/components/ai/AskAiButton.test.tsx`, `src/components/App.test.tsx`, `src/components/archetype/AgencyHistorySection.test.tsx`, `src/components/archetype/buildRecordCharts.test.tsx`, `src/components/archetype/MoreConnectionsSection.test.tsx`, `src/components/archetype/profileSections.test.tsx`, `src/components/archetype/recordVideos.test.tsx`, `src/components/blocks/charts/honestCharts.test.tsx`, `src/components/blocks/eo/eoSections.test.tsx`, `src/components/blocks/table/dashboardTables.test.tsx`, `src/components/blocks/tracer/tracer.test.tsx`, `src/components/DdkEtlDrawer.test.tsx`, `src/components/drawer/drawerPanels.test.tsx`, `src/components/entities/PowerDiffView.test.tsx`, `src/components/entities/RecordEvidence.test.tsx`, `src/components/entities/SixDegreesView.test.tsx`, `src/components/home/homeSections.test.tsx`, `src/components/LiveArchetypeView.test.tsx`, `src/components/pageParts.test.tsx`, `src/components/recordOpening.test.tsx`, `src/components/records/RecordTypeView.test.tsx`, `src/components/search/NameAnswerCard.test.tsx`, `src/components/search/SearchDashboardsSection.test.tsx`, `src/components/search/SearchDirectoryMatchesSection.test.tsx`, `src/components/SearchBar.test.tsx`, `src/components/SearchResultsView.test.tsx`, `src/components/ShareButton.test.tsx`, `src/components/sources/sourcePages.test.tsx`, `src/components/TopicLensView.test.tsx`, `src/components/ui/AsyncState.test.tsx`, `src/components/ui/ChartFrame.test.tsx`, `src/components/ui/CopyButton.test.tsx`, `src/components/ui/ExternalLink.test.tsx`, `src/components/ui/LoadingState.test.tsx`, `src/components/ui/PageContents.test.tsx`, `src/components/ui/ShowMore.test.tsx`, `src/components/ui/StatGrid.test.tsx`, `src/components/ui/TermDef.test.tsx`, `src/hooks/domSetup.test.ts`, `src/hooks/useCivicRouter.test.tsx`, `src/hooks/useConnectionTracer.test.tsx`, `src/hooks/useDdkDrawerState.test.tsx`, `src/hooks/useLiveExplorer.test.tsx`, `src/hooks/useUrlWidgetParams.test.tsx`

### `src/test/rankSearchFixtures.ts`
- **Layer:** L7 test-helper · **Lines:** 32 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `src/types/entities.ts` *(type)*, `src/utils/searchQuery.ts`, `src/utils/searchRanking.ts`
- **Imported by:** `src/utils/searchIntelligence.grouping.test.ts`, `src/utils/searchIntelligence.test.ts`

### `src/test/searchAnswer.ts`
- **Layer:** L7 test-helper · **Lines:** 9 · **Fan-out:** 1 · **Fan-in:** 3
- **Imports (internal):** `src/types/entities.ts` *(type)*
- **Imported by:** `src/components/SearchBar.test.tsx`, `src/components/SearchResultsView.test.tsx`, `src/hooks/searchRequests.test.ts`

### `src/test/servedParts.ts`
- **Layer:** L7 test-helper · **Lines:** 34 · **Fan-out:** 5 · **Fan-in:** 1
- **Imports (internal):** `src/types/graph.ts` *(type)*, `src/utils/api.ts`, `src/utils/multiCatalogClient.ts`, `src/utils/recordPages.ts`, `src/utils/siteData.ts`
- **Imported by:** `src/test/domSetup.ts`

### `src/types/agencyHistory.ts`
- **Layer:** L1 types · **Lines:** 24 · **Fan-out:** 0 · **Fan-in:** 3
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/archetype/AgencyHistorySection.tsx` *(type)*, `src/types/entities.ts` *(type)*, `src/utils/agencyChanges.ts` *(type)*

### `src/types/askAi.ts`
- **Layer:** L1 types · **Lines:** 12 · **Fan-out:** 0 · **Fan-in:** 7
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/ai/AskAiButton.tsx` *(type)*, `src/components/ai/AskAiDialog.tsx` *(type)*, `src/components/ai/AskAiPrompt.tsx` *(type)*, `src/components/ai/AskAiQuestions.tsx` *(type)*, `src/components/ui/NextQuestions.tsx` *(type)*, `src/utils/aiQuestions.ts` *(type)*, `src/utils/commentQuestions.ts` *(type)*

### `src/types/catalog.ts`
- **Layer:** L1 types · **Lines:** 220 · **Fan-out:** 1 · **Fan-in:** 30
- **Imports (internal):** `src/types/navigation.ts` *(type)*
- **Imported by:** `scripts/check-schemas.ts` *(type)*, `src/App.tsx` *(type)*, `src/components/AboutView.tsx` *(type)*, `src/components/blocks/CatalogTablesBlock.tsx` *(type)*, `src/components/DashboardsIndexView.tsx` *(type)*, `src/components/DdkEtlDrawer.tsx` *(type)*, `src/components/drawer/DrawerCatalogLinksBar.tsx` *(type)*, `src/components/drawer/DrawerOutputPanel.tsx` *(type)*, `src/components/drawer/DrawerTablesAndJoinsPanel.tsx` *(type)*, `src/components/drawer/DrawerTrailsPanel.tsx` *(type)*, `src/components/home/HomeCatalogAccessStrip.tsx` *(type)*, `src/components/InsightDashboardView.tsx` *(type)*, `src/components/SearchHomeView.tsx` *(type)*, `src/hooks/useCivicAppBootstrap.ts` *(type)*, `src/hooks/useDdkDrawerState.test.tsx` *(type)*, `src/hooks/useDdkDrawerState.ts` *(type)*, `src/server/catalogPreviewService.ts` *(type)*, `src/server/graph/graphIndexBuilders.ts` *(type)*, `src/server/graph/graphStore.ts` *(type)*, `src/server/graph/graphTypes.ts` *(type)*, `src/server/precomputedTrailsService.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/utils/ddkBridge.ts` *(type)*, `src/utils/drawerSnippetBuilder.test.ts` *(type)*, `src/utils/drawerSnippetBuilder.ts` *(type)*, `src/utils/federationGraph.ts` *(type)*, `src/utils/multiCatalogClient.ts` *(type)*, `src/utils/precomputedTrails.test.ts` *(type)*, `src/utils/precomputedTrails.ts` *(type)*, `src/utils/recordPages.ts` *(type)*

### `src/types/coverage.ts`
- **Layer:** L1 types · **Lines:** 51 · **Fan-out:** 0 · **Fan-in:** 39
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/ui/StatTile.tsx` *(type)*, `src/server/core/lookupFiles.ts` *(type)*, `src/server/core/parquetSlice.ts` *(type)*, `src/server/core/rowRuns.ts` *(type)*, `src/server/dossiers/archetypes/billCosponsors.ts` *(type)*, `src/server/dossiers/archetypes/billDiffDossier.ts` *(type)*, `src/server/dossiers/archetypes/billReviews.ts` *(type)*, `src/server/dossiers/archetypes/billSourceReads.ts` *(type)*, `src/server/dossiers/archetypes/billTextVersions.ts` *(type)*, `src/server/dossiers/archetypes/billVotes.ts` *(type)*, `src/server/dossiers/archetypes/companyEnforcement.ts` *(type)*, `src/server/dossiers/archetypes/companyInsiderTrades.ts` *(type)*, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts` *(type)*, `src/server/dossiers/archetypes/courtCaseDossier.ts` *(type)*, `src/server/dossiers/archetypes/fecProfiles.ts` *(type)*, `src/server/dossiers/archetypes/federalAwardTotals.ts` *(type)*, `src/server/dossiers/archetypes/federalJudgeDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalRuleDossier.ts` *(type)*, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts` *(type)*, `src/server/dossiers/archetypes/healthcareProviderDossier.ts` *(type)*, `src/server/dossiers/archetypes/hearingVideoDossier.ts` *(type)*, `src/server/dossiers/archetypes/hospitalResearchDossier.ts` *(type)*, `src/server/dossiers/archetypes/judgeDisclosures.ts` *(type)*, `src/server/dossiers/archetypes/justiceVotes.ts` *(type)*, `src/server/dossiers/archetypes/memberCampaignMoney.ts` *(type)*, `src/server/dossiers/archetypes/memberOfCongressDossier.ts` *(type)*, `src/server/dossiers/archetypes/memberScorecards.ts` *(type)*, `src/server/dossiers/archetypes/nonprofit527Dossier.ts` *(type)*, `src/server/dossiers/archetypes/pacCommitteeDossier.ts` *(type)*, `src/server/dossiers/archetypes/partDDrugDossier.ts` *(type)*, `src/server/dossiers/archetypes/placeDistrictDossier.ts` *(type)*, `src/server/dossiers/archetypes/ruleAgenda.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts` *(type)*, `src/server/dossiers/keyedReads.ts` *(type)*, `src/server/dossiers/reportedValues.ts` *(type)*, `src/server/insights/extended/extendedHelpers.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/coverageDisplay.ts` *(type)*

### `src/types/entities.ts`
- **Layer:** L1 types · **Lines:** 611 · **Fan-out:** 8 · **Fan-in:** 272
- **Imports (internal):** `src/types/agencyHistory.ts` *(type)*, `src/types/catalog.ts` *(type)*, `src/types/coverage.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/types/nameLookup.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/recordEvidence.ts` *(type)*, `src/types/visualizations.ts` *(type)*
- **Imported by:** `scripts/build-share-pages.ts` *(type)*, `scripts/check-coverage.ts` *(type)*, `scripts/check-data.ts` *(type)*, `scripts/check-ia.ts` *(type)*, `scripts/check-search.ts` *(type)*, `scripts/checkIaPart3.ts` *(type)*, `scripts/liveGates.test.ts` *(type)*, `scripts/readerSweeps.ts` *(type)*, `scripts/truthCase.ts` *(type)*, `scripts/valueSweeps.ts` *(type)*, `src/App.tsx` *(type)*, `src/components/ActivityPageView.tsx` *(type)*, `src/components/ActivityRow.test.tsx` *(type)*, `src/components/ActivityRow.tsx` *(type)*, `src/components/AppMainRouter.tsx` *(type)*, `src/components/archetype/buildRecordCharts.test.tsx` *(type)*, `src/components/archetype/buildRecordCharts.ts` *(type)*, `src/components/archetype/DossierEmptyNotice.tsx` *(type)*, `src/components/archetype/DossierHeader.tsx` *(type)*, `src/components/archetype/DossierLead.tsx` *(type)*, `src/components/archetype/DossierLineageAndPaths.tsx` *(type)*, `src/components/archetype/DossierRelationshipsSection.tsx` *(type)*, `src/components/archetype/DossierSources.tsx` *(type)*, `src/components/archetype/DossierStatsStrip.tsx` *(type)*, `src/components/archetype/MemberVotesSection.tsx` *(type)*, `src/components/archetype/profileSections.test.tsx` *(type)*, `src/components/archetype/RecordPassageSection.tsx` *(type)*, `src/components/archetype/recordVideos.test.tsx` *(type)*, `src/components/archetype/RecordVideosSection.tsx` *(type)*, `src/components/blocks/eo/EoDocumentBodySection.tsx` *(type)*, `src/components/blocks/eo/EoReferencesSection.tsx` *(type)*, `src/components/blocks/eo/eoSections.test.tsx` *(type)*, `src/components/blocks/ExecutiveOrderDocumentBlock.tsx` *(type)*, `src/components/blocks/explorer/ExplorerFilterBar.tsx` *(type)*, `src/components/blocks/table/dashboardTables.test.tsx` *(type)*, `src/components/blocks/UnifiedLiveExplorerBlock.tsx` *(type)*, `src/components/entities/ActivityRadar.tsx` *(type)*, `src/components/entities/ProviderOwnershipTree.tsx` *(type)*, `src/components/entities/RecordEvidence.test.tsx` *(type)*, `src/components/GlossaryView.tsx` *(type)*, `src/components/home/HomeDashboardCard.tsx` *(type)*, `src/components/home/HomeDashboardsSection.tsx` *(type)*, `src/components/home/HomeHeroSection.tsx` *(type)*, `src/components/home/homeSections.test.tsx` *(type)*, `src/components/home/HomeTopicsSection.tsx` *(type)*, `src/components/InsightDashboardView.tsx` *(type)*, `src/components/LiveArchetypeView.test.tsx` *(type)*, `src/components/LiveArchetypeView.tsx` *(type)*, `src/components/NotFoundView.tsx` *(type)*, `src/components/pageParts.test.tsx` *(type)*, `src/components/PageToolbar.tsx` *(type)*, `src/components/recordOpening.test.tsx` *(type)*, `src/components/report/ReportView.tsx` *(type)*, `src/components/search/SearchDashboardsSection.tsx` *(type)*, `src/components/search/SearchDirectoryMatchesSection.test.tsx` *(type)*, `src/components/search/SearchDirectoryMatchesSection.tsx` *(type)*, `src/components/SearchBar.test.tsx` *(type)*, `src/components/SearchBar.tsx` *(type)*, `src/components/SearchHomeView.tsx` *(type)*, `src/components/SearchResultsView.test.tsx` *(type)*, `src/components/SearchResultsView.tsx` *(type)*, `src/components/sources/SourceDetailView.tsx` *(type)*, `src/components/sources/SourcesIndexView.tsx` *(type)*, `src/components/topic/TopicSections.tsx` *(type)*, `src/components/TopicLensView.test.tsx` *(type)*, `src/components/TopicLensView.tsx` *(type)*, `src/components/TopicsIndexView.tsx` *(type)*, `src/components/ui/CardInsight.tsx` *(type)*, `src/components/ui/NextQuestions.tsx` *(type)*, `src/components/ui/ShowMore.test.tsx` *(type)*, `src/data/dashboardDirectory.ts` *(type)*, `src/hooks/routeLabels.ts` *(type)*, `src/hooks/searchRequests.ts` *(type)*, `src/hooks/useArchetypeDossier.ts` *(type)*, `src/hooks/useCivicAppBootstrap.ts` *(type)*, `src/hooks/useCivicRouter.test.tsx` *(type)*, `src/hooks/useCivicRouter.ts` *(type)*, `src/hooks/useLiveExplorer.test.tsx` *(type)*, `src/hooks/useLiveExplorer.ts` *(type)*, `src/hooks/useSearchBarState.ts` *(type)*, `src/hooks/useSearchResults.ts` *(type)*, `src/hooks/useTopicBriefing.ts` *(type)*, `src/server/activity/activityHelpers.ts` *(type)*, `src/server/activity/activityTransforms.test.ts` *(type)*, `src/server/activity/feedAssembly.ts` *(type)*, `src/server/activity/feedService.ts` *(type)*, `src/server/activity/streams/committeeReportsStream.ts` *(type)*, `src/server/activity/streams/courtDocketsStream.ts` *(type)*, `src/server/activity/streams/crsReportsStream.ts` *(type)*, `src/server/activity/streams/executiveOrdersStream.ts` *(type)*, `src/server/activity/streams/faraPrincipalsStream.ts` *(type)*, `src/server/activity/streams/fccStream.ts` *(type)*, `src/server/activity/streams/gaoRecommendationsStream.ts` *(type)*, `src/server/activity/streams/newLawsStream.ts` *(type)*, `src/server/activity/streams/oiraStream.ts` *(type)*, `src/server/activity/streams/policyStatementsStream.ts` *(type)*, `src/server/activity/streams/rollCallVotesStream.ts` *(type)*, `src/server/activity/streams/scdbCasesStream.ts` *(type)*, `src/server/activity/streams/senateDisclosuresStream.ts` *(type)*, `src/server/chartTableFilters.test.ts` *(type)*, `src/server/crsTopicQuestions.ts` *(type)*, `src/server/crsTopics.test.ts` *(type)*, `src/server/crsTopicService.ts` *(type)*, `src/server/crsTopicSummary.ts` *(type)*, `src/server/crsTopicTables.ts` *(type)*, `src/server/dashboardSources.ts` *(type)*, `src/server/dossiers/archetypes/agencyPage.ts` *(type)*, `src/server/dossiers/archetypes/atlasConceptDossier.ts` *(type)*, `src/server/dossiers/archetypes/billDiffDossier.ts` *(type)*, `src/server/dossiers/archetypes/committeeActivity.ts` *(type)*, `src/server/dossiers/archetypes/courtCaseDossier.ts` *(type)*, `src/server/dossiers/archetypes/entityGraphDossier.ts` *(type)*, `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts` *(type)*, `src/server/dossiers/archetypes/entityGraphNarrative.ts` *(type)*, `src/server/dossiers/archetypes/entityPages.test.ts` *(type)*, `src/server/dossiers/archetypes/executiveOrderDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalAgencyDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalAgencyMatching.ts` *(type)*, `src/server/dossiers/archetypes/federalAgencyTables.ts` *(type)*, `src/server/dossiers/archetypes/federalJudgeDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalRuleDossier.ts` *(type)*, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts` *(type)*, `src/server/dossiers/archetypes/healthcareProviderDossier.ts` *(type)*, `src/server/dossiers/archetypes/hearingVideoDossier.ts` *(type)*, `src/server/dossiers/archetypes/hospitalResearchDossier.ts` *(type)*, `src/server/dossiers/archetypes/judgeCareer.test.ts` *(type)*, `src/server/dossiers/archetypes/judgeCareer.ts` *(type)*, `src/server/dossiers/archetypes/meetingVideos.ts` *(type)*, `src/server/dossiers/archetypes/memberDirectory.ts` *(type)*, `src/server/dossiers/archetypes/memberOfCongressDossier.ts` *(type)*, `src/server/dossiers/archetypes/memberOfficeSpending.ts` *(type)*, `src/server/dossiers/archetypes/memberVotes.ts` *(type)*, `src/server/dossiers/archetypes/nonprofit527Dossier.ts` *(type)*, `src/server/dossiers/archetypes/pacCommitteeDossier.ts` *(type)*, `src/server/dossiers/archetypes/partDDrugDossier.ts` *(type)*, `src/server/dossiers/archetypes/placeDistrictDossier.ts` *(type)*, `src/server/dossiers/archetypes/popularActDossier.ts` *(type)*, `src/server/dossiers/archetypes/ruleAgenda.ts` *(type)*, `src/server/dossiers/archetypes/ruleDocuments.ts` *(type)*, `src/server/dossiers/batch1Dossiers.test.ts` *(type)*, `src/server/dossiers/definedRecords/buildDefinedRecord.ts` *(type)*, `src/server/dossiers/definedRecords/definedRecords.test.ts` *(type)*, `src/server/dossiers/definedRecords/pageSpec.ts` *(type)*, `src/server/dossiers/definedRecords/passages.ts` *(type)*, `src/server/dossiers/dossierContext.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts` *(type)*, `src/server/dossiers/linkValidator.test.ts` *(type)*, `src/server/dossiers/linkValidator.ts` *(type)*, `src/server/dossiers/registry.ts` *(type)*, `src/server/dossiers/sameNameChoices.ts` *(type)*, `src/server/explorers/canonicalExplorerRegistry.ts` *(type)*, `src/server/explorers/datasets/budgetExplorer.ts` *(type)*, `src/server/explorers/datasets/congressBillsExplorer.ts` *(type)*, `src/server/explorers/datasets/contractingAtlasExplorer.ts` *(type)*, `src/server/explorers/datasets/corporateDistressExplorer.ts` *(type)*, `src/server/explorers/datasets/execLegFrictionExplorer.ts` *(type)*, `src/server/explorers/datasets/explorerDatasetHelpers.ts` *(type)*, `src/server/explorers/datasets/fecFaraEnforcementExplorer.ts` *(type)*, `src/server/explorers/datasets/foreignFootprintExplorer.ts` *(type)*, `src/server/explorers/datasets/healthcareExplorer.ts` *(type)*, `src/server/explorers/datasets/insiderTradesExplorer.ts` *(type)*, `src/server/explorers/datasets/judicialRecusalExplorer.ts` *(type)*, `src/server/explorers/datasets/judiciaryPrecedentExplorer.ts` *(type)*, `src/server/explorers/datasets/moneyInfluenceExplorer.ts` *(type)*, `src/server/explorers/datasets/nonprofitGrantFlowExplorer.ts` *(type)*, `src/server/explorers/datasets/officeSpendingExplorer.ts` *(type)*, `src/server/explorers/datasets/preFlaggedConflictsExplorer.ts` *(type)*, `src/server/explorers/datasets/providerIntegrityExplorer.ts` *(type)*, `src/server/explorers/datasets/revolvingDoorExplorer.ts` *(type)*, `src/server/explorers/datasets/rulemakingExplorer.ts` *(type)*, `src/server/explorers/datasets/threeBranchTradingExplorer.ts` *(type)*, `src/server/explorers/explorerCore.ts` *(type)*, `src/server/explorers/explorerService.ts` *(type)*, `src/server/graph/agencyDescriptions.ts` *(type)*, `src/server/graph/graphIndexBuilders.ts` *(type)*, `src/server/insights/core/budgetInsight.ts` *(type)*, `src/server/insights/core/coreTransforms.test.ts` *(type)*, `src/server/insights/core/coreTypes.ts` *(type)*, `src/server/insights/core/healthcareInsight.ts` *(type)*, `src/server/insights/core/moneyInsight.ts` *(type)*, `src/server/insights/core/moneyTables.ts` *(type)*, `src/server/insights/core/outsideSpending.ts` *(type)*, `src/server/insights/core/revolvingDoorInsight.ts` *(type)*, `src/server/insights/core/rulemakingInsight.ts` *(type)*, `src/server/insights/core/scorecardsInsight.ts` *(type)*, `src/server/insights/expanded/agencyLineageExpandedInsight.ts` *(type)*, `src/server/insights/expanded/catalogIntegrityExpandedInsight.ts` *(type)*, `src/server/insights/expanded/corporateShadowExpandedInsight.ts` *(type)*, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/server/insights/expanded/expandedTransforms.test.ts` *(type)*, `src/server/insights/expanded/hearingIntelligenceExpandedInsight.ts` *(type)*, `src/server/insights/expanded/jfcCoalitionsExpandedInsight.ts` *(type)*, `src/server/insights/expanded/ownershipInterlocksExpandedInsight.ts` *(type)*, `src/server/insights/expanded/popularActChurnExpandedInsight.ts` *(type)*, `src/server/insights/expanded/preFlaggedConflictsExpandedInsight.ts` *(type)*, `src/server/insights/expanded/registry.ts` *(type)*, `src/server/insights/expanded/topicAtlasExpandedInsight.ts` *(type)*, `src/server/insights/extended/awardRecipients.ts` *(type)*, `src/server/insights/extended/billDiffs.ts` *(type)*, `src/server/insights/extended/campaignFundraisers.ts` *(type)*, `src/server/insights/extended/contractingAtlas.ts` *(type)*, `src/server/insights/extended/corporateDistress.ts` *(type)*, `src/server/insights/extended/disclosureAndCourtTransforms.test.ts` *(type)*, `src/server/insights/extended/execLegFriction.ts` *(type)*, `src/server/insights/extended/extendedHelpers.ts` *(type)*, `src/server/insights/extended/extendedTransforms.test.ts` *(type)*, `src/server/insights/extended/fecFaraEnforcement.ts` *(type)*, `src/server/insights/extended/foreignFootprint.ts` *(type)*, `src/server/insights/extended/gaoOversight.ts` *(type)*, `src/server/insights/extended/judicialRecusal.ts` *(type)*, `src/server/insights/extended/judiciaryPrecedent.ts` *(type)*, `src/server/insights/extended/loperBrightRisk.ts` *(type)*, `src/server/insights/extended/nonprofitGrantFlow.ts` *(type)*, `src/server/insights/extended/officeSpending.ts` *(type)*, `src/server/insights/extended/providerIntegrity.ts` *(type)*, `src/server/insights/extended/registry.ts` *(type)*, `src/server/insights/extended/secEnforcement.ts` *(type)*, `src/server/insights/extended/telecomIndependent.ts` *(type)*, `src/server/insights/extended/threeBranchTrading.ts` *(type)*, `src/server/insights/insightStats.ts` *(type)*, `src/server/insights/mergedInsights.sources.test.ts` *(type)*, `src/server/insights/mergedInsights.test.ts` *(type)*, `src/server/insights/mergedInsights.ts` *(type)*, `src/server/liveInsightsService.test.ts` *(type)*, `src/server/liveInsightsService.ts` *(type)*, `src/server/precomputedTrailsService.ts` *(type)*, `src/server/publish/billPageFiles.test.ts` *(type)*, `src/server/publish/meetingVideos.ts` *(type)*, `src/server/recordOpenings.test.ts` *(type)*, `src/server/topicBriefing.ts` *(type)*, `src/server/topics.ts` *(type)*, `src/test/rankSearchFixtures.ts` *(type)*, `src/test/searchAnswer.ts` *(type)*, `src/utils/aiQuestions.test.ts` *(type)*, `src/utils/aiQuestions.ts` *(type)*, `src/utils/atAGlanceSummary.test.ts` *(type)*, `src/utils/billExplorer.ts` *(type)*, `src/utils/commentQuestions.ts` *(type)*, `src/utils/dashboardNextQuestions.ts` *(type)*, `src/utils/dashboardUx.test.ts` *(type)*, `src/utils/ddkBridge.ts` *(type)*, `src/utils/ddkSearchEngine.test.ts` *(type)*, `src/utils/ddkSearchEngine.ts` *(type)*, `src/utils/dossierAppearsIn.test.ts` *(type)*, `src/utils/dossierAppearsIn.ts` *(type)*, `src/utils/dossierFacts.ts` *(type)*, `src/utils/downloadFile.ts` *(type)*, `src/utils/executiveOrderAnnex.ts` *(type)*, `src/utils/executiveOrderParser.ts` *(type)*, `src/utils/executiveOrderReferences.ts` *(type)*, `src/utils/explorerPages.ts` *(type)*, `src/utils/homepageFormatting.ts` *(type)*, `src/utils/liveInsightsClient.ts` *(type)*, `src/utils/multiCatalogClient.ts` *(type)*, `src/utils/nextQuestions.coverage.test.ts` *(type)*, `src/utils/officialRecordLinks.ts` *(type)*, `src/utils/pageNextQuestions.test.ts` *(type)*, `src/utils/pageNextQuestions.ts` *(type)*, `src/utils/precomputedTrails.test.ts` *(type)*, `src/utils/precomputedTrails.ts` *(type)*, `src/utils/profileAtAGlance.leads.test.ts` *(type)*, `src/utils/profileAtAGlance.organizations.test.ts` *(type)*, `src/utils/profileAtAGlance.ts` *(type)*, `src/utils/profileCopy.test.ts` *(type)*, `src/utils/recordNextQuestions.ts` *(type)*, `src/utils/recordPages.ts` *(type)*, `src/utils/searchIntelligence.grouping.test.ts` *(type)*, `src/utils/searchMatching.ts` *(type)*, `src/utils/searchRanking.ts` *(type)*, `src/utils/sisterLinks.ts` *(type)*, `src/utils/sitePages.ts` *(type)*, `src/utils/siteSearch.ts` *(type)*

### `src/types/glossary.ts`
- **Layer:** L1 types · **Lines:** 18 · **Fan-out:** 0 · **Fan-in:** 6
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/GlossaryView.tsx` *(type)*, `src/data/glossary/acronyms.ts` *(type)*, `src/data/glossary/connections.ts` *(type)*, `src/data/glossary/government.ts` *(type)*, `src/data/glossary/money.ts` *(type)*, `src/data/glossaryTerms.ts` *(type)*

### `src/types/graph.ts`
- **Layer:** L1 types · **Lines:** 234 · **Fan-out:** 2 · **Fan-in:** 70
- **Imports (internal):** `src/types/navigation.ts` *(type)*, `src/types/spicyEntities.ts` *(type)*
- **Imported by:** `scripts/check-data.ts` *(type)*, `scripts/truthCase.ts` *(type)*, `scripts/valueSweeps.ts` *(type)*, `src/components/archetype/DossierRelationshipsSection.tsx` *(type)*, `src/components/archetype/profileSections.test.tsx` *(type)*, `src/components/blocks/tracer/tracer.test.tsx` *(type)*, `src/components/blocks/tracer/TracerCorridorsTab.tsx` *(type)*, `src/components/blocks/tracer/TracerKeystonesTab.tsx` *(type)*, `src/components/blocks/tracer/TracerNodeAutocomplete.tsx` *(type)*, `src/components/blocks/tracer/TracerPathTab.tsx` *(type)*, `src/hooks/useArchetypeDossier.ts` *(type)*, `src/hooks/useConnectionTracer.ts` *(type)*, `src/server/dossiers/archetypes/courtJudgeStatus.ts` *(type)*, `src/server/dossiers/archetypes/entityGraphNarrative.ts` *(type)*, `src/server/dossiers/archetypes/entityGraphResolver.ts` *(type)*, `src/server/dossiers/archetypes/entityPages.test.ts` *(type)*, `src/server/dossiers/archetypes/federalAgencyMatching.ts` *(type)*, `src/server/dossiers/archetypes/judgeIdentity.test.ts` *(type)*, `src/server/explorers/datasets/catalogLookups.test.ts` *(type)*, `src/server/explorers/datasets/judgesAndCourts.test.ts` *(type)*, `src/server/explorers/datasets/peopleAndRules.test.ts` *(type)*, `src/server/explorers/datasets/topicAtlasExplorer.ts` *(type)*, `src/server/explorers/explorerCore.test.ts` *(type)*, `src/server/graph/directoryReader.ts` *(type)*, `src/server/graph/graphIndexBuilders.ts` *(type)*, `src/server/graph/graphQueries.ts` *(type)*, `src/server/graph/graphTransforms.test.ts` *(type)*, `src/server/graph/graphTypes.ts` *(type)*, `src/server/graph/newCongress.test.ts` *(type)*, `src/server/graph/recordDirectory.ts` *(type)*, `src/server/insights/expanded/entityLinkRankings.ts` *(type)*, `src/server/insights/expanded/expandedTransforms.test.ts` *(type)*, `src/server/insights/expanded/jfcCoalitionsExpandedInsight.ts` *(type)*, `src/server/insights/expanded/preFlaggedConflictsExpandedInsight.ts` *(type)*, `src/server/precomputedTrailsService.ts` *(type)*, `src/server/publish/directoryFiles.test.ts` *(type)*, `src/server/publish/directoryFiles.ts` *(type)*, `src/server/topicDirectory.ts` *(type)*, `src/server/topicEvidence.test.ts` *(type)*, `src/server/topics.ts` *(type)*, `src/test/servedParts.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/utils/batch1Records.test.ts` *(type)*, `src/utils/connectionFile.test.ts` *(type)*, `src/utils/connectionFile.ts` *(type)*, `src/utils/connectionFinder.ts` *(type)*, `src/utils/corridorGrouping.test.ts` *(type)*, `src/utils/corridorGrouping.ts` *(type)*, `src/utils/csrGraphIndex.test.ts` *(type)*, `src/utils/csrGraphIndex.ts` *(type)*, `src/utils/csrGraphPaths.ts` *(type)*, `src/utils/csrGraphState.ts` *(type)*, `src/utils/csrNeighborhoodAnalysis.ts` *(type)*, `src/utils/displayNormalization.ts` *(type)*, `src/utils/dossierFacts.ts` *(type)*, `src/utils/edgeLookup.ts` *(type)*, `src/utils/entityGraphMatching.test.ts` *(type)*, `src/utils/entityGraphMatching.ts` *(type)*, `src/utils/formatters.ts` *(type)*, `src/utils/graphKernel.test.ts` *(type)*, `src/utils/graphKernel.ts` *(type)*, `src/utils/multiCatalogClient.ts` *(type)*, `src/utils/profileAtAGlance.leads.test.ts` *(type)*, `src/utils/profileAtAGlance.ts` *(type)*, `src/utils/profileCopy.test.ts` *(type)*, `src/utils/recordDates.test.ts` *(type)*, `src/utils/recordDates.ts` *(type)*, `src/utils/relationshipGrouping.test.ts` *(type)*, `src/utils/relationshipGrouping.ts` *(type)*, `src/utils/relationshipPages.ts` *(type)*

### `src/types/nameLookup.ts`
- **Layer:** L1 types · **Lines:** 57 · **Fan-out:** 1 · **Fan-in:** 8
- **Imports (internal):** `src/types/navigation.ts` *(type)*
- **Imported by:** `src/components/search/NameAnswerCard.test.tsx` *(type)*, `src/components/search/NameAnswerCard.tsx` *(type)*, `src/hooks/useSearchResults.ts` *(type)*, `src/server/publish/nameAnswers.test.ts` *(type)*, `src/server/publish/nameAnswers.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/utils/nameLookup.ts` *(type)*, `src/utils/siteSearch.ts` *(type)*

### `src/types/navigation.ts`
- **Layer:** L1 types · **Lines:** 182 · **Fan-out:** 0 · **Fan-in:** 151
- **Imports (internal):** *(none)*
- **Imported by:** `scripts/check-page-weight.ts` *(type)*, `scripts/checkSite.ts` *(type)*, `scripts/dataTruthCases.ts` *(type)*, `scripts/sampleRecords.ts` *(type)*, `scripts/truthCase.ts` *(type)*, `src/App.tsx` *(type)*, `src/components/ActionDestination.tsx` *(type)*, `src/components/ActivityPageView.tsx` *(type)*, `src/components/ActivityRow.tsx` *(type)*, `src/components/App.test.tsx` *(type)*, `src/components/AppMainRouter.tsx` *(type)*, `src/components/archetype/DossierHeader.tsx` *(type)*, `src/components/archetype/DossierLead.tsx` *(type)*, `src/components/archetype/DossierRelationshipGroupRow.tsx` *(type)*, `src/components/archetype/DossierRelationshipsSection.tsx` *(type)*, `src/components/blocks/CatalogTablesBlock.tsx` *(type)*, `src/components/blocks/charts/GaoBacklogChart.tsx` *(type)*, `src/components/blocks/charts/HorizontalComparisonChart.tsx` *(type)*, `src/components/blocks/ComparisonChartBlock.tsx` *(type)*, `src/components/blocks/tracer/TracerNodeLink.tsx` *(type)*, `src/components/CivicLink.tsx` *(type)*, `src/components/DdkEtlDrawer.tsx` *(type)*, `src/components/drawer/DrawerTablesAndJoinsPanel.tsx` *(type)*, `src/components/home/HomeHeroSection.tsx` *(type)*, `src/components/InsightDashboardView.tsx` *(type)*, `src/components/LiveArchetypeView.tsx` *(type)*, `src/components/NotFoundView.tsx` *(type)*, `src/components/PageToolbar.tsx` *(type)*, `src/components/records/RecordTypeView.tsx` *(type)*, `src/components/search/SearchDirectoryMatchesSection.tsx` *(type)*, `src/components/SearchBar.tsx` *(type)*, `src/components/SearchHomeView.tsx` *(type)*, `src/components/SearchResultsView.tsx` *(type)*, `src/context/CivicNavigationContext.tsx` *(type)*, `src/data/archetypeRegistry.ts` *(type)*, `src/data/dashboardDirectory.ts` *(type)*, `src/data/recordDefinitions.ts`, `src/data/recordTypeLabels.ts` *(type)*, `src/data/searchAliases.ts` *(type)*, `src/data/searchStartRecords.ts` *(type)*, `src/hooks/routeLabels.ts` *(type)*, `src/hooks/useArchetypeDossier.ts` *(type)*, `src/hooks/useCivicAppBootstrap.ts` *(type)*, `src/hooks/useCivicRouter.ts` *(type)*, `src/hooks/useConnectionTracer.ts` *(type)*, `src/hooks/useDdkDrawerState.ts` *(type)*, `src/hooks/useLiveExplorer.test.tsx` *(type)*, `src/hooks/useSearchBarState.ts` *(type)*, `src/server/crsTopicTables.ts` *(type)*, `src/server/dashboardSources.ts` *(type)*, `src/server/directory.ts` *(type)*, `src/server/dossiers/archetypes/billDiffDossier.ts` *(type)*, `src/server/dossiers/archetypes/companyEnforcement.ts` *(type)*, `src/server/dossiers/archetypes/companyInsiderTrades.ts` *(type)*, `src/server/dossiers/archetypes/companyLobbying.ts` *(type)*, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts` *(type)*, `src/server/dossiers/archetypes/courtCaseDossier.ts` *(type)*, `src/server/dossiers/archetypes/entityGraphDossier.ts` *(type)*, `src/server/dossiers/archetypes/entityGraphResolver.ts` *(type)*, `src/server/dossiers/archetypes/entityPages.test.ts` *(type)*, `src/server/dossiers/archetypes/executiveOrderDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalAwardTotals.ts` *(type)*, `src/server/dossiers/archetypes/federalJudgeDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalRuleDossier.ts` *(type)*, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts` *(type)*, `src/server/dossiers/archetypes/healthcareProviderDossier.ts` *(type)*, `src/server/dossiers/archetypes/hearingVideoDossier.ts` *(type)*, `src/server/dossiers/archetypes/hospitalResearchDossier.ts` *(type)*, `src/server/dossiers/archetypes/memberOfCongressDossier.ts` *(type)*, `src/server/dossiers/archetypes/nonprofit527Dossier.ts` *(type)*, `src/server/dossiers/archetypes/pacCommitteeDossier.ts` *(type)*, `src/server/dossiers/archetypes/partDDrugDossier.ts` *(type)*, `src/server/dossiers/archetypes/placeDistrictDossier.ts` *(type)*, `src/server/dossiers/archetypes/popularActDossier.ts` *(type)*, `src/server/dossiers/archetypes/recordPages.test.ts` *(type)*, `src/server/dossiers/archetypes/ruleDocuments.ts` *(type)*, `src/server/dossiers/definedRecords/buildDefinedRecord.ts` *(type)*, `src/server/dossiers/definedRecords/definedRecords.test.ts`, `src/server/dossiers/definedRecords/index.ts`, `src/server/dossiers/definedRecords/nonprofit.ts` *(type)*, `src/server/dossiers/definedRecords/pageSpec.ts` *(type)*, `src/server/dossiers/definedRecords/rulesAndLaws.test.ts` *(type)*, `src/server/dossiers/dossierContext.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts` *(type)*, `src/server/dossiers/exactEntityIds.ts` *(type)*, `src/server/dossiers/linkValidator.ts` *(type)*, `src/server/dossiers/registry.ts` *(type)*, `src/server/dossiers/sameNameChoices.ts` *(type)*, `src/server/dossiers/unreadableSources.test.ts` *(type)*, `src/server/explorers/datasets/corporateDistressExplorer.ts` *(type)*, `src/server/explorers/datasets/healthcareExplorer.ts` *(type)*, `src/server/explorers/datasets/hearingIntelligenceExplorer.ts` *(type)*, `src/server/explorers/datasets/judicialRecusalExplorer.ts` *(type)*, `src/server/explorers/datasets/loperBrightRiskExplorer.ts` *(type)*, `src/server/explorers/datasets/ownershipInterlocksExplorer.ts` *(type)*, `src/server/explorers/datasets/preFlaggedConflictsExplorer.ts` *(type)*, `src/server/explorers/datasets/revolvingDoorExplorer.ts` *(type)*, `src/server/explorers/datasets/rulemakingExplorer.ts` *(type)*, `src/server/explorers/datasets/threeBranchTradingExplorer.ts` *(type)*, `src/server/explorers/explorerCore.ts` *(type)*, `src/server/explorers/explorerEntityLinking.ts` *(type)*, `src/server/explorers/lifecycleExplorer.ts` *(type)*, `src/server/graph/entityRelationships.ts` *(type)*, `src/server/graph/graphIndexBuilders.ts` *(type)*, `src/server/graph/graphQueries.ts` *(type)*, `src/server/graph/staleFallback.ts` *(type)*, `src/server/insights/core/rulemakingInsight.ts` *(type)*, `src/server/insights/expanded/expandedGraphHelpers.ts` *(type)*, `src/server/insights/extended/billDiffs.ts` *(type)*, `src/server/insights/extended/campaignFundraisers.ts` *(type)*, `src/server/insights/extended/extendedHelpers.ts` *(type)*, `src/server/insights/mergedInsights.ts` *(type)*, `src/server/liveInsightsService.ts` *(type)*, `src/server/memberSeatLookup.ts` *(type)*, `src/server/oiraAgencies.ts` *(type)*, `src/server/openCommentPeriods.ts` *(type)*, `src/server/publish/billPageFiles.test.ts` *(type)*, `src/server/publish/recordLists.test.ts`, `src/server/publish/recordLists.ts`, `src/server/recordOpenings.test.ts` *(type)*, `src/server/topics.ts` *(type)*, `src/types/catalog.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/types/nameLookup.ts` *(type)*, `src/types/recordLists.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/aiQuestions.ts` *(type)*, `src/utils/connectionFile.ts` *(type)*, `src/utils/dataTypeVisuals.ts` *(type)*, `src/utils/ddkBridge.test.ts` *(type)*, `src/utils/ddkBridge.ts` *(type)*, `src/utils/ddkSearchEngine.ts` *(type)*, `src/utils/destinationModel.ts`, `src/utils/drawerSnippetBuilder.ts` *(type)*, `src/utils/entityLinkResolver.ts` *(type)*, `src/utils/homepageFormatting.ts` *(type)*, `src/utils/liveInsightsClient.ts` *(type)*, `src/utils/multiCatalogClient.ts` *(type)*, `src/utils/officialRecordLinks.test.ts` *(type)*, `src/utils/officialRecordLinks.ts` *(type)*, `src/utils/precomputedTrails.ts` *(type)*, `src/utils/profileAtAGlance.ts` *(type)*, `src/utils/profileCopy.test.ts` *(type)*, `src/utils/recordNextQuestions.ts`, `src/utils/recordPages.ts` *(type)*, `src/utils/recordQuestionCatalog.ts` *(type)*, `src/utils/relationshipPages.ts` *(type)*, `src/utils/searchQuery.ts` *(type)*, `src/utils/searchRanking.ts` *(type)*, `src/utils/siteSearch.ts`

### `src/types/providerOwnership.ts`
- **Layer:** L1 types · **Lines:** 14 · **Fan-out:** 2 · **Fan-in:** 4
- **Imports (internal):** `src/types/recordEvidence.ts` *(type)*, `src/types/spicyEntities.ts` *(type)*
- **Imported by:** `src/server/providerOwnership.test.ts` *(type)*, `src/server/providerOwnership.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/providerOwnership.ts` *(type)*

### `src/types/recordEvidence.ts`
- **Layer:** L1 types · **Lines:** 17 · **Fan-out:** 0 · **Fan-in:** 14
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/entities/ActivityRadar.tsx` *(type)*, `src/components/entities/RecordEvidence.test.tsx` *(type)*, `src/components/ui/RecordEvidence.tsx` *(type)*, `src/components/VerifyAndCiteDrawer.tsx` *(type)*, `src/server/graph/graphTypes.ts` *(type)*, `src/server/publish/entityConnections.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/providerOwnership.ts` *(type)*, `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/connectionFiles.ts` *(type)*, `src/utils/entities/graphCore.ts` *(type)*, `src/utils/entities/graphFindings.ts` *(type)*, `src/utils/entities/publicRecords.ts` *(type)*, `src/utils/entities/witnessPack.ts` *(type)*

### `src/types/recordLists.ts`
- **Layer:** L1 types · **Lines:** 22 · **Fan-out:** 1 · **Fan-in:** 5
- **Imports (internal):** `src/types/navigation.ts` *(type)*
- **Imported by:** `src/components/records/RecordTypeView.test.tsx` *(type)*, `src/components/records/RecordTypeView.tsx` *(type)*, `src/server/publish/recordLists.ts` *(type)*, `src/utils/multiCatalogClient.ts` *(type)*, `src/utils/siteSearch.ts` *(type)*

### `src/types/sources.ts`
- **Layer:** L1 types · **Lines:** 90 · **Fan-out:** 0 · **Fan-in:** 16
- **Imports (internal):** *(none)*
- **Imported by:** `scripts/check-coverage.ts` *(type)*, `scripts/check-ia.ts` *(type)*, `src/components/blocks/HowWeCountedBlock.tsx` *(type)*, `src/components/sources/SourceCoverageMap.tsx` *(type)*, `src/components/sources/SourceDetailView.tsx` *(type)*, `src/components/sources/sourcePages.test.tsx` *(type)*, `src/components/sources/SourcesIndexView.tsx` *(type)*, `src/data/sourceRegistry.ts` *(type)*, `src/data/sources/agencyAndCourtSources.ts` *(type)*, `src/data/sources/congressSources.ts` *(type)*, `src/data/sources/moneySources.ts` *(type)*, `src/server/sources/sourceCoverageService.ts` *(type)*, `src/server/sources/yearTally.ts` *(type)*, `src/utils/multiCatalogClient.ts` *(type)*, `src/utils/sourceCoverage.test.ts` *(type)*, `src/utils/sourceCoverage.ts` *(type)*

### `src/types/spicyEntities.ts`
- **Layer:** L1 types · **Lines:** 773 · **Fan-out:** 1 · **Fan-in:** 50
- **Imports (internal):** `src/types/recordEvidence.ts` *(type)*
- **Imports (external):** `hyparquet`
- **Imported by:** `src/components/blocks/tracer/tracer.test.tsx` *(type)*, `src/components/entities/ConnectionRow.tsx` *(type)*, `src/components/entities/DerivedControllerCard.tsx` *(type)*, `src/components/entities/EgoNetworkPanel.tsx` *(type)*, `src/components/entities/EntitiesExplorerView.tsx` *(type)*, `src/components/entities/EntityDossierView.tsx` *(type)*, `src/components/entities/EntityNameBox.tsx` *(type)*, `src/components/entities/EntityProfile.tsx` *(type)*, `src/components/entities/EntityProfileHeader.tsx` *(type)*, `src/components/entities/EvidenceReceiptList.tsx` *(type)*, `src/components/entities/ListedConnectionRow.tsx` *(type)*, `src/components/entities/PowerDiffView.test.tsx` *(type)*, `src/components/entities/PowerDiffView.tsx` *(type)*, `src/components/entities/ReceiptChain.tsx` *(type)*, `src/components/entities/SixDegreesView.test.tsx` *(type)*, `src/components/entities/SixDegreesView.tsx` *(type)*, `src/components/entities/useEntitySearch.ts` *(type)*, `src/data/connectionGroups.ts` *(type)*, `src/data/spicyEntitiesMeta.ts` *(type)*, `src/hooks/useCivicRouter.ts` *(type)*, `src/server/core/entityBlocks.ts` *(type)*, `src/server/publish/entityConnections.ts` *(type)*, `src/server/publish/entityShardResolver.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/types/providerOwnership.ts` *(type)*, `src/utils/connectionFinder.ts` *(type)*, `src/utils/destinationModel.ts` *(type)*, `src/utils/entities/connectionFiles.ts` *(type)*, `src/utils/entities/connectionLists.ts` *(type)*, `src/utils/entities/csrSlim.ts` *(type)*, `src/utils/entities/ddkGraphClient.ts` *(type)*, `src/utils/entities/dossier.ts` *(type)*, `src/utils/entities/dossierHelpers.ts` *(type)*, `src/utils/entities/dossierRelationships.ts` *(type)*, `src/utils/entities/evidenceSources.ts` *(type)*, `src/utils/entities/format.ts` *(type)*, `src/utils/entities/graphCore.ts` *(type)*, `src/utils/entities/graphEgo.ts` *(type)*, `src/utils/entities/graphPaths.ts` *(type)*, `src/utils/entities/graphSession.test.ts` *(type)*, `src/utils/entities/graphSession.ts` *(type)*, `src/utils/entities/manifest.ts` *(type)*, `src/utils/entities/moreConnections.ts` *(type)*, `src/utils/entities/powerDiff.ts` *(type)*, `src/utils/entities/shardConfig.ts` *(type)*, `src/utils/entities/tableReads.ts` *(type)*, `src/utils/entities/transport.ts` *(type)*, `src/utils/entities/worker.ts` *(type)*, `src/utils/spicyEntitiesClient.test.ts` *(type)*, `src/utils/spicyEntitiesGraph.test.ts` *(type)*

### `src/types/visualizations.ts`
- **Layer:** L1 types · **Lines:** 343 · **Fan-out:** 3 · **Fan-in:** 149
- **Imports (internal):** `src/types/coverage.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/providerOwnership.ts` *(type)*
- **Imported by:** `scripts/dataTruthCases.ts` *(type)*, `scripts/readerSweeps.ts` *(type)*, `src/components/archetype/buildRecordCharts.test.tsx` *(type)*, `src/components/archetype/buildRecordCharts.ts` *(type)*, `src/components/archetype/DossierEvidenceTable.tsx` *(type)*, `src/components/archetype/EvidenceTableControls.tsx` *(type)*, `src/components/archetype/profileSections.test.tsx` *(type)*, `src/components/blocks/charts/BarLineComboChart.tsx` *(type)*, `src/components/blocks/charts/CardChart.tsx` *(type)*, `src/components/blocks/charts/GaoBacklogChart.tsx` *(type)*, `src/components/blocks/charts/honestCharts.test.tsx` *(type)*, `src/components/blocks/charts/HorizontalComparisonChart.tsx` *(type)*, `src/components/blocks/charts/PolarizationDumbbellChart.tsx` *(type)*, `src/components/blocks/charts/StackedCompositionChart.tsx` *(type)*, `src/components/blocks/ComparisonChartBlock.tsx` *(type)*, `src/components/blocks/CourtCoalitionsBlock.tsx` *(type)*, `src/components/blocks/DashboardShell.tsx` *(type)*, `src/components/blocks/DataTableBlock.tsx` *(type)*, `src/components/blocks/explorerColumns.test.tsx` *(type)*, `src/components/blocks/ProportionalBarBlock.tsx` *(type)*, `src/components/blocks/RuleTimingBlock.tsx` *(type)*, `src/components/blocks/ScorecardListBlock.tsx` *(type)*, `src/components/blocks/statTileProps.ts` *(type)*, `src/components/blocks/table/dashboardTables.test.tsx` *(type)*, `src/components/blocks/table/DataTableCell.tsx` *(type)*, `src/components/blocks/table/DataTableToolbar.tsx` *(type)*, `src/components/blocks/table/PartialRowsNotice.tsx` *(type)*, `src/components/blocks/table/SortSelect.tsx` *(type)*, `src/components/blocks/table/sortTableRows.ts` *(type)*, `src/components/blocks/table/tableDisplay.ts` *(type)*, `src/components/blocks/TableVisualizers.tsx` *(type)*, `src/components/blocks/UnifiedLiveExplorerBlock.tsx` *(type)*, `src/components/blocks/visualizers/BubbleScatterVisual.tsx` *(type)*, `src/components/blocks/visualizers/CoverageGridVisual.tsx` *(type)*, `src/components/blocks/visualizers/DumbbellVisual.tsx` *(type)*, `src/components/blocks/visualizers/RankedBarVisual.tsx` *(type)*, `src/components/blocks/visualizers/StackedSplitVisual.tsx` *(type)*, `src/components/LiveArchetypeView.tsx` *(type)*, `src/components/ui/CollapsedTableCard.tsx` *(type)*, `src/data/expandedInsightsRegistry.ts` *(type)*, `src/server/crsTopicQuestions.ts` *(type)*, `src/server/crsTopics.test.ts` *(type)*, `src/server/crsTopicSummary.ts` *(type)*, `src/server/crsTopicTables.ts` *(type)*, `src/server/directory.ts` *(type)*, `src/server/dossiers/archetypes/billCosponsors.ts` *(type)*, `src/server/dossiers/archetypes/billDiffDossier.ts` *(type)*, `src/server/dossiers/archetypes/billReviews.ts` *(type)*, `src/server/dossiers/archetypes/billTextVersions.ts` *(type)*, `src/server/dossiers/archetypes/billVotes.ts` *(type)*, `src/server/dossiers/archetypes/committeeActivity.ts` *(type)*, `src/server/dossiers/archetypes/companyEnforcement.ts` *(type)*, `src/server/dossiers/archetypes/companyInsiderTrades.ts` *(type)*, `src/server/dossiers/archetypes/companyLobbying.ts` *(type)*, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts` *(type)*, `src/server/dossiers/archetypes/courtCaseDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalAwardTotals.ts` *(type)*, `src/server/dossiers/archetypes/federalJudgeDossier.ts` *(type)*, `src/server/dossiers/archetypes/federalRuleDossier.ts` *(type)*, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts` *(type)*, `src/server/dossiers/archetypes/healthcareProviderDossier.ts` *(type)*, `src/server/dossiers/archetypes/hearingLinks.ts` *(type)*, `src/server/dossiers/archetypes/hearingVideoDossier.ts` *(type)*, `src/server/dossiers/archetypes/hospitalResearchDossier.ts` *(type)*, `src/server/dossiers/archetypes/judgeCareer.ts` *(type)*, `src/server/dossiers/archetypes/judgeDisclosures.ts` *(type)*, `src/server/dossiers/archetypes/justiceVotes.ts` *(type)*, `src/server/dossiers/archetypes/memberCampaignMoney.ts` *(type)*, `src/server/dossiers/archetypes/memberDisclosures.ts` *(type)*, `src/server/dossiers/archetypes/memberOfCongressDossier.ts` *(type)*, `src/server/dossiers/archetypes/memberVotes.ts` *(type)*, `src/server/dossiers/archetypes/nonprofit527Dossier.ts` *(type)*, `src/server/dossiers/archetypes/pacCommitteeDossier.ts` *(type)*, `src/server/dossiers/archetypes/placeDistrictDossier.ts` *(type)*, `src/server/dossiers/archetypes/placeElections.ts` *(type)*, `src/server/dossiers/archetypes/placeMembers.ts` *(type)*, `src/server/dossiers/archetypes/popularActDossier.ts` *(type)*, `src/server/dossiers/archetypes/ruleAgenda.ts` *(type)*, `src/server/dossiers/archetypes/ruleDocuments.ts` *(type)*, `src/server/dossiers/definedRecords/buildDefinedRecord.ts` *(type)*, `src/server/dossiers/definedRecords/lawChanges.ts` *(type)*, `src/server/dossiers/definedRecords/nonprofit.ts` *(type)*, `src/server/dossiers/definedRecords/pageSpec.ts` *(type)*, `src/server/dossiers/definedRecords/rollCallVote.ts` *(type)*, `src/server/dossiers/dossierHelpers.ts` *(type)*, `src/server/dossiers/linkValidator.ts` *(type)*, `src/server/dossiers/rollCallVotes.ts` *(type)*, `src/server/explorers/explorerCore.ts` *(type)*, `src/server/explorers/explorerTransforms.test.ts` *(type)*, `src/server/explorers/lifecycleExplorer.ts` *(type)*, `src/server/insights/core/budgetInsight.ts` *(type)*, `src/server/insights/core/healthcareInsight.ts` *(type)*, `src/server/insights/core/moneyInsight.ts` *(type)*, `src/server/insights/core/moneyTables.ts` *(type)*, `src/server/insights/core/outsideSpending.ts` *(type)*, `src/server/insights/core/revolvingDoorInsight.ts` *(type)*, `src/server/insights/core/rulemakingInsight.ts` *(type)*, `src/server/insights/core/ruleTiming.ts` *(type)*, `src/server/insights/core/scorecardsInsight.ts` *(type)*, `src/server/insights/expanded/agencyLineageExpandedInsight.ts` *(type)*, `src/server/insights/expanded/hearingIntelligenceExpandedInsight.ts` *(type)*, `src/server/insights/expanded/jfcCoalitionsExpandedInsight.ts` *(type)*, `src/server/insights/expanded/ownershipInterlocksExpandedInsight.ts` *(type)*, `src/server/insights/expanded/popularActChurnExpandedInsight.ts` *(type)*, `src/server/insights/expanded/preFlaggedConflictsExpandedInsight.ts` *(type)*, `src/server/insights/extended/awardRecipients.ts` *(type)*, `src/server/insights/extended/billDiffs.ts` *(type)*, `src/server/insights/extended/contractingAtlas.ts` *(type)*, `src/server/insights/extended/corporateDistress.ts` *(type)*, `src/server/insights/extended/execLegFriction.ts` *(type)*, `src/server/insights/extended/extendedHelpers.ts` *(type)*, `src/server/insights/extended/fecFaraEnforcement.ts` *(type)*, `src/server/insights/extended/foreignFootprint.ts` *(type)*, `src/server/insights/extended/gaoOversight.ts` *(type)*, `src/server/insights/extended/judicialRecusal.ts` *(type)*, `src/server/insights/extended/judiciaryPrecedent.ts` *(type)*, `src/server/insights/extended/justiceAgreement.ts` *(type)*, `src/server/insights/extended/loperBrightRisk.ts` *(type)*, `src/server/insights/extended/nonprofitGrantFlow.ts` *(type)*, `src/server/insights/extended/officeSpending.ts` *(type)*, `src/server/insights/extended/secEnforcement.ts` *(type)*, `src/server/insights/extended/telecomIndependent.ts` *(type)*, `src/server/insights/extended/threeBranchTrading.ts` *(type)*, `src/server/insights/insightStats.ts` *(type)*, `src/server/insights/mergedInsights.ts` *(type)*, `src/server/insights/witnessMatches.ts` *(type)*, `src/server/openCommentPeriods.ts` *(type)*, `src/server/secEnforcement.ts` *(type)*, `src/server/topics.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/utils/atAGlanceSummary.test.ts` *(type)*, `src/utils/atAGlanceSummary.ts` *(type)*, `src/utils/comparisonChartGeometry.test.ts` *(type)*, `src/utils/comparisonChartGeometry.ts` *(type)*, `src/utils/coverageDisplay.ts` *(type)*, `src/utils/ddkBridge.ts` *(type)*, `src/utils/dossierAppearsIn.test.ts` *(type)*, `src/utils/dossierFacts.ts` *(type)*, `src/utils/explorerPages.ts` *(type)*, `src/utils/explorerRows.ts` *(type)*, `src/utils/federalAgencyProfile.ts` *(type)*, `src/utils/graphKernel.ts` *(type)*, `src/utils/officialRecordLinks.ts` *(type)*, `src/utils/profileCopy.test.ts` *(type)*, `src/utils/recordNextQuestions.ts` *(type)*, `src/utils/sourceCoverage.ts` *(type)*, `src/utils/tableCsv.ts` *(type)*, `src/utils/tableVisualizerGeometry.test.ts` *(type)*, `src/utils/tableVisualizerGeometry.ts` *(type)*

### `src/utils/agencyChanges.test.ts`
- **Layer:** L3 utils · **Lines:** 91 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/agencyChanges.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/agencyChanges.ts`
- **Layer:** L3 utils · **Lines:** 145 · **Fan-out:** 4 · **Fan-in:** 8
- **Imports (internal):** `src/types/agencyHistory.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/groupBy.ts`, `src/utils/joinNames.ts`
- **Imported by:** `src/components/archetype/AgencyHistorySection.tsx`, `src/components/search/NameAnswerCard.tsx`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/graph/graphStore.ts`, `src/server/insights/expanded/agencyLineageExpandedInsight.ts`, `src/server/publish/nameAnswers.ts`, `src/server/publish/searchNames.ts`, `src/utils/agencyChanges.test.ts`

### `src/utils/aiPromptBuilder.test.ts`
- **Layer:** L3 utils · **Lines:** 36 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/utils/aiPromptBuilder.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/aiPromptBuilder.ts`
- **Layer:** L3 utils · **Lines:** 124 · **Fan-out:** 1 · **Fan-in:** 8
- **Imports (internal):** `src/config/catalogUrls.ts`
- **Imported by:** `src/components/about/AiGuideView.tsx`, `src/components/ai/AiAppGuide.tsx`, `src/components/ai/AskAiButton.test.tsx`, `src/components/ai/AskAiPrompt.tsx`, `src/utils/aiPromptBuilder.test.ts`, `src/utils/aiQuestions.test.ts`, `src/utils/aiQuestions.ts`, `src/utils/commentQuestions.test.ts`

### `src/utils/aiQuestions.test.ts`
- **Layer:** L3 utils · **Lines:** 81 · **Fan-out:** 4 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardCatalog.ts`, `src/types/entities.ts` *(type)*, `src/utils/aiPromptBuilder.ts`, `src/utils/aiQuestions.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/aiQuestions.ts`
- **Layer:** L3 utils · **Lines:** 407 · **Fan-out:** 9 · **Fan-in:** 17
- **Imports (internal):** `src/data/dashboardCatalog.ts`, `src/data/recordTypeLabels.ts`, `src/types/askAi.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/aiPromptBuilder.ts`, `src/utils/civicPrimitives.ts`, `src/utils/commentQuestions.ts`, `src/utils/recordNextQuestions.ts`
- **Imported by:** `src/components/about/MoreHelpView.tsx`, `src/components/AboutView.tsx`, `src/components/ActivityPageView.tsx`, `src/components/ai/AskAiButton.test.tsx`, `src/components/AppMainRouter.tsx`, `src/components/DashboardsIndexView.tsx`, `src/components/entities/EntitiesExplorerView.tsx`, `src/components/GlossaryView.tsx`, `src/components/home/HomeCatalogAccessStrip.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/records/RecordTypeView.tsx`, `src/components/SearchResultsView.tsx`, `src/components/sources/SourceDetailView.tsx`, `src/components/sources/SourcesIndexView.tsx`, `src/components/TopicLensView.tsx`, `src/components/TopicsIndexView.tsx`, `src/utils/aiQuestions.test.ts`

### `src/utils/api.ts`
- **Layer:** L3 utils · **Lines:** 231 · **Fan-out:** 3 · **Fan-in:** 12
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/utils/stallGuard.ts`, `src/utils/userSafeError.ts`
- **Imported by:** `src/components/report/ReportForm.tsx`, `src/server/publish/entityShardResolver.ts`, `src/test/servedParts.ts`, `src/utils/ddkBridge.ts`, `src/utils/ddkSearchEngine.ts`, `src/utils/entities/graphEvidence.test.ts`, `src/utils/entities/graphRequest.ts`, `src/utils/entities/transport.ts`, `src/utils/sisterLinks.test.ts`, `src/utils/siteData.ts`, `src/utils/userSafeError.test.ts`, `src/utils/videoSources.ts`

### `src/utils/atAGlanceSummary.test.ts`
- **Layer:** L3 utils · **Lines:** 314 · **Fan-out:** 6 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/data/dashboardCatalog.ts`, `src/data/recordTypeLabels.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/atAGlanceSummary.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/atAGlanceSummary.ts`
- **Layer:** L3 utils · **Lines:** 216 · **Fan-out:** 5 · **Fan-in:** 4
- **Imports (internal):** `src/data/dashboardCatalog.ts`, `src/types/visualizations.ts` *(type)*, `src/utils/homepageFormatting.ts`, `src/utils/profileAtAGlance.ts`, `src/utils/readerText.ts`
- **Imported by:** `src/components/archetype/DossierLead.tsx`, `src/components/InsightDashboardView.tsx`, `src/components/LiveArchetypeView.tsx`, `src/utils/atAGlanceSummary.test.ts`

### `src/utils/batch1Records.test.ts`
- **Layer:** L3 utils · **Lines:** 247 · **Fan-out:** 10 · **Fan-in:** 0
- **Imports (internal):** `src/types/graph.ts` *(type)*, `src/utils/civicPrimitives.ts` *(dyn)*, `src/utils/csrGraphIndex.ts`, `src/utils/displayNormalization.ts`, `src/utils/districtParser.ts`, `src/utils/dossierAppearsIn.ts` *(dyn)*, `src/utils/executiveOrderParser.ts`, `src/utils/federalAgencyMatching.ts` *(dyn)*, `src/utils/graphKernel.ts`, `src/utils/relationshipGrouping.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/billExplorer.ts`
- **Layer:** L3 utils · **Lines:** 200 · **Fan-out:** 4 · **Fan-in:** 5
- **Imports (internal):** `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/explorerRows.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/server/explorers/congressBills.test.ts`, `src/server/explorers/datasets/congressBillsExplorer.ts`, `src/utils/explorerBlocks.test.ts`, `src/utils/explorerBlocks.ts`, `src/utils/explorerPages.ts`

### `src/utils/chartMath.test.ts`
- **Layer:** L3 utils · **Lines:** 79 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/chartMath.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/chartMath.ts`
- **Layer:** L3 utils · **Lines:** 173 · **Fan-out:** 0 · **Fan-in:** 7
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/blocks/charts/PolarizationDumbbellChart.tsx`, `src/components/blocks/visualizers/DumbbellVisual.tsx`, `src/server/insights/core/budgetInsight.ts`, `src/server/insights/core/scorecardsInsight.ts`, `src/utils/chartMath.test.ts`, `src/utils/comparisonChartGeometry.ts`, `src/utils/tableVisualizerGeometry.ts`

### `src/utils/citation.test.ts`
- **Layer:** L3 utils · **Lines:** 29 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/citation.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/citation.ts`
- **Layer:** L3 utils · **Lines:** 47 · **Fan-out:** 4 · **Fan-in:** 5
- **Imports (internal):** `src/data/siteName.ts`, `src/data/sourceRegistry.ts`, `src/utils/civicPrimitives.ts`, `src/utils/sourceTableNames.ts`
- **Imported by:** `src/components/archetype/DossierSources.tsx`, `src/components/CopyCitation.tsx`, `src/components/InsightDashboardView.tsx`, `src/utils/citation.test.ts`, `src/utils/homepageFormatting.ts`

### `src/utils/civicLabelFormatters.test.ts`
- **Layer:** L3 utils · **Lines:** 38 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/utils/civicLabelFormatters.ts`, `src/utils/formatters.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/civicLabelFormatters.ts`
- **Layer:** L3 utils · **Lines:** 253 · **Fan-out:** 3 · **Fan-in:** 29
- **Imports (internal):** `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/federalCourtLabels.ts`
- **Imported by:** `src/server/activity/activityTransforms.test.ts`, `src/server/activity/streams/courtDocketsStream.ts`, `src/server/activity/streams/policyStatementsStream.ts`, `src/server/billVersions.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/billReviews.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/courtCaseDossier.ts`, `src/server/dossiers/archetypes/federalJudgeDossier.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/archetypes/memberDisclosures.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/definedRecords/agencyLawsuit.ts`, `src/server/dossiers/definedRecords/usCodeSection.ts`, `src/server/explorers/datasets/contractingAtlasExplorer.ts`, `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/explorers/datasets/execLegFrictionExplorer.ts`, `src/server/explorers/datasets/loperBrightRiskExplorer.ts`, `src/server/explorers/datasets/ownershipInterlocksExplorer.ts`, `src/server/explorers/datasets/threeBranchTradingExplorer.ts`, `src/server/explorers/explorerEntityLinking.ts`, `src/server/explorers/explorerTransforms.test.ts`, `src/server/fecMatters.ts`, `src/server/insights/extended/threeBranchTrading.ts`, `src/utils/civicLabelFormatters.test.ts`, `src/utils/dashboardUx.test.ts`, `src/utils/displayNormalization.test.ts`, `src/utils/drawerSnippetBuilder.ts`

### `src/utils/civicPrimitives.test.ts`
- **Layer:** L3 utils · **Lines:** 149 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/civicPrimitives.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/civicPrimitives.ts`
- **Layer:** L3 utils · **Lines:** 295 · **Fan-out:** 0 · **Fan-in:** 242
- **Imports (internal):** *(none)*
- **Imported by:** `scripts/audit-dag-csv.ts`, `src/components/archetype/buildRecordCharts.ts`, `src/components/blocks/CourtCoalitionsBlock.tsx`, `src/components/blocks/RuleTimingBlock.tsx`, `src/components/home/HomeTopicsSection.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/search/NameAnswerCard.tsx`, `src/components/topic/TopicSections.tsx`, `src/components/TopicsIndexView.tsx`, `src/components/ui/ExternalLink.tsx`, `src/components/ui/StaleDataBanner.tsx`, `src/components/ui/StatutoryLifecycleRail.tsx`, `src/hooks/routeLabels.ts`, `src/hooks/useSearchBarState.ts`, `src/server/activity/activityHelpers.ts`, `src/server/activity/streams/courtDocketsStream.ts`, `src/server/activity/streams/crsReportsStream.ts`, `src/server/activity/streams/executiveOrdersStream.ts`, `src/server/activity/streams/faraPrincipalsStream.ts`, `src/server/activity/streams/gaoRecommendationsStream.ts`, `src/server/activity/streams/newLawsStream.ts`, `src/server/activity/streams/oiraStream.ts`, `src/server/activity/streams/policyStatementsStream.ts`, `src/server/activity/streams/rollCallVotesStream.ts`, `src/server/activity/streams/scdbCasesStream.ts`, `src/server/activity/streams/senateDisclosuresStream.ts`, `src/server/awardRecipientRules.ts`, `src/server/core/fccFilings.ts`, `src/server/core/lookupFiles.ts`, `src/server/core/parquetSlice.ts`, `src/server/core/rowRuns.ts`, `src/server/courtCaseTypes.ts`, `src/server/crsTopicData.ts`, `src/server/crsTopicEvidence.ts`, `src/server/crsTopicSummary.ts`, `src/server/crsTopicTables.ts`, `src/server/directory.ts`, `src/server/discovery.test.ts`, `src/server/dossiers/archetypes/billCosponsors.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/billReviews.ts`, `src/server/dossiers/archetypes/billSourceReads.ts`, `src/server/dossiers/archetypes/billTextVersions.ts`, `src/server/dossiers/archetypes/billVotes.ts`, `src/server/dossiers/archetypes/committeeActivity.ts`, `src/server/dossiers/archetypes/companyEnforcement.ts`, `src/server/dossiers/archetypes/companyLobbying.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/courtCaseDossier.ts`, `src/server/dossiers/archetypes/courtJudgeStatus.ts`, `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts`, `src/server/dossiers/archetypes/entityGraphNarrative.ts`, `src/server/dossiers/archetypes/executiveOrderDossier.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/dossiers/archetypes/federalAgencyMatching.ts`, `src/server/dossiers/archetypes/federalAgencyTables.ts`, `src/server/dossiers/archetypes/federalAwardTotals.ts`, `src/server/dossiers/archetypes/federalJudgeDossier.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/archetypes/healthcareProviderDossier.ts`, `src/server/dossiers/archetypes/hearingLinks.ts`, `src/server/dossiers/archetypes/hearingVideoDossier.ts`, `src/server/dossiers/archetypes/hospitalResearchDossier.ts`, `src/server/dossiers/archetypes/judgeCareer.ts`, `src/server/dossiers/archetypes/judgeDisclosures.ts`, `src/server/dossiers/archetypes/judgeIdentity.ts`, `src/server/dossiers/archetypes/judgeTables.ts`, `src/server/dossiers/archetypes/justiceVotes.ts`, `src/server/dossiers/archetypes/meetingVideos.ts`, `src/server/dossiers/archetypes/memberCampaignMoney.ts`, `src/server/dossiers/archetypes/memberDisclosures.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/memberOfficeSpending.ts`, `src/server/dossiers/archetypes/memberScorecards.ts`, `src/server/dossiers/archetypes/memberVotes.ts`, `src/server/dossiers/archetypes/nonprofit527Dossier.ts`, `src/server/dossiers/archetypes/oiraMeetings.ts`, `src/server/dossiers/archetypes/pacCommitteeDossier.ts`, `src/server/dossiers/archetypes/partDDrugDossier.ts`, `src/server/dossiers/archetypes/placeDistrictDossier.ts`, `src/server/dossiers/archetypes/placeElections.ts`, `src/server/dossiers/archetypes/placeMembers.ts`, `src/server/dossiers/archetypes/popularActDossier.ts`, `src/server/dossiers/archetypes/reportsToCongress.ts`, `src/server/dossiers/archetypes/ruleAgenda.ts`, `src/server/dossiers/archetypes/ruleDocuments.ts`, `src/server/dossiers/definedRecords/agencyLawsuit.ts`, `src/server/dossiers/definedRecords/amendment.ts`, `src/server/dossiers/definedRecords/buildDefinedRecord.ts`, `src/server/dossiers/definedRecords/cfrPart.ts`, `src/server/dossiers/definedRecords/country.ts`, `src/server/dossiers/definedRecords/crsReport.ts`, `src/server/dossiers/definedRecords/docket.ts`, `src/server/dossiers/definedRecords/fccProceeding.ts`, `src/server/dossiers/definedRecords/gaoDecision.ts`, `src/server/dossiers/definedRecords/gaoReport.ts`, `src/server/dossiers/definedRecords/grantOpportunity.ts`, `src/server/dossiers/definedRecords/lawChanges.ts`, `src/server/dossiers/definedRecords/nomination.ts`, `src/server/dossiers/definedRecords/nonprofit.ts`, `src/server/dossiers/definedRecords/rollCallVote.ts`, `src/server/dossiers/definedRecords/sanction.ts`, `src/server/dossiers/definedRecords/usCodeSection.ts`, `src/server/dossiers/dossierHelpers.ts`, `src/server/dossiers/dossierTransforms.test.ts` *(dyn)*, `src/server/dossiers/keyedReads.ts`, `src/server/dossiers/linkValidator.ts`, `src/server/dossiers/registry.ts`, `src/server/dossiers/reportedValues.ts`, `src/server/dossiers/rollCallVotes.ts`, `src/server/explorers/congressBills.test.ts`, `src/server/explorers/datasets/awardRecipients.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/explorers/datasets/budgetExplorer.ts`, `src/server/explorers/datasets/congressBillsExplorer.ts`, `src/server/explorers/datasets/contractingAtlasExplorer.ts`, `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/explorers/datasets/execLegFrictionExplorer.ts`, `src/server/explorers/datasets/explorerDatasetHelpers.ts`, `src/server/explorers/datasets/fecFaraEnforcementExplorer.ts`, `src/server/explorers/datasets/foreignFootprintExplorer.ts`, `src/server/explorers/datasets/gaoOversightExplorer.ts`, `src/server/explorers/datasets/healthcareExplorer.ts`, `src/server/explorers/datasets/hearingIntelligenceExplorer.ts`, `src/server/explorers/datasets/hospitalCostReports.ts`, `src/server/explorers/datasets/independentExpenditures.ts`, `src/server/explorers/datasets/insiderTradesExplorer.ts`, `src/server/explorers/datasets/jfcCoalitionsExplorer.ts`, `src/server/explorers/datasets/judicialRecusalExplorer.ts`, `src/server/explorers/datasets/judiciaryPrecedentExplorer.ts`, `src/server/explorers/datasets/loperBrightRiskExplorer.ts`, `src/server/explorers/datasets/moneyInfluenceExplorer.ts`, `src/server/explorers/datasets/nonprofitGrantFlowExplorer.ts`, `src/server/explorers/datasets/officeSpendingExplorer.ts`, `src/server/explorers/datasets/preFlaggedConflictsExplorer.ts`, `src/server/explorers/datasets/providerIntegrityExplorer.ts`, `src/server/explorers/datasets/relationshipSourceRows.ts`, `src/server/explorers/datasets/rulemakingExplorer.ts`, `src/server/explorers/datasets/scorecardsExplorer.ts`, `src/server/explorers/datasets/secEnforcementExplorer.ts`, `src/server/explorers/datasets/telecomIndependentExplorer.ts`, `src/server/explorers/datasets/threeBranchTradingExplorer.ts`, `src/server/explorers/explorerCore.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/agencyDescriptions.ts`, `src/server/graph/candidateRaces.ts`, `src/server/graph/committeeSeats.ts`, `src/server/graph/committeeTitles.ts`, `src/server/graph/congressRoster.ts`, `src/server/graph/eoArchive.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/parquetLoaders.ts`, `src/server/graph/recordScope.ts`, `src/server/houseSeats.ts`, `src/server/insiderPrices.ts`, `src/server/insiderTrades.ts`, `src/server/insights/core/budgetInsight.ts`, `src/server/insights/core/coreTypes.ts`, `src/server/insights/core/drugSpending.ts`, `src/server/insights/core/healthcareInsight.ts`, `src/server/insights/core/moneyTables.ts`, `src/server/insights/core/moneyTransforms.ts`, `src/server/insights/core/outsideSpending.ts`, `src/server/insights/core/revolvingDoorInsight.ts`, `src/server/insights/core/rulemakingInsight.ts`, `src/server/insights/core/ruleTiming.ts`, `src/server/insights/core/scorecardsInsight.ts`, `src/server/insights/expanded/ownershipInterlocksExpandedInsight.ts`, `src/server/insights/extended/awardRecipients.ts`, `src/server/insights/extended/billDiffs.ts`, `src/server/insights/extended/campaignFundraisers.ts`, `src/server/insights/extended/contractingAtlas.ts`, `src/server/insights/extended/corporateDistress.ts`, `src/server/insights/extended/execLegFriction.ts`, `src/server/insights/extended/extendedHelpers.ts`, `src/server/insights/extended/fecFaraEnforcement.ts`, `src/server/insights/extended/foreignFootprint.ts`, `src/server/insights/extended/gaoOversight.ts`, `src/server/insights/extended/judicialRecusal.ts`, `src/server/insights/extended/judiciaryPrecedent.ts`, `src/server/insights/extended/justiceAgreement.ts`, `src/server/insights/extended/loperBrightRisk.ts`, `src/server/insights/extended/nonprofitGrantFlow.ts`, `src/server/insights/extended/officeSpending.ts`, `src/server/insights/extended/providerIntegrity.ts`, `src/server/insights/extended/secEnforcement.ts`, `src/server/insights/extended/telecomIndependent.ts`, `src/server/insights/extended/threeBranchTrading.ts`, `src/server/insights/mergedInsights.ts`, `src/server/insights/witnessMatches.ts`, `src/server/judicialDisclosureRules.ts`, `src/server/manifestService.ts`, `src/server/oiraAgencies.ts`, `src/server/openCommentPeriods.ts`, `src/server/outsideSpendingRules.ts`, `src/server/providerOwnership.ts`, `src/server/publish/aidDetails.ts`, `src/server/publish/countryJoins.ts`, `src/server/publish/lookupJoins.ts`, `src/server/publish/meetingVideos.ts`, `src/server/publish/nonprofitJoins.ts`, `src/server/publish/publicLaws.ts`, `src/server/publish/recordLists.ts`, `src/server/publish/topicNames.ts`, `src/server/reportedText.ts`, `src/server/scorecardScores.ts`, `src/server/secEnforcement.ts`, `src/server/sources/yearTally.ts`, `src/server/topicBills.ts`, `src/server/topicReports.ts`, `src/server/topicRules.ts`, `src/server/topicStages.ts`, `src/utils/agencyChanges.ts`, `src/utils/aiQuestions.ts`, `src/utils/batch1Records.test.ts` *(dyn)*, `src/utils/billExplorer.ts`, `src/utils/citation.ts`, `src/utils/civicLabelFormatters.ts`, `src/utils/civicPrimitives.test.ts`, `src/utils/commentQuestions.ts`, `src/utils/congressCalendar.ts`, `src/utils/ddkSearchEngine.ts`, `src/utils/districtParser.ts`, `src/utils/entities/evidenceSources.ts`, `src/utils/executiveOrderReferences.ts`, `src/utils/federalAgencyProfile.ts`, `src/utils/hearingCopies.ts`, `src/utils/hearingDate.ts`, `src/utils/homepageFormatting.ts`, `src/utils/officialUrlComposer.ts`, `src/utils/profileAtAGlance.ts`, `src/utils/providerOwnership.ts`, `src/utils/searchMatching.ts`, `src/utils/searchQuery.ts`, `src/utils/searchRanking.ts`, `src/utils/siteSearch.ts`, `src/utils/sourceCoverage.ts`, `src/utils/stateSearch.ts`, `src/utils/tableCsv.ts`, `src/utils/titleParts.ts`

### `src/utils/clipboard.test.ts`
- **Layer:** L3 utils · **Lines:** 29 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/clipboard.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/clipboard.ts`
- **Layer:** L3 utils · **Lines:** 27 · **Fan-out:** 0 · **Fan-in:** 2
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/ui/CopyButton.tsx`, `src/utils/clipboard.test.ts`

### `src/utils/commentQuestions.test.ts`
- **Layer:** L3 utils · **Lines:** 21 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/utils/aiPromptBuilder.ts`, `src/utils/commentQuestions.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/commentQuestions.ts`
- **Layer:** L3 utils · **Lines:** 41 · **Fan-out:** 3 · **Fan-in:** 4
- **Imports (internal):** `src/types/askAi.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/components/ai/AskAiButton.test.tsx`, `src/components/archetype/DossierLead.tsx`, `src/utils/aiQuestions.ts`, `src/utils/commentQuestions.test.ts`

### `src/utils/comparisonChartGeometry.test.ts`
- **Layer:** L3 utils · **Lines:** 204 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/types/visualizations.ts` *(type)*, `src/utils/comparisonChartGeometry.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/comparisonChartGeometry.ts`
- **Layer:** L3 utils · **Lines:** 416 · **Fan-out:** 2 · **Fan-in:** 3
- **Imports (internal):** `src/types/visualizations.ts` *(type)*, `src/utils/chartMath.ts`
- **Imported by:** `src/components/blocks/charts/BarLineComboChart.tsx`, `src/components/blocks/charts/StackedCompositionChart.tsx`, `src/utils/comparisonChartGeometry.test.ts`

### `src/utils/congressCalendar.test.ts`
- **Layer:** L3 utils · **Lines:** 48 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/congressCalendar.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/congressCalendar.ts`
- **Layer:** L3 utils · **Lines:** 68 · **Fan-out:** 2 · **Fan-in:** 21
- **Imports (internal):** `src/utils/civicPrimitives.ts`, `src/utils/homepageFormatting.ts`
- **Imported by:** `scripts/dataTruthCases.ts`, `src/components/App.test.tsx`, `src/components/topic/TopicSections.tsx`, `src/components/TopicsIndexView.tsx`, `src/server/crsTopicService.ts`, `src/server/crsTopicSummary.ts`, `src/server/directory.ts`, `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts`, `src/server/dossiers/archetypes/entityGraphResolver.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/placeDistrictDossier.ts`, `src/server/dossiers/archetypes/placeMembers.ts`, `src/server/explorers/datasets/scorecardsExplorer.ts`, `src/server/graph/committeeSeats.ts`, `src/server/graph/committeeTitles.ts`, `src/server/graph/congressRoster.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphStore.ts`, `src/server/topicStages.ts`, `src/utils/congressCalendar.test.ts`, `src/utils/siteSearch.ts`

### `src/utils/connectionFile.test.ts`
- **Layer:** L3 utils · **Lines:** 37 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/types/graph.ts` *(type)*, `src/utils/connectionFile.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/connectionFile.ts`
- **Layer:** L3 utils · **Lines:** 176 · **Fan-out:** 5 · **Fan-in:** 4
- **Imports (internal):** `src/types/graph.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/csrGraphIndex.ts`, `src/utils/entities/publicRecords.ts`, `src/utils/siteData.ts`
- **Imported by:** `src/server/graph/graphTransforms.test.ts`, `src/server/publish/sitePages.ts`, `src/utils/connectionFile.test.ts`, `src/utils/connectionFinder.ts`

### `src/utils/connectionFinder.ts`
- **Layer:** L3 utils · **Lines:** 97 · **Fan-out:** 12 · **Fan-in:** 2
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/types/graph.ts` *(type)*, `src/types/spicyEntities.ts` *(type)*, `src/utils/connectionFile.ts`, `src/utils/csrGraphIndex.ts`, `src/utils/entities/ddkGraphClient.ts`, `src/utils/entities/graphRequest.ts`, `src/utils/entities/graphSession.ts` *(dyn)*, `src/utils/entities/manifest.ts` *(dyn)*, `src/utils/entities/transport.ts`, `src/utils/siteData.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `src/utils/entities/graphSession.test.ts`, `src/utils/multiCatalogClient.ts` *(dyn)*

### `src/utils/corridorGrouping.test.ts`
- **Layer:** L3 utils · **Lines:** 239 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/types/graph.ts` *(type)*, `src/utils/corridorGrouping.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/corridorGrouping.ts`
- **Layer:** L3 utils · **Lines:** 195 · **Fan-out:** 1 · **Fan-in:** 7
- **Imports (internal):** `src/types/graph.ts` *(type)*
- **Imported by:** `src/components/blocks/tracer/tracer.test.tsx` *(type)*, `src/components/blocks/tracer/TracerCorridorCard.tsx` *(type)*, `src/components/blocks/tracer/TracerCorridorsTab.tsx` *(type)*, `src/components/blocks/tracer/TracerSharedConnectorCard.tsx`, `src/hooks/useConnectionTracer.ts`, `src/utils/corridorGrouping.test.ts`, `src/utils/csrNeighborhoodAnalysis.ts`

### `src/utils/coverageDisplay.test.ts`
- **Layer:** L3 utils · **Lines:** 135 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/coverageDisplay.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/coverageDisplay.ts`
- **Layer:** L3 utils · **Lines:** 187 · **Fan-out:** 2 · **Fan-in:** 17
- **Imports (internal):** `src/types/coverage.ts` *(type)*, `src/types/visualizations.ts` *(type)*
- **Imported by:** `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/blocks/explorer/ExplorerFilterBar.tsx`, `src/components/blocks/table/DataTableToolbar.tsx`, `src/components/blocks/table/PartialRowsNotice.tsx`, `src/components/ui/StatTile.tsx`, `src/server/dossiers/archetypes/billCosponsors.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/billTextVersions.ts`, `src/server/dossiers/archetypes/billVotes.ts`, `src/server/dossiers/archetypes/federalAwardTotals.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/archetypes/judgeDisclosures.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/placeDistrictDossier.ts`, `src/utils/coverageDisplay.test.ts`, `src/utils/explorerPages.ts`

### `src/utils/csrGraphIndex.test.ts`
- **Layer:** L3 utils · **Lines:** 353 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/types/graph.ts` *(type)*, `src/utils/csrGraphIndex.ts`, `src/utils/csrGraphState.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/csrGraphIndex.ts`
- **Layer:** L3 utils · **Lines:** 432 · **Fan-out:** 5 · **Fan-in:** 14
- **Imports (internal):** `src/types/graph.ts` *(type)*, `src/utils/csrGraphPaths.ts`, `src/utils/csrGraphState.ts`, `src/utils/csrNeighborhoodAnalysis.ts`, `src/utils/parquetRangeReader.ts`
- **Imported by:** `src/server/dossiers/archetypes/entityPages.test.ts`, `src/server/dossiers/batch1Dossiers.test.ts`, `src/server/explorers/batch1Explorers.test.ts`, `src/server/explorers/explorerEntityLinking.test.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/insights/expanded/expandedTransforms.test.ts`, `src/server/publish/billPageFiles.test.ts`, `src/server/publish/directoryFiles.test.ts`, `src/server/recordOpenings.test.ts`, `src/utils/batch1Records.test.ts`, `src/utils/connectionFile.ts`, `src/utils/connectionFinder.ts`, `src/utils/csrGraphIndex.test.ts`

### `src/utils/csrGraphPaths.ts`
- **Layer:** L3 utils · **Lines:** 234 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/types/graph.ts` *(type)*, `src/utils/csrGraphState.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/utils/csrGraphIndex.ts`

### `src/utils/csrGraphState.ts`
- **Layer:** L3 utils · **Lines:** 116 · **Fan-out:** 1 · **Fan-in:** 4
- **Imports (internal):** `src/types/graph.ts` *(type)*
- **Imported by:** `src/utils/csrGraphIndex.test.ts`, `src/utils/csrGraphIndex.ts`, `src/utils/csrGraphPaths.ts`, `src/utils/csrNeighborhoodAnalysis.ts`

### `src/utils/csrNeighborhoodAnalysis.ts`
- **Layer:** L3 utils · **Lines:** 505 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `src/types/graph.ts` *(type)*, `src/utils/corridorGrouping.ts`, `src/utils/csrGraphState.ts`, `src/utils/displayNormalization.ts`, `src/utils/entityGraphMatching.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/utils/csrGraphIndex.ts`

### `src/utils/dashboardCatalogCopy.test.ts`
- **Layer:** L3 utils · **Lines:** 49 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardDirectory.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/dashboardNextQuestions.test.ts`
- **Layer:** L3 utils · **Lines:** 49 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardCatalog.ts`, `src/utils/dashboardNextQuestions.ts`, `src/utils/destinationModel.ts`
- **Imports (external):** `node:assert/strict`, `node:fs`, `node:path`, `node:test`
- **Imported by:** *(none)*

### `src/utils/dashboardNextQuestions.ts`
- **Layer:** L3 utils · **Lines:** 100 · **Fan-out:** 2 · **Fan-in:** 4
- **Imports (internal):** `src/data/dashboardCatalog.ts`, `src/types/entities.ts` *(type)*
- **Imported by:** `src/components/AppMainRouter.tsx`, `src/utils/dashboardNextQuestions.test.ts`, `src/utils/nextQuestions.coverage.test.ts`, `src/utils/pageNextQuestions.ts`

### `src/utils/dashboardUx.test.ts`
- **Layer:** L3 utils · **Lines:** 145 · **Fan-out:** 10 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardCatalog.ts`, `src/data/dashboardDirectory.ts`, `src/server/insights/extended/billDiffs.ts`, `src/types/entities.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/ddkBridge.ts`, `src/utils/downloadFile.ts`, `src/utils/drawerSnippetBuilder.ts`, `src/utils/homepageFormatting.ts`, `src/utils/searchMatching.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/dataTypeVisuals.ts`
- **Layer:** L3 utils · **Lines:** 111 · **Fan-out:** 2 · **Fan-in:** 13
- **Imports (internal):** `src/data/recordDefinitions.ts`, `src/types/navigation.ts` *(type)*
- **Imports (external):** `lucide-react`
- **Imported by:** `src/components/archetype/DossierHeader.tsx`, `src/components/archetype/DossierSources.tsx`, `src/components/home/HomeDashboardCard.tsx`, `src/components/home/HomeHeroSection.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/search/SearchDashboardsSection.tsx`, `src/components/search/SearchDirectoryMatchesSection.tsx`, `src/components/search/SearchStart.tsx`, `src/components/search/SearchSuggestionRow.tsx`, `src/hooks/routeLabels.ts`, `src/hooks/useArchetypeDossier.ts`, `src/utils/graphKernel.test.ts` *(dyn)*, `src/utils/recordNextQuestions.ts`

### `src/utils/ddkBridge.test.ts`
- **Layer:** L3 utils · **Lines:** 322 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/types/navigation.ts` *(type)*, `src/utils/ddkBridge.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/ddkBridge.ts`
- **Layer:** L3 utils · **Lines:** 663 · **Fan-out:** 8 · **Fan-in:** 20
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/types/catalog.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/api.ts`, `src/utils/tableCsv.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `scripts/check-schemas.ts`, `src/App.tsx`, `src/components/AboutView.tsx`, `src/components/archetype/EvidenceTableControls.tsx`, `src/components/blocks/CatalogTablesBlock.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/DdkEtlDrawer.tsx`, `src/components/Header.tsx`, `src/components/home/HomeCatalogAccessStrip.tsx`, `src/components/sources/SourceDetailView.tsx`, `src/hooks/useCivicAppBootstrap.ts`, `src/hooks/useDdkDrawerState.ts`, `src/server/discovery.test.ts`, `src/server/publish/sitePages.ts`, `src/server/publishedSummaries.test.ts`, `src/utils/dashboardUx.test.ts`, `src/utils/ddkBridge.test.ts`, `src/utils/downloadFile.ts`, `src/utils/drawerSnippetBuilder.ts`, `src/utils/tableCsv.test.ts`

### `src/utils/ddkFetch.test.ts`
- **Layer:** L3 utils · **Lines:** 208 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/ddkFetch.ts`
- **Imports (external):** `node:assert/strict`, `node:http`, `node:net`, `node:test`
- **Imported by:** *(none)*

### `src/utils/ddkFetch.ts`
- **Layer:** L3 utils · **Lines:** 326 · **Fan-out:** 2 · **Fan-in:** 17
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/utils/stallGuard.ts`
- **Imported by:** `scripts/check-live-spec.ts`, `scripts/check-schemas.ts`, `scripts/sourceTables.ts`, `src/server/graph/agencyDescriptions.ts`, `src/server/graph/committeeTitles.ts`, `src/server/graph/congressRoster.ts`, `src/server/graph/parquetLoaders.ts`, `src/server/manifestService.ts`, `src/server/publish/aidDetails.ts`, `src/server/publish/entityShardResolver.test.ts`, `src/server/publish/entityShardResolver.ts`, `src/server/sources/catalogPublication.ts`, `src/utils/ddkFetch.test.ts`, `src/utils/ddkSearchEngine.ts`, `src/utils/entities/graphRequest.ts`, `src/utils/entities/transport.ts`, `src/utils/parquetRangeReader.ts`

### `src/utils/ddkSearchEngine.test.ts`
- **Layer:** L3 utils · **Lines:** 659 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/types/entities.ts` *(type)*, `src/utils/ddkSearchEngine.ts`, `src/utils/siteSearch.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/ddkSearchEngine.ts`
- **Layer:** L3 utils · **Lines:** 679 · **Fan-out:** 15 · **Fan-in:** 6
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/data/archetypeRegistry.ts`, `src/data/recordDefinitions.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/api.ts`, `src/utils/civicPrimitives.ts`, `src/utils/ddkFetch.ts`, `src/utils/entities/publicRecords.ts`, `src/utils/entities/transport.ts`, `src/utils/searchMatching.ts`, `src/utils/searchQuery.ts`, `src/utils/searchRanking.ts`, `src/utils/siteSearch.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `src/components/entities/RecordEvidence.test.tsx`, `src/components/SearchResultsView.test.tsx`, `src/hooks/searchRequests.test.ts`, `src/main.tsx` *(dyn)*, `src/utils/ddkSearchEngine.test.ts`, `src/utils/entities/graphEvidence.test.ts`

### `src/utils/destinationModel.test.ts`
- **Layer:** L3 utils · **Lines:** 289 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/destinationModel.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/destinationModel.ts`
- **Layer:** L3 utils · **Lines:** 523 · **Fan-out:** 3 · **Fan-in:** 48
- **Imports (internal):** `src/data/aboutPages.ts`, `src/types/navigation.ts`, `src/types/spicyEntities.ts` *(type)*
- **Imported by:** `scripts/check-ia.ts`, `scripts/check-visual.ts`, `scripts/internalLinks.test.ts`, `src/App.tsx`, `src/components/ActionDestination.tsx`, `src/components/AppMainRouter.tsx`, `src/components/archetype/DossierLead.tsx`, `src/components/archetype/DossierStatsStrip.tsx`, `src/components/blocks/DashboardShell.tsx`, `src/components/blocks/eo/EoDocumentBodySection.tsx`, `src/components/blocks/explorer/ExplorerFilterBar.tsx` *(type)*, `src/components/blocks/table/dashboardTables.test.tsx` *(type)*, `src/components/blocks/UnifiedLiveExplorerBlock.tsx` *(type)*, `src/components/DashboardsIndexView.tsx`, `src/components/entities/EntityProfile.tsx`, `src/components/Header.tsx`, `src/components/home/HomeDashboardCard.tsx`, `src/components/home/HomeHeroSection.tsx`, `src/components/home/HomeOnePlaceExample.tsx`, `src/components/InsightDashboardView.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/records/RecordTypeView.tsx`, `src/components/search/SearchDashboardsSection.tsx`, `src/components/search/SearchDirectoryMatchesSection.tsx`, `src/components/search/SearchStart.tsx`, `src/components/search/SearchSuggestionRow.tsx`, `src/components/topic/TopicSections.tsx`, `src/components/ui/Breadcrumb.tsx`, `src/components/ui/CollapsedTableCard.tsx`, `src/components/ui/SourceLine.tsx`, `src/hooks/routeHistory.ts` *(type)*, `src/hooks/routeLabels.ts` *(type)*, `src/hooks/useArchetypeDossier.ts` *(type)*, `src/hooks/useCivicAppBootstrap.ts` *(type)*, `src/hooks/useCivicRouter.ts`, `src/hooks/useLiveExplorer.ts` *(type)*, `src/hooks/usePageSections.ts`, `src/server/crsTopicQuestions.ts`, `src/server/dossiers/registry.test.ts`, `src/server/topicBriefing.ts`, `src/utils/dashboardNextQuestions.test.ts`, `src/utils/destinationModel.test.ts`, `src/utils/dossierAppearsIn.ts`, `src/utils/entityLinkResolver.ts`, `src/utils/pageNextQuestions.ts`, `src/utils/profileCopy.test.ts`, `src/utils/recordNextQuestions.ts`, `src/utils/sharePages.test.ts`

### `src/utils/displayNormalization.test.ts`
- **Layer:** L3 utils · **Lines:** 344 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/utils/civicLabelFormatters.ts`, `src/utils/displayNormalization.ts`, `src/utils/districtParser.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/displayNormalization.ts`
- **Layer:** L3 utils · **Lines:** 554 · **Fan-out:** 2 · **Fan-in:** 92
- **Imports (internal):** `src/types/graph.ts` *(type)*, `src/utils/tableCsv.ts`
- **Imported by:** `src/components/ActivityRow.tsx`, `src/components/archetype/DossierRelationshipGroupRow.tsx`, `src/components/blocks/tracer/TracerCorridorCard.tsx`, `src/components/blocks/tracer/TracerSharedConnectorCard.tsx`, `src/components/drawer/DrawerOutputPanel.tsx`, `src/server/activity/streams/courtDocketsStream.ts`, `src/server/activity/streams/faraPrincipalsStream.ts`, `src/server/activity/streams/scdbCasesStream.ts`, `src/server/activity/streams/senateDisclosuresStream.ts`, `src/server/crsTopicTables.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/companyLobbying.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/courtCaseDossier.ts`, `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/dossiers/archetypes/entityGraphNarrative.ts`, `src/server/dossiers/archetypes/entityGraphResolver.ts`, `src/server/dossiers/archetypes/federalAgencyMatching.ts`, `src/server/dossiers/archetypes/federalJudgeDossier.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/archetypes/healthcareProviderDossier.ts`, `src/server/dossiers/archetypes/hearingVideoDossier.ts`, `src/server/dossiers/archetypes/hospitalResearchDossier.ts`, `src/server/dossiers/archetypes/judgeCareer.ts`, `src/server/dossiers/archetypes/judgeDisclosures.ts`, `src/server/dossiers/archetypes/memberCampaignMoney.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/dossiers/archetypes/nonprofit527Dossier.ts`, `src/server/dossiers/archetypes/pacCommitteeDossier.ts`, `src/server/dossiers/archetypes/partDDrugDossier.ts`, `src/server/dossiers/archetypes/placeDistrictDossier.ts`, `src/server/dossiers/archetypes/placeElections.ts`, `src/server/dossiers/definedRecords/agencyLawsuit.ts`, `src/server/dossiers/definedRecords/cfrPart.ts`, `src/server/dossiers/definedRecords/sanction.ts`, `src/server/dossiers/definedRecords/usCodeSection.ts`, `src/server/dossiers/dossierContext.ts`, `src/server/explorers/datasets/billDiffsExplorer.ts`, `src/server/explorers/datasets/congressBillsExplorer.ts`, `src/server/explorers/datasets/contractingAtlasExplorer.ts`, `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/explorers/datasets/execLegFrictionExplorer.ts`, `src/server/explorers/datasets/fecFaraEnforcementExplorer.ts`, `src/server/explorers/datasets/foreignFootprintExplorer.ts`, `src/server/explorers/datasets/healthcareExplorer.ts`, `src/server/explorers/datasets/hearingIntelligenceExplorer.ts`, `src/server/explorers/datasets/jfcCoalitionsExplorer.ts`, `src/server/explorers/datasets/judicialRecusalExplorer.ts`, `src/server/explorers/datasets/judiciaryPrecedentExplorer.ts`, `src/server/explorers/datasets/loperBrightRiskExplorer.ts`, `src/server/explorers/datasets/moneyInfluenceExplorer.ts`, `src/server/explorers/datasets/nonprofitGrantFlowExplorer.ts`, `src/server/explorers/datasets/officeSpendingExplorer.ts`, `src/server/explorers/datasets/ownershipInterlocksExplorer.ts`, `src/server/explorers/datasets/preFlaggedConflictsExplorer.ts`, `src/server/explorers/datasets/providerIntegrityExplorer.ts`, `src/server/explorers/datasets/revolvingDoorExplorer.ts`, `src/server/explorers/datasets/rulemakingExplorer.ts`, `src/server/explorers/datasets/scorecardsExplorer.ts`, `src/server/explorers/datasets/telecomIndependentExplorer.ts`, `src/server/explorers/datasets/threeBranchTradingExplorer.ts`, `src/server/explorers/explorerCore.ts`, `src/server/explorers/explorerTransforms.test.ts`, `src/server/explorers/lifecycleExplorer.ts`, `src/server/insiderTrades.ts`, `src/server/insights/core/coreTypes.ts`, `src/server/insights/expanded/hearingIntelligenceExpandedInsight.ts`, `src/server/insights/expanded/preFlaggedConflictsExpandedInsight.ts`, `src/server/insights/extended/execLegFriction.ts`, `src/server/insights/extended/judicialRecusal.ts`, `src/server/insights/extended/judiciaryPrecedent.ts`, `src/server/insights/extended/justiceAgreement.ts`, `src/server/insights/extended/loperBrightRisk.ts`, `src/server/insights/extended/nonprofitGrantFlow.ts`, `src/server/insights/extended/threeBranchTrading.ts`, `src/server/judicialDisclosureRules.ts`, `src/server/placeNames.ts`, `src/server/publish/aidDetails.ts`, `src/server/publish/lookupJoins.ts`, `src/server/publish/nonprofitJoins.ts`, `src/server/publish/recordLists.ts`, `src/server/tableFilterNames.ts`, `src/utils/batch1Records.test.ts`, `src/utils/civicLabelFormatters.ts`, `src/utils/csrNeighborhoodAnalysis.ts`, `src/utils/displayNormalization.test.ts`, `src/utils/entities/connectionDetail.ts`, `src/utils/entities/format.ts`, `src/utils/relationshipGrouping.test.ts` *(dyn)*, `src/utils/relationshipPages.ts`, `src/utils/searchRanking.ts`

### `src/utils/districtParser.ts`
- **Layer:** L3 utils · **Lines:** 201 · **Fan-out:** 1 · **Fan-in:** 18
- **Imports (internal):** `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dossiers/archetypes/placeDistrictDossier.ts`, `src/server/dossiers/definedRecords/rollCallVote.ts`, `src/server/dossiers/linkValidator.test.ts`, `src/server/dossiers/linkValidator.ts`, `src/server/explorers/datasets/contractingAtlasExplorer.ts`, `src/server/placeNames.ts`, `src/server/publish/recordLists.ts`, `src/server/topicBriefing.ts`, `src/utils/batch1Records.test.ts`, `src/utils/displayNormalization.test.ts`, `src/utils/dossierAppearsIn.ts`, `src/utils/officialRecordLinks.ts`, `src/utils/organizationNames.ts`, `src/utils/profileAtAGlance.ts`, `src/utils/readerText.ts`, `src/utils/recordNextQuestions.ts`, `src/utils/sisterLinks.ts`, `src/utils/stateSearch.ts`

### `src/utils/dossierAppearsIn.test.ts`
- **Layer:** L3 utils · **Lines:** 129 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/dossierAppearsIn.ts`
- **Imports (external):** `node:assert/strict`, `node:fs`, `node:path`, `node:test`
- **Imported by:** *(none)*

### `src/utils/dossierAppearsIn.ts`
- **Layer:** L3 utils · **Lines:** 216 · **Fan-out:** 6 · **Fan-in:** 5
- **Imports (internal):** `src/data/dashboardCatalog.ts`, `src/data/recordDefinitions.ts`, `src/types/entities.ts` *(type)*, `src/utils/destinationModel.ts`, `src/utils/districtParser.ts`, `src/utils/topicSlug.ts`
- **Imported by:** `scripts/checkIaPart3.ts`, `src/components/LiveArchetypeView.tsx`, `src/server/explorers/explorerTransforms.test.ts`, `src/utils/batch1Records.test.ts` *(dyn)*, `src/utils/dossierAppearsIn.test.ts`

### `src/utils/dossierFacts.ts`
- **Layer:** L3 utils · **Lines:** 165 · **Fan-out:** 4 · **Fan-in:** 3
- **Imports (internal):** `src/types/entities.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/relationshipGrouping.ts`
- **Imported by:** `src/utils/federalAgencyProfile.ts`, `src/utils/profileAtAGlance.ts`, `src/utils/recordNextQuestions.ts`

### `src/utils/downloadFile.ts`
- **Layer:** L3 utils · **Lines:** 94 · **Fan-out:** 3 · **Fan-in:** 8
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/types/entities.ts` *(type)*, `src/utils/ddkBridge.ts`
- **Imported by:** `src/App.tsx`, `src/components/archetype/EvidenceTableControls.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/blocks/explorer/ExplorerFilterBar.tsx`, `src/components/drawer/DrawerOutputPanel.tsx`, `src/components/InsightDashboardView.tsx`, `src/utils/dashboardUx.test.ts`, `src/utils/explorerPages.ts`

### `src/utils/downloadProgress.ts`
- **Layer:** L3 utils · **Lines:** 22 · **Fan-out:** 0 · **Fan-in:** 3
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/ui/LoadingState.test.tsx`, `src/components/ui/LoadingState.tsx`, `src/utils/stallGuard.ts`

### `src/utils/drawerSnippetBuilder.test.ts`
- **Layer:** L3 utils · **Lines:** 139 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/types/catalog.ts` *(type)*, `src/utils/drawerSnippetBuilder.ts`, `src/utils/federationGraph.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/drawerSnippetBuilder.ts`
- **Layer:** L3 utils · **Lines:** 487 · **Fan-out:** 5 · **Fan-in:** 8
- **Imports (internal):** `src/types/catalog.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicLabelFormatters.ts`, `src/utils/ddkBridge.ts`, `src/utils/federationGraph.ts`
- **Imported by:** `src/components/drawer/DrawerCatalogLinksBar.tsx`, `src/components/drawer/DrawerOutputPanel.tsx`, `src/components/drawer/drawerPanels.test.tsx` *(type)*, `src/components/drawer/DrawerTablesAndJoinsPanel.tsx`, `src/components/drawer/DrawerTrailsPanel.tsx`, `src/hooks/useDdkDrawerState.ts`, `src/utils/dashboardUx.test.ts`, `src/utils/drawerSnippetBuilder.test.ts`

### `src/utils/edgeLookup.ts`
- **Layer:** L3 utils · **Lines:** 21 · **Fan-out:** 1 · **Fan-in:** 5
- **Imports (internal):** `src/types/graph.ts` *(type)*
- **Imported by:** `src/server/dossiers/archetypes/entityGraphResolver.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/dossiers/dossierContext.ts`, `src/server/graph/entityRelationships.ts`, `src/server/publish/directoryFiles.ts`

### `src/utils/entities/connectionDetail.test.ts`
- **Layer:** L3 utils · **Lines:** 51 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/entities/connectionDetail.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/entities/connectionDetail.ts`
- **Layer:** L3 utils · **Lines:** 161 · **Fan-out:** 1 · **Fan-in:** 3
- **Imports (internal):** `src/utils/displayNormalization.ts`
- **Imported by:** `src/server/publish/entityConnectionPacker.ts`, `src/utils/entities/connectionDetail.test.ts`, `src/utils/entities/dossierRelationships.ts`

### `src/utils/entities/connectionFiles.ts`
- **Layer:** L3 utils · **Lines:** 468 · **Fan-out:** 6 · **Fan-in:** 14
- **Imports (internal):** `src/types/recordEvidence.ts` *(type)*, `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/publicRecords.ts`, `src/utils/entities/shardConfig.ts`, `src/utils/entities/transport.ts`, `src/utils/siteData.ts`
- **Imported by:** `src/components/archetype/MoreConnectionsSection.test.tsx` *(type)*, `src/components/entities/EntitiesExplorerView.tsx`, `src/components/entities/EntityDossierView.tsx`, `src/components/entities/EntityLink.tsx`, `src/components/entities/useEntitySearch.ts`, `src/server/publish/entityConnectionPacker.ts`, `src/server/publish/entityConnections.ts`, `src/utils/entities/dossier.ts`, `src/utils/entities/graphEvidence.test.ts`, `src/utils/entities/moreConnections.test.ts`, `src/utils/entities/moreConnections.ts`, `src/utils/entities/shardConfig.test.ts`, `src/utils/entities/standing.test.ts`, `src/utils/spicyEntitiesClient.test.ts`

### `src/utils/entities/connectionLists.ts`
- **Layer:** L3 utils · **Lines:** 50 · **Fan-out:** 5 · **Fan-in:** 3
- **Imports (internal):** `src/data/connectionGroups.ts`, `src/data/spicyEntitiesMeta.ts`, `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/graphCore.ts`, `src/utils/entities/transport.ts`
- **Imported by:** `src/utils/entities/dossier.ts`, `src/utils/entities/dossierRelationships.ts`, `src/utils/spicyEntitiesGraph.test.ts`

### `src/utils/entities/csrSlim.test.ts`
- **Layer:** L3 utils · **Lines:** 219 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/utils/entities/csrSlim.ts`, `src/utils/entities/ddkGraphClient.ts`
- **Imports (external):** `node:assert/strict`, `node:crypto`, `node:test`, `node:zlib`
- **Imported by:** *(none)*

### `src/utils/entities/csrSlim.ts`
- **Layer:** L3 utils · **Lines:** 600 · **Fan-out:** 2 · **Fan-in:** 2
- **Imports (internal):** `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/transport.ts`
- **Imported by:** `src/utils/entities/csrSlim.test.ts`, `src/utils/entities/graphSession.ts`

### `src/utils/entities/ddkGraphClient.ts`
- **Layer:** L3 utils · **Lines:** 374 · **Fan-out:** 7 · **Fan-in:** 6
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/graphCore.ts`, `src/utils/entities/graphRequest.ts`, `src/utils/entities/publicRecords.ts`, `src/utils/entities/transport.ts`, `src/utils/joinNames.ts`
- **Imported by:** `src/components/blocks/tracer/tracer.test.tsx`, `src/components/entities/SixDegreesView.tsx`, `src/utils/connectionFinder.ts`, `src/utils/entities/csrSlim.test.ts`, `src/utils/entities/graphEvidence.test.ts`, `src/utils/entities/graphSession.ts`

### `src/utils/entities/dossier.ts`
- **Layer:** L3 utils · **Lines:** 309 · **Fan-out:** 8 · **Fan-in:** 5
- **Imports (internal):** `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/connectionFiles.ts`, `src/utils/entities/connectionLists.ts`, `src/utils/entities/dossierHelpers.ts`, `src/utils/entities/dossierRelationships.ts`, `src/utils/entities/publicRecords.ts`, `src/utils/entities/tableReads.ts`, `src/utils/entities/transport.ts`
- **Imported by:** `src/components/entities/EntityDossierView.tsx`, `src/components/entities/EntityProfile.tsx`, `src/components/entities/ReceiptChain.tsx`, `src/utils/entities/shardConfig.test.ts`, `src/utils/spicyEntitiesClient.test.ts`

### `src/utils/entities/dossierHelpers.ts`
- **Layer:** L3 utils · **Lines:** 497 · **Fan-out:** 5 · **Fan-in:** 7
- **Imports (internal):** `src/data/spicyEntitiesMeta.ts`, `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/publicRecords.ts`, `src/utils/entities/tableReads.ts`, `src/utils/entities/transport.ts`
- **Imported by:** `src/components/entities/EntityProfile.tsx`, `src/server/publish/entityConnectionPacker.ts`, `src/server/publish/entityConnections.ts`, `src/utils/entities/dossier.ts`, `src/utils/entities/dossierRelationships.ts`, `src/utils/entities/standing.ts`, `src/utils/spicyEntitiesClient.test.ts`

### `src/utils/entities/dossierRelationships.ts`
- **Layer:** L3 utils · **Lines:** 529 · **Fan-out:** 10 · **Fan-in:** 2
- **Imports (internal):** `src/data/spicyEntitiesMeta.ts`, `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/connectionDetail.ts`, `src/utils/entities/connectionLists.ts`, `src/utils/entities/dossierHelpers.ts`, `src/utils/entities/manifest.ts`, `src/utils/entities/publicRecords.ts`, `src/utils/entities/standing.ts`, `src/utils/entities/tableReads.ts`, `src/utils/entities/transport.ts`
- **Imported by:** `src/utils/entities/dossier.ts`, `src/utils/spicyEntitiesClient.test.ts`

### `src/utils/entities/evidenceSources.ts`
- **Layer:** L3 utils · **Lines:** 378 · **Fan-out:** 6 · **Fan-in:** 1
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/data/recordDefinitions.ts`, `src/data/spicyEntitiesMeta.ts`, `src/types/spicyEntities.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/secFilingUrl.ts`
- **Imported by:** `src/utils/entities/transport.ts`

### `src/utils/entities/exactParquet.ts`
- **Layer:** L3 utils · **Lines:** 22 · **Fan-out:** 0 · **Fan-in:** 1
- **Imports (internal):** *(none)*
- **Imported by:** `src/utils/entities/transport.ts`

### `src/utils/entities/format.test.ts`
- **Layer:** L3 utils · **Lines:** 69 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/entities/format.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/entities/format.ts`
- **Layer:** L3 utils · **Lines:** 533 · **Fan-out:** 8 · **Fan-in:** 22
- **Imports (internal):** `src/data/spicyEntitiesMeta.ts`, `src/types/spicyEntities.ts` *(type)*, `src/utils/displayNormalization.ts`, `src/utils/entities/standing.ts`, `src/utils/formatters.ts`, `src/utils/joinNames.ts`, `src/utils/recordDates.ts`, `src/utils/userSafeError.ts`
- **Imported by:** `src/components/archetype/DossierLead.tsx`, `src/components/entities/ActivityRadar.tsx`, `src/components/entities/ConnectionRow.tsx`, `src/components/entities/DerivedControllerCard.tsx`, `src/components/entities/EgoNetworkPanel.tsx`, `src/components/entities/EntitiesExplorerView.tsx`, `src/components/entities/EntityDossierView.tsx`, `src/components/entities/EntityLink.tsx`, `src/components/entities/EntityNameBox.tsx`, `src/components/entities/EntityProfile.tsx`, `src/components/entities/EntityProfileHeader.tsx`, `src/components/entities/EvidenceReceiptList.tsx`, `src/components/entities/ListedConnectionRow.tsx`, `src/components/entities/PowerDiffView.tsx`, `src/components/entities/ReceiptChain.tsx`, `src/components/entities/SixDegreesView.tsx`, `src/components/LiveArchetypeView.tsx`, `src/server/providerOwnership.ts`, `src/utils/entities/format.test.ts`, `src/utils/entities/standing.test.ts`, `src/utils/entities/witnessPack.ts`, `src/utils/spicyEntitiesClient.test.ts`

### `src/utils/entities/graphCore.ts`
- **Layer:** L3 utils · **Lines:** 574 · **Fan-out:** 5 · **Fan-in:** 11
- **Imports (internal):** `src/data/connectionGroups.ts`, `src/data/spicyEntitiesMeta.ts`, `src/types/recordEvidence.ts` *(type)*, `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/publicRecords.ts`
- **Imported by:** `src/components/entities/ReceiptChain.tsx`, `src/components/entities/SixDegreesView.tsx`, `src/utils/entities/connectionLists.ts`, `src/utils/entities/ddkGraphClient.ts`, `src/utils/entities/graphEgo.ts`, `src/utils/entities/graphEvidence.test.ts`, `src/utils/entities/graphPaths.ts`, `src/utils/entities/graphSession.test.ts`, `src/utils/entities/graphSession.ts`, `src/utils/entities/worker.ts`, `src/utils/spicyEntitiesGraph.test.ts`

### `src/utils/entities/graphEgo.ts`
- **Layer:** L3 utils · **Lines:** 318 · **Fan-out:** 5 · **Fan-in:** 2
- **Imports (internal):** `src/data/connectionGroups.ts`, `src/data/spicyEntitiesMeta.ts`, `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/graphCore.ts`, `src/utils/entities/standing.ts`
- **Imported by:** `src/utils/entities/graphSession.ts`, `src/utils/spicyEntitiesGraph.test.ts`

### `src/utils/entities/graphEvidence.test.ts`
- **Layer:** L3 utils · **Lines:** 424 · **Fan-out:** 11 · **Fan-in:** 0
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/utils/api.ts`, `src/utils/ddkSearchEngine.ts`, `src/utils/entities/connectionFiles.ts`, `src/utils/entities/ddkGraphClient.ts`, `src/utils/entities/graphCore.ts`, `src/utils/entities/graphFindings.ts`, `src/utils/entities/graphRequest.ts`, `src/utils/entities/publicRecords.ts`, `src/utils/entities/witnessPack.ts`, `src/utils/providerOwnership.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/entities/graphFindings.ts`
- **Layer:** L3 utils · **Lines:** 81 · **Fan-out:** 5 · **Fan-in:** 3
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/types/recordEvidence.ts` *(type)*, `src/utils/entities/graphRequest.ts`, `src/utils/entities/publicRecords.ts`, `src/utils/entities/transport.ts`
- **Imported by:** `src/components/entities/StressTestDrawer.tsx`, `src/server/activity/feedService.ts`, `src/utils/entities/graphEvidence.test.ts`

### `src/utils/entities/graphPathDag.ts`
- **Layer:** L3 utils · **Lines:** 330 · **Fan-out:** 0 · **Fan-in:** 1
- **Imports (internal):** *(none)*
- **Imported by:** `src/utils/entities/graphPaths.ts`

### `src/utils/entities/graphPaths.ts`
- **Layer:** L3 utils · **Lines:** 613 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `src/data/spicyEntitiesMeta.ts`, `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/graphCore.ts`, `src/utils/entities/graphPathDag.ts`, `src/utils/entities/standing.ts`, `src/utils/joinNames.ts`
- **Imported by:** `src/utils/entities/graphSession.ts`, `src/utils/spicyEntitiesGraph.test.ts`

### `src/utils/entities/graphRequest.ts`
- **Layer:** L3 utils · **Lines:** 85 · **Fan-out:** 4 · **Fan-in:** 8
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/utils/api.ts`, `src/utils/ddkFetch.ts`, `src/utils/entities/transport.ts`
- **Imported by:** `src/components/entities/SixDegreesView.tsx`, `src/server/activity/feedService.ts`, `src/utils/connectionFinder.ts`, `src/utils/entities/ddkGraphClient.ts`, `src/utils/entities/graphEvidence.test.ts`, `src/utils/entities/graphFindings.ts`, `src/utils/entities/manifest.ts`, `src/utils/entities/witnessPack.ts`

### `src/utils/entities/graphSession.test.ts`
- **Layer:** L3 utils · **Lines:** 385 · **Fan-out:** 7 · **Fan-in:** 0
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/data/spicyEntitiesMeta.ts`, `src/types/spicyEntities.ts` *(type)*, `src/utils/connectionFinder.ts`, `src/utils/entities/graphCore.ts`, `src/utils/entities/graphSession.ts`, `src/utils/entities/publicRecords.ts`
- **Imports (external):** `node:assert/strict`, `node:crypto`, `node:fs`, `node:test`
- **Imported by:** *(none)*

### `src/utils/entities/graphSession.ts`
- **Layer:** L3 utils · **Lines:** 657 · **Fan-out:** 12 · **Fan-in:** 6
- **Imports (internal):** `src/data/connectionGroups.ts`, `src/data/spicyEntitiesMeta.ts`, `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/csrSlim.ts`, `src/utils/entities/ddkGraphClient.ts`, `src/utils/entities/graphCore.ts`, `src/utils/entities/graphEgo.ts`, `src/utils/entities/graphPaths.ts`, `src/utils/entities/publicRecords.ts`, `src/utils/entities/tableReads.ts`, `src/utils/entities/transport.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `src/components/entities/EgoNetworkPanel.tsx`, `src/components/entities/SixDegreesView.tsx`, `src/utils/connectionFinder.ts` *(dyn)*, `src/utils/entities/graphSession.test.ts`, `src/utils/entities/worker.ts`, `src/utils/spicyEntitiesClient.test.ts`

### `src/utils/entities/manifest.ts`
- **Layer:** L3 utils · **Lines:** 696 · **Fan-out:** 6 · **Fan-in:** 10
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/data/spicyEntitiesMeta.ts`, `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/graphRequest.ts`, `src/utils/entities/shardConfig.ts`, `src/utils/entities/transport.ts`
- **Imported by:** `scripts/check-live-spec.ts`, `src/components/entities/EntitiesExplorerView.tsx`, `src/server/providerOwnership.ts`, `src/server/publish/entityConnectionPacker.ts`, `src/server/publish/entityConnections.ts`, `src/server/publish/entityShardResolver.test.ts`, `src/utils/connectionFinder.ts` *(dyn)*, `src/utils/entities/dossierRelationships.ts`, `src/utils/entities/shardConfig.test.ts`, `src/utils/spicyEntitiesClient.test.ts`

### `src/utils/entities/moreConnections.test.ts`
- **Layer:** L3 utils · **Lines:** 39 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/utils/entities/connectionFiles.ts`, `src/utils/entities/moreConnections.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/entities/moreConnections.ts`
- **Layer:** L3 utils · **Lines:** 76 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `src/data/connectionGroups.ts`, `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/connectionFiles.ts`
- **Imported by:** `src/components/archetype/MoreConnectionsSection.tsx`, `src/utils/entities/moreConnections.test.ts`

### `src/utils/entities/powerDiff.ts`
- **Layer:** L3 utils · **Lines:** 422 · **Fan-out:** 4 · **Fan-in:** 3
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/publicRecords.ts`, `src/utils/entities/transport.ts`
- **Imported by:** `scripts/check-live-spec.ts`, `src/components/entities/PowerDiffView.tsx`, `src/utils/spicyEntitiesClient.test.ts`

### `src/utils/entities/publicRecords.ts`
- **Layer:** L3 utils · **Lines:** 99 · **Fan-out:** 1 · **Fan-in:** 36
- **Imports (internal):** `src/types/recordEvidence.ts` *(type)*
- **Imported by:** `src/components/entities/ActivityRadar.tsx`, `src/components/entities/EntityNameBox.tsx`, `src/components/entities/EntityProfile.tsx`, `src/components/entities/PowerDiffView.tsx`, `src/components/entities/ProviderOwnershipTree.tsx`, `src/components/entities/ReceiptChain.tsx`, `src/components/search/SearchDirectoryMatchesSection.tsx`, `src/components/search/SearchSuggestionRow.tsx`, `src/components/ui/RecordEvidence.tsx`, `src/server/directory.ts`, `src/server/dossiers/archetypes/entityGraphDossier.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/parquetLoaders.ts`, `src/server/graph/recordDirectory.ts`, `src/server/graph/recordScope.ts`, `src/server/providerOwnership.ts`, `src/server/publish/entityConnections.ts`, `src/utils/connectionFile.ts`, `src/utils/ddkSearchEngine.ts`, `src/utils/entities/connectionFiles.ts`, `src/utils/entities/ddkGraphClient.ts`, `src/utils/entities/dossier.ts`, `src/utils/entities/dossierHelpers.ts`, `src/utils/entities/dossierRelationships.ts`, `src/utils/entities/graphCore.ts`, `src/utils/entities/graphEvidence.test.ts`, `src/utils/entities/graphFindings.ts`, `src/utils/entities/graphSession.test.ts`, `src/utils/entities/graphSession.ts`, `src/utils/entities/powerDiff.ts`, `src/utils/entities/tableReads.ts`, `src/utils/entities/witnessPack.ts`, `src/utils/entities/worker.ts`, `src/utils/multiCatalogClient.ts`, `src/utils/providerOwnership.ts`, `src/utils/siteSearch.ts`

### `src/utils/entities/shardConfig.test.ts`
- **Layer:** L3 utils · **Lines:** 872 · **Fan-out:** 6 · **Fan-in:** 0
- **Imports (internal):** `src/server/publish/entityConnections.ts`, `src/utils/entities/connectionFiles.ts`, `src/utils/entities/dossier.ts`, `src/utils/entities/manifest.ts`, `src/utils/entities/shardConfig.ts`, `src/utils/siteData.ts`
- **Imports (external):** `node:assert/strict`, `node:test`, `node:zlib`
- **Imported by:** *(none)*

### `src/utils/entities/shardConfig.ts`
- **Layer:** L3 utils · **Lines:** 527 · **Fan-out:** 4 · **Fan-in:** 6
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/transport.ts`, `src/utils/siteData.ts`
- **Imported by:** `src/server/publish/entityConnections.ts`, `src/server/publish/entityShardResolver.test.ts`, `src/server/publish/entityShardResolver.ts`, `src/utils/entities/connectionFiles.ts`, `src/utils/entities/manifest.ts`, `src/utils/entities/shardConfig.test.ts`

### `src/utils/entities/standing.test.ts`
- **Layer:** L3 utils · **Lines:** 75 · **Fan-out:** 4 · **Fan-in:** 0
- **Imports (internal):** `src/server/publish/entityConnectionPacker.ts`, `src/utils/entities/connectionFiles.ts`, `src/utils/entities/format.ts`, `src/utils/entities/standing.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/entities/standing.ts`
- **Layer:** L3 utils · **Lines:** 80 · **Fan-out:** 1 · **Fan-in:** 6
- **Imports (internal):** `src/utils/entities/dossierHelpers.ts`
- **Imported by:** `src/server/publish/entityConnectionPacker.ts`, `src/utils/entities/dossierRelationships.ts`, `src/utils/entities/format.ts`, `src/utils/entities/graphEgo.ts`, `src/utils/entities/graphPaths.ts`, `src/utils/entities/standing.test.ts`

### `src/utils/entities/tableReads.ts`
- **Layer:** L3 utils · **Lines:** 330 · **Fan-out:** 4 · **Fan-in:** 5
- **Imports (internal):** `src/data/spicyEntitiesMeta.ts`, `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/publicRecords.ts`, `src/utils/entities/transport.ts`
- **Imports (external):** `hyparquet`
- **Imported by:** `src/utils/entities/dossier.ts`, `src/utils/entities/dossierHelpers.ts`, `src/utils/entities/dossierRelationships.ts`, `src/utils/entities/graphSession.ts`, `src/utils/spicyEntitiesClient.test.ts`

### `src/utils/entities/transport.ts`
- **Layer:** L3 utils · **Lines:** 750 · **Fan-out:** 6 · **Fan-in:** 31
- **Imports (internal):** `src/data/spicyEntitiesMeta.ts`, `src/types/spicyEntities.ts` *(type)*, `src/utils/api.ts`, `src/utils/ddkFetch.ts`, `src/utils/entities/evidenceSources.ts`, `src/utils/entities/exactParquet.ts`
- **Imports (external):** `hyparquet`, `hyparquet-compressors`
- **Imported by:** `src/components/archetype/DossierSources.tsx`, `src/components/entities/EntityDossierView.tsx`, `src/components/entities/EntityLink.tsx`, `src/components/entities/EvidenceReceiptList.tsx`, `src/components/entities/SixDegreesView.tsx`, `src/server/core/entityBlocks.ts`, `src/server/graph/recordScope.ts`, `src/server/providerOwnership.ts`, `src/server/publish/entityConnectionPacker.ts`, `src/server/publish/entityConnections.ts`, `src/server/publish/entityShardResolver.test.ts`, `src/server/publish/entityShardResolver.ts`, `src/utils/connectionFinder.ts`, `src/utils/ddkSearchEngine.ts`, `src/utils/entities/connectionFiles.ts`, `src/utils/entities/connectionLists.ts`, `src/utils/entities/csrSlim.ts`, `src/utils/entities/ddkGraphClient.ts`, `src/utils/entities/dossier.ts`, `src/utils/entities/dossierHelpers.ts`, `src/utils/entities/dossierRelationships.ts`, `src/utils/entities/graphFindings.ts`, `src/utils/entities/graphRequest.ts`, `src/utils/entities/graphSession.ts`, `src/utils/entities/manifest.ts`, `src/utils/entities/powerDiff.ts`, `src/utils/entities/shardConfig.ts`, `src/utils/entities/tableReads.ts`, `src/utils/entities/witnessPack.ts`, `src/utils/entities/worker.ts`, `src/utils/spicyEntitiesClient.test.ts`

### `src/utils/entities/witnessPack.ts`
- **Layer:** L3 utils · **Lines:** 66 · **Fan-out:** 6 · **Fan-in:** 3
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/types/recordEvidence.ts` *(type)*, `src/utils/entities/format.ts`, `src/utils/entities/graphRequest.ts`, `src/utils/entities/publicRecords.ts`, `src/utils/entities/transport.ts`
- **Imported by:** `src/components/entities/RecordEvidence.test.tsx`, `src/components/VerifyAndCiteDrawer.tsx`, `src/utils/entities/graphEvidence.test.ts`

### `src/utils/entities/worker.ts`
- **Layer:** L3 utils · **Lines:** 137 · **Fan-out:** 6 · **Fan-in:** 2
- **Imports (internal):** `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/graphCore.ts`, `src/utils/entities/graphSession.ts`, `src/utils/entities/publicRecords.ts`, `src/utils/entities/transport.ts`, `src/utils/ttlCache.ts`
- **Imported by:** `src/utils/entities/workerBridge.ts` *(type)*, `src/utils/spicyEntitiesGraph.test.ts`

### `src/utils/entities/workerBridge.ts`
- **Layer:** L3 utils · **Lines:** 72 · **Fan-out:** 1 · **Fan-in:** 2
- **Imports (internal):** `src/utils/entities/worker.ts` *(type)*
- **Imported by:** `src/components/entities/EgoNetworkPanel.tsx`, `src/components/entities/SixDegreesView.tsx`

### `src/utils/entityGraphMatching.test.ts`
- **Layer:** L3 utils · **Lines:** 154 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/types/graph.ts` *(type)*, `src/utils/entityGraphMatching.ts`, `src/utils/graphKernel.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/entityGraphMatching.ts`
- **Layer:** L3 utils · **Lines:** 82 · **Fan-out:** 1 · **Fan-in:** 8
- **Imports (internal):** `src/types/graph.ts` *(type)*
- **Imported by:** `src/server/dossiers/archetypes/entityGraphResolver.ts`, `src/server/graph/directoryReader.ts`, `src/server/graph/entityRelationships.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/utils/csrNeighborhoodAnalysis.ts`, `src/utils/entityGraphMatching.test.ts`, `src/utils/relationshipGrouping.ts`, `src/utils/relationshipPages.ts`

### `src/utils/entityLinkResolver.test.ts`
- **Layer:** L3 utils · **Lines:** 219 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/entityLinkResolver.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/entityLinkResolver.ts`
- **Layer:** L3 utils · **Lines:** 192 · **Fan-out:** 4 · **Fan-in:** 2
- **Imports (internal):** `src/types/navigation.ts` *(type)*, `src/utils/destinationModel.ts`, `src/utils/officialRecordLinks.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `src/components/CivicLink.tsx`, `src/utils/entityLinkResolver.test.ts`

### `src/utils/executiveOrderAnnex.ts`
- **Layer:** L3 utils · **Lines:** 78 · **Fan-out:** 1 · **Fan-in:** 1
- **Imports (internal):** `src/types/entities.ts` *(type)*
- **Imported by:** `src/utils/executiveOrderParser.ts`

### `src/utils/executiveOrderParser.test.ts`
- **Layer:** L3 utils · **Lines:** 191 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/executiveOrderParser.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/executiveOrderParser.ts`
- **Layer:** L3 utils · **Lines:** 283 · **Fan-out:** 3 · **Fan-in:** 5
- **Imports (internal):** `src/types/entities.ts` *(type)*, `src/utils/executiveOrderAnnex.ts`, `src/utils/executiveOrderReferences.ts`
- **Imported by:** `src/components/blocks/eo/EoReferencesSection.tsx`, `src/components/blocks/eo/eoSections.test.tsx`, `src/server/dossiers/archetypes/executiveOrderDossier.ts`, `src/utils/batch1Records.test.ts`, `src/utils/executiveOrderParser.test.ts`

### `src/utils/executiveOrderReferences.test.ts`
- **Layer:** L3 utils · **Lines:** 83 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/executiveOrderReferences.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/executiveOrderReferences.ts`
- **Layer:** L3 utils · **Lines:** 373 · **Fan-out:** 2 · **Fan-in:** 2
- **Imports (internal):** `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/utils/executiveOrderParser.ts`, `src/utils/executiveOrderReferences.test.ts`

### `src/utils/explorerBlocks.test.ts`
- **Layer:** L3 utils · **Lines:** 118 · **Fan-out:** 4 · **Fan-in:** 0
- **Imports (internal):** `src/utils/billExplorer.ts`, `src/utils/explorerBlocks.ts`, `src/utils/explorerPages.ts` *(type)*, `src/utils/explorerRows.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/explorerBlocks.ts`
- **Layer:** L3 utils · **Lines:** 162 · **Fan-out:** 4 · **Fan-in:** 3
- **Imports (internal):** `src/utils/billExplorer.ts`, `src/utils/explorerPages.ts` *(type)*, `src/utils/explorerRows.ts`, `src/utils/siteData.ts`
- **Imported by:** `src/server/publish/sitePages.ts`, `src/utils/explorerBlocks.test.ts`, `src/utils/explorerPages.ts`

### `src/utils/explorerPages.ts`
- **Layer:** L3 utils · **Lines:** 190 · **Fan-out:** 9 · **Fan-in:** 9
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/types/entities.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/billExplorer.ts`, `src/utils/coverageDisplay.ts`, `src/utils/downloadFile.ts`, `src/utils/explorerBlocks.ts`, `src/utils/explorerRows.ts`, `src/utils/tableCsv.ts`
- **Imported by:** `src/components/blocks/explorer/ExplorerFilterBar.tsx` *(type)*, `src/components/blocks/table/dashboardTables.test.tsx` *(type)*, `src/hooks/useLiveExplorer.ts`, `src/server/explorers/explorerService.ts`, `src/server/publish/sitePages.ts`, `src/utils/explorerBlocks.test.ts` *(type)*, `src/utils/explorerBlocks.ts` *(type)*, `src/utils/multiCatalogClient.ts`, `src/utils/tableCsv.test.ts`

### `src/utils/explorerRows.ts`
- **Layer:** L3 utils · **Lines:** 175 · **Fan-out:** 1 · **Fan-in:** 6
- **Imports (internal):** `src/types/visualizations.ts` *(type)*
- **Imported by:** `src/server/explorers/explorerCore.ts`, `src/utils/billExplorer.ts`, `src/utils/explorerBlocks.test.ts`, `src/utils/explorerBlocks.ts`, `src/utils/explorerPages.ts`, `src/utils/multiCatalogClient.ts` *(type)*

### `src/utils/federalAgencyMatching.ts`
- **Layer:** L3 utils · **Lines:** 475 · **Fan-out:** 0 · **Fan-in:** 15
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/agencyRecordRules.ts`, `src/server/dossiers/archetypes/agencyPage.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/dossiers/archetypes/federalAgencyMatching.ts`, `src/server/dossiers/linkValidator.ts`, `src/server/explorers/datasets/rulemakingExplorer.ts`, `src/server/graph/entityRelationships.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/server/insights/core/rulemakingInsight.ts` *(type)*, `src/server/oiraAgencies.ts`, `src/server/openCommentPeriods.ts`, `src/server/publish/searchNames.ts`, `src/utils/batch1Records.test.ts` *(dyn)*, `src/utils/federalAgencyProfile.test.ts`, `src/utils/federalAgencyProfile.ts`

### `src/utils/federalAgencyProfile.test.ts`
- **Layer:** L3 utils · **Lines:** 554 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/utils/federalAgencyMatching.ts`, `src/utils/federalAgencyProfile.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/federalAgencyProfile.ts`
- **Layer:** L3 utils · **Lines:** 456 · **Fan-out:** 4 · **Fan-in:** 8
- **Imports (internal):** `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/dossierFacts.ts`, `src/utils/federalAgencyMatching.ts`
- **Imported by:** `src/server/dossiers/archetypes/entityGraphResolver.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/dossiers/archetypes/federalAgencyMatching.ts`, `src/server/dossiers/archetypes/federalAgencyTables.ts`, `src/server/graph/graphIndexBuilders.ts`, `src/utils/federalAgencyProfile.test.ts`, `src/utils/relationshipGrouping.test.ts` *(dyn)*, `src/utils/relationshipPages.ts`

### `src/utils/federalCourtLabels.ts`
- **Layer:** L3 utils · **Lines:** 62 · **Fan-out:** 0 · **Fan-in:** 1
- **Imports (internal):** *(none)*
- **Imported by:** `src/utils/civicLabelFormatters.ts`

### `src/utils/federationGraph.test.ts`
- **Layer:** L3 utils · **Lines:** 262 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/federationGraph.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/federationGraph.ts`
- **Layer:** L3 utils · **Lines:** 797 · **Fan-out:** 2 · **Fan-in:** 8
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/types/catalog.ts` *(type)*
- **Imported by:** `scripts/check-schemas.ts`, `src/hooks/useDdkDrawerState.ts`, `src/server/graph/graphStore.ts`, `src/utils/drawerSnippetBuilder.test.ts` *(type)*, `src/utils/drawerSnippetBuilder.ts`, `src/utils/federationGraph.test.ts`, `src/utils/precomputedTrails.test.ts`, `src/utils/precomputedTrails.ts`

### `src/utils/formatters.test.ts`
- **Layer:** L3 utils · **Lines:** 97 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/formatters.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/formatters.ts`
- **Layer:** L3 utils · **Lines:** 364 · **Fan-out:** 1 · **Fan-in:** 61
- **Imports (internal):** `src/types/graph.ts` *(type)*
- **Imported by:** `src/components/AboutView.tsx`, `src/components/archetype/DossierSources.tsx`, `src/components/blocks/explorer/ExplorerFilterBar.tsx`, `src/components/blocks/ProportionalBarBlock.tsx`, `src/components/blocks/tracer/TracerPathTab.tsx`, `src/components/DashboardsIndexView.tsx`, `src/components/drawer/DrawerTablesAndJoinsPanel.tsx`, `src/components/entities/EntityProfile.tsx`, `src/components/entities/SixDegreesView.tsx`, `src/components/home/HomeCatalogAccessStrip.tsx`, `src/components/InsightDashboardView.tsx`, `src/components/topic/TopicSections.tsx`, `src/hooks/useArchetypeDossier.ts`, `src/server/crsTopicSummary.ts`, `src/server/crsTopicTables.ts`, `src/server/dossiers/archetypes/companyLobbying.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts`, `src/server/dossiers/archetypes/federalAwardTotals.ts`, `src/server/dossiers/archetypes/healthcareProviderDossier.ts`, `src/server/dossiers/archetypes/hospitalResearchDossier.ts`, `src/server/dossiers/archetypes/memberCampaignMoney.ts`, `src/server/dossiers/archetypes/nonprofit527Dossier.ts`, `src/server/dossiers/archetypes/pacCommitteeDossier.ts`, `src/server/dossiers/archetypes/partDDrugDossier.ts`, `src/server/dossiers/definedRecords/country.ts`, `src/server/dossiers/definedRecords/nonprofit.ts`, `src/server/explorers/datasets/awardRecipients.ts`, `src/server/explorers/datasets/budgetExplorer.ts`, `src/server/explorers/datasets/corporateDistressExplorer.ts`, `src/server/explorers/datasets/ownershipInterlocksExplorer.ts`, `src/server/explorers/datasets/preFlaggedConflictsExplorer.ts`, `src/server/explorers/lifecycleExplorer.ts`, `src/server/graph/graphQueries.ts`, `src/server/graph/graphTransforms.test.ts`, `src/server/insiderTrades.ts`, `src/server/insights/core/budgetInsight.ts`, `src/server/insights/core/healthcareInsight.ts`, `src/server/insights/core/moneyInsight.ts`, `src/server/insights/core/moneyTables.ts`, `src/server/insights/core/outsideSpending.ts`, `src/server/insights/expanded/catalogIntegrityExpandedInsight.ts`, `src/server/insights/expanded/preFlaggedConflictsExpandedInsight.ts`, `src/server/insights/extended/awardRecipients.ts`, `src/server/insights/extended/campaignFundraisers.ts`, `src/server/insights/extended/foreignFootprint.ts`, `src/server/insights/extended/nonprofitGrantFlow.ts`, `src/server/insights/extended/officeSpending.ts`, `src/server/insights/extended/providerIntegrity.ts`, `src/server/insights/insightStats.ts`, `src/server/reportedText.ts`, `src/utils/civicLabelFormatters.test.ts`, `src/utils/csrGraphPaths.ts`, `src/utils/csrNeighborhoodAnalysis.ts`, `src/utils/entities/format.ts`, `src/utils/formatters.test.ts`, `src/utils/graphKernel.test.ts` *(dyn)*, `src/utils/graphKernel.ts`, `src/utils/relationshipGrouping.ts`, `src/utils/relationshipPages.ts`, `src/utils/tableCsv.ts`

### `src/utils/glossaryTerms.test.ts`
- **Layer:** L3 utils · **Lines:** 96 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/data/glossaryTerms.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/graphKernel.test.ts`
- **Layer:** L3 utils · **Lines:** 476 · **Fan-out:** 8 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/data/dashboardDirectory.ts`, `src/data/expandedInsightsRegistry.ts`, `src/types/graph.ts` *(type)*, `src/utils/dataTypeVisuals.ts` *(dyn)*, `src/utils/formatters.ts` *(dyn)*, `src/utils/graphKernel.ts`, `src/utils/parquetRangeReader.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/graphKernel.ts`
- **Layer:** L3 utils · **Lines:** 443 · **Fan-out:** 3 · **Fan-in:** 13
- **Imports (internal):** `src/types/graph.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/formatters.ts`
- **Imported by:** `src/components/blocks/tracer/TracerPathTab.tsx`, `src/server/discovery.test.ts`, `src/server/dossiers/archetypes/federalAgencyDossier.ts`, `src/server/dossiers/linkValidator.test.ts`, `src/server/graph/graphQueries.ts`, `src/server/graph/graphStore.ts`, `src/server/graph/graphTypes.ts` *(type)*, `src/server/graph/recordDirectory.ts`, `src/server/insights/expanded/expandedTransforms.test.ts`, `src/server/publish/billPageFiles.test.ts`, `src/utils/batch1Records.test.ts`, `src/utils/entityGraphMatching.test.ts`, `src/utils/graphKernel.test.ts`

### `src/utils/groupBy.ts`
- **Layer:** L3 utils · **Lines:** 12 · **Fan-out:** 0 · **Fan-in:** 4
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/dossiers/archetypes/companyLobbying.ts`, `src/server/publish/nameAnswers.ts`, `src/server/publish/searchNames.ts`, `src/utils/agencyChanges.ts`

### `src/utils/hearingCopies.ts`
- **Layer:** L3 utils · **Lines:** 19 · **Fan-out:** 1 · **Fan-in:** 3
- **Imports (internal):** `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dossiers/archetypes/hearingVideoDossier.ts`, `src/server/dossiers/archetypes/placesMoneyAndLaws.test.ts`, `src/server/explorers/datasets/hearingIntelligenceExplorer.ts`

### `src/utils/hearingDate.test.ts`
- **Layer:** L3 utils · **Lines:** 17 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/hearingDate.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/hearingDate.ts`
- **Layer:** L3 utils · **Lines:** 21 · **Fan-out:** 1 · **Fan-in:** 5
- **Imports (internal):** `src/utils/civicPrimitives.ts`
- **Imported by:** `src/server/dossiers/archetypes/hearingVideoDossier.ts`, `src/server/explorers/datasets/hearingIntelligenceExplorer.ts`, `src/server/publish/meetingVideos.ts`, `src/server/publish/recordLists.ts`, `src/utils/hearingDate.test.ts`

### `src/utils/homepageFormatting.test.ts`
- **Layer:** L3 utils · **Lines:** 192 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/utils/homepageFormatting.ts`, `src/utils/sourceTableNames.ts`
- **Imports (external):** `node:assert/strict`, `node:fs`, `node:path`, `node:test`
- **Imported by:** *(none)*

### `src/utils/homepageFormatting.ts`
- **Layer:** L3 utils · **Lines:** 354 · **Fan-out:** 7 · **Fan-in:** 34
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/citation.ts`, `src/utils/civicPrimitives.ts`, `src/utils/joinNames.ts`, `src/utils/sourceTableNames.ts`
- **Imported by:** `scripts/checkIaPart3.ts`, `src/components/ActivityPageView.tsx`, `src/components/ActivityRow.tsx`, `src/components/archetype/buildRecordCharts.ts`, `src/components/blocks/CatalogTablesBlock.tsx`, `src/components/blocks/ComparisonChartBlock.tsx`, `src/components/blocks/statTileProps.ts`, `src/components/blocks/UnifiedLiveExplorerBlock.tsx`, `src/components/drawer/DrawerOutputPanel.tsx`, `src/components/drawer/DrawerTablesAndJoinsPanel.tsx`, `src/components/drawer/DrawerTrailsPanel.tsx`, `src/components/home/HomeDashboardCard.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/sources/SourceDetailView.tsx`, `src/components/sources/SourcesIndexView.tsx`, `src/components/topic/TopicSections.tsx`, `src/components/TopicsIndexView.tsx`, `src/components/ui/SourceLine.tsx`, `src/hooks/useDdkDrawerState.ts`, `src/server/committeeReports.ts`, `src/server/directory.ts`, `src/server/dossiers/archetypes/entityGraphNarrative.ts`, `src/server/dossiers/archetypes/hearingVideoDossier.ts`, `src/server/dossiers/archetypes/meetingVideos.ts`, `src/server/insights/mergedInsights.sources.test.ts`, `src/server/insights/mergedInsights.ts`, `src/utils/atAGlanceSummary.ts`, `src/utils/congressCalendar.ts`, `src/utils/dashboardUx.test.ts`, `src/utils/homepageFormatting.test.ts`, `src/utils/profileAtAGlance.ts`, `src/utils/readerText.ts`, `src/utils/recordDates.ts`, `src/utils/sourceCoverage.ts`

### `src/utils/joinNames.ts`
- **Layer:** L3 utils · **Lines:** 18 · **Fan-out:** 0 · **Fan-in:** 47
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/archetype/MoreConnectionsSection.tsx`, `src/components/archetype/UnreadSourcesNotice.tsx`, `src/components/entities/DerivedControllerCard.tsx`, `src/components/entities/EgoNetworkPanel.tsx`, `src/components/entities/EntitiesExplorerView.tsx`, `src/components/entities/EntityDossierView.tsx`, `src/components/entities/EntityNameBox.tsx`, `src/components/entities/EntityProfile.tsx`, `src/components/entities/EntityProfileHeader.tsx`, `src/components/entities/EvidenceReceiptList.tsx`, `src/components/entities/PowerDiffView.tsx`, `src/components/entities/ReceiptChain.tsx`, `src/components/topic/TopicSections.tsx`, `src/server/activity/feedAssembly.ts`, `src/server/activity/streams/gaoRecommendationsStream.ts`, `src/server/crsTopicSummary.ts`, `src/server/dossiers/archetypes/committeeActivity.ts`, `src/server/dossiers/archetypes/companyEnforcement.ts`, `src/server/dossiers/archetypes/companyInsiderTrades.ts`, `src/server/dossiers/archetypes/corporateFamilyEnricher.ts`, `src/server/dossiers/archetypes/entityGraphNarrative.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/archetypes/foreignPrincipalDossier.ts`, `src/server/dossiers/archetypes/judgeDisclosures.ts`, `src/server/dossiers/definedRecords/agencyLawsuit.ts`, `src/server/dossiers/definedRecords/cfrPart.ts`, `src/server/dossiers/definedRecords/country.ts`, `src/server/dossiers/definedRecords/docket.ts`, `src/server/dossiers/definedRecords/fccProceeding.ts`, `src/server/dossiers/definedRecords/gaoReport.ts`, `src/server/dossiers/definedRecords/lawChanges.ts`, `src/server/dossiers/definedRecords/nonprofit.ts`, `src/server/dossiers/definedRecords/rollCallVote.ts`, `src/server/dossiers/definedRecords/sanction.ts`, `src/server/dossiers/definedRecords/usCodeSection.ts`, `src/server/insights/core/moneyInsight.ts`, `src/server/insights/expanded/hearingIntelligenceExpandedInsight.ts`, `src/server/insights/expanded/ownershipInterlocksExpandedInsight.ts`, `src/server/insights/extended/corporateDistress.ts`, `src/server/insights/extended/loperBrightRisk.ts`, `src/server/insights/extended/threeBranchTrading.ts`, `src/utils/agencyChanges.ts`, `src/utils/entities/ddkGraphClient.ts`, `src/utils/entities/format.ts`, `src/utils/entities/graphPaths.ts`, `src/utils/homepageFormatting.ts`, `src/utils/profileAtAGlance.ts`

### `src/utils/liveInsightsClient.ts`
- **Layer:** L3 utils · **Lines:** 35 · **Fan-out:** 3 · **Fan-in:** 1
- **Imports (internal):** `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/siteData.ts`
- **Imported by:** `src/hooks/useCivicAppBootstrap.ts`

### `src/utils/moduleLoadError.test.ts`
- **Layer:** L3 utils · **Lines:** 11 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/moduleLoadError.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/moduleLoadError.ts`
- **Layer:** L3 utils · **Lines:** 24 · **Fan-out:** 0 · **Fan-in:** 3
- **Imports (internal):** *(none)*
- **Imported by:** `src/components/ErrorBoundary.tsx`, `src/utils/moduleLoadError.test.ts`, `src/utils/pageNextQuestions.test.ts`

### `src/utils/multiCatalogClient.ts`
- **Layer:** L3 utils · **Lines:** 301 · **Fan-out:** 17 · **Fan-in:** 20
- **Imports (internal):** `src/types/catalog.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/recordLists.ts` *(type)*, `src/types/sources.ts` *(type)*, `src/utils/connectionFinder.ts` *(dyn)*, `src/utils/entities/publicRecords.ts`, `src/utils/explorerPages.ts`, `src/utils/explorerRows.ts` *(type)*, `src/utils/precomputedTrails.ts`, `src/utils/recordPages.ts`, `src/utils/relationshipPages.ts`, `src/utils/siteData.ts`, `src/utils/siteSearch.ts` *(dyn)*, `src/utils/topicSlug.ts`, `src/utils/userSafeError.ts`
- **Imported by:** `scripts/check-data.ts`, `scripts/checkSite.ts`, `src/components/archetype/MemberVotesSection.tsx`, `src/components/blocks/tracer/TracerNodeAutocomplete.tsx`, `src/components/blocks/tracer/TracerPathTab.tsx` *(type)*, `src/components/records/RecordTypeView.tsx`, `src/components/SearchResultsView.test.tsx`, `src/components/sources/SourceDetailView.tsx`, `src/components/sources/SourcesIndexView.tsx`, `src/hooks/searchRequests.test.ts`, `src/hooks/searchRequests.ts`, `src/hooks/useArchetypeDossier.ts`, `src/hooks/useCivicAppBootstrap.ts`, `src/hooks/useConnectionTracer.ts`, `src/hooks/useDdkDrawerState.ts`, `src/hooks/useLiveExplorer.ts`, `src/hooks/useTopicBriefing.ts`, `src/main.tsx`, `src/server/recordOpenings.test.ts`, `src/test/servedParts.ts`

### `src/utils/nameLookup.ts`
- **Layer:** L3 utils · **Lines:** 35 · **Fan-out:** 4 · **Fan-in:** 5
- **Imports (internal):** `src/data/cfrCitations.ts`, `src/types/nameLookup.ts` *(type)*, `src/utils/searchQuery.ts`, `src/utils/siteData.ts`
- **Imported by:** `src/components/archetype/AgencyHistorySection.tsx`, `src/components/search/NameAnswerCard.tsx`, `src/server/publish/nameAnswers.test.ts`, `src/server/publish/nameAnswers.ts`, `src/utils/siteSearch.ts`

### `src/utils/nextQuestions.coverage.test.ts`
- **Layer:** L3 utils · **Lines:** 52 · **Fan-out:** 4 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardCatalog.ts`, `src/types/entities.ts` *(type)*, `src/utils/dashboardNextQuestions.ts`, `src/utils/recordNextQuestions.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/officialRecordLinks.test.ts`
- **Layer:** L3 utils · **Lines:** 63 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/types/navigation.ts` *(type)*, `src/utils/officialRecordLinks.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/officialRecordLinks.ts`
- **Layer:** L3 utils · **Lines:** 124 · **Fan-out:** 6 · **Fan-in:** 18
- **Imports (internal):** `src/data/recordDefinitions.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/districtParser.ts`, `src/utils/officialUrlComposer.ts`
- **Imported by:** `scripts/dataTruthRepairs.ts`, `scripts/readerSweeps.ts`, `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/archetype/DossierHeader.tsx`, `src/components/archetype/DossierRelationshipGroupRow.tsx`, `src/components/blocks/eo/EoReferencesSection.tsx`, `src/components/blocks/RuleTimingBlock.tsx`, `src/components/blocks/table/DataTableCell.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/records/RecordTypeView.tsx`, `src/components/topic/TopicSections.tsx`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/popularActDossier.ts`, `src/server/dossiers/definedRecords/rulesAndLaws.test.ts`, `src/server/dossiers/linkValidator.test.ts`, `src/server/insights/core/rulemakingInsight.ts`, `src/utils/entityLinkResolver.ts`, `src/utils/officialRecordLinks.test.ts`

### `src/utils/officialUrlComposer.test.ts`
- **Layer:** L3 utils · **Lines:** 292 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/officialUrlComposer.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/officialUrlComposer.ts`
- **Layer:** L3 utils · **Lines:** 541 · **Fan-out:** 3 · **Fan-in:** 30
- **Imports (internal):** `src/data/docketNumbers.ts`, `src/data/recordDefinitions.ts`, `src/utils/civicPrimitives.ts`
- **Imported by:** `scripts/check-links.ts`, `src/components/ActionDestination.tsx`, `src/components/archetype/DossierHeader.tsx`, `src/components/archetype/DossierLead.tsx`, `src/components/archetype/DossierRelationshipGroupRow.tsx`, `src/components/blocks/CourtCoalitionsBlock.tsx`, `src/components/blocks/eo/EoReferencesSection.tsx`, `src/components/blocks/RuleTimingBlock.tsx`, `src/server/activity/streams/crsReportsStream.ts`, `src/server/activity/streams/executiveOrdersStream.ts`, `src/server/activity/streams/fccStream.ts`, `src/server/activity/streams/gaoRecommendationsStream.ts`, `src/server/discovery.test.ts`, `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts`, `src/server/dossiers/archetypes/executiveOrderDossier.ts`, `src/server/dossiers/archetypes/federalAgencyTables.ts`, `src/server/dossiers/archetypes/federalRuleDossier.ts`, `src/server/dossiers/archetypes/popularActDossier.ts`, `src/server/dossiers/definedRecords/fccProceeding.ts`, `src/server/graph/agencyActivitySlices.ts`, `src/server/graph/eoArchive.ts`, `src/server/insights/core/budgetInsight.ts`, `src/server/insights/expanded/popularActChurnExpandedInsight.ts`, `src/server/insights/extended/execLegFriction.ts`, `src/server/insights/extended/gaoOversight.ts`, `src/server/insights/extended/telecomIndependent.ts`, `src/utils/billExplorer.ts`, `src/utils/entityLinkResolver.ts`, `src/utils/officialRecordLinks.ts`, `src/utils/officialUrlComposer.test.ts`

### `src/utils/organizationNames.test.ts`
- **Layer:** L3 utils · **Lines:** 54 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/organizationNames.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/organizationNames.ts`
- **Layer:** L3 utils · **Lines:** 120 · **Fan-out:** 1 · **Fan-in:** 11
- **Imports (internal):** `src/utils/districtParser.ts`
- **Imported by:** `scripts/dataTruthCases.ts`, `src/server/activity/streams/courtDocketsStream.ts`, `src/server/activity/streams/fccStream.ts`, `src/server/core/fccFilings.ts`, `src/server/dossiers/definedRecords/agencyLawsuit.ts`, `src/server/dossiers/definedRecords/definedRecords.test.ts`, `src/server/dossiers/definedRecords/docket.ts`, `src/server/explorers/datasets/telecomIndependentExplorer.ts`, `src/server/graph/graphStore.ts`, `src/server/publish/recordLists.ts`, `src/utils/organizationNames.test.ts`

### `src/utils/pageNextQuestions.test.ts`
- **Layer:** L3 utils · **Lines:** 88 · **Fan-out:** 4 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/types/entities.ts` *(type)*, `src/utils/moduleLoadError.ts`, `src/utils/pageNextQuestions.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/pageNextQuestions.ts`
- **Layer:** L3 utils · **Lines:** 188 · **Fan-out:** 6 · **Fan-in:** 16
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/data/recordDefinitions.ts`, `src/types/entities.ts` *(type)*, `src/utils/dashboardNextQuestions.ts`, `src/utils/destinationModel.ts`, `src/utils/searchMatching.ts`
- **Imported by:** `src/components/about/AiGuideView.tsx`, `src/components/about/MoreHelpView.tsx`, `src/components/AboutView.tsx`, `src/components/ActivityPageView.tsx`, `src/components/DashboardsIndexView.tsx`, `src/components/entities/EntitiesExplorerView.tsx`, `src/components/GlossaryView.tsx`, `src/components/NotFoundView.tsx`, `src/components/records/RecordTypeView.tsx`, `src/components/report/ReportView.tsx`, `src/components/SearchHomeView.tsx`, `src/components/SearchResultsView.tsx`, `src/components/sources/SourceDetailView.tsx`, `src/components/sources/SourcesIndexView.tsx`, `src/components/TopicsIndexView.tsx`, `src/utils/pageNextQuestions.test.ts`

### `src/utils/parquetRangeReader.ts`
- **Layer:** L3 utils · **Lines:** 65 · **Fan-out:** 1 · **Fan-in:** 6
- **Imports (internal):** `src/utils/ddkFetch.ts`
- **Imported by:** `scripts/check-schemas.ts`, `scripts/sourceTables.ts`, `src/server/core/parquetSlice.ts`, `src/server/graph/parquetLoaders.ts`, `src/utils/csrGraphIndex.ts`, `src/utils/graphKernel.test.ts`

### `src/utils/popularActsMerge.test.ts`
- **Layer:** L3 utils · **Lines:** 198 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/popularActsMerge.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/popularActsMerge.ts`
- **Layer:** L3 utils · **Lines:** 206 · **Fan-out:** 0 · **Fan-in:** 5
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/dossiers/archetypes/popularActMatching.ts`, `src/server/explorers/datasets/popularActChurnExplorer.ts`, `src/server/graph/graphQueries.ts`, `src/server/insights/expanded/popularActChurnExpandedInsight.ts`, `src/utils/popularActsMerge.test.ts`

### `src/utils/precomputedTrails.test.ts`
- **Layer:** L3 utils · **Lines:** 439 · **Fan-out:** 6 · **Fan-in:** 0
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/data/dashboardCatalog.ts`, `src/types/catalog.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/utils/federationGraph.ts`, `src/utils/precomputedTrails.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/precomputedTrails.ts`
- **Layer:** L3 utils · **Lines:** 695 · **Fan-out:** 5 · **Fan-in:** 5
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/types/catalog.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/federationGraph.ts`
- **Imported by:** `src/App.tsx`, `src/server/liveDataReadiness.test.ts`, `src/server/precomputedTrailsService.ts`, `src/utils/multiCatalogClient.ts`, `src/utils/precomputedTrails.test.ts`

### `src/utils/profileAtAGlance.leads.test.ts`
- **Layer:** L3 utils · **Lines:** 105 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/types/entities.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/utils/profileAtAGlance.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/profileAtAGlance.organizations.test.ts`
- **Layer:** L3 utils · **Lines:** 175 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/types/entities.ts` *(type)*, `src/utils/profileAtAGlance.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/profileAtAGlance.ts`
- **Layer:** L3 utils · **Lines:** 592 · **Fan-out:** 12 · **Fan-in:** 5
- **Imports (internal):** `src/data/recordTypeLabels.ts`, `src/types/entities.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/districtParser.ts`, `src/utils/dossierFacts.ts`, `src/utils/homepageFormatting.ts`, `src/utils/joinNames.ts`, `src/utils/readerText.ts`, `src/utils/recordDates.ts`, `src/utils/relationshipGrouping.ts`
- **Imported by:** `src/server/dossiers/archetypes/peopleAndProviders.test.ts`, `src/utils/atAGlanceSummary.ts`, `src/utils/profileAtAGlance.leads.test.ts`, `src/utils/profileAtAGlance.organizations.test.ts`, `src/utils/profileCopy.test.ts`

### `src/utils/profileCopy.test.ts`
- **Layer:** L3 utils · **Lines:** 474 · **Fan-out:** 9 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardCatalog.ts`, `src/types/entities.ts` *(type)*, `src/types/graph.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/destinationModel.ts`, `src/utils/profileAtAGlance.ts`, `src/utils/recordNextQuestions.ts`, `src/utils/recordQuestionCatalog.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/providerOwnership.ts`
- **Layer:** L3 utils · **Lines:** 43 · **Fan-out:** 3 · **Fan-in:** 3
- **Imports (internal):** `src/types/providerOwnership.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/entities/publicRecords.ts`
- **Imported by:** `src/components/entities/ProviderOwnershipTree.tsx`, `src/server/providerOwnership.ts`, `src/utils/entities/graphEvidence.test.ts`

### `src/utils/readerText.test.ts`
- **Layer:** L3 utils · **Lines:** 30 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/readerText.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/readerText.ts`
- **Layer:** L3 utils · **Lines:** 66 · **Fan-out:** 2 · **Fan-in:** 17
- **Imports (internal):** `src/utils/districtParser.ts`, `src/utils/homepageFormatting.ts`
- **Imported by:** `scripts/build-share-pages.ts`, `src/components/archetype/buildRecordCharts.ts`, `src/components/archetype/DossierEvidenceTable.tsx`, `src/components/archetype/DossierHeader.tsx`, `src/components/blocks/DataTableBlock.tsx`, `src/components/blocks/table/tableDisplay.ts`, `src/components/LiveArchetypeView.tsx`, `src/components/ui/StatTile.tsx`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/entityGraphNarrative.ts`, `src/server/dossiers/definedRecords/agencyLawsuit.ts`, `src/server/dossiers/definedRecords/rollCallVote.ts`, `src/server/explorers/datasets/telecomIndependentExplorer.ts`, `src/server/liveInsightsService.ts`, `src/utils/atAGlanceSummary.ts`, `src/utils/profileAtAGlance.ts`, `src/utils/readerText.test.ts`

### `src/utils/recordDates.test.ts`
- **Layer:** L3 utils · **Lines:** 33 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/types/graph.ts` *(type)*, `src/utils/recordDates.ts`, `src/utils/relationshipGrouping.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/recordDates.ts`
- **Layer:** L3 utils · **Lines:** 54 · **Fan-out:** 2 · **Fan-in:** 20
- **Imports (internal):** `src/types/graph.ts` *(type)*, `src/utils/homepageFormatting.ts`
- **Imported by:** `src/components/archetype/AgencyHistorySection.tsx`, `src/components/entities/EntitiesExplorerView.tsx`, `src/components/entities/EntityProfile.tsx`, `src/components/entities/PowerDiffView.tsx`, `src/components/entities/ProviderOwnershipTree.tsx`, `src/components/search/NameAnswerCard.tsx`, `src/server/crsTopicSummary.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/memberOfCongressDossier.ts`, `src/server/explorers/datasets/preFlaggedConflictsExplorer.ts`, `src/server/explorers/datasets/revolvingDoorExplorer.ts`, `src/server/explorers/explorerCore.ts`, `src/server/insights/expanded/preFlaggedConflictsExpandedInsight.ts`, `src/server/topicBriefing.ts`, `src/utils/entities/format.ts`, `src/utils/profileAtAGlance.ts`, `src/utils/recordDates.test.ts`, `src/utils/recordNextQuestions.ts`, `src/utils/relationshipGrouping.ts`, `src/utils/relationshipPages.ts`

### `src/utils/recordNextQuestions.ts`
- **Layer:** L3 utils · **Lines:** 273 · **Fan-out:** 12 · **Fan-in:** 5
- **Imports (internal):** `src/data/recordDefinitions.ts`, `src/data/recordTypeLabels.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts`, `src/types/visualizations.ts` *(type)*, `src/utils/dataTypeVisuals.ts`, `src/utils/destinationModel.ts`, `src/utils/districtParser.ts`, `src/utils/dossierFacts.ts`, `src/utils/recordDates.ts`, `src/utils/recordQuestionCatalog.ts`, `src/utils/relationshipGrouping.ts`
- **Imported by:** `src/components/LiveArchetypeView.tsx`, `src/server/explorers/explorerTransforms.test.ts`, `src/utils/aiQuestions.ts`, `src/utils/nextQuestions.coverage.test.ts`, `src/utils/profileCopy.test.ts`

### `src/utils/recordPages.ts`
- **Layer:** L3 utils · **Lines:** 34 · **Fan-out:** 4 · **Fan-in:** 7
- **Imports (internal):** `src/types/catalog.ts` *(type)*, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/relationshipPages.ts` *(type)*
- **Imported by:** `scripts/checkSite.ts`, `src/components/recordOpening.test.tsx`, `src/main.tsx`, `src/server/recordOpenings.test.ts`, `src/server/recordPages.ts` *(type)*, `src/test/servedParts.ts`, `src/utils/multiCatalogClient.ts`

### `src/utils/recordQuestionCatalog.ts`
- **Layer:** L3 utils · **Lines:** 457 · **Fan-out:** 3 · **Fan-in:** 3
- **Imports (internal):** `src/data/recordDefinitions.ts`, `src/types/navigation.ts` *(type)*, `src/utils/relationshipGrouping.ts` *(type)*
- **Imported by:** `src/components/records/RecordTypeView.tsx`, `src/utils/profileCopy.test.ts`, `src/utils/recordNextQuestions.ts`

### `src/utils/relationshipGrouping.test.ts`
- **Layer:** L3 utils · **Lines:** 445 · **Fan-out:** 5 · **Fan-in:** 0
- **Imports (internal):** `src/types/graph.ts` *(type)*, `src/utils/displayNormalization.ts` *(dyn)*, `src/utils/federalAgencyProfile.ts` *(dyn)*, `src/utils/relationshipGrouping.ts`, `src/utils/relationshipPages.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/relationshipGrouping.ts`
- **Layer:** L3 utils · **Lines:** 472 · **Fan-out:** 4 · **Fan-in:** 13
- **Imports (internal):** `src/types/graph.ts` *(type)*, `src/utils/entityGraphMatching.ts`, `src/utils/formatters.ts`, `src/utils/recordDates.ts`
- **Imported by:** `src/components/archetype/DossierRelationshipGroupRow.tsx` *(type)*, `src/components/archetype/DossierRelationshipsSection.tsx` *(type)*, `src/components/archetype/profileSections.test.tsx`, `src/hooks/useArchetypeDossier.ts`, `src/server/dossiers/archetypes/entityGraphDossierTransforms.ts`, `src/utils/batch1Records.test.ts`, `src/utils/dossierFacts.ts`, `src/utils/profileAtAGlance.ts`, `src/utils/recordDates.test.ts`, `src/utils/recordNextQuestions.ts`, `src/utils/recordQuestionCatalog.ts` *(type)*, `src/utils/relationshipGrouping.test.ts`, `src/utils/relationshipPages.ts`

### `src/utils/relationshipPages.ts`
- **Layer:** L3 utils · **Lines:** 251 · **Fan-out:** 8 · **Fan-in:** 6
- **Imports (internal):** `src/types/graph.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/displayNormalization.ts`, `src/utils/entityGraphMatching.ts`, `src/utils/federalAgencyProfile.ts`, `src/utils/formatters.ts`, `src/utils/recordDates.ts`, `src/utils/relationshipGrouping.ts`
- **Imported by:** `src/server/dossiers/archetypes/federalAgencyMatching.ts`, `src/server/graph/entityRelationships.ts` *(type)*, `src/server/graph/graphTransforms.test.ts`, `src/utils/multiCatalogClient.ts`, `src/utils/recordPages.ts` *(type)*, `src/utils/relationshipGrouping.test.ts`

### `src/utils/resolver.test.ts`
- **Layer:** L3 utils · **Lines:** 51 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/resolver.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/resolver.ts`
- **Layer:** L3 utils · **Lines:** 76 · **Fan-out:** 2 · **Fan-in:** 2
- **Imports (internal):** `src/data/recordDefinitions.ts`, `src/utils/searchIntelligence.ts`
- **Imported by:** `src/utils/resolver.test.ts`, `src/utils/siteSearch.ts`

### `src/utils/searchIntelligence.grouping.test.ts`
- **Layer:** L3 utils · **Lines:** 85 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/test/rankSearchFixtures.ts`, `src/types/entities.ts` *(type)*
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/searchIntelligence.test.ts`
- **Layer:** L3 utils · **Lines:** 420 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/test/rankSearchFixtures.ts`, `src/utils/searchIntelligence.ts`, `src/utils/searchRanking.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/searchIntelligence.ts`
- **Layer:** L3 utils · **Lines:** 6 · **Fan-out:** 1 · **Fan-in:** 4
- **Imports (internal):** `src/utils/searchQuery.ts`
- **Imported by:** `scripts/check-search.ts`, `src/components/search/SearchDirectoryMatchesSection.tsx`, `src/utils/resolver.ts`, `src/utils/searchIntelligence.test.ts`

### `src/utils/searchMatching.test.ts`
- **Layer:** L3 utils · **Lines:** 79 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/data/dashboardDirectory.ts`, `src/utils/searchMatching.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/searchMatching.ts`
- **Layer:** L3 utils · **Lines:** 171 · **Fan-out:** 2 · **Fan-in:** 9
- **Imports (internal):** `src/types/entities.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/components/records/RecordTypeView.tsx`, `src/components/search/SearchDirectoryMatchesSection.tsx`, `src/hooks/useSearchResults.ts`, `src/server/directory.ts`, `src/utils/dashboardUx.test.ts`, `src/utils/ddkSearchEngine.ts`, `src/utils/pageNextQuestions.ts`, `src/utils/searchMatching.test.ts`, `src/utils/siteSearch.ts`

### `src/utils/searchQuery.ts`
- **Layer:** L3 utils · **Lines:** 452 · **Fan-out:** 6 · **Fan-in:** 7
- **Imports (internal):** `src/data/dashboardCatalog.ts`, `src/data/lawAcronyms.ts`, `src/data/recordDefinitions.ts`, `src/data/searchAliases.ts`, `src/types/navigation.ts` *(type)*, `src/utils/civicPrimitives.ts`
- **Imported by:** `src/test/rankSearchFixtures.ts`, `src/utils/ddkSearchEngine.ts`, `src/utils/nameLookup.ts`, `src/utils/searchIntelligence.ts`, `src/utils/searchRanking.ts`, `src/utils/siteSearch.ts`, `src/utils/stateSearch.test.ts`

### `src/utils/searchRanking.ts`
- **Layer:** L3 utils · **Lines:** 477 · **Fan-out:** 6 · **Fan-in:** 8
- **Imports (internal):** `src/data/recordDefinitions.ts`, `src/types/entities.ts` *(type)*, `src/types/navigation.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/displayNormalization.ts`, `src/utils/searchQuery.ts`
- **Imported by:** `src/server/directory.ts` *(type)*, `src/server/publish/searchNames.ts` *(type)*, `src/test/rankSearchFixtures.ts`, `src/utils/ddkSearchEngine.ts`, `src/utils/searchIntelligence.test.ts`, `src/utils/siteSearch.ts`, `src/utils/stateSearch.test.ts` *(type)*, `src/utils/stateSearch.ts` *(type)*

### `src/utils/secFilingUrl.ts`
- **Layer:** L3 utils · **Lines:** 5 · **Fan-out:** 0 · **Fan-in:** 2
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/insiderTrades.ts`, `src/utils/entities/evidenceSources.ts`

### `src/utils/sharePages.test.ts`
- **Layer:** L3 utils · **Lines:** 41 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/data/siteName.ts`, `src/utils/destinationModel.ts`, `src/utils/sharePages.ts`
- **Imports (external):** `node:assert/strict`, `node:fs`, `node:test`
- **Imported by:** *(none)*

### `src/utils/sharePages.ts`
- **Layer:** L3 utils · **Lines:** 67 · **Fan-out:** 2 · **Fan-in:** 3
- **Imports (internal):** `src/data/aboutPages.ts` *(type)*, `src/data/siteName.ts`
- **Imported by:** `scripts/build-share-pages.ts`, `src/components/ShareButton.tsx`, `src/utils/sharePages.test.ts`

### `src/utils/sisterLinks.test.ts`
- **Layer:** L3 utils · **Lines:** 76 · **Fan-out:** 4 · **Fan-in:** 0
- **Imports (internal):** `src/config/catalogUrls.ts`, `src/data/dashboardCatalog.ts`, `src/utils/api.ts`, `src/utils/sisterLinks.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/sisterLinks.ts`
- **Layer:** L3 utils · **Lines:** 106 · **Fan-out:** 3 · **Fan-in:** 5
- **Imports (internal):** `src/data/sisterSites.ts`, `src/types/entities.ts` *(type)*, `src/utils/districtParser.ts`
- **Imported by:** `src/components/AppMainRouter.tsx`, `src/components/LiveArchetypeView.tsx`, `src/components/SisterSites.tsx` *(type)*, `src/components/TopicLensView.tsx`, `src/utils/sisterLinks.test.ts`

### `src/utils/siteData.test.ts`
- **Layer:** L3 utils · **Lines:** 48 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/siteData.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/siteData.ts`
- **Layer:** L3 utils · **Lines:** 151 · **Fan-out:** 3 · **Fan-in:** 41
- **Imports (internal):** `src/utils/api.ts`, `src/utils/ttlCache.ts`, `src/utils/userSafeError.ts`
- **Imported by:** `scripts/checkSite.ts`, `scripts/valueSweeps.ts`, `src/components/entities/SixDegreesView.test.tsx`, `src/components/records/RecordTypeView.test.tsx`, `src/components/TopicLensView.test.tsx`, `src/server/core/lookupFiles.test.ts`, `src/server/core/lookupFiles.ts`, `src/server/core/rowRuns.ts`, `src/server/core/sourceBlocks.test.ts`, `src/server/dossiers/archetypes/agencyPage.ts`, `src/server/dossiers/archetypes/billDiffDossier.ts`, `src/server/dossiers/archetypes/committeeActivity.ts`, `src/server/dossiers/archetypes/companyLobbying.ts`, `src/server/dossiers/archetypes/meetingVideos.ts`, `src/server/dossiers/archetypes/memberDisclosures.ts`, `src/server/dossiers/archetypes/memberScorecards.ts`, `src/server/dossiers/searchByWord.test.ts`, `src/server/graph/directoryReader.ts`, `src/server/manifestService.test.ts`, `src/server/openCommentPeriods.ts`, `src/server/publish/billPageFiles.test.ts`, `src/server/publish/directoryFiles.test.ts`, `src/server/publish/directoryFiles.ts`, `src/server/publish/entityConnectionPacker.ts`, `src/server/publish/meetingVideos.ts`, `src/server/publish/sitePages.ts`, `src/server/recordOpenings.test.ts`, `src/test/domSetup.ts`, `src/test/servedParts.ts`, `src/utils/connectionFile.ts`, `src/utils/connectionFinder.ts`, `src/utils/entities/connectionFiles.ts`, `src/utils/entities/shardConfig.test.ts`, `src/utils/entities/shardConfig.ts`, `src/utils/explorerBlocks.ts`, `src/utils/liveInsightsClient.ts`, `src/utils/multiCatalogClient.ts`, `src/utils/nameLookup.ts`, `src/utils/siteData.test.ts`, `src/utils/siteSearch.ts`, `src/utils/spicyEntitiesClient.test.ts`

### `src/utils/sitePages.ts`
- **Layer:** L3 utils · **Lines:** 11 · **Fan-out:** 1 · **Fan-in:** 3
- **Imports (internal):** `src/types/entities.ts` *(type)*
- **Imported by:** `scripts/check-search.ts`, `src/hooks/useSearchBarState.ts`, `src/hooks/useSearchResults.ts`

### `src/utils/siteSearch.test.ts`
- **Layer:** L3 utils · **Lines:** 73 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/siteSearch.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/siteSearch.ts`
- **Layer:** L3 utils · **Lines:** 379 · **Fan-out:** 17 · **Fan-in:** 10
- **Imports (internal):** `src/data/archetypeRegistry.ts`, `src/data/dashboardDirectory.ts`, `src/data/recordDefinitions.ts`, `src/types/entities.ts` *(type)*, `src/types/nameLookup.ts` *(type)*, `src/types/navigation.ts`, `src/types/recordLists.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/congressCalendar.ts`, `src/utils/entities/publicRecords.ts`, `src/utils/nameLookup.ts`, `src/utils/resolver.ts`, `src/utils/searchMatching.ts`, `src/utils/searchQuery.ts`, `src/utils/searchRanking.ts`, `src/utils/siteData.ts`, `src/utils/stateSearch.ts`
- **Imported by:** `src/components/SearchResultsView.tsx`, `src/server/dossiers/archetypes/billDiffDossier.ts` *(type)*, `src/server/publish/publicLaws.ts` *(type)*, `src/server/publish/searchNames.ts` *(type)*, `src/server/publish/sitePages.ts`, `src/utils/ddkSearchEngine.test.ts`, `src/utils/ddkSearchEngine.ts`, `src/utils/multiCatalogClient.ts` *(dyn)*, `src/utils/siteSearch.test.ts`, `src/utils/stateSearch.test.ts`

### `src/utils/sourceCoverage.test.ts`
- **Layer:** L3 utils · **Lines:** 130 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/types/sources.ts` *(type)*, `src/utils/sourceCoverage.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/sourceCoverage.ts`
- **Layer:** L3 utils · **Lines:** 248 · **Fan-out:** 4 · **Fan-in:** 4
- **Imports (internal):** `src/types/sources.ts` *(type)*, `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/homepageFormatting.ts`
- **Imported by:** `src/components/sources/SourceCoverageMap.tsx`, `src/components/sources/SourceDetailView.tsx`, `src/components/sources/SourcesIndexView.tsx`, `src/utils/sourceCoverage.test.ts`

### `src/utils/sourceTableNames.ts`
- **Layer:** L3 utils · **Lines:** 216 · **Fan-out:** 1 · **Fan-in:** 7
- **Imports (internal):** `src/data/siteName.ts`
- **Imported by:** `src/components/archetype/UnreadSourcesNotice.tsx`, `src/server/dossiers/definedRecords/definedRecords.test.ts`, `src/server/insights/extended/registry.ts`, `src/server/sources/sourceCoverage.test.ts`, `src/utils/citation.ts`, `src/utils/homepageFormatting.test.ts`, `src/utils/homepageFormatting.ts`

### `src/utils/spicyEntitiesClient.test.ts`
- **Layer:** L3 utils · **Lines:** 3188 · **Fan-out:** 22 · **Fan-in:** 0
- **Imports (internal):** `src/components/entities/EgoNetworkPanel.tsx`, `src/components/entities/EntityDossierView.tsx`, `src/components/entities/EntityProfile.tsx`, `src/components/entities/EvidenceReceiptList.tsx`, `src/components/entities/PowerDiffView.tsx`, `src/components/entities/SixDegreesView.tsx`, `src/data/connectionGroups.ts`, `src/data/spicyEntitiesMeta.ts`, `src/server/publish/entityConnections.ts`, `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/connectionFiles.ts`, `src/utils/entities/dossier.ts`, `src/utils/entities/dossierHelpers.ts`, `src/utils/entities/dossierRelationships.ts`, `src/utils/entities/format.ts`, `src/utils/entities/graphSession.ts`, `src/utils/entities/manifest.ts`, `src/utils/entities/powerDiff.ts`, `src/utils/entities/tableReads.ts`, `src/utils/entities/transport.ts`, `src/utils/siteData.ts`, `src/utils/userSafeError.ts`
- **Imports (external):** `hyparquet`, `node:assert/strict`, `node:crypto`, `node:fs`, `node:os`, `node:path`, `node:test`, `react`, `react-dom/server`
- **Imported by:** *(none)*

### `src/utils/spicyEntitiesGraph.test.ts`
- **Layer:** L3 utils · **Lines:** 988 · **Fan-out:** 9 · **Fan-in:** 0
- **Imports (internal):** `deploy/entities-graph/worker.js`, `src/data/connectionGroups.ts`, `src/data/spicyEntitiesMeta.ts`, `src/types/spicyEntities.ts` *(type)*, `src/utils/entities/connectionLists.ts`, `src/utils/entities/graphCore.ts`, `src/utils/entities/graphEgo.ts`, `src/utils/entities/graphPaths.ts`, `src/utils/entities/worker.ts`
- **Imports (external):** `node:assert/strict`, `node:fs`, `node:test`
- **Imported by:** *(none)*

### `src/utils/stallGuard.ts`
- **Layer:** L3 utils · **Lines:** 90 · **Fan-out:** 1 · **Fan-in:** 2
- **Imports (internal):** `src/utils/downloadProgress.ts`
- **Imported by:** `src/utils/api.ts`, `src/utils/ddkFetch.ts`

### `src/utils/stateSearch.test.ts`
- **Layer:** L3 utils · **Lines:** 87 · **Fan-out:** 5 · **Fan-in:** 0
- **Imports (internal):** `src/server/publish/publicLaws.ts`, `src/utils/searchQuery.ts`, `src/utils/searchRanking.ts` *(type)*, `src/utils/siteSearch.ts`, `src/utils/stateSearch.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/stateSearch.ts`
- **Layer:** L3 utils · **Lines:** 91 · **Fan-out:** 3 · **Fan-in:** 2
- **Imports (internal):** `src/utils/civicPrimitives.ts`, `src/utils/districtParser.ts`, `src/utils/searchRanking.ts` *(type)*
- **Imported by:** `src/utils/siteSearch.ts`, `src/utils/stateSearch.test.ts`

### `src/utils/tableCsv.test.ts`
- **Layer:** L3 utils · **Lines:** 75 · **Fan-out:** 3 · **Fan-in:** 0
- **Imports (internal):** `src/utils/ddkBridge.ts`, `src/utils/explorerPages.ts`, `src/utils/tableCsv.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/tableCsv.ts`
- **Layer:** L3 utils · **Lines:** 63 · **Fan-out:** 3 · **Fan-in:** 6
- **Imports (internal):** `src/types/visualizations.ts` *(type)*, `src/utils/civicPrimitives.ts`, `src/utils/formatters.ts`
- **Imported by:** `src/server/dossiers/dossierTransforms.test.ts`, `src/server/explorers/datasetTruth.test.ts`, `src/utils/ddkBridge.ts`, `src/utils/displayNormalization.ts`, `src/utils/explorerPages.ts`, `src/utils/tableCsv.test.ts`

### `src/utils/tableVisualizerGeometry.test.ts`
- **Layer:** L3 utils · **Lines:** 132 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/types/visualizations.ts` *(type)*, `src/utils/tableVisualizerGeometry.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/tableVisualizerGeometry.ts`
- **Layer:** L3 utils · **Lines:** 184 · **Fan-out:** 2 · **Fan-in:** 2
- **Imports (internal):** `src/types/visualizations.ts` *(type)*, `src/utils/chartMath.ts`
- **Imported by:** `src/components/blocks/visualizers/BubbleScatterVisual.tsx`, `src/utils/tableVisualizerGeometry.test.ts`

### `src/utils/titleParts.test.ts`
- **Layer:** L3 utils · **Lines:** 47 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/titleParts.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/titleParts.ts`
- **Layer:** L3 utils · **Lines:** 59 · **Fan-out:** 1 · **Fan-in:** 3
- **Imports (internal):** `src/utils/civicPrimitives.ts`
- **Imported by:** `src/components/ui/RecordHeading.tsx`, `src/components/ui/TitleText.tsx`, `src/utils/titleParts.test.ts`

### `src/utils/topicSlug.ts`
- **Layer:** L3 utils · **Lines:** 18 · **Fan-out:** 0 · **Fan-in:** 6
- **Imports (internal):** *(none)*
- **Imported by:** `src/server/crsTopicData.ts`, `src/server/crsTopicService.ts`, `src/server/topicBriefing.ts`, `src/server/topicDirectory.ts`, `src/utils/dossierAppearsIn.ts`, `src/utils/multiCatalogClient.ts`

### `src/utils/ttlCache.test.ts`
- **Layer:** L3 utils · **Lines:** 125 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/ttlCache.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/ttlCache.ts`
- **Layer:** L3 utils · **Lines:** 158 · **Fan-out:** 0 · **Fan-in:** 29
- **Imports (internal):** *(none)*
- **Imported by:** `scripts/astShared.ts`, `scripts/build-data.ts`, `src/hooks/searchRequests.ts`, `src/server/activity/feedService.ts`, `src/server/catalogPreviewService.ts`, `src/server/core/parquetSlice.ts`, `src/server/crsTopicData.ts`, `src/server/crsTopicService.ts`, `src/server/dossiers/memberVoteIndex.ts`, `src/server/explorers/explorerService.ts`, `src/server/graph/agencyDescriptions.ts`, `src/server/graph/candidateRaces.ts`, `src/server/graph/eoArchive.ts`, `src/server/liveInsightsService.ts`, `src/server/manifestService.ts`, `src/server/openCommentPeriods.ts`, `src/server/precomputedTrailsService.ts`, `src/server/providerOwnership.ts`, `src/server/sources/catalogPublication.ts`, `src/server/sources/sourceCoverageService.ts`, `src/server/topicReports.ts`, `src/server/topicRules.ts`, `src/utils/connectionFinder.ts`, `src/utils/ddkBridge.ts`, `src/utils/ddkSearchEngine.ts`, `src/utils/entities/graphSession.ts`, `src/utils/entities/worker.ts`, `src/utils/siteData.ts`, `src/utils/ttlCache.test.ts`

### `src/utils/userSafeError.test.ts`
- **Layer:** L3 utils · **Lines:** 145 · **Fan-out:** 2 · **Fan-in:** 0
- **Imports (internal):** `src/utils/api.ts`, `src/utils/userSafeError.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/userSafeError.ts`
- **Layer:** L3 utils · **Lines:** 129 · **Fan-out:** 0 · **Fan-in:** 19
- **Imports (internal):** *(none)*
- **Imported by:** `scripts/checkSite.ts`, `src/components/blocks/explorer/ExplorerFilterBar.tsx`, `src/components/recordOpening.test.tsx`, `src/components/report/ReportForm.tsx`, `src/components/ui/AsyncState.tsx`, `src/hooks/searchRequests.ts`, `src/hooks/useArchetypeDossier.ts`, `src/hooks/useCivicAppBootstrap.ts`, `src/hooks/useConnectionTracer.ts`, `src/hooks/useDdkDrawerState.ts`, `src/hooks/useLazyResource.ts`, `src/hooks/useLiveExplorer.ts`, `src/hooks/useTopicBriefing.ts`, `src/utils/api.ts`, `src/utils/entities/format.ts`, `src/utils/multiCatalogClient.ts`, `src/utils/siteData.ts`, `src/utils/spicyEntitiesClient.test.ts`, `src/utils/userSafeError.test.ts`

### `src/utils/videoSources.test.ts`
- **Layer:** L3 utils · **Lines:** 54 · **Fan-out:** 1 · **Fan-in:** 0
- **Imports (internal):** `src/utils/videoSources.ts`
- **Imports (external):** `node:assert/strict`, `node:test`
- **Imported by:** *(none)*

### `src/utils/videoSources.ts`
- **Layer:** L3 utils · **Lines:** 121 · **Fan-out:** 1 · **Fan-in:** 4
- **Imports (internal):** `src/utils/api.ts`
- **Imported by:** `src/components/ui/VideoPlayer.tsx`, `src/server/dossiers/archetypes/meetingVideos.ts`, `src/server/publish/meetingVideos.ts`, `src/utils/videoSources.test.ts`

### `vite.config.ts`
- **Layer:** L7 root-config · **Lines:** 38 · **Fan-out:** 0 · **Fan-in:** 0
- **Imports (internal):** *(none)*
- **Imports (external):** `@tailwindcss/vite`, `@vitejs/plugin-react`, `vite`
- **Imported by:** *(none)*
