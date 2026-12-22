/**
 * Writes docs/DAG_COMPLIANCE_INVENTORY.csv: one row per source file with the facts
 * the automated checks can measure, plus the reviews people recorded.
 *
 * Measured columns come from the same scanners as scripts/check-standards.ts. A
 * recorded review is kept only while the file still has the text that was reviewed;
 * after any edit it goes back to "no" / "not_reviewed".
 *
 * Usage:
 *   npx tsx scripts/audit-dag-csv.ts                           rewrite the CSV
 *   npx tsx scripts/audit-dag-csv.ts --check                   fail if the CSV is out of date
 *   npx tsx scripts/audit-dag-csv.ts --apply-reviews f.json    record reviews, then rewrite
 *
 * f.json is a list of reviews:
 *   [{ "file": "src/App.tsx", "kind": "ux", "reviewer": "Name", "sha256": "<sha256sum of
 *      the file you read>", "status": "pass", "notes": "What was checked and found" }]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { escapeCsvCell } from '../src/utils/civicPrimitives.ts';
import { FILE_LINE_CEILING } from './check-standards.ts';
import { buildRepoGraph, isTestFile, type ParsedFile, type RepoGraph } from './dagShared.ts';
import {
  contentHash,
  hasCurrentReview,
  INVENTORY_FILE,
  loadInventoryRows,
  REVIEW_COLUMNS,
  REVIEW_KINDS,
  REVIEW_STATUSES,
  type InventoryRow,
  type ReviewKind,
} from './reviewInventory.ts';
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

const HEADER = [
  'order', 'file', 'layer', 'lines', 'fan_in', 'fan_out', 'imports', 'status',
  'axiom_ii_issues', 'axiom_iii_oversized', 'axiom_iv_silent_catches', 'axiom_v_raw_caches',
  'axiom_vii_casts_or_any', 'layer_violations', 'cycles',
  ...REVIEW_KINDS.flatMap((kind) => {
    const c = REVIEW_COLUMNS[kind];
    return [...(c.status ? [c.status] : []), c.reviewed, c.reviewedBy, c.reviewedHash, c.notes];
  }),
];

export interface ReviewRecord {
  file: string;
  kind: ReviewKind;
  reviewer: string;
  sha256: string;
  status?: string;
  notes: string;
}

/** Reads recorded reviews; a wrong path, kind, reviewer or file version stops the run. */
export function readReviewRecords(jsonPath: string, graph: RepoGraph): ReviewRecord[] {
  if (!fs.existsSync(jsonPath)) throw new Error(`--apply-reviews file not found: ${jsonPath}`);
  const parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf8')) as unknown;
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error(`--apply-reviews file must hold a non-empty list of reviews: ${jsonPath}`);
  }
  return parsed.map((item: Partial<ReviewRecord>, i) => {
    const where = `Review ${i + 1} (${item.file ?? 'no file'})`;
    const { file, kind, reviewer, sha256, status, notes } = item;
    const source = file ? graph.byPath.get(file) : undefined;
    if (!file || !source) throw new Error(`${where}: not a source file in this repository`);
    if (!kind || !REVIEW_KINDS.includes(kind)) throw new Error(`${where}: kind must be one of ${REVIEW_KINDS.join(', ')}`);
    if (!reviewer?.trim() || !notes?.trim()) throw new Error(`${where}: reviewer and notes are required`);
    const current = contentHash(source.content);
    if (!sha256?.startsWith(current)) throw new Error(`${where}: reviewed text (${sha256 ?? 'no sha256'}) is not the current file (${current})`);
    if (REVIEW_COLUMNS[kind].status && (!status || !REVIEW_STATUSES.has(status) || status === 'not_reviewed')) {
      throw new Error(`${where}: status must be pass, needs_fix or not_applicable`);
    }
    return { file, kind, reviewer: reviewer.trim(), sha256: current, status, notes: notes.trim() };
  });
}

