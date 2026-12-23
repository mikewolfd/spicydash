import { spawnSync } from 'node:child_process';
const page = process.argv[2];
const PAGES = ['member-of-congress/S000033','member-of-congress/M001135','bill-diff/119-hr-1','bill-diff/111-hr-3590','bill-diff/118-s-316','corporate-family/0000320193','corporate-family/BOEING','federal-agency/urn:ref:federal-register-agency:145','federal-rule/2060-AV16','court-case/2023-015','executive-order/14110','place-district/TX-07','congressional-committee/ssfi00','healthcare-provider/1003000126','nonprofit-527/52-1853330','hospital-research/050441','foreign-principal/JAPAN','federal-judge/1388686','popular-act/Clean Air Act','pac-committee/C00401224','hearing-video/CHRG-118hhrg50000',
 'votes/S000033','topic/health','explore/federal-budget','explore/awards-and-leases','explore/bill-version-changes','explore/lobbying-and-outside-spending','explore/federal-rulemaking','explore/medicare-medicaid-drugs','explore/supreme-court-cases','insight/federal-budget','activity/all','sources/all','preview/oira_reviews'];
if (!page) {
  const real = globalThis.fetch;
  for (const origin of ['https://spicygov.ai', 'http://localhost:5173', 'https://example.org']) {
    for (const init of [{ method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'range' } }, { headers: { Origin: origin, Range: 'bytes=0-9' } }, { method: 'HEAD', headers: { Origin: origin } }]) {
      const res = await real('https://data.spicygov.ai/spicy-regs/current.json', init as RequestInit);
      console.log('CORS', origin, init.method ?? 'GET', res.status, JSON.stringify([...res.headers].filter(([k]) => /access|vary|range|cache|length|encoding|etag/.test(k))));
    }
  }
  const waiting = [...PAGES];
  for (const p of waiting) {
    const r = spawnSync('node', ['--max-old-space-size=5000', '--import', 'tsx', 'scripts/tmp/probe.ts', p], { encoding: 'utf8', timeout: 240000 });
    console.log(r.stdout.split('\n').filter((l) => /^(PAGE| {2})/.test(l)).join('\n') || `PAGE ${p} failed ${r.stderr.slice(-300)}`);
  }
  process.exit(0);
}
const real = globalThis.fetch;
let log = new Map<string, { n: number; bytes: number }>();
globalThis.fetch = async (input, init) => {
  const url = input instanceof Request ? input.url : String(input);
  const res = await real(input, init);
  const e = log.get(url) ?? { n: 0, bytes: 0 };
  e.n++;
  if ((init?.method ?? 'GET') !== 'HEAD') e.bytes += Number(res.headers.get('content-length') ?? 0);
  log.set(url, e);
  return res;
};
const { getMultiCatalogData } = await import('../../src/server/graph/graphStore.ts');
const report = (label: string, ms: number) => {
  const all = [...log].sort((a, b) => b[1].bytes - a[1].bytes);
  console.log(`PAGE ${label} ${(all.reduce((s, [, e]) => s + e.bytes, 0) / 1e6).toFixed(2)} MB ${all.reduce((s, [, e]) => s + e.n, 0)} requests ${(ms / 1000).toFixed(1)} s`);
  for (const [url, e] of all.slice(0, 14)) console.log(`   ${(e.bytes / 1e6).toFixed(2)} MB ${e.n}x ${new URL(url).pathname.slice(-90)}`);
  log = new Map();
};
let t = Date.now();
await getMultiCatalogData();
if (page.startsWith('member-of-congress/S')) report('(directory)', Date.now() - t);
log = new Map();
t = Date.now();
const [kind, ...rest] = page.split('/');
const key = rest.join('/');
let title: unknown = '';
if (kind === 'votes') title = (await (await import('../../src/server/dossiers/archetypes/memberVotes.ts')).getMemberVotes(key)).stats.length;
else if (kind === 'topic') title = (await (await import('../../src/server/crsTopicService.ts')).getCrsTopicBriefing(key))?.missingNotes;
else if (kind === 'explore') title = (await (await import('../../src/server/explorers/explorerService.ts')).loadPublishedExplorer(key)).rows.length;
else if (kind === 'insight') title = (await (await import('../../src/server/liveInsightsService.ts')).getLiveInsightById(key)).insight.title;
else if (kind === 'activity') title = Object.keys(await (await import('../../src/server/activity/feedService.ts')).getLiveActivityFeed()).length;
else if (kind === 'sources') title = (await (await import('../../src/server/sources/sourceCoverageService.ts')).getSourcesIndex()).sources.length;
else if (kind === 'preview') title = (await (await import('../../src/server/catalogPreviewService.ts')).getCatalogTablePreview(key))?.columns.length;
else {
  const d = await (await import('../../src/server/dossiers/registry.ts')).getArchetypeDossier(kind as never, key);
  title = `${d.title}${d.notFound ? ' NOT FOUND' : ''}`;
}
report(`${page} [${String(title).slice(0, 50)}]`, Date.now() - t);
process.exit(0);
