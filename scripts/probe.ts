import { launchGateBrowser, waitUntilSettled } from './browserGate.ts';
const HASHES = ['entity/gao-report/gao-26-107738','entity/agency-lawsuit/71669995','entity/usc-section/33-usc-1251'];
const TYPES = ['healthcare-provider','gao-report','member-of-congress'];
const target = { baseUrl: 'https://spicygov.ai', close: async () => {} };
for (const u of ['', 'index.html', 'data/lookups.json.gz']) { const r = await fetch('https://spicygov.ai/' + u); const b = await r.arrayBuffer(); console.log('HEAD', u, r.status, b.byteLength, JSON.stringify(Object.fromEntries([...r.headers].filter(([k]) => /cache|age|modified|etag|date/.test(k))))); if (u === '') console.log('HEAD', new TextDecoder().decode(b).match(/assets\/[^"]+/g)?.join(' ')); }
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
