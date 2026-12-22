import { resolveDashboardLegacyId } from '../data/dashboardCatalog.ts';
import type { KeyStat } from '../types/visualizations.ts';
import { formatCatalogUpdatedLabel } from './formatters.ts';
import { formatCongressFilter } from './civicPrimitives.ts';
export { buildProfileAtAGlance } from './profileAtAGlance.ts';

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

export function withArticle(noun: string): string {
  const trimmed = noun.trim();
  if (/^u\.s\./i.test(trimmed)) return `a ${trimmed}`;
  return /^[aeiou]/i.test(trimmed) ? `an ${trimmed}` : `a ${trimmed}`;
}

export function parseStatNumber(raw: string | undefined | null): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/,/g, '').trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function formatCountNoun(
  rawValue: string | number | undefined | null,
  singular: string,
  pluralWord?: string
): string | null {
  if (rawValue === undefined || rawValue === null) return null;
  const str = typeof rawValue === 'number' ? rawValue.toLocaleString('en-US') : String(rawValue).trim();
  if (!str || /^(?:0|0\.0+|n\/a|unknown|-|—)$/i.test(str)) return null;
  const n = typeof rawValue === 'number' ? rawValue : parseStatNumber(str);
  const p = pluralWord ?? `${singular}s`;
  const noun = n === 1 ? singular : p;
  return `${str} ${noun}`;
}

function joinList(parts: Array<string | null | undefined>): string {
  const clean = parts.filter((p): p is string => Boolean(p && p.trim()));
  if (clean.length === 0) return '';
  if (clean.length === 1) return clean[0];
  if (clean.length === 2) return `${clean[0]} and ${clean[1]}`;
  return `${clean.slice(0, -1).join(', ')}, and ${clean[clean.length - 1]}`;
}

function isUsableValue(raw: string | undefined | null): boolean {
  const val = String(raw ?? '').trim();
  if (!val) return false;
  if (/^(?:n\/a|not covered|unavailable|unknown|-|—|0(?:\.0+)?%?)$/i.test(val)) {
    return false;
  }
  return true;
}

function findStat(stats: KeyStat[], labelPattern: RegExp): string | null {
  const match = stats.find((s) => labelPattern.test(s.label));
  if (!match) return null;
  const val = String(match.value ?? '').trim();
  if (!isUsableValue(val)) return null;
  if (match.coverage && match.coverage.state !== 'complete') return null;
  return val;
}

function findStatAny(stats: KeyStat[], labelPattern: RegExp): string | null {
  const match = stats.find((s) => labelPattern.test(s.label));
  if (!match) return null;
  const val = String(match.value ?? '').trim();
  return isUsableValue(val) ? val : null;
}

function formatSummaryDate(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const isoMatch = trimmed.match(/\b(19|20)\d{2}-\d{2}-\d{2}\b/);
  if (isoMatch) {
    const dt = new Date(`${isoMatch[0]}T00:00:00Z`);
    if (!Number.isNaN(dt.getTime())) {
      return dt.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
      });
    }
  }
  const fromCatalog = formatCatalogUpdatedLabel(trimmed);
  if (fromCatalog) {
    return fromCatalog.replace(/^Catalog updated\s+/i, '');
  }
  return null;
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

const BILL_TYPE_LABELS: Record<string, string> = {
  hr: 'H.R.', s: 'S.', hjres: 'H.J.Res.', sjres: 'S.J.Res.',
  hconres: 'H.Con.Res.', sconres: 'S.Con.Res.', hres: 'H.Res.', sres: 'S.Res.',
};

function formatBillIdForProse(raw: string): string {
  const m = raw.trim().match(/^(\d+)-(hr|s|hjres|sjres|hconres|sconres|hres|sres)-(\d+)$/i);
  if (!m) return raw.trim();
  const prefix = BILL_TYPE_LABELS[m[2].toLowerCase()] ?? m[2].toUpperCase();
  return `${prefix} ${m[3]} (${formatCongressFilter(Number(m[1]))})`;
}

