import { getLiveManifest } from '../src/server/manifestService.ts';
import { readFullTableColumns, openReleaseTableParts, columnBytes } from '../src/server/core/parquetSlice.ts';
import { loadPopularActs } from '../src/server/graph/directoryReader.ts';
import { resolvePopularActMatches } from '../src/server/dossiers/archetypes/popularActMatching.ts';
const m = await getLiveManifest();
for (const t of ['us_code_sections', 'court_dockets', 'usc-popular-names']) {
  const e = m.byTableName[t] as any; console.log('TABLE', t, JSON.stringify(e)?.slice(0, 600));
  if (!e) continue;
  const parts = await openReleaseTableParts(m, t);
  for (const { file, meta } of parts.slice(0, 3)) {
    console.log('PART', file.byteLength, 'groups', meta.row_groups.length, 'rows', Number(meta.num_rows));
    console.log('COLS', meta.row_groups[0].columns.map((c: any) => `${c.meta_data.path_in_schema.join('.')}:${c.meta_data.total_compressed_size}`).join(' '));
    for (const g of meta.row_groups.slice(0, 4)) console.log('G', Number(g.num_rows), g.columns.filter((c: any) => /title|section|ident|id$|year/.test(c.meta_data.path_in_schema[0])).map((c: any) => `${c.meta_data.path_in_schema[0]}=${c.meta_data.statistics?.min_value}..${c.meta_data.statistics?.max_value}`).join(' ').slice(0, 500));
  }
}
const all = m.byTableName as any; console.log('LAWTABLES', Object.keys(all).filter((k) => /usc|code|law|cfr|statut/i.test(k)).map((k) => `${k}:${all[k].rowCount}`).join(' '));
const docks = (await readFullTableColumns(m, 'court_dockets', ['cause', 'court_id', 'assigned_to'])).rows as any[];
const n = new Map<string, number>(); for (const r of docks) n.set(String(r.cause ?? ''), (n.get(String(r.cause ?? '')) ?? 0) + 1);
const acts = await loadPopularActs(); console.log('N', docks.length, 'distinct', n.size, 'acts', acts.length);
for (const [c, k] of [...n].sort((a, b) => b[1] - a[1]).slice(0, 70)) {
  const x = c.match(/^(\d{1,2}):\s*0*(\d+[a-z]*)\S*\s+(.+)$/i);
  const byName = x ? resolvePopularActMatches(acts, x[3]).kind : '-'; const byCite = x ? resolvePopularActMatches(acts, `${Number(x[1])} U.S.C. ${x[2]}`).kind : '-';
  console.log('CAUSE', k, c, '|', byName, byCite);
}
console.log('APA', JSON.stringify(acts.filter((a) => /administrative procedure/i.test(a.name))).slice(0, 1500));
try {
  const cols = (await openReleaseTableParts(m, 'us_code_sections'))[0].meta.schema.slice(1).map((s: any) => s.name); console.log('USCCOLS', cols.join(' '));
  const light = cols.filter((c: string) => !/text|content|note|html|xml|body/i.test(c)).slice(0, 14);
  const rows = (await readFullTableColumns(m, 'us_code_sections', light)).rows as any[];
  console.log('USC rows', rows.length, JSON.stringify(rows[0], (_, v) => typeof v === 'bigint' ? Number(v) : v));
  const ap = rows.filter((r) => String(r.title ?? r.title_number ?? r.usc_title) === '5' && String(r.section ?? r.section_number ?? r.usc_section) === '702'); console.log('S702', ap.length, JSON.stringify(ap.slice(0, 40), (_, v) => typeof v === 'bigint' ? Number(v) : v).slice(0, 4000));
  for (const c of cols) console.log('BYTES', c, await columnBytes(m, 'us_code_sections', [c]));
} catch (e) { console.log('ERR', e); }
