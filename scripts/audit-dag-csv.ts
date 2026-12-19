/**
 * Produces a bottom-up topological CSV compliance inventory against CL-SPEC-1:
 *   docs/DAG_COMPLIANCE_INVENTORY.csv
 *
 * Usage:
 *   npx tsx scripts/audit-dag-csv.ts
 *   npx tsx scripts/audit-dag-csv.ts --summary
 */
import fs from 'node:fs';
import path from 'node:path';

type EdgeKind = 'value' | 'type' | 'dynamic' | 'side-effect';

interface FileMetrics {
  order: number;
  file: string;
  layer: string;
  layerRank: number;
  lines: number;
  fanIn: number;
  fanOut: number;
  imports: string[];
  status: string;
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

function walkSourceFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkSourceFiles(full, out);
    else if (
      entry.isFile() &&
      SOURCE_EXTS.includes(path.extname(entry.name)) &&
      !entry.name.endsWith('.d.ts')
    ) {
      out.push(full);
    }
  }
  return out;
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

function toPosix(abs: string): string {
  return path.relative(ROOT, abs).split(path.sep).join('/');
}

function classifyLayer(relPath: string): { rank: number; label: string } {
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

function isTestFile(relPath: string): boolean {
  return /\.test\.[tj]sx?$/.test(relPath);
}

function stripComments(code: string): string {
  let out = '';
  let i = 0;
  while (i < code.length) {
    const ch = code[i];
    const next = code[i + 1];
    if (ch === "'" || ch === '"' || ch === '`') {
      const q = ch;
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
        if (c === q) {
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
  const before = clause.slice(0, braceMatch.index ?? 0).replace(/,/g, '').trim();
  if (before.length > 0) return false;
  const items = braceMatch[1]
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return items.length > 0 && items.every((item) => /^type\s+/.test(item));
}

function extractImports(code: string): Array<{ spec: string; kind: EdgeKind }> {
  const cleaned = stripComments(code);
  const found: Array<{ spec: string; kind: EdgeKind }> = [];
  const fromRe = /(?:^|[\n;])[ \t]*(import|export)\s+(type\s+)?([\s\S]*?)\bfrom\s*(['"])([^'"]+)\4/g;
  for (const m of cleaned.matchAll(fromRe)) {
    const clause = m[3] ?? '';
    if (/[;{}]/.test(clause.replace(/\{[\s\S]*?\}/g, ''))) continue;
    found.push({ spec: m[5], kind: m[2] || isAllTypeNamedClause(clause) ? 'type' : 'value' });
  }
  const fxRe = /(?:^|[\n;])[ \t]*import\s*(['"])([^'"]+)\1/g;
  for (const m of cleaned.matchAll(fxRe)) found.push({ spec: m[2], kind: 'side-effect' });
  const dynRe = /\bimport\s*\(\s*(['"])([^'"]+)\1\s*\)/g;
  for (const m of cleaned.matchAll(dynRe)) {
    if (m[2] !== '...') found.push({ spec: m[2], kind: 'dynamic' });
  }
  return found;
}

function resolveSpec(fromAbs: string, spec: string): string | null {
  if (!spec.startsWith('.') && !spec.startsWith('@/')) return null;
  const base = spec.startsWith('@/')
    ? path.join(ROOT, spec.slice(2))
    : path.resolve(path.dirname(fromAbs), spec);
  const candidates = [
    base,
    ...SOURCE_EXTS.map((e) => `${base}${e}`),
    ...SOURCE_EXTS.map((e) => path.join(base, `index${e}`)),
  ];
  if (base.endsWith('.js')) {
    const stem = base.slice(0, -3);
    candidates.push(`${stem}.ts`, `${stem}.tsx`);
  }
  for (const c of candidates) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return toPosix(c);
  }
  return null;
}

function findSccs(nodes: string[], adj: Map<string, string[]>): string[][] {
  let idx = 0;
  const indices = new Map<string, number>();
  const low = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const sccs: string[][] = [];

  function visit(v: string): void {
    indices.set(v, idx);
    low.set(v, idx);
    idx += 1;
    stack.push(v);
    onStack.add(v);
    for (const w of adj.get(v) ?? []) {
      if (!indices.has(w)) {
        visit(w);
        low.set(v, Math.min(low.get(v)!, low.get(w)!));
      } else if (onStack.has(w)) {
        low.set(v, Math.min(low.get(v)!, indices.get(w)!));
      }
    }
    if (low.get(v) === indices.get(v)) {
      const comp: string[] = [];
      while (true) {
        const w = stack.pop()!;
        onStack.delete(w);
        comp.push(w);
        if (w === v) break;
      }
      if (comp.length > 1 || (adj.get(v) ?? []).includes(v)) sccs.push(comp.sort());
    }
  }

  for (const n of nodes) if (!indices.has(n)) visit(n);
  return sccs;
}

function checkAxiomII(relPath: string, code: string): string[] {
  if (isTestFile(relPath) || relPath.startsWith('scripts/')) return [];
  const issues: string[] = [];
  const cleaned = stripComments(code);
  if (relPath !== 'src/config/catalogUrls.ts') {
    if (/https:\/\/data\.spicygov\.ai\/ddk-catalogs\/(?:spicy-regs|federation|refspec|spicyentities)\/current\.json/.test(cleaned)) {
      issues.push('hardcoded-ddk-pointer-url');
    }
    if (/https:\/\/ddk\.spicygov\.ai\/api\/catalogs\//.test(cleaned)) {
      issues.push('hardcoded-ddk-catalog-url');
    }
  }
  if (relPath !== 'src/utils/civicPrimitives.ts') {
    if (/\bfunction\s+(?:str|s|num|n)\s*\(/.test(cleaned)) issues.push('local-coercion-fn');
    if (/\bfunction\s+clip\s*\(/.test(cleaned)) issues.push('local-clip-fn');
    if (/\bfunction\s+formatOrdinal\s*\(/.test(cleaned)) issues.push('local-formatOrdinal-fn');
    if (/hr:\s*'H\.R\.',\s*s:\s*'S\.'/.test(cleaned)) issues.push('inline-bill-type-map');
  }
  return issues;
}

function countSilentCatches(relPath: string, code: string): number {
  if (isTestFile(relPath) || relPath.startsWith('scripts/')) return 0;
  // Count .catch(() => ...) and empty/unlogged catch blocks lacking CL-DEBT tag
  let count = 0;
  const lines = code.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const prev = lines[i - 1] ?? '';
    const hasDebtTag = /CL-DEBT/.test(line) || /CL-DEBT/.test(prev);
    if (hasDebtTag) continue;
    if (/\.catch\s*\(\s*\(\s*\)\s*=>\s*(?:\{\s*\}|\[\]|\{\}|null|undefined|false|0|''|"")\s*\)/.test(line)) {
      count += 1;
    } else if (/\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/.test(line)) {
      count += 1;
    }
  }
  return count;
}

function countRawCaches(relPath: string, code: string): number {
  if (relPath === 'src/server/ttlCache.ts' || isTestFile(relPath) || relPath.startsWith('scripts/')) {
    return 0;
  }
  const cleaned = stripComments(code);
  const mapCaches = (cleaned.match(/\b(?:const|let)\s+[A-Za-z0-9_]*[Cc][Aa][Cc][Hh][Ee][A-Za-z0-9_]*\s*=\s*new\s+Map\b/g) ?? []).length;
  const inFlights = (cleaned.match(/\blet\s+[A-Za-z0-9_]*[Ii]n[Ff]light[A-Za-z0-9_]*\s*(?::[^=]+)?=\s*(?:null|undefined)\b/g) ?? []).length;
  return mapCaches + inFlights;
}

function checkCastsOrAny(relPath: string, code: string): string[] {
  if (relPath.startsWith('scripts/')) return [];
  const issues: string[] = [];
  const cleaned = stripComments(code);
  const anyMatches = (cleaned.match(/(?::\s*any\b|\bas\s+any\b|<any>)/g) ?? []).length;
  if (anyMatches > 0) issues.push(`any:${anyMatches}`);
  const tsIgnore = (code.match(/@ts-(?:ignore|expect-error)/g) ?? []).length;
  if (tsIgnore > 0) issues.push(`ts-suppress:${tsIgnore}`);
  const unknownCast = (cleaned.match(/\bas\s+unknown\s+as\b/g) ?? []).length;
  if (unknownCast > 0) issues.push(`as-unknown-as:${unknownCast}`);
  return issues;
}

function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// Preserve existing reviewed/notes/status overrides from prior CSV if present (by header name)
function loadPriorNotes(): Map<string, { status?: string; reviewed?: 'yes' | 'no'; notes?: string }> {
  const map = new Map<string, { status?: string; reviewed?: 'yes' | 'no'; notes?: string }>();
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
  const statusIdx = headers.indexOf('status');
  const reviewedIdx = headers.indexOf('reviewed');
  const notesIdx = headers.indexOf('notes');
  if (fileIdx < 0) return map;

  for (let i = 1; i < rows.length; i++) {
    const cols = parseCsvLine(rows[i]);
    const file = cols[fileIdx];
    if (file) {
      const revRaw = reviewedIdx >= 0 ? cols[reviewedIdx] : '';
      map.set(file, {
        status: statusIdx >= 0 ? cols[statusIdx] : undefined,
        reviewed: revRaw === 'yes' ? 'yes' : 'no',
        notes: notesIdx >= 0 ? cols[notesIdx] : undefined,
      });
    }
  }
  return map;
}

function loadReviewUpdates(): Map<string, { reviewed?: 'yes' | 'no'; status?: string; notes?: string }> {
  const map = new Map<string, { reviewed?: 'yes' | 'no'; status?: string; notes?: string }>();
  const argIdx = process.argv.indexOf('--apply-reviews');
  if (argIdx < 0 || !process.argv[argIdx + 1]) return map;
  const jsonPath = path.resolve(ROOT, process.argv[argIdx + 1]);
  if (!fs.existsSync(jsonPath)) return map;
  const parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf8')) as Record<
    string,
    { reviewed?: 'yes' | 'no'; status?: string; notes?: string }
  >;
  for (const [k, v] of Object.entries(parsed)) {
    map.set(k, v);
  }
  return map;
}

function run(): void {
  const absFiles = collectFiles();
  const fileSet = new Set(absFiles.map(toPosix));
  const prior = loadPriorNotes();
  const updates = loadReviewUpdates();

  const rawData = new Map<
    string,
    {
      relPath: string;
      content: string;
      lines: number;
      layer: { rank: number; label: string };
      edges: Array<{ target: string; kind: EdgeKind }>;
      importedBy: string[];
    }
  >();

  for (const abs of absFiles) {
    const relPath = toPosix(abs);
    const content = fs.readFileSync(abs, 'utf8');
    const lines = content.split('\n').length;
    const edgeMap = new Map<string, EdgeKind>();
    for (const imp of extractImports(content)) {
      const target = resolveSpec(abs, imp.spec);
      if (target && fileSet.has(target)) {
        const cur = edgeMap.get(target);
        if (!cur || (cur === 'type' && imp.kind !== 'type')) {
          edgeMap.set(target, imp.kind);
        }
      }
    }
    rawData.set(relPath, {
      relPath,
      content,
      lines,
      layer: classifyLayer(relPath),
      edges: Array.from(edgeMap.entries())
        .map(([target, kind]) => ({ target, kind }))
        .sort((a, b) => a.target.localeCompare(b.target)),
      importedBy: [],
    });
  }

  for (const f of rawData.values()) {
    for (const e of f.edges) {
      rawData.get(e.target)?.importedBy.push(f.relPath);
    }
  }

  const nodes = Array.from(rawData.keys()).sort();
  const rtAdj = new Map<string, string[]>();
  const allAdj = new Map<string, string[]>();
  for (const n of nodes) {
    rtAdj.set(n, []);
    allAdj.set(n, []);
  }
  for (const f of rawData.values()) {
    for (const e of f.edges) {
      allAdj.get(f.relPath)!.push(e.target);
      if (e.kind !== 'type') rtAdj.get(f.relPath)!.push(e.target);
    }
  }

  const rtCycles = findSccs(nodes, rtAdj);
  const allCycles = findSccs(nodes, allAdj);
  const cycleMap = new Map<string, string[]>();
  for (const c of rtCycles) {
    for (const n of c) cycleMap.set(n, [...(cycleMap.get(n) ?? []), `runtime-scc(${c.length})`]);
  }
  for (const c of allCycles) {
    if (rtCycles.some((r) => r.join('|') === c.join('|'))) continue;
    for (const n of c) cycleMap.set(n, [...(cycleMap.get(n) ?? []), `type-scc(${c.length})`]);
  }

  // Bottom-up topological ordering: layer rank asc, then tests last within layer, then path asc
  const ordered = Array.from(rawData.values()).sort((a, b) => {
    if (a.layer.rank !== b.layer.rank) return a.layer.rank - b.layer.rank;
    const at = isTestFile(a.relPath) ? 1 : 0;
    const bt = isTestFile(b.relPath) ? 1 : 0;
    if (at !== bt) return at - bt;
    return a.relPath.localeCompare(b.relPath);
  });

  const rows: FileMetrics[] = ordered.map((f, idx) => {
    const axiomII = checkAxiomII(f.relPath, f.content);
    const axiomIII =
      isTestFile(f.relPath)
        ? 'ok'
        : f.lines > 800
          ? 'ratchet(>800)'
          : f.lines > 500
            ? 'warn(>500)'
            : 'ok';
    const silentCatches = countSilentCatches(f.relPath, f.content);
    const rawCaches = countRawCaches(f.relPath, f.content);
    const castsOrAny = checkCastsOrAny(f.relPath, f.content);

    const layerViolations: string[] = [];
    if (!isTestFile(f.relPath) && f.layer.rank < 7) {
      for (const e of f.edges) {
        const tgt = rawData.get(e.target)!;
        if (tgt.layer.rank === 7) continue;
        if (f.relPath.startsWith('src/components/') && e.target.startsWith('src/server/')) {
          layerViolations.push(`ui->server:${e.target}`);
        } else if (f.layer.rank < tgt.layer.rank) {
          layerViolations.push(`${e.kind}:${e.target}(${tgt.layer.label})`);
        }
      }
    }

    const cycles = cycleMap.get(f.relPath) ?? [];
    const hasActionable =
      axiomII.length > 0 ||
      silentCatches > 0 ||
      rawCaches > 0 ||
      layerViolations.length > 0 ||
      cycles.length > 0 ||
      castsOrAny.some((c) => c.startsWith('any:') || c.startsWith('ts-suppress:'));

    const priorEntry = prior.get(f.relPath);
    const updateEntry = updates.get(f.relPath);
    const preferredStatus = updateEntry?.status ?? priorEntry?.status;

    let status = 'compliant';
    if (isTestFile(f.relPath)) {
      status = hasActionable ? 'needs_fix' : 'compliant_test';
    } else if (hasActionable) {
      status = 'needs_fix';
    } else if (preferredStatus === 'fixed') {
      status = 'fixed';
    } else if (axiomIII === 'ratchet(>800)') {
      status = 'ratchet_debt';
    }

    const reviewed: 'yes' | 'no' =
      updateEntry?.reviewed ?? priorEntry?.reviewed ?? 'no';
    const notes = updateEntry?.notes ?? priorEntry?.notes ?? '';

    return {
      order: idx + 1,
      file: f.relPath,
      layer: f.layer.label,
      layerRank: f.layer.rank,
      lines: f.lines,
      fanIn: f.importedBy.length,
      fanOut: f.edges.length,
      imports: f.edges.map((e) => `${e.target}${e.kind === 'type' ? '[type]' : e.kind === 'dynamic' ? '[dyn]' : ''}`),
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
        .map(csvCell)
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
        outCsv: toPosix(OUT_CSV),
        totalFiles: rows.length,
        reviewedCount,
        unreviewedCount: rows.length - reviewedCount,
        statusCounts,
        actionableFiles: rows
          .filter((r) => r.status === 'needs_fix')
          .map((r) => ({
            order: r.order,
            file: r.file,
            axiomII: r.axiomII,
            silentCatches: r.silentCatches,
            rawCaches: r.rawCaches,
            castsOrAny: r.castsOrAny,
            layerViolations: r.layerViolations,
            cycles: r.cycles,
          })),
      },
      null,
      2
    )
  );
}

run();
