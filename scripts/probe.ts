import { launchGateBrowser, waitUntilSettled } from './browserGate.ts';
const HASHES = ['entity/nonprofit/131788491','entity/nonprofit/110303001','records/nonprofit','search?q=13-1788491','entity/cfr-part/49-cfr-232','entity/member-of-congress/C001053'];
const TYPES: string[] = [];
const target = { baseUrl: 'https://spicygov.ai', close: async () => {} };
const browser = await launchGateBrowser();
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
for (const hash of HASHES) {
  await page.goto('about:blank');
  await page.goto(`${target.baseUrl}/#/${hash}`);
  await waitUntilSettled(page);
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: 390, height: Math.min(height, 2600) });
  const shot = await page.screenshot({ type: 'jpeg', quality: 45 });
  await page.setViewportSize({ width: 390, height: 844 });
  console.log(`SHOT ${hash.replaceAll('/', '_')} ${height} ${shot.toString('base64')}`);
}
for (const type of TYPES) {
  await page.goto('about:blank');
  await page.goto(`${target.baseUrl}/#/records/${type}`);
  await waitUntilSettled(page);
  console.log(`TEXT ${type}: ${(await page.locator('main').innerText()).replace(/\s*\n\s*/g, ' | ').slice(0, 520)}`);
}
for (const name of ['American Cancer Society','Harvard','National Rifle Association','AARP','Chamber of Commerce']) { await page.goto('about:blank'); await page.goto(`${target.baseUrl}/#/search?q=${encodeURIComponent(name)}`); await waitUntilSettled(page);
console.log(`TEXT ${name}: ${(await page.locator('main').innerText()).replace(/\s*\n\s*/g, ' | ').slice(0, 700)}`); 
const link = page.locator('main a[href*="/entity/"]').first(); if (await link.count()) { const href = await link.getAttribute('href'); await page.goto('about:blank'); await page.goto(new URL(href!, target.baseUrl + '/').href); await waitUntilSettled(page); console.log(`TEXT page ${href}: ${await page.locator('#nonprofit-years').count()} ${(await page.locator('main').innerText()).replace(/\s*\n\s*/g, ' | ').slice(0, 900)}`); } }
await browser.close();
await target.close();
process.exit(0);
