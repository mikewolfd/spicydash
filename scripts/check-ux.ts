/**
 * CL-UX-1 Section 16 Browser UX Gate (`npm run check:ux`).
 *
 * Runs one check after another in headless Chromium via Playwright:
 *   combobox   Keyboard arrows / Enter / Escape and the spoken option count
 *   search     The `?type=` filter survives Back, focus lands on <h1>, Back restores scroll (+/- 40px)
 *   notfound   Unknown route / topic / dashboard / profile give an honest Not Found page (no Retry)
 *   profile    Direct profile load has no "Back to search"; landmarks, single <h1>, skip link
 *   drawer     The source-table drawers of several dashboards show no internal columns
 *   matrix     Ten pages at 390px (4x CPU) and 1280px: CLS <= 0.05, no sideways scroll, no
 *              third-party hosts (search may ask our own search service), no published file asked
 *              for twice, no axe-core WCAG 2.2 AA violation
 * A page that does not finish loading is a failure.
 *
 * It starts this checkout's production build (`dist/`) on a free port.
 *
 * Optional flags:
 *   --base-url=http://localhost:3000   (check another copy of the site instead)
 *   --only=<name of a check above, or part of a matrix page id>
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Browser, BrowserContext, Page } from 'playwright';
import { finishGate, launchGateBrowser, waitUntilSettled, type GateFailure } from './browserGate.ts';
import { DDK_DATA_ORIGIN, DDK_SEARCH_API_URL } from '../src/config/catalogUrls.ts';
import { startSiteTarget } from './checkSite.ts';
import {
  findComboboxProblems,
  findDirectProfileProblems,
  findDrawerProblems,
  findFocusProblems,
  findLostFilterProblems,
  findMatrixProblems,
  findNotFoundPageProblems,
  findScrollRestoreProblems,
} from './uxRules.ts';

const require = createRequire(import.meta.url);
const AXE_SCRIPT_PATH = require.resolve('axe-core/axe.min.js');

/** Dashboards whose source tables come from different parts of the catalog. */
const DRAWER_DASHBOARDS = [
  'federal-budget',
  'official-financial-disclosures',
  'lobbying-and-outside-spending',
  'medicare-medicaid-drugs',
  'supreme-court-cases',
  'fcc-filings',
  'awards-and-leases',
];

interface MatrixPage {
  id: string;
  label: string;
  hash: string;
  /** The one address outside the site that this page is meant to ask as it opens. */
  asks?: string;
}

const CORE_MATRIX_PAGES: readonly MatrixPage[] = [
  { id: 'home', label: 'Home', hash: '#/' },
  // The reader's search is the request here, and SpicyGov's own search service answers it.
  { id: 'search', label: 'Search (EPA)', hash: '#/search?q=EPA', asks: DDK_SEARCH_API_URL },
  {
    id: 'epa',
    label: 'EPA agency profile',
    hash: '#/entity/federal-agency/urn%3Aref%3Afederal-register-agency%3A145',
  },
  { id: 'dashboard', label: 'Budget dashboard', hash: '#/dashboard/federal-budget' },
  { id: 'bill-diffs', label: 'Bill diffs dashboard', hash: '#/dashboard/bill-version-changes' },
  {
    id: 'money-influence',
    label: 'Lobbying & outside spending dashboard',
    hash: '#/dashboard/lobbying-and-outside-spending',
  },
  {
    id: 'telecom-independent',
    label: 'FCC filings dashboard',
    hash: '#/dashboard/fcc-filings',
  },
  {
    id: 'healthcare',
    label: 'Medicare & Medicaid drugs dashboard',
    hash: '#/dashboard/medicare-medicaid-drugs',
  },
  {
    id: 'foreign-footprint',
    label: 'Foreign agent registrations dashboard',
    hash: '#/dashboard/foreign-agent-registrations',
  },
  { id: 'topic', label: 'Health topic', hash: '#/topic/health' },
];

