import { launchGateBrowser, waitUntilSettled } from './browserGate.ts';
import { startSiteTarget } from './checkSite.ts';
const HASHES = [
  'entity/gao-report/gao-26-107738', 'entity/fcc-proceeding/26-133', 'entity/agency-lawsuit/71669995', 'entity/usc-section/5-usc-702',
  'entity/usc-section/42-usc-1395ww', 'entity/usc-section/33-usc-1251', 'entity/roll-call-vote/119-senate-1-506', 'entity/nomination/119-pn-129-10', 'entity/crs-report/IF10590',
  'records/gao-report', 'records/usc-section', 'records/healthcare-provider', 'records/member-of-congress', 'records/corporate-family', 'records/agency-lawsuit',
];
const TYPES = 'federal-agency congressional-committee federal-judge court lobbyist-witness executive-official corporate-insider nonprofit-527 pac-committee hospital-research foreign-principal popular-act bill-diff federal-rule executive-order court-case hearing-video place-district roll-call-vote nomination fcc-proceeding crs-report part-d-drug'.split(' ');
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
