import { launchGateBrowser, waitUntilSettled } from './browserGate.ts';
import { startSiteTarget } from './checkSite.ts';
const target = await startSiteTarget();
const browser = await launchGateBrowser();
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
for (const key of ['1391841', '1385556', '1393931', '1394151', 'courtlistener:8']) {
  await page.goto('about:blank');
  await page.goto(`${target.baseUrl}/#/entity/federal-judge/${key}`);
  await waitUntilSettled(page);
  for (const id of ['judge-career', 'judge-education', 'judge-outside-posts']) {
    const at = page.locator(`#${id}`).first();
    console.log(`TEXT ${key} ${id}: ${(await at.count()) ? (await at.innerText()).replace(/\s*\n\s*/g, ' | ').slice(0, 1500) : 'missing'}`);
    if (key === '1391841' && (await at.count())) console.log(`SHOT ${id} 1 ${(await at.screenshot({ type: 'jpeg', quality: 50 })).toString('base64')}`);
  }
  console.log(`TEXT ${key} facts: ${(await page.locator('main').innerText()).match(/Judicial record[\s\S]{0,160}/)?.[0]?.replace(/\n+/g, ' | ')}`);
}
await browser.close(); await target.close(); process.exit(0);
