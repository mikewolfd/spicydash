/**
 * Single source of truth for all public DDK catalog and federation endpoints.
 * Both browser utilities and server services import from this module so
 * endpoint updates only ever touch one file.
 */
export const DDK_CATALOG_WEB_URL = 'https://catalog.govdataatlas.com/';
/** Live federated DDK search endpoint (`ddk-search-graph-v2` / cross-catalog). */
export const DDK_SEARCH_API_URL = 'https://catalog.govdataatlas.com/api/search';
/** Live DDK query-conditioned dataset facets endpoint. */
export const DDK_FACETS_API_URL = 'https://catalog.govdataatlas.com/api/facets';
/** Live DDK exact-key resolution endpoint. */
export const DDK_RESOLVE_API_URL = 'https://catalog.govdataatlas.com/api/resolve';
/** Live DDK graph neighbors and shortest-path endpoint. */
export const DDK_GRAPH_API_URL = 'https://catalog.govdataatlas.com/api/graph';
/** The address people add to an AI assistant. The bare govdataatlas.com/mcp address is a web page, not this service. */
export const AI_CONNECTION_URL = 'https://mcp.govdataatlas.com/mcp';
/** The list of every public table, short enough for an AI app to read. */
export const AI_CATALOG_URL = 'https://catalog.govdataatlas.com/api/catalogs/spicygov?compact=1';
/** The reading instructions as a skill, a file an AI app can load again when it drifts. DDK writes it from its catalog list. */
export const AI_SKILL_URL = 'https://catalog.govdataatlas.com/skill.md?catalog=spicygov';
/** The sites an AI app has to be allowed to open: the list of tables, then the files. */
export const AI_DATA_SITES = ['catalog.govdataatlas.com', 'data.govdataatlas.com'] as const;
export const DDK_DATA_ORIGIN = 'https://data.govdataatlas.com/';
export const DDK_ALLOWED_CATALOG_HOST = 'data.govdataatlas.com';
/** Public R2 catalog hosts that serve identical immutable data objects during domain cutover. */
export const ALLOWED_CATALOG_HOSTS: ReadonlySet<string> = new Set([
  DDK_ALLOWED_CATALOG_HOST,
  'data.spicygov.ai',
]);
/** Origins that alias the same `spicy-regs` R2 bucket for fail-closed publication manifest checks. */
export const EQUIVALENT_CATALOG_ORIGINS: ReadonlySet<string> = new Set([
  'https://data.govdataatlas.com',
  'https://data.spicygov.ai',
]);
/** Viewer Worker origins that serve `/api/graph`, `/api/search`, and `/api/facets`. */
export const DDK_VIEWER_ORIGINS: ReadonlySet<string> = new Set([
  new URL(DDK_CATALOG_WEB_URL).origin,
  'https://ddk.spicygov.ai',
]);
/** Public browser origin sent in build-time CORS probes against offloaded R2 site-shards. */
export const SITE_PUBLIC_ORIGIN = 'https://govdataatlas.com';

/** Hosts allowed by default to serve offloaded SpicyEntities site-shards (connections and names). */
export const ALLOWED_ENTITY_SHARD_HOSTS: ReadonlySet<string> = new Set([
  DDK_ALLOWED_CATALOG_HOST,
  'data.spicygov.ai',
]);

export const SPICYGOV_POINTER_URL =
  'https://data.govdataatlas.com/ddk-catalogs/spicy-regs/current.json';

/** Backwards-compatible alias for the primary GovData Atlas release pointer. */
export const DDK_POINTER_URL = SPICYGOV_POINTER_URL;

export const DAD_POINTER_URL =
  'https://dad.govdataatlas.com/ddk-catalogs/eavs-clc/current.json';

export const REFSPEC_POINTER_URL =
  'https://data.govdataatlas.com/ddk-catalogs/refspec/current.json';

export const SPICYENTITIES_POINTER_URL =
  'https://data.govdataatlas.com/ddk-catalogs/spicyentities/current.json';

export const SPICYENTITIES_PUBLICATION_URL =
  'https://data.govdataatlas.com/spicyentities/publication.v2.json';

export const SPICYENTITIES_POWER_DIFF_INDEX_URL =
  'https://data.govdataatlas.com/spicyentities/power_diff/index.json';

export const SPICYGOV_RAW_ARCHIVE_BASE =
  'https://data.govdataatlas.com/spicyregs/raw/';

export const DEFAULT_SPICYENTITIES_ORIGIN = 'https://data.govdataatlas.com';

export const DDK_FEDERATION_POINTER_URL =
  'https://data.govdataatlas.com/ddk-catalogs/federation/current.json';

/** When each family of tables was last published. It can be newer than the release. */
export const CATALOG_PUBLICATION_URL = 'https://data.govdataatlas.com/publication.v2.json';

/** The catalog's own technical notes on every table. */
export const CATALOG_TABLE_NOTES_URL = 'https://data.govdataatlas.com/explorer-metadata.v1.json';

export const CONGRESSIONAL_TECH_CATALOG_URL =
  'https://catalog.govdataatlas.com/api/catalogs/congressional-tech';

/** The public directory of members of Congress that the catalog copies. Read by the build only. */
export const CONGRESS_ROSTER_URLS = {
  current: 'https://unitedstates.github.io/congress-legislators/legislators-current.json',
  historical: 'https://unitedstates.github.io/congress-legislators/legislators-historical.json',
  committees: 'https://unitedstates.github.io/congress-legislators/committee-membership-current.json',
} as const;

/** Every agency that publishes in the Federal Register, with a description of its work. Read by the build only. */
export const FEDERAL_REGISTER_AGENCIES_URL = 'https://www.federalregister.gov/api/v1/agencies';

/** Every U.S. aid payment, from ForeignAssistance.gov's own download page. Read by the build only. */
export const FOREIGN_AID_PAYMENTS_URL = 'https://s3.amazonaws.com/files.explorer.devtechlab.com/us_foreign_aid_complete.csv';

export const ALLOWED_DDK_HOSTS: ReadonlySet<string> = new Set([
  'data.govdataatlas.com',
  'catalog.govdataatlas.com',
  'congressional-data.govdataatlas.com',
  'civictechdc-data.govdataatlas.com',
  'dad.govdataatlas.com',
  'data.spicygov.ai',
  'ddk.spicygov.ai',
  'congressional-data.spicygov.ai',
  'civictechdc-data.spicygov.ai',
  'dad.spicygov.ai',
  'data.spicy-regs.dev',
  'unitedstates.github.io',
  'www.federalregister.gov',
]);

/** Where a catalog keeps the manifest of one of its releases. */
export function releaseManifestKey(pointerUrl: string, releaseId: string): string {
  return new URL(`releases/${releaseId}/catalog/release.manifest.json`, pointerUrl).pathname.slice(1);
}

/** Both the tracer and Six Degrees use the viewer's action-based graph endpoint. */
export const GRAPH_PATHS_URL = DDK_GRAPH_API_URL;
export const DDK_ROW_SEARCH_ORIGIN = 'https://ddk-row-search.mdeeb.workers.dev';
export const GRAPH_MACRO_URL = new URL('/v1/graph/macro', DDK_GRAPH_API_URL).href;
export const GRAPH_EXPLORE_URL = new URL('/v1/graph/explore', DDK_GRAPH_API_URL).href;
