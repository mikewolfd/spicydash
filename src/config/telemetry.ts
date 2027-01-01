/** Same-origin endpoint for the shared `spicygov-events` Analytics Engine Worker. */
export const EVENTS_ENDPOINT = '/api/e';

/** Telemetry beacons fire strictly on the canonical production host. */
export const EVENTS_PROD_HOST = 'govdataatlas.com';

/** Sister civic sites classified as cross-site navigation rather than external referrers. */
export const CIVIC_CROSS_SITE_HOSTS: readonly string[] = Object.freeze([
  'catalog.govdataatlas.com',
  'congress.govdataatlas.com',
  'docs.govdataatlas.com',
  'spicygov.ai',
  'ddk.spicygov.ai',
  'congress.spicygov.ai',
  'docs.spicygov.ai',
  'vote.civictechdc.org',
  'civictechdc.github.io',
  'ref.formspec.org',
]);

/** Idle wait before emitting a typed search on `/#/search` (flushed early on result click). */
export const SEARCH_SETTLE_IDLE_MS = 1500;

/** Latency threshold (ms) above which subsequent Parquet reads on the same page emit `data_perf`. */
export const SLOW_PARQUET_MS = 500;
