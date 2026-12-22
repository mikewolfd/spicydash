# CivicLedger — DX & DRY Architecture Review (archived)

> **Historical, superseded.** The large modules in the roadmap have been split, the health endpoint exists, and the counts are out of date. The rules that came out of this review are in `docs/CODING_STANDARD.md`.


Prepared for senior engineering review. Summarizes what was consolidated and hardened immediately, what passed verification, and the prioritized roadmap for deeper structural refactors.

## Executive Summary

- **Strict Type Safety**: Enabled `"strict": true` and `"noFallthroughCasesInSwitch": true` in `tsconfig.json`. The entire codebase passes with **0 strict errors**, **0 `any`**, **0 `@ts-ignore`**, and **0 `@ts-expect-error`**.
- **Single-Source Shared Primitives**: Eliminated duplicated DDK pointer URLs, coercion helpers (`str`/`num`), `BILL_TYPE_LABELS`, `formatOrdinal`, and `clip` across 15+ server and client files.
- **Bounded Caching & Coalescing**: Introduced `src/server/ttlCache.ts` (`TtlCache` with LRU eviction + in-flight request deduplication) and replaced unbounded `Map` caches and manual `inFlight` state across `catalogPreviewService`, `dashboardExplorerService`, `entityDossierBuilders`, `topicBriefingService`, `liveActivityService`, and `precomputedTrailsService`.
- **Uniform HTTP Layer**: Introduced `src/server/httpHelpers.ts` and refactored `server.ts` so every API route shares consistent error envelopes, query clamping (`clampStr`/`clampInt`), sanitized CSV download filenames, baseline security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`), and explicit `Cache-Control` policies.
- **UI Resilience**: Added `src/components/ErrorBoundary.tsx` wrapping the main route switch and lazy-loaded `DdkEtlDrawer`, rendering a recoverable `LiveErrorPanel` fallback instead of blanking the app on unexpected runtime throws.
- **DX Hygiene**: Updated `package.json` metadata (`civicledger` v1.0.0), removed unused `autoprefixer` (Tailwind v4 uses Lightning CSS), added `npm run check`, clarified `.env.example`, and added root `README.md`.

## Baseline Health Metrics

| Metric | Status |
| --- | --- |
| Strict TypeScript (`tsc --noEmit --strict`) | 0 errors |
| `any` / `@ts-ignore` / `@ts-expect-error` | 0 occurrences |
| `as unknown as` assertions | 6 occurrences (boundary Parquet casts) |
| Orphaned source files in `src/` | 0 detected |
| Unit tests (`npm test`) | 33 test files (including `civicPrimitives.test.ts` & `ttlCache.test.ts`) |
| React component/integration tests | 0 (see Roadmap P2) |

## Completed Consolidations

1. **`src/config/catalogUrls.ts`**: Centralizes `DDK_CATALOG_WEB_URL`, `DDK_DATA_ORIGIN`, `DDK_ALLOWED_CATALOG_HOST`, `SPICYGOV_POINTER_URL` (`DDK_POINTER_URL`), `REFSPEC_POINTER_URL`, `SPICYENTITIES_POINTER_URL`, `DDK_FEDERATION_POINTER_URL`, and `CONGRESSIONAL_TECH_CATALOG_URL`. Re-exported from `ddkBridge.ts`, `aiPromptBuilder.ts`, and `federationGraph.ts` for zero breaking changes.
2. **`src/utils/civicPrimitives.ts`**: Centralizes `BILL_TYPE_LABELS`, `asString`, `asNumber`, `truncateText`, `formatOrdinal`, `formatCongressFilter`, `formatCongressSession`, `formatBillCode`, and `formatBillIdLabel`. Adopted across `topics.ts`, `homepageFormatting.ts`, `federalAgencyProfile.ts`, `officialUrlComposer.ts`, `displayNormalization.ts`, `extendedSearchService.ts`, `dashboardExplorerService.ts`, `entityDossierBuilders.ts`, `topicBriefingService.ts`, `liveActivityService.ts`, and `extendedLiveInsights.ts`.
3. **`src/server/ttlCache.ts`**: Bounded LRU TTL cache with `getOrLoad` promise coalescing; rejects are never cached.
4. **`src/server/httpHelpers.ts`**: Express middleware (`securityHeaders`), `asyncRoute`, `clampStr`, `clampInt`, `sanitizeDownloadFilename`, `sendJsonCached`, and `sendCsvDownload`.
5. **`src/components/ErrorBoundary.tsx`**: Route-resetting React error boundary for lazy views and drawers.

## Prioritized Structural Roadmap (Deferred to Avoid High-Risk Churn)

### P1 — Decompose Monolithic Server Modules
| Module | Approx. Lines | Recommended Split |
| --- | --- | --- |
| `src/server/multiCatalogGraphService.ts` | ~5,830 | Split into `catalogLoader.ts`, `graphIndex.ts`, `graphQueries.ts`, `searchService.ts`, and `dossierOrchestrator.ts`. |
| `src/server/dashboardExplorerService.ts` | ~3,890 | Replace the 30-dashboard `switch` statement with a typed registry under `src/server/explorers/<domain>.ts`. |
| `src/server/entityDossierBuilders.ts` | ~3,200 | Split the specialized entity builders into `src/server/dossiers/<archetype>.ts` behind a registry map. |
| `src/server/insightBuilders.ts` & `extendedLiveInsights.ts` | ~4,600 combined | Extract shared Parquet slice loader and group insight builders by branch/pillar. |

### P1 — Observability & Error Handling
- Replace silent `.catch(() => {})` / `.catch(() => [])` / `.catch(() => null)` sites (60+ across Parquet/upstream fetches) with a lightweight structured logger that records table name, duration, and error class while still degrading gracefully.
- Adopt `TtlCache` for the remaining custom cache sites inside `multiCatalogGraphService.ts` and `extendedLiveInsights.ts` during their module splits.
- Add a lightweight `/api/health` readiness endpoint returning uptime and catalog release metadata for deployment probes.

### P2 — UI Decomposition & Automated Component Testing
- Split large view components (`LiveArchetypeView.tsx`, `TableVisualizers.tsx`, `ConnectionTracerBlock.tsx`, `SearchHomeView.tsx`, `DdkEtlDrawer.tsx` — each 1,100–1,500 lines) into focused sub-components and custom hooks.
- Add smoke render tests for key routes/error states (e.g. `ErrorBoundary`, `LiveErrorPanel`, table empty/loaded states) and Playwright regression checks in CI.
- Reconcile unused platform dependency `@google/genai` if no server-side Gemini features are planned.
- Move root working docs (`PANEL_PRODUCT_AUDIT.md`, `SITE_INVENTORY.md`, `TASKS.md`) into `docs/archive/` once sign-off is complete.
