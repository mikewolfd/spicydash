import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  checkRepoStandards,
  FILE_LINE_CEILING,
  FUNCTION_LINE_CEILING,
  FUNCTION_PATH_CEILING,
} from './check-standards.ts';
import { readReviewRecords, renderInventory } from './audit-dag-csv.ts';
import { buildRepoGraph } from './dagShared.ts';
import { assertReportIsCurrent, renderMarkdown } from './generate-dag.ts';
import { contentHash, loadInventoryRows } from './reviewInventory.ts';
import type { ViolationItem } from './standardsScanners.ts';
import { findCssTokenAndWrapViolations } from './visualScanners.ts';

function withTempRepo(
  files: Record<string, string>,
  fn: (dir: string) => void
): void {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cl-spec-1-'));
  try {
    for (const [rel, content] of Object.entries(files)) {
      const full = path.join(dir, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content, 'utf8');
    }
    fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('clean synthetic repo passes every CL-SPEC-1 rule', () => {
  withTempRepo(
    {
      'src/config/urls.ts': `export const CATALOG_URL = 'https://data.spicygov.ai/ddk-catalogs/spicygov/current.json';\n`,
      'src/utils/api.ts': `export async function fetchApi(url: string): Promise<Response> { return fetch(url); }\n`,
      'src/utils/helper.ts': `import { CATALOG_URL } from '../config/urls.ts';\nexport function readUrl(): string { return CATALOG_URL; }\n`,
      'src/App.tsx': `import { fetchApi } from './utils/api.ts';\nimport { readUrl } from './utils/helper.ts';\nexport function App(): string { return readUrl(); }\nexport const load = () => fetchApi(readUrl());\n`,
    },
    (dir) => {
      const res = checkRepoStandards(dir, {
        oversizedBaseline: {},
        oversizedFunctionsBaseline: {},
      });
      assert.equal(res.passed, true, JSON.stringify(res.violations));
      assert.equal(res.violations.length, 0);
    }
  );
});

test('Rule 1: catches explicit any and @ts-ignore / @ts-expect-error', () => {
  withTempRepo(
    {
      'src/utils/badAny.ts': `// @ts-ignore\nexport function parse(x: any): unknown { return x as any; }\n`,
      'src/App.tsx': `import { parse } from './utils/badAny.ts';\nexport const v = parse(1);\n`,
    },
    (dir) => {
      const res = checkRepoStandards(dir, { oversizedBaseline: {}, oversizedFunctionsBaseline: {} });
      assert.equal(res.passed, false);
      const hits = res.violations.filter((v) => v.rule === 'no-any-or-ts-ignore');
      assert.ok(hits.length >= 3, `Expected >= 3 Rule 1 hits, got ${hits.length}`);
    }
  );
});

test('Rule 2: a catch must log, rethrow, use the error or carry an "Expected:" comment', () => {
  withTempRepo(
    {
      'src/utils/badCatch.ts': [
        `export function a(): void { try { JSON.parse('{'); } catch {} }`,
        `export function b(): null { try { JSON.parse('{'); return null; } catch { return null; } }`,
        `export function c(): null { try { JSON.parse('{'); return null; } catch { /* intentional */ return null; } }`,
        `export function d(): null { try { JSON.parse('{'); return null; } catch (e) { console.warn(e); return null; } }`,
        `export function e(): string { try { return new URL('x').host; } catch { return 'https://example.gov//'; } }`,
        `export function f(): null { try { JSON.parse('{'); return null; } catch { /* Expected: the note is optional */ return null; } }`,
        `export function g(): string { try { return new URL('x').host; } catch (err) { return String(err); } }`,
      ].join('\n') + '\n',
      'src/App.tsx': `import * as all from './utils/badCatch.ts';\nexport const x = all;\n`,
    },
    (dir) => {
      const res = checkRepoStandards(dir, { oversizedBaseline: {}, oversizedFunctionsBaseline: {} });
      assert.equal(res.passed, false);
      const hits = res.violations.filter((v) => v.rule === 'no-empty-catch');
      // Line 3 only has a comment, line 5 only has '//' inside a string: neither explains the catch.
      assert.deepEqual(hits.map((h) => h.line), [1, 2, 3, 5], JSON.stringify(hits));
    }
  );
});

test('Rule 3: catches silent .catch fallbacks without logging or error state', () => {
  withTempRepo(
    {
      'src/utils/badDotCatch.ts': `export function load(p: Promise<string>): Promise<string | null> { return p.catch(() => null); }\n`,
      'src/App.tsx': `import { load } from './utils/badDotCatch.ts';\nexport const x = load(Promise.resolve('ok'));\n`,
    },
    (dir) => {
      const res = checkRepoStandards(dir, { oversizedBaseline: {}, oversizedFunctionsBaseline: {} });
      assert.equal(res.passed, false);
      const hits = res.violations.filter((v) => v.rule === 'no-silent-dot-catch');
      assert.equal(hits.length, 1);
    }
  );
});

test('Rule 4: catches duplicate top-level function declarations AND arrow-function const duplicates', () => {
  withTempRepo(
    {
      'src/utils/a.ts': [
        `export function fmtDate(v: string): string { return v; }`,
        `export function escapeRegExp(v: string): string { return v; }`,
      ].join('\n') + '\n',
      'src/utils/b.ts': [
        `export function fmtDate(v: string): string { return v.trim(); }`,
        `const escapeRegExp = (v: string): string => v.trim();`,
        `export function useLocal(v: string): string { return escapeRegExp(v); }`,
      ].join('\n') + '\n',
      'src/App.tsx': `import { fmtDate as fa, escapeRegExp } from './utils/a.ts';\nimport { fmtDate as fb, useLocal } from './utils/b.ts';\nexport const x = fa('a') + fb('b') + escapeRegExp('c') + useLocal('d');\n`,
    },
    (dir) => {
      const res = checkRepoStandards(dir, { oversizedBaseline: {}, oversizedFunctionsBaseline: {} });
      assert.equal(res.passed, false);
      const hits = res.violations.filter(
        (v) => v.rule === 'no-duplicate-top-level-function'
      );
      assert.equal(hits.length, 4, JSON.stringify(hits));
      assert.ok(hits.some((h) => h.detail.includes('"escapeRegExp"')));
      assert.ok(hits.some((h) => h.detail.includes('"fmtDate"')));
    }
  );
});

test('Rule 5: catches hardcoded catalog URLs outside src/config/', () => {
  withTempRepo(
    {
      'src/utils/badUrl.ts': `export const U = 'https://data.spicygov.ai/ddk-catalogs/spicygov/current.json';\n`,
      'src/App.tsx': `import { U } from './utils/badUrl.ts';\nexport const x = U;\n`,
    },
    (dir) => {
      const res = checkRepoStandards(dir, { oversizedBaseline: {}, oversizedFunctionsBaseline: {} });
      assert.equal(res.passed, false);
      const hits = res.violations.filter((v) => v.rule === 'no-hardcoded-catalog-url');
      assert.equal(hits.length, 1);
    }
  );
});

test('Rule 6: catches module-level Map caches and hand-rolled promise caches', () => {
  withTempRepo(
    {
      'src/utils/badCache.ts': `const mem = new Map<string, number>();\nlet pendingInFlight: Promise<number> | null = null;\nexport function getVal(k: string): number { return mem.get(k) ?? (pendingInFlight ? 1 : 0); }\n`,
      'src/App.tsx': `import { getVal } from './utils/badCache.ts';\nexport const x = getVal('a');\n`,
    },
    (dir) => {
      const res = checkRepoStandards(dir, { oversizedBaseline: {}, oversizedFunctionsBaseline: {} });
      assert.equal(res.passed, false);
      const hits = res.violations.filter((v) => v.rule === 'no-module-map-cache');
      assert.equal(hits.length, 2);
    }
  );
});

test('Rule 7: catches bare fetch(), globalThis.fetch(), and window.fetch() outside shared helpers', () => {
  withTempRepo(
    {
      'src/utils/badFetch.ts': [
        `export function ping1(): Promise<Response> { return fetch('/api/health'); }`,
        `export function ping2(): Promise<Response> { return globalThis.fetch('/api/health'); }`,
        `export function ping3(): Promise<Response> { return window.fetch('/api/health'); }`,
      ].join('\n') + '\n',
      'src/App.tsx': `import { ping1, ping2, ping3 } from './utils/badFetch.ts';\nexport const x = [ping1, ping2, ping3];\n`,
    },
    (dir) => {
      const res = checkRepoStandards(dir, { oversizedBaseline: {}, oversizedFunctionsBaseline: {} });
      assert.equal(res.passed, false);
      const hits = res.violations.filter((v) => v.rule === 'no-raw-fetch');
      assert.equal(hits.length, 3, JSON.stringify(hits));
    }
  );
});

test('Rule 8: catches layer violations including component importing src/server even after export declarations', () => {
  withTempRepo(
    {
      'src/server/topics.ts': `export const zz = 1;\n`,
      'src/utils/badLayer.ts': `import { zz } from '../server/topics.ts';\nexport const V = zz;\n`,
      'src/components/Header.tsx': [
        `export type HeaderSection = 'home' | 'other';`,
        `export function Header() { return zz; }`,
        `import { zz } from '../server/topics.ts';`,
      ].join('\n') + '\n',
      'src/App.tsx': `import { V } from './utils/badLayer.ts';\nimport { Header } from './components/Header.tsx';\nexport const R = V + Header();\n`,
    },
    (dir) => {
      const res = checkRepoStandards(dir, { oversizedBaseline: {}, oversizedFunctionsBaseline: {} });
      assert.equal(res.passed, false);
      const hits = res.violations.filter((v) => v.rule === 'no-layer-violation');
      assert.equal(hits.length, 2, JSON.stringify(hits));
      assert.ok(hits.some((h) => h.file === 'src/components/Header.tsx'));
      assert.ok(hits.some((h) => h.file === 'src/utils/badLayer.ts'));
    }
  );
});

test('Rule 9: catches runtime dependency cycles', () => {
  withTempRepo(
    {
      'src/utils/cycleA.ts': `import { bVal } from './cycleB.ts';\nexport const aVal = 1;\nexport function useB(): number { return bVal; }\n`,
      'src/utils/cycleB.ts': `import { aVal } from './cycleA.ts';\nexport const bVal = 2;\nexport function useA(): number { return aVal; }\n`,
      'src/App.tsx': `import { useB } from './utils/cycleA.ts';\nexport const x = useB();\n`,
    },
    (dir) => {
      const res = checkRepoStandards(dir, { oversizedBaseline: {}, oversizedFunctionsBaseline: {} });
      assert.equal(res.passed, false);
      const hits = res.violations.filter((v) => v.rule === 'no-runtime-cycle');
      assert.equal(hits.length, 1);
    }
  );
});

test('Rule 10: catches non-test modules imported only by tests', () => {
  withTempRepo(
    {
      'src/utils/deadMod.ts': `export function deadFn(): number { return 42; }\n`,
      'src/utils/deadMod.test.ts': `import { deadFn } from './deadMod.ts';\nexport const n = deadFn();\n`,
      'src/App.tsx': `export const ok = true;\n`,
    },
    (dir) => {
      const res = checkRepoStandards(dir, { oversizedBaseline: {}, oversizedFunctionsBaseline: {} });
      assert.equal(res.passed, false);
      const hits = res.violations.filter((v) => v.rule === 'no-test-only-modules');
      assert.equal(hits.length, 1);
      assert.equal(hits[0].file, 'src/utils/deadMod.ts');
    }
  );
});

test('Rule 11: enforces 800-line file ceiling with a shrinking-only baseline', () => {
  const makeLines = (n: number) =>
    `${Array.from({ length: n - 1 }, (_, i) => `const line_${i} = ${i};`).join('\n')}\nexport const total = ${n};`;

  withTempRepo(
    {
      'src/utils/huge.ts': makeLines(FILE_LINE_CEILING + 5),
      'src/App.tsx': `import { total } from './utils/huge.ts';\nexport const x = total;\n`,
    },
    (dir) => {
      const failUnlisted = checkRepoStandards(dir, { oversizedBaseline: {}, oversizedFunctionsBaseline: {} });
      assert.equal(failUnlisted.passed, false);
      assert.equal(
        failUnlisted.violations.filter((v) => v.rule === 'max-file-lines').length,
        1
      );

      const failGrew = checkRepoStandards(dir, {
        oversizedBaseline: { 'src/utils/huge.ts': FILE_LINE_CEILING + 2 },
        oversizedFunctionsBaseline: {},
      });
      assert.equal(failGrew.passed, false);
      assert.match(failGrew.violations[0].detail, /grew/i);

      const passAtBaseline = checkRepoStandards(dir, {
        oversizedBaseline: { 'src/utils/huge.ts': FILE_LINE_CEILING + 5 },
        oversizedFunctionsBaseline: {},
      });
      assert.equal(passAtBaseline.passed, true);

      const passShrunk = checkRepoStandards(dir, {
        oversizedBaseline: { 'src/utils/huge.ts': FILE_LINE_CEILING + 20 },
        oversizedFunctionsBaseline: {},
      });
      assert.equal(passShrunk.passed, true);
      assert.equal(passShrunk.ratchetHints.length, 1);
    }
  );
});

test('Rule 12: enforces 250-line function ceiling with a shrinking-only baseline', () => {
  const body = Array.from({ length: FUNCTION_LINE_CEILING + 4 }, (_, i) => `  sum += ${i};`).join('\n');
  const fnSource = `export function giantFn(): number {\n  let sum = 0;\n${body}\n  return sum;\n}\n`;

  withTempRepo(
    {
      'src/utils/bigFn.ts': fnSource,
      'src/App.tsx': `import { giantFn } from './utils/bigFn.ts';\nexport const x = giantFn();\n`,
    },
    (dir) => {
      const failUnlisted = checkRepoStandards(dir, {
        oversizedBaseline: {},
        oversizedFunctionsBaseline: {},
      });
      assert.equal(failUnlisted.passed, false);
      const hits = failUnlisted.violations.filter((v) => v.rule === 'max-function-lines');
      assert.equal(hits.length, 1);

      const failGrew = checkRepoStandards(dir, {
        oversizedBaseline: {},
        oversizedFunctionsBaseline: { 'src/utils/bigFn.ts::giantFn': FUNCTION_LINE_CEILING + 2 },
      });
      assert.equal(failGrew.passed, false);
      assert.match(failGrew.violations[0].detail, /grew/i);

      const passAtBaseline = checkRepoStandards(dir, {
        oversizedBaseline: {},
        oversizedFunctionsBaseline: { 'src/utils/bigFn.ts::giantFn': FUNCTION_LINE_CEILING + 10 },
      });
      assert.equal(passAtBaseline.passed, true);
      assert.equal(passAtBaseline.ratchetHints.length, 1);
    }
  );
});

test('Rule 13: catches package.json and package-lock.json drift', () => {
  const pkgJson = JSON.stringify(
    {
      name: 'fixture-app',
      dependencies: { react: '^19.0.0' },
      devDependencies: { 'happy-dom': '^20.0.0', vitest: '^3.0.0' },
    },
    null,
    2
  );

  // 1. Missing package-lock.json
  withTempRepo(
    {
      'package.json': pkgJson,
      'src/App.tsx': 'export const ok = 1;\n',
    },
    (dir) => {
      const result = checkRepoStandards(dir, {
        oversizedBaseline: {},
        oversizedFunctionsBaseline: {},
      });
      assert.equal(result.passed, false);
      assert.ok(
        result.violations.some(
          (v) => v.rule === 'package-lock-sync' && /missing/i.test(v.detail)
        )
      );
    }
  );

  // 2. Lockfile missing a devDependency + version mismatch + missing resolved package entry
  const staleLock = JSON.stringify(
    {
      name: 'fixture-app',
      lockfileVersion: 3,
      packages: {
        '': {
          name: 'fixture-app',
          dependencies: { react: '^18.0.0' },
          devDependencies: { vitest: '^3.0.0' },
        },
        'node_modules/react': { version: '18.3.1' },
      },
    },
    null,
    2
  );
  withTempRepo(
    {
      'package.json': pkgJson,
      'package-lock.json': staleLock,
      'src/App.tsx': 'export const ok = 1;\n',
    },
    (dir) => {
      const result = checkRepoStandards(dir, {
        oversizedBaseline: {},
        oversizedFunctionsBaseline: {},
      });
      assert.equal(result.passed, false);
      const hits = result.violations.filter((v) => v.rule === 'package-lock-sync');
      assert.ok(hits.some((v) => v.detail.includes('"happy-dom"')));
      assert.ok(hits.some((v) => v.detail.includes('"react"')));
      assert.ok(hits.some((v) => v.detail.includes('node_modules/vitest')));
    }
  );

  // 3. Clean synced package.json and package-lock.json passes
  const cleanLock = JSON.stringify(
    {
      name: 'fixture-app',
      lockfileVersion: 3,
      packages: {
        '': {
          name: 'fixture-app',
          dependencies: { react: '^19.0.0' },
          devDependencies: { 'happy-dom': '^20.0.0', vitest: '^3.0.0' },
        },
        'node_modules/react': { version: '19.0.0' },
        'node_modules/happy-dom': { version: '20.0.0' },
        'node_modules/vitest': { version: '3.0.0' },
      },
    },
    null,
    2
  );
  withTempRepo(
    {
      'package.json': pkgJson,
      'package-lock.json': cleanLock,
      'src/App.tsx': 'export const ok = 1;\n',
    },
    (dir) => {
      const result = checkRepoStandards(dir, {
        oversizedBaseline: {},
        oversizedFunctionsBaseline: {},
      });
      assert.equal(result.passed, true);
      assert.equal(result.violations.length, 0);
    }
  );
});

test('Rule 14 (CL-VIS-1): catches raw colors, arbitrary Tailwind brackets, inline visual styles, uppercase, banned radii/shadows/effects', () => {
  withTempRepo(
    {
      'src/components/BadVisual.tsx': [
        `export function BadVisual() {`,
        `  return (`,
        `    <div`,
        `      className="bg-[#ffffff] text-slate-700 bg-white text-[11px] uppercase tracking-wider rounded-full rounded-xl shadow-lg bg-gradient-to-r backdrop-blur-sm text-ink/70 text-5xl"`,
        `      style={{ color: '#245c3a', backgroundColor: '#fff' }}`,
        `    >`,
        `      <svg><text fontSize={10}>tiny</text></svg>`,
        `    </div>`,
        `  );`,
        `}`,
      ].join('\n') + '\n',
      'src/App.tsx': `import { BadVisual } from './components/BadVisual.tsx';\nexport const A = BadVisual;\n`,
    },
    (dir) => {
      const res = checkRepoStandards(dir, {
        oversizedBaseline: {},
        oversizedFunctionsBaseline: {},
      });
      assert.equal(res.passed, false);
      const rules = new Set(res.violations.map((v) => v.rule));
      assert.ok(rules.has('vis-no-raw-colors'), JSON.stringify(res.violations));
      assert.ok(rules.has('vis-no-arbitrary-tailwind'), JSON.stringify(res.violations));
      assert.ok(rules.has('vis-no-inline-style'), JSON.stringify(res.violations));
      assert.ok(rules.has('vis-no-uppercase'), JSON.stringify(res.violations));
      assert.ok(rules.has('vis-typography-scale'), JSON.stringify(res.violations));
      assert.ok(rules.has('vis-radius-and-effects'), JSON.stringify(res.violations));
    }
  );
});

test('Rule 15 (CL-VIS-1): catches global overflow-wrap: anywhere and failing CSS contrast tokens, and passes live src/index.css', () => {
  withTempRepo(
    {
      'src/index.css': [
        `@theme {`,
        `  --color-paper: #ffffff;`,
        `  --color-card: #ffffff;`,
        `  --color-subtle: #ffffff;`,
        `  --color-tint: #ffffff;`,
        `  --color-code: #000000;`,
        `  --color-ink: #cccccc;`,
        `}`,
        `td { overflow-wrap: anywhere; }`,
      ].join('\n') + '\n',
      'src/App.tsx': `export const ok = 1;\n`,
    },
    (dir) => {
      const res = checkRepoStandards(dir, {
        oversizedBaseline: {},
        oversizedFunctionsBaseline: {},
      });
      assert.equal(res.passed, false);
      assert.ok(
        res.violations.some((v) => v.rule === 'vis-no-global-anywhere-wrap'),
        JSON.stringify(res.violations)
      );
      assert.ok(
        res.violations.some((v) => v.rule === 'vis-contrast-matrix'),
        JSON.stringify(res.violations)
      );
    }
  );

  // The site's own stylesheet passes every pairing. Only that file is read: a check of the
  // whole repository takes seconds and runs in `npm run check` anyway.
  assert.deepEqual(findCssTokenAndWrapViolations(process.cwd()), []);
});

test('Rule 16 (Axiom I): requires dossier bounded reads to read and propagate coverage state', () => {
  withTempRepo(
    {
      'src/server/dossiers/dossierHelpers.ts': `export async function readCachedDossierSlice(table: string, cols: string[], cap: number) { return { rows: [] as Record<string, unknown>[], totalRows: cap, sampled: false, coverage: { state: 'complete' as const, count: 0, totalRows: 0 } }; }\n`,
      'src/server/dossiers/archetypes/badDossier.ts': `import { readCachedDossierSlice } from '../dossierHelpers.ts';\nexport async function buildBad() { const { rows } = await readCachedDossierSlice('tbl', ['id'], 100); return rows; }\n`,
      'src/server/dossiers/archetypes/mixedDossier.ts': `import { readCachedDossierSlice } from '../dossierHelpers.ts';\nexport async function buildMixed() { const a = await readCachedDossierSlice('tbl1', ['id'], 100); const { rows } = await readCachedDossierSlice('tbl2', ['id'], 100); return { rows: a.rows, other: rows, coverage: a.coverage }; }\n`,
      'src/server/dossiers/archetypes/goodDossier.ts': `import { readCachedDossierSlice } from '../dossierHelpers.ts';\nexport async function buildGood() { const { rows, coverage } = await readCachedDossierSlice('tbl', ['id'], 100); return { rows, coverage }; }\n`,
      'src/App.tsx': `import { buildBad } from './server/dossiers/archetypes/badDossier.ts';\nexport const x = buildBad;\n`,
    },
    (dir) => {
      const res = checkRepoStandards(dir, {
        oversizedBaseline: {},
        oversizedFunctionsBaseline: {},
      });
      const hits = res.violations.filter((v) => v.rule === 'capped-read-coverage');
      assert.equal(hits.length, 2, JSON.stringify(hits));
      assert.ok(hits.some((h) => h.file === 'src/server/dossiers/archetypes/badDossier.ts'));
      assert.ok(hits.some((h) => h.file === 'src/server/dossiers/archetypes/mixedDossier.ts'));
      assert.ok(!hits.some((h) => h.file === 'src/server/dossiers/archetypes/goodDossier.ts'));
      assert.ok(!hits.some((h) => h.file === 'src/server/dossiers/dossierHelpers.ts'));
    }
  );
});

/** Runs the gate on a small repository and returns the violations of one rule. */
function hitsFor(rule: string, files: Record<string, string>): ViolationItem[] {
  let hits: ViolationItem[] = [];
  withTempRepo(files, (dir) => {
    hits = checkRepoStandards(dir, { oversizedBaseline: {}, oversizedFunctionsBaseline: {} }).violations.filter(
      (v) => v.rule === rule
    );
  });
  return hits;
}

const lines = (...parts: string[]) => `${parts.join('\n')}\n`;

test('Rule 0: a file that does not parse fails instead of skipping every other rule', () => {
  const files = { 'src/App.tsx': `export const x = {;\nexport const y: any = 1;\n` };
  const hits = hitsFor('unparseable-source', files);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].file, 'src/App.tsx');
});

