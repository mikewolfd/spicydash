/**
 * CL-VIS-1 Browser Visual Gate (`npm run check:visual`).
 *
 * Audits rendered pages in headless Chromium, each at desktop, tablet and phone width:
 *   - Home, Search (results), Search (empty)
 *   - every dashboard, and the Dashboards, Topics and Recent activity pages
 *   - two policy topics
 *   - one real record of every record type that has any (scripts/sampleRecords.ts)
 *   - the page a wrong address gives
 *
 * Exits non-zero on ANY violation, on a page that does not finish loading, on a "not
 * found" page where a record was expected, and when no page matches the options.
 *
 * Optional flags:
 *   --base-url=http://localhost:3000   (default: this checkout's dist/)
 *   --viewports=desktop,tablet,phone
 *   --filter=<substring>
 *   --screenshots-dir=<dir>
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from 'playwright';
import { DASHBOARD_CATALOG_26 } from '../src/data/dashboardCatalog.ts';
import { finishGate, launchGateBrowser, waitUntilSettled, type GateFailure } from './browserGate.ts';
import { startSiteTarget } from './checkSite.ts';
import { recordTypeHref } from '../src/utils/destinationModel.ts';
import { LISTED_TYPES, recordHash, SAMPLE_RECORDS } from './sampleRecords.ts';
import { parseCssColorTokens } from './visualScanners.ts';
import {
  visualAuditSource,
  type PageVisualAudit,
  type RouteAuditTarget,
  type ViewportSpec,
} from './visualAuditBrowserScript.ts';

const ALL_VIEWPORTS: ViewportSpec[] = [
  { name: 'desktop', width: 1280, height: 900 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'phone', width: 390, height: 844 },
];

const EPA_PHONE_HEIGHT_LIMIT = 12000;

/** Labels of the routes that get a screenshot; checked against the route list below. */
const SCREENSHOT_LABELS = [
  'Home',
  'Search (EPA)',
  'Dashboard: federal-budget',
  'Dashboard: federal-rulemaking',
  'Dashboard: former-officials-and-data-flags',
  'Dashboard: house-office-spending',
  'Topic: health',
  'Record: federal-agency',
  'Record: executive-order',
  'Record: popular-act',
  'Record: corporate-family',
  'Record: member-of-congress',
  'Record: bill-diff',
  'Record: pac-committee',
  'Record: gao-report',
  'Record: agency-lawsuit',
  'Record: usc-section',
  'Record: fcc-proceeding',
  'Record: docket',
  'Record: amendment',
  'Record: sanction',
  'Record: cfr-part',
  'Record: grant-opportunity',
  'Record: nonprofit',
  'Record: country',
  'Records: gao-report',
  'Records: usc-section',
];

export function buildRouteMatrix(): RouteAuditTarget[] {
  return [
    { label: 'Home', hash: '#/' },
    { label: 'Search (EPA)', hash: '#/search?q=EPA' },
    { label: 'Search (No results)', hash: '#/search?q=zzzznonexistent99999' },
    ...DASHBOARD_CATALOG_26.map((d) => ({ label: `Dashboard: ${d.slug}`, hash: `#/dashboard/${d.slug}` })),
    { label: 'Dashboards index', hash: '#/dashboards' },
    { label: 'Topics index', hash: '#/topics' },
    { label: 'Recent activity page', hash: '#/activity' },
    { label: 'About page', hash: '#/about' },
    { label: 'About: use-ai', hash: '#/about/use-ai' },
    { label: 'About: more-help', hash: '#/about/more-help' },
    { label: 'Glossary page', hash: '#/glossary' },
    { label: 'Report form', hash: '#/report' },
    { label: 'Sources index', hash: '#/sources' },
    { label: 'Source: federal-register', hash: '#/source/federal-register' },
    { label: 'Topic: health', hash: '#/topic/health' },
    { label: 'Topic: energy', hash: '#/topic/energy' },
    ...SAMPLE_RECORDS.map((r) => ({
      label: `Record: ${r.archetype}`,
      hash: recordHash(r),
      isEpaProfile: r.archetype === 'federal-agency',
    })),
    ...LISTED_TYPES.map((type) => ({ label: `Records: ${type}`, hash: recordTypeHref(type) })),
    { label: 'Not found', hash: '#/no-such-page', isNotFoundPage: true },
  ];
}

