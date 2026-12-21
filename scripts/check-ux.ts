/**
 * CL-UX-1 Section 16 Browser UX Gate (`npm run check:ux`).
 *
 * Runs sequentially (concurrency = 1) in headless Chromium via Playwright:
 *   1. Combobox keyboard arrows / Enter / Escape + ARIA live announcement
 *   2. Search `?type=` filter persists across Back + forward click focuses <h1>
 *   3. Back restores scroll position within +/- 40px
 *   4. Unknown route / topic / dashboard / profile render honest Not Found (no Retry, no blank)
 *   5. Direct profile load does not show "Back to search"
 *   6. Single <h1>, landmarks, skip link, and no internal columns in default Source Drawer preview
 *   7. 10-view quality matrix (Home, Search, EPA, Budget, Bill Diffs, Money & Influence, Telecom Independent, Healthcare, Foreign Footprint, Healthcare Topic) at 390px (4x CPU) & 1280px:
 *      - CLS <= 0.05
 *      - No sideways scroll at 390px
 *      - Zero third-party hosts before click
 *      - Zero duplicate /api/* GET requests on load
 *      - axe-core WCAG 2.2 AA + best-practice zero violations
 *
 * By default, serves the built production bundle from `dist/` (proxying `/api/*` to a
 * running local server on port 3000, or starting a temporary production server if port
 * 3000 is down).
 *
 * Optional flags:
 *   --base-url=http://localhost:3000   (check an already-running target URL directly)
 *   --only=<substring>
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { startProductionDistTarget } from './checkUxServer.ts';

const require = createRequire(import.meta.url);
const AXE_SCRIPT_PATH = require.resolve('axe-core/axe.min.js');

const CHROME_HEADLESS_CANDIDATE =
  '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell';
const CLS_LIMIT = 0.05;
const SCROLL_RESTORE_TOLERANCE_PX = 40;
const INTERNAL_DRAWER_COLUMNS = new Set([
  'source_record_id',
  'commit_sha',
  'release_id',
  'ingest_timestamp',
  'row_hash',
  'raw_json',
  'urn',
  '__index',
]);

const CORE_MATRIX_PAGES: ReadonlyArray<{ id: string; label: string; hash: string }> = [
  { id: 'home', label: 'Home', hash: '#/' },
  { id: 'search', label: 'Search (EPA)', hash: '#/search?q=EPA' },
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

interface CheckFailure {
  check: string;
  detail: string;
}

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

async function launchBrowser(): Promise<Browser> {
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
    win.__uxCls = 0;
    win.__uxShifts = [];
    try {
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
    } catch {
      // LayoutShift unsupported
    }
  });
  return context;
}

function attachNetworkTracker(page: Page, baseOrigin: string): NetworkTracker {
  const thirdPartyHosts = new Set<string>();
  const apiCallCounts = new Map<string, number>();
  const onRequest = (req: { url: () => string; method: () => string }) => {
    const urlStr = req.url();
    if (urlStr.startsWith('data:') || urlStr.startsWith('blob:')) return;
    try {
      const parsed = new URL(urlStr);
      if (parsed.origin !== baseOrigin) {
        thirdPartyHosts.add(parsed.host);
      } else if (req.method() === 'GET' && parsed.pathname.startsWith('/api/')) {
        const key = `${parsed.pathname}${parsed.search}`;
        apiCallCounts.set(key, (apiCallCounts.get(key) ?? 0) + 1);
      }
    } catch {
      // Ignore unparseable URLs
    }
  };
  page.on('request', onRequest);
  return {
    thirdPartyHosts,
    apiCallCounts,
    stop: () => page.off('request', onRequest),
  };
}

async function waitForPageReady(page: Page, timeoutMs = 30000): Promise<void> {
  await page.waitForSelector('h1', { timeout: timeoutMs });
  try {
    await page.waitForFunction(
      () => {
        const busy = document.querySelectorAll('[aria-busy="true"]').length;
        const skeletons = document.querySelectorAll('.animate-pulse').length;
        return busy === 0 && skeletons === 0;
      },
      { timeout: timeoutMs }
    );
  } catch (err) {
    console.warn(`  [warn] Page settle timed out: ${err instanceof Error ? err.message : String(err)}`);
  }
  await page.waitForTimeout(350);
}

async function runJourney1Combobox(
  browser: Browser,
  baseUrl: string,
  failures: CheckFailure[]
): Promise<void> {
  const ctx = await createMeasuredContext(browser, 1280, 800);
  const page = await ctx.newPage();
  try {
    await page.goto(`${baseUrl}/#/`, { waitUntil: 'domcontentloaded' });
    await waitForPageReady(page);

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
    const activeDesc = await input.getAttribute('aria-activedescendant');
    if (!activeDesc) {
      failures.push({
        check: 'Journey 1 (Combobox)',
        detail: 'ArrowDown did not set aria-activedescendant on the combobox input.',
      });
    }

    const liveText = await page.evaluate(() =>
      Array.from(document.querySelectorAll('[role="status"]'))
        .map((el) => el.textContent?.trim() ?? '')
        .join(' ')
    );
    if (!/\d+/.test(liveText)) {
      failures.push({
        check: 'Journey 1 (Combobox)',
        detail: `Expected ARIA live status announcement with option count; got "${liveText}".`,
      });
    }

    await input.press('Escape');
    const stillVisible = await listbox.isVisible();
    if (stillVisible) {
      failures.push({
        check: 'Journey 1 (Combobox)',
        detail: 'Pressing Escape did not close the combobox listbox.',
      });
    }

    await input.press('ArrowDown');
    try {
      await listbox.waitFor({ state: 'visible', timeout: 5000 });
    } catch (err) {
      console.warn(`  [warn] Combobox reopen wait: ${err instanceof Error ? err.message : String(err)}`);
    }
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
  failures: CheckFailure[]
): Promise<void> {
  const ctx = await createMeasuredContext(browser, 1280, 800);
  const page = await ctx.newPage();
  try {
    // Journey 2: ?type= filter persists across Back + forward click focuses <h1>
    await page.goto(`${baseUrl}/#/search?q=EPA`, { waitUntil: 'domcontentloaded' });
    await waitForPageReady(page);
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
    await waitForPageReady(page);
    const settledFocusTag = await page.evaluate(
      () => document.activeElement?.tagName ?? 'NONE'
    );
    if (immediateFocusTag !== 'H1' || settledFocusTag !== 'H1') {
      failures.push({
        check: 'Focus on H1 after click',
        detail: `Expected activeElement to be H1 immediately and after load; got immediate=${immediateFocusTag}, settled=${settledFocusTag}.`,
      });
    }

    await page.goBack();
    await waitForPageReady(page);
    const restoredHash = await page.evaluate(() => window.location.hash);
    if (!restoredHash.includes('type=')) {
      failures.push({
        check: 'Journey 2 (Search ?type= filter)',
        detail: `Lost ?type= filter after Back: before="${filteredHash}", after="${restoredHash}".`,
      });
    }

    // Journey 3: Back restores scroll position within +/- 40px
    const page3 = await ctx.newPage();
    await page3.goto(`${baseUrl}/#/search?q=EPA`, { waitUntil: 'domcontentloaded' });
    await waitForPageReady(page3);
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
    await waitForPageReady(page3);

    await page3.goBack();
    await waitForPageReady(page3);
    await page3.waitForTimeout(300);

    const restoredScrollY = await page3.evaluate(() => window.scrollY);
    const delta = Math.abs(restoredScrollY - targetScrollY);
    if (delta > SCROLL_RESTORE_TOLERANCE_PX) {
      failures.push({
        check: 'Journey 3 (Back scroll restore)',
        detail: `Expected scrollY within +/-${SCROLL_RESTORE_TOLERANCE_PX}px of ${targetScrollY}; got ${restoredScrollY} (delta=${delta}px).`,
      });
    }
  } finally {
    await ctx.close();
  }
}

async function runJourney4NotFound(
  browser: Browser,
  baseUrl: string,
  failures: CheckFailure[]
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
      await waitForPageReady(page);

      const audit = await page.evaluate(() => {
        const h1Text = document.querySelector('h1')?.textContent?.trim() ?? '';
        const bodyText = document.body.innerText ?? '';
        const retryButtons = Array.from(document.querySelectorAll('button')).filter((b) =>
          /\b(?:retry|try again)\b/i.test(b.textContent ?? '')
        );
        return {
          h1Count: document.querySelectorAll('h1').length,
          h1Text,
          hasNotFoundCopy: /\b(?:not found|couldn.t find|doesn.t exist|no matching|unknown)\b/i.test(
            bodyText
          ),
          retryCount: retryButtons.length,
          textLen: bodyText.trim().length,
        };
      });

      if (audit.h1Count !== 1 || !audit.h1Text || audit.textLen < 40) {
        failures.push({
          check: `Journey 4 (${target.label})`,
          detail: `Rendered blank or missing single H1 (h1Count=${audit.h1Count}, textLen=${audit.textLen}).`,
        });
      }
      if (!audit.hasNotFoundCopy) {
        failures.push({
          check: `Journey 4 (${target.label})`,
          detail: 'Did not render honest Not Found wording.',
        });
      }
      if (audit.retryCount > 0) {
        failures.push({
          check: `Journey 4 (${target.label})`,
          detail: 'Rendered a Retry / Try again button on a Not Found view.',
        });
      }
    }
  } finally {
    await ctx.close();
  }
}

async function runJourney5And6DirectLoadAndDrawer(
  browser: Browser,
  baseUrl: string,
  failures: CheckFailure[]
): Promise<void> {
  const ctx = await createMeasuredContext(browser, 1280, 800);
  const page = await ctx.newPage();
  try {
    await page.goto(
      `${baseUrl}/#/entity/federal-agency/urn%3Aref%3Afederal-register-agency%3A145`,
      { waitUntil: 'domcontentloaded' }
    );
    await waitForPageReady(page);

    // Journey 5: direct profile load must not show "Back to search"
    const bodyText = await page.evaluate(() => document.body.innerText ?? '');
    if (/back to search/i.test(bodyText)) {
      failures.push({
        check: 'Journey 5 (Direct profile back label)',
        detail: 'Direct profile load incorrectly rendered "Back to search".',
      });
    }

    // Journey 6: landmarks, single <h1>, skip link, and Source Drawer default columns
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
    if (
      landmarks.headers !== 1 ||
      landmarks.mains !== 1 ||
      landmarks.footers !== 1 ||
      landmarks.h1s !== 1 ||
      !landmarks.hasSkipLink
    ) {
      failures.push({
        check: 'Journey 6 (Landmarks & skip link)',
        detail: `Landmark mismatch: ${JSON.stringify(landmarks)}`,
      });
    }

    // Open Source Drawer on Budget dashboard where live Parquet preview renders by default
    await page.goto(`${baseUrl}/#/dashboard/federal-budget`, { waitUntil: 'domcontentloaded' });
    await waitForPageReady(page);
    const drawerBtn = page
      .locator('button', { hasText: /view source tables|source data/i })
      .first();
    await drawerBtn.click();
    const dialog = page.locator('dialog[open], [role="dialog"]').first();
    await dialog.waitFor({ state: 'visible', timeout: 8000 });
    try {
      await dialog.locator('th').first().waitFor({ state: 'visible', timeout: 10000 });
    } catch {
      // Handled below via headerCount === 0 assertion
    }

    const drawerAudit = await page.evaluate((banned: string[]) => {
      const dlg = document.querySelector('dialog[open], [role="dialog"]');
      if (!dlg) return { headerCount: 0, leaked: [] as string[] };
      const headers = Array.from(dlg.querySelectorAll('th')).map((th) =>
        (th.textContent ?? '').trim().toLowerCase().replace(/\s+/g, '_')
      );
      return {
        headerCount: headers.length,
        leaked: headers.filter((h) => banned.includes(h)),
      };
    }, [...INTERNAL_DRAWER_COLUMNS]);

    if (drawerAudit.headerCount === 0) {
      failures.push({
        check: 'Journey 6 (Source drawer columns)',
        detail: 'Source drawer rendered 0 preview table columns (unable to verify readable defaults).',
      });
    } else if (drawerAudit.leaked.length > 0) {
      failures.push({
        check: 'Journey 6 (Source drawer columns)',
        detail: `Internal columns leaked into default drawer view: ${drawerAudit.leaked.join(', ')}`,
      });
    }

    await page.keyboard.press('Escape');
    const stillOpen = await dialog.isVisible();
    if (stillOpen) {
      failures.push({
        check: 'Journey 6 (Source drawer Escape)',
        detail: 'Pressing Escape did not close the Source tables drawer.',
      });
    }
  } finally {
    await ctx.close();
  }
}

async function runCoreFiveMatrix(
  browser: Browser,
  baseUrl: string,
  baseOrigin: string,
  only: string,
  failures: CheckFailure[]
): Promise<void> {
  const viewports = [
    { name: 'phone', width: 390, height: 844 },
    { name: 'desktop', width: 1280, height: 800 },
  ];

  for (const target of CORE_MATRIX_PAGES) {
    if (only && !target.id.includes(only) && !'matrix'.includes(only)) continue;

    for (const vp of viewports) {
      const ctx = await createMeasuredContext(browser, vp.width, vp.height);
      const page = await ctx.newPage();
      if (vp.width <= 390) {
        const cdp = await ctx.newCDPSession(page);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      }
      const net = attachNetworkTracker(page, baseOrigin);

      try {
        await page.goto(`${baseUrl}/${target.hash}`, { waitUntil: 'domcontentloaded' });
        await waitForPageReady(page);
        net.stop();

        const metrics = await page.evaluate(() => {
          const win = window as unknown as {
            __uxCls?: number;
            __uxShifts?: Array<{ value: number; sources: string[] }>;
          };
          return {
            cls: Number((win.__uxCls ?? 0).toFixed(4)),
            shifts: win.__uxShifts ?? [],
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
            h1Count: document.querySelectorAll('h1').length,
          };
        });

        const tag = `${target.label} @ ${vp.width}px${vp.width <= 390 ? ' (4x CPU)' : ''}`;
        const dupes = [...net.apiCallCounts.entries()].filter(([, count]) => count > 1);
        const thirdParties = [...net.thirdPartyHosts];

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

        const status =
          metrics.cls <= CLS_LIMIT &&
          (vp.width > 390 || metrics.scrollWidth <= metrics.innerWidth) &&
          thirdParties.length === 0 &&
          dupes.length === 0 &&
          metrics.h1Count === 1 &&
          axeViolations.length === 0
            ? 'PASS'
            : 'FAIL';

        console.log(
          `  [${status}] ${tag.padEnd(32)} CLS=${metrics.cls.toFixed(4)} overflow=${metrics.scrollWidth - metrics.innerWidth}px axe=${axeViolations.length} 3p=${thirdParties.length} dupApi=${dupes.length}`
        );

        if (metrics.cls > CLS_LIMIT) {
          failures.push({
            check: `CLS (${tag})`,
            detail: `CLS ${metrics.cls.toFixed(4)} > ${CLS_LIMIT} (shifts=${JSON.stringify(metrics.shifts.slice(0, 3))})`,
          });
        }
        if (vp.width <= 390 && metrics.scrollWidth > metrics.innerWidth) {
          failures.push({
            check: `Sideways scroll (${tag})`,
            detail: `scrollWidth ${metrics.scrollWidth}px > innerWidth ${metrics.innerWidth}px`,
          });
        }
        if (metrics.h1Count !== 1) {
          failures.push({
            check: `Single H1 (${tag})`,
            detail: `Expected 1 <h1>, found ${metrics.h1Count}`,
          });
        }
        if (thirdParties.length > 0) {
          failures.push({
            check: `Zero 3P hosts before click (${tag})`,
            detail: `Contacted third-party hosts: ${thirdParties.join(', ')}`,
          });
        }
        if (dupes.length > 0) {
          failures.push({
            check: `No duplicate API calls (${tag})`,
            detail: `Duplicate GETs: ${dupes.map(([k, n]) => `${k} (x${n})`).join(', ')}`,
          });
        }
        if (axeViolations.length > 0) {
          failures.push({
            check: `axe-core WCAG 2.2 AA (${tag})`,
            detail: axeViolations
              .map((v) => `${v.id}[${v.impact}]x${v.count}: ${v.sample}`)
              .join(' | '),
          });
        }
      } finally {
        await ctx.close();
      }
    }
  }
}

async function runUxGateCli(): Promise<void> {
  const { baseUrl: explicitBaseUrl, only } = parseUxCliArgs();
  const target = explicitBaseUrl
    ? {
        baseUrl: explicitBaseUrl,
        description: explicitBaseUrl,
        close: async () => undefined,
      }
    : await startProductionDistTarget();
  const { baseUrl } = target;
  const baseOrigin = new URL(baseUrl).origin;
  const failures: CheckFailure[] = [];

  console.log(`Running CL-UX-1 check:ux sequentially against ${target.description}...`);
  const browser = await launchBrowser();
  try {
    if (!only || 'journey1'.includes(only) || 'combobox'.includes(only)) {
      console.log('1/7 Journey 1: Combobox keyboard arrows/Enter/Esc + live announcement');
      await runJourney1Combobox(browser, baseUrl, failures);
    }
    if (
      !only ||
      'journey2'.includes(only) ||
      'journey3'.includes(only) ||
      'focus'.includes(only) ||
      'scroll'.includes(only)
    ) {
      console.log('2-3/7 Journeys 2 & 3: Search ?type= filter, H1 focus, and Back scroll restore');
      await runJourney2And3FilterFocusAndScroll(browser, baseUrl, failures);
    }
    if (!only || 'journey4'.includes(only) || 'notfound'.includes(only)) {
      console.log('4/7 Journey 4: Unknown route/topic/dashboard/profile Not Found views');
      await runJourney4NotFound(browser, baseUrl, failures);
    }
    if (!only || 'journey5'.includes(only) || 'journey6'.includes(only) || 'drawer'.includes(only)) {
      console.log('5-6/7 Journeys 5 & 6: Direct profile load, landmarks, skip link, and drawer columns');
      await runJourney5And6DirectLoadAndDrawer(browser, baseUrl, failures);
    }
    console.log('7/7 Core 10-view matrix (CLS <= 0.05, 4x CPU on 390px, overflow, axe WCAG 2.2 AA + best-practice, 3P/dup API):');
    await runCoreFiveMatrix(browser, baseUrl, baseOrigin, only, failures);
  } finally {
    await browser.close();
    await target.close();
  }

  if (failures.length > 0) {
    console.error(`\nUX GATE FAILED with ${failures.length} failure(s):`);
    for (const f of failures) {
      console.error(`  - [${f.check}] ${f.detail}`);
    }
    process.exit(1);
  }

  console.log('PASS: All CL-UX-1 check:ux journeys, CLS, overflow, H1 focus, and axe-core checks passed.');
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
