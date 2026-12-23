import { startProductionDistTarget, httpGet } from './checkUxServer.ts';
import { openSourceTables } from './sourceTables.ts';
import { getLiveManifest } from '../src/server/manifestService.ts';
import { openReleaseTableParts } from '../src/server/core/parquetSlice.ts';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const m = await getLiveManifest();
for (const t of ['congress_bills', 'scorecard_member_ratings', 'scorecard_member_links', 'scorecard_metrics', 'member_votes', 'senate_disclosure_transactions', 'house_disclosure_transactions', 'house_disclosure_filings', 'house_disclosure_reports', 'member_terms', 'members']) {
  try {
    const parts = await openReleaseTableParts(m as never, t);
    const groups = parts.flatMap((p) => p.meta.row_groups);
    const size: Record<string, number> = {}; let idx = 0;
    for (const g of groups) for (const c of g.columns) { const k = c.meta_data!.path_in_schema.join('.'); size[k] = (size[k] ?? 0) + Number(c.meta_data!.total_compressed_size); if (c.offset_index_offset) idx++; }
    console.log(`TABLE ${t}: rows ${groups.reduce((s, g) => s + Number(g.num_rows), 0)}, files ${parts.length}, groups ${groups.length}, pageIndexCols ${idx}, KB ${JSON.stringify(Object.fromEntries(Object.entries(size).map(([k, v]) => [k, Math.round(v / 1024)])))}`);
    const range = (col: string) => groups.slice(0, 8).map((g) => { const st = g.columns.find((c) => c.meta_data!.path_in_schema[0] === col)?.meta_data?.statistics; return `${st?.min_value}..${st?.max_value}`; }).join(' | ');
    if (t === 'congress_bills') console.log('  bill_id', range('bill_id'), '\n  sponsor', range('sponsor_bioguide_id'));
    if (t === 'scorecard_member_ratings') console.log('  key', range('publisher_member_key'));
  } catch (e) { console.log(`TABLE ${t}: ${e}`); }
}
const src = await openSourceTables(); const today = new Date().toISOString().slice(0, 10);
const day = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v ?? '')).slice(0, 10);
const ids = (await src.select('members', ['bioguide_id', 'last_term_end'], (r) => day(r.last_term_end) >= today)).map((r) => String(r.bioguide_id));
const bills = (await src.select('congress_bills', ['bill_id', 'congress'], (r) => Number(r.congress) >= 118)).map((r) => String(r.bill_id));
const target = await startProductionDistTarget(); await sleep(60_000);
const pick = (v: string[], n: number, o: number) => Array.from({ length: n }, (_, i) => v[Math.floor(((i + o) * v.length) / (n + 1))]);
async function run(name: string, paths: string[], at: number) {
  const q = [...paths]; const times: number[] = []; const t0 = Date.now();
  await Promise.all(Array.from({ length: at }, async () => { for (let p = q.shift(); p; p = q.shift()) { const s = Date.now(); const { status } = await httpGet(target.baseUrl + p, 120_000); if (status !== 200) console.log(status, p); times.push(Date.now() - s); } }));
  times.sort((a, b) => a - b); console.log(`${name}: n=${times.length} at=${at} median=${times[times.length >> 1]}ms p90=${times[Math.floor(times.length * 0.9)]}ms max=${times.at(-1)}ms total=${Date.now() - t0}ms`);
}
const member = (id: string) => `/api/entities/member-of-congress/${id}`, bill = (id: string) => `/api/entities/bill-diff/${id}`;
await run('warm', [...pick(ids, 2, 0.5).map(member), ...pick(bills, 2, 0.5).map(bill)], 1);
await run('members alone', pick(ids, 8, 0.2).map(member), 1);
await run('bills alone', pick(bills, 8, 0.2).map(bill), 1);
process.kill(target.pid, 'SIGUSR2'); await run('members', pick(ids, 40, 0).map(member), 4); process.kill(target.pid, 'SIGUSR2'); await sleep(5000);
process.kill(target.pid, 'SIGUSR2'); await run('bills', pick(bills, 40, 0).map(bill), 4); process.kill(target.pid, 'SIGUSR2'); await sleep(5000);
await run('votes', pick(ids, 20, 0).map((i) => member(i) + '/votes'), 4);
await target.close(); process.exit(0);
