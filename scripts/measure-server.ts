/**
 * How long the server takes to load its data and how much memory it needs
 * (`npm run measure:server`). Use it to choose the size of the machine that hosts the site.
 *
 * Starts this checkout's production build, waits until it is ready, then opens every
 * dashboard, its table, one record of every type, and many members and bills, a few at a time.
 * The last two show whether memory keeps growing as readers open more pages. Prints the memory
 * in use when ready and the highest use so far after each page that raised it. Fails when
 * a page fails or the server stops.
 *
 * Reads memory from /proc, so it runs on Linux only.
 */
import fs from 'node:fs';
import { DASHBOARD_CATALOG_26 } from '../src/data/dashboardCatalog.ts';
import { httpGet, startProductionDistTarget, type ProductionDistTarget } from './checkUxServer.ts';
import { SAMPLE_RECORDS } from './sampleRecords.ts';
import { openSourceTables } from './sourceTables.ts';

const REQUESTS_AT_ONCE = 4;
const REQUEST_TIMEOUT_MS = 120_000;
/** Slower pages are listed. */
const SLOW_PAGE_S = 30;
const RECORDS_PER_BATCH = 30;
const BATCHES = 3;

/** One field of /proc/<pid>/status, such as VmRSS or VmHWM, in MB. */
function memoryMb(pid: number, field: string): number {
  const line = fs.readFileSync(`/proc/${pid}/status`, 'utf8').match(new RegExp(`^${field}:\\s+(\\d+) kB`, 'm'));
  if (!line) throw new Error(`/proc/${pid}/status has no ${field}`);
  return Math.round(Number(line[1]) / 1024);
}

/** Requests every path, a few at a time, and returns those that did not answer 200. */
async function openAll({ baseUrl, pid }: ProductionDistTarget, paths: string[]): Promise<string[]> {
  let highest = memoryMb(pid, 'VmHWM');
  const waiting = [...paths];
  const failed: string[] = [];
  const worker = async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      const askedAt = Date.now();
      const { status } = await httpGet(baseUrl + next, REQUEST_TIMEOUT_MS);
      const seconds = Math.round((Date.now() - askedAt) / 1000);
      if (seconds >= SLOW_PAGE_S) console.log(`  ${seconds} s for ${next}`);
      if (status !== 200) failed.push(`${next}: HTTP ${status}`);
      const now = memoryMb(pid, 'VmHWM');
      if (now > highest) console.log(`  ${now} MB (+${now - highest}) by ${next}`);
      highest = Math.max(highest, now);
    }
  };
  await Promise.all(Array.from({ length: REQUESTS_AT_ONCE }, worker));
  return failed;
}

/** `count` values spread evenly over the list. */
const spread = (values: string[], count: number): string[] =>
  Array.from({ length: count }, (_, i) => values[Math.floor((i * values.length) / count)]);

/** Batches of serving members and recent bills, each batch with other records. */
async function moreRecords(): Promise<Array<[string, string[]]>> {
  const source = await openSourceTables();
  const today = new Date().toISOString().slice(0, 10);
  const day = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v ?? '')).slice(0, 10);
  const members = await source.select('members', ['bioguide_id', 'last_term_end'], (r) => day(r.last_term_end) >= today);
  const bills = await source.select('congress_bills', ['bill_id', 'congress'], (r) => Number(r.congress) >= 118);
  const total = RECORDS_PER_BATCH * BATCHES;
  const memberIds = spread(members.map((r) => String(r.bioguide_id)), total);
  const billIds = spread(bills.map((r) => String(r.bill_id)), total);
  return Array.from({ length: BATCHES }, (_, i): [string, string[]] => {
    const part = (ids: string[]) => ids.slice(i * RECORDS_PER_BATCH, (i + 1) * RECORDS_PER_BATCH);
    return [
      `more pages of members and bills (batch ${i + 1})`,
      [
        ...part(memberIds).flatMap((id) => [`/api/entities/member-of-congress/${id}`, `/api/entities/member-of-congress/${id}/votes`]),
        ...part(billIds).map((id) => `/api/entities/bill-diff/${id}`),
      ],
    ];
  });
}

async function run(): Promise<void> {
  const startedAt = Date.now();
  const target = await startProductionDistTarget();
  try {
    console.log(`Ready after ${((Date.now() - startedAt) / 1000).toFixed(1)} s`);
    console.log(`Memory when ready: ${memoryMb(target.pid, 'VmRSS')} MB, highest so far ${memoryMb(target.pid, 'VmHWM')} MB`);
    const steps: Array<[string, string[]]> = [
      ['dashboards', DASHBOARD_CATALOG_26.map((d) => `/api/insights/${d.slug}`)],
      ['dashboard tables', DASHBOARD_CATALOG_26.map((d) => `/api/insights/${d.slug}/explore`)],
      ['records', SAMPLE_RECORDS.map((r) => `/api/entities/${r.archetype}/${encodeURIComponent(r.key)}`)],
      ...(await moreRecords()),
    ];
    const failed: string[] = [];
    for (const [name, paths] of steps) {
      failed.push(...(await openAll(target, paths)));
      console.log(`After ${paths.length} ${name}: highest use ${memoryMb(target.pid, 'VmHWM')} MB, now ${memoryMb(target.pid, 'VmRSS')} MB`);
    }
    if (failed.length > 0) throw new Error(`Pages that failed:\n${failed.join('\n')}`);
  } catch (err) {
    // A crash closes the connection a moment before the process is seen to have ended.
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    throw new Error(target.exitReason() ?? (err instanceof Error ? err.message : String(err)));
  } finally {
    await target.close();
  }
}

run().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
