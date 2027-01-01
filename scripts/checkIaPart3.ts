/**
 * Record links, record classes and sampled profiles, for the IA gate (scripts/check-ia.ts).
 *
 * The checks that only need answers take a `get` function, so tests can feed them wrong
 * answers. Every source that does not answer, every link that times out and every page
 * that does not load is a failure.
 */
import type { Browser, Page } from 'playwright';
import { DASHBOARD_CATALOG } from '../src/data/dashboardCatalog.ts';
import { extractSourceTableFromNote } from '../src/utils/homepageFormatting.ts';
import type { LiveArchetypeDossier } from '../src/types/entities.ts';
import { buildDossierAppearsIn } from '../src/utils/dossierAppearsIn.ts';
import { waitUntilSettled, type GateFailure } from './browserGate.ts';
import type { SiteGet } from './checkSite.ts';
import { recordHash, SAMPLE_RECORDS } from './sampleRecords.ts';
import { findBannedWord } from './uxScanners.ts';

interface DestLike {
  kind?: string;
  archetype?: string;
  key?: string;
}

interface RowLike {
  cells?: Record<string, unknown>;
  providerLink?: { grade: string; assumedOpen: boolean };
  cellDestinations?: Record<string, DestLike>;
  rowDestination?: DestLike;
}

interface ChartLike {
  points?: { label?: string; destination?: DestLike; tableFilter?: { tab?: string; filter?: string } }[];
}

interface InsightLike {
  id: string;
  stats?: { label?: string; stafferNote?: string }[];
  tables?: { rows?: RowLike[] }[];
  comparisonChart?: ChartLike;
  supportingCharts?: ChartLike[];
  moneyItems?: { destination?: DestLike }[];
}

export interface RecordLink {
  archetype: string;
  key: string;
}

const CRAWL_SAMPLE_SIZE = 210;

