/**
 * Static-analysis scanners for CL-SPEC-1 rules, shared by:
 *   - scripts/check-standards.ts
 *   - scripts/audit-dag-csv.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  extractComments,
  isCodeFile,
  isTestFile,
  stripComments,
  stripCommentsAndStrings,
  type RepoGraph,
} from './dagShared.ts';

export const SHARED_FETCH_HELPERS = new Set([
  'src/utils/ddkFetch.ts',
  'src/utils/api.ts',
]);

const CATALOG_HOST_PATTERNS = [
  new RegExp(['data', 'spicygov', 'ai'].join('\\.'), 'i'),
  new RegExp(['ddk', 'spicygov', 'ai'].join('\\.'), 'i'),
  new RegExp(['congressional-data', 'spicygov', 'ai'].join('\\.'), 'i'),
  new RegExp(['civictechdc-data', 'spicygov', 'ai'].join('\\.'), 'i'),
  new RegExp(['data', 'spicy-regs', 'dev'].join('\\.'), 'i'),
];

export interface ViolationItem {
  rule: string;
  file: string;
  line?: number;
  detail: string;
}

export interface FunctionLengthEntry {
  key: string;
  file: string;
  name: string;
  startLine: number;
  lineCount: number;
}

export function lineNumberAt(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) {
    if (text[i] === '\n') line += 1;
  }
  return line;
}

function findMatchingDelim(
  text: string,
  openIdx: number,
  openCh: string,
  closeCh: string
): number {
  let depth = 0;
  for (let i = openIdx; i < text.length; i++) {
    if (text[i] === openCh) depth += 1;
    else if (text[i] === closeCh) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function skipWhitespace(text: string, idx: number): number {
  let i = idx;
  while (i < text.length && /\s/.test(text[i])) i += 1;
  return i;
}

/**
 * Scans forward from after a variable name in scrubbed code to locate its
 * top-level assignment `=` (skipping type annotations and nested delimiters).
 */
function findTopLevelAssignmentEq(scrubbed: string, startOffset: number): number {
  let k = startOffset;
  let angleDepth = 0;
  let localBrace = 0;
  let parenDepth = 0;
  while (k < scrubbed.length) {
    const ch = scrubbed[k];
    if (ch === ';' && localBrace === 0 && parenDepth === 0) return -1;
    if (
      ch === '=' &&
      scrubbed[k + 1] !== '>' &&
      scrubbed[k + 1] !== '=' &&
      angleDepth === 0 &&
      localBrace === 0 &&
      parenDepth === 0
    ) {
      return k;
    }
    if (ch === '{') localBrace += 1;
    else if (ch === '}') localBrace = Math.max(0, localBrace - 1);
    else if (ch === '(') parenDepth += 1;
    else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);
    else if (ch === '<') angleDepth += 1;
    else if (ch === '>') angleDepth = Math.max(0, angleDepth - 1);
    k += 1;
  }
  return -1;
}

/**
 * Given the character index right after `=` in a `const/let/var name = ...`
 * declaration on scrubbed code, returns the index of the function body `{` if
 * the initializer is a function expression or block arrow function, or `-2` if
 * it is an expression-bodied arrow function, or `-1` if it is not a function.
 */
