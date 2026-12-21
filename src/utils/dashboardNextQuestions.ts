import type { NextQuestionLink } from '../types/entities.ts';
import { getDashboardCatalogEntry } from '../data/dashboardCatalog.ts';

/**
 * Curated, plain-language next questions for each of the 26 canonical dashboards (V2 / CL-IA-1 Rule 0.3).
 * Written as real reader questions instead of "What does <dashboard title> show?" templates.
 */
const DASHBOARD_NEXT_QUESTIONS: Record<string, NextQuestionLink[]> = {
  'federal-budget': [
    {
      question: 'Which companies and landlords receive federal contracts and leases?',
      href: '#/dashboard/awards-and-leases',
      hint: 'Browse USAspending awards, SAM.gov exclusions, and GSA leased offices.',
    },
    {
      question: 'What are congressional offices spending from their allowances?',
      href: '#/dashboard/house-office-spending',
      hint: 'Compare House and Senate office disbursements and committee reports.',
    },
    {
      question: 'How many bills touch economics and public finance this Congress?',
      href: '#/topic/economics-and-public-finance',
      hint: 'Open the CRS policy area page for Economics and Public Finance.',
    },
  ],
  'awards-and-leases': [
    {
      question: 'How much is the federal government projecting to spend and borrow?',
      href: '#/dashboard/federal-budget',
      hint: 'Review CBO cost estimates and historical budget totals since 1962.',
    },
    {
      question: 'Which federal agencies are facing open GAO audit recommendations?',
      href: '#/dashboard/gao-recommendations',
      hint: 'Inspect open and priority GAO recommendations across agencies.',
    },
    {
      question: 'Who owns the companies receiving federal contracts?',
      href: '#/dashboard/company-ownership-and-boards',
      hint: 'Trace parent companies, subsidiaries, and board interlocks.',
    },
  ],
  'house-office-spending': [
    {
      question: 'Which hearings and witness appearances did committees hold?',
      href: '#/dashboard/hearings-and-witnesses',
      hint: 'Explore committee transcripts and matched lobbyist witnesses.',
    },
    {
      question: 'How does office spending fit into the wider federal budget?',
      href: '#/dashboard/federal-budget',
      hint: 'Compare CBO estimates and historical revenues and outlays.',
    },
    {
      question: 'Which bills are moving through Congress this session?',
      href: '#/topics',
      hint: 'Browse all 32 official CRS policy areas.',
    },
  ],
  'lobbying-and-outside-spending': [
    {
      question: 'Which campaign committees and 527 groups spend alongside lobbyists?',
      href: '#/dashboard/campaign-committees-and-groups',
      hint: 'Browse FEC committees, joint fundraisers, and IRS Section 527 groups.',
    },
    {
      question: 'Which foreign principals registered agents in the United States?',
      href: '#/dashboard/foreign-agent-registrations',
      hint: 'Search DOJ FARA registrations and Senate LDA foreign entities.',
    },
    {
      question: 'Which former federal officials now appear in lobbying records?',
      href: '#/dashboard/former-officials-and-data-flags',
      hint: 'Review disclosed former officials and registry discrepancies.',
    },
  ],
  'campaign-committees-and-groups': [
    {
      question: 'Who is lobbying Congress and spending on outside election ads?',
      href: '#/dashboard/lobbying-and-outside-spending',
      hint: 'Compare Senate lobbying totals, outside spenders, and FEC legal matters.',
    },
    {
      question: 'Which parent companies sponsor connected corporate PACs?',
      href: '#/dashboard/company-ownership-and-boards',
      hint: 'Trace corporate hierarchies, board directors, and connected PACs.',
    },
    {
      question: 'How do advocacy groups score lawmakers on recorded votes?',
      href: '#/dashboard/scorecards-and-votes',
      hint: 'Compare scorecard ratings alongside congressional voting records.',
    },
  ],
  'foreign-agent-registrations': [
    {
      question: 'Who is spending the most on domestic lobbying and outside ads?',
      href: '#/dashboard/lobbying-and-outside-spending',
      hint: 'Search Senate LDA issue filings, FEC spenders, and legal matters.',
    },
    {
      question: 'Which former federal officials appear in lobbying filings?',
      href: '#/dashboard/former-officials-and-data-flags',
      hint: 'Check government-to-private moves and source disagreements.',
    },
    {
      question: 'Which bills focus on international affairs this Congress?',
      href: '#/topic/international-affairs',
      hint: 'Open the CRS policy area page for International Affairs.',
    },
  ],
  'company-ownership-and-boards': [
    {
      question: 'Which SEC filings and financial facts do public companies report?',
      href: '#/dashboard/sec-corporate-reports',
      hint: 'Search structured SEC corporate filings and reported XBRL facts.',
    },
    {
      question: 'Which companies appear in the 2022 bankruptcy docket snapshot?',
      href: '#/dashboard/bankruptcy-filings',
      hint: 'Explore named federal bankruptcy court dockets.',
    },
    {
      question: 'Which PACs and political groups connect to major employers?',
      href: '#/dashboard/campaign-committees-and-groups',
      hint: 'Compare FEC committees and IRS Section 527 filings.',
    },
  ],
  'sec-corporate-reports': [
    {
      question: 'Who owns 10% or more of public companies and sits on their boards?',
      href: '#/dashboard/company-ownership-and-boards',
      hint: 'Trace parent-subsidiary trees, directors, and connected PACs.',
    },
    {
      question: 'Which federal bankruptcy dockets appear in the 2022 snapshot?',
      href: '#/dashboard/bankruptcy-filings',
      hint: 'Browse CourtListener named bankruptcy filings by court and debtor.',
    },
    {
      question: 'What stock trades do lawmakers and executive officials report?',
      href: '#/dashboard/official-financial-disclosures',
      hint: 'Search Senate, House, executive, and judicial disclosures.',
    },
  ],
  'bankruptcy-filings': [
    {
      question: 'Which SEC reports and financial facts cover public issuers?',
      href: '#/dashboard/sec-corporate-reports',
      hint: 'Inspect SEC filings and reported balance-sheet values separately.',
    },
    {
      question: 'How do parent companies and subsidiaries connect in public records?',
      href: '#/dashboard/company-ownership-and-boards',
      hint: 'Explore corporate trees, board seats, and 10% owners.',
    },
    {
      question: 'How are corporate identifiers matched across federal registries?',
      href: '#/dashboard/identifier-verification',
      hint: 'Inspect entity renames, merges, and crosswalk checks.',
    },
  ],
  'official-financial-disclosures': [
    {
      question: 'Which former federal officials appear in lobbying disclosures?',
      href: '#/dashboard/former-officials-and-data-flags',
      hint: 'Review disclosed former officials and registry conflict flags.',
    },
    {
      question: 'How do lawmakers vote and score with advocacy groups?',
      href: '#/dashboard/scorecards-and-votes',
      hint: 'Compare recorded votes alongside outside group ratings.',
    },
    {
      question: 'Which Supreme Court rulings shape federal ethics and law?',
      href: '#/dashboard/supreme-court-cases',
      hint: 'Browse Supreme Court decisions, vote splits, and eras.',
    },
  ],
  'former-officials-and-data-flags': [
    {
      question: 'Which hearings featured witnesses matched to lobbying records?',
      href: '#/dashboard/hearings-and-witnesses',
      hint: 'Search committee hearing transcripts and witness appearances.',
    },
    {
      question: 'What financial disclosures do officials file across all three branches?',
      href: '#/dashboard/official-financial-disclosures',
      hint: 'Compare Senate, House, OGE, and judicial travel and gift filings.',
    },
    {
      question: 'How are organization names and IDs verified across datasets?',
      href: '#/dashboard/identifier-verification',
      hint: 'Inspect crosswalk matching events and identifier changes.',
    },
  ],
  'hearings-and-witnesses': [
    {
      question: 'Which bills changed most between introduced and final versions?',
      href: '#/dashboard/bill-version-changes',
      hint: 'Compare side-by-side section edits across congressional bills.',
    },
    {
      question: 'Which former officials appear in lobbying and registry conflict flags?',
      href: '#/dashboard/former-officials-and-data-flags',
      hint: 'Review disclosed former federal officials and disagreements.',
    },
    {
      question: 'How much do congressional committees and offices spend?',
      href: '#/dashboard/house-office-spending',
      hint: 'Browse House committee activity reports and disbursements.',
    },
  ],
  'scorecards-and-votes': [
    {
      question: 'Which bills changed text between versions in recent Congresses?',
      href: '#/dashboard/bill-version-changes',
      hint: 'Explore bill diffs and CRS policy subjects.',
    },
    {
      question: 'Which groups lobby Congress and fund outside election ads?',
      href: '#/dashboard/lobbying-and-outside-spending',
      hint: 'Compare lobbying issue totals with FEC outside spenders.',
    },
    {
      question: 'Which policy areas see the most legislation this Congress?',
      href: '#/topics',
      hint: 'Browse all 32 official CRS policy areas.',
    },
  ],
  'bill-version-changes': [
    {
      question: 'Which bills turned into major named laws in the U.S. Code?',
      href: '#/dashboard/popular-acts-and-us-code',
      hint: 'Trace Popular Acts, Public Laws, and U.S. Code titles.',
    },
    {
      question: 'Which White House statements responded to bills moving in Congress?',
      href: '#/dashboard/executive-orders-and-statements',
      hint: 'Search executive orders and Statements of Administration Policy.',
    },
    {
      question: 'Which policy areas drive the most bills right now?',
      href: '#/topics',
      hint: 'Compare bill volume across all 32 CRS policy areas.',
    },
  ],
  'popular-acts-and-us-code': [
    {
      question: 'Which bills are changing text before becoming law?',
      href: '#/dashboard/bill-version-changes',
      hint: 'Compare additions and removals across bill versions.',
    },
    {
      question: 'Which agency regulations are being challenged in federal court?',
      href: '#/dashboard/agency-court-challenges',
      hint: 'Explore administrative-law dockets and CFR citations.',
    },
    {
      question: 'How are federal agencies reorganized over time?',
      href: '#/dashboard/agency-history',
      hint: 'Trace agency splits, mergers, and renames.',
    },
  ],
  'executive-orders-and-statements': [
    {
      question: 'Which federal rules are currently under White House review?',
      href: '#/dashboard/federal-rulemaking',
      hint: 'Search OIRA regulatory reviews and stakeholder meetings.',
    },
    {
      question: 'Which agency rules face administrative challenges in court?',
      href: '#/dashboard/agency-court-challenges',
      hint: 'Browse federal court dockets challenging agency actions.',
    },
    {
      question: 'Which bills in Congress drew White House statements?',
      href: '#/dashboard/bill-version-changes',
      hint: 'Compare text changes across federal legislation.',
    },
  ],
  'federal-rulemaking': [
    {
      question: 'Which agency regulations are facing court challenges?',
      href: '#/dashboard/agency-court-challenges',
      hint: 'Review administrative-law dockets and challenged CFR parts.',
    },
    {
      question: 'Which executive orders direct federal agencies to act?',
      href: '#/dashboard/executive-orders-and-statements',
      hint: 'Search presidential orders and White House bill statements.',
    },
    {
      question: 'Which open GAO recommendations remain unaddressed by agencies?',
      href: '#/dashboard/gao-recommendations',
      hint: 'Explore open and priority GAO audit recommendations.',
    },
  ],
  'fcc-filings': [
    {
      question: 'What other federal agencies have rules under regulatory review?',
      href: '#/dashboard/federal-rulemaking',
      hint: 'Compare active OIRA reviews and outside meetings.',
    },
    {
      question: 'Which federal agencies have open GAO audit recommendations?',
      href: '#/dashboard/gao-recommendations',
      hint: 'Inspect GAO oversight findings across federal agencies.',
    },
    {
      question: 'Which bills cover science, technology, and communications?',
      href: '#/topic/science-technology-communications',
      hint: 'Open the CRS policy area page for Science, Technology, Communications.',
    },
  ],
  'gao-recommendations': [
    {
      question: 'Which federal rules are currently under regulatory review?',
      href: '#/dashboard/federal-rulemaking',
      hint: 'Search OIRA reviews and stakeholder meeting logs.',
    },
    {
      question: 'How have federal agencies been merged, split, or renamed?',
      href: '#/dashboard/agency-history',
      hint: 'Explore federal agency lineage events over time.',
    },
    {
      question: 'Where are federal contracts, awards, and leased offices concentrated?',
      href: '#/dashboard/awards-and-leases',
      hint: 'Review USAspending awards, SAM exclusions, and GSA leases.',
    },
  ],
  'medicare-medicaid-drugs': [
    {
      question: 'Which clinicians receive reported payments from pharma and device firms?',
      href: '#/dashboard/clinician-industry-payments',
      hint: 'Search Medicare providers and CMS Open Payments summaries.',
    },
    {
      question: 'How many health bills are moving through Congress right now?',
      href: '#/topic/health',
      hint: 'Open the CRS policy area page for Health.',
    },
    {
      question: 'Which companies sit behind major drug and hospital networks?',
      href: '#/dashboard/company-ownership-and-boards',
      hint: 'Trace parent companies, subsidiaries, and board ties.',
    },
  ],
  'clinician-industry-payments': [
    {
      question: 'Which drugs account for the highest Medicare and Medicaid spending?',
      href: '#/dashboard/medicare-medicaid-drugs',
      hint: 'Compare Part D, Part B, Medicaid drugs, and hospital cost reports.',
    },
    {
      question: 'What health bills and committees are active this Congress?',
      href: '#/topic/health',
      hint: 'Open the CRS policy area page for Health.',
    },
    {
      question: 'How are health organizations and providers matched across IDs?',
      href: '#/dashboard/identifier-verification',
      hint: 'Check entity crosswalk matching and lifecycle events.',
    },
  ],
  'agency-history': [
    {
      question: 'Which active rules are federal agencies writing right now?',
      href: '#/dashboard/federal-rulemaking',
      hint: 'Explore OIRA reviews and stakeholder meetings.',
    },
    {
      question: 'Which GAO audit recommendations remain open across agencies?',
      href: '#/dashboard/gao-recommendations',
      hint: 'Review priority and open oversight recommendations.',
    },
    {
      question: 'Which laws created or reshaped federal departments?',
      href: '#/dashboard/popular-acts-and-us-code',
      hint: 'Search Popular Acts and U.S. Code citations.',
    },
  ],
  'supreme-court-cases': [
    {
      question: 'Which federal agency regulations face challenges in court?',
      href: '#/dashboard/agency-court-challenges',
      hint: 'Inspect administrative-law dockets and CFR citations.',
    },
    {
      question: 'What travel reimbursements and gifts do federal judges report?',
      href: '#/dashboard/official-financial-disclosures',
      hint: 'Search judicial, congressional, and executive disclosures.',
    },
    {
      question: 'Which major federal laws underpin landmark court rulings?',
      href: '#/dashboard/popular-acts-and-us-code',
      hint: 'Explore Popular Acts and U.S. Code citations.',
    },
  ],
  'agency-court-challenges': [
    {
      question: 'How has the Supreme Court voted on regulatory authority cases?',
      href: '#/dashboard/supreme-court-cases',
      hint: 'Search Supreme Court decisions, vote splits, and eras.',
    },
    {
      question: 'Which federal rules are currently under White House review?',
      href: '#/dashboard/federal-rulemaking',
      hint: 'Compare OIRA reviews and stakeholder meeting logs.',
    },
    {
      question: 'Which federal agencies are writing or defending challenged rules?',
      href: '#/dashboard/agency-history',
      hint: 'Trace agency structures, renames, and reorganizations.',
    },
  ],
  'policy-topic-vocabularies': [
    {
      question: 'Which policy areas have the most bills in Congress?',
      href: '#/topics',
      hint: 'Browse all 32 official CRS policy areas with trend charts.',
    },
    {
      question: 'How are organization names and IDs verified across registries?',
      href: '#/dashboard/identifier-verification',
      hint: 'Inspect entity matching and identifier lifecycle events.',
    },
    {
      question: 'Which named federal laws map to the U.S. Code?',
      href: '#/dashboard/popular-acts-and-us-code',
      hint: 'Browse Popular Acts, Public Laws, and U.S. Code titles.',
    },
  ],
  'identifier-verification': [
    {
      question: 'Which official vocabularies classify federal policy topics?',
      href: '#/dashboard/policy-topic-vocabularies',
      hint: 'Explore all 30 federal subject schemes and 34,543 concepts.',
    },
    {
      question: 'Where do public registries disagree on former-official records?',
      href: '#/dashboard/former-officials-and-data-flags',
      hint: 'Inspect source disagreement flags and revolving-door links.',
    },
    {
      question: 'How do companies link across parent trees and PAC filings?',
      href: '#/dashboard/company-ownership-and-boards',
      hint: 'Browse corporate hierarchies, owners, and board seats.',
    },
  ],
};

export function getDashboardNextQuestions(slug: string): NextQuestionLink[] {
  const curated = DASHBOARD_NEXT_QUESTIONS[slug];
  if (curated && curated.length >= 2) {
    return curated.slice(0, 3);
  }
  const entry = getDashboardCatalogEntry(slug);
  const fallback: NextQuestionLink[] = [];
  for (const relatedSlug of entry?.relatedSlugs ?? []) {
    const rel = getDashboardCatalogEntry(relatedSlug);
    if (!rel) continue;
    fallback.push({
      question: `How does ${rel.title.toLowerCase()} compare with this dataset?`,
      href: `#/dashboard/${encodeURIComponent(rel.slug)}`,
      hint: rel.cardSummary,
    });
    if (fallback.length >= 2) break;
  }
  fallback.push({
    question: 'Which policy areas have the most bills this Congress?',
    href: '#/topics',
    hint: 'Browse all 32 official CRS policy areas.',
  });
  return fallback.slice(0, 3);
}