export function screenshotRoutes(routes: RouteAuditTarget[]): Set<string> {
  const known = new Set(routes.map((r) => r.label));
  const unknown = SCREENSHOT_LABELS.filter((label) => !known.has(label));
  if (unknown.length > 0) throw new Error(`Screenshot targets are not in the route list: ${unknown.join(', ')}`);
  return new Set(SCREENSHOT_LABELS);
}

interface VisualOptions {
  baseUrl: string | null;
  viewports: ViewportSpec[];
  routes: RouteAuditTarget[];
  screenshotsDir: string | null;
}

/** Reads the options; a filter or viewport that selects nothing is an error, not a pass. */
export function parseVisualOptions(argv: string[]): VisualOptions {
  const value = (name: string) => argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3).trim() || null;
  const unknown = argv.filter((a) => !/^--(?:base-url|viewports|filter|screenshots-dir)=/.test(a));
  if (unknown.length > 0) throw new Error(`Unknown option: ${unknown.join(' ')}`);
  const names = value('viewports')?.split(',').map((s) => s.trim()) ?? ALL_VIEWPORTS.map((v) => v.name);
  const badName = names.find((n) => !ALL_VIEWPORTS.some((v) => v.name === n));
  if (badName) throw new Error(`Unknown viewport "${badName}"`);
  const filter = value('filter')?.toLowerCase() ?? '';
  const routes = buildRouteMatrix().filter((r) => `${r.label} ${r.hash}`.toLowerCase().includes(filter));
  if (routes.length === 0) throw new Error(`--filter=${filter} matches no page, so nothing would be checked`);
  return {
    baseUrl: value('base-url')?.replace(/\/$/, '') ?? null,
    viewports: ALL_VIEWPORTS.filter((v) => names.includes(v.name)),
    routes,
    screenshotsDir: value('screenshots-dir'),
  };
}

export interface ViewResult {
  audit: PageVisualAudit;
  heading: string;
  consoleErrors: string[];
  pageErrors: string[];
}

/** Everything wrong with one view, as text. */
export function describeViewProblems(route: RouteAuditTarget, viewport: ViewportSpec, view: ViewResult): string[] {
  const problems = view.audit.issues.map(
    (issue) => `${issue.kind} x${issue.count} (${issue.samples.slice(0, 3).join('; ')})`
  );
  const saysNotFound = /not found/i.test(view.heading);
  if (saysNotFound && !route.isNotFoundPage) problems.unshift(`shows "${view.heading}" instead of the page`);
  if (!saysNotFound && route.isNotFoundPage) problems.unshift(`shows "${view.heading}" for an address that does not exist`);
  if (route.isEpaProfile && viewport.name === 'phone' && view.audit.scrollHeight > EPA_PHONE_HEIGHT_LIMIT) {
    problems.push(`page is ${view.audit.scrollHeight}px tall on a phone (limit ${EPA_PHONE_HEIGHT_LIMIT}px)`);
  }
  if (view.consoleErrors.length > 0) problems.push(`console errors x${view.consoleErrors.length} (${view.consoleErrors[0]})`);
  if (view.pageErrors.length > 0) problems.push(`page errors x${view.pageErrors.length} (${view.pageErrors[0]})`);
  return problems;
}

/** Lets running animations end, so nothing is measured half-way; endless ones stop the wait. */
async function waitForAnimations(page: Page): Promise<void> {
  await page.evaluate(() =>
    Promise.race([
      Promise.allSettled(document.getAnimations().map((a) => a.finished)),
      new Promise((resolve) => setTimeout(resolve, 400)),
    ])
  );
}