test('an apostrophe in JSX text does not hide the code after it', () => {
  const files = {
    'src/App.tsx': lines(
      `export function App() {`,
      `  const load = () => { try { return fetch('/api/x'); } catch {} return null; };`,
      `  return <p>Don't do it <button onClick={load}>Go</button></p>;`,
      `}`,
      `export function After() { return <p>It's fine</p>; }`,
      `export const ping = () => fetch('/api/health');`,
      `export function quiet(): void { try { JSON.parse('{'); } catch {} }`
    ),
  };
  assert.deepEqual(hitsFor('no-raw-fetch', files).map((h) => h.line), [2, 6]);
  assert.deepEqual(hitsFor('no-empty-catch', files).map((h) => h.line), [2, 7]);
});

test('Rule 3: catches no-op handlers passed by name and as the second .then argument', () => {
  const hits = hitsFor('no-silent-dot-catch', {
    'src/App.tsx': lines(
      `import { warnNull, mystery } from './utils/log.ts';`,
      `const noop = () => undefined;`,
      `const report = (err: unknown) => console.warn(err);`,
      `declare const p: Promise<string>;`,
      `export const a = p.catch(noop);`,
      `export const b = p.then((v) => v, () => null);`,
      `export const c = p.catch(mystery);`,
      `export const ok1 = p.catch(report);`,
      `export const ok2 = p.catch(warnNull('feed', 'read'));`,
      `export const ok3 = p.then((v) => v, console.error);`,
      `export const ok4 = p.catch(() => null /* Expected: the preview is optional */);`,
      `export const ok5 = p.then((v) => v);`
    ),
    'src/utils/log.ts': `export const warnNull = (a: string, b: string) => (e: unknown) => { console.warn(a, b, e); return null; };\nexport const mystery = () => null;\n`,
  });
  assert.deepEqual(hits.map((h) => h.line), [5, 6, 7], JSON.stringify(hits));
});

