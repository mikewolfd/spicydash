import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  checkRepoStandards,
  FILE_LINE_CEILING,
  FUNCTION_LINE_CEILING,
} from './check-standards.ts';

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

test('clean synthetic repo passes all 12 CL-SPEC-1 rules', () => {
  withTempRepo(
    {
      'src/config/urls.ts': `export const CATALOG_URL = 'https://data.spicygov.ai/ddk-catalogs/spicygov/current.json';\n`,
      'src/utils/api.ts': `export async function fetchApi(url: string): Promise<Response> { return fetch(url); }\n`,
      'src/utils/helper.ts': `import { CATALOG_URL } from '../config/urls.ts';\nexport function readUrl(): string { return CATALOG_URL; }\n`,
      'src/App.tsx': `import { readUrl } from './utils/helper.ts';\nexport function App(): string { return readUrl(); }\n`,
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

test('Rule 2: catches empty catch AND bare catch returning a default without log or comment', () => {
  withTempRepo(
    {
      'src/utils/badCatch.ts': [
        `export function a(): void { try { JSON.parse('{'); } catch {} }`,
        `export function b(): null { try { JSON.parse('{'); return null; } catch { return null; } }`,
        `export function c(): null { try { JSON.parse('{'); return null; } catch { /* intentional */ return null; } }`,
        `export function d(): null { try { JSON.parse('{'); return null; } catch (e) { console.warn(e); return null; } }`,
      ].join('\n') + '\n',
      'src/App.tsx': `import { a, b, c, d } from './utils/badCatch.ts';\na(); b(); c(); d();\n`,
    },
    (dir) => {
      const res = checkRepoStandards(dir, { oversizedBaseline: {}, oversizedFunctionsBaseline: {} });
      assert.equal(res.passed, false);
      const hits = res.violations.filter((v) => v.rule === 'no-empty-catch');
      assert.equal(hits.length, 2, JSON.stringify(hits));
      assert.deepEqual(hits.map((h) => h.line), [1, 2]);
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

  // Verify the real repository src/index.css passes every WCAG AA token pairing
  const realRoot = process.cwd();
  const realCssRes = checkRepoStandards(realRoot);
  const cssViolations = realCssRes.violations.filter(
    (v) => v.rule === 'vis-contrast-matrix' || v.rule === 'vis-no-global-anywhere-wrap'
  );
  assert.deepEqual(cssViolations, []);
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
      const hits = res.violations.filter((v) => v.rule === 'dossier-capped-read-coverage');
      assert.equal(hits.length, 2, JSON.stringify(hits));
      assert.ok(hits.some((h) => h.file === 'src/server/dossiers/archetypes/badDossier.ts'));
      assert.ok(hits.some((h) => h.file === 'src/server/dossiers/archetypes/mixedDossier.ts'));
      assert.ok(!hits.some((h) => h.file === 'src/server/dossiers/archetypes/goodDossier.ts'));
      assert.ok(!hits.some((h) => h.file === 'src/server/dossiers/dossierHelpers.ts'));
    }
  );
});

test('Rule 17 (DAG CSV): fails on missing rows, malformed columns, trailing blanks, or invalid UX review entries', () => {
  withTempRepo(
    {
      'src/App.tsx': `export const ok = 1;\n`,
      'src/utils/missing.ts': `export const m = 2;\n`,
      'docs/DAG_COMPLIANCE_INVENTORY.csv': [
        'order,file,layer,lines,fan_in,fan_out,imports,status,reviewed,ux_status,ux_reviewed,ux_notes',
        '1,src/App.tsx,L6 composition-root,1,0,0,,compliant,yes,pass,yes,Checked App shell landmarks and focus (UX-45).',
      ].join('\n') + '\n',
    },
    (dir) => {
      const res = checkRepoStandards(dir, {
        oversizedBaseline: {},
        oversizedFunctionsBaseline: {},
      });
      const hits = res.violations.filter((v) => v.rule === 'csv-inventory-coverage');
      assert.ok(
        hits.some((h) => h.file === 'src/utils/missing.ts'),
        JSON.stringify(hits)
      );
      assert.ok(
        hits.some((h) => /fewer than repository source file count/.test(h.detail)),
        JSON.stringify(hits)
      );
    }
  );

  withTempRepo(
    {
      'src/App.tsx': `export const ok = 1;\n`,
      'docs/DAG_COMPLIANCE_INVENTORY.csv': [
        'order,file,layer,lines,fan_in,fan_out,imports,status,reviewed,notes,ux_status,ux_reviewed,ux_notes',
        '1,src/App.tsx,L6 composition-root,1,0,0,,compliant,yes,unquoted, comma, note,pass,yes,Checked App shell.',
      ].join('\n') + '\n',
    },
    (dir) => {
      const res = checkRepoStandards(dir, {
        oversizedBaseline: {},
        oversizedFunctionsBaseline: {},
      });
      const hits = res.violations.filter((v) => v.rule === 'csv-inventory-coverage');
      assert.ok(
        hits.some((h) => /expected 13/.test(h.detail)),
        JSON.stringify(hits)
      );
    }
  );

  withTempRepo(
    {
      'src/App.tsx': `export const ok = 1;\n`,
      'docs/DAG_COMPLIANCE_INVENTORY.csv': [
        'order,file,layer,lines,fan_in,fan_out,imports,status,reviewed,notes,ux_status,ux_reviewed,ux_notes',
        '1,src/App.tsx,L6 composition-root,1,0,0,,compliant,yes,ok,pass,yes,Checked App shell.',
      ].join('\n') + '\n\n',
    },
    (dir) => {
      const res = checkRepoStandards(dir, {
        oversizedBaseline: {},
        oversizedFunctionsBaseline: {},
      });
      const hits = res.violations.filter((v) => v.rule === 'csv-inventory-coverage');
      assert.ok(
        hits.some((h) => /empty trailing line/i.test(h.detail)),
        JSON.stringify(hits)
      );
    }
  );

  withTempRepo(
    {
      'src/App.tsx': `export const ok = 1;\n`,
      'docs/DAG_COMPLIANCE_INVENTORY.csv': [
        'order,file,layer,lines,fan_in,fan_out,imports,status,reviewed',
        '1,src/App.tsx,L6 composition-root,1,0,0,,compliant,yes',
      ].join('\n') + '\n',
    },
    (dir) => {
      const res = checkRepoStandards(dir, {
        oversizedBaseline: {},
        oversizedFunctionsBaseline: {},
      });
      const hits = res.violations.filter((v) => v.rule === 'csv-inventory-coverage');
      assert.ok(
        hits.some((h) => /missing required UX column/i.test(h.detail)),
        JSON.stringify(hits)
      );
    }
  );

  withTempRepo(
    {
      'src/a.ts': `export const a = 1;\n`,
      'src/b.ts': `export const b = 2;\n`,
      'src/c.ts': `export const c = 3;\n`,
      'src/d.ts': `export const d = 4;\n`,
      'docs/DAG_COMPLIANCE_INVENTORY.csv': [
        'order,file,layer,lines,fan_in,fan_out,imports,status,reviewed,ux_status,ux_reviewed,ux_notes',
        '1,src/a.ts,L1 domain,1,0,0,,compliant,yes,needs_fix,yes,Has unresolved UX copy issue in a.ts.',
        '2,src/b.ts,L1 domain,1,0,0,,compliant,yes,pass,no,Pending review for b.ts.',
        '3,src/c.ts,L1 domain,1,0,0,,compliant,yes,not_applicable,yes,Pure helper note.',
        '4,src/d.ts,L1 domain,1,0,0,,compliant,yes,not_applicable,yes,pure helper note.',
      ].join('\n') + '\n',
    },
    (dir) => {
      const res = checkRepoStandards(dir, {
        oversizedBaseline: {},
        oversizedFunctionsBaseline: {},
      });
      const hits = res.violations.filter((v) => v.rule === 'csv-inventory-coverage');
      assert.ok(
        hits.some((h) => h.file === 'src/a.ts' && /ux_status="needs_fix"/.test(h.detail)),
        JSON.stringify(hits)
      );
      assert.ok(
        hits.some((h) => h.file === 'src/b.ts' && /ux_reviewed="no"/.test(h.detail)),
        JSON.stringify(hits)
      );
      assert.ok(
        hits.some((h) => h.file === 'src/d.ts' && /duplicate ux_notes matching "src\/c\.ts"/.test(h.detail)),
        JSON.stringify(hits)
      );
    }
  );

  withTempRepo(
    {
      'src/a.ts': `export const a = 1;\n`,
      'src/b.ts': `export const b = 2;\n`,
      'docs/DAG_COMPLIANCE_INVENTORY.csv': [
        'order,file,layer,lines,fan_in,fan_out,imports,status,reviewed,ux_status,ux_reviewed,ux_notes',
        '1,src/a.ts,L1 domain,1,0,0,,compliant,yes,pass,yes,Verified a.ts labels against UX-32.',
        '2,src/b.ts,L1 domain,1,0,0,,compliant,yes,not_applicable,yes,Pure arithmetic constant in b.ts.',
      ].join('\n') + '\n',
    },
    (dir) => {
      const res = checkRepoStandards(dir, {
        oversizedBaseline: {},
        oversizedFunctionsBaseline: {},
      });
      const hits = res.violations.filter((v) => v.rule === 'csv-inventory-coverage');
      assert.deepEqual(hits, []);
    }
  );

  const realRes = checkRepoStandards(process.cwd());
  const realHits = realRes.violations.filter((v) => v.rule === 'csv-inventory-coverage');
  assert.deepEqual(realHits, []);
});
