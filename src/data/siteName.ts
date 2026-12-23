/**
 * What the site calls itself. Change it here, and in `index.html` and `metadata.json`, which
 * can't import it; `siteName.test.ts` fails until they agree.
 */
export const SITE_NAME = 'SpicyGov';

/** What the site is and is not. The footer and the About page both show these words. */
export const SITE_INDEPENDENCE_NOTE =
  'An independent site built from public federal records. It is not run by the U.S. government.';

export const SITE_CODE_URL = 'https://github.com/mikewolfd/spicydash';

/** Anyone can read what is posted here. */
export const REPORT_MISTAKE_URL = `${SITE_CODE_URL}/issues`;