test('Rule 4: catches a copied function that was only renamed, and ignores short look-alikes', () => {
  const files = {
    'src/utils/a.ts': lines(
      `export function joinList(items: string[], limit = 3): string {`,
      `  const kept = items.filter(Boolean).slice(0, limit);`,
      `  return kept.length > 1 ? kept.join(', ') : kept[0] ?? '';`,
      `}`,
      `export const trimA = (v: string) => v.trim();`,
      `export const topLevelOnly = (v: number) => { if (v > 1) return v * 2; return v * 3; };`
    ),
    'src/utils/b.ts': lines(
      `export const joinComma = (parts: readonly string[], max = 3) => {`,
      `  const rest = parts.filter(Boolean).slice(0, max);`,
      `  return rest.length > 1 ? rest.join(', ') : rest[0] ?? '';`,
      `};`,
      `export const trimB = (s: string) => s.trim();`,
      `export const different = (v: number) => { if (v > 1) return v * 2; return v * 4; };`
    ),
    'src/App.tsx': `import * as a from './utils/a.ts';\nimport * as b from './utils/b.ts';\nexport const x = [a, b];\n`,
  };
  const hits = hitsFor('no-duplicate-top-level-function', files);
  assert.deepEqual(hits.map((h) => `${h.file}:${h.line}`), ['src/utils/a.ts:1', 'src/utils/b.ts:1'], JSON.stringify(hits));
  assert.match(hits[0].detail, /same body as "joinComma"/);
});