function inspectFunctionInitializer(scrubbed: string, afterEqIdx: number): number {
  let i = skipWhitespace(scrubbed, afterEqIdx);
  if (scrubbed.slice(i, i + 6).match(/^async\b/)) {
    i = skipWhitespace(scrubbed, i + 5);
  }
  if (scrubbed.slice(i, i + 9).match(/^function\b/)) {
    const parenIdx = scrubbed.indexOf('(', i + 8);
    if (parenIdx < 0) return -1;
    const closeParen = findMatchingDelim(scrubbed, parenIdx, '(', ')');
    if (closeParen < 0) return -1;
    const braceIdx = scrubbed.indexOf('{', closeParen + 1);
    return braceIdx >= 0 ? braceIdx : -1;
  }
  // Optional generic parameter list: `<T, U extends ...>`
  if (scrubbed[i] === '<') {
    const closeAngle = findMatchingDelim(scrubbed, i, '<', '>');
    if (closeAngle < 0) return -1;
    i = skipWhitespace(scrubbed, closeAngle + 1);
  }
  if (scrubbed[i] === '(') {
    const closeParen = findMatchingDelim(scrubbed, i, '(', ')');
    if (closeParen < 0) return -1;
    // Scan past optional return type annotation up to `=>` (stopping at `;` or statement break)
    let j = closeParen + 1;
    let angleDepth = 0;
    let braceDepth = 0;
    let parenDepth = 0;
    while (j < scrubbed.length) {
      const ch = scrubbed[j];
      if (ch === '=' && scrubbed[j + 1] === '>' && angleDepth === 0 && braceDepth === 0 && parenDepth === 0) {
        const bodyStart = skipWhitespace(scrubbed, j + 2);
        return scrubbed[bodyStart] === '{' ? bodyStart : -2;
      }
      if (ch === ';' && braceDepth === 0 && parenDepth === 0) return -1;
      if (ch === '{') braceDepth += 1;
      else if (ch === '}') {
        if (braceDepth === 0) return -1;
        braceDepth -= 1;
      } else if (ch === '(') parenDepth += 1;
      else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);
      else if (ch === '<') angleDepth += 1;
      else if (ch === '>') angleDepth = Math.max(0, angleDepth - 1);
      j += 1;
    }
    return -1;
  }
  // Single-parameter unparenthesized arrow: `x => ...`
  const singleParam = scrubbed.slice(i).match(/^([A-Za-z_$][A-Za-z0-9_$]*)\s*=>/);
  if (singleParam) {
    const bodyStart = skipWhitespace(scrubbed, i + singleParam[0].length);
    return scrubbed[bodyStart] === '{' ? bodyStart : -2;
  }
  return -1;
}

/**
 * Rule 1: Detect explicit `any` types/casts and TypeScript suppression directives.
 */
export function findAnyOrTsIgnore(relPath: string, code: string): ViolationItem[] {
  if (!isCodeFile(relPath)) return [];
  const violations: ViolationItem[] = [];
  const scrubbed = stripCommentsAndStrings(code);
  const anyRe = /(?::\s*any\b|\bas\s+any\b|[<,]\s*any\b|\bany\s*\[\s*\])/g;
  for (const m of scrubbed.matchAll(anyRe)) {
    violations.push({
      rule: 'no-any-or-ts-ignore',
      file: relPath,
      line: lineNumberAt(scrubbed, m.index ?? 0),
      detail: `Disallowed explicit any (${m[0].trim()})`,
    });
  }
  for (const c of extractComments(code)) {
    const match = c.text.match(/@ts-(?:ignore|expect-error)\b/);
    if (match) {
      violations.push({
        rule: 'no-any-or-ts-ignore',
        file: relPath,
        line: c.line,
        detail: `Disallowed TypeScript suppression (${match[0]})`,
      });
    }
  }
  return violations;
}

/**
 * Rule 2: Detect uncommented empty `catch {}` blocks AND bare `catch` blocks
 * that swallow errors (e.g., `catch { return null; }`) with no comment, log,
 * rethrow, or error-state handling.
 */
