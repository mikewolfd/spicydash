/**
 * CL-SPEC-1 Automated Standards Gate (wired into `npm run check`).
 *
 * Exits with a non-zero code if ANY of the 22 rules fail. Each rule has a test in
 * scripts/check-standards.test.ts that feeds it a bad input.
 *   0. Source files the parser cannot read (no other rule could check them)
 *   1. Explicit `any` or TypeScript ignore/expect-error/nocheck comments
 *   2. `catch` blocks that hide the error (an `Expected:` comment explains the rest)
 *   3. `.catch(...)` and `.then(ok, ...)` handlers that hide the rejection, inline or by name
 *   4. Duplicate top-level functions across non-test files: same name, or same body
 *   5. Hardcoded catalog URLs outside `src/config/`
 *   6. Module-level `Map` caches or hand-rolled promise caches
 *   7. Any use of the global `fetch` outside the shared helpers
 *   8. Layer violations (upward imports, UI -> server, server -> UI)
 *   9. Runtime dependency cycles (Tarjan SCC)
 *  10. Modules under `src/` that no entry point reaches (unused, or used only by tests)
 *  11. Non-test files over 800 lines (shrinking-only baseline: `scripts/oversized-baseline.json`)
 *  12. Non-test functions over 250 lines (shrinking-only baseline: `scripts/oversized-functions-baseline.json`)
 *  13. package.json and package-lock.json dependency lockfile agreement (`npm ci` safety)
 *  14. CL-VIS-1 static visual rules
 *  15. CL-VIS-1 CSS token contrast matrix, effects and global wrap discipline
 *  16. Every bounded read in `src/server/` must use or pass on its own coverage
 *  17. docs/DAG_COMPLIANCE_INVENTORY.csv lists every source file and claims no outdated review
 *  18. Never pass DOM nodes or React elements to assert.equal/strictEqual/deepEqual in tests
 *  19. Never render raw exception text or technical error strings in src/components/
 *  20. Never use banned CL-UX-1 UX-31 jargon in text written for readers
 *  21. Non-test functions with more than 60 paths through them
 *
 * Usage:
 *   npx tsx scripts/check-standards.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRepoGraph, isTestFile } from './dagShared.ts';
import { findInventoryViolations } from './reviewInventory.ts';
import {
  findAnyOrTsIgnore,
  findDomAssertEqualViolations,
  findDuplicateTopLevelFunctions,
  findHardcodedCatalogUrls,
  findModuleLevelMapCaches,
  findPackageLockViolations,
  findRawFetchCalls,
  findSilentCatchFallbacks,
  findTestOnlyModules,
  findUncommentedEmptyCatches,
  findUnparseableSource,
  measureFunctions,
  type ViolationItem,
} from './standardsScanners.ts';
import { findCappedReadViolations } from './coverageScanners.ts';
import {
  findCssTokenAndWrapViolations,
  findVisualStandardViolations,
} from './visualScanners.ts';
import {
  findBannedJargonViolations,
  findRawErrorRenderViolations,
} from './uxScanners.ts';

export const FILE_LINE_CEILING = 800;
export const FUNCTION_LINE_CEILING = 250;
/** Branches + 1. A function can be short and still too tangled to check by reading. */
export const FUNCTION_PATH_CEILING = 60;

export interface StandardsCheckOptions {
  /** Optional map of pre-existing >800-line files -> max allowed line count (shrinking-only). */
  oversizedBaseline?: Record<string, number>;
  /** Override path to oversized-baseline.json when oversizedBaseline is not passed. */
  baselinePath?: string;
  /** Optional map of pre-existing >250-line functions (`file::name`) -> max allowed line count. */
  oversizedFunctionsBaseline?: Record<string, number>;
  /** Override path to oversized-functions-baseline.json. */
  functionsBaselinePath?: string;
}

export interface StandardsCheckResult {
  passed: boolean;
  fileCount: number;
  violations: ViolationItem[];
  ratchetHints: string[];
}

