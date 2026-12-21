/**
 * CL-VIS-1 Browser Visual Gate (`npm run check:visual`).
 *
 * Audits rendered pages in headless Chromium via the `playwright` library
 * (navigating each route once across desktop, tablet, and phone viewports):
 *   - Home, Search (results), Search (empty)
 *   - All 30 dashboards in DASHBOARD_DIRECTORY_30
 *   - Dashboards index, Topics index, Activity page, and sampled CRS topic
 *   - One profile for every archetype in ALL_22_ARCHETYPES
 *
 * Exits non-zero on ANY violation (zero allowlists).
 *
 * Optional flags:
 *   --base-url=http://localhost:3000
 *   --viewports=desktop,tablet,phone
 *   --filter=<substring>
 *   --screenshots-dir=<dir>
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium, type Page } from 'playwright';
import { ALL_22_ARCHETYPES } from '../src/data/archetypeRegistry.ts';
import { DASHBOARD_DIRECTORY_26 } from '../src/data/dashboardDirectory.ts';
import { parseCssColorTokens } from './visualScanners.ts';
import {
  buildInPageEvaluatorSource,
  type PageAuditSummary,
  type RouteAuditTarget,
  type ViewportSpec,
} from './visualAuditBrowserScript.ts';

const ALL_VIEWPORTS: ViewportSpec[] = [
  { name: 'desktop', width: 1280, height: 900 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'phone', width: 390, height: 844 },
];

const EPA_PHONE_HEIGHT_LIMIT = 12000;
const CHROME_HEADLESS_CANDIDATE =
  '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell';

const SCREENSHOT_TARGETS = new Set<string>([
  '#/',
  '#/search?q=EPA',
  '#/dashboard/federal-budget',
  '#/dashboard/federal-rulemaking',
  '#/dashboard/former-officials-and-data-flags',
  '#/dashboard/house-office-spending',
  '#/topic/health',
  '#/entity/federal-agency/urn%3Aref%3Afederal-register-agency%3A145',
  '#/entity/executive-order/14108',
  '#/entity/popular-act/Clean%20Water%20Act',
  '#/entity/corporate-family/org%3A24d2f6d5d536fbb2',
]);

function buildRouteMatrix(): RouteAuditTarget[] {
  const routes: RouteAuditTarget[] = [
    { label: 'Home', hash: '#/' },
    { label: 'Search (EPA)', hash: '#/search?q=EPA' },
    { label: 'Search (No results)', hash: '#/search?q=zzzznonexistent99999' },
  ];
  for (const dash of DASHBOARD_DIRECTORY_26) {
    routes.push({
      label: `Dashboard: ${dash.id}`,
      hash: `#/dashboard/${encodeURIComponent(dash.id)}`,
    });
  }
  routes.push(
    { label: 'Dashboards index', hash: '#/dashboards' },
    { label: 'Topics index', hash: '#/topics' },
    { label: 'Activity page', hash: '#/activity' },
    { label: 'Topic: health', hash: '#/topic/health' },
    { label: 'Topic: energy', hash: '#/topic/energy' },
  );
  for (const arch of ALL_22_ARCHETYPES) {
    routes.push({
      label: `Archetype: ${arch.id}`,
      hash: `#/entity/${encodeURIComponent(arch.id)}/${encodeURIComponent(arch.sampleKey)}`,
      isEpaProfile: arch.id === 'federal-agency',
    });
  }
  return routes;
}

function parseCliArgs(argv: string[]): {
  baseUrl: string;
  viewports: ViewportSpec[];
  filter: string;
  screenshotsDir: string | null;
} {
  let baseUrl = 'http://localhost:3000';
  let viewportNames: string[] | null = null;
  let filter = '';
  let screenshotsDir: string | null = null;
  for (const arg of argv) {
    if (arg.startsWith('--base-url=')) {
      baseUrl = arg.slice('--base-url='.length).replace(/\/$/, '');
    } else if (arg.startsWith('--viewports=')) {
      viewportNames = arg
        .slice('--viewports='.length)
        .split(',')
        .map((s) => s.trim());
    } else if (arg.startsWith('--filter=')) {
      filter = arg.slice('--filter='.length).toLowerCase();
    } else if (arg.startsWith('--screenshots-dir=')) {
      screenshotsDir = arg.slice('--screenshots-dir='.length).trim() || null;
    }
  }
  const viewports = viewportNames
    ? ALL_VIEWPORTS.filter((v) => viewportNames!.includes(v.name))
    : ALL_VIEWPORTS;
  return { baseUrl, viewports, filter, screenshotsDir };
}

function screenshotFileName(route: RouteAuditTarget, vpName: string): string {
  const slug = route.label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug}-${vpName}.png`;
}

function shouldCaptureScreenshot(route: RouteAuditTarget, vpName: string): boolean {
  if (vpName !== 'phone' && vpName !== 'desktop') return false;
  if (SCREENSHOT_TARGETS.has(route.hash)) return true;
  if (
    route.label === 'Archetype: member-of-congress' ||
    route.label === 'Archetype: bill-diff' ||
    route.label === 'Archetype: pac-committee'
  ) {
    return true;
  }
  return false;
}

async function waitForPageSettled(page: Page): Promise<void> {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const stillLoading = await page.evaluate(() => {
      if (document.querySelector('.animate-pulse, [aria-busy="true"]')) return true;
      const statuses = Array.from(document.querySelectorAll('[role="status"]'));
      if (
        statuses.some((el) => {
          const label = (el.getAttribute('aria-label') || el.textContent || '').toLowerCase();
          if (!label.includes('loading')) return false;
          const rect = el.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        })
      ) {
        return true;
      }
      const loadingCandidates = Array.from(
        document.querySelectorAll('main h1, main h2, main h3, main p, main div, main span')
      );
      return loadingCandidates.some((el) => {
        if (el.children.length > 0) return false;
        const txt = (el.textContent || '').trim();
        if (!txt) return false;
        if (/^Loading\b.*(?:\.\.\.|…)$/i.test(txt)) {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        }
        if (/^Querying source federal tables/i.test(txt)) {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        }
        return false;
      });
    });
    if (!stillLoading) break;
    await page.waitForTimeout(250);
  }
  await page.waitForTimeout(350);
  await page.evaluate(() =>
    Promise.race([
      Promise.all(
        document.getAnimations().map((a) =>
          a.finished.then(
            () => undefined,
            () => undefined /* Animation cancelled intentionally during route transition */
          )
        )
      ),
      new Promise((resolve) => setTimeout(resolve, 400)),
    ])
  );
}

