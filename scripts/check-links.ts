/**
 * Official-link check. Run it on a schedule, not on every change: it asks other sites.
 *
 *   npx tsx scripts/check-links.ts
 *
 * Builds one link of each pattern in src/utils/officialUrlComposer.ts from a record known to
 * exist, requests it, and fails when a page is gone (404 or 410) or its site has no such host.
 * Sites that refuse scripts (401, 403, 429) or are down for now are listed, not failed.
 */
import { get } from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  composeCongressBillUrl,
  composeFccFilingUrl,
  composeFccProceedingUrl,
  composeOfficialSourceLink,
} from '../src/utils/officialUrlComposer.ts';

/**
 * One record for each link pattern: the value and, where the pattern needs it, its label.
 * All are in the site's own source tables or are well-known laws, rules and organizations.
 */
const LINK_SAMPLES: readonly (readonly [value: string, hint?: string])[] = [
  ['EPA-HQ-OAR-2023-0072'],
  ['RM22-7-000'],
  ['2060-AV09'],
  ['89 FR 40198'],
  ['2023-20219'],
  ['CRS-R48211'],
  ['Public Law 117-58'],
  ['95-217', 'Public Law Key'],
  ['42 U.S.C. § 7401'],
  ['18 CFR Part 50'],
  ['Executive Order 12866'],
  ['CHRG-119hhrg65790'],
  ['CRPT-118hrpt967'],
  ['GAO-27-109418'],
  ['119-pn-24-6', 'nomination'],
  ['0000320193', 'SEC EDGAR CIK'],
  ['C00000935'],
  ['04-2103580', 'IRS EIN'],
  ['sam:ZFN2JJXBLZT3'],
  ['P000197'],
  ['1003000126', 'Primary CMS NPI'],
  ['NAICS 541715'],
  ['ZIP 20500'],
  ['Roe v. Wade'],
];

export type LinkVerdict = 'ok' | 'gone' | 'unclear';

/** A refusal or an outage says nothing about the page, so only a definite "not here" is a failure. */
export function judgeLinkStatus(status: number): LinkVerdict {
  if (status >= 200 && status < 400) return 'ok';
  return status === 404 || status === 410 ? 'gone' : 'unclear';
}

/** The links to request, one for each pattern. A sample that builds no link is an error. */
export function listSampleLinks(): string[] {
  const composed = LINK_SAMPLES.map(([value, hint]) => {
    const link = composeOfficialSourceLink(value, hint);
    if (!link) throw new Error(`"${value}" no longer builds an official link`);
    return link.url;
  });
  const bill = composeCongressBillUrl('117-hr-3684');
  if (!bill) throw new Error('A bill ID no longer builds an official link');
  return [...composed, bill.url, composeFccProceedingUrl('17-108'), composeFccFilingUrl('26110087430')];
}

/** Asks for the page and reads only its status. A redirect counts as found. */
function requestLink(url: string): Promise<{ verdict: LinkVerdict; detail: string }> {
  return new Promise((resolve) => {
    const request = get(url, { timeout: 20_000, headers: { 'User-Agent': 'official-link-check' } }, (res) => {
      const status = res.statusCode ?? 0;
      res.destroy();
      resolve({ verdict: judgeLinkStatus(status), detail: `HTTP ${status}` });
    });
    request.on('timeout', () => request.destroy(new Error('no answer in 20 seconds')));
    request.on('error', (err) =>
      resolve({ verdict: /ENOTFOUND/.test(err.message) ? 'gone' : 'unclear', detail: err.message })
    );
  });
}

async function main(): Promise<void> {
  const results = await Promise.all(
    listSampleLinks().map(async (url) => ({ url, ...(await requestLink(url)) }))
  );
  for (const { verdict, url, detail } of results) console.log(`${verdict.padEnd(8)}${url} (${detail})`);
  const gone = results.filter((r) => r.verdict === 'gone').length;
  const unclear = results.filter((r) => r.verdict === 'unclear').length;
  console.log(`${results.length} link patterns: ${gone} gone, ${unclear} could not be checked.`);
  if (gone > 0) process.exitCode = 1;
}

if (process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
