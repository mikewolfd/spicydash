// Temporary: sizes needed to choose the static layout.
import { gzipSync } from 'node:zlib';
import { getArchetypeDossier } from '../../src/server/dossiers/registry.ts';
import { getMultiCatalogData } from '../../src/server/graph/graphStore.ts';
import { getLiveManifest, getCatalogManifest } from '../../src/server/manifestService.ts';
import { REFSPEC_POINTER_URL, SPICYENTITIES_POINTER_URL, SPICYGOV_POINTER_URL } from '../../src/config/catalogUrls.ts';
import { SAMPLE_RECORDS } from '../sampleRecords.ts';
import { readFullTableColumns, openReleaseTableParts } from '../../src/server/core/parquetSlice.ts';

const kb = (v: unknown) => { const s = JSON.stringify(v); return `${(s.length / 1024).toFixed(1)}KB gz ${(gzipSync(s).length / 1024).toFixed(1)}KB`; };
for (const origin of ['https://spicygov.ai', 'https://mikewolfd.github.io', 'http://localhost:3000']) {
  const res = await fetch(SPICYGOV_POINTER_URL, { headers: { Origin: origin, Range: 'bytes=0-9' } });
  console.log('CORS', origin, res.status, JSON.stringify(Object.fromEntries(res.headers)));
  await res.arrayBuffer();
}
for (const [n, u] of [['refspec', REFSPEC_POINTER_URL], ['entities', SPICYENTITIES_POINTER_URL], ['spicygov', SPICYGOV_POINTER_URL]]) {
  const m = await getCatalogManifest(u);
  console.log(`\n== ${n} ${m.tableCount} tables ${m.totalRows} rows`);
  for (const [t, e] of Object.entries(m.byTableName)) {
    const b = (e.parts ?? []).reduce((s, p) => s + (p.byteLength ?? 0), 0);
    console.log(`T ${t} rows=${e.rowCount} mb=${(b / 1e6).toFixed(1)} parts=${e.parts?.length}`);
  }
}
const t0 = Date.now();
const d = await getMultiCatalogData();
console.log('graph s', (Date.now() - t0) / 1000, 'edges', d.edges.length, 'orgs', d.orgMetaById.size, 'inactive', d.inactiveNames.size, 'people', d.people.byId.size, 'withEdges', d.edgeCountByEntityId.size, 'ext', d.externalEntityIdMap.size, 'acts', d.popularActs.length, 'concepts', d.atlasConcepts.length, 'agencies', d.agencies.length, 'committees', d.congressionalCommittees.length);
const kinds = new Map<string, number>(); const kindsE = new Map<string, number>();
for (const o of d.orgMetaById.values()) { kinds.set(o.orgKind, (kinds.get(o.orgKind) ?? 0) + 1); if (d.edgeCountByEntityId.get(o.orgId)) kindsE.set(o.orgKind, (kindsE.get(o.orgKind) ?? 0) + 1); }
console.log('orgKinds', JSON.stringify([...kinds]), 'with edges', JSON.stringify([...kindsE]));
const m = await getLiveManifest();
const test = async (a: string, k: string) => {
  const s = Date.now();
  try { const r = await getArchetypeDossier(a as never, k); const first = Date.now() - s; const s2 = Date.now(); await getArchetypeDossier(a as never, k); console.log('D', a, k, r.notFound ? 'NOTFOUND' : r.title.slice(0, 40), `first ${first}ms again ${Date.now() - s2}ms`, kb(r)); }
  catch (e) { console.log('D', a, k, 'ERR', String(e)); }
};
for (const r of SAMPLE_RECORDS) await test(r.archetype, r.key);
const { rows } = await readFullTableColumns<Record<string, unknown>>(m, 'congress_bills', ['bill_id']);
const pick = (l: string[], n: number) => Array.from({ length: n }, (_, i) => l[Math.floor(((i + 0.37) * l.length) / n)]);
for (const k of pick(rows.map((r) => String(r.bill_id)), 25)) await test('bill-diff', k);
for (const k of pick([...d.orgMetaById.keys()], 15)) await test('corporate-family', k);
for (const k of pick([...d.orgMetaById.keys()].filter((i) => d.edgeCountByEntityId.get(i)), 15)) await test('corporate-family', k);
for (const k of pick([...d.people.byId.keys()], 10)) await test('lobbyist-witness', k);
for (const t of ['bill_actions', 'bill_committees', 'bill_subjects', 'cms_medicare_provider', 'usaspending_transactions', 'usaspending_recipients', 'member_votes', 'congress_bills'])
  try { const p = await openReleaseTableParts(m, t); console.log('RG', t, p.map((x) => x.meta.row_groups.length).join(','), 'cols', p[0].meta.row_groups[0].columns.map((c) => `${c.meta_data?.path_in_schema.join('.')}:${(p.reduce((s, x) => s + x.meta.row_groups.reduce((q, g) => q + Number(g.columns.find((y) => y.meta_data?.path_in_schema.join('.') === c.meta_data?.path_in_schema.join('.'))?.meta_data?.total_compressed_size ?? 0), 0), 0) / 1e6).toFixed(1)}`).join(' ')); } catch (e) { console.log('RG', t, String(e)); }
process.exit(0);
