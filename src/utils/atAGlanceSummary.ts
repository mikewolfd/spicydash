import { resolveDashboardLegacyId } from '../data/dashboardCatalog.ts';
import type { KeyStat } from '../types/visualizations.ts';
import { formatBillIdForProse } from './civicPrimitives.ts';
import {
  findCompleteStat,
  formatCountNoun,
  formatSummaryDate,
  isUsableValue,
  joinList,
} from './summaryText.ts';

const PRESERVE_PROPER_TOKENS = new Set([
  'OIRA', 'GAO', 'FARA', 'FEC', 'SEC', 'CMS', 'EPA', 'IRS', 'FDA', 'HHS',
  'GSA', 'CBO', 'CRS', 'DOE', 'DOJ', 'DOD', 'DHS', 'OMB', 'NRC', 'FCC',
  'OGE', 'ADR', 'APA', 'CFR', 'CIK', 'EIN', 'NPI', 'CCN', 'RIN', 'ACS',
  'SCDB', 'SCOTUS', 'PAC', 'PACs', 'LDA', 'EO', 'FY', 'U.S.', 'U.S.C.', 'USA',
  'SAM', 'SAP', 'SAPs', 'ECFS', 'EDGAR', 'HCRIS', 'LCV', 'NIH', 'PFAS',
  'Medicare', 'Medicaid', 'Congress', 'Senate', 'House', 'Supreme', 'Court',
  'Census', 'American', 'Community', 'Survey', 'Code', 'Form', 'Federal',
  'Register', 'White', 'Treasury',
]);

/**
 * Formats a section heading into a verb-first button label while keeping
 * acronyms and proper nouns capitalized (CL-UX-1 N4).
 */
