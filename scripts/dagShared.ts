/**
 * Shared DAG, layer classification, Tarjan SCC cycle detection, and
 * comment/string scrubbing utilities shared by:
 *   - scripts/generate-dag.ts
 *   - scripts/audit-dag-csv.ts
 *   - scripts/standardsScanners.ts
 *   - scripts/check-standards.ts
 */
import fs from 'node:fs';
import path from 'node:path';

export type EdgeKind = 'value' | 'type' | 'dynamic' | 'side-effect';

export interface LayerInfo {
  rank: number;
  label: string;
}

export interface RepoEdge {
  from: string;
  to: string;
  kind: EdgeKind;
}

export interface ParsedFile {
  relPath: string;
  content: string;
  lines: number;
  level: LayerInfo;
  internalEdges: Array<{ target: string; kind: EdgeKind }>;
  externalDeps: string[];
  unresolved: string[];
  importedBy: Array<{ source: string; kind: EdgeKind }>;
}

export interface LayerViolation {
  from: string;
  to: string;
  fromLayer: string;
  toLayer: string;
  kind: EdgeKind;
  reason: string;
}

export interface RepoGraph {
  files: ParsedFile[];
  byPath: Map<string, ParsedFile>;
  edges: RepoEdge[];
  runtimeCycles: string[][];
  allCycles: string[][];
  layerViolations: LayerViolation[];
}

export const SOURCE_EXTS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'];
const ASSET_EXTS = ['.css', '.html'];

export const SKIP_DIRS = new Set([
  'node_modules',
  'dist',
  '.git',
  '.playwright-cli',
  'public',
  'third_party',
  'docs',
]);

export function isTestFile(relPath: string): boolean {
  return /\.test\.[tj]sx?$/.test(relPath) || relPath.startsWith('src/test/');
}

export function isCodeFile(relPath: string): boolean {
  return SOURCE_EXTS.includes(path.extname(relPath));
}

export function toPosix(root: string, absPath: string): string {
  return path.relative(root, absPath).split(path.sep).join('/');
}

export function walkSourceFiles(
  dir: string,
  results: string[] = [],
  includeCss = false
): string[] {
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkSourceFiles(full, results, includeCss);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name);
      if (
        (SOURCE_EXTS.includes(ext) && !entry.name.endsWith('.d.ts')) ||
        (includeCss && ext === '.css')
      ) {
        results.push(full);
      }
    }
  }
  return results;
}

export function collectRepoFiles(
  root: string,
  options: { includeAssets?: boolean } = {}
): string[] {
  const includeAssets = options.includeAssets ?? true;
  const files: string[] = [];
  if (fs.existsSync(root)) {
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name);
      if (
        (SOURCE_EXTS.includes(ext) && !entry.name.endsWith('.d.ts')) ||
        (includeAssets && entry.name === 'index.html')
      ) {
        files.push(path.join(root, entry.name));
      }
    }
  }
  walkSourceFiles(path.join(root, 'src'), files, includeAssets);
  walkSourceFiles(path.join(root, 'scripts'), files, false);
  return Array.from(new Set(files)).sort();
}

export function classifyLayer(relPath: string): LayerInfo {
  if (relPath.startsWith('src/config/')) return { rank: 0, label: 'L0 config' };
  if (relPath.startsWith('src/types/')) return { rank: 1, label: 'L1 types' };
  if (relPath.startsWith('src/data/')) return { rank: 2, label: 'L2 data' };
  if (relPath.startsWith('src/utils/')) return { rank: 3, label: 'L3 utils' };
  if (relPath.startsWith('src/context/')) return { rank: 4, label: 'L4 context' };
  if (relPath.startsWith('src/hooks/')) return { rank: 4, label: 'L4 hooks' };
  if (relPath.startsWith('src/test/')) return { rank: 7, label: 'L7 test-helper' };
  if (
    relPath === 'src/server/httpHelpers.ts' ||
    relPath === 'src/server/logger.ts' ||
    relPath === 'src/server/manifestService.ts' ||
    relPath.startsWith('src/server/core/')
  ) {
    return { rank: 4, label: 'L4 server-core' };
  }
  if (relPath.startsWith('src/server/')) return { rank: 5, label: 'L5 server-domain' };
  if (relPath.startsWith('src/components/')) return { rank: 5, label: 'L5 ui-components' };
  if (relPath === 'src/index.css') return { rank: 5, label: 'L5 ui-styles' };
  if (
    relPath === 'server.ts' ||
    relPath === 'src/App.tsx' ||
    relPath === 'src/main.tsx' ||
    relPath === 'index.html'
  ) {
    return { rank: 6, label: 'L6 composition-root' };
  }
  if (relPath.startsWith('scripts/')) return { rank: 7, label: 'L7 tooling/script' };
  return { rank: 7, label: 'L7 root-config' };
}

