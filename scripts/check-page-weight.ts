/**
 * Page weight gate (`npx tsx scripts/check-page-weight.ts`).
 *
 * Opens one record of every type in a browser with an empty cache, and adds up the data that the
 * page downloads by itself. It fails when a type passes its limit, and when a page downloads a
 * large source table to find a few rows in it. Such a table needs a lookup or a small file from
 * the build (src/server/publish). Scripts and styles have their own gate, check-bundle.ts.
 *
 * Needs a complete build in dist/.
 *
 * Usage:
 *   npx tsx scripts/check-page-weight.ts
 *   npx tsx scripts/check-page-weight.ts --only=<part of a record type>
 *   npx tsx scripts/check-page-weight.ts --base-url=<address of another copy>
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Browser } from 'playwright';
import { DDK_ALLOWED_CATALOG_HOST } from '../src/config/catalogUrls.ts';
import type { EntityArchetypeId } from '../src/types/navigation.ts';
import { finishGate, launchGateBrowser, waitUntilSettled, type GateFailure } from './browserGate.ts';
import { startSiteTarget } from './checkSite.ts';
import { recordHash, SAMPLE_RECORDS, type SampleRecord } from './sampleRecords.ts';

const KB = 1000;
const DEFAULT_LIMIT = 600 * KB;
/** Types that need more. Each limit is what the sample took on 2026-12-23 and room to grow by about a quarter. */
const LIMITS: Partial<Record<EntityArchetypeId, number>> = {
  'federal-agency': 2_100 * KB,
  'popular-act': 850 * KB,
  'usc-section': 850 * KB,
  'bill-diff': 800 * KB,
};

export const MAX_SOURCE_TABLE_BYTES = 50 * KB;
const PAGES_AT_ONCE = 4;

export interface Download {
  url: string;
  bytes: number;
}

const inKb = (bytes: number): string => `${Math.round(bytes / KB).toLocaleString('en-US')} KB`;
const isSourceTable = (url: string): boolean => new URL(url).host === DDK_ALLOWED_CATALOG_HOST && url.includes('.parquet');
export const isData = (url: string): boolean => new URL(url).host === DDK_ALLOWED_CATALOG_HOST || url.includes('/data/');

/** What is wrong with one page, with the names of the files to look at first. */
export function findWeightProblems(
  downloads: readonly Download[],
  limit: number
): string[] {
  const byUrl = new Map<string, number>();
  for (const { url, bytes } of downloads) byUrl.set(url, (byUrl.get(url) ?? 0) + bytes);
  const files = [...byUrl].sort(([, a], [, b]) => b - a);
  const total = files.reduce((sum, [, bytes]) => sum + bytes, 0);
  const problems = files
    .filter(([url, bytes]) => isSourceTable(url) && bytes > MAX_SOURCE_TABLE_BYTES)
    .map(([url, bytes]) => `reads ${inKb(bytes)} of a source table: ${url}`);
  if (total === 0) problems.push('loaded no data, so nothing was measured');
  if (total > limit) {
    const largest = files.slice(0, 5).map(([url, bytes]) => `${inKb(bytes)} ${url}`);
    problems.push(`${inKb(total)} of data, over the limit of ${inKb(limit)}. Largest: ${largest.join(', ')}`);
  }
  return problems;
}

async function measurePage(browser: Browser, baseUrl: string, record: SampleRecord): Promise<{ downloads: Download[]; problem: string | null }> {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    const sizes: Promise<Download>[] = [];
    page.on('requestfinished', (request) => {
      if (isData(request.url())) {
        sizes.push(request.sizes().then(({ responseBodySize }) => ({ url: request.url(), bytes: responseBodySize })));
      }
    });
    await page.goto(`${baseUrl}/${recordHash(record)}`);
    const problem = await waitUntilSettled(page, 60_000);
    await page.waitForLoadState('networkidle');
    const title = await page.locator('h1').first().textContent();
    const downloads = await Promise.all(sizes);
    return { downloads, problem: problem ?? (title?.includes(record.titleIncludes) ? null : `opened "${title}" instead`) };
  } finally {
    await context.close();
  }
}

async function runWeightGateCli(): Promise<void> {
  const option = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const records = SAMPLE_RECORDS.filter(({ archetype }) => archetype.includes(option('only') ?? ''));
  if (records.length === 0) throw new Error('--only matches no record type, so nothing would be checked');
  const otherSite = option('base-url')?.replace(/\/$/, '');
  const target = otherSite ? null : await startSiteTarget();
  const browser = await launchGateBrowser();
  const failures: GateFailure[] = [];
  try {
    const waiting = [...records];
    const measureNext = async (): Promise<void> => {
      const record = waiting.shift();
      if (!record) return;
      const { archetype } = record;
      const { downloads, problem } = await measurePage(browser, otherSite ?? target!.baseUrl, record);
      const total = downloads.reduce((sum, { bytes }) => sum + bytes, 0);
      const problems = [
        ...(problem ? [problem] : []),
        ...findWeightProblems(downloads, LIMITS[archetype] ?? DEFAULT_LIMIT),
      ];
      console.log(`  [${problems.length > 0 ? 'FAIL' : 'PASS'}] ${archetype}: ${inKb(total)} in ${downloads.length} files`);
      failures.push(...problems.map((detail) => ({ check: archetype, detail })));
      return measureNext();
    };
    await Promise.all(Array.from({ length: PAGES_AT_ONCE }, measureNext));
  } finally {
    await browser.close();
    await target?.close();
  }
  finishGate('Page weight gate', failures, `${records.length} record pages`);
}

const isDirectRun =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  runWeightGateCli().then(
    () => process.exit(0),
    (err: unknown) => {
      console.error('Page weight gate crashed:', err);
      process.exit(1);
    }
  );
}
