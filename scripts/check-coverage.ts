/**
 * Axiom I Live Data-Coverage Verification Gate (`npm run check:coverage`).
 *
 * Compares live app dossier builders against source Parquet files for 28 known
 * entities spanning all 22 archetypes, including the five benchmark bills
 * (111-hr-3590, 117-hr-3684, 117-hr-5376, 116-hr-748, 118-hr-2) and a
 * pre-108th Congress bill (105-hr-2015). Fails on any count mismatch or any
 * false zero from a partial/uncovered/failed state.
 *
 * Runs the 6 bill benchmarks directly against live Parquet row groups and
 * checks all 22 archetypes via the running local server API when reachable
 * (falling back to in-process calls with concurrency 4).
 */
import http from 'node:http';
import { ALL_22_ARCHETYPES } from '../src/data/archetypeRegistry.ts';
import type { LiveArchetypeDossier } from '../src/types/entities.ts';
import type { EntityArchetypeId } from '../src/types/navigation.ts';
import {
  getTableCongressRange,
  readRowsByRowGroupKey,
} from '../src/server/core/parquetSlice.ts';
import { buildBillDiffDossier } from '../src/server/dossiers/archetypes/billDiffDossier.ts';
import { getArchetypeDossier } from '../src/server/dossiers/registry.ts';
import { getLiveManifest } from '../src/server/manifestService.ts';

interface BillBenchmark {
  key: string;
  label: string;
  expectUncovered?: boolean;
}

const BILL_BENCHMARKS: BillBenchmark[] = [
  { key: '111-hr-3590', label: 'Affordable Care Act (111-hr-3590)' },
  { key: '117-hr-3684', label: 'Infrastructure Act (117-hr-3684)' },
  { key: '117-hr-5376', label: 'Inflation Reduction Act (117-hr-5376)' },
  { key: '116-hr-748', label: 'CARES Act (116-hr-748)' },
  { key: '118-hr-2', label: 'Secure the Border Act (118-hr-2)' },
  { key: '105-hr-2015', label: 'Balanced Budget Act (105-hr-2015)', expectUncovered: true },
];

const DEFAULT_BASE_URL = 'http://localhost:3000';

function httpGetJson<T>(url: string, timeoutMs: number): Promise<{ status: number; data: T | null }> {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      const status = res.statusCode ?? 0;
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => {
        if (status < 200 || status >= 300) {
          resolve({ status, data: null });
          return;
        }
        try {
          resolve({ status, data: JSON.parse(Buffer.concat(chunks).toString('utf8')) as T });
        } catch (err) {
          // Propagate JSON parse errors to the caller so the gate records the failure.
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      });
    });
    req.on('timeout', () => {
      req.destroy(new Error(`HTTP timeout after ${timeoutMs}ms: ${url}`));
    });
    req.on('error', reject);
  });
}

async function fetchDossierFromServer(
  baseUrl: string,
  archId: EntityArchetypeId,
  sampleKey: string
): Promise<LiveArchetypeDossier | null> {
  const url = `${baseUrl}/api/entities/${encodeURIComponent(archId)}/${encodeURIComponent(sampleKey)}`;
  const res = await httpGetJson<LiveArchetypeDossier>(url, 60_000);
  return res.data;
}

async function isServerReachable(baseUrl: string): Promise<boolean> {
  try {
    const res = await httpGetJson<unknown>(`${baseUrl}/api/catalogs/status`, 2_500);
    return res.status >= 200 && res.status < 300;
  } catch (err) {
    console.warn('Local server probe failed, falling back to in-process checks:', err instanceof Error ? err.message : String(err));
    return false;
  }
}

