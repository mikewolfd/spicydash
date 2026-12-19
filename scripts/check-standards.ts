/**
 * CL-SPEC-1 Automated Standards Gate (wired into `npm run check`).
 *
 * Exits with a non-zero code if ANY of the 11 rules fail:
 *   1. Explicit `any` or TypeScript ignore/expect-error directives
 *   2. Uncommented empty `catch {}` blocks
 *   3. Silent `.catch(...)` promise fallbacks without logging/error state
 *   4. Duplicate top-level `function` names across non-test files
 *   5. Hardcoded catalog URLs outside `src/config/`
 *   6. Module-level `Map` caches or hand-rolled promise caches
 *   7. Raw `fetch(` outside shared helpers (`src/utils/api.ts`, `src/utils/ddkFetch.ts`)
 *   8. Layer violations (upward imports or UI -> server imports)
 *   9. Runtime dependency cycles (Tarjan SCC)
 *  10. Non-test modules under `src/` imported only by test files
 *  11. Non-test files over 800 lines (only allowlist: shrinking-only baseline
 *      in `scripts/oversized-baseline.json` — fails on any unlisted >800-line
 *      file OR any listed file exceeding its baseline line count).
 *
 * Usage:
 *   npx tsx scripts/check-standards.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRepoGraph, isTestFile } from './dagShared.ts';
import {
  findAnyOrTsIgnore,
  findDuplicateTopLevelFunctions,
  findHardcodedCatalogUrls,
  findModuleLevelMapCaches,
  findRawFetchCalls,
  findSilentCatchFallbacks,
  findTestOnlyModules,
  findUncommentedEmptyCatches,
  type ViolationItem,
} from './standardsScanners.ts';

export const FILE_LINE_CEILING = 800;

export interface StandardsCheckOptions {
  /** Optional map of pre-existing >800-line files -> max allowed line count (shrinking-only). */
  oversizedBaseline?: Record<string, number>;
  /** Override path to oversized-baseline.json when oversizedBaseline is not passed. */
  baselinePath?: string;
}

export interface StandardsCheckResult {
  passed: boolean;
  fileCount: number;
  violations: ViolationItem[];
  ratchetHints: string[];
}

export function loadOversizedBaseline(baselinePath: string): Record<string, number> {
  if (!fs.existsSync(baselinePath)) return {};
  const parsed = JSON.parse(fs.readFileSync(baselinePath, 'utf8')) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Invalid oversized baseline JSON at ${baselinePath}`);
  }
  const out: Record<string, number> = {};
  for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof val !== 'number' || !Number.isFinite(val)) {
      throw new Error(`Invalid line count for "${key}" in ${baselinePath}`);
    }
    out[key] = val;
  }
  return out;
}

export function checkRepoStandards(
  root: string,
  options: StandardsCheckOptions = {}
): StandardsCheckResult {
  const baseline =
    options.oversizedBaseline ??
    loadOversizedBaseline(
      options.baselinePath ?? path.join(root, 'scripts', 'oversized-baseline.json')
    );

  const graph = buildRepoGraph(root, { includeAssets: true });
  const violations: ViolationItem[] = [];
  const ratchetHints: string[] = [];

  for (const f of graph.files) {
    const testFile = isTestFile(f.relPath);
    // Rule 1: any or TypeScript suppression directives (all files)
    violations.push(...findAnyOrTsIgnore(f.relPath, f.content));

    if (!testFile) {
      // Rule 2: uncommented empty catches
      violations.push(...findUncommentedEmptyCatches(f.relPath, f.content));
      // Rule 3: silent .catch fallbacks
      violations.push(...findSilentCatchFallbacks(f.relPath, f.content));
      // Rule 5: hardcoded catalog URLs outside src/config/
      violations.push(...findHardcodedCatalogUrls(f.relPath, f.content));
      // Rule 6: module-level Map caches / hand-rolled promise caches
      violations.push(...findModuleLevelMapCaches(f.relPath, f.content));
      // Rule 7: raw fetch() outside shared helpers
      violations.push(...findRawFetchCalls(f.relPath, f.content));

      // Rule 11: 800-line ceiling with shrinking-only baseline
      const baselineLimit = baseline[f.relPath];
      if (f.lines > FILE_LINE_CEILING) {
        if (baselineLimit === undefined) {
          violations.push({
            rule: 'max-file-lines',
            file: f.relPath,
            detail: `File has ${f.lines} lines (limit ${FILE_LINE_CEILING}) and is not in oversized-baseline.json`,
          });
        } else if (f.lines > baselineLimit) {
          violations.push({
            rule: 'max-file-lines',
            file: f.relPath,
            detail: `Oversized file grew from baseline ${baselineLimit} to ${f.lines} lines (baseline may only shrink)`,
          });
        } else if (f.lines < baselineLimit) {
          ratchetHints.push(
            `${f.relPath}: shrank ${baselineLimit} -> ${f.lines} lines (baseline can be tightened)`
          );
        }
      } else if (baselineLimit !== undefined) {
        ratchetHints.push(
          `${f.relPath}: now ${f.lines} lines <= ${FILE_LINE_CEILING} (remove from oversized-baseline.json)`
        );
      }
    }
  }

  // Validate baseline entries themselves are > FILE_LINE_CEILING
  for (const [file, limit] of Object.entries(baseline)) {
    if (limit <= FILE_LINE_CEILING) {
      violations.push({
        rule: 'max-file-lines',
        file,
        detail: `Baseline entry (${limit} lines) must not be <= ${FILE_LINE_CEILING}; remove it`,
      });
    }
  }

  // Rule 4: duplicate top-level function names across non-test files
  violations.push(...findDuplicateTopLevelFunctions(graph.files));

  // Rule 8: layer violations
  for (const lv of graph.layerViolations) {
    violations.push({
      rule: 'no-layer-violation',
      file: lv.from,
      detail: `${lv.reason}: ${lv.from} (${lv.fromLayer}) -> ${lv.to} (${lv.toLayer}) [${lv.kind}]`,
    });
  }

  // Rule 9: runtime cycles
  for (const cycle of graph.runtimeCycles) {
    violations.push({
      rule: 'no-runtime-cycle',
      file: cycle[0],
      detail: `Runtime dependency cycle: ${cycle.join(' -> ')} -> ${cycle[0]}`,
    });
  }

  // Rule 10: modules only imported by tests
  violations.push(...findTestOnlyModules(graph));

  violations.sort(
    (a, b) =>
      a.rule.localeCompare(b.rule) ||
      a.file.localeCompare(b.file) ||
      (a.line ?? 0) - (b.line ?? 0)
  );

  return {
    passed: violations.length === 0,
    fileCount: graph.files.length,
    violations,
    ratchetHints,
  };
}

function runStandardsCli(): void {
  const root = process.cwd();
  const result = checkRepoStandards(root);

  if (result.ratchetHints.length > 0) {
    console.log('Baseline ratchet hints:');
    for (const hint of result.ratchetHints) {
      console.log(`  - ${hint}`);
    }
  }

  if (!result.passed) {
    console.error(
      `CL-SPEC-1 check FAILED: ${result.violations.length} violation(s) across ${result.fileCount} files.`
    );
    for (const v of result.violations) {
      const loc = v.line ? `${v.file}:${v.line}` : v.file;
      console.error(`  [${v.rule}] ${loc} — ${v.detail}`);
    }
    process.exit(1);
  }

  console.log(
    `CL-SPEC-1 check PASSED: 0 violations across ${result.fileCount} files.`
  );
}

const isDirectRun =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  runStandardsCli();
}