export function formatActionHeadingLabel(prefix: string, heading: string): string {
  const words = heading.trim().split(/\s+/);
  const formatted = words
    .map((word, idx) => {
      const inner = word.replace(/^[("'“]+|[)"'”.,;:]+$/g, '');
      const noDot = inner.replace(/\.+$/g, '');
      const prev = idx > 0 ? words[idx - 1].toLowerCase() : '';
      const next = idx + 1 < words.length ? words[idx + 1] : '';
      if (
        PRESERVE_PROPER_TOKENS.has(word) ||
        PRESERVE_PROPER_TOKENS.has(inner) ||
        PRESERVE_PROPER_TOKENS.has(noDot) ||
        /^[A-Z]{2,6}s?$/.test(noDot) ||
        /^(?:[A-Z]\.){1,4}[A-Z]?$/.test(inner) ||
        /^(?:[A-Z]\.){2,4}$/.test(word.replace(/^[("'“]+|[)"'”,;:]+$/g, '')) ||
        (inner === 'Part' && /^[A-D]$/.test(next)) ||
        (prev === 'part' && /^[A-D]$/.test(inner))
      ) {
        return word;
      }
      return word.toLowerCase();
    })
    .join(' ');
  return `${prefix} ${formatted}`.trim();
}

function findStatAny(stats: KeyStat[], labelPattern: RegExp): string | null {
  const match = stats.find((s) => labelPattern.test(s.label));
  if (!match) return null;
  const val = String(match.value ?? '').trim();
  return isUsableValue(val) ? val : null;
}

function catalogDateClause(updatedDate?: string | null): string {
  const formatted = formatSummaryDate(updatedDate);
  return formatted ? ` (catalog updated ${formatted})` : '';
}

interface DashboardSummaryArgs {
  id?: string;
  title: string;
  stats: KeyStat[];
  updatedDate?: string | null;
  fallbackSummary?: string;
}

type DashboardSummaryBuilder = (args: DashboardSummaryArgs) => string;

const DASHBOARD_SUMMARY_TEMPLATES: Record<string, DashboardSummaryBuilder> = {
  'insight-budget': ({ stats, updatedDate }) => {
    const outlaysStat = stats.find((s) => /outlays/i.test(s.label));
    const debtStat = stats.find((s) => /gross debt/i.test(s.label));
    const outlays = findCompleteStat(stats, /outlays/i);
    const revenue = findCompleteStat(stats, /revenue/i);
    const interest = findCompleteStat(stats, /net interest/i);
    const debt = findCompleteStat(stats, /gross debt/i);
    const fyPrefix = outlaysStat?.periodLabel ? `In ${outlaysStat.periodLabel}, ` : '';
    const debtDateLabel = debtStat?.asOfDate ? formatSummaryDate(debtStat.asOfDate) : null;
    const budgetSentence =
      outlays && revenue
        ? ` ${fyPrefix}federal outlays reached ${outlays} against ${revenue} in revenue${interest ? `, with ${interest} in net interest` : ''}${catalogDateClause(updatedDate)}.`
        : '';
    const debtSentence = debt
      ? ` Separate daily Treasury gross debt stood at ${debt}${debtDateLabel ? ` as of ${debtDateLabel}` : ''}.`
      : '';
    return `Tracks historical federal outlays, revenues, deficits, daily Treasury debt, and published CBO cost estimates.${budgetSentence}${debtSentence}`;
  },
  'insight-money-influence': ({ stats, updatedDate }) => {
    const inHouseStat = stats.find((s) => /in-house expenses/i.test(s.label));
    const inHouse = findCompleteStat(stats, /in-house expenses/i);
    const firm = findCompleteStat(stats, /firm income/i);
    const periodPrefix = inHouseStat?.periodLabel ? `For ${inHouseStat.periodLabel}, ` : '';
    const detail = inHouse && firm
      ? ` ${periodPrefix}filers reported ${inHouse} in in-house lobbying expenses and ${firm} in outside lobbying firm income, shown separately because the two totals overlap${catalogDateClause(updatedDate)}.`
      : '';
    return `Compares quarterly Senate LDA lobbying disclosures with FEC outside spending by election cycle.${detail}`;
  },
  'insight-rulemaking': ({ stats, updatedDate }) => {
    const pending = formatCountNoun(findCompleteStat(stats, /pending oira/i), 'OIRA review');
    const revMed = findCompleteStat(stats, /concluded review median/i)?.replace(/\s+days$/i, '-day');
    const propMed = findCompleteStat(stats, /proposal-to-final median/i)?.replace(/\s+days$/i, '-day');
    const parts = joinList([
      pending ? `${pending} currently pending` : null,
      revMed ? `a ${revMed} median concluded review` : null,
      propMed ? `a ${propMed} median from proposal to final rule` : null,
    ]);
    return `Follows active and concluded White House OIRA regulatory reviews, outside stakeholder meetings, and agency rulemaking timelines.${parts ? ` Loaded records show ${parts}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-healthcare': ({ stats, updatedDate }) => {
    const drugStat = stats.find((s) => /part d \+ medicaid/i.test(s.label));
    const hospStat = stats.find((s) => /hospital cost reports/i.test(s.label));
    const drugs = findCompleteStat(stats, /part d \+ medicaid/i);
    const hospitals = formatCountNoun(findCompleteStat(stats, /hospital cost reports/i), 'hospital cost report');
    const drugPeriod = drugStat?.periodLabel ? ` (${drugStat.periodLabel})` : '';
    const hospPeriod = hospStat?.periodLabel ? ` (${hospStat.periodLabel})` : '';
    const detail = joinList([
      drugs ? `${drugs} across the top 5 Part D and Medicaid drugs${drugPeriod}` : null,
      hospitals ? `${hospitals}${hospPeriod}` : null,
    ]);
    return `Covers CMS Medicare Part D and Medicaid prescription spending before rebates, hospital cost reports, clinician Open Payments, and SAM exclusions.${detail ? ` Loaded records include ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-revolving-door': ({ stats, updatedDate }) => {
    const witnesses = formatCountNoun(findCompleteStat(stats, /witness appearances/i), 'witness appearance');
    const matches = formatCountNoun(findCompleteStat(stats, /accepted match/i), 'accepted lobbyist match', 'accepted lobbyist matches');
    const detail = joinList([witnesses, matches]);
    return `Connects congressional witness appearances to registered Senate LDA lobbyists.${detail ? ` Loaded records include ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-scorecards': ({ stats, updatedDate }) => {
    const pubs = formatCountNoun(findCompleteStat(stats, /scorecard publishers/i), 'scorecard publisher');
    const editions = formatCountNoun(findCompleteStat(stats, /scorecard editions/i), 'edition');
    const rollCalls = formatCountNoun(findCompleteStat(stats, /distinct roll calls/i), 'distinct roll call');
    const detail = joinList([pubs, editions, rollCalls]);
    return `Cross-checks published advocacy group ratings against lawmaker identities and recorded congressional votes.${detail ? ` The archive spans ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-contracting-atlas': ({ stats, updatedDate }) => {
    const awards = formatCountNoun(findStatAny(stats, /distinct awards/i), 'distinct award');
    const obligations = findStatAny(stats, /net obligations/i);
    const leases = formatCountNoun(findCompleteStat(stats, /gsa federal leases/i), 'GSA federal lease');
    const detail = joinList([
      awards ? `${awards}${obligations ? ` totaling ${obligations} in net obligations` : ''} in the loaded USAspending extract (not nationwide spending)` : null,
      leases,
    ]);
    return `Indexes a USAspending federal assistance award extract alongside SAM.gov debarments and GSA leased federal offices.${detail ? ` Loaded records cover ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-agency-lineage': ({ stats, updatedDate }) => {
    const agencies = formatCountNoun(findCompleteStat(stats, /agency records/i), 'agency record');
    const aliases = formatCountNoun(findCompleteStat(stats, /alternate names/i), 'alternate name');
    const reorgs = formatCountNoun(findCompleteStat(stats, /reorganizations/i), 'reorganization');
    const detail = joinList([agencies, aliases, reorgs]);
    return `Traces federal agency histories, former names, identifier bridges, and dated reorganizations.${detail ? ` The registry covers ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-office-spending': ({ stats, updatedDate }) => {
    const entries = formatCountNoun(findCompleteStat(stats, /allowance entries/i), 'allowance entry', 'allowance entries');
    const pages = formatCountNoun(findCompleteStat(stats, /allowance pages/i), 'summary page');
    const reports = formatCountNoun(findCompleteStat(stats, /activity reports/i), 'committee activity report');
    const disclosures = formatCountNoun(findCompleteStat(stats, /house disclosures/i), 'House financial disclosure');
    const detail = joinList([
      entries && pages ? `${entries} across ${pages}` : entries,
      reports,
      disclosures,
    ]);
    return `Compiles U.S. House member representational allowance summaries, committee activity reports, and financial disclosures.${detail ? ` Loaded filings cover ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-foreign-footprint': ({ stats, updatedDate }) => {
    const principals = formatCountNoun(findCompleteStat(stats, /fara principals/i), 'FARA principal');
    const regs = formatCountNoun(findCompleteStat(stats, /fara registrants/i), 'registrant');
    const openRows = formatCountNoun(findCompleteStat(stats, /no termination/i), 'entry with no termination date reported', 'entries with no termination date reported');
    const detail = joinList([principals, regs, openRows]);
    return `Tracks DOJ Foreign Agents Registration Act (FARA) foreign principals and registered U.S. agents by country alongside foreign lobbying ties.${detail ? ` Records span ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-corporate-shadow-footprint': ({ stats, updatedDate }) => {
    const parents = formatCountNoun(findCompleteStat(stats, /ultimate parent/i), 'ultimate parent link');
    const orgs = formatCountNoun(findCompleteStat(stats, /connected organization/i), 'connected organization link');
    const detail = joinList([parents, orgs]);
    return `Maps corporate parent-subsidiary hierarchies alongside company-sponsored political committees.${detail ? ` The linked directory records ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-ownership-interlocks': ({ stats, updatedDate }) => {
    const owners = formatCountNoun(findCompleteStat(stats, /10% owner/i), '10% owner link');
    const directors = formatCountNoun(findCompleteStat(stats, /director links/i), 'board director link');
    const officers = formatCountNoun(findCompleteStat(stats, /officer links/i), 'executive officer link');
    const detail = joinList([owners, directors, officers]);
    return `Surfaces major SEC 10% beneficial owners, corporate board directors, and executive officers across linked public filings.${detail ? ` Loaded relationships include ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-nonprofit-grant-flow': ({ stats, updatedDate }) => {
    const allYears = formatCountNoun(findCompleteStat(stats, /all reporting years/i), 'filing across all reporting years', 'filings across all reporting years');
    const recentReportStat = stats.find((s) => /\breports$/i.test(s.label));
    const recentReports = recentReportStat ? formatCountNoun(findCompleteStat(stats, /\breports$/i.test(recentReportStat.label) ? /\breports$/i : /^$/), 'report') : null;
    const recentPeriod = recentReportStat?.periodLabel ? ` in ${recentReportStat.periodLabel}` : '';
    const orgs = formatCountNoun(findCompleteStat(stats, /organizations/i), 'organization');
    const detail = joinList([
      allYears,
      recentReports && orgs ? `${recentReports}${recentPeriod} from ${orgs}` : recentReports ? `${recentReports}${recentPeriod}` : null,
    ]);
    return `Collects IRS Section 527 political organization registrations, Form 8872 periodic reports, contributions, and expenditures.${detail ? ` The catalog spans ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-jfc-coalitions': ({ stats, updatedDate }) => {
    const principal = formatCountNoun(findCompleteStat(stats, /principal committee/i), 'principal committee');
    const jfc = formatCountNoun(findCompleteStat(stats, /joint fundraising/i), 'joint fundraising committee');
    const leadership = formatCountNoun(findCompleteStat(stats, /leadership pac/i), 'leadership PAC');
    const detail = joinList([principal, jfc, leadership]);
    return `Shows how candidate campaign committees, joint fundraising committees, and lawmaker-sponsored leadership PACs connect in FEC records.${detail ? ` Loaded links cover ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-fec-fara-enforcement': ({ stats, updatedDate }) => {
    const matters = formatCountNoun(findCompleteStat(stats, /fec legal matters/i), 'FEC legal matter');
    const fineStat = stats.find((s) => /final determinations/i.test(s.label));
    const fines = findCompleteStat(stats, /final determinations/i);
    const fineCount = fineStat?.plainNote?.match(/^(\d[\d,]*)\s+administrative fines?/i)?.[1];
    const fineClause = fines
      ? fineCount
        ? `, including ${formatCountNoun(fineCount, 'administrative fine')} with reported determinations totaling ${fines}`
        : `, with ${fines} in reported final determinations`
      : '';
    const filings = formatCountNoun(findCompleteStat(stats, /lobbying filings/i), 'LD-203 lobbying filing');
    const detail = joinList([
      matters ? `${matters}${fineClause}` : null,
      filings,
    ]);
    return `Pairs FEC enforcement legal matters and civil penalties with Senate LDA LD-203 lobbying conviction disclosures.${detail ? ` The archive includes ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-pre-flagged-conflicts': ({ stats, updatedDate }) => {
    const former = formatCountNoun(findCompleteStat(stats, /former official/i), 'former-official link');
    const total = formatCountNoun(findCompleteStat(stats, /^source disagreements/i), 'source disagreement');
    const current = findCompleteStat(stats, /current source disagreements/i);
    const detail = joinList([
      former,
      total ? `${total}${current ? ` (${current} marked current; filing discrepancies, not ethics violations)` : ''}` : null,
    ]);
    return `Separates source-data disagreements between public filings from former federal officials registered in public records.${detail ? ` Loaded records include ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-three-branch-trading': ({ stats, updatedDate }) => {
    const senate = formatCountNoun(findCompleteStat(stats, /senate transactions/i), 'Senate transaction');
    const exec = formatCountNoun(findCompleteStat(stats, /executive transactions/i), 'executive transaction');
    const house = formatCountNoun(findCompleteStat(stats, /house filings/i), 'House filing');
    const judicial = formatCountNoun(findCompleteStat(stats, /judicial gifts/i), 'judicial gift entry', 'judicial gift entries');
    const detail = joinList([senate, exec, house, judicial]);
    return `Compares financial disclosure transactions and filings across the Senate, executive branch, House, and federal judiciary.${detail ? ` Loaded records include ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-judicial-recusal': ({ stats, updatedDate }) => {
    const disclosures = formatCountNoun(findCompleteStat(stats, /judge disclosures/i), 'judge disclosure');
    const travel = formatCountNoun(findCompleteStat(stats, /reimbursement entries/i), 'travel reimbursement entry', 'travel reimbursement entries');
    const gifts = formatCountNoun(findCompleteStat(stats, /reported gifts/i), 'reported gift');
    const detail = joinList([disclosures, travel, gifts]);
    return `Examines federal judges' annual financial disclosures, privately funded travel reimbursements, reported gifts, and court panel assignments.${detail ? ` Records span ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-bill-diffs': ({ stats, updatedDate }) => {
    const diffs = formatCountNoun(findCompleteStat(stats, /version comparisons/i), 'bill version comparison');
    const saps = formatCountNoun(findCompleteStat(stats, /policy statements/i), 'White House policy statement');
    const rawTopBill = findCompleteStat(stats, /most section changes/i);
    const topBill = rawTopBill ? formatBillIdForProse(rawTopBill) : null;
    const latest = formatSummaryDate(findCompleteStat(stats, /latest version date/i));
    const detail = joinList([diffs, saps]);
    return `Compares sequential versions of congressional bills section by section alongside White House policy statements.${detail ? ` Loaded data covers ${detail}${latest ? ` through ${latest}` : ''}${topBill ? `, with ${topBill} having the most section changes` : ''}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-hearing-intelligence': ({ stats, updatedDate }) => {
    const appearances = formatCountNoun(findCompleteStat(stats, /witness appearances/i), 'witness appearance');
    const matches = formatCountNoun(findCompleteStat(stats, /accepted match/i), 'accepted lobbyist match', 'accepted lobbyist matches');
    const lobbyists = formatCountNoun(findCompleteStat(stats, /distinct lda lobbyists/i), 'distinct LDA lobbyist');
    const detail = joinList([appearances, matches, lobbyists]);
    return `Links congressional committee hearing transcripts, witness appearances, and organizational ties to registered Senate LDA lobbyists.${detail ? ` Loaded records include ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-popular-act-churn': ({ stats, updatedDate }) => {
    const entries = formatCountNoun(findCompleteStat(stats, /index entries/i), 'index entry', 'index entries');
    const titles = formatCountNoun(findCompleteStat(stats, /u\.s\.c\. titles/i), 'U.S.C. title');
    const topTitle = findCompleteStat(stats, /most referenced title/i);
    const detail = joinList([entries, titles]);
    return `Maps commonly known federal laws to their U.S. Code titles, sections, Public Laws, and statutory renamings.${detail ? ` The index holds ${detail}${topTitle ? `, most often citing ${topTitle}` : ''}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-exec-leg-friction': ({ stats, updatedDate }) => {
    const orders = formatCountNoun(findCompleteStat(stats, /distinct order numbers/i), 'executive order');
    const saps = formatCountNoun(findCompleteStat(stats, /white house saps/i), 'White House SAP');
    const latest = formatSummaryDate(findCompleteStat(stats, /latest order signed/i));
    const detail = joinList([orders, saps]);
    return `Tracks published presidential executive orders alongside White House Statements of Administration Policy (SAPs) on pending legislation.${detail ? ` Loaded records include ${detail}${latest ? ` (latest order signed ${latest})` : ''}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-loper-bright-risk': ({ stats, updatedDate }) => {
    const cfr = formatCountNoun(findCompleteStat(stats, /cfr section records/i), 'CFR section record');
    const fr = formatCountNoun(findCompleteStat(stats, /federal register citations/i), 'Federal Register citation');
    const dockets = formatCountNoun(findStatAny(stats, /court dockets/i), 'indexed court docket');
    const detail = joinList([cfr, fr, dockets]);
    return `Pairs Code of Federal Regulations (CFR) citation counts with an indexed subset of federal court dockets challenging agency actions under the APA.${detail ? ` Loaded records include ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-telecom-independent': ({ stats, updatedDate }) => {
    const filings = formatCountNoun(findCompleteStat(stats, /fcc filings/i), 'FCC filing');
    const procs = formatCountNoun(findCompleteStat(stats, /proceedings/i), 'proceeding');
    const latest = formatSummaryDate(findCompleteStat(stats, /latest filing/i));
    const detail = joinList([filings, procs]);
    return `Monitors public submissions and docket activity filed with the FCC Electronic Comment Filing System (ECFS).${detail ? ` The archive holds ${detail}${latest ? ` through ${latest}` : ''}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-gao-oversight': ({ stats, updatedDate }) => {
    const open = formatCountNoun(findCompleteStat(stats, /open recommendations/i), 'open recommendation');
    const priority = formatCountNoun(findCompleteStat(stats, /priority open/i), 'priority open item');
    const reports = formatCountNoun(findCompleteStat(stats, /published gao reports/i), 'published GAO report');
    const detail = joinList([open, priority, reports]);
    return `Tracks Government Accountability Office (GAO) audit reports and unresolved agency oversight recommendations.${detail ? ` Loaded records cover ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-provider-integrity': ({ stats, updatedDate }) => {
    const genAmt = findCompleteStat(stats, /^general payments/i);
    const genCount = formatCountNoun(findCompleteStat(stats, /general payment count/i), 'general payment');
    const resAmt = findCompleteStat(stats, /^research payments/i);
    const resCount = formatCountNoun(findCompleteStat(stats, /research payment count/i), 'research payment');
    const detail = joinList([
      genAmt && genCount ? `${genAmt} across ${genCount}` : genAmt,
      resAmt && resCount ? `${resAmt} across ${resCount}` : resAmt,
    ]);
    return `Summarizes pharmaceutical and medical device industry payments to physicians and non-physician clinicians reported in CMS Open Payments.${detail ? ` Loaded filings cover ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-judiciary-precedent': ({ stats, updatedDate }) => {
    const cases = formatCountNoun(findCompleteStat(stats, /scotus decisions/i), 'SCOTUS decision');
    const votes = formatCountNoun(findCompleteStat(stats, /justice votes/i), 'justice vote');
    const altered = formatCountNoun(findCompleteStat(stats, /altered precedent/i), 'precedent-altering ruling');
    const detail = joinList([cases, votes, altered]);
    return `Tracks Supreme Court decisions, individual justice votes, and rulings that altered earlier precedent alongside indexed court dockets.${detail ? ` The archive spans ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-corporate-distress': ({ stats, updatedDate }) => {
    const dockets = formatCountNoun(findCompleteStat(stats, /bankruptcy dockets/i), 'archived bankruptcy docket');
    const snap = formatSummaryDate(findCompleteStat(stats, /snapshot date/i));
    const sec = formatCountNoun(findCompleteStat(stats, /sec filings/i), 'SEC filing');
    const detail = joinList([
      dockets ? `${dockets}${snap ? ` from the ${snap} archive snapshot` : ''}` : null,
      sec,
    ]);
    return `Combines a historical federal bankruptcy docket archive with live SEC corporate issuer filings and financial facts.${detail ? ` Loaded records include ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-topic-atlas': ({ stats, updatedDate }) => {
    const vocabs = formatCountNoun(findCompleteStat(stats, /vocabularies/i), 'federal vocabulary', 'federal vocabularies');
    const entries = formatCountNoun(findCompleteStat(stats, /source entries/i), 'source entry', 'source entries');
    const rels = formatCountNoun(findCompleteStat(stats, /relationships/i), 'cross-scheme relationship');
    const detail = joinList([vocabs, entries, rels]);
    return `Cross-references official federal subject and policy classification vocabularies used across Congress and executive agencies.${detail ? ` The catalog connects ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-catalog-integrity': ({ stats, updatedDate }) => {
    const archives = formatCountNoun(findCompleteStat(stats, /connected public archives/i), 'connected public archive');
    const datasets = formatCountNoun(findCompleteStat(stats, /indexed public datasets/i), 'indexed dataset');
    const changes = formatCountNoun(findCompleteStat(stats, /recorded status changes/i), 'recorded status change');
    const detail = joinList([archives, datasets, changes]);
    return `Audits record matching, organization name changes, splits, mergers, and identifier verification across connected federal archives.${detail ? ` This release spans ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'sec-corporate-reports': ({ stats, updatedDate }) => {
    const sec = formatCountNoun(findCompleteStat(stats, /sec filings/i), 'SEC filing');
    const facts = formatCountNoun(findCompleteStat(stats, /sec financial facts/i), 'reported financial fact');
    const detail = joinList([sec, facts]);
    return `Tracks public-company SEC EDGAR filings and structured XBRL financial facts separately from federal bankruptcy dockets.${detail ? ` Loaded records cover ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'bankruptcy-filings': ({ stats, updatedDate }) => {
    const dockets = formatCountNoun(findCompleteStat(stats, /bankruptcy dockets/i), 'archived bankruptcy docket');
    const snap = formatSummaryDate(findCompleteStat(stats, /snapshot date/i));
    return `Searches named federal bankruptcy court dockets from the historical CourtListener archive snapshot separately from live SEC corporate filings.${dockets ? ` Loaded records cover ${dockets}${snap ? ` from the ${snap} snapshot` : ''}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'lobbying-and-outside-spending': ({ stats, updatedDate }) => {
    const inHouse = findCompleteStat(stats, /in-house expenses/i);
    const firm = findCompleteStat(stats, /firm income/i);
    const matters = formatCountNoun(findCompleteStat(stats, /fec legal matters/i), 'FEC legal matter');
    const detail = joinList([
      inHouse && firm ? `${inHouse} in in-house lobbying expenses and ${firm} in outside firm income` : null,
      matters,
    ]);
    return `Combines quarterly Senate LDA lobbying filings, FEC outside spending, FEC legal matters, and LD-203 conviction disclosures.${detail ? ` Loaded records include ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'campaign-committees-and-groups': ({ stats, updatedDate }) => {
    const principal = formatCountNoun(findCompleteStat(stats, /principal committee/i), 'principal committee');
    const jfc = formatCountNoun(findCompleteStat(stats, /joint fundraising/i), 'joint fundraising committee');
    const orgs = formatCountNoun(findCompleteStat(stats, /organizations/i), 'IRS 527 organization');
    const detail = joinList([principal, jfc, orgs]);
    return `Combines FEC campaign committees, joint fundraising coalitions, and IRS Section 527 political organizations with Schedule A and B reports.${detail ? ` Loaded records cover ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'company-ownership-and-boards': ({ stats, updatedDate }) => {
    const parents = formatCountNoun(findCompleteStat(stats, /ultimate parent/i), 'ultimate parent link');
    const owners = formatCountNoun(findCompleteStat(stats, /10% owner/i), '10% owner link');
    const directors = formatCountNoun(findCompleteStat(stats, /director links/i), 'board director link');
    const detail = joinList([parents, owners, directors]);
    return `Maps corporate parent-subsidiary trees, connected PACs, SEC 10% beneficial owners, and shared board directors.${detail ? ` Loaded links include ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'official-financial-disclosures': ({ stats, updatedDate }) => {
    const senate = formatCountNoun(findCompleteStat(stats, /senate transactions/i), 'Senate transaction');
    const exec = formatCountNoun(findCompleteStat(stats, /executive transactions/i), 'executive transaction');
    const travel = formatCountNoun(findCompleteStat(stats, /reimbursement entries/i), 'judicial travel reimbursement');
    const gifts = formatCountNoun(findCompleteStat(stats, /reported gifts/i), 'judicial gift');
    const detail = joinList([senate, exec, travel, gifts]);
    return `Unifies official financial disclosures across all three branches: Congress STOCK Act trades, executive Form 278-T filings, and judicial travel and gifts.${detail ? ` Loaded records include ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'former-officials-and-data-flags': ({ stats, updatedDate }) => {
    const former = formatCountNoun(findCompleteStat(stats, /former official/i), 'former-official link');
    const total = formatCountNoun(findCompleteStat(stats, /^source disagreements/i), 'source disagreement');
    const detail = joinList([former, total ? `${total} (filing discrepancies, not ethics violations)` : null]);
    return `Tracks former federal officials disclosed in lobbying filings alongside source-data discrepancy flags kept cleanly separated.${detail ? ` Loaded records include ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'hearings-and-witnesses': ({ stats, updatedDate }) => {
    const witnesses = formatCountNoun(findCompleteStat(stats, /witness appearances/i), 'witness appearance');
    const matches = formatCountNoun(findCompleteStat(stats, /accepted match/i), 'accepted lobbyist match', 'accepted lobbyist matches');
    const detail = joinList([witnesses, matches]);
    return `Pairs House, Senate, and Joint committee hearing transcripts with congressional witness appearances matched to registered lobbyists.${detail ? ` Loaded records include ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
};

/**
 * Hand-written, single-paragraph summary for each canonical dashboard (CL-UX-1 N3).
 */
export function buildDashboardAtAGlance(args: DashboardSummaryArgs): string {
  const id = args.id;
  const builder = id
    ? (DASHBOARD_SUMMARY_TEMPLATES[id] ?? DASHBOARD_SUMMARY_TEMPLATES[resolveDashboardLegacyId(id)])
    : undefined;
  if (builder) return builder(args);
  const fallback = args.fallbackSummary?.trim();
  if (fallback) return `${fallback}${catalogDateClause(args.updatedDate)}.`.replace(/\.\./g, '.');
  return `${args.title} tracks linked federal public records${catalogDateClause(args.updatedDate)}.`;
}
