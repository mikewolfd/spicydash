/**
 * What the site calls itself. Change it here, and in `index.html` and `metadata.json`, which
 * can't import it; `siteName.test.ts` fails until they agree.
 */
export const SITE_NAME = 'GovData Atlas';

/** Who takes on paid questions and analysis. Shown through CustomAnalysisNote. */
export const CONSULTING_NAME = 'TealWolf Consulting';
export const CONSULTING_CONTACT_URL = 'https://tealwolf.consulting/contact';

/** What the site is and is not. The footer and the About page both show these words. */
export const SITE_INDEPENDENCE_NOTE =
  `${SITE_NAME} is an independent site operated by ${CONSULTING_NAME} LLC and built from public federal records. It is not run by the U.S. government.`;

/** What the site is for. The About page and its link preview both open with it. */
export const SITE_PURPOSE = `${SITE_NAME} makes public federal records easier to find and understand. See how members of Congress voted and what bills they introduced, explore federal spending, and follow the agency rules and programs that affect you.`;

/** Why one site: Home shows it under the headline. */
export const SITE_PROMISE = `${SITE_NAME} connects federal records on votes, spending, lobbying, rules and court cases in one place, so you can follow a company, person or agency across them and find the answer yourself.`;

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
