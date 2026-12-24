import { launchGateBrowser, waitUntilSettled } from './browserGate.ts';
import { startSiteTarget } from './checkSite.ts';
const HASHES = ['entity/grant-opportunity/112354','entity/cfr-part/49-cfr-232','entity/cfr-part/40-cfr-60','records/cfr-part','entity/federal-rule/2026-25227','entity/member-of-congress/C001053'];
const TYPES: string[] = [];
const target = await startSiteTarget();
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
await page.goto('about:blank'); await page.goto(`${target.baseUrl}/#/entity/member-of-congress/C001053`); await waitUntilSettled(page);
const office = page.locator('#member-office-spending').first();
console.log(`TEXT office: ${(await office.count()) ? (await office.innerText()).replace(/\s*\n\s*/g, ' | ').slice(0, 1500) : 'missing'}`);
await browser.close();
await target.close();
process.exit(0);
