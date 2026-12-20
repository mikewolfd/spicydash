/**
 * Produces a bottom-up topological CSV compliance inventory against CL-SPEC-1:
 *   docs/DAG_COMPLIANCE_INVENTORY.csv
 *
 * All compliance statuses are strictly derived from live automated checks
 * shared with scripts/check-standards.ts — never typed in by hand. Any file
 * exceeding the 800-line ceiling is marked `needs_fix`.
 *
 * Usage:
 *   npx tsx scripts/audit-dag-csv.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { escapeCsvCell } from '../src/utils/civicPrimitives.ts';
import {
  buildRepoGraph,
  isTestFile,
  toPosix,
} from './dagShared.ts';
import {
  findAnyOrTsIgnore,
  findDuplicateTopLevelFunctions,
  findHardcodedCatalogUrls,
  findModuleLevelMapCaches,
  findRawFetchCalls,
  findSilentCatchFallbacks,
  findTestOnlyModules,
  findUncommentedEmptyCatches,
} from './standardsScanners.ts';

interface FileMetrics {
  order: number;
  file: string;
  layer: string;
  layerRank: number;
  lines: number;
  fanIn: number;
  fanOut: number;
  imports: string[];
  status: 'compliant' | 'compliant_test' | 'needs_fix';
  reviewed: 'yes' | 'no';
  axiomII: string[];
  axiomIII: string;
  silentCatches: number;
  rawCaches: number;
  castsOrAny: string[];
  layerViolations: string[];
  cycles: string[];
  notes: string;
}

const ROOT = process.cwd();
const OUT_CSV = path.join(ROOT, 'docs', 'DAG_COMPLIANCE_INVENTORY.csv');

interface ExistingCsvData {
  header: string[];
  rowsByFile: Map<string, Record<string, string>>;
  orderedFiles: string[];
}

const DEFAULT_HEADER = [
  'order',
  'file',
  'layer',
  'lines',
  'fan_in',
  'fan_out',
  'imports',
  'status',
  'reviewed',
  'axiom_ii_issues',
  'axiom_iii_oversized',
  'axiom_iv_silent_catches',
  'axiom_v_raw_caches',
  'axiom_vii_casts_or_any',
  'layer_violations',
  'cycles',
  'notes',
  'visual_status',
  'visual_reviewed',
  'visual_notes',
  'ux_status',
  'ux_reviewed',
  'ux_notes',
];

function parseCsvLine(line: string): string[] {
  const cols: string[] = [];
  let cur = '';
  let inQ = false;
  for (let j = 0; j < line.length; j++) {
    const ch = line[j];
    if (ch === '"' && inQ && line[j + 1] === '"') {
      cur += '"';
      j += 1;
    } else if (ch === '"') {
      inQ = !inQ;
    } else if (ch === ',' && !inQ) {
      cols.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  cols.push(cur);
  return cols;
}

function loadExistingCsv(): ExistingCsvData {
  const rowsByFile = new Map<string, Record<string, string>>();
  const orderedFiles: string[] = [];
  if (!fs.existsSync(OUT_CSV)) {
    return { header: DEFAULT_HEADER, rowsByFile, orderedFiles };
  }
  const lines = fs
    .readFileSync(OUT_CSV, 'utf8')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  if (lines.length === 0) {
    return { header: DEFAULT_HEADER, rowsByFile, orderedFiles };
  }
  const header = parseCsvLine(lines[0]);
  const fileIdx = header.indexOf('file');
  if (fileIdx < 0) {
    throw new Error('Existing DAG_COMPLIANCE_INVENTORY.csv is missing the "file" header column.');
  }
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    if (cols.length !== header.length) {
      throw new Error(
        `Refusing to update CSV: existing line ${i + 1} has ${cols.length} fields (expected ${header.length}). Fix malformed rows first.`
      );
    }
    const file = cols[fileIdx]?.trim();
    if (!file) continue;
    const rec: Record<string, string> = {};
    header.forEach((h, idx) => {
      rec[h] = cols[idx] ?? '';
    });
    rowsByFile.set(file, rec);
    orderedFiles.push(file);
  }
  return { header, rowsByFile, orderedFiles };
}

function loadReviewMetadataUpdates(): Map<string, { reviewed?: 'yes' | 'no'; notes?: string }> {
  const map = new Map<string, { reviewed?: 'yes' | 'no'; notes?: string }>();
  const argIdx = process.argv.indexOf('--apply-reviews');
  if (argIdx < 0 || !process.argv[argIdx + 1]) return map;
  const jsonPath = path.resolve(ROOT, process.argv[argIdx + 1]);
  if (!fs.existsSync(jsonPath)) return map;
  const parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf8')) as Record<
    string,
    { reviewed?: 'yes' | 'no'; notes?: string }
  >;
  for (const [k, v] of Object.entries(parsed)) {
    map.set(k, { reviewed: v.reviewed, notes: v.notes });
  }
  return map;
}

function runAuditCsv(): void {
  const graph = buildRepoGraph(ROOT, { includeAssets: true });
  const existing = loadExistingCsv();
  const updates = loadReviewMetadataUpdates();

  const cycleMap = new Map<string, string[]>();
  for (const c of graph.runtimeCycles) {
    for (const n of c) cycleMap.set(n, [...(cycleMap.get(n) ?? []), `runtime-scc(${c.length})`]);
  }
  for (const c of graph.allCycles) {
    if (graph.runtimeCycles.some((r) => r.join('|') === c.join('|'))) continue;
    for (const n of c) cycleMap.set(n, [...(cycleMap.get(n) ?? []), `type-scc(${c.length})`]);
  }

  const layerViolationsByFile = new Map<string, string[]>();
  for (const v of graph.layerViolations) {
    const list = layerViolationsByFile.get(v.from) ?? [];
    list.push(`${v.kind}:${v.to}(${v.toLayer})`);
    layerViolationsByFile.set(v.from, list);
  }

  const dupFnsByFile = new Map<string, string[]>();
  for (const v of findDuplicateTopLevelFunctions(graph.files)) {
    const list = dupFnsByFile.get(v.file) ?? [];
    list.push(v.detail);
    dupFnsByFile.set(v.file, list);
  }

  const testOnlyByFile = new Map<string, string>();
  for (const v of findTestOnlyModules(graph)) {
    testOnlyByFile.set(v.file, v.detail);
  }

  const ordered = [...graph.files].sort((a, b) => {
    if (a.level.rank !== b.level.rank) return a.level.rank - b.level.rank;
    const at = isTestFile(a.relPath) ? 1 : 0;
    const bt = isTestFile(b.relPath) ? 1 : 0;
    if (at !== bt) return at - bt;
    return a.relPath.localeCompare(b.relPath);
  });

  const metricsByFile = new Map<string, FileMetrics>();
  ordered.forEach((f, idx) => {
    const isTest = isTestFile(f.relPath);
    const hardcodedUrls = findHardcodedCatalogUrls(f.relPath, f.content);
    const rawFetches = findRawFetchCalls(f.relPath, f.content);
    const dupFns = dupFnsByFile.get(f.relPath) ?? [];
    const testOnlyNote = testOnlyByFile.get(f.relPath);

    const axiomII: string[] = [
      ...hardcodedUrls.map((v) => `hardcoded-url:L${v.line ?? 0}`),
      ...rawFetches.map((v) => `raw-fetch:L${v.line ?? 0}`),
      ...dupFns.map((d) => `dup-fn(${d.split('"')[1] ?? 'fn'})`),
      ...(testOnlyNote ? ['test-only-module'] : []),
    ];

    const isOversized = !isTest && f.lines > 800;
    const axiomIII = isTest
      ? 'ok'
      : isOversized
        ? 'needs_fix(>800)'
        : f.lines > 500
          ? 'warn(>500)'
          : 'ok';

    const emptyCatches = isTest ? [] : findUncommentedEmptyCatches(f.relPath, f.content);
    const silentDotCatches = isTest ? [] : findSilentCatchFallbacks(f.relPath, f.content);
    const silentCatches = emptyCatches.length + silentDotCatches.length;

    const rawCaches = findModuleLevelMapCaches(f.relPath, f.content).length;
    const anyOrSuppress = findAnyOrTsIgnore(f.relPath, f.content);
    const castsOrAny = anyOrSuppress.map((v) => `${v.detail}@L${v.line ?? 0}`);
    const layerViolations = layerViolationsByFile.get(f.relPath) ?? [];
    const cycles = cycleMap.get(f.relPath) ?? [];

    const hasDefect =
      isOversized ||
      axiomII.length > 0 ||
      silentCatches > 0 ||
      rawCaches > 0 ||
      castsOrAny.length > 0 ||
      layerViolations.length > 0 ||
      cycles.length > 0;

    const status: FileMetrics['status'] = hasDefect
      ? 'needs_fix'
      : isTest
        ? 'compliant_test'
        : 'compliant';

    const priorRec = existing.rowsByFile.get(f.relPath);
    const updateEntry = updates.get(f.relPath);
    const reviewed: 'yes' | 'no' =
      updateEntry?.reviewed ?? (priorRec?.reviewed === 'yes' ? 'yes' : 'no');
    const notes = updateEntry?.notes ?? priorRec?.notes ?? '';

    metricsByFile.set(f.relPath, {
      order: idx + 1,
      file: f.relPath,
      layer: f.level.label,
      layerRank: f.level.rank,
      lines: f.lines,
      fanIn: f.importedBy.length,
      fanOut: f.internalEdges.length,
      imports: f.internalEdges.map(
        (e) =>
          `${e.target}${e.kind === 'type' ? '[type]' : e.kind === 'dynamic' ? '[dyn]' : ''}`
      ),
      status,
      reviewed,
      axiomII,
      axiomIII,
      silentCatches,
      rawCaches,
      castsOrAny,
      layerViolations,
      cycles,
      notes,
    });
  });

  // Add-or-update only: preserve every existing row order & review/visual columns, append new files.
  const mergedRecords: Record<string, string>[] = [];
  const seen = new Set<string>();
  let maxOrder = 0;

  for (const file of existing.orderedFiles) {
    const prev = existing.rowsByFile.get(file);
    if (!prev) continue;
    seen.add(file);
    const numOrder = Number.parseInt(prev.order ?? '', 10);
    if (Number.isFinite(numOrder) && numOrder > maxOrder) maxOrder = numOrder;
    const live = metricsByFile.get(file);
    if (!live) {
      // Never silently delete historical review rows
      mergedRecords.push(prev);
      continue;
    }
    mergedRecords.push({
      ...prev,
      layer: live.layer,
      lines: String(live.lines),
      fan_in: String(live.fanIn),
      fan_out: String(live.fanOut),
      imports: live.imports.join('; '),
      status: live.status,
      reviewed: live.reviewed,
      axiom_ii_issues: live.axiomII.join('; '),
      axiom_iii_oversized: live.axiomIII,
      axiom_iv_silent_catches: String(live.silentCatches),
      axiom_v_raw_caches: String(live.rawCaches),
      axiom_vii_casts_or_any: live.castsOrAny.join('; '),
      layer_violations: live.layerViolations.join('; '),
      cycles: live.cycles.join('; '),
      notes: live.notes,
    });
  }

  for (const f of ordered) {
    if (seen.has(f.relPath)) continue;
    const live = metricsByFile.get(f.relPath);
    if (!live) continue;
    maxOrder += 1;
    mergedRecords.push({
      order: String(maxOrder),
      file: live.file,
      layer: live.layer,
      lines: String(live.lines),
      fan_in: String(live.fanIn),
      fan_out: String(live.fanOut),
      imports: live.imports.join('; '),
      status: live.status,
      reviewed: live.reviewed,
      axiom_ii_issues: live.axiomII.join('; '),
      axiom_iii_oversized: live.axiomIII,
      axiom_iv_silent_catches: String(live.silentCatches),
      axiom_v_raw_caches: String(live.rawCaches),
      axiom_vii_casts_or_any: live.castsOrAny.join('; '),
      layer_violations: live.layerViolations.join('; '),
      cycles: live.cycles.join('; '),
      notes: live.notes,
      visual_status: 'not_applicable',
      visual_reviewed: 'no',
      visual_notes: '',
      ux_status: 'needs_fix',
      ux_reviewed: 'no',
      ux_notes: '',
    });
  }

  if (mergedRecords.length < existing.orderedFiles.length) {
    throw new Error(
      `Safety abort: merged row count (${mergedRecords.length}) is smaller than existing (${existing.orderedFiles.length}).`
    );
  }

  const header = existing.header;
  const csvLines = [
    header.map(escapeCsvCell).join(','),
    ...mergedRecords.map((rec) =>
      header.map((col) => escapeCsvCell(rec[col] ?? '')).join(',')
    ),
  ];

  // Verify every emitted line parses back to the exact header column count before writing
  for (let i = 1; i < csvLines.length; i++) {
    const parsedLen = parseCsvLine(csvLines[i]).length;
    if (parsedLen !== header.length) {
      throw new Error(
        `Safety abort: output CSV line ${i + 1} has ${parsedLen} fields (expected ${header.length}).`
      );
    }
  }

  const nonEmptyLines = csvLines.filter((line) => line.trim().length > 0);
  const output = `${nonEmptyLines.join('\n')}\n`;
  if (output.endsWith('\n\n')) {
    throw new Error('Safety abort: output CSV ends with a blank line.');
  }
  fs.mkdirSync(path.dirname(OUT_CSV), { recursive: true });
  fs.writeFileSync(OUT_CSV, output, 'utf8');

  const statusCounts = mergedRecords.reduce<Record<string, number>>((acc, r) => {
    const st = r.status || 'unknown';
    acc[st] = (acc[st] ?? 0) + 1;
    return acc;
  }, {});
  const reviewedCount = mergedRecords.filter((r) => r.reviewed === 'yes').length;

  console.log(
    JSON.stringify(
      {
        outCsv: toPosix(ROOT, OUT_CSV),
        previousRows: existing.orderedFiles.length,
        totalFiles: mergedRecords.length,
        reviewedCount,
        unreviewedCount: mergedRecords.length - reviewedCount,
        statusCounts,
        needsFixCount: mergedRecords.filter((r) => r.status === 'needs_fix').length,
      },
      null,
      2
    )
  );
}

runAuditCsv();
