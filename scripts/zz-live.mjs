import { chromium, devices } from 'playwright';
const b = await chromium.launch();
const V = `v=${Date.now()}`;
const url = (h) => `${process.env.BASE ?? 'https://spicygov.ai/'}?${V}${h}`;
const out = (...a) => console.log('OUT', ...a);
const errs = [];
async function shot(p, name) {
  const s = (await p.screenshot({ type: 'jpeg', quality: 45 })).toString('base64');
  for (let i = 0; i * 4000 < s.length; i++) console.log(`IMG ${name} ${s.slice(i * 4000, (i + 1) * 4000)}`);
}
async function open(ctx, name, hash) {
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(`${name}: ${e.message}`));
  await p.goto(url(hash), { waitUntil: 'domcontentloaded' }); return p;
}
const desk = await b.newContext({ viewport: { width: 1280, height: 900 } });
const phone = await b.newContext({ ...devices['Pixel 7'], deviceScaleFactor: 1 });
async function step(name, f) { try { await f(); } catch (e) { out('!!', name, String(e.message).slice(0, 300)); } }
const cos = { meta: 'aec4305f42493b0d', nvidia: 'afaa6596abbd3680', jfrog: '48a1bdf351f77b5b', regeneron: 'a3f5e236b46a54a3' };
async function company(ctx, name, id) {
  const p = await open(ctx, name, `#/entity/corporate-family/org%3A${id}`);
  const h = p.locator('h2', { hasText: 'Stock trades by company insiders' }).first();
  await h.waitFor({ state: 'visible', timeout: 60000 });
  const sec = p.locator('#corp-insider-trades').first();
  const box = (await sec.count()) ? sec : h.locator('xpath=ancestor::section[1]');
  await h.evaluate((e) => e.scrollIntoView({ block: 'start' })); await p.waitForTimeout(6000);
  const btn = box.getByRole('button', { name: /^Show 30 rows/ }).first();
  if (await btn.count()) { out(name, 'closed part', await btn.innerText()); await btn.click(); await p.waitForTimeout(5000); }
  await h.evaluate((e) => { e.scrollIntoView({ block: 'start' }); scrollBy(0, -90); }); await p.waitForTimeout(800);
  out('##', name, (await box.innerText()).slice(0, 1700).replace(/\n+/g, ' / '));
  await shot(p, name);
}
await Promise.all([
  ...Object.entries(cos).map(([n, id]) => step(n, () => company(desk, n, id))),
  step('nvidia-phone', () => company(phone, 'nvidia-phone', cos.nvidia)),
  step('tab', async () => {
    const p = await open(desk, 'tab', '#/dashboard/sec-corporate-reports?tab=insiders');
    const t = p.getByText(/This list has the 2,500 largest/).first(); await t.waitFor({ timeout: 60000 }); await p.waitForTimeout(1500);
    out('## tab', (await p.locator('main').innerText()).match(/The largest trades that[\s\S]{0,1500}/)?.[0].replace(/\n+/g, ' / '));
    await t.evaluate((e) => e.scrollIntoView({ block: 'start' })); await p.waitForTimeout(800); await shot(p, 'tab');
  }),
  step('ccc', async () => {
    const s = await open(desk, 'ccc-search', '#/dashboard/sec-corporate-reports?tab=insiders&q=life%20time%20group');
    await s.getByText(/This list has the 2,500 largest/).first().waitFor({ timeout: 60000 }); await s.waitForTimeout(2500);
    out('## life time tab', (await s.locator('main').innerText()).match(/Showing[\s\S]{0,1800}/)?.[0].replace(/\n+/g, ' / '));
  }),
  step('dashboard', async () => {
    const p = await open(desk, 'dashboard', '#/dashboard/sec-corporate-reports');
    const t = p.getByText(/Reports of insiders buying/).first(); await t.waitFor({ timeout: 60000 }); await p.waitForTimeout(1500);
    out('## dashboard', (await p.locator('main').innerText()).match(/Reports of insiders buying[\s\S]{0,420}/)?.[0].replace(/\n+/g, ' / ')); await shot(p, 'dashboard');
  }),
]);
out('errors', JSON.stringify(errs));
await b.close();
