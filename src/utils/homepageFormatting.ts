import type {
  FeedStream,
  InsightPillar,
} from '../types/navigation.ts';
import type { InsightDashboard } from '../types/entities.ts';
import { getStableDashboardTitle } from '../data/dashboardDirectory.ts';
import { SITE_NAME } from '../data/siteName.ts';
import { formatOrdinal } from './civicPrimitives.ts';
import { joinNames } from './joinNames.ts';
import { citedSourceOfTable } from './citation.ts';
import { findSourceTable } from './sourceTableNames.ts';

export const SHORT_TOPIC_LABELS: Record<InsightPillar, string> = {
  fiscal: 'Fiscal',
  money: 'Money',
  ethics: 'Ethics',
  legislation: 'Legislation',
  rulemaking: 'Rulemaking',
  healthcare: 'Healthcare',
  courts: 'Courts',
  reference: 'Reference',
};

const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/**
 * Formats ISO dates (YYYY-MM-DD) into a concise editorial date ("Dec 10, 2026")
 * using UTC parts so local timezones never shift the calendar day.
 */
export function formatReadableDate(rawDate: string | undefined | null): string {
  const s = (rawDate ?? '').trim();
  if (!s) return 'Undated';

  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const monthIdx = Number(isoMatch[2]) - 1;
    const day = Number(isoMatch[3]);
    if (monthIdx >= 0 && monthIdx < 12 && day >= 1 && day <= 31) {
      return `${MONTHS_SHORT[monthIdx]} ${day}, ${year}`;
    }
  }

  if (/^\d{4}$/.test(s)) return s;
  return s;
}

export { formatOrdinal };

export interface CommitteeActivityReportMeta {
  chamber: 'Senate' | 'House' | '';
  reportCitation: string;
  periodLabel: string;
  govInfoUrl?: string;
}

/**
 * Extracts distinguishing chamber, report citation, covered Congress period,
 * and GovInfo link strictly from real house_activity_reports metadata.
 */
export function parseCommitteeActivityReportMeta(input: {
  packageId?: string;
  congress?: string;
  coveredCongress?: string;
  title?: string;
}): CommitteeActivityReportMeta {
  const pkg = (input.packageId ?? '').trim();
  const title = (input.title ?? '').trim();
  let chamber: 'Senate' | 'House' | '' = '';
  let reportCitation = '';

  const pkgMatch = pkg.match(/^CRPT-(\d+)(srpt|hrpt)(\d+)$/i);
  if (pkgMatch) {
    const cong = pkgMatch[1];
    const kind = pkgMatch[2].toLowerCase();
    const num = pkgMatch[3];
    chamber = kind === 'srpt' ? 'Senate' : 'House';
    reportCitation = `${kind === 'srpt' ? 'S.' : 'H.'} Rept. ${cong}-${num}`;
  } else if (/united states senate/i.test(title)) {
    chamber = 'Senate';
  } else if (/house of representatives/i.test(title)) {
    chamber = 'House';
  }

  const covered = (input.coveredCongress ?? '').trim();
  const filingCongress = (input.congress ?? '').trim();
  const periodLabel = covered
    ? `${formatOrdinal(covered)} Congress`
    : filingCongress
      ? `${formatOrdinal(filingCongress)} Congress`
      : '';

  const govInfoUrl = pkg
    ? `https://www.govinfo.gov/app/details/${encodeURIComponent(pkg)}`
    : undefined;

  return { chamber, reportCitation, periodLabel, govInfoUrl };
}

const UPPERCASE_TABLE_TOKENS = new Set([
  'cfr',
  'cms',
  'crs',
  'doj',
  'ecfs',
  'epa',
  'eo',
  'fara',
  'fcc',
  'fec',
  'gao',
  'gsa',
  'hcris',
  'id',
  'ids',
  'iolp',
  'irs',
  'lda',
  'ofac',
  'oge',
  'oira',
  'pac',
  'rin',
  'sam',
  'scdb',
  'sec',
  'usc',
]);

/**
 * Converts internal catalog-prefixed dataset identifiers (e.g.
 * `refspec.agency-registry-events` or `spicyentities.projected-relationships`)
 * into intuitive plain-English dataset titles for non-technical readers.
 */
