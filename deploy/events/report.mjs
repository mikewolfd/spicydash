#!/usr/bin/env node
/**
 * Canonical SQL reporting CLI for the `civic_product_events` Workers Analytics Engine dataset.
 *
 * Targets the Workers Analytics Engine SQL API (`/client/v4/accounts/{id}/analytics_engine/sql`),
 * which supports derived-table outer aggregation (used by `search_ctr`).
 *
 * Usage:
 *   node deploy/events/report.mjs --print-sql [--days 7] [--site spicygov] [--query search_ctr]
 *   CLOUDFLARE_API_TOKEN=... node deploy/events/report.mjs [--days 7] [--site refspec] [--json]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_ACCOUNT_ID = '174055408ff1560e60601c4d12c561c4';
export const DATASET = 'civic_product_events';
export const DEFAULT_DAYS = 7;
export const MAX_DAYS = 90;

export const ALLOWED_SITES = Object.freeze([
  'spicygov',
  'ddk',
  'congress',
  'vote',
  'congressional-tech',
  'refspec',
]);

const ALLOWED_SITE_SET = new Set(ALLOWED_SITES);

export function parseArgs(argv) {
  let days = DEFAULT_DAYS;
  let site = null;
  let queryName = null;
  let printSql = false;
  let asJson = false;
  let help = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--print-sql') {
      printSql = true;
    } else if (arg === '--json') {
      asJson = true;
    } else if (arg === '--help' || arg === '-h') {
      help = true;
    } else if (arg === '--days') {
      const next = argv[i + 1];
      if (next === undefined) throw new Error('--days requires an integer value');
      i += 1;
      if (!/^\d+$/.test(next)) throw new Error(`Invalid --days value "${next}": expected integer 1..${MAX_DAYS}`);
      const parsed = Number(next);
      if (parsed < 1 || parsed > MAX_DAYS) {
        throw new Error(`Invalid --days value ${parsed}: must be between 1 and ${MAX_DAYS}`);
      }
      days = parsed;
    } else if (arg === '--site') {
      const next = argv[i + 1];
      if (next === undefined) throw new Error('--site requires a site slug');
      i += 1;
      if (!ALLOWED_SITE_SET.has(next)) {
        throw new Error(`Unknown --site "${next}": expected one of ${ALLOWED_SITES.join(', ')}`);
      }
      site = next;
    } else if (arg === '--query') {
      const next = argv[i + 1];
      if (next === undefined) throw new Error('--query requires a query name');
      i += 1;
      queryName = next;
    } else {
      throw new Error(`Unknown argument "${arg}". Run with --help for usage.`);
    }
  }

  return { days, site, queryName, printSql, asJson, help };
}

/**
 * Build the canonical Workers Analytics Engine SQL queries for `civic_product_events`.
 * Every query accounts for adaptive sampling via `_sample_interval`.
 * @param {{ days?: number, site?: string | null }} [options]
 */
