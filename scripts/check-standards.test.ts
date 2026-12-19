import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { checkRepoStandards, FILE_LINE_CEILING } from './check-standards.ts';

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

test('clean synthetic repo passes all 11 CL-SPEC-1 rules', () => {
  withTempRepo(
    {
      'src/config/urls.ts': `export const CATALOG_URL = 'https://data.spicygov.ai/ddk-catalogs/spicygov/current.json';\n`,
      'src/utils/api.ts': `export async function fetchApi(url: string): Promise<Response> { return fetch(url); }\n`,
      'src/utils/helper.ts': `import { CATALOG_URL } from '../config/urls.ts';\nexport function readUrl(): string { return CATALOG_URL; }\n`,
      'src/App.tsx': `import { readUrl } from './utils/helper.ts';\nexport function App(): string { return readUrl(); }\n`,
    },
    (dir) => {
      const res = checkRepoStandards(dir, { oversizedBaseline: {} });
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
      const res = checkRepoStandards(dir, { oversizedBaseline: {} });
      assert.equal(res.passed, false);
      const hits = res.violations.filter((v) => v.rule === 'no-any-or-ts-ignore');
      assert.ok(hits.length >= 3, `Expected >= 3 Rule 1 hits, got ${hits.length}`);
    }
  );
});

test('Rule 2: catches uncommented empty catch blocks while allowing documented catch blocks', () => {
  withTempRepo(
    {
      'src/utils/badCatch.ts': `export function a(): void { try { JSON.parse('{'); } catch {} }\nexport function b(): void { try { JSON.parse('{'); } catch { /* intentional */ } }\n`,
      'src/App.tsx': `import { a, b } from './utils/badCatch.ts';\na(); b();\n`,
    },
    (dir) => {
      const res = checkRepoStandards(dir, { oversizedBaseline: {} });
      assert.equal(res.passed, false);
      const hits = res.violations.filter((v) => v.rule === 'no-empty-catch');
      assert.equal(hits.length, 1);
      assert.equal(hits[0].line, 1);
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
      const res = checkRepoStandards(dir, { oversizedBaseline: {} });
      assert.equal(res.passed, false);
      const hits = res.violations.filter((v) => v.rule === 'no-silent-dot-catch');
      assert.equal(hits.length, 1);
    }
  );
});

test('Rule 4: catches duplicate top-level function names across non-test files', () => {
  withTempRepo(
    {
      'src/utils/a.ts': `export function fmtDate(v: string): string { return v; }\n`,
      'src/utils/b.ts': `export function fmtDate(v: string): string { return v.trim(); }\n`,
      'src/App.tsx': `import { fmtDate as fa } from './utils/a.ts';\nimport { fmtDate as fb } from './utils/b.ts';\nexport const x = fa('a') + fb('b');\n`,
    },
    (dir) => {
      const res = checkRepoStandards(dir, { oversizedBaseline: {} });
      assert.equal(res.passed, false);
      const hits = res.violations.filter(
        (v) => v.rule === 'no-duplicate-top-level-function'
      );
      assert.equal(hits.length, 2);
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
      const res = checkRepoStandards(dir, { oversizedBaseline: {} });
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
      const res = checkRepoStandards(dir, { oversizedBaseline: {} });
      assert.equal(res.passed, false);
      const hits = res.violations.filter((v) => v.rule === 'no-module-map-cache');
      assert.equal(hits.length, 2);
    }
  );
});

test('Rule 7: catches raw fetch() calls outside src/utils/api.ts and src/utils/ddkFetch.ts', () => {
  withTempRepo(
    {
      'src/utils/badFetch.ts': `export function ping(): Promise<Response> { return fetch('/api/health'); }\n`,
      'src/App.tsx': `import { ping } from './utils/badFetch.ts';\nexport const x = ping;\n`,
    },
    (dir) => {
      const res = checkRepoStandards(dir, { oversizedBaseline: {} });
      assert.equal(res.passed, false);
      const hits = res.violations.filter((v) => v.rule === 'no-raw-fetch');
      assert.equal(hits.length, 1);
    }
  );
});

test('Rule 8: catches layer violations (upward imports and UI -> server imports)', () => {
  withTempRepo(
    {
      'src/server/svc.ts': `export const SVC = 1;\n`,
      'src/utils/badLayer.ts': `import { SVC } from '../server/svc.ts';\nexport const V = SVC;\n`,
      'src/components/BadComp.tsx': `import { SVC } from '../server/svc.ts';\nexport const C = SVC;\n`,
      'src/App.tsx': `import { V } from './utils/badLayer.ts';\nimport { C } from './components/BadComp.tsx';\nexport const R = V + C;\n`,
    },
    (dir) => {
      const res = checkRepoStandards(dir, { oversizedBaseline: {} });
      assert.equal(res.passed, false);
      const hits = res.violations.filter((v) => v.rule === 'no-layer-violation');
      assert.equal(hits.length, 2);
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
      const res = checkRepoStandards(dir, { oversizedBaseline: {} });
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
      const res = checkRepoStandards(dir, { oversizedBaseline: {} });
      assert.equal(res.passed, false);
      const hits = res.violations.filter((v) => v.rule === 'no-test-only-modules');
      assert.equal(hits.length, 1);
      assert.equal(hits[0].file, 'src/utils/deadMod.ts');
    }
  );
});

test('Rule 11: enforces 800-line ceiling with a shrinking-only baseline', () => {
  const makeLines = (n: number) =>
    `${Array.from({ length: n - 1 }, (_, i) => `const line_${i} = ${i};`).join('\n')}\nexport const total = ${n};`;

  // Unlisted file over 800 lines MUST fail
  withTempRepo(
    {
      'src/utils/huge.ts': makeLines(FILE_LINE_CEILING + 5),
      'src/App.tsx': `import { total } from './utils/huge.ts';\nexport const x = total;\n`,
    },
    (dir) => {
      const failUnlisted = checkRepoStandards(dir, { oversizedBaseline: {} });
      assert.equal(failUnlisted.passed, false);
      assert.equal(
        failUnlisted.violations.filter((v) => v.rule === 'max-file-lines').length,
        1
      );

      // Listed file that GREW past its baseline MUST fail
      const failGrew = checkRepoStandards(dir, {
        oversizedBaseline: { 'src/utils/huge.ts': FILE_LINE_CEILING + 2 },
      });
      assert.equal(failGrew.passed, false);
      assert.match(failGrew.violations[0].detail, /grew/i);

      // Listed file at or below its baseline PASSES (shrinking-only)
      const passAtBaseline = checkRepoStandards(dir, {
        oversizedBaseline: { 'src/utils/huge.ts': FILE_LINE_CEILING + 5 },
      });
      assert.equal(passAtBaseline.passed, true);

      const passShrunk = checkRepoStandards(dir, {
        oversizedBaseline: { 'src/utils/huge.ts': FILE_LINE_CEILING + 20 },
      });
      assert.equal(passShrunk.passed, true);
      assert.equal(passShrunk.ratchetHints.length, 1);
    }
  );
});
