const MODULE_LOAD_MESSAGE_RE =
  /dynamically imported module|importing a module script failed|unable to preload css|loading (?:css )?chunk/i;

/**
 * True when part of the site's own code could not be downloaded, for example
 * after a new version went live. The browser remembers the failure, so only a
 * page reload can fix it.
 */
export function isModuleLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.name === 'ChunkLoadError' || MODULE_LOAD_MESSAGE_RE.test(error.message);
}

/**
 * The same page at an address no cache has seen. The CDN keeps the home page
 * for about ten minutes, so a plain reload after a publish can bring back the
 * old page, whose files are gone.
 */
export function uncachedPageUrl(href: string, version: string): string {
  const url = new URL(href);
  url.searchParams.set('v', version);
  return url.toString();
}
