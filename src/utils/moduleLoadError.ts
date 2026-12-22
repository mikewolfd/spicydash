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
