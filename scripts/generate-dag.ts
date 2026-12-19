/**
 * Generates a complete import DAG inventory across the repository and writes
 * docs/IMPORT_DAG.md. Reports runtime vs. type-only edges, strongly connected
 * components (cycles), CL-SPEC-1 layer violations, fan-in/fan-out hotspots,
 * zero-importer files, and a per-file forward + reverse dependency listing.
 *
 * Usage:
 *   npx tsx scripts/generate-dag.ts
 */
import fs from 'node:fs';
import path from 'node:path';

type EdgeKind = 'value' | 'type' | 'dynamic' | 'side-effect';

interface Edge {
  from: string;
  to: string;
  kind: EdgeKind;
}

interface ParsedFile {
  relPath: string;
  lines: number;
  level: LayerInfo;
  internalEdges: Array<{ target: string; kind: EdgeKind }>;
  externalDeps: string[];
  unresolved: string[];
  importedBy: Array<{ source: string; kind: EdgeKind }>;
}

interface LayerInfo {
  rank: number;
  label: string;
}

const ROOT = process.cwd();
const OUT_FILE = path.join(ROOT, 'docs', 'IMPORT_DAG.md');
const SOURCE_EXTS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'];
const SKIP_DIRS = new Set([
  'node_modules',
  'dist',
  '.git',
  '.playwright-cli',
  'public',
  'third_party',
  'docs',
]);

function walkSourceFiles(dir: string, results: string[] = []): string[] {
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkSourceFiles(full, results);
    } else if (
      entry.isFile() &&
      SOURCE_EXTS.includes(path.extname(entry.name)) &&
      !entry.name.endsWith('.d.ts')
    ) {
      results.push(full);
    }
  }
  return results;
}

function collectFiles(): string[] {
  const files: string[] = [];
  for (const entry of fs.readdirSync(ROOT, { withFileTypes: true })) {
    if (entry.isFile() && SOURCE_EXTS.includes(path.extname(entry.name))) {
      files.push(path.join(ROOT, entry.name));
    }
  }
  walkSourceFiles(path.join(ROOT, 'src'), files);
  walkSourceFiles(path.join(ROOT, 'scripts'), files);
  return Array.from(new Set(files)).sort();
}

function toPosix(absPath: string): string {
  return path.relative(ROOT, absPath).split(path.sep).join('/');
}

function classifyLayer(relPath: string): LayerInfo {
  if (relPath.startsWith('src/config/')) return { rank: 0, label: 'L0 config' };
  if (relPath.startsWith('src/types/')) return { rank: 1, label: 'L1 types' };
  if (relPath.startsWith('src/data/')) return { rank: 2, label: 'L2 data' };
  if (relPath.startsWith('src/utils/')) return { rank: 3, label: 'L3 utils' };
  if (relPath.startsWith('src/context/')) return { rank: 4, label: 'L4 context' };
  if (
    relPath === 'src/server/ttlCache.ts' ||
    relPath === 'src/server/httpHelpers.ts' ||
    relPath === 'src/server/logger.ts' ||
    relPath === 'src/server/manifestService.ts' ||
    relPath.startsWith('src/server/core/')
  ) {
    return { rank: 4, label: 'L4 server-core' };
  }
  if (relPath.startsWith('src/server/')) return { rank: 5, label: 'L5 server-domain' };
  if (relPath.startsWith('src/components/')) return { rank: 5, label: 'L5 ui-components' };
  if (relPath === 'server.ts' || relPath === 'src/App.tsx' || relPath === 'src/main.tsx') {
    return { rank: 6, label: 'L6 composition-root' };
  }
  if (relPath.startsWith('scripts/')) return { rank: 7, label: 'L7 tooling/script' };
  return { rank: 7, label: 'L7 root-config' };
}

