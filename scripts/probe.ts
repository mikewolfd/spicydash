import { getLiveManifest } from '../src/server/manifestService.ts';
import { readFullTableColumns } from '../src/server/core/parquetSlice.ts';
const m = await getLiveManifest();
const ed = (await readFullTableColumns(m, 'uscode_editions', ['edition_id', 'release_point', 'title', 'metadata_json'])).rows as any[];
const ids = new Map(ed.filter((e) => e.release_point === '119-138').map((e) => [e.edition_id, e.title]));
console.log('X TITLES', [...ids.values()].join(' ')); console.log('X META', ed.find((e) => e.release_point === '119-138' && e.title === '05')?.metadata_json);
const st = (await readFullTableColumns(m, 'uscode_edition_structure', ['edition_id', 'observation_kind', 'native_identifier', 'native_label', 'native_status', 'source_observation_json'])).rows as any[];
const mine = st.filter((r) => ids.has(r.edition_id));
for (const r of mine.filter((r) => /\/(t5\/s702|t5\/ptI\/ch7|t42\/s1983|t18\/s4208|t22\/s175|t42\/s290bb–22)$/.test(r.native_identifier ?? ''))) { const { ancestors, ...o } = JSON.parse(r.source_observation_json); console.log('X STRUCT', r.observation_kind, r.native_identifier, r.native_label, r.native_status, JSON.stringify(o).slice(0, 1500)); }
let noHead = 0; for (const r of mine) { const o = JSON.parse(r.source_observation_json); if (!o.headings?.length) noHead++; } console.log('X NOHEAD', noHead, mine.length);
const idk = mine.filter((r) => r.observation_kind === 'xml-section' && r.native_identifier).map((r) => r.native_identifier.match(/\/s([^/]+)$/)?.[1] ?? 'ODD ' + r.native_identifier); console.log('X ODD', idk.filter((s) => !/^\d+[a-z]*(?:[–-]\d+[a-z]*)*$/i.test(s)).slice(0, 60).join(' | '));
for (const [t, cols] of Object.entries({ congress_bills: ['bill_id', 'title', 'latest_action_date', 'latest_action_text'], hearings: null, scdb_cases: null, executive_order_observations: null, federal_register_documents: null } as Record<string, string[] | null>)) { const e = m.byTableName[t] as any; console.log('X T', t, e?.rowCount, e?.byteLength, JSON.stringify(e?.columns ?? null)?.slice(0, 500)); }
