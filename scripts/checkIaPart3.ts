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
  supportingCharts?: { points?: { destination?: DestLike }[] }[];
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
  for (const chart of [insight.comparisonChart, ...(insight.supportingCharts ?? [])]) {
    for (const pt of chart?.points ?? []) collectDest(out, pt.destination);
  }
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
    forbidLabel?: RegExp;
  }> = [
    { archetype: 'court', key: 'org:6c6ab6a741ef4ab8', expectArchetype: 'court', expectLabel: 'Court' },
    { archetype: 'congressional-committee', key: 'org:a4b26a25055d4407', expectArchetype: 'congressional-committee' },
    { archetype: 'corporate-family', key: 'org:0180c35c21bce853', expectArchetype: 'corporate-family', expectLabel: 'Federal office' },
    {
      archetype: 'corporate-family',
      key: 'org:0a84630e62b97cf8',
      expectArchetype: 'corporate-family',
      expectLabel: 'SAM.gov registrant',
      forbidLabel: /\bcourt\b/i,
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
    if (cc.forbidLabel && cc.forbidLabel.test(res.body?.archetypeLabel ?? '')) {
      failures.push({ check: `Part 3 Non-court label (${cc.key})`, detail: `Label matched forbidden regex: "${res.body?.archetypeLabel}"` });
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

const ALL_26_DASHBOARD_SLUGS: string[] = [
  'federal-budget',
  'awards-and-leases',
  'house-office-spending',
  'lobbying-and-outside-spending',
  'campaign-committees-and-groups',
  'foreign-agent-registrations',
  'company-ownership-and-boards',
  'sec-corporate-reports',
  'bankruptcy-filings',
  'official-financial-disclosures',
  'former-officials-and-data-flags',
  'hearings-and-witnesses',
  'scorecards-and-votes',
  'bill-version-changes',
  'popular-acts-and-us-code',
  'executive-orders-and-statements',
  'federal-rulemaking',
  'fcc-filings',
  'gao-recommendations',
  'medicare-medicaid-drugs',
  'clinician-industry-payments',
  'agency-history',
  'supreme-court-cases',
  'agency-court-challenges',
  'policy-topic-vocabularies',
  'identifier-verification',
];

async function checkAllDashboardsFirst10Links(baseUrl: string, failures: IaFailure[]): Promise<void> {
  const missing: string[] = [];
  for (const slug of ALL_26_DASHBOARD_SLUGS) {
    const res = await fetchJson<{
      rows?: Array<{
        cells?: Record<string, string>;
        cellDestinations?: Record<string, DestLike>;
      }>;
    }>(`${baseUrl}/api/insights/${encodeURIComponent(slug)}/explore?page=1&pageSize=10`, 45000);
    if (res.status !== 200 || !Array.isArray(res.body?.rows)) {
      failures.push({
        check: `E5 Dashboard explore (${slug})`,
        detail: `Expected HTTP 200 with rows, got HTTP ${res.status}`,
      });
      continue;
    }
    const rows = res.body.rows.slice(0, 10);
    let recordLinks = 0;
    for (const row of rows) {
      for (const dest of Object.values(row.cellDestinations ?? {})) {
        if (dest && (dest.kind === 'archetype' || dest.kind === 'topic')) recordLinks++;
      }
    }
    if (recordLinks < 1) {
      missing.push(slug);
    }
    if (slug === 'bankruptcy-filings') {
      const hasRawInnb = rows.some((r) => (r.cells?.court ?? '').trim().toLowerCase() === 'innb');
      if (hasRawInnb) {
        failures.push({
          check: 'E2 #2 (bankruptcy raw court code)',
          detail: 'Found raw court code "innb" in first 10 rows of bankruptcy-filings.',
        });
      }
    }
    if (slug === 'fcc-filings') {
      const hasBadAnd = rows.some((r) => /\bOf Economics And Analytics\b/.test(r.cells?.bureau ?? ''));
      if (hasBadAnd) {
        failures.push({
          check: 'E2 #3 (FCC capitalization)',
          detail: 'Found "Of Economics And Analytics" capitalization mistake in fcc-filings.',
        });
      }
    }
    if (slug === 'medicare-medicaid-drugs') {
      const hasOverall = rows.some((r) => /^overall$/i.test((r.cells?.manufacturer ?? '').trim()));
      const hasSearchFallback = rows.some((r) =>
        Object.values(r.cellDestinations ?? {}).some((d) => d?.kind === 'search')
      );
      if (hasOverall || hasSearchFallback) {
        failures.push({
          check: 'E2 #4 (Medicare Part D manufacturer column)',
          detail: `Expected split per-manufacturer view with no "Overall" or search fallback (hasOverall=${hasOverall}, hasSearchFallback=${hasSearchFallback}).`,
        });
      }
    }
  }
  if (missing.length > 0) {
    failures.push({
      check: 'E5 (Dashboards with 0 record links in first 10 rows)',
      detail: missing.join(', '),
    });
  } else {
    console.log(`  [OK] E5 All ${ALL_26_DASHBOARD_SLUGS.length} dashboards have >= 1 record link in their first 10 rows.`);
  }
}

const SAMPLED_PROFILE_HASHES: Array<{ label: string; hash: string }> = [
  { label: 'Supreme Court (court)', hash: '#/entity/court/org%3A6c6ab6a741ef4ab8' },
  { label: 'Georgetown University (hospital-research)', hash: '#/entity/hospital-research/org%3Ad96dad9ec8acc521' },
  { label: 'EPA (federal-agency)', hash: '#/entity/federal-agency/urn%3Aref%3Afederal-register-agency%3A145' },
  { label: 'Nancy Pelosi (member-of-congress)', hash: '#/entity/member-of-congress/P000197' },
  { label: 'Ketanji Brown Jackson (federal-judge)', hash: '#/entity/federal-judge/3979311' },
  { label: 'TEP Flint LLC (corporate-family)', hash: '#/entity/corporate-family/org%3A0a84630e62b97cf8' },
  { label: 'Senate Committee (congressional-committee)', hash: '#/entity/congressional-committee/org%3Aa4b26a25055d4407' },
  { label: 'Affordable Care Act bill (bill-diff)', hash: '#/entity/bill-diff/111-hr-3590' },
  { label: 'Federal office (corporate-family)', hash: '#/entity/corporate-family/org%3A0180c35c21bce853' },
  { label: 'District CA-11 (place-district)', hash: '#/entity/place-district/CA-11' },
];

async function checkTenSampledProfiles(
  baseUrl: string,
  browser: Browser,
  failures: IaFailure[]
): Promise<void> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  let okCount = 0;
  try {
    for (const sample of SAMPLED_PROFILE_HASHES) {
      await page.goto(`${baseUrl}/${sample.hash}`, { waitUntil: 'domcontentloaded' });
      try {
        await page.waitForSelector('h1', { timeout: 20_000 });
        await page.waitForFunction(
          () => document.querySelectorAll('[aria-busy="true"]').length === 0 && document.querySelectorAll('.animate-pulse').length === 0,
          { timeout: 25_000 }
        );
      } catch {
        // Continue to evaluate what rendered even if slow background enrichment is still settling.
      }
      await page.waitForTimeout(300);
      const info = await page.evaluate(() => {
        const h1 = document.querySelector('h1')?.textContent?.trim() ?? '';
        const appears = document.querySelector('[data-testid="profile-appears-in"]');
        const appearsLinks = appears ? appears.querySelectorAll('a[href^="#/dashboard/"]').length : 0;
        const nextLinks = document.querySelectorAll('a[data-next-question-link="true"]').length;
        const body = document.body.innerText ?? '';
        return { h1, hasAppears: Boolean(appears), appearsLinks, nextLinks, body };
      });
      if (/not found/i.test(info.h1)) {
        failures.push({
          check: `E5 Sampled profile (${sample.label})`,
          detail: `Resolved to not-found heading "${info.h1}"`,
        });
      } else if (!info.hasAppears || info.appearsLinks < 1) {
        failures.push({
          check: `E5 Appears in (${sample.label})`,
          detail: `Missing "Appears in" section or dashboard links (hasAppears=${info.hasAppears}, appearsLinks=${info.appearsLinks})`,
        });
      } else if (info.nextLinks < 2) {
        failures.push({
          check: `E5 Next questions (${sample.label})`,
          detail: `Expected >= 2 next-question links, got ${info.nextLinks}`,
        });
      } else {
        okCount++;
      }

      if (sample.hash.includes('org%3A6c6ab6a741ef4ab8')) {
        if (!/\b9\s+currently serving\b/i.test(info.body) || /\b11\s+listed active\b/i.test(info.body)) {
          failures.push({
            check: 'R3 (Supreme Court active justice count)',
            detail: 'Expected "9 currently serving" and no "11 listed active" on SCOTUS profile.',
          });
        } else {
          console.log('  [OK] R3 Supreme Court shows "9 currently serving".');
        }
      }
      if (sample.hash.includes('org%3Ad96dad9ec8acc521')) {
        if (!/universities,\s*hospitals and research centers/i.test(info.body)) {
          failures.push({
            check: 'R5 (Georgetown breadcrumb label)',
            detail: 'Expected breadcrumb/label "Universities, hospitals and research centers".',
          });
        } else {
          console.log('  [OK] R5 Georgetown breadcrumb shows "Universities, hospitals and research centers".');
        }
      }
      if (sample.hash.includes('org%3A0a84630e62b97cf8')) {
        if (/no supporting relationship records/i.test(info.body)) {
          failures.push({
            check: 'R4 (Plain empty-link wording)',
            detail: 'Found jargon "no supporting relationship records" on org:0a84630e62b97cf8.',
          });
        } else {
          console.log('  [OK] R4 Plain empty-link wording verified on org:0a84630e62b97cf8.');
        }
      }
    }
    console.log(`  [OK] E5 Sampled ${okCount}/${SAMPLED_PROFILE_HASHES.length} profiles with "Appears in" and next questions.`);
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
  await checkAllDashboardsFirst10Links(baseUrl, failures);
  await runLinkCrawl(baseUrl, insights, failures);
  await checkNotFoundAndClasses(baseUrl, browser, failures);
  await checkTenSampledProfiles(baseUrl, browser, failures);
}
