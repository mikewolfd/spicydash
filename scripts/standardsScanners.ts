/**
 * Static-analysis scanners for CL-SPEC-1 rules, shared by:
 *   - scripts/check-standards.ts
 *   - scripts/audit-dag-csv.ts
 */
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

function lineNumberAt(text: string, index: number): number {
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
 * Rule 2: Detect uncommented empty `catch { }` / `catch (e) { }` blocks.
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
    if (rawInner.trim().length === 0) {
      violations.push({
        rule: 'no-empty-catch',
        file: relPath,
        line: lineNumberAt(code, m.index ?? 0),
        detail: 'Uncommented empty catch block',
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
      /\b(?:console\.(?:warn|error|info|log)|logDegradedRead|warnEmpty|warnNull|throw)\b/.test(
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
 * Rule 4: Detect duplicate top-level `function name(...)` declarations across non-test files.
 */
export function findDuplicateTopLevelFunctions(
  files: Array<{ relPath: string; content: string }>
): ViolationItem[] {
  const declsByName = new Map<string, Array<{ file: string; line: number }>>();

  for (const file of files) {
    if (isTestFile(file.relPath) || !isCodeFile(file.relPath)) continue;
    const scrubbed = stripCommentsAndStrings(file.content);
    let braceDepth = 0;
    const lines = scrubbed.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (braceDepth === 0) {
        const match = line.match(
          /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*(?:<|\()/
        );
        if (match) {
          const fnName = match[1];
          const list = declsByName.get(fnName) ?? [];
          list.push({ file: file.relPath, line: i + 1 });
          declsByName.set(fnName, list);
        }
      }
      for (const ch of line) {
        if (ch === '{') braceDepth += 1;
        else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
      }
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
 * Rule 7: Detect raw `fetch(` calls outside the shared fetch helpers.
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
  const fetchRe = /(?<![.\w$])fetch\s*\(/g;
  for (const m of scrubbed.matchAll(fetchRe)) {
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