interface NetworkTracker {
  thirdPartyHosts: Set<string>;
  apiCallCounts: Map<string, number>;
  stop: () => void;
}

function parseUxCliArgs(): { baseUrl: string | null; only: string } {
  let baseUrl: string | null = process.env.UX_BASE_URL?.trim() || null;
  let only = '';
  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith('--base-url=')) baseUrl = arg.slice('--base-url='.length).trim();
    if (arg.startsWith('--only=')) only = arg.slice('--only='.length).toLowerCase();
  }
  return { baseUrl: baseUrl ? baseUrl.replace(/\/+$/, '') : null, only };
}

async function createMeasuredContext(
  browser: Browser,
  width: number,
  height: number
): Promise<BrowserContext> {
  const context = await browser.newContext({ viewport: { width, height } });
  await context.addInitScript(() => {
    const win = window as unknown as {
      __uxCls?: number;
      __uxShifts?: Array<{ value: number; sources: string[] }>;
    };
    win.__uxShifts = [];
    // Without layout-shift support the score stays "not a number", which fails the limit.
    win.__uxCls = PerformanceObserver.supportedEntryTypes.includes('layout-shift') ? 0 : Number.NaN;
    const obs = new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as Array<
        PerformanceEntry & {
          value?: number;
          hadRecentInput?: boolean;
          sources?: Array<{ node?: Element | null }>;
        }
      >) {
        if (entry.hadRecentInput) continue;
        const v = entry.value ?? 0;
        win.__uxCls = (win.__uxCls ?? 0) + v;
        if (v > 0.001) {
          const srcs = (entry.sources ?? []).map((s) => {
            const el = s.node;
            if (!el) return 'null';
            return `${el.tagName}${el.id ? `#${el.id}` : ''}`;
          });
          win.__uxShifts?.push({ value: Number(v.toFixed(4)), sources: srcs });
        }
      }
    });
    obs.observe({ type: 'layout-shift', buffered: true });
  });
  return context;
}

/** Pages read the public Parquet files from here. */
const DATA_HOST = new URL(DDK_DATA_ORIGIN).host;

export function attachNetworkTracker(page: Pick<Page, 'on' | 'off'>, baseOrigin: string, asks?: string): NetworkTracker {
  const thirdPartyHosts = new Set<string>();
  const apiCallCounts = new Map<string, number>();
  const onRequest = (req: { url: () => string; method: () => string }) => {
    const parsed = new URL(req.url());
    if (parsed.protocol === 'data:' || parsed.protocol === 'blob:') return;
    if (parsed.host === DATA_HOST || `${parsed.origin}${parsed.pathname}` === asks) return;
    if (parsed.origin !== baseOrigin) {
      thirdPartyHosts.add(parsed.host);
    } else if (req.method() === 'GET' && parsed.pathname.startsWith('/data/')) {
      const key = `${parsed.pathname}${parsed.search}`;
      apiCallCounts.set(key, (apiCallCounts.get(key) ?? 0) + 1);
    }
  };
  page.on('request', onRequest);
  return {
    thirdPartyHosts,
    apiCallCounts,
    stop: () => page.off('request', onRequest),
  };
}

/** Records a failure and returns false when the page is still loading; nothing may be measured then. */
async function waitForPageReady(page: Page, check: string, failures: GateFailure[]): Promise<boolean> {
  const unsettled = await waitUntilSettled(page);
  if (unsettled) failures.push({ check: `Page loads (${check})`, detail: unsettled });
  return unsettled === null;
}