export function findUncommentedEmptyCatches(
  relPath: string,
  code: string
): ViolationItem[] {
  if (!isCodeFile(relPath)) return [];
  const violations: ViolationItem[] = [];
  const scrubbed = stripCommentsAndStrings(code);
  const catchRe = /\bcatch\b(?:\s*\([^)]*\))?\s*\{/g;
  for (const m of scrubbed.matchAll(catchRe)) {
    const openIdx = (m.index ?? 0) + m[0].length - 1;
    const closeIdx = findMatchingDelim(scrubbed, openIdx, '{', '}');
    if (closeIdx < 0) continue;
    const rawInner = code.slice(openIdx + 1, closeIdx);
    const scrubbedInner = scrubbed.slice(openIdx + 1, closeIdx);

    if (rawInner.trim().length === 0) {
      violations.push({
        rule: 'no-empty-catch',
        file: relPath,
        line: lineNumberAt(code, m.index ?? 0),
        detail: 'Uncommented empty catch block',
      });
      continue;
    }

    const hasComment = /\/\/|\/\*/.test(rawInner);
    const handlesExplicitly =
      /\b(?:console\.(?:warn|error|info|log)|logDegradedRead|warnEmpty|warnNull|throw|onError|next)\b/.test(
        scrubbedInner
      ) ||
      /\bset(?:\w*)?Error\s*\(/.test(scrubbedInner) ||
      /\.status\s*\(\s*[45]\d\d/.test(scrubbedInner);

    if (!hasComment && !handlesExplicitly) {
      violations.push({
        rule: 'no-empty-catch',
        file: relPath,
        line: lineNumberAt(code, m.index ?? 0),
        detail: 'Bare catch block swallows error without logging, rethrowing, or comment',
      });
    }
  }
  return violations;
}

/**
 * Rule 3: Detect silent `.catch(...)` promise fallbacks that swallow rejections
 * without logging, rethrowing, or updating an error state.
 */
export function findSilentCatchFallbacks(
  relPath: string,
  code: string
): ViolationItem[] {
  if (!isCodeFile(relPath)) return [];
  const violations: ViolationItem[] = [];
  const scrubbed = stripCommentsAndStrings(code);
  const dotCatchRe = /\.catch\s*\(/g;
  for (const m of scrubbed.matchAll(dotCatchRe)) {
    const openParen = (m.index ?? 0) + m[0].length - 1;
    const closeParen = findMatchingDelim(scrubbed, openParen, '(', ')');
    if (closeParen < 0) continue;
    const handlerText = scrubbed.slice(openParen + 1, closeParen).trim();
    if (!handlerText) continue;
    if (/^(?:warnEmpty|warnNull|logDegradedRead)\b/.test(handlerText)) continue;
    const isInlineFn =
      handlerText.includes('=>') || /^function\b/.test(handlerText);
    if (!isInlineFn) continue;
    const reportsOrRethrows =
      /\b(?:console\.(?:warn|error|info|log)|logDegradedRead|warnEmpty|warnNull|throw|onError)\b/.test(
        handlerText
      ) || /\bset(?:\w*)?Error\s*\(/.test(handlerText);
    if (!reportsOrRethrows) {
      violations.push({
        rule: 'no-silent-dot-catch',
        file: relPath,
        line: lineNumberAt(code, m.index ?? 0),
        detail: 'Silent .catch fallback without logging or error state',
      });
    }
  }
  return violations;
}

/**
 * Rule 4: Detect duplicate top-level function names across non-test files,
 * covering both `function name(...)` declarations and top-level
 * `const/let/var name = (...) => ...` / `function(...)` bindings.
 */
export function findDuplicateTopLevelFunctions(
  files: Array<{ relPath: string; content: string }>
): ViolationItem[] {
  const declsByName = new Map<string, Array<{ file: string; line: number }>>();

  for (const file of files) {
    if (isTestFile(file.relPath) || !isCodeFile(file.relPath)) continue;
    const scrubbed = stripCommentsAndStrings(file.content);
    let braceDepth = 0;
    let lineStartOffset = 0;
    const lines = scrubbed.split('\n');

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (braceDepth === 0) {
        const fnMatch = line.match(
          /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*(?:<|\()/
        );
        if (fnMatch) {
          const fnName = fnMatch[1];
          const list = declsByName.get(fnName) ?? [];
          list.push({ file: file.relPath, line: i + 1 });
          declsByName.set(fnName, list);
        } else {
          const varMatch = line.match(
            /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)\b/
          );
          if (varMatch) {
            const eqIdx = findTopLevelAssignmentEq(
              scrubbed,
              lineStartOffset + varMatch[0].length
            );
            if (eqIdx >= 0 && inspectFunctionInitializer(scrubbed, eqIdx + 1) !== -1) {
              const fnName = varMatch[1];
              const list = declsByName.get(fnName) ?? [];
              list.push({ file: file.relPath, line: i + 1 });
              declsByName.set(fnName, list);
            }
          }
        }
      }
      for (const ch of line) {
        if (ch === '{') braceDepth += 1;
        else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
      }
      lineStartOffset += line.length + 1;
    }
  }

  const violations: ViolationItem[] = [];
  for (const [fnName, locs] of declsByName.entries()) {
    const distinctFiles = Array.from(new Set(locs.map((l) => l.file))).sort();
    if (distinctFiles.length > 1) {
      for (const loc of locs) {
        violations.push({
          rule: 'no-duplicate-top-level-function',
          file: loc.file,
          line: loc.line,
          detail: `Duplicate top-level function "${fnName}" also declared in ${distinctFiles
            .filter((f) => f !== loc.file)
            .join(', ')}`,
        });
      }
    }
  }
  return violations;
}

/**
 * Rule 5: Detect hardcoded catalog URLs/hosts outside src/config/.
 */
export function findHardcodedCatalogUrls(
  relPath: string,
  code: string
): ViolationItem[] {
  if (!isCodeFile(relPath) || isTestFile(relPath) || relPath.startsWith('src/config/')) {
    return [];
  }
  const violations: ViolationItem[] = [];
  const cleaned = stripComments(code);
  const lines = cleaned.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const pat of CATALOG_HOST_PATTERNS) {
      const match = line.match(pat);
      if (match) {
        violations.push({
          rule: 'no-hardcoded-catalog-url',
          file: relPath,
          line: i + 1,
          detail: `Hardcoded catalog URL/host "${match[0]}" outside src/config/`,
        });
        break;
      }
    }
  }
  return violations;
}

/**
 * Rule 6: Detect module-level Map caches or hand-rolled in-flight promise caches
 * outside src/utils/ttlCache.ts.
 */
export function findModuleLevelMapCaches(
  relPath: string,
  code: string
): ViolationItem[] {
  if (
    !isCodeFile(relPath) ||
    isTestFile(relPath) ||
    relPath === 'src/utils/ttlCache.ts'
  ) {
    return [];
  }
  const violations: ViolationItem[] = [];
  const scrubbed = stripCommentsAndStrings(code);
  const lines = scrubbed.split('\n');
  let braceDepth = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (braceDepth === 0) {
      if (
        /^\s*(?:export\s+)?(?:const|let)\s+[A-Za-z0-9_$]+\s*(?::[^=]+)?=\s*new\s+Map\s*(?:<[^>]*>)?\s*\(\s*\)/.test(
          line
        )
      ) {
        violations.push({
          rule: 'no-module-map-cache',
          file: relPath,
          line: i + 1,
          detail: 'Module-level mutable Map cache (use TtlCache instead)',
        });
      } else if (
        /^\s*(?:export\s+)?(?:const|let)\s+[A-Za-z0-9_$]*(?:cache|Cache|CACHE)[A-Za-z0-9_$]*\s*(?::[^=]+)?=\s*new\s+Map\b/.test(
          line
        )
      ) {
        violations.push({
          rule: 'no-module-map-cache',
          file: relPath,
          line: i + 1,
          detail: 'Module-level Map cache (use TtlCache instead)',
        });
      } else if (
        /^\s*(?:export\s+)?let\s+[A-Za-z0-9_$]*(?:InFlight|inFlight|Promise)\s*(?::[^=]+)?=\s*(?:null|undefined)\b/.test(
          line
        )
      ) {
        violations.push({
          rule: 'no-module-map-cache',
          file: relPath,
          line: i + 1,
          detail: 'Hand-rolled module-level promise/in-flight cache (use TtlCache.getOrLoad)',
        });
      }
    }
    for (const ch of line) {
      if (ch === '{') braceDepth += 1;
      else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
    }
  }
  return violations;
}