test('Rule 6: catches a cache with nested generics, not a lookup table filled while the module loads', () => {
  const hits = hitsFor('no-module-map-cache', {
    'src/App.tsx': lines(
      `const seen = new Map<string, Map<string, number>>();`,
      `export function remember(k: string): void { seen.set(k, new Map()); }`,
      `const LABELS = new Map<string, Map<string, number>>();`,
      `for (const k of ['a', 'b']) LABELS.set(k, new Map([[k, 1]]));`,
      `export const labelOf = (k: string) => LABELS.get(k);`
    ),
  });
  assert.deepEqual(hits.map((h) => h.line), [1], JSON.stringify(hits));
});

test('Rule 7: catches fetch that is renamed or passed on, not a property called fetch', () => {
  const hits = hitsFor('no-raw-fetch', {
    'src/App.tsx': lines(
      `const get = fetch;`,
      `export const load = () => get('/api/x');`,
      `export const viaWindow = window['fetch'];`,
      `export const options = { fetch: (url: string) => url };`,
      `export const call = (client: { fetch(u: string): string }) => client.fetch('x');`
    ),
  });
  assert.deepEqual(hits.map((h) => h.line), [1, 3], JSON.stringify(hits));
});

test('Rule 8: catches a server module that imports a UI component', () => {
  const hits = hitsFor('no-layer-violation', {
    'src/components/Badge.tsx': `export const badgeText = 'x';\n`,
    'src/server/topics.ts': `import { badgeText } from '../components/Badge.tsx';\nexport const t = badgeText;\n`,
    'server.ts': `import { t } from './src/server/topics.ts';\nconsole.log(t);\n`,
  });
  assert.equal(hits.length, 1);
  assert.match(hits[0].detail, /Server module imports UI module/);
});

