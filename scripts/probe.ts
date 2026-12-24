import { openReleaseTableParts, scanReleaseTable } from '../src/server/core/parquetSlice.ts';
import { getLiveManifest } from '../src/server/manifestService.ts';
import { describeSourcePart } from '../src/server/core/sourceBlocks.ts';
import { isOrganizationParty } from '../src/server/dossiers/definedRecords/agencyLawsuit.ts';
const m = await getLiveManifest();
const t = (x: unknown) => JSON.stringify(x, (_, v) => (typeof v === 'bigint' ? String(v) : v))?.slice(0, 400);
for (const [table, key, columns] of [['dockets', 'docket_id', ['docket_id', 'title']], ['fr_docket_links', 'docket_id', ['docket_id', 'title']], ['table3_records', 'act_key', ['act_key']], ['comments_index', 'docket_id', ['docket_id']]] as [string, string, string[]][]) {
  const [p] = await openReleaseTableParts(m, table);
  const d = describeSourcePart({ url: 'x', byteLength: 1 }, p.meta, key, columns)!;
  const bad = d.blocks.flatMap(([, a, b], i) => (a > b || (i > 0 && d.blocks[i - 1][2] > a) ? [`${d.blocks[i - 1]?.[2]} > ${a}..${b}`] : []));
  console.log('ORDER', table, d.blocks.length, 'bad', bad.length, bad.slice(0, 5).join(' ; '), 'lower', d.blocks.filter(([, a, b]) => a !== a.toUpperCase() || b !== b.toUpperCase()).slice(0, 4).map((b) => b.slice(1, 3)).join('|'));
}
let odd = 0; const odds: string[] = [];
const DOCKET = /^[A-Z]{2,6}(?:-[A-Z0-9]{2,6}){0,3}-\d{4}(?:-[A-Z]{1,4}){0,2}-\d{3,6}$/;
await scanReleaseTable(m, 'dockets', ['docket_id'], (rows) => { for (const r of rows) if (!DOCKET.test(String(r.docket_id))) { odd++; if (odd % 60 === 1) odds.push(String(r.docket_id)); } });
console.log('DOCKETS odd', odd, odds.slice(0, 60).join(' '));
const am = new Map<string, number>(); let shown = 0;
await scanReleaseTable(m, 'roll_call_votes', ['vote_id', 'bill_id', 'amendments', 'question'], (rows) => { for (const r of rows) { const a = r.amendments as Record<string, unknown>[] | null; if (!a?.length) continue; const k = String(r.vote_id).split('-').slice(0, 2).join('-'); am.set(k, (am.get(k) ?? 0) + 1); if (shown++ % 700 === 3) console.log('VOTE', r.vote_id, r.bill_id, t(a)); } });
console.log('VOTES with amendments', t([...am]));
const keys: string[] = []; await scanReleaseTable(m, 'table3_records', ['act_key', 'act_date', 'usc_title', 'usc_section', 'usc_section_key', 'usc_place', 'congress'], (rows) => { for (const r of rows) if (r.congress === '119' || /[a-z]/i.test(String(r.usc_title))) keys.push(t(r)!); });
console.log('T3', keys.length, keys.filter((_, i) => i % 400 === 0).join('\n'));
await scanReleaseTable(m, 'fr_docket_links', ['docket_id', 'title', 'document_number'], (() => { let n = 0; let none = 0; return (rows: Record<string, unknown>[]) => { for (const r of rows) { n++; if (!r.title) none++; } if (n > 1045000) console.log('FR no title', none, n); }; })());
const orgs = new Map<string, Set<string>>(); let withOrg = 0, all = 0, bytes = 0, kept = 0; const names: string[] = [];
const began = Date.now();
await scanReleaseTable(m, 'comments', ['docket_id', 'organization'], (rows) => { for (const r of rows) { all++; const o = String(r.organization ?? '').trim(); if (!o) continue; withOrg++; if (withOrg % 40000 === 1) names.push(o.slice(0, 50) + (isOrganizationParty(o) ? '+' : '-')); if (!isOrganizationParty(o)) continue; const set = orgs.get(String(r.docket_id)) ?? new Set(); orgs.set(String(r.docket_id), set); const k = o.toLowerCase(); if (!set.has(k)) { set.add(k); if (set.size <= 50) { kept++; bytes += o.length + 45; } } } });
console.log('COMMENTS', all, 'org', withOrg, 'dockets', orgs.size, 'pairs', [...orgs.values()].reduce((a, b) => a + b.size, 0), 'kept50', kept, 'MB', bytes / 1e6, 's', (Date.now() - began) / 1000);
console.log(names.join(' | '));
process.exit(0);