/**
 * Rule 7: Detect raw `fetch(`, `globalThis.fetch(`, `window.fetch(`, and
 * `self.fetch(` calls outside the shared fetch helpers.
 */
export function findRawFetchCalls(relPath: string, code: string): ViolationItem[] {
  if (
    !isCodeFile(relPath) ||
    isTestFile(relPath) ||
    SHARED_FETCH_HELPERS.has(relPath)
  ) {
    return [];
  }
  const violations: ViolationItem[] = [];
  const scrubbed = stripCommentsAndStrings(code);

  const bareFetchRe = /(?<![.\w$])fetch\s*\(/g;
  for (const m of scrubbed.matchAll(bareFetchRe)) {
    const idx = m.index ?? 0;
    const prefix = scrubbed.slice(Math.max(0, idx - 16), idx);
    if (/\bfunction\s+$/.test(prefix)) continue;
    violations.push({
      rule: 'no-raw-fetch',
      file: relPath,
      line: lineNumberAt(scrubbed, idx),
      detail:
        'Raw fetch() call outside shared fetch helpers (src/utils/api.ts or src/utils/ddkFetch.ts)',
    });
  }

  const globalFetchRe = /\b(?:globalThis|window|self)\s*\.\s*fetch\s*\(/g;
  for (const m of scrubbed.matchAll(globalFetchRe)) {
    violations.push({
      rule: 'no-raw-fetch',
      file: relPath,
      line: lineNumberAt(scrubbed, m.index ?? 0),
      detail: `Raw ${m[0].replace(/\s+/g, '')}) call outside shared fetch helpers`,
    });
  }

  const noComments = stripComments(code);
  const bracketFetchRe = /\b(?:globalThis|window|self)\s*\[\s*['"]fetch['"]\s*\]\s*\(/g;
  for (const m of noComments.matchAll(bracketFetchRe)) {
    violations.push({
      rule: 'no-raw-fetch',
      file: relPath,
      line: lineNumberAt(noComments, m.index ?? 0),
      detail: 'Raw computed global fetch() call outside shared fetch helpers',
    });
  }

  return violations;
}

/**
 * Rule 10: Detect non-test modules under src/ that are imported ONLY by test files.
 */
export function findTestOnlyModules(graph: RepoGraph): ViolationItem[] {
  const violations: ViolationItem[] = [];
  for (const f of graph.files) {
    if (isTestFile(f.relPath) || !f.relPath.startsWith('src/')) continue;
    if (f.importedBy.length === 0) continue;
    const hasNonTestImporter = f.importedBy.some((imp) => !isTestFile(imp.source));
    if (!hasNonTestImporter) {
      violations.push({
        rule: 'no-test-only-modules',
        file: f.relPath,
        detail: `Module is imported only by test file(s): ${f.importedBy
          .map((i) => i.source)
          .join(', ')}`,
      });
    }
  }
  return violations;
}

/**
 * Rule 12: Measure line lengths of all named function declarations and block
 * arrow/function-expression bindings in non-test code files.
 */
export function findFunctionsWithLineCounts(
  relPath: string,
  code: string
): FunctionLengthEntry[] {
  if (!isCodeFile(relPath) || isTestFile(relPath)) return [];
  const scrubbed = stripCommentsAndStrings(code);
  const entries: FunctionLengthEntry[] = [];
  const seenOffsets = new Set<number>();

  // 1. Named `function foo(...) { ... }` declarations (top-level or nested)
  const fnDeclRe =
    /\b(?:async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*(?:<[^>]*>)?\s*\(/g;
  for (const m of scrubbed.matchAll(fnDeclRe)) {
    const startIdx = m.index ?? 0;
    const parenIdx = startIdx + m[0].length - 1;
    const closeParen = findMatchingDelim(scrubbed, parenIdx, '(', ')');
    if (closeParen < 0) continue;
    // Find body `{` after optional return type (skipping `;` for overload signatures)
    let j = closeParen + 1;
    let angleDepth = 0;
    let typeParen = 0;
    let openBrace = -1;
    while (j < scrubbed.length) {
      const ch = scrubbed[j];
      if (ch === ';' && angleDepth === 0 && typeParen === 0) break;
      if (ch === '{' && angleDepth === 0 && typeParen === 0) {
        // Distinguish return-type object literal `: { a: number } {` from function body `{`
        const before = scrubbed.slice(closeParen + 1, j).trim();
        const matchClose = findMatchingDelim(scrubbed, j, '{', '}');
        if (matchClose < 0) break;
        const afterClose = skipWhitespace(scrubbed, matchClose + 1);
        if (before.endsWith(':') && scrubbed[afterClose] === '{') {
          j = matchClose + 1;
          continue;
        }
        openBrace = j;
        break;
      }
      if (ch === '(') typeParen += 1;
      else if (ch === ')') typeParen = Math.max(0, typeParen - 1);
      else if (ch === '<') angleDepth += 1;
      else if (ch === '>') angleDepth = Math.max(0, angleDepth - 1);
      j += 1;
    }
    if (openBrace < 0) continue;
    const closeBrace = findMatchingDelim(scrubbed, openBrace, '{', '}');
    if (closeBrace < 0) continue;
    seenOffsets.add(openBrace);
    const startLine = lineNumberAt(scrubbed, startIdx);
    const endLine = lineNumberAt(scrubbed, closeBrace);
    entries.push({
      key: `${relPath}::${m[1]}`,
      file: relPath,
      name: m[1],
      startLine,
      lineCount: endLine - startLine + 1,
    });
  }

  // 2. Named `const/let/var foo = (...) => { ... }` or `= function(...) { ... }`
  const varFnRe =
    /(?:^|[\n;])[ \t]*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)\b/g;
  for (const m of scrubbed.matchAll(varFnRe)) {
    const startIdx = m.index ?? 0;
    const name = m[1];
    const eqIdx = findTopLevelAssignmentEq(scrubbed, startIdx + m[0].length);
    if (eqIdx < 0) continue;
    const openBrace = inspectFunctionInitializer(scrubbed, eqIdx + 1);
    if (openBrace < 0 || seenOffsets.has(openBrace)) continue;
    const closeBrace = findMatchingDelim(scrubbed, openBrace, '{', '}');
    if (closeBrace < 0) continue;
    seenOffsets.add(openBrace);
    const declStart = startIdx + (scrubbed[startIdx] === '\n' || scrubbed[startIdx] === ';' ? 1 : 0);
    const startLine = lineNumberAt(scrubbed, declStart);
    const endLine = lineNumberAt(scrubbed, closeBrace);
    entries.push({
      key: `${relPath}::${name}`,
      file: relPath,
      name,
      startLine,
      lineCount: endLine - startLine + 1,
    });
  }

  return entries;
}

const DEP_SECTIONS = [
  'dependencies',
  'devDependencies',
  'optionalDependencies',
  'peerDependencies',
] as const;

type DepSection = (typeof DEP_SECTIONS)[number];

interface PackageManifestShape {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

interface PackageLockShape {
  packages?: Record<string, PackageManifestShape & { version?: string }>;
}

function asRecord(val: unknown): Record<string, string> {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    if (typeof v === 'string') out[k] = v;
  }
  return out;
}

export function findPackageLockViolations(root: string): ViolationItem[] {
  const pkgPath = path.join(root, 'package.json');
  if (!fs.existsSync(pkgPath)) return [];

  const lockPath = path.join(root, 'package-lock.json');
  if (!fs.existsSync(lockPath)) {
    return [
      {
        rule: 'package-lock-sync',
        file: 'package-lock.json',
        detail: 'package-lock.json is missing; run `npm install` to generate a lockfile that matches package.json',
      },
    ];
  }

  let pkg: PackageManifestShape;
  let lock: PackageLockShape;
  try {
    pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as PackageManifestShape;
  } catch (err) {
    // Surface manifest parse failure as a structured standards violation.
    return [
      {
        rule: 'package-lock-sync',
        file: 'package.json',
        detail: `Failed to parse package.json: ${err instanceof Error ? err.message : String(err)}`,
      },
    ];
  }

  try {
    lock = JSON.parse(fs.readFileSync(lockPath, 'utf8')) as PackageLockShape;
  } catch (err) {
    // Surface lockfile parse failure as a structured standards violation.
    return [
      {
        rule: 'package-lock-sync',
        file: 'package-lock.json',
        detail: `Failed to parse package-lock.json: ${err instanceof Error ? err.message : String(err)}`,
      },
    ];
  }

  const packages = lock.packages;
  const rootEntry = packages?.[''];
  if (!packages || !rootEntry) {
    return [
      {
        rule: 'package-lock-sync',
        file: 'package-lock.json',
        detail: 'package-lock.json is missing root packages[""] metadata; regenerate with `npm install --package-lock-only`',
      },
    ];
  }

  const violations: ViolationItem[] = [];
  for (const section of DEP_SECTIONS) {
    const pkgDeps = asRecord(pkg[section as DepSection]);
    const lockDeps = asRecord(rootEntry[section as DepSection]);
    const allNames = new Set([...Object.keys(pkgDeps), ...Object.keys(lockDeps)]);

    for (const name of [...allNames].sort()) {
      const expected = pkgDeps[name];
      const locked = lockDeps[name];
      if (expected !== undefined && locked === undefined) {
        violations.push({
          rule: 'package-lock-sync',
          file: 'package-lock.json',
          detail: `${section}."${name}" (${expected}) is in package.json but missing from package-lock.json`,
        });
      } else if (expected === undefined && locked !== undefined) {
        violations.push({
          rule: 'package-lock-sync',
          file: 'package-lock.json',
          detail: `${section}."${name}" (${locked}) is in package-lock.json but removed from package.json`,
        });
      } else if (expected !== locked) {
        violations.push({
          rule: 'package-lock-sync',
          file: 'package-lock.json',
          detail: `${section}."${name}" disagrees: package.json has "${expected}" but package-lock.json has "${locked}"`,
        });
      } else if (
        section !== 'peerDependencies' &&
        !packages[`node_modules/${name}`]
      ) {
        violations.push({
          rule: 'package-lock-sync',
          file: 'package-lock.json',
          detail: `${section}."${name}" is missing resolved entry packages["node_modules/${name}"] in package-lock.json`,
        });
      }
    }
  }

  return violations;
}
/**
 * Rule 18: Prevent passing DOM nodes or React elements to assert.equal /
 * strictEqual / deepEqual / deepStrictEqual (Node inspects the full happy-dom
 * tree on mismatch, causing runaway memory use / OOM kills).
 */
export function findDomAssertEqualViolations(
  relPath: string,
  code: string
): ViolationItem[] {
  if (!isTestFile(relPath) || !isCodeFile(relPath)) return [];
  const violations: ViolationItem[] = [];
  const scrubbed = stripComments(code);
  const domArgPattern =
    /\b(?:document\.(?:activeElement|body|documentElement|head)|document\.querySelector(?:All)?\s*\(|screen\.(?:get|find|query)(?:All)?By\w+\s*\(|React\.createElement\s*\()/;
  const assertRe = /\bassert\.(?:equal|strictEqual|deepEqual|deepStrictEqual)\s*\(/g;

  for (const m of scrubbed.matchAll(assertRe)) {
    const startIdx = m.index ?? 0;
    const openParen = scrubbed.indexOf('(', startIdx);
    if (openParen < 0) continue;
    const closeParen = findMatchingDelim(scrubbed, openParen, '(', ')');
    if (closeParen < 0) continue;
    const argsText = scrubbed.slice(openParen + 1, closeParen);

    // Allow reading scalar properties/methods (e.g. .value, .getAttribute(...), .length, .textContent).
    const strippedScalarAccess = argsText
      .replace(
        /\b(?:document\.(?:activeElement|body|documentElement|head)|screen\.(?:get|find|query)(?:All)?By\w+\([^)]*\))\s*\??\.\s*(?:value|textContent|innerHTML|outerHTML|tagName|id|className|getAttribute|hasAttribute|querySelectorAll|length|children\.length|disabled|checked)\b/g,
        ''
      );
    if (domArgPattern.test(strippedScalarAccess)) {
      violations.push({
        rule: 'no-dom-assert-equal',
        file: relPath,
        line: lineNumberAt(scrubbed, startIdx),
        detail:
          'Do not pass DOM nodes or React elements to assert.equal/strictEqual/deepEqual; compare with assert.ok(a === b) or assert scalar properties instead',
      });
    }
  }

  return violations;
}
