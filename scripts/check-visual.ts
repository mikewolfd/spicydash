/**
 * CL-VIS-1 Browser Visual Gate (`npm run check:visual`).
 *
 * Audits rendered pages in real headless Chromium via the pre-installed `playwright-cli`
 * at 390x844 (phone), 768x1024 (tablet), and 1280x900 (desktop) across:
 *   - Home, Search (results), Search (empty)
 *   - All 30 dashboards in DASHBOARD_DIRECTORY
 *   - All 4 curated topics in TOPIC_LENSES
 *   - One profile for every archetype in ALL_22_ARCHETYPES
 *
 * Exits non-zero on ANY violation (zero allowlists).
 *
 * Optional flags:
 *   --base-url=http://localhost:3000
 *   --viewports=phone,tablet,desktop
 *   --filter=<substring>
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ALL_22_ARCHETYPES } from '../src/data/archetypeRegistry.ts';
import { DASHBOARD_DIRECTORY_30 } from '../src/data/dashboardDirectory.ts';
import { TOPIC_LENSES } from '../src/data/insightsAndTopics.ts';
import { parseCssColorTokens } from './visualScanners.ts';
import {
  buildInPageEvaluatorSource,
  type PageAuditSummary,
  type RouteAuditTarget,
  type ViewportSpec,
} from './visualAuditBrowserScript.ts';

const ALL_VIEWPORTS: ViewportSpec[] = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1280, height: 900 },
];

const EPA_PHONE_HEIGHT_LIMIT = 12000;

function buildRouteMatrix(): RouteAuditTarget[] {
  const routes: RouteAuditTarget[] = [
    { label: 'Home', hash: '#/' },
    { label: 'Search (EPA)', hash: '#/search?q=EPA' },
    { label: 'Search (No results)', hash: '#/search?q=zzzznonexistent99999' },
  ];
  for (const dash of DASHBOARD_DIRECTORY_30) {
    routes.push({
      label: `Dashboard: ${dash.id}`,
      hash: `#/dashboard/${encodeURIComponent(dash.id)}`,
    });
  }
  for (const topic of TOPIC_LENSES) {
    routes.push({
      label: `Topic: ${topic.id}`,
      hash: `#/topic/${encodeURIComponent(topic.id)}`,
    });
  }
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
} {
  let baseUrl = 'http://localhost:3000';
  let viewportNames: string[] | null = null;
  let filter = '';
  for (const arg of argv) {
    if (arg.startsWith('--base-url=')) {
      baseUrl = arg.slice('--base-url='.length).replace(/\/$/, '');
    } else if (arg.startsWith('--viewports=')) {
      viewportNames = arg.slice('--viewports='.length).split(',').map((s) => s.trim());
    } else if (arg.startsWith('--filter=')) {
      filter = arg.slice('--filter='.length).toLowerCase();
    }
  }
  const viewports = viewportNames
    ? ALL_VIEWPORTS.filter((v) => viewportNames!.includes(v.name))
    : ALL_VIEWPORTS;
  return { baseUrl, viewports, filter };
}

function runPlaywrightCli(session: string, args: string[], timeoutMs = 180000): string {
  return execFileSync('playwright-cli', [`-s=${session}`, ...args], {
    encoding: 'utf8',
    timeout: timeoutMs,
    maxBuffer: 32 * 1024 * 1024,
  });
}

function parsePlaywrightResult(stdout: string): PageAuditSummary[] {
  const marker = '### Result\n';
  const idx = stdout.indexOf(marker);
  if (idx === -1) {
    throw new Error(`Unexpected playwright-cli output (missing ### Result): ${stdout.slice(0, 400)}`);
  }
  const rest = stdout.slice(idx + marker.length);
  const endIdx = rest.indexOf('\n### ');
  const jsonText = (endIdx === -1 ? rest : rest.slice(0, endIdx)).trim();
  return JSON.parse(jsonText) as PageAuditSummary[];
}

function runViewportBatch(params: {
  session: string;
  baseUrl: string;
  viewport: ViewportSpec;
  routes: RouteAuditTarget[];
  allowedColors: string[];
  accentHex: string;
}): PageAuditSummary[] {
  const { session, baseUrl, viewport, routes, allowedColors, accentHex } = params;
  const evaluatorFn = buildInPageEvaluatorSource();

  // Batch routes in chunks of 12 so each run-code completes well within CLI timeouts
  const chunkSize = 12;
  const allResults: PageAuditSummary[] = [];

  for (let offset = 0; offset < routes.length; offset += chunkSize) {
    const chunk = routes.slice(offset, offset + chunkSize);
    const code = `async page => {
  const evaluatePageVisuals = ${evaluatorFn};
  await page.setViewportSize({ width: ${viewport.width}, height: ${viewport.height} });
  const results = [];
  const routes = ${JSON.stringify(chunk)};
  const allowedColors = ${JSON.stringify(allowedColors)};
  const accentHex = ${JSON.stringify(accentHex)};
  const baseUrl = ${JSON.stringify(baseUrl)};

  let currentConsoleErrors = [];
  let currentPageErrors = [];
  const onConsole = msg => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (/WebSocket|vite|hmr/i.test(txt)) return;
      currentConsoleErrors.push(txt.slice(0, 220));
    }
  };
  const onPageError = err => {
    currentPageErrors.push(String(err).slice(0, 220));
  };
  page.on('console', onConsole);
  page.on('pageerror', onPageError);

  try {
    for (const r of routes) {
      currentConsoleErrors = [];
      currentPageErrors = [];
      const targetUrl = baseUrl + '/' + r.hash;
      await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
      await page.waitForTimeout(350);
      // Wait for loading skeletons / spinners to settle (up to 6s)
      const deadline = Date.now() + 6000;
      while (Date.now() < deadline) {
        const stillLoading = await page.evaluate(() => {
          const statuses = Array.from(document.querySelectorAll('[role="status"]'));
          return statuses.some(el => {
            const label = (el.getAttribute('aria-label') || el.textContent || '').toLowerCase();
            if (!label.includes('loading')) return false;
            const rect = el.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0;
          });
        });
        if (!stillLoading) break;
        await page.waitForTimeout(200);
      }
      await page.waitForTimeout(150);

      const summary = await page.evaluate(evaluatePageVisuals, {
        label: r.label,
        viewport: ${JSON.stringify(`${viewport.name} (${viewport.width}x${viewport.height})`)},
        allowedColors,
        accentHex,
      });
      summary.consoleErrors = currentConsoleErrors.slice(0, 5);
      summary.pageErrors = currentPageErrors.slice(0, 5);
      results.push(summary);
    }
  } finally {
    page.off('console', onConsole);
    page.off('pageerror', onPageError);
  }
  return results;
}`;

    const stdout = runPlaywrightCli(session, ['run-code', code], 180000);
    allResults.push(...parsePlaywrightResult(stdout));
  }

  return allResults;
}

function collectFailuresForPage(
  p: PageAuditSummary,
  isEpaProfile: boolean
): string[] {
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

function runVisualGateCli(): void {
  const { baseUrl, viewports, filter } = parseCliArgs(process.argv.slice(2));
  const cssPath = path.join(process.cwd(), 'src', 'index.css');
  const tokenMap = parseCssColorTokens(fs.readFileSync(cssPath, 'utf8'));
  const allowedColors = Array.from(new Set(tokenMap.values()));
  const accentHex = tokenMap.get('--color-accent') ?? '#245c3a';

  let routes = buildRouteMatrix();
  if (filter) {
    routes = routes.filter(
      (r) => r.label.toLowerCase().includes(filter) || r.hash.toLowerCase().includes(filter)
    );
  }
  const epaHashes = new Set(routes.filter((r) => r.isEpaProfile).map((r) => r.hash));

  const session = `visgate${Date.now().toString().slice(-6)}`;
  console.log(
    `CL-VIS-1 Browser Visual Gate: auditing ${routes.length} routes x ${viewports.length} viewports (${routes.length * viewports.length} views) at ${baseUrl}`
  );

  const allSummaries: PageAuditSummary[] = [];
  try {
    runPlaywrightCli(session, ['open', `${baseUrl}/`, '--browser=chromium'], 60000);
    for (const vp of viewports) {
      console.log(`  Running ${vp.name} (${vp.width}x${vp.height})...`);
      const batch = runViewportBatch({
        session,
        baseUrl,
        viewport: vp,
        routes,
        allowedColors,
        accentHex,
      });
      allSummaries.push(...batch);
    }
  } finally {
    try {
      runPlaywrightCli(session, ['close'], 15000);
    } catch {
      /* session may already be closed */
    }
  }

  // Aggregate metrics matching deliverable (D)
  const allFontSizes = new Set<number>();
  const allTextColors = new Set<string>();
  let totalMidWord = 0;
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
  console.log(`  Oversized rows/records:  ${totalOversizedRows}`);
  console.log(`  Targets < 24px:          ${totalSmallTargets}`);
  console.log(`  Phone controls < 44px:   ${totalPhoneSmall}`);
  console.log(`  Text < 12px:             ${totalUnder12}`);
  console.log(`  Distinct font sizes:     ${allFontSizes.size} (${Array.from(allFontSizes).sort((a, b) => a - b).join(', ')})`);
  console.log(`  Distinct text colors:    ${allTextColors.size} (${Array.from(allTextColors).sort().join(', ')})`);
  if (epaPhoneHeight !== null) {
    console.log(`  EPA phone page height:   ${epaPhoneHeight.toLocaleString('en-US')}px (limit ${EPA_PHONE_HEIGHT_LIMIT.toLocaleString('en-US')}px)`);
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

runVisualGateCli();
