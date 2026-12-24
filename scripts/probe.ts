import { launchGateBrowser, waitUntilSettled } from './browserGate.ts';
const HASHES = ['dashboard/lobbying-and-outside-spending','entity/congress-bill/119-hr-3978','entity/bill/hr-3978-119'];
const TYPES: string[] = [];
const target = { baseUrl: 'https://spicygov.ai', close: async () => {} };
const browser = await launchGateBrowser();
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
for (const hash of HASHES) {
  await page.goto('about:blank');
  await page.goto(`${target.baseUrl}/#/${hash}`);
  await waitUntilSettled(page);
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: 390, height: Math.min(height, 5000) });
  const shot = await page.screenshot({ type: 'jpeg', quality: 45 });
  await page.setViewportSize({ width: 390, height: 844 });
  console.log(`SHOT ${hash.replaceAll('/', '_')} ${height} ${shot.toString('base64')}`);
}
await page.goto('about:blank');
await page.goto(`${target.baseUrl}/#/entity/country/chn`);
await waitUntilSettled(page);
await page.getByRole('link', { name: 'About this source' }).first().click();
await waitUntilSettled(page);
console.log(`CLICKED ${page.url()} ${(await page.locator('main').innerText()).replace(/\s*\n\s*/g, ' | ').slice(0, 700)}`);
for (const type of TYPES) {
  await page.goto('about:blank');
  await page.goto(`${target.baseUrl}/#/records/${type}`);
  await waitUntilSettled(page);
  console.log(`TEXT ${type}: ${(await page.locator('main').innerText()).replace(/\s*\n\s*/g, ' | ').slice(0, 520)}`);
}
await browser.close();
await target.close();
process.exit(0);