async function runJourney1Combobox(
  browser: Browser,
  baseUrl: string,
  failures: GateFailure[]
): Promise<void> {
  const ctx = await createMeasuredContext(browser, 1280, 800);
  const page = await ctx.newPage();
  try {
    await page.goto(`${baseUrl}/#/`, { waitUntil: 'domcontentloaded' });
    if (!(await waitForPageReady(page, 'combobox', failures))) return;

    const input = page.locator('input[role="combobox"]').first();
    await input.click();
    await input.fill('EPA');

    const listbox = page.locator('[role="listbox"]').first();
    await listbox.waitFor({ state: 'visible', timeout: 8000 });

    const optionCount = await listbox.locator('[role="option"]').count();
    if (optionCount === 0) {
      failures.push({
        check: 'Journey 1 (Combobox)',
        detail: 'Typing "EPA" showed an empty listbox (0 options).',
      });
      return;
    }

    await input.press('ArrowDown');
    const activeOption = await input.getAttribute('aria-activedescendant');
    const spokenText = await page.evaluate(() =>
      Array.from(document.querySelectorAll('[role="status"]'))
        .map((el) => el.textContent?.trim() ?? '')
        .join(' ')
    );
    await input.press('Escape');
    failures.push(...findComboboxProblems({ activeOption, spokenText, isOpenAfterEscape: await listbox.isVisible() }));

    await input.press('ArrowDown');
    await listbox.waitFor({ state: 'visible', timeout: 5000 });
    await input.press('Enter');
    await page.waitForFunction(() => window.location.hash !== '#/' && window.location.hash !== '', {
      timeout: 6000,
    });
  } finally {
    await ctx.close();
  }
}

async function runJourney2And3FilterFocusAndScroll(
  browser: Browser,
  baseUrl: string,
  failures: GateFailure[]
): Promise<void> {
  const ctx = await createMeasuredContext(browser, 1280, 800);
  const page = await ctx.newPage();
  try {
    // Journey 2: ?type= filter persists across Back + forward click focuses <h1>
    await page.goto(`${baseUrl}/#/search?q=EPA`, { waitUntil: 'domcontentloaded' });
    if (!(await waitForPageReady(page, 'search', failures))) return;
    await page.locator('main a[href^="#/entity/"]').first().waitFor({ state: 'visible', timeout: 15000 });

    const filterButtons = page.locator('button[aria-pressed]');
    const filterCount = await filterButtons.count();
    let clickedFilter = false;
    for (let i = 0; i < filterCount; i += 1) {
      const btn = filterButtons.nth(i);
      const label = (await btn.textContent())?.trim() ?? '';
      if (!/^All\b/i.test(label) && /\d/.test(label)) {
        await btn.click();
        clickedFilter = true;
        break;
      }
    }
    if (!clickedFilter) {
      failures.push({
        check: 'Journey 2 (Search ?type= filter)',
        detail: 'Could not find a non-All type filter chip on #/search?q=EPA.',
      });
      return;
    }

    await page.waitForFunction(() => window.location.hash.includes('type='), { timeout: 4000 });
    const filteredHash = await page.evaluate(() => window.location.hash);

    // Click first profile result card and verify focus lands on H1
    const firstResult = page.locator('main a[href^="#/entity/"]').first();
    await firstResult.waitFor({ state: 'visible', timeout: 6000 });
    await firstResult.click();

    await page.waitForFunction(
      () => window.location.hash.startsWith('#/entity/'),
      { timeout: 6000 }
    );
    await page.waitForTimeout(150);
    const immediateFocusTag = await page.evaluate(
      () => document.activeElement?.tagName ?? 'NONE'
    );
    if (!(await waitForPageReady(page, 'search', failures))) return;
    const settledFocusTag = await page.evaluate(
      () => document.activeElement?.tagName ?? 'NONE'
    );
    failures.push(...findFocusProblems(immediateFocusTag, settledFocusTag));

    await page.goBack();
    if (!(await waitForPageReady(page, 'search', failures))) return;
    const restoredHash = await page.evaluate(() => window.location.hash);
    failures.push(...findLostFilterProblems(filteredHash, restoredHash));

    // Journey 3: Back restores scroll position within +/- 40px
    const page3 = await ctx.newPage();
    await page3.goto(`${baseUrl}/#/search?q=EPA`, { waitUntil: 'domcontentloaded' });
    if (!(await waitForPageReady(page3, 'search', failures))) return;
    await page3.locator('main a[href^="#/entity/"]').first().waitFor({ state: 'visible', timeout: 8000 });

    const targetScrollY = await page3.evaluate(() => {
      const maxScroll = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight
      );
      const desired = Math.min(620, Math.floor(maxScroll * 0.6));
      window.scrollTo({ top: desired, behavior: 'instant' });
      return window.scrollY;
    });

    if (targetScrollY < 100) {
      failures.push({
        check: 'Journey 3 (Back scroll restore)',
        detail: `Search page was too short to test scroll restoration (scrollY=${targetScrollY}).`,
      });
      return;
    }

    // Pick a result link already visible in the scrolled viewport so click does not scroll away
    const pickIdx = await page3.evaluate(() => {
      const links = Array.from(document.querySelectorAll('main a[href^="#/entity/"]'));
      const vh = window.innerHeight;
      for (let i = 0; i < links.length; i += 1) {
        const rect = links[i].getBoundingClientRect();
        if (rect.top >= 80 && rect.bottom <= vh - 20) return i;
      }
      return Math.max(0, links.length - 1);
    });
    const resultLinks = page3.locator('main a[href^="#/entity/"]');
    await resultLinks.nth(pickIdx).click();
    await page3.waitForFunction(() => window.location.hash.startsWith('#/entity/'), {
      timeout: 6000,
    });
    if (!(await waitForPageReady(page3, 'search', failures))) return;

    await page3.goBack();
    if (!(await waitForPageReady(page3, 'search', failures))) return;
    await page3.waitForTimeout(300);

    const restoredScrollY = await page3.evaluate(() => window.scrollY);
    failures.push(...findScrollRestoreProblems(targetScrollY, restoredScrollY));
  } finally {
    await ctx.close();
  }
}

