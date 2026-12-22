/**
 * Generates a complete import DAG inventory across the repository and writes
 * docs/IMPORT_DAG.md. Reports runtime vs. type-only edges, strongly connected
 * components (cycles), CL-SPEC-1 layer violations, fan-in/fan-out hotspots,
 * zero-importer files, and a per-file forward + reverse dependency listing.
 *
 * Usage:
 *   npx tsx scripts/generate-dag.ts           write the report
 *   npx tsx scripts/generate-dag.ts --check   fail if the committed report is out of date
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FILE_LINE_CEILING } from './check-standards.ts';
import {
  buildRepoGraph,
  isTestFile,
  type EdgeKind,
  type RepoGraph,
} from './dagShared.ts';

const OUT_FILE = 'docs/IMPORT_DAG.md';

export function renderMarkdown(data: RepoGraph): string {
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
    .filter((f) => f.lines > FILE_LINE_CEILING)
    .sort((a, b) => b.lines - a.lines);

  const lines: string[] = [];
  lines.push('# CivicLedger — Complete Import DAG Inventory');
  lines.push('');
  lines.push('Generated automatically by `npx tsx scripts/generate-dag.ts`.');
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
  lines.push(`| Files exceeding CL-SPEC-1 hard ceiling (>${FILE_LINE_CEILING} lines) | **${oversized.length}** |`);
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
    lines.push(`## Oversized Files (>${FILE_LINE_CEILING} Lines — CL-SPEC-1 Axiom III Ratchet List)`);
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

/** Throws when the committed report differs from the one this repository would produce. */
export function assertReportIsCurrent(root: string, report: string): void {
  const outPath = path.join(root, OUT_FILE);
  if (!fs.existsSync(outPath) || fs.readFileSync(outPath, 'utf8') !== report) {
    throw new Error(`${OUT_FILE} is out of date; run \`npx tsx scripts/generate-dag.ts\``);
  }
}

function runGenerateDagCli(): void {
  const root = process.cwd();
  const data = buildRepoGraph(root, { includeAssets: true });
  const report = renderMarkdown(data);
  if (process.argv.includes('--check')) {
    assertReportIsCurrent(root, report);
    console.log(`PASS: ${OUT_FILE} matches the ${data.files.length} source files.`);
    return;
  }
  fs.mkdirSync(path.dirname(path.join(root, OUT_FILE)), { recursive: true });
  fs.writeFileSync(path.join(root, OUT_FILE), report, 'utf8');
  console.log(
    `Wrote ${OUT_FILE}: ${data.files.length} files, ${data.edges.length} imports, ` +
      `${data.runtimeCycles.length} runtime cycles, ${data.layerViolations.length} layer violations.`
  );
}

const isDirectRun =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  try {
    runGenerateDagCli();
  } catch (err) {
    console.error(`[generate-dag] ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
