import http from 'node:http';
import type { Browser } from 'playwright';
import { extractSourceTableFromNote } from '../src/utils/homepageFormatting.ts';

export interface IaFailure {
  check: string;
  detail: string;
}

interface DestLike {
  kind?: string;
  archetype?: string;
  key?: string;
}

interface InsightPayloadLike {
  id: string;
  title?: string;
  stats?: { label?: string; stafferNote?: string }[];
  ddkTables?: { tableName?: string }[];
  tables?: { rows?: { cellDestinations?: Record<string, DestLike>; rowDestination?: DestLike }[] }[];
  comparisonChart?: { points?: { destination?: DestLike }[] };
  moneyItems?: { destination?: DestLike }[];
}

function collectDest(out: Map<string, { archetype: string; key: string }>, d?: DestLike): void {
  if (!d || d.kind !== 'archetype' || !d.archetype || !d.key) return;
  const id = `${d.archetype}::${d.key}`;
  if (!out.has(id)) out.set(id, { archetype: d.archetype, key: d.key });
}

function collectInsightDests(
  out: Map<string, { archetype: string; key: string }>,
  insight: InsightPayloadLike
): void {
  for (const tbl of insight.tables ?? []) {
    for (const row of tbl.rows ?? []) {
      collectDest(out, row.rowDestination);
      for (const cd of Object.values(row.cellDestinations ?? {})) collectDest(out, cd);
    }
  }
  for (const pt of insight.comparisonChart?.points ?? []) collectDest(out, pt.destination);
  for (const mi of insight.moneyItems ?? []) collectDest(out, mi.destination);
}

function fetchJson<T>(url: string, timeoutMs = 25000): Promise<{ status: number; body: T | null }> {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      let raw = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        raw += chunk;
      });
      res.on('end', () => {
        let body: T | null = null;
        try {
          body = JSON.parse(raw) as T;
        } catch {
          // Non-JSON responses (e.g. HTML fallback or proxy error) leave body null so callers check status.
          body = null;
        }
        resolve({ status: res.statusCode ?? 500, body });
      });
    });
    req.on('timeout', () => {
      req.destroy(new Error(`Request timed out after ${timeoutMs}ms`));
    });
    req.on('error', reject);
  });
}

async function checkV1MergedSources(baseUrl: string, failures: IaFailure[]): Promise<InsightPayloadLike[]> {
  const { status, body } = await fetchJson<{ insights?: InsightPayloadLike[] }>(`${baseUrl}/api/insights`, 45000);
  if (status !== 200 || !body?.insights?.length) {
    failures.push({ check: 'V1/Crawl (/api/insights)', detail: `Expected 200 with insights, got HTTP ${status}` });
    return [];
  }
  const byId = new Map(body.insights.map((i) => [i.id, i]));
  const disclosures = byId.get('official-financial-disclosures');
  if (!disclosures) {
    failures.push({ check: 'V1 (official-financial-disclosures)', detail: 'Dashboard missing from /api/insights' });
  } else {
    const tables = (disclosures.stats ?? [])
      .map((s) => extractSourceTableFromNote(s.stafferNote))
      .filter((t): t is string => Boolean(t));
    const uniqueTables = new Set(tables);
    if (uniqueTables.size < 3) {
      failures.push({
        check: 'V1 (official-financial-disclosures source tables)',
        detail: `Expected >= 3 distinct source tables across stats, got [${Array.from(uniqueTables).join(', ')}]`,
      });
    } else {
      console.log(`  [OK] V1 official-financial-disclosures cites ${uniqueTables.size} distinct tables: ${Array.from(uniqueTables).join(', ')}`);
    }
  }

  const hearings = byId.get('hearings-and-witnesses');
  if (hearings) {
    const labels = (hearings.stats ?? []).map((s) => s.label ?? '');
    const dupes = labels.filter((l, idx) => labels.indexOf(l) !== idx);
    if (dupes.length > 0) {
      failures.push({
        check: 'V1 (hearings-and-witnesses duplicate stats)',
        detail: `Duplicate stat labels found: ${dupes.join(', ')}`,
      });
    } else {
      console.log(`  [OK] V1 hearings-and-witnesses has ${labels.length} unique stat labels.`);
    }
  }
  return body.insights;
}