/**
 * Strips // and /* *\/ comments while preserving string/template literals and newlines.
 */
export function stripComments(code: string): string {
  let out = '';
  let i = 0;
  while (i < code.length) {
    const ch = code[i];
    const next = code[i + 1];
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      out += ch;
      i += 1;
      while (i < code.length) {
        const c = code[i];
        out += c;
        if (c === '\\' && i + 1 < code.length) {
          out += code[i + 1];
          i += 2;
          continue;
        }
        if (c === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < code.length && code[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < code.length && !(code[i] === '*' && code[i + 1] === '/')) {
        if (code[i] === '\n') out += '\n';
        i += 1;
      }
      i += 2;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

/**
 * Strips comments AND blanks out string/template literal bodies while preserving
 * line numbers and punctuation, preventing false positives on code-like strings.
 */
export function stripCommentsAndStrings(code: string): string {
  let out = '';
  let i = 0;
  while (i < code.length) {
    const ch = code[i];
    const next = code[i + 1];
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      out += ch;
      i += 1;
      while (i < code.length) {
        const c = code[i];
        if (c === '\\' && i + 1 < code.length) {
          out += code[i + 1] === '\n' ? '\n' : '  ';
          i += 2;
          continue;
        }
        if (c === quote) {
          out += quote;
          i += 1;
          break;
        }
        out += c === '\n' ? '\n' : ' ';
        i += 1;
      }
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < code.length && code[i] !== '\n') {
        out += ' ';
        i += 1;
      }
      continue;
    }
    if (ch === '/' && next === '*') {
      out += '  ';
      i += 2;
      while (i < code.length && !(code[i] === '*' && code[i + 1] === '/')) {
        out += code[i] === '\n' ? '\n' : ' ';
        i += 1;
      }
      if (i + 1 < code.length) {
        out += '  ';
        i += 2;
      }
      continue;
    }
    if (ch === '/' && next !== '/' && next !== '*') {
      // Heuristic: `/` starts a regex literal when preceded by an operator/delimiter or keyword
      const prevNonWs = out.trimEnd();
      const prevCh = prevNonWs[prevNonWs.length - 1] ?? '';
      const isRegexStart =
        prevCh === '' ||
        '(=,[!&|?:;{}\n+-*%^~<>'.includes(prevCh) ||
        /\b(?:return|case|throw|in|of|typeof|void|delete|await|yield)$/.test(prevNonWs);
      if (isRegexStart) {
        let j = i + 1;
        let inCharClass = false;
        let closed = false;
        while (j < code.length && code[j] !== '\n') {
          const c = code[j];
          if (c === '\\' && j + 1 < code.length) {
            j += 2;
            continue;
          }
          if (c === '[') inCharClass = true;
          else if (c === ']') inCharClass = false;
          else if (c === '/' && !inCharClass) {
            closed = true;
            break;
          }
          j += 1;
        }
        if (closed) {
          out += '/';
          for (let k = i + 1; k < j; k++) out += ' ';
          out += '/';
          i = j + 1;
          continue;
        }
      }
    }
    out += ch;
    i += 1;
  }
  return out;
}

/**
 * Extracts only the text of // and /* *\/ comments along with their 1-based line numbers.
 */
export function extractComments(code: string): Array<{ line: number; text: string }> {
  const comments: Array<{ line: number; text: string }> = [];
  let i = 0;
  let line = 1;
  while (i < code.length) {
    const ch = code[i];
    const next = code[i + 1];
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      i += 1;
      while (i < code.length) {
        const c = code[i];
        if (c === '\n') line += 1;
        if (c === '\\' && i + 1 < code.length) {
          if (code[i + 1] === '\n') line += 1;
          i += 2;
          continue;
        }
        if (c === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }
    if (ch === '/' && next === '/') {
      const startLine = line;
      let text = '';
      while (i < code.length && code[i] !== '\n') {
        text += code[i];
        i += 1;
      }
      comments.push({ line: startLine, text });
      continue;
    }
    if (ch === '/' && next === '*') {
      const startLine = line;
      let text = '/*';
      i += 2;
      while (i < code.length && !(code[i] === '*' && code[i + 1] === '/')) {
        if (code[i] === '\n') line += 1;
        text += code[i];
        i += 1;
      }
      text += '*/';
      i += 2;
      comments.push({ line: startLine, text });
      continue;
    }
    if (ch === '\n') line += 1;
    i += 1;
  }
  return comments;
}

export function isAllTypeNamedClause(clause: string): boolean {
  const braceMatch = clause.match(/\{([\s\S]*?)\}/);
  if (!braceMatch) return false;
  const beforeBrace = clause.slice(0, braceMatch.index ?? 0).replace(/,/g, '').trim();
  if (beforeBrace.length > 0) return false;
  const items = braceMatch[1]
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return items.length > 0 && items.every((item) => /^type\s+/.test(item));
}

export function extractRawImports(
  code: string,
  relPath = ''
): Array<{ spec: string; kind: EdgeKind }> {
  const found: Array<{ spec: string; kind: EdgeKind }> = [];
  if (relPath.endsWith('.html')) {
    const htmlSrcRe = /<(?:script|link)\b[^>]*(?:src|href)\s*=\s*(['"])(\/[^'"]+|\.[^'"]+)\1/gi;
    for (const m of code.matchAll(htmlSrcRe)) {
      found.push({ spec: m[2], kind: 'side-effect' });
    }
    return found;
  }
  if (relPath.endsWith('.css')) {
    const cssImportRe = /@import\s+(?:url\()?(['"])([^'"]+)\1/g;
    for (const m of code.matchAll(cssImportRe)) {
      found.push({ spec: m[2], kind: 'side-effect' });
    }
    return found;
  }

  const cleaned = stripComments(code);

  const importFromRe =
    /(?:^|[\n;])[ \t]*import\s+(type\s+)?((?:[A-Za-z_$][\w$]*|\*\s+as\s+[A-Za-z_$][\w$]*|\{[^;{}]*\}|[A-Za-z_$][\w$]*\s*,\s*(?:\{[^;{}]*\}|\*\s+as\s+[A-Za-z_$][\w$]*)))\s+from\s*(['"])([^'"]+)\3/g;
  for (const m of cleaned.matchAll(importFromRe)) {
    const clause = m[2] ?? '';
    const isExplicitType = Boolean(m[1]);
    const isTypeOnly = isExplicitType || isAllTypeNamedClause(clause);
    found.push({ spec: m[4], kind: isTypeOnly ? 'type' : 'value' });
  }

  const exportFromRe =
    /(?:^|[\n;])[ \t]*export\s+(type\s+)?((?:\*(?:\s+as\s+[A-Za-z_$][\w$]*)?|\{[^;{}]*\}))\s+from\s*(['"])([^'"]+)\3/g;
  for (const m of cleaned.matchAll(exportFromRe)) {
    const clause = m[2] ?? '';
    const isExplicitType = Boolean(m[1]);
    const isTypeOnly = isExplicitType || isAllTypeNamedClause(clause);
    found.push({ spec: m[4], kind: isTypeOnly ? 'type' : 'value' });
  }

  const sideEffectRe = /(?:^|[\n;])[ \t]*import\s*(['"])([^'"]+)\1/g;
  for (const m of cleaned.matchAll(sideEffectRe)) {
    found.push({ spec: m[2], kind: 'side-effect' });
  }

  const dynamicRe = /\bimport\s*\(\s*(['"])([^'"]+)\1\s*\)/g;
  for (const m of cleaned.matchAll(dynamicRe)) {
    if (m[2] === '...') continue;
    found.push({ spec: m[2], kind: 'dynamic' });
  }

  const requireRe = /\brequire\s*\(\s*(['"])([^'"]+)\1\s*\)/g;
  for (const m of cleaned.matchAll(requireRe)) {
    found.push({ spec: m[2], kind: 'value' });
  }

  return found;
}

export function resolveSpecifier(
  root: string,
  fromAbs: string,
  spec: string
): { internal?: string; external?: string } {
  if (!spec.startsWith('.') && !spec.startsWith('@/') && !spec.startsWith('/')) {
    return { external: spec };
  }
  const base = spec.startsWith('@/')
    ? path.join(root, spec.slice(2))
    : spec.startsWith('/')
      ? path.join(root, spec.slice(1))
      : path.resolve(path.dirname(fromAbs), spec);

  const allExts = [...SOURCE_EXTS, ...ASSET_EXTS];
  const candidates = [
    base,
    ...allExts.map((ext) => `${base}${ext}`),
    ...SOURCE_EXTS.map((ext) => path.join(base, `index${ext}`)),
  ];
  if (base.endsWith('.js')) {
    const stem = base.slice(0, -3);
    candidates.push(`${stem}.ts`, `${stem}.tsx`);
  }

  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return { internal: toPosix(root, candidate) };
    }
  }
  return {};
}

export function findSccs(nodes: string[], adjacency: Map<string, string[]>): string[][] {
  let index = 0;
  const indices = new Map<string, number>();
  const lowlink = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const sccs: string[][] = [];

  function strongConnect(v: string): void {
    indices.set(v, index);
    lowlink.set(v, index);
    index += 1;
    stack.push(v);
    onStack.add(v);

    for (const w of adjacency.get(v) ?? []) {
      if (!indices.has(w)) {
        strongConnect(w);
        lowlink.set(v, Math.min(lowlink.get(v)!, lowlink.get(w)!));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v)!, indices.get(w)!));
      }
    }

    if (lowlink.get(v) === indices.get(v)) {
      const comp: string[] = [];
      while (true) {
        const w = stack.pop()!;
        onStack.delete(w);
        comp.push(w);
        if (w === v) break;
      }
      if (comp.length > 1 || (adjacency.get(v) ?? []).includes(v)) {
        sccs.push(comp.sort());
      }
    }
  }

  for (const n of nodes) {
    if (!indices.has(n)) strongConnect(n);
  }
  return sccs.sort((a, b) => b.length - a.length || a[0].localeCompare(b[0]));
}

export function mergeEdgeKind(existing: EdgeKind | undefined, next: EdgeKind): EdgeKind {
  const priority: Record<EdgeKind, number> = {
    value: 4,
    'side-effect': 3,
    dynamic: 2,
    type: 1,
  };
  if (!existing || priority[next] > priority[existing]) return next;
  return existing;
}

export function buildRepoGraph(
  root: string,
  options: { includeAssets?: boolean } = {}
): RepoGraph {
  const absFiles = collectRepoFiles(root, options);
  const byPath = new Map<string, ParsedFile>();

  for (const abs of absFiles) {
    const relPath = toPosix(root, abs);
    const content = fs.readFileSync(abs, 'utf8');
    const lines = content.split('\n').length;
    const raw = extractRawImports(content, relPath);

    const internalMap = new Map<string, EdgeKind>();
    const externalSet = new Set<string>();
    const unresolvedSet = new Set<string>();

    for (const item of raw) {
      const resolved = resolveSpecifier(root, abs, item.spec);
      if (resolved.internal) {
        internalMap.set(
          resolved.internal,
          mergeEdgeKind(internalMap.get(resolved.internal), item.kind)
        );
      } else if (resolved.external) {
        externalSet.add(resolved.external);
      } else if (item.spec.startsWith('.') || item.spec.startsWith('@/')) {
        unresolvedSet.add(item.spec);
      }
    }

    byPath.set(relPath, {
      relPath,
      content,
      lines,
      level: classifyLayer(relPath),
      internalEdges: Array.from(internalMap.entries())
        .map(([target, kind]) => ({ target, kind }))
        .sort((a, b) => a.target.localeCompare(b.target)),
      externalDeps: Array.from(externalSet).sort(),
      unresolved: Array.from(unresolvedSet).sort(),
      importedBy: [],
    });
  }

  const edges: RepoEdge[] = [];
  for (const file of byPath.values()) {
    for (const e of file.internalEdges) {
      if (!byPath.has(e.target)) continue;
      edges.push({ from: file.relPath, to: e.target, kind: e.kind });
      byPath.get(e.target)!.importedBy.push({ source: file.relPath, kind: e.kind });
    }
  }

  for (const file of byPath.values()) {
    file.importedBy.sort((a, b) => a.source.localeCompare(b.source));
  }

  const nodes = Array.from(byPath.keys()).sort();
  const runtimeAdj = new Map<string, string[]>();
  const allAdj = new Map<string, string[]>();
  for (const n of nodes) {
    runtimeAdj.set(n, []);
    allAdj.set(n, []);
  }
  for (const e of edges) {
    allAdj.get(e.from)!.push(e.to);
    if (e.kind !== 'type') {
      runtimeAdj.get(e.from)!.push(e.to);
    }
  }

  const runtimeCycles = findSccs(nodes, runtimeAdj);
  const allCycles = findSccs(nodes, allAdj);

  const layerViolations: LayerViolation[] = [];
  for (const e of edges) {
    if (isTestFile(e.from)) continue;
    const fromFile = byPath.get(e.from)!;
    const toFile = byPath.get(e.to)!;
    if (fromFile.level.rank === 7 || toFile.level.rank === 7) continue;
    if (
      (e.from.startsWith('src/components/') ||
        e.from.startsWith('src/context/') ||
        e.from.startsWith('src/hooks/')) &&
      e.to.startsWith('src/server/')
    ) {
      layerViolations.push({
        from: e.from,
        to: e.to,
        fromLayer: fromFile.level.label,
        toLayer: toFile.level.label,
        kind: e.kind,
        reason: 'UI module imports server module',
      });
      continue;
    }
    if (fromFile.level.rank < toFile.level.rank) {
      layerViolations.push({
        from: e.from,
        to: e.to,
        fromLayer: fromFile.level.label,
        toLayer: toFile.level.label,
        kind: e.kind,
        reason: e.kind === 'type' ? 'Upward type-only import' : 'Upward runtime import',
      });
    }
  }

  return {
    files: Array.from(byPath.values()).sort((a, b) => a.relPath.localeCompare(b.relPath)),
    byPath,
    edges,
    runtimeCycles,
    allCycles,
    layerViolations: layerViolations.sort(
      (a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to)
    ),
  };
}

/**
 * Checks that every source file in the repository graph has a corresponding row
 * in docs/DAG_COMPLIANCE_INVENTORY.csv. Skips only when the CSV does not exist
 * (for synthetic temp repositories in unit tests).
 */
export function findMissingCsvInventoryViolations(
  root: string,
  graph: RepoGraph
): Array<{ rule: string; file: string; detail: string }> {
  const csvPath = path.join(root, 'docs', 'DAG_COMPLIANCE_INVENTORY.csv');
  if (!fs.existsSync(csvPath)) return [];

  const raw = fs.readFileSync(csvPath, 'utf8');
  const violations: Array<{ rule: string; file: string; detail: string }> = [];
  if (/(?:\r?\n){2,}$/.test(raw)) {
    violations.push({
      rule: 'csv-inventory-coverage',
      file: 'docs/DAG_COMPLIANCE_INVENTORY.csv',
      detail: 'DAG compliance inventory CSV ends with an empty trailing line',
    });
  }
  const rawBodyLines = raw.replace(/\r?\n$/, '').split(/\r?\n/);
  const blankLineIndices = rawBodyLines
    .map((l, idx) => (l.trim().length === 0 ? idx + 1 : -1))
    .filter((n) => n > 0);
  if (blankLineIndices.length > 0 && !/(?:\r?\n){2,}$/.test(raw)) {
    violations.push({
      rule: 'csv-inventory-coverage',
      file: 'docs/DAG_COMPLIANCE_INVENTORY.csv',
      detail: `DAG compliance inventory CSV contains empty line(s): ${blankLineIndices.join(', ')}`,
    });
  }
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) {
    return [
      {
        rule: 'csv-inventory-coverage',
        file: 'docs/DAG_COMPLIANCE_INVENTORY.csv',
        detail: 'DAG compliance inventory CSV is empty',
      },
    ];
  }

  const parseCsvRow = (line: string): string[] => {
    const fields: string[] = [];
    let field = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"' && line[i + 1] === '"') {
          field += '"';
          i += 1;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        fields.push(field);
        field = '';
      } else {
        field += ch;
      }
    }
    fields.push(field);
    return fields;
  };

  const header = parseCsvRow(lines[0]);
  const fileIdx = header.indexOf('file');
  if (fileIdx === -1) {
    return [
      {
        rule: 'csv-inventory-coverage',
        file: 'docs/DAG_COMPLIANCE_INVENTORY.csv',
        detail: 'DAG compliance inventory CSV is missing required "file" header column',
      },
    ];
  }

  const uxStatusIdx = header.indexOf('ux_status');
  const uxReviewedIdx = header.indexOf('ux_reviewed');
  const uxNotesIdx = header.indexOf('ux_notes');
  const missingUxCols = [
    uxStatusIdx === -1 ? 'ux_status' : null,
    uxReviewedIdx === -1 ? 'ux_reviewed' : null,
    uxNotesIdx === -1 ? 'ux_notes' : null,
  ].filter((c): c is string => c !== null);
  if (missingUxCols.length > 0) {
    violations.push({
      rule: 'csv-inventory-coverage',
      file: 'docs/DAG_COMPLIANCE_INVENTORY.csv',
      detail: `DAG compliance inventory CSV is missing required UX column(s): ${missingUxCols.join(', ')}`,
    });
  }

  const MIN_REAL_REPO_CSV_ROWS = 378;
  const tracked = new Set<string>();
  const seenUxNotes = new Map<string, string>();
  const dataRowCount = lines.length - 1;

  for (let i = 1; i < lines.length; i += 1) {
    const row = parseCsvRow(lines[i]);
    const fileVal = row[fileIdx]?.trim() || `line ${i + 1}`;
    if (row.length !== header.length) {
      violations.push({
        rule: 'csv-inventory-coverage',
        file: 'docs/DAG_COMPLIANCE_INVENTORY.csv',
        detail: `CSV line ${i + 1} (${row[fileIdx] ?? 'unknown'}) has ${row.length} fields; expected ${header.length} (check for unquoted commas)`,
      });
    }
    if (row[fileIdx]?.trim()) tracked.add(row[fileIdx].trim());

    if (missingUxCols.length === 0 && row.length === header.length) {
      const uxStatus = (row[uxStatusIdx] ?? '').trim();
      const uxReviewed = (row[uxReviewedIdx] ?? '').trim();
      const uxNotes = (row[uxNotesIdx] ?? '').trim();

      if (uxReviewed !== 'yes') {
        violations.push({
          rule: 'csv-inventory-coverage',
          file: fileVal,
          detail: `CSV row has ux_reviewed="${uxReviewed || '(empty)'}"; expected "yes"`,
        });
      }
      if (uxStatus !== 'pass' && uxStatus !== 'not_applicable') {
        violations.push({
          rule: 'csv-inventory-coverage',
          file: fileVal,
          detail: `CSV row has ux_status="${uxStatus || '(empty)'}"; expected "pass" or "not_applicable"`,
        });
      }
      if (!uxNotes) {
        violations.push({
          rule: 'csv-inventory-coverage',
          file: fileVal,
          detail: 'CSV row has empty ux_notes; every file must carry a unique review note',
        });
      } else {
        const normNote = uxNotes.toLowerCase();
        const prevFile = seenUxNotes.get(normNote);
        if (prevFile) {
          violations.push({
            rule: 'csv-inventory-coverage',
            file: fileVal,
            detail: `CSV row has duplicate ux_notes matching "${prevFile}"`,
          });
        } else {
          seenUxNotes.set(normNote, fileVal);
        }
      }
    }
  }

  if (dataRowCount < graph.files.length) {
    violations.push({
      rule: 'csv-inventory-coverage',
      file: 'docs/DAG_COMPLIANCE_INVENTORY.csv',
      detail: `CSV row count (${dataRowCount}) is fewer than repository source file count (${graph.files.length})`,
    });
  }

  if (graph.files.length >= 100 && dataRowCount < MIN_REAL_REPO_CSV_ROWS) {
    violations.push({
      rule: 'csv-inventory-coverage',
      file: 'docs/DAG_COMPLIANCE_INVENTORY.csv',
      detail: `CSV row count (${dataRowCount}) dropped below protected minimum baseline (${MIN_REAL_REPO_CSV_ROWS})`,
    });
  }

  for (const f of graph.files) {
    if (!tracked.has(f.relPath)) {
      violations.push({
        rule: 'csv-inventory-coverage',
        file: f.relPath,
        detail: 'Source file is missing a row in docs/DAG_COMPLIANCE_INVENTORY.csv',
      });
    }
  }
  return violations;
}

