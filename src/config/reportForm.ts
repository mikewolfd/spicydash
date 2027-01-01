/** Where the report form sends what a reader writes: the small Worker in deploy/reports. */
export const REPORT_FORM_URL = 'https://govdataatlas.com/api/report';

/** Cloudflare Turnstile, which checks that a person is sending the form. */
export const BOT_CHECK_SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

/** The public half of the check's key pair. The Worker holds the other half. */
const SITE_KEY = '0x4AAAAAAHCyspgsRav0A2-4';

/** Cloudflare's public practice key. The real key works only at the site's own addresses. */
const PRACTICE_KEY = '1x00000000000000000000AA';

export function botCheckKeyFor(hostname: string): string {
  return hostname === 'localhost' || hostname === '127.0.0.1' ? PRACTICE_KEY : SITE_KEY;
}
