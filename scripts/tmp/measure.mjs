import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
const top = process.argv[2]; const dirs = [];
(function find(d, n) { for (const e of fs.readdirSync(d, { withFileTypes: true })) if (e.isDirectory()) { if (e.name === 'data') dirs.push(path.join(d, e.name)); else if (n < 4) find(path.join(d, e.name), n + 1); } })(top, 0);
const root = dirs[0]; console.log(process.version, root);
const all = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? all(path.join(d, e.name)) : [path.join(d, e.name)]);
const B = zlib.constants;
const ways = { gz6: (b) => zlib.gzipSync(b), gz9: (b) => zlib.gzipSync(b, { level: 9 }), zstd19: (b) => zlib.zstdCompressSync(b, { params: { [B.ZSTD_c_compressionLevel]: 19 } }), br9: (b) => zlib.brotliCompressSync(b, { params: { [B.BROTLI_PARAM_QUALITY]: 9, [B.BROTLI_PARAM_SIZE_HINT]: b.length } }), br11: (b) => zlib.brotliCompressSync(b, { params: { [B.BROTLI_PARAM_SIZE_HINT]: b.length } }) };
const folders = {};
for (const f of all(root)) { const p = path.relative(root, f).split(path.sep); (folders[p[0] === 'lookups' ? p.slice(0, 2).join('/') : p[0]] ??= []).push(f); }
const rows = Object.entries(folders).map(([k, fs_]) => [k, fs_, fs_.reduce((a, f) => a + fs.statSync(f).size, 0)]).sort((a, b) => b[2] - a[2]);
for (const [k, files, bytes] of rows.slice(0, 40)) {
  const step = Math.max(1, Math.floor(files.length / 60)); const sample = files.filter((_, i) => i % step === 0);
  let raw = 0, now = 0; const out = {}, ms = {};
  for (const f of sample) { const g = fs.readFileSync(f); now += g.length; const b = zlib.gunzipSync(g); raw += b.length;
    for (const [w, fn] of Object.entries(ways)) { const t = performance.now(); out[w] = (out[w] ?? 0) + fn(b).length; ms[w] = (ms[w] ?? 0) + performance.now() - t; } }
  console.log(k.padEnd(40), 'files', files.length, 'MB', (bytes / 1e6).toFixed(1), 'raw x', (raw / now).toFixed(1), Object.keys(ways).map((w) => `${w} ${(100 * out[w] / now).toFixed(1)}% ${(raw / 1e3 / ms[w]).toFixed(1)}MB/s`).join(' | '));
}
const ec = all(path.join(root, 'entity-connections')); const at = new Map(); let ents = 0, rowsN = 0, few = 0;
const load = (f) => JSON.parse(zlib.gunzipSync(fs.readFileSync(f)));
for (const f of ec) { const n = parseInt(path.basename(f), 16); Object.keys(load(f).entities).forEach((id, i) => at.set(id, n * 4096 + i)); }
const tot = { now: 0, plain: 0, refs: 0, refsNoName: 0, br: 0 };
ec.filter((_, i) => i % 16 === 0).forEach((f) => { const d = load(f); tot.now += fs.statSync(f).size;
  for (const e of Object.values(d.entities)) { ents++; for (const g of e.groups) { rowsN += g.rows.length; for (const r of g.rows) { if (r[1] === null) few++; } } }
  tot.plain += zlib.gzipSync(JSON.stringify(d)).length;
  for (const e of Object.values(d.entities)) for (const g of e.groups) for (const r of g.rows) r[0] = at.get(r[0]) ?? r[0];
  const t = JSON.stringify(d); tot.refs += zlib.gzipSync(t).length; tot.br += zlib.brotliCompressSync(t).length;
  for (const e of Object.values(d.entities)) for (const g of e.groups) for (const r of g.rows) r[1] = null;
  tot.refsNoName += zlib.gzipSync(JSON.stringify(d)).length; });
console.log('names', at.size, 'sample entities', ents, 'rows', rowsN, 'without name', few, tot);
