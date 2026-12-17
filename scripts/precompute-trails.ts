/**
 * Reproducible Per-Release DDK Trail Precomputation & DuckDB Export Script
 *
 * Usage:
 *   npm run precompute:trails
 *   npm run precompute:trails -- --execute   (runs local `duckdb` CLI if installed)
 *
 * Outputs:
 *   - data/precomputed-trails.json           (release-stamped bundle auto-loaded by server.ts)
 *   - data/trails/<trail-id>/routes.sql      (executable WITH RECURSIVE route-discovery CTE)
 *   - data/trails/<trail-id>/traverse.sql    (executable multi-hop read_parquet DuckDB join)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { PrecomputedTrailsBundle } from '../src/types/civic.ts';
import {
  DDK_FEDERATION_POINTER_URL,
  parseFederationRecordGraph,
} from '../src/utils/federationGraph.ts';
import { assertAllowedParquetUrl } from '../src/utils/parquetRangeReader.ts';
import { buildAllPrecomputedTrails } from '../src/utils/precomputedTrails.ts';

async function fetchJsonStrict(url: string): Promise<unknown> {
  assertAllowedParquetUrl(url);
  const res = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  return res.json();
}

function tryRunDuckdbCount(sql: string): number | null {
  try {
    const out = execFileSync('duckdb', ['-json', '-c', sql], {
      encoding: 'utf8',
      timeout: 30_000,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const rows = JSON.parse(out) as { matching_rows?: number }[];
    if (!Array.isArray(rows)) return null;
    return rows.reduce((sum, r) => sum + Number(r.matching_rows ?? 0), 0);
  } catch {
    return null;
  }
}

async function main() {
  const executeDuckdb = process.argv.includes('--execute');
  const outRoot = path.resolve(process.cwd(), 'data');
  const trailsDir = path.join(outRoot, 'trails');
  fs.mkdirSync(trailsDir, { recursive: true });

  console.log(`Fetching DDK federation pointer: ${DDK_FEDERATION_POINTER_URL}`);
  const pointer = (await fetchJsonStrict(DDK_FEDERATION_POINTER_URL)) as {
    release_id?: string;
    federation?: { url?: string };
  };
  const fedUrl = pointer.federation?.url;
  if (!fedUrl) {
    throw new Error('Missing federation.url in federation pointer');
  }

  const fedManifest = (await fetchJsonStrict(fedUrl)) as {
    graph?: { url?: string };
  };
  const graphUrl = fedManifest.graph?.url;
  if (!graphUrl) {
    throw new Error('Missing graph.url in federation.json');
  }

  const recordGraphRaw = await fetchJsonStrict(graphUrl);
  const releaseId = String(pointer.release_id ?? 'live');
  const fedGraph = parseFederationRecordGraph(
    fedManifest,
    recordGraphRaw,
    releaseId
  );

  const computedAt = new Date().toISOString();
  const trails = buildAllPrecomputedTrails(
    fedGraph,
    {
      federationCatalogCount: fedGraph.catalogs.length,
      federationNodeCount: fedGraph.nodeCount,
      federationEdgeCount: fedGraph.edgeCount,
      federationBridgeCount: fedGraph.crossCatalogBridgeCount,
    },
    computedAt
  );

  for (const trail of trails) {
    const dir = path.join(trailsDir, trail.id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'routes.sql'),
      `${trail.duckdbRecursiveCteSql}\n`,
      'utf8'
    );
    fs.writeFileSync(
      path.join(dir, 'traverse.sql'),
      `${trail.duckdbTraverseSql}\n`,
      'utf8'
    );

    if (executeDuckdb && trail.hops.length > 0) {
      const matched = tryRunDuckdbCount(trail.duckdbTraverseSql);
      if (matched !== null) {
        trail.headlineMetrics = [
          {
            label: 'Verified Sample Rows',
            value: matched.toLocaleString('en-US'),
          },
          ...trail.headlineMetrics.slice(0, 2),
        ];
      }
    }
  }

  const bundle: PrecomputedTrailsBundle = {
    releaseId: fedGraph.releaseId,
    releaseShortId: fedGraph.releaseShortId,
    computedAt,
    source: 'bundle',
    graphUrl: fedGraph.graphUrl,
    routesSqlUrl: fedGraph.routesSqlUrl,
    trails: trails.map((t) => ({ ...t, source: 'bundle' })),
  };

  const bundlePath = path.join(outRoot, 'precomputed-trails.json');
  fs.writeFileSync(bundlePath, JSON.stringify(bundle, null, 2), 'utf8');

  console.log(
    `Exported ${trails.length} precomputed trails for DDK release ${fedGraph.releaseShortId} -> ${path.relative(process.cwd(), bundlePath)}`
  );
  console.log(
    `Wrote executable routes.sql (WITH RECURSIVE CTE) and traverse.sql under data/trails/`
  );
}

main().catch((err) => {
  console.error('[precompute-trails] failed:', err);
  process.exit(1);
});
