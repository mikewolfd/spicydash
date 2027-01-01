/**
 * Data-truth gate (`npx tsx scripts/check-data.ts`).
 *
 * Needs a complete build in dist/, and a release that is still current.
 *
 * Asks the site, the way its pages do, for about 50 figures and links, covering every record
 * type and the main dashboards, and compares each with a value computed separately from
 * the source tables (scripts/dataTruthCases.ts). Nothing is typed in: when the catalog
 * publishes a new release, both sides move together.
 *
 * Exits non-zero when any figure or link differs, is missing, or cannot be checked, when
 * a record type has no case, and when the catalog changes during the run.
 *
 * Usage:
 *   npx tsx scripts/check-data.ts
 *   npx tsx scripts/check-data.ts --only=<part of a record type or dashboard>
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALL_ARCHETYPES } from '../src/data/archetypeRegistry.ts';
import { getLiveManifest } from '../src/server/manifestService.ts';
import type {
  DashboardExploreResponse,
  InsightDashboard,
  LiveArchetypeDossier,
  TopicBriefingPayload,
} from '../src/types/entities.ts';
import type { EntityRelationshipsPageResponse } from '../src/types/graph.ts';
import { fetchBillPublisherSummary } from '../src/utils/multiCatalogClient.ts';
import { askSite, startSiteTarget } from './checkSite.ts';
import { compareWithSource } from './dataTruth.ts';
import {
  countRecordsOfEmptyTypes,
  TRUTH_CASES,
  type SiteView,
  type SourceView,
  type TruthCase,
} from './dataTruthCases.ts';
import { EMPTY_RECORD_TYPES } from './sampleRecords.ts';
import { openSourceTables, type SourceCatalogName, type SourceTables } from './sourceTables.ts';

/** Runs `load` once per key and hands the same answer to every caller. */
function once<T>(load: (key: string) => Promise<T>): (key: string) => Promise<T> {
  const answers = new Map<string, Promise<T>>();
  return (key) => {
    const answer = answers.get(key) ?? load(key);
    answers.set(key, answer);
    return answer;
  };
}

/** The combined list as the pages get it; a dashboard that failed to build is marked, so it cannot match the catalog. */
export function listDashboards(all: { insights: Array<{ id: string }>; failedIds?: string[] }): string[] {
  return [...all.insights.map((i) => i.id), ...(all.failedIds ?? []).map((id) => `${id} (failed to build)`)];
}

function openSite(baseUrl: string): SiteView {
  const ask = askSite(baseUrl);
  const load = once(async (question) => (await ask<unknown>(question)).body);
  const page = <T>(question: string) => load(question) as Promise<T | null>;
  return {
    record: (archetype, key) => page<LiveArchetypeDossier>(`/entities/${archetype}/${encodeURIComponent(key)}`),
    connections: async (archetype, key, role) =>
      (await page<EntityRelationshipsPageResponse>(`/connections/${archetype}/${encodeURIComponent(key)}?role=${role}`))?.relationships ?? null,
    dashboard: async (slug) => {
      const answer = await page<{ insight: InsightDashboard }>(`/insights/${slug}`);
      if (!answer) throw new Error(`The site has no dashboard ${slug}`);
      return answer.insight;
    },
    allDashboards: async () => listDashboards((await page<Parameters<typeof listDashboards>[0]>('/insights')) ?? { insights: [] }),
    billSummary: fetchBillPublisherSummary,
    topicFigure: async (slug, label) => {
      const stat = (await page<Pick<TopicBriefingPayload, 'stats'>>(`/topics/${slug}`))?.stats.find((s) => label.test(s.label));
      return stat ? { kind: 'figure', text: stat.value, numericValue: stat.numericValue } : null;
    },
    recordTableTotal: async (slug, tab) => {
      const table = await page<DashboardExploreResponse>(`/insights/${slug}/explore${tab ? `?tab=${tab}` : ''}`);
      return table ? { kind: 'figure', text: String(table.totalRows) } : null;
    },
  };
}

/** Tables up to this size are kept in memory, because several cases read them. */
const KEEP_ROWS_LIMIT = 200_000;

