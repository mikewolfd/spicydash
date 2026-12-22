/**
 * The per-file review inventory (docs/DAG_COMPLIANCE_INVENTORY.csv): how it is read,
 * what counts as a review, and the gate that checks it (Rule 17).
 *
 * A review belongs to the exact text that was reviewed. Each review stores who did it
 * and a hash of the file at that moment; once the file changes, the review no longer
 * counts. "no", "needs_fix" and "not_reviewed" are valid answers. The gate only
 * rejects claims that the file does not back up.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { RepoGraph } from './dagShared.ts';
import type { ViolationItem } from './standardsScanners.ts';

export const INVENTORY_FILE = 'docs/DAG_COMPLIANCE_INVENTORY.csv';

export type ReviewKind = 'code' | 'visual' | 'ux' | 'ia';

export interface ReviewColumns {
  reviewed: string;
  reviewedHash: string;
  reviewedBy: string;
  notes: string;
  /** The code review has no typed-in status: `status` comes from the automated checks. */
  status: string | null;
}

export const REVIEW_COLUMNS: Record<ReviewKind, ReviewColumns> = {
  code: { reviewed: 'reviewed', reviewedHash: 'reviewed_sha256', reviewedBy: 'reviewed_by', notes: 'notes', status: null },
  visual: { reviewed: 'visual_reviewed', reviewedHash: 'visual_reviewed_sha256', reviewedBy: 'visual_reviewed_by', notes: 'visual_notes', status: 'visual_status' },
  ux: { reviewed: 'ux_reviewed', reviewedHash: 'ux_reviewed_sha256', reviewedBy: 'ux_reviewed_by', notes: 'ux_notes', status: 'ux_status' },
  ia: { reviewed: 'ia_reviewed', reviewedHash: 'ia_reviewed_sha256', reviewedBy: 'ia_reviewed_by', notes: 'ia_notes', status: 'ia_status' },
};

export const REVIEW_KINDS = Object.keys(REVIEW_COLUMNS) as ReviewKind[];

export const REVIEW_STATUSES = new Set(['pass', 'needs_fix', 'not_applicable', 'not_reviewed']);

/** First 16 hex characters of the file's SHA-256: enough to notice any edit. */
export function contentHash(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex').slice(0, 16);
}

export function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes && ch === '"' && line[i + 1] === '"') {
      field += '"';
      i += 1;
    } else if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && ch === ',') {
      fields.push(field);
      field = '';
    } else field += ch;
  }
  fields.push(field);
  return fields;
}

export type InventoryRow = Record<string, string>;

/** True when the row's review was made on the file as it is now, by a named reviewer. */
export function hasCurrentReview(row: InventoryRow, kind: ReviewKind, currentHash: string): boolean {
  const cols = REVIEW_COLUMNS[kind];
  return (
    row[cols.reviewed] === 'yes' &&
    row[cols.reviewedHash] === currentHash &&
    (row[cols.reviewedBy] ?? '').trim().length > 0 &&
    (row[cols.notes] ?? '').trim().length > 0
  );
}

function reviewClaimProblem(row: InventoryRow, kind: ReviewKind, currentHash: string): string | null {
  const cols = REVIEW_COLUMNS[kind];
  const reviewed = (row[cols.reviewed] ?? '').trim();
  const status = cols.status ? (row[cols.status] ?? '').trim() : '';
  if (reviewed !== 'yes' && reviewed !== 'no') {
    return `${cols.reviewed}="${reviewed || '(empty)'}"; expected "yes" or "no"`;
  }
  if (cols.status && !REVIEW_STATUSES.has(status)) {
    return `${cols.status}="${status || '(empty)'}"; expected one of ${[...REVIEW_STATUSES].join(', ')}`;
  }
  if (reviewed === 'no') {
    return status === 'pass' ? `${cols.status}="pass" but ${cols.reviewed}="no"; nobody checked it` : null;
  }
  if (!(row[cols.reviewedBy] ?? '').trim()) return `${cols.reviewed}="yes" names no reviewer in ${cols.reviewedBy}`;
  if (!(row[cols.notes] ?? '').trim()) return `${cols.reviewed}="yes" has an empty ${cols.notes}`;
  if (row[cols.reviewedHash] !== currentHash) {
    return `${cols.reviewed}="yes" is for an older version of the file (reviewed ${row[cols.reviewedHash] || 'without a hash'}, now ${currentHash})`;
  }
  return null;
}

