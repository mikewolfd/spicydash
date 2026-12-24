import { getLiveManifest } from '../src/server/manifestService.ts';
import { readFullTableColumns, openReleaseTableParts, scanReleaseTable } from '../src/server/core/parquetSlice.ts';
const J = (v: any) => JSON.stringify(v, (_, x) => typeof x === 'bigint' ? Number(x) : x);
const m = await getLiveManifest();
const ed = (await readFullTableColumns(m, 'uscode_editions', ['edition_id', 'release_point', 'title', 'metadata_json'])).rows as any[];
const newest = ed.map((e) => e.release_point).filter(Boolean).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))[0]; console.log('X NEW', newest);
const ids = new Map(ed.filter((e) => e.release_point === newest).map((e) => [e.edition_id, e.title]));
console.log('X META', J(ed.find((e) => e.release_point === newest && e.title === '5')));
const parts = await openReleaseTableParts(m, 'uscode_edition_sections');
for (const { meta } of parts) { const g = meta.row_groups[40]; for (const c of g.columns) console.log('X CHUNK', (c as any).meta_data.path_in_schema, (c as any).offset_index_offset, (c as any).meta_data.codec, Number(c.meta_data!.total_compressed_size), Number(c.meta_data!.total_uncompressed_size)); }
const ctx = new Map<string, number>(); let len = 0, n = 0, dup = 0; const caps = [1500, 2500, 4000, 8000]; const tot = caps.map(() => 0); const seen = new Set<string>(); const lens: number[] = [];
await scanReleaseTable(m, 'uscode_edition_sections', ['edition_id', 'native_identifier', 'source_context', 'body_text'], (rows: any[]) => {
  for (const r of rows) { if (!ids.has(r.edition_id)) continue; ctx.set(r.source_context, (ctx.get(r.source_context) ?? 0) + 1); if (r.source_context !== 'main-body-candidate') continue;
    const t = String(r.body_text ?? ''); n++; len += t.length; lens.push(t.length); caps.forEach((c, i) => { tot[i] += Math.min(c, t.length); });
    if (seen.has(r.native_identifier)) { dup++; if (dup < 6) console.log('X DUP', r.native_identifier, J(t.slice(0, 150))); } seen.add(r.native_identifier);
    if (/\/t(5\/s702|5\/s551|28\/s1331|42\/s1983|42\/s4321|7\/s2023)$/.test(r.native_identifier)) console.log('X TEXT', r.native_identifier, t.length, J(t.slice(0, 1800)));
    if (n % 9000 === 0) console.log('X RAND', r.native_identifier, J(t.slice(0, 500))); }
});
lens.sort((a, b) => a - b);
console.log('X SIZE', n, len, 'dup', dup, J([...ctx]), 'caps', J(caps.map((c, i) => [c, tot[i]])), 'median', lens[n >> 1], 'p90', lens[Math.floor(n * .9)], 'max', lens.at(-1), 'empty', lens.filter((l) => l < 5).length);
const st = (await readFullTableColumns(m, 'uscode_edition_structure', ['edition_id', 'observation_kind', 'native_identifier', 'native_label', 'native_status', 'source_observation_json'])).rows as any[];
for (const r of st.filter((r) => ids.has(r.edition_id) && /\/t5\/(s702|.*ch7|s30b)$/.test(r.native_identifier ?? '')).slice(0, 4)) console.log('X STRUCT', J(r).slice(0, 1500));
const docks = (await readFullTableColumns(m, 'court_dockets', ['cause'])).rows as any[]; let hit = 0, bad = new Map<string, number>(), none = 0;
for (const { cause } of docks) { const x = String(cause ?? '').match(/^(\d{1,2}):\s*0*(\d+[a-z]*)/i); if (!x) { none++; continue; } const id = `/us/usc/t${Number(x[1])}/s${x[2].toLowerCase()}`; if (seen.has(id)) hit++; else bad.set(cause, (bad.get(cause) ?? 0) + 1); }
console.log('X CAUSES', hit, 'none', none, J([...bad].sort((a, b) => b[1] - a[1]).slice(0, 40)));