export function formatHumanSourceTableName(tableName: string): string {
  const trimmed = tableName.trim();
  if (!trimmed) return 'Public dataset';
  const known = findSourceTable(trimmed);
  if (known) return known.title;

  return trimmed
    .replace(/^(?:refspec|spicyentities|spicygov|spicyregs|congressional-tech)\./i, '')
    .split(/[-_.]+/)
    .filter(Boolean)
    .map((part) => {
      const lower = part.toLowerCase();
      if (UPPERCASE_TABLE_TOKENS.has(lower)) return lower.toUpperCase();
      if (/^irs\d+$/i.test(lower)) return lower.toUpperCase();
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

/** The public bodies behind a dashboard's tables. Unlisted tables add nothing rather than a made-up name. */
function deriveSourcesFromTables(tables: { tableName: string }[] | undefined): string[] {
  const sources = (tables ?? []).flatMap((t) => findSourceTable(t.tableName)?.source ?? []);
  return [...new Set(sources)].slice(0, 3);
}

const MATCHED_BY_US = `, matched by ${SITE_NAME}`;

/** "SEC and FEC records, matched by GovData Atlas" twice over names the SEC once, and us once. */
function listSources(sources: string[]): string {
  const matched = sources.filter((name) => name.endsWith(MATCHED_BY_US));
  if (matched.length < 2) return sources.join(sources.some((name) => name.includes(',')) ? '; ' : ', ');
  const parts = [...new Set(matched.flatMap((name) => name.slice(0, -MATCHED_BY_US.length).replace(/ (?:records|names)$/, '').split(/, | and /)))];
  const others = sources.filter((name) => !name.endsWith(MATCHED_BY_US));
  return [...others, `${joinNames(parts)} records${MATCHED_BY_US}`].join('; ');
}

function extractExplicitPeriod(text: string): string | null {
  // A cohort year, a filing year and a release year do not define a range.
  const years = new Set(text.match(/\b(?:17|18|19|20)\d{2}\b/g));
  const congresses = new Set(text.match(/\b1\d{2}(?:st|nd|rd|th)\s+Congress\b/gi));
  if (years.size + congresses.size !== 1) return null;
  const fiscal = text.match(/\bFY\s*(?:19|20)\d{2}\b/i);
  return fiscal?.[0] ?? [...congresses, ...years][0];
}

function stripLiveMarketingCopy(text: string): string {
  return text
    .replace(/^Live\s+/i, '')
    .replace(/\blive\s+(?=(?:20\d{2}|USAspending|federal|Federal|public|court))/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface FormattedDashboardCard {
  topicLabel: string;
  heading: string;
  detail: string;
  sourceAndPeriod: string;
}

/**
 * Formats a dashboard card for the homepage editorial grid:
 * - Short topic label
 * - Stable, human-readable directory title before and after data loads
 * - Single concise supporting line of measured data or clear description
 * - Quiet source + explicit data period line derived strictly from real tables and data dates
 */
export function formatDashboardCard(
  insight: Pick<
    InsightDashboard,
    'pillar' | 'title' | 'cardHeadline' | 'cardSummary' | 'updatedDate' | 'dataSource'
  > & { id?: string; ddkTables?: { tableName: string }[] }
): FormattedDashboardCard {
  const topicLabel = insight.pillar
    ? SHORT_TOPIC_LABELS[insight.pillar] ?? 'Policy'
    : 'Policy';

  const heading = getStableDashboardTitle(insight.id, insight.title);
  const rawHeadline = (insight.cardHeadline ?? '').trim();
  const detail =
    stripLiveMarketingCopy(insight.cardSummary ?? '') ||
    stripLiveMarketingCopy(rawHeadline);
  const sources = deriveSourcesFromTables(insight.ddkTables);
  const sourceList = listSources(sources);

  if (insight.dataSource === 'directory') {
    return {
      topicLabel,
      heading,
      detail,
      sourceAndPeriod: sourceList,
    };
  }

  // A year in the headline describes the headline's own source, so it cannot date several sources.
  const period =
    sources.length > 1 ? null : extractExplicitPeriod(`${rawHeadline} ${insight.cardSummary ?? ''}`);

  const parts: string[] = [];
  if (sourceList) parts.push(sourceList);
  if (period) {
    parts.push(period);
  } else if (insight.updatedDate) {
    parts.push(`Site data refreshed ${formatReadableDate(insight.updatedDate)}`);
  }

  return {
    topicLabel,
    heading,
    detail,
    sourceAndPeriod: parts.join(' · '),
  };
}

/**
 * Finds the source table named in an internal note, such as "senate_disclosure_transactions ·
 * filing year 2025" or "Total rows in gsa_iolp_leases". Only names of real source tables count,
 * so column names and code fragments ("listed_open=true", "dump_date") are never cited.
 */
export function extractSourceTableFromNote(stafferNote?: string): string | null {
  return extractSourceTablesFromNote(stafferNote)[0] ?? null;
}

/** Every source table a note names, for a figure that adds up more than one. */
export function extractSourceTablesFromNote(stafferNote?: string): string[] {
  const words = stafferNote?.match(/[A-Za-z0-9]+(?:[._-][A-Za-z0-9]+)*/g) ?? [];
  const tables = words.flatMap((word, i) => {
    // A one-word table name ("scorecards") is also an ordinary word, so it counts only in first place.
    if ((i > 0 && !/[._-]/.test(word)) || !/^[a-z]/.test(word)) return [];
    // "cms_part_d_drug_spending.manufacturer_name" is a column of that table.
    const table = [word, word.replace(/\.[^.]+$/, '')].find((name) => findSourceTable(name));
    return table ? [table] : [];
  });
  return [...new Set(tables)];
}

/** The publisher and the title of the records, such as "ForeignAssistance.gov, U.S. foreign assistance". */
function nameSourceOfTable(tableName: string): string {
  const cited = citedSourceOfTable(tableName);
  return cited && !cited.title.includes(cited.publisher) ? `${cited.publisher}, ${cited.title}` : formatHumanSourceTableName(tableName);
}

/**
 * Formats a concise, honest source-and-date attribution caption for headline figures,
 * charts, and tables (CL-UX-1 UX-56).
 */
export function formatSourceAttributionLine(params: {
  sourceTable?: string | null;
  fallbackSourceTable?: string | null;
  dataDateLabel?: string | null;
  sampledNote?: string | null;
  includePrefix?: boolean;
}): string | null {
  const {
    sourceTable,
    fallbackSourceTable,
    dataDateLabel,
    sampledNote,
    includePrefix = true,
  } = params;
  const rawTable = (sourceTable || fallbackSourceTable || '').trim();
  const sourceName = rawTable ? nameSourceOfTable(rawTable) : '';
  const parts: string[] = [];
  if (sourceName) {
    parts.push(includePrefix ? `Source: ${sourceName}` : sourceName);
  }
  if (dataDateLabel?.trim()) {
    parts.push(dataDateLabel.trim());
  }
  if (sampledNote?.trim()) {
    parts.push(sampledNote.trim());
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

const ACTIVITY_TYPE_BY_TABLE: Record<string, string> = {
  oira_reviews: 'OIRA review',
  fcc_filings: 'FCC filing',
  executive_order_observations: 'Executive order',
  administration_policy_statements: 'Policy statement',
  court_dockets: 'Court docket',
  scdb_cases: 'Supreme Court',
  senate_disclosure_transactions: 'Senate disclosure',
  fec_legal_matters: 'FEC matter',
  fara_foreign_principals: 'FARA filing',
  gao_recommendations: 'GAO report',
  house_activity_reports: 'Committee report',
  crs_reports: 'Research report',
};

const ACTIVITY_TYPE_BY_STREAM: Record<Exclude<FeedStream, 'all'>, string> = {
  legislation: 'Legislation',
  rulemaking: 'Rulemaking',
  courts: 'Court filing',
  money: 'Disclosure',
  oversight: 'Oversight',
};

export function formatActivityRowType(
  ddkTable: string | undefined,
  stream: Exclude<FeedStream, 'all'>
): string {
  if (ddkTable && ACTIVITY_TYPE_BY_TABLE[ddkTable]) {
    return ACTIVITY_TYPE_BY_TABLE[ddkTable];
  }
  return ACTIVITY_TYPE_BY_STREAM[stream] ?? 'Record';
}
