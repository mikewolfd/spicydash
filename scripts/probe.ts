import { getLiveManifest } from '../src/server/manifestService.ts';
import { readFullTableColumns, openReleaseTableParts, columnBytes, readRowsByRowGroupKey } from '../src/server/core/parquetSlice.ts';
import { getMultiCatalogData } from '../src/server/graph/graphStore.ts';
import { resolvePopularActMatches } from '../src/server/dossiers/archetypes/popularActMatching.ts';
import { createApaDocketLookup } from '../src/server/explorers/datasets/loperBrightRiskExplorer.ts';
const J = (v: any) => JSON.stringify(v, (_, x) => typeof x === 'bigint' ? Number(x) : typeof x === 'string' ? x.slice(0, 260) : x);
const m = await getLiveManifest();
for (const t of ['uscode_edition_sections', 'uscode_editions', 'uscode_edition_structure', 'law_code_sections', 'law_sections']) {
  const e = m.byTableName[t] as any; console.log('TABLE', t, e.rowCount, e.byteLength, e.parts?.length);
  const parts = await openReleaseTableParts(m, t);
  const { meta } = parts[0]; console.log('GROUPS', meta.row_groups.length);
  console.log('COLS', meta.row_groups[0].columns.map((c: any) => `${c.meta_data.path_in_schema.join('.')}:${c.meta_data.total_compressed_size}`).join(' '));
  const cols = meta.schema.filter((s: any) => s.type !== undefined || s.num_children).slice(1).map((s: any) => s.name);
  try {
    const big = t === 'uscode_edition_sections' || t === 'law_sections';
    const light = meta.row_groups[0].columns.filter((c: any) => c.meta_data.path_in_schema.length === 1 && (!big || Number(c.meta_data.total_compressed_size) < 200000)).map((c: any) => c.meta_data.path_in_schema[0]);
    const rows = (await readFullTableColumns(m, t, light)).rows as any[];
    console.log('ROWS', t, rows.length, J(rows[0]), J(rows.at(-1)));
    const hit = rows.filter((r) => /(^|[^\d])5[^\d].*702$/.test(J([r.identifier, r.citation, r.section_id, r.title, r.title_number, r.section, r.section_number, r.code_section]).replace(/[",\]\[]/g, ' ').trim()));
    console.log('S702', hit.length, J(hit.slice(0, 5)).slice(0, 3000));
    for (const k of light) { const d = new Map(); for (const r of rows) d.set(String(r[k]), (d.get(String(r[k])) ?? 0) + 1); if (d.size < 80) console.log('VALS', k, [...d].slice(0, 60).map(([a, b]) => `${a}:${b}`).join(' ').slice(0, 700)); }
  } catch (e) { console.log('ERR', t, e); }
}
const docks = (await readFullTableColumns(m, 'court_dockets', ['cause', 'court_id', 'assigned_to', 'date_filed'])).rows as any[];
const multi = await getMultiCatalogData(); const acts = multi.popularActs; const look = createApaDocketLookup(multi);
const n = new Map<string, number>(); for (const r of docks) n.set(String(r.cause ?? ''), (n.get(String(r.cause ?? '')) ?? 0) + 1);
console.log('N', docks.length, 'distinct', n.size, 'acts', acts.length);
for (const [c, k] of [...n].sort((a, b) => b[1] - a[1]).slice(0, 70)) {
  const x = c.match(/^(\d{1,2}):\s*0*(\d+[a-z]*)\S*\s+(.+)$/i);
  console.log('CAUSE', k, c, '|', x ? resolvePopularActMatches(acts, x[3]).kind : '-', x ? resolvePopularActMatches(acts, `${Number(x[1])} U.S.C. ${x[2]}`).kind : '-');
}
console.log('APA', J(acts.filter((a) => /administrative procedure/i.test(a.name))).slice(0, 2500));
let jn = 0, js = 0, cs = 0; const miss = new Map<string, number>();
for (const r of docks) { if (look.courtById(String(r.court_id))) cs++; const j = String(r.assigned_to ?? ''); if (!j) continue; jn++; const d = r.date_filed instanceof Date ? r.date_filed.toISOString().slice(0, 10) : String(r.date_filed ?? ''); if (look.judgeOfCourt(j, String(r.court_id), d)) js++; else miss.set(j, (miss.get(j) ?? 0) + 1); }
console.log('JUDGES named', jn, 'linked', js, 'courts', cs); console.log('MISS', [...miss].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([a, b]) => `${a}:${b}`).join('; '));
console.log('CARTWRIGHT', J(look.judgeOfCourt('Tiffany M. Cartwright', 'wawd', '2025-10-16')));
