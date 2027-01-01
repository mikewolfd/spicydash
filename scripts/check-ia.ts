/**
 * CL-IA-1 Information Architecture Gate (`npm run check:ia`).
 *
 * Starts this checkout's production build and visits, at 390x844 and 1280x800: Home, the
 * index pages, every dashboard, every policy topic, Recent activity, a search, one real record
 * of every record type, and the not-found page. On each it checks:
 *   - IA-06/07/08/09: header, current page, breadcrumb and footer
 *   - IA-18: window title, heading and last breadcrumb agree
 *   - 0.1: a chart or a marked insight sentence with a figure before the first table, and
 *     tables under 35% of the first screen
 *   - 0.2: a visible search box, and a reason on every search result
 *   - 0.3: 2 or 3 next questions, each of which opens a real page
 *   - IA-01/IA-03: every dashboard, topic and core question within 3 clicks of Home
 * A page that does not finish loading is a failure.
 *
 * It also checks the dashboard catalog (IA-04, IA-20), the topic list, and the record
 * links and profiles in scripts/checkIaPart3.ts.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from 'playwright';
import {
  DASHBOARD_CATALOG,
  DASHBOARD_GROUPS,
  resolveDashboardLegacyId,
} from '../src/data/dashboardCatalog.ts';
import { DASHBOARD_DIRECTORY } from '../src/data/dashboardDirectory.ts';
import { getSourceGuide, SOURCE_GUIDES } from '../src/data/sourceRegistry.ts';
import type { CrsTopicsIndexPayload } from '../src/types/entities.ts';
import type { SourcesPayload } from '../src/types/sources.ts';
import { finishGate, launchGateBrowser, waitUntilSettled, type GateFailure } from './browserGate.ts';
import { runPart3AndLeftoverChecks } from './checkIaPart3.ts';
import { askSite, startSiteTarget, type SiteGet } from './checkSite.ts';
import {
  findDistantPages,
  findIaProblems,
  iaPageSource,
  pageOf,
  type IaPageFacts,
  type IaRoute,
} from './iaDomChecks.ts';
import { recordTypeHref } from '../src/utils/destinationModel.ts';
import { LISTED_TYPES, recordHash, SAMPLE_RECORDS } from './sampleRecords.ts';

const RESERVED_SLUGS = new Set(['home', 'search', 'dashboards', 'dashboard', 'topics', 'topic', 'activity', 'entity', 'about', 'glossary', 'report', 'sources', 'source', 'api']);

/** One source with dates, one without, and one too large to count by year. */
const SAMPLE_SOURCE_IDS = ['federal-register', 'scorecards', 'bankruptcy-dockets'];

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
];

export interface CatalogEntryLike {
  slug: string;
  primaryLegacyId: string;
}

/** IA-04 and IA-20 on the dashboard catalog itself. */
export function findCatalogProblems(
  entries: readonly CatalogEntryLike[],
  groups: ReadonlyArray<{ id: string; dashboardSlugs: readonly string[] }>,
  legacyIds: ReadonlySet<string>
): GateFailure[] {
  const out: GateFailure[] = [];
  if (entries.length !== 30) out.push({ check: 'IA-04 (Catalog size)', detail: `Expected 30 dashboards, found ${entries.length}` });
  if (groups.length !== 7) out.push({ check: 'IA-04 (Group count)', detail: `Expected 7 groups, found ${groups.length}` });
  if (groups.find((g) => g.id === 'companies-and-ownership')?.dashboardSlugs.length !== 6) {
    out.push({ check: 'IA-04 (Companies & ownership)', detail: 'Expected 6 dashboards in Companies & ownership' });
  }
  for (const g of groups) {
    if (g.dashboardSlugs.length > 6) out.push({ check: 'IA-04 (Group size)', detail: `Group "${g.id}" has ${g.dashboardSlugs.length} dashboards (limit 6)` });
  }
  const grouped = groups.flatMap((g) => g.dashboardSlugs);
  const slugs = entries.map((e) => e.slug);
  for (const entry of entries) {
    const { slug } = entry;
    if (slugs.indexOf(slug) !== slugs.lastIndexOf(slug)) out.push({ check: 'IA-20 (Unique slugs)', detail: `Duplicate slug "${slug}"` });
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || RESERVED_SLUGS.has(slug)) out.push({ check: 'IA-20 (Slug format)', detail: `Invalid or reserved slug "${slug}"` });
    if (grouped.filter((s) => s === slug).length !== 1) out.push({ check: 'IA-04 (Groups)', detail: `"${slug}" must be in exactly one group` });
    if (!legacyIds.has(entry.primaryLegacyId)) out.push({ check: 'IA-04 (Source view)', detail: `"${slug}" is built from unknown view "${entry.primaryLegacyId}"` });
  }
  return out;
}

