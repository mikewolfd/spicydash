/**
 * Curated zero-login Agency and Sector Watchlist definitions (`ss-ht23`).
 * Permalinked at `#/agency/:slug/watch` and `#/sector/:slug`.
 */

export interface WatchlistDefinition {
  kind: 'agency' | 'sector';
  slug: string;
  title: string;
  shortLabel: string;
  description: string;
  agencyCodes: readonly string[];
  searchTerms: readonly string[];
  relatedDashboardId?: string;
}

export const WATCHLIST_DEFINITIONS: readonly WatchlistDefinition[] = [
  {
    kind: 'agency',
    slug: 'cms',
    title: 'CMS Regulatory Watchlist',
    shortLabel: 'CMS',
    description:
      'Live docket tracker for Centers for Medicare & Medicaid Services pending OIRA reviews, open public comment periods, and recent Federal Register rules and corrections.',
    agencyCodes: ['CMS'],
    searchTerms: ['CMS', 'Medicare'],
    relatedDashboardId: 'medicare-medicaid-drugs',
  },
  {
    kind: 'agency',
    slug: 'epa',
    title: 'EPA Regulatory Watchlist',
    shortLabel: 'EPA',
    description:
      'Track Environmental Protection Agency rules pending at OIRA, open Regulations.gov comment periods closing soonest, and recent rules and corrections.',
    agencyCodes: ['EPA'],
    searchTerms: ['EPA', 'Environmental Protection Agency'],
    relatedDashboardId: 'federal-rulemaking',
  },
  {
    kind: 'agency',
    slug: 'usda',
    title: 'USDA Regulatory Watchlist',
    shortLabel: 'USDA',
    description:
      'Track U.S. Department of Agriculture rulemakings pending review at OIRA, open comment periods, and published rules across food, nutrition, and farm programs.',
    agencyCodes: ['USDA', 'FNS', 'AMS', 'FSIS', 'FSA', 'NRCS', 'RD'],
    searchTerms: ['USDA', 'Department of Agriculture'],
    relatedDashboardId: 'farm-subsidies-food-access',
  },
  {
    kind: 'sector',
    slug: 'financial-regulation',
    title: 'Financial Regulation Watchlist',
    shortLabel: 'Financial Regulation',
    description:
      'Cross-agency tracker covering bank, securities, and consumer-finance rules across OCC, FDIC, Federal Reserve, CFPB, SEC, CFTC, and Treasury.',
    agencyCodes: ['OCC', 'FDIC', 'FRS', 'CFPB', 'SEC', 'CFTC', 'TREAS', 'IRS', 'FINCEN'],
    searchTerms: ['OCC', 'FDIC', 'CFPB', 'SEC'],
    relatedDashboardId: 'federal-rulemaking',
  },
];

export function findWatchlist(kind: 'agency' | 'sector', slug: string): WatchlistDefinition | undefined {
  const norm = slug.trim().toLowerCase();
  return WATCHLIST_DEFINITIONS.find((item) => item.kind === kind && item.slug === norm);
}