function describeError(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Asks for one source; anything but a 200 with a body is a failure, never a skipped source. */
async function requireSource<T>(get: SiteGet, path: string, failures: GateFailure[]): Promise<T | null> {
  try {
    const { status, body } = await get<T>(path);
    if (status === 200 && body !== null) return body;
    failures.push({ check: 'Source answers', detail: `${path} returned HTTP ${status}${body === null ? ' without JSON' : ''}` });
  } catch (err) {
    failures.push({ check: 'Source answers', detail: `${path}: ${describeError(err)}` });
  }
  return null;
}

export function findDuplicateLabels(labels: string[]): string[] {
  return [...new Set(labels.filter((l, i) => labels.indexOf(l) !== i))];
}

export async function checkMergedSources(get: SiteGet, failures: GateFailure[]): Promise<InsightLike[]> {
  const body = await requireSource<{ insights?: InsightLike[]; failedIds?: string[] }>(get, '/insights', failures);
  if (!body) return [];
  const insights = body.insights ?? [];
  const present = new Set(insights.map((i) => i.id));
  const missing = DASHBOARD_CATALOG.map((d) => d.slug).filter((slug) => !present.has(slug));
  if (missing.length > 0) failures.push({ check: 'Dashboards load', detail: `Missing from /insights: ${missing.join(', ')}` });
  if (body.failedIds?.length) failures.push({ check: 'Dashboards load', detail: `Reported as failed by /insights: ${body.failedIds.join(', ')}` });
  for (const insight of insights) {
    const repeated = findDuplicateLabels((insight.stats ?? []).map((s) => s.label ?? ''));
    if (repeated.length > 0) failures.push({ check: 'Figures are distinct', detail: `${insight.id} repeats: ${repeated.join(', ')}` });
  }
  const disclosures = insights.find((i) => i.id === 'official-financial-disclosures');
  const tables = new Set((disclosures?.stats ?? []).map((s) => extractSourceTableFromNote(s.stafferNote)).filter(Boolean));
  if (tables.size < 3) failures.push({ check: 'Merged sources', detail: `official-financial-disclosures cites ${tables.size} source tables; expected at least 3` });
  return insights;
}

function chartPoints(insight: InsightLike): NonNullable<ChartLike['points']> {
  return [insight.comparisonChart, ...(insight.supportingCharts ?? [])].flatMap((chart) => chart?.points ?? []);
}

/** "Filter table" on a chart bar must open records, and in the tab that the bar names. */
export async function checkChartFilters(get: SiteGet, insights: InsightLike[], failures: GateFailure[]): Promise<void> {
  for (const insight of insights) {
    for (const { label, tableFilter } of chartPoints(insight)) {
      if (!tableFilter) continue;
      const params = new URLSearchParams({ page: '1', pageSize: '5', ...tableFilter });
      const records = await requireSource<{ totalRows?: number; activeTab?: string }>(
        get,
        `/insights/${insight.id}/explore?${params}`,
        failures
      );
      if (!records) continue;
      const bar = `${insight.id}, bar "${label}"`;
      if (!records.totalRows) failures.push({ check: 'Chart bars open records', detail: `${bar} opens an empty table` });
      if (tableFilter.tab && records.activeTab !== tableFilter.tab)
        failures.push({ check: 'Chart bars open records', detail: `${bar} opens tab ${records.activeTab}, not ${tableFilter.tab}` });
    }
  }
}

/** Record links in a table row, a chart point or a list item. */
function addLinks(out: Map<string, RecordLink>, dests: Array<DestLike | undefined>): void {
  for (const d of dests) {
    if (d?.kind === 'archetype' && d.archetype && d.key) out.set(`${d.archetype}::${d.key}`, { archetype: d.archetype, key: d.key });
  }
}

function rowLinks(rows: RowLike[] | undefined): Array<DestLike | undefined> {
  return (rows ?? []).flatMap((row) => [row.rowDestination, ...Object.values(row.cellDestinations ?? {})]);
}

const EXTRA_EXPLORER_TABS: Array<{ slug: string; tab: string }> = [
  { slug: 'federal-rulemaking', tab: 'reviews' },
  { slug: 'federal-rulemaking', tab: 'meetings' },
  { slug: 'former-officials-and-data-flags', tab: 'former' },
  { slug: 'awards-and-leases', tab: 'leases' },
];

/** Every record link the dashboards, their record tables and the policy topics offer. */
export async function collectRecordLinks(get: SiteGet, insights: InsightLike[], failures: GateFailure[]): Promise<RecordLink[]> {
  const links = new Map<string, RecordLink>();
  for (const insight of insights) {
    addLinks(links, (insight.tables ?? []).flatMap((t) => rowLinks(t.rows)));
    addLinks(links, chartPoints(insight).map((p) => p.destination));
    addLinks(links, (insight.moneyItems ?? []).map((m) => m.destination));
  }
  const explorers = [...DASHBOARD_CATALOG.map((d) => `${d.slug}/explore?page=1&pageSize=25`), ...EXTRA_EXPLORER_TABS.map((e) => `${e.slug}/explore?page=1&pageSize=25&tab=${e.tab}`)];
  for (const path of explorers) {
    const body = await requireSource<{ rows?: RowLike[] }>(get, `/insights/${path}`, failures);
    addLinks(links, rowLinks(body?.rows));
  }
  const index = await requireSource<{ topics?: { slug: string }[] }>(get, '/topics', failures);
  for (const { slug } of (index?.topics ?? []).slice(0, 8)) {
    const topic = await requireSource<{ tables?: { rows?: RowLike[] }[] }>(
      get,
      `/topics/${encodeURIComponent(slug)}`,
      failures
    );
    for (const section of topic?.tables ?? []) addLinks(links, rowLinks(section.rows));
  }
  return [...links.values()];
}

/** Takes links from each record type in turn, so every type is tested. */
export function balancedSample(links: RecordLink[], size: number): RecordLink[] {
  const byType = new Map<string, RecordLink[]>();
  for (const link of links) byType.set(link.archetype, [...(byType.get(link.archetype) ?? []), link]);
  const longest = Math.max(0, ...[...byType.values()].map((b) => b.length));
  const mixed = Array.from({ length: longest }, (_, i) => [...byType.values()].flatMap((b) => (b[i] ? [b[i]] : []))).flat();
  return mixed.slice(0, size);
}

/** Opens each link through the API; a slow answer gets one more try and then counts as broken. */
export async function checkLinksResolve(get: SiteGet, links: RecordLink[], failures: GateFailure[]): Promise<void> {
  const broken: string[] = [];
  const queue = [...links];
  const problemWith = async (link: RecordLink): Promise<string | null> => {
    const path = `/entities/${encodeURIComponent(link.archetype)}/${encodeURIComponent(link.key)}`;
    let problem = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await get<{ notFound?: boolean }>(path);
        if (res.status === 200 && res.body && res.body.notFound !== true) return null;
        return `HTTP ${res.status}${res.body?.notFound ? ', not found' : ''}`;
      } catch (err) {
        problem = describeError(err);
      }
    }
    return problem;
  };
  const worker = async () => {
    for (let link = queue.shift(); link; link = queue.shift()) {
      const problem = await problemWith(link);
      if (problem) broken.push(`${link.archetype}/${link.key} (${problem})`);
    }
  };
  await Promise.all([worker(), worker()]);
  if (broken.length > 0) {
    failures.push({ check: `Record links open (${broken.length} of ${links.length} broken)`, detail: broken.slice(0, 12).join('; ') });
  }
  if (links.length < 200) failures.push({ check: 'Record links open', detail: `Only ${links.length} links found; at least 200 are needed for a fair sample` });
}