test('Rule 10: catches modules nothing imports, and modules only dead modules import', () => {
  const hits = hitsFor('no-test-only-modules', {
    'src/App.tsx': `import { used } from './utils/used.ts';\nexport const x = used;\n`,
    'src/utils/used.ts': `export const used = 1;\n`,
    'src/components/topic/Orphan.tsx': `import { helper } from '../../utils/onlyForOrphan.ts';\nexport const Orphan = () => helper;\n`,
    'src/utils/onlyForOrphan.ts': `export const helper = 2;\n`,
  });
  assert.deepEqual(hits.map((h) => h.file), ['src/components/topic/Orphan.tsx', 'src/utils/onlyForOrphan.ts']);
});

test('Rule 14: catches the arbitrary utilities, protocol-relative lines and style variables that used to pass', () => {
  const hits = hitsFor('vis-no-arbitrary-tailwind', {
    'src/components/Bad.tsx': lines(
      `export const Bad = () => (`,
      `  <div className="size-[13px] basis-[42%] -mt-[3px]">`,
      `    <p className="translate-x-[9px] w-(--x) md:h-[2rem]">x</p>`,
      `    <a href="//example.gov" className="text-[11px]">x</a>`,
      `    <p className="data-[state=open]:block grid-cols-2 [&>svg]:size-4">x</p>`,
      `  </div>`,
      `);`
    ),
    'src/App.tsx': `import { Bad } from './components/Bad.tsx';\nexport const A = Bad;\n`,
  });
  assert.deepEqual(hits.map((h) => h.line), [2, 2, 2, 3, 3, 3, 4], JSON.stringify(hits));

  const styles = hitsFor('vis-no-inline-style', {
    'src/components/Styled.tsx': lines(
      `import { shared } from '../utils/shared.ts';`,
      `const tone = { color: 'red' };`,
      `const size = { width: '40%' };`,
      `export const Styled = () => (<div>`,
      `  <p style={tone}>a</p>`,
      `  <p style={{ ...tone, width: 1 }}>b</p>`,
      `  <p style={shared}>c</p>`,
      `  <p style={size}>d</p>`,
      `</div>);`
    ),
    'src/utils/shared.ts': `export const shared = { color: 'red' };\n`,
    'src/App.tsx': `import { Styled } from './components/Styled.tsx';\nexport const A = Styled;\n`,
  });
  assert.deepEqual(styles.map((h) => h.line), [5, 6, 7], JSON.stringify(styles));
});

