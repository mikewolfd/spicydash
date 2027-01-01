# GovData Atlas

A search engine and dashboard site for US federal public records. It helps curious people find things and shows them what stands out, and it keeps the full data one click down for researchers and policy staff. The core concept is Section 0 of [`docs/IA_STANDARD.md`](docs/IA_STANDARD.md).

The records come from the public data catalog at `data.govdataatlas.com` and its related catalogs.

## How it is built

There is no server. The site is a folder of files on GitHub Pages.

- **Record pages** (a bill, a member, a company) are put together in the reader's browser. It reads the rows it needs from the catalog's public Parquet files with [hyparquet](https://github.com/hyparam/hyparquet). Pages read the catalog release that the site was last built from, not a newer one, so that they match the lookups below, and a catalog date on a page is the date of that release. The site at govdataatlas.com is built every six hours. If its last build is more than 48 hours old, pages read the newest release instead.
- **A build** (`scripts/build-data.ts`) makes only what a browser cannot work out quickly, always from the newest release, and writes it to `public/data` as compressed JSON: dashboards and topics, how people and organizations connect, each member's votes, agency profiles, the search names, what each name, code and citation stands for (`src/config/nameLookup.ts` picks the groups), and lookups that file the rows of large tables by ID. A table that the catalog stores in the order of its ID is not copied: the build only lists where its blocks are, and pages read one block of the source (`src/server/core/sourceBlocks.ts`). For the table of every member's vote, which keeps each roll call together but in no order, the build lists where each roll call's rows are (`src/server/core/rowRuns.ts`).

Where the code is:

- `src/App.tsx`, `src/components/`, `src/hooks/`: the pages. React 19, TypeScript in strict mode, Tailwind CSS 4 and Vite 8. A single page that routes on the part of the address after `#`.
- `src/server/`: reads the catalog and turns rows into pages. The build runs all of it; the browser loads the part behind `src/server/recordPages.ts` when a reader first opens a record, so that part must not use Node features.
- `src/server/publish/`: what the daily build writes.
- `src/utils/multiCatalogClient.ts`: every question that a page can ask, and where its answer comes from.
- `src/config/catalogUrls.ts`: every catalog address.
- `src/utils/civicPrimitives.ts`: converting and formatting values, bill codes and Congress names.
- `src/utils/ttlCache.ts`: the one cache, limited in size and age, which also joins identical requests.
- `src/data/dashboardCatalog.ts`: the names, addresses and groups of the dashboards.

## Quick start

Needs Node 22.12 or newer.

```bash
npm install
npm run data
npm run dev
```

Vite prints the address to open. `npm run data` needs about 6 GB of memory and several minutes. To make only some parts, name them: `npm run data -- topics sources`. To skip it, use the files of the live site: `VITE_DATA_URL=https://govdataatlas.com/data/ npm run dev`.

`npm run build` writes the site, with the data, to `dist/`. `npm run preview` opens that copy.

## Publishing

`.github/workflows/site.yml` builds the data and the site and puts them on GitHub Pages. The repository [spicygov](https://github.com/mikewolfd/spicygov), which holds the address govdataatlas.com, runs it every day, always from this repository's `main`. A build that is missing any part stops, and the site that is up stays up.

Every merge here also publishes a copy at <https://mikewolfd.github.io/spicydash/>, to look at before the daily run.

## Checks

GitHub runs `npm run check` on every pull request and on `main`. The checks that need the live catalog run every Monday, and can be started by hand under Actions, "Live data checks". Those can fail because the data changed and not the code, so they do not hold up a pull request. A pull request or a commit to `main` that changes how pages read the data also runs the page size check (`page-size.yml`). On `main` it only reports: the site is published without waiting for it.

| Command | What it does |
| --- | --- |
| `npm run check` | `check:docs`, the standards scan, type check, unit tests, production build and script size limit. Must pass before a merge. |
| `npm run check:docs` | Does the generated data-coverage table still match the code? If not, run `npx tsx scripts/generate-data-coverage.ts` and commit the result. To see what each file imports, run `npx tsx scripts/generate-dag.ts`; git ignores the list it writes. |
| `npm run lint` | The type check alone. |
| `npm test` | The unit tests alone. |

`npm run check:all` runs everything below as well.

`npm run check` does not open the site. These do, or they read the live catalog. All but `check:schemas` and `check:links` need `npm run data` and `npm run build` first. Run them before a release.

| Command | What it is for |
| --- | --- |
| `npm run check:size` | Does the built site fit in the 1 GB that GitHub Pages accepts? Every publish runs it. If the site is too large, the publish stops and the earlier site stays up. |
| `npm run check:search` | Do well-known searches give the right first answer? Many fail until the new search engine is connected, so the weekly run leaves it out. |
| `npm run check:ux` | Can a reader search by keyboard, go back to where they were, and recover from a bad link? |
| `npm run check:ia` | Navigation, breadcrumbs, dead links, and no page that opens with a table. |
| `npm run check:visual` | Layout, text size, contrast and touch size on phone, tablet and desktop. |
| `npm run check:schemas` | Do the columns the site asks for still exist in the live tables? |
| `npm run check:data` | Do about 50 figures and links on the site match the source tables? |
| `npm run check:values` | Do whole tables match the source, and do bars, names and links lead where they say? |
| `npm run check:links` | Do our links to official sites still open? Run it on a schedule: it asks other sites. `check:all` leaves it out. |
| `npm run check:coverage` | Do sample profiles load, and do they avoid showing 0 for data that was not read? |

`check:ux`, `check:ia` and `check:visual` need a Chromium browser for Playwright. Each script says at the top exactly what it covers.

## Standards

- [`docs/IA_STANDARD.md`](docs/IA_STANDARD.md): the core concept, pages, links and names. Its Section 0 wins over the others.
- [`docs/UX_DESIGN_STANDARD.md`](docs/UX_DESIGN_STANDARD.md): search, states, wording and accessibility.
- [`docs/VISUAL_DESIGN_STANDARD.md`](docs/VISUAL_DESIGN_STANDARD.md): color, type, spacing and components.
- [`docs/CODING_STANDARD.md`](docs/CODING_STANDARD.md): how the code is organized, and what `npm run check` enforces.

Also: [`docs/SEARCH_ENGINE.md`](docs/SEARCH_ENGINE.md) on what a search engine must return, [`docs/DATA_COVERAGE.md`](docs/DATA_COVERAGE.md) on whole tables and parts of tables, [`TASKS.md`](TASKS.md) for open work, and `docs/archive/` for documents that no longer describe the site.

`data/trails/` holds ten example DuckDB queries that join tables across catalogs. The site does not use them.