export function openSource(): SourceView {
  const catalog = once((name) => openSourceTables(name as SourceCatalogName));
  const kept = once(async (id) => {
    const [name, table, ...columns] = id.split('\u0000');
    const tables = await catalog(name);
    if (tables.rowCount(table) > KEEP_ROWS_LIMIT) throw new Error(`${table} is too long to keep; use select()`);
    return tables.select(table, columns, () => true);
  });
  return {
    asOf: async () => (await catalog('spicygov')).asOf ?? '',
    hasTable: async (table, name = 'spicygov') => (await catalog(name)).hasTable(table),
    rows: (table, columns, name = 'spicygov') => kept([name, table, ...columns].join('\u0000')),
    select: async (table, columns, keep, name = 'spicygov') => (await catalog(name)).select(table, columns, keep),
  };
}

export interface CaseResult {
  label: string;
  problem: string | null;
}

/** Compares one case; an error on either side is a problem, never a skipped case. */
export async function runTruthCase(c: TruthCase, site: SiteView, source: SourceView): Promise<CaseResult> {
  const label = `${c.covers}: ${c.what}`;
  try {
    const truth = await c.truth(source);
    if (typeof truth === 'number' && !Number.isFinite(truth)) return { label, problem: 'the source gives no usable number' };
    return { label, problem: compareWithSource(await c.shown(site), truth) };
  } catch (err) {
    return { label, problem: `could not be checked: ${err instanceof Error ? err.message : String(err)}` };
  }
}

/** Record types that no case covers. */
export function findUncoveredRecordTypes(cases: TruthCase[], archetypes: string[]): string[] {
  return archetypes.filter((a) => !cases.some((c) => c.covers === a));
}

/** Types that sampleRecords.ts calls empty although the source has records, or that nobody counts. */
export async function findWronglyEmptyTypes(source: SourceView, emptyTypes: readonly string[] = EMPTY_RECORD_TYPES): Promise<string[]> {
  const counts = new Map<string, number>(await countRecordsOfEmptyTypes(source));
  return emptyTypes
    .filter((type) => counts.get(type) !== 0)
    .map((type) => `${type}: listed as empty, but the source has ${counts.get(type) ?? 'an uncounted number of'} records; add a sample record`);
}

export function selectTruthCases(cases: TruthCase[], argv: string[]): TruthCase[] {
  const only = argv.find((a) => a.startsWith('--only='))?.slice('--only='.length).toLowerCase() ?? '';
  const selected = cases.filter((c) => c.covers.includes(only));
  if (selected.length === 0) throw new Error(`--only=${only} matches no case, so nothing would be checked`);
  return selected;
}

async function runDataGateCli(): Promise<void> {
  const cases = selectTruthCases(TRUTH_CASES, process.argv.slice(2));
  const target = await startSiteTarget();
  const site = openSite(target.baseUrl);
  const source = openSource();
  const before: SourceTables = await openSourceTables('spicygov');
  const failures = findUncoveredRecordTypes(TRUTH_CASES, ALL_ARCHETYPES.map((a) => a.id)).map(
    (a) => `${a}: no figure or link of this record type is checked`
  );
  failures.push(...(await findWronglyEmptyTypes(source)));
  console.log(`Data gate: ${cases.length} figures and links against release ${before.releaseId.slice(0, 12)}`);
  for (const c of cases) {
    const { label, problem } = await runTruthCase(c, site, source);
    console.log(problem ? `  [FAIL] ${label}: ${problem}` : `  [PASS] ${label}`);
    if (problem) failures.push(`${label}: ${problem}`);
  }
  const releases = new Set([before.releaseId, (await getLiveManifest()).releaseId, (await openSourceTables('spicygov')).releaseId]);
  if (releases.size > 1) failures.push('The catalog published a new release during the run; run the gate again');

  if (failures.length > 0) {
    console.error(`\nData gate FAILED: ${failures.length} of ${cases.length} checks:`);
    for (const f of failures) console.error(`  - ${f}`);
    process.exit(1);
  }
  console.log(`\nData gate PASSED: ${cases.length} figures and links match the source tables.`);
}

const isDirectRun =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  runDataGateCli().then(
    () => process.exit(0),
    (err: unknown) => {
      console.error('Data gate crashed:', err);
      process.exit(1);
    }
  );
}