export function buildQueries({ days = DEFAULT_DAYS, site = null } = {}) {
  if (!Number.isInteger(days) || days < 1 || days > MAX_DAYS) {
    throw new Error(`days must be an integer between 1 and ${MAX_DAYS}`);
  }
  if (site !== null && !ALLOWED_SITE_SET.has(site)) {
    throw new Error(`Unknown site "${site}": expected one of ${ALLOWED_SITES.join(', ')}`);
  }

  const timeFilter = `timestamp >= NOW() - INTERVAL '${days}' DAY`;
  const siteFilter = site ? `\n  AND blob2 = '${site}'` : '';
  const innerSiteFilter = site ? `\n    AND blob2 = '${site}'` : '';

  return [
    {
      name: 'overview_by_site_event',
      description: 'Weighted event counts by site and event type',
      sql: `SELECT
  blob2 AS site,
  blob1 AS event,
  SUM(_sample_interval) AS events
FROM ${DATASET}
WHERE ${timeFilter}${siteFilter}
GROUP BY site, event
ORDER BY events DESC
LIMIT 100`,
    },
    {
      name: 'search_volume_and_latency',
      description: 'Search volume, zero-result volume, average results, and P50/P95 latency',
      sql: `SELECT
  blob2 AS site,
  blob3 AS surface,
  blob7 AS engine_path,
  SUM(_sample_interval) AS searches,
  sumIf(_sample_interval, blob10 = 'zero') AS zero_result_searches,
  SUM(_sample_interval * double2) / SUM(_sample_interval) AS avg_results,
  quantileExactWeighted(0.50)(double1, _sample_interval) AS p50_latency_ms,
  quantileExactWeighted(0.95)(double1, _sample_interval) AS p95_latency_ms
FROM ${DATASET}
WHERE ${timeFilter}
  AND blob1 = 'search'
  AND double2 >= 0${siteFilter}
GROUP BY site, surface, engine_path
ORDER BY searches DESC
LIMIT 50`,
    },
    {
      name: 'top_search_queries',
      description: 'Top normalized search queries with result count and median latency',
      sql: `SELECT
  blob2 AS site,
  blob6 AS query_norm,
  SUM(_sample_interval) AS searches,
  sumIf(_sample_interval, blob10 = 'zero') AS zero_result_searches,
  SUM(_sample_interval * double2) / SUM(_sample_interval) AS avg_results,
  quantileExactWeighted(0.50)(double1, _sample_interval) AS p50_latency_ms
FROM ${DATASET}
WHERE ${timeFilter}
  AND blob1 = 'search'
  AND double2 >= 0
  AND blob6 != ''${siteFilter}
GROUP BY site, query_norm
ORDER BY searches DESC
LIMIT 50`,
    },
    {
      name: 'zero_result_queries',
      description: 'Top zero-result search queries (blob10 = zero)',
      sql: `SELECT
  blob2 AS site,
  blob3 AS surface,
  blob6 AS query_norm,
  SUM(_sample_interval) AS zero_searches
FROM ${DATASET}
WHERE ${timeFilter}
  AND blob1 = 'search'
  AND double2 >= 0
  AND blob10 = 'zero'
  AND blob6 != ''${siteFilter}
GROUP BY site, surface, query_norm
ORDER BY zero_searches DESC
LIMIT 50`,
    },
    {
      name: 'search_ctr',
      // Targets /accounts/{id}/analytics_engine/sql (Workers Analytics Engine SQL API);
      // inner columns use distinct names from outer aliases to avoid ClickHouse cyclic-alias errors.
      description:
        'Sample-weighted search CTR correlating search and result_click on non-empty blob11 (search_id)',
      sql: `SELECT
  site,
  COUNT() AS searches_with_id,
  countIf(click_rows > 0) AS clicked_searches,
  SUM(search_weight) AS weighted_searches,
  SUM(click_weight) AS weighted_clicks,
  sumIf(search_weight, click_rows > 0) AS clicked_weighted_searches,
  sumIf(search_weight, click_rows > 0) / SUM(search_weight) AS search_ctr
FROM (
  SELECT
    blob2 AS site,
    blob11 AS search_id,
    sumIf(_sample_interval, blob1 = 'search' AND double2 >= 0) AS search_weight,
    sumIf(_sample_interval, blob1 = 'result_click') AS click_weight,
    countIf(blob1 = 'result_click') AS click_rows
  FROM ${DATASET}
  WHERE ${timeFilter}
    AND (blob1 = 'search' OR blob1 = 'result_click')
    AND blob11 != ''${innerSiteFilter}
  GROUP BY site, search_id
  HAVING search_weight > 0
)
GROUP BY site
ORDER BY weighted_searches DESC
LIMIT 50`,
    },
    {
      name: 'click_rank_distribution',
      description: 'Click-rank distribution by site and result kind',
      sql: `SELECT
  blob2 AS site,
  blob8 AS result_kind,
  double3 AS rank,
  SUM(_sample_interval) AS clicks
FROM ${DATASET}
WHERE ${timeFilter}
  AND blob1 = 'result_click'
  AND double3 > 0${siteFilter}
GROUP BY site, result_kind, rank
ORDER BY site ASC, rank ASC
LIMIT 100`,
    },
    {
      name: 'top_views',
      description: 'Top page/view opens by site, route template, and item ID',
      sql: `SELECT
  blob2 AS site,
  blob4 AS route_template,
  blob5 AS item_id,
  SUM(_sample_interval) AS views
FROM ${DATASET}
WHERE ${timeFilter}
  AND blob1 = 'view_open'${siteFilter}
GROUP BY site, route_template, item_id
ORDER BY views DESC
LIMIT 50`,
    },
    {
      name: 'top_actions',
      description: 'Top user actions and outbound source clicks',
      sql: `SELECT
  blob2 AS site,
  blob3 AS surface,
  blob9 AS action_name,
  blob5 AS item_id,
  blob13 AS referrer_kind,
  SUM(_sample_interval) AS actions
FROM ${DATASET}
WHERE ${timeFilter}
  AND blob1 = 'action'${siteFilter}
GROUP BY site, surface, action_name, item_id, referrer_kind
ORDER BY actions DESC
LIMIT 50`,
    },
    {
      name: 'perf_and_api_latency',
      description: 'P50/P95 latency and average payload size for api_call and data_perf',
      sql: `SELECT
  blob2 AS site,
  blob1 AS event,
  blob3 AS surface,
  blob4 AS route_template,
  blob7 AS engine_path,
  blob10 AS status,
  SUM(_sample_interval) AS calls,
  quantileExactWeighted(0.50)(double1, _sample_interval) AS p50_latency_ms,
  quantileExactWeighted(0.95)(double1, _sample_interval) AS p95_latency_ms,
  SUM(_sample_interval * double4) / SUM(_sample_interval) AS avg_bytes
FROM ${DATASET}
WHERE ${timeFilter}
  AND (blob1 = 'api_call' OR blob1 = 'data_perf')${siteFilter}
GROUP BY site, event, surface, route_template, engine_path, status
ORDER BY calls DESC
LIMIT 50`,
    },
    {
      name: 'client_errors',
      description: 'Client error counts by site, surface, route, action, status, and HTTP status',
      sql: `SELECT
  blob2 AS site,
  blob3 AS surface,
  blob4 AS route_template,
  blob9 AS action_name,
  blob10 AS status,
  double5 AS http_status,
  SUM(_sample_interval) AS errors
FROM ${DATASET}
WHERE ${timeFilter}
  AND blob1 = 'client_error'${siteFilter}
GROUP BY site, surface, route_template, action_name, status, http_status
ORDER BY errors DESC
LIMIT 50`,
    },
  ];
}