/** A court shown as its code, such as "innb", instead of its name. */
export function isRawCourtCode(value: unknown): boolean {
  return typeof value === 'string' && /^[a-z]{2,8}\d*$/.test(value.trim());
}

/** "Office Of Economics And Analytics": a small word with a capital inside a title. */
export function hasMidTitleCapital(value: unknown): boolean {
  return typeof value === 'string' && /\S (?:And|Of|The|For|In|On|To|With) \S/.test(value);
}

/**
 * IA-13d exceptions: tables whose source prints typed names and no ID, so an exact record
 * link cannot exist and a link by name would be a guess. Remove a line when its source gains IDs.
 */
export const TABLES_WITHOUT_RECORD_IDS: Readonly<Record<string, string>> = {
  'house-office-spending': 'The House disbursement file names offices and has no member or office ID.',
  'fcc-filings': 'FCC comment filings name the filer as typed on the form and have no organization ID.',
  'sec-enforcement-actions': 'The SEC’s enforcement lists name people and companies and have no company number.',
};

/** Problems in the first rows of a dashboard's record table. */
export function findRowProblems(slug: string, rows: RowLike[]): GateFailure[] {
  const out: GateFailure[] = [];
  const cell = (key: string) => rows.map((r) => r.cells?.[key]);
  const dests = rows.flatMap((r) => Object.values(r.cellDestinations ?? {}));
  if (!(slug in TABLES_WITHOUT_RECORD_IDS) && !dests.some((d) => d?.kind === 'archetype' || d?.kind === 'topic')) {
    out.push({ check: 'Record links', detail: `${slug}: no record link in the first ${rows.length} rows` });
  }
  for (const key of ['court', 'district', 'circuit']) {
    const code = cell(key).find(isRawCourtCode);
    if (code) out.push({ check: 'Court names', detail: `${slug} shows the court code "${String(code)}"` });
  }
  for (const key of ['bureau', 'agency', 'office', 'court', 'committee', 'department']) {
    const name = cell(key).find(hasMidTitleCapital);
    if (name) out.push({ check: 'Capital letters', detail: `${slug} shows "${String(name)}"` });
  }
  if (slug === 'medicare-medicaid-drugs') {
    if (cell('manufacturer').some((v) => /^overall$/i.test(String(v ?? '').trim()))) out.push({ check: 'Drug manufacturers', detail: 'The per-manufacturer table shows an "Overall" row' });
    if (dests.some((d) => d?.kind === 'search')) out.push({ check: 'Drug manufacturers', detail: 'A manufacturer opens a search instead of its record' });
  }
  return out;
}

export async function checkDashboardRows(get: SiteGet, failures: GateFailure[]): Promise<void> {
  for (const { slug, optional } of DASHBOARD_CATALOG) {
    const url = `/insights/${slug}/explore?page=1&pageSize=10`;
    type Sample = { rows?: RowLike[]; activeTab?: string; totalRows?: number };
    const body = await requireSource<Sample>(get, url, failures);
    if (!body) continue;
    if (optional && (body.totalRows ?? 0) === 0 && (body.rows?.length ?? 0) === 0) continue;
    if (slug === 'healthcare-provider-ownership') {
      const sample = body as Sample & { tabs?: Array<{ id?: string }> };
      const rows = sample.rows ?? [];
      if (sample.activeTab === 'strict') {
        if (rows.some(({ providerLink: link }) =>
          !link || link.assumedOpen !== false || !['E1', 'E2', 'E3'].includes(link.grade))) {
          failures.push({ check: 'Provider identity', detail: 'Only confirmed provider IDs may appear by default' });
        }
        // A release may contain original filings without a single graded cross-source match.
        if (sample.totalRows === 0 && rows.length === 0) {
          const source = await requireSource<Sample>(get, url + '&tab=filings', failures);
          if (source?.activeTab !== 'filings' || !source.rows?.length || source.rows.some(({ providerLink: link }) =>
            link?.grade !== 'as-filed' || link.assumedOpen !== false)) {
            failures.push({ check: 'Provider filings', detail: 'Expected separate original CMS filings with record links' });
          }
          failures.push(...findRowProblems(slug, source?.rows ?? []));
          continue;
        }
      } else if (sample.activeTab === 'filings') {
        if (sample.tabs?.some(({ id }) => id === 'strict')) {
          failures.push({ check: 'Provider identity', detail: 'Confirmed matches exist, so the default view must open on strict' });
        } else if (!rows.length || rows.some(({ providerLink: link }) =>
          !link || link.assumedOpen !== false || link.grade !== 'as-filed')) {
          failures.push({ check: 'Provider filings', detail: 'Default filings view must hold only non-assumed as-filed CMS records' });
        }
      } else {
        failures.push({ check: 'Provider identity', detail: 'Only confirmed matches or as-filed CMS records may appear by default' });
      }
    }
    failures.push(...findRowProblems(slug, body.rows ?? []));
  }
}

