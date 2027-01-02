/** Where the site explains how to use an AI app with its data. */
export const AI_GUIDE_HREF = '#/about/use-ai';
export const ABOUT_HOW_TO_USE_HREF = '#/about?section=how-to-use';
export const ABOUT_COI_HREF = '#/about?section=funding-and-independence';
export const ABOUT_PRIVACY_HREF = '#/about?section=privacy';

/** Unified default placeholder for GlobalSearchBar across all routes (fits 390px mobile unclipped). */
export const GLOBAL_SEARCH_PLACEHOLDER = 'Name, bill, agency, or ID';

/** First-party cross-app masthead switcher links (SpicyRegs stays footer-only until Wave 1B cutover). */
export const CROSS_APP_LINKS = [
  { id: 'atlas', label: 'Atlas', href: 'https://govdataatlas.com/' },
  { id: 'congress', label: 'Congress', href: 'https://congress.govdataatlas.com/' },
  { id: 'catalog', label: 'Open Data', href: 'https://catalog.govdataatlas.com/' },
] as const;