export function loadLineBaseline(baselinePath: string): Record<string, number> {
  if (!fs.existsSync(baselinePath)) return {};
  const parsed = JSON.parse(fs.readFileSync(baselinePath, 'utf8')) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Invalid baseline JSON at ${baselinePath}`);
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
    loadLineBaseline(
      options.baselinePath ?? path.join(root, 'scripts', 'oversized-baseline.json')
    );
  const fnBaseline =
    options.oversizedFunctionsBaseline ??
    loadLineBaseline(
      options.functionsBaselinePath ??
        path.join(root, 'scripts', 'oversized-functions-baseline.json')
    );

  const graph = buildRepoGraph(root, { includeAssets: true });
  const violations: ViolationItem[] = [];
  const ratchetHints: string[] = [];
  const seenOversizedFnKeys = new Set<string>();
  const parseFailures = new Set<string>();

  for (const f of graph.files) {
    const testFile = isTestFile(f.relPath);
    // Rule 0: the other rules cannot see into a file that does not parse
    const unparseable = findUnparseableSource(f.relPath, f.content);
    if (unparseable.length > 0) {
      violations.push(...unparseable);
      parseFailures.add(f.relPath);
      continue;
    }
    // Rule 1: any or TypeScript suppression directives (all files)
    violations.push(...findAnyOrTsIgnore(f.relPath, f.content));

    if (testFile) {
      // Rule 18: forbid DOM node / React element assertions inside assert.equal/deepEqual
      violations.push(...findDomAssertEqualViolations(f.relPath, f.content));
    } else {
      // Rule 2: catch blocks that hide the error
      violations.push(...findUncommentedEmptyCatches(f.relPath, f.content));
      // Rule 3: silent .catch fallbacks
      violations.push(...findSilentCatchFallbacks(f.relPath, f.content));
      // Rule 5: hardcoded catalog URLs outside src/config/
      violations.push(...findHardcodedCatalogUrls(f.relPath, f.content));
      // Rule 6: module-level Map caches / hand-rolled promise caches
      violations.push(...findModuleLevelMapCaches(f.relPath, f.content));
      // Rule 7: the global fetch in any form outside shared helpers
      violations.push(...findRawFetchCalls(f.relPath, f.content));
      // Rule 14: CL-VIS-1 static visual rules (zero allowlists)
      violations.push(...findVisualStandardViolations(f.relPath, f.content));
      // Rule 16: bounded server reads must use or pass on their own coverage
      violations.push(...findCappedReadViolations(f.relPath, f.content));
      // Rule 19: UI components must never render raw err.message or technical error strings
      violations.push(...findRawErrorRenderViolations(f.relPath, f.content));
      // Rule 20: reader-facing copy must never use banned UX-31 jargon
      violations.push(...findBannedJargonViolations(f.relPath, f.content));

      // Rule 11: 800-line file ceiling with shrinking-only baseline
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

      // Rules 12 and 21: 250-line function ceiling (shrinking-only baseline) and path ceiling
      for (const fn of measureFunctions(f.relPath, f.content)) {
        if (fn.pathCount > FUNCTION_PATH_CEILING) {
          violations.push({
            rule: 'max-function-paths',
            file: f.relPath,
            line: fn.startLine,
            detail: `Function "${fn.name}" has ${fn.pathCount} paths through it (limit ${FUNCTION_PATH_CEILING}); split it into named steps`,
          });
        }
        if (fn.lineCount <= FUNCTION_LINE_CEILING) continue;
        seenOversizedFnKeys.add(fn.key);
        const fnLimit = fnBaseline[fn.key];
        if (fnLimit === undefined) {
          violations.push({
            rule: 'max-function-lines',
            file: f.relPath,
            line: fn.startLine,
            detail: `Function "${fn.name}" has ${fn.lineCount} lines (limit ${FUNCTION_LINE_CEILING}) and is not in oversized-functions-baseline.json`,
          });
        } else if (fn.lineCount > fnLimit) {
          violations.push({
            rule: 'max-function-lines',
            file: f.relPath,
            line: fn.startLine,
            detail: `Oversized function "${fn.name}" grew from baseline ${fnLimit} to ${fn.lineCount} lines (baseline may only shrink)`,
          });
        } else if (fn.lineCount < fnLimit) {
          ratchetHints.push(
            `${fn.key}: shrank ${fnLimit} -> ${fn.lineCount} lines (function baseline can be tightened)`
          );
        }
      }
    }
  }

  // Validate file baseline entries are > FILE_LINE_CEILING
  for (const [file, limit] of Object.entries(baseline)) {
    if (limit <= FILE_LINE_CEILING) {
      violations.push({
        rule: 'max-file-lines',
        file,
        detail: `Baseline entry (${limit} lines) must not be <= ${FILE_LINE_CEILING}; remove it`,
      });
    }
  }

  // Validate function baseline entries are > FUNCTION_LINE_CEILING
  for (const [key, limit] of Object.entries(fnBaseline)) {
    const file = key.split('::')[0] || key;
    if (limit <= FUNCTION_LINE_CEILING) {
      violations.push({
        rule: 'max-function-lines',
        file,
        detail: `Function baseline entry "${key}" (${limit} lines) must not be <= ${FUNCTION_LINE_CEILING}; remove it`,
      });
    } else if (!seenOversizedFnKeys.has(key)) {
      ratchetHints.push(
        `${key}: no longer > ${FUNCTION_LINE_CEILING} lines (remove from oversized-functions-baseline.json)`
      );
    }
  }

  // Rule 4: duplicate top-level functions across non-test files, by name or by body
  violations.push(
    ...findDuplicateTopLevelFunctions(graph.files.filter((f) => !parseFailures.has(f.relPath)))
  );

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

  // Rule 10: modules that no entry point reaches
  violations.push(...findTestOnlyModules(graph));

  // Rule 13: package.json <-> package-lock.json agreement
  violations.push(...findPackageLockViolations(root));

  // Rule 15: CL-VIS-1 CSS token contrast matrix & global wrap discipline
  violations.push(...findCssTokenAndWrapViolations(root));

  // Rule 17: the review inventory lists every source file and claims no outdated review
  violations.push(...findInventoryViolations(root, graph));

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
