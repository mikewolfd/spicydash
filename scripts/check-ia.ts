/**
 * CL-IA-1 Part 1 Information Architecture & Section 0 Gate (`npm run check:ia`).
 *
 * Runs against the production `dist/` bundle (reusing `startProductionDistTarget`
 * from `scripts/checkUxServer.ts`) and verifies Part 1 rules at 390x844 and 1280x800:
 *   - IA-04: 26 canonical dashboards in 7 Option B groups (max 6), legacy IDs mapped
 *   - IA-06 / IA-07: Header nav (Dashboards, Topics, Activity, Search), >=44px phone targets,
 *     no overflow, exact aria-current="page" on every route type
 *   - IA-08: Breadcrumb above <h1> on every non-home route, final crumb aria-current="page"
 *   - IA-09: Footer internal links (Home, Dashboards, Topics, Activity, Search)
 *   - IA-17 / Decision A: zero TOPIC_LENSES in src/; exactly 32 official CRS policy areas;
 *     Commemorations and Private Legislation return HTTP 404
 *   - IA-18: document.title matches <h1> and final breadcrumb on sampled dashboard & topic
 *   - IA-20: unique clean slugs, legacy #/dashboard/insight-budget still resolves
 *   - Decision E: Home renders 6 top policy area cards + "All 32 topics"
 *   - Section 0.1: visible <table> area in initial viewport < 35%, summary/chart before first <table>
 *   - Section 0.2: reachable search input on every checked route
 *   - Section 0.3: 2-3 resolving next-question links on every checked route
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import {
  DASHBOARD_CATALOG_26,
  DASHBOARD_GROUPS,
  resolveDashboardLegacyId,
} from '../src/data/dashboardCatalog.ts';
import { DASHBOARD_DIRECTORY_30 } from '../src/data/dashboardDirectory.ts';
import type { CrsTopicsIndexPayload } from '../src/types/entities.ts';
import { startProductionDistTarget } from './checkUxServer.ts';
import { runPart3AndLeftoverChecks } from './checkIaPart3.ts';

const CHROME_HEADLESS_CANDIDATE =
  '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell';

const RESERVED_SLUGS = new Set([
  'home',
  'search',
  'dashboards',
  'dashboard',
  'topics',
  'topic',
  'activity',
  'entity',
  'api',
]);

interface Failure {
  check: string;
  detail: string;
}

interface RouteSpec {
  id: string;
  label: string;
  hash: string;
  expectedNav: 'home' | 'Dashboards' | 'Topics' | 'Activity' | 'Search' | 'none';
  expectBreadcrumb: boolean;
  checkSection0: boolean;
  checkTitleMatchesH1?: boolean;
}

const ROUTES: RouteSpec[] = [
  { id: 'home', label: 'Home', hash: '#/', expectedNav: 'home', expectBreadcrumb: false, checkSection0: true },
  { id: 'dashboards', label: 'Dashboards index', hash: '#/dashboards', expectedNav: 'Dashboards', expectBreadcrumb: true, checkSection0: true, checkTitleMatchesH1: true },
  { id: 'dashboard', label: 'Federal budget dashboard', hash: '#/dashboard/federal-budget', expectedNav: 'Dashboards', expectBreadcrumb: true, checkSection0: true, checkTitleMatchesH1: true },
  { id: 'topics', label: 'Topics index', hash: '#/topics', expectedNav: 'Topics', expectBreadcrumb: true, checkSection0: true, checkTitleMatchesH1: true },
  { id: 'topic-health', label: 'Health CRS topic', hash: '#/topic/health', expectedNav: 'Topics', expectBreadcrumb: true, checkSection0: true, checkTitleMatchesH1: true },
  { id: 'topic-small', label: 'Social Sciences CRS topic', hash: '#/topic/social-sciences-and-history', expectedNav: 'Topics', expectBreadcrumb: true, checkSection0: true, checkTitleMatchesH1: true },
  { id: 'activity', label: 'Activity page', hash: '#/activity', expectedNav: 'Activity', expectBreadcrumb: true, checkSection0: true, checkTitleMatchesH1: true },
  { id: 'search', label: 'Search results (EPA)', hash: '#/search?q=EPA', expectedNav: 'Search', expectBreadcrumb: true, checkSection0: true },
  { id: 'profile', label: 'EPA agency profile', hash: '#/entity/federal-agency/urn%3Aref%3Afederal-register-agency%3A145', expectedNav: 'none', expectBreadcrumb: true, checkSection0: true },
  { id: 'not-found', label: 'Not found page', hash: '#/no-such-page', expectedNav: 'none', expectBreadcrumb: true, checkSection0: false },
];

const OLD_PILLAR_LABELS = new Set([
  'fiscal',
  'money',
  'ethics',
  'legislation',
  'rulemaking',
  'healthcare',
  'courts',
  'reference',
]);

function checkStaticCatalogInvariants(failures: Failure[]): void {
  if (DASHBOARD_CATALOG_26.length !== 26) {
    failures.push({
      check: 'IA-04 (Catalog size)',
      detail: `Expected 26 dashboards, found ${DASHBOARD_CATALOG_26.length}`,
    });
  }
  if (DASHBOARD_GROUPS.length !== 7) {
    failures.push({
      check: 'IA-04 (Group count)',
      detail: `Expected 7 Option B groups, found ${DASHBOARD_GROUPS.length}`,
    });
  }
  for (const g of DASHBOARD_GROUPS) {
    if (g.dashboardSlugs.length > 6) {
      failures.push({
        check: 'IA-04 (Max group size)',
        detail: `Group "${g.id}" has ${g.dashboardSlugs.length} dashboards (> 6 limit)`,
      });
    }
  }
  const slugSet = new Set<string>();
  const legacyDirIds = new Set(DASHBOARD_DIRECTORY_30.map((d) => d.id));
  for (const entry of DASHBOARD_CATALOG_26) {
    if (slugSet.has(entry.slug)) {
      failures.push({ check: 'IA-20 (Unique slugs)', detail: `Duplicate slug "${entry.slug}"` });
    }
    slugSet.add(entry.slug);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.slug)) {
      failures.push({ check: 'IA-20 (Slug format)', detail: `Invalid slug "${entry.slug}"` });
    }
    if (RESERVED_SLUGS.has(entry.slug)) {
      failures.push({ check: 'IA-20 (Reserved slug)', detail: `Slug collides with reserved word: "${entry.slug}"` });
    }
    if (!legacyDirIds.has(entry.primaryLegacyId)) {
      failures.push({
        check: 'IA-04 (Legacy mapping)',
        detail: `Entry "${entry.slug}" primaryLegacyId "${entry.primaryLegacyId}" missing from DASHBOARD_DIRECTORY_30`,
      });
    }
    if (resolveDashboardLegacyId(entry.slug) !== entry.primaryLegacyId) {
      failures.push({
        check: 'IA-04 (Legacy resolver)',
        detail: `resolveDashboardLegacyId("${entry.slug}") did not return "${entry.primaryLegacyId}"`,
      });
    }
  }

  // Ensure every src/ file has zero references to removed TOPIC_LENSES
  const srcRoot = path.resolve(process.cwd(), 'src');
  const walk = (dir: string): string[] => {
    const out: string[] = [];
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, item.name);
      if (item.isDirectory()) out.push(...walk(full));
      else if (/\.(ts|tsx)$/.test(item.name)) out.push(full);
    }
    return out;
  };
  for (const file of walk(srcRoot)) {
    const text = fs.readFileSync(file, 'utf8');
    if (/\bTOPIC_LENSES\b/.test(text)) {
      failures.push({
        check: 'IA-17 (TOPIC_LENSES removed)',
        detail: `Found TOPIC_LENSES reference in ${path.relative(process.cwd(), file)}`,
      });
    }
  }
}

function iaHttpGet(url: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { timeout: 30_000 }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () =>
        resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') })
      );
    });
    req.on('timeout', () => req.destroy(new Error(`Timeout GET ${url}`)));
    req.on('error', reject);
  });
}

async function checkTopicsApi(baseUrl: string, failures: Failure[]): Promise<void> {
  const res = await iaHttpGet(`${baseUrl}/api/topics`);
  if (res.status !== 200) {
    failures.push({ check: 'Decision A (/api/topics)', detail: `Expected HTTP 200, got ${res.status}` });
    return;
  }
  const payload = JSON.parse(res.body) as CrsTopicsIndexPayload;
  if (!Array.isArray(payload.topics) || payload.topics.length !== 32) {
    failures.push({
      check: 'Decision A (32 CRS topics)',
      detail: `Expected 32 official CRS policy areas, got ${payload.topics?.length ?? 0}`,
    });
  }
  const bad = (payload.topics ?? []).filter((t) =>
    /^(commemorations|private legislation)$/i.test(t.name.trim())
  );
  if (bad.length > 0) {
    failures.push({
      check: 'Decision A (Excluded labels)',
      detail: `Found excluded non-scheme labels in /api/topics: ${bad.map((t) => t.name).join(', ')}`,
    });
  }
  if (!Array.isArray(payload.topCurrentCongress) || payload.topCurrentCongress.length !== 6) {
    failures.push({
      check: 'Decision E (Top 6)',
      detail: `Expected 6 topCurrentCongress topics, got ${payload.topCurrentCongress?.length ?? 0}`,
    });
  }
  for (const excludedSlug of ['commemorations', 'private-legislation']) {
    const exRes = await iaHttpGet(`${baseUrl}/api/topics/${excludedSlug}`);
    if (exRes.status !== 404) {
      failures.push({
        check: 'Decision A (404 excluded)',
        detail: `/api/topics/${excludedSlug} returned HTTP ${exRes.status} (expected 404)`,
      });
    }
  }
  // U2: verify all 32 topic briefings contain no raw committee/entity codes in stats or summary
  const rawCodeRe = /\b(?:urn:|org:|hs[a-z]{2}\d{2}\b)|\bled by \d+(?:,\d+)*\s*$/i;
  for (const t of payload.topics ?? []) {
    const detailRes = await iaHttpGet(`${baseUrl}/api/topics/${encodeURIComponent(t.slug)}`);
    if (detailRes.status !== 200) {
      failures.push({ check: 'U2 (Topic load)', detail: `/api/topics/${t.slug} returned HTTP ${detailRes.status}` });
      continue;
    }
    const detail = JSON.parse(detailRes.body) as {
      plainSummary?: string;
      stats?: Array<{ label?: string; value?: string; unit?: string }>;
    };
    if (detail.plainSummary && rawCodeRe.test(detail.plainSummary)) {
      failures.push({ check: 'U2 (Raw code in summary)', detail: `Topic "${t.slug}" plainSummary contains raw code: ${detail.plainSummary.slice(0, 120)}` });
    }
    for (const stat of detail.stats ?? []) {
      const combined = `${stat.label ?? ''} ${stat.value ?? ''} ${stat.unit ?? ''}`;
      if (rawCodeRe.test(combined)) {
        failures.push({ check: 'U2 (Raw code in stat)', detail: `Topic "${t.slug}" stat "${stat.label}" has raw code/count: "${stat.unit || stat.value}"` });
      }
    }
  }
  // Decision #6 (greenfield): old insight-* IDs return HTTP 404; canonical slugs return 200
  const legacyRes = await iaHttpGet(`${baseUrl}/api/insights/insight-budget`);
  if (legacyRes.status !== 404) {
    failures.push({
      check: 'Part 2 (Legacy ID removed)',
      detail: `/api/insights/insight-budget returned HTTP ${legacyRes.status} (expected 404)`,
    });
  }
  const canonRes = await iaHttpGet(`${baseUrl}/api/insights/federal-budget`);
  if (canonRes.status !== 200) {
    failures.push({
      check: 'Part 2 (Canonical slug live)',
      detail: `/api/insights/federal-budget returned HTTP ${canonRes.status} (expected 200)`,
    });
  }
}

async function launchIaBrowser(): Promise<Browser> {
  const envChrome = process.env.CHROME_PATH?.trim();
  const executablePath =
    envChrome && fs.existsSync(envChrome)
      ? envChrome
      : fs.existsSync(CHROME_HEADLESS_CANDIDATE)
        ? CHROME_HEADLESS_CANDIDATE
        : undefined;
  return chromium.launch({
    headless: true,
    executablePath,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
}

async function waitForSettled(page: Page): Promise<void> {
  await page.waitForSelector('h1', { timeout: 20_000 });
  try {
    await page.waitForFunction(
      () => {
        const busy = document.querySelectorAll('[aria-busy="true"]').length;
        const pulse = document.querySelectorAll('.animate-pulse').length;
        return busy === 0 && pulse === 0;
      },
      { timeout: 25_000 }
    );
  } catch (err) {
    console.warn(`  [warn] waitForSettled timed out: ${err instanceof Error ? err.message : String(err)}`);
  }
  await page.waitForTimeout(250);
}

interface IaRouteMetrics {
  navButtons: Array<{ text: string; ariaCurrent: string | null; height: number; width: number }>;
  brandAriaCurrent: string | null;
  headerOverflow: boolean;
  pageOverflow: boolean;
  hasBreadcrumb: boolean;
  breadcrumbAboveH1: boolean;
  breadcrumbLastText: string;
  breadcrumbOverflow: boolean;
  h1Text: string;
  docTitle: string;
  footerLinks: string[];
  hasSearchInput: boolean;
  nextLinks: string[];
  tableShare: number;
  hasLeadBeforeTable: boolean;
  homeTopicCards: number;
  allTopicsLink: string;
  topicIndexCards: number;
  homeDashboardCountText: string;
  homeFilterLabels: string[];
  chartLabelOverlaps: string[];
}

async function evaluateIaRouteDom(page: Page): Promise<IaRouteMetrics> {
  return page.evaluate(() => {
    const header = document.querySelector('header');
    const navButtons = header
      ? Array.from(header.querySelectorAll('nav a, nav button'))
          .filter((el) => {
            const rect = el.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0;
          })
          .map((el) => {
            const rect = el.getBoundingClientRect();
            return {
              text: (el.textContent ?? '').trim(),
              ariaCurrent: el.getAttribute('aria-current'),
              height: Math.round(rect.height),
              width: Math.round(rect.width),
            };
          })
      : [];
    const headerOverflow = header ? header.scrollWidth > header.clientWidth + 1 : false;
    const pageOverflow = document.documentElement.scrollWidth > window.innerWidth + 1;
    const brand = header?.querySelector('a[href="#/"], button[aria-current="page"]');
    const brandAriaCurrent = brand?.getAttribute('aria-current') ?? null;

    const breadcrumbNav = document.querySelector('nav[aria-label="Breadcrumb"]');
    const h1 = document.querySelector('main h1, h1');
    const breadcrumbAboveH1 = Boolean(
      breadcrumbNav &&
        h1 &&
        (breadcrumbNav.compareDocumentPosition(h1) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
    );
    const breadcrumbLast = breadcrumbNav
      ? Array.from(breadcrumbNav.querySelectorAll('li')).at(-1)?.querySelector('[aria-current="page"]')
      : null;
    const breadcrumbOverflow = breadcrumbNav
      ? breadcrumbNav.scrollWidth > breadcrumbNav.clientWidth + 1
      : false;

    const footerLinks = Array.from(document.querySelectorAll('footer a')).map((a) =>
      (a.textContent ?? '').trim()
    );
    const searchInput = document.querySelector(
      'input[type="search"], input[role="combobox"], [role="search"] input'
    );
    const nextLinks = Array.from(
      document.querySelectorAll<HTMLAnchorElement>('a[data-next-question-link="true"]')
    ).map((a) => a.getAttribute('href') ?? '');

    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const vpArea = Math.max(1, vw * vh);
    let tableVisibleArea = 0;
    const tables = Array.from(document.querySelectorAll('main table'));
    for (const tbl of tables) {
      const r = tbl.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const top = Math.max(0, r.top);
      const bottom = Math.min(vh, r.bottom);
      const left = Math.max(0, r.left);
      const right = Math.min(vw, r.right);
      if (bottom > top && right > left) tableVisibleArea += (bottom - top) * (right - left);
    }
    const firstTable = tables.find((t) => {
      const r = t.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    let hasLeadBeforeTable = true;
    if (firstTable) {
      const leadCandidates = Array.from(
        document.querySelectorAll('main p, main dl, main [role="img"], main svg')
      );
      hasLeadBeforeTable = leadCandidates.some((el) => {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return false;
        return (el.compareDocumentPosition(firstTable) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
      });
    }

    return {
      navButtons,
      brandAriaCurrent,
      headerOverflow,
      pageOverflow,
      hasBreadcrumb: Boolean(breadcrumbNav),
      breadcrumbAboveH1,
      breadcrumbLastText: breadcrumbLast?.textContent?.trim() ?? '',
      breadcrumbOverflow,
      h1Text: h1?.textContent?.trim() ?? '',
      docTitle: document.title,
      footerLinks,
      hasSearchInput: Boolean(searchInput),
      nextLinks,
      tableShare: tableVisibleArea / vpArea,
      hasLeadBeforeTable,
      homeTopicCards: document.querySelectorAll('a[data-home-topic-card="true"]').length,
      allTopicsLink:
        document.querySelector('main a[href="#/topics"]')?.textContent?.trim() ?? '',
      topicIndexCards: document.querySelectorAll(
        '[aria-labelledby="all-topics-heading"] li a[href^="#/topic/"]'
      ).length,
      homeDashboardCountText:
        document.querySelector('[data-testid="home-dashboard-count"]')?.textContent?.trim() ?? '',
      homeFilterLabels: Array.from(
        document.querySelectorAll('#explore-dashboards [role="group"] button, #explore-dashboards button[aria-pressed]')
      )
        .map((b) => (b.textContent ?? '').replace(/\s*\(\d+\)\s*$/, '').trim())
        .filter(Boolean),
      chartLabelOverlaps: (() => {
        const overlaps: string[] = [];
        for (const attr of ['data-chart-value-label', 'data-chart-axis-label']) {
          const els = Array.from(document.querySelectorAll<HTMLElement>(`[${attr}="true"]`)).filter((el) => {
            const st = window.getComputedStyle(el);
            if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return false;
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
          });
          for (let i = 0; i < els.length; i++) {
            const a = els[i].getBoundingClientRect();
            for (let j = i + 1; j < els.length; j++) {
              const b = els[j].getBoundingClientRect();
              const xOverlap = Math.min(a.right, b.right) - Math.max(a.left, b.left);
              const yOverlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
              if (xOverlap > 1 && yOverlap > 1) {
                overlaps.push(`${attr}: "${els[i].textContent?.trim()}" overlaps "${els[j].textContent?.trim()}"`);
              }
            }
          }
        }
        return overlaps;
      })(),
    };
  });
}

function assertIaRouteMetrics(
  route: RouteSpec,
  vp: { width: number; height: number },
  data: IaRouteMetrics,
  discoveredNextLinks: Set<string>,
  failures: Failure[]
): void {
  const tag = `${route.label} @ ${vp.width}x${vp.height}`;
  for (const label of ['Dashboards', 'Topics', 'Activity', 'Search']) {
    const found = data.navButtons.find((b) => b.text === label);
    if (!found) {
      failures.push({ check: `IA-06 (${tag})`, detail: `Missing header item "${label}"` });
    } else if (vp.width <= 390 && found.height < 44) {
      failures.push({ check: `IA-06 (${tag})`, detail: `Header item "${label}" height ${found.height}px < 44px on phone` });
    }
  }
  if (data.headerOverflow) failures.push({ check: `IA-06 (${tag})`, detail: 'Header overflows horizontally' });
  if (data.pageOverflow) failures.push({ check: `U5 Sideways scroll (${tag})`, detail: `Horizontal overflow at ${vp.width}px viewport` });

  const activeNavTexts = data.navButtons.filter((b) => b.ariaCurrent === 'page').map((b) => b.text);
  if (route.expectedNav === 'home') {
    if (activeNavTexts.length > 0) failures.push({ check: `IA-07 (${tag})`, detail: `Expected no primary nav active on Home, got [${activeNavTexts.join(', ')}]` });
    if (data.brandAriaCurrent !== 'page') failures.push({ check: `IA-07 (${tag})`, detail: `Expected brand aria-current="page" on Home, got "${data.brandAriaCurrent}"` });
  } else if (route.expectedNav === 'none') {
    if (activeNavTexts.length > 0) failures.push({ check: `IA-07 (${tag})`, detail: `Expected no nav item active, got [${activeNavTexts.join(', ')}]` });
  } else if (activeNavTexts.length !== 1 || activeNavTexts[0] !== route.expectedNav) {
    failures.push({ check: `IA-07 (${tag})`, detail: `Expected aria-current="page" only on "${route.expectedNav}", got [${activeNavTexts.join(', ')}]` });
  }

  if (route.expectBreadcrumb) {
    if (!data.hasBreadcrumb || !data.breadcrumbAboveH1 || !data.breadcrumbLastText) {
      failures.push({ check: `IA-08 (${tag})`, detail: `Breadcrumb failed (exists=${data.hasBreadcrumb}, aboveH1=${data.breadcrumbAboveH1}, last="${data.breadcrumbLastText}")` });
    }
    if (data.breadcrumbOverflow) failures.push({ check: `IA-08 (${tag})`, detail: 'Breadcrumb overflows horizontally' });
  }
  for (const label of ['Home', 'Dashboards', 'Topics', 'Activity', 'Search']) {
    if (!data.footerLinks.includes(label)) failures.push({ check: `IA-09 (${tag})`, detail: `Footer missing internal link "${label}"` });
  }
  if (route.checkTitleMatchesH1 && vp.width === 1280) {
    if (!data.h1Text || !data.docTitle.toLowerCase().startsWith(data.h1Text.toLowerCase())) {
      failures.push({ check: `U5/IA-18 (${tag})`, detail: `document.title "${data.docTitle}" does not start with h1 "${data.h1Text}"` });
    }
    if (data.breadcrumbLastText !== data.h1Text) {
      failures.push({ check: `IA-18 (${tag})`, detail: `Final breadcrumb "${data.breadcrumbLastText}" !== h1 "${data.h1Text}"` });
    }
  }
  if (route.checkSection0) {
    if (!data.hasLeadBeforeTable) failures.push({ check: `0.1 (${tag})`, detail: 'First visible <table> appeared before any summary paragraph, figure, or chart.' });
    if (data.tableShare >= 0.35) failures.push({ check: `0.1 (${tag})`, detail: `Visible <table> covers ${(data.tableShare * 100).toFixed(1)}% of initial viewport (>= 35% limit).` });
    if (!data.hasSearchInput) failures.push({ check: `0.2 (${tag})`, detail: 'No reachable search input found on page.' });
    if (data.nextLinks.length < 2 || data.nextLinks.length > 3) failures.push({ check: `0.3 (${tag})`, detail: `Expected 2-3 next-question links, found ${data.nextLinks.length}.` });
    for (const href of data.nextLinks) {
      if (href.startsWith('#/')) discoveredNextLinks.add(href);
    }
  }
  if (route.id === 'home' && vp.width === 1280) {
    if (data.homeTopicCards !== 6) failures.push({ check: 'Decision E (Home top 6)', detail: `Expected 6 home policy-area cards, found ${data.homeTopicCards}.` });
    if (!/All\s+32\s+topics/i.test(data.allTopicsLink)) failures.push({ check: 'Decision E (All 32 topics link)', detail: `Expected "All 32 topics" link on Home, got "${data.allTopicsLink}".` });
    if (!/\b26\s+dashboards\b/i.test(data.homeDashboardCountText)) {
      failures.push({ check: 'U1 (Home 26 dashboards)', detail: `Expected home dashboard count to say "26 dashboards", got "${data.homeDashboardCountText}".` });
    }
    const oldHits = data.homeFilterLabels.filter((lbl) => OLD_PILLAR_LABELS.has(lbl.toLowerCase()));
    if (oldHits.length > 0) {
      failures.push({ check: 'U1 (No old 8-pillar filters)', detail: `Home still renders old filter label(s): ${oldHits.join(', ')}` });
    }
  }
  if (route.id === 'topic-health' && vp.width <= 390 && data.chartLabelOverlaps.length > 0) {
    failures.push({
      check: `U4 (390px chart label overlap on ${route.id})`,
      detail: data.chartLabelOverlaps.slice(0, 4).join('; '),
    });
  }
  if (route.id === 'topics' && vp.width === 1280 && data.topicIndexCards !== 32) {
    failures.push({ check: 'Decision A (Topics index count)', detail: `Expected 32 CRS policy-area cards on #/topics, found ${data.topicIndexCards}.` });
  }
  console.log(
    `  [OK] ${tag.padEnd(40)} nav=${activeNavTexts[0] ?? (data.brandAriaCurrent === 'page' ? 'Brand(home)' : 'none')} table=${(data.tableShare * 100).toFixed(1)}% nextQ=${data.nextLinks.length}`
  );
}

async function auditRouteAtViewport(
  page: Page,
  baseUrl: string,
  route: RouteSpec,
  vp: { width: number; height: number },
  discoveredNextLinks: Set<string>,
  failures: Failure[]
): Promise<void> {
  await page.goto(`${baseUrl}/${route.hash}`, { waitUntil: 'domcontentloaded' });
  await waitForSettled(page);
  const data = await evaluateIaRouteDom(page);
  assertIaRouteMetrics(route, vp, data, discoveredNextLinks, failures);
}

async function runIaGateCli(): Promise<void> {
  const failures: Failure[] = [];
  checkStaticCatalogInvariants(failures);

  const target = await startProductionDistTarget();
  console.log(`Running CL-IA-1 check:ia against ${target.description}...`);

  try {
    await checkTopicsApi(target.baseUrl, failures);
    const browser = await launchIaBrowser();
    const discoveredNextLinks = new Set<string>();
    try {
      for (const vp of [
        { width: 390, height: 844 },
        { width: 1280, height: 800 },
      ]) {
        const ctx = await browser.newContext({ viewport: vp });
        const page = await ctx.newPage();
        try {
          for (const route of ROUTES) {
            await auditRouteAtViewport(page, target.baseUrl, route, vp, discoveredNextLinks, failures);
          }
        } finally {
          await ctx.close();
        }
      }

      // 0.3: verify sampled next-question links resolve (not Not Found)
      const checkLinks = Array.from(discoveredNextLinks).slice(0, 6);
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      try {
        for (const hash of checkLinks) {
          await page.goto(`${target.baseUrl}/${hash}`, { waitUntil: 'domcontentloaded' });
          await waitForSettled(page);
          const heading = (await page.locator('h1').first().textContent())?.trim() ?? '';
          if (!heading || /not found/i.test(heading)) {
            failures.push({
              check: '0.3 (Next question resolution)',
              detail: `Link "${hash}" resolved to missing/not-found heading "${heading}".`,
            });
          }
        }
        console.log(`  [OK] Verified ${checkLinks.length} unique next-question link destinations.`);
      } finally {
        await ctx.close();
      }

      await runPart3AndLeftoverChecks(target.baseUrl, browser, failures);
    } finally {
      await browser.close();
    }
  } finally {
    await target.close();
  }

  if (failures.length > 0) {
    console.error(`\nIA GATE FAILED with ${failures.length} failure(s):`);
    for (const f of failures) {
      console.error(`  - [${f.check}] ${f.detail}`);
    }
    process.exit(1);
  }

  console.log('PASS: All CL-IA-1 Part 1 and Section 0 checks passed.');
}

runIaGateCli().catch((err) => {
  console.error('IA GATE ERROR:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
