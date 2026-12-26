/** Where the report form sends what a reader writes: the small Worker in deploy/reports. */
export const REPORT_FORM_URL = 'https://spicygov.ai/api/report';

/** Cloudflare Turnstile, which checks that a person is sending the form. */
export const BOT_CHECK_SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

/**
 * The public half of the check's key pair. This is Cloudflare's test key, which lets everything
 * pass; the Worker's real key refuses what it hands out. Replace it before the form goes live.
 */
export const BOT_CHECK_SITE_KEY = '1x00000000000000000000AA';
