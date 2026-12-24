import { columnBytes, openReleaseTableParts, scanReleaseTable } from '../src/server/core/parquetSlice.ts';
import { getLiveManifest } from '../src/server/manifestService.ts';
import { canReadFromSource, describeSourcePart } from '../src/server/core/sourceBlocks.ts';
const m = await getLiveManifest();
const want: [string, string, string[]][] = [
  ['irs990_filings', 'ein', ['ein', 'filing_id', 'organization_name', 'tax_year', 'return_type', 'tax_period_end', 'revenue_usd', 'expenses_usd', 'grants_paid_usd', 'return_id']],
  ['irs990_grants', 'ein', ['ein', 'filing_id', 'recipient_ein', 'recipient_name', 'purpose', 'cash_usd']],
  ['irs990_grants', 'recipient_ein', ['ein', 'filing_id', 'recipient_ein', 'recipient_name', 'purpose', 'cash_usd']],
  ['irs990_officers', 'ein', ['ein', 'filing_id', 'person_name', 'title', 'compensation_usd', 'related_compensation_usd']],
  ['irs_eo_bmf', 'ein', ['ein', 'name', 'city', 'state', 'subsection_code', 'ntee_code', 'ruling_month', 'asset_amount', 'income_amount', 'revenue_amount', 'deductibility_code', 'foundation_code']],
];
const t = (v: unknown) => (v instanceof Uint8Array ? new TextDecoder().decode(v) : String(v));
for (const [table, key, columns] of want) {
  const parts = await openReleaseTableParts(m, table);
  const groups = parts.flatMap((p) => p.meta.row_groups);
  const d = parts.map(({ file, meta }) => describeSourcePart({ url: 'x', byteLength: file.byteLength }, meta, key, columns));
  const total = parts.reduce((a, p) => a + p.file.byteLength, 0);
  const range = [...groups.slice(0, 2), ...groups.slice(-1)].map((g) => { const s = g.columns.find((x) => x.meta_data?.path_in_schema[0] === key)?.meta_data?.statistics; return `${t(s?.min_value)}..${t(s?.max_value)}`; });
  console.log(`SIZE ${table}[${key}] ${((await columnBytes(m, table, columns)) / 1e6).toFixed(1)}MB of ${(total / 1e6).toFixed(0)}MB files=${parts.length} groups=${groups.length} rows=${groups.reduce((a, g) => a + Number(g.num_rows), 0)} direct=${d.every(Boolean) && canReadFromSource(d as never)} ${range.join(' ; ')} url=${m.byTableName[table].url}`);
}
const tally = new Map<string, number>(); let n = 0;
await scanReleaseTable(m, 'irs990_filings', ['ein', 'organization_name', 'tax_year', 'return_type', 'revenue_usd'], (rows) => { for (const r of rows) { const k = `${String(r.tax_year)}/${String(r.return_type)}`; tally.set(k, (tally.get(k) ?? 0) + 1); if (Number(r.revenue_usd) > 1e10 && n++ < 25) console.log('BIG', JSON.stringify(r, (_, v) => typeof v === 'bigint' ? Number(v) : v)); } });
console.log('YEARS', JSON.stringify([...tally].sort()));
