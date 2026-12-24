import { getLiveManifest } from '../src/server/manifestService.ts';
import { readFullTableColumns } from '../src/server/core/parquetSlice.ts';
import { ALL_ARCHETYPES } from '../src/data/archetypeRegistry.ts';
import { DEFINED_BUILDERS } from '../src/server/dossiers/definedRecords/index.ts';
import { isOrganizationParty } from '../src/server/dossiers/definedRecords/agencyLawsuit.ts';
import { RECORD_DEFINITIONS } from '../src/data/recordDefinitions.ts';
const m = await getLiveManifest();
const show = (x: unknown) => console.log(JSON.stringify(x, (_k, v) => (typeof v === 'bigint' ? Number(v) : typeof v === 'string' ? v.slice(0, 260) : v)));
const pages: [string, string][] = [['gao-report', 'gao-26-107738'], ['gao-report', 'GAO-25-107041'], ['gao-report', '163247'], ['roll-call-vote', '119-house-1-145'], ['roll-call-vote', '119-senate-1-372'], ['roll-call-vote', '119-senate-1-506'], ['roll-call-vote', '118-house-1-20'], ['agency-lawsuit', '71669995'], ['agency-lawsuit', '4178996'], ['nomination', '119-pn-129-10'], ['nomination', '119-pn-12-2'], ['fcc-proceeding', '26-133'], ['fcc-proceeding', 'RM-11426'], ['crs-report', 'IF10590'], ['crs-report', 'r43083']];
for (const [type, key] of pages) {
  try {
    const t0 = Date.now();
    const d = await (DEFINED_BUILDERS as any)[type](ALL_ARCHETYPES.find((a) => a.id === type)!, key, 'parent');
    show(d && { ms: Date.now() - t0, k: d.key, t: d.title, sub: d.subtitle, sum: d.plainSummary, f: d.identifiers.map((i: any) => [i.label, i.value, i.destination?.key ?? i.href]), st: d.stats.map((x: any) => [x.label, x.value, x.plainNote]), l: d.externalLinks });
    for (const t of d?.tables ?? []) show([t.id, t.subtitle, t.scopeNote, t.coverage, t.rows.length, t.rows.slice(0, 2).map((r: any) => [r.cells, r.cellDestinations, r.cellSubtext, r.cellHrefs])]);
  } catch (e) { console.log('{FAILED}', type, key, String(e)); }
}
const all = async (t: string, c: string[]) => (await readFullTableColumns(m, t, c)).rows as any[];
const parties = [...new Set((await all('court_dockets', ['parties'])).flatMap((r) => r.parties ?? []))] as string[];
show({ parties: parties.length, orgs: parties.filter(isOrganizationParty).length });
show(parties.filter(isOrganizationParty).filter((_, i) => i % 211 === 0).slice(0, 60)); show(parties.filter((p) => !isOrganizationParty(p)).filter((_, i) => i % 397 === 0).slice(0, 60));
const shape = (type: keyof typeof RECORD_DEFINITIONS, ids: string[], hint = '') => { const d = RECORD_DEFINITIONS[type]; const bad = ids.filter((i) => !d.keyShape.test(i)); const u = ids.filter((i) => d.toKey(i)?.toLowerCase() !== i.toLowerCase()); show([type, ids.length, 'bad shape', bad.length, bad.slice(0, 15), 'not read', u.length, u.slice(0, 400).filter((_, i) => i % 40 === 0), hint]); };
shape('gao-report', (await all('gao_reports', ['report_id'])).map((r) => r.report_id));
shape('crs-report', (await all('crs_reports', ['report_id'])).map((r) => r.report_id));
shape('fcc-proceeding', (await all('fcc_proceedings', ['name'])).map((r) => r.name));
shape('nomination', (await all('nominations', ['nomination_id'])).map((r) => r.nomination_id));
shape('roll-call-vote', (await all('roll_call_votes', ['vote_id'])).map((r) => r.vote_id));
const voters = new Set((await all('member_votes', ['bioguide_id'])).map((r) => r.bioguide_id)); const mem = new Set((await all('members', ['bioguide_id'])).map((r) => r.bioguide_id));
show({ voters: voters.size, members: mem.size, votersListed: [...voters].filter((v) => mem.has(v)).length });
const tr = new Set((await all('hearing_transcripts', ['package_id'])).map((r) => r.package_id));
for (const t of Object.keys(m.byTableName).filter((n) => /witness/.test(n))) { try { const w = (await all(t, ['package_id'])).map((r) => r.package_id).filter(Boolean); show([t, w.length, w.filter((x) => tr.has(x)).length]); } catch (e) { show([t, String(e).slice(0, 80)]); } }
const st = await all('gao_recommendations', ['status', 'listed_open']); show([...st.reduce((c, r) => c.set(`${r.status}|${r.listed_open}`, (c.get(`${r.status}|${r.listed_open}`) ?? 0) + 1), new Map())]);
