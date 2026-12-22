/**
 * What the three browser gates (check-ia, check-ux, check-visual) share: starting the
 * browser, running a typed function inside the page, and deciding whether a page has
 * finished loading. A page that has not finished is a failure, never something to measure.
 */
import fs from 'node:fs';
import { chromium, type Browser, type Page } from 'playwright';

const CHROME_HEADLESS_CANDIDATE =
  '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell';

export interface GateFailure {
  check: string;
  detail: string;
}

export function launchGateBrowser(): Promise<Browser> {
  const executablePath = [process.env.CHROME_PATH?.trim(), CHROME_HEADLESS_CANDIDATE].find(
    (candidate) => candidate && fs.existsSync(candidate)
  );
  return chromium.launch({
    headless: true,
    executablePath,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
}

/**
 * Source text that runs `fn(arg)` inside the page. The TypeScript loader wraps inner
 * functions in a helper called `__name`, which does not exist in the browser, so the
 * text brings its own.
 */
export function inPageCall<A, R>(fn: (arg: A) => R, arg: A): string {
  return `(() => { const __name = (value) => value; return (${fn.toString()})(${JSON.stringify(arg)}); })()`;
}

export function runInPage<A, R>(page: Pick<Page, 'evaluate'>, fn: (arg: A) => R, arg: A): Promise<R> {
  return page.evaluate(inPageCall(fn, arg)) as Promise<R>;
}

/** What still shows that the page is loading. An empty list means it has finished. Runs in the page. */
export function findLoadingSigns(_arg: null): string[] {
  const signs: string[] = [];
  const isShown = (el: Element) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  if (!document.querySelector('h1')?.textContent?.trim()) signs.push('no page heading');
  const busy = document.querySelectorAll('[aria-busy="true"]').length;
  if (busy > 0) signs.push(`${busy} busy region(s)`);
  const placeholders = document.querySelectorAll('.animate-pulse').length;
  if (placeholders > 0) signs.push(`${placeholders} placeholder(s)`);
  const texts = Array.from(document.querySelectorAll('[role="status"], main h1, main h2, main h3, main p, main div, main span'))
    .filter((el) => el.children.length === 0 && isShown(el))
    .map((el) => (el.getAttribute('aria-label') || el.textContent || '').trim())
    .filter((text) => /^Loading\b.*(?:\.\.\.|…)$/i.test(text) || /^Querying source federal tables/i.test(text));
  if (texts.length > 0) signs.push(`"${texts[0]}"`);
  return signs;
}

/** Clear readings in a row that count as finished, so the previous page is not mistaken for the new one. */
const QUIET_READINGS = 4;
const READING_INTERVAL_MS = 250;

/**
 * Waits until nothing on the page shows that it is loading. Returns null when it
 * settled, or a description of what was still loading when time ran out.
 */
export async function waitUntilSettled(
  page: Pick<Page, 'evaluate' | 'waitForTimeout'>,
  timeoutMs = 30_000
): Promise<string | null> {
  let quiet = 0;
  let signs: string[] = [];
  for (let waited = 0; waited <= timeoutMs; waited += READING_INTERVAL_MS) {
    signs = await runInPage(page, findLoadingSigns, null);
    quiet = signs.length === 0 ? quiet + 1 : 0;
    if (quiet >= QUIET_READINGS) return null;
    await page.waitForTimeout(READING_INTERVAL_MS);
  }
  return `still loading after ${Math.round(timeoutMs / 1000)} s: ${signs.join(', ') || 'the page keeps changing'}`;
}

/** Prints the failures and ends the process with an error, or prints what was checked. */
export function finishGate(name: string, failures: GateFailure[], checked: string): void {
  if (failures.length > 0) {
    console.error(`\n${name} FAILED with ${failures.length} failure(s):`);
    for (const f of failures) console.error(`  - [${f.check}] ${f.detail}`);
    process.exit(1);
  }
  console.log(`PASS: ${name}: ${checked}`);
}