export function buildIaRoutes(topicSlugs: readonly string[]): IaRoute[] {
  return [
    { id: 'home', label: 'Home', hash: '#/', expectedNav: 'home' },
    { id: 'dashboards', label: 'Dashboards index', hash: '#/dashboards', expectedNav: 'Dashboards', checkTitle: true },
    { id: 'topics', label: 'Topics index', hash: '#/topics', expectedNav: 'Topics', checkTitle: true },
    { id: 'activity', label: 'Recent activity page', hash: '#/activity', expectedNav: 'Recent activity', checkTitle: true },
    { id: 'search', label: 'Search results (EPA)', hash: '#/search?q=EPA', expectedNav: 'Search' },
    ...DASHBOARD_CATALOG.map((d): IaRoute => ({ id: d.slug, label: `Dashboard ${d.slug}`, hash: `#/dashboard/${d.slug}`, expectedNav: 'Dashboards', checkTitle: true })),
    ...topicSlugs.map((slug): IaRoute => ({ id: `topic-${slug}`, label: `Topic ${slug}`, hash: `#/topic/${slug}`, expectedNav: 'Topics', checkTitle: true })),
    ...SAMPLE_RECORDS.map((r): IaRoute => ({ id: `record-${r.archetype}`, label: `Record ${r.archetype}`, hash: recordHash(r), expectedNav: 'none' })),
    ...LISTED_TYPES.map((type): IaRoute => ({ id: `records-${type}`, label: `Records ${type}`, hash: recordTypeHref(type), expectedNav: 'none', checkTitle: true })),
    { id: 'about', label: 'About page', hash: '#/about', expectedNav: 'none', checkTitle: true },
    { id: 'about-use-ai', label: 'AI guide page', hash: '#/about/use-ai', expectedNav: 'none', checkTitle: true },
    { id: 'about-more-help', label: 'More help page', hash: '#/about/more-help', expectedNav: 'none', checkTitle: true },
    { id: 'glossary', label: 'Glossary page', hash: '#/glossary', expectedNav: 'none', checkTitle: true },
    { id: 'report', label: 'Report form', hash: '#/report', expectedNav: 'none', checkTitle: true },
    { id: 'sources', label: 'Sources index', hash: '#/sources', expectedNav: 'none', checkTitle: true },
    ...SAMPLE_SOURCE_IDS.map((id): IaRoute => ({ id: `source-${id}`, label: `Source ${id}`, hash: `#/source/${id}`, expectedNav: 'none', checkTitle: true })),
    { id: 'not-found', label: 'Not found page', hash: '#/no-such-page', expectedNav: 'none', isNotFoundPage: true },
  ];
}

/** Checks the topic list and every topic's text; returns the topic slugs. */
async function checkTopicPages(get: SiteGet, failures: GateFailure[]): Promise<string[]> {
  const { status, body } = await get<CrsTopicsIndexPayload>(`/topics`);
  const topics = body?.topics ?? [];
  if (status !== 200 || topics.length !== 32) failures.push({ check: 'Topics (/topics)', detail: `HTTP ${status} with ${topics.length} topics; expected 32` });
  if (body?.topCurrentCongress?.length !== 6) failures.push({ check: 'Topics (top 6)', detail: `Expected 6 leading topics, got ${body?.topCurrentCongress?.length ?? 0}` });
  for (const slug of ['commemorations', 'private-legislation']) {
    const res = await get(`/topics/${slug}`);
    if (res.status !== 404) failures.push({ check: 'Topics (excluded labels)', detail: `/topics/${slug} returned HTTP ${res.status}; expected 404` });
  }
  const rawCode = /\b(?:urn:|org:|hs[a-z]{2}\d{2}\b)|\bled by \d+(?:,\d+)*\s*$/i;
  for (const topic of topics) {
    const res = await get<{ plainSummary?: string; stats?: Array<{ label?: string; value?: string; unit?: string }> }>(`/topics/${encodeURIComponent(topic.slug)}`);
    if (res.status !== 200 || !res.body) {
      failures.push({ check: 'Topic loads', detail: `/topics/${topic.slug} returned HTTP ${res.status}` });
      continue;
    }
    const texts = [res.body.plainSummary ?? '', ...(res.body.stats ?? []).map((s) => `${s.label ?? ''} ${s.value ?? ''} ${s.unit ?? ''}`)];
    const bad = texts.find((text) => rawCode.test(text));
    if (bad) failures.push({ check: 'Topic text', detail: `Topic "${topic.slug}" shows a raw code: ${bad.slice(0, 120)}` });
  }
  return topics.map((t) => t.slug);
}

/** Every required source (and every published optional source) on the Sources page must have readable dates. */
async function checkSourcePages(get: SiteGet, failures: GateFailure[]): Promise<void> {
  const { status, body } = await get<SourcesPayload>('/sources');
  const requiredIds = SOURCE_GUIDES.filter((g) => !g.optional).map((g) => g.id);
  const seenIds = new Set((body?.sources ?? []).map((s) => s.id));
  const missingRequired = requiredIds.filter((id) => !seenIds.has(id));
  if (status !== 200 || !body || missingRequired.length > 0 || body.sources.length > SOURCE_GUIDES.length) {
    failures.push({
      check: 'Sources (/sources)',
      detail: `HTTP ${status} with ${body?.sources.length ?? 0} sources (missing required: ${missingRequired.join(', ') || 'none'})`,
    });
  }
  for (const { id, dateState } of body?.sources ?? []) {
    const guide = getSourceGuide(id);
    const isExpected = dateState === 'dated' || dateState === 'too-large' || (dateState === 'no-dates' && !guide?.records.dateColumn);
    if (!isExpected) failures.push({ check: 'Sources (dates)', detail: `"${id}" is ${dateState}; check ${guide?.records.table}.${guide?.records.dateColumn}` });
  }
}

