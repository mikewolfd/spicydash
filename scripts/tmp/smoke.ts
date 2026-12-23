import { chromium } from 'playwright';
import { startSiteTarget } from '../checkSite.ts';
import { waitUntilSettled } from '../browserGate.ts';
const PAGES = ['', 'dashboards', 'dashboard/federal-budget', 'topics', 'topic/health', 'activity', 'sources', 'source/bills', 'search?q=EPA', 'search?q=hr%201',
  'entity/member-of-congress/S000033', 'entity/bill-diff/119-hr-1', 'entity/bill-diff/111-hr-3590', 'entity/federal-agency/urn%3Aref%3Afederal-register-agency%3A145', 'entity/corporate-family/0000320193', 'entity/federal-rule/2060-AV16', 'entity/court-case/2023-015', 'entity/executive-order/14110', 'entity/place-district/TX-07', 'entity/congressional-committee/ssfi00', 'entity/healthcare-provider/1003000126', 'entity/hospital-research/050441', 'entity/foreign-principal/JAPAN', 'entity/federal-judge/1388686', 'entity/popular-act/Clean%20Air%20Act', 'entity/pac-committee/C00401224', 'entity/federal-agency/DO'];
const SHOTS = new Set(['', 'dashboard/federal-budget', 'topic/health', 'search?q=EPA', 'entity/member-of-congress/S000033', 'entity/bill-diff/119-hr-1']);
const site = process.env.BASE ? { baseUrl: process.env.BASE, close: async () => {} } : await startSiteTarget();
const browser = await chromium.launch();
for (const path of PAGES) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  let bytes = 0, requests = 0;
  const errors: string[] = [];
  const sizes: [string, number][] = [];
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  const urls = new Map<string, string>();
  cdp.on('Network.requestWillBeSent', (e) => urls.set(e.requestId, e.request.url));
  cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; requests++; sizes.push([urls.get(e.requestId) ?? '', e.encodedDataLength]); });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text().slice(0, 250)); });
  page.on('pageerror', (e) => errors.push(`PAGEERROR ${e.message.slice(0, 250)}`));
  const t = Date.now();
  await page.goto(`${site.baseUrl}/#/${path}`, { waitUntil: 'domcontentloaded' });
  const stuck = await waitUntilSettled(page, 60_000);
  const h1 = (await page.locator('h1').first().textContent().catch(() => ''))?.trim().slice(0, 70);
  console.log(`SMOKE ${path || 'home'} | ${h1} | ${(bytes / 1e6).toFixed(2)} MB ${requests} req ${((Date.now() - t) / 1000).toFixed(1)} s ${stuck ?? ''}`);
  for (const [u, n] of sizes.sort((a, b) => b[1] - a[1]).slice(0, 4)) console.log(`   ${(n / 1e6).toFixed(2)} ${u.slice(-80)}`);
  for (const e of new Set(errors)) console.log(`   ERR ${e}`);
  if (SHOTS.has(path)) console.log(`SHOT ${path.replace(/\W+/g, '-') || 'home'} ${(await page.screenshot({ type: 'jpeg', quality: 50 })).toString('base64')}`);
  await page.close();
}
await browser.close();
await site.close();
