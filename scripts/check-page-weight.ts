/**
 * Page weight gate (`npx tsx scripts/check-page-weight.ts`).
 *
 * Opens one record of every type in a browser with an empty cache, one list of matches for each
 * type that accepts part of a name, and the other kinds of page. No page may take more than 1 MB, and
 * most have to stay under less. It adds up the data that each page downloads by itself, as if
 * a newer release of the catalog had come out since the site was built. It fails when a type passes its limit, and when a page downloads a
 * large source table to find a few rows in it. Such a table needs a lookup or a small file from
 * the build (src/server/publish). Scripts and styles have their own gate, check-bundle.ts.
 *
 * Needs a complete build in dist/.
 *
 * Usage:
 *   npx tsx scripts/check-page-weight.ts
 *   npx tsx scripts/check-page-weight.ts --only=<part of a record type or address>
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
import { recordHash, SAMPLE_RECORDS } from './sampleRecords.ts';

const KB = 1000;
const DEFAULT_LIMIT = 600 * KB;
/** The most that any page may take. */
const MOST_FOR_A_PAGE = 1_000 * KB;
/** Types that need more. Each limit is what the sample took on 2026-12-23 and room to grow by about a quarter. */
const LIMITS: Partial<Record<EntityArchetypeId, number>> = {
  'popular-act': 850 * KB,
  'bill-diff': 800 * KB,
};

export const MAX_SOURCE_TABLE_BYTES = 50 * KB;
/**
 * Tables that pages read directly, one block at a time (src/server/core/sourceBlocks.ts). Their blocks
 * average at most MAX_BLOCK_BYTES, but they differ in size: Medicare's average 138 KB, and the sample's takes 229 KB.
 */
const MAX_DIRECT_READ_BYTES = 2 * MAX_BLOCK_BYTES;
const DIRECT_TABLES = new Set([...LOOKUP_TABLES.filter(({ inKeyOrder }) => inKeyOrder), ...DEFINED_RUN_TABLES].map(({ table }) => table));

export interface WeightSample {
  name: string;
  hash: string;
  /** Part of a heading, so that a page about something else is noticed. */
  titleIncludes: string;
  limit: number;
  /** A table that this page still reads whole. */
  wholeTable?: string;
}

interface RecordSample extends Omit<WeightSample, 'name' | 'hash'> {
  archetype: EntityArchetypeId;
  key: string;
}

/**
 * Record pages that no sample record shows. A search for part of a member's name reads the whole
 * table of members, which is small. Only ever take tables off, and lower their limits.
 */
const MORE_RECORDS: readonly RecordSample[] = [
  { archetype: 'member-of-congress', key: 'Pelosi', titleIncludes: 'matching “Pelosi”', limit: 800 * KB, wholeTable: 'members' },
  { archetype: 'nonprofit-527', key: 'Grocers', titleIncludes: 'matching “Grocers”', limit: DEFAULT_LIMIT },
  { archetype: 'hearing-video', key: 'AI-Ready', titleIncludes: 'matching “AI-Ready”', limit: DEFAULT_LIMIT },
  { archetype: 'popular-act', key: 'Clean Water', titleIncludes: 'matching “Clean Water”', limit: 850 * KB },
  // One published rule, opened by its document number and not by the number of the rulemaking
  { archetype: 'federal-rule', key: '2026-25227', titleIncludes: 'Brake System Safety', limit: DEFAULT_LIMIT },
  // Drugs share a record type with official terms, and are built from another source
  { archetype: 'atlas-concept', key: 'Eliquis', titleIncludes: 'Eliquis', limit: DEFAULT_LIMIT },
];

