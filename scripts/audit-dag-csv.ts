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

function loadPriorReviewMetadata(): Map<string, { reviewed?: 'yes' | 'no'; notes?: string }> {
  const map = new Map<string, { reviewed?: 'yes' | 'no'; notes?: string }>();
  if (!fs.existsSync(OUT_CSV)) return map;
  const text = fs.readFileSync(OUT_CSV, 'utf8').trim();
  const rows = text.split('\n');
  if (rows.length < 2) return map;

  const parseCsvLine = (line: string): string[] => {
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
  };

  const headers = parseCsvLine(rows[0]);
  const fileIdx = headers.indexOf('file');
  const reviewedIdx = headers.indexOf('reviewed');
  const notesIdx = headers.indexOf('notes');
  if (fileIdx < 0) return map;

  for (let i = 1; i < rows.length; i++) {
    const cols = parseCsvLine(rows[i]);
    const file = cols[fileIdx];
    if (file) {
      const revRaw = reviewedIdx >= 0 ? cols[reviewedIdx] : '';
      map.set(file, {
        reviewed: revRaw === 'yes' ? 'yes' : 'no',
        notes: notesIdx >= 0 ? cols[notesIdx] : undefined,
      });
    }
  }
  return map;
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
  const prior = loadPriorReviewMetadata();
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

  const rows: FileMetrics[] = ordered.map((f, idx) => {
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

    // Status is strictly derived from automated checks; never overridden by hand.
    const status: FileMetrics['status'] = hasDefect
      ? 'needs_fix'
      : isTest
        ? 'compliant_test'
        : 'compliant';

    const priorEntry = prior.get(f.relPath);
    const updateEntry = updates.get(f.relPath);
    const reviewed: 'yes' | 'no' =
      updateEntry?.reviewed ?? priorEntry?.reviewed ?? 'no';
    const notes = updateEntry?.notes ?? priorEntry?.notes ?? '';

    return {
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
    };
  });

  const header = [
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
  ];

  const csvLines = [
    header.join(','),
    ...rows.map((r) =>
      [
        r.order,
        r.file,
        r.layer,
        r.lines,
        r.fanIn,
        r.fanOut,
        r.imports.join('; '),
        r.status,
        r.reviewed,
        r.axiomII.join('; '),
        r.axiomIII,
        r.silentCatches,
        r.rawCaches,
        r.castsOrAny.join('; '),
        r.layerViolations.join('; '),
        r.cycles.join('; '),
        r.notes,
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];

  fs.mkdirSync(path.dirname(OUT_CSV), { recursive: true });
  fs.writeFileSync(OUT_CSV, `${csvLines.join('\n')}\n`, 'utf8');

  const statusCounts = rows.reduce<Record<string, number>>((acc, r) => {
    acc[r.status] = (acc[r.status] ?? 0) + 1;
    return acc;
  }, {});
  const reviewedCount = rows.filter((r) => r.reviewed === 'yes').length;

  console.log(
    JSON.stringify(
      {
        outCsv: toPosix(ROOT, OUT_CSV),
        totalFiles: rows.length,
        reviewedCount,
        unreviewedCount: rows.length - reviewedCount,
        statusCounts,
        needsFixCount: rows.filter((r) => r.status === 'needs_fix').length,
      },
      null,
      2
    )
  );
}

runAuditCsv();
