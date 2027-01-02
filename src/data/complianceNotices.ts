import { RELATIONSHIP_GROUPS } from './connectionGroups.ts';
import type { KeyStat } from '../types/visualizations.ts';

export type StatutoryNoticeKind =
  | 'oge_stock_act'
  | 'fec_campaign_finance'
  | 'lda_accounting';

export interface StatutoryNoticeCopy {
  kind: StatutoryNoticeKind;
  heading: string;
  citation: string;
  body: string;
  officialHref?: string;
  officialLabel?: string;
}

/**
 * Single source of truth for Gift-Rule / Zero-Login public-access copy
 * (House Rule XXV, Senate Rule XXXV, and 5 CFR 2635.203).
 * Consumed by AboutView (c1-shell) and compliance panels.
 */
export const PUBLIC_ACCESS_GUARANTEE = {
  heading: 'Free and public on equal terms',
  citation: 'House Rule XXV · Senate Rule XXXV · 5 CFR 2635.203',
  body: 'This site is 100% free and open to the public on identical terms. There is no login, no account, no paywall, no special trial for government offices, and no document or draft upload feature.',
} as const;

/**
 * Option A code-verified privacy guarantee (telemetry omits search query text
 * in src/utils/telemetry.ts and deploy/events/worker.js).
 */
export const ZERO_SEARCH_LOGGING_GUARANTEE = {
  heading: 'Zero search query logging',
  body: 'We do not log, store, or transmit what you type in search. There are no user accounts, no tracking cookies, and no IP-linked search histories. Only anonymous aggregate reliability metrics (event counts, status codes, latency, and which data index answered) are recorded so broken pages can be fixed.',
} as const;

/**
 * House Rule XXIII / Senate Ethics Official-vs.-Campaign Firewall copy
 * for Member of Congress profiles.
 */
export const MEMBER_CAMPAIGN_FIREWALL = {
  officialTabLabel: 'Official Congressional Record',
  campaignTabLabel: 'Campaign & Political Filings (FEC — Separate from Official Congressional Record)',
  campaignTabShortLabel: 'Campaign & Political Filings (FEC)',
  bannerHeading: 'Separate from the Official Congressional Record',
  bannerBody:
    'These Federal Election Commission (FEC) campaign, committee, and political filings are shown only because you opened this separate tab. They are not official congressional records, are not maintained by the House or Senate, and are segregated to support House Rule XXIII and Senate Ethics separation.',
} as const;

export const STATUTORY_NOTICES: Readonly<Record<StatutoryNoticeKind, StatutoryNoticeCopy>> = {
  oge_stock_act: {
    kind: 'oge_stock_act',
    heading: 'Legal use restriction for financial disclosures',
    citation: '5 U.S.C. § 13107(c)',
    body: 'Under federal ethics law (5 U.S.C. § 13107(c), covering OGE and STOCK Act public financial disclosures), it is unlawful to obtain or use these reports for any unlawful purpose, any commercial purpose (other than by news and communications media for dissemination to the general public), determining or establishing a credit rating, or soliciting money for any political, charitable, or other purpose.',
    officialHref: 'https://www.law.cornell.edu/uscode/text/5/13107',
    officialLabel: 'Read 5 U.S.C. § 13107(c)',
  },
  fec_campaign_finance: {
    kind: 'fec_campaign_finance',
    heading: 'FEC use restriction and memo-item exclusion',
    citation: '52 U.S.C. § 30111(a)(4) · MEMO_CD=‘X’',
    body: 'Contributor information copied from Federal Election Commission reports may not be sold or used by any person for the purpose of soliciting contributions or for commercial purposes (52 U.S.C. § 30111(a)(4)). Totals exclude memo entries (MEMO_CD=‘X’) where earmarked or pass-through amounts would otherwise be counted twice.',
    officialHref: 'https://www.law.cornell.edu/uscode/text/52/30111',
    officialLabel: 'Read 52 U.S.C. § 30111(a)(4)',
  },
  lda_accounting: {
    kind: 'lda_accounting',
    heading: 'Lobbying accounting methods: Method A vs. B/C',
    citation: 'Senate LDA, 2 U.S.C. § 1604',
    body: 'Clients filing Lobbying Disclosure Act (LDA) reports may choose Method A (federal LDA definitions) or Methods B and C (Internal Revenue Code definitions, which can include state, local, and grassroots lobbying expenses). Amounts over $5,000 are rounded to the nearest $10,000. Do not add client in-house expenses to outside firm income: client totals can include fees paid to those firms.',
    officialHref: 'https://lda.senate.gov/system/public/',
    officialLabel: 'Senate LDA public database',
  },
};

const OGE_STOCK_TABLES: ReadonlySet<string> = new Set([
  'house_disclosure_transactions',
  'house_disclosure_reports',
  'house_disclosure_filings',
  'senate_disclosure_transactions',
  'senate_disclosure_reports',
  'executive_disclosure_transactions',
  'executive_disclosure_filings',
  'court_financial_disclosures',
  'court_financial_disclosure_gifts',
  'court_financial_disclosure_reimbursements',
]);

const FEC_TABLES: ReadonlySet<string> = new Set([
  'fec_financial_profiles',
  'fec_committees',
  'fec_candidate_history',
  'fec_independent_expenditures',
  'fec_outside_spending_spenders',
  'fec_reported_financial_summaries',
]);

const LDA_TABLES: ReadonlySet<string> = new Set([
  'lobbying_issue_financial_observations',
  'lobbying_filings',
  'lobbying_activities',
  'lobbying_foreign_entities',
  'lobbying_conviction_disclosures',
]);

/** Maps a source table name to its required statutory or accounting disclosure, if any. */
export function statutoryNoticeForTable(sourceTable?: string): StatutoryNoticeKind | undefined {
  const key = (sourceTable ?? '').trim().toLowerCase();
  if (!key) return undefined;
  if (OGE_STOCK_TABLES.has(key)) return 'oge_stock_act';
  if (FEC_TABLES.has(key)) return 'fec_campaign_finance';
  if (LDA_TABLES.has(key)) return 'lda_accounting';
  return undefined;
}

/** Relationship types belonging to the FEC/campaign group, derived from connectionGroups.ts. */
export const CAMPAIGN_RELATIONSHIP_TYPES: ReadonlySet<string> = new Set(
  RELATIONSHIP_GROUPS.find((g) => g.id === 'campaigns')?.types ?? []
);

export function isCampaignRelationship(relType: string): boolean {
  return CAMPAIGN_RELATIONSHIP_TYPES.has(relType.trim().toLowerCase());
}

export function isCampaignTable(sourceTable?: string, tableId?: string): boolean {
  if ((tableId ?? '').trim().toLowerCase() === 'member-campaign-money') return true;
  const key = (sourceTable ?? '').trim().toLowerCase();
  return key.startsWith('fec_') && key !== 'fec_election_results';
}

export function isCampaignStat(stat: Pick<KeyStat, 'label' | 'targetSectionId' | 'stafferNote'>): boolean {
  if (stat.targetSectionId === 'member-campaign-money') return true;
  if (/^campaign money raised$/i.test(stat.label.trim())) return true;
  return /\bfec_financial_profiles\b|\bfec_candidate_history\b/i.test(stat.stafferNote ?? '');
}