async function runJourney4NotFound(
  browser: Browser,
  baseUrl: string,
  failures: GateFailure[]
): Promise<void> {
  const targets = [
    { label: 'Unknown route', hash: '#/does-not-exist-route' },
    { label: 'Unknown topic', hash: '#/topic/topic-does-not-exist' },
    { label: 'Unknown dashboard', hash: '#/dashboard/insight-does-not-exist' },
    {
      label: 'Unknown profile',
      hash: '#/entity/federal-agency/nonexistent-agency-key-99999',
    },
  ];
  const ctx = await createMeasuredContext(browser, 1280, 800);
  const page = await ctx.newPage();
  try {
    for (const target of targets) {
      await page.goto(`${baseUrl}/${target.hash}`, { waitUntil: 'domcontentloaded' });
      if (!(await waitForPageReady(page, target.label, failures))) continue;

      const facts = await page.evaluate(() => {
        const retryButtons = Array.from(document.querySelectorAll('button')).filter((b) =>
          /\b(?:retry|try again)\b/i.test(b.textContent ?? '')
        );
        return {
          h1Count: document.querySelectorAll('h1').length,
          h1Text: document.querySelector('h1')?.textContent?.trim() ?? '',
          bodyText: document.body.innerText ?? '',
          retryCount: retryButtons.length,
        };
      });
      failures.push(...findNotFoundPageProblems(target.label, facts));
    }
  } finally {
    await ctx.close();
  }
}