async function auditRoute(
  page: Page,
  baseUrl: string,
  route: RouteAuditTarget,
  options: VisualOptions,
  auditSource: string,
  capture: boolean,
  failures: GateFailure[]
): Promise<PageVisualAudit[]> {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const onConsole = (msg: { type: () => string; text: () => string }) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 220));
  };
  const onPageError = (err: Error) => {
    pageErrors.push(String(err).slice(0, 220));
  };
  page.on('console', onConsole);
  page.on('pageerror', onPageError);
  const audits: PageVisualAudit[] = [];
  try {
    for (const [i, viewport] of options.viewports.entries()) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      if (i === 0) await page.goto(`${baseUrl}/${route.hash}`, { waitUntil: 'domcontentloaded', timeout: 25_000 });
      const tag = `${viewport.name} | ${route.label} (${route.hash})`;
      const unsettled = await waitUntilSettled(page);
      if (unsettled) {
        failures.push({ check: tag, detail: unsettled });
        continue;
      }
      await waitForAnimations(page);
      const audit = (await page.evaluate(auditSource)) as PageVisualAudit;
      const heading = (await page.locator('h1').first().textContent())?.trim() ?? '';
      for (const problem of describeViewProblems(route, viewport, { audit, heading, consoleErrors, pageErrors })) {
        failures.push({ check: tag, detail: problem });
      }
      audits.push(audit);
      if (options.screenshotsDir && capture && viewport.name !== 'tablet') {
        const slug = route.label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
        await page.screenshot({ path: path.join(options.screenshotsDir, `${slug}-${viewport.name}.png`) });
      }
    }
  } finally {
    page.off('console', onConsole);
    page.off('pageerror', onPageError);
  }
  return audits;
}

async function runVisualGateCli(): Promise<void> {
  const options = parseVisualOptions(process.argv.slice(2));
  const captured = screenshotRoutes(buildRouteMatrix());
  if (options.screenshotsDir) fs.mkdirSync(options.screenshotsDir, { recursive: true });
  const tokens = parseCssColorTokens(fs.readFileSync(path.join(process.cwd(), 'src', 'index.css'), 'utf8'));
  const accentHex = tokens.get('--color-accent');
  if (!accentHex) throw new Error('src/index.css defines no --color-accent, so primary buttons cannot be recognised');
  const auditSource = visualAuditSource({ allowedColors: [...new Set(tokens.values())], accentHex });

  const target = options.baseUrl
    ? { baseUrl: options.baseUrl, description: options.baseUrl, close: async () => undefined }
    : await startSiteTarget();
  const failures: GateFailure[] = [];
  const audits: PageVisualAudit[] = [];
  try {
    console.log(`CL-VIS-1 Browser Visual Gate: ${options.routes.length} pages x ${options.viewports.length} widths at ${target.description}`);
    const browser = await launchGateBrowser();
    try {
      const page = await browser.newPage();
      for (const [i, route] of options.routes.entries()) {
        const before = failures.length;
        audits.push(...(await auditRoute(page, target.baseUrl, route, options, auditSource, captured.has(route.label), failures)));
        console.log(`  [${failures.length > before ? 'FAIL' : 'OK'}] ${i + 1}/${options.routes.length} ${route.label}`);
      }
    } finally {
      await browser.close();
    }
  } finally {
    await target.close();
  }
  const sizes = [...new Set(audits.flatMap((a) => a.fontSizesSeen))].sort((a, b) => a - b);
  const colors = [...new Set(audits.flatMap((a) => a.textColorsSeen))].sort();
  console.log(`  Font sizes seen: ${sizes.join(', ')}\n  Text colors seen: ${colors.join(', ')}`);
  finishGate('CL-VIS-1 Browser Visual Gate', failures, `${audits.length} views without a defect.`);
}

const isDirectRun =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  void runVisualGateCli().catch((err) => {
    console.error('CL-VIS-1 Browser Visual Gate crashed:', err);
    process.exit(1);
  });
}
