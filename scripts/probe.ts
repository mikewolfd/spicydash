import { chromium } from 'playwright';
const b = await chromium.launch();
const pages = ['gao-report/gao-26-107738', 'roll-call-vote/119-house-1-145', 'agency-lawsuit/71669995', 'nomination/119-pn-129-10', 'fcc-proceeding/26-133', 'crs-report/IF10590', 'gao-report/gao-99-1', 'bill-diff/pl-119-21'].map((p) => `#/entity/${p}`).concat('#/', '#/dashboard/gao-recommendations', '#/dashboard/fcc-filings', '#/search?q=GAO-26-107738');
await Promise.all(pages.map(async (hash, i) => {
  const page = await b.newPage({ viewport: { width: 1100, height: 1500 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const t = Date.now();
  await page.goto(`https://spicygov.ai/${hash}`);
  await page.waitForLoadState('networkidle'); await page.waitForTimeout(3000);
  const links = await page.locator('main a').evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
  const own = [...new Set(links.filter((h) => /#\/entity\/(gao|roll|agency-law|nomination|fcc|crs)/.test(h)))];
  console.log('PAGE', hash, Date.now() - t, 'ms', JSON.stringify({ h1: await page.locator('h1').first().textContent(), text: (await page.locator('main').innerText()).replace(/\s+/g, ' ').slice(0, 900), newLinks: own.length, sample: own.slice(0, 4), links: links.length, errors }));
  if (i < 3 || i === 8) console.log('IMG', i, (await page.screenshot({ type: 'jpeg', quality: 45 })).toString('base64'));
}));
await b.close();
