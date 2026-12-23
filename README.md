# CivicLedger

A search engine and dashboard site for US federal public records. It helps curious people find things and shows them what stands out, and it keeps the full data one click down for researchers and policy staff. The core concept is Section 0 of [`docs/IA_STANDARD.md`](docs/IA_STANDARD.md).

The records come from the public data catalog at `data.spicygov.ai` and its related catalogs, read live.

## How it is built

- **Browser side (`src/App.tsx`, `src/components/`, `src/hooks/`)**: React 19, TypeScript in strict mode, Tailwind CSS 4 and Vite 8. A single page that routes on the part of the address after `#`.
- **Server (`server.ts`, `src/server/`)**: Express 4. It reads only the parts it needs of remote Parquet files, keeps an in-memory index of how people and organizations connect, and serves JSON and CSV under `/api/`.
- **Shared code**:
  - `src/config/catalogUrls.ts`: every catalog address.
  - `src/utils/civicPrimitives.ts`: converting and formatting values, bill codes and Congress names.
  - `src/utils/ttlCache.ts`: the one cache, limited in size and age, which also joins identical requests.
  - `src/server/httpHelpers.ts`: security headers, input limits, CSV downloads and error responses.
  - `src/data/dashboardCatalog.ts`: the names, addresses and groups of the dashboards.

## Quick start

Needs Node 22.12 or newer.

```bash
npm install
npm run dev
```

Then open `http://localhost:3000`. Set another port with `PORT` in `.env` (copy `.env.example`). The server listens on every network interface of the machine, so others on the same network can reach it.

To run the built site from `dist/` instead of the development server:

```bash
npm run build
npm start
```

Give the machine at least 4 GB of memory. The server keeps much of the catalog in memory: about 1.9 GB once loaded, levelling off at about 3 GB after every dashboard and some 200 records were opened (`npm run measure:server`, 23 December 2026). `npm start` therefore raises Node's own limit to 3 GB; with the default of about 2 GB the server stopped while records were opened. Loading takes about a minute.

## Putting it on a droplet

`deploy/` installs the site on a Linux machine that has Docker and systemd. Nothing deploys by itself. From a clean checkout on your computer:

```bash
sh deploy/push.sh root@<droplet>
```

This builds the committed version on your computer, copies it over SSH and starts it as the service `spicydash`. If the new version is not ready within five minutes, the one before it is started again. The site is down for about a minute during an update, while the new version loads.

- **Limits:** 4 GB of memory, no swap, and a low share of the processors, so that anything else on the machine comes first. A first install stops without changing anything when less than 4 GB is available.
- **Address:** the service answers on `127.0.0.1:3100` only. To make it public, point a name at the droplet and add the block in `deploy/Caddyfile.example` to its Caddyfile. Another port goes in `/etc/spicydash/site.env` as `PORT=`; that file can also pass `SPICYENGINE_URL` to the server.
- **Messages:** `journalctl -u spicydash`.

## Checks

GitHub runs `npm run check` on every pull request and on `main`. The checks that need the live catalog run every Monday, and can be started by hand under Actions, "Live data checks". Those can fail because the data changed and not the code, so they do not hold up a pull request.

| Command | What it does |
| --- | --- |
| `npm run check` | `check:docs`, the standards scan, type check, unit tests, production build and script size limit. Must pass before a merge. |
| `npm run check:docs` | Do the generated import list and data-coverage table still match the code? If not, run `npx tsx scripts/generate-dag.ts` and `npx tsx scripts/generate-data-coverage.ts` and commit the result. |
| `npm run lint` | The type check alone. |
| `npm test` | The unit tests alone. |

`npm run check:all` runs everything below as well.

`npm run check` does not touch the running site. These do, and they need the live catalog. Run them before a release.

| Command | What it is for |
| --- | --- |
| `npm run check:search` | Do well-known searches give the right first answer? |
| `npm run check:ux` | Can a reader search by keyboard, go back to where they were, and recover from a bad link? |
| `npm run check:ia` | Navigation, breadcrumbs, dead links, and no page that opens with a table. |
| `npm run check:visual` | Layout, text size, contrast and touch size on phone, tablet and desktop. |
| `npm run check:schemas` | Do the columns the server asks for still exist in the live tables? |
| `npm run check:data` | Do about 50 figures and links on the site match the source tables? |
| `npm run check:links` | Do our links to official sites still open? Run it on a schedule: it asks other sites. `check:all` leaves it out. |
| `npm run measure:server` | How long does the server take to load, and how much memory does it need? Linux only. |
| `npm run check:coverage` | Do sample profiles load, and do they avoid showing 0 for data that was not read? |

`check:ux`, `check:ia` and `check:visual` need a Chromium browser for Playwright. Each script says at the top exactly what it covers.

## Standards

- [`docs/IA_STANDARD.md`](docs/IA_STANDARD.md): the core concept, pages, links and names. Its Section 0 wins over the others.
- [`docs/UX_DESIGN_STANDARD.md`](docs/UX_DESIGN_STANDARD.md): search, states, wording and accessibility.
- [`docs/VISUAL_DESIGN_STANDARD.md`](docs/VISUAL_DESIGN_STANDARD.md): color, type, spacing and components.
- [`docs/CODING_STANDARD.md`](docs/CODING_STANDARD.md): how the code is organized, and what `npm run check` enforces.

Also: [`docs/SEARCH_ENGINE.md`](docs/SEARCH_ENGINE.md) on what a search engine must return, [`docs/DATA_COVERAGE.md`](docs/DATA_COVERAGE.md) on whole tables and parts of tables, [`TASKS.md`](TASKS.md) for open work, and `docs/archive/` for documents that no longer describe the site.

`data/trails/` holds ten example DuckDB queries that join tables across catalogs. The site does not use them.

## Main API addresses

- `GET /api/health`: whether the server is up and has finished loading.
- `GET /api/search`: search across records, topics and dashboards.
- `GET /api/entities/:archetype/:key` and `/relationships`: one record and its connections.
- `GET /api/insights`, `/api/insights/:id`, `/api/insights/:id/explore`: dashboards and their tables (`?format=csv` on the last one).
- `GET /api/topics`, `/api/topics/:id`: the 32 policy areas.
- `GET /api/sources`, `/api/sources/:id`: the main public sources, the years they cover and their newest record.
- `GET /api/activity`: recent federal activity.
- `GET /api/graph/*`, `/api/federation/*`: how records and tables connect.
- `GET /api/catalog/preview`: a sample of one table (`?format=csv`).