async function runJourney5DirectProfile(
  browser: Browser,
  baseUrl: string,
  failures: GateFailure[]
): Promise<void> {
  const ctx = await createMeasuredContext(browser, 1280, 800);
  const page = await ctx.newPage();
  try {
    await page.goto(
      `${baseUrl}/#/entity/federal-agency/urn%3Aref%3Afederal-register-agency%3A145`,
      { waitUntil: 'domcontentloaded' }
    );
    if (!(await waitForPageReady(page, 'direct profile', failures))) return;

    // Journey 5: direct profile load must not show "Back to search"
    const bodyText = await page.evaluate(() => document.body.innerText ?? '');
    // Journey 6: landmarks, single <h1> and skip link
    const landmarks = await page.evaluate(() => {
      const skip = document.querySelector('a[href="#main-content"]');
      return {
        headers: document.querySelectorAll('header').length,
        mains: document.querySelectorAll('main').length,
        footers: document.querySelectorAll('footer').length,
        h1s: document.querySelectorAll('h1').length,
        hasSkipLink: Boolean(skip && /skip to (?:main )?content/i.test(skip.textContent ?? '')),
      };
    });
    failures.push(...findDirectProfileProblems(bodyText, landmarks));
  } finally {
    await ctx.close();
  }
}

/** Opens the source-table drawer of one dashboard and reads the column headings of its preview. */
async function checkSourceDrawer(page: Page, baseUrl: string, slug: string, failures: GateFailure[]): Promise<void> {
  const check = `Source drawer (${slug})`;
  await page.goto(`${baseUrl}/#/dashboard/${slug}`, { waitUntil: 'domcontentloaded' });
  if (!(await waitForPageReady(page, slug, failures))) return;
  const openButton = page.locator('button', { hasText: /view source tables|source data/i }).first();
  if ((await openButton.count()) === 0) {
    failures.push({ check, detail: 'No button opens the source tables' });
    return;
  }
  await openButton.click();
  const dialog = page.locator('dialog[open], [role="dialog"]').first();
  await dialog.waitFor({ state: 'visible', timeout: 8000 });
  const headings = dialog.locator('th');
  const deadline = Date.now() + 15_000;
  while ((await headings.count()) === 0 && Date.now() < deadline) await page.waitForTimeout(250);
  const names = await headings.allTextContents();
  await page.keyboard.press('Escape');
  failures.push(...findDrawerProblems(slug, names, await dialog.isVisible()));
}

async function runJourney6SourceDrawers(browser: Browser, baseUrl: string, failures: GateFailure[]): Promise<void> {
  const ctx = await createMeasuredContext(browser, 1280, 800);
  const page = await ctx.newPage();
  try {
    for (const slug of DRAWER_DASHBOARDS) await checkSourceDrawer(page, baseUrl, slug, failures);
  } finally {
    await ctx.close();
  }
}

async function runPageMatrix(
  browser: Browser,
  baseUrl: string,
  baseOrigin: string,
  pages: typeof CORE_MATRIX_PAGES,
  failures: GateFailure[]
): Promise<void> {
  const viewports = [
    { name: 'phone', width: 390, height: 844 },
    { name: 'desktop', width: 1280, height: 800 },
  ];

  for (const target of pages) {
    for (const vp of viewports) {
      const ctx = await createMeasuredContext(browser, vp.width, vp.height);
      const page = await ctx.newPage();
      if (vp.width <= 390) {
        const cdp = await ctx.newCDPSession(page);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      }
      const net = attachNetworkTracker(page, baseOrigin, target.asks);

      try {
        await page.goto(`${baseUrl}/${target.hash}`, { waitUntil: 'domcontentloaded' });
        const isReady = await waitForPageReady(page, `${target.label} @ ${vp.width}px`, failures);
        net.stop();
        if (!isReady) continue;

        const metrics = await page.evaluate(() => {
          const win = window as unknown as {
            __uxCls?: number;
            __uxShifts?: Array<{ value: number; sources: string[] }>;
          };
          return {
            cls: Number((win.__uxCls ?? Number.NaN).toFixed(4)),
            shifts: win.__uxShifts ?? [],
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
            h1Count: document.querySelectorAll('h1').length,
          };
        });

        const tag = `${target.label} @ ${vp.width}px${vp.width <= 390 ? ' (4x CPU)' : ''}`;

        // Inject axe-core and run WCAG 2.2 AA ruleset
        await page.addScriptTag({ path: AXE_SCRIPT_PATH });
        const axeViolations = await page.evaluate(async () => {
          const axe = (
            window as unknown as {
              axe: {
                run: (
                  ctx: Document,
                  opts: { runOnly: { type: string; values: string[] } }
                ) => Promise<{
                  violations: Array<{ id: string; impact?: string; nodes: Array<{ html: string }> }>;
                }>;
              };
            }
          ).axe;
          const res = await axe.run(document, {
            runOnly: {
              type: 'tag',
              values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
            },
          });
          return res.violations.map((v) => ({
            id: v.id,
            impact: v.impact ?? 'unknown',
            count: v.nodes.length,
            sample: v.nodes[0]?.html?.slice(0, 120) ?? '',
          }));
        });

        const problems = findMatrixProblems(tag, {
          ...metrics,
          axeViolations,
          thirdPartyHosts: [...net.thirdPartyHosts],
          apiCallCounts: net.apiCallCounts,
        });
        failures.push(...problems);
        console.log(
          `  [${problems.length === 0 ? 'PASS' : 'FAIL'}] ${tag.padEnd(32)} CLS=${metrics.cls.toFixed(4)} overflow=${metrics.scrollWidth - metrics.innerWidth}px axe=${axeViolations.length}`
        );
      } finally {
        await ctx.close();
      }
    }
  }
}