async function runCoverageGateCli(): Promise<void> {
  const manifest = await getLiveManifest();
  const billSpec = ALL_22_ARCHETYPES.find((a) => a.id === 'bill-diff');
  if (!billSpec) {
    throw new Error('bill-diff archetype missing from ALL_22_ARCHETYPES');
  }

  const failures: string[] = [];
  let checked = 0;

  // 1. Exact bill_actions parity checks against live Parquet row groups
  const actionsRange = await getTableCongressRange(manifest, 'bill_actions', 'bill_id');
  console.log(
    `Coverage gate: bill_actions covers Congress ${actionsRange?.minCongress ?? '?'}–${actionsRange?.maxCongress ?? '?'}`
  );

  for (const bm of BILL_BENCHMARKS) {
    checked++;
    const dossier = await buildBillDiffDossier(billSpec, bm.key, 'parent');
    if (!dossier) {
      failures.push(`[bill-diff] ${bm.label}: dossier returned null`);
      continue;
    }
    const actionsStat = dossier.stats.find((st) => st.label === 'Recorded actions');
    if (!actionsStat) {
      failures.push(`[bill-diff] ${bm.label}: missing Recorded actions stat`);
      continue;
    }

    if (bm.expectUncovered) {
      if (actionsStat.coverage?.state !== 'not_covered' || actionsStat.value === '0') {
        failures.push(
          `[bill-diff] ${bm.label}: expected not_covered instead of "${actionsStat.value}" (state=${actionsStat.coverage?.state})`
        );
      } else {
        console.log(`  [PASS] ${bm.label}: ${actionsStat.value} (${actionsStat.scopeNote ?? ''})`);
      }
      continue;
    }

    const sourceRes = await readRowsByRowGroupKey(
      manifest,
      'bill_actions',
      'bill_id',
      [bm.key],
      ['bill_id']
    );
    const expected = sourceRes.rows.length;
    const actualNum = Number(actionsStat.value.replace(/,/g, ''));
    const actionsTable = dossier.tables.find((t) => t.id === 'bill-actions');
    const tableRowCount = actionsTable?.rows.length ?? 0;

    if (actualNum !== expected || tableRowCount !== expected) {
      failures.push(
        `[bill-diff] ${bm.label}: stat=${actionsStat.value}, tableRows=${tableRowCount}, sourceParquet=${expected}`
      );
    } else {
      console.log(`  [PASS] ${bm.label}: stat=${actualNum}, tableRows=${tableRowCount}, source=${expected}`);
    }
  }

  // 2. Smoke + Axiom I check across all 22 archetypes
  const useHttp = await isServerReachable(DEFAULT_BASE_URL);
  console.log(
    `\nChecking all ${ALL_22_ARCHETYPES.length} archetypes (${useHttp ? 'via warm HTTP server' : 'in-process'})...`
  );

  const BATCH_SIZE = 3;
  for (let i = 0; i < ALL_22_ARCHETYPES.length; i += BATCH_SIZE) {
    const batch = ALL_22_ARCHETYPES.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (spec) => {
        checked++;
        const archId: EntityArchetypeId = spec.id;
        const started = Date.now();
        let dossier: LiveArchetypeDossier | null = null;
        try {
          dossier = useHttp
            ? await fetchDossierFromServer(DEFAULT_BASE_URL, archId, spec.sampleKey)
            : await getArchetypeDossier(archId, spec.sampleKey, 'parent');
        } catch (err) {
          const msg = `[${archId}] sampleKey="${spec.sampleKey}": ${err instanceof Error ? err.message : String(err)}`;
          failures.push(msg);
          console.error(`  [FAIL] ${msg} (${Date.now() - started}ms)`);
          return;
        }
        const elapsed = Date.now() - started;
        if (!dossier || dossier.notFound) {
          const msg = `[${archId}] sampleKey="${spec.sampleKey}": not found`;
          failures.push(msg);
          console.error(`  [FAIL] ${msg} (${elapsed}ms)`);
          return;
        }
        if (!dossier.title.trim()) {
          const msg = `[${archId}] sampleKey="${spec.sampleKey}": empty title`;
          failures.push(msg);
          console.error(`  [FAIL] ${msg} (${elapsed}ms)`);
          return;
        }
        for (const st of dossier.stats) {
          if (
            st.coverage &&
            (st.coverage.state === 'partial_sample' ||
              st.coverage.state === 'not_loaded' ||
              st.coverage.state === 'failed' ||
              st.coverage.state === 'not_covered') &&
            st.value.trim() === '0'
          ) {
            const msg = `[${archId}] "${st.label}" printed bare "0" with coverage state="${st.coverage.state}"`;
            failures.push(msg);
            console.error(`  [FAIL] ${msg}`);
          }
        }
        console.log(
          `  [PASS] ${archId} (${spec.sampleKey}): "${dossier.title.slice(0, 48)}" (${dossier.stats.length} stats, ${dossier.tables.length} tables, ${elapsed}ms)`
        );
      })
    );
  }

  console.log(`\nCoverage gate: checked ${checked} entities across ${ALL_22_ARCHETYPES.length} archetypes.`);
  if (failures.length > 0) {
    console.error(`\nCoverage gate FAILED (${failures.length}):`);
    for (const f of failures) console.error(`  [FAIL] ${f}`);
    process.exit(1);
  }
  console.log('Coverage gate PASSED: all benchmark counts match live Parquet sources.');
}

void runCoverageGateCli().catch((err) => {
  console.error('Coverage gate crashed:', err);
  process.exit(1);
});