const KNOWN_DEAD_LINKS: RecordLink[] = [
  { archetype: 'federal-agency', key: 'DO' },
  { archetype: 'federal-agency', key: 'OAR' },
  { archetype: 'federal-agency', key: 'org:a4b26a25055d4407' },
  { archetype: 'atlas-concept', key: 'Trade' },
  { archetype: 'atlas-concept', key: 'Budget and appropriations' },
  { archetype: 'corporate-family', key: 'org:6c6ab6a741ef4ab8' },
];

const RECORD_CLASSES: Array<RecordLink & { label?: string }> = [
  { archetype: 'court', key: 'org:6c6ab6a741ef4ab8', label: 'Court' },
  { archetype: 'congressional-committee', key: 'org:a4b26a25055d4407' },
  { archetype: 'corporate-family', key: 'org:0180c35c21bce853', label: 'Federal office' },
  { archetype: 'corporate-family', key: 'org:0a84630e62b97cf8', label: 'SAM.gov registrant' },
];

/** IA-15, IA-21 and IA-22: wrong keys give 404, and records carry the right type and label. */
export async function checkRecordClasses(get: SiteGet, failures: GateFailure[]): Promise<void> {
  for (const link of KNOWN_DEAD_LINKS) {
    const res = await get(`/entities/${link.archetype}/${encodeURIComponent(link.key)}`);
    if (res.status !== 404) failures.push({ check: 'Unknown records give 404', detail: `${link.archetype}/${link.key} returned HTTP ${res.status}` });
  }
  for (const expected of RECORD_CLASSES) {
    const body = await requireSource<{ archetype?: string; archetypeLabel?: string }>(get, `/entities/${expected.archetype}/${encodeURIComponent(expected.key)}`, failures);
    if (!body) continue;
    if (body.archetype !== expected.archetype || (expected.label && body.archetypeLabel !== expected.label)) {
      failures.push({ check: 'Record type', detail: `${expected.key} is ${body.archetype} "${body.archetypeLabel}"; expected ${expected.archetype} "${expected.label ?? ''}"` });
    }
  }
  const searches: Array<{ query: string; archetype: string; key?: string }> = [
    { query: 'Supreme Court of the United States', archetype: 'court', key: 'org:6c6ab6a741ef4ab8' },
    { query: 'Harvard University', archetype: 'hospital-research' },
  ];
  for (const s of searches) {
    const body = await requireSource<{ matches?: RecordLink[] }>(get, `/search?q=${encodeURIComponent(s.query)}`, failures);
    const isHit = (body?.matches ?? []).some((m) => m.archetype === s.archetype && (!s.key || m.key === s.key));
    if (body && !isHit) failures.push({ check: 'Record type in search', detail: `"${s.query}" finds no ${s.archetype}${s.key ? ` ${s.key}` : ''}` });
  }
}

/** Opens a page and returns its text, or records why it did not load. */
async function readPage(page: Page, baseUrl: string, hash: string, failures: GateFailure[]): Promise<{ heading: string; body: string } | null> {
  await page.goto(`${baseUrl}/${hash}`, { waitUntil: 'domcontentloaded' });
  const unsettled = await waitUntilSettled(page);
  if (unsettled) {
    failures.push({ check: `Page loads (${hash})`, detail: unsettled });
    return null;
  }
  return page.evaluate(() => ({ heading: document.querySelector('h1')?.textContent?.trim() ?? '', body: document.body.innerText }));
}

async function checkSpecialPages(page: Page, baseUrl: string, failures: GateFailure[]): Promise<void> {
  const missing = await readPage(page, baseUrl, '#/entity/federal-agency/DO', failures);
  const retries = await page.getByRole('button', { name: /retry|try again/i }).count();
  if (missing && (!/not found/i.test(missing.heading) || retries > 0)) {
    failures.push({ check: 'Unknown record page', detail: `Heading "${missing.heading}" with ${retries} retry button(s)` });
  }
  if (await readPage(page, baseUrl, '#/', failures)) {
    const tops = await page.evaluate(() =>
      ['explore-dashboards', 'ask-your-own', 'home-policy-topics'].map((id) => document.getElementById(id)?.getBoundingClientRect().top ?? null)
    );
    if (tops.some((top, i) => top === null || (i > 0 && top <= (tops[i - 1] ?? Infinity)))) {
      failures.push({ check: 'Home order', detail: `Dashboards, own questions and policy topics must come in that order; they start at ${tops.join(', ')}px` });
    }
  }
}