async function runSingleRouteAudit(params: {
  page: Page;
  baseUrl: string;
  route: RouteAuditTarget;
  viewports: ViewportSpec[];
  allowedColors: string[];
  accentHex: string;
  evaluatorSource: string;
  screenshotsDir: string | null;
}): Promise<PageAuditSummary[]> {
  const { page, baseUrl, route, viewports, allowedColors, accentHex, evaluatorSource, screenshotsDir } = params;
  const results: PageAuditSummary[] = [];

  let currentConsoleErrors: string[] = [];
  let currentPageErrors: string[] = [];
  const onConsole = (msg: { type: () => string; text: () => string }) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (/WebSocket|vite|hmr/i.test(txt)) return;
      currentConsoleErrors.push(txt.slice(0, 220));
    }
  };
  const onPageError = (err: Error) => {
    currentPageErrors.push(String(err).slice(0, 220));
  };

  page.on('console', onConsole);
  page.on('pageerror', onPageError);

  try {
    const firstVp = viewports[0];
    await page.setViewportSize({ width: firstVp.width, height: firstVp.height });
    await page.goto(`${baseUrl}/${route.hash}`, { waitUntil: 'domcontentloaded', timeout: 25000 });
    await waitForPageSettled(page);

    for (let i = 0; i < viewports.length; i++) {
      const vp = viewports[i];
      if (i > 0) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.waitForTimeout(320);
        await page.evaluate(() =>
          Promise.race([
            Promise.all(
              document.getAnimations().map((a) =>
                a.finished.then(
                  () => undefined,
                  () => undefined /* Animation cancelled intentionally during viewport resize */
                )
              )
            ),
            new Promise((resolve) => setTimeout(resolve, 400)),
          ])
        );
      }

      const summary = await page.evaluate(
        ({ fnSrc, cfg }) => {
          const fn = new Function(`return (${fnSrc});`)() as (c: typeof cfg) => PageAuditSummary;
          return fn(cfg);
        },
        {
          fnSrc: evaluatorSource,
          cfg: {
            label: route.label,
            viewport: `${vp.name} (${vp.width}x${vp.height})`,
            allowedColors,
            accentHex,
          },
        }
      );

      summary.consoleErrors = currentConsoleErrors.slice(0, 5);
      summary.pageErrors = currentPageErrors.slice(0, 5);
      results.push(summary);

      if (screenshotsDir && shouldCaptureScreenshot(route, vp.name)) {
        const outPath = path.join(screenshotsDir, screenshotFileName(route, vp.name));
        await page.screenshot({ path: outPath, fullPage: false });
        if (route.hash === '#/dashboard/federal-budget' && vp.name === 'desktop') {
          await page.evaluate(() => {
            const svg = document.querySelector('main svg');
            if (svg) svg.scrollIntoView({ block: 'center', behavior: 'instant' });
          });
          await page.waitForTimeout(150);
          await page.screenshot({
            path: path.join(screenshotsDir, 'dashboard-federal-budget-chart-desktop.png'),
            fullPage: false,
          });
          await page.evaluate(() => window.scrollTo(0, 0));
        }
      }
    }
  } finally {
    page.off('console', onConsole);
    page.off('pageerror', onPageError);
  }

  return results;
}