type JourneyName = 'combobox' | 'search' | 'notfound' | 'profile' | 'drawer';

const JOURNEYS: Record<JourneyName, (browser: Browser, baseUrl: string, failures: GateFailure[]) => Promise<void>> = {
  combobox: runJourney1Combobox,
  search: runJourney2And3FilterFocusAndScroll,
  notfound: runJourney4NotFound,
  profile: runJourney5DirectProfile,
  drawer: runJourney6SourceDrawers,
};

export interface UxSelection {
  journeys: JourneyName[];
  pages: typeof CORE_MATRIX_PAGES;
}

/** The checks that `--only` asks for. A word that selects nothing is an error, not a pass. */
export function selectUxChecks(only: string): UxSelection {
  const names = Object.keys(JOURNEYS) as JourneyName[];
  if (!only) return { journeys: names, pages: CORE_MATRIX_PAGES };
  const selection: UxSelection = {
    journeys: names.filter((name) => name.includes(only)),
    pages: only === 'matrix' ? CORE_MATRIX_PAGES : CORE_MATRIX_PAGES.filter((p) => p.id.includes(only)),
  };
  if (selection.journeys.length + selection.pages.length === 0) {
    const known = [...names, 'matrix', ...CORE_MATRIX_PAGES.map((p) => p.id)];
    throw new Error(`--only=${only} selects no check. Known names: ${known.join(', ')}`);
  }
  return selection;
}

async function runUxGateCli(): Promise<void> {
  const { baseUrl: explicitBaseUrl, only } = parseUxCliArgs();
  const { journeys, pages } = selectUxChecks(only);
  const target = explicitBaseUrl
    ? { baseUrl: explicitBaseUrl, description: explicitBaseUrl, close: async () => undefined }
    : await startSiteTarget();
  const failures: GateFailure[] = [];
  console.log(`Running CL-UX-1 check:ux against ${target.description}...`);
  try {
    const browser = await launchGateBrowser();
    try {
      for (const name of journeys) {
        console.log(`Journey: ${name}`);
        await JOURNEYS[name](browser, target.baseUrl, failures);
      }
      if (pages.length > 0) {
        console.log(`Page matrix: ${pages.length} page(s)`);
        await runPageMatrix(browser, target.baseUrl, new URL(target.baseUrl).origin, pages, failures);
      }
    } finally {
      await browser.close();
    }
  } finally {
    await target.close();
  }
  finishGate('CL-UX-1 UX gate', failures, `journeys ${journeys.join(', ') || 'none'}; ${pages.length} matrix page(s).`);
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

if (isDirectRun) {
  runUxGateCli().catch((err) => {
    console.error('UX GATE ERROR:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
