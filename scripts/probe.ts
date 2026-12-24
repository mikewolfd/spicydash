import { getLiveManifest } from '../src/server/manifestService.ts';
import { readFullTableColumns } from '../src/server/core/parquetSlice.ts';
const m = await getLiveManifest();
const e = m.byTableName['gao_reports'] as any; console.log('SCHEMA', JSON.stringify(e).slice(0, 3000));
const rows = (await readFullTableColumns(m, 'gao_reports', ['report_id', 'published_date', 'abstract'])).rows as any[];
const txt = (r: any) => String(r.abstract ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const by = new Map<string, any>();
for (const r of rows) { const y = String(new Date(r.published_date).getUTCFullYear()); const d = by.get(Number(y) >= 2015 ? y : 'old') ?? { n: 0, none: 0, cut: 0, long: 0, max: 0 }; const t = txt(r); d.n++; if (!t) d.none++; if (/(\.\.\.|…)$/.test(t)) d.cut++; if (t.length > 1500) d.long++; d.max = Math.max(d.max, t.length); by.set(Number(y) >= 2015 ? y : 'old', d); }
console.log('YEARS', JSON.stringify([...by].sort()));
console.log('MISS', JSON.stringify(txt(rows.find((r) => r.report_id === 'gao-26-107738'))));
for (const r of rows.filter((r) => /(\.\.\.|…)$/.test(txt(r))).slice(0, 5)) console.log('CUT', r.report_id, txt(r).length, txt(r).slice(-80));
for (const r of rows.filter((r) => txt(r).length > 1500).slice(0, 3)) console.log('LONG', r.report_id, String(r.abstract).slice(0, 1200));
const rec = (await readFullTableColumns(m, 'gao_recommendations', ['comments', 'recommendation'])).rows as any[];
for (const c of ['comments', 'recommendation']) { const l = rec.map((r) => String(r[c] ?? '').length).sort((a, b) => a - b); console.log('REC', c, l[l.length >> 1], l[Math.floor(l.length * 0.9)], l.at(-1), l.filter((x) => x > 600).length, l.length); }
const topics = (await readFullTableColumns(m, 'gao_reports', ['agencies', 'topics'])).rows as any[];