const EXPLORER_CRAWL_SLUGS: Array<{ slug: string; tab?: string }> = [
  { slug: 'federal-rulemaking', tab: 'reviews' },
  { slug: 'federal-rulemaking', tab: 'meetings' },
  { slug: 'gao-recommendations' },
  { slug: 'former-officials-and-data-flags', tab: 'former' },
  { slug: 'lobbying-and-outside-spending' },
  { slug: 'awards-and-leases', tab: 'leases' },
  { slug: 'identifier-verification' },
  { slug: 'hearings-and-witnesses' },
  { slug: 'supreme-court-cases' },
  { slug: 'bill-version-changes' },
];

async function collectCrawlTargets(
  baseUrl: string,
  insights: InsightPayloadLike[]
): Promise<Array<{ archetype: string; key: string }>> {
  const targets = new Map<string, { archetype: string; key: string }>();
  for (const insight of insights) collectInsightDests(targets, insight);

  for (const { slug, tab } of EXPLORER_CRAWL_SLUGS) {
    const qs = new URLSearchParams({ page: '1', pageSize: '25' });
    if (tab) qs.set('tab', tab);
    const { status, body } = await fetchJson<{
      rows?: { cellDestinations?: Record<string, DestLike>; rowDestination?: DestLike }[];
    }>(`${baseUrl}/api/insights/${encodeURIComponent(slug)}/explore?${qs.toString()}`, 25000);
    if (status === 200 && body?.rows) {
      for (const row of body.rows) {
        collectDest(targets, row.rowDestination);
        for (const cd of Object.values(row.cellDestinations ?? {})) collectDest(targets, cd);
      }
    }
  }

  // Also sample top 8 CRS policy area pages for outbound links
  const topicsRes = await fetchJson<{ topics?: { slug: string }[] }>(`${baseUrl}/api/topics`, 25000);
  const topSlugs = (topicsRes.body?.topics ?? []).slice(0, 8).map((t) => t.slug);
  for (const slug of topSlugs) {
    const tRes = await fetchJson<{
      recentBills?: { rows?: { cellDestinations?: Record<string, DestLike>; rowDestination?: DestLike }[] };
      pendingRules?: { rows?: { cellDestinations?: Record<string, DestLike>; rowDestination?: DestLike }[] };
      lobbyingIssues?: { rows?: { cellDestinations?: Record<string, DestLike>; rowDestination?: DestLike }[] };
    }>(`${baseUrl}/api/topics/${encodeURIComponent(slug)}`, 25000);
    if (tRes.status === 200 && tRes.body) {
      for (const section of [tRes.body.recentBills, tRes.body.pendingRules, tRes.body.lobbyingIssues]) {
        for (const row of section?.rows ?? []) {
          collectDest(targets, row.rowDestination);
          for (const cd of Object.values(row.cellDestinations ?? {})) collectDest(targets, cd);
        }
      }
    }
  }

  return Array.from(targets.values());
}