test('Rule 15: catches a gradient written in CSS', () => {
  const hits = hitsFor('vis-radius-and-effects', {
    'src/index.css': `.hero { background: linear-gradient(#fff, #000); }\n`,
    'src/App.tsx': `export const x = 1;\n`,
  });
  assert.equal(hits.length, 1);
});

test('Rule 14: catches gradients of any kind and their colour stops, not ordinary words', () => {
  const file = (className: string) => ({
    'src/components/G.tsx': lines(`export const G = () => <p className="${className}">Bills from committee to law, from code to ink</p>;`),
    'src/App.tsx': `import { G } from './components/G.tsx';\nexport const A = G;\n`,
  });
  for (const bad of ['bg-conic-180', 'bg-conic', 'bg-radial', 'bg-radial-at-t', 'bg-linear-45', 'from-accent', 'via-chart-1', 'to-transparent', 'md:from-ok-bg']) {
    assert.equal(hitsFor('vis-radius-and-effects', file(`p-2 ${bad}`)).length, 1, bad);
  }
  assert.deepEqual(hitsFor('vis-radius-and-effects', file('bg-tint text-ink border-line')), []);
});

test('Rule 15: every surface a token is used on is in the contrast list, and unreadable colours fail', () => {
  const css = fs.readFileSync(path.join(process.cwd(), 'src/index.css'), 'utf8');
  const contrast = (content: string) =>
    hitsFor('vis-contrast-matrix', { 'src/index.css': content, 'src/App.tsx': `export const x = 1;\n` }).map((h) => h.detail).join('\n');
  const withToken = (name: string, value: string) => css.replace(new RegExp(`(--color-${name}:)[^;]+;`), `$1 ${value};`);
  assert.equal(contrast(css), '');
  assert.match(contrast(withToken('ink-muted', '#657a6c')), /ink-muted on tint/);
  assert.match(contrast(withToken('line-strong', '#b0b8b3')), /line-strong on paper/);
  assert.match(contrast(withToken('chart-axis', '#a9b3ad')), /chart-axis on paper/);
  for (const n of [1, 2, 3, 4, 5]) assert.match(contrast(withToken(`chart-${n}`, '#c4cfc8')), new RegExp(`chart-${n} on paper`));
  for (const tone of ['ok', 'warn', 'err', 'info']) assert.match(contrast(withToken(`${tone}-line`, '#c9d3cc')), new RegExp(`${tone}-line on ${tone}-bg`));
  assert.match(contrast(css.replace(/#[0-9a-fA-F]{3,6}/g, 'oklch(0.5 0.1 150)')), /Missing semantic color token for contrast pair "ink on paper"/);
});

test('Rule 16: follows each bounded read in every server module', () => {
  const helper = 'src/server/core/parquetSlice.ts';
  const hits = hitsFor('capped-read-coverage', {
    [helper]: `export async function readBoundedParquetSlice(m: unknown, t: string, c: string[]) { return { rows: [{ m, t, c }], totalRows: 9, sampled: true, coverage: { state: 'partial_sample' } }; }\n`,
    'src/server/crsTopicService.ts': lines(
      `import { readBoundedParquetSlice } from './core/parquetSlice.ts';`,
      `export async function lobbyingTotal(m: unknown) {`,
      `  const filings = await readBoundedParquetSlice(m, 'lda_filings', ['id']);`,
      `  return { filings: filings.rows.length };`,
      `}`,
      `export async function mixed(m: unknown) {`,
      `  const [good, bad] = await Promise.all([`,
      `    readBoundedParquetSlice(m, 'a', ['id']),`,
      `    readBoundedParquetSlice(m, 'b', ['id']).catch((e) => { throw e; }),`,
      `  ]);`,
      `  return { rows: good.rows, coverage: good.coverage, other: bad.rows };`,
      `}`,
      `export async function hidden(m: unknown) {`,
      `  const { rows, totalRows } = await readBoundedParquetSlice(m, 'c', ['id']);`,
      `  return { rows, totalRows, coverage: null };`,
      `}`,
      `export const viaThen = (m: unknown) => readBoundedParquetSlice(m, 'd', ['id']).then((res) => res.rows);`,
      `const read = (m: unknown, t: string) => readBoundedParquetSlice(m, t, ['id']);`,
      `export async function viaWrapper(m: unknown) {`,
      `  const slice = await read(m, 'e');`,
      `  return slice.rows;`,
      `}`,
      `export async function unused(m: unknown) {`,
      `  const { rows, coverage } = await readBoundedParquetSlice(m, 'f', ['id']);`,
      `  return rows;`,
      `}`,
      `export async function fine(m: unknown) {`,
      `  const slice = await readBoundedParquetSlice(m, 'g', ['id']);`,
      `  const { rows, coverage } = await readBoundedParquetSlice(m, 'h', ['id']);`,
      `  return { n: slice.sampled ? null : slice.rows.length, rows, coverage };`,
      `}`,
      `export const whole = (m: unknown) => readBoundedParquetSlice(m, 'i', ['id']);`
    ),
    'server.ts': `import './src/server/crsTopicService.ts';\n`,
  });
  assert.deepEqual(hits.map((h) => h.line), [3, 9, 14, 17, 20, 24], JSON.stringify(hits, null, 1));
});

const INVENTORY_HEADER =
  'order,file,status,reviewed,reviewed_by,reviewed_sha256,notes,' +
  'visual_status,visual_reviewed,visual_reviewed_by,visual_reviewed_sha256,visual_notes,' +
  'ux_status,ux_reviewed,ux_reviewed_by,ux_reviewed_sha256,ux_notes,' +
  'ia_status,ia_reviewed,ia_reviewed_by,ia_reviewed_sha256,ia_notes';
const NOT_REVIEWED = 'not_reviewed,no,,,';

/** One row whose UX review columns are given; everything else is honestly "no". */
const inventoryRow = (file: string, ux: string) =>
  `1,${file},compliant,no,,,,${NOT_REVIEWED},${ux},${NOT_REVIEWED}`;

test('Rule 17: the inventory lists every file, and a review only counts for the text that was reviewed', () => {
  const text = `export const ok = 1;\n`;
  const hash = contentHash(text);
  const inventory = (...rows: string[]) => lines(INVENTORY_HEADER, ...rows);
  const check = (csv: string, extra: Record<string, string> = {}) =>
    hitsFor('csv-inventory-coverage', {
      'src/App.tsx': text,
      ...extra,
      'docs/DAG_COMPLIANCE_INVENTORY.csv': csv,
    });

  // Honest answers pass, whatever they are.
  assert.deepEqual(check(inventory(inventoryRow('src/App.tsx', NOT_REVIEWED))), []);
  assert.deepEqual(check(inventory(inventoryRow('src/App.tsx', `needs_fix,yes,Sam,${hash},Menu label is unclear`))), []);
  assert.deepEqual(check(inventory(inventoryRow('src/App.tsx', `pass,yes,Sam,${hash},Read every label`))), []);

  // Claims the file does not back up fail.
  const bad: Array<[string, RegExp]> = [
    [`pass,yes,Sam,${contentHash('older text')},Read every label`, /older version of the file/],
    [`pass,yes,Sam,,Read every label`, /older version of the file.*without a hash/],
    [`pass,yes,,${hash},Read every label`, /names no reviewer/],
    [`pass,yes,Sam,${hash},`, /empty ux_notes/],
    [`pass,no,,,`, /nobody checked it/],
    [`great,no,,,`, /expected one of/],
    [`pass,2026-12-22,,,Looks fine`, /expected "yes" or "no"/],
  ];
  for (const [ux, expected] of bad) {
    const hits = check(inventory(inventoryRow('src/App.tsx', ux)));
    assert.equal(hits.length, 1, `${ux}: ${JSON.stringify(hits)}`);
    assert.match(hits[0].detail, expected);
  }

  // The list of files must be exact in both directions.
  const row = inventoryRow('src/App.tsx', NOT_REVIEWED);
  const missing = check(inventory(row), { 'src/utils/missing.ts': `export const m = 2;\n` });
  assert.deepEqual(missing.map((h) => h.file), ['src/utils/missing.ts']);
  const deleted = check(inventory(row, inventoryRow('src/gone.ts', NOT_REVIEWED)));
  assert.match(deleted[0].detail, /no longer exists/);

  // Malformed files.
  assert.match(check(`${inventory(row)}\n`)[0].detail, /empty trailing line/);
  assert.match(check(inventory(`${row},extra`))[0].detail, /has 23 fields; expected 22/);
  assert.match(check(lines('order,file,status,reviewed', '1,src/App.tsx,compliant,yes'))[0].detail, /missing required column/);

  // The same note on two files is not two reviews.
  const second = `export const two = 2;\n`;
  const copied = check(
    inventory(
      inventoryRow('src/App.tsx', `pass,yes,Sam,${hash},Pure helper`),
      inventoryRow('src/b.ts', `pass,yes,Sam,${contentHash(second)},pure helper`)
    ),
    { 'src/b.ts': second }
  );
  assert.match(copied[0].detail, /duplicate ux_notes matching "src\/App.tsx"/);
});

test('audit-dag-csv: a review survives until the file changes, and bad review files stop the run', () => {
  const before = `export const ok = 1;\n`;
  withTempRepo({ 'src/App.tsx': before }, (dir) => {
    const reviews = path.join(dir, 'reviews.json');
    const review = { file: 'src/App.tsx', kind: 'ux', reviewer: 'Sam', sha256: contentHash(before), status: 'pass', notes: 'Read every label' };
    const graph = buildRepoGraph(dir);
    const csvPath = path.join(dir, 'inventory.csv');

    fs.writeFileSync(reviews, JSON.stringify([review]));
    fs.writeFileSync(csvPath, renderInventory(graph, [], readReviewRecords(reviews, graph)));
    const reviewed = loadInventoryRows(csvPath).rows;
    assert.equal(reviewed[0].ux_reviewed, 'yes');
    assert.equal(reviewed[0].reviewed, 'no');

    fs.writeFileSync(path.join(dir, 'src/App.tsx'), `${before}export const added = 2;\n`);
    fs.writeFileSync(csvPath, renderInventory(buildRepoGraph(dir), reviewed, []));
    const after = loadInventoryRows(csvPath).rows[0];
    assert.equal(after.ux_reviewed, 'no');
    assert.equal(after.ux_status, 'not_reviewed');

    // A row from the old format says "yes" without a hash: that is not evidence.
    const legacy = [{ file: 'src/App.tsx', reviewed: 'yes', notes: 'Reviewed', ux_reviewed: 'yes', ux_status: 'pass', ux_notes: 'ok' }];
    fs.writeFileSync(csvPath, renderInventory(graph, legacy, []));
    assert.equal(loadInventoryRows(csvPath).rows[0].reviewed, 'no');

    assert.throws(() => readReviewRecords(path.join(dir, 'nope.json'), graph), /not found/);
    for (const [change, message] of [
      [{ sha256: contentHash('something else') }, /not the current file/],
      [{ reviewer: '' }, /reviewer and notes are required/],
      [{ file: 'src/nope.ts' }, /not a source file/],
      [{ status: 'not_reviewed' }, /status must be/],
    ] as Array<[Partial<typeof review>, RegExp]>) {
      fs.writeFileSync(reviews, JSON.stringify([{ ...review, ...change }]));
      assert.throws(() => readReviewRecords(reviews, graph), message);
    }
  });
});

test('generate-dag: the freshness check fails when the committed report no longer matches', () => {
  withTempRepo({ 'src/App.tsx': `export const ok = 1;\n` }, (dir) => {
    const report = renderMarkdown(buildRepoGraph(dir));
    assert.throws(() => assertReportIsCurrent(dir, report), /out of date/);
    fs.mkdirSync(path.join(dir, 'docs'));
    fs.writeFileSync(path.join(dir, 'docs/IMPORT_DAG.md'), report);
    assertReportIsCurrent(dir, report);
    fs.writeFileSync(path.join(dir, 'src/new.ts'), `export const n = 1;\n`);
    assert.throws(() => assertReportIsCurrent(dir, renderMarkdown(buildRepoGraph(dir))), /out of date/);
  });
});

test('Rule 18: catches DOM nodes and React elements in assert.equal, not their plain properties', () => {
  const hits = hitsFor('no-dom-assert-equal', {
    'src/App.tsx': `export const x = 1;\n`,
    'src/App.test.tsx': lines(
      `import assert from 'node:assert/strict';`,
      `const button = document.querySelector('button');`,
      `assert.equal(document.activeElement, button);`,
      `assert.equal(button, null);`,
      `assert.deepEqual([<p key="a">a</p>], []);`,
      `assert.strictEqual(screen.getByRole('button'), 1);`,
      `assert.equal(document.activeElement?.tagName, 'BUTTON');`,
      `assert.equal(button?.getAttribute('type'), 'submit');`,
      `assert.equal(document.querySelectorAll('li').length, 3);`,
      `assert.ok(document.activeElement === button);`
    ),
  });
  assert.deepEqual(hits.map((h) => h.line), [3, 4, 5, 6], JSON.stringify(hits));
});

test('Rule 19: catches raw exception text under any error-like name', () => {
  const hits = hitsFor('no-raw-error-render', {
    'src/components/Bad.tsx': lines(
      `export const Bad = ({ fetchError, err, item }: { fetchError: Error; err: unknown; item: { message: string } }) => (<div>`,
      `  <p>{fetchError.message}</p>`,
      `  <p>{String(err)}</p>`,
      '  <p>{`Problem: ${err}`}</p>',
      `  <p>Failed to fetch</p>`,
      `  <p title="HTTP 503 from upstream">x</p>`,
      `  <p>{item.message}</p>`,
      `  <p>This page could not be loaded.</p>`,
      `</div>);`
    ),
    'src/App.tsx': `import { Bad } from './components/Bad.tsx';\nexport const A = Bad;\n`,
  });
  assert.deepEqual(hits.map((h) => h.line), [2, 3, 4, 5, 6], JSON.stringify(hits));
});

test('Rule 20: catches single words, plurals, and text outside the UI folders', () => {
  const jargon = (file: string, ...code: string[]) =>
    hitsFor('no-banned-jargon', { [file]: lines(...code) }).map((h) => h.line);

  assert.deepEqual(
    jargon(
      'src/components/Bad.tsx',
      `export const props = { label: 'Dossier' };`,
      `export const A = () => <p>Dossier</p>;`,
      `export const B = () => <p>All archetypes and dossiers</p>;`,
      `export const C = () => <button aria-label="Open rollup">x</button>;`,
      `export const D = ({ on }: { on: boolean }) => <p>{on ? 'Direct joins only' : 'Records'}</p>;`,
      `export const E = () => <p>Don't worry</p>;`,
      `export const F = () => <p>See the entity graph</p>;`,
      `export const ok = { kind: 'archetype', key: 'dossier', className: 'dossier-card' };`,
      `export const G = () => <a href="/catalog.ddk.json">Download catalog.ddk.json</a>;`,
      `// reader-copy-ok: the glossary explains the old word`,
      `export const H = () => <p>A dossier is a profile page.</p>;`,
      `export const I = (name: string) => ({ title: 'Open the dossier for ' + name });`,
      `export const J = ({ n }: { n: string }) => <p>{n + ' has a dossier here'}</p>;`,
      `export const K = (kind: string) => ({ title: kind === 'the dossier kind' ? 'Page' : 'Record' });`
    ),
    [1, 2, 3, 4, 5, 7, 12, 13]
  );
  for (const file of ['src/utils/a.ts', 'src/hooks/useA.ts', 'src/server/explorers/a.ts', 'src/server/routes/a.ts', 'src/server/crsTopicService.ts']) {
    assert.deepEqual(
      jargon(
        file,
        `export const opts = { fallbackMessage: 'Unable to load this from the DDK catalog.' };`,
        `export const list = ['Open the dossier for this company'];`,
        `export function f(m: string) { console.warn('dossier read failed'); if (m.includes('in DDK catalog')) throw new Error('bad dossier key'); }`
      ),
      [1, 2],
      file
    );
  }
});

test('Rule 21: catches a short function with too many paths', () => {
  const conditions = Array.from({ length: FUNCTION_PATH_CEILING }, (_, i) => `v === ${i}`).join(' || ');
  const source = (body: string) => ({ 'src/App.tsx': `export function pick(v: number): boolean {\n  return ${body};\n}\n` });
  const hits = hitsFor('max-function-paths', source(`(${conditions}) && v > 0`));
  assert.equal(hits.length, 1);
  assert.match(hits[0].detail, /"pick" has 61 paths/);
  assert.deepEqual(hitsFor('max-function-paths', source(conditions)), []);
});
