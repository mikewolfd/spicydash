/**
 * Axiom I Live Data-Coverage Gate (`npm run check:coverage`).
 *
 * 1. Builds the pages of five benchmark bills and compares their "Recorded actions"
 *    figure and table with a full read of the `bill_actions` source table that uses none
 *    of the server's read helpers. An older bill outside the table must say so.
 * 2. Builds the page of one real record of every record type that has any (scripts/sampleRecords.ts)
 *    and fails when it is missing, untitled or misnamed, and when it prints a 0 that no
 *    complete read backs up.
 *
 * Needs a complete build in dist/, whose pages it opens the way a browser does.
 *
 * More figures are compared with the source in scripts/check-data.ts.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALL_ARCHETYPES } from '../src/data/archetypeRegistry.ts';
import type { LiveArchetypeDossier } from '../src/types/entities.ts';
import type { SourcesPayload } from '../src/types/sources.ts';
import { askSite, startSiteTarget } from './checkSite.ts';
import { EMPTY_RECORD_TYPES, SAMPLE_RECORDS, type SampleRecord } from './sampleRecords.ts';
import { openSourceTables } from './sourceTables.ts';

type Dossier = Pick<LiveArchetypeDossier, 'title' | 'stats' | 'tables'> & { notFound?: boolean };

const BILL_BENCHMARKS = ['111-hr-3590', '117-hr-3684', '117-hr-5376', '116-hr-748', '118-hr-2'];
/** Balanced Budget Act of 1997: before the first Congress in the actions table. */
const UNCOVERED_BILL = '105-hr-2015';

function actionsStat(dossier: Dossier): Dossier['stats'][number] | undefined {
  return dossier.stats.find((st) => st.label === 'Recorded actions');
}

/** What is wrong with one bill page, given the number of its rows in the source table. */
export function findBillProblems(key: string, dossier: Dossier | null, sourceRows: number): string[] {
  if (!dossier || dossier.notFound) return [`${key}: the page does not exist`];
  if (sourceRows === 0) return [`${key}: the source table has no actions, so this bill proves nothing; choose another`];
  const stat = actionsStat(dossier);
  const shown = stat ? Number(stat.value.replace(/,/g, '')) : null;
  const inTable = dossier.tables.find((t) => t.id === 'bill-actions')?.rows.length ?? 0;
  return shown === sourceRows && inTable === sourceRows
    ? []
    : [`${key}: figure ${stat?.value ?? '(missing)'}, table ${inTable} rows, source ${sourceRows}`];
}

export function findUncoveredBillProblems(key: string, dossier: Dossier | null, sourceRows: number): string[] {
  if (sourceRows > 0) return [`${key}: the source now has ${sourceRows} actions; choose an older bill`];
  const stat = dossier ? actionsStat(dossier) : undefined;
  return stat?.coverage?.state === 'not_covered' && stat.value.trim() !== '0'
    ? []
    : [`${key}: expected "not covered", got "${stat?.value ?? '(missing)'}" (${stat?.coverage?.state ?? 'no coverage'})`];
}

/** Zeros that a reader would take as "none", although nothing shows that everything was read. */
export function findUnprovenZeros(dossier: Dossier): string[] {
  return dossier.stats
    .filter((st) => /^[$€£]?0(?:\.0+)?%?$/.test(st.value.trim()))
    .filter((st) => st.coverage?.state !== 'complete' && st.coverage?.state !== 'confirmed_empty')
    .map((st) => `"${st.label}" shows ${st.value} with coverage ${st.coverage?.state ?? 'not stated'}`);
}

export function findRecordProblems(record: SampleRecord, dossier: Dossier | null): string[] {
  const tag = `${record.archetype}/${record.key}`;
  if (!dossier || dossier.notFound) return [`${tag}: not found`];
  const problems = findUnprovenZeros(dossier).map((p) => `${tag}: ${p}`);
  if (!dossier.title.toLowerCase().includes(record.titleIncludes.toLowerCase())) {
    problems.push(`${tag}: titled "${dossier.title}"; expected "${record.titleIncludes}"`);
  }
  return problems;
}

async function countActionsInSource(keys: string[]): Promise<Map<string, number>> {
  const counts = new Map(keys.map((k) => [k, 0]));
  const source = await openSourceTables('spicygov');
  const total = await source.scan('bill_actions', ['bill_id'], (row) => {
    const key = String(row.bill_id);
    const seen = counts.get(key);
    if (seen !== undefined) counts.set(key, seen + 1);
  });
  console.log(`Read all ${total.toLocaleString('en-US')} rows of bill_actions.`);
  return counts;
}

async function runCoverageGateCli(): Promise<void> {
  const site = await startSiteTarget();
  const ask = askSite(site.baseUrl);
  const pageOf = async (archetype: string, key: string): Promise<Dossier | null> =>
    (await ask<Dossier>(`/entities/${archetype}/${encodeURIComponent(key)}`)).body;
  const failures: string[] = [];
  const report = (label: string, problems: string[]) => {
    failures.push(...problems);
    console.log(problems.length === 0 ? `  [PASS] ${label}` : problems.map((p) => `  [FAIL] ${p}`).join('\n'));
  };

  const covered = new Set<string>([...SAMPLE_RECORDS.map((r) => r.archetype), ...EMPTY_RECORD_TYPES]);
  const untested = ALL_ARCHETYPES.filter((a) => !covered.has(a.id)).map((a) => a.id);
  if (untested.length > 0) report('', [`No sample record for: ${untested.join(', ')}`]);

  const counts = await countActionsInSource([...BILL_BENCHMARKS, UNCOVERED_BILL]);
  for (const key of BILL_BENCHMARKS) {
    const rows = counts.get(key) ?? 0;
    report(`${key}: ${rows} actions on the page and in the source`, findBillProblems(key, await pageOf('bill-diff', key), rows));
  }
  report(
    `${UNCOVERED_BILL}: the page says it is not covered`,
    findUncoveredBillProblems(UNCOVERED_BILL, await pageOf('bill-diff', UNCOVERED_BILL), counts.get(UNCOVERED_BILL) ?? 0)
  );
  for (const record of SAMPLE_RECORDS) {
    const dossier = await pageOf(record.archetype, record.key);
    report(`${record.archetype}/${record.key}: "${dossier?.title.slice(0, 60)}"`, findRecordProblems(record, dossier));
  }

  const sources = (await ask<SourcesPayload>('/sources')).body?.sources ?? [];
  report(
    `${sources.length} sources could be counted and dated`,
    sources.length === 0
      ? ['The list of sources cannot be read']
      : sources.filter((s) => s.dateState === 'unreadable').map((s) => `Source ${s.id}: its records or dates cannot be read`)
  );

  if (failures.length > 0) {
    console.error(`\nCoverage gate FAILED: ${failures.length} problem(s).`);
    process.exit(1);
  }
  console.log(
    `\nCoverage gate PASSED: "Recorded actions" matches the source for ${BILL_BENCHMARKS.length} bills; ` +
      `${SAMPLE_RECORDS.length} record pages exist and show no unproven 0. Other figures were not compared here.`
  );
}

const isDirectRun =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  runCoverageGateCli().then(
    () => process.exit(0),
    (err: unknown) => {
      console.error('Coverage gate crashed:', err);
      process.exit(1);
    }
  );
}
