import { openReleaseTableParts, scanReleaseTable } from '../src/server/core/parquetSlice.ts';
import { getLiveManifest } from '../src/server/manifestService.ts';
const m = await getLiveManifest();
const names = Object.keys(m.byTableName);
console.log('ALL', names.length, names.map((n) => `${n}:${m.byTableName[n].rowCount}`).join(' '));
const want = names.filter((n) => /^(committee_reports|treat|house_communications|senate_communications|press_releases|foreign_assist|state_program_app|court_opinion_clusters|fda_|drug|patent|inspector|ig_|oig|epa_|recall|crs_)/.test(n)).slice(0, 26);
for (const t of want) {
  const parts = await openReleaseTableParts(m, t);
  const cols = parts[0].meta.schema.filter((c) => !c.num_children && c.name !== 'element').map((c) => c.name);
  const real = [...new Set(parts[0].meta.row_groups[0].columns.map((c) => c.meta_data!.path_in_schema[0]))];
  const bytes = parts.reduce((a, p) => a + p.file.byteLength, 0);
  console.log('TABLE', t, m.byTableName[t].rowCount, (bytes / 1e6).toFixed(1) + 'MB', real.join(','), cols.length);
  let k = 0;
  try { await scanReleaseTable(m, t, real, (rows) => { for (const r of [rows[0], rows[Math.floor(rows.length / 2)], rows.at(-1)]) if (k++ < 3) console.log('ROW', t, JSON.stringify(r, (_, v) => typeof v === 'bigint' ? Number(v) : typeof v === 'string' && v.length > 160 ? v.slice(0, 160) + '…' : v)); if (k >= 3) throw new Error('stop'); }); } catch (e) { if ((e as Error).message !== 'stop') console.log('ERR', t, (e as Error).message); }
}
process.exit(0);