const OTHER_PAGES: readonly WeightSample[] = [
  { hash: '#/', titleIncludes: 'Answering one question' },
  { hash: '#/dashboards', titleIncludes: 'Dashboards' },
  { hash: '#/dashboard/federal-budget', titleIncludes: 'Federal budget' },
  // Large records tables: a search, a filter, an order and a later page
  { hash: '#/dashboard/awards-and-leases?q=construction&tab=recipients', titleIncludes: 'award' },
  { hash: '#/dashboard/awards-and-leases?filter=Special+Entity+Designation&tab=exclusions&page=50', titleIncludes: 'award' },
  { hash: '#/dashboard/campaign-committees-and-groups?sort=name&dir=asc&page=40', titleIncludes: 'committee' },
  { hash: '#/dashboard/bill-version-changes?q=medicare&tab=bills', titleIncludes: 'bill' },
  { hash: '#/topics', titleIncludes: 'Topics' },
  { hash: '#/topic/health', titleIncludes: 'Health' },
  { hash: '#/activity', titleIncludes: 'Recent activity' },
  { hash: '#/sources', titleIncludes: 'Sources' },
  { hash: '#/search?q=clean water', titleIncludes: 'clean water' },
  { hash: '#/entities', titleIncludes: 'Company ownership' },
  // A company with many former names, official numbers and subsidiaries
  { hash: '#/entities/org%3A000336887e042109', titleIncludes: 'American Electric Power' },
].map((page) => ({ ...page, name: page.hash, limit: MOST_FOR_A_PAGE }));
const PAGES_AT_ONCE = 4;

export interface Download {
  url: string;
  bytes: number;
}

const inKb = (bytes: number): string => `${Math.round(bytes / KB).toLocaleString('en-US')} KB`;
/** The entities pages read their files by row, so only the limit for the whole page holds for them. */
const isSourceTable = (url: string): boolean =>
  new URL(url).host === DDK_ALLOWED_CATALOG_HOST && url.includes('.parquet') && !url.includes('/spicyentities/');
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
    // The changed answer is not compressed, so it is for record pages only. They don't download it.
    if (record.hash.startsWith('#/entity/')) {
      await context.route(RELEASE_MANIFEST, async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, body: (await response.text()).replaceAll('.parquet"', '.parquet?newer"') });
      });
    }
    const page = await context.newPage();
    const sizes: Promise<Download>[] = [];
    page.on('requestfinished', (request) => {
      if (isData(request.url())) {
        sizes.push(request.sizes().then(({ responseBodySize }) => ({ url: request.url(), bytes: responseBodySize })));
      }
    });
    await page.goto(`${baseUrl}/${record.hash}`);
    const problem = await waitUntilSettled(page, 60_000);
    await page.waitForLoadState('networkidle');
    const headings = await page.locator(record.hash.startsWith('#/entity/') ? 'h1' : 'h1, h2').allTextContents();
    const downloads = await Promise.all(sizes);
    return { downloads, problem: problem ?? (headings.some((text) => text.toLowerCase().includes(record.titleIncludes.toLowerCase())) ? null : `opened "${headings[0]}" instead`) };
  } finally {
    await context.close();
  }
}

async function runWeightGateCli(): Promise<void> {
  const option = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const samples = SAMPLE_RECORDS.map((record): RecordSample => ({ ...record, limit: LIMITS[record.archetype] ?? DEFAULT_LIMIT }));
  const recordSamples = [...samples, ...MORE_RECORDS].map((record): WeightSample => ({
    ...record,
    name: `${record.archetype} "${record.key}"`,
    hash: recordHash(record),
  }));
  const records = [...recordSamples, ...OTHER_PAGES].filter(({ name }) => name.includes(option('only') ?? ''));
  if (records.length === 0) throw new Error('--only matches no page, so nothing would be checked');
  const otherSite = option('base-url')?.replace(/\/$/, '');
  const target = otherSite ? null : await startSiteTarget();
  const browser = await launchGateBrowser();
  const failures: GateFailure[] = [];
  try {
    const waiting = [...records];
    const measureNext = async (): Promise<void> => {
      const record = waiting.shift();
      if (!record) return;
      const { name } = record;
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
  finishGate('Page weight gate', failures, `${records.length} pages`);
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
