# CivicLedger

Unified federal records search and research platform across the Legislative, Executive, and Judicial branches, powered directly by public DDK Parquet catalogs (`data.spicygov.ai`).

## Architecture Overview

- **Frontend (`src/App.tsx`, `src/components/`, `src/utils/`)**: React 19 + TypeScript (strict mode) + Tailwind CSS v4 + Vite 8. Hash-routed SPA with lazy-loaded dashboard, entity dossier, and source-data drawer views wrapped in React `ErrorBoundary`.
- **Backend (`server.ts`, `src/server/`)**: Express 4 server mounting Vite middleware in development and serving `dist/` in production. Reads bounded Parquet slices over HTTP range requests via `hyparquet` + `hyparquet-compressors`, builds an in-memory multi-catalog graph index, and exposes typed JSON/CSV endpoints under `/api/*`.
- **Shared Core**:
  - `src/config/catalogUrls.ts` — Single source of truth for all public DDK catalog and federation pointer URLs.
  - `src/utils/civicPrimitives.ts` — Shared coercion (`asString`, `asNumber`), boundary-aware truncation, ordinal formatting, Congress session formatting, and canonical bill code labels.
  - `src/server/ttlCache.ts` — Bounded LRU `TtlCache` with in-flight promise coalescing to prevent duplicate upstream fetches and unbounded memory growth.
  - `src/server/httpHelpers.ts` — Shared security headers, query clamping, sanitized CSV download headers, cached JSON responses, and uniform async route error envelopes.

## Quick Start

```bash
npm install
npm run dev
```

The server listens on `http://0.0.0.0:3000` by default (override with `PORT` and `HOST` in `.env`, see `.env.example`).

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Express + Vite dev server on port 3000 |
| `npm run lint` | Run strict TypeScript check (`tsc --noEmit`) |
| `npm test` | Execute unit test suite via `node --test` |
| `npm run build` | Build production client bundle into `dist/` |
| `npm run check` | Run strict typecheck, unit tests, and production build |
| `npm start` | Start production Express server serving `dist/` |
| `npm run precompute:trails` | Rebuild optional static federation trail bundle |

## Key API Endpoints

- `GET /api/activity` — Recent cross-branch federal activity feed
- `GET /api/insights` / `GET /api/insights/:id` — Research dashboards and live metrics
- `GET /api/insights/:id/explore` — Paginated, sortable table explorer (`?format=csv` supported)
- `GET /api/topics/:id` — Cross-agency topic briefing payload
- `GET /api/search` — Multi-catalog search across entities, bills, agencies, and cases
- `GET /api/entities/:archetype/:key` — Full entity dossier and paginated relationships
- `GET /api/graph/*` — Summary, node search, shortest path, neighborhood, conflicts, lineage, vocabulary atlas, and lifecycle queries
- `GET /api/federation/*` — Federated catalog graph and shortest join routes
- `GET /api/catalog/preview` — Bounded live Parquet table preview (`?format=csv` supported)

## Engineering Review

See [`docs/DX_AND_DRY_REVIEW.md`](docs/DX_AND_DRY_REVIEW.md) for the completed DX/DRY consolidation summary and the prioritized roadmap for decomposing larger service modules.