function collectFailuresForPage(p: PageAuditSummary, isEpaProfile: boolean): string[] {
  const issues: string[] = [];
  if (p.textUnder12Count > 0) issues.push(`text<12px=${p.textUnder12Count}`);
  if (p.disallowedFontSizes.length > 0) {
    issues.push(`non-token fontSizes=[${p.disallowedFontSizes.join(',')}]`);
  }
  if (p.disallowedTextColors.length > 0) {
    issues.push(`non-token textColors=[${p.disallowedTextColors.slice(0, 3).join('; ')}]`);
  }
  if (p.disallowedRadii.length > 0) {
    issues.push(`non-token radii=[${p.disallowedRadii.join(',')}]`);
  }
  if (p.midWordBreakCount > 0) {
    issues.push(`midWordBreaks=${p.midWordBreakCount} (${p.midWordSamples.slice(0, 3).join('; ')})`);
  }
  if (p.crushedHeadingCount > 0) {
    issues.push(`crushedHeadings=${p.crushedHeadingCount} (${p.crushedHeadingSamples.slice(0, 3).join('; ')})`);
  }
  if (p.truncatedNumberCount > 0) {
    issues.push(`truncatedNumbers=${p.truncatedNumberCount} (${p.truncatedNumberSamples.slice(0, 3).join('; ')})`);
  }
  if (p.horizontalOverflowPx > 1) {
    issues.push(`overflowX=+${p.horizontalOverflowPx}px (${p.scrollWidth}>${p.innerWidth})`);
  }
  if (p.clippedControlCount > 0) {
    issues.push(`clipped=${p.clippedControlCount} (${p.clippedSamples.slice(0, 2).join('; ')})`);
  }
  if (p.oversizedRowCount > 0) {
    issues.push(`oversizedRows=${p.oversizedRowCount} (${p.oversizedRowSamples.slice(0, 2).join('; ')})`);
  }
  if (isEpaProfile && p.viewport.startsWith('phone') && p.scrollHeight > EPA_PHONE_HEIGHT_LIMIT) {
    issues.push(`EPA phone height=${p.scrollHeight}px > ${EPA_PHONE_HEIGHT_LIMIT}px`);
  }
  if (p.dualTableExposureCount > 0) {
    issues.push(`dualTableATExposure=${p.dualTableExposureCount}`);
  }
  if (p.smallTargetCount > 0) {
    issues.push(`targets<24px=${p.smallTargetCount} (${p.smallTargetSamples.slice(0, 3).join('; ')})`);
  }
  if (p.phoneSmallControlCount > 0) {
    issues.push(`phoneControls<44px=${p.phoneSmallControlCount} (${p.phoneSmallControlSamples.slice(0, 3).join('; ')})`);
  }
  if (p.mismatchedControlRowCount > 0) {
    issues.push(`mismatchedControlRow=${p.mismatchedControlRowCount} (${p.mismatchedControlRowSamples.slice(0, 2).join('; ')})`);
  }
  if (p.primaryButtonCount > 1) {
    issues.push(`primaryButtons=${p.primaryButtonCount} (${p.primaryButtonSamples.join(', ')})`);
  }
  if (p.lowContrastCount > 0) {
    issues.push(`lowContrast=${p.lowContrastCount} (${p.lowContrastSamples.slice(0, 2).join('; ')})`);
  }
  if (p.svgTextOverlapCount > 0) {
    issues.push(`svgTextOverlaps=${p.svgTextOverlapCount} (${p.svgTextOverlapSamples.slice(0, 2).join('; ')})`);
  }
  if (p.consoleErrors.length > 0) {
    issues.push(`consoleErrors=${p.consoleErrors.length} (${p.consoleErrors[0]})`);
  }
  if (p.pageErrors.length > 0) {
    issues.push(`pageErrors=${p.pageErrors.length} (${p.pageErrors[0]})`);
  }
  return issues;
}