function stripComments(code: string): string {
  let out = '';
  let i = 0;
  while (i < code.length) {
    const ch = code[i];
    const next = code[i + 1];
    // Preserve strings verbatim so URLs like https:// aren't treated as comments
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

function isAllTypeNamedClause(clause: string): boolean {
  const braceMatch = clause.match(/\{([\s\S]*?)\}/);
  if (!braceMatch) return false;
  // If there is a default import outside braces, it's a runtime value import
  const beforeBrace = clause.slice(0, braceMatch.index ?? 0).replace(/,/g, '').trim();
  if (beforeBrace.length > 0) return false;
  const items = braceMatch[1]
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return items.length > 0 && items.every((item) => /^type\s+/.test(item));
}

function extractRawImports(code: string): Array<{ spec: string; kind: EdgeKind }> {
  const cleaned = stripComments(code);
  const found: Array<{ spec: string; kind: EdgeKind }> = [];

  // Static import / export ... from '...' anchored to statement starts
  const fromRe = /(?:^|[\n;])[ \t]*(import|export)\s+(type\s+)?([\s\S]*?)\bfrom\s*(['"])([^'"]+)\4/g;
  for (const m of cleaned.matchAll(fromRe)) {
    const clause = m[3] ?? '';
    const isExplicitType = Boolean(m[2]);
    // Skip accidental matches across statement boundaries (e.g. a variable named `from`)
    if (/[;{}]/.test(clause.replace(/\{[\s\S]*?\}/g, ''))) continue;
    const isTypeOnly = isExplicitType || isAllTypeNamedClause(clause);
    found.push({ spec: m[5], kind: isTypeOnly ? 'type' : 'value' });
  }

  // Side-effect import '...'
  const sideEffectRe = /(?:^|[\n;])[ \t]*import\s*(['"])([^'"]+)\1/g;
  for (const m of cleaned.matchAll(sideEffectRe)) {
    found.push({ spec: m[2], kind: 'side-effect' });
  }

  // Dynamic import('...')
  const dynamicRe = /\bimport\s*\(\s*(['"])([^'"]+)\1\s*\)/g;
  for (const m of cleaned.matchAll(dynamicRe)) {
    // Skip regex-escaped / literal doc placeholder '...'
    if (m[2] === '...') continue;
    found.push({ spec: m[2], kind: 'dynamic' });
  }

  return found;
}

function resolveSpecifier(fromAbs: string, spec: string): { internal?: string; external?: string } {
  if (!spec.startsWith('.') && !spec.startsWith('@/')) {
    return { external: spec };
  }
  const base = spec.startsWith('@/')
    ? path.join(ROOT, spec.slice(2))
    : path.resolve(path.dirname(fromAbs), spec);

  const candidates = [
    base,
    ...SOURCE_EXTS.map((ext) => `${base}${ext}`),
    ...SOURCE_EXTS.map((ext) => path.join(base, `index${ext}`)),
  ];
  // Handle JS extension pointing to TS source (e.g. ./foo.js -> ./foo.ts)
  if (base.endsWith('.js')) {
    const stem = base.slice(0, -3);
    candidates.push(`${stem}.ts`, `${stem}.tsx`);
  }

  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return { internal: toPosix(candidate) };
    }
  }
  return {};
}

function findSccs(nodes: string[], adjacency: Map<string, string[]>): string[][] {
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

function isTestFile(relPath: string): boolean {
  return /\.test\.[tj]sx?$/.test(relPath);
}

function mergeEdgeKind(existing: EdgeKind | undefined, next: EdgeKind): EdgeKind {
  const priority: Record<EdgeKind, number> = {
    value: 4,
    'side-effect': 3,
    dynamic: 2,
    type: 1,
  };
  if (!existing || priority[next] > priority[existing]) return next;
  return existing;
}

function buildGraph(): {
  files: ParsedFile[];
  edges: Edge[];
  runtimeCycles: string[][];
  allCycles: string[][];
  layerViolations: Array<{ from: string; to: string; fromLayer: string; toLayer: string; kind: EdgeKind; reason: string }>;
} {
  const absFiles = collectFiles();
  const byPath = new Map<string, ParsedFile>();

  for (const abs of absFiles) {
    const relPath = toPosix(abs);
    const content = fs.readFileSync(abs, 'utf8');
    const lines = content.split('\n').length;
    const raw = extractRawImports(content);

    const internalMap = new Map<string, EdgeKind>();
    const externalSet = new Set<string>();
    const unresolvedSet = new Set<string>();

    for (const item of raw) {
      const resolved = resolveSpecifier(abs, item.spec);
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

  const edges: Edge[] = [];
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

  const layerViolations: Array<{
    from: string;
    to: string;
    fromLayer: string;
    toLayer: string;
    kind: EdgeKind;
    reason: string;
  }> = [];

  for (const e of edges) {
    if (isTestFile(e.from)) continue;
    const fromFile = byPath.get(e.from)!;
    const toFile = byPath.get(e.to)!;
    if (fromFile.level.rank === 7 || toFile.level.rank === 7) continue;
    // Cross-boundary check: UI components must never import server code
    if (e.from.startsWith('src/components/') && e.to.startsWith('src/server/')) {
      layerViolations.push({
        from: e.from,
        to: e.to,
        fromLayer: fromFile.level.label,
        toLayer: toFile.level.label,
        kind: e.kind,
        reason: 'UI component imports server module',
      });
      continue;
    }
    // Upward import check per CL-SPEC-1 DAG
    if (fromFile.level.rank < toFile.level.rank) {
      // Allow L3 data -> L2 utils (already downward), flag any true upward edge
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
    edges,
    runtimeCycles,
    allCycles,
    layerViolations: layerViolations.sort(
      (a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to)
    ),
  };
}

function renderMarkdown(data: ReturnType<typeof buildGraph>): string {
  const { files, edges, runtimeCycles, allCycles, layerViolations } = data;
  const nonTestFiles = files.filter((f) => !isTestFile(f.relPath));
  const testFiles = files.filter((f) => isTestFile(f.relPath));
  const runtimeEdges = edges.filter((e) => e.kind !== 'type');
  const typeEdges = edges.filter((e) => e.kind === 'type');
  const dynamicEdges = edges.filter((e) => e.kind === 'dynamic');
  const totalLines = files.reduce((acc, f) => acc + f.lines, 0);

  const byLayerCount = new Map<string, { files: number; lines: number }>();
  const layerMatrix = new Map<string, number>();
  const fileMap = new Map(files.map((f) => [f.relPath, f]));

  for (const f of files) {
    const cur = byLayerCount.get(f.level.label) ?? { files: 0, lines: 0 };
    cur.files += 1;
    cur.lines += f.lines;
    byLayerCount.set(f.level.label, cur);
  }
  for (const e of edges) {
    const fromL = fileMap.get(e.from)!.level.label;
    const toL = fileMap.get(e.to)!.level.label;
    const key = `${fromL} -> ${toL}`;
    layerMatrix.set(key, (layerMatrix.get(key) ?? 0) + 1);
  }

  const topFanIn = [...files]
    .sort((a, b) => b.importedBy.length - a.importedBy.length || a.relPath.localeCompare(b.relPath))
    .slice(0, 15);
  const topFanOut = [...files]
    .sort((a, b) => b.internalEdges.length - a.internalEdges.length || a.relPath.localeCompare(b.relPath))
    .slice(0, 15);

  const zeroImporters = nonTestFiles.filter((f) => f.importedBy.length === 0);
  const unresolvedList = files.filter((f) => f.unresolved.length > 0);
  const oversized = nonTestFiles
    .filter((f) => f.lines > 800)
    .sort((a, b) => b.lines - a.lines);

  const lines: string[] = [];
  lines.push('# CivicLedger — Complete Import DAG Inventory');
  lines.push('');
  lines.push(`Generated automatically by \`npx tsx scripts/generate-dag.ts\`.`);
  lines.push('');
  lines.push('## Summary');
  lines.push('');
  lines.push('| Metric | Value |');
  lines.push('| --- | --- |');
  lines.push(`| Total source files scanned | **${files.length}** (${nonTestFiles.length} app/script, ${testFiles.length} tests) |`);
  lines.push(`| Total lines of code | **${totalLines.toLocaleString('en-US')}** |`);
  lines.push(`| Total internal edges | **${edges.length}** (${runtimeEdges.length} runtime/side-effect/dynamic, ${typeEdges.length} type-only, ${dynamicEdges.length} dynamic) |`);
  lines.push(`| Runtime dependency cycles (SCC) | **${runtimeCycles.length}** |`);
  lines.push(`| All-edge dependency cycles (incl. type-only) | **${allCycles.length}** |`);
  lines.push(`| CL-SPEC-1 layer violations (non-test) | **${layerViolations.length}** (${layerViolations.filter((v) => v.kind !== 'type').length} runtime, ${layerViolations.filter((v) => v.kind === 'type').length} type-only) |`);
  lines.push(`| Unresolved local specifiers | **${unresolvedList.reduce((acc, f) => acc + f.unresolved.length, 0)}** |`);
  lines.push(`| Files exceeding CL-SPEC-1 hard ceiling (>800 lines) | **${oversized.length}** |`);
  lines.push('');

  lines.push('## Layer-Level Dependency Matrix');
  lines.push('');
  lines.push('```mermaid');
  lines.push('flowchart TD');
  const nodeId = (label: string) => label.replace(/[^a-z0-9]+/gi, '_');
  for (const [label, stats] of Array.from(byLayerCount.entries()).sort()) {
    lines.push(`  ${nodeId(label)}["${label}\\n${stats.files} files · ${stats.lines.toLocaleString('en-US')} lines"]`);
  }
  for (const [pair, count] of Array.from(layerMatrix.entries()).sort()) {
    const [fromL, toL] = pair.split(' -> ');
    if (fromL === toL) continue;
    lines.push(`  ${nodeId(fromL)} -->|${count}| ${nodeId(toL)}`);
  }
  lines.push('```');
  lines.push('');

  lines.push('## Dependency Cycles (Tarjan SCC)');
  lines.push('');
  if (runtimeCycles.length === 0) {
    lines.push('- **Runtime cycles:** None (strict DAG at runtime).');
  } else {
    lines.push(`### Runtime Cycles (${runtimeCycles.length})`);
    for (const comp of runtimeCycles) {
      lines.push(`- (${comp.length} files) ${comp.map((c) => `\`${c}\``).join(' ↔ ')}`);
    }
  }
  lines.push('');
  const typeOnlyCycles = allCycles.filter(
    (c) => !runtimeCycles.some((r) => r.join('|') === c.join('|'))
  );
  if (typeOnlyCycles.length === 0) {
    lines.push('- **Additional type-only cycles:** None.');
  } else {
    lines.push(`### Additional Cycles Including Type-Only Edges (${typeOnlyCycles.length})`);
    for (const comp of typeOnlyCycles) {
      lines.push(`- (${comp.length} files) ${comp.map((c) => `\`${c}\``).join(' ↔ ')}`);
    }
  }
  lines.push('');

  lines.push('## CL-SPEC-1 Layer Violations (Non-Test)');
  lines.push('');
  if (layerViolations.length === 0) {
    lines.push('None detected.');
  } else {
    lines.push('| From | From Layer | To | To Layer | Edge | Reason |');
    lines.push('| --- | --- | --- | --- | --- | --- |');
    for (const v of layerViolations) {
      lines.push(`| \`${v.from}\` | ${v.fromLayer} | \`${v.to}\` | ${v.toLayer} | ${v.kind} | ${v.reason} |`);
    }
  }
  lines.push('');

  lines.push('## Coupling Hotspots');
  lines.push('');
  lines.push('### Top 15 Most-Imported Modules (Highest Fan-In)');
  lines.push('');
  lines.push('| File | Layer | Lines | Imported By |');
  lines.push('| --- | --- | ---: | ---: |');
  for (const f of topFanIn) {
    lines.push(`| \`${f.relPath}\` | ${f.level.label} | ${f.lines} | ${f.importedBy.length} |`);
  }
  lines.push('');
  lines.push('### Top 15 Highest Fan-Out Modules (Most Internal Imports)');
  lines.push('');
  lines.push('| File | Layer | Lines | Internal Imports | External Packages |');
  lines.push('| --- | --- | ---: | ---: | ---: |');
  for (const f of topFanOut) {
    lines.push(`| \`${f.relPath}\` | ${f.level.label} | ${f.lines} | ${f.internalEdges.length} | ${f.externalDeps.length} |`);
  }
  lines.push('');

  lines.push('## Zero-Importer Non-Test Files (Entry Points, Scripts & Potential Orphans)');
  lines.push('');
  for (const f of zeroImporters) {
    lines.push(`- \`${f.relPath}\` (${f.level.label}, ${f.lines} lines)`);
  }
  lines.push('');

  if (oversized.length > 0) {
    lines.push('## Oversized Files (>800 Lines — CL-SPEC-1 Axiom III Ratchet List)');
    lines.push('');
    lines.push('| File | Layer | Lines |');
    lines.push('| --- | --- | ---: |');
    for (const f of oversized) {
      lines.push(`| \`${f.relPath}\` | ${f.level.label} | ${f.lines.toLocaleString('en-US')} |`);
    }
    lines.push('');
  }

  if (unresolvedList.length > 0) {
    lines.push('## Unresolved Local Specifiers');
    lines.push('');
    for (const f of unresolvedList) {
      lines.push(`- \`${f.relPath}\`: ${f.unresolved.map((u) => `\`${u}\``).join(', ')}`);
    }
    lines.push('');
  }

  lines.push('## Complete File-by-File Inventory');
  lines.push('');
  lines.push('Legend: *(type)* = type-only import, *(dyn)* = dynamic `import()`, *(fx)* = side-effect import.');
  lines.push('');

  const fmtEdge = (target: string, kind: EdgeKind) => {
    if (kind === 'type') return `\`${target}\` *(type)*`;
    if (kind === 'dynamic') return `\`${target}\` *(dyn)*`;
    if (kind === 'side-effect') return `\`${target}\` *(fx)*`;
    return `\`${target}\``;
  };

  for (const f of files) {
    lines.push(`### \`${f.relPath}\``);
    lines.push(`- **Layer:** ${f.level.label} · **Lines:** ${f.lines} · **Fan-out:** ${f.internalEdges.length} · **Fan-in:** ${f.importedBy.length}`);
    if (f.internalEdges.length > 0) {
      lines.push(`- **Imports (internal):** ${f.internalEdges.map((e) => fmtEdge(e.target, e.kind)).join(', ')}`);
    } else {
      lines.push('- **Imports (internal):** *(none)*');
    }
    if (f.externalDeps.length > 0) {
      lines.push(`- **Imports (external):** ${f.externalDeps.map((d) => `\`${d}\``).join(', ')}`);
    }
    if (f.importedBy.length > 0) {
      lines.push(`- **Imported by:** ${f.importedBy.map((e) => fmtEdge(e.source, e.kind)).join(', ')}`);
    } else {
      lines.push('- **Imported by:** *(none)*');
    }
    lines.push('');
  }

  return lines.join('\n');
}

const data = buildGraph();
fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, renderMarkdown(data), 'utf8');

console.log(
  JSON.stringify(
    {
      outFile: toPosix(OUT_FILE),
      totalFiles: data.files.length,
      totalEdges: data.edges.length,
      runtimeCycles: data.runtimeCycles.length,
      allCycles: data.allCycles.length,
      layerViolations: data.layerViolations.length,
      runtimeViolations: data.layerViolations.filter((v) => v.kind !== 'type').length,
      unresolved: data.files.reduce((acc, f) => acc + f.unresolved.length, 0),
    },
    null,
    2
  )
);