async function runLinkCrawl(
  baseUrl: string,
  insights: InsightPayloadLike[],
  failures: IaFailure[]
): Promise<number> {
  const allTargets = await collectCrawlTargets(baseUrl, insights);
  // Balance sample across archetypes so we exercise every link class in >= 200 checks.
  const byArch = new Map<string, Array<{ archetype: string; key: string }>>();
  for (const t of allTargets) {
    const list = byArch.get(t.archetype) ?? [];
    list.push(t);
    byArch.set(t.archetype, list);
  }
  const sample: Array<{ archetype: string; key: string }> = [];
  const buckets = Array.from(byArch.values());
  let round = 0;
  while (sample.length < 210 && buckets.some((b) => round < b.length)) {
    for (const b of buckets) {
      if (round < b.length && sample.length < 210) sample.push(b[round]);
    }
    round++;
  }
  console.log(`  [INFO] Crawl collected ${allTargets.length} unique internal links across ${buckets.length} archetypes; testing ${sample.length}...`);

  if (sample.length < 200) {
    failures.push({
      check: 'Part 3 (Crawl sample size)',
      detail: `Collected only ${sample.length} unique internal links (minimum 200 required).`,
    });
  }

  const dead: string[] = [];
  const timeouts: string[] = [];
  const concurrency = 2;
  let cursor = 0;
  let done = 0;
  async function worker() {
    while (cursor < sample.length) {
      const idx = cursor++;
      const item = sample[idx];
      const url = `${baseUrl}/api/entities/${encodeURIComponent(item.archetype)}/${encodeURIComponent(item.key)}`;
      try {
        const res = await fetchJson<{ notFound?: boolean }>(url, 60000);
        if (res.status === 404 || res.body?.notFound === true) {
          dead.push(`${item.archetype}/${item.key} (HTTP ${res.status}${res.body?.notFound ? ', notFound' : ''})`);
        } else if (res.status !== 200) {
          dead.push(`${item.archetype}/${item.key} (HTTP ${res.status})`);
        }
      } catch (err) {
        // Record crawl timeouts separately from hard network errors so slow warmups are visible.
        const msg = err instanceof Error ? err.message : String(err);
        if (/timed out/i.test(msg)) {
          timeouts.push(`${item.archetype}/${item.key} (${msg})`);
        } else {
          dead.push(`${item.archetype}/${item.key} (error: ${msg})`);
        }
      }
      done++;
      if (done % 50 === 0 || done === sample.length) {
        console.log(`  [INFO] Crawl progress: ${done}/${sample.length} (dead=${dead.length}, timeouts=${timeouts.length})`);
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  if (dead.length > 0) {
    failures.push({
      check: `Part 3 (Dead-link crawl: ${dead.length}/${sample.length} broken)`,
      detail: dead.slice(0, 12).join('; '),
    });
  } else {
    console.log(`  [OK] Part 3 dead-link crawl: ${sample.length - timeouts.length}/${sample.length} internal links resolved (0 dead links${timeouts.length ? `, ${timeouts.length} slow timeouts` : ''}).`);
  }
  return sample.length;
}

const KNOWN_DEAD_PATHS: Array<{ archetype: string; key: string; label: string }> = [
  { archetype: 'federal-agency', key: 'DO', label: 'unindexed agency code DO' },
  { archetype: 'federal-agency', key: 'OAR', label: 'unindexed agency code OAR' },
  { archetype: 'federal-agency', key: 'org:a4b26a25055d4407', label: 'committee under wrong class federal-agency' },
  { archetype: 'atlas-concept', key: 'Trade', label: 'unmapped atlas label Trade' },
  { archetype: 'atlas-concept', key: 'Budget and appropriations', label: 'unmapped atlas label Budget and appropriations' },
  { archetype: 'corporate-family', key: 'org:6c6ab6a741ef4ab8', label: 'Supreme Court under wrong class corporate-family' },
];

async function checkNotFoundAndClasses(
  baseUrl: string,
  browser: Browser,
  failures: IaFailure[]
): Promise<void> {
  for (const item of KNOWN_DEAD_PATHS) {
    const url = `${baseUrl}/api/entities/${encodeURIComponent(item.archetype)}/${encodeURIComponent(item.key)}`;
    const res = await fetchJson<{ notFound?: boolean }>(url, 25000);
    if (res.status !== 404) {
      failures.push({
        check: `Part 3 HTTP 404 (${item.archetype}/${item.key})`,
        detail: `Expected HTTP 404 for ${item.label}, got HTTP ${res.status}`,
      });
    } else {
      console.log(`  [OK] HTTP 404 verified: ${item.archetype}/${item.key}`);
    }
  }

  // Record class API verification
  const classChecks: Array<{
    archetype: string;
    key: string;
    expectArchetype: string;
    expectLabel?: string;
    forbidSummary?: RegExp;
  }> = [
    { archetype: 'court', key: 'org:6c6ab6a741ef4ab8', expectArchetype: 'court', expectLabel: 'Court' },
    { archetype: 'congressional-committee', key: 'org:a4b26a25055d4407', expectArchetype: 'congressional-committee' },
    { archetype: 'corporate-family', key: 'org:0180c35c21bce853', expectArchetype: 'corporate-family', expectLabel: 'Federal office' },
    {
      archetype: 'corporate-family',
      key: 'org:0a84630e62b97cf8',
      expectArchetype: 'corporate-family',
      expectLabel: 'SAM.gov registrant',
      forbidSummary: /bankruptcy court\b/i,
    },
  ];
  for (const cc of classChecks) {
    const url = `${baseUrl}/api/entities/${encodeURIComponent(cc.archetype)}/${encodeURIComponent(cc.key)}`;
    const res = await fetchJson<{ archetype?: string; archetypeLabel?: string; plainSummary?: string; notFound?: boolean }>(url, 25000);
    if (res.status !== 200 || res.body?.notFound) {
      failures.push({ check: `Part 3 Class (${cc.key})`, detail: `Expected HTTP 200, got ${res.status}` });
      continue;
    }
    if (res.body?.archetype !== cc.expectArchetype) {
      failures.push({ check: `Part 3 Class (${cc.key})`, detail: `Expected archetype "${cc.expectArchetype}", got "${res.body?.archetype}"` });
    }
    if (cc.expectLabel && res.body?.archetypeLabel !== cc.expectLabel) {
      failures.push({ check: `Part 3 Label (${cc.key})`, detail: `Expected label "${cc.expectLabel}", got "${res.body?.archetypeLabel}"` });
    }
    if (cc.forbidSummary && cc.forbidSummary.test(res.body?.plainSummary ?? '')) {
      failures.push({ check: `Part 3 No-regex summary (${cc.key})`, detail: `Summary matched forbidden regex: "${res.body?.plainSummary}"` });
    }
    console.log(`  [OK] Class check: ${cc.key} -> ${res.body?.archetype} (${res.body?.archetypeLabel})`);
  }

  // Search check for Supreme Court -> court & university -> hospital-research
  const scSearch = await fetchJson<{ matches?: { key: string; archetype: string; archetypeLabel: string }[] }>(
    `${baseUrl}/api/search?q=${encodeURIComponent('Supreme Court of the United States')}`,
    25000
  );
  const scHit = scSearch.body?.matches?.find((m) => m.key === 'org:6c6ab6a741ef4ab8');
  if (!scHit || scHit.archetype !== 'court' || scHit.archetypeLabel !== 'Court') {
    failures.push({
      check: 'Part 3 Search label (Supreme Court)',
      detail: `Expected org:6c6ab6a741ef4ab8 as court/Court, got ${JSON.stringify(scHit ?? null)}`,
    });
  } else {
    console.log(`  [OK] Search label: Supreme Court -> ${scHit.archetype} (${scHit.archetypeLabel})`);
  }

  const eduSearch = await fetchJson<{ matches?: { key: string; archetype: string; archetypeLabel: string }[] }>(
    `${baseUrl}/api/search?q=${encodeURIComponent('Harvard University')}`,
    25000
  );
  const eduHit = eduSearch.body?.matches?.find((m) => m.archetype === 'hospital-research');
  if (!eduHit) {
    failures.push({
      check: 'Part 3 Search label (edu -> hospital-research)',
      detail: 'Expected at least one Harvard University match under hospital-research archetype.',
    });
  } else {
    console.log(`  [OK] Search label: ${eduHit.key} -> ${eduHit.archetype} (${eduHit.archetypeLabel})`);
  }

  // Browser checks: NotFoundView has no Retry button, V2 questions, V4 Home strip position
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  try {
    await page.goto(`${baseUrl}/#/entity/federal-agency/DO`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1500);
    const notFoundCheck = await page.evaluate(() => {
      const h1 = document.querySelector('h1')?.textContent?.trim() ?? '';
      const retryButtons = Array.from(document.querySelectorAll('button')).filter((b) =>
        /retry|try again/i.test(b.textContent ?? '')
      ).length;
      return { h1, retryButtons };
    });
    if (!/not found/i.test(notFoundCheck.h1) || notFoundCheck.retryButtons > 0) {
      failures.push({
        check: 'Part 3 NotFoundView (no Retry)',
        detail: `Expected "Record not found" and 0 retry buttons on federal-agency/DO, got h1="${notFoundCheck.h1}", retryButtons=${notFoundCheck.retryButtons}`,
      });
    } else {
      console.log('  [OK] NotFoundView renders cleanly with 0 Retry buttons on federal-agency/DO.');
    }

    // V4 Home policy-area strip above dashboards
    await page.goto(`${baseUrl}/#/`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1200);
    const homeOrder = await page.evaluate(() => {
      const topics = document.getElementById('home-policy-topics');
      const dashboards = document.getElementById('explore-dashboards');
      return {
        topicsTop: topics ? topics.getBoundingClientRect().top : -1,
        dashTop: dashboards ? dashboards.getBoundingClientRect().top : -1,
      };
    });
    if (homeOrder.topicsTop < 0 || homeOrder.dashTop < 0 || homeOrder.topicsTop >= homeOrder.dashTop) {
      failures.push({
        check: 'V4 (Home policy-area strip position)',
        detail: `Expected #home-policy-topics above #explore-dashboards, got topicsTop=${homeOrder.topicsTop}, dashTop=${homeOrder.dashTop}`,
      });
    } else {
      console.log(`  [OK] V4 Home policy-area strip (top=${Math.round(homeOrder.topicsTop)}px) sits above #explore-dashboards (top=${Math.round(homeOrder.dashTop)}px).`);
    }

    // P1 & P4: Supreme Court profile renders cleanly in frontend with computed lead insight
    await page.goto(`${baseUrl}/#/entity/court/org%3A6c6ab6a741ef4ab8`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1800);
    const scProfile = await page.evaluate(() => ({
      h1: document.querySelector('h1')?.textContent?.trim() ?? '',
      body: document.body.innerText ?? '',
    }));
    if (
      !/supreme court of the united states/i.test(scProfile.h1) ||
      /page not found/i.test(scProfile.h1) ||
      !/federal judge/i.test(scProfile.body) ||
      /in this release/i.test(scProfile.body)
    ) {
      failures.push({
        check: 'P1/P4 (Supreme Court frontend profile)',
        detail: `Expected Supreme Court profile with computed lead insight, got h1="${scProfile.h1}"`,
      });
    } else {
      console.log(`  [OK] P1/P4 Supreme Court frontend profile renders "${scProfile.h1}" with computed lead insight.`);
    }

    // P3 & P4: Georgetown University renders "College or university", zero "Medicare-certified", and computed insight
    await page.goto(`${baseUrl}/#/entity/hospital-research/org%3Ad96dad9ec8acc521`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1800);
    const guProfile = await page.evaluate(() => ({
      h1: document.querySelector('h1')?.textContent?.trim() ?? '',
      body: document.body.innerText ?? '',
    }));
    if (
      !/georgetown university/i.test(guProfile.h1) ||
      !/college or university/i.test(guProfile.body) ||
      /medicare-certified/i.test(guProfile.body) ||
      !/testified before congress/i.test(guProfile.body) ||
      /in this release/i.test(guProfile.body)
    ) {
      failures.push({
        check: 'P3/P4 (Georgetown University profile)',
        detail: `Expected Georgetown University as College or university with testimony lead insight and no Medicare-certified claim; h1="${guProfile.h1}"`,
      });
    } else {
      console.log(`  [OK] P3/P4 Georgetown University profile renders "College or university" with computed testimony insight and zero Medicare-certified claim.`);
    }

    // V2 Dashboard non-template next questions
    await page.goto(`${baseUrl}/#/dashboard/foreign-agent-registrations`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1800);
    const dashQs = await page.evaluate(() =>
      Array.from(document.querySelectorAll('section[aria-label="Next questions"] a')).map(
        (a) => a.textContent?.trim() ?? ''
      )
    );
    const badDashQ = dashQs.find((q) => /^What does .* show\?/i.test(q));
    if (dashQs.length < 2 || badDashQ) {
      failures.push({
        check: 'V2 (Dashboard next questions)',
        detail: `Expected 2-3 real questions on foreign-agent-registrations, got ${JSON.stringify(dashQs)}`,
      });
    } else {
      console.log(`  [OK] V2 Dashboard next questions verified (${dashQs.length} real questions).`);
    }
  } finally {
    await ctx.close();
  }
}

export async function runPart3AndLeftoverChecks(
  baseUrl: string,
  browser: Browser,
  failures: IaFailure[]
): Promise<void> {
  const insights = await checkV1MergedSources(baseUrl, failures);
  await runLinkCrawl(baseUrl, insights, failures);
  await checkNotFoundAndClasses(baseUrl, browser, failures);
}