/** Internal words and codes that must not reach a reader on any profile. */
export function findProfileTextProblems(body: string): string[] {
  const out: string[] = [];
  const jargon = findBannedWord(body);
  if (jargon) out.push(`uses the internal word "${jargon}"`);
  const phrase = body.match(/no supporting relationship records|\bin this release\b/i)?.[0];
  if (phrase) out.push(`says "${phrase}"`);
  const code = body.match(/\b(?:org|person):[0-9a-f]{16}\b|\burn:ref:[\w:-]+/)?.[0];
  if (code) out.push(`shows the internal ID ${code}`);
  return out;
}

/** The number of justices the API lists as serving now; vacancies happen, so it is never typed in here. */
export function countCurrentJustices(relationships: Array<{ relationshipType?: string; isCurrent?: boolean; subjectId?: string }>): number {
  return new Set(relationships.filter((r) => r.relationshipType === 'judge_of' && r.isCurrent === true).map((r) => r.subjectId)).size;
}

async function checkProfiles(page: Page, get: SiteGet, baseUrl: string, failures: GateFailure[]): Promise<void> {
  for (const record of SAMPLE_RECORDS) {
    const tag = `${record.label} (${record.archetype})`;
    const text = await readPage(page, baseUrl, recordHash(record), failures);
    if (!text) continue;
    if (/not found/i.test(text.heading)) {
      failures.push({ check: `Profile opens (${tag})`, detail: `Shows "${text.heading}"` });
      continue;
    }
    if (!text.heading.toLowerCase().includes(record.titleIncludes.toLowerCase())) {
      failures.push({ check: `Profile title (${tag})`, detail: `"${text.heading}" does not name "${record.titleIncludes}"` });
    }
    for (const problem of findProfileTextProblems(text.body)) failures.push({ check: `Profile text (${tag})`, detail: problem });
    const links = await page.locator('[data-testid="profile-appears-in"] a[href^="#/dashboard/"]').count();
    const dossier = await requireSource<LiveArchetypeDossier>(get, `/entities/${record.archetype}/${encodeURIComponent(record.key)}`, failures);
    // Some records are in no dashboard that can open on them, and those pages rightly have no link
    const hasDashboard = dossier !== null && buildDossierAppearsIn(dossier).length > 0;
    if (hasDashboard && links < 1) failures.push({ check: `IA-13a Appears in (${tag})`, detail: 'No link to a dashboard that holds this record' });
    if (record.key === 'org:6c6ab6a741ef4ab8') {
      const serving = countCurrentJustices(dossier?.relationships ?? []);
      if (dossier && (serving === 0 || !new RegExp(`\\b${serving} (?:justices?|of them) now serving\\b`, 'i').test(text.body))) {
        failures.push({ check: 'Supreme Court justices', detail: `The page does not say that ${serving} are "now serving", the number in the record` });
      }
    }
    if (record.key === 'org:d96dad9ec8acc521') {
      if (!/college or university/i.test(text.body) || /medicare-certified/i.test(text.body)) failures.push({ check: 'Georgetown University', detail: 'Must be described as a college or university, not as Medicare-certified' });
      if (!/universities,\s*hospitals and research centers/i.test(text.body)) failures.push({ check: 'IA-13c', detail: 'Georgetown University lacks the label "Universities, hospitals and research centers"' });
    }
  }
}

export async function runPart3AndLeftoverChecks(baseUrl: string, get: SiteGet, browser: Browser, failures: GateFailure[]): Promise<void> {
  const insights = await checkMergedSources(get, failures);
  await checkDashboardRows(get, failures);
  await checkChartFilters(get, insights, failures);
  const links = await collectRecordLinks(get, insights, failures);
  const sample = balancedSample(links, CRAWL_SAMPLE_SIZE);
  console.log(`  Opening ${sample.length} of ${links.length} record links...`);
  await checkLinksResolve(get, sample, failures);
  await checkRecordClasses(get, failures);
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  try {
    await checkSpecialPages(page, baseUrl, failures);
    await checkProfiles(page, get, baseUrl, failures);
  } finally {
    await page.close();
  }
}
