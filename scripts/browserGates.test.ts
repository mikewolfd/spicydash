import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { Window } from 'happy-dom';
import { findLoadingSigns, inPageCall, waitUntilSettled, type GateFailure } from './browserGate.ts';
import { buildIaRoutes, findCatalogProblems } from './check-ia.ts';
import {
  balancedSample,
  checkDashboardRows,
  checkLinksResolve,
  checkChartFilters,
  checkMergedSources,
  checkRecordClasses,
  collectRecordLinks,
  countCurrentJustices,
  findProfileTextProblems,
  findRowProblems,
} from './checkIaPart3.ts';
import { serveFolder, type SiteGet } from './checkSite.ts';
import { attachNetworkTracker, selectUxChecks } from './check-ux.ts';
import { buildRouteMatrix, describeViewProblems, parseVisualOptions, screenshotRoutes } from './check-visual.ts';
import {
  pageOf,
  clicksFromHome,
  findDistantPages,
  findIaProblems,
  iaPageSource,
  type IaPageFacts,
  type IaRoute,
} from './iaDomChecks.ts';
import { SAMPLE_RECORDS } from './sampleRecords.ts';
import {
  findComboboxProblems,
  findDirectProfileProblems,
  findDrawerProblems,
  findFocusProblems,
  findInternalColumns,
  findLostFilterProblems,
  findMatrixProblems,
  findNotFoundPageProblems,
  findScrollRestoreProblems,
} from './uxRules.ts';
import { visualAuditSource, type PageVisualAudit } from './visualAuditBrowserScript.ts';

/**
 * Runs page text on a simulated page. It has no layout engine, so sizes come from
 * `data-box="x y width height"`, and it drops colours it does not know, so a computed
 * background in another format comes from `data-background`, as Chromium would report it.
 */
function runInSimulatedPage<T>(html: string, source: string, width = 1280, height = 800): T {
  const win = new Window({ url: 'http://localhost:3000/#/page', width, height });
  win.document.write(html);
  win.HTMLElement.prototype.getBoundingClientRect = win.SVGElement.prototype.getBoundingClientRect = function (this: { getAttribute(n: string): string | null }) {
    const [x, y, w, h] = (this.getAttribute('data-box') ?? '0 0 200 50').split(' ').map(Number);
    return new win.DOMRect(x, y, w, h);
  };
  const context = vm.createContext({
    window: win,
    document: win.document,
    location: win.location,
    getComputedStyle: (el: Parameters<typeof win.getComputedStyle>[0]) => {
      const style = win.getComputedStyle(el);
      const background = el.getAttribute('data-background');
      return background ? new Proxy(style, { get: (target, key) => (key === 'backgroundColor' ? background : Reflect.get(target, key)) }) : style;
    },
    SVGElement: win.SVGElement,
    Node: win.Node,
  });
  // JSON copies the answer out of the other context, as the real browser does.
  return JSON.parse(vm.runInContext(`JSON.stringify(${source})`, context) as string) as T;
}

const shell = (main: string) =>
  `<html><head><title>Federal budget · GovData Atlas</title></head><body><main><h1>Federal budget</h1>${main}</main></body></html>`;

// --- Loading -------------------------------------------------------------------------

test('a page that still shows it is loading is never settled', () => {
  const signs = (html: string) => runInSimulatedPage<string[]>(html, inPageCall(findLoadingSigns, null));
  assert.deepEqual(signs(shell('<p>Outlays rose.</p>')), []);
  assert.match(signs(shell('<div class="animate-pulse"></div>'))[0], /placeholder/);
  assert.match(signs(shell('<section aria-busy="true"></section>'))[0], /busy/);
  assert.match(signs(shell('<p>Loading records…</p>'))[0], /Loading records/);
  assert.match(signs('<body><main></main></body>')[0], /no page heading/);
});

test('a page that never settles is reported, and one that loads late is waited for', async () => {
  const pageWith = (readings: string[][]) => {
    let i = 0;
    return {
      evaluate: async () => readings[Math.min(i++, readings.length - 1)],
      waitForTimeout: async () => undefined,
    } as unknown as Parameters<typeof waitUntilSettled>[0];
  };
  assert.match((await waitUntilSettled(pageWith([['2 placeholder(s)']]), 5_000)) ?? '', /still loading after 5 s: 2 placeholder/);
  assert.equal(await waitUntilSettled(pageWith([[], ['1 busy region(s)'], ['1 busy region(s)'], []]), 5_000), null);
  // One clear reading of the old page is not enough.
  assert.match((await waitUntilSettled(pageWith([[], ['1 busy region(s)']]), 5_000)) ?? '', /busy/);
});