function groupDetails(items: Array<{ file: string; detail: string }>): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const { file, detail } of items) out.set(file, [...(out.get(file) ?? []), detail]);
  return out;
}

function describeCycles(graph: RepoGraph): Map<string, string[]> {
  const runtime = new Set(graph.runtimeCycles.map((c) => c.join('|')));
  return groupDetails([
    ...graph.runtimeCycles.flatMap((c) => c.map((file) => ({ file, detail: `runtime-scc(${c.length})` }))),
    ...graph.allCycles
      .filter((c) => !runtime.has(c.join('|')))
      .flatMap((c) => c.map((file) => ({ file, detail: `type-scc(${c.length})` }))),
  ]);
}

interface RepoWideFacts {
  layer: Map<string, string[]>;
  cycles: Map<string, string[]>;
  duplicates: Map<string, string[]>;
  unused: Map<string, string[]>;
}

function measuredColumns(f: ParsedFile, facts: RepoWideFacts): InventoryRow {
  const isTest = isTestFile(f.relPath);
  const issues = [
    ...findHardcodedCatalogUrls(f.relPath, f.content).map((v) => `hardcoded-url:L${v.line ?? 0}`),
    ...findRawFetchCalls(f.relPath, f.content).map((v) => `raw-fetch:L${v.line ?? 0}`),
    ...(facts.duplicates.get(f.relPath) ?? []).map((d) => `dup-fn(${d.split('"')[1] ?? 'fn'})`),
    ...(facts.unused.get(f.relPath) ?? []).map(() => 'unused-module'),
  ];
  const isOversized = !isTest && f.lines > FILE_LINE_CEILING;
  const silentCatches = isTest
    ? 0
    : findUncommentedEmptyCatches(f.relPath, f.content).length + findSilentCatchFallbacks(f.relPath, f.content).length;
  const rawCaches = findModuleLevelMapCaches(f.relPath, f.content).length;
  const casts = findAnyOrTsIgnore(f.relPath, f.content).map((v) => `${v.detail}@L${v.line ?? 0}`);
  const layer = facts.layer.get(f.relPath) ?? [];
  const cycles = facts.cycles.get(f.relPath) ?? [];
  const hasDefect =
    isOversized || silentCatches + rawCaches > 0 || [issues, casts, layer, cycles].some((list) => list.length > 0);
  return {
    file: f.relPath,
    layer: f.level.label,
    lines: String(f.lines),
    fan_in: String(f.importedBy.length),
    fan_out: String(f.internalEdges.length),
    imports: f.internalEdges
      .map((e) => `${e.target}${e.kind === 'type' ? '[type]' : e.kind === 'dynamic' ? '[dyn]' : ''}`)
      .join('; '),
    status: hasDefect ? 'needs_fix' : isTest ? 'compliant_test' : 'compliant',
    axiom_ii_issues: issues.join('; '),
    axiom_iii_oversized: isOversized ? `needs_fix(>${FILE_LINE_CEILING})` : !isTest && f.lines > 500 ? 'warn(>500)' : 'ok',
    axiom_iv_silent_catches: String(silentCatches),
    axiom_v_raw_caches: String(rawCaches),
    axiom_vii_casts_or_any: casts.join('; '),
    layer_violations: layer.join('; '),
    cycles: cycles.join('; '),
  };
}

function reviewColumns(
  f: ParsedFile,
  prior: InventoryRow | undefined,
  records: ReviewRecord[]
): InventoryRow {
  const hash = contentHash(f.content);
  const out: InventoryRow = {};
  for (const kind of REVIEW_KINDS) {
    const cols = REVIEW_COLUMNS[kind];
    const record = records.filter((r) => r.file === f.relPath && r.kind === kind).at(-1);
    const isCurrent = !!prior && hasCurrentReview(prior, kind, hash);
    out[cols.reviewed] = record || isCurrent ? 'yes' : 'no';
    out[cols.reviewedBy] = record?.reviewer ?? (isCurrent ? prior[cols.reviewedBy] : '');
    out[cols.reviewedHash] = record?.sha256 ?? (isCurrent ? prior[cols.reviewedHash] : '');
    // An outdated note may still help the next reviewer, so the text stays.
    out[cols.notes] = record?.notes ?? prior?.[cols.notes] ?? '';
    if (cols.status) out[cols.status] = record?.status ?? (isCurrent ? prior[cols.status] : 'not_reviewed');
  }
  return out;
}