/** Problems with the file itself; when the header is wrong the rows cannot be read. */
function readInventory(raw: string): { header: string[]; rows: InventoryRow[]; problems: Array<{ file: string; detail: string }> } {
  const problems: Array<{ file: string; detail: string }> = [];
  const body = raw.replace(/\r?\n$/, '').split(/\r?\n/);
  if (/(?:\r?\n){2,}$/.test(raw)) {
    problems.push({ file: INVENTORY_FILE, detail: 'Inventory CSV ends with an empty trailing line' });
  } else if (body.some((l) => l.trim().length === 0)) {
    problems.push({ file: INVENTORY_FILE, detail: 'Inventory CSV contains an empty line or is empty' });
  }
  const lines = body.filter((l) => l.trim().length > 0);
  const header = lines.length > 0 ? parseCsvLine(lines[0]) : [];
  const required = [
    'file',
    ...REVIEW_KINDS.flatMap((kind) => Object.values(REVIEW_COLUMNS[kind]).filter((c): c is string => c !== null)),
  ];
  const missing = required.filter((c) => !header.includes(c));
  if (missing.length > 0) {
    problems.push({ file: INVENTORY_FILE, detail: `Inventory CSV is missing required column(s): ${missing.join(', ')}` });
  }
  const rows: InventoryRow[] = [];
  lines.slice(1).forEach((line, i) => {
    const cells = parseCsvLine(line);
    if (cells.length !== header.length) {
      problems.push({
        file: INVENTORY_FILE,
        detail: `CSV line ${i + 2} has ${cells.length} fields; expected ${header.length} (check for unquoted commas)`,
      });
      return;
    }
    rows.push(Object.fromEntries(header.map((h, idx) => [h, cells[idx]])));
  });
  return { header, rows, problems };
}

/** Rows and columns as they are on disk; throws when a line does not fit the header. */
export function loadInventoryRows(csvPath: string): { header: string[]; rows: InventoryRow[] } {
  if (!fs.existsSync(csvPath)) return { header: [], rows: [] };
  const { header, rows, problems } = readInventory(fs.readFileSync(csvPath, 'utf8'));
  const broken = problems.find((p) => /fields; expected/.test(p.detail));
  if (broken) throw new Error(`Refusing to update ${csvPath}: ${broken.detail}`);
  return { header, rows };
}

/**
 * Rule 17: every source file has one row, every row has a source file, and no row
 * claims a review that was not made on the current text. Skipped only when the CSV
 * does not exist (synthetic repositories in unit tests).
 */
export function findInventoryViolations(root: string, graph: RepoGraph): ViolationItem[] {
  const csvPath = path.join(root, INVENTORY_FILE);
  if (!fs.existsSync(csvPath)) return [];
  const { header, rows, problems } = readInventory(fs.readFileSync(csvPath, 'utf8'));
  const violations: ViolationItem[] = [];
  const push = (file: string, detail: string) =>
    violations.push({ rule: 'csv-inventory-coverage', file, detail });
  for (const p of problems) push(p.file, p.detail);
  if (!header.includes('file')) return violations;

  const canCheckReviews = !problems.some((p) => /missing required column/.test(p.detail));
  const tracked = new Set<string>();
  const seenNotes = new Map<string, string>();
  for (const row of rows) {
    const file = row.file.trim();
    if (tracked.has(file)) push(file, 'Source file has more than one inventory row');
    tracked.add(file);
    const source = graph.byPath.get(file);
    if (!source) {
      push(file, 'Inventory row is for a file that no longer exists; run `npx tsx scripts/audit-dag-csv.ts`');
      continue;
    }
    if (!canCheckReviews) continue;
    const hash = contentHash(source.content);
    for (const kind of REVIEW_KINDS) {
      const problem = reviewClaimProblem(row, kind, hash);
      if (problem) push(file, `CSV row has ${problem}`);
      if (!hasCurrentReview(row, kind, hash)) continue;
      const noteKey = `${kind}:${row[REVIEW_COLUMNS[kind].notes].trim().toLowerCase()}`;
      const earlier = seenNotes.get(noteKey);
      if (earlier) push(file, `CSV row has duplicate ${REVIEW_COLUMNS[kind].notes} matching "${earlier}"`);
      else seenNotes.set(noteKey, file);
    }
  }
  for (const f of graph.files) {
    if (!tracked.has(f.relPath)) push(f.relPath, `Source file is missing a row in ${INVENTORY_FILE}`);
  }
  return violations;
}
