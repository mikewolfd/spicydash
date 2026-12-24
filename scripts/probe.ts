import { launchGateBrowser, waitUntilSettled } from './browserGate.ts';
const HASHES = ['entity/country/egy','entity/country/ukr','records/country','search?q=AARP','search?q=Ukraine','search?q=national%20rifle','entity/nonprofit/131788491','entity/bill-diff/119-hr-3978','entity/congressional-committee/org:a4b26a25055d4407'];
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
await browser.close();
await target.close();
process.exit(0);
