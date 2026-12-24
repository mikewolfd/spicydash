import { launchGateBrowser, waitUntilSettled } from './browserGate.ts';
import { startSiteTarget } from './checkSite.ts';
const HASHES = ['entity/federal-judge/1391841','entity/federal-judge/1385556','entity/docket/EPA-HQ-OAR-2023-0072','entity/amendment/117-hamdt-71','entity/bill-diff/pl-119-21','entity/bill-diff/111-hr-3590','entity/usc-section/42-usc-1395ww','records/docket','records/amendment','entity/sanction/4633','entity/sanction/22811','entity/grant-opportunity/112354','entity/gao-decision/B-424464','records/sanction','records/grant-opportunity','records/gao-decision'];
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
await browser.close();
await target.close();
process.exit(0);