const DASHBOARD_SUMMARY_TEMPLATES: Record<string, DashboardSummaryBuilder> = {
  'insight-budget': ({ stats, updatedDate }) => {
    const outlaysStat = stats.find((s) => /outlays/i.test(s.label));
    const debtStat = stats.find((s) => /gross debt/i.test(s.label));
    const outlays = findStat(stats, /outlays/i);
    const revenue = findStat(stats, /revenue/i);
    const interest = findStat(stats, /net interest/i);
    const debt = findStat(stats, /gross debt/i);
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
    const inHouse = findStat(stats, /in-house expenses/i);
    const firm = findStat(stats, /firm income/i);
    const periodPrefix = inHouseStat?.periodLabel ? `For ${inHouseStat.periodLabel}, ` : '';
    const detail = inHouse && firm
      ? ` ${periodPrefix}filers reported ${inHouse} in in-house lobbying expenses and ${firm} in outside lobbying firm income, shown separately because the two totals overlap${catalogDateClause(updatedDate)}.`
      : '';
    return `Compares quarterly Senate LDA lobbying disclosures with FEC outside spending by election cycle.${detail}`;
  },
  'insight-rulemaking': ({ stats, updatedDate }) => {
    const pending = formatCountNoun(findStat(stats, /pending oira/i), 'OIRA review');
    const revMed = findStat(stats, /concluded review median/i)?.replace(/\s+days$/i, '-day');
    const propMed = findStat(stats, /proposal-to-final median/i)?.replace(/\s+days$/i, '-day');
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
    const drugs = findStat(stats, /part d \+ medicaid/i);
    const hospitals = formatCountNoun(findStat(stats, /hospital cost reports/i), 'hospital cost report');
    const drugPeriod = drugStat?.periodLabel ? ` (${drugStat.periodLabel})` : '';
    const hospPeriod = hospStat?.periodLabel ? ` (${hospStat.periodLabel})` : '';
    const detail = joinList([
      drugs ? `${drugs} across the top 5 Part D and Medicaid drugs${drugPeriod}` : null,
      hospitals ? `${hospitals}${hospPeriod}` : null,
    ]);
    return `Covers CMS Medicare Part D and Medicaid prescription spending before rebates, hospital cost reports, clinician Open Payments, and SAM exclusions.${detail ? ` Loaded records include ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-revolving-door': ({ stats, updatedDate }) => {
    const witnesses = formatCountNoun(findStat(stats, /witness appearances/i), 'witness appearance');
    const matches = formatCountNoun(findStat(stats, /accepted match/i), 'accepted lobbyist match', 'accepted lobbyist matches');
    const judges = formatCountNoun(findStat(stats, /judge disclosures/i), 'judicial financial disclosure');
    const tx = formatCountNoun(findStatAny(stats, /disclosed transactions/i), 'extracted legislative transaction');
    const detail = joinList([witnesses, matches, judges, tx]);
    return `Connects congressional witness appearances to registered Senate LDA lobbyists alongside legislative and judicial financial disclosures.${detail ? ` Loaded records include ${detail} (House transactions reflect a partial extraction)${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-scorecards': ({ stats, updatedDate }) => {
    const pubs = formatCountNoun(findStat(stats, /scorecard publishers/i), 'scorecard publisher');
    const editions = formatCountNoun(findStat(stats, /scorecard editions/i), 'edition');
    const rollCalls = formatCountNoun(findStat(stats, /distinct roll calls/i), 'distinct roll call');
    const detail = joinList([pubs, editions, rollCalls]);
    return `Cross-checks published advocacy group ratings against lawmaker identities and recorded congressional votes.${detail ? ` The archive spans ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-contracting-atlas': ({ stats, updatedDate }) => {
    const awards = formatCountNoun(findStatAny(stats, /distinct awards/i), 'distinct award');
    const obligations = findStatAny(stats, /net obligations/i);
    const leases = formatCountNoun(findStat(stats, /gsa federal leases/i), 'GSA federal lease');
    const detail = joinList([
      awards ? `${awards}${obligations ? ` totaling ${obligations} in net obligations` : ''} in the loaded USAspending extract (not nationwide spending)` : null,
      leases,
    ]);
    return `Indexes a USAspending federal assistance award extract alongside SAM.gov debarments and GSA leased federal offices.${detail ? ` Loaded records cover ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-agency-lineage': ({ stats, updatedDate }) => {
    const agencies = formatCountNoun(findStat(stats, /agency records/i), 'agency record');
    const aliases = formatCountNoun(findStat(stats, /alternate names/i), 'alternate name');
    const reorgs = formatCountNoun(findStat(stats, /reorganizations/i), 'reorganization');
    const detail = joinList([agencies, aliases, reorgs]);
    return `Traces federal agency histories, former names, identifier bridges, and dated reorganizations.${detail ? ` The registry covers ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-office-spending': ({ stats, updatedDate }) => {
    const entries = formatCountNoun(findStat(stats, /allowance entries/i), 'allowance entry', 'allowance entries');
    const pages = formatCountNoun(findStat(stats, /allowance pages/i), 'summary page');
    const reports = formatCountNoun(findStat(stats, /activity reports/i), 'committee activity report');
    const disclosures = formatCountNoun(findStat(stats, /house disclosures/i), 'House financial disclosure');
    const detail = joinList([
      entries && pages ? `${entries} across ${pages}` : entries,
      reports,
      disclosures,
    ]);
    return `Compiles U.S. House member representational allowance summaries, committee activity reports, and financial disclosures.${detail ? ` Loaded filings cover ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-foreign-footprint': ({ stats, updatedDate }) => {
    const principals = formatCountNoun(findStat(stats, /fara principals/i), 'FARA principal');
    const regs = formatCountNoun(findStat(stats, /fara registrants/i), 'registrant');
    const openRows = formatCountNoun(findStat(stats, /no termination/i), 'entry with no termination date reported', 'entries with no termination date reported');
    const detail = joinList([principals, regs, openRows]);
    return `Tracks DOJ Foreign Agents Registration Act (FARA) foreign principals and registered U.S. agents by country alongside foreign lobbying ties.${detail ? ` Records span ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-corporate-shadow-footprint': ({ stats, updatedDate }) => {
    const parents = formatCountNoun(findStat(stats, /ultimate parent/i), 'ultimate parent link');
    const orgs = formatCountNoun(findStat(stats, /connected organization/i), 'connected organization link');
    const detail = joinList([parents, orgs]);
    return `Maps corporate parent-subsidiary hierarchies alongside company-sponsored political committees.${detail ? ` The linked directory records ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-ownership-interlocks': ({ stats, updatedDate }) => {
    const owners = formatCountNoun(findStat(stats, /10% owner/i), '10% owner link');
    const directors = formatCountNoun(findStat(stats, /director links/i), 'board director link');
    const officers = formatCountNoun(findStat(stats, /officer links/i), 'executive officer link');
    const detail = joinList([owners, directors, officers]);
    return `Surfaces major SEC 10% beneficial owners, corporate board directors, and executive officers across linked public filings.${detail ? ` Loaded relationships include ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-nonprofit-grant-flow': ({ stats, updatedDate }) => {
    const allYears = formatCountNoun(findStat(stats, /all reporting years/i), 'filing across all reporting years', 'filings across all reporting years');
    const recentReportStat = stats.find((s) => /\breports$/i.test(s.label));
    const recentReports = recentReportStat ? formatCountNoun(findStat(stats, /\breports$/i.test(recentReportStat.label) ? /\breports$/i : /^$/), 'report') : null;
    const recentPeriod = recentReportStat?.periodLabel ? ` in ${recentReportStat.periodLabel}` : '';
    const orgs = formatCountNoun(findStat(stats, /organizations/i), 'organization');
    const detail = joinList([
      allYears,
      recentReports && orgs ? `${recentReports}${recentPeriod} from ${orgs}` : recentReports ? `${recentReports}${recentPeriod}` : null,
    ]);
    return `Collects IRS Section 527 political organization registrations, Form 8872 periodic reports, contributions, and expenditures.${detail ? ` The catalog spans ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-jfc-coalitions': ({ stats, updatedDate }) => {
    const principal = formatCountNoun(findStat(stats, /principal committee/i), 'principal committee');
    const jfc = formatCountNoun(findStat(stats, /joint fundraising/i), 'joint fundraising committee');
    const leadership = formatCountNoun(findStat(stats, /leadership pac/i), 'leadership PAC');
    const detail = joinList([principal, jfc, leadership]);
    return `Shows how candidate campaign committees, joint fundraising committees, and lawmaker-sponsored leadership PACs connect in FEC records.${detail ? ` Loaded links cover ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-fec-fara-enforcement': ({ stats, updatedDate }) => {
    const matters = formatCountNoun(findStat(stats, /fec legal matters/i), 'FEC legal matter');
    const fineStat = stats.find((s) => /final determinations/i.test(s.label));
    const fines = findStat(stats, /final determinations/i);
    const fineCount = fineStat?.plainNote?.match(/^(\d[\d,]*)\s+administrative fines?/i)?.[1];
    const fineClause = fines
      ? fineCount
        ? `, including ${formatCountNoun(fineCount, 'administrative fine')} with reported determinations totaling ${fines}`
        : `, with ${fines} in reported final determinations`
      : '';
    const filings = formatCountNoun(findStat(stats, /lobbying filings/i), 'LD-203 lobbying filing');
    const detail = joinList([
      matters ? `${matters}${fineClause}` : null,
      filings,
    ]);
    return `Pairs FEC enforcement legal matters and civil penalties with Senate LDA LD-203 lobbying conviction disclosures.${detail ? ` The archive includes ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-pre-flagged-conflicts': ({ stats, updatedDate }) => {
    const former = formatCountNoun(findStat(stats, /former official/i), 'former-official link');
    const total = formatCountNoun(findStat(stats, /^source disagreements/i), 'source disagreement');
    const current = findStat(stats, /current source disagreements/i);
    const detail = joinList([
      former,
      total ? `${total}${current ? ` (${current} marked current; filing discrepancies, not ethics violations)` : ''}` : null,
    ]);
    return `Separates source-data disagreements between public filings from former federal officials registered in public records.${detail ? ` Loaded records include ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-three-branch-trading': ({ stats, updatedDate }) => {
    const senate = formatCountNoun(findStat(stats, /senate transactions/i), 'Senate transaction');
    const exec = formatCountNoun(findStat(stats, /executive transactions/i), 'executive transaction');
    const house = formatCountNoun(findStat(stats, /house filings/i), 'House filing');
    const judicial = formatCountNoun(findStat(stats, /judicial gifts/i), 'judicial gift entry', 'judicial gift entries');
    const detail = joinList([senate, exec, house, judicial]);
    return `Compares financial disclosure transactions and filings across the Senate, executive branch, House, and federal judiciary.${detail ? ` Loaded records include ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-judicial-recusal': ({ stats, updatedDate }) => {
    const disclosures = formatCountNoun(findStat(stats, /judge disclosures/i), 'judge disclosure');
    const travel = formatCountNoun(findStat(stats, /reimbursement entries/i), 'travel reimbursement entry', 'travel reimbursement entries');
    const gifts = formatCountNoun(findStat(stats, /reported gifts/i), 'reported gift');
    const detail = joinList([disclosures, travel, gifts]);
    return `Examines federal judges' annual financial disclosures, privately funded travel reimbursements, reported gifts, and court panel assignments.${detail ? ` Records span ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-bill-diffs': ({ stats, updatedDate }) => {
    const diffs = formatCountNoun(findStat(stats, /version comparisons/i), 'bill version comparison');
    const saps = formatCountNoun(findStat(stats, /policy statements/i), 'White House policy statement');
    const rawTopBill = findStat(stats, /most section changes/i);
    const topBill = rawTopBill ? formatBillIdForProse(rawTopBill) : null;
    const latest = formatSummaryDate(findStat(stats, /latest version date/i));
    const detail = joinList([diffs, saps]);
    return `Compares sequential versions of congressional bills section by section alongside White House policy statements.${detail ? ` Loaded data covers ${detail}${latest ? ` through ${latest}` : ''}${topBill ? `, with ${topBill} having the most section changes` : ''}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-hearing-intelligence': ({ stats, updatedDate }) => {
    const appearances = formatCountNoun(findStat(stats, /witness appearances/i), 'witness appearance');
    const matches = formatCountNoun(findStat(stats, /accepted match/i), 'accepted lobbyist match', 'accepted lobbyist matches');
    const lobbyists = formatCountNoun(findStat(stats, /distinct lda lobbyists/i), 'distinct LDA lobbyist');
    const detail = joinList([appearances, matches, lobbyists]);
    return `Links congressional committee hearing transcripts, witness appearances, and organizational ties to registered Senate LDA lobbyists.${detail ? ` Loaded records include ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-popular-act-churn': ({ stats, updatedDate }) => {
    const entries = formatCountNoun(findStat(stats, /index entries/i), 'index entry', 'index entries');
    const titles = formatCountNoun(findStat(stats, /u\.s\.c\. titles/i), 'U.S.C. title');
    const topTitle = findStat(stats, /most referenced title/i);
    const detail = joinList([entries, titles]);
    return `Maps commonly known federal laws to their U.S. Code titles, sections, Public Laws, and statutory renamings.${detail ? ` The index holds ${detail}${topTitle ? `, most often citing ${topTitle}` : ''}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-exec-leg-friction': ({ stats, updatedDate }) => {
    const orders = formatCountNoun(findStat(stats, /distinct order numbers/i), 'executive order');
    const saps = formatCountNoun(findStat(stats, /white house saps/i), 'White House SAP');
    const latest = formatSummaryDate(findStat(stats, /latest order signed/i));
    const detail = joinList([orders, saps]);
    return `Tracks published presidential executive orders alongside White House Statements of Administration Policy (SAPs) on pending legislation.${detail ? ` Loaded records include ${detail}${latest ? ` (latest order signed ${latest})` : ''}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-loper-bright-risk': ({ stats, updatedDate }) => {
    const cfr = formatCountNoun(findStat(stats, /cfr section records/i), 'CFR section record');
    const fr = formatCountNoun(findStat(stats, /federal register citations/i), 'Federal Register citation');
    const dockets = formatCountNoun(findStatAny(stats, /court dockets/i), 'indexed court docket');
    const detail = joinList([cfr, fr, dockets]);
    return `Pairs Code of Federal Regulations (CFR) citation counts with an indexed subset of federal court dockets challenging agency actions under the APA.${detail ? ` Loaded records include ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-telecom-independent': ({ stats, updatedDate }) => {
    const filings = formatCountNoun(findStat(stats, /fcc filings/i), 'FCC filing');
    const procs = formatCountNoun(findStat(stats, /proceedings/i), 'proceeding');
    const latest = formatSummaryDate(findStat(stats, /latest filing/i));
    const detail = joinList([filings, procs]);
    return `Monitors public submissions and docket activity filed with the FCC Electronic Comment Filing System (ECFS).${detail ? ` The archive holds ${detail}${latest ? ` through ${latest}` : ''}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-gao-oversight': ({ stats, updatedDate }) => {
    const open = formatCountNoun(findStat(stats, /open recommendations/i), 'open recommendation');
    const priority = formatCountNoun(findStat(stats, /priority open/i), 'priority open item');
    const reports = formatCountNoun(findStat(stats, /published gao reports/i), 'published GAO report');
    const detail = joinList([open, priority, reports]);
    return `Tracks Government Accountability Office (GAO) audit reports and unresolved agency oversight recommendations.${detail ? ` Loaded records cover ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-provider-integrity': ({ stats, updatedDate }) => {
    const genAmt = findStat(stats, /^general payments/i);
    const genCount = formatCountNoun(findStat(stats, /general payment count/i), 'general payment');
    const resAmt = findStat(stats, /^research payments/i);
    const resCount = formatCountNoun(findStat(stats, /research payment count/i), 'research payment');
    const detail = joinList([
      genAmt && genCount ? `${genAmt} across ${genCount}` : genAmt,
      resAmt && resCount ? `${resAmt} across ${resCount}` : resAmt,
    ]);
    return `Summarizes pharmaceutical and medical device industry payments to physicians and non-physician clinicians reported in CMS Open Payments.${detail ? ` Loaded filings cover ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-judiciary-precedent': ({ stats, updatedDate }) => {
    const cases = formatCountNoun(findStat(stats, /scotus decisions/i), 'SCOTUS decision');
    const votes = formatCountNoun(findStat(stats, /justice votes/i), 'justice vote');
    const altered = formatCountNoun(findStat(stats, /altered precedent/i), 'precedent-altering ruling');
    const detail = joinList([cases, votes, altered]);
    return `Tracks Supreme Court decisions, individual justice votes, and rulings that altered earlier precedent alongside indexed court dockets.${detail ? ` The archive spans ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-corporate-distress': ({ stats, updatedDate }) => {
    const dockets = formatCountNoun(findStat(stats, /bankruptcy dockets/i), 'archived bankruptcy docket');
    const snap = formatSummaryDate(findStat(stats, /snapshot date/i));
    const sec = formatCountNoun(findStat(stats, /sec filings/i), 'SEC filing');
    const detail = joinList([
      dockets ? `${dockets}${snap ? ` from the ${snap} archive snapshot` : ''}` : null,
      sec,
    ]);
    return `Combines a historical federal bankruptcy docket archive with live SEC corporate issuer filings and financial facts.${detail ? ` Loaded records include ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-topic-atlas': ({ stats, updatedDate }) => {
    const vocabs = formatCountNoun(findStat(stats, /vocabularies/i), 'federal vocabulary', 'federal vocabularies');
    const entries = formatCountNoun(findStat(stats, /source entries/i), 'source entry', 'source entries');
    const rels = formatCountNoun(findStat(stats, /relationships/i), 'cross-scheme relationship');
    const detail = joinList([vocabs, entries, rels]);
    return `Cross-references official federal subject and policy classification vocabularies used across Congress and executive agencies.${detail ? ` The catalog connects ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'insight-catalog-integrity': ({ stats, updatedDate }) => {
    const archives = formatCountNoun(findStat(stats, /connected public archives/i), 'connected public archive');
    const datasets = formatCountNoun(findStat(stats, /indexed public datasets/i), 'indexed dataset');
    const changes = formatCountNoun(findStat(stats, /recorded status changes/i), 'recorded status change');
    const detail = joinList([archives, datasets, changes]);
    return `Audits record matching, organization name changes, splits, mergers, and identifier verification across connected federal archives.${detail ? ` This release spans ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'sec-corporate-reports': ({ stats, updatedDate }) => {
    const sec = formatCountNoun(findStat(stats, /sec filings/i), 'SEC filing');
    const facts = formatCountNoun(findStat(stats, /sec financial facts/i), 'reported financial fact');
    const detail = joinList([sec, facts]);
    return `Tracks public-company SEC EDGAR filings and structured XBRL financial facts separately from federal bankruptcy dockets.${detail ? ` Loaded records cover ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'bankruptcy-filings': ({ stats, updatedDate }) => {
    const dockets = formatCountNoun(findStat(stats, /bankruptcy dockets/i), 'archived bankruptcy docket');
    const snap = formatSummaryDate(findStat(stats, /snapshot date/i));
    return `Searches named federal bankruptcy court dockets from the historical CourtListener archive snapshot separately from live SEC corporate filings.${dockets ? ` Loaded records cover ${dockets}${snap ? ` from the ${snap} snapshot` : ''}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'lobbying-and-outside-spending': ({ stats, updatedDate }) => {
    const inHouse = findStat(stats, /in-house expenses/i);
    const firm = findStat(stats, /firm income/i);
    const matters = formatCountNoun(findStat(stats, /fec legal matters/i), 'FEC legal matter');
    const detail = joinList([
      inHouse && firm ? `${inHouse} in in-house lobbying expenses and ${firm} in outside firm income` : null,
      matters,
    ]);
    return `Combines quarterly Senate LDA lobbying filings, FEC outside spending, FEC legal matters, and LD-203 conviction disclosures.${detail ? ` Loaded records include ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'campaign-committees-and-groups': ({ stats, updatedDate }) => {
    const principal = formatCountNoun(findStat(stats, /principal committee/i), 'principal committee');
    const jfc = formatCountNoun(findStat(stats, /joint fundraising/i), 'joint fundraising committee');
    const orgs = formatCountNoun(findStat(stats, /organizations/i), 'IRS 527 organization');
    const detail = joinList([principal, jfc, orgs]);
    return `Combines FEC campaign committees, joint fundraising coalitions, and IRS Section 527 political organizations with Schedule A and B reports.${detail ? ` Loaded records cover ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'company-ownership-and-boards': ({ stats, updatedDate }) => {
    const parents = formatCountNoun(findStat(stats, /ultimate parent/i), 'ultimate parent link');
    const owners = formatCountNoun(findStat(stats, /10% owner/i), '10% owner link');
    const directors = formatCountNoun(findStat(stats, /director links/i), 'board director link');
    const detail = joinList([parents, owners, directors]);
    return `Maps corporate parent-subsidiary trees, connected PACs, SEC 10% beneficial owners, and shared board directors.${detail ? ` Loaded links include ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'official-financial-disclosures': ({ stats, updatedDate }) => {
    const senate = formatCountNoun(findStat(stats, /senate transactions/i), 'Senate transaction');
    const exec = formatCountNoun(findStat(stats, /executive transactions/i), 'executive transaction');
    const travel = formatCountNoun(findStat(stats, /reimbursement entries/i), 'judicial travel reimbursement');
    const gifts = formatCountNoun(findStat(stats, /reported gifts/i), 'judicial gift');
    const detail = joinList([senate, exec, travel, gifts]);
    return `Unifies official financial disclosures across all three branches: Congress STOCK Act trades, executive Form 278-T filings, and judicial travel and gifts.${detail ? ` Loaded records include ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'former-officials-and-data-flags': ({ stats, updatedDate }) => {
    const former = formatCountNoun(findStat(stats, /former official/i), 'former-official link');
    const total = formatCountNoun(findStat(stats, /^source disagreements/i), 'source disagreement');
    const detail = joinList([former, total ? `${total} (filing discrepancies, not ethics violations)` : null]);
    return `Tracks former federal officials disclosed in lobbying filings alongside source-data discrepancy flags kept cleanly separated.${detail ? ` Loaded records include ${detail}${catalogDateClause(updatedDate)}.` : ''}`;
  },
  'hearings-and-witnesses': ({ stats, updatedDate }) => {
    const witnesses = formatCountNoun(findStat(stats, /witness appearances/i), 'witness appearance');
    const matches = formatCountNoun(findStat(stats, /accepted match/i), 'accepted lobbyist match', 'accepted lobbyist matches');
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

interface TopicSummaryArgs {
  topicId?: string;
  topicName: string;
  stats: KeyStat[];
  updatedDate?: string | null;
}

const TOPIC_LEAD_SENTENCES: Record<string, string> = {
  'economics-and-public-finance':
    'Follows federal fiscal legislation, proposed budget rules, spending and tax bills, and lobbying disclosures on fiscal policy.',
  energy:
    'Follows energy legislation, committees, power and fuel rules, and industry lobbying on energy policy.',
  'environmental-protection':
    'Follows environmental legislation, water and air rules, committees, and lobbying disclosures on environmental protection.',
  health:
    'Follows health legislation, committees, drug and hospital agencies, and healthcare lobbying disclosures.',
};

/**
 * Hand-written, single-paragraph summary for each topic briefing (CL-UX-1 N3).
 */
export function buildTopicAtAGlance(args: TopicSummaryArgs): string {
  const lead =
    (args.topicId && TOPIC_LEAD_SENTENCES[args.topicId]) ||
    `${args.topicName} connects federal agencies, pending regulatory reviews, legislation, and lobbying disclosures on this subject.`;
  const agencies = formatCountNoun(findStat(args.stats, /scoped agencies/i), 'core agency', 'core agencies');
  const spendStat = args.stats.find((s) => /lobbying spend/i.test(s.label));
  const spendVal = spendStat && isUsableValue(spendStat.value) ? String(spendStat.value).trim() : null;
  const codeCount = spendStat?.unit?.trim();
  const spendPhrase = spendVal
    ? `${spendVal} in reported lobbying${codeCount ? ` across ${codeCount}` : ''}`
    : null;
  const items = joinList([agencies, spendPhrase]);
  const second = items
    ? ` This briefing tracks ${items}, alongside sampled OIRA rule reviews and recent bills${catalogDateClause(args.updatedDate)}.`
    : '';
  return `${lead}${second}`;
}
