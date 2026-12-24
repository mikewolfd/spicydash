/**
 * Page weight gate (`npx tsx scripts/check-page-weight.ts`).
 *
 * Opens one record of every type in a browser with an empty cache, and one list of matches for each
 * type that accepts part of a name. It adds up the data that each page downloads by itself, as if
 * a newer release of the catalog had come out since the site was built. It fails when a type passes its limit, and when a page downloads a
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
import { MAX_BLOCK_BYTES } from '../src/server/core/sourceBlocks.ts';
import { DEFINED_RUN_TABLES } from '../src/server/dossiers/definedRecords/index.ts';
import { LOOKUP_TABLES } from '../src/server/publish/lookupTables.ts';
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
/**
 * Tables that pages read directly, one block at a time (src/server/core/sourceBlocks.ts). Their blocks
 * average at most MAX_BLOCK_BYTES, but they differ in size: Medicare's average 138 KB, and the sample's takes 229 KB.
 */
const MAX_DIRECT_READ_BYTES = 2 * MAX_BLOCK_BYTES;
const DIRECT_TABLES = new Set([...LOOKUP_TABLES.filter(({ inKeyOrder }) => inKeyOrder), ...DEFINED_RUN_TABLES].map(({ table }) => table));

export interface WeightSample extends Omit<SampleRecord, 'label'> {
  limit: number;
  /** A table that this page still reads whole. */
  wholeTable?: string;
}

/**
 * Pages that no sample record shows. A search by part of a name reads every name, so three of these
 * read a whole table. Only ever take tables off, and lower their limits.
 */
const MORE_SAMPLES: readonly WeightSample[] = [
  { archetype: 'member-of-congress', key: 'Pelosi', titleIncludes: 'matching “Pelosi”', limit: 800 * KB, wholeTable: 'members' },
  { archetype: 'nonprofit-527', key: 'Grocers', titleIncludes: 'matching “Grocers”', limit: 4_700 * KB, wholeTable: 'irs527_form8871' },
  { archetype: 'hearing-video', key: 'AI-Ready', titleIncludes: 'matching “AI-Ready”', limit: 3_800 * KB, wholeTable: 'hearing_transcripts' },
  { archetype: 'popular-act', key: 'Clean Water', titleIncludes: 'matching “Clean Water”', limit: 850 * KB },
  // One published rule, opened by its document number and not by the number of the rulemaking
  { archetype: 'federal-rule', key: '2026-25227', titleIncludes: 'Brake System Safety', limit: DEFAULT_LIMIT },
  // Drugs share a record type with official terms, and are built from another source
  { archetype: 'atlas-concept', key: 'Eliquis', titleIncludes: 'Eliquis', limit: DEFAULT_LIMIT },
];
const PAGES_AT_ONCE = 4;

export interface Download {
  url: string;
  bytes: number;
}

const inKb = (bytes: number): string => `${Math.round(bytes / KB).toLocaleString('en-US')} KB`;
const isSourceTable = (url: string): boolean => new URL(url).host === DDK_ALLOWED_CATALOG_HOST && url.includes('.parquet');
const RELEASE_MANIFEST = /\/ddk-catalogs\/spicy-regs\/releases\/.*manifest\.json$/;
const tableOf = (url: string): string => new URL(url).pathname.split('/').at(-1)!.replace(/\.parquet$/, '');
const sourceLimitOf = (url: string): number => (DIRECT_TABLES.has(tableOf(url)) ? MAX_DIRECT_READ_BYTES : MAX_SOURCE_TABLE_BYTES);
export const isData = (url: string): boolean => new URL(url).host === DDK_ALLOWED_CATALOG_HOST || url.includes('/data/');

/** What is wrong with one page, with the names of the files to look at first. */
export function findWeightProblems(
  downloads: readonly Download[],
  limit: number,
  wholeTable?: string
): string[] {
  const byUrl = new Map<string, number>();
  for (const { url, bytes } of downloads) byUrl.set(url, (byUrl.get(url) ?? 0) + bytes);
  const files = [...byUrl].sort(([, a], [, b]) => b - a);
  const total = files.reduce((sum, [, bytes]) => sum + bytes, 0);
  const problems = files
    .filter(([url, bytes]) => isSourceTable(url) && bytes > sourceLimitOf(url) && tableOf(url) !== wholeTable)
    .map(([url, bytes]) => `reads ${inKb(bytes)} of a source table: ${url}`);
  if (total === 0) problems.push('loaded no data, so nothing was measured');
  if (total > limit) {
    const largest = files.slice(0, 5).map(([url, bytes]) => `${inKb(bytes)} ${url}`);
    problems.push(`${inKb(total)} of data, over the limit of ${inKb(limit)}. Largest: ${largest.join(', ')}`);
  }
  return problems;
}

async function measurePage(browser: Browser, baseUrl: string, record: WeightSample): Promise<{ downloads: Download[]; problem: string | null }> {
  const context = await browser.newContext();
  try {
    // A new release often comes out between two builds, with new addresses for the tables that changed.
    // Here every table did, so a page that looks for the newest release finds no lookup and gets heavy.
    await context.route(RELEASE_MANIFEST, async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()).replaceAll('.parquet"', '.parquet?newer"') });
    });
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
  const samples = SAMPLE_RECORDS.map((record): WeightSample => ({ ...record, limit: LIMITS[record.archetype] ?? DEFAULT_LIMIT }));
  const records = [...samples, ...MORE_SAMPLES].filter(({ archetype }) => archetype.includes(option('only') ?? ''));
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
      const name = `${record.archetype} "${record.key}"`;
      const { downloads, problem } = await measurePage(browser, otherSite ?? target!.baseUrl, record);
      const total = downloads.reduce((sum, { bytes }) => sum + bytes, 0);
      const problems = [
        ...(problem ? [problem] : []),
        ...findWeightProblems(downloads, record.limit, record.wholeTable),
      ];
      console.log(`  [${problems.length > 0 ? 'FAIL' : 'PASS'}] ${name}: ${inKb(total)} in ${downloads.length} files`);
      failures.push(...problems.map((detail) => ({ check: name, detail })));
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
