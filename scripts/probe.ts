import { launchGateBrowser, waitUntilSettled } from './browserGate.ts';
const HASHES = ['entity/gao-report/gao-26-107738','entity/agency-lawsuit/71669995','entity/usc-section/33-usc-1251'];
const TYPES = ['healthcare-provider','nonprofit-527'];
const target = { baseUrl: 'https://spicygov.ai', close: async () => {} };
const browser = await launchGateBrowser();
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
for (const hash of HASHES) {
  await page.goto('about:blank');
  await page.goto(`${target.baseUrl}/#/${hash}`);
  await waitUntilSettled(page);
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: 390, height: Math.min(height, 2600) });
  const shot = await page.screenshot({ type: 'jpeg', quality: 45 });
  await page.setViewportSize({ width: 390, height: 844 });
  console.log(`SHOT ${hash.replaceAll('/', '_')} ${height} ${shot.toString('base64')}`);
}
for (const type of TYPES) {
  await page.goto('about:blank');
  await page.goto(`${target.baseUrl}/#/records/${type}`);
  await waitUntilSettled(page);
  console.log(`TEXT ${type}: ${(await page.locator('main').innerText()).replace(/\s*\n\s*/g, ' | ').slice(0, 520)}`);
}
await browser.close();
await target.close();

const { scanReleaseTable } = await import('../src/server/core/parquetSlice.ts');
const { getLiveManifest } = await import('../src/server/manifestService.ts');
const m = await getLiveManifest();
type R = Record<string, unknown>;
const j = (v: unknown, n = 300) => JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? String(x) : x))?.slice(0, n);
const cnt = async (t: string, cols: string[], f: (r: R) => void) => { await scanReleaseTable(m, t, cols, (rows) => rows.forEach(f)); };
const firsts = new Map<string, number>(); let g = 0;
await cnt('gao_decisions', ['decision_number', 'b_numbers', 'url', 'decision_type', 'title', 'decision_status', 'topics'], (r) => { const k = String((r.b_numbers as string[])?.[0] ?? r.decision_number); firsts.set(k, (firsts.get(k) ?? 0) + 1); if (r.decision_type !== 'Bid Protest Decision' && g++ % 45 === 0) console.log('GAO', j(r)); });
console.log('GAO dup first', [...firsts].filter(([, n]) => n > 1).length, j([...firsts].filter(([, n]) => n > 1).slice(0, 8)));
const ids = new Map<string, number>(); let q = 0;
await cnt('fec_legal_matters', ['record_id', 'matter_type', 'native_matter_id', 'title', 'description', 'status', 'mur_type', 'final_determination_amount', 'payment_amount', 'committee_id', 'is_pending', 'reported_cycle', 'source_url'], (r) => { const k = r.matter_type + ':' + r.native_matter_id; ids.set(k, (ids.get(k) ?? 0) + 1); if (q++ % 14 === 0) console.log('FEC', j(r, 500)); });
console.log('FEC ids', ids.size, j([...ids.keys()], 3000));
const ev: Record<string, number> = {}; await cnt('fec_legal_events', ['matter_record_id', 'event_type', 'event_date', 'description', 'actor_name', 'vote_type', 'respondent_name', 'amount', 'amount_kind'], (r) => { const k = String(r.event_type); if (k !== 'document_date' && (ev[k] = (ev[k] ?? 0) + 1) < 5) console.log('EV', j(r, 500)); });
let open = 0, recent = 0; const today = new Date(); const year = new Date(Date.now() - 365 * 864e5);
let gr = 0; await cnt('grants_opportunity_observations', ['opportunity_id', 'close_date', 'post_date', 'archive_date', 'notice_type', 'description', 'title', 'agency_name', 'agency_code', 'assistance_listing_numbers_json', 'value_statuses_json', 'cost_sharing_or_matching_requirement'], (r) => { const c = r.close_date as Date | null, p = r.post_date as Date | null; if (c && c >= today) open++; if (p && p >= year) recent++; if (c && c >= today && gr++ % 200 === 0) console.log('GRANT', j(r, 900)); });
console.log('GRANTS open', open, 'past year', recent);
const strip = (s: unknown) => String(s ?? '').replaceAll(/\{https:[^}]*\}/g, '').replaceAll(/\\n\s*/g, '').replaceAll(/,"namespace_declarations":\[\],"path":\[[\d,]*\]/g, '');
let o = 0; const types = new Map<string, number>(); await cnt('ofac_entity_observations', ['snapshot_id', 'selected_list', 'entity_id', 'entity_type_raw', 'primary_names_json', 'programs_json', 'addresses_json', 'relationships_json', 'features_json', 'list_memberships_json', 'legal_authorities_json'], (r) => { const k = r.selected_list + '/' + r.entity_type_raw; types.set(k, (types.get(k) ?? 0) + 1); if (o++ % 4000 === 77) for (const c of ['programs_json', 'addresses_json', 'relationships_json', 'features_json', 'list_memberships_json', 'legal_authorities_json']) console.log('OFAC', r.entity_id, r.primary_names_json, c, strip(r[c]).slice(0, 1600)); });
console.log('OFAC types', j([...types]));
process.exit(0);