// --- Test site -----------------------------------------------------------------------

test('the gates read the built files, and nothing outside their folder', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-site-'));
  try {
    fs.mkdirSync(path.join(dir, 'dist'));
    fs.writeFileSync(path.join(dir, 'dist', 'index.html'), '<title>GovData Atlas</title>');
    fs.writeFileSync(path.join(dir, 'secret.txt'), 'secret');
    const site = await serveFolder(path.join(dir, 'dist'));
    const page = await fetch(`${site.baseUrl}/`);
    assert.match(page.headers.get('content-type') ?? '', /text\/html/);
    assert.equal(await page.text(), '<title>GovData Atlas</title>');
    assert.equal((await fetch(`${site.baseUrl}/data/none.json.gz`)).status, 404);
    assert.equal((await fetch(`${site.baseUrl}/..%2fsecret.txt`)).status, 404);
    await site.close();
    await assert.rejects(fetch(site.baseUrl));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// --- IA gate: what the page shows ----------------------------------------------------

const TABLE = '<table data-box="0 100 1280 100"><tr><td>1</td></tr></table>';
const factsOf = (main: string) => runInSimulatedPage<IaPageFacts>(shell(main), iaPageSource());

test('only a chart or a marked sentence with a figure counts as an insight before a table', () => {
  const before = (html: string) => factsOf(html + TABLE).firstTable?.hasInsightBefore;
  assert.equal(before('<p>Budget figures</p>'), false);
  assert.equal(before('<p>All 26 dashboards in 7 groups, updated today</p>'), false);
  assert.equal(before('<button><svg></svg></button>'), false);
  assert.equal(before('<p data-lead-insight="true">The budget changed a lot in recent years.</p>'), false);
  assert.equal(before('<div data-chart-frame="true"></div>'), false);
  assert.equal(before('<p data-lead-insight="true">Outlays rose 4% to $7.01 trillion in 2025.</p>'), true);
  assert.equal(before('<div data-chart-frame="true"><svg></svg></div>'), true);
  assert.equal(factsOf(`${TABLE}<div data-chart-frame="true"><svg></svg></div>`).firstTable?.hasInsightBefore, false);
  assert.equal(factsOf('<p>No table</p>').firstTable, null);
});

test('table share, search results without a reason and hidden links are read from the page', () => {
  const facts = factsOf(
    `<table data-box="0 0 1280 400"></table>
     <a data-record-class="federal-agency" href="#/entity/federal-agency/1">EPA</a>
     <a data-record-class="federal-agency" href="#/entity/federal-agency/2">FDA <span data-match-reason>Matched the short name</span></a>
     <a href="#/hidden" style="display:none">x</a>`
  );
  assert.equal(facts.tableShare, 0.5);
  assert.equal(facts.resultCount, 2);
  assert.deepEqual(facts.resultsWithoutReason, ['EPA']);
  assert.deepEqual(facts.visibleLinks, ['#/entity/federal-agency/1', '#/entity/federal-agency/2']);
});

const ROUTE: IaRoute = { id: 'federal-budget', label: 'Budget', hash: '#/dashboard/federal-budget', expectedNav: 'Dashboards', checkTitle: true };
const GOOD_FACTS: IaPageFacts = {
  navItems: ['Dashboards', 'Topics', 'Recent activity', 'Search'].map((text) => ({ text, isCurrent: text === 'Dashboards', height: 48 })),
  isBrandCurrent: false,
  overflow: [],
  hasBreadcrumb: true,
  isBreadcrumbAboveHeading: true,
  breadcrumbLast: 'Federal budget',
  deadCrumbs: [],
  heading: 'Federal budget',
  docTitle: 'Federal budget · GovData Atlas',
  footerLinks: ['Home', 'Dashboards', 'Topics', 'Recent activity', 'Search', 'Sources'],
  hasSearchInput: true,
  nextQuestionLinks: ['#/a', '#/b'],
  visibleLinks: [],
  tableShare: 0.1,
  firstTable: { caption: 'Outlays', hasInsightBefore: true },
  resultCount: 0,
  resultsWithoutReason: [],
  homeTopicCards: 6,
  homeDashboardCount: '26 dashboards',
  homeFilterLabels: [],
  allTopicsLink: 'All 32 topics',
  topicIndexCards: 32,
  overlappingChartLabels: [],
};

test('each IA rule fails for the page that breaks it, and a good page passes', () => {
  const phone = { width: 390, height: 844 };
  const counts = { dashboards: 26, topics: 32 };
  const problems = (change: Partial<IaPageFacts>, route = ROUTE) => findIaProblems(route, phone, { ...GOOD_FACTS, ...change }, counts).map((f) => f.check);
  assert.deepEqual(problems({}), []);
  const cases: Array<[Partial<IaPageFacts>, RegExp]> = [
    [{ firstTable: { caption: 'Outlays', hasInsightBefore: false } }, /^0\.1/],
    [{ tableShare: 0.35 }, /^0\.1/],
    [{ hasSearchInput: false }, /^0\.2/],
    [{ nextQuestionLinks: ['#/a', '#/a'] }, /^0\.3/],
    [{ nextQuestionLinks: ['#/a', '#/b', '#/c', '#/d'] }, /^0\.3/],
    [{ heading: 'Page not found', docTitle: 'Page not found · GovData Atlas', breadcrumbLast: 'Page not found' }, /^Page exists/],
    [{ docTitle: 'Budget · GovData Atlas' }, /^IA-18/],
    [{ breadcrumbLast: 'Budget' }, /^IA-18/],
    [{ hasBreadcrumb: false }, /^IA-08/],
    [{ deadCrumbs: ['GAO reports'] }, /^IA-08/],
    [{ footerLinks: ['Home'] }, /^IA-09/],
    [{ navItems: GOOD_FACTS.navItems.map((n) => ({ ...n, isCurrent: false })) }, /^IA-07/],
    [{ navItems: GOOD_FACTS.navItems.map((n) => ({ ...n, height: 30 })) }, /^IA-06/],
    [{ overflow: ['page'] }, /^Sideways/],
    [{ overlappingChartLabels: ['"1" overlaps "2"'] }, /^Chart labels/],
  ];
  for (const [change, expected] of cases) {
    const found = problems(change);
    assert.ok(found.length > 0 && found.every((c) => expected.test(c)), `${JSON.stringify(change)} -> ${found.join()}`);
  }
  const home: IaRoute = { id: 'home', label: 'Home', hash: '#/', expectedNav: 'home' };
  const onHome = { navItems: GOOD_FACTS.navItems.map((n) => ({ ...n, isCurrent: false })), isBrandCurrent: true };
  assert.deepEqual(problems(onHome, home), []);
  assert.match(problems({ ...onHome, homeDashboardCount: '30 dashboards' }, home)[0], /^Home dashboards/);
  assert.match(problems({ ...onHome, allTopicsLink: 'All 4 topics' }, home)[0], /^Home topics/);
  const search: IaRoute = { id: 'search', label: 'Search', hash: '#/search?q=EPA', expectedNav: 'Search' };
  const onSearch = { navItems: GOOD_FACTS.navItems.map((n) => ({ ...n, isCurrent: n.text === 'Search' })) };
  assert.match(problems(onSearch, search)[0], /^0\.2/);
  assert.match(problems({ ...onSearch, resultCount: 3, resultsWithoutReason: ['EPA'] }, search)[0], /^0\.2/);
  assert.deepEqual(problems({ ...onSearch, resultCount: 3 }, search), []);
});

test('click distances follow the links that were seen, and far or unlinked pages fail', () => {
  const links = new Map([
    ['#/', ['#/dashboards', '#/topics']],
    ['#/dashboards', ['#/dashboard/a?tab=1']],
    ['#/dashboard/a', ['#/dashboard/b']],
    ['#/dashboard/b', ['#/dashboard/c']],
  ]);
  assert.equal(clicksFromHome(links).get('#/dashboard/a'), 2);
  const details = findDistantPages(links, ['#/dashboard/a', '#/dashboard/b', '#/dashboard/c', '#/dashboard/d']).map((f) => f.detail);
  assert.ok(details.includes('#/dashboard/c is 4 clicks away'));
  assert.ok(details.includes('#/dashboard/d is not linked from any page that was visited'));
  assert.ok(!details.some((d) => /dashboard\/[ab] /.test(d)));
  assert.ok(details.some((d) => /How much is the government spending/.test(d)));
});

test('the IA gate visits every dashboard, every topic and every sample record', () => {
  const routes = buildIaRoutes(['health', 'energy']);
  assert.equal(routes.filter((r) => r.hash.startsWith('#/dashboard/')).length, 30);
  assert.equal(routes.filter((r) => r.hash.startsWith('#/topic/')).length, 2);
  assert.equal(new Set(routes.filter((r) => r.hash.startsWith('#/entity/')).map((r) => r.hash.split('/')[2])).size, SAMPLE_RECORDS.length);
});

test('the dashboard catalog check fails on a duplicate, an odd slug, an unknown view and a missing group', () => {
  const entries = [
    { slug: 'a', primaryLegacyId: 'x' },
    { slug: 'a', primaryLegacyId: 'x' },
    { slug: 'Bad_Slug', primaryLegacyId: 'x' },
    { slug: 'search', primaryLegacyId: 'gone' },
  ];
  const text = findCatalogProblems(entries, [{ id: 'g', dashboardSlugs: ['a'] }], new Set(['x'])).map((f) => f.detail).join('\n');
  for (const expected of [/Expected 30/, /Expected 7/, /Duplicate slug "a"/, /reserved slug "Bad_Slug"/, /reserved slug "search"/, /unknown view "gone"/, /"search" must be in exactly one group/]) {
    assert.match(text, expected);
  }
});

// --- IA gate: record links -------------------------------------------------------------

const answer = (status: number, body: unknown): SiteGet => async <T>() => ({ status, body: body as T });

test('a source that does not answer is a failure, not a shorter list of links', async () => {
  const failures: GateFailure[] = [];
  await checkMergedSources(answer(500, { error: 'x' }), failures);
  assert.match(failures[0].detail, /\/insights returned HTTP 500/);

  const failed: GateFailure[] = [];
  const get: SiteGet = async <T>(url: string) =>
    url.includes('fcc-filings') ? { status: 502, body: null } : { status: 200, body: { rows: [], topics: [{ slug: 'health' }] } as T };
  await collectRecordLinks(get, [], failed);
  assert.deepEqual(failed.map((f) => f.detail), ['/insights/fcc-filings/explore?page=1&pageSize=25 returned HTTP 502 without JSON']);
});

test('a dashboard missing from the list and a repeated figure are failures', async () => {
  const failures: GateFailure[] = [];
  await checkMergedSources(answer(200, { insights: [{ id: 'federal-budget', stats: [{ label: 'Debt' }, { label: 'Debt' }] }] }), failures);
  assert.match(failures[0].detail, /hearings-and-witnesses/);
  assert.match(failures[1].detail, /federal-budget repeats: Debt/);

  const failed: GateFailure[] = [];
  await checkMergedSources(answer(200, { insights: [], failedIds: ['bankruptcy-filings'] }), failed);
  assert.ok(failed.some((f) => /failed by \/insights: bankruptcy-filings/.test(f.detail)));
});

test('a chart bar that opens no records, or another tab, is a failure on any chart of the page', async () => {
  const bar = (label: string, filter: string) => ({ points: [{ label, tableFilter: { tab: 'fec', filter } }, { label: 'No button' }] });
  const insights = [{ id: 'lobbying-and-outside-spending', comparisonChart: bar('Audit', 'Audit & more'), supportingCharts: [bar('Fine', 'fine')] }];
  const asked: string[] = [];
  const run = async (body: unknown) => {
    const failures: GateFailure[] = [];
    await checkChartFilters(async <T>(url: string) => { asked.push(url); return { status: 200, body: body as T }; }, insights, failures);
    return failures.map((f) => f.detail);
  };
  assert.deepEqual(await run({ totalRows: 4, activeTab: 'fec' }), []);
  assert.match(asked[0], /lobbying-and-outside-spending\/explore\?.*tab=fec&filter=Audit\+%26\+more$/);
  assert.equal(asked.length, 2);
  assert.match((await run({ totalRows: 0, activeTab: 'fec' })).join(), /bar "Audit" opens an empty table.*bar "Fine" opens an empty table/);
  assert.match((await run({ totalRows: 4, activeTab: 'issues' })).join(), /bar "Audit" opens tab issues, not fec/);
});

test('links that time out, give an error or are not found all count as broken', async () => {
  const links = Array.from({ length: 200 }, (_, i) => ({ archetype: 'court', key: String(i) }));
  const run = async (get: SiteGet) => {
    const failures: GateFailure[] = [];
    await checkLinksResolve(get, links, failures);
    return failures.map((f) => f.check);
  };
  assert.deepEqual(await run(answer(200, { title: 'x' })), []);
  assert.deepEqual(await run(async () => { throw new Error('Request timed out'); }), ['Record links open (200 of 200 broken)']);
  assert.deepEqual(await run(answer(200, { notFound: true })), ['Record links open (200 of 200 broken)']);
  assert.deepEqual(await run(answer(200, null)), ['Record links open (200 of 200 broken)']);
  const few: GateFailure[] = [];
  await checkLinksResolve(answer(200, {}), links.slice(0, 3), few);
  assert.match(few[0].detail, /Only 3 links/);
});

test('the link sample takes every record type in turn', () => {
  const links = [...Array.from({ length: 9 }, (_, i) => ({ archetype: 'bill-diff', key: String(i) })), { archetype: 'court', key: 'c' }];
  assert.deepEqual(balancedSample(links, 3).map((l) => l.archetype), ['bill-diff', 'court', 'bill-diff']);
});

test('any court code, any capital inside a name and rows without links are found', () => {
  const link = { cellDestinations: { x: { kind: 'archetype', archetype: 'court', key: '1' } } };
  const checks = (slug: string, cells: Record<string, string>) => findRowProblems(slug, [{ ...link, cells }]).map((f) => f.detail);
  assert.match(checks('bankruptcy-filings', { court: 'txsb' })[0], /"txsb"/);
  assert.match(checks('fcc-filings', { bureau: 'Bureau Of Consumer And Governmental Affairs' })[0], /Consumer And/);
  assert.deepEqual(checks('bankruptcy-filings', { court: 'Bankruptcy Court, S.D. Texas', bureau: 'Office of Economics and Analytics' }), []);
  assert.match(findRowProblems('gao-recommendations', [{ cells: {} }])[0].detail, /no record link/);
  assert.deepEqual(findRowProblems('fcc-filings', [{ cells: {} }]), [], 'its source has no record IDs');
  assert.match(checks('medicare-medicaid-drugs', { manufacturer: 'Overall' })[0], /Overall/);
});

test('provider ownership default gate allows filings without strict rows and fails closed otherwise', async () => {
  const row = (grade: string, assumedOpen = false) => ({
    cells: {},
    cellDestinations: { owner: { kind: 'archetype', archetype: 'corporate-family', key: '1' } },
    providerLink: { grade, assumedOpen },
  });
  const run = async (providerBody: unknown) => {
    const failures: GateFailure[] = [];
    const get: SiteGet = async <T>(url: string) => ({
      status: 200,
      body: (url.includes('/healthcare-provider-ownership/') ? providerBody : { activeTab: 'main', rows: [] }) as T,
    });
    await checkDashboardRows(get, failures);
    return failures.filter((f) => f.check.startsWith('Provider'));
  };
  assert.deepEqual(await run({ activeTab: 'filings', tabs: [{ id: 'filings' }], totalRows: 1, rows: [row('as-filed')] }), []);
  assert.deepEqual(await run({ activeTab: 'strict', tabs: [{ id: 'strict' }], totalRows: 1, rows: [row('E2')] }), []);
  for (const badTab of ['leads', 'open', 'leads-open', 'filings-open']) {
    assert.ok((await run({ activeTab: badTab, tabs: [{ id: badTab }], totalRows: 1, rows: [row('E4')] })).length > 0, badTab);
  }
  assert.ok((await run({ activeTab: 'filings', tabs: [{ id: 'strict' }, { id: 'filings' }], totalRows: 1, rows: [row('as-filed')] })).length > 0);
  assert.ok((await run({ activeTab: 'filings', tabs: [{ id: 'filings' }], totalRows: 1, rows: [row('E4')] })).length > 0);
  assert.ok((await run({ activeTab: 'filings', tabs: [{ id: 'filings' }], totalRows: 1, rows: [row('as-filed', true)] })).length > 0);
});

test('wrong keys must give 404 and records must keep their type', async () => {
  const failures: GateFailure[] = [];
  await checkRecordClasses(answer(200, { archetype: 'corporate-family', archetypeLabel: 'Company', matches: [] }), failures);
  const text = failures.map((f) => f.detail).join('\n');
  assert.match(text, /federal-agency\/DO returned HTTP 200/);
  assert.match(text, /org:6c6ab6a741ef4ab8 is corporate-family/);
  assert.match(text, /"Harvard University" finds no hospital-research/);
});

test('internal words and IDs are found on any profile, and justices are counted from the record', () => {
  assert.deepEqual(findProfileTextProblems('EPA has 88 open recommendations.'), []);
  assert.match(findProfileTextProblems('See the dossier')[0], /dossier/);
  assert.match(findProfileTextProblems('There are no supporting relationship records.')[0], /no supporting/);
  assert.match(findProfileTextProblems('Linked to org:6c6ab6a741ef4ab8')[0], /internal ID/);
  assert.equal(
    countCurrentJustices([
      { relationshipType: 'judge_of', isCurrent: true, subjectId: 'a' },
      { relationshipType: 'judge_of', isCurrent: true, subjectId: 'a' },
      { relationshipType: 'judge_of', isCurrent: false, subjectId: 'b' },
      { relationshipType: 'appointed_to', isCurrent: true, subjectId: 'c' },
    ]),
    1
  );
});

// --- UX gate ---------------------------------------------------------------------------

test('--only with an unknown word is an error, and known words select checks', () => {
  assert.throws(() => selectUxChecks('xyz'), /selects no check/);
  assert.deepEqual(selectUxChecks('drawer').journeys, ['drawer']);
  assert.equal(selectUxChecks('matrix').pages.length, 10);
  assert.equal(selectUxChecks('').journeys.length, 5);
});

test('internal columns are recognised by pattern, reader columns are not', () => {
  assert.deepEqual(
    findInternalColumns(['Source sha256', 'raw_json', 'snapshot_id', '__index', 'Source locator json', 'Bill id', 'Title', 'Docket number', 'Agency code']),
    ['Source sha256', 'raw_json', 'snapshot_id', '__index', 'Source locator json']
  );
});

test('each UX rule fails for the page that breaks it, and a good page passes', () => {
  const combobox = { activeOption: 'option-1', spokenText: '6 suggestions', isOpenAfterEscape: false };
  assert.deepEqual(findComboboxProblems(combobox), []);
  for (const change of [{ activeOption: null }, { spokenText: 'Suggestions' }, { isOpenAfterEscape: true }]) {
    assert.equal(findComboboxProblems({ ...combobox, ...change }).length, 1, JSON.stringify(change));
  }
  assert.deepEqual(findFocusProblems('H1', 'H1'), []);
  assert.equal(findFocusProblems('BODY', 'H1').length, 1);
  assert.equal(findFocusProblems('H1', 'BODY').length, 1);
  assert.deepEqual(findLostFilterProblems('#/search?q=EPA&type=bill-diff', '#/search?type=bill-diff&q=EPA'), []);
  assert.equal(findLostFilterProblems('#/search?q=EPA&type=bill-diff', '#/search?q=EPA').length, 1);
  assert.equal(findLostFilterProblems('#/search?q=EPA&type=bill-diff', '#/search?q=EPA&type=court').length, 1);
  assert.deepEqual(findScrollRestoreProblems(620, 600), []);
  assert.equal(findScrollRestoreProblems(620, 0).length, 1);

  const missing = { h1Count: 1, h1Text: 'Page not found', bodyText: 'Page not found. Check the address or search the records.', retryCount: 0 };
  assert.deepEqual(findNotFoundPageProblems('x', missing), []);
  for (const change of [{ h1Count: 0 }, { bodyText: '' }, { bodyText: 'Something went wrong while loading this page, sorry.' }, { retryCount: 1 }]) {
    assert.ok(findNotFoundPageProblems('x', { ...missing, ...change }).length > 0, JSON.stringify(change));
  }
  const landmarks = { headers: 1, mains: 1, footers: 1, h1s: 1, hasSkipLink: true };
  assert.deepEqual(findDirectProfileProblems('EPA', landmarks), []);
  assert.equal(findDirectProfileProblems('Back to search', landmarks).length, 1);
  for (const change of [{ headers: 2 }, { mains: 0 }, { footers: 0 }, { h1s: 2 }, { hasSkipLink: false }]) {
    assert.equal(findDirectProfileProblems('EPA', { ...landmarks, ...change }).length, 1, JSON.stringify(change));
  }
  assert.deepEqual(findDrawerProblems('x', ['Title'], false), []);
  assert.match(findDrawerProblems('x', [], false)[0].detail, /no columns/);
  assert.match(findDrawerProblems('x', ['raw_json'], false)[0].detail, /raw_json/);
  assert.match(findDrawerProblems('x', ['Title'], true)[0].detail, /Escape/);
});

test('each measurement of the page matrix can fail, also one the browser did not take', () => {
  const good = { cls: 0.01, shifts: [], scrollWidth: 390, innerWidth: 390, h1Count: 1, thirdPartyHosts: [], apiCallCounts: new Map([['/data/topics.json.gz', 1]]), axeViolations: [] };
  assert.deepEqual(findMatrixProblems('Home', good), []);
  const cases: Array<[Partial<Parameters<typeof findMatrixProblems>[1]>, RegExp]> = [
    [{ cls: 0.06 }, /^CLS/],
    [{ cls: Number.NaN }, /^CLS/],
    [{ scrollWidth: 400 }, /^Sideways/],
    [{ scrollWidth: 1300, innerWidth: 1280 }, /^Sideways/],
    [{ h1Count: 2 }, /^Single H1/],
    [{ thirdPartyHosts: ['fonts.example.com'] }, /^Zero 3P/],
    [{ apiCallCounts: new Map([['/data/topics.json.gz', 2]]) }, /^No duplicate/],
    [{ axeViolations: [{ id: 'label', impact: 'critical', count: 1, sample: '<input>' }] }, /^axe-core/],
  ];
  for (const [change, expected] of cases) {
    const found = findMatrixProblems('Home', { ...good, ...change });
    assert.equal(found.length, 1, JSON.stringify(change));
    assert.match(found[0].check, expected);
  }
});

test('requests to other hosts and repeated API calls are recorded', () => {
  const page = new EventEmitter();
  const net = attachNetworkTracker(page as unknown as Parameters<typeof attachNetworkTracker>[0], 'http://localhost:3000');
  const request = (url: string, method = 'GET') => page.emit('request', { url: () => url, method: () => method });
  request('http://localhost:3000/data/topics.json.gz');
  request('http://localhost:3000/data/topics.json.gz');
  request('http://localhost:3000/assets/i.js');
  request('data:image/png;base64,x');
  request('https://fonts.example.com/a.woff2');
  net.stop();
  request('https://late.example.com/');
  assert.deepEqual([...net.thirdPartyHosts], ['fonts.example.com']);
  assert.deepEqual([...net.apiCallCounts], [['/data/topics.json.gz', 2]]);
});

test('a page may ask only the outside address it names', () => {
  const page = new EventEmitter();
  const net = attachNetworkTracker(
    page as unknown as Parameters<typeof attachNetworkTracker>[0], 'http://localhost:3000', 'https://search.example.com/api/search');
  for (const url of ['https://search.example.com/api/search?q=EPA', 'https://other.example.com/api/search', 'https://search.example.com/track']) {
    page.emit('request', { url: () => url, method: () => 'GET' });
  }
  assert.deepEqual([...net.thirdPartyHosts], ['other.example.com', 'search.example.com']);
});

// --- Visual gate -------------------------------------------------------------------------

test('options that select nothing are errors, and screenshot targets are real pages', () => {
  assert.throws(() => parseVisualOptions(['--filter=no-such-page-name']), /matches no page/);
  assert.throws(() => parseVisualOptions(['--viewports=watch']), /Unknown viewport/);
  assert.throws(() => parseVisualOptions(['--fliter=home']), /Unknown option/);
  assert.equal(parseVisualOptions(['--filter=federal-budget']).routes.length, 1);
  assert.equal(screenshotRoutes(buildRouteMatrix()).size, 27);
  assert.throws(() => screenshotRoutes([{ label: 'Home', hash: '#/' }]), /not in the route list/);
});

const auditOf = (html: string, width = 1280) =>
  runInSimulatedPage<PageVisualAudit>(
    `<body style="background-color: rgb(255, 255, 255)">${html}</body>`,
    visualAuditSource({ allowedColors: ['#111111', '#ffffff'], accentHex: '#245c3a' }),
    width
  );
const kinds = (audit: PageVisualAudit) => audit.issues.map((i) => i.kind);
const TEXT = 'font-size: 16px; color: rgb(17, 17, 17); background-color: rgb(255, 255, 255)';

test('the visual audit runs as page text and finds each kind of defect', () => {
  assert.deepEqual(auditOf(`<p style="${TEXT}">Plain text</p>`).issues, []);
  assert.deepEqual(auditOf(`<h2 data-box="0 0 90 22" style="${TEXT}">Cosponsors</h2>`).issues, []);
  const cases: Array<[string, string]> = [
    [`<p style="${TEXT}; font-size: 10px">tiny</p>`, 'text-under-12px'],
    [`<p style="${TEXT}; color: rgb(200, 200, 200)">pale</p>`, 'low-contrast'],
    [`<div data-background="color(srgb 1 1 1)"><p style="font-size: 16px; color: rgb(17, 17, 17)">x</p></div>`, 'unreadable-color'],
    [`<div style="border-top-left-radius: 30px">x</div>`, 'radius-off-scale'],
    [`<h2 data-box="0 0 90 60" style="${TEXT}">Spending by agency</h2>`, 'crushed-heading'],
    [`<button data-box="0 0 12 12" style="${TEXT}">x</button>`, 'target-under-24px'],
    [`<table><tbody><tr data-box="0 0 900 300"><td style="${TEXT}">x</td></tr></tbody></table>`, 'oversized-row'],
    [`<div data-control-row="true"><button data-box="0 0 90 44">a</button><button data-box="95 0 90 30">b</button></div>`, 'mismatched-control-row'],
    [`<button data-primary-action="true">a</button><button data-primary-action="true">b</button>`, 'extra-primary-button'],
  ];
  for (const [html, kind] of cases) assert.ok(kinds(auditOf(html)).includes(kind as never), `${kind}: ${kinds(auditOf(html)).join()}`);
});

test('rows are shown twice only when both copies are on screen', () => {
  const withTable = (table: string) => kinds(auditOf(`<main><ul><li data-phone-record="true">Row</li></ul><div>${table}</div></main>`, 390));
  const table = '<div><table><tbody><tr><td>Row</td></tr></tbody></table></div>';
  assert.ok(withTable(table).includes('table-shown-twice'));
  assert.ok(withTable(`<details open><summary>All rows</summary>${table}</details>`).includes('table-shown-twice'));
  assert.ok(!withTable(`<details><summary>All rows</summary>${table}</details>`).includes('table-shown-twice'));
});

test('a "not found" page, console errors and an overlong phone page fail the view', () => {
  const audit: PageVisualAudit = { route: '#/x', scrollHeight: 20_000, issues: [], fontSizesSeen: [], textColorsSeen: [] };
  const phone = { name: 'phone' as const, width: 390, height: 844 };
  const view = { audit, heading: 'Record not found', consoleErrors: ['boom'], pageErrors: [] };
  const problems = describeViewProblems({ label: 'EPA', hash: '#/x', isEpaProfile: true }, phone, view);
  assert.equal(problems.length, 3);
  assert.match(problems[0], /Record not found/);
  assert.deepEqual(describeViewProblems({ label: 'x', hash: '#/x' }, phone, { ...view, heading: 'EPA', consoleErrors: [] }), []);

  const wrongAddress = buildRouteMatrix().find((r) => r.isNotFoundPage);
  assert.ok(wrongAddress, 'the gate visits an address that does not exist');
  assert.deepEqual(describeViewProblems(wrongAddress, phone, { ...view, consoleErrors: [] }), []);
  assert.match(describeViewProblems(wrongAddress, phone, { ...view, heading: 'Home', consoleErrors: [] })[0], /does not exist/);
});

test('Home keeps its own address when clicks are counted', () => {
  assert.equal(pageOf('#/'), '#/');
  assert.equal(pageOf('#/topics/'), '#/topics');
  assert.equal(pageOf('#/?group=money'), '#/');
  const links = new Map([[pageOf('#/'), ['#/topics']]]);
  assert.deepEqual(findDistantPages(links, ['#/topics']).filter((f) => f.check.startsWith('IA-03')), []);
});