/**
 * @param {string} sql
 * @param {{ accountId: string, apiToken: string, fetchImpl?: typeof fetch }} options
 */
export async function runSqlQuery(sql, { accountId, apiToken, fetchImpl = fetch }) {
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/analytics_engine/sql`;
  const res = await fetchImpl(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiToken}`,
      'Content-Type': 'text/plain; charset=utf-8',
    },
    body: `${sql}\nFORMAT JSON`,
    signal: AbortSignal.timeout(30_000),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Cloudflare SQL API returned HTTP ${res.status}: ${text.slice(0, 400)}`);
  }
  return JSON.parse(text);
}

function formatTable(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return '(no rows)';
  const cols = Object.keys(rows[0]);
  const widths = cols.map((col) =>
    Math.max(col.length, ...rows.map((r) => String(r[col] ?? '').length))
  );
  const sep = widths.map((w) => '-'.repeat(w)).join('  ');
  const formatRow = (vals) => vals.map((v, i) => String(v).padEnd(widths[i])).join('  ');
  return [
    formatRow(cols),
    sep,
    ...rows.map((r) => formatRow(cols.map((col) => r[col] ?? ''))),
  ].join('\n');
}

function printUsage() {
  console.log(`Usage: node deploy/events/report.mjs [options]

Options:
  --days <1..90>     Lookback window in days (default: ${DEFAULT_DAYS})
  --site <slug>      Filter to one site (${ALLOWED_SITES.join(', ')})
  --query <name>     Print or run a single named query
  --print-sql        Print ready-to-run SQL without contacting Cloudflare
  --json             Print raw JSON results (live mode only)
  -h, --help         Show this help text

Environment (live mode):
  CLOUDFLARE_API_TOKEN   Bearer token with Account Analytics Read permission
  CLOUDFLARE_ACCOUNT_ID  Cloudflare account ID (default: ${DEFAULT_ACCOUNT_ID})`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printUsage();
    return;
  }

  let queries = buildQueries({ days: opts.days, site: opts.site });
  if (opts.queryName) {
    queries = queries.filter((q) => q.name === opts.queryName);
    if (queries.length === 0) {
      throw new Error(`Unknown --query "${opts.queryName}"`);
    }
  }

  if (opts.printSql) {
    for (const q of queries) {
      console.log(`-- [${q.name}] ${q.description}`);
      console.log(`${q.sql}\n`);
    }
    return;
  }

  const apiToken = process.env.CLOUDFLARE_API_TOKEN;
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID || DEFAULT_ACCOUNT_ID;
  if (!apiToken) {
    console.error(
      'CLOUDFLARE_API_TOKEN is not set. Set it (Account Analytics Read) to query live, or pass --print-sql to print queries for Cloudflare MCP.'
    );
    process.exit(1);
  }

  const results = {};
  for (const q of queries) {
    const payload = await runSqlQuery(q.sql, { accountId, apiToken });
    results[q.name] = payload.data ?? [];
    if (!opts.asJson) {
      console.log(`\n=== ${q.name}: ${q.description} ===`);
      console.log(formatTable(payload.data ?? []));
    }
  }
  if (opts.asJson) {
    console.log(JSON.stringify(results, null, 2));
  }
}

const isDirectRun =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  main().catch((err) => {
    console.error(`[events-report] ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
