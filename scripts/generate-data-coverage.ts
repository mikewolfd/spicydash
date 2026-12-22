/**
 * Writes the generated part of docs/DATA_COVERAGE.md: every server read that may
 * return only part of a table, taken from the code itself.
 *
 * Usage:
 *   npx tsx scripts/generate-data-coverage.ts           write the table
 *   npx tsx scripts/generate-data-coverage.ts --check   fail if the committed table is out of date
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSync, Visitor } from 'vite';
import { buildRepoGraph, isTestFile } from './dagShared.ts';

const DOC_FILE = 'docs/DATA_COVERAGE.md';
const START_MARK = '<!-- generated: capped reads -->';
const END_MARK = '<!-- end generated -->';

/** Where each capped helper takes its table name and row limits. */
const CAPPED_READS: Record<string, { table: number; limits: number[] }> = {
  readBoundedParquetSlice: { table: 1, limits: [3, 4] },
  readCachedDossierSlice: { table: 0, limits: [2] },
  readExplorerSliceRows: { table: 1, limits: [3, 4] },
};
/** What the helpers use for a limit that the caller leaves out. */
const DEFAULT_LIMIT = '1500';

export interface CappedRead {
  file: string;
  helper: string;
  table: string;
  limit: string;
}

/** `'members'` becomes `members`; a variable stays as code, marked as chosen at run time. */
function describeArgument(text: string): string {
  const literal = text.match(/^(['"`])([^'"`$]+)\1$/);
  return literal ? literal[2] : `(${text.replace(/\s+/g, ' ').replace(/\|/g, '\\|')})`;
}

function describeLimit(texts: string[]): string {
  const numbers = texts.map((t) => Number(t.replace(/_/g, '')));
  if (numbers.every(Number.isFinite)) return Math.min(...numbers).toLocaleString('en-US');
  return texts.map(describeArgument).join(', ');
}

export function findCappedReads(file: string, code: string): CappedRead[] {
  const parsed = parseSync(file, code, { lang: 'ts', sourceType: 'module' });
  if (parsed.errors.length > 0) throw new Error(`${file}: ${parsed.errors[0].message}`);
  const reads: CappedRead[] = [];
  new Visitor({
    CallExpression(node) {
      const helper = node.callee.type === 'Identifier' ? node.callee.name : '';
      if (!Object.hasOwn(CAPPED_READS, helper)) return;
      const { table, limits } = CAPPED_READS[helper];
      const args = node.arguments.map((a) => code.slice(a.start, a.end));
      reads.push({
        file,
        helper,
        table: describeArgument(args[table] ?? 'unknown'),
        limit: describeLimit(limits.map((i) => args[i] ?? DEFAULT_LIMIT)),
      });
    },
  }).visit(parsed.program);
  return reads;
}

export function renderCappedReads(reads: CappedRead[]): string {
  const rows = [
    ...new Set(reads.map((r) => `| \`${r.file}\` | \`${r.helper}\` | \`${r.table}\` | ${r.limit} |`)),
  ].sort();
  return [
    START_MARK,
    `${rows.length} different reads in the code can return part of a table. Written by \`npx tsx scripts/generate-data-coverage.ts\`; do not edit by hand.`,
    '',
    '| File | Helper | Table | Row limit |',
    '| --- | --- | --- | ---: |',
    ...rows,
    END_MARK,
  ].join('\n');
}

export function replaceGeneratedPart(doc: string, generated: string): string {
  const start = doc.indexOf(START_MARK);
  const end = doc.indexOf(END_MARK);
  if (start === -1 || end < start) throw new Error(`${DOC_FILE} has lost its generated-table markers`);
  return doc.slice(0, start) + generated + doc.slice(end + END_MARK.length);
}

function writeCoverageDoc(): void {
  const root = process.cwd();
  const reads = buildRepoGraph(root)
    .files.filter((f) => f.relPath.startsWith('src/server/') && !isTestFile(f.relPath))
    .flatMap((f) => findCappedReads(f.relPath, f.content));
  const docPath = path.join(root, DOC_FILE);
  const current = fs.readFileSync(docPath, 'utf8');
  const next = replaceGeneratedPart(current, renderCappedReads(reads));
  if (process.argv.includes('--check')) {
    if (next === current) {
      console.log(`${DOC_FILE} matches the code (${reads.length} capped reads).`);
      return;
    }
    console.error(`${DOC_FILE} is out of date. Run \`npx tsx scripts/generate-data-coverage.ts\`.`);
    process.exit(1);
  }
  fs.writeFileSync(docPath, next, 'utf8');
  console.log(`Wrote ${reads.length} capped reads to ${DOC_FILE}.`);
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  writeCoverageDoc();
}