/** The full CSV text for the repository as it is now. */
export function renderInventory(graph: RepoGraph, priorRows: InventoryRow[], records: ReviewRecord[]): string {
  const prior = new Map(priorRows.map((r) => [r.file, r]));
  const facts: RepoWideFacts = {
    layer: groupDetails(graph.layerViolations.map((v) => ({ file: v.from, detail: `${v.kind}:${v.to}(${v.toLayer})` }))),
    cycles: describeCycles(graph),
    duplicates: groupDetails(findDuplicateTopLevelFunctions(graph.files)),
    unused: groupDetails(findTestOnlyModules(graph)),
  };
  const ordered = [...graph.files].sort(
    (a, b) =>
      a.level.rank - b.level.rank ||
      Number(isTestFile(a.relPath)) - Number(isTestFile(b.relPath)) ||
      a.relPath.localeCompare(b.relPath)
  );
  const lines = ordered.map((f, i) => {
    const row: InventoryRow = {
      order: String(i + 1),
      ...measuredColumns(f, facts),
      ...reviewColumns(f, prior.get(f.relPath), records),
    };
    return HEADER.map((col) => escapeCsvCell(row[col] ?? '')).join(',');
  });
  return `${[HEADER.join(','), ...lines].join('\n')}\n`;
}

function runAuditCsvCli(): void {
  const root = process.cwd();
  const csvPath = path.join(root, INVENTORY_FILE);
  const graph = buildRepoGraph(root, { includeAssets: true });
  const applyIdx = process.argv.indexOf('--apply-reviews');
  const jsonArg = applyIdx >= 0 ? process.argv[applyIdx + 1] : undefined;
  if (applyIdx >= 0 && !jsonArg) throw new Error('--apply-reviews needs the path of a JSON file');
  const records = jsonArg ? readReviewRecords(path.resolve(root, jsonArg), graph) : [];
  const { rows } = loadInventoryRows(csvPath);
  const output = renderInventory(graph, rows, records);

  if (process.argv.includes('--check')) {
    if (!fs.existsSync(csvPath) || fs.readFileSync(csvPath, 'utf8') !== output) {
      throw new Error(`${INVENTORY_FILE} is out of date; run \`npx tsx scripts/audit-dag-csv.ts\``);
    }
    console.log(`PASS: ${INVENTORY_FILE} matches the ${graph.files.length} source files.`);
    return;
  }

  fs.writeFileSync(csvPath, output, 'utf8');
  const current = new Set(graph.files.map((f) => f.relPath));
  const dropped = rows.map((r) => r.file).filter((file) => !current.has(file));
  const written = loadInventoryRows(csvPath).rows;
  console.log(`Wrote ${INVENTORY_FILE}: ${written.length} files, ${rows.length} rows before.`);
  if (dropped.length > 0) console.log(`Removed rows for deleted files: ${dropped.join(', ')}`);
  for (const kind of REVIEW_KINDS) {
    const count = written.filter((r) => r[REVIEW_COLUMNS[kind].reviewed] === 'yes').length;
    console.log(`  ${kind} review on the current text: ${count} of ${written.length}`);
  }
  console.log(`  Automated checks need a fix: ${written.filter((r) => r.status === 'needs_fix').length}`);
}

const isDirectRun =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  try {
    runAuditCsvCli();
  } catch (err) {
    console.error(`[audit-dag-csv] ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
