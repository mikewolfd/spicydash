import { openReleaseTableParts, scanReleaseTable } from '../src/server/core/parquetSlice.ts';
import { getLiveManifest } from '../src/server/manifestService.ts';
const m = await getLiveManifest();
const show = (r: unknown) => JSON.stringify(r, (_, v) => typeof v === 'bigint' ? Number(v) : typeof v === 'string' && v.length > 220 ? v.slice(0, 220) + '…' : v);
for (const t of ['sam_opportunity_observations', 'sam_exclusion_observations', 'fec_inaugural_donations', 'committee_reports']) {
  const parts = await openReleaseTableParts(m, t);
  const real = [...new Set(parts[0].meta.row_groups[0].columns.map((c) => c.meta_data!.path_in_schema[0]))];
  console.log('TABLE', t, (parts.reduce((a, p) => a + p.file.byteLength, 0) / 1e6).toFixed(1) + 'MB', real.join(','));
  let k = 0;
  try { await scanReleaseTable(m, t, real, (rows) => { for (const r of [rows[0], rows[Math.floor(rows.length / 2)], rows.at(-1)]) if (k++ < 3) console.log('ROW', t, show(r)); if (k >= 3) throw new Error('stop'); }); } catch (e) { if ((e as Error).message !== 'stop') console.log('ERR', t, (e as Error).message); }
}
const tally = new Map<string, number>(); const add = (k: string, n = 1) => tally.set(k, (tally.get(k) ?? 0) + n);
const egypt: unknown[] = []; const names = new Map<string, string>();
await scanReleaseTable(m, 'foreign_assistance_observations', ['snapshot_id', 'recipient_code', 'recipient_name', 'recipient_scope', 'region_name', 'income_group_name', 'fiscal_period', 'measure', 'dollar_basis', 'amount', 'amount_status', 'unit', 'reporting_status', 'agency_scope', 'program_scope', 'constant_dollar_base_year'], (rows) => { for (const r of rows) { for (const c of ['snapshot_id', 'recipient_scope', 'measure', 'dollar_basis', 'amount_status', 'unit', 'reporting_status', 'agency_scope', 'program_scope', 'constant_dollar_base_year', 'region_name']) add(`${c}=${String(r[c])}`); names.set(String(r.recipient_code), String(r.recipient_name)); if (r.recipient_name === 'Egypt' && Number(String(r.fiscal_period).replace(/\D/g, '')) >= 2023) egypt.push(r); } });
console.log('AID', show([...tally])); console.log('NAMES', names.size, show([...names].map((n) => n.join(':')))); for (const r of egypt.slice(0, 12)) console.log('EGYPT', show(r));
const fara = new Map<string, number>(); await scanReleaseTable(m, 'fara_foreign_principals', ['country'], (rows) => { for (const r of rows) fara.set(String(r.country), (fara.get(String(r.country)) ?? 0) + 1); }); console.log('FARA', show([...fara]));
process.exit(0);