async function runVisualGateCli(): Promise<void> {
  const { baseUrl, viewports, filter, screenshotsDir } = parseCliArgs(process.argv.slice(2));
  const cssPath = path.join(process.cwd(), 'src', 'index.css');
  const tokenMap = parseCssColorTokens(fs.readFileSync(cssPath, 'utf8'));
  const allowedColors = Array.from(new Set(tokenMap.values()));
  const accentHex = tokenMap.get('--color-accent') ?? '#245c3a';
  const evaluatorSource = buildInPageEvaluatorSource();

  if (screenshotsDir) {
    fs.mkdirSync(screenshotsDir, { recursive: true });
  }

  let routes = buildRouteMatrix();
  if (filter) {
    routes = routes.filter(
      (r) => r.label.toLowerCase().includes(filter) || r.hash.toLowerCase().includes(filter)
    );
  }
  const epaHashes = new Set(routes.filter((r) => r.isEpaProfile).map((r) => r.hash));

  console.log(
    `CL-VIS-1 Browser Visual Gate: auditing ${routes.length} routes x ${viewports.length} viewports (${routes.length * viewports.length} views) at ${baseUrl}`
  );

  const launchOpts = fs.existsSync(CHROME_HEADLESS_CANDIDATE)
    ? { executablePath: CHROME_HEADLESS_CANDIDATE, headless: true }
    : { headless: true };

  const browser = await chromium.launch(launchOpts);
  const allSummaries: PageAuditSummary[] = [];

  try {
    const context = await browser.newContext();
    const page = await context.newPage();

    for (let i = 0; i < routes.length; i++) {
      const route = routes[i];
      if ((i + 1) % 10 === 0 || i === 0 || i === routes.length - 1) {
        console.log(`  [${i + 1}/${routes.length}] ${route.label}`);
      }
      const routeResults = await runSingleRouteAudit({
        page,
        baseUrl,
        route,
        viewports,
        allowedColors,
        accentHex,
        evaluatorSource,
        screenshotsDir,
      });
      allSummaries.push(...routeResults);
    }
    await context.close();
  } finally {
    await browser.close();
  }

  const allFontSizes = new Set<number>();
  const allTextColors = new Set<string>();
  let totalMidWord = 0;
  let totalCrushed = 0;
  let totalTruncatedNum = 0;
  let totalOversizedRows = 0;
  let totalSmallTargets = 0;
  let totalPhoneSmall = 0;
  let totalUnder12 = 0;
  let epaPhoneHeight: number | null = null;
  const failures: { key: string; issues: string[] }[] = [];

  for (const s of allSummaries) {
    for (const f of s.fontSizesSeen) allFontSizes.add(f);
    for (const c of s.textColorsSeen) allTextColors.add(c);
    totalMidWord += s.midWordBreakCount;
    totalCrushed += s.crushedHeadingCount;
    totalTruncatedNum += s.truncatedNumberCount;
    totalOversizedRows += s.oversizedRowCount;
    totalSmallTargets += s.smallTargetCount;
    totalPhoneSmall += s.phoneSmallControlCount;
    totalUnder12 += s.textUnder12Count;
    const isEpa = epaHashes.has(s.route);
    if (isEpa && s.viewport.startsWith('phone')) {
      epaPhoneHeight = s.scrollHeight;
    }
    const issues = collectFailuresForPage(s, isEpa);
    if (issues.length > 0) {
      failures.push({ key: `${s.viewport} | ${s.label} (${s.route})`, issues });
    }
  }

  console.log('\n=== CL-VIS-1 Visual Gate Metrics ===');
  console.log(`  Views audited:           ${allSummaries.length}`);
  console.log(`  Mid-word breaks:         ${totalMidWord}`);
  console.log(`  Crushed headings:        ${totalCrushed}`);
  console.log(`  Truncated numbers:       ${totalTruncatedNum}`);
  console.log(`  Oversized rows/records:  ${totalOversizedRows}`);
  console.log(`  Targets < 24px:          ${totalSmallTargets}`);
  console.log(`  Phone controls < 44px:   ${totalPhoneSmall}`);
  console.log(`  Text < 12px:             ${totalUnder12}`);
  console.log(
    `  Distinct font sizes:     ${allFontSizes.size} (${Array.from(allFontSizes).sort((a, b) => a - b).join(', ')})`
  );
  console.log(
    `  Distinct text colors:    ${allTextColors.size} (${Array.from(allTextColors).sort().join(', ')})`
  );
  if (epaPhoneHeight !== null) {
    console.log(
      `  EPA phone page height:   ${epaPhoneHeight.toLocaleString('en-US')}px (limit ${EPA_PHONE_HEIGHT_LIMIT.toLocaleString('en-US')}px)`
    );
  }

  if (failures.length > 0) {
    console.error(`\nCL-VIS-1 Browser Visual Gate FAILED: ${failures.length} failing view(s).`);
    for (const f of failures.slice(0, 60)) {
      console.error(`  [FAIL] ${f.key}`);
      for (const issue of f.issues) {
        console.error(`         - ${issue}`);
      }
    }
    if (failures.length > 60) {
      console.error(`  ... and ${failures.length - 60} more failing views.`);
    }
    process.exit(1);
  }

  console.log('\nCL-VIS-1 Browser Visual Gate PASSED: 0 defects across all views.');
}

void runVisualGateCli().catch((err) => {
  console.error('CL-VIS-1 Browser Visual Gate crashed:', err);
  process.exit(1);
});