async function visitRoutes(
  page: Page,
  baseUrl: string,
  routes: IaRoute[],
  viewport: { width: number; height: number },
  counts: { dashboards: number; topics: number },
  failures: GateFailure[]
): Promise<{ links: Map<string, string[]>; questions: Set<string> }> {
  const links = new Map<string, string[]>();
  const questions = new Set<string>();
  const source = iaPageSource();
  for (const route of routes) {
    const tag = `${route.label} @ ${viewport.width}x${viewport.height}`;
    await page.goto(`${baseUrl}/${route.hash}`, { waitUntil: 'domcontentloaded' });
    const unsettled = await waitUntilSettled(page);
    if (unsettled) {
      failures.push({ check: `Page loads (${tag})`, detail: unsettled });
      console.log(`  [FAIL] ${tag}: ${unsettled}`);
      continue;
    }
    const facts = (await page.evaluate(source)) as IaPageFacts;
    const problems = findIaProblems(route, viewport, facts, counts);
    failures.push(...problems);
    links.set(pageOf(route.hash), facts.visibleLinks);
    if (!route.isNotFoundPage) facts.nextQuestionLinks.filter((h) => h.startsWith('#/')).forEach((h) => questions.add(h));
    const result = problems.length === 0 ? 'OK' : 'FAIL';
    console.log(`  [${result}] ${tag.padEnd(52)} table=${(facts.tableShare * 100).toFixed(1)}% problems=${problems.length}`);
  }
  return { links, questions };
}

/** 0.3: every next question that was seen must open a page that exists and loads. */
async function checkNextQuestions(page: Page, baseUrl: string, hashes: Iterable<string>, failures: GateFailure[]): Promise<number> {
  let count = 0;
  for (const hash of hashes) {
    count += 1;
    await page.goto(`${baseUrl}/${hash}`, { waitUntil: 'domcontentloaded' });
    const unsettled = await waitUntilSettled(page);
    const heading = (await page.locator('h1').first().textContent({ timeout: 1_000 }).catch((err: Error) => `(${err.message})`)) ?? '';
    if (unsettled || /not found/i.test(heading)) {
      failures.push({ check: '0.3 (Next question opens)', detail: `"${hash}": ${unsettled ?? `shows "${heading.trim()}"`}` });
    }
  }
  return count;
}

async function runIaGateCli(): Promise<void> {
  const failures = findCatalogProblems(DASHBOARD_CATALOG, DASHBOARD_GROUPS, new Set(DASHBOARD_DIRECTORY.map((d) => d.id)));
  for (const entry of DASHBOARD_CATALOG) {
    if (resolveDashboardLegacyId(entry.slug) !== entry.primaryLegacyId) {
      failures.push({ check: 'IA-04 (Source view)', detail: `"${entry.slug}" resolves to "${resolveDashboardLegacyId(entry.slug)}"` });
    }
  }
  const target = await startSiteTarget();
  console.log(`Running check:ia against ${target.description}...`);
  const get = askSite(target.baseUrl);
  let routes: IaRoute[] = [];
  let questionCount = 0;
  try {
    const topicSlugs = await checkTopicPages(get, failures);
    await checkSourcePages(get, failures);
    routes = buildIaRoutes(topicSlugs);
    const counts = { dashboards: DASHBOARD_CATALOG.length, topics: topicSlugs.length };
    const corePages = routes.filter((r) => /^#\/(?:dashboard|topic|activity|search)/.test(r.hash)).map((r) => r.hash);
    const browser = await launchGateBrowser();
    try {
      const questions = new Set<string>();
      for (const viewport of VIEWPORTS) {
        const page = await browser.newPage({ viewport });
        const seen = await visitRoutes(page, target.baseUrl, routes, viewport, counts, failures);
        seen.questions.forEach((q) => questions.add(q));
        failures.push(...findDistantPages(seen.links, corePages).map((f) => ({ ...f, check: `${f.check} @ ${viewport.width}px` })));
        await page.close();
      }
      const page = await browser.newPage({ viewport: VIEWPORTS[1] });
      questionCount = await checkNextQuestions(page, target.baseUrl, questions, failures);
      await page.close();
      await runPart3AndLeftoverChecks(target.baseUrl, get, browser, failures);
    } finally {
      await browser.close();
    }
  } finally {
    await target.close();
  }
  finishGate('IA gate', failures, `${routes.length} pages at ${VIEWPORTS.length} widths, ${questionCount} next questions, click distances, record links and profiles.`);
}

const isDirectRun =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  runIaGateCli().catch((err) => {
    console.error('IA GATE ERROR:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
