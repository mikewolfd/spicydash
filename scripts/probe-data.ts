import { scanReleaseTable } from '../src/server/core/parquetSlice.ts';
import { getLiveManifest } from '../src/server/manifestService.ts';
const m = await getLiveManifest();
const plain = (v: unknown) => JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? Number(x) : x));
for (const t of ['irs990_filings', 'irs990_grants', 'irs990_pf_grants', 'irs990_schedule_c', 'irs990_schedule_r', 'irs_eo_bmf']) {
  const e = m.byTableName[t] as never as { columns?: { name: string; type?: string }[]; rowCount: number } | undefined;
  console.log('COLS', t, e?.rowCount, plain(e?.columns?.map((c) => c.name)));
}
const latest = new Map<string, [number, number, number]>(); let filings = 0; const statuses = new Map<string, number>();
await scanReleaseTable(m, 'irs990_filings', ['ein', 'tax_period_end', 'revenue_usd', 'expenses_usd', 'grants_paid_usd', 'amended_status', 'revenue_status'], (rows) => { for (const r of rows) { filings++; const y = Number(String(r.tax_period_end ?? '').slice(0, 4)); const k = `${r.revenue_status}/${r.amended_status}`; statuses.set(k, (statuses.get(k) ?? 0) + 1); const was = latest.get(String(r.ein)); if (!was || y >= was[0]) latest.set(String(r.ein), [y, Number(r.revenue_usd ?? 0), (was?.[2] ?? 0) + 1]); else was[2]++; } });
console.log('STATUS', plain([...statuses]));
const steps = [0, 2e5, 5e5, 1e6, 2e6, 5e6, 1e7, 5e7];
for (const s of steps) { const kept = [...latest.values()].filter((v) => v[1] >= s); console.log('ORGS', s, kept.length, 'filings', kept.reduce((a, v) => a + v[2], 0)); }
const grants = steps.map(() => ({ given: 0, got: 0, both: 0 })); const bad = new Map<string, number>(); const givers = new Map<string, number>(); const takers = new Map<string, number>(); let shown = 0;
await scanReleaseTable(m, 'irs990_grants', ['ein', 'recipient_ein', 'recipient_name', 'purpose', 'cash_usd', 'submission_year'], (rows) => { for (const r of rows) { const g = String(r.ein); const t = String(r.recipient_ein ?? ''); if (shown++ < 6) console.log('GRANT', plain(r)); givers.set(g, (givers.get(g) ?? 0) + 1); if (t) takers.set(t, (takers.get(t) ?? 0) + 1); if (!latest.has(t)) bad.set(t, (bad.get(t) ?? 0) + 1); const a = latest.get(g)?.[1] ?? -1; const b = latest.get(t)?.[1] ?? -1; steps.forEach((s, i) => { if (a >= s) grants[i].given++; if (b >= s) grants[i].got++; if (a >= s && b >= s) grants[i].both++; }); } });
steps.forEach((s, i) => console.log('GRANTS', s, plain(grants[i])));
console.log('NOFILER', bad.size, [...bad.values()].reduce((a, b) => a + b, 0), plain([...bad].sort((a, b) => b[1] - a[1]).slice(0, 8)));
for (const [n, map] of [['givers', givers], ['takers', takers]] as const) { const c = [...map.values()].sort((a, b) => b - a); console.log('TOP', n, plain(c.slice(0, 10)), [20, 50, 100].map((k) => `${k}:${c.reduce((a, v) => a + Math.min(v, k), 0)}`).join(' ')); }
let c = 0;
for (const t of ['irs990_schedule_c', 'irs990_schedule_r', 'irs990_pf_grants', 'irs_eo_bmf']) { const cols = (m.byTableName[t] as never as { columns?: { name: string }[] })?.columns?.map((x) => x.name).filter((x) => !/json|raw|xpath|locator/.test(x)); if (!cols) continue; c = 0; try { await scanReleaseTable(m, t, cols as never, (rows) => { for (const r of rows) if (c++ < 4) console.log('ROW', t, plain(r)); if (c >= 4) throw new Error('stop'); }); } catch (e) { if ((e as Error).message !== 'stop') console.log('ERR', t, (e as Error).message); } }
