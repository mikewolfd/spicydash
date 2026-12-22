/**
 * Import graph, layer classification and cycle detection shared by:
 *   - scripts/generate-dag.ts
 *   - scripts/audit-dag-csv.ts
 *   - scripts/standardsScanners.ts
 *   - scripts/check-standards.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  identifierName,
  nodeField,
  nodeList,
  parseSource,
  SourceSyntaxError,
  stringValue,
  walkAst,
  type AstNode,
} from './astShared.ts';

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

/** Type-only when nothing is left of the import once types are erased. */
function specifiersKind(node: AstNode, kindField: 'importKind' | 'exportKind'): EdgeKind {
  if (node[kindField] === 'type') return 'type';
  const specifiers = nodeList(node, 'specifiers');
  return specifiers.length > 0 && specifiers.every((s) => s[kindField] === 'type') ? 'type' : 'value';
}

function rawImportOf(node: AstNode): { spec: string; kind: EdgeKind } | null {
  if (node.type === 'ImportDeclaration') {
    const spec = stringValue(nodeField(node, 'source'));
    if (!spec) return null;
    const isBare = nodeList(node, 'specifiers').length === 0 && node.importKind !== 'type';
    return { spec, kind: isBare ? 'side-effect' : specifiersKind(node, 'importKind') };
  }
  if (node.type === 'ExportNamedDeclaration' || node.type === 'ExportAllDeclaration') {
    const spec = stringValue(nodeField(node, 'source'));
    return spec ? { spec, kind: specifiersKind(node, 'exportKind') } : null;
  }
  if (node.type === 'ImportExpression') {
    const spec = stringValue(nodeField(node, 'source'));
    return spec ? { spec, kind: 'dynamic' } : null;
  }
  if (node.type === 'TSImportType') {
    const spec = stringValue(nodeField(node, 'source'));
    return spec ? { spec, kind: 'type' } : null;
  }
  if (node.type === 'CallExpression' && identifierName(nodeField(node, 'callee')) === 'require') {
    const spec = stringValue(nodeList(node, 'arguments')[0]);
    return spec ? { spec, kind: 'value' } : null;
  }
  return null;
}

export function extractRawImports(
  code: string,
  relPath: string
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

  try {
    walkAst(parseSource(relPath, code).program, (node) => {
      const item = rawImportOf(node);
      if (item) found.push(item);
    });
  } catch (err) {
    // Expected: check-standards reports the broken file itself as "unparseable-source".
    if (!(err instanceof SourceSyntaxError)) throw err;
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

const UI_DIRS = ['src/components/', 'src/context/', 'src/hooks/'];

/** The browser and the server share only the layers below both; neither may import the other. */
function uiServerCrossing(from: string, to: string): string | null {
  const isUi = (file: string) => UI_DIRS.some((dir) => file.startsWith(dir));
  const isServer = (file: string) => file.startsWith('src/server/');
  if (isUi(from) && isServer(to)) return 'UI module imports server module';
  if (isServer(from) && isUi(to)) return 'Server module imports UI module';
  return null;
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
    const crossing = uiServerCrossing(e.from, e.to);
    if (crossing) {
      layerViolations.push({
        from: e.from,
        to: e.to,
        fromLayer: fromFile.level.label,
        toLayer: toFile.level.label,
        kind: e.kind,
        reason: crossing,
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
