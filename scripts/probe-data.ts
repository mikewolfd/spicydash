import { columnBytes, readFullTableColumns, scanReleaseTable } from '../src/server/core/parquetSlice.ts';
import { getLiveManifest } from '../src/server/manifestService.ts';
const m = await getLiveManifest();
type R = Record<string, unknown>;
const all: R[] = [];
await scanReleaseTable(m, 'cfr_sections', ['granule_id', 'part_granule', 'package_id', 'cfr_ref', 'title', 'part', 'section', 'heading', 'structure_level', 'edition_year'], (rows) => { all.push(...(rows as R[])); });
const heads = all.filter((r) => r.section == null);
console.log('heads', heads.length, 'granule true', all.filter((r) => r.part_granule === true).length, 'distinct parts', new Set(all.map((r) => `${r.title}-${r.part}`)).size, 'with granule', new Set(all.filter((r) => r.part_granule === true).map((r) => `${r.title}-${r.part}`)).size);
for (const [t, p] of [['10', '1'], ['40', '60'], ['49', '232'], ['42', '405'], ['14', '39']]) {
  const own = all.filter((r) => String(r.title) === t && String(r.part) === p);
  console.log('PART', t, p, own.length, JSON.stringify(own.slice(0, 8)), JSON.stringify(own.filter((r) => r.part_granule === true).slice(0, 5)), 'years', JSON.stringify([...new Set(own.map((r) => r.edition_year))]));
}
const refs = new Map<string, number>();
await scanReleaseTable(m, 'federal_register_cfr_references', ['title', 'part', 'document_number'], (rows) => { for (const r of rows as R[]) { const k = `${r.title}-${r.part}`; refs.set(k, (refs.get(k) ?? 0) + 1); } });
const known = new Set(all.map((r) => `${r.title}-${r.part}`));
console.log('REFS', refs.size, 'known', [...refs.keys()].filter((k) => known.has(k)).length, JSON.stringify([...refs].sort((a, b) => b[1] - a[1]).slice(0, 25)), 'unknown', JSON.stringify([...refs].filter(([k]) => !known.has(k)).sort((a, b) => b[1] - a[1]).slice(0, 15)));
console.log('BYTES', await columnBytes(m, 'federal_register_cfr_references', ['document_number', 'title', 'part']), await columnBytes(m, 'cfr_sections', ['cfr_ref', 'title', 'part', 'section', 'heading']));
const { rows: h } = await readFullTableColumns<R>(m, 'house_disbursements_summary', ['report_year', 'report_quarter', 'row_kind', 'organization', 'program', 'description', 'ytd_amount', 'qtd_amount', 'report_period_start', 'report_period_end', 'issue_codes']);
const cole = h.filter((r) => /TOM COLE/.test(String(r.organization)) && [2024, 2025, 2026].includes(Number(r.report_year)));
for (const r of cole.slice(0, 60)) console.log('COLE', JSON.stringify(r));
console.log('ORGS', JSON.stringify([...new Set(h.filter((r) => Number(r.report_year) === 2026).map((r) => String(r.organization)))]));
console.log('ORGS2019', JSON.stringify([...new Set(h.filter((r) => Number(r.report_year) === 2019).map((r) => String(r.organization)))].slice(0, 80)));
console.log('KINDS', JSON.stringify([...new Set(h.map((r) => `${r.report_year}/${r.report_quarter}/${r.row_kind}`))]));
