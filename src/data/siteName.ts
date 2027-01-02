/**
 * What the site calls itself. Change it here, and in `index.html` and `metadata.json`, which
 * can't import it; `siteName.test.ts` fails until they agree.
 */
export const SITE_NAME = 'GovData Atlas';

/** Who takes on paid questions and analysis. Shown only on About and operator disclosure footer. */
export const CONSULTING_NAME = 'TealWolf Consulting';
export const CONSULTING_CONTACT_URL = 'https://tealwolf.consulting/contact';
export const CORRECTIONS_EMAIL = 'corrections@govdataatlas.com';

/** What the site is and is not. The footer and the About page both show these words. */
export const SITE_INDEPENDENCE_NOTE =
  `${SITE_NAME} is an independent site operated by ${CONSULTING_NAME} LLC and built from public federal records. It is not run by the U.S. government.`;

/** Short above-the-fold boundary statement naming primary registries and scope limits. */
export const SITE_DOMAIN_BOUNDARY =
  'Covers federal legislation, rulemaking, spending, lobbying, GAO oversight, and court records — not agency statistical or enforcement microdata (such as FBI NIBRS, BJS, VA OIG, FEMA NFIP, or HUD FMR/HMDA).';

/** What the site is for. The About page and its link preview both open with it. */
export const SITE_PURPOSE = `${SITE_NAME} makes public federal records easier to find and understand. See how members of Congress voted and what bills they introduced, explore federal spending, and follow the agency rules and programs that affect you.`;

/** Why one site: Home shows it under the headline. */
export const SITE_PROMISE =
  'An independent public-records index linking federal votes, spending, lobbying, rules, and court filings—with direct citations to official .gov sources. Free, no account required, not a U.S. government site.';

/** What the menu calls the page for looking up companies, agencies and people and what connects them. */
export const ENTITIES_PAGE_NAME = 'Connections';

/** The words under the title when someone shares the home page. `index.html` repeats them. */
export const SITE_SUMMARY = 'Public records on Congress, spending, lobbying and the courts, in one place.';

/** The page with the form for mistakes and ideas. */
export const REPORT_PAGE_TITLE = 'Report a mistake or share an idea';

export const SITE_CODE_URL = 'https://github.com/mikewolfd/spicydash';

/** The site's public address. Link previews need whole addresses, wherever the site was built. */
export const SITE_ADDRESS = 'https://govdataatlas.com/';

/** The picture that LinkedIn, Slack and others show with a link, 1200 by 627 pixels. */
export const SHARE_IMAGE = 'share-image.jpg';
